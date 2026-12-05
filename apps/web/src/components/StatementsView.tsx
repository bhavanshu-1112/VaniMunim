import { useEffect, useState } from 'react';
import {
  detectTextLang,
  fetchStatementsOverview,
  formatINRPaise,
  type StatementsOverviewData,
} from '../api/client.js';

interface StatementsViewProps {
  onSpeakSummary: (text: string) => void;
}

export function StatementsView({ onSpeakSummary }: StatementsViewProps) {
  const [data, setData] = useState<StatementsOverviewData | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchStatementsOverview()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load statements'));
  }, []);

  async function copyMessage(customerId: string, customerName: string, msg: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(msg);
      }
      setCopiedId(customerId);
      setStatusMsg(`Copied shareable statement for ${customerName}.`);
      setTimeout(() => setCopiedId((prev) => (prev === customerId ? null : prev)), 2500);
    } catch {
      setStatusMsg(`Could not copy statement automatically for ${customerName}.`);
    }
  }

  return (
    <section className="card" aria-labelledby="statements-heading" data-testid="statements-view">
      <h1 id="statements-heading" style={{ marginTop: 0, fontSize: '1.4rem' }}>
        Khata Statements &amp; End-of-Day Summary
      </h1>
      <div role="alert" aria-live="assertive">
        {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
      </div>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {statusMsg}
      </div>
      {!data ? (
        <p>Loading statements...</p>
      ) : (
        <div>
          <div className="caption-item" style={{ marginBottom: '1rem' }}>
            <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>End-of-Day Spoken Summary</h2>
            <p lang={detectTextLang(data.eodSummaryText)}>{data.eodSummaryText}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span className="badge">Credit Issued: {formatINRPaise(data.creditTodayPaise)}</span>
              <span className="badge">
                Payments Received: {formatINRPaise(data.paymentsTodayPaise)}
              </span>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  onSpeakSummary(data.eodSummaryText);
                  setStatusMsg('End-of-day summary posted to Voice Counter.');
                }}
              >
                Announce EOD on Counter
              </button>
            </div>
            {statusMsg && (
              <p style={{ margin: '0.5rem 0 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                {statusMsg}
              </p>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {data.statements.slice(0, 10).map((s) => (
              <div key={s.customerId} className="caption-item">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                  }}
                >
                  <strong>
                    <span lang={detectTextLang(s.displayName)}>{s.displayName}</span> (
                    {s.preferredLang})
                  </strong>
                  <span>Balance: {formatINRPaise(s.balancePaise)}</span>
                </div>
                <p lang={detectTextLang(s.shareMessage)} style={{ margin: '0.5rem 0' }}>
                  {s.shareMessage}
                </p>
                <button
                  type="button"
                  className="btn"
                  aria-label={
                    copiedId === s.customerId
                      ? `Copied Shareable Statement for ${s.displayName}`
                      : `Copy Shareable Statement for ${s.displayName}`
                  }
                  onClick={() => void copyMessage(s.customerId, s.displayName, s.shareMessage)}
                >
                  {copiedId === s.customerId
                    ? 'Copied Shareable Statement'
                    : 'Copy Shareable Statement'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
