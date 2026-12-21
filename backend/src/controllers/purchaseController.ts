import { Response } from 'express';
import { z } from 'zod';
import prisma from '../utils/prisma';
import { AuthenticatedRequest } from '../middlewares/auth';
import { logAudit } from '../services/auditService';
import { MovementType, PaymentMethod, TransactionType } from '../types/enums';
import { Prisma } from '@prisma/client';
import { clearDashboardCache } from './reportController';
import { clearProductsCache } from './productController';
import { clearSuppliersCache } from './partnerController';
import { recalculateSupplierRunningBalance } from '../utils/ledgerHelper';
import { parsePakistanDate } from './ledgerController';

const purchaseItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().positive('Quantity must be greater than 0'),
  unitCost: z.number().positive('Unit cost must be positive'),
  unitType: z.enum(['PRIMARY', 'SECONDARY']).default('SECONDARY').optional(),
  discount: z.number().min(0).default(0).optional(),
  discountPercent: z.number().min(0).max(100).default(0).optional(),
  focQuantity: z.number().min(0).default(0).optional(),
  schemeNotes: z.string().optional().nullable(),
});

const purchaseSchema = z.object({
  supplierId: z.string().min(1, 'Supplier is required'),
  invoiceNumber: z.string().min(1, 'Supplier invoice number is required'),
  purchaseDate: z.string().optional(),
  items: z.array(purchaseItemSchema).min(1, 'At least one item is required'),
  discount: z.number().min(0).default(0),
  discountPercent: z.number().min(0).max(100).default(0).optional(),
  tax: z.number().min(0).default(0),
  paidAmount: z.number().min(0).default(0),
  paymentMethod: z.nativeEnum(PaymentMethod).default(PaymentMethod.CASH),
  notes: z.string().optional().nullable(),
});

export const getPurchases = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { supplierId, startDate, endDate, search, page = '1', limit = '50' } = req.query;
    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.min(500, Math.max(1, parseInt(limit as string, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const where: Prisma.PurchaseWhereInput = {};

    if (supplierId) where.supplierId = supplierId as string;
    if (startDate || endDate) {
      where.purchaseDate = {
        ...(startDate ? { gte: new Date(startDate as string) } : {}),
        ...(endDate ? { lte: new Date(endDate as string) } : {}),
      };
    }

    if (search && typeof search === 'string' && search.trim().length > 0) {
      const q = search.trim();
      where.OR = [
        { invoiceNumber: { contains: q } },
        { supplier: { companyName: { contains: q } } },
        { supplier: { contactPerson: { contains: q } } },
        { supplier: { phone: { contains: q } } },
      ];
    }

    const [total, purchases] = await Promise.all([
      prisma.purchase.count({ where }),
      prisma.purchase.findMany({
        where,
        include: {
          supplier: true,
          createdBy: { select: { id: true, fullName: true, username: true } },
          purchaseReturns: {
            include: {
              items: {
                include: {
                  product: {
                    select: {
                      id: true,
                      name: true,
                      sku: true,
                      conversionFactor: true,
                      unit: { select: { id: true, name: true, symbol: true } },
                      primaryUnit: { select: { id: true, name: true, symbol: true } },
                    },
                  },
                },
              },
            },
            orderBy: { returnDate: 'desc' },
          },
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  sku: true,
                  brand: true,
                  purchasePrice: true,
                  conversionFactor: true,
                  unit: { select: { id: true, name: true, symbol: true } },
                  primaryUnit: { select: { id: true, name: true, symbol: true } },
                },
              },
            },
          },
        },
        orderBy: { purchaseDate: 'desc' },
        skip,
        take: limitNum,
      }),
    ]);

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.json({
      success: true,
      data: purchases,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    console.error('getPurchases error:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve purchases' });
  }
};

export const getPurchaseById = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const purchase = await prisma.purchase.findFirst({
      where: {
        OR: [{ id }, { invoiceNumber: id }],
      },
      include: {
        supplier: true,
        createdBy: { select: { id: true, fullName: true } },
        purchaseReturns: {
          include: {
            items: {
              include: {
                product: { include: { unit: true, primaryUnit: true } },
              },
            },
          },
          orderBy: { returnDate: 'desc' },
        },
        items: {
          include: {
            product: {
              include: {
                unit: true,
                primaryUnit: true,
              },
            },
          },
        },
      },
    });

    if (!purchase) {
      res.status(404).json({ success: false, message: 'Purchase invoice not found' });
      return;
    }

    res.json({ success: true, purchase });
  } catch (error) {
    console.error('getPurchaseById error:', error);
    res.status(500).json({ success: false, message: 'Failed to retrieve purchase invoice' });
  }
};

interface ProcessedPurchaseItem {
  productId: string;
  quantity: number;
  focQuantity: number;
  baseFocQuantity: number;
  unitType: string;
  baseQuantity: number;
  paidBaseQuantity: number;
  unitCost: number;
  totalCost: number;
  baseUnitCost: number;
  productName: string;
  sku: string;
  unitSymbol: string;
  primaryUnitSymbol: string;
  conversionFactor: number;
  schemeNotes: string;
}

/**
 * Shared computation helper for both creating and editing purchase inward bills.
 */
async function computePurchaseItemsAndTotals(data: z.infer<typeof purchaseSchema>): Promise<{
  error?: { status: number; message: string };
  totalItemsCost: number;
  billDiscount: number;
  netAmount: number;
  remainingAmount: number;
  finalPurchaseNotes: string;
  processedItems: ProcessedPurchaseItem[];
  baseQtyByProduct: Record<string, number>;
}> {
  let totalItemsCost = 0;
  const processedItems: ProcessedPurchaseItem[] = [];
  const baseQtyByProduct: Record<string, number> = {};

  for (const item of data.items) {
    const prod = await prisma.product.findUnique({
      where: { id: item.productId },
      include: { unit: true, primaryUnit: true },
    });
    if (!prod) {
      return {
        error: { status: 404, message: `Product ${item.productId} not found` },
        totalItemsCost: 0,
        billDiscount: 0,
        netAmount: 0,
        remainingAmount: 0,
        finalPurchaseNotes: '',
        processedItems: [],
        baseQtyByProduct: {},
      };
    }

    const unitType = item.unitType === 'PRIMARY' ? 'PRIMARY' : 'SECONDARY';
    const conversionFactor = Number(prod.conversionFactor || 1);
    const paidBaseQuantity = unitType === 'PRIMARY' ? item.quantity * conversionFactor : item.quantity;
    const baseFocQuantity = unitType === 'PRIMARY' ? (Number(item.focQuantity) || 0) * conversionFactor : (Number(item.focQuantity) || 0);
    const totalBaseQuantity = paidBaseQuantity + baseFocQuantity;

    const grossCost = item.quantity * item.unitCost;
    let itemDiscount = Number(item.discount || 0);
    if (item.discountPercent && item.discountPercent > 0) {
      itemDiscount = (grossCost * item.discountPercent) / 100;
    }
    const totalCost = Math.max(0, grossCost - itemDiscount);
    const effectiveUnitCost = item.quantity > 0 ? totalCost / item.quantity : item.unitCost;
    const baseUnitCost = unitType === 'PRIMARY' ? effectiveUnitCost / conversionFactor : effectiveUnitCost;

    totalItemsCost += totalCost;
    baseQtyByProduct[prod.id] = (baseQtyByProduct[prod.id] || 0) + totalBaseQuantity;

    processedItems.push({
      productId: prod.id,
      quantity: item.quantity,
      focQuantity: Number(item.focQuantity || 0),
      baseFocQuantity,
      unitType,
      baseQuantity: totalBaseQuantity,
      paidBaseQuantity,
      unitCost: item.unitCost,
      totalCost,
      baseUnitCost,
      productName: prod.name,
      sku: prod.sku || '',
      unitSymbol: prod.unit?.symbol || 'Pcs',
      primaryUnitSymbol: prod.primaryUnit?.symbol || 'Ctn',
      conversionFactor,
      schemeNotes: item.schemeNotes || '',
    });
  }

  let billDiscount = Number(data.discount || 0);
  if (data.discountPercent && data.discountPercent > 0) {
    billDiscount = (totalItemsCost * data.discountPercent) / 100;
  }
  const netAmount = Math.max(0, totalItemsCost - billDiscount + data.tax);
  const remainingAmount = netAmount - data.paidAmount;

  const focSummary = processedItems
    .filter((it) => it.focQuantity > 0)
    .map((it) => ({
      productId: it.productId,
      productName: it.productName,
      focQuantity: it.focQuantity,
      baseFocQuantity: it.baseFocQuantity,
      unitType: it.unitType,
      schemeNotes: it.schemeNotes,
    }));
  let finalPurchaseNotes = (data.notes || '').replace(/\[PURCHASE_FOC:.*?\]\s*/g, '').trim();
  if (focSummary.length > 0) {
    finalPurchaseNotes = `[PURCHASE_FOC:${JSON.stringify(focSummary)}] ${finalPurchaseNotes}`.trim();
  }

  return {
    totalItemsCost,
    billDiscount,
    netAmount,
    remainingAmount,
    finalPurchaseNotes,
    processedItems,
    baseQtyByProduct,
  };
}

/**
 * Shared stock, batch-pricing, FOC-meta, and StockMovement applicator inside a transaction.
 */
async function applyPurchaseItemsToInventory(
  tx: Prisma.TransactionClient,
  params: {
    purchaseId: string;
    invoiceNumber: string;
    supplierName: string;
    effectiveDate: Date;
    processedItems: ProcessedPurchaseItem[];
    isEdit?: boolean;
  }
): Promise<void> {
  const { purchaseId, invoiceNumber, supplierName, effectiveDate, processedItems, isEdit } = params;

  for (const item of processedItems) {
    const existingProd = await tx.product.findUnique({
      where: { id: item.productId },
      select: { currentStock: true, purchasePrice: true, specifications: true },
    });
    if (!existingProd) continue;

    const prevStock = Number(existingProd.currentStock);
    const newStock = prevStock + item.baseQuantity;
    const prevCost = Number(existingProd.purchasePrice || 0);
    const newCost = item.baseUnitCost;

    let updatedSpecs = (existingProd.specifications || '').replace(/\[BATCH_PRICING:.*?\]\s*/g, '').trim();

    if (prevCost > 0 && Math.abs(newCost - prevCost) >= 0.5) {
      const costDiff = Number((newCost - prevCost).toFixed(2));
      const status = costDiff < 0 ? 'CHEAPER' : 'EXPENSIVE';
      const batchMeta = {
        prevCost,
        newCost,
        diff: Math.abs(costDiff),
        status,
        batchQty: item.paidBaseQuantity,
        remainingBatchQty: item.paidBaseQuantity,
        invoiceNumber,
        supplierName,
        purchaseDate: effectiveDate.toISOString(),
      };
      updatedSpecs = `[BATCH_PRICING:${JSON.stringify(batchMeta)}] ${updatedSpecs}`.trim();
    }

    let focAvailable = 0;
    if (updatedSpecs.includes('[FOC_META:')) {
      const matchFoc = updatedSpecs.match(/\[FOC_META:(.*?)\]/);
      if (matchFoc) {
        try {
          const parsedFoc = JSON.parse(matchFoc[1]);
          focAvailable = Number(parsedFoc.available || 0);
        } catch (e) {}
      }
      updatedSpecs = updatedSpecs.replace(/\[FOC_META:.*?\]\s*/g, '').trim();
    }

    if (item.baseFocQuantity > 0 || focAvailable > 0) {
      const newFocTotal = focAvailable + item.baseFocQuantity;
      if (newFocTotal > 0) {
        const focMeta = {
          available: newFocTotal,
          lastReceivedFoc: item.baseFocQuantity,
          lastSupplier: supplierName,
          lastDate: effectiveDate.toISOString(),
          schemeNotes: item.schemeNotes || 'Supplier Scheme Bonus',
        };
        updatedSpecs = `[FOC_META:${JSON.stringify(focMeta)}] ${updatedSpecs}`.trim();
      }
    }

    await tx.product.update({
      where: { id: item.productId },
      data: {
        currentStock: new Prisma.Decimal(newStock),
        purchasePrice: new Prisma.Decimal(item.baseUnitCost),
        specifications: updatedSpecs || null,
      },
    });

    const focDesc = item.baseFocQuantity > 0 ? ` + ${item.focQuantity} ${item.unitType} (FOC Scheme Free)` : '';
    await tx.stockMovement.create({
      data: {
        productId: item.productId,
        movementType: MovementType.PURCHASE,
        quantity: new Prisma.Decimal(item.baseQuantity),
        previousStock: new Prisma.Decimal(prevStock),
        newStock: new Prisma.Decimal(newStock),
        referenceId: purchaseId,
        description: `Purchase Inward Inv #${invoiceNumber} (${isEdit ? 'Edited: ' : ''}${item.quantity} ${item.unitType} paid${focDesc})`,
      },
    });
  }
}

export const createPurchase = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const parsed = purchaseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, errors: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    const userId = req.user!.id;
    const trimmedInvoiceNumber = data.invoiceNumber.trim();

    // Check duplicate invoice
    const existing = await prisma.purchase.findUnique({
      where: { invoiceNumber: trimmedInvoiceNumber },
    });
    if (existing) {
      res.status(400).json({ success: false, message: 'Purchase invoice number already exists' });
      return;
    }

    const supplier = await prisma.supplier.findUnique({ where: { id: data.supplierId } });
    if (!supplier) {
      res.status(404).json({ success: false, message: 'Supplier not found' });
      return;
    }

    const calc = await computePurchaseItemsAndTotals(data);
    if (calc.error) {
      res.status(calc.error.status).json({ success: false, message: calc.error.message });
      return;
    }

    const { totalItemsCost, billDiscount, netAmount, remainingAmount, finalPurchaseNotes, processedItems } = calc;
    const effectiveDate = data.purchaseDate ? new Date(data.purchaseDate) : new Date();

    const result = await prisma.$transaction(async (tx) => {
      // 1. Create Purchase record
      const purchase = await tx.purchase.create({
        data: {
          invoiceNumber: trimmedInvoiceNumber,
          supplierId: data.supplierId,
          purchaseDate: effectiveDate,
          totalAmount: new Prisma.Decimal(totalItemsCost),
          discount: new Prisma.Decimal(billDiscount),
          tax: new Prisma.Decimal(data.tax),
          netAmount: new Prisma.Decimal(netAmount),
          paidAmount: new Prisma.Decimal(data.paidAmount),
          remainingAmount: new Prisma.Decimal(remainingAmount),
          paymentMethod: data.paymentMethod,
          notes: finalPurchaseNotes || null,
          createdById: userId,
          items: {
            create: processedItems.map((item) => ({
              productId: item.productId,
              quantity: new Prisma.Decimal(item.quantity),
              unitType: item.unitType,
              baseQuantity: new Prisma.Decimal(item.baseQuantity),
              unitCost: new Prisma.Decimal(item.unitCost),
              totalCost: new Prisma.Decimal(item.totalCost),
            })),
          },
        },
        include: { items: true },
      });

      // 2. Increase stock, track batch pricing & FOC scheme metadata, and write StockMovement logs
      await applyPurchaseItemsToInventory(tx, {
        purchaseId: purchase.id,
        invoiceNumber: trimmedInvoiceNumber,
        supplierName: supplier.companyName,
        effectiveDate,
        processedItems,
        isEdit: false,
      });

      // 3. Update Supplier Ledger & Current Payable
      const currentPayable = Number(supplier.currentPayable);
      const newPayable = currentPayable + remainingAmount;

      await tx.supplier.update({
        where: { id: supplier.id },
        data: { currentPayable: new Prisma.Decimal(newPayable) },
      });

      await tx.supplierLedger.create({
        data: {
          supplierId: supplier.id,
          date: purchase.purchaseDate,
          transactionType: TransactionType.PURCHASE_INVOICE,
          referenceId: purchase.id,
          description: `Purchase Bill #${trimmedInvoiceNumber}`,
          debit: new Prisma.Decimal(0),
          credit: new Prisma.Decimal(netAmount),
          runningBalance: new Prisma.Decimal(currentPayable + netAmount),
        },
      });

      if (data.paidAmount > 0) {
        await tx.supplierLedger.create({
          data: {
            supplierId: supplier.id,
            date: purchase.purchaseDate,
            transactionType: TransactionType.SUPPLIER_PAYMENT,
            referenceId: purchase.id,
            description: `Payment for Bill #${trimmedInvoiceNumber} (${data.paymentMethod})`,
            debit: new Prisma.Decimal(data.paidAmount),
            credit: new Prisma.Decimal(0),
            runningBalance: new Prisma.Decimal(newPayable),
          },
        });

        await tx.payment.create({
          data: {
            receiptNumber: `PAY-SUP-${Date.now().toString().slice(-8)}`,
            supplierId: supplier.id,
            amount: new Prisma.Decimal(data.paidAmount),
            paymentMethod: data.paymentMethod,
            reference: trimmedInvoiceNumber,
            notes: `Paid on inward bill #${trimmedInvoiceNumber}`,
            recordedById: userId,
          },
        });
      }

      await recalculateSupplierRunningBalance(supplier.id, tx, { syncEntityBalance: false });

      return purchase;
    });

    await logAudit({
      userId,
      action: 'PURCHASE_RECORDED',
      entityType: 'PURCHASE',
      entityId: result.id,
      details: {
        invoiceNumber: trimmedInvoiceNumber,
        supplier: supplier.companyName,
        netAmount,
        paidAmount: data.paidAmount,
      },
      ipAddress: req.ip,
    });

    clearProductsCache();
    clearDashboardCache();
    clearSuppliersCache();
    res.status(201).json({
      success: true,
      message: 'Inward purchase saved and stock updated',
      purchase: result,
    });
  } catch (error: any) {
    console.error('createPurchase error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to record purchase' });
  }
};

// ==========================================
// EDIT PURCHASE INWARD BILL (ADMIN OR EXPLICITLY PERMITTED)
// ==========================================
export const editPurchase = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const validation = purchaseSchema.safeParse(req.body);
    if (!validation.success) {
      res.status(400).json({ success: false, message: 'Validation failed', errors: validation.error.errors });
      return;
    }

    const data = validation.data;
    const userId = req.user?.id;
    const trimmedInvoiceNumber = data.invoiceNumber.trim();

    const existingPurchase = await prisma.purchase.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            product: { include: { unit: true, primaryUnit: true } },
          },
        },
        supplier: true,
        purchaseReturns: { include: { items: true } },
      },
    });

    if (!existingPurchase) {
      res.status(404).json({ success: false, message: 'Purchase record not found' });
      return;
    }

    const effectiveUserId = userId || existingPurchase.createdById;

    const hasReturns = Boolean(existingPurchase.purchaseReturns && existingPurchase.purchaseReturns.length > 0);
    if (hasReturns && data.supplierId !== existingPurchase.supplierId) {
      res.status(400).json({
        success: false,
        message: 'Cannot change supplier on a purchase bill that already has returned items',
      });
      return;
    }

    if (trimmedInvoiceNumber !== existingPurchase.invoiceNumber) {
      const duplicate = await prisma.purchase.findUnique({
        where: { invoiceNumber: trimmedInvoiceNumber },
      });
      if (duplicate) {
        res.status(400).json({ success: false, message: 'Purchase invoice number already exists' });
        return;
      }
    }

    const newSupplier = await prisma.supplier.findUnique({ where: { id: data.supplierId } });
    if (!newSupplier) {
      res.status(404).json({ success: false, message: 'Supplier not found' });
      return;
    }

    // Calculate already-returned base quantities per product so edited items never drop below returned quantities
    const returnedBaseByProd: Record<string, number> = {};
    for (const pr of existingPurchase.purchaseReturns || []) {
      for (const pri of pr.items || []) {
        const origItem = existingPurchase.items.find((pi) => pi.productId === pri.productId);
        const prod = origItem?.product || (await prisma.product.findUnique({ where: { id: pri.productId } }));
        const conv = Number(prod?.conversionFactor || 1);
        const retBase = origItem?.unitType === 'PRIMARY' ? Number(pri.quantity) * conv : Number(pri.quantity);
        returnedBaseByProd[pri.productId] = (returnedBaseByProd[pri.productId] || 0) + retBase;
      }
    }

    // Parse old FOC metadata per product so we can cleanly revert prior FOC counts
    const oldFocBaseByProd: Record<string, number> = {};
    if (existingPurchase.notes && existingPurchase.notes.includes('[PURCHASE_FOC:')) {
      const match = existingPurchase.notes.match(/\[PURCHASE_FOC:(.*?)\]/);
      if (match) {
        try {
          const parsed = JSON.parse(match[1]);
          if (Array.isArray(parsed)) {
            for (const entry of parsed) {
              if (entry.productId) {
                oldFocBaseByProd[entry.productId] = (oldFocBaseByProd[entry.productId] || 0) + Number(entry.baseFocQuantity || 0);
              }
            }
          }
        } catch (e) {}
      }
    }

    const calc = await computePurchaseItemsAndTotals(data);
    if (calc.error) {
      res.status(calc.error.status).json({ success: false, message: calc.error.message });
      return;
    }

    const { totalItemsCost, billDiscount, netAmount, remainingAmount, finalPurchaseNotes, processedItems, baseQtyByProduct } = calc;

    for (const [prodId, minReqBase] of Object.entries(returnedBaseByProd)) {
      if ((baseQtyByProduct[prodId] || 0) < minReqBase) {
        const prod = await prisma.product.findUnique({ where: { id: prodId }, select: { name: true } });
        res.status(400).json({
          success: false,
          message: `Cannot reduce or remove "${prod?.name || prodId}" below already returned quantity (${minReqBase} base units).`,
        });
        return;
      }
    }

    // Determine effective purchaseDate (preserve exact original timestamp if YYYY-MM-DD unchanged)
    let effectivePurchaseDate = existingPurchase.purchaseDate;
    if (data.purchaseDate) {
      const existingYmd = new Date(existingPurchase.purchaseDate.getTime() + 5 * 3600000).toISOString().slice(0, 10);
      const requestedYmd = data.purchaseDate.slice(0, 10);
      if (requestedYmd !== existingYmd) {
        effectivePurchaseDate = parsePakistanDate(requestedYmd);
      }
    }

    const oldSupplierId = existingPurchase.supplierId;
    const oldRemainingAmount = Number(existingPurchase.remainingAmount || 0);

    const beforeSnapshot = {
      versionDate: existingPurchase.updatedAt || existingPurchase.createdAt || existingPurchase.purchaseDate,
      invoiceNumber: existingPurchase.invoiceNumber,
      purchaseDate: existingPurchase.purchaseDate,
      supplierName: existingPurchase.supplier.companyName,
      totalAmount: Number(existingPurchase.totalAmount),
      discount: Number(existingPurchase.discount || 0),
      netAmount: Number(existingPurchase.netAmount),
      paidAmount: Number(existingPurchase.paidAmount || 0),
      remainingAmount: oldRemainingAmount,
      paymentMethod: existingPurchase.paymentMethod,
      notes: existingPurchase.notes || '',
      items: existingPurchase.items.map((it: any) => ({
        productId: it.productId,
        productName: it.product?.name || 'Product',
        sku: it.product?.sku || '',
        primaryUnitSymbol: it.product?.primaryUnit?.symbol || 'Ctn',
        unitSymbol: it.product?.unit?.symbol || 'Pcs',
        conversionFactor: Number(it.product?.conversionFactor || 1),
        unitType: it.unitType,
        quantity: Number(it.quantity),
        unitCost: Number(it.unitCost),
        totalCost: Number(it.totalCost),
      })),
    };

    const result = await prisma.$transaction(async (tx) => {
      // 1. Revert stock and FOC_META from previous items
      const revertedFocProds = new Set<string>();
      for (const oldItem of existingPurchase.items) {
        const prod = await tx.product.findUnique({
          where: { id: oldItem.productId },
          select: { currentStock: true, specifications: true },
        });
        if (!prod) continue;

        const oldBaseQty = Number(oldItem.baseQuantity || oldItem.quantity);
        const revertedStock = Number(prod.currentStock) - oldBaseQty;
        let specs = prod.specifications || '';

        if (!revertedFocProds.has(oldItem.productId) && (oldFocBaseByProd[oldItem.productId] || 0) > 0 && specs.includes('[FOC_META:')) {
          const matchFoc = specs.match(/\[FOC_META:(.*?)\]/);
          if (matchFoc) {
            try {
              const parsedFoc = JSON.parse(matchFoc[1]);
              const reduced = Math.max(0, Number(parsedFoc.available || 0) - oldFocBaseByProd[oldItem.productId]);
              specs = specs.replace(/\[FOC_META:.*?\]\s*/g, '').trim();
              if (reduced > 0) {
                specs = `[FOC_META:${JSON.stringify({ ...parsedFoc, available: reduced })}] ${specs}`.trim();
              }
            } catch (e) {}
          }
          revertedFocProds.add(oldItem.productId);
        }

        await tx.product.update({
          where: { id: oldItem.productId },
          data: {
            currentStock: new Prisma.Decimal(revertedStock),
            specifications: specs || null,
          },
        });
      }

      // 2. Delete old payments, supplier ledger entries, stock movements, and purchase items for this bill
      await tx.payment.deleteMany({
        where: {
          reference: existingPurchase.invoiceNumber,
          supplierId: oldSupplierId,
        },
      });
      await tx.supplierLedger.deleteMany({
        where: { referenceId: existingPurchase.id },
      });
      await tx.stockMovement.deleteMany({
        where: { referenceId: existingPurchase.id },
      });
      await tx.purchaseItem.deleteMany({
        where: { purchaseId: existingPurchase.id },
      });

      // 3. Update the Purchase record and recreate items
      const updatedPurchase = await tx.purchase.update({
        where: { id: existingPurchase.id },
        data: {
          invoiceNumber: trimmedInvoiceNumber,
          supplierId: data.supplierId,
          purchaseDate: effectivePurchaseDate,
          totalAmount: new Prisma.Decimal(totalItemsCost),
          discount: new Prisma.Decimal(billDiscount),
          tax: new Prisma.Decimal(data.tax),
          netAmount: new Prisma.Decimal(netAmount),
          paidAmount: new Prisma.Decimal(data.paidAmount),
          remainingAmount: new Prisma.Decimal(remainingAmount),
          paymentMethod: data.paymentMethod,
          notes: finalPurchaseNotes || null,
          items: {
            create: processedItems.map((item) => ({
              productId: item.productId,
              quantity: new Prisma.Decimal(item.quantity),
              unitType: item.unitType,
              baseQuantity: new Prisma.Decimal(item.baseQuantity),
              unitCost: new Prisma.Decimal(item.unitCost),
              totalCost: new Prisma.Decimal(item.totalCost),
            })),
          },
        },
        include: { items: true },
      });

      // 4. Apply new items stock, specs, and StockMovement logs via shared helper
      await applyPurchaseItemsToInventory(tx, {
        purchaseId: updatedPurchase.id,
        invoiceNumber: trimmedInvoiceNumber,
        supplierName: newSupplier.companyName,
        effectiveDate: effectivePurchaseDate,
        processedItems,
        isEdit: true,
      });

      // 5. Update Supplier Payable(s) & Recreate Supplier Ledger + Payment
      if (oldSupplierId === data.supplierId) {
        const curPayable = Number(newSupplier.currentPayable || 0);
        const updatedPayable = curPayable - oldRemainingAmount + remainingAmount;
        await tx.supplier.update({
          where: { id: data.supplierId },
          data: { currentPayable: new Prisma.Decimal(updatedPayable) },
        });
      } else {
        const oldSup = await tx.supplier.findUnique({ where: { id: oldSupplierId }, select: { currentPayable: true } });
        if (oldSup) {
          await tx.supplier.update({
            where: { id: oldSupplierId },
            data: { currentPayable: new Prisma.Decimal(Number(oldSup.currentPayable || 0) - oldRemainingAmount) },
          });
        }
        await tx.supplier.update({
          where: { id: data.supplierId },
          data: { currentPayable: new Prisma.Decimal(Number(newSupplier.currentPayable || 0) + remainingAmount) },
        });
      }

      await tx.supplierLedger.create({
        data: {
          supplierId: data.supplierId,
          date: updatedPurchase.purchaseDate,
          transactionType: TransactionType.PURCHASE_INVOICE,
          referenceId: updatedPurchase.id,
          description: `Purchase Bill #${trimmedInvoiceNumber} (Edited)`,
          debit: new Prisma.Decimal(0),
          credit: new Prisma.Decimal(netAmount),
          runningBalance: new Prisma.Decimal(netAmount),
        },
      });

      if (data.paidAmount > 0) {
        await tx.supplierLedger.create({
          data: {
            supplierId: data.supplierId,
            date: updatedPurchase.purchaseDate,
            transactionType: TransactionType.SUPPLIER_PAYMENT,
            referenceId: updatedPurchase.id,
            description: `Payment for Bill #${trimmedInvoiceNumber} (${data.paymentMethod})`,
            debit: new Prisma.Decimal(data.paidAmount),
            credit: new Prisma.Decimal(0),
            runningBalance: new Prisma.Decimal(remainingAmount),
          },
        });

        await tx.payment.create({
          data: {
            receiptNumber: `PAY-SUP-${Date.now().toString().slice(-8)}`,
            supplierId: data.supplierId,
            amount: new Prisma.Decimal(data.paidAmount),
            paymentMethod: data.paymentMethod,
            reference: trimmedInvoiceNumber,
            notes: `Paid on edited inward bill #${trimmedInvoiceNumber}`,
            recordedById: effectiveUserId,
          },
        });
      }

      if (oldSupplierId !== data.supplierId) {
        await recalculateSupplierRunningBalance(oldSupplierId, tx, { syncEntityBalance: false });
      }
      await recalculateSupplierRunningBalance(data.supplierId, tx, { syncEntityBalance: false });

      return updatedPurchase;
    });

    const afterSnapshot = {
      versionDate: new Date(),
      invoiceNumber: trimmedInvoiceNumber,
      purchaseDate: effectivePurchaseDate,
      supplierName: newSupplier.companyName,
      totalAmount: totalItemsCost,
      discount: billDiscount,
      netAmount,
      paidAmount: data.paidAmount,
      remainingAmount,
      paymentMethod: data.paymentMethod,
      notes: finalPurchaseNotes || '',
      items: processedItems.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        sku: it.sku,
        primaryUnitSymbol: it.primaryUnitSymbol,
        unitSymbol: it.unitSymbol,
        conversionFactor: it.conversionFactor,
        unitType: it.unitType,
        quantity: it.quantity,
        unitCost: it.unitCost,
        totalCost: it.totalCost,
      })),
    };

    await logAudit({
      userId,
      action: 'PURCHASE_EDITED',
      entityType: 'PURCHASE',
      entityId: result.id,
      details: {
        editedByName: req.user?.fullName || req.user?.username || 'Admin',
        oldInvoiceNumber: existingPurchase.invoiceNumber,
        newInvoiceNumber: trimmedInvoiceNumber,
        oldSupplier: existingPurchase.supplier.companyName,
        newSupplier: newSupplier.companyName,
        oldNetAmount: Number(existingPurchase.netAmount),
        newNetAmount: netAmount,
        oldPaidAmount: Number(existingPurchase.paidAmount),
        newPaidAmount: data.paidAmount,
        before: beforeSnapshot,
        after: afterSnapshot,
      },
      ipAddress: req.ip,
    });

    clearProductsCache();
    clearDashboardCache();
    clearSuppliersCache();
    res.json({
      success: true,
      message: `Purchase bill #${trimmedInvoiceNumber} updated successfully. Stock and supplier ledger synchronized.`,
      purchase: result,
    });
  } catch (error: any) {
    console.error('editPurchase error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to update purchase bill' });
  }
};

// ==========================================
// PURCHASE INWARD RETURN (کمپنی / سپلائر کو مال واپسی)
// ==========================================
const purchaseReturnItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().positive('Return quantity must be greater than 0'),
  unitCost: z.number().min(0, 'Unit cost cannot be negative'),
});

const purchaseReturnSchema = z.object({
  purchaseId: z.string().min(1, 'Purchase ID is required'),
  reason: z.string().min(1, 'Reason for return (Wajah) is required'),
  items: z.array(purchaseReturnItemSchema).min(1, 'At least one item to return is required'),
  cashReceivedBack: z.number().min(0).default(0),
  returnDate: z.string().optional(),
});

export const createPurchaseReturn = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const parsed = purchaseReturnSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, errors: parsed.error.flatten() });
      return;
    }

    const { purchaseId, reason, items, cashReceivedBack = 0, returnDate } = parsed.data;
    const userId = req.user!.id;

    const purchase = await prisma.purchase.findUnique({
      where: { id: purchaseId },
      include: {
        supplier: true,
        items: {
          include: { product: true },
        },
        purchaseReturns: {
          include: { items: true },
        },
      },
    });

    if (!purchase) {
      res.status(404).json({ success: false, message: 'Purchase invoice not found' });
      return;
    }

    // Track already returned qty per product on this purchase bill
    const alreadyReturnedByProd: Record<string, number> = {};
    for (const pr of purchase.purchaseReturns || []) {
      for (const pri of pr.items || []) {
        alreadyReturnedByProd[pri.productId] = (alreadyReturnedByProd[pri.productId] || 0) + Number(pri.quantity || 0);
      }
    }

    let totalReturnValue = 0;
    const validatedItems: Array<{
      productId: string;
      productName: string;
      quantity: number;
      unitType: string;
      baseQuantity: number;
      unitCost: number;
      totalCost: number;
    }> = [];

    for (const it of items) {
      const purchasedItem = purchase.items.find((pi) => pi.productId === it.productId);
      if (!purchasedItem) {
        res.status(400).json({
          success: false,
          message: `Product was not found in purchase bill #${purchase.invoiceNumber}`,
        });
        return;
      }

      const prevReturned = alreadyReturnedByProd[it.productId] || 0;
      const maxReturnable = Math.max(0, Number(purchasedItem.quantity) - prevReturned);
      if (it.quantity > maxReturnable + 0.0001) {
        res.status(400).json({
          success: false,
          message: `Return quantity (${it.quantity}) exceeds remaining returnable quantity (${maxReturnable}) for ${purchasedItem.product?.name || 'item'}`,
        });
        return;
      }

      const prod = await prisma.product.findUnique({ where: { id: it.productId } });
      if (!prod) {
        res.status(404).json({ success: false, message: `Product not found: ${it.productId}` });
        return;
      }

      const conv = Number(prod.conversionFactor || 1);
      const baseQuantity = purchasedItem.unitType === 'PRIMARY' ? it.quantity * conv : it.quantity;
      const curStock = Number(prod.currentStock || 0);
      if (curStock + 0.0001 < baseQuantity) {
        res.status(400).json({
          success: false,
          message: `Insufficient stock for ${prod.name}! Available base stock: ${curStock}, required to return: ${baseQuantity}.`,
        });
        return;
      }

      const lineCost = Math.round(it.quantity * it.unitCost * 100) / 100;
      totalReturnValue += lineCost;

      validatedItems.push({
        productId: it.productId,
        productName: prod.name,
        quantity: it.quantity,
        unitType: purchasedItem.unitType || 'SECONDARY',
        baseQuantity,
        unitCost: it.unitCost,
        totalCost: lineCost,
      });
    }

    if (cashReceivedBack > totalReturnValue + 0.01) {
      res.status(400).json({
        success: false,
        message: `Cash received back (Rs. ${cashReceivedBack.toLocaleString()}) cannot exceed total return value (Rs. ${totalReturnValue.toLocaleString()}).`,
      });
      return;
    }

    const returnNumber = `RET-PUR-${Date.now().toString().slice(-8)}`;
    const effectiveReturnDate = parsePakistanDate(returnDate);

    const createdReturn = await prisma.$transaction(async (tx) => {
      // 1. Create PurchaseReturn record
      const pReturn = await tx.purchaseReturn.create({
        data: {
          returnNumber,
          supplierId: purchase.supplierId,
          purchaseId: purchase.id,
          returnDate: effectiveReturnDate,
          totalAmount: new Prisma.Decimal(totalReturnValue),
          reason: reason.trim(),
          items: {
            create: validatedItems.map((vi) => ({
              productId: vi.productId,
              quantity: new Prisma.Decimal(vi.quantity),
              unitCost: new Prisma.Decimal(vi.unitCost),
              totalCost: new Prisma.Decimal(vi.totalCost),
            })),
          },
        },
        include: {
          items: { include: { product: true } },
        },
      });

      // 2. Automatically deduct returned stock from Inventory & record StockMovement
      for (const vi of validatedItems) {
        const prod = await tx.product.findUnique({ where: { id: vi.productId } });
        if (!prod) continue;
        const curStock = Number(prod.currentStock || 0);
        const newStock = Math.max(0, curStock - vi.baseQuantity);

        await tx.product.update({
          where: { id: vi.productId },
          data: { currentStock: new Prisma.Decimal(newStock) },
        });

        await tx.stockMovement.create({
          data: {
            productId: vi.productId,
            movementType: MovementType.PURCHASE_RETURN,
            quantity: new Prisma.Decimal(vi.baseQuantity),
            previousStock: new Prisma.Decimal(curStock),
            newStock: new Prisma.Decimal(newStock),
            referenceId: pReturn.id,
            description: `Purchase Return #${returnNumber} (Bill #${purchase.invoiceNumber}): ${reason.trim()} (${vi.quantity} ${vi.unitType})`,
          },
        });
      }

      // 3. Update Supplier Payable & Supplier Ledger
      const balanceToReduce = totalReturnValue - cashReceivedBack;
      const curSup = await tx.supplier.findUnique({ where: { id: purchase.supplierId } });
      if (curSup) {
        const curPayable = Number(curSup.currentPayable || 0);
        const newPayable = curPayable - balanceToReduce;

        await tx.supplier.update({
          where: { id: purchase.supplierId },
          data: { currentPayable: new Prisma.Decimal(newPayable) },
        });

        await tx.supplierLedger.create({
          data: {
            supplierId: purchase.supplierId,
            date: effectiveReturnDate,
            transactionType: TransactionType.PURCHASE_RETURN,
            referenceId: pReturn.id,
            description: `Purchase Return #${returnNumber} (Bill #${purchase.invoiceNumber}): ${reason.trim()}`,
            debit: new Prisma.Decimal(totalReturnValue),
            credit: new Prisma.Decimal(0),
            runningBalance: new Prisma.Decimal(curPayable - totalReturnValue),
          },
        });

        if (cashReceivedBack > 0) {
          await tx.supplierLedger.create({
            data: {
              supplierId: purchase.supplierId,
              date: effectiveReturnDate,
              transactionType: TransactionType.ADJUSTMENT,
              referenceId: pReturn.id,
              description: `Cash In / Refund from Supplier for Return #${returnNumber} (Bill #${purchase.invoiceNumber})`,
              debit: new Prisma.Decimal(0),
              credit: new Prisma.Decimal(cashReceivedBack),
              runningBalance: new Prisma.Decimal(newPayable),
            },
          });

          await tx.payment.create({
            data: {
              receiptNumber: returnNumber,
              supplierId: purchase.supplierId,
              amount: new Prisma.Decimal(cashReceivedBack),
              paymentMethod: PaymentMethod.CASH,
              paymentDate: effectiveReturnDate,
              reference: purchase.invoiceNumber,
              notes: `[CASH_IN] Refund received for Purchase Return #${returnNumber} (Bill #${purchase.invoiceNumber}): ${reason.trim()}`,
              recordedById: userId,
            },
          });
        }

        await recalculateSupplierRunningBalance(purchase.supplierId, tx, { syncEntityBalance: false });
      }

      return pReturn;
    });

    await logAudit({
      userId,
      action: 'PURCHASE_RETURN_RECORDED',
      entityType: 'PURCHASE_RETURN',
      entityId: createdReturn.id,
      details: {
        returnNumber,
        invoiceNumber: purchase.invoiceNumber,
        supplier: purchase.supplier.companyName,
        totalReturnValue,
        cashReceivedBack,
        reason: reason.trim(),
      },
      ipAddress: req.ip,
    });

    clearProductsCache();
    clearDashboardCache();
    clearSuppliersCache();

    res.status(201).json({
      success: true,
      message: `Purchase Return #${returnNumber} recorded! Stock automatically deducted and Supplier Ledger updated.`,
      purchaseReturn: createdReturn,
    });
  } catch (error: any) {
    console.error('createPurchaseReturn error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to process purchase return' });
  }
};

// DELETE /api/purchases/:id (Permanent Delete from DB and POS)
export const deletePurchase = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const purchase = await prisma.purchase.findUnique({
      where: { id },
      include: {
        items: true,
        supplier: true,
        purchaseReturns: {
          include: { items: true },
        },
      },
    });

    if (!purchase) {
      res.status(404).json({ success: false, message: 'Purchase not found' });
      return;
    }

    await prisma.$transaction(async (tx) => {
      // Compute already-returned quantities and ledger adjustments so deleting doesn't double-revert
      const returnedBaseByProd: Record<string, number> = {};
      const returnIds: string[] = [];
      let totalReturnedLedgerNet = 0;

      for (const pr of purchase.purchaseReturns || []) {
        returnIds.push(pr.id);
        for (const pri of pr.items || []) {
          const origItem = purchase.items.find((pi) => pi.productId === pri.productId);
          const prod = await tx.product.findUnique({ where: { id: pri.productId } });
          const conv = Number(prod?.conversionFactor || 1);
          const retBase = origItem?.unitType === 'PRIMARY' ? Number(pri.quantity) * conv : Number(pri.quantity);
          returnedBaseByProd[pri.productId] = (returnedBaseByProd[pri.productId] || 0) + retBase;
        }
      }

      if (returnIds.length > 0) {
        const retLedgers = await tx.supplierLedger.findMany({
          where: { referenceId: { in: returnIds } },
        });
        for (const rl of retLedgers) {
          // Return reduced payable by (debit - credit)
          totalReturnedLedgerNet += Number(rl.debit || 0) - Number(rl.credit || 0);
        }
      }

      // 1. Revert net added stock for each item (purchased minus already returned)
      for (const item of purchase.items) {
        const prod = await tx.product.findUnique({ where: { id: item.productId } });
        if (prod) {
          const curStock = Number(prod.currentStock);
          const baseQty = Number(item.baseQuantity || item.quantity);
          const alreadyReturned = returnedBaseByProd[item.productId] || 0;
          const netStockToRevert = baseQty - alreadyReturned;
          const revertedStock = curStock - netStockToRevert;
          await tx.product.update({
            where: { id: item.productId },
            data: { currentStock: new Prisma.Decimal(revertedStock) },
          });
        }
      }

      // 2. Revert supplier current payable (net of returns already credited)
      const curPayable = Number(purchase.supplier.currentPayable || 0);
      const rem = Number(purchase.remainingAmount || 0);
      const newPayable = curPayable - (rem - totalReturnedLedgerNet);

      await tx.supplier.update({
        where: { id: purchase.supplierId },
        data: { currentPayable: new Prisma.Decimal(newPayable) },
      });

      // 3. Delete payments linked to this purchase bill
      await tx.payment.deleteMany({
        where: { reference: purchase.invoiceNumber },
      });

      // 4. Delete supplier ledger entries linked to this purchase and its returns
      await tx.supplierLedger.deleteMany({
        where: { referenceId: { in: [purchase.id, ...returnIds] } },
      });

      await recalculateSupplierRunningBalance(purchase.supplierId, tx, { syncEntityBalance: false });

      // 5. Delete stock movements linked to this purchase and its returns
      await tx.stockMovement.deleteMany({
        where: { referenceId: { in: [purchase.id, ...returnIds] } },
      });

      // 6. Delete purchase return items and returns if any
      await tx.purchaseReturnItem.deleteMany({
        where: { purchaseReturn: { purchaseId: purchase.id } },
      });
      await tx.purchaseReturn.deleteMany({
        where: { purchaseId: purchase.id },
      });

      // 7. Delete purchase items
      await tx.purchaseItem.deleteMany({
        where: { purchaseId: purchase.id },
      });

      // 8. Permanently delete the purchase bill
      await tx.purchase.delete({
        where: { id: purchase.id },
      });
    });

    await logAudit({
      userId: req.user?.id,
      action: 'PURCHASE_DELETED',
      entityType: 'PURCHASE',
      entityId: purchase.id,
      details: {
        invoiceNumber: purchase.invoiceNumber,
        supplier: purchase.supplier.companyName,
        netAmount: purchase.netAmount,
      },
      ipAddress: req.ip,
    });

    clearProductsCache();
    clearDashboardCache();
    clearSuppliersCache();
    res.json({
      success: true,
      message: `Purchase bill #${purchase.invoiceNumber} permanently deleted. Stock and supplier ledger reverted.`,
    });
  } catch (error: any) {
    console.error('deletePurchase error:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to delete purchase' });
  }
};

