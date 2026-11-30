import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { inspectBinaryHeaderBytes } from '@/lib/rea-static-analyzer';
import { formatDisplayEvidenceId, type VerificationRecord } from '@/lib/crypto';
import { SECURE_API_HEADERS } from '@/lib/local-auth-guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB binary safety cap
const MAX_JSON_BODY_BYTES = Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 4096;
const HEADER_WINDOW_BYTES = 65_536;

function sanitizeFileName(raw: string | null | undefined): string {
  const cleaned = (raw || 'uploaded.bin')
    .replace(/[\0\r\n/\\]/g, '_')
    .trim()
    .slice(0, 180);
  return cleaned || 'uploaded.bin';
}

/**
 * Reads a Web ReadableStream with a hard pre-allocation byte ceiling so oversized
 * requests are terminated BEFORE allocating unbounded RAM.
 */
async function readBoundedRequestBytes(
  req: NextRequest,
  maxBytes: number
): Promise<{ ok: true; buffer: Buffer } | { ok: false; status: 413 | 400; error: string }> {
  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: `Declared Content-Length (${declared} bytes) exceeds maximum limit (${maxBytes} bytes).`,
      };
    }
  }

  if (!req.body) {
    return { ok: false, status: 400, error: 'Request body is empty.' };
  }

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
        await reader.cancel('Payload size limit exceeded');
        return {
          ok: false,
          status: 413,
          error: `Streaming upload exceeded ${maxBytes} byte maximum limit.`,
        };
      }
      chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
    }
  } finally {
    reader.releaseLock();
  }

  return { ok: true, buffer: Buffer.concat(chunks, total) };
}

function validateAndDecodeBase64Strict(
  rawBase64: string,
  maxDecodedBytes: number
): { ok: true; bytes: Buffer } | { ok: false; status: 400 | 413; error: string } {
  const compact = rawBase64.replace(/\s+/g, '');
  if (compact.length === 0) {
    return { ok: false, status: 400, error: 'Base64 payload must be non-empty.' };
  }
  if (compact.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) {
    return { ok: false, status: 400, error: 'Malformed base64 encoding rejected before allocation.' };
  }
  const padding = compact.endsWith('==') ? 2 : compact.endsWith('=') ? 1 : 0;
  const estimatedDecodedBytes = (compact.length / 4) * 3 - padding;
  if (estimatedDecodedBytes > maxDecodedBytes) {
    return {
      ok: false,
      status: 413,
      error: `Decoded base64 payload (${estimatedDecodedBytes} bytes) exceeds ${maxDecodedBytes} byte limit.`,
    };
  }
  const decoded = Buffer.from(compact, 'base64');
  if (decoded.byteLength > maxDecodedBytes) {
    return { ok: false, status: 413, error: 'Decoded payload exceeds 10 MiB maximum size.' };
  }
  return { ok: true, bytes: decoded };
}

/**
 * Hardened server-side full-file SHA-256 + static binary header inspection route (M2.1).
 * Enforces streaming byte limits prior to memory allocation and strict base64 validation.
 */
export async function POST(req: NextRequest) {
  const started = performance.now();
  try {
    const contentType = (req.headers.get('content-type') || '').toLowerCase();
    let fileName = sanitizeFileName(req.headers.get('x-file-name'));
    let rawBytes: Buffer;

    if (contentType.includes('application/json')) {
      const bounded = await readBoundedRequestBytes(req, MAX_JSON_BODY_BYTES);
      if (!bounded.ok) {
        return NextResponse.json(
          { error: bounded.error },
          { status: bounded.status, headers: SECURE_API_HEADERS }
        );
      }
      const body = JSON.parse(bounded.buffer.toString('utf8')) as {
        fileName?: unknown;
        base64?: unknown;
      };
      if (typeof body.fileName === 'string') {
        fileName = sanitizeFileName(body.fileName);
      }
      if (typeof body.base64 !== 'string') {
        return NextResponse.json(
          { error: 'Expected non-empty base64 string or application/octet-stream body.' },
          { status: 400, headers: SECURE_API_HEADERS }
        );
      }
      const decoded = validateAndDecodeBase64Strict(body.base64, MAX_UPLOAD_BYTES);
      if (!decoded.ok) {
        return NextResponse.json(
          { error: decoded.error },
          { status: decoded.status, headers: SECURE_API_HEADERS }
        );
      }
      rawBytes = decoded.bytes;
    } else {
      const bounded = await readBoundedRequestBytes(req, MAX_UPLOAD_BYTES);
      if (!bounded.ok) {
        return NextResponse.json(
          { error: bounded.error },
          { status: bounded.status, headers: SECURE_API_HEADERS }
        );
      }
      rawBytes = bounded.buffer;
    }

    const serverSha256 = crypto.createHash('sha256').update(rawBytes).digest('hex');
    const headerSlice =
      rawBytes.byteLength > HEADER_WINDOW_BYTES
        ? rawBytes.subarray(0, HEADER_WINDOW_BYTES)
        : rawBytes;

    const inspection = inspectBinaryHeaderBytes({
      fileName,
      bytes: headerSlice,
      originalFileSizeBytes: rawBytes.byteLength,
      fullFileSha256: serverSha256,
    });

    const verificationRecord: VerificationRecord = {
      inputArtifactId: serverSha256,
      displayEvidenceId: formatDisplayEvidenceId(serverSha256),
      actualByteLength: rawBytes.byteLength,
      bytesProcessed: rawBytes.byteLength,
      hashScope: 'full_file',
      requestedEngine: 'node-crypto-sha256',
      executedEngine: 'node-crypto-sha256',
      independentVerificationEngine: null,
      expectedDigest: null,
      observedDigest: serverSha256,
      durationMs: Math.max(0, Math.round((performance.now() - started) * 100) / 100),
      status: 'computed_single_engine',
      failureReason: null,
      softwareRevision: 'rea-workbench-m2.1',
      runId: `srv_hash_${Date.now().toString(36)}`,
    };

    return NextResponse.json(
      {
        serverSha256,
        originalFileSizeBytes: rawBytes.byteLength,
        inspectedBytesCount: headerSlice.byteLength,
        isPartialWindowInspected: rawBytes.byteLength > headerSlice.byteLength,
        verificationRecord,
        inspection,
      },
      {
        status: 200,
        headers: SECURE_API_HEADERS,
      }
    );
  } catch {
    return NextResponse.json(
      { error: 'Unable to hash or inspect binary payload.' },
      { status: 400, headers: SECURE_API_HEADERS }
    );
  }
}
