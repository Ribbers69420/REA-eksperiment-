/**
 * Local Loopback Mutation Auth Guard (Milestone 2 — M2.4A).
 *
 * When running inside the Electron Desktop Loopback Server (`REA_LOCAL_AUTH_TOKEN` set
 * in the server process environment), local mutation routes (`/api/self-heal` POST,
 * `/api/runtime-env` POST) strictly require a matching `X-REA-Local-Token` header checked
 * via constant-time `crypto.timingSafeEqual`.
 *
 * In standard dev/preview web mode where `REA_LOCAL_AUTH_TOKEN` is unset, requests are
 * verified for same-origin / valid Host consistency without breaking normal UI actions.
 */

import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';

export function verifyLocalMutationAuth(req: NextRequest): {
  authorized: boolean;
  reason: string | null;
} {
  const configuredToken = (process.env.REA_LOCAL_AUTH_TOKEN || '').trim();
  if (configuredToken.length > 0) {
    const provided = (req.headers.get('x-rea-local-token') || '').trim();
    const expectedBuf = Buffer.from(configuredToken, 'utf8');
    const providedBuf = Buffer.from(provided, 'utf8');
    if (
      providedBuf.byteLength !== expectedBuf.byteLength ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return {
        authorized: false,
        reason: 'Missing or invalid X-REA-Local-Token for loopback desktop mutation route.',
      };
    }
    return { authorized: true, reason: null };
  }

  // In web preview mode, ensure cross-site form posts cannot silently trigger host mutations
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return {
          authorized: false,
          reason: `Cross-origin mutation rejected (${originHost} !== ${host}).`,
        };
      }
    } catch {
      return { authorized: false, reason: 'Malformed Origin header.' };
    }
  }

  return { authorized: true, reason: null };
}
