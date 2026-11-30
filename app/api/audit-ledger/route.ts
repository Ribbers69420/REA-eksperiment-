import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { NextResponse } from 'next/server';
import {
  buildDefaultExperimentRegistry,
  exportAuditBundleJson,
  MILESTONE_LEDGER_ENTRIES,
  RESEARCH_SOURCE_REGISTRY,
  type CanonicalAuditBundle,
  type HostVerificationRunReport,
} from '@/lib/audit-ledger';
import { buildCorpusReconciliationManifest } from '@/lib/rea-corpus-reconciliation';
import { generateHardenedElectronDesktopSpec } from '@/lib/exe-rollback-engine';
import { SECURE_API_HEADERS } from '@/lib/local-auth-guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PINNED_BASELINE_COMMIT_SHA = 'f66fb22f8ba2dcbde8fe06471cdedd8def37f546';
let cachedGitCommitSha: string | null = null;

function readGitCommitSha(workDir: string): string {
  if (cachedGitCommitSha) {
    return cachedGitCommitSha;
  }
  try {
    const resolved = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: workDir,
      encoding: 'utf8',
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore'],
      shell: false,
    }).trim();
    cachedGitCommitSha = /^[0-9a-f]{7,64}$/i.test(resolved) ? resolved : PINNED_BASELINE_COMMIT_SHA;
  } catch {
    cachedGitCommitSha = PINNED_BASELINE_COMMIT_SHA;
  }
  return cachedGitCommitSha;
}

export async function GET() {
  const workDir = process.cwd();
  const reportPath = path.resolve(workDir, 'verification-report.json');
  let liveReport: HostVerificationRunReport | null = null;
  let isHistoricalSnapshot = false;

  if (fs.existsSync(reportPath)) {
    try {
      const raw = fs.readFileSync(reportPath, 'utf8');
      liveReport = JSON.parse(raw) as HostVerificationRunReport;
      // Flag snapshot as historical if older than 15 minutes
      const ageMs = Date.now() - Date.parse(liveReport.completedAt);
      if (!Number.isNaN(ageMs) && ageMs > 15 * 60 * 1000) {
        isHistoricalSnapshot = true;
      }
    } catch {
      liveReport = null;
    }
  }

  const reportCommit =
    typeof liveReport?.gitCommitSha === 'string' &&
    /^[0-9a-f]{7,64}$/i.test(liveReport.gitCommitSha.trim())
      ? liveReport.gitCommitSha.trim()
      : null;

  const bundle: CanonicalAuditBundle = {
    schema: 'rea.canonical_audit_manifest.v2',
    generatedAt: new Date().toISOString(),
    baselineCommitSha: reportCommit || readGitCommitSha(workDir),
    trackA_liveHostReport: liveReport,
    trackA_isHistoricalSnapshot: isHistoricalSnapshot,
    trackB_engineeringLedger: MILESTONE_LEDGER_ENTRIES,
    experimentRegistry: buildDefaultExperimentRegistry(),
    researchSourceRegistry: RESEARCH_SOURCE_REGISTRY,
  };

  const { canonicalSha256 } = exportAuditBundleJson(bundle);
  const corpusManifest = buildCorpusReconciliationManifest();
  const desktopSecurity = generateHardenedElectronDesktopSpec();

  return NextResponse.json(
    {
      bundle,
      canonicalSha256,
      corpusCounts: corpusManifest.counts,
      corpusManifestSha256: corpusManifest.manifestSha256,
      desktopSecurityChecklist: desktopSecurity.securityChecklist,
    },
    {
      status: 200,
      headers: SECURE_API_HEADERS,
    }
  );
}
