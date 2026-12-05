import type { ServerWsEvent } from '@vanimunim/shared';
import { createDbConnection, type DbConnection } from '../../infrastructure/db/connection.js';
import { seedDatabase } from '../../infrastructure/db/seed.js';
import { CatalogRepository } from '../../infrastructure/db/repositories/catalogRepo.js';
import { ScriptedLiveAdapter } from '../../infrastructure/live/scriptedAdapter.js';
import { buildServerApp } from '../app.js';

function connectWs(url: string): Promise<{
  ws: WebSocket;
  events: ServerWsEvent[];
  waitFor: (pred: (e: ServerWsEvent) => boolean, timeoutMs?: number) => Promise<ServerWsEvent>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const events: ServerWsEvent[] = [];
    const waiters: Array<{
      pred: (e: ServerWsEvent) => boolean;
      res: (e: ServerWsEvent) => void;
    }> = [];

    ws.addEventListener('message', (ev) => {
      const parsed = JSON.parse(String(ev.data)) as ServerWsEvent;
      events.push(parsed);
      for (let i = waiters.length - 1; i >= 0; i -= 1) {
        const w = waiters[i];
        if (w && w.pred(parsed)) {
          waiters.splice(i, 1);
          w.res(parsed);
        }
      }
    });

    ws.addEventListener('open', () => {
      resolve({
        ws,
        events,
        waitFor(pred, timeoutMs = 4000) {
          const existing = events.find(pred);
          if (existing) return Promise.resolve(existing);
          return new Promise((res, rej) => {
            const timer = setTimeout(() => rej(new Error('WS event timeout')), timeoutMs);
            waiters.push({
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

describe('Live WS voice loop S1, S2, S3, S15 (integration)', () => {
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

  async function loginAndGetTicket(): Promise<string> {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pin: '1234' }),
    });
    expect(loginRes.status).toBe(200);
    const cookie = loginRes.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('HttpOnly');

    const ticketRes = await fetch(`${baseUrl}/api/ws-ticket`, {
      method: 'POST',
      headers: { cookie: cookie.split(';')[0] ?? '' },
    });
    expect(ticketRes.status).toBe(200);
    const body = (await ticketRes.json()) as { ticket: string };
    return body.ticket;
  }

  it('executes S1 (credit sale), S2 (correction), S3 (barge-in), and S15 (balance query)', async () => {
    const catalog = new CatalogRepository(conn);
    const sharmaStart = await catalog.getCustomerById('merchant-1', 'cust-sharma');
    const ticket = await loginAndGetTicket();

    const client = await connectWs(`${wsBaseUrl}/ws?ticket=${ticket}`);
    await client.waitFor((e) => e.type === 'session_ready');

    // S1: Hinglish credit sale (2 kg chawal @ ₹90 + 1 litre tel @ ₹145 = ₹325 = 32500 paise)
    client.ws.send(
      JSON.stringify({
        type: 'text_input',
        text: 'Sharma ji ko do kilo chawal aur ek litre tel udhaar likh do',
      }),
    );
    await client.waitFor(
      (e) => e.type === 'proposal_updated' && e.proposal?.state === 'AWAITING_CONFIRMATION',
    );
    client.ws.send(JSON.stringify({ type: 'text_input', text: 'haan' }));
    await client.waitFor(
      (e) =>
        e.type === 'transcript' && e.speaker === 'agent' && e.text.includes('Entry pakki ho gayi'),
    );

    const sharmaAfterS1 = await catalog.getCustomerById('merchant-1', 'cust-sharma');
    expect(sharmaAfterS1?.balancePaise).toBe((sharmaStart?.balancePaise ?? 0) + 32500);

    // S2: Spoken correction (5 kg cheeni -> nahi, 3 kg cheeni -> haan)
    const countBeforeS2 = client.events.length;
    client.ws.send(
      JSON.stringify({ type: 'text_input', text: 'Sharma ji ko 5 kilo cheeni udhaar likh do' }),
    );
    await client.waitFor(
      (e) =>
        client.events.indexOf(e) >= countBeforeS2 &&
        e.type === 'proposal_updated' &&
        e.proposal?.totalPaise === 23000,
    );

    const countBeforeRevise = client.events.length;
    client.ws.send(JSON.stringify({ type: 'text_input', text: 'nahi, 3 kilo cheeni' }));
    await client.waitFor(
      (e) =>
        client.events.indexOf(e) >= countBeforeRevise &&
        e.type === 'proposal_updated' &&
        e.proposal?.totalPaise === 13800,
    );

    // S3: Interruption while agent is speaking read-back
    client.ws.send(JSON.stringify({ type: 'text_input', text: 'haan' }));
    await client.waitFor((e) => e.type === 'interrupted');

    // S15: Read-only query
    const countBeforeS15 = client.events.length;
    client.ws.send(JSON.stringify({ type: 'text_input', text: 'Sharma ji ka kitna baaki hai?' }));
    await client.waitFor(
      (e) =>
        client.events.indexOf(e) >= countBeforeS15 &&
        e.type === 'transcript' &&
        e.speaker === 'agent' &&
        e.text.includes('baaki'),
    );

    client.ws.close();
  });
});
