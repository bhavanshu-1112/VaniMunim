import { useCallback, useEffect, useRef, useState } from 'react';
import type { UserRole } from '@vanimunim/shared';
import {
  detectTextLang,
  fetchPendingApprovals,
  formatINRPaise,
  submitApprovalDecision,
  type PendingApprovalItem,
} from '../api/client.js';

interface ApprovalsViewProps {
  role: UserRole;
}

export function ApprovalsView({ role }: ApprovalsViewProps) {
  const [approvals, setApprovals] = useState<PendingApprovalItem[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const items = await fetchPendingApprovals();
      setApprovals(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load approvals');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(id: string, decision: 'APPROVED' | 'REJECTED') {
    setError(null);
    setStatusMsg(null);
    try {
      await submitApprovalDecision(id, decision, notes[id]);
      setStatusMsg(`Approval ${decision.toLowerCase()} successfully.`);
      await load();
      headingRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision failed');
    }
  }

  return (
    <section className="card" aria-labelledby="approvals-heading" data-testid="approvals-panel">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '0.75rem',
        }}
      >
        <h1
          id="approvals-heading"
          ref={headingRef}
          tabIndex={-1}
          style={{ margin: 0, fontSize: '1.4rem' }}
        >
          Owner Approvals
        </h1>
        <button type="button" className="btn" disabled={loading} onClick={() => void load()}>
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {role !== 'owner' && (
        <p role="status" className="badge badge-warn">
          Signed in as shopkeeper. Only an owner PIN session can approve or reject exceptions.
        </p>
      )}

      <div role="status" aria-live="polite" aria-atomic="true">
        {statusMsg && (
          <p className="badge" style={{ marginBottom: '0.75rem' }}>
            {statusMsg}
          </p>
        )}
      </div>
      <div role="alert" aria-live="assertive">
        {error && <p style={{ color: 'var(--danger)', fontWeight: 600 }}>{error}</p>}
      </div>

      {approvals.length === 0 ? (
        <p style={{ color: 'var(--text-muted)' }}>No pending owner approvals right now.</p>
      ) : (
        <div style={{ display: 'grid', gap: '0.75rem' }}>
          {approvals.map((apr) => (
            <article key={apr.id} className="caption-item" data-testid="approval-card">
              <p style={{ margin: '0 0 0.4rem' }}>
                <strong>Customer:</strong>{' '}
                <span lang={detectTextLang(apr.customerName)}>{apr.customerName}</span> —{' '}
                <strong>{formatINRPaise(apr.totalPaise)}</strong>
              </p>
              <p style={{ margin: '0 0 0.4rem' }}>
                <span className="badge badge-warn">
                  Reason: <span lang={detectTextLang(apr.reason)}>{apr.reason}</span>
                </span>
              </p>
              {apr.readbackText && (
                <p style={{ margin: '0 0 0.5rem', color: 'var(--text-muted)' }}>
                  <span lang={detectTextLang(apr.readbackText)}>{apr.readbackText}</span>
                </p>
              )}
              <div style={{ marginBottom: '0.5rem' }}>
                <label htmlFor={`note-${apr.id}`} className="sr-only">
                  Decision note for {apr.customerName}
                </label>
                <input
                  id={`note-${apr.id}`}
                  type="text"
                  className="text-input"
                  style={{ width: '100%' }}
                  placeholder="Optional owner note..."
                  value={notes[apr.id] ?? ''}
                  onChange={(e) => setNotes((prev) => ({ ...prev, [apr.id]: e.target.value }))}
                  disabled={role !== 'owner'}
                />
              </div>
              <div className="proposal-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={role !== 'owner'}
                  aria-label={`Approve ${apr.customerName} for ${formatINRPaise(apr.totalPaise)}`}
                  onClick={() => void decide(apr.id, 'APPROVED')}
                >
                  Approve
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={role !== 'owner'}
                  aria-label={`Reject ${apr.customerName} for ${formatINRPaise(apr.totalPaise)}`}
                  onClick={() => void decide(apr.id, 'REJECTED')}
                >
                  Reject
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
