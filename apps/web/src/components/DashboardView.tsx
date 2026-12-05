import { useEffect, useState } from 'react';
import { fetchDashboardMetrics, type DashboardMetricsData } from '../api/client.js';

interface DashboardViewProps {
  lastLatencyMs: number | null;
  p50LatencyMs: number | null;
}

export function DashboardView({ lastLatencyMs, p50LatencyMs }: DashboardViewProps) {
  const [metrics, setMetrics] = useState<DashboardMetricsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchDashboardMetrics()
      .then(setMetrics)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load dashboard'));
  }, []);

  return (
    <section className="card" aria-labelledby="dashboard-heading" data-testid="dashboard-view">
      <h1 id="dashboard-heading" style={{ marginTop: 0, fontSize: '1.4rem' }}>
        Operations &amp; ROI Dashboard
      </h1>
      <div role="alert" aria-live="assertive">
        {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
      </div>
      {!metrics ? (
        <p>Loading metrics...</p>
      ) : (
        <div className="counter-grid">
          <div className="caption-item">
            <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Efficiency &amp; Latency</h2>
            <dl>
              <dt>Completed Transactions</dt>
              <dd>
                {metrics.transactionsCompleted} / {metrics.totalWorkflows} (
                {metrics.automationRatePct}%)
              </dd>
              <dt>Avg Entry Time vs Manual Baseline</dt>
              <dd>
                {metrics.avgTimePerEntrySec}s vs {metrics.manualBaselineSec}s manual
              </dd>
              <dt>Voice Latency (Last / p50)</dt>
              <dd>
                {lastLatencyMs ?? '—'} ms / {p50LatencyMs ?? '—'} ms
              </dd>
            </dl>
          </div>
          <div className="caption-item">
            <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>Safety &amp; Unit Economics</h2>
            <dl>
              <dt>Errors Avoided (Corrections / Exceptions / Undo)</dt>
              <dd>
                {metrics.errorsAvoided.total} ({metrics.errorsAvoided.correctionsApplied} /{' '}
                {metrics.errorsAvoided.approvalsCaught} / {metrics.errorsAvoided.reversalsHandled})
              </dd>
              <dt>Cost per Transaction (Est.)</dt>
              <dd>
                ${metrics.costPerTransactionUsd.toFixed(5)} (Total: $
                {metrics.totalSpendUsd.toFixed(4)})
              </dd>
              <dt>Language Mix (Customers)</dt>
              <dd>
                {Object.entries(metrics.languageMix)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(', ')}
              </dd>
            </dl>
          </div>
        </div>
      )}
    </section>
  );
}
