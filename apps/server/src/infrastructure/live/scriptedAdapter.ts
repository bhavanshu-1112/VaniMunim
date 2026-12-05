import type { LanguageHint } from '@vanimunim/shared';
import { planScriptedTurn } from './scriptedScenarios.js';
import type { LiveSession, LiveSessionCallbacks, LiveToolCallResponse } from './types.js';

function createSilentPcm24kChunk(durationMs = 40): string {
  const samples = Math.floor((24_000 * durationMs) / 1000);
  const buf = Buffer.alloc(samples * 2);
  // Subtle 440Hz low-amplitude sine so real AudioWorklet playback produces audible tone
  for (let i = 0; i < samples; i += 1) {
    const val = Math.round(Math.sin((2 * Math.PI * 440 * i) / 24_000) * 1800);
    buf.writeInt16LE(val, i * 2);
  }
  return buf.toString('base64');
}

export class ScriptedLiveAdapter implements LiveSession {
  private callbacks: LiveSessionCallbacks | null = null;
  private openProposalId: string | null = null;
  private isSpeaking = false;
  private activeSpeakTimer: NodeJS.Timeout | null = null;
  private bufferedTranscriptFromAudio = '';

  getMode(): 'scripted' {
    return 'scripted';
  }

  async connect(callbacks: LiveSessionCallbacks, resumeHandle?: string): Promise<void> {
    this.callbacks = callbacks;
    if (resumeHandle && resumeHandle.startsWith('proposal:')) {
      this.openProposalId = resumeHandle.slice('proposal:'.length);
    }
    callbacks.onSessionResumptionUpdate(
      this.openProposalId ? `proposal:${this.openProposalId}` : `scripted-handle-${Date.now()}`,
      true,
    );
  }

  sendAudioChunk(base64Pcm16k: string): void {
    // Allow scripted audio frames to trigger barge-in when speaking
    if (this.isSpeaking) {
      this.interruptSpeaking();
    }
    // Support embedded JSON scripted markers inside PCM-wrapped fixtures if present
    try {
      const decoded = Buffer.from(base64Pcm16k, 'base64').toString('utf8');
      if (decoded.startsWith('SCRIPTED_TEXT:')) {
        this.bufferedTranscriptFromAudio = decoded.slice('SCRIPTED_TEXT:'.length).trim();
      }
    } catch {
      // normal raw binary PCM audio frame
    }
  }

  sendAudioEnd(): void {
    if (this.bufferedTranscriptFromAudio) {
      const txt = this.bufferedTranscriptFromAudio;
      this.bufferedTranscriptFromAudio = '';
      this.sendText(txt);
    }
  }

  sendText(text: string, langHint?: LanguageHint): void {
    if (this.isSpeaking) {
      this.interruptSpeaking();
    }
    const cb = this.callbacks;
    if (!cb) return;

    const plan = planScriptedTurn(text, this.openProposalId);
    const effectiveLang = langHint ?? plan.langHint;
    cb.onInputTranscript(text, true, effectiveLang);

    if (plan.directReply) {
      this.emitAgentSpeech(plan.directReply, effectiveLang);
      return;
    }

    if (plan.toolCall) {
      const callId = `sc-${Date.now()}`;
      void cb.onToolCalls([{ id: callId, name: plan.toolCall.name, args: plan.toolCall.args }]);
    }
  }

  private updateOpenProposalState(resp: Record<string, unknown>): void {
    const state = typeof resp.state === 'string' ? resp.state : '';
    const wfId = typeof resp.workflow_id === 'string' ? resp.workflow_id : null;
    if (state === 'AWAITING_CONFIRMATION' && wfId) {
      this.openProposalId = wfId;
      return;
    }
    const terminalStates = new Set(['COMMITTED', 'CANCELLED', 'REVERSED', 'AWAITING_APPROVAL']);
    if (terminalStates.has(state)) {
      this.openProposalId = null;
    }
  }

  sendToolResponses(responses: LiveToolCallResponse[]): void {
    const cb = this.callbacks;
    const first = responses[0];
    if (!cb || !first) return;

    const resp = first.response;
    this.updateOpenProposalState(resp);

    const speakable =
      typeof resp.speakable === 'string' ? resp.speakable : 'Entry process ho gayi.';
    const langHint = (
      typeof resp.lang_hint === 'string' ? resp.lang_hint : 'hinglish'
    ) as LanguageHint;

    cb.onUsage({ inputTokens: 120, outputTokens: 60 });
    this.emitAgentSpeech(speakable, langHint);
  }

  sendSystemAnnouncement(text: string): void {
    this.emitAgentSpeech(text, 'hinglish');
  }

  close(): void {
    this.interruptSpeaking();
    this.callbacks?.onClose('closed');
    this.callbacks = null;
  }

  private interruptSpeaking(): void {
    if (this.activeSpeakTimer) {
      clearTimeout(this.activeSpeakTimer);
      this.activeSpeakTimer = null;
    }
    if (this.isSpeaking) {
      this.isSpeaking = false;
      this.callbacks?.onInterrupted();
    }
  }

  private emitAgentSpeech(text: string, langHint: LanguageHint): void {
    const cb = this.callbacks;
    if (!cb) return;
    this.isSpeaking = true;
    cb.onAudioOut(createSilentPcm24kChunk(60));
    cb.onOutputTranscript(text, true, langHint);
    this.activeSpeakTimer = setTimeout(() => {
      this.isSpeaking = false;
      this.activeSpeakTimer = null;
      cb.onTurnComplete();
    }, 35);
    this.activeSpeakTimer.unref();
  }
}
