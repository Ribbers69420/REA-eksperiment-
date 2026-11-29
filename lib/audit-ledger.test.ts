import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultExperimentRegistry,
  computeCanonicalBundleDigest,
  escapeHtml,
  exportAuditBundleHtml,
  exportAuditBundleJson,
  exportAuditBundleMarkdown,
  MILESTONE_LEDGER_ENTRIES,
  RESEARCH_SOURCE_REGISTRY,
  type CanonicalAuditBundle,
} from './audit-ledger';
import { sha256Utf8 } from './sha256';

function makeSampleBundle(): CanonicalAuditBundle {
  return {
    schema: 'rea.canonical_audit_manifest.v2',
    generatedAt: '2026-11-29T12:00:00.000Z',
    baselineCommitSha: 'f66fb22f8ba2dcbde8fe06471cdedd8def37f546',
    trackA_liveHostReport: null,
    trackA_isHistoricalSnapshot: false,
    trackB_engineeringLedger: MILESTONE_LEDGER_ENTRIES,
    experimentRegistry: buildDefaultExperimentRegistry(),
    researchSourceRegistry: RESEARCH_SOURCE_REGISTRY,
  };
}

test('Track B ledger has 6-axis DoD and pinned Research Source Registry covers all 14 sources', () => {
  assert.ok(MILESTONE_LEDGER_ENTRIES.length >= 10);
  for (const entry of MILESTONE_LEDGER_ENTRIES) {
    assert.ok(entry.sixAxis.reproducibleAnchor.length > 0);
    assert.ok(entry.sixAxis.limitations.length > 0);
  }
  assert.equal(RESEARCH_SOURCE_REGISTRY.length, 14);
  const reviewStatuses = new Set(RESEARCH_SOURCE_REGISTRY.map((s) => s.reviewStatus));
  assert.equal(reviewStatuses.has('preprint'), true);
  assert.equal(reviewStatuses.has('peer_reviewed'), true);
  assert.equal(reviewStatuses.has('working_paper'), true);
});

test('escapeHtml neutralizes script injection payloads', () => {
  const escaped = escapeHtml(`<script>alert("xss")</script> & 'test'`);
  assert.equal(escaped.includes('<script>'), false);
  assert.equal(escaped, '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;');
});

test('canonical JSON, Markdown, and HTML exports reference external digest without circular self-hashes', () => {
  const bundle = makeSampleBundle();
  const compactDigest = computeCanonicalBundleDigest(bundle);
  assert.equal(compactDigest.length, 64);

  const jsonExport = exportAuditBundleJson(bundle);
  assert.equal(jsonExport.canonicalSha256, sha256Utf8(jsonExport.jsonText));
  assert.equal(
    jsonExport.jsonText.includes(jsonExport.canonicalSha256),
    false,
    'JSON bundle must not contain circular self-hash'
  );

  const md = exportAuditBundleMarkdown(bundle, jsonExport.canonicalSha256);
  assert.equal(md.includes(jsonExport.canonicalSha256), true);
  assert.equal(md.includes('Track A'), true);
  assert.equal(md.includes('Track B'), true);

  const html = exportAuditBundleHtml(bundle, jsonExport.canonicalSha256);
  assert.equal(html.includes(jsonExport.canonicalSha256), true);
  assert.equal(html.includes('<!DOCTYPE html>'), true);
});
