import type { LanguageHint } from '@vanimunim/shared';

export interface LiveToolCallRequest {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LiveToolCallResponse {
  id: string;
  name: string;
  response: Record<string, unknown>;
}

export interface LiveUsageEvent {
  inputTokens: number;
  outputTokens: number;
}

export interface LiveSessionCallbacks {
  onAudioOut(base64Pcm24k: string): void;
  onInputTranscript(text: string, isFinal: boolean, langHint?: LanguageHint): void;
  onOutputTranscript(text: string, isFinal: boolean, langHint?: LanguageHint): void;
  onInterrupted(): void;
  onTurnComplete(): void;
  onToolCalls(calls: LiveToolCallRequest[]): Promise<void>;
  onSessionResumptionUpdate(newHandle: string, resumable: boolean): void;
  onGoAway(timeLeft?: string): void;
  onUsage(usage: LiveUsageEvent): void;
  onError(err: Error): void;
  onClose(reason?: string): void;
}

export interface LiveSession {
  connect(callbacks: LiveSessionCallbacks, resumeHandle?: string): Promise<void>;
  sendAudioChunk(base64Pcm16k: string, seq: number): void;
  sendAudioEnd(): void;
  sendText(text: string, langHint?: LanguageHint): void;
  sendToolResponses(responses: LiveToolCallResponse[]): void;
  sendSystemAnnouncement(text: string): void;
  close(): void;
  getMode(): 'vertex' | 'api_key' | 'scripted';
}
