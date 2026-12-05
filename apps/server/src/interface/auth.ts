import { randomUUID } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { SignJWT, jwtVerify } from 'jose';
import type { UserRole } from '@vanimunim/shared';
import { DomainError } from '../domain/index.js';

export interface AuthSession {
  userId: string;
  merchantId: string;
  role: UserRole;
  name: string;
}

export const AUTH_COOKIE_NAME = 'vanimunim_token';
const DEV_FALLBACK_SECRET = 'dev-only-change-me-at-least-32-chars-long';

export function assertValidJwtConfig(): void {
  const secret = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production' && (!secret || secret.length < 32)) {
    throw new Error('JWT_SECRET must be set to at least 32 characters in production.');
  }
}

function getJwtKey(): Uint8Array {
  assertValidJwtConfig();
  const secret = process.env.JWT_SECRET ?? DEV_FALLBACK_SECRET;
  return new TextEncoder().encode(secret);
}

export async function signSessionJwt(session: AuthSession): Promise<string> {
  return new SignJWT({
    merchantId: session.merchantId,
    role: session.role,
    name: session.name,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(session.userId)
    .setIssuedAt()
    .setExpirationTime('8h')
    .sign(getJwtKey());
}

export async function verifySessionJwt(token: string): Promise<AuthSession> {
  try {
    const { payload } = await jwtVerify(token, getJwtKey());
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.merchantId !== 'string' ||
      (payload.role !== 'shopkeeper' && payload.role !== 'owner') ||
      typeof payload.name !== 'string'
    ) {
      throw new Error('Malformed JWT claims');
    }
    return {
      userId: payload.sub,
      merchantId: payload.merchantId,
      role: payload.role,
      name: payload.name,
    };
  } catch {
    throw new DomainError({ code: 'UNAUTHORIZED', safeMessage: 'Invalid or expired session.' });
  }
}

export async function requireAuthFromRequest(req: FastifyRequest): Promise<AuthSession> {
  const token = req.cookies[AUTH_COOKIE_NAME];
  if (!token) {
    throw new DomainError({ code: 'UNAUTHORIZED', safeMessage: 'Authentication required.' });
  }
  return verifySessionJwt(token);
}

interface TicketEntry {
  session: AuthSession;
  expiresAtMs: number;
}

export class WsTicketStore {
  private readonly tickets = new Map<string, TicketEntry>();

  issue(session: AuthSession, ttlMs = 30_000): string {
    this.pruneExpired();
    const ticket = randomUUID();
    this.tickets.set(ticket, { session, expiresAtMs: Date.now() + ttlMs });
    return ticket;
  }

  consume(ticket: string): AuthSession | null {
    this.pruneExpired();
    const entry = this.tickets.get(ticket);
    this.tickets.delete(ticket);
    if (!entry || entry.expiresAtMs < Date.now()) {
      return null;
    }
    return entry.session;
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [k, v] of this.tickets.entries()) {
      if (v.expiresAtMs < now) {
        this.tickets.delete(k);
      }
    }
  }
}
