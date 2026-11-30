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

export const SECURE_API_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};

export interface HeaderReadableRequest {
  headers: Pick<Headers, 'get'>;
}

function extractHostname(hostHeaderValue: string): string {
  const trimmed = hostHeaderValue.trim().toLowerCase();
  if (trimmed.startsWith('[')) {
    const closeIdx = trimmed.indexOf(']');
    return closeIdx !== -1 ? trimmed.slice(0, closeIdx + 1) : trimmed;
  }
  return trimmed.split(':')[0] || '';
}

function isLoopbackHostName(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
}

export function verifyLocalMutationAuth(req: HeaderReadableRequest): {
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

  // In web preview mode, ensure cross-site requests cannot trigger host mutations or server API calls
  const rawOrigin = req.headers.get('origin');
  const rawForwardedHost = req.headers.get('x-forwarded-host') || '';
  const rawHost = req.headers.get('host') || '';

  if (rawOrigin !== null) {
    const origin = rawOrigin.trim();
    if (!origin || origin.toLowerCase() === 'null') {
      return { authorized: false, reason: 'Null or empty Origin header rejected.' };
    }

    try {
      const originUrl = new URL(origin);
      if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
        return { authorized: false, reason: 'Non-HTTP Origin protocol rejected.' };
      }

      const originHost = originUrl.host.toLowerCase();
      const originHostname = originUrl.hostname.toLowerCase();

      const candidateHosts = [
        ...rawForwardedHost.split(','),
        ...rawHost.split(','),
      ]
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean);

      if (candidateHosts.length > 0) {
        const candidateHostnames = candidateHosts.map(extractHostname);
        const matchesExactHost = candidateHosts.some(
          (candidate, idx) => candidate === originHost || candidateHostnames[idx] === originHostname
        );
        const isLoopbackPair =
          isLoopbackHostName(originHostname) &&
          candidateHostnames.some((h) => isLoopbackHostName(h));

        // Only allow Cloud Run preview proxy fallback when the proxy stripped X-Forwarded-Host
        // (i.e., no external `.run.app` host was forwarded and only internal bind addresses exist).
        // When any `.run.app` host IS present in candidateHosts, exact host match is required.
        const hasExternalRunAppCandidate = candidateHostnames.some((h) => h.endsWith('.run.app'));
        const isCloudRunPreviewProxy =
          !hasExternalRunAppCandidate &&
          originHostname.endsWith('.run.app') &&
          candidateHostnames.some((h) => isLoopbackHostName(h) || h === '0.0.0.0');

        if (!matchesExactHost && !isLoopbackPair && !isCloudRunPreviewProxy) {
          return {
            authorized: false,
            reason: `Cross-origin request rejected (${originHost} not allowed for host [${candidateHosts.join(', ')}]).`,
          };
        }
      }
    } catch {
      return { authorized: false, reason: 'Malformed Origin header.' };
    }
  }

  return { authorized: true, reason: null };
}

/**
 * Validates that a local model endpoint is strictly an HTTP/HTTPS loopback URL
 * with no embedded credentials, preserving air-gap isolation.
 */
export function validateLoopbackHttpUrl(
  rawUrl: string
): { ok: true; url: URL } | { ok: false; error: string } {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed || trimmed.length > 512 || /[\0\r\n]/.test(trimmed)) {
    return { ok: false, error: 'Malformed local llama.cpp endpoint URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Malformed local llama.cpp endpoint URL.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'Local llama.cpp endpoint must use http:// or https:// protocol.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: 'Embedded URL credentials are not permitted in local llama.cpp endpoint URLs.',
    };
  }

  const hostLower = parsed.hostname.toLowerCase();
  if (!isLoopbackHostName(hostLower)) {
    return {
      ok: false,
      error:
        'Local llama.cpp mode only connects to loopback (127.0.0.1, localhost, or [::1]) to preserve air-gap isolation.',
    };
  }

  return { ok: true, url: parsed };
}

export type BoundedJsonResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: 400 | 413; error: string };

/**
 * Reads and parses a JSON object request body with a strict byte ceiling,
 * rejecting malformed JSON with HTTP 400 instead of silently falling back to defaults.
 */
export async function parseBoundedJsonBody<T extends Record<string, unknown> = Record<string, unknown>>(
  req: Pick<Request, 'headers' | 'body' | 'text'>,
  options: { maxBytes?: number; allowEmpty?: boolean } = {}
): Promise<BoundedJsonResult<T>> {
  const maxBytes = options.maxBytes ?? 64 * 1024;
  const allowEmpty = options.allowEmpty ?? true;

  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: `Request body exceeds maximum allowed size of ${maxBytes} bytes.`,
      };
    }
  }

  let rawText = '';
  try {
    if (req.body && typeof req.body.getReader === 'function') {
      const reader = req.body.getReader();
      const chunks: Buffer[] = [];
      let total = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel('JSON body limit exceeded');
            return {
              ok: false,
              status: 413,
              error: `Request body exceeds maximum allowed size of ${maxBytes} bytes.`,
            };
          }
          chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
        }
      } finally {
        reader.releaseLock();
      }
      rawText = Buffer.concat(chunks, total).toString('utf8');
    } else {
      rawText = await req.text();
      if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
        return {
          ok: false,
          status: 413,
          error: `Request body exceeds maximum allowed size of ${maxBytes} bytes.`,
        };
      }
    }
  } catch {
    return { ok: false, status: 400, error: 'Unable to read request body.' };
  }

  if (rawText.trim().length === 0) {
    if (allowEmpty) {
      return { ok: true, data: {} as T };
    }
    return { ok: false, status: 400, error: 'Request body must be a non-empty JSON object.' };
  }

  try {
    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'Request body must be a valid JSON object.' };
    }
    return { ok: true, data: parsed as T };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
}
