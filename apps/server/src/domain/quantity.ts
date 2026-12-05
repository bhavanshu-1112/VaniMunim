import { DomainError } from './errors.js';

export const MILLI_SCALE = 1000;
export const MAX_QTY_MILLI = 100_000_000; // 100,000.000 units

export function assertValidMilli(qtyMilli: number, label = 'quantity'): number {
  if (!Number.isSafeInteger(qtyMilli) || qtyMilli < 0 || qtyMilli > MAX_QTY_MILLI) {
    throw new DomainError({
      code: 'VALIDATION_ERROR',
      safeMessage: `${label} must be between 0 and 100,000 units.`,
    });
  }
  return qtyMilli;
}

export function toMilliUnits(input: string | number): number {
  const raw = typeof input === 'number' ? String(input) : input.trim();
  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(raw);
  if (!match) {
    throw new DomainError({
      code: 'VALIDATION_ERROR',
      safeMessage: 'Quantity must be a non-negative decimal with at most 3 decimal places.',
    });
  }
  const whole = Number.parseInt(match[1] ?? '0', 10);
  const frac = Number.parseInt((match[2] ?? '').padEnd(3, '0'), 10);
  return assertValidMilli(whole * MILLI_SCALE + frac);
}

export function toNumericString(qtyMilli: number): string {
  const valid = assertValidMilli(qtyMilli);
  const whole = Math.floor(valid / MILLI_SCALE);
  const frac = valid % MILLI_SCALE;
  return `${whole}.${String(frac).padStart(3, '0')}`;
}

export function formatQuantityDisplay(qtyMilli: number): string {
  const valid = assertValidMilli(qtyMilli);
  const whole = Math.floor(valid / MILLI_SCALE);
  const frac = valid % MILLI_SCALE;
  if (frac === 0) return String(whole);
  return `${whole}.${String(frac).padStart(3, '0').replace(/0+$/, '')}`;
}

export function addMilli(a: number, b: number): number {
  return assertValidMilli(assertValidMilli(a) + assertValidMilli(b));
}

export function subMilli(a: number, b: number): number {
  const left = assertValidMilli(a);
  const right = assertValidMilli(b);
  if (left < right) {
    throw new DomainError({
      code: 'INSUFFICIENT_STOCK',
      safeMessage: 'Resulting quantity cannot be negative.',
    });
  }
  return left - right;
}
