import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ownerDecideApproval } from '../application/approvalHandlers.js';
import type { SessionManager } from '../application/sessionManager.js';
import { getStatementsOverview } from '../application/statementsService.js';
import { DomainError, toSafeErrorPayload } from '../domain/index.js';
import { toInt, type DbConnection } from '../infrastructure/db/connection.js';
import { hashSensitive } from '../infrastructure/db/seedCustomers.js';
import { UsageMetricsRepository } from '../infrastructure/db/repositories/usageRepo.js';
import { AUTH_COOKIE_NAME, WsTicketStore, requireAuthFromRequest, signSessionJwt } from './auth.js';

const LoginBodySchema = z.object({
  pin: z.string().trim().min(4).max(12),
});

const ApprovalDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: z.string().trim().max(200).optional(),
});

export function registerApiRoutes(
  app: FastifyInstance,
  conn: DbConnection,
  sessionManager: SessionManager,
  ticketStore: WsTicketStore,
): void {
  app.get('/health', async () => ({
    ok: true,
    service: 'VaniMunim',
    activeSessions: sessionManager.getActiveCount(),
  }));

  app.post(
    '/api/auth/login',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      try {
        const parsed = LoginBodySchema.safeParse(req.body);
        if (!parsed.success) {
          return reply.status(400).send({ error: 'Invalid PIN format.' });
        }
        const pinHash = hashSensitive(parsed.data.pin);
        const user = await conn.db
          .selectFrom('users')
          .select(['id', 'merchant_id', 'name', 'role'])
          .where('pin_hash', '=', pinHash)
          .executeTakeFirst();

        if (!user) {
          return reply.status(401).send({ error: 'Invalid PIN.' });
        }
        const session = {
          userId: user.id,
          merchantId: user.merchant_id,
          role: user.role,
          name: user.name,
        };
        const jwt = await signSessionJwt(session);
        reply.setCookie(AUTH_COOKIE_NAME, jwt, {
          httpOnly: true,
          sameSite: 'strict',
          secure: process.env.NODE_ENV === 'production',
          path: '/',
          maxAge: 8 * 3600,
        });
        return { user: session };
      } catch (err) {
        const safe = toSafeErrorPayload(err);
        return reply.status(500).send(safe);
      }
    },
  );

  app.post('/api/auth/logout', async (_req, reply) => {
    reply.clearCookie(AUTH_COOKIE_NAME, { path: '/' });
    return { ok: true };
  });

  app.get('/api/auth/me', async (req, reply) => {
    try {
      const user = await requireAuthFromRequest(req);
      return { user };
    } catch (err) {
      return reply.status(401).send(toSafeErrorPayload(err));
    }
  });

  app.post('/api/ws-ticket', async (req, reply) => {
    try {
      const user = await requireAuthFromRequest(req);
      const ticket = ticketStore.issue(user);
      return { ticket };
    } catch (err) {
      return reply.status(401).send(toSafeErrorPayload(err));
    }
  });

  app.get('/api/approvals', async (req, reply) => {
    try {
      const user = await requireAuthFromRequest(req);
      const pending = await sessionManager.executor.aprRepo.listPending(user.merchantId);
      const enriched = await Promise.all(
        pending.map(async (apr) => {
          const wf = await sessionManager.executor.workflows.getById(
            user.merchantId,
            apr.workflowId,
          );
          return {
            ...apr,
            customerName: String(wf?.proposalJson.customerName ?? ''),
            totalPaise: wf?.totalPaise ?? 0,
            readbackText: wf?.readbackText ?? '',
          };
        }),
      );
      return { approvals: enriched };
    } catch (err) {
      const safe = toSafeErrorPayload(err);
      return reply.status(safe.code === 'UNAUTHORIZED' ? 401 : 500).send(safe);
    }
  });

  app.post('/api/approvals/:id/decide', async (req, reply) => {
    try {
      const user = await requireAuthFromRequest(req);
      const params = req.params as { id: string };
      const body = ApprovalDecisionSchema.safeParse(req.body);
      if (!body.success) {
        throw new DomainError({ code: 'VALIDATION_ERROR', safeMessage: 'Invalid decision body.' });
      }
      const outcome = await ownerDecideApproval(
        {
          workflows: sessionManager.executor.workflows,
          txRepo: sessionManager.executor.txRepo,
          stockTxRepo: sessionManager.executor.stockTxRepo,
          revRepo: sessionManager.executor.revRepo,
          aprRepo: sessionManager.executor.aprRepo,
        },
        {
          merchantId: user.merchantId,
          approvalId: params.id,
          actorUserId: user.userId,
          actorRole: user.role,
          decision: body.data.decision,
          note: body.data.note,
        },
      );
      sessionManager.announceApprovalToMerchant({
        merchantId: user.merchantId,
        sessionId: outcome.sessionId || undefined,
        workflowId: outcome.workflowId,
        status: outcome.status,
        announcement: outcome.announcement,
      });
      return outcome;
    } catch (err) {
      const safe = toSafeErrorPayload(err);
      const status = safe.code === 'UNAUTHORIZED' ? 401 : safe.code === 'FORBIDDEN' ? 403 : 400;
      return reply.status(status).send(safe);
    }
  });

  app.get('/api/workflows', async (req, reply) => {
    try {
      const user = await requireAuthFromRequest(req);
      const rows = await conn.db
        .selectFrom('workflows')
        .selectAll()
        .where('merchant_id', '=', user.merchantId)
        .orderBy('created_at', 'desc')
        .limit(50)
        .execute();
      return {
        workflows: rows.map((r) => ({
          id: r.id,
          type: r.type,
          state: r.state,
          totalPaise: toInt(r.total_paise),
          readbackText: r.readback_text,
          createdAt: r.created_at,
          committedAt: r.committed_at,
        })),
      };
    } catch (err) {
      const safe = toSafeErrorPayload(err);
      return reply.status(safe.code === 'UNAUTHORIZED' ? 401 : 500).send(safe);
    }
  });

  app.get('/api/workflows/:id/steps', async (req, reply) => {
    try {
      const user = await requireAuthFromRequest(req);
      const params = req.params as { id: string };
      const wf = await sessionManager.executor.workflows.getById(user.merchantId, params.id);
      if (!wf) return reply.status(404).send({ error: 'Not found' });
      const steps = await conn.db
        .selectFrom('workflow_steps')
        .selectAll()
        .where('workflow_id', '=', wf.id)
        .orderBy('seq', 'asc')
        .execute();
      return { steps };
    } catch (err) {
      const safe = toSafeErrorPayload(err);
      return reply.status(safe.code === 'UNAUTHORIZED' ? 401 : 500).send(safe);
    }
  });

  app.get('/api/dashboard', async (req, reply) => {
    try {
      const user = await requireAuthFromRequest(req);
      const usageRepo = new UsageMetricsRepository(conn);
      const metrics = await usageRepo.getDashboardMetrics(user.merchantId);
      return { metrics };
    } catch (err) {
      const safe = toSafeErrorPayload(err);
      return reply.status(safe.code === 'UNAUTHORIZED' ? 401 : 500).send(safe);
    }
  });

  app.get('/api/statements', async (req, reply) => {
    try {
      const user = await requireAuthFromRequest(req);
      const overview = await getStatementsOverview(conn, user.merchantId);
      return { overview };
    } catch (err) {
      const safe = toSafeErrorPayload(err);
      return reply.status(safe.code === 'UNAUTHORIZED' ? 401 : 500).send(safe);
    }
  });
}
