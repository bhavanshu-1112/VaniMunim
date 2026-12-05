import type { ProposalSnapshot } from '@vanimunim/shared';
import { detectTextLang, formatINRPaise } from '../api/client.js';

interface ProposalCardProps {
  proposal: ProposalSnapshot | null;
  onTapConfirm: (proposalId: string) => void;
  onTapCancel: (proposalId: string) => void;
  onTapUndo: () => void;
}

export function ProposalCard({
  proposal,
  onTapConfirm,
  onTapCancel,
  onTapUndo,
}: ProposalCardProps) {
  return (
    <section className="card" aria-labelledby="proposal-heading" data-testid="proposal-card">
      <h2 id="proposal-heading" style={{ marginTop: 0 }}>
        Current Proposal
      </h2>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {proposal
          ? `Proposal status ${proposal.state}, total ${formatINRPaise(proposal.totalPaise)}`
          : 'No active proposal'}
      </div>
      {!proposal ? (
        <div>
          <p style={{ color: 'var(--text-muted)' }}>
            No active proposal. Say an item and customer to generate a read-back proposal.
          </p>
          <div className="proposal-actions">
            <button type="button" className="btn" onClick={onTapUndo}>
              Undo Last Entry
            </button>
          </div>
        </div>
      ) : (
        <div>
          <p>
            <strong>Status:</strong>{' '}
            <span className="badge" data-testid="proposal-state">
              {proposal.state}
            </span>
          </p>
          {proposal.customerName && (
            <p>
              <strong>Customer:</strong>{' '}
              <span lang={detectTextLang(proposal.customerName)}>{proposal.customerName}</span>
            </p>
          )}
          {proposal.lines.length > 0 && (
            <ul>
              {proposal.lines.map((l) => (
                <li key={l.itemId}>
                  {l.quantityDisplay} {l.unit}{' '}
                  <span lang={detectTextLang(l.itemName)}>{l.itemName}</span> —{' '}
                  {formatINRPaise(l.lineTotalPaise)}
                </li>
              ))}
            </ul>
          )}
          <p>
            <strong>Total:</strong> {formatINRPaise(proposal.totalPaise)}
          </p>
          {proposal.balanceAfterPaise !== null && (
            <p>
              <strong>Balance After:</strong> {formatINRPaise(proposal.balanceAfterPaise)}
            </p>
          )}
          <p>
            <strong>Read-back:</strong>{' '}
            <span lang={detectTextLang(proposal.readbackText ?? '')}>{proposal.readbackText}</span>
          </p>
          <div className="proposal-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onTapConfirm(proposal.workflowId)}
              disabled={proposal.state !== 'AWAITING_CONFIRMATION'}
            >
              Confirm
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => document.getElementById('counter-text-input')?.focus()}
              disabled={proposal.state !== 'AWAITING_CONFIRMATION'}
              aria-label="Correct proposal using text input"
            >
              Correct
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => onTapCancel(proposal.workflowId)}
              disabled={proposal.state !== 'AWAITING_CONFIRMATION'}
            >
              Cancel
            </button>
            <button type="button" className="btn" onClick={onTapUndo}>
              Undo Last
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
