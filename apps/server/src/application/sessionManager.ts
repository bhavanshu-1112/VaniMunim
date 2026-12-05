import { randomUUID } from 'node:crypto';
import type { ServerWsEvent, UserRole } from '@vanimunim/shared';
import { DomainError } from '../domain/index.js';
import type { DbConnection } from '../infrastructure/db/connection.js';
import type { LiveSession } from '../infrastructure/live/types.js';
import { ActiveVoiceSession } from './activeVoiceSession.js';
import { ToolExecutor } from './toolExecutor.js';

export class SessionManager {
  private readonly sessions = new Map<string, ActiveVoiceSession>();
  private readonly sessionOwners = new Map<string, { merchantId: string; userId: string }>();
  private readonly resumptionHandles = new Map<string, string>();
  public readonly executor: ToolExecutor;

  constructor(
    conn: DbConnection,
    private readonly createLiveAdapter: () => LiveSession,
    private readonly maxConcurrentSessions = Number(process.env.MAX_CONCURRENT_SESSIONS ?? 20),
    private readonly maxSessionsPerMerchant = Number(process.env.MAX_SESSIONS_PER_MERCHANT ?? 8),
  ) {
    this.executor = new ToolExecutor(conn);
  }

  getActiveCount(): number {
    return this.sessions.size;
  }

  async openSession(params: {
    merchantId: string;
    userId: string;
    role: UserRole;
    previousSessionId?: string;
    sendEvent: (evt: ServerWsEvent) => void;
  }): Promise<ActiveVoiceSession> {
    if (this.sessions.size >= this.maxConcurrentSessions) {
      throw new DomainError({
        code: 'RATE_LIMITED',
        safeMessage: 'Server session capacity reached. Please retry shortly.',
      });
    }
    const merchantActive = [...this.sessions.values()].filter(
      (s) => s.merchantId === params.merchantId,
    ).length;
    if (merchantActive >= this.maxSessionsPerMerchant) {
      throw new DomainError({
        code: 'RATE_LIMITED',
        safeMessage: 'Merchant active session limit reached.',
      });
    }

    const sessionId = this.resolveSessionId(
      params.merchantId,
      params.userId,
      params.previousSessionId,
    );
    const existing = this.sessions.get(sessionId);
    if (existing) {
      existing.close();
      this.sessions.delete(sessionId);
    }

    const handleKey = `${params.merchantId}:${params.userId}:${sessionId}`;
    const resumeHandle = this.resumptionHandles.get(handleKey);
    const live = this.createLiveAdapter();
    const voiceSession = new ActiveVoiceSession({
      sessionId,
      merchantId: params.merchantId,
      userId: params.userId,
      role: params.role,
      live,
      executor: this.executor,
      sendEvent: params.sendEvent,
      onResumptionHandle: (h) => this.resumptionHandles.set(handleKey, h),
      onClosed: () => this.sessions.delete(sessionId),
    });

    await voiceSession.start(resumeHandle);
    this.sessions.set(sessionId, voiceSession);
    params.sendEvent({
      type: 'session_ready',
      sessionId,
      role: params.role,
      ...(params.previousSessionId ? { resumedFrom: params.previousSessionId } : {}),
      adapterMode: live.getMode(),
    });
    return voiceSession;
  }

  private resolveSessionId(merchantId: string, userId: string, previousSessionId?: string): string {
    if (!previousSessionId) {
      const id = `sess-${randomUUID()}`;
      this.sessionOwners.set(id, { merchantId, userId });
      return id;
    }
    const owner = this.sessionOwners.get(previousSessionId);
    if (!owner || owner.merchantId !== merchantId || owner.userId !== userId) {
      throw new DomainError({
        code: 'FORBIDDEN',
        safeMessage: 'Cannot resume session belonging to another user or merchant.',
      });
    }
    return previousSessionId;
  }

  announceApprovalToMerchant(params: {
    merchantId: string;
    sessionId?: string;
    workflowId: string;
    status: 'APPROVED' | 'REJECTED';
    announcement: string;
  }): void {
    for (const s of this.sessions.values()) {
      if (s.merchantId !== params.merchantId) continue;
      if (params.sessionId && s.sessionId !== params.sessionId) continue;
      s.sendEvent({
        type: 'approval_outcome',
        workflowId: params.workflowId,
        status: params.status,
        announcement: params.announcement,
      });
      s.announce(params.announcement);
    }
  }

  closeAll(): void {
    for (const s of this.sessions.values()) {
      s.close();
    }
    this.sessions.clear();
  }
}
