import { PGlite } from '@electric-sql/pglite';

describe('server integration smoke', () => {
  it('verifies Postgres engine responds to SELECT 1', async () => {
    const db = new PGlite();
    const res = await db.query<{ ok: number }>('SELECT 1 AS ok');
    expect(res.rows[0]?.ok).toBe(1);
    await db.close();
  });
});
