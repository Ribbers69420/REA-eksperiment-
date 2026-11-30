import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  applyTransactionalReleaseUpdate,
  generateHardenedElectronDesktopSpec,
  generateReleaseSigningKeyPair,
  signReleaseManifest,
  verifySignedReleaseEnvelope,
  type SignedReleaseManifest,
} from './exe-rollback-engine';

function buildManifest(
  releaseVersion: string,
  releaseSequence: number,
  files: Record<string, string>,
  targetPlatform: SignedReleaseManifest['targetPlatform'] = 'win32-x64'
): SignedReleaseManifest {
  return {
    schema: 'rea.signed_release_manifest.v1',
    releaseVersion,
    releaseSequence,
    targetPlatform,
    minCompatibleSchemaVersion: 1,
    createdAt: '2026-11-29T00:00:00.000Z',
    files: Object.entries(files).map(([relativePath, content]) => {
      const buf = Buffer.from(content, 'utf8');
      return {
        relativePath,
        sha256: crypto.createHash('sha256').update(buf).digest('hex'),
        byteLength: buf.byteLength,
      };
    }),
  };
}

test('Ed25519 signature verification rejects tampered file, tampered signature, wrong key, and downgrade', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-ed25519-test-'));
  try {
    const keys = generateReleaseSigningKeyPair();
    const otherKeys = generateReleaseSigningKeyPair();
    const files = { 'app/index.js': 'console.log("trusted-v1");' };
    fs.mkdirSync(path.join(dir, 'app'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'app/index.js'), files['app/index.js'], 'utf8');

    const manifest = buildManifest('2.0.1', 1, files);
    const envelope = signReleaseManifest(manifest, keys.privateKeyPem, keys.keyId);

    const ok = verifySignedReleaseEnvelope({
      envelope,
      pinnedPublicKeyPem: keys.publicKeyPem,
      stagedDir: dir,
      currentSequence: 0,
      expectedPlatform: 'win32-x64',
      supportedSchemaVersion: 1,
    });
    assert.equal(ok.valid, true);

    const wrongKey = verifySignedReleaseEnvelope({
      envelope,
      pinnedPublicKeyPem: otherKeys.publicKeyPem,
      stagedDir: dir,
      currentSequence: 0,
      expectedPlatform: 'win32-x64',
      supportedSchemaVersion: 1,
    });
    assert.equal(wrongKey.valid, false);

    const downgrade = verifySignedReleaseEnvelope({
      envelope,
      pinnedPublicKeyPem: keys.publicKeyPem,
      stagedDir: dir,
      currentSequence: 2,
      expectedPlatform: 'win32-x64',
      supportedSchemaVersion: 1,
    });
    assert.equal(downgrade.valid, false);
    assert.match(downgrade.reason ?? '', /Downgrade or replay rejected/i);

    fs.writeFileSync(path.join(dir, 'app/index.js'), 'console.log("tampered");', 'utf8');
    const tampered = verifySignedReleaseEnvelope({
      envelope,
      pinnedPublicKeyPem: keys.publicKeyPem,
      stagedDir: dir,
      currentSequence: 0,
      expectedPlatform: 'win32-x64',
      supportedSchemaVersion: 1,
    });
    assert.equal(tampered.valid, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('transactional release rolls back on health failure and mid-activation crash while preserving artifact-store', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-tx-rollback-'));
  try {
    const keys = generateReleaseSigningKeyPair();
    const userStore = path.join(root, 'artifact-store');
    fs.mkdirSync(userStore, { recursive: true });
    const evidenceFile = path.join(userStore, 'user-evidence.json');
    fs.writeFileSync(evidenceFile, '{"evidence":"immutable"}', 'utf8');

    // Release 1 commits cleanly
    const f1 = { 'main.js': 'exports.v = 1;' };
    const env1 = signReleaseManifest(buildManifest('2.1.0', 1, f1), keys.privateKeyPem, keys.keyId);
    const res1 = applyTransactionalReleaseUpdate({
      workspaceRoot: root,
      pinnedPublicKeyPem: keys.publicKeyPem,
      envelope: env1,
      stagedFiles: f1,
      expectedPlatform: 'win32-x64',
      healthProbe: () => ({ healthy: true, detail: 'ok' }),
    });
    assert.equal(res1.finalState, 'COMMITTED');
    assert.equal(res1.activeReleaseVersion, '2.1.0');
    assert.equal(res1.userArchivePreservedBitForBit, true);
    assert.equal(
      res1.executionContext,
      process.platform === 'win32' ? 'windows_native_host' : 'linux_filesystem_simulation'
    );

    // Release 2 fails health probe -> rolls back to 2.1.0
    const f2 = { 'main.js': 'exports.v = 2;' };
    const env2 = signReleaseManifest(buildManifest('2.2.0', 2, f2), keys.privateKeyPem, keys.keyId);
    const res2 = applyTransactionalReleaseUpdate({
      workspaceRoot: root,
      pinnedPublicKeyPem: keys.publicKeyPem,
      envelope: env2,
      stagedFiles: f2,
      expectedPlatform: 'win32-x64',
      healthProbe: () => ({ healthy: false, detail: 'Crash on boot' }),
    });
    assert.equal(res2.finalState, 'ROLLED_BACK');
    assert.equal(res2.activeReleaseVersion, '2.1.0');
    assert.equal(res2.userArchivePreservedBitForBit, true);

    // Release 3 crashes mid-activation -> rolls back to 2.1.0
    const f3 = { 'main.js': 'exports.v = 3;' };
    const env3 = signReleaseManifest(buildManifest('2.3.0', 3, f3), keys.privateKeyPem, keys.keyId);
    const res3 = applyTransactionalReleaseUpdate({
      workspaceRoot: root,
      pinnedPublicKeyPem: keys.publicKeyPem,
      envelope: env3,
      stagedFiles: f3,
      expectedPlatform: 'win32-x64',
      healthProbe: () => ({ healthy: true, detail: 'ok' }),
      simulateCrashDuringActivation: true,
    });
    assert.equal(res3.finalState, 'ROLLED_BACK');
    assert.equal(res3.activeReleaseVersion, '2.1.0');
    assert.equal(res3.userArchivePreservedBitForBit, true);
    assert.equal(fs.readFileSync(evidenceFile, 'utf8'), '{"evidence":"immutable"}');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('hardened Electron desktop spec enforces contextIsolation, sandbox, and loopback token', () => {
  const spec = generateHardenedElectronDesktopSpec();
  assert.match(spec.mainProcessSnippet, /contextIsolation:\s*true/);
  assert.match(spec.mainProcessSnippet, /nodeIntegration:\s*false/);
  assert.match(spec.mainProcessSnippet, /sandbox:\s*true/);
  assert.match(spec.mainProcessSnippet, /LOCAL_AUTH_TOKEN/);
  assert.ok(spec.securityChecklist.some((item) => item.detail.includes('X-REA-Local-Token')));
  assert.ok(spec.securityChecklist.length >= 6);
});

test('manifest verification rejects empty files, case-colliding duplicates, and drive-prefixed paths', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rea-ed25519-hardening-'));
  try {
    const keys = generateReleaseSigningKeyPair();
    fs.mkdirSync(path.join(dir, 'app'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'app/index.js'), 'ok', 'utf8');
    const buf = Buffer.from('ok', 'utf8');
    const sha = crypto.createHash('sha256').update(buf).digest('hex');

    const emptyEnv = signReleaseManifest(
      {
        schema: 'rea.signed_release_manifest.v1',
        releaseVersion: '2.4.0',
        releaseSequence: 1,
        targetPlatform: 'win32-x64',
        minCompatibleSchemaVersion: 1,
        createdAt: '2026-11-29T00:00:00.000Z',
        files: [],
      },
      keys.privateKeyPem,
      keys.keyId
    );
    const emptyRes = verifySignedReleaseEnvelope({
      envelope: emptyEnv,
      pinnedPublicKeyPem: keys.publicKeyPem,
      stagedDir: dir,
      currentSequence: 0,
      expectedPlatform: 'win32-x64',
      supportedSchemaVersion: 1,
    });
    assert.equal(emptyRes.valid, false);
    assert.match(emptyRes.reason ?? '', /zero files/i);

    const dupEnv = signReleaseManifest(
      {
        schema: 'rea.signed_release_manifest.v1',
        releaseVersion: '2.4.0',
        releaseSequence: 1,
        targetPlatform: 'win32-x64',
        minCompatibleSchemaVersion: 1,
        createdAt: '2026-11-29T00:00:00.000Z',
        files: [
          { relativePath: 'app/index.js', sha256: sha, byteLength: buf.byteLength },
          { relativePath: 'app\\Index.js', sha256: sha, byteLength: buf.byteLength },
        ],
      },
      keys.privateKeyPem,
      keys.keyId
    );
    const dupRes = verifySignedReleaseEnvelope({
      envelope: dupEnv,
      pinnedPublicKeyPem: keys.publicKeyPem,
      stagedDir: dir,
      currentSequence: 0,
      expectedPlatform: 'win32-x64',
      supportedSchemaVersion: 1,
    });
    assert.equal(dupRes.valid, false);
    assert.match(dupRes.reason ?? '', /Duplicate or colliding/i);

    const driveEnv = signReleaseManifest(
      {
        schema: 'rea.signed_release_manifest.v1',
        releaseVersion: '2.4.0',
        releaseSequence: 1,
        targetPlatform: 'win32-x64',
        minCompatibleSchemaVersion: 1,
        createdAt: '2026-11-29T00:00:00.000Z',
        files: [{ relativePath: 'C:Windows\\win.ini', sha256: sha, byteLength: buf.byteLength }],
      },
      keys.privateKeyPem,
      keys.keyId
    );
    const driveRes = verifySignedReleaseEnvelope({
      envelope: driveEnv,
      pinnedPublicKeyPem: keys.publicKeyPem,
      stagedDir: dir,
      currentSequence: 0,
      expectedPlatform: 'win32-x64',
      supportedSchemaVersion: 1,
    });
    assert.equal(driveRes.valid, false);
    assert.match(driveRes.reason ?? '', /Unsafe relative path/i);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

