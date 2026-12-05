import type { ProposalSnapshot } from '@vanimunim/shared';
import {
  DomainError,
  formatINR,
  formatQuantityDisplay,
  multiplyPaiseByMilliQty,
  toMilliUnits,
} from '../domain/index.js';
import type {
  CatalogRepository,
  CustomerRecord,
  ItemRecord,
} from '../infrastructure/db/repositories/catalogRepo.js';
import type { SaleLineCommit } from '../infrastructure/db/repositories/transactionRepo.js';

export async function resolveCustomerOrClarify(
  catalog: CatalogRepository,
  merchantId: string,
  ref: string,
): Promise<
  | { resolved: true; customer: CustomerRecord }
  | {
      resolved: false;
      status: 'AMBIGUOUS' | 'LOW_CONFIDENCE';
      options: Array<{ id: string; label: string }>;
    }
> {
  const byId = await catalog.getCustomerById(merchantId, ref);
  if (byId) return { resolved: true, customer: byId };

  const res = await catalog.findCustomers(merchantId, ref);
  if (res.status === 'MATCHED') {
    return { resolved: true, customer: res.match.entity };
  }
  if (res.status === 'AMBIGUOUS' || res.status === 'LOW_CONFIDENCE') {
    return {
      resolved: false,
      status: res.status,
      options: res.options.map((o) => ({ id: o.entity.id, label: o.entity.displayName })),
    };
  }
  throw new DomainError({
    code: 'ENTITY_NOT_FOUND',
    safeMessage: `Customer "${ref}" not found.`,
    speakable: `"${ref}" naam ke grahak nahi mile.`,
    langHint: 'hinglish',
  });
}

export async function resolveItemOrClarify(
  catalog: CatalogRepository,
  merchantId: string,
  ref: string,
): Promise<
  | { resolved: true; item: ItemRecord }
  | {
      resolved: false;
      status: 'AMBIGUOUS' | 'LOW_CONFIDENCE';
      options: Array<{ id: string; label: string }>;
    }
> {
  const byId = await catalog.getItemStockById(merchantId, ref);
  if (byId) return { resolved: true, item: byId };

  const res = await catalog.findItems(merchantId, ref);
  if (res.status === 'MATCHED') {
    return { resolved: true, item: res.match.entity };
  }
  if (res.status === 'AMBIGUOUS' || res.status === 'LOW_CONFIDENCE') {
    return {
      resolved: false,
      status: res.status,
      options: res.options.map((o) => ({ id: o.entity.id, label: o.entity.displayName })),
    };
  }
  throw new DomainError({
    code: 'ENTITY_NOT_FOUND',
    safeMessage: `Item "${ref}" not found.`,
    speakable: `"${ref}" samaan nahi mila.`,
    langHint: 'hinglish',
  });
}

export function buildSaleReadback(params: {
  customerName: string;
  lines: ReadonlyArray<SaleLineCommit>;
  totalPaise: number;
  newBalancePaise: number;
  lang: string;
  requiresApproval: boolean;
}): string {
  const itemsText = params.lines
    .map((l) => `${formatQuantityDisplay(l.requestedQtyMilli)} ${l.unit} ${l.itemName}`)
    .join(' aur ');
  const approvalNote = params.requiresApproval ? ' (Owner approval lagega).' : '';
  if (params.lang === 'tanglish' || params.lang === 'ta') {
    return `${params.customerName} kanakkil ${itemsText}, motham ${formatINR(params.totalPaise)} ezhuthalama? Pudhu baaki ${formatINR(params.newBalancePaise)} aagum.${approvalNote}`;
  }
  return `${params.customerName} ke khate mein ${itemsText}, kul ${formatINR(params.totalPaise)} likh doon? Naya baaki ${formatINR(params.newBalancePaise)} hoga.${approvalNote}`;
}

export function buildSnapshotLines(
  lines: ReadonlyArray<SaleLineCommit>,
): ProposalSnapshot['lines'] {
  return lines.map((l) => ({
    itemId: l.itemId,
    itemName: l.itemName,
    unit: l.unit as ProposalSnapshot['lines'][number]['unit'],
    quantityDisplay: `${formatQuantityDisplay(l.requestedQtyMilli)} ${l.unit}`,
    requestedQtyMilli: l.requestedQtyMilli,
    unitPricePaise: l.unitPricePaise,
    lineTotalPaise: multiplyPaiseByMilliQty(l.unitPricePaise, l.requestedQtyMilli),
  }));
}

export function parseLineQtyMilli(quantity: number): number {
  return toMilliUnits(quantity.toFixed(3));
}
