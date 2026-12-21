import { Prisma } from '@prisma/client';

export interface LedgerRecalcOptions {
  /** Whether to overwrite customer.currentReceivable / supplier.currentPayable with the computed running balance (default: true) */
  syncEntityBalance?: boolean;
}

/**
 * Pure computation: calculates chronological running balances for a customer's ledger entries
 * (expected to already be sorted by date ASC, createdAt ASC).
 * Debit increases customer receivable; Credit reduces customer receivable.
 */
export function computeCustomerRunningBalances<T extends { id?: string; transactionType: string; debit: any; credit: any; runningBalance: any }>(
  entries: T[],
  openingBalance: number
): { entries: Array<T & { computedRunningBalance: number }>; finalBalance: number } {
  const hasOpeningRow = entries.some((e) => e.transactionType === 'OPENING_BALANCE');
  let running = hasOpeningRow ? 0 : Number(openingBalance || 0);

  const mapped = entries.map((entry) => {
    if (entry.transactionType === 'OPENING_BALANCE') {
      running = Number(entry.debit) > 0 ? Number(entry.debit) : -Number(entry.credit);
    } else {
      running = running + Number(entry.debit || 0) - Number(entry.credit || 0);
    }
    return {
      ...entry,
      computedRunningBalance: running,
    };
  });

  return { entries: mapped, finalBalance: running };
}

/**
 * Pure computation: calculates chronological running balances for a supplier's ledger entries
 * (expected to already be sorted by date ASC, createdAt ASC).
 * Credit (Purchase Bill / Refund IN) increases supplier payable; Debit (Payment OUT) reduces supplier payable.
 */
export function computeSupplierRunningBalances<T extends { id?: string; transactionType: string; debit: any; credit: any; runningBalance: any }>(
  entries: T[],
  openingBalance: number
): { entries: Array<T & { computedRunningBalance: number }>; finalBalance: number } {
  const hasOpeningRow = entries.some((e) => e.transactionType === 'OPENING_BALANCE');
  let running = hasOpeningRow ? 0 : Number(openingBalance || 0);

  const mapped = entries.map((entry) => {
    if (entry.transactionType === 'OPENING_BALANCE') {
      running = Number(entry.credit) > 0 ? Number(entry.credit) : -Number(entry.debit);
    } else {
      running = running + Number(entry.credit || 0) - Number(entry.debit || 0);
    }
    return {
      ...entry,
      computedRunningBalance: running,
    };
  });

  return { entries: mapped, finalBalance: running };
}

/**
 * Re-calculates and fixes customer ledger running balances from top to bottom
 * in chronological order (date ASC, createdAt ASC).
 * Updates each row's runningBalance if out of sync, and optionally synchronizes customer.currentReceivable.
 */
export async function recalculateCustomerRunningBalance(
  customerId: string,
  tx: any,
  options: LedgerRecalcOptions = {}
): Promise<number> {
  if (!customerId) return 0;

  const customer = await tx.customer.findUnique({ where: { id: customerId } });
  if (!customer) return 0;

  const isWalkIn = customer.phone === '00000000000' || (customer.shopName && customer.shopName.toLowerCase().includes('walk-in'));
  if (isWalkIn) {
    await tx.customer.update({
      where: { id: customerId },
      data: { currentReceivable: new Prisma.Decimal(0) },
    });
    return 0;
  }

  if (typeof tx?.customerLedger?.findMany !== 'function') {
    return Number(customer.currentReceivable || 0);
  }

  const entries: any[] = await tx.customerLedger.findMany({
    where: { customerId },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
  });

  const { entries: computed, finalBalance } = computeCustomerRunningBalances(
    entries,
    Number(customer.openingBalance || 0)
  );

  const syncEntityBalance = options.syncEntityBalance !== false;

  // If caller asked NOT to force-sync entity balance and there is a pre-existing historical mismatch,
  // avoid silently shifting rows out of alignment with currentReceivable unless they match.
  const currentEntityBal = Number(customer.currentReceivable || 0);
  const canSafelyUpdateRows = syncEntityBalance || Math.abs(finalBalance - currentEntityBal) <= 0.05;

  if (canSafelyUpdateRows && typeof tx?.customerLedger?.update === 'function') {
    for (const entry of computed) {
      if (Math.abs(Number(entry.runningBalance) - entry.computedRunningBalance) > 0.001) {
        await tx.customerLedger.update({
          where: { id: entry.id },
          data: { runningBalance: new Prisma.Decimal(entry.computedRunningBalance) },
        });
      }
    }
  }

  if (syncEntityBalance) {
    await tx.customer.update({
      where: { id: customerId },
      data: { currentReceivable: new Prisma.Decimal(finalBalance) },
    });
  }

  return syncEntityBalance ? finalBalance : currentEntityBal;
}

/**
 * Re-calculates and fixes supplier ledger running balances from top to bottom
 * in chronological order (date ASC, createdAt ASC).
 * Updates each row's runningBalance if out of sync, and optionally synchronizes supplier.currentPayable.
 */
export async function recalculateSupplierRunningBalance(
  supplierId: string,
  tx: any,
  options: LedgerRecalcOptions = {}
): Promise<number> {
  if (!supplierId) return 0;

  const supplier = await tx.supplier.findUnique({ where: { id: supplierId } });
  if (!supplier) return 0;

  if (typeof tx?.supplierLedger?.findMany !== 'function') {
    return Number(supplier.currentPayable || 0);
  }

  const entries: any[] = await tx.supplierLedger.findMany({
    where: { supplierId },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
  });

  const { entries: computed, finalBalance } = computeSupplierRunningBalances(
    entries,
    Number(supplier.openingBalance || 0)
  );

  const syncEntityBalance = options.syncEntityBalance !== false;
  const currentEntityBal = Number(supplier.currentPayable || 0);
  const canSafelyUpdateRows = syncEntityBalance || Math.abs(finalBalance - currentEntityBal) <= 0.05;

  if (canSafelyUpdateRows && typeof tx?.supplierLedger?.update === 'function') {
    for (const entry of computed) {
      if (Math.abs(Number(entry.runningBalance) - entry.computedRunningBalance) > 0.001) {
        await tx.supplierLedger.update({
          where: { id: entry.id },
          data: { runningBalance: new Prisma.Decimal(entry.computedRunningBalance) },
        });
      }
    }
  }

  if (syncEntityBalance) {
    await tx.supplier.update({
      where: { id: supplierId },
      data: { currentPayable: new Prisma.Decimal(finalBalance) },
    });
  }

  return syncEntityBalance ? finalBalance : currentEntityBal;
}
