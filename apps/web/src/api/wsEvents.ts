import type { Dispatch, SetStateAction } from 'react';
import type { AgentStatus, ProposalSnapshot, ServerWsEvent } from '@vanimunim/shared';
import type { VoiceAudioEngine } from '../audio/audioEngine.js';
import type { CaptionLine } from '../components/CounterView.js';

export interface WsEventSetters {
  setSessionId: (id: string) => void;
  setAgentStatus: Dispatch<SetStateAction<AgentStatus>>;
  setCaptions: Dispatch<SetStateAction<CaptionLine[]>>;
  setProposal: Dispatch<SetStateAction<ProposalSnapshot | null>>;
  setLastLatencyMs: Dispatch<SetStateAction<number | null>>;
  setP50LatencyMs: Dispatch<SetStateAction<number | null>>;
  getAudio: () => VoiceAudioEngine | null;
}

function appendCaption(
  setCaptions: Dispatch<SetStateAction<CaptionLine[]>>,
  speaker: 'user' | 'agent',
  text: string,
  timestampMs: number,
) {
  setCaptions((prev) => [
    ...prev.slice(-40),
    { id: `${speaker}-${timestampMs}-${Math.random()}`, speaker, text, timestampMs },
  ]);
}

type EventType = ServerWsEvent['type'];
type HandlerMap = {
  [K in EventType]?: (evt: Extract<ServerWsEvent, { type: K }>, s: WsEventSetters) => void;
};

const EVENT_HANDLERS: HandlerMap = {
  session_ready: (evt, s) => s.setSessionId(evt.sessionId),
  agent_status: (evt, s) => s.setAgentStatus(evt.status),
  transcript: (evt, s) => {
    if (evt.isFinal) appendCaption(s.setCaptions, evt.speaker, evt.text, evt.timestampMs);
  },
  audio_chunk: (evt, s) => s.getAudio()?.playPcm24k(evt.dataBase64),
  interrupted: (_evt, s) => s.getAudio()?.flushPlayback(),
  proposal_updated: (evt, s) => s.setProposal(evt.proposal),
  latency_metric: (evt, s) => {
    if (evt.responseLatencyMs !== undefined) s.setLastLatencyMs(evt.responseLatencyMs);
    if (evt.p50ResponseMs !== undefined) s.setP50LatencyMs(evt.p50ResponseMs);
  },
  approval_outcome: (evt, s) => appendCaption(s.setCaptions, 'agent', evt.announcement, Date.now()),
  error: (evt, s) => appendCaption(s.setCaptions, 'agent', evt.speakable, Date.now()),
};

export function applyServerWsEvent(evt: ServerWsEvent, s: WsEventSetters): void {
  const handler = EVENT_HANDLERS[evt.type] as
    ((e: ServerWsEvent, setters: WsEventSetters) => void) | undefined;
  handler?.(evt, s);
}
