import type { FastifyInstance } from 'fastify';
import { ClientWsMessageSchema, type ClientWsMessage, type ServerWsEvent } from '@vanimunim/shared';
import { toSafeErrorPayload } from '../domain/index.js';
import type { SessionManager } from '../application/sessionManager.js';
import type { ActiveVoiceSession } from '../application/activeVoiceSession.js';
import { logger } from '../infrastructure/logging/logger.js';
import type { WsTicketStore } from './auth.js';

const MAX_WS_MESSAGE_BYTES = 80 * 1024;
const WS_WINDOW_MS = 10_000;
const WS_MAX_CONTROL_PER_WINDOW = 40;
const WS_MAX_AUDIO_PER_WINDOW = 600;

function isOriginAllowed(originHeader: string | undefined, allowedOrigins: Set<string>): boolean {
  if (!originHeader) return process.env.NODE_ENV !== 'production';
  return allowedOrigins.has(originHeader);
}

class SocketRateTracker {
  private windowStart = Date.now();
  private audioCount = 0;
  private controlCount = 0;

  allow(isAudio: boolean): boolean {
    const now = Date.now();
    if (now - this.windowStart >= WS_WINDOW_MS) {
      this.windowStart = now;
      this.audioCount = 0;
      this.controlCount = 0;
    }
    if (isAudio) {
      this.audioCount += 1;
      return this.audioCount <= WS_MAX_AUDIO_PER_WINDOW;
    }
    this.controlCount += 1;
    return this.controlCount <= WS_MAX_CONTROL_PER_WINDOW;
  }
}

function parseClientWsMessage(
  rawData: Buffer | ArrayBuffer | Buffer[],
  sendEvent: (evt: ServerWsEvent) => void,
): ClientWsMessage | null {
  const rawBuf = Array.isArray(rawData)
    ? Buffer.concat(rawData)
    : Buffer.isBuffer(rawData)
      ? rawData
      : Buffer.from(rawData);

  if (rawBuf.byteLength > MAX_WS_MESSAGE_BYTES) {
    sendEvent({
      type: 'error',
      code: 'CAP_EXCEEDED',
      message: 'WebSocket frame too large.',
      speakable: 'Audio frame zyada bada hai.',
    });
    return null;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBuf.toString('utf8'));
  } catch {
    sendEvent({
      type: 'error',
      code: 'VALIDATION_ERROR',
      message: 'Malformed JSON payload.',
      speakable: 'Message format galat hai.',
    });
    return null;
  }

  const parsed = ClientWsMessageSchema.safeParse(parsedJson);
  if (!parsed.success) {
    sendEvent({
      type: 'error',
      code: 'VALIDATION_ERROR',
      message: 'Invalid WebSocket message schema.',
      speakable: 'Message schema galat hai.',
    });
    return null;
  }
  return parsed.data;
}

export function registerWsGateway(
  app: FastifyInstance,
  sessionManager: SessionManager,
  ticketStore: WsTicketStore,
  allowedOrigins: Set<string>,
): void {
  const idleMs = Number(process.env.IDLE_TIMEOUT_SECONDS ?? 90) * 1000;
  const maxDurationMs = Number(process.env.MAX_SESSION_MINUTES ?? 15) * 60_000;

  app.get('/ws', { websocket: true }, async (socket, req) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (!isOriginAllowed(origin, allowedOrigins)) {
      socket.close(1008, 'Origin not allowed');
      return;
    }

    const query = req.query as { ticket?: string; resumeSessionId?: string };
    const auth = query.ticket ? ticketStore.consume(query.ticket) : null;
    if (!auth) {
      socket.close(1008, 'Invalid or expired WebSocket ticket');
      return;
    }

    let disconnected = false;
    let activeSession: ActiveVoiceSession | null = null;
    let idleTimer: NodeJS.Timeout | null = null;
    let maxTimer: NodeJS.Timeout | null = null;
    const pendingRawMessages: Array<Buffer | ArrayBuffer | Buffer[]> = [];

    socket.on('close', () => {
      disconnected = true;
      if (idleTimer) clearTimeout(idleTimer);
      if (maxTimer) clearTimeout(maxTimer);
      activeSession?.close();
    });

    const sendEvent = (evt: ServerWsEvent): void => {
      if (socket.readyState === 1) socket.send(JSON.stringify(evt));
    };

    const rateTracker = new SocketRateTracker();
    const resetIdleTimer = (): void => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => socket.close(1000, 'Idle timeout'), idleMs);
      idleTimer.unref();
    };

    const handleRawMessage = (rawData: Buffer | ArrayBuffer | Buffer[]): void => {
      if (!activeSession) {
        if (pendingRawMessages.length < 16) pendingRawMessages.push(rawData);
        return;
      }
      const msg = parseClientWsMessage(rawData, sendEvent);
      if (!msg) return;
      if (!rateTracker.allow(msg.type === 'audio_chunk')) {
        sendEvent({
          type: 'error',
          code: 'RATE_LIMITED',
          message: 'WebSocket message rate limit exceeded.',
          speakable: 'Kripya thoda dheere bolein.',
        });
        return;
      }
      if (msg.type !== 'ping') resetIdleTimer();
      void activeSession.handleClientMessage(msg).catch(() => {
        logger.warn({ sessionId: activeSession?.sessionId }, 'WS message handler error');
      });
    };

    socket.on('message', handleRawMessage);

    try {
      activeSession = await sessionManager.openSession({
        merchantId: auth.merchantId,
        userId: auth.userId,
        role: auth.role,
        previousSessionId: query.resumeSessionId,
        sendEvent,
      });
    } catch (err) {
      const safe = toSafeErrorPayload(err);
      sendEvent({
        type: 'error',
        code: safe.code,
        message: safe.message,
        speakable: safe.speakable,
      });
      socket.close(1013, safe.code);
      return;
    }

    if (disconnected || socket.readyState !== 1) {
      activeSession.close();
      return;
    }

    resetIdleTimer();
    maxTimer = setTimeout(() => socket.close(1000, 'Max session duration reached'), maxDurationMs);
    maxTimer.unref();
    while (pendingRawMessages.length > 0) {
      const queued = pendingRawMessages.shift();
      if (queued) handleRawMessage(queued);
    }
  });
}
