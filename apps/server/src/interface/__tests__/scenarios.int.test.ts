import type { ServerWsEvent } from '@vanimunim/shared';
import { createDbConnection, type DbConnection } from '../../infrastructure/db/connection.js';
import { seedDatabase } from '../../infrastructure/db/seed.js';
import { CatalogRepository } from '../../infrastructure/db/repositories/catalogRepo.js';
import { ScriptedLiveAdapter } from '../../infrastructure/live/scriptedAdapter.js';
import { buildServerApp } from '../app.js';

function connectWs(url: string): Promise<{
  ws: WebSocket;
  events: ServerWsEvent[];
  waitFrom: (
    fromIdx: number,
    pred: (e: ServerWsEvent) => boolean,
    timeoutMs?: number,
  ) => Promise<ServerWsEvent>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const events: ServerWsEvent[] = [];
    const waiters: Array<{
      fromIdx: number;
      pred: (e: ServerWsEvent) => boolean;
      res: (e: ServerWsEvent) => void;
    }> = [];

    ws.addEventListener('message', (ev) => {
      const parsed = JSON.parse(String(ev.data)) as ServerWsEvent;
      const idx = events.length;
      events.push(parsed);
      for (let i = waiters.length - 1; i >= 0; i -= 1) {
        const w = waiters[i];
        if (w && idx >= w.fromIdx && w.pred(parsed)) {
          waiters.splice(i, 1);
          w.res(parsed);
        }
      }
    });

    ws.addEventListener('open', () => {
      resolve({
        ws,
        events,
        waitFrom(fromIdx, pred, timeoutMs = 4000) {
          const existing = events.slice(fromIdx).find(pred);
          if (existing) return Promise.resolve(existing);
          return new Promise((res, rej) => {
            const timer = setTimeout(() => rej(new Error('WS event timeout')), timeoutMs);
            waiters.push({
              fromIdx,
              pred,
              res: (e) => {
                clearTimeout(timer);
                res(e);
              },
            });
          });
        },
      });
    });
    ws.addEventListener('error', (err) => reject(err));
  });
}

describe('Scenarios S4 to S12 end-to-end (integration)', () => {
  let conn: DbConnection;
  let baseUrl: string;
  let wsBaseUrl: string;
  let closeApp: () => Promise<void>;

  beforeAll(async () => {
    conn = await createDbConnection({ usePglite: true });
    await seedDatabase(conn);
    const { app } = await buildServerApp({
      conn,
      createLiveAdapter: () => new ScriptedLiveAdapter(),
    });
    baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
    wsBaseUrl = baseUrl.replace(/^http/, 'ws');
    closeApp = () => app.close();
  }, 30_000);

  afterAll(async () => {
    await closeApp();
    await conn.close();
  });

  async function loginCookie(pin: string): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    expect(res.status).toBe(200);
    return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }

  async function openClient(cookie: string) {
    const tRes = await fetch(`${baseUrl}/api/ws-ticket`, {
      method: 'POST',
      headers: { cookie },
    });
    const { ticket } = (await tRes.json()) as { ticket: string };
    const client = await connectWs(`${wsBaseUrl}/ws?ticket=${ticket}`);
    await client.waitFrom(0, (e) => e.type === 'session_ready');
    return client;
  }

  it('runs S4 Tanglish, S5 ambiguous, S6 low-confidence, S8 duplicate, S9 stock, S10 undo, S11 payment, S12 multi-action', async () => {
    const catalog = new CatalogRepository(conn);
    const shopCookie = await loginCookie('1234');
    const client = await openClient(shopCookie);

    const sendAndWaitAgent = async (text: string, needle: RegExp) => {
      const idx = client.events.length;
      client.ws.send(JSON.stringify({ type: 'text_input', text }));
      return client.waitFrom(
        idx,
        (e) => e.type === 'transcript' && e.speaker === 'agent' && needle.test(e.text),
      );
    };

    // S4: Tanglish credit sale (Murugan Annan 2 packet milk = ₹64)
    await sendAndWaitAgent(
      'Murugan annan-kku rendu packet milk credit-la ezhuthunga',
      /Murugan Annan/,
    );
    await sendAndWaitAgent('sari podunga', /Entry pakki ho gayi/);

    // S5: Ambiguous name "Sharma"
    await sendAndWaitAgent('Sharma', /Ramesh Sharma|Sharmila Devi/);

    // S6: Low confidence noisy input "Shr"
    await sendAndWaitAgent('Shr', /Sharma|nahi mila/);

    // S9: Insufficient stock (Toor Dal only 2 kg)
    await sendAndWaitAgent('Verma ji ko 5 kilo toor dal udhaar likh do', /sirf 2 kg bacha hai/);

    // S11: Payment received ("Verma ji ne 500 diye")
    const vermaBefore = await catalog.getCustomerById('merchant-1', 'cust-verma');
    await sendAndWaitAgent('Verma ji ne 500 diye', /500/);
    await sendAndWaitAgent('haan', /jama ho gayi/);
    const vermaAfter = await catalog.getCustomerById('merchant-1', 'cust-verma');
    expect(vermaAfter?.balancePaise).toBe((vermaBefore?.balancePaise ?? 0) - 50_000);

    // S10: Undo last committed transaction (reverses Verma ₹500 payment)
    await sendAndWaitAgent('pichla entry cancel karo', /cancel kar doon/);
    await sendAndWaitAgent('haan', /reverse/);
    const vermaAfterUndo = await catalog.getCustomerById('merchant-1', 'cust-verma');
    expect(vermaAfterUndo?.balancePaise).toBe(vermaBefore?.balancePaise);

    // S12: Multi-action (credit sale + stock restock)
    const attaBefore = await catalog.getItemStockById('merchant-1', 'item-atta');
    await sendAndWaitAgent(
      'Patel bhai ko 1 kilo chawal udhaar aur 10 kilo atta stock add',
      /stock update/,
    );
    await sendAndWaitAgent('haan', /Udhaar aur stock dono update/);
    const attaAfter = await catalog.getItemStockById('merchant-1', 'item-atta');
    expect(attaAfter?.stockQtyMilli).toBe((attaBefore?.stockQtyMilli ?? 0) + 10_000);

    // S8: Duplicate detection within N minutes (same Patel 1 kg chawal)
    await sendAndWaitAgent('Patel bhai ko 1 kilo chawal udhaar likh do', /dobara likhna hai/);
    await sendAndWaitAgent('Patel bhai ko 1 kilo chawal udhaar dobara likh do', /Patel/);
    await sendAndWaitAgent('haan', /Entry pakki ho gayi/);

    client.ws.close();
  });

  it('runs S7 over-credit-limit with second-tab owner approval and voice announcement', async () => {
    const shopCookie = await loginCookie('1234');
    const ownerCookie = await loginCookie('9999');
    const counter = await openClient(shopCookie);

    let idx = counter.events.length;
    counter.ws.send(
      JSON.stringify({ type: 'text_input', text: 'Kailash ko 5 kilo chawal udhaar likh do' }),
    );
    await counter.waitFrom(
      idx,
      (e) => e.type === 'proposal_updated' && e.proposal?.state === 'AWAITING_CONFIRMATION',
    );

    idx = counter.events.length;
    counter.ws.send(JSON.stringify({ type: 'text_input', text: 'haan' }));
    await counter.waitFrom(
      idx,
      (e) =>
        e.type === 'transcript' && e.speaker === 'agent' && /owner approval|malik/i.test(e.text),
    );

    const aprRes = await fetch(`${baseUrl}/api/approvals`, { headers: { cookie: ownerCookie } });
    expect(aprRes.status).toBe(200);
    const { approvals } = (await aprRes.json()) as { approvals: Array<{ id: string }> };
    expect(approvals.length).toBeGreaterThanOrEqual(1);

    const announceIdx = counter.events.length;
    const decRes = await fetch(`${baseUrl}/api/approvals/${approvals[0]!.id}/decide`, {
      method: 'POST',
      headers: { cookie: ownerCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'APPROVED', note: 'Regular customer ok' }),
    });
    expect(decRes.status).toBe(200);

    const outcome = await counter.waitFrom(
      announceIdx,
      (e) => e.type === 'approval_outcome' && e.status === 'APPROVED',
    );
    expect(outcome.type).toBe('approval_outcome');
    counter.ws.close();
  });
});
