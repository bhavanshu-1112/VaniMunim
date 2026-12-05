import { randomUUID } from 'node:crypto';
import { estimateUsageCostUsdMicros } from '../../../config/pricing.js';
import { toInt, type DbConnection } from '../connection.js';

export interface DashboardMetrics {
  transactionsCompleted: number;
  totalWorkflows: number;
  automationRatePct: number;
  avgTimePerEntrySec: number;
  manualBaselineSec: number;
  errorsAvoided: {
    correctionsApplied: number;
    approvalsCaught: number;
    reversalsHandled: number;
    total: number;
  };
  languageMix: Record<string, number>;
  totalSpendUsd: number;
  costPerTransactionUsd: number;
  dailyLiveMinutes: number;
}

export class UsageMetricsRepository {
  constructor(private readonly conn: DbConnection) {}

  async recordUsage(params: {
    merchantId: string;
    sessionId: string;
    audioSeconds: number;
    inputTokens: number;
    outputTokens: number;
  }): Promise<number> {
    const costMicros = estimateUsageCostUsdMicros(params);
    await this.conn.db
      .insertInto('usage_metrics')
      .values({
        id: `um-${randomUUID()}`,
        merchant_id: params.merchantId,
        session_id: params.sessionId,
        audio_seconds: params.audioSeconds.toFixed(2),
        input_tokens: params.inputTokens,
        output_tokens: params.outputTokens,
        estimated_cost_usd_micros: costMicros,
      })
      .execute();
    return costMicros;
  }

  async getCumulativeSpendAndDailyMinutes(merchantId: string): Promise<{
    totalSpendUsd: number;
    dailyLiveMinutes: number;
  }> {
    const allRows = await this.conn.db
      .selectFrom('usage_metrics')
      .select(['estimated_cost_usd_micros', 'audio_seconds', 'recorded_at'])
      .where('merchant_id', '=', merchantId)
      .execute();

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    let totalMicros = 0;
    let dailySeconds = 0;
    for (const r of allRows) {
      totalMicros += toInt(r.estimated_cost_usd_micros);
      const dt = r.recorded_at instanceof Date ? r.recorded_at : new Date(r.recorded_at);
      if (dt >= startOfDay) {
        dailySeconds += Number(r.audio_seconds);
      }
    }
    return {
      totalSpendUsd: Number((totalMicros / 1_000_000).toFixed(6)),
      dailyLiveMinutes: Number((dailySeconds / 60).toFixed(2)),
    };
  }

  async getDashboardMetrics(merchantId: string): Promise<DashboardMetrics> {
    const workflows = await this.conn.db
      .selectFrom('workflows')
      .select(['state', 'created_at', 'committed_at'])
      .where('merchant_id', '=', merchantId)
      .execute();

    const steps = await this.conn.db
      .selectFrom('workflow_steps')
      .innerJoin('workflows', 'workflows.id', 'workflow_steps.workflow_id')
      .select(['workflow_steps.action', 'workflow_steps.is_exception'])
      .where('workflows.merchant_id', '=', merchantId)
      .execute();

    const customers = await this.conn.db
      .selectFrom('customers')
      .select(['preferred_lang'])
      .where('merchant_id', '=', merchantId)
      .execute();

    const committed = workflows.filter((w) => w.state === 'COMMITTED');
    const reversed = workflows.filter((w) => w.state === 'REVERSED');
    let totalDurationSec = 0;
    for (const w of committed) {
      const start = w.created_at instanceof Date ? w.created_at : new Date(w.created_at);
      const end = w.committed_at ? new Date(w.committed_at) : start;
      totalDurationSec += Math.max(2, (end.getTime() - start.getTime()) / 1000);
    }

    const correctionsApplied = steps.filter((s) => s.action.includes('REVISE')).length;
    const approvalsCaught = steps.filter((s) => s.is_exception).length;
    const reversalsHandled = reversed.length;

    const languageMix: Record<string, number> = {};
    for (const c of customers) {
      languageMix[c.preferred_lang] = (languageMix[c.preferred_lang] ?? 0) + 1;
    }

    const spend = await this.getCumulativeSpendAndDailyMinutes(merchantId);
    const txCount = committed.length;
    return {
      transactionsCompleted: txCount,
      totalWorkflows: workflows.length,
      automationRatePct:
        workflows.length > 0 ? Math.round((txCount / workflows.length) * 100) : 100,
      avgTimePerEntrySec: txCount > 0 ? Number((totalDurationSec / txCount).toFixed(1)) : 6.5,
      manualBaselineSec: 45,
      errorsAvoided: {
        correctionsApplied,
        approvalsCaught,
        reversalsHandled,
        total: correctionsApplied + approvalsCaught + reversalsHandled,
      },
      languageMix,
      totalSpendUsd: spend.totalSpendUsd,
      costPerTransactionUsd:
        txCount > 0 ? Number((spend.totalSpendUsd / txCount).toFixed(5)) : 0.0012,
      dailyLiveMinutes: spend.dailyLiveMinutes,
    };
  }
}
