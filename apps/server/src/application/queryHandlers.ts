import type { ToolResult } from '@vanimunim/shared';
import { DomainError, formatINR, formatQuantityDisplay } from '../domain/index.js';
import type { DbConnection } from '../infrastructure/db/connection.js';
import { toInt } from '../infrastructure/db/connection.js';
import type { CatalogRepository } from '../infrastructure/db/repositories/catalogRepo.js';
import {
  sanitizeUntrustedText,
  toLangHint,
  wrapUntrustedText,
  type ToolExecutionContext,
} from './sessionContext.js';

export class QueryHandlers {
  constructor(
    private readonly catalog: CatalogRepository,
    private readonly conn: DbConnection,
  ) {}

  async findCustomer(ctx: ToolExecutionContext, query: string): Promise<ToolResult> {
    const res = await this.catalog.findCustomers(ctx.merchantId, query);
    if (res.status === 'MATCHED') {
      const c = res.match.entity;
      return {
        ok: true,
        data: {
          status: 'MATCHED',
          customer_id: c.id,
          display_name: wrapUntrustedText(c.displayName),
          balance_paise: c.balancePaise,
          credit_limit_paise: c.creditLimitPaise,
          confidence: Number(res.match.score.toFixed(2)),
        },
        speakable: `${sanitizeUntrustedText(c.displayName)} mil gaye, baaki ${formatINR(c.balancePaise)} hai.`,
        lang_hint: toLangHint(c.preferredLang),
      };
    }
    if (res.status === 'AMBIGUOUS' || res.status === 'LOW_CONFIDENCE') {
      const opts = res.options.map((o) => ({
        id: o.entity.id,
        name: wrapUntrustedText(o.entity.displayName),
        score: Number(o.score.toFixed(2)),
      }));
      const names = res.options
        .map((o) => sanitizeUntrustedText(o.entity.displayName))
        .join(' ya ');
      return {
        ok: true,
        data: { status: res.status, options: opts },
        speakable: `Kripya batayein: ${names}?`,
        lang_hint: 'hinglish',
      };
    }
    throw new DomainError({
      code: 'ENTITY_NOT_FOUND',
      safeMessage: `No customer matched "${sanitizeUntrustedText(query)}".`,
      speakable: `"${sanitizeUntrustedText(query)}" naam ka koi grahak nahi mila.`,
      langHint: 'hinglish',
    });
  }

  async findItem(ctx: ToolExecutionContext, query: string): Promise<ToolResult> {
    const res = await this.catalog.findItems(ctx.merchantId, query);
    if (res.status === 'MATCHED') {
      const item = res.match.entity;
      return {
        ok: true,
        data: {
          status: 'MATCHED',
          item_id: item.id,
          display_name: wrapUntrustedText(item.displayName),
          unit: item.unit,
          unit_price_paise: item.unitPricePaise,
          stock_qty: formatQuantityDisplay(item.stockQtyMilli),
        },
        speakable: `${sanitizeUntrustedText(item.displayName)} ${formatINR(item.unitPricePaise)} per ${item.unit}, stock ${formatQuantityDisplay(item.stockQtyMilli)} ${item.unit}.`,
        lang_hint: 'hinglish',
      };
    }
    if (res.status === 'AMBIGUOUS' || res.status === 'LOW_CONFIDENCE') {
      const names = res.options
        .map((o) => sanitizeUntrustedText(o.entity.displayName))
        .join(' ya ');
      return {
        ok: true,
        data: {
          status: res.status,
          options: res.options.map((o) => ({
            id: o.entity.id,
            name: wrapUntrustedText(o.entity.displayName),
          })),
        },
        speakable: `Kaun sa samaan chahiye: ${names}?`,
        lang_hint: 'hinglish',
      };
    }
    throw new DomainError({
      code: 'ENTITY_NOT_FOUND',
      safeMessage: `No item matched "${sanitizeUntrustedText(query)}".`,
      speakable: `"${sanitizeUntrustedText(query)}" samaan list mein nahi mila.`,
      langHint: 'hinglish',
    });
  }

  async getCustomerBalance(ctx: ToolExecutionContext, customerId: string): Promise<ToolResult> {
    const c = await this.catalog.getCustomerById(ctx.merchantId, customerId);
    if (!c) {
      throw new DomainError({
        code: 'ENTITY_NOT_FOUND',
        safeMessage: 'Customer not found.',
        speakable: 'Grahak nahi mila.',
        langHint: 'hinglish',
      });
    }
    return {
      ok: true,
      data: {
        customer_id: c.id,
        display_name: wrapUntrustedText(c.displayName),
        balance_paise: c.balancePaise,
        credit_limit_paise: c.creditLimitPaise,
      },
      speakable: `${sanitizeUntrustedText(c.displayName)} ka baaki ${formatINR(c.balancePaise)} hai.`,
      lang_hint: toLangHint(c.preferredLang),
    };
  }

  async checkStock(ctx: ToolExecutionContext, itemId: string): Promise<ToolResult> {
    const item = await this.catalog.getItemStockById(ctx.merchantId, itemId);
    if (!item) {
      throw new DomainError({
        code: 'ENTITY_NOT_FOUND',
        safeMessage: 'Item not found.',
        speakable: 'Samaan nahi mila.',
        langHint: 'hinglish',
      });
    }
    const qtyText = formatQuantityDisplay(item.stockQtyMilli);
    return {
      ok: true,
      data: {
        item_id: item.id,
        display_name: wrapUntrustedText(item.displayName),
        unit: item.unit,
        stock_qty: qtyText,
        low_stock: item.stockQtyMilli <= item.reorderLevelMilli,
      },
      speakable: `${sanitizeUntrustedText(item.displayName)} ka stock ${qtyText} ${item.unit} hai.`,
      lang_hint: 'hinglish',
    };
  }

  async getDailySummary(ctx: ToolExecutionContext): Promise<ToolResult> {
    const rows = await this.conn.rawQuery<{
      entry_type: string;
      cnt: string | number;
      total: string | number;
    }>(
      `SELECT entry_type, COUNT(*) AS cnt, COALESCE(SUM(amount_paise), 0) AS total
       FROM ledger_entries
       WHERE merchant_id = $1 AND created_at >= CURRENT_DATE
       GROUP BY entry_type`,
      [ctx.merchantId],
    );

    let salesPaise = 0;
    let paymentsPaise = 0;
    let txCount = 0;
    for (const r of rows) {
      txCount += toInt(r.cnt);
      if (r.entry_type === 'CREDIT_SALE') salesPaise += toInt(r.total);
      if (r.entry_type === 'PAYMENT_RECEIVED') paymentsPaise += Math.abs(toInt(r.total));
    }
    return {
      ok: true,
      data: {
        tx_count: txCount,
        credit_sales_paise: salesPaise,
        payments_received_paise: paymentsPaise,
      },
      speakable: `Aaj kul ${txCount} entries hui: ${formatINR(salesPaise)} udhaar aur ${formatINR(paymentsPaise)} vasooli.`,
      lang_hint: 'hinglish',
    };
  }
}
