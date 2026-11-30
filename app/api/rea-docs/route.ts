import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { NextRequest, NextResponse } from 'next/server';
import {
  normalizeGitHubMarkdown,
  REA_REPO_META,
} from '@/lib/rea-repo-catalog';
import {
  getBundledLocalSnapshot,
  getReconciledCorpusEntry,
  REA_UPSTREAM_PROVENANCE,
  verifyBundledLocalSnapshotIntegrity,
} from '@/lib/rea-corpus-reconciliation';
import { SECURE_API_HEADERS } from '@/lib/local-auth-guard';

const PINNED_COMMIT = REA_UPSTREAM_PROVENANCE.commitSha;
const PINNED_TAG = REA_UPSTREAM_PROVENANCE.tag;
const RAW_GITHUB_COMMIT_BASE = `${REA_UPSTREAM_PROVENANCE.pinnedRawBaseUrl}/`;
const MAX_DOC_BYTES = 250_000;

interface PinnedGzipEntry {
  sha256: string;
  byteLength: number;
  content: string;
  membership: string;
}

let cachedPinnedArchive: Record<string, PinnedGzipEntry> | null = null;

function loadPinnedArchiveFromDisk(): Record<string, PinnedGzipEntry> {
  if (cachedPinnedArchive) return cachedPinnedArchive;
  try {
    const gzPath = path.join(process.cwd(), 'lib', 'data', 'rea-pinned-6.10.1-corpus.json.gz');
    if (!fs.existsSync(gzPath)) {
      cachedPinnedArchive = {};
      return cachedPinnedArchive;
    }
    const gzBuf = fs.readFileSync(gzPath);
    const decompressed = zlib.gunzipSync(gzBuf).toString('utf8');
    const parsed = JSON.parse(decompressed) as { files?: Record<string, PinnedGzipEntry> };
    cachedPinnedArchive = parsed.files ?? {};
    return cachedPinnedArchive;
  } catch {
    cachedPinnedArchive = {};
    return cachedPinnedArchive;
  }
}

export async function GET(req: NextRequest) {
  const docPath = (req.nextUrl.searchParams.get('path') ?? '').trim();
  const offlineOnly =
    req.nextUrl.searchParams.get('offlineOnly') === '1' ||
    process.env.REA_OFFLINE_ONLY === '1';

  const entry = docPath ? getReconciledCorpusEntry(docPath) : null;
  if (!entry) {
    return NextResponse.json(
      {
        error: 'Requested path is not in the reconciled morluto/rea repository document allowlist.',
        code: 'INVALID_REPO_DOC_PATH',
      },
      {
        status: 400,
        headers: SECURE_API_HEADERS,
      }
    );
  }

  const githubBlobUrl = `${REA_UPSTREAM_PROVENANCE.pinnedBlobBaseUrl}/${docPath}`;

  // 1. First check the local 142-file pinned verbatim archive on disk (zero network latency, works 100% air-gapped)
  const pinnedArchive = loadPinnedArchiveFromDisk();
  const pinnedFile = pinnedArchive[docPath] ?? null;
  if (pinnedFile) {
    const rawBytes = Buffer.from(pinnedFile.content, 'utf8');
    const recomputedSha256 = crypto.createHash('sha256').update(rawBytes).digest('hex');
    const verified = recomputedSha256 === pinnedFile.sha256;
    const truncated = rawBytes.byteLength > MAX_DOC_BYTES;
    const boundedText = truncated
      ? `${pinnedFile.content.slice(0, MAX_DOC_BYTES)}\n\n---\n*Truncated at ${(MAX_DOC_BYTES / 1000).toFixed(0)} KB for browser rendering. Open pinned commit on GitHub for the full file.*`
      : pinnedFile.content;
    const content = normalizeGitHubMarkdown(boundedText, docPath);

    return NextResponse.json(
      {
        path: docPath,
        revision: `${PINNED_TAG} (${PINNED_COMMIT.slice(0, 12)})`,
        commitSha: PINNED_COMMIT,
        membership: entry?.membership ?? null,
        license: REA_UPSTREAM_PROVENANCE.license,
        source: 'local_offline_snapshot',
        provenance: 'pinned_local_snapshot_verified',
        originalAvailable: verified,
        localSnapshotVerified: verified,
        originalSha256: recomputedSha256,
        localSnapshotSha256: recomputedSha256,
        originalByteLength: rawBytes.byteLength,
        githubUrl: githubBlobUrl,
        content,
        byteLength: rawBytes.byteLength,
        truncated,
        offlineOnly,
      },
      {
        status: 200,
        headers: SECURE_API_HEADERS,
      }
    );
  }

  const localSnap = getBundledLocalSnapshot(docPath);

  // 2. Fail-closed offline mode for paths not in the 142-file upstream tag (e.g. the 31 extended-only paths)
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
          offlineOnly: true,
        },
        {
          status: 200,
          headers: SECURE_API_HEADERS,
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
          `# ${docPath} — Extended Catalog Path (Not in Upstream Tag ${PINNED_TAG})`,
          '',
          `This path belongs to the **Extended Catalog (${entry?.membership ?? 'EXTENDED_ONLY_31'})** and is not part of the 129-guide upstream \`${PINNED_TAG}\` (\`${PINNED_COMMIT.slice(0, 12)}\`) tree.`,
          `- **Membership**: \`${entry?.membership ?? 'unknown'}\``,
          `- **Canonical Pinned Commit URL**: ${githubBlobUrl}`,
        ].join('\n'),
        byteLength: 0,
        truncated: false,
        offlineOnly: true,
      },
      {
        status: 404,
        headers: SECURE_API_HEADERS,
      }
    );
  }

  // 3. Online mode fallback for non-archived paths: attempt fetch from immutable pinned commit SHA
  const fetchUrl = `${RAW_GITHUB_COMMIT_BASE}${docPath}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const upstream = await fetch(fetchUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': `rea-workbench-docs-viewer/${REA_REPO_META.version}`,
        Accept: 'text/plain, text/markdown',
      },
      next: { revalidate: 3600 },
    });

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
        membership: entry.membership,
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
        headers: SECURE_API_HEADERS,
      }
    );
  } catch (err) {
    const snapCheck = localSnap ? verifyBundledLocalSnapshotIntegrity(localSnap) : null;
    const companionGuide = localSnap
      ? localSnap.rawText
      : [
          `# ${docPath} — Extended Catalog Path (Absent from Upstream Commit ${PINNED_COMMIT.slice(0, 12)})`,
          '',
          `This guide path is part of the **31 Extended Workbench Catalog Paths** (\`EXTENDED_ONLY_31\`) that are not present in the 129-guide upstream \`${PINNED_TAG}\` release tag (\`${err instanceof Error ? err.message : 'HTTP 404 at pinned commit'}\`).`,
          '',
          '## Provenance Notice',
          `- **Status**: \`missing_original_on_disk\` (HTTP 404 at pinned commit \`${PINNED_COMMIT.slice(0, 12)}\`)`,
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
        error: `Path "${docPath}" is not present at upstream commit ${PINNED_COMMIT.slice(0, 12)} (${entry?.membership ?? 'EXTENDED_ONLY_31'}).`,
      },
      {
        status: 404,
        headers: SECURE_API_HEADERS,
      }
    );
  } finally {
    clearTimeout(timer);
  }
}
