import {
  computeCustomerRunningBalances,
  computeSupplierRunningBalances,
} from '../utils/ledgerHelper';

describe('Ledger Running Balance Calculations', () => {
  test('computes chronological customer running balances including backdated entries', () => {
    const entries = [
      { transactionType: 'OPENING_BALANCE', debit: 177220, credit: 0, runningBalance: 177220 },
      { transactionType: 'SALE_INVOICE', debit: 156000, credit: 0, runningBalance: 333220 },
      // Backdated payment inserted chronologically before return
      { transactionType: 'CUSTOMER_PAYMENT', debit: 0, credit: 100000, runningBalance: 0 },
      { transactionType: 'SALE_RETURN', debit: 0, credit: 22650, runningBalance: 0 },
    ];

    const res = computeCustomerRunningBalances(entries, 177220);
    expect(res.entries.map((e) => e.computedRunningBalance)).toEqual([
      177220,
      333220,
      233220,
      210570,
    ]);
    expect(res.finalBalance).toBe(210570);
  });

  test('preserves imported customer openingBalance when no OPENING_BALANCE ledger row exists', () => {
    const entries = [
      { transactionType: 'SALE_INVOICE', debit: 10000, credit: 0, runningBalance: 60000 },
      { transactionType: 'CUSTOMER_PAYMENT', debit: 0, credit: 15000, runningBalance: 45000 },
    ];

    const res = computeCustomerRunningBalances(entries, 50000);
    expect(res.entries.map((e) => e.computedRunningBalance)).toEqual([60000, 45000]);
    expect(res.finalBalance).toBe(45000);
  });

  test('computes chronological supplier running balances (Credit increases payable, Debit decreases payable)', () => {
    const entries = [
      { transactionType: 'OPENING_BALANCE', debit: 0, credit: 100000, runningBalance: 100000 },
      { transactionType: 'PURCHASE_INVOICE', debit: 0, credit: 74000, runningBalance: 174000 },
      { transactionType: 'SUPPLIER_PAYMENT', debit: 50000, credit: 0, runningBalance: 124000 },
      { transactionType: 'ADJUSTMENT', debit: 0, credit: 5000, runningBalance: 129000 },
    ];

    const res = computeSupplierRunningBalances(entries, 100000);
    expect(res.entries.map((e) => e.computedRunningBalance)).toEqual([
      100000,
      174000,
      124000,
      129000,
    ]);
    expect(res.finalBalance).toBe(129000);
  });
});
