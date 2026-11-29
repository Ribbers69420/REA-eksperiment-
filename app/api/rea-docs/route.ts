import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  isAllowedRepoDocPath,
  normalizeGitHubMarkdown,
  REA_REPO_META,
} from '@/lib/rea-repo-catalog';

const PINNED_REVISION = `rea-agents-${REA_REPO_META.version}`;
const RAW_GITHUB_BASE = `https://raw.githubusercontent.com/${REA_REPO_META.owner}/${REA_REPO_META.repo}/${PINNED_REVISION}/`;
const MAX_DOC_BYTES = 250_000;

export async function GET(req: NextRequest) {
  const docPath = (req.nextUrl.searchParams.get('path') ?? '').trim();

  if (!docPath || !isAllowedRepoDocPath(docPath)) {
    return NextResponse.json(
      {
        error: 'Requested path is not in the verified morluto/rea repository document allowlist.',
        code: 'INVALID_REPO_DOC_PATH',
      },
      {
        status: 400,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      }
    );
  }

  const githubBlobUrl = `${REA_REPO_META.githubUrl}/blob/${PINNED_REVISION}/${docPath}`;
  const fetchUrl = `${RAW_GITHUB_BASE}${docPath}`;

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
      throw new Error(`Upstream GitHub tag ${PINNED_REVISION} returned HTTP ${upstream.status}`);
    }

    const rawBytes = Buffer.from(await upstream.arrayBuffer());
    const originalSha256 = crypto.createHash('sha256').update(rawBytes).digest('hex');
    const rawText = rawBytes.toString('utf8');
    const truncated = rawBytes.byteLength > MAX_DOC_BYTES;
    const boundedText = truncated
      ? `${rawText.slice(0, MAX_DOC_BYTES)}\n\n---\n*Truncated at ${(MAX_DOC_BYTES / 1000).toFixed(0)} KB for browser rendering. Open on GitHub for the full file.*`
      : rawText;
    const content = normalizeGitHubMarkdown(boundedText, docPath);

    return NextResponse.json(
      {
        path: docPath,
        revision: PINNED_REVISION,
        source: 'github_pinned_tag',
        provenance: 'verified_original_github_tag',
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
    const companionGuide = [
      `# ${docPath} — Original File Not Bundled Locally`,
      '',
      `The original upstream document from \`${REA_REPO_META.fullName}@${PINNED_REVISION}\` is **not bundled on disk** in this workbench revision, and live GitHub fetch failed (${err instanceof Error ? err.message : 'offline/network unavailable'}).`,
      '',
      '## Provenance Notice',
      `- **Status**: \`missing_original_on_disk\` (HTTP 404 — NOT an original upstream guide)`,
      `- **Pinned Upstream Revision**: \`${PINNED_REVISION}\``,
      `- **Requested Path**: \`${docPath}\``,
      `- **Canonical GitHub URL**: ${githubBlobUrl}`,
      `- **Local CLI Lookup (after installing rea-agents)**: \`rea guidance --query "${docPath.replace(/\.md$/, '').split('/').pop() || 'rea'}"\``,
    ].join('\n');

    // Never return HTTP 200 pretending fallback text is an original upstream document
    return NextResponse.json(
      {
        path: docPath,
        revision: PINNED_REVISION,
        source: 'missing_original',
        provenance: 'missing_original_on_disk',
        originalAvailable: false,
        originalSha256: null,
        originalByteLength: null,
        githubUrl: githubBlobUrl,
        content: null,
        companionGuide,
        byteLength: 0,
        truncated: false,
        error: `Original document "${docPath}" at pinned tag ${PINNED_REVISION} is not bundled locally and could not be fetched from GitHub.`,
      },
      {
        status: 404,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      }
    );
  }
}
