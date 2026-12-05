import { randomUUID } from 'node:crypto';
import type { ServerWsEvent, UserRole } from '@vanimunim/shared';
import { DomainError } from '../domain/index.js';
import type { DbConnection } from '../infrastructure/db/connection.js';
import type { LiveSession } from '../infrastructure/live/types.js';
import { ActiveVoiceSession } from './activeVoiceSession.js';
import { enforceLiveSpendGuard } from './spendGuard.js';
import { ToolExecutor } from './toolExecutor.js';

interface StoredOwner {
  merchantId: string;
  userId: string;
  touchedAtMs: number;
}

interface StoredResumption {
  handle: string;
  touchedAtMs: number;
}

const SESSION_META_TTL_MS = 15 * 60_000;

export class SessionManager {
  private readonly sessions = new Map<string, ActiveVoiceSession>();
  private readonly pendingOpensByMerchant = new Map<string, number>();
  private readonly sessionOwners = new Map<string, StoredOwner>();
  private readonly resumptionHandles = new Map<string, StoredResumption>();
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

  private getPendingTotal(): number {
    let total = 0;
    for (const c of this.pendingOpensByMerchant.values()) total += c;
    return total;
  }

  private assertAndReserveCapacity(merchantId: string): () => void {
    const totalActive = this.sessions.size + this.getPendingTotal();
    if (totalActive >= this.maxConcurrentSessions) {
      throw new DomainError({
        code: 'RATE_LIMITED',
        safeMessage: 'Server session capacity reached. Please retry shortly.',
      });
    }
    const merchantActive =
      [...this.sessions.values()].filter((s) => s.merchantId === merchantId).length +
      (this.pendingOpensByMerchant.get(merchantId) ?? 0);
    if (merchantActive >= this.maxSessionsPerMerchant) {
      throw new DomainError({
        code: 'RATE_LIMITED',
        safeMessage: 'Merchant active session limit reached.',
      });
    }
    this.pendingOpensByMerchant.set(
      merchantId,
      (this.pendingOpensByMerchant.get(merchantId) ?? 0) + 1,
    );
    return () => {
      const next = (this.pendingOpensByMerchant.get(merchantId) ?? 1) - 1;
      if (next <= 0) this.pendingOpensByMerchant.delete(merchantId);
      else this.pendingOpensByMerchant.set(merchantId, next);
    };
  }

  private pruneExpiredSessionMetadata(nowMs = Date.now()): void {
    const cutoff = nowMs - SESSION_META_TTL_MS;
    for (const [k, v] of this.resumptionHandles.entries()) {
      if (v.touchedAtMs < cutoff) this.resumptionHandles.delete(k);
    }
    for (const [sid, owner] of this.sessionOwners.entries()) {
      if (!this.sessions.has(sid) && owner.touchedAtMs < cutoff) {
        this.sessionOwners.delete(sid);
      }
    }
  }

  async openSession(params: {
    merchantId: string;
    userId: string;
    role: UserRole;
    previousSessionId?: string;
    sendEvent: (evt: ServerWsEvent) => void;
  }): Promise<ActiveVoiceSession> {
    this.pruneExpiredSessionMetadata();
    const releaseSlot = this.assertAndReserveCapacity(params.merchantId);
    try {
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

      const openWf = params.previousSessionId
        ? await this.executor.workflows.getOpenProposalForSession(params.merchantId, sessionId)
        : null;
      const handleKey = `${params.merchantId}:${params.userId}:${sessionId}`;
      const resumeHandle = this.resumptionHandles.get(handleKey)?.handle;
      const live = this.createLiveAdapter();
      await enforceLiveSpendGuard(this.executor.conn, params.merchantId, live.getMode());
      const effectiveHandle =
        live.getMode() === 'scripted' && openWf ? `proposal:${openWf.id}` : resumeHandle;
      const voiceSession = new ActiveVoiceSession({
        sessionId,
        merchantId: params.merchantId,
        userId: params.userId,
        role: params.role,
        live,
        executor: this.executor,
        sendEvent: params.sendEvent,
        onResumptionHandle: (h) =>
          this.resumptionHandles.set(handleKey, { handle: h, touchedAtMs: Date.now() }),
        onClosed: () => {
          this.sessions.delete(sessionId);
          this.pruneExpiredSessionMetadata();
        },
      });

      await voiceSession.start(effectiveHandle);
      this.sessions.set(sessionId, voiceSession);
      params.sendEvent({
        type: 'session_ready',
        sessionId,
        role: params.role,
        ...(params.previousSessionId ? { resumedFrom: params.previousSessionId } : {}),
        adapterMode: live.getMode(),
      });
      if (openWf) {
        this.emitResumedProposal(openWf, params.sendEvent);
      }
      return voiceSession;
    } finally {
      releaseSlot();
    }
  }

  private emitResumedProposal(
    openWf: Awaited<ReturnType<ToolExecutor['workflows']['getOpenProposalForSession']>>,
    sendEvent: (evt: ServerWsEvent) => void,
  ): void {
    if (!openWf) return;
    sendEvent({
      type: 'proposal_updated',
      proposal: {
        workflowId: openWf.id,
        type: openWf.type,
        state: openWf.state,
        customerId: openWf.customerId,
        customerName:
          typeof openWf.proposalJson.customerName === 'string'
            ? openWf.proposalJson.customerName
            : null,
        lines: [],
        totalPaise: openWf.totalPaise,
        balanceAfterPaise: null,
        readbackText: openWf.readbackText,
      },
    });
    if (openWf.state === 'AWAITING_CONFIRMATION') {
      sendEvent({ type: 'agent_status', status: 'AWAITING_CONFIRMATION' });
    }
  }

  private resolveSessionId(merchantId: string, userId: string, previousSessionId?: string): string {
    if (!previousSessionId) {
      const id = `sess-${randomUUID()}`;
      this.sessionOwners.set(id, { merchantId, userId, touchedAtMs: Date.now() });
      return id;
    }
    const owner = this.sessionOwners.get(previousSessionId);
    if (!owner || owner.merchantId !== merchantId || owner.userId !== userId) {
      throw new DomainError({
        code: 'FORBIDDEN',
        safeMessage: 'Cannot resume session belonging to another user or merchant.',
      });
    }
    owner.touchedAtMs = Date.now();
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
