import { useState, type FormEvent } from 'react';
import type { AgentStatus, ProposalSnapshot } from '@vanimunim/shared';
import { detectTextLang } from '../api/client.js';
import { ProposalCard } from './ProposalCard.js';

export interface CaptionLine {
  id: string;
  speaker: 'user' | 'agent';
  text: string;
  timestampMs: number;
}

interface CounterViewProps {
  agentStatus: AgentStatus;
  micActive: boolean;
  audioMuted: boolean;
  micError: string | null;
  noiseLevel: 'QUIET' | 'MODERATE' | 'HIGH';
  lastLatencyMs: number | null;
  p50LatencyMs: number | null;
  captions: CaptionLine[];
  proposal: ProposalSnapshot | null;
  onToggleMic: () => void;
  onToggleMute: () => void;
  onSendText: (text: string) => Promise<void>;
  onTapConfirm: (proposalId: string) => void;
  onTapCancel: (proposalId: string) => void;
  onTapUndo: () => void;
}

const STATUS_LABELS: Record<AgentStatus, string> = {
  IDLE: 'Idle — ready for voice or text',
  LISTENING: 'Listening — speak in Hinglish, Hindi, Tamil, or English',
  THINKING: 'Thinking — checking ledger & stock',
  SPEAKING: 'Speaking — read-back / confirmation',
  AWAITING_CONFIRMATION: 'Awaiting Confirmation — say haan or press Confirm',
  AWAITING_APPROVAL: 'Awaiting Owner Approval — second-device authorization needed',
  RECONNECTING: 'Reconnecting — preserving workflow state',
  ERROR: 'Error — please retry or use text fallback',
};

export function CounterView(props: CounterViewProps) {
  const [textInput, setTextInput] = useState('');

  async function submitText(e: FormEvent) {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) return;
    try {
      await props.onSendText(trimmed);
      setTextInput('');
    } catch {
      // Error surfaced via props.micError live region
    }
  }

  return (
    <div className="counter-grid">
      <section className="card" aria-labelledby="counter-heading">
        <h1 id="counter-heading" style={{ marginTop: 0, fontSize: '1.4rem' }}>
          Voice Counter
        </h1>

        <div className="mic-row">
          <button
            type="button"
            className={`btn mic-btn ${props.micActive ? 'btn-danger' : 'btn-primary'}`}
            onClick={props.onToggleMic}
            aria-pressed={props.micActive}
          >
            {props.micActive ? 'Stop Microphone' : 'Start Microphone'}
          </button>

          <button
            type="button"
            className="btn"
            onClick={props.onToggleMute}
            aria-pressed={props.audioMuted}
          >
            {props.audioMuted ? 'Unmute Audio' : 'Mute Audio'}
          </button>

          <div
            aria-live="polite"
            aria-atomic="true"
            className="badge"
            data-testid="agent-status-badge"
          >
            State: {STATUS_LABELS[props.agentStatus]}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <span
            className={`badge ${props.noiseLevel === 'HIGH' ? 'badge-warn' : ''}`}
            data-testid="noise-indicator"
          >
            Noise: {props.noiseLevel}
          </span>
          <span className="badge" data-testid="latency-badge">
            Latency: {props.lastLatencyMs !== null ? `${props.lastLatencyMs} ms` : '—'} (p50:{' '}
            {props.p50LatencyMs !== null ? `${props.p50LatencyMs} ms` : '—'})
          </span>
        </div>

        <div role="status" aria-live="polite" aria-atomic="true">
          {props.micError && (
            <div
              className="card"
              style={{
                background: 'var(--warn-bg)',
                color: 'var(--warn-text)',
                marginBottom: '0.75rem',
              }}
            >
              {props.micError}
            </div>
          )}
        </div>

        <h2 id="captions-heading" style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>
          Live Captions
        </h2>
        <div
          className="captions-log"
          role="log"
          aria-live="polite"
          aria-labelledby="captions-heading"
          tabIndex={0}
          data-testid="captions-log"
        >
          {props.captions.length === 0 && (
            <p style={{ color: 'var(--text-muted)', margin: 0 }}>
              Speak or type a kirana instruction below (e.g. &ldquo;Sharma ji ko 2 kilo chawal
              udhaar likh do&rdquo;).
            </p>
          )}
          {props.captions.map((c) => (
            <div key={c.id} className="caption-item">
              <strong>{c.speaker === 'user' ? 'You: ' : 'VaniMunim: '}</strong>
              <span lang={detectTextLang(c.text)}>{c.text}</span>
            </div>
          ))}
        </div>

        <form className="text-form" onSubmit={(e) => void submitText(e)}>
          <label htmlFor="counter-text-input" className="sr-only">
            Type instruction fallback
          </label>
          <input
            id="counter-text-input"
            type="text"
            className="text-input"
            placeholder="Type instruction (keyboard fallback)..."
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
          />
          <button type="submit" className="btn btn-primary">
            Send
          </button>
        </form>
      </section>

      <ProposalCard
        proposal={props.proposal}
        onTapConfirm={props.onTapConfirm}
        onTapCancel={props.onTapCancel}
        onTapUndo={props.onTapUndo}
      />
    </div>
  );
}
