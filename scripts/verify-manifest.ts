/**
 * Standalone Independent Verifier CLI (Milestone 2 — M2.2 & M2.6).
 *
 * Zero UI, zero Gemini API, and zero Firebase dependencies.
 * Verifies:
 *  1. Canonical verification manifest schema & host metadata.
 *  2. Every persisted external artifact referenced in `persistedArtifacts` exists inside the
 *     workspace, matches declared byteLength, and matches its exact 64-hex SHA-256 digest.
 *  3. Any per-item `outputArtifactPath` matches its recorded `outputSha256`.
 *  4. Reconciled REA corpus invariants (129 upstream vs 156 extended = 125 shared + 4 tag-only + 31 extended).
 *
 * Exits 0 on complete cryptographic verification, non-zero on any tamper, missing file, or failure.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { HostVerificationRunReport } from '../lib/audit-ledger';
import { buildCorpusReconciliationManifest } from '../lib/rea-corpus-reconciliation';

function resolveConfinedPath(baseDir: string, relativePath: string): string | null {
  if (!relativePath || path.isAbsolute(relativePath) || relativePath.includes('..')) {
    return null;
  }
  const base = path.resolve(baseDir);
  const prefix = base.endsWith(path.sep) ? base : `${base}${path.sep}`;
  const full = path.resolve(base, relativePath);
  return full.startsWith(prefix) ? full : null;
}

function main() {
  const workDir = process.cwd();
  const argIdx = process.argv.indexOf('--manifest');
  const manifestRelOrAbs =
    argIdx !== -1 && process.argv[argIdx + 1]
      ? process.argv[argIdx + 1]
      : 'verification-report.json';
  const manifestPath = path.isAbsolute(manifestRelOrAbs)
    ? manifestRelOrAbs
    : path.resolve(workDir, manifestRelOrAbs);

  const errors: string[] = [];
  const checks: { name: string; ok: boolean; detail: string }[] = [];

  if (!fs.existsSync(manifestPath)) {
    console.error(
      JSON.stringify(
        {
          verified: false,
          error: `Verification manifest not found at ${manifestPath}. Run "npm run test:verify" first.`,
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  const rawManifestBytes = fs.readFileSync(manifestPath);
  const manifestSha256 = crypto.createHash('sha256').update(rawManifestBytes).digest('hex');

  let report: HostVerificationRunReport;
  try {
    report = JSON.parse(rawManifestBytes.toString('utf8')) as HostVerificationRunReport;
  } catch (err) {
    console.error(
      JSON.stringify(
        {
          verified: false,
          error: `Invalid JSON in manifest: ${err instanceof Error ? err.message : 'parse error'}`,
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  // 1. Validate summary consistency
  const countedPassed = report.items.filter((i) => i.status === 'passed').length;
  const countedFailed = report.items.filter((i) => i.status === 'failed').length;
  const countedSkipped = report.items.filter((i) => i.status === 'skipped').length;
  const summaryConsistent =
    countedPassed === report.summary.passed &&
    countedFailed === report.summary.failed &&
    countedSkipped === report.summary.skipped &&
    report.items.length === report.summary.total;

  checks.push({
    name: 'manifest_summary_consistency',
    ok: summaryConsistent,
    detail: `${countedPassed} passed, ${countedFailed} failed, ${countedSkipped} skipped (${report.items.length} total)`,
  });
  if (!summaryConsistent) {
    errors.push('Manifest summary counts do not match items array.');
  }
  if (countedFailed > 0) {
    errors.push(`Manifest contains ${countedFailed} failed verification check(s).`);
  }

  // 2. Verify all persisted external artifacts on disk
  const artifacts = report.persistedArtifacts ?? [];
  let verifiedArtifacts = 0;
  for (const art of artifacts) {
    const full = resolveConfinedPath(workDir, art.relativePath);
    if (!full) {
      errors.push(`Artifact path escapes workspace or is invalid: ${art.relativePath}`);
      continue;
    }
    if (!fs.existsSync(full)) {
      errors.push(`Referenced artifact missing on disk: ${art.relativePath}`);
      continue;
    }
    const bytes = fs.readFileSync(full);
    const actualSha = crypto.createHash('sha256').update(bytes).digest('hex');
    if (bytes.byteLength !== art.byteLength) {
      errors.push(
        `Byte length mismatch on ${art.relativePath}: manifest=${art.byteLength}, disk=${bytes.byteLength}`
      );
      continue;
    }
    if (actualSha !== art.sha256.toLowerCase()) {
      errors.push(
        `SHA-256 mismatch on ${art.relativePath}: manifest=${art.sha256}, disk=${actualSha}`
      );
      continue;
    }
    verifiedArtifacts++;
  }
  checks.push({
    name: 'persisted_external_artifacts',
    ok: verifiedArtifacts === artifacts.length,
    detail: `${verifiedArtifacts}/${artifacts.length} persisted artifact(s) matched exact byte length and SHA-256 on disk.`,
  });

  // 3. Cross-check item outputArtifactPath against item outputSha256
  let verifiedItemArtifacts = 0;
  let totalItemArtifacts = 0;
  for (const item of report.items) {
    if (!item.outputArtifactPath) continue;
    totalItemArtifacts++;
    const full = resolveConfinedPath(workDir, item.outputArtifactPath);
    if (!full || !fs.existsSync(full)) {
      errors.push(`Item ${item.id} references missing outputArtifactPath: ${item.outputArtifactPath}`);
      continue;
    }
    const actualSha = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
    if (item.outputSha256 && actualSha !== item.outputSha256.toLowerCase()) {
      errors.push(
        `Item ${item.id} artifact hash mismatch: expected ${item.outputSha256}, observed ${actualSha}`
      );
      continue;
    }
    verifiedItemArtifacts++;
  }
  checks.push({
    name: 'item_output_artifact_digests',
    ok: verifiedItemArtifacts === totalItemArtifacts,
    detail: `${verifiedItemArtifacts}/${totalItemArtifacts} item output artifact(s) verified.`,
  });

  // 4. Verify programmatic corpus reconciliation math
  const corpus = buildCorpusReconciliationManifest();
  const corpusOk =
    corpus.counts.upstreamTagGuides === 129 &&
    corpus.counts.extendedCatalogGuides === 156 &&
    corpus.counts.sharedGuides === 125 &&
    corpus.counts.upstreamTagOnlyGuides === 4 &&
    corpus.counts.extendedOnlyGuides === 31 &&
    corpus.counts.guideUnionTotal === 160 &&
    corpus.counts.managedSkills === 9;
  checks.push({
    name: 'corpus_reconciliation_invariants',
    ok: corpusOk,
    detail: `upstream=${corpus.counts.upstreamTagGuides}, extended=${corpus.counts.extendedCatalogGuides}, shared=${corpus.counts.sharedGuides}, tagOnly=${corpus.counts.upstreamTagOnlyGuides}, extOnly=${corpus.counts.extendedOnlyGuides}, union=${corpus.counts.guideUnionTotal}`,
  });
  if (!corpusOk) {
    errors.push('REA corpus reconciliation counts violated invariants.');
  }

  const verified = errors.length === 0;
  console.log(
    JSON.stringify(
      {
        schema: 'rea.independent_verifier_result.v1',
        verified,
        manifestPath,
        manifestSha256,
        runId: report.runId ?? null,
        gitCommitSha: report.gitCommitSha ?? null,
        gitDirty: report.gitDirty ?? null,
        checks,
        errors,
      },
      null,
      2
    )
  );

  if (!verified) {
    process.exit(1);
  }
}

main();
