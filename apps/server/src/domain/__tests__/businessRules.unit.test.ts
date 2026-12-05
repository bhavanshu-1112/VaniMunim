import { buildLinesKey, evaluateCreditSaleRules, evaluateUndoRules } from '../businessRules.js';

describe('business rules', () => {
  const baseLine = {
    itemId: 'item-chawal',
    itemName: 'Basmati Chawal',
    unit: 'kg',
    requestedQtyMilli: 2000,
    availableStockMilli: 10000,
    unitPricePaise: 9000, // ₹90/kg
  };

  it('computes total and approves automatically within credit limit', () => {
    const res = evaluateCreditSaleRules({
      customerId: 'c1',
      currentBalancePaise: 50000,
      creditLimitPaise: 200000,
      lines: [baseLine],
      recentSales: [],
      nowMs: 1_000_000,
    });
    expect(res.totalPaise).toBe(18000);
    expect(res.newBalancePaise).toBe(68000);
    expect(res.requiresOwnerApproval).toBe(false);
    expect(res.approvalReasons).toEqual([]);
  });

  it('flags over-credit-limit and large-amount for owner approval', () => {
    const res = evaluateCreditSaleRules({
      customerId: 'c1',
      currentBalancePaise: 190000,
      creditLimitPaise: 200000,
      lines: [{ ...baseLine, unitPricePaise: 300000, availableStockMilli: 5000 }],
      recentSales: [],
      nowMs: 1_000_000,
    });
    expect(res.requiresOwnerApproval).toBe(true);
    expect(res.approvalReasons).toEqual(['OVER_CREDIT_LIMIT', 'LARGE_AMOUNT']);
  });

  it('blocks insufficient stock and offers available partial qty in details', () => {
    expect(() =>
      evaluateCreditSaleRules({
        customerId: 'c1',
        currentBalancePaise: 0,
        creditLimitPaise: 200000,
        lines: [{ ...baseLine, requestedQtyMilli: 15000 }],
        recentSales: [],
        nowMs: 1_000_000,
      }),
    ).toThrow(/sirf 10 kg|Only 10 kg/);
  });

  it('detects duplicate sales within window unless explicitly allowed', () => {
    const recentSales = [
      {
        customerId: 'c1',
        linesKey: buildLinesKey([{ itemId: 'item-chawal', requestedQtyMilli: 2000 }]),
        createdAtMs: 900_000,
      },
    ];
    expect(() =>
      evaluateCreditSaleRules({
        customerId: 'c1',
        currentBalancePaise: 0,
        creditLimitPaise: 200000,
        lines: [baseLine],
        recentSales,
        nowMs: 1_000_000,
      }),
    ).toThrow(/dobara|matching entry/);

    const allowed = evaluateCreditSaleRules({
      customerId: 'c1',
      currentBalancePaise: 0,
      creditLimitPaise: 200000,
      lines: [baseLine],
      recentSales,
      nowMs: 1_000_000,
      allowDuplicate: true,
    });
    expect(allowed.duplicateWarning).toBe(true);
  });

  it('enforces proposal line caps, line quantity caps, and single-bill total caps', () => {
    expect(() =>
      evaluateCreditSaleRules({
        customerId: 'c1',
        currentBalancePaise: 0,
        creditLimitPaise: 200000,
        lines: [],
        recentSales: [],
        nowMs: 1_000_000,
      }),
    ).toThrow(/between 1 and/);

    expect(() =>
      evaluateCreditSaleRules({
        customerId: 'c1',
        currentBalancePaise: 0,
        creditLimitPaise: 200000,
        lines: [{ ...baseLine, requestedQtyMilli: 0 }],
        recentSales: [],
        nowMs: 1_000_000,
      }),
    ).toThrow(/within counter cap/);

    expect(() =>
      evaluateCreditSaleRules({
        customerId: 'c1',
        currentBalancePaise: 0,
        creditLimitPaise: 10_000_000,
        lines: [
          {
            ...baseLine,
            requestedQtyMilli: 200_000,
            availableStockMilli: 300_000,
            unitPricePaise: 50000,
          },
        ],
        recentSales: [],
        nowMs: 1_000_000,
      }),
    ).toThrow(/exceeds single-bill cap/);
  });

  it('enforces undo window and double-reversal guard', () => {
    expect(() =>
      evaluateUndoRules({ committedAtMs: 1_000_000, nowMs: 1_200_000, alreadyReversed: false }),
    ).not.toThrow();

    expect(() =>
      evaluateUndoRules({ committedAtMs: 1_000_000, nowMs: 2_000_000, alreadyReversed: false }),
    ).toThrow(/15 minute|expired/);

    expect(() =>
      evaluateUndoRules({ committedAtMs: 1_000_000, nowMs: 1_100_000, alreadyReversed: true }),
    ).toThrow(/already been reversed/);
  });
});
