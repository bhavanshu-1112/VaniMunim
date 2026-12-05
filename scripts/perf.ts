import { writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import type { ServerWsEvent } from '@vanimunim/shared';
import { createDbConnection } from '../apps/server/src/infrastructure/db/connection.js';
import { seedDatabase } from '../apps/server/src/infrastructure/db/seed.js';
import { buildServerApp } from '../apps/server/src/interface/app.js';

interface SessionSample {
  toolMs: number;
  overheadMs: number;
  pingRttMs: number;
  totalTurnMs: number;
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number((sorted[idx] ?? 0).toFixed(2));
}

interface ConnectedClient {
  ws: WebSocket;
  sessionIndex: number;
  runTurn: () => Promise<SessionSample>;
}

function connectSession(wsUrl: string, sessionIndex: number): Promise<ConnectedClient> {
  return new Promise((resolveConn, rejectConn) => {
    const ws = new WebSocket(wsUrl);
    let pingSentAt = 0;
    let pingRttMs = 0;
    let serverOverheadMs = 0;
    let sentAt = 0;
    let toolMs = 0;
    let turnResolve: ((s: SessionSample) => void) | null = null;
    let turnReject: ((err: Error) => void) | null = null;
    let turnTimer: NodeJS.Timeout | null = null;

    const readyTimer = setTimeout(() => {
      ws.close();
      rejectConn(new Error(`Connect timeout on session ${sessionIndex}`));
    }, 10_000);

    const dispatchSamplePrompt = (): void => {
      const customers = ['Sharma ji', 'Verma ji', 'Patel bhai', 'Kailash', 'Murugan Annan'];
      const customer = customers[sessionIndex % customers.length] ?? 'Sharma ji';
      const qty = (sessionIndex % 5) + 1;
      sentAt = performance.now();
      ws.send(
        JSON.stringify({
          type: 'text_input',
          text: `${customer} ko ${qty} kilo chawal udhaar likh do`,
        }),
      );
    };

    const onReady = (): void => {
      clearTimeout(readyTimer);
      resolveConn({
        ws,
        sessionIndex,
        runTurn: () =>
          new Promise<SessionSample>((res, rej) => {
            turnResolve = res;
            turnReject = rej;
            turnTimer = setTimeout(() => rej(new Error(`Turn timeout ${sessionIndex}`)), 15_000);
            pingSentAt = performance.now();
            ws.send(JSON.stringify({ type: 'ping', clientTsMs: Date.now() }));
            ws.send(
              JSON.stringify({
                type: 'audio_chunk',
                dataBase64: Buffer.alloc(640).toString('base64'),
                seq: 0,
              }),
            );
          }),
      });
    };

    const finishTurn = (): void => {
      const totalTurnMs = performance.now() - sentAt;
      if (turnTimer) clearTimeout(turnTimer);
      ws.close();
      turnResolve?.({
        toolMs: Number(toolMs.toFixed(2)),
        overheadMs: Number(serverOverheadMs.toFixed(2)),
        pingRttMs: Number(pingRttMs.toFixed(2)),
        totalTurnMs: Number(totalTurnMs.toFixed(2)),
      });
    };

    const failTurn = (message: string): void => {
      if (turnTimer) clearTimeout(turnTimer);
      ws.close();
      turnReject?.(new Error(`Session ${sessionIndex} error: ${message}`));
    };

    const onLatencyMetric = (msg: Extract<ServerWsEvent, { type: 'latency_metric' }>): void => {
      if (msg.toolLatencyMs !== undefined) {
        toolMs += msg.toolLatencyMs;
      } else if (msg.responseLatencyMs === undefined) {
        serverOverheadMs = msg.serverOverheadMs;
      }
    };

    const handleEvent = (msg: ServerWsEvent): void => {
      if (msg.type === 'session_ready') onReady();
      if (msg.type === 'pong') {
        pingRttMs = performance.now() - pingSentAt;
        dispatchSamplePrompt();
      }
      if (msg.type === 'latency_metric') onLatencyMetric(msg);
      if (msg.type === 'transcript' && msg.speaker === 'agent' && msg.isFinal) finishTurn();
      if (msg.type === 'error') failTurn(msg.message);
    };

    ws.addEventListener('message', (ev) => {
      handleEvent(JSON.parse(String(ev.data)) as ServerWsEvent);
    });
    ws.addEventListener('error', (err) => {
      clearTimeout(readyTimer);
      if (turnTimer) clearTimeout(turnTimer);
      const detail = (err as { error?: unknown }).error ?? err;
      const e = new Error(
        `WS error on session ${sessionIndex}: ${detail instanceof Error ? detail.message : String(detail)}`,
      );
      rejectConn(e);
      turnReject?.(e);
    });
  });
}

async function runConcurrentBatch(
  baseUrl: string,
  wsBase: string,
  cookie: string,
  concurrency: number,
): Promise<SessionSample[]> {
  const tickets = await Promise.all(
    Array.from({ length: concurrency }, async () => {
      const res = await fetch(`${baseUrl}/api/ws-ticket`, {
        method: 'POST',
        headers: { cookie },
      });
      if (!res.ok) throw new Error(`Ticket failed: ${res.status}`);
      const json = (await res.json()) as { ticket: string };
      return json.ticket;
    }),
  );

  const clients = await Promise.all(
    tickets.map((ticket, i) =>
      connectSession(`${wsBase}/ws?ticket=${encodeURIComponent(ticket)}`, i),
    ),
  );
  return Promise.all(clients.map((c) => c.runTurn()));
}

async function main(): Promise<void> {
  process.env.NODE_ENV = 'test';
  process.env.LIVE_ADAPTER = 'scripted';
  process.env.MAX_CONCURRENT_SESSIONS = '100';
  process.env.MAX_SESSIONS_PER_MERCHANT = '100';
  process.env.RATE_LIMIT_MAX = '5000';

  const conn = await createDbConnection({ usePglite: true });
  await seedDatabase(conn);
  await conn.db.updateTable('stock_levels').set({ qty: '10000.000' }).execute();

  const { app, sessionManager } = await buildServerApp({ conn });
  try {
    const addr = await app.listen({ port: 0, host: '127.0.0.1' });
    const wsBase = addr.replace('http://', 'ws://');

    const loginRes = await fetch(`${addr}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pin: '1234' }),
    });
    const cookie = (loginRes.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

    // Warmup 1 session before timed 50-session concurrency batch
    await runConcurrentBatch(addr, wsBase, cookie, 1);

    const concurrency = 50;
    const t0 = performance.now();
    const samples = await runConcurrentBatch(addr, wsBase, cookie, concurrency);
    const totalWallMs = Number((performance.now() - t0).toFixed(2));

    const toolValues = samples.map((s) => s.toolMs);
    const overheadValues = samples.map((s) => s.overheadMs);
    const pingValues = samples.map((s) => s.pingRttMs);
    const turnValues = samples.map((s) => s.totalTurnMs);

    const toolP50 = percentile(toolValues, 50);
    const toolP95 = percentile(toolValues, 95);
    const overheadP50 = percentile(overheadValues, 50);
    const overheadP95 = percentile(overheadValues, 95);
    const pingP50 = percentile(pingValues, 50);
    const pingP95 = percentile(pingValues, 95);
    const turnP50 = percentile(turnValues, 50);
    const turnP95 = percentile(turnValues, 95);

    const report = [
      '# VaniMunim Performance & Load Test Report',
      '',
      'Generated by `scripts/perf.ts` (`npm run perf`) against real Fastify + WebSocket + ToolExecutor + PostgreSQL/PGlite stack.',
      '',
      '## Test Configuration',
      '',
      `- **Concurrent Sessions**: ${concurrency}`,
      '- **Scenario Executed per Session**: Scripted Hinglish credit sale (`propose_credit_sale` + PostgreSQL row locks + idempotency + read-back)',
      `- **Total Batch Wall Time**: ${totalWallMs} ms`,
      '',
      '## Measured Latency Distribution',
      '',
      '| Metric | Target | Measured p50 | Measured p95 | Status |',
      '| --- | --- | ---: | ---: | --- |',
      `| Tool execution (Postgres + domain rules) | p95 < 150 ms | ${toolP50} ms | ${toolP95} ms | ${toolP95 < 150 ? 'PASS' : 'FAIL'} |`,
      `| Server WS audio frame relay overhead | p95 < 50 ms | ${overheadP50} ms | ${overheadP95} ms | ${overheadP95 < 50 ? 'PASS' : 'FAIL'} |`,
      `| End-to-end scripted voice turn (50 concurrent) | p50 < 1000 ms, p95 < 2000 ms | ${turnP50} ms | ${turnP95} ms | ${turnP95 < 2000 ? 'PASS' : 'FAIL'} |`,
      `| WS ping/pong loopback RTT (in-process batch) | Observational | ${pingP50} ms | ${pingP95} ms | MEASURED |`,
      '',
      '## Notes',
      '',
      '- Live Gemini Live API audio round-trip latency depends on network + Vertex AI inference (`eval:live` measures real Gemini turn latency when credentials are configured).',
      '- Embedded PGlite runs single-process WASM SQL inside Node; external PostgreSQL 16 under Cloud SQL connection pooling gives true multi-core parallelism.',
      '',
    ].join('\n');

    const outPath = resolve('docs/PERF_REPORT.md');
    writeFileSync(outPath, report, 'utf8');
    process.stdout.write(
      `50-session load test complete in ${totalWallMs}ms | tool p95=${toolP95}ms | overhead p95=${overheadP95}ms\n`,
    );

    if (toolP95 >= 150 || overheadP95 >= 50) {
      throw new Error(
        `Latency SLO missed: toolP95=${toolP95}ms (limit 150ms), overheadP95=${overheadP95}ms (limit 50ms)`,
      );
    }
  } finally {
    sessionManager.closeAll();
    await app.close();
    await conn.close();
  }
}

main().catch((err) => {
  process.stderr.write(`${String(err)}\n`);
  process.exit(1);
});
