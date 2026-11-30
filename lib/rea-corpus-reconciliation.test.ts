import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCorpusReconciliationManifest,
  EXTENDED_ONLY_GUIDE_PATHS,
  getBundledLocalSnapshot,
  isReconciledRepoDocPath,
  REA_UPSTREAM_PROVENANCE,
  UPSTREAM_6_10_1_ONLY_GUIDE_PATHS,
  verifyBundledLocalSnapshotIntegrity,
} from './rea-corpus-reconciliation';
import { REA_DOCUMENTATION_SECTIONS } from './rea-repo-docs-data';

test('programmatic set reconciliation yields exact 129 upstream vs 156 extended counts', () => {
  const manifest = buildCorpusReconciliationManifest();
  assert.equal(manifest.counts.upstreamTagGuides, 129);
  assert.equal(manifest.counts.extendedCatalogGuides, 156);
  assert.equal(manifest.counts.sharedGuides, 125);
  assert.equal(manifest.counts.upstreamTagOnlyGuides, 4);
  assert.equal(manifest.counts.extendedOnlyGuides, 31);
  assert.equal(manifest.counts.guideUnionTotal, 160);
  assert.equal(manifest.counts.managedSkills, 9);
  assert.equal(manifest.counts.rootDocs, 4);
  assert.equal(manifest.counts.totalReconciledPaths, 173);
});

test('all 4 verified upstream rea-agents-6.10.1-only paths are exact and non-empty', () => {
  const expected4 = [
    'design/limits-and-recovery.md',
    'design/rea-limit-inventory.md',
    'development/roadmap.md',
    'capability-composition.md',
  ];
  assert.deepEqual([...UPSTREAM_6_10_1_ONLY_GUIDE_PATHS], expected4);
  for (const p of expected4) {
    assert.equal(isReconciledRepoDocPath(`docs/${p}`), true);
  }
});

test('all 31 extended-only guide paths exist verbatim in REA_DOCUMENTATION_SECTIONS', () => {
  const extendedSet = new Set(
    REA_DOCUMENTATION_SECTIONS.flatMap((sec) => sec.items.map((item) => item.source))
  );
  for (const p of EXTENDED_ONLY_GUIDE_PATHS) {
    assert.equal(extendedSet.has(p), true, `Missing from REA_DOCUMENTATION_SECTIONS: ${p}`);
  }
  assert.equal(EXTENDED_ONLY_GUIDE_PATHS.length, 31);
});

test('upstream provenance is pinned to exact commit SHA (no floating main refs)', () => {
  assert.equal(REA_UPSTREAM_PROVENANCE.tag, 'rea-agents-6.10.1');
  assert.equal(REA_UPSTREAM_PROVENANCE.commitSha, '8bb01b514ac766c0c3ecc8f362bd38186eaec9c2');
  assert.equal(REA_UPSTREAM_PROVENANCE.treeSha, 'cbd9a4929a80005042c88902d04c4f72da2d3ec9');
  assert.equal(REA_UPSTREAM_PROVENANCE.manifestBlobSha, 'a0e9e34d39afd67238a1732901a703c00c665375');
  assert.equal(REA_UPSTREAM_PROVENANCE.license, 'MIT');
});

test('bundled local offline snapshots cover all 142 upstream 6.10.1 files (129 guides + 9 skills + 4 root) with SHA-256 digests', () => {
  const manifest = buildCorpusReconciliationManifest();
  assert.equal(manifest.counts.bundledLocalSnapshots, 142);
  const pinnedVerified = manifest.entries.filter(
    (e) => e.provenance === 'pinned_local_snapshot_verified' && e.rawSha256 && e.rawSha256.length === 64
  );
  assert.equal(pinnedVerified.length, 142);

  const readme = getBundledLocalSnapshot('README.md');
  assert.ok(readme);
  const check = verifyBundledLocalSnapshotIntegrity(readme);
  assert.equal(check.valid, true);

  const tagOnlyDoc = getBundledLocalSnapshot('docs/design/limits-and-recovery.md');
  assert.ok(tagOnlyDoc);
  assert.equal(verifyBundledLocalSnapshotIntegrity(tagOnlyDoc).valid, true);
});

test('manifest is memoized and getReconciledCorpusEntry validates paths safely in O(1)', async () => {
  const { getReconciledCorpusEntry } = await import('./rea-corpus-reconciliation');
  const m1 = buildCorpusReconciliationManifest();
  const m2 = buildCorpusReconciliationManifest();
  assert.strictEqual(m1, m2);

  const readmeEntry = getReconciledCorpusEntry('README.md');
  assert.ok(readmeEntry);
  assert.equal(readmeEntry.membership, 'ROOT_DOC_4');

  assert.equal(getReconciledCorpusEntry('../etc/passwd'), null);
  assert.equal(getReconciledCorpusEntry('/etc/passwd'), null);
  assert.equal(getReconciledCorpusEntry('docs\\README.md'), null);
  assert.equal(getReconciledCorpusEntry(''), null);
});
