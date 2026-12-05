import {
  MAX_MONEY_PAISE,
  addPaise,
  assertValidPaise,
  formatINR,
  multiplyPaiseByMilliQty,
  rupeesToPaise,
  subPaise,
} from '../money.js';

describe('money module (100% branch coverage)', () => {
  it('validates safe integer paise and rejects floats or out-of-bound amounts', () => {
    expect(assertValidPaise(0)).toBe(0);
    expect(assertValidPaise(15050)).toBe(15050);
    expect(() => assertValidPaise(12.5)).toThrow(/integer number of paise/);
    expect(() => assertValidPaise(Number.NaN, 'price')).toThrow(/price must be/);
    expect(() => assertValidPaise(MAX_MONEY_PAISE + 1)).toThrow(/exceeds maximum/);
    expect(() => assertValidPaise(-MAX_MONEY_PAISE - 1)).toThrow(/exceeds maximum/);
  });

  it('converts rupees strings and numbers to integer paise', () => {
    expect(rupeesToPaise(10)).toBe(1000);
    expect(rupeesToPaise('10.5')).toBe(1050);
    expect(rupeesToPaise(' 10.25 ')).toBe(1025);
    expect(rupeesToPaise('-0.00')).toBe(0);
    expect(rupeesToPaise('-45.50')).toBe(-4550);
    expect(() => rupeesToPaise(Number.POSITIVE_INFINITY)).toThrow(/finite number/);
    expect(() => rupeesToPaise('10.123')).toThrow(/Invalid rupee amount/);
    expect(() => rupeesToPaise('abc')).toThrow(/Invalid rupee amount/);
  });

  it('adds, subtracts, and multiplies paise by milli-quantities with half-up rounding', () => {
    expect(addPaise(100, 250)).toBe(350);
    expect(subPaise(500, 125)).toBe(375);
    expect(multiplyPaiseByMilliQty(5500, 1500)).toBe(8250);
    expect(multiplyPaiseByMilliQty(1, 500)).toBe(1); // 0.5 rounds up to 1
    expect(multiplyPaiseByMilliQty(1, 499)).toBe(0); // 0.499 rounds down to 0
    expect(() => multiplyPaiseByMilliQty(100, -1)).toThrow(/non-negative integer/);
    expect(() => multiplyPaiseByMilliQty(100, 1.5)).toThrow(/non-negative integer/);
  });

  it('formats INR with Indian digit grouping', () => {
    expect(formatINR(0)).toBe('₹0');
    expect(formatINR(12345600)).toBe('₹1,23,456');
    expect(formatINR(12345675)).toBe('₹1,23,456.75');
    expect(formatINR(-505)).toBe('-₹5.05');
  });
});
