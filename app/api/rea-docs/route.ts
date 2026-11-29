import { NextRequest, NextResponse } from 'next/server';
import {
  isAllowedRepoDocPath,
  normalizeGitHubMarkdown,
  REA_REPO_META,
} from '@/lib/rea-repo-catalog';

const RAW_GITHUB_BASE = 'https://raw.githubusercontent.com/morluto/rea/main/';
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

  const githubBlobUrl = `${REA_REPO_META.githubUrl}/blob/main/${docPath}`;
  const fetchUrl = `${RAW_GITHUB_BASE}${docPath}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const upstream = await fetch(fetchUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'rea-workbench-docs-viewer/6.10.1',
        Accept: 'text/plain, text/markdown',
      },
      next: { revalidate: 3600 },
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      throw new Error(`Upstream GitHub returned HTTP ${upstream.status}`);
    }

    const rawText = await upstream.text();
    const truncated = rawText.length > MAX_DOC_BYTES;
    const boundedText = truncated
      ? `${rawText.slice(0, MAX_DOC_BYTES)}\n\n---\n*Truncated at ${(MAX_DOC_BYTES / 1000).toFixed(0)} KB for browser rendering. Open on GitHub for the full file.*`
      : rawText;
    const content = normalizeGitHubMarkdown(boundedText, docPath);

    return NextResponse.json(
      {
        path: docPath,
        source: 'github_live',
        githubUrl: githubBlobUrl,
        content,
        byteLength: rawText.length,
        truncated,
      },
      {
        status: 200,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      }
    );
  } catch {
    const fallbackContent = [
      `# ${docPath}`,
      '',
      `Live fetch from \`morluto/rea\` (\`main\`) is temporarily unavailable in this environment.`,
      '',
      '## Offline Reference Summary',
      `- **Repository**: \`${REA_REPO_META.fullName}\` (pinned \`v${REA_REPO_META.version}\`)`,
      `- **Document Path**: \`${docPath}\``,
      `- **Official GitHub URL**: ${githubBlobUrl}`,
      `- **CLI Guidance Lookup**: \`rea guidance --query "${docPath.replace(/\.md$/, '').split('/').pop() || 'rea'}"\``,
      '',
      'Use `npx -y rea-agents@6.10.1 setup` or inspect the installed `.agents/skills/reverse-engineer-anything/` directory locally when operating air-gapped.',
    ].join('\n');

    return NextResponse.json(
      {
        path: docPath,
        source: 'offline_fallback',
        githubUrl: githubBlobUrl,
        content: fallbackContent,
        byteLength: fallbackContent.length,
        truncated: false,
      },
      {
        status: 200,
        headers: { 'X-Content-Type-Options': 'nosniff' },
      }
    );
  }
}
