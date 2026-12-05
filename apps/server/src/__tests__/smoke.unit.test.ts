import { buildHealthApp } from '../index.js';

describe('server unit smoke', () => {
  it('responds to /health', async () => {
    const app = buildHealthApp();
    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    const res = await fetch(`${address}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, service: 'VaniMunim' });
    await app.close();
  });
});
