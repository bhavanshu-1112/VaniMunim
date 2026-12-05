import type { Unit } from '@vanimunim/shared';
import {
  normalizeAlias,
  rankAliasMatches,
  toMilliUnits,
  type AliasCandidate,
  type MatchResolution,
} from '../../../domain/index.js';
import { toInt, type DbConnection } from '../connection.js';

export interface CustomerRecord {
  id: string;
  merchantId: string;
  displayName: string;
  preferredLang: string;
  creditLimitPaise: number;
  balancePaise: number;
}

export interface ItemRecord {
  id: string;
  merchantId: string;
  sku: string;
  displayName: string;
  unit: Unit;
  unitPricePaise: number;
  reorderLevelMilli: number;
  stockQtyMilli: number;
}

export class CatalogRepository {
  constructor(private readonly conn: DbConnection) {}

  async findCustomers(merchantId: string, query: string): Promise<MatchResolution<CustomerRecord>> {
    const norm = normalizeAlias(query);
    if (!norm) {
      return { status: 'NOT_FOUND', options: [] };
    }
    const rows = await this.conn.rawQuery<{
      id: string;
      merchant_id: string;
      display_name: string;
      preferred_lang: string;
      credit_limit_paise: string | number;
      balance_paise: string | number;
      alias: string;
      alias_norm: string;
      sim: number;
    }>(
      `SELECT c.id, c.merchant_id, c.display_name, c.preferred_lang,
              c.credit_limit_paise, c.balance_paise,
              ca.alias, ca.alias_norm, similarity(ca.alias_norm, $2) AS sim
       FROM customer_aliases ca
       JOIN customers c ON c.id = ca.customer_id AND c.merchant_id = ca.merchant_id
       WHERE ca.merchant_id = $1
       ORDER BY sim DESC
       LIMIT 25`,
      [merchantId, norm],
    );

    const candidates: Array<AliasCandidate<CustomerRecord>> = rows.map((r) => ({
      entity: {
        id: r.id,
        merchantId: r.merchant_id,
        displayName: r.display_name,
        preferredLang: r.preferred_lang,
        creditLimitPaise: toInt(r.credit_limit_paise),
        balancePaise: toInt(r.balance_paise),
      },
      alias: r.alias,
      score: r.alias_norm === norm ? 1 : Number(r.sim),
    }));
    return rankAliasMatches(query, candidates);
  }

  async findItems(merchantId: string, query: string): Promise<MatchResolution<ItemRecord>> {
    const norm = normalizeAlias(query);
    if (!norm) {
      return { status: 'NOT_FOUND', options: [] };
    }
    const rows = await this.conn.rawQuery<{
      id: string;
      merchant_id: string;
      sku: string;
      display_name: string;
      unit: Unit;
      unit_price_paise: string | number;
      reorder_level: string;
      qty: string;
      alias: string;
      alias_norm: string;
      sim: number;
    }>(
      `SELECT i.id, i.merchant_id, i.sku, i.display_name, i.unit,
              i.unit_price_paise, i.reorder_level, sl.qty,
              ia.alias, ia.alias_norm, similarity(ia.alias_norm, $2) AS sim
       FROM item_aliases ia
       JOIN items i ON i.id = ia.item_id AND i.merchant_id = ia.merchant_id
       JOIN stock_levels sl ON sl.item_id = i.id AND sl.merchant_id = i.merchant_id
       WHERE ia.merchant_id = $1
       ORDER BY sim DESC
       LIMIT 25`,
      [merchantId, norm],
    );

    const candidates: Array<AliasCandidate<ItemRecord>> = rows.map((r) => ({
      entity: {
        id: r.id,
        merchantId: r.merchant_id,
        sku: r.sku,
        displayName: r.display_name,
        unit: r.unit,
        unitPricePaise: toInt(r.unit_price_paise),
        reorderLevelMilli: toMilliUnits(r.reorder_level),
        stockQtyMilli: toMilliUnits(r.qty),
      },
      alias: r.alias,
      score: r.alias_norm === norm ? 1 : Number(r.sim),
    }));
    return rankAliasMatches(query, candidates);
  }

  async getCustomerById(merchantId: string, customerId: string): Promise<CustomerRecord | null> {
    const row = await this.conn.db
      .selectFrom('customers')
      .select([
        'id',
        'merchant_id',
        'display_name',
        'preferred_lang',
        'credit_limit_paise',
        'balance_paise',
      ])
      .where('merchant_id', '=', merchantId)
      .where('id', '=', customerId)
      .executeTakeFirst();

    if (!row) return null;
    return {
      id: row.id,
      merchantId: row.merchant_id,
      displayName: row.display_name,
      preferredLang: row.preferred_lang,
      creditLimitPaise: toInt(row.credit_limit_paise),
      balancePaise: toInt(row.balance_paise),
    };
  }

  async getItemStockById(merchantId: string, itemId: string): Promise<ItemRecord | null> {
    const row = await this.conn.db
      .selectFrom('items')
      .innerJoin('stock_levels', (join) =>
        join
          .onRef('stock_levels.item_id', '=', 'items.id')
          .onRef('stock_levels.merchant_id', '=', 'items.merchant_id'),
      )
      .select([
        'items.id',
        'items.merchant_id',
        'items.sku',
        'items.display_name',
        'items.unit',
        'items.unit_price_paise',
        'items.reorder_level',
        'stock_levels.qty',
      ])
      .where('items.merchant_id', '=', merchantId)
      .where('items.id', '=', itemId)
      .executeTakeFirst();

    if (!row) return null;
    return {
      id: row.id,
      merchantId: row.merchant_id,
      sku: row.sku,
      displayName: row.display_name,
      unit: row.unit,
      unitPricePaise: toInt(row.unit_price_paise),
      reorderLevelMilli: toMilliUnits(row.reorder_level),
      stockQtyMilli: toMilliUnits(row.qty),
    };
  }
}
