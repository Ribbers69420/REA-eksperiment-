import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  computeFileSha256AndHeader,
  IncrementalSha256,
  sha256Bytes,
  sha256Utf8,
} from './sha256';
import { inspectBinaryHeaderBytes } from './rea-static-analyzer';

test('FIPS 180-4 SHA-256 matches NIST standard test vectors and Node crypto', () => {
  const vectors: [string, string][] = [
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    [
      'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    ],
  ];

  for (const [input, expected] of vectors) {
    assert.equal(sha256Utf8(input), expected);
    assert.equal(crypto.createHash('sha256').update(input, 'utf8').digest('hex'), expected);
  }
});

test('Audit regression: two 4,097-byte buffers differing only in byte 4,096 produce distinct exact FIPS 180-4 SHA-256 digests and Evidence IDs', () => {
  const bufA = new Uint8Array(4097); // all 0x00, last byte 0x00
  const bufB = new Uint8Array(4097);
  bufB[4096] = 0x01; // all 0x00, last byte 0x01

  const expectedA = 'b587fa297299ce9c602e58292b51379402bf7b1074f6b18679c2fb871c917ca8';
  const expectedB = 'd68e9b6ca6ef568622005e43007475e22f47e488041fb1afb2c0cfaa7fec673b';

  const nodeHashA = crypto.createHash('sha256').update(bufA).digest('hex');
  const nodeHashB = crypto.createHash('sha256').update(bufB).digest('hex');
  assert.equal(nodeHashA, expectedA);
  assert.equal(nodeHashB, expectedB);

  assert.equal(sha256Bytes(bufA), expectedA);
  assert.equal(sha256Bytes(bufB), expectedB);

  const inspA = inspectBinaryHeaderBytes({ fileName: 'sample-a.bin', bytes: bufA });
  const inspB = inspectBinaryHeaderBytes({ fileName: 'sample-b.bin', bytes: bufB });

  assert.equal(inspA.sha256, expectedA);
  assert.equal(inspB.sha256, expectedB);
  assert.notEqual(inspA.sha256, inspB.sha256);
  assert.notEqual(inspA.evidence_id, inspB.evidence_id);
  assert.equal(inspA.evidence_id, `ev_${expectedA.slice(0, 24)}`);
  assert.equal(inspB.evidence_id, `ev_${expectedB.slice(0, 24)}`);
  assert.equal(inspA.originalFileSizeBytes, 4097);
  assert.equal(inspA.inspectedBytesCount, 4097);
  assert.equal(inspA.isPartialWindowInspected, false);
  // Legacy v1 compatibility field is explicitly preserved and documented separately
  assert.match(inspA.legacy_evidence_id_v1, /^ev_[0-9a-f]{24}$/);
});

test('Large >65,536-byte streaming regression: two 70,000-byte Blobs differing only after 64 KB produce distinct full-file SHA-256 and mark partial header window', async () => {
  const size = 70_000;
  const bytesA = new Uint8Array(size);
  // ELF64 header at start so format classification also runs
  bytesA.set([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00], 0);
  bytesA[68_000] = 0x11;

  const bytesB = new Uint8Array(bytesA);
  bytesB[68_000] = 0x22;

  const nodeHashA = crypto.createHash('sha256').update(bytesA).digest('hex');
  const nodeHashB = crypto.createHash('sha256').update(bytesB).digest('hex');
  assert.notEqual(nodeHashA, nodeHashB);

  const streamedA = await computeFileSha256AndHeader(new Blob([bytesA]), 65_536, 16_384);
  const streamedB = await computeFileSha256AndHeader(new Blob([bytesB]), 65_536, 16_384);

  assert.equal(streamedA.sha256, nodeHashA);
  assert.equal(streamedB.sha256, nodeHashB);
  assert.equal(streamedA.originalFileSizeBytes, size);
  assert.equal(streamedA.headerBytes.byteLength, 65_536);

  const inspA = inspectBinaryHeaderBytes({
    fileName: 'large-elf.bin',
    bytes: streamedA.headerBytes,
    originalFileSizeBytes: streamedA.originalFileSizeBytes,
    fullFileSha256: streamedA.sha256,
  });
  const inspB = inspectBinaryHeaderBytes({
    fileName: 'large-elf.bin',
    bytes: streamedB.headerBytes,
    originalFileSizeBytes: streamedB.originalFileSizeBytes,
    fullFileSha256: streamedB.sha256,
  });

  assert.equal(inspA.formatId, 'elf');
  assert.equal(inspA.sha256, nodeHashA);
  assert.equal(inspB.sha256, nodeHashB);
  assert.notEqual(inspA.evidence_id, inspB.evidence_id);
  assert.equal(inspA.originalFileSizeBytes, size);
  assert.equal(inspA.inspectedBytesCount, 65_536);
  assert.equal(inspA.isPartialWindowInspected, true);
  assert.equal(inspA.sha256Scope, 'full_file');
});

test('IncrementalSha256 matches single-shot Node crypto across arbitrary odd chunk splits', () => {
  const payload = crypto.randomBytes(131_117);
  const expected = crypto.createHash('sha256').update(payload).digest('hex');

  const hasher = new IncrementalSha256();
  let offset = 0;
  const chunkSizes = [1, 7, 63, 64, 65, 1023, 4097, 65537];
  let idx = 0;
  while (offset < payload.length) {
    const step = chunkSizes[idx % chunkSizes.length];
    hasher.update(payload.subarray(offset, Math.min(payload.length, offset + step)));
    offset += step;
    idx++;
  }
  assert.equal(hasher.digestHex(), expected);
});
