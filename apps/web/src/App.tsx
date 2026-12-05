import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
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

const TimelineView = lazy(() =>
  import('./components/TimelineView.js').then((m) => ({ default: m.TimelineView })),
);
const ApprovalsView = lazy(() =>
  import('./components/ApprovalsView.js').then((m) => ({ default: m.ApprovalsView })),
);
const DashboardView = lazy(() =>
  import('./components/DashboardView.js').then((m) => ({ default: m.DashboardView })),
);

type ActiveTab = 'counter' | 'timeline' | 'approvals' | 'dashboard' | 'statements';

function classifyMicError(err: unknown): string {
  if (err instanceof Error) {
    if (err.message === 'NO_MIC_DEVICE' || err.name === 'NotFoundError') {
      return 'No microphone detected. You can use the keyboard text input below.';
    }
    if (err.name === 'NotAllowedError' || err.name === 'SecurityError') {
      return 'Microphone permission was denied. Allow mic access or use keyboard text input below.';
    }
  }
  return 'Could not start microphone or voice stream. Use keyboard text input below.';
}

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [tab, setTab] = useState<ActiveTab>('counter');

  const [agentStatus, setAgentStatus] = useState<AgentStatus>('IDLE');
  const [micActive, setMicActive] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [noiseLevel, setNoiseLevel] = useState<'QUIET' | 'MODERATE' | 'HIGH'>('QUIET');
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [p50LatencyMs, setP50LatencyMs] = useState<number | null>(null);
  const [captions, setCaptions] = useState<CaptionLine[]>([]);
  const [proposal, setProposal] = useState<ProposalSnapshot | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const connectPromiseRef = useRef<Promise<WebSocket> | null>(null);
  const audioRef = useRef<VoiceAudioEngine | null>(null);
  const audioMutedRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);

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
    if (connectPromiseRef.current) return connectPromiseRef.current;
    const promise = (async (): Promise<WebSocket> => {
      try {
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
              getAudio: () => (audioMutedRef.current ? null : audioRef.current),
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
          ws.onopen = () => {
            wsRef.current = ws;
            resolve();
          };
          ws.onerror = () => reject(new Error('WebSocket connection failed'));
        });
        return ws;
      } finally {
        connectPromiseRef.current = null;
      }
    })();
    connectPromiseRef.current = promise;
    return promise;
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
      setMicError(classifyMicError(err));
      setMicActive(false);
    }
  }

  function toggleMute() {
    if (!audioRef.current) audioRef.current = new VoiceAudioEngine();
    const next = !audioMuted;
    audioMutedRef.current = next;
    setAudioMuted(next);
    if (next) audioRef.current.flushPlayback();
  }

  async function sendWsControl(msg: Record<string, unknown>) {
    setMicError(null);
    try {
      const ws = await ensureWsConnected();
      ws.send(JSON.stringify(msg));
    } catch (err) {
      setMicError('Connection interrupted. Please retry in a moment.');
      throw err;
    }
  }

  function renderMainContent() {
    if (!authChecked) return <p>Loading session...</p>;
    if (!user) {
      return (
        <LoginView
          onSuccess={(u) => {
            setUser(u);
            setTimeout(() => mainRef.current?.focus(), 0);
          }}
        />
      );
    }
    if (tab === 'counter') {
      return (
        <CounterView
          agentStatus={agentStatus}
          micActive={micActive}
          audioMuted={audioMuted}
          micError={micError}
          noiseLevel={noiseLevel}
          lastLatencyMs={lastLatencyMs}
          p50LatencyMs={p50LatencyMs}
          captions={captions}
          proposal={proposal}
          onToggleMic={() => void toggleMic()}
          onToggleMute={toggleMute}
          onSendText={(text) => sendWsControl({ type: 'text_input', text })}
          onTapConfirm={(id) => void sendWsControl({ type: 'tap_confirm', proposalId: id })}
          onTapCancel={(id) => void sendWsControl({ type: 'tap_cancel', proposalId: id })}
          onTapUndo={() => void sendWsControl({ type: 'tap_undo' })}
        />
      );
    }
    if (tab === 'timeline') {
      return (
        <Suspense fallback={<p>Loading timeline...</p>}>
          <TimelineView />
        </Suspense>
      );
    }
    if (tab === 'approvals') {
      return (
        <Suspense fallback={<p>Loading approvals...</p>}>
          <ApprovalsView role={user.role} />
        </Suspense>
      );
    }
    if (tab === 'dashboard') {
      return (
        <Suspense fallback={<p>Loading dashboard...</p>}>
          <DashboardView lastLatencyMs={lastLatencyMs} p50LatencyMs={p50LatencyMs} />
        </Suspense>
      );
    }
    return (
      <section className="card">
        <h1 style={{ marginTop: 0, fontSize: '1.4rem' }}>{tab[0]!.toUpperCase() + tab.slice(1)}</h1>
        <p>View implemented in M8/M11.</p>
      </section>
    );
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
                  setTimeout(() => mainRef.current?.focus(), 0);
                });
              }}
            >
              Sign Out
            </button>
          </nav>
        )}
      </header>

      <main id="main-content" ref={mainRef} tabIndex={-1}>
        {renderMainContent()}
      </main>
    </div>
  );
}
