import { useCallback, useEffect, useState } from 'react';
import {
  fetchWorkflowSteps,
  fetchWorkflows,
  formatINRPaise,
  type WorkflowListItem,
  type WorkflowStepItem,
} from '../api/client.js';

export function TimelineView() {
  const [workflows, setWorkflows] = useState<WorkflowListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [steps, setSteps] = useState<WorkflowStepItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadWorkflows = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const list = await fetchWorkflows();
      setWorkflows(list);
      if (list[0] && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workflows');
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    void loadWorkflows();
  }, [loadWorkflows]);

  useEffect(() => {
    if (!selectedId) return;
    void fetchWorkflowSteps(selectedId)
      .then(setSteps)
      .catch(() => setSteps([]));
  }, [selectedId]);

  return (
    <div className="counter-grid">
      <section className="card" aria-labelledby="timeline-list-heading">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 id="timeline-list-heading" style={{ marginTop: 0, fontSize: '1.4rem' }}>
            Workflow History
          </h1>
          <button
            type="button"
            className="btn"
            disabled={loading}
            onClick={() => void loadWorkflows()}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
        <div role="alert" aria-live="assertive">
          {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
        </div>
        {workflows.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No workflows recorded yet.</p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.5rem' }}>
            {workflows.map((wf) => (
              <li key={wf.id}>
                <button
                  type="button"
                  className={`btn ${selectedId === wf.id ? 'btn-active' : ''}`}
                  style={{ width: '100%', justifyContent: 'space-between' }}
                  aria-pressed={selectedId === wf.id}
                  onClick={() => setSelectedId(wf.id)}
                >
                  <span>
                    {wf.type} — {formatINRPaise(wf.totalPaise)}
                  </span>
                  <span className="badge">{wf.state}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        className="card"
        aria-labelledby="timeline-steps-heading"
        data-testid="timeline-steps"
      >
        <h2 id="timeline-steps-heading" style={{ marginTop: 0 }}>
          Audit Steps
        </h2>
        {steps.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>
            Select a workflow to inspect its actor steps.
          </p>
        ) : (
          <ol style={{ paddingLeft: '1.25rem', display: 'grid', gap: '0.6rem' }}>
            {steps.map((s) => (
              <li
                key={s.id}
                className="caption-item"
                style={
                  s.is_exception
                    ? { borderColor: 'var(--accent)', background: 'var(--warn-bg)' }
                    : undefined
                }
              >
                <div
                  style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}
                >
                  <span className="badge">Actor: {s.actor_type}</span>
                  <strong>{s.action}</strong>
                  {s.is_exception && <span className="badge badge-warn">! Exception</span>}
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  {new Date(s.created_at).toLocaleTimeString()} • {s.duration_ms} ms
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
