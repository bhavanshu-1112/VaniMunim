import {
  ActivityHandling,
  GoogleGenAI,
  Modality,
  type LiveConnectConfig,
  type LiveServerMessage,
  type Session,
} from '@google/genai';
import { SYSTEM_INSTRUCTION } from '../../agent/systemInstruction.js';
import { GEMINI_FUNCTION_DECLARATIONS } from '../../agent/toolDeclarations.js';
import type { LiveSession, LiveSessionCallbacks, LiveToolCallResponse } from './types.js';

export interface GeminiLiveAdapterConfig {
  backend: 'vertex' | 'api_key';
  model: string;
  project?: string;
  location?: string;
  apiKey?: string;
}

export class GeminiLiveAdapter implements LiveSession {
  private session: Session | null = null;
  private callbacks: LiveSessionCallbacks | null = null;

  constructor(private readonly cfg: GeminiLiveAdapterConfig) {}

  getMode(): 'vertex' | 'api_key' {
    return this.cfg.backend;
  }

  async connect(callbacks: LiveSessionCallbacks, resumeHandle?: string): Promise<void> {
    this.callbacks = callbacks;
    const isVertex = this.cfg.backend === 'vertex';
    const ai = isVertex
      ? new GoogleGenAI({
          vertexai: true,
          project: this.cfg.project,
          location: this.cfg.location ?? 'us-central1',
        })
      : new GoogleGenAI({
          apiKey: this.cfg.apiKey,
          httpOptions: { apiVersion: 'v1beta' },
        });

    const config: LiveConnectConfig = {
      responseModalities: [Modality.AUDIO],
      systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
      tools: [{ functionDeclarations: GEMINI_FUNCTION_DECLARATIONS }],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      contextWindowCompression: { slidingWindow: {} },
      sessionResumption: resumeHandle
        ? { handle: resumeHandle, ...(isVertex ? { transparent: true } : {}) }
        : isVertex
          ? { transparent: true }
          : {},
      realtimeInputConfig: {
        automaticActivityDetection: { disabled: false },
        activityHandling: ActivityHandling.START_OF_ACTIVITY_INTERRUPTS,
      },
    };

    this.session = await ai.live.connect({
      model: this.cfg.model,
      config,
      callbacks: {
        onmessage: (msg) => {
          void this.handleMessage(msg).catch((err: unknown) => {
            this.callbacks?.onError(
              err instanceof Error ? err : new Error('Gemini message processing error'),
            );
          });
        },
        onerror: (ev) => {
          this.callbacks?.onError(new Error(ev.message || 'Gemini Live WebSocket error'));
        },
        onclose: (ev) => {
          this.callbacks?.onClose(ev.reason || 'closed');
        },
      },
    });
  }

  sendAudioChunk(base64Pcm16k: string): void {
    this.session?.sendRealtimeInput({
      audio: { data: base64Pcm16k, mimeType: 'audio/pcm;rate=16000' },
    });
  }

  sendAudioEnd(): void {
    this.session?.sendRealtimeInput({ audioStreamEnd: true });
  }

  sendText(text: string): void {
    this.session?.sendRealtimeInput({ text });
  }

  sendToolResponses(responses: LiveToolCallResponse[]): void {
    this.session?.sendToolResponse({
      functionResponses: responses.map((r) => ({
        id: r.id,
        name: r.name,
        response: r.response,
      })),
    });
  }

  sendSystemAnnouncement(text: string): void {
    const clean = text.replace(/[\r\n\t]+/g, ' ').slice(0, 200);
    this.session?.sendRealtimeInput({
      text: `Counter update to relay aloud: ${clean}`,
    });
  }

  close(): void {
    this.session?.close();
    this.session = null;
  }

  private async handleMessage(msg: LiveServerMessage): Promise<void> {
    const cb = this.callbacks;
    if (!cb) return;

    this.handleSessionSignals(msg, cb);
    if (msg.toolCall?.functionCalls?.length) {
      const calls = msg.toolCall.functionCalls.map((fc, idx) => ({
        id: fc.id ?? `fc-${Date.now()}-${idx}`,
        name: fc.name ?? '',
        args: (fc.args ?? {}) as Record<string, unknown>,
      }));
      await cb.onToolCalls(calls);
    }
    if (msg.serverContent) {
      this.handleServerContent(msg.serverContent, cb);
    }
  }

  private handleSessionSignals(msg: LiveServerMessage, cb: LiveSessionCallbacks): void {
    if (msg.sessionResumptionUpdate?.newHandle) {
      cb.onSessionResumptionUpdate(
        msg.sessionResumptionUpdate.newHandle,
        Boolean(msg.sessionResumptionUpdate.resumable),
      );
    }
    if (msg.goAway) {
      cb.onGoAway(msg.goAway.timeLeft);
    }
    if (msg.usageMetadata) {
      cb.onUsage({
        inputTokens: msg.usageMetadata.promptTokenCount ?? 0,
        outputTokens: msg.usageMetadata.responseTokenCount ?? 0,
      });
    }
  }

  private handleServerContent(
    sc: NonNullable<LiveServerMessage['serverContent']>,
    cb: LiveSessionCallbacks,
  ): void {
    if (sc.interrupted) cb.onInterrupted();
    for (const part of sc.modelTurn?.parts ?? []) {
      if (part.inlineData?.data) cb.onAudioOut(part.inlineData.data);
    }
    this.emitTranscriptions(sc, cb);
    if (sc.turnComplete) cb.onTurnComplete();
  }

  private emitTranscriptions(
    sc: NonNullable<LiveServerMessage['serverContent']>,
    cb: LiveSessionCallbacks,
  ): void {
    if (sc.inputTranscription?.text) {
      cb.onInputTranscript(sc.inputTranscription.text, Boolean(sc.inputTranscription.finished));
    }
    if (sc.outputTranscription?.text) {
      cb.onOutputTranscript(sc.outputTranscription.text, Boolean(sc.outputTranscription.finished));
    }
  }
}
