import { formatINR } from '../domain/index.js';
import { toInt, type DbConnection } from '../infrastructure/db/connection.js';

export interface CustomerStatementItem {
  customerId: string;
  displayName: string;
  preferredLang: string;
  balancePaise: number;
  creditLimitPaise: number;
  recentTxCount: number;
  shareMessage: string;
}

export interface StatementsOverview {
  eodSummaryText: string;
  creditTodayPaise: number;
  paymentsTodayPaise: number;
  pendingApprovalsCount: number;
  statements: CustomerStatementItem[];
}

function formatShareText(
  displayName: string,
  lang: string,
  balancePaise: number,
  recentCount: number,
): string {
  const amt = formatINR(balancePaise);
  if (lang === 'hi') {
    return `नमस्ते ${displayName} जी, आपका आज का कुल उधार बकाया ${amt} है (हाल के लेन-देन: ${recentCount})। कृपया सुविधा अनुसार भुगतान करें। — वानीमुनीम किराना`;
  }
  if (lang === 'ta') {
    return `வணக்கம் ${displayName}, உங்கள் தற்போதைய கடன் நிலுவை ${amt} (சமீபத்திய பதிவுகள்: ${recentCount}). வசதிப்படி செலுத்தவும். — வாணிமுனிம் கடை`;
  }
  if (lang === 'hinglish' || lang === 'tanglish') {
    return `Namaste ${displayName}, aapka total udhaar balance ${amt} hai (${recentCount} recent entries). Kripya subidha ke hisab se jama kar dein. — VaniMunim Kirana`;
  }
  return `Hello ${displayName}, your current khata balance is ${amt} (${recentCount} recent entries). Thank you. — VaniMunim Kirana`;
}

export async function getStatementsOverview(
  conn: DbConnection,
  merchantId: string,
): Promise<StatementsOverview> {
  const customers = await conn.db
    .selectFrom('customers')
    .select(['id', 'display_name', 'preferred_lang', 'balance_paise', 'credit_limit_paise'])
    .where('merchant_id', '=', merchantId)
    .orderBy('balance_paise', 'desc')
    .execute();

  const ledger = await conn.db
    .selectFrom('ledger_entries')
    .select(['customer_id', 'entry_type', 'amount_paise'])
    .where('merchant_id', '=', merchantId)
    .execute();

  const approvals = await conn.db
    .selectFrom('approvals')
    .select(['id'])
    .where('merchant_id', '=', merchantId)
    .where('status', '=', 'PENDING')
    .execute();

  const countByCust = new Map<string, number>();
  let creditTodayPaise = 0;
  let paymentsTodayPaise = 0;
  for (const row of ledger) {
    countByCust.set(row.customer_id, (countByCust.get(row.customer_id) ?? 0) + 1);
    const amt = Math.abs(toInt(row.amount_paise));
    if (row.entry_type === 'CREDIT_SALE') creditTodayPaise += amt;
    if (row.entry_type === 'PAYMENT_RECEIVED') paymentsTodayPaise += amt;
  }

  const statements: CustomerStatementItem[] = customers.map((c) => {
    const bal = toInt(c.balance_paise);
    const recentTxCount = countByCust.get(c.id) ?? 0;
    return {
      customerId: c.id,
      displayName: c.display_name,
      preferredLang: c.preferred_lang,
      balancePaise: bal,
      creditLimitPaise: toInt(c.credit_limit_paise),
      recentTxCount,
      shareMessage: formatShareText(c.display_name, c.preferred_lang, bal, recentTxCount),
    };
  });

  const eodSummaryText = `Aaj ka hisaab: kul ${formatINR(creditTodayPaise)} ka udhaar likha gaya, ${formatINR(paymentsTodayPaise)} vasooli jama hui, aur ${approvals.length} owner approvals pending hain.`;
  return {
    eodSummaryText,
    creditTodayPaise,
    paymentsTodayPaise,
    pendingApprovalsCount: approvals.length,
    statements,
  };
}
