import { enforceLiveSpendGuard } from '../../application/spendGuard.js';
import { resolveStockAdjustments } from '../../application/proposalHelpers.js';
import {
  buildSaleReadback,
  buildSnapshotLines,
  parseLineQtyMilli,
  resolveCustomerOrClarify,
  resolveItemOrClarify,
} from '../../application/proposalResolver.js';
import { ToolExecutor } from '../../application/toolExecutor.js';
import { UsageMetricsRepository } from '../../infrastructure/db/repositories/usageRepo.js';
import { createDbConnection, type DbConnection } from '../../infrastructure/db/connection.js';
import { seedDatabase } from '../../infrastructure/db/seed.js';
import { SEED_MERCHANT } from '../../infrastructure/db/seedCustomers.js';
import { buildServerApp } from '../app.js';

describe('HTTP API endpoints, query tools, statements & spend guard integration', () => {
  let conn: DbConnection;
  let baseUrl: string;
  let closeApp: () => Promise<void>;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LIVE_ADAPTER = 'scripted';
    conn = await createDbConnection({ usePglite: true });
    await seedDatabase(conn);
    const { app } = await buildServerApp({ conn });
    baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
    closeApp = () => app.close();
  }, 20_000);

  afterAll(async () => {
    await closeApp();
    await conn.close();
  });

  const ctx = (sessionId: string, toolCallId: string, tapId?: string) => ({
    merchantId: SEED_MERCHANT.id,
    sessionId,
    userId: 'user-shopkeeper',
    role: 'shopkeeper' as const,
    langHint: 'hinglish' as const,
    toolCallId,
    latestUserTranscript: null,
    tapConfirmation: tapId ? { proposalId: tapId, timestampMs: Date.now() } : null,
  });

  async function login(pin: string): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }

  it('exercises /api/auth/me, query tools, stock commit, /api/dashboard, /api/statements, and /api/auth/logout', async () => {
    const unauth = await fetch(`${baseUrl}/api/auth/me`);
    expect(unauth.status).toBe(401);

    const cookie = await login('1234');
    const me = await fetch(`${baseUrl}/api/auth/me`, { headers: { cookie } });
    expect(me.status).toBe(200);

    const executor = new ToolExecutor(conn);
    const baseCtx = {
      merchantId: SEED_MERCHANT.id,
      sessionId: 's-api',
      userId: 'user-shopkeeper',
      role: 'shopkeeper' as const,
      langHint: 'hinglish' as const,
      toolCallId: 't-q',
      latestUserTranscript: null,
      tapConfirmation: null,
    };

    expect((await executor.execute('find_customer', { query: 'Sharma ji' }, baseCtx)).ok).toBe(
      true,
    );
    expect((await executor.execute('find_item', { query: 'chawal' }, baseCtx)).ok).toBe(true);
    expect((await executor.execute('find_item', { query: 'dal' }, baseCtx)).ok).toBe(true);
    expect((await executor.execute('find_item', { query: 'zzzzmissing' }, baseCtx)).ok).toBe(false);
    expect((await executor.execute('find_customer', { query: 'zzzzmissing' }, baseCtx)).ok).toBe(
      false,
    );
    expect(
      (await executor.execute('get_customer_balance', { customer_id: 'cust-sharma' }, baseCtx)).ok,
    ).toBe(true);
    expect(
      (await executor.execute('get_customer_balance', { customer_id: 'missing' }, baseCtx)).ok,
    ).toBe(false);
    expect((await executor.execute('check_stock', { item_id: 'item-chawal' }, baseCtx)).ok).toBe(
      true,
    );
    expect((await executor.execute('check_stock', { item_id: 'missing' }, baseCtx)).ok).toBe(false);
    expect((await executor.execute('get_daily_summary', {}, baseCtx)).ok).toBe(true);

    const stk = await executor.execute(
      'propose_stock_update',
      { item_ref: 'item-chawal', delta: 5, reason: 'new delivery' },
      baseCtx,
    );
    expect(stk.ok).toBe(true);
    const stkConf = await executor.execute(
      'confirm_proposal',
      { proposal_id: stk.workflow_id },
      { ...baseCtx, tapConfirmation: { proposalId: stk.workflow_id!, timestampMs: Date.now() } },
    );
    expect(stkConf.ok).toBe(true);

    const usage = new UsageMetricsRepository(conn);
    await usage.recordUsage({
      merchantId: SEED_MERCHANT.id,
      sessionId: 's-api',
      audioSeconds: 10,
      inputTokens: 400,
      outputTokens: 200,
    });

    const dashRes = await fetch(`${baseUrl}/api/dashboard`, { headers: { cookie } });
    expect(dashRes.status).toBe(200);
    const dash = (await dashRes.json()) as { metrics: { totalSpendUsd: number } };
    expect(dash.metrics.totalSpendUsd).toBeGreaterThan(0);

    const stRes = await fetch(`${baseUrl}/api/statements`, { headers: { cookie } });
    expect(stRes.status).toBe(200);
    const stJson = (await stRes.json()) as {
      overview: { statements: unknown[]; eodSummaryText: string };
    };
    expect(stJson.overview.statements.length).toBeGreaterThanOrEqual(10);
    expect(stJson.overview.eodSummaryText).toMatch(/Aaj ka hisaab/);

    const wfRes = await fetch(`${baseUrl}/api/workflows`, { headers: { cookie } });
    expect(wfRes.status).toBe(200);
    const wfSteps = await fetch(`${baseUrl}/api/workflows/${stk.workflow_id}/steps`, {
      headers: { cookie },
    });
    expect(wfSteps.status).toBe(200);
    const missingSteps = await fetch(`${baseUrl}/api/workflows/does-not-exist/steps`, {
      headers: { cookie },
    });
    expect(missingSteps.status).toBe(404);

    const outRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(outRes.status).toBe(200);

    // Also exercise WS tap_undo and ping/audio_chunk metrics path
    const freshCookie = await login('1234');
    const tRes = await fetch(`${baseUrl}/api/ws-ticket`, {
      method: 'POST',
      headers: { cookie: freshCookie },
    });
    const { ticket } = (await tRes.json()) as { ticket: string };
    const wsUrl = baseUrl.replace(/^http/, 'ws');
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}/ws?ticket=${encodeURIComponent(ticket)}`);
      const seen: string[] = [];
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('WS tap test timeout'));
      }, 8000);
      ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(String(ev.data)) as { type: string };
        seen.push(msg.type);
        if (msg.type === 'session_ready') {
          ws.send(JSON.stringify({ type: 'ping', clientTsMs: Date.now() }));
          ws.send(
            JSON.stringify({
              type: 'audio_chunk',
              dataBase64: Buffer.from(
                'SCRIPTED_TEXT:Sharma ji ko 1 kilo chawal udhaar likh do',
              ).toString('base64'),
              seq: 0,
            }),
          );
          ws.send(JSON.stringify({ type: 'audio_end' }));
        } else if (msg.type === 'proposal_updated') {
          clearTimeout(timer);
          ws.close();
          expect(seen).toContain('pong');
          expect(seen).toContain('latency_metric');
          resolve();
        }
      });
    });
  });

  it('exercises proposalResolver branches and cancel_proposal', async () => {
    const executor = new ToolExecutor(conn);
    const exact = await resolveCustomerOrClarify(executor.catalog, SEED_MERCHANT.id, 'cust-sharma');
    expect(exact.resolved).toBe(true);
    const fuzzyCust = await resolveCustomerOrClarify(
      executor.catalog,
      SEED_MERCHANT.id,
      'Sharma ji',
    );
    expect(fuzzyCust.resolved).toBe(true);

    const lowConfCust = await resolveCustomerOrClarify(
      {
        ...executor.catalog,
        getCustomerById: async () => null,
        findCustomers: async () => ({ status: 'LOW_CONFIDENCE', options: [] }),
      } as unknown as typeof executor.catalog,
      SEED_MERCHANT.id,
      'uncertain',
    );
    expect(lowConfCust.resolved).toBe(false);

    await expect(
      resolveCustomerOrClarify(executor.catalog, SEED_MERCHANT.id, 'zzzzunknowncustomer'),
    ).rejects.toThrow();

    const itemFuzzy = await resolveItemOrClarify(executor.catalog, SEED_MERCHANT.id, 'chawal');
    expect(itemFuzzy.resolved).toBe(true);
    const itemAmb = await resolveItemOrClarify(executor.catalog, SEED_MERCHANT.id, 'dal');
    expect(itemAmb.resolved).toBe(false);
    await expect(
      resolveItemOrClarify(executor.catalog, SEED_MERCHANT.id, 'zzzzunknownitem'),
    ).rejects.toThrow();

    const pay = await executor.execute(
      'propose_payment_received',
      { customer_ref: 'Sharma ji', amount_rupees: 50 },
      ctx('s-api-2', 't4'),
    );
    expect(pay.ok).toBe(true);

    const cancelled = await executor.execute(
      'cancel_proposal',
      { proposal_id: pay.workflow_id },
      ctx('s-api-2', 't5'),
    );
    expect(cancelled.ok).toBe(true);
    expect(cancelled.state).toBe('CANCELLED');

    const adjs = await resolveStockAdjustments(executor.catalog, SEED_MERCHANT.id, [
      { item_ref: 'item-chawal', delta: 2, reason: 'restock' },
    ]);
    expect(adjs[0]?.itemId).toBe('item-chawal');

    const itemRes = await resolveItemOrClarify(executor.catalog, SEED_MERCHANT.id, 'item-chawal');
    expect(itemRes.resolved).toBe(true);
    const lines = [
      {
        itemId: 'item-chawal',
        itemName: 'Basmati Chawal',
        unit: 'kg',
        requestedQtyMilli: parseLineQtyMilli(2),
        unitPricePaise: 9000,
      },
    ];
    expect(
      buildSaleReadback({
        customerName: 'Ramesh Sharma',
        lines,
        totalPaise: 18000,
        newBalancePaise: 138000,
        lang: 'ta',
        requiresApproval: false,
      }),
    ).toMatch(/kanakkil/);
    expect(buildSnapshotLines(lines)[0]?.lineTotalPaise).toBe(18000);

    // Enforce spend guard live check when exceeded
    const prevForce = process.env.FORCE_SPEND_GUARD;
    const prevCap = process.env.SPEND_CAP_USD;
    process.env.FORCE_SPEND_GUARD = 'true';
    process.env.SPEND_CAP_USD = '0';
    try {
      await expect(enforceLiveSpendGuard(conn, SEED_MERCHANT.id, 'scripted')).rejects.toThrow(
        /spend cap/i,
      );
    } finally {
      process.env.FORCE_SPEND_GUARD = prevForce;
      process.env.SPEND_CAP_USD = prevCap;
    }

    // Exercise owner approval REJECTED branch end-to-end
    const overLimit = await executor.execute(
      'propose_credit_sale',
      { customer_ref: 'Kailash', lines: [{ item_ref: 'chawal', quantity: 5 }] },
      ctx('s-api-3', 't-rej-prop'),
    );
    expect(overLimit.ok).toBe(true);
    await executor.execute(
      'confirm_proposal',
      { proposal_id: overLimit.workflow_id },
      ctx('s-api-3', 't-rej-conf', overLimit.workflow_id),
    );
    const ownerCookie = await login('9999');
    const aprListRes = await fetch(`${baseUrl}/api/approvals`, {
      headers: { cookie: ownerCookie },
    });
    const { approvals } = (await aprListRes.json()) as { approvals: Array<{ id: string }> };
    expect(approvals.length).toBeGreaterThanOrEqual(1);
    const rejRes = await fetch(`${baseUrl}/api/approvals/${approvals[0]!.id}/decide`, {
      method: 'POST',
      headers: { cookie: ownerCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'REJECTED', note: 'Clear previous balance first' }),
    });
    expect(rejRes.status).toBe(200);
  });
});
