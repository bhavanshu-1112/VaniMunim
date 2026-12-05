import type {
  AgentStatus,
  ClientWsMessage,
  LanguageHint,
  ProposalSnapshot,
  ServerWsEvent,
  UserRole,
} from '@vanimunim/shared';
import { toSafeErrorPayload } from '../domain/index.js';
import { UsageMetricsRepository } from '../infrastructure/db/repositories/usageRepo.js';
import type { LiveSession, LiveToolCallRequest } from '../infrastructure/live/types.js';
import { logger } from '../infrastructure/logging/logger.js';
import type { TapConfirmationProof } from './sessionContext.js';
import type { ToolExecutor } from './toolExecutor.js';

const MAX_LATENCY_SAMPLES = 100;

export class ActiveVoiceSession {
  public readonly sessionId: string;
  public readonly merchantId: string;
  public readonly userId: string;
  public readonly role: UserRole;
  public readonly sendEvent: (evt: ServerWsEvent) => void;
  private readonly live: LiveSession;
  private readonly executor: ToolExecutor;
  private readonly usageRepo: UsageMetricsRepository;
  private readonly onResumptionHandle: (handle: string) => void;
  private readonly onClosed: () => void;

  private turnEpoch = 0;
  private latestUserTranscript: { text: string; timestampMs: number } | null = null;
  private tapConfirmation: TapConfirmationProof | null = null;
  private lastUserSpeechEndMs: number | null = null;
  private awaitingFirstAudio = false;
  private readonly responseLatencies: number[] = [];
  private activeProposalId: string | null = null;
  private controlQueue: Promise<void> = Promise.resolve();

  constructor(opts: {
    sessionId: string;
    merchantId: string;
    userId: string;
    role: UserRole;
    live: LiveSession;
    executor: ToolExecutor;
    sendEvent: (evt: ServerWsEvent) => void;
    onResumptionHandle: (h: string) => void;
    onClosed: () => void;
  }) {
    this.sessionId = opts.sessionId;
    this.merchantId = opts.merchantId;
    this.userId = opts.userId;
    this.role = opts.role;
    this.live = opts.live;
    this.executor = opts.executor;
    this.usageRepo = new UsageMetricsRepository(opts.executor.conn);
    this.sendEvent = opts.sendEvent;
    this.onResumptionHandle = opts.onResumptionHandle;
    this.onClosed = opts.onClosed;
  }

  async start(resumeHandle?: string): Promise<void> {
    await this.live.connect(
      {
        onAudioOut: (b64) => this.handleAudioOut(b64),
        onInputTranscript: (text, isFinal, lang) => this.handleInputTranscript(text, isFinal, lang),
        onOutputTranscript: (text, isFinal, lang) =>
          this.handleOutputTranscript(text, isFinal, lang),
        onInterrupted: () => this.handleInterrupted(),
        onTurnComplete: () => this.setStatus('LISTENING'),
        onToolCalls: (calls) => this.handleToolCalls(calls),
        onSessionResumptionUpdate: (h, resumable) => {
          if (resumable && h) this.onResumptionHandle(h);
        },
        onGoAway: () => this.setStatus('RECONNECTING'),
        onUsage: (u) => {
          void this.usageRepo
            .recordUsage({
              merchantId: this.merchantId,
              sessionId: this.sessionId,
              audioSeconds: 4,
              inputTokens: u.inputTokens,
              outputTokens: u.outputTokens,
            })
            .catch(() => {});
        },
        onError: () => {
          logger.warn({ sessionId: this.sessionId }, 'live session upstream error');
          const safe = toSafeErrorPayload(new Error('upstream'));
          this.sendEvent({
            type: 'error',
            code: safe.code,
            message: safe.message,
            speakable: safe.speakable,
          });
        },
        onClose: () => this.onClosed(),
      },
      resumeHandle,
    );
    this.setStatus('LISTENING');
  }

  async handleClientMessage(msg: ClientWsMessage): Promise<void> {
    const startNs = process.hrtime.bigint();
    if (msg.type === 'audio_chunk') {
      this.live.sendAudioChunk(msg.dataBase64, msg.seq);
      const overheadMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      this.sendEvent({ type: 'latency_metric', serverOverheadMs: Number(overheadMs.toFixed(2)) });
      return;
    }
    if (msg.type === 'ping') {
      this.sendEvent({ type: 'pong', clientTsMs: msg.clientTsMs, serverTsMs: Date.now() });
      return;
    }
    this.controlQueue = this.controlQueue.then(() => this.dispatchControlMessage(msg));
    await this.controlQueue;
  }

  private async dispatchControlMessage(msg: ClientWsMessage): Promise<void> {
    if (msg.type === 'audio_end') {
      this.lastUserSpeechEndMs = Date.now();
      this.awaitingFirstAudio = true;
      this.setStatus('THINKING');
      this.live.sendAudioEnd();
      return;
    }
    if (msg.type === 'text_input') {
      this.lastUserSpeechEndMs = Date.now();
      this.awaitingFirstAudio = true;
      this.setStatus('THINKING');
      this.live.sendText(msg.text, msg.langHint);
      return;
    }
    if (msg.type === 'tap_confirm') {
      await this.executeTapTool(
        'confirm_proposal',
        { proposal_id: msg.proposalId },
        msg.proposalId,
      );
      return;
    }
    if (msg.type === 'tap_cancel') {
      await this.executeTapTool('cancel_proposal', { proposal_id: msg.proposalId });
      return;
    }
    if (msg.type === 'tap_undo') {
      await this.executeTapTool(
        'undo_transaction',
        msg.workflowId ? { workflow_id: msg.workflowId } : {},
      );
    }
  }

  announce(text: string): void {
    this.live.sendSystemAnnouncement(text);
  }

  close(): void {
    this.live.close();
    this.onClosed();
  }

  public getActiveProposalId(): string | null {
    return this.activeProposalId;
  }

  private setStatus(status: AgentStatus): void {
    this.sendEvent({ type: 'agent_status', status });
  }

  private clearProof(): void {
    this.latestUserTranscript = null;
    this.tapConfirmation = null;
  }

  private handleAudioOut(base64Pcm24k: string): void {
    if (this.awaitingFirstAudio && this.lastUserSpeechEndMs !== null) {
      this.awaitingFirstAudio = false;
      const lat = Math.max(1, Date.now() - this.lastUserSpeechEndMs);
      if (this.responseLatencies.length >= MAX_LATENCY_SAMPLES) {
        this.responseLatencies.shift();
      }
      this.responseLatencies.push(lat);
      const sorted = [...this.responseLatencies].sort((a, b) => a - b);
      const p50 = sorted[Math.floor(sorted.length / 2)] ?? lat;
      this.sendEvent({
        type: 'latency_metric',
        responseLatencyMs: lat,
        serverOverheadMs: 2,
        p50ResponseMs: p50,
      });
    }
    this.setStatus('SPEAKING');
    this.sendEvent({
      type: 'audio_chunk',
      dataBase64: base64Pcm24k,
      sampleRateHz: 24_000,
      turnEpoch: this.turnEpoch,
    });
  }

  private handleInputTranscript(text: string, isFinal: boolean, langHint?: LanguageHint): void {
    const timestampMs = Date.now();
    if (isFinal) {
      this.latestUserTranscript = { text, timestampMs };
      this.lastUserSpeechEndMs = timestampMs;
      this.awaitingFirstAudio = true;
    }
    this.sendEvent({ type: 'transcript', speaker: 'user', text, isFinal, langHint, timestampMs });
  }

  private handleOutputTranscript(text: string, isFinal: boolean, langHint?: LanguageHint): void {
    this.sendEvent({
      type: 'transcript',
      speaker: 'agent',
      text,
      isFinal,
      langHint,
      timestampMs: Date.now(),
    });
  }

  private handleInterrupted(): void {
    this.turnEpoch += 1;
    this.sendEvent({ type: 'interrupted', turnEpoch: this.turnEpoch });
    this.setStatus('LISTENING');
  }

  private async handleToolCalls(calls: LiveToolCallRequest[]): Promise<void> {
    const responses = [];
    for (const call of calls) {
      const start = Date.now();
      const result = await this.executor.execute(call.name, call.args, {
        merchantId: this.merchantId,
        sessionId: this.sessionId,
        userId: this.userId,
        role: this.role,
        langHint: 'hinglish',
        toolCallId: call.id,
        latestUserTranscript: this.latestUserTranscript,
        tapConfirmation: this.tapConfirmation,
        onProposalUpdate: (p) => this.emitProposal(p),
        onTimelineStep: (s) => this.sendEvent({ type: 'timeline_step', step: s }),
      });
      if (call.name === 'confirm_proposal' && result.ok) {
        this.clearProof();
      }
      this.sendEvent({
        type: 'latency_metric',
        serverOverheadMs: 1,
        toolLatencyMs: Date.now() - start,
      });
      responses.push({
        id: call.id,
        name: call.name,
        response: result as unknown as Record<string, unknown>,
      });
    }
    this.live.sendToolResponses(responses);
  }

  private async executeTapTool(
    toolName: string,
    args: Record<string, unknown>,
    confirmProposalId?: string,
  ): Promise<void> {
    if (confirmProposalId) {
      this.tapConfirmation = { proposalId: confirmProposalId, timestampMs: Date.now() };
    }
    const res = await this.executor.execute(toolName, args, {
      merchantId: this.merchantId,
      sessionId: this.sessionId,
      userId: this.userId,
      role: this.role,
      langHint: 'hinglish',
      toolCallId: `tap-${Date.now()}`,
      latestUserTranscript: this.latestUserTranscript,
      tapConfirmation: this.tapConfirmation,
      onProposalUpdate: (p) => this.emitProposal(p),
      onTimelineStep: (s) => this.sendEvent({ type: 'timeline_step', step: s }),
    });
    if (confirmProposalId && res.ok) {
      this.clearProof();
    }
    this.announce(res.speakable);
  }

  private emitProposal(proposal: ProposalSnapshot | null): void {
    this.clearProof();
    this.activeProposalId = proposal?.workflowId ?? null;
    this.sendEvent({ type: 'proposal_updated', proposal });
    if (proposal?.state === 'AWAITING_CONFIRMATION') {
      this.setStatus('AWAITING_CONFIRMATION');
    } else if (proposal?.state === 'AWAITING_APPROVAL') {
      this.setStatus('AWAITING_APPROVAL');
    }
  }
}
