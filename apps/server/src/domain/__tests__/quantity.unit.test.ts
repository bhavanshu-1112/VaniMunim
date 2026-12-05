import {
  MAX_QTY_MILLI,
  addMilli,
  assertValidMilli,
  formatQuantityDisplay,
  subMilli,
  toMilliUnits,
  toNumericString,
} from '../quantity.js';

describe('quantity module', () => {
  it('parses and formats milli-units cleanly', () => {
    expect(toMilliUnits('2.5')).toBe(2500);
    expect(toMilliUnits(3)).toBe(3000);
    expect(toMilliUnits('0.125')).toBe(125);
    expect(toNumericString(2500)).toBe('2.500');
    expect(formatQuantityDisplay(2000)).toBe('2');
    expect(formatQuantityDisplay(2500)).toBe('2.5');
  });

  it('validates bounds and arithmetic', () => {
    expect(addMilli(1000, 500)).toBe(1500);
    expect(subMilli(1000, 250)).toBe(750);
    expect(() => subMilli(200, 500)).toThrow(/negative/);
    expect(() => assertValidMilli(-1)).toThrow(/between 0 and 100,000/);
    expect(() => assertValidMilli(MAX_QTY_MILLI + 1)).toThrow(/between 0 and 100,000/);
    expect(() => toMilliUnits('1.1234')).toThrow(/at most 3 decimal places/);
  });
});
