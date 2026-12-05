import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APP_NAME,
  type AgentStatus,
  type ProposalSnapshot,
  type ServerWsEvent,
} from '@vanimunim/shared';
import { fetchMe, logoutSession, requestWsTicket, type AuthUser } from './api/client.js';
import { applyServerWsEvent } from './api/wsEvents.js';
import { VoiceAudioEngine } from './audio/audioEngine.js';
import { CounterView, type CaptionLine } from './components/CounterView.js';
import { LoginView } from './components/LoginView.js';

type ActiveTab = 'counter' | 'timeline' | 'approvals' | 'dashboard' | 'statements';

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [tab, setTab] = useState<ActiveTab>('counter');

  const [agentStatus, setAgentStatus] = useState<AgentStatus>('IDLE');
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [noiseLevel, setNoiseLevel] = useState<'QUIET' | 'MODERATE' | 'HIGH'>('QUIET');
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [p50LatencyMs, setP50LatencyMs] = useState<number | null>(null);
  const [captions, setCaptions] = useState<CaptionLine[]>([]);
  const [proposal, setProposal] = useState<ProposalSnapshot | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const audioRef = useRef<VoiceAudioEngine | null>(null);
  const sessionIdRef = useRef<string | null>(null);

  useEffect(() => {
    void fetchMe().then((u) => {
      setUser(u);
      setAuthChecked(true);
    });
  }, []);

  const ensureWsConnected = useCallback(async () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      return wsRef.current;
    }
    const ticket = await requestWsTicket();
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const resume = sessionIdRef.current
      ? `&resumeSessionId=${encodeURIComponent(sessionIdRef.current)}`
      : '';
    const ws = new WebSocket(
      `${proto}//${window.location.host}/ws?ticket=${encodeURIComponent(ticket)}${resume}`,
    );
    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as ServerWsEvent;
        applyServerWsEvent(parsed, {
          setSessionId: (id) => {
            sessionIdRef.current = id;
          },
          setAgentStatus,
          setCaptions,
          setProposal,
          setLastLatencyMs,
          setP50LatencyMs,
          getAudio: () => audioRef.current,
        });
      } catch {
        // ignore malformed event
      }
    };
    ws.onclose = () => {
      wsRef.current = null;
      setAgentStatus('IDLE');
    };
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error('WebSocket connection failed'));
    });
    wsRef.current = ws;
    return ws;
  }, []);

  useEffect(() => {
    if (!user) return;
    void ensureWsConnected().catch(() => {});
    return () => {
      wsRef.current?.close();
      audioRef.current?.dispose();
    };
  }, [user, ensureWsConnected]);

  async function toggleMic() {
    if (!audioRef.current) audioRef.current = new VoiceAudioEngine();
    if (micActive) {
      audioRef.current.stopMic();
      setMicActive(false);
      wsRef.current?.send(JSON.stringify({ type: 'audio_end' }));
      return;
    }
    setMicError(null);
    try {
      const ws = await ensureWsConnected();
      await audioRef.current.startMic((b64, seq, rms) => {
        setNoiseLevel(rms > 0.25 ? 'HIGH' : rms > 0.08 ? 'MODERATE' : 'QUIET');
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'audio_chunk', dataBase64: b64, seq }));
        }
      });
      setMicActive(true);
    } catch (err) {
      const isNoMic = err instanceof Error && err.message === 'NO_MIC_DEVICE';
      setMicError(
        isNoMic
          ? 'No microphone detected. You can use the keyboard text input below.'
          : 'Microphone permission was denied or unavailable. Use keyboard text input below.',
      );
      setMicActive(false);
    }
  }

  async function sendWsControl(msg: Record<string, unknown>) {
    const ws = await ensureWsConnected();
    ws.send(JSON.stringify(msg));
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="topbar">
        <div>
          <strong style={{ fontSize: '1.2rem' }}>{APP_NAME}</strong>{' '}
          {user && (
            <span className="badge">
              {user.name} ({user.role})
            </span>
          )}
        </div>
        {user && (
          <nav className="nav-tabs" aria-label="Primary navigation">
            {(['counter', 'timeline', 'approvals', 'dashboard', 'statements'] as ActiveTab[]).map(
              (t) => (
                <button
                  key={t}
                  type="button"
                  className={`btn ${tab === t ? 'btn-active' : ''}`}
                  onClick={() => setTab(t)}
                  aria-current={tab === t ? 'page' : undefined}
                >
                  {t[0]!.toUpperCase() + t.slice(1)}
                </button>
              ),
            )}
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                void logoutSession().then(() => {
                  wsRef.current?.close();
                  setUser(null);
                });
              }}
            >
              Sign Out
            </button>
          </nav>
        )}
      </header>

      <main id="main-content">
        {!authChecked ? (
          <p>Loading session...</p>
        ) : !user ? (
          <LoginView onSuccess={(u) => setUser(u)} />
        ) : tab === 'counter' ? (
          <CounterView
            agentStatus={agentStatus}
            micActive={micActive}
            micError={micError}
            noiseLevel={noiseLevel}
            lastLatencyMs={lastLatencyMs}
            p50LatencyMs={p50LatencyMs}
            captions={captions}
            proposal={proposal}
            onToggleMic={() => void toggleMic()}
            onSendText={(text) => void sendWsControl({ type: 'text_input', text })}
            onTapConfirm={(id) => void sendWsControl({ type: 'tap_confirm', proposalId: id })}
            onTapCancel={(id) => void sendWsControl({ type: 'tap_cancel', proposalId: id })}
            onTapUndo={() => void sendWsControl({ type: 'tap_undo' })}
          />
        ) : (
          <section className="card">
            <h2>{tab[0]!.toUpperCase() + tab.slice(1)}</h2>
            <p>View implemented in M6/M8.</p>
          </section>
        )}
      </main>
    </div>
  );
}
