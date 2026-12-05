import { DomainError, formatQuantityDisplay, toMilliUnits } from '../domain/index.js';
import type {
  CatalogRepository,
  CustomerRecord,
  ItemRecord,
} from '../infrastructure/db/repositories/catalogRepo.js';
import type {
  SaleLineCommit,
  StockAdjustmentCommit,
} from '../infrastructure/db/repositories/transactionRepo.js';
import { sanitizeUntrustedText, wrapUntrustedDbText } from './sessionContext.js';

export interface ResolvedSaleLine extends SaleLineCommit {
  availableStockMilli: number;
}

export async function resolveCustomerOrThrow(
  catalog: CatalogRepository,
  merchantId: string,
  ref: string,
): Promise<CustomerRecord> {
  const byId = await catalog.getCustomerById(merchantId, ref);
  if (byId) return byId;

  const match = await catalog.findCustomers(merchantId, ref);
  if (match.status === 'MATCHED') {
    return match.match.entity;
  }
  if (match.status === 'AMBIGUOUS' || match.status === 'LOW_CONFIDENCE') {
    const names = match.options
      .map((o) => sanitizeUntrustedText(o.entity.displayName))
      .join(' ya ');
    throw new DomainError({
      code: 'AMBIGUOUS_ENTITY',
      safeMessage: `Multiple or uncertain customer matches for "${sanitizeUntrustedText(ref)}".`,
      speakable: `Kaunse grahak ki baat ho rahi hai: ${names}?`,
      langHint: 'hinglish',
      details: {
        status: match.status,
        optionCount: match.options.length,
        optionsSummary: match.options
          .map((o) => `${o.entity.id}:${sanitizeUntrustedText(o.entity.displayName)}`)
          .join('|'),
      },
    });
  }
  throw new DomainError({
    code: 'ENTITY_NOT_FOUND',
    safeMessage: `Customer "${ref}" was not found.`,
    speakable: `${ref} naam ka koi grahak nahi mila. Dobara bataiye.`,
    langHint: 'hinglish',
  });
}

export async function resolveItemOrThrow(
  catalog: CatalogRepository,
  merchantId: string,
  ref: string,
): Promise<ItemRecord> {
  const byId = await catalog.getItemStockById(merchantId, ref);
  if (byId) return byId;

  const match = await catalog.findItems(merchantId, ref);
  if (match.status === 'MATCHED') {
    return match.match.entity;
  }
  if (match.status === 'AMBIGUOUS' || match.status === 'LOW_CONFIDENCE') {
    const names = match.options
      .map((o) => sanitizeUntrustedText(o.entity.displayName))
      .join(' ya ');
    throw new DomainError({
      code: 'AMBIGUOUS_ENTITY',
      safeMessage: `Uncertain item match for "${sanitizeUntrustedText(ref)}".`,
      speakable: `Kaunsa saman chahiye: ${names}?`,
      langHint: 'hinglish',
    });
  }
  throw new DomainError({
    code: 'ENTITY_NOT_FOUND',
    safeMessage: `Item "${ref}" was not found.`,
    speakable: `${ref} dukaan mein nahi mila.`,
    langHint: 'hinglish',
  });
}

export async function resolveSaleLines(
  catalog: CatalogRepository,
  merchantId: string,
  lines: ReadonlyArray<{ item_ref: string; quantity: number }>,
): Promise<ResolvedSaleLine[]> {
  const resolved: ResolvedSaleLine[] = [];
  for (const l of lines) {
    const item = await resolveItemOrThrow(catalog, merchantId, l.item_ref);
    resolved.push({
      itemId: item.id,
      itemName: item.displayName,
      unit: item.unit,
      requestedQtyMilli: toMilliUnits(l.quantity.toFixed(3)),
      availableStockMilli: item.stockQtyMilli,
      unitPricePaise: item.unitPricePaise,
    });
  }
  return resolved;
}

export async function resolveStockAdjustments(
  catalog: CatalogRepository,
  merchantId: string,
  adjustments: ReadonlyArray<{ item_ref: string; delta: number; reason: string }>,
): Promise<Array<StockAdjustmentCommit & { itemName: string; unit: string }>> {
  const resolved: Array<StockAdjustmentCommit & { itemName: string; unit: string }> = [];
  for (const adj of adjustments) {
    const item = await resolveItemOrThrow(catalog, merchantId, adj.item_ref);
    const absMilli = toMilliUnits(Math.abs(adj.delta).toFixed(3));
    resolved.push({
      itemId: item.id,
      itemName: item.displayName,
      unit: item.unit,
      deltaMilli: adj.delta >= 0 ? absMilli : -absMilli,
      reason: adj.reason,
    });
  }
  return resolved;
}

export function formatSaleLinesReadback(lines: ReadonlyArray<ResolvedSaleLine>): string {
  return lines
    .map((l) => `${formatQuantityDisplay(l.requestedQtyMilli)} ${l.unit} ${l.itemName}`)
    .join(' aur ');
}

export function buildUntrustedProposalNote(note?: string): Record<string, unknown> {
  return note ? { note: wrapUntrustedDbText(note) } : {};
}
