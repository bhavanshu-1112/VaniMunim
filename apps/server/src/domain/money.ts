import { DomainError } from './errors.js';

export const MAX_MONEY_PAISE = 1_000_000_000; // ₹1 crore safety bound

export function assertValidPaise(paise: number, label = 'amount'): number {
  if (!Number.isSafeInteger(paise)) {
    throw new DomainError({
      code: 'VALIDATION_ERROR',
      safeMessage: `${label} must be an integer number of paise.`,
    });
  }
  if (Math.abs(paise) > MAX_MONEY_PAISE) {
    throw new DomainError({
      code: 'CAP_EXCEEDED',
      safeMessage: `${label} exceeds maximum permitted monetary bound.`,
    });
  }
  return paise;
}

export function rupeesToPaise(rupeesInput: string | number): number {
  const raw = typeof rupeesInput === 'number' ? String(rupeesInput) : rupeesInput.trim();
  if (typeof rupeesInput === 'number' && !Number.isFinite(rupeesInput)) {
    throw new DomainError({
      code: 'VALIDATION_ERROR',
      safeMessage: 'Rupee amount must be a finite number.',
    });
  }
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(raw);
  if (!match) {
    throw new DomainError({
      code: 'VALIDATION_ERROR',
      safeMessage: 'Invalid rupee amount format.',
    });
  }
  const sign = match[1] === '-' ? -1 : 1;
  const whole = Number(match[2]);
  const fracRaw = match[3] ?? '';
  const frac = Number.parseInt(fracRaw.padEnd(2, '0'), 10);
  const paise = sign * (whole * 100 + frac);
  return assertValidPaise(paise === 0 ? 0 : paise);
}

export function addPaise(a: number, b: number): number {
  return assertValidPaise(assertValidPaise(a, 'left') + assertValidPaise(b, 'right'), 'sum');
}

export function subPaise(a: number, b: number): number {
  return assertValidPaise(assertValidPaise(a, 'left') - assertValidPaise(b, 'right'), 'difference');
}

export function multiplyPaiseByMilliQty(unitPricePaise: number, qtyMilli: number): number {
  assertValidPaise(unitPricePaise, 'unitPricePaise');
  if (!Number.isSafeInteger(qtyMilli) || qtyMilli < 0) {
    throw new DomainError({
      code: 'VALIDATION_ERROR',
      safeMessage: 'Quantity in milli-units must be a non-negative integer.',
    });
  }
  const product = BigInt(unitPricePaise) * BigInt(qtyMilli);
  const rounded = (product + 500n) / 1000n;
  return assertValidPaise(Number(rounded), 'lineTotal');
}

export function formatINR(paise: number): string {
  const valid = assertValidPaise(paise, 'paise');
  const negative = valid < 0;
  const abs = Math.abs(valid);
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const formattedWhole = rupees.toLocaleString('en-IN');
  const suffix = rem === 0 ? '' : `.${String(rem).padStart(2, '0')}`;
  return `${negative ? '-' : ''}₹${formattedWhole}${suffix}`;
}
