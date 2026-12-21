import bcrypt from 'bcryptjs';
import {
  VendorRecord,
  getTenantPrismaClient,
  wipeVendorDatabase,
  indexVendorUserIdentifier,
  clearVendorUserIndex,
} from './platformRegistry';

export interface SeedVendorOptions {
  adminUsername?: string;
  adminFullName?: string;
  adminPassword?: string;
  adminPhone?: string;
  cashierUsername?: string;
  cashierPassword?: string;
}

export interface VendorDemoDefaults {
  adminUsername: string;
  adminFullName: string;
  adminPassword: string;
  adminPhone: string;
  cashierUsername: string;
  cashierPassword: string;
}

export function getDefaultVendorCredentials(
  vendor: VendorRecord,
  overrides: SeedVendorOptions = {}
): VendorDemoDefaults {
  const s = vendor.slug;
  const upper = s.toUpperCase();
  const adminPassKey = `VENDOR_${upper}_ADMIN_PASS`;
  const cashierPassKey = `VENDOR_${upper}_CASHIER_PASS`;

  const adminPassword = (overrides.adminPassword || process.env[adminPassKey] || '').trim();
  const cashierPassword = (overrides.cashierPassword || process.env[cashierPassKey] || '').trim();

  const missing: string[] = [];
  if (!adminPassword) missing.push(adminPassKey);
  if (!cashierPassword) missing.push(cashierPassKey);

  if (missing.length > 0) {
    throw new Error(
      `Missing required password environment variable(s) for vendor '${s}': ${missing.join(', ')}. ` +
        `Set them in backend/.env before seeding or resetting this vendor.`
    );
  }

  return {
    adminUsername: (overrides.adminUsername || process.env[`VENDOR_${upper}_ADMIN_USER`] || `${s}_admin`).trim(),
    adminFullName: (overrides.adminFullName || `${vendor.name} Admin`).trim(),
    adminPassword,
    adminPhone: (overrides.adminPhone || vendor.phone.split('/')[0]?.trim() || '').trim(),
    cashierUsername: (overrides.cashierUsername || process.env[`VENDOR_${upper}_CASHIER_USER`] || `${s}_cashier`).trim(),
    cashierPassword,
  };
}

/**
 * Seeds a single vendor's isolated database with dummy oil-shop demo data.
 * Never touches any other vendor database or any live/production database.
 */
export async function seedVendorDatabase(
  vendor: VendorRecord,
  opts: SeedVendorOptions = {}
): Promise<{ adminUsername: string; cashierUsername: string }> {
  const defaults = getDefaultVendorCredentials(vendor, opts);
  const adminUsername = defaults.adminUsername;
  const adminFullName = defaults.adminFullName;
  const adminPassword = defaults.adminPassword;
  const adminPhone = defaults.adminPhone || undefined;
  const cashierUsername = defaults.cashierUsername;
  const cashierPassword = defaults.cashierPassword;

  const client = await getTenantPrismaClient(vendor);

  // 1. Users (Vendor Admin + Vendor Cashier)
  const adminHash = await bcrypt.hash(adminPassword, 10);
  const adminUser = await client.user.upsert({
    where: { username: adminUsername },
    update: { fullName: adminFullName, passwordHash: adminHash, role: 'ADMIN', isActive: true },
    create: {
      username: adminUsername,
      fullName: adminFullName,
      phone: adminPhone || null,
      passwordHash: adminHash,
      role: 'ADMIN',
      isActive: true,
    },
  });

  const cashierHash = await bcrypt.hash(cashierPassword, 10);
  await client.user.upsert({
    where: { username: cashierUsername },
    update: { fullName: `${vendor.name} Cashier`, passwordHash: cashierHash, role: 'CASHIER', isActive: true },
    create: {
      username: cashierUsername,
      fullName: `${vendor.name} Cashier`,
      phone: null,
      passwordHash: cashierHash,
      role: 'CASHIER',
      isActive: true,
    },
  });

  await indexVendorUserIdentifier(vendor.id, adminUsername);
  if (adminPhone) await indexVendorUserIdentifier(vendor.id, adminPhone);
  await indexVendorUserIdentifier(vendor.id, cashierUsername);

  // 2. Vendor-specific SystemSetting (Branding)
  const existingSetting = await client.systemSetting.findFirst();
  const settingData = {
    companyName: vendor.name,
    urduCompanyName: vendor.urduName || vendor.name,
    address: vendor.address || 'Demo Store Address, Pakistan',
    phone: vendor.phone || '0300-0000000',
    email: vendor.email || `demo@${vendor.slug}.example.com`,
    invoicePrefix: vendor.invoicePrefix,
    purchasePrefix: vendor.purchasePrefix,
    currency: 'PKR',
    taxEnabled: false,
    taxName: 'GST',
    taxNumber: 'DEMO-NTN-0000',
    showCompanyNameOnPrint: true,
    showUrduNameOnPrint: Boolean(vendor.urduName),
    showCompanyLogoOnPrint: false,
    showAddressOnPrint: true,
    showPhoneOnPrint: true,
    showPreviousDueOnPrint: true,
    showSalesRepOnPrint: true,
    invoiceFooterNote: `Thank you for shopping at ${vendor.name}. (DEMO INVOICE)`,
    smsTemplateSaleInvoice: `Dear {CUSTOMER}, invoice #{INVOICE} of Rs.{AMOUNT} generated. Balance: Rs.{BALANCE}. - ${vendor.name}`,
    smsTemplatePaymentReceipt: `Dear {CUSTOMER}, payment Rs.{AMOUNT} received (Receipt #{RECEIPT}). Remaining: Rs.{BALANCE}. - ${vendor.name}`,
    proprietorNames: `${vendor.name} Management`,
    operationalAreas: 'Demo Territory',
    whatsappNumber: vendor.phone.split('/')[0]?.trim() || '0300-0000000',
    operatingSchedule: 'Mon - Sat: 9:00 AM - 8:00 PM',
  };

  if (existingSetting) {
    await client.systemSetting.update({ where: { id: existingSetting.id }, data: settingData });
  } else {
    await client.systemSetting.create({ data: settingData });
  }

  // 3. Categories
  const categoryNames = [
    { name: 'Engine Oils', description: 'Passenger car, bike & diesel engine oils' },
    { name: 'Gear & Hydraulic Oil', description: 'Transmission, gear & hydraulic fluids' },
    { name: 'Filters', description: 'Oil, air & fuel filters' },
    { name: 'Grease', description: 'Lithium & chassis lubricants' },
    { name: 'Coolant & Fluids', description: 'Radiator coolants & brake fluids' },
  ];
  const categories: Record<string, any> = {};
  for (const c of categoryNames) {
    categories[c.name] = await client.category.upsert({
      where: { name: c.name },
      update: {},
      create: c,
    });
  }

  // 4. Units
  const unitDefs = [
    { name: 'Bottle', symbol: 'Btl' },
    { name: 'Can', symbol: 'Can' },
    { name: 'Piece', symbol: 'Pcs' },
    { name: 'Carton', symbol: 'Ctn' },
    { name: 'Drum', symbol: 'Drm' },
    { name: 'Tub', symbol: 'Tub' },
  ];
  const units: Record<string, any> = {};
  for (const u of unitDefs) {
    units[u.name] = await client.unit.upsert({
      where: { name: u.name },
      update: {},
      create: u,
    });
  }

  // 5. Demo Products (only if empty so re-running is safe)
  const prodCount = await client.product.count();
  if (prodCount === 0) {
    const skuPrefix = vendor.slug.toUpperCase().slice(0, 4);
    const productDefs = [
      { sku: `${skuPrefix}-EO-2050-1L`, name: 'Demo Engine Oil 20W-50 (1L)', brand: 'PremiumLube', cat: 'Engine Oils', unit: 'Bottle', primary: 'Carton', conv: 12, buy: 1050, sell: 1250, wholesale: 1180, stock: 48, min: 12 },
      { sku: `${skuPrefix}-EO-2050-4L`, name: 'Demo Engine Oil 20W-50 (4L Can)', brand: 'PremiumLube', cat: 'Engine Oils', unit: 'Can', primary: 'Carton', conv: 4, buy: 4100, sell: 4750, wholesale: 4550, stock: 24, min: 6 },
      { sku: `${skuPrefix}-EO-1040-4L`, name: 'Semi-Synthetic Oil 10W-40 (4L)', brand: 'EuroOil', cat: 'Engine Oils', unit: 'Can', primary: 'Carton', conv: 4, buy: 5200, sell: 6100, wholesale: 5800, stock: 16, min: 4 },
      { sku: `${skuPrefix}-EO-0530-4L`, name: 'Fully Synthetic Oil 5W-30 (4L)', brand: 'EuroOil', cat: 'Engine Oils', unit: 'Can', primary: 'Carton', conv: 4, buy: 7400, sell: 8500, wholesale: 8100, stock: 12, min: 4 },
      { sku: `${skuPrefix}-BIKE-07L`, name: '4T Bike Engine Oil 20W-40 (0.7L)', brand: 'MotoFlow', cat: 'Engine Oils', unit: 'Bottle', primary: 'Carton', conv: 24, buy: 620, sell: 750, wholesale: 710, stock: 72, min: 20 },
      { sku: `${skuPrefix}-GEAR-85140`, name: 'Heavy Duty Gear Oil 85W-140 (4L)', brand: 'TorqueMax', cat: 'Gear & Hydraulic Oil', unit: 'Can', primary: null, conv: 1, buy: 3800, sell: 4400, wholesale: 4200, stock: 10, min: 3 },
      { sku: `${skuPrefix}-HYD-68-20L`, name: 'Hydraulic Oil ISO VG-68 (20L)', brand: 'TorqueMax', cat: 'Gear & Hydraulic Oil', unit: 'Can', primary: null, conv: 1, buy: 11500, sell: 13200, wholesale: 12700, stock: 6, min: 2 },
      { sku: `${skuPrefix}-FLT-OIL-01`, name: 'Standard Oil Filter (Universal)', brand: 'FilterPro', cat: 'Filters', unit: 'Piece', primary: 'Carton', conv: 20, buy: 380, sell: 550, wholesale: 490, stock: 40, min: 10 },
      { sku: `${skuPrefix}-FLT-AIR-02`, name: 'Heavy Duty Air Filter', brand: 'FilterPro', cat: 'Filters', unit: 'Piece', primary: null, conv: 1, buy: 750, sell: 1050, wholesale: 950, stock: 18, min: 5 },
      { sku: `${skuPrefix}-GRS-MP-1KG`, name: 'Multi-Purpose Lithium Grease (1KG)', brand: 'GreaseTech', cat: 'Grease', unit: 'Tub', primary: null, conv: 1, buy: 980, sell: 1250, wholesale: 1150, stock: 22, min: 6 },
      { sku: `${skuPrefix}-COOL-1L`, name: 'Radiator Coolant Green (1L)', brand: 'CoolGuard', cat: 'Coolant & Fluids', unit: 'Bottle', primary: 'Carton', conv: 12, buy: 340, sell: 480, wholesale: 430, stock: 36, min: 10 },
    ];

    const createdProducts: any[] = [];
    for (const p of productDefs) {
      const prod = await client.product.create({
        data: {
          name: p.name,
          sku: p.sku,
          categoryId: categories[p.cat].id,
          brand: p.brand,
          unitId: units[p.unit].id,
          primaryUnitId: p.primary ? units[p.primary].id : null,
          conversionFactor: p.conv,
          purchasePrice: p.buy,
          salePrice: p.sell,
          wholesalePrice: p.wholesale,
          minimumStockLevel: p.min,
          openingStock: p.stock,
          currentStock: p.stock,
          showOnWebsite: true,
          showInCatalog: true,
          showPublicPrice: true,
          isActive: true,
        },
      });
      createdProducts.push(prod);
    }

    // 6. Suppliers (2 dummy distributors)
    const sup1 = await client.supplier.create({
      data: {
        companyName: 'National Demo Lubricants Distributor',
        contactPerson: 'Ali Raza (Demo)',
        phone: '0301-1110001',
        address: 'Industrial Area (Demo)',
        openingBalance: 15000,
        currentPayable: 15000,
        isActive: true,
      },
    });
    await client.supplierLedger.create({
      data: {
        supplierId: sup1.id,
        transactionType: 'OPENING_BALANCE',
        description: 'Opening demo payable balance',
        credit: 15000,
        debit: 0,
        runningBalance: 15000,
      },
    });

    await client.supplier.create({
      data: {
        companyName: 'Metro Filter & Grease Supply',
        contactPerson: 'Bilal Ahmed (Demo)',
        phone: '0302-2220002',
        address: 'Main Depot Road (Demo)',
        openingBalance: 0,
        currentPayable: 0,
        isActive: true,
      },
    });

    // 7. Customers (3 dummy workshops with small udhaar)
    const custDefs = [
      { shop: 'Star Auto Workshop (Demo)', owner: 'Ustad Tariq', phone: '0311-5550101', area: 'Central Market', udhaar: 8500 },
      { shop: 'Highway Diesel Service (Demo)', owner: 'Haji Imran', phone: '0312-5550202', area: 'Bypass Road', udhaar: 12000 },
      { shop: 'City Bike Oil Change (Demo)', owner: 'Kamran Khan', phone: '0313-5550303', area: 'College Road', udhaar: 0 },
    ];
    const customers: any[] = [];
    for (const c of custDefs) {
      const cust = await client.customer.create({
        data: {
          shopName: c.shop,
          ownerName: c.owner,
          phone: c.phone,
          address: `${c.area} (Demo)`,
          area: c.area,
          openingBalance: c.udhaar,
          currentReceivable: c.udhaar,
          creditLimit: 100000,
          isActive: true,
        },
      });
      if (c.udhaar > 0) {
        await client.customerLedger.create({
          data: {
            customerId: cust.id,
            transactionType: 'OPENING_BALANCE',
            description: 'Opening demo udhaar balance',
            debit: c.udhaar,
            credit: 0,
            runningBalance: c.udhaar,
          },
        });
      }
      customers.push(cust);
    }

    // 8. Sample Purchase (updates stock + supplier ledger)
    const p1 = createdProducts[0]; // 20W-50 1L
    const purQty = 12;
    const purTotal = purQty * Number(p1.purchasePrice);
    const purPaid = 6000;
    const purRem = purTotal - purPaid;
    const pur = await client.purchase.create({
      data: {
        invoiceNumber: `${vendor.purchasePrefix}0001`,
        supplierId: sup1.id,
        totalAmount: purTotal,
        discount: 0,
        tax: 0,
        netAmount: purTotal,
        paidAmount: purPaid,
        remainingAmount: purRem,
        paymentMethod: 'CASH',
        notes: 'Demo stock inward entry',
        createdById: adminUser.id,
        items: {
          create: [
            {
              productId: p1.id,
              quantity: purQty,
              unitType: 'SECONDARY',
              baseQuantity: purQty,
              unitCost: p1.purchasePrice,
              totalCost: purTotal,
            },
          ],
        },
      },
    });
    const newStockAfterPur = Number(p1.currentStock) + purQty;
    await client.product.update({ where: { id: p1.id }, data: { currentStock: newStockAfterPur } });
    await client.stockMovement.create({
      data: {
        productId: p1.id,
        movementType: 'PURCHASE',
        quantity: purQty,
        previousStock: p1.currentStock,
        newStock: newStockAfterPur,
        referenceId: pur.id,
        description: `Demo Purchase ${pur.invoiceNumber}`,
      },
    });
    const newSupBal = 15000 + purRem;
    await client.supplier.update({ where: { id: sup1.id }, data: { currentPayable: newSupBal } });
    await client.supplierLedger.create({
      data: {
        supplierId: sup1.id,
        transactionType: 'PURCHASE_INVOICE',
        referenceId: pur.id,
        description: `Purchase #${pur.invoiceNumber} (Demo)`,
        credit: purRem,
        debit: 0,
        runningBalance: newSupBal,
      },
    });

    // 9. Sample Sale (part cash, part udhaar)
    const p2 = createdProducts[1]; // 20W-50 4L
    const c1 = customers[0];
    const saleQty = 2;
    const salePrice = Number(p2.salePrice);
    const saleCost = Number(p2.purchasePrice);
    const saleNet = saleQty * salePrice;
    const saleReceived = 5000;
    const saleRem = saleNet - saleReceived;
    const saleGrossProfit = (salePrice - saleCost) * saleQty;

    const sale = await client.sale.create({
      data: {
        invoiceNumber: `${vendor.invoicePrefix}0001`,
        customerId: c1.id,
        createdById: adminUser.id,
        totalAmount: saleNet,
        discount: 0,
        netAmount: saleNet,
        receivedAmount: saleReceived,
        remainingBalance: saleRem,
        totalCost: saleCost * saleQty,
        grossProfit: saleGrossProfit,
        paymentMethod: 'CASH',
        status: 'COMPLETED',
        saleType: 'COUNTER',
        notes: 'Demo counter sale (part cash, part udhaar)',
        items: {
          create: [
            {
              productId: p2.id,
              quantity: saleQty,
              unitType: 'SECONDARY',
              baseQuantity: saleQty,
              unitPrice: salePrice,
              unitCost: saleCost,
              totalPrice: saleNet,
              profit: saleGrossProfit,
            },
          ],
        },
      },
    });
    const newStockAfterSale = Number(p2.currentStock) - saleQty;
    await client.product.update({ where: { id: p2.id }, data: { currentStock: newStockAfterSale } });
    await client.stockMovement.create({
      data: {
        productId: p2.id,
        movementType: 'SALE',
        quantity: -saleQty,
        previousStock: p2.currentStock,
        newStock: newStockAfterSale,
        referenceId: sale.id,
        description: `Demo Sale ${sale.invoiceNumber}`,
      },
    });
    const newCustBal = Number(c1.currentReceivable) + saleRem;
    await client.customer.update({ where: { id: c1.id }, data: { currentReceivable: newCustBal } });
    await client.customerLedger.create({
      data: {
        customerId: c1.id,
        transactionType: 'SALE_INVOICE',
        referenceId: sale.id,
        description: `Sale Invoice #${sale.invoiceNumber} (Demo)`,
        debit: saleRem,
        credit: 0,
        runningBalance: newCustBal,
      },
    });

    // 10. Sample Expenses
    await client.expense.createMany({
      data: [
        {
          category: 'TEA_REFRESHMENT',
          amount: 450,
          paymentMethod: 'CASH',
          description: 'Staff tea & refreshment (Demo)',
          recordedById: adminUser.id,
        },
        {
          category: 'ELECTRICITY_UTILITIES',
          amount: 3200,
          paymentMethod: 'CASH',
          description: 'Monthly shop electricity bill (Demo)',
          recordedById: adminUser.id,
        },
      ],
    });
  }

  return { adminUsername, cashierUsername };
}

/**
 * Completely wipes and re-seeds ONLY the specified vendor's isolated database.
 */
export async function resetVendorDemoDatabase(vendor: VendorRecord): Promise<{ adminUsername: string; cashierUsername: string }> {
  await clearVendorUserIndex(vendor.id);
  await wipeVendorDatabase(vendor);
  return seedVendorDatabase(vendor);
}
