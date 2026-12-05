# ADR-003: Money and Quantity Representation

**Date:** 2026-12-05
**Status:** Accepted

## Context

Financial ledgers and inventory tracking for Indian kirana shops involve fractional weights (e.g., 0.250 kg, 1.5 litre) and exact INR amounts. IEEE-754 floating-point arithmetic (`0.1 + 0.2 !== 0.3`) introduces rounding drift in balances and audit trails.

## Decision

1. **Money**: All monetary values are stored and computed strictly as **integer paise** (`1 INR = 100 paise`) validated with `Number.isSafeInteger`. Database columns use `bigint` / `integer` with `_paise` suffix. Display formatting (`formatINR`) uses Indian grouping (`en-IN`) and `₹`.
2. **Quantities**: Inventory quantities are stored in PostgreSQL as `numeric(12,3)` and manipulated in TypeScript domain math as **integer milli-units** (`1.000 kg = 1000 milli-units`), supporting 3 decimal places without floating-point error.
3. **Line Totals**: `multiplyPaiseByMilliQty(unitPricePaise, qtyMilli)` performs integer multiplication and rounds half-up to the nearest integer paise: `Math.floor((unitPricePaise * qtyMilli + 500) / 1000)` (via `BigInt` for overflow safety).

## Consequences

- Zero floating-point precision loss across sales, partial stock deductions, payments, and undo reversals.
- 100% branch coverage enforced on `apps/server/src/domain/money.ts`.
