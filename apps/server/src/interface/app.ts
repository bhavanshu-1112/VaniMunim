import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyCors from '@fastify/cors';
import fastifyHelmet from '@fastify/helmet';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyWebsocket from '@fastify/websocket';
import { SessionManager } from '../application/sessionManager.js';
import type { DbConnection } from '../infrastructure/db/connection.js';
import { GeminiLiveAdapter } from '../infrastructure/live/geminiLiveAdapter.js';
import { ScriptedLiveAdapter } from '../infrastructure/live/scriptedAdapter.js';
import type { LiveSession } from '../infrastructure/live/types.js';
import { WsTicketStore } from './auth.js';
import { registerApiRoutes } from './routes.js';
import { registerWsGateway } from './wsGateway.js';

export function createLiveAdapterFromEnv(): LiveSession {
  const mode = process.env.LIVE_ADAPTER ?? 'scripted';
  if (mode === 'scripted') {
    return new ScriptedLiveAdapter();
  }
  const backend = process.env.GEMINI_BACKEND === 'api_key' ? 'api_key' : 'vertex';
  return new GeminiLiveAdapter({
    backend,
    model: process.env.GEMINI_LIVE_MODEL ?? 'gemini-live-2.5-flash-native-audio',
    project: process.env.GOOGLE_CLOUD_PROJECT,
    location: process.env.GOOGLE_CLOUD_LOCATION ?? 'us-central1',
    apiKey: process.env.GEMINI_API_KEY,
  });
}

export async function buildServerApp(opts: {
  conn: DbConnection;
  createLiveAdapter?: () => LiveSession;
}): Promise<{ app: FastifyInstance; sessionManager: SessionManager }> {
  const app = Fastify({ logger: false, trustProxy: true });
  const corsRaw =
    process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173,http://127.0.0.1:4173';
  const allowedOrigins = new Set(
    corsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

  await app.register(fastifyHelmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        imgSrc: ["'self'", 'data:'],
      },
    },
  });
  await app.register(fastifyCors, {
    origin: [...allowedOrigins],
    credentials: true,
  });
  await app.register(fastifyCookie);
  const rateLimitMax = Number(process.env.RATE_LIMIT_MAX) || 120;
  await app.register(fastifyRateLimit, {
    max: rateLimitMax,
    timeWindow: '1 minute',
  });
  await app.register(fastifyWebsocket, {
    options: { maxPayload: 96 * 1024 },
  });

  const maxConcurrent = Number(process.env.MAX_CONCURRENT_SESSIONS) || 20;
  const maxPerMerchant = Number(process.env.MAX_SESSIONS_PER_MERCHANT) || 8;
  const sessionManager = new SessionManager(
    opts.conn,
    opts.createLiveAdapter ?? createLiveAdapterFromEnv,
    maxConcurrent,
    maxPerMerchant,
  );
  const ticketStore = new WsTicketStore();

  registerApiRoutes(app, opts.conn, sessionManager, ticketStore);
  registerWsGateway(app, sessionManager, ticketStore, allowedOrigins);

  const webDist = resolve('apps/web/dist');
  if (process.env.NODE_ENV !== 'test' && existsSync(webDist)) {
    const { default: fastifyStatic } = await import('@fastify/static');
    await app.register(fastifyStatic, { root: webDist, prefix: '/' });
  }

  app.addHook('onClose', async () => {
    sessionManager.closeAll();
  });

  return { app, sessionManager };
}
