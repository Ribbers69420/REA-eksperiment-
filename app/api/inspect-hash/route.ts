import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { inspectBinaryHeaderBytes } from '@/lib/rea-static-analyzer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB safety cap
const HEADER_WINDOW_BYTES = 65_536;

function sanitizeFileName(raw: string | null | undefined): string {
  const cleaned = (raw || 'uploaded.bin')
    .replace(/[\0\r\n/\\]/g, '_')
    .trim()
    .slice(0, 180);
  return cleaned || 'uploaded.bin';
}

/**
 * Authoritative server-side full-file SHA-256 + static binary header inspection route.
 * Enables independent cross-verification between browser streaming SHA-256 and Node crypto.
 */
export async function POST(req: NextRequest) {
  try {
    const contentType = (req.headers.get('content-type') || '').toLowerCase();
    let fileName = sanitizeFileName(req.headers.get('x-file-name'));
    let rawBytes: Buffer;

    if (contentType.includes('application/json')) {
      const body = (await req.json()) as { fileName?: unknown; base64?: unknown };
      if (typeof body.fileName === 'string') {
        fileName = sanitizeFileName(body.fileName);
      }
      if (typeof body.base64 !== 'string' || body.base64.length === 0) {
        return NextResponse.json(
          { error: 'Expected non-empty base64 payload or octet-stream body.' },
          { status: 400 }
        );
      }
      if (body.base64.length > Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 16) {
        return NextResponse.json(
          { error: 'Payload exceeds 10 MiB maximum size.' },
          { status: 413 }
        );
      }
      rawBytes = Buffer.from(body.base64, 'base64');
    } else {
      const ab = await req.arrayBuffer();
      if (ab.byteLength > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: 'Payload exceeds 10 MiB maximum size.' },
          { status: 413 }
        );
      }
      rawBytes = Buffer.from(ab);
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

    return NextResponse.json(
      {
        serverSha256,
        originalFileSizeBytes: rawBytes.byteLength,
        inspectedBytesCount: headerSlice.byteLength,
        isPartialWindowInspected: rawBytes.byteLength > headerSlice.byteLength,
        inspection,
      },
      {
        status: 200,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      }
    );
  } catch {
    return NextResponse.json(
      { error: 'Unable to hash or inspect binary payload.' },
      { status: 400 }
    );
  }
}
