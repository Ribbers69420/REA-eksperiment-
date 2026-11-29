import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  normalizeGitHubMarkdown,
  REA_REPO_META,
} from '@/lib/rea-repo-catalog';
import {
  buildCorpusReconciliationManifest,
  getBundledLocalSnapshot,
  isReconciledRepoDocPath,
  REA_UPSTREAM_PROVENANCE,
  verifyBundledLocalSnapshotIntegrity,
} from '@/lib/rea-corpus-reconciliation';

const PINNED_COMMIT = REA_UPSTREAM_PROVENANCE.commitSha;
const PINNED_TAG = REA_UPSTREAM_PROVENANCE.tag;
const RAW_GITHUB_COMMIT_BASE = `${REA_UPSTREAM_PROVENANCE.pinnedRawBaseUrl}/`;
const MAX_DOC_BYTES = 250_000;

export async function GET(req: NextRequest) {
  const docPath = (req.nextUrl.searchParams.get('path') ?? '').trim();
  const offlineOnly =
    req.nextUrl.searchParams.get('offlineOnly') === '1' ||
    process.env.REA_OFFLINE_ONLY === '1';

  if (!docPath || !isReconciledRepoDocPath(docPath)) {
    return NextResponse.json(
      {
        error: 'Requested path is not in the reconciled morluto/rea repository document allowlist.',
        code: 'INVALID_REPO_DOC_PATH',
      },
      {
        status: 400,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      }
    );
  }

  const githubBlobUrl = `${REA_UPSTREAM_PROVENANCE.pinnedBlobBaseUrl}/${docPath}`;
  const manifest = buildCorpusReconciliationManifest();
  const entry = manifest.entries.find((e) => e.repoPath === docPath) ?? null;
  const localSnap = getBundledLocalSnapshot(docPath);

  // Fail-closed offline mode: NEVER initiate outbound network requests
  if (offlineOnly) {
    if (localSnap) {
      const check = verifyBundledLocalSnapshotIntegrity(localSnap);
      return NextResponse.json(
        {
          path: docPath,
          revision: `${PINNED_TAG} (${PINNED_COMMIT.slice(0, 12)})`,
          commitSha: PINNED_COMMIT,
          membership: entry?.membership ?? null,
          license: localSnap.license,
          source: 'local_offline_companion_snapshot',
          provenance: localSnap.provenance,
          originalAvailable: false,
          localSnapshotVerified: check.valid,
          originalSha256: null,
          localSnapshotSha256: check.recomputedSha256,
          originalByteLength: null,
          githubUrl: githubBlobUrl,
          content: null,
          companionGuide: localSnap.rawText,
          byteLength: localSnap.rawByteLength,
          truncated: false,
        },
        {
          status: 200,
          headers: { 'X-Content-Type-Options': 'nosniff' },
        }
      );
    }

    return NextResponse.json(
      {
        path: docPath,
        revision: `${PINNED_TAG} (${PINNED_COMMIT.slice(0, 12)})`,
        commitSha: PINNED_COMMIT,
        membership: entry?.membership ?? null,
        license: REA_UPSTREAM_PROVENANCE.license,
        source: 'missing_original',
        provenance: 'missing_original_on_disk',
        originalAvailable: false,
        localSnapshotVerified: false,
        originalSha256: null,
        originalByteLength: null,
        githubUrl: githubBlobUrl,
        content: null,
        companionGuide: [
          `# ${docPath} — Offline Mode Active (Original File Not Bundled)`,
          '',
          `Fail-closed offline mode prevented outbound GitHub fetches. Original upstream bytes for \`${docPath}\` at commit \`${PINNED_COMMIT}\` are not stored locally.`,
          `- **Membership**: \`${entry?.membership ?? 'unknown'}\``,
          `- **Canonical Pinned Commit URL**: ${githubBlobUrl}`,
        ].join('\n'),
        byteLength: 0,
        truncated: false,
      },
      {
        status: 404,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      }
    );
  }

  // Online mode: fetch directly from immutable pinned commit SHA (never moving `main`)
  const fetchUrl = `${RAW_GITHUB_COMMIT_BASE}${docPath}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const upstream = await fetch(fetchUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': `rea-workbench-docs-viewer/${REA_REPO_META.version}`,
        Accept: 'text/plain, text/markdown',
      },
      next: { revalidate: 3600 },
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      throw new Error(`Upstream commit ${PINNED_COMMIT.slice(0, 12)} returned HTTP ${upstream.status}`);
    }

    const rawBytes = Buffer.from(await upstream.arrayBuffer());
    const originalSha256 = crypto.createHash('sha256').update(rawBytes).digest('hex');
    const rawText = rawBytes.toString('utf8');
    const truncated = rawBytes.byteLength > MAX_DOC_BYTES;
    const boundedText = truncated
      ? `${rawText.slice(0, MAX_DOC_BYTES)}\n\n---\n*Truncated at ${(MAX_DOC_BYTES / 1000).toFixed(0)} KB for browser rendering. Open pinned commit on GitHub for the full file.*`
      : rawText;
    const content = normalizeGitHubMarkdown(boundedText, docPath);

    return NextResponse.json(
      {
        path: docPath,
        revision: `${PINNED_TAG} (${PINNED_COMMIT.slice(0, 12)})`,
        commitSha: PINNED_COMMIT,
        membership: entry?.membership ?? null,
        license: REA_UPSTREAM_PROVENANCE.license,
        source: 'github_pinned_commit',
        provenance: 'verified_original_github_commit',
        originalAvailable: true,
        originalSha256,
        originalByteLength: rawBytes.byteLength,
        githubUrl: githubBlobUrl,
        content,
        byteLength: rawBytes.byteLength,
        truncated,
      },
      {
        status: 200,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      }
    );
  } catch (err) {
    // Never claim companion text is original upstream raw markdown — return HTTP 404 for missing original
    // while surfacing verified local companion reference when available.
    const snapCheck = localSnap ? verifyBundledLocalSnapshotIntegrity(localSnap) : null;
    const companionGuide = localSnap
      ? localSnap.rawText
      : [
          `# ${docPath} — Original File Not Bundled Locally`,
          '',
          `The original upstream document from \`${REA_REPO_META.fullName}@${PINNED_COMMIT}\` is **not bundled on disk** and live fetch failed (${err instanceof Error ? err.message : 'offline/network unavailable'}).`,
          '',
          '## Provenance Notice',
          `- **Status**: \`missing_original_on_disk\` (HTTP 404 — NOT an original upstream guide)`,
          `- **Set Membership**: \`${entry?.membership ?? 'unknown'}\``,
          `- **Pinned Upstream Commit**: \`${PINNED_COMMIT}\` (\`${PINNED_TAG}\`)`,
          `- **License**: \`${REA_UPSTREAM_PROVENANCE.license}\``,
          `- **Canonical GitHub URL**: ${githubBlobUrl}`,
        ].join('\n');

    return NextResponse.json(
      {
        path: docPath,
        revision: `${PINNED_TAG} (${PINNED_COMMIT.slice(0, 12)})`,
        commitSha: PINNED_COMMIT,
        membership: entry?.membership ?? null,
        license: REA_UPSTREAM_PROVENANCE.license,
        source: localSnap ? 'local_offline_companion_snapshot' : 'missing_original',
        provenance: localSnap ? localSnap.provenance : 'missing_original_on_disk',
        originalAvailable: false,
        localSnapshotVerified: snapCheck ? snapCheck.valid : false,
        localSnapshotSha256: snapCheck ? snapCheck.recomputedSha256 : null,
        originalSha256: null,
        originalByteLength: null,
        githubUrl: githubBlobUrl,
        content: null,
        companionGuide,
        byteLength: localSnap ? localSnap.rawByteLength : 0,
        truncated: false,
        error: `Original document "${docPath}" at pinned commit ${PINNED_COMMIT.slice(0, 12)} could not be fetched from GitHub.`,
      },
      {
        status: 404,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      }
    );
  }
}
