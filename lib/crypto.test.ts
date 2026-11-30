import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  BASELINE_4097_TEST_VECTORS,
  bytesToLowerHex,
  computeBlobSha256WithRecord,
  computeBufferSha256WithRecord,
  computeStreamSha256WithRecord,
  computeWebCryptoSha256,
  formatDisplayEvidenceId,
  isValidSha256Hex,
  normalizeViewToExactUint8Array,
  verify4097ByteBaselineConsistency,
} from './crypto';

const NIST_EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const NIST_ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const NIST_TWO_BLOCK = '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1';

test('NIST FIPS 180-4 test vectors match Web Crypto & fallback bit-for-bit', async () => {
  const cases = [
    { input: new Uint8Array(0), expected: NIST_EMPTY },
    { input: new TextEncoder().encode('abc'), expected: NIST_ABC },
    {
      input: new TextEncoder().encode('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
      expected: NIST_TWO_BLOCK,
    },
  ];
  for (const c of cases) {
    const wc = await computeWebCryptoSha256(c.input);
    const fb = await computeBufferSha256WithRecord(c.input, { subtleOverride: null });
    assert.equal(wc, c.expected);
    assert.equal(fb.observedDigest, c.expected);
    assert.equal(fb.executedEngine, 'incremental-fips180-4');
    assert.equal(isValidSha256Hex(wc), true);
  }
});

test('SHA-256 block-padding boundaries (55, 56, 63, 64, 65 bytes) match Node crypto', async () => {
  for (const size of [55, 56, 63, 64, 65, 119, 120, 128]) {
    const buf = new Uint8Array(size);
    for (let i = 0; i < size; i++) buf[i] = (i * 37 + 13) & 0xff;
    const expected = crypto.createHash('sha256').update(buf).digest('hex');
    const recWc = await computeBufferSha256WithRecord(buf);
    const recFb = await computeBufferSha256WithRecord(buf, { subtleOverride: null });
    assert.equal(recWc.observedDigest, expected, `Web Crypto mismatch at size ${size}`);
    assert.equal(recFb.observedDigest, expected, `Fallback mismatch at size ${size}`);
    assert.equal(recWc.bytesProcessed, size);
  }
});

test('4,097-byte & 70,000-byte last-byte delta pairs and verify4097ByteBaselineConsistency produce distinct canonical hashes', async () => {
  const baselineReport = await verify4097ByteBaselineConsistency();
  assert.equal(baselineReport.verified, true);
  assert.equal(baselineReport.byteLength, 4097);
  assert.equal(baselineReport.deltaOffset, 4096);
  assert.equal(baselineReport.webCryptoDigestA, BASELINE_4097_TEST_VECTORS.expectedDigestA);
  assert.equal(baselineReport.webCryptoDigestB, BASELINE_4097_TEST_VECTORS.expectedDigestB);
  assert.equal(baselineReport.incrementalDigestA, BASELINE_4097_TEST_VECTORS.expectedDigestA);
  assert.equal(baselineReport.incrementalDigestB, BASELINE_4097_TEST_VECTORS.expectedDigestB);
  assert.equal(baselineReport.distinctDigests, true);
  assert.equal(baselineReport.distinctEvidenceIds, true);

  const fallbackReport = await verify4097ByteBaselineConsistency(null);
  assert.equal(fallbackReport.verified, true);
  assert.equal(fallbackReport.recordA.executedEngine, 'incremental-fips180-4');

  const a70k = new Uint8Array(70_000);
  const b70k = new Uint8Array(70_000);
  b70k[69_999] = 0xff;
  const blobA = await computeBlobSha256WithRecord(new Blob([a70k]), 65_536);
  const blobB = await computeBlobSha256WithRecord(new Blob([b70k]), 65_536);
  assert.notEqual(blobA.record.observedDigest, blobB.record.observedDigest);
  assert.equal(blobA.record.observedDigest, crypto.createHash('sha256').update(a70k).digest('hex'));
  assert.equal(blobB.record.observedDigest, crypto.createHash('sha256').update(b70k).digest('hex'));
  assert.equal(blobA.headerBytes.byteLength, 65_536);
  assert.equal(blobA.record.actualByteLength, 70_000);
});

test('non-zero byteOffset TypedArray slice hashes only the exact view range', async () => {
  const backing = new Uint8Array(256);
  for (let i = 0; i < 256; i++) backing[i] = i;
  const subView = backing.subarray(37, 37 + 89);
  const normalized = normalizeViewToExactUint8Array(subView);
  assert.equal(normalized.byteLength, 89);

  const expected = crypto.createHash('sha256').update(backing.slice(37, 37 + 89)).digest('hex');
  const rec = await computeBufferSha256WithRecord(subView);
  assert.equal(rec.observedDigest, expected);
  assert.equal(rec.bytesProcessed, 89);
});

test('chunked ReadableStream with irregular chunk sizes & AbortSignal cancellation', async () => {
  const payload = new Uint8Array(13_579);
  for (let i = 0; i < payload.length; i++) payload[i] = (i * 19 + 7) & 0xff;
  const expected = crypto.createHash('sha256').update(payload).digest('hex');

  const chunkSizes = [1, 7, 63, 64, 65, 511, 1024, 4097, 7747];
  let offset = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= payload.length) {
        controller.close();
        return;
      }
      const nextSize = chunkSizes.shift() ?? payload.length - offset;
      const end = Math.min(payload.length, offset + nextSize);
      controller.enqueue(payload.subarray(offset, end));
      offset = end;
    },
  });

  const rec = await computeStreamSha256WithRecord(stream);
  assert.equal(rec.observedDigest, expected);
  assert.equal(rec.bytesProcessed, payload.length);

  // AbortSignal cancellation returns aborted status cleanly or rejects
  const ac = new AbortController();
  ac.abort();
  const abortStream = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new Uint8Array([1, 2, 3, 4]));
      c.close();
    },
  });
  const abortedRec = await computeStreamSha256WithRecord(abortStream, { signal: ac.signal });
  assert.equal(abortedRec.status, 'aborted');
});

test('concurrent Promise.all hashing produces deterministic isolated digests', async () => {
  const inputs = Array.from({ length: 12 }, (_, idx) => {
    const arr = new Uint8Array(2048 + idx * 131);
    arr.fill((idx + 1) * 17);
    arr[arr.length - 1] = idx;
    return arr;
  });
  const results = await Promise.all(inputs.map((buf) => computeBufferSha256WithRecord(buf)));
  results.forEach((res, idx) => {
    const expected = crypto.createHash('sha256').update(inputs[idx]).digest('hex');
    assert.equal(res.observedDigest, expected);
  });
});

test('collision-safe display evidence ID expands prefix on collision and preserves canonical SHA-256', () => {
  const hashA = 'a'.repeat(24) + '1'.repeat(40);
  const hashB = 'a'.repeat(24) + '2'.repeat(40);
  const basePrefix = `ev_${'a'.repeat(24)}`;
  const map = new Map<string, string>([[basePrefix, hashA]]);
  const idA = formatDisplayEvidenceId(hashA);
  const idB = formatDisplayEvidenceId(hashB, map);
  assert.equal(idA, basePrefix);
  assert.equal(idB, `ev_${hashB}`);
  assert.notEqual(idB, idA);
  assert.equal(bytesToLowerHex(new Uint8Array([0x0a, 0xff])), '0aff');
});
