import { DomainError } from '../domain/index.js';
import type { DbConnection } from '../infrastructure/db/connection.js';
import { UsageMetricsRepository } from '../infrastructure/db/repositories/usageRepo.js';
import type { LiveSession } from '../infrastructure/live/types.js';

export type LiveAdapterMode = ReturnType<LiveSession['getMode']>;

export interface SpendBudgetSnapshot {
  spendCapUsd: number;
  dailyMinutesCap: number;
  totalSpendUsd: number;
  dailyLiveMinutes: number;
}

export function assertWithinSpendBudget(snapshot: SpendBudgetSnapshot): void {
  if (snapshot.totalSpendUsd >= snapshot.spendCapUsd) {
    throw new DomainError({
      code: 'SPEND_CAP_REACHED',
      safeMessage: `Cloud spend cap ($${snapshot.spendCapUsd.toFixed(2)}) reached. Using scripted/keyboard fallback.`,
      speakable:
        'Aaj ka cloud budget poora ho gaya hai. Kripya keyboard fallback ya offline mode use karein.',
      langHint: 'hinglish',
    });
  }
  if (snapshot.dailyLiveMinutes >= snapshot.dailyMinutesCap) {
    throw new DomainError({
      code: 'SPEND_CAP_REACHED',
      safeMessage: `Daily live voice cap (${snapshot.dailyMinutesCap} min) reached. Using keyboard fallback.`,
      speakable: 'Aaj ka live voice limit poora ho gaya hai. Kripya type karke entry karein.',
      langHint: 'hinglish',
    });
  }
}

export function parseBudgetCap(raw: string | undefined, defaultCap: number): number {
  if (raw === undefined || raw.trim() === '') return defaultCap;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0; // fail closed on invalid cap config
  return parsed;
}

export async function enforceLiveSpendGuard(
  conn: DbConnection,
  merchantId: string,
  adapterMode: LiveAdapterMode,
): Promise<void> {
  if (adapterMode === 'scripted' && process.env.FORCE_SPEND_GUARD !== 'true') {
    return;
  }
  const spendCapUsd = parseBudgetCap(process.env.SPEND_CAP_USD, 15);
  const dailyMinutesCap = parseBudgetCap(process.env.DAILY_LIVE_MINUTES_CAP, 60);
  const usageRepo = new UsageMetricsRepository(conn);
  const current = await usageRepo.getCumulativeSpendAndDailyMinutes(merchantId);
  assertWithinSpendBudget({
    spendCapUsd,
    dailyMinutesCap,
    totalSpendUsd: current.totalSpendUsd,
    dailyLiveMinutes: current.dailyLiveMinutes,
  });
}
