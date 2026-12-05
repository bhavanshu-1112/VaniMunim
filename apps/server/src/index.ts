import Fastify from 'fastify';
import { APP_NAME } from '@vanimunim/shared';

export function buildHealthApp() {
  const app = Fastify({ logger: false });
  app.get('/health', async () => ({ ok: true, service: APP_NAME }));
  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = buildHealthApp();
  const port = Number(process.env.PORT ?? 3001);
  const host = process.env.HOST ?? '127.0.0.1';
  await app.listen({ port, host });
}
