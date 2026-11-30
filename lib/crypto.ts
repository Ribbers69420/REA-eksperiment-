/**
 * Cryptographic File Identity & Provenance Engine (Milestone 2 — M2.1).
 *
 * Uses the standard Web Crypto API (`globalThis.crypto.subtle.digest('SHA-256', ...)`)
 * when available for contiguous buffers within bounded memory limits, and streams
 * larger inputs or non-SubtleCrypto contexts via our pure-TypeScript FIPS 180-4
 * `IncrementalSha256` engine without allocating unbounded RAM.
 *
 * Note: Web Crypto performance/acceleration is runtime-implementation-dependent;
 * this module never assumes hardware acceleration and never allocates multi-GB
 * buffers in RAM solely to cross-verify digests.
 */

import { IncrementalSha256, sha256Bytes } from './sha256';

export type HashEngineId =
  | 'webcrypto-subtle'
  | 'incremental-fips180-4'
  | 'node-crypto-sha256';

export type HashScope = 'full_file' | 'full_buffer' | 'bounded_stream' | 'inspected_window_only';

export type VerificationStatus =
  | 'verified'
  | 'computed_single_engine'
  | 'mismatch'
  | 'aborted'
  | 'failed';

export interface VerificationRecord {
  /** Canonical full 64-character lowercase SHA-256 hex digest (empty on failure). */
  inputArtifactId: string;
  /** Backwards-compatible short display prefix derived from full SHA-256. */
  displayEvidenceId: string;
  actualByteLength: number;
  bytesProcessed: number;
  hashScope: HashScope;
  requestedEngine: HashEngineId | 'auto';
  executedEngine: HashEngineId;
  independentVerificationEngine: HashEngineId | null;
  expectedDigest: string | null;
  observedDigest: string;
  durationMs: number;
  status: VerificationStatus;
  failureReason: string | null;
  softwareRevision: string;
  runId: string;
}

export interface ComputeSha256Options {
  /** Preferred engine; defaults to 'auto' (Web Crypto within RAM ceiling, streaming FIPS 180-4 otherwise). */
  preferredEngine?: HashEngineId | 'auto';
  /** Maximum contiguous buffer size (bytes) eligible for single-shot Web Crypto digest (default 16 MiB). */
  maxSubtleSingleShotBytes?: number;
  /** Chunk size for bounded streaming reads (default 1 MiB). */
  chunkSizeBytes?: number;
  /** Optional independent cross-verification (only runs within maxCrossVerifyBytes to preserve bounded memory). */
  crossVerify?: boolean;
  /** Max payload size eligible for dual-engine cross-verification without RAM spike (default 4 MiB). */
  maxCrossVerifyBytes?: number;
  /** Optional expected 64-hex SHA-256 digest to assert against. */
  expectedDigest?: string;
  /** Optional AbortSignal to cancel in-flight hashing cleanly. */
  signal?: AbortSignal;
  /** Optional software revision tag recorded in VerificationRecord. */
  softwareRevision?: string;
  /** Optional explicit SubtleCrypto override (useful for testing fallback behavior). */
  subtleOverride?: SubtleCrypto | null;
}

const DEFAULT_MAX_SUBTLE_BYTES = 16 * 1024 * 1024; // 16 MiB
const DEFAULT_MAX_CROSS_VERIFY_BYTES = 4 * 1024 * 1024; // 4 MiB
const DEFAULT_CHUNK_SIZE = 1024 * 1024; // 1 MiB
const DEFAULT_SOFTWARE_REVISION = 'rea-workbench-m2.1';

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function makeRunId(): string {
  const rand = Math.random().toString(16).slice(2, 10);
  return `hash_${Date.now().toString(36)}_${rand}`;
}

export function bytesToLowerHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function isValidSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value.trim());
}

/**
 * Formats a display-only short evidence prefix from a canonical 64-hex SHA-256 digest.
 * Canonical identity MUST always compare the full 64-hex digest.
 */
export function formatDisplayEvidenceId(canonicalSha256: string, knownPrefixes?: ReadonlyMap<string, string>): string {
  const norm = canonicalSha256.trim().toLowerCase();
  if (!isValidSha256Hex(norm)) {
    throw new Error('Cannot format display evidence ID from an invalid SHA-256 digest.');
  }
  const basePrefix = `ev_${norm.slice(0, 24)}`;
  if (knownPrefixes) {
    const existingCanonical = knownPrefixes.get(basePrefix);
    if (existingCanonical && existingCanonical !== norm) {
      // Collision fallback: expose full 64-hex digest so display IDs never alias distinct files
      return `ev_${norm}`;
    }
  }
  return basePrefix;
}

/**
 * Normalizes any ArrayBufferView (including TypedArrays with non-zero byteOffset!)
 * into a tight Uint8Array slice covering ONLY `[byteOffset, byteOffset + byteLength)`.
 */
export function normalizeViewToExactUint8Array(input: Uint8Array | ArrayBuffer | ArrayBufferView): Uint8Array {
  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input);
  }
  if (input instanceof Uint8Array) {
    if (input.byteOffset === 0 && input.byteLength === input.buffer.byteLength) {
      return input;
    }
    // Always preserve exact subarray window without reading bytes outside byteOffset..byteOffset+byteLength
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
}

/**
 * Returns an exact contiguous ArrayBuffer for SubtleCrypto, slicing safely when
 * the Uint8Array view has a non-zero byteOffset or shorter byteLength than its underlying buffer.
 */
function toExactArrayBufferForSubtle(view: Uint8Array): ArrayBuffer {
  if (
    view.buffer instanceof ArrayBuffer &&
    view.byteOffset === 0 &&
    view.byteLength === view.buffer.byteLength
  ) {
    return view.buffer;
  }
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy.buffer;
}

function resolveSubtleCrypto(override?: SubtleCrypto | null): SubtleCrypto | null {
  if (override !== undefined) return override;
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto.subtle;
  }
  return null;
}

/**
 * Computes SHA-256 directly via Web Crypto API (`crypto.subtle.digest('SHA-256', ...)`).
 * Safely handles TypedArrays with non-zero `byteOffset`.
 */
export async function computeWebCryptoSha256(
  input: Uint8Array | ArrayBuffer | ArrayBufferView,
  subtleOverride?: SubtleCrypto | null
): Promise<string> {
  const subtle = resolveSubtleCrypto(subtleOverride);
  if (!subtle) {
    throw new Error('Web Crypto SubtleCrypto API is unavailable in this runtime context.');
  }
  const view = normalizeViewToExactUint8Array(input);
  const exactBuffer = toExactArrayBufferForSubtle(view);
  const digestBuf = await subtle.digest('SHA-256', exactBuffer);
  return bytesToLowerHex(new Uint8Array(digestBuf));
}

/**
 * Computes SHA-256 over a contiguous buffer with structured provenance & optional cross-engine verification.
 */
export async function computeBufferSha256WithRecord(
  input: Uint8Array | ArrayBuffer | ArrayBufferView,
  options: ComputeSha256Options = {}
): Promise<VerificationRecord> {
  const started = nowMs();
  const runId = makeRunId();
  const requestedEngine = options.preferredEngine ?? 'auto';
  const maxSubtleBytes = options.maxSubtleSingleShotBytes ?? DEFAULT_MAX_SUBTLE_BYTES;
  const maxCrossVerifyBytes = options.maxCrossVerifyBytes ?? DEFAULT_MAX_CROSS_VERIFY_BYTES;
  const softwareRevision = options.softwareRevision ?? DEFAULT_SOFTWARE_REVISION;
  const expectedDigest = options.expectedDigest ? options.expectedDigest.trim().toLowerCase() : null;

  const view = normalizeViewToExactUint8Array(input);
  const byteLength = view.byteLength;

  if (options.signal?.aborted) {
    return {
      inputArtifactId: '',
      displayEvidenceId: '',
      actualByteLength: byteLength,
      bytesProcessed: 0,
      hashScope: 'full_buffer',
      requestedEngine,
      executedEngine: 'incremental-fips180-4',
      independentVerificationEngine: null,
      expectedDigest,
      observedDigest: '',
      durationMs: Math.max(0, Math.round((nowMs() - started) * 100) / 100),
      status: 'aborted',
      failureReason: 'Hashing aborted prior to execution via AbortSignal.',
      softwareRevision,
      runId,
    };
  }

  const subtle = resolveSubtleCrypto(options.subtleOverride);
  const canUseSubtle =
    Boolean(subtle) &&
    byteLength <= maxSubtleBytes &&
    (requestedEngine === 'auto' || requestedEngine === 'webcrypto-subtle');

  let executedEngine: HashEngineId = 'incremental-fips180-4';
  let observedDigest = '';

  try {
    if (canUseSubtle) {
      observedDigest = await computeWebCryptoSha256(view, subtle);
      executedEngine = 'webcrypto-subtle';
    } else if (requestedEngine === 'webcrypto-subtle' && !subtle) {
      // Explicit fallback recorded honestly in executedEngine
      observedDigest = sha256Bytes(view);
      executedEngine = 'incremental-fips180-4';
    } else {
      observedDigest = sha256Bytes(view);
      executedEngine = 'incremental-fips180-4';
    }

    if (options.signal?.aborted) {
      return {
        inputArtifactId: '',
        displayEvidenceId: '',
        actualByteLength: byteLength,
        bytesProcessed: byteLength,
        hashScope: 'full_buffer',
        requestedEngine,
        executedEngine,
        independentVerificationEngine: null,
        expectedDigest,
        observedDigest: '',
        durationMs: Math.max(0, Math.round((nowMs() - started) * 100) / 100),
        status: 'aborted',
        failureReason: 'Hashing aborted via AbortSignal before verification finalized.',
        softwareRevision,
        runId,
      };
    }

    let independentVerificationEngine: HashEngineId | null = null;
    let status: VerificationStatus = 'computed_single_engine';
    let failureReason: string | null = null;

    if (options.crossVerify && byteLength <= maxCrossVerifyBytes) {
      if (executedEngine === 'webcrypto-subtle') {
        const refDigest = sha256Bytes(view);
        independentVerificationEngine = 'incremental-fips180-4';
        if (refDigest !== observedDigest) {
          status = 'mismatch';
          failureReason = `Cross-engine digest mismatch: webcrypto-subtle=${observedDigest} vs incremental-fips180-4=${refDigest}`;
        } else {
          status = 'verified';
        }
      } else if (subtle && byteLength <= maxSubtleBytes) {
        const refDigest = await computeWebCryptoSha256(view, subtle);
        independentVerificationEngine = 'webcrypto-subtle';
        if (refDigest !== observedDigest) {
          status = 'mismatch';
          failureReason = `Cross-engine digest mismatch: incremental-fips180-4=${observedDigest} vs webcrypto-subtle=${refDigest}`;
        } else {
          status = 'verified';
        }
      }
    }

    if (expectedDigest && status !== 'mismatch') {
      if (!isValidSha256Hex(expectedDigest)) {
        status = 'failed';
        failureReason = 'Provided expectedDigest is not a valid 64-character hex SHA-256 string.';
      } else if (observedDigest !== expectedDigest) {
        status = 'mismatch';
        failureReason = `Expected SHA-256 ${expectedDigest} did not match observed ${observedDigest}.`;
      } else {
        status = 'verified';
      }
    }

    return {
      inputArtifactId: observedDigest,
      displayEvidenceId: formatDisplayEvidenceId(observedDigest),
      actualByteLength: byteLength,
      bytesProcessed: byteLength,
      hashScope: 'full_buffer',
      requestedEngine,
      executedEngine,
      independentVerificationEngine,
      expectedDigest,
      observedDigest,
      durationMs: Math.max(0, Math.round((nowMs() - started) * 100) / 100),
      status,
      failureReason,
      softwareRevision,
      runId,
    };
  } catch (err) {
    return {
      inputArtifactId: '',
      displayEvidenceId: '',
      actualByteLength: byteLength,
      bytesProcessed: 0,
      hashScope: 'full_buffer',
      requestedEngine,
      executedEngine,
      independentVerificationEngine: null,
      expectedDigest,
      observedDigest: '',
      durationMs: Math.max(0, Math.round((nowMs() - started) * 100) / 100),
      status: 'failed',
      failureReason: err instanceof Error ? err.message : 'Unexpected hashing error.',
      softwareRevision,
      runId,
    };
  }
}

/**
 * Bounded-memory streaming SHA-256 over any AsyncIterable<Uint8Array> or ReadableStream<Uint8Array>.
 * Never allocates the entire input in RAM; detects truncation/cancellation cleanly.
 */
export async function computeStreamSha256WithRecord(
  stream: AsyncIterable<Uint8Array> | ReadableStream<Uint8Array>,
  options: ComputeSha256Options & { expectedByteLength?: number } = {}
): Promise<VerificationRecord> {
  const started = nowMs();
  const runId = makeRunId();
  const requestedEngine = options.preferredEngine ?? 'incremental-fips180-4';
  const softwareRevision = options.softwareRevision ?? DEFAULT_SOFTWARE_REVISION;
  const expectedDigest = options.expectedDigest ? options.expectedDigest.trim().toLowerCase() : null;

  const hasher = new IncrementalSha256();
  let bytesProcessed = 0;

  try {
    if (typeof (stream as ReadableStream<Uint8Array>).getReader === 'function') {
      const reader = (stream as ReadableStream<Uint8Array>).getReader();
      try {
        while (true) {
          if (options.signal?.aborted) {
            await reader.cancel('Aborted by caller');
            return {
              inputArtifactId: '',
              displayEvidenceId: '',
              actualByteLength: options.expectedByteLength ?? bytesProcessed,
              bytesProcessed,
              hashScope: 'bounded_stream',
              requestedEngine,
              executedEngine: 'incremental-fips180-4',
              independentVerificationEngine: null,
              expectedDigest,
              observedDigest: '',
              durationMs: Math.max(0, Math.round((nowMs() - started) * 100) / 100),
              status: 'aborted',
              failureReason: 'Stream hashing cancelled via AbortSignal.',
              softwareRevision,
              runId,
            };
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (!(value instanceof Uint8Array)) {
            throw new Error('Corrupt stream chunk: expected Uint8Array.');
          }
          const exact = normalizeViewToExactUint8Array(value);
          hasher.update(exact);
          bytesProcessed += exact.byteLength;
        }
      } finally {
        reader.releaseLock();
      }
    } else {
      for await (const chunk of stream as AsyncIterable<Uint8Array>) {
        if (options.signal?.aborted) {
          return {
            inputArtifactId: '',
            displayEvidenceId: '',
            actualByteLength: options.expectedByteLength ?? bytesProcessed,
            bytesProcessed,
            hashScope: 'bounded_stream',
            requestedEngine,
            executedEngine: 'incremental-fips180-4',
            independentVerificationEngine: null,
            expectedDigest,
            observedDigest: '',
            durationMs: Math.max(0, Math.round((nowMs() - started) * 100) / 100),
            status: 'aborted',
            failureReason: 'Async iterable hashing cancelled via AbortSignal.',
            softwareRevision,
            runId,
          };
        }
        if (!(chunk instanceof Uint8Array)) {
          throw new Error('Corrupt async chunk: expected Uint8Array.');
        }
        const exact = normalizeViewToExactUint8Array(chunk);
        hasher.update(exact);
        bytesProcessed += exact.byteLength;
      }
    }

    if (
      typeof options.expectedByteLength === 'number' &&
      bytesProcessed !== options.expectedByteLength
    ) {
      return {
        inputArtifactId: '',
        displayEvidenceId: '',
        actualByteLength: options.expectedByteLength,
        bytesProcessed,
        hashScope: 'bounded_stream',
        requestedEngine,
        executedEngine: 'incremental-fips180-4',
        independentVerificationEngine: null,
        expectedDigest,
        observedDigest: '',
        durationMs: Math.max(0, Math.round((nowMs() - started) * 100) / 100),
        status: 'failed',
        failureReason: `Truncated or length-mismatched stream: expected ${options.expectedByteLength} bytes, processed ${bytesProcessed} bytes.`,
        softwareRevision,
        runId,
      };
    }

    const observedDigest = hasher.digestHex();
    let status: VerificationStatus = 'computed_single_engine';
    let failureReason: string | null = null;

    if (expectedDigest) {
      if (!isValidSha256Hex(expectedDigest)) {
        status = 'failed';
        failureReason = 'Invalid expectedDigest format.';
      } else if (observedDigest !== expectedDigest) {
        status = 'mismatch';
        failureReason = `Expected SHA-256 ${expectedDigest} did not match observed ${observedDigest}.`;
      } else {
        status = 'verified';
      }
    }

    return {
      inputArtifactId: observedDigest,
      displayEvidenceId: formatDisplayEvidenceId(observedDigest),
      actualByteLength: bytesProcessed,
      bytesProcessed,
      hashScope: 'bounded_stream',
      requestedEngine,
      executedEngine: 'incremental-fips180-4',
      independentVerificationEngine: null,
      expectedDigest,
      observedDigest,
      durationMs: Math.max(0, Math.round((nowMs() - started) * 100) / 100),
      status,
      failureReason,
      softwareRevision,
      runId,
    };
  } catch (err) {
    return {
      inputArtifactId: '',
      displayEvidenceId: '',
      actualByteLength: options.expectedByteLength ?? bytesProcessed,
      bytesProcessed,
      hashScope: 'bounded_stream',
      requestedEngine,
      executedEngine: 'incremental-fips180-4',
      independentVerificationEngine: null,
      expectedDigest,
      observedDigest: '',
      durationMs: Math.max(0, Math.round((nowMs() - started) * 100) / 100),
      status: 'failed',
      failureReason: err instanceof Error ? err.message : 'Stream hashing failed.',
      softwareRevision,
      runId,
    };
  }
}

/**
 * Full-file Blob/File hashing with bounded memory, returning both leading header window bytes
 * and a full VerificationRecord. Uses Web Crypto for small files (<= maxSubtleSingleShotBytes)
 * and bounded chunked streaming for large files without buffering the whole file in RAM.
 */
export async function computeBlobSha256WithRecord(
  file: Blob,
  headerLimitBytes = 65_536,
  options: ComputeSha256Options = {}
): Promise<{
  sha256: string;
  headerBytes: Uint8Array;
  record: VerificationRecord;
}> {
  const started = nowMs();
  const totalSize = file.size;
  const maxSubtleBytes = options.maxSubtleSingleShotBytes ?? DEFAULT_MAX_SUBTLE_BYTES;
  const chunkSize = Math.max(1024, options.chunkSizeBytes ?? DEFAULT_CHUNK_SIZE);
  const subtle = resolveSubtleCrypto(options.subtleOverride);

  // Small files within bounded memory ceiling can use Web Crypto + optional cross-verify directly
  if (subtle && totalSize <= maxSubtleBytes && options.preferredEngine !== 'incremental-fips180-4') {
    const ab = await file.arrayBuffer();
    const bytes = new Uint8Array(ab);
    const record = await computeBufferSha256WithRecord(bytes, {
      ...options,
      preferredEngine: options.preferredEngine ?? 'webcrypto-subtle',
      subtleOverride: subtle,
    });
    const headerBytes =
      bytes.byteLength > headerLimitBytes ? bytes.slice(0, headerLimitBytes) : bytes;
    return {
      sha256: record.observedDigest,
      headerBytes,
      record: {
        ...record,
        hashScope: 'full_file',
        durationMs: Math.max(0, Math.round((nowMs() - started) * 100) / 100),
      },
    };
  }

  // Bounded-memory streaming path for arbitrarily large files
  const runId = makeRunId();
  const hasher = new IncrementalSha256();
  const headerChunks: Uint8Array[] = [];
  let headerCollected = 0;
  let bytesProcessed = 0;

  for (let offset = 0; offset < totalSize; offset += chunkSize) {
    if (options.signal?.aborted) {
      return {
        sha256: '',
        headerBytes: new Uint8Array(0),
        record: {
          inputArtifactId: '',
          displayEvidenceId: '',
          actualByteLength: totalSize,
          bytesProcessed,
          hashScope: 'full_file',
          requestedEngine: options.preferredEngine ?? 'auto',
          executedEngine: 'incremental-fips180-4',
          independentVerificationEngine: null,
          expectedDigest: options.expectedDigest ?? null,
          observedDigest: '',
          durationMs: Math.max(0, Math.round((nowMs() - started) * 100) / 100),
          status: 'aborted',
          failureReason: 'File streaming aborted via AbortSignal.',
          softwareRevision: options.softwareRevision ?? DEFAULT_SOFTWARE_REVISION,
          runId,
        },
      };
    }
    const end = Math.min(offset + chunkSize, totalSize);
    const sliceBuf = await file.slice(offset, end).arrayBuffer();
    const view = new Uint8Array(sliceBuf);
    hasher.update(view);
    bytesProcessed += view.byteLength;
    if (headerCollected < headerLimitBytes) {
      const rem = headerLimitBytes - headerCollected;
      const take = view.byteLength > rem ? view.subarray(0, rem) : view;
      headerChunks.push(take);
      headerCollected += take.byteLength;
    }
  }

  const headerBytes = new Uint8Array(headerCollected);
  let pos = 0;
  for (const part of headerChunks) {
    headerBytes.set(part, pos);
    pos += part.byteLength;
  }

  const observedDigest = hasher.digestHex();
  const expectedDigest = options.expectedDigest ? options.expectedDigest.trim().toLowerCase() : null;
  let status: VerificationStatus = 'computed_single_engine';
  let failureReason: string | null = null;
  if (expectedDigest) {
    if (observedDigest === expectedDigest) {
      status = 'verified';
    } else {
      status = 'mismatch';
      failureReason = `Expected SHA-256 ${expectedDigest} did not match observed ${observedDigest}.`;
    }
  }

  return {
    sha256: observedDigest,
    headerBytes,
    record: {
      inputArtifactId: observedDigest,
      displayEvidenceId: formatDisplayEvidenceId(observedDigest),
      actualByteLength: totalSize,
      bytesProcessed,
      hashScope: 'full_file',
      requestedEngine: options.preferredEngine ?? 'auto',
      executedEngine: 'incremental-fips180-4',
      independentVerificationEngine: null,
      expectedDigest,
      observedDigest,
      durationMs: Math.max(0, Math.round((nowMs() - started) * 100) / 100),
      status,
      failureReason,
      softwareRevision: options.softwareRevision ?? DEFAULT_SOFTWARE_REVISION,
      runId,
    },
  };
}

/**
 * Canonical 4,097-byte baseline test vectors verifying that full-buffer and streaming
 * SHA-256 never truncate at 4,096 bytes and that a single-byte delta at offset 4096
 * produces distinct canonical FIPS 180-4 digests and Evidence IDs.
 */
export const BASELINE_4097_TEST_VECTORS = Object.freeze({
  byteLength: 4097,
  deltaOffset: 4096,
  expectedDigestA: 'b587fa297299ce9c602e58292b51379402bf7b1074f6b18679c2fb871c917ca8',
  expectedDigestB: 'd68e9b6ca6ef568622005e43007475e22f47e488041fb1afb2c0cfaa7fec673b',
  expectedEvidenceIdA: 'ev_b587fa297299ce9c602e5829',
  expectedEvidenceIdB: 'ev_d68e9b6ca6ef568622005e43',
});

export interface Baseline4097VerificationReport {
  verified: boolean;
  byteLength: number;
  deltaOffset: number;
  expectedDigestA: string;
  expectedDigestB: string;
  webCryptoDigestA: string;
  webCryptoDigestB: string;
  incrementalDigestA: string;
  incrementalDigestB: string;
  evidenceIdA: string;
  evidenceIdB: string;
  distinctDigests: boolean;
  distinctEvidenceIds: boolean;
  recordA: VerificationRecord;
  recordB: VerificationRecord;
}

/**
 * Self-contained 4,097-byte baseline test suite function verifying Web Crypto API
 * (`crypto.subtle.digest('SHA-256', ...)`) and incremental FIPS 180-4 SHA-256
 * parity on two 4,097-byte buffers differing only at byte index 4,096.
 */
export async function verify4097ByteBaselineConsistency(
  subtleOverride?: SubtleCrypto | null
): Promise<Baseline4097VerificationReport> {
  const bufferA = new Uint8Array(BASELINE_4097_TEST_VECTORS.byteLength);
  const bufferB = new Uint8Array(BASELINE_4097_TEST_VECTORS.byteLength);
  bufferB[BASELINE_4097_TEST_VECTORS.deltaOffset] = 0x01;

  const [recordA, recordB] = await Promise.all([
    computeBufferSha256WithRecord(bufferA, {
      expectedDigest: BASELINE_4097_TEST_VECTORS.expectedDigestA,
      crossVerify: true,
      subtleOverride,
    }),
    computeBufferSha256WithRecord(bufferB, {
      expectedDigest: BASELINE_4097_TEST_VECTORS.expectedDigestB,
      crossVerify: true,
      subtleOverride,
    }),
  ]);

  const incrementalDigestA = sha256Bytes(bufferA);
  const incrementalDigestB = sha256Bytes(bufferB);
  const subtle = resolveSubtleCrypto(subtleOverride);
  const webCryptoDigestA = subtle
    ? await computeWebCryptoSha256(bufferA, subtle)
    : incrementalDigestA;
  const webCryptoDigestB = subtle
    ? await computeWebCryptoSha256(bufferB, subtle)
    : incrementalDigestB;

  const distinctDigests = recordA.observedDigest !== recordB.observedDigest;
  const distinctEvidenceIds = recordA.displayEvidenceId !== recordB.displayEvidenceId;

  const verified =
    recordA.status === 'verified' &&
    recordB.status === 'verified' &&
    recordA.bytesProcessed === BASELINE_4097_TEST_VECTORS.byteLength &&
    recordB.bytesProcessed === BASELINE_4097_TEST_VECTORS.byteLength &&
    webCryptoDigestA === BASELINE_4097_TEST_VECTORS.expectedDigestA &&
    webCryptoDigestB === BASELINE_4097_TEST_VECTORS.expectedDigestB &&
    incrementalDigestA === BASELINE_4097_TEST_VECTORS.expectedDigestA &&
    incrementalDigestB === BASELINE_4097_TEST_VECTORS.expectedDigestB &&
    recordA.displayEvidenceId === BASELINE_4097_TEST_VECTORS.expectedEvidenceIdA &&
    recordB.displayEvidenceId === BASELINE_4097_TEST_VECTORS.expectedEvidenceIdB &&
    distinctDigests &&
    distinctEvidenceIds;

  return {
    verified,
    byteLength: BASELINE_4097_TEST_VECTORS.byteLength,
    deltaOffset: BASELINE_4097_TEST_VECTORS.deltaOffset,
    expectedDigestA: BASELINE_4097_TEST_VECTORS.expectedDigestA,
    expectedDigestB: BASELINE_4097_TEST_VECTORS.expectedDigestB,
    webCryptoDigestA,
    webCryptoDigestB,
    incrementalDigestA,
    incrementalDigestB,
    evidenceIdA: recordA.displayEvidenceId,
    evidenceIdB: recordB.displayEvidenceId,
    distinctDigests,
    distinctEvidenceIds,
    recordA,
    recordB,
  };
}

