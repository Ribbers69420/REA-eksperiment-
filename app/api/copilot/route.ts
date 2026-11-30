import { ThinkingLevel } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { buildCorpusReconciliationManifest } from '@/lib/rea-corpus-reconciliation';
import {
  buildDefaultExperimentRegistry,
  MILESTONE_LEDGER_ENTRIES,
} from '@/lib/audit-ledger';
import {
  generateHardenedElectronDesktopSpec,
  generateReleaseSigningKeyPair,
  signReleaseManifest,
} from '@/lib/exe-rollback-engine';
import { generateWin11ExePackagingBundle } from '@/lib/win11-exe-packaging';
import { collectHostProbe } from '@/lib/host-probe';
import { buildReadinessReport } from '@/lib/readiness-engine';
import {
  QWEN35_08B_VERIFIED_CHECKPOINTS,
  QWEN38_27B_ARCHITECTURE,
  SCIENTIFIC_CLAIM_LADDER,
} from '@/lib/weight-space-lab';
import {
  parseBoundedJsonBody,
  SECURE_API_HEADERS,
  validateLoopbackHttpUrl,
  verifyLocalMutationAuth,
} from '@/lib/local-auth-guard';
import {
  classifyGeminiError,
  FALLBACK_GEMINI_MODEL,
  getGeminiClient,
  PRIMARY_GEMINI_MODEL,
  runGeminiWithRetry,
} from '@/lib/gemini';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type CopilotEngine = 'offline_deterministic' | 'cloud_gemini' | 'local_llama_cpp';

const ALLOWED_COPILOT_ENGINES = new Set<CopilotEngine>([
  'offline_deterministic',
  'cloud_gemini',
  'local_llama_cpp',
]);

interface CachedDesktopReleaseKit {
  schema: 'rea.win11_electron_release_kit.v2';
  securityPosture: ReturnType<typeof generateHardenedElectronDesktopSpec>['securityChecklist'];
  electronFiles: {
    'electron/main.ts': string;
    'electron/preload.ts': string;
  };
  packagingFiles: {
    'electron-builder.yml': string;
    'REA.Workbench.yaml': string;
    'build-win11-exe.ps1': string;
    'install-prereqs-winget.ps1': string;
  };
  sampleEd25519Verification: {
    keyId: string;
    publicKeyPem: string;
    signedReleaseEnvelope: ReturnType<typeof signReleaseManifest>;
  };
  quickCommands: {
    verifyManifestCli: string;
    unitTestsCli: string;
  };
}

let cachedDesktopReleaseKit: CachedDesktopReleaseKit | null = null;

function getOrBuildDesktopReleaseKit(): CachedDesktopReleaseKit {
  if (cachedDesktopReleaseKit) {
    return cachedDesktopReleaseKit;
  }
  const bp = generateHardenedElectronDesktopSpec();
  const exeBundle = generateWin11ExePackagingBundle({
    appName: 'REA Offline Workbench',
    publisherName: 'REA Engineering',
    packageIdentifier: 'REA.Workbench',
    version: '6.10.1',
    loopbackPort: 3000,
    installRoot: 'C:\\WinREA',
    ghidraInstallDir: 'C:\\tools\\ghidra_12.2_PUBLIC',
    javaHome: 'C:\\Program Files\\Java\\jdk-25',
    includeWingetGit: false,
    includePortableTarget: true,
  });
  const kp = generateReleaseSigningKeyPair();
  const signedSample = signReleaseManifest(
    {
      schema: 'rea.signed_release_manifest.v1',
      releaseVersion: '6.10.1',
      releaseSequence: 1,
      targetPlatform: 'win32-x64',
      minCompatibleSchemaVersion: 1,
      createdAt: '2026-11-29T16:30:00.000Z',
      files: [
        {
          relativePath: 'app/REA-Workbench-Portable.exe',
          sha256: 'a3fc8b94842a8e1d7186a874f3281d6c5d198c44d1546072711b6318f8816902',
          byteLength: 84_215_808,
        },
        {
          relativePath: 'resources/app.asar',
          sha256: 'e04a891439441819318019721094810924810928409128409128409182049182',
          byteLength: 24_512_000,
        },
      ],
    },
    kp.privateKeyPem,
    kp.keyId
  );

  cachedDesktopReleaseKit = {
    schema: 'rea.win11_electron_release_kit.v2',
    securityPosture: bp.securityChecklist,
    electronFiles: {
      'electron/main.ts': exeBundle.electronMainTs,
      'electron/preload.ts': exeBundle.electronPreloadTs,
    },
    packagingFiles: {
      'electron-builder.yml': exeBundle.electronBuilderYml,
      'REA.Workbench.yaml': exeBundle.wingetManifestYaml,
      'build-win11-exe.ps1': exeBundle.buildWin11ExePs1,
      'install-prereqs-winget.ps1': exeBundle.installPrereqsWingetPs1,
    },
    sampleEd25519Verification: {
      keyId: kp.keyId,
      publicKeyPem: kp.publicKeyPem,
      signedReleaseEnvelope: signedSample,
    },
    quickCommands: {
      verifyManifestCli: 'npm run test:verify && npm run verify:manifest',
      unitTestsCli: 'npm test',
    },
  };
  return cachedDesktopReleaseKit;
}

export async function GET() {
  const kit = getOrBuildDesktopReleaseKit();
  return NextResponse.json(
    {
      ...kit,
      generatedAt: new Date().toISOString(),
    },
    { status: 200, headers: SECURE_API_HEADERS }
  );
}

interface CopilotSearchHit {
  repoPath: string;
  title: string;
  section: string;
  membership: string;
  provenance: string;
  rawSha256: string | null;
  score: number;
}

function searchReconciledCorpus(query: string, limit = 6): CopilotSearchHit[] {
  const manifest = buildCorpusReconciliationManifest();
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9_./-]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) {
    return manifest.entries.slice(0, limit).map((e) => ({
      repoPath: e.repoPath,
      title: e.title,
      section: e.section,
      membership: e.membership,
      provenance: e.provenance,
      rawSha256: e.rawSha256,
      score: 1,
    }));
  }

  const scored: CopilotSearchHit[] = [];
  for (const entry of manifest.entries) {
    const hayTitle = entry.title.toLowerCase();
    const hayPath = entry.repoPath.toLowerCase();
    const haySection = entry.section.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (hayPath.includes(tok)) score += 5;
      if (hayTitle.includes(tok)) score += 4;
      if (haySection.includes(tok)) score += 2;
    }
    if (score > 0) {
      scored.push({
        repoPath: entry.repoPath,
        title: entry.title,
        section: entry.section,
        membership: entry.membership,
        provenance: entry.provenance,
        rawSha256: entry.rawSha256,
        score,
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

function buildDeterministicOfflineSynthesis(
  prompt: string,
  activeSection: string,
  hits: CopilotSearchHit[]
): string {
  const corpus = buildCorpusReconciliationManifest();
  const experiments = buildDefaultExperimentRegistry();
  const lower = prompt.toLowerCase();

  const lines: string[] = [
    `### Offline Deterministic REA Engine Synthesis`,
    `*(Executed locally with zero network calls · Active View: \`${activeSection}\`)*`,
    '',
  ];

  if (
    lower.includes('error') ||
    lower.includes('missing') ||
    lower.includes('readiness') ||
    lower.includes('ghidra') ||
    lower.includes('jdk') ||
    lower.includes('exe') ||
    lower.includes('winget')
  ) {
    const liveReport = buildReadinessReport(collectHostProbe({}, { runFunctionalChecks: true }));
    const toolLines = liveReport.toolChecks
      .filter((t) => t.attestationState !== 'not_applicable')
      .map((t) => `  - **${t.name}**: \`${t.attestationState}\` — ${t.detail}`);
    lines.push(
      `#### Live Host Readiness (${liveReport.overallScore}% · ${liveReport.measuredHost})`,
      `- **Summary**: ${liveReport.summaryText}`,
      ...toolLines,
      '- **Windows 11 `.exe` + WinGet Direction**: Build the Electron + Next.js standalone NSIS/Portable `.exe` on a Windows 11 x64 host using the **Win11 .exe & WinGet** builder (`install-prereqs-winget.ps1`, `build-win11-exe.ps1`, `electron-builder.yml`, `REA.Workbench.yaml`); Linux containers cannot natively compile Win11 `.exe` binaries or execute `winget.exe`.',
      ''
    );
  }

  if (lower.includes('qwen') || lower.includes('weight') || lower.includes('lora') || lower.includes('nf4') || lower.includes('rsi')) {
    lines.push(
      '#### Weight-Space & Bounded RSI Research Summary',
      `- **7-Tier Scientific Claim Ladder**: Enforces strict separation from Tier 1 (${SCIENTIFIC_CLAIM_LADDER[0].label}) up to Tier 7 (${SCIENTIFIC_CLAIM_LADDER[6].label}).`,
      `- **Pinned Qwen3.5-0.8B Checkpoints**: Base \`${QWEN35_08B_VERIFIED_CHECKPOINTS.baseRepo}\` (\`${QWEN35_08B_VERIFIED_CHECKPOINTS.baseRevision.slice(0, 12)}\`) vs. Edited \`${QWEN35_08B_VERIFIED_CHECKPOINTS.editedRepo}\` (\`${QWEN35_08B_VERIFIED_CHECKPOINTS.editedRevision.slice(0, 12)}\`).`,
      `- **Verified Qwen3.8-27B Hybrid Architecture**: Revision \`${QWEN38_27B_ARCHITECTURE.verifiedConfigRevision}\` — ${QWEN38_27B_ARCHITECTURE.totalLayers} layers (${QWEN38_27B_ARCHITECTURE.linearAttentionLayers} Gated DeltaNet + ${QWEN38_27B_ARCHITECTURE.fullAttentionLayers} Full-Attention, ${QWEN38_27B_ARCHITECTURE.kvHeads} KV heads, head_dim ${QWEN38_27B_ARCHITECTURE.headDim}, ${QWEN38_27B_ARCHITECTURE.maxPositionEmbeddings.toLocaleString()} context).`,
      ''
    );
  }

  lines.push(
    '#### Programmatically Reconciled REA Corpus & Audit Ledger Status',
    `- **Pinned Upstream Tag**: \`${corpus.provenance.tag}\` (\`${corpus.provenance.commitSha.slice(0, 12)}\`)`,
    `- **Corpus Counts**: \`${corpus.counts.upstreamTagGuides}\` upstream guides (\`${corpus.counts.sharedGuides}\` shared + \`${corpus.counts.upstreamTagOnlyGuides}\` tag-only) + \`${corpus.counts.extendedOnlyGuides}\` extended guides = \`${corpus.counts.guideUnionTotal}\` guide union + \`${corpus.counts.managedSkills}\` skills + \`${corpus.counts.rootDocs}\` root docs (\`${corpus.counts.bundledLocalSnapshots}/142\` upstream files archived verbatim on local disk).`,
    `- **Track B Ledger & Experiments**: \`${MILESTONE_LEDGER_ENTRIES.length}\` milestone records and \`${experiments.length}\` pre-registered experiments tracked.`,
    ''
  );

  if (hits.length > 0) {
    lines.push('#### Top Matching Reconciled REA Documents');
    for (const h of hits) {
      lines.push(
        `- **\`${h.repoPath}\`** — *${h.title}* (\`${h.membership}\`, \`${h.provenance}\`${
          h.rawSha256 ? `, SHA-256 \`${h.rawSha256.slice(0, 12)}…\`` : ''
        })`
      );
    }
  }

  return lines.join('\n');
}

export async function POST(req: NextRequest) {
  const auth = verifyLocalMutationAuth(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason || 'Unauthorized request.' },
      { status: 403, headers: SECURE_API_HEADERS }
    );
  }

  const parsed = await parseBoundedJsonBody<{
    prompt?: unknown;
    engine?: unknown;
    activeSection?: unknown;
    localLlamaEndpoint?: unknown;
  }>(req, { maxBytes: 32 * 1024, allowEmpty: false });

  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: parsed.status, headers: SECURE_API_HEADERS }
    );
  }

  const body = parsed.data;
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt || prompt.length > 4000) {
    return NextResponse.json(
      { error: 'Provide a non-empty prompt up to 4,000 characters.' },
      { status: 400, headers: SECURE_API_HEADERS }
    );
  }

  const rawEngine = body.engine === undefined ? 'offline_deterministic' : body.engine;
  if (typeof rawEngine !== 'string' || !ALLOWED_COPILOT_ENGINES.has(rawEngine as CopilotEngine)) {
    return NextResponse.json(
      {
        error:
          'Unsupported engine. Expected one of: offline_deterministic, cloud_gemini, local_llama_cpp.',
      },
      { status: 400, headers: SECURE_API_HEADERS }
    );
  }

  const engine = rawEngine as CopilotEngine;
  const activeSection =
    typeof body.activeSection === 'string' && body.activeSection.trim()
      ? body.activeSection.trim().slice(0, 64)
      : 'ai_readiness';
  const hits = searchReconciledCorpus(prompt, 6);
  const offlineAnswer = buildDeterministicOfflineSynthesis(prompt, activeSection, hits);

  if (engine === 'offline_deterministic') {
    return NextResponse.json(
      {
        engineUsed: 'offline_deterministic',
        answer: offlineAnswer,
        matchedDocs: hits,
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: SECURE_API_HEADERS }
    );
  }

  if (engine === 'local_llama_cpp') {
    const endpoint =
      typeof body.localLlamaEndpoint === 'string' && body.localLlamaEndpoint.trim()
        ? body.localLlamaEndpoint.trim()
        : 'http://127.0.0.1:8080/v1/chat/completions';

    const urlCheck = validateLoopbackHttpUrl(endpoint);
    if (!urlCheck.ok) {
      return NextResponse.json(
        { error: urlCheck.error },
        { status: 400, headers: SECURE_API_HEADERS }
      );
    }
    const parsedUrl = urlCheck.url;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const llamaRes = await fetch(parsedUrl.toString(), {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [
            {
              role: 'system',
              content: `You are the local REA Workbench Copilot. Reference the following verified workbench context:\n${offlineAnswer}`,
            },
            { role: 'user', content: prompt },
          ],
          stream: false,
        }),
      });
      if (!llamaRes.ok) {
        throw new Error(`llama.cpp server returned HTTP ${llamaRes.status}`);
      }
      const llamaData = (await llamaRes.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const llamaText = llamaData.choices?.[0]?.message?.content?.trim();
      return NextResponse.json(
        {
          engineUsed: 'local_llama_cpp',
          answer: llamaText || offlineAnswer,
          matchedDocs: hits,
          timestamp: new Date().toISOString(),
        },
        { status: 200, headers: SECURE_API_HEADERS }
      );
    } catch (err) {
      return NextResponse.json(
        {
          error: `Local llama.cpp server at ${parsedUrl.host} is unreachable (${
            err instanceof Error ? err.message : 'connection refused'
          }). Switch to "Offline Deterministic REA Engine" or start llama-server on port 8080.`,
          fallbackAnswer: offlineAnswer,
          matchedDocs: hits,
        },
        { status: 502, headers: SECURE_API_HEADERS }
      );
    } finally {
      clearTimeout(timer);
    }
  }

  // Cloud Gemini mode via shared server-side lib/gemini.ts client, retry, and classification
  try {
    const ai = getGeminiClient();
    const { result: response, model } = await runGeminiWithRetry(
      (activeModel) =>
        ai.models.generateContent({
          model: activeModel,
          contents: `User question (Active Workbench Tab: ${activeSection}):\n${prompt}\n\nVerified Local Workbench Grounding Context:\n${offlineAnswer}`,
          config: {
            systemInstruction:
              'You are the REA Workbench Hybrid Copilot. Answer concisely and accurately using the provided Verified Local Workbench Grounding Context. Never fabricate host readiness scores, SHA-256 digests, or GPU telemetry. Keep responses under 220 words and cite matching repoPath guides clearly.',
            ...(activeModel === PRIMARY_GEMINI_MODEL
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
          },
        }),
      {
        primaryModel: PRIMARY_GEMINI_MODEL,
        fallbackModel: FALLBACK_GEMINI_MODEL,
        retriesPerModel: 0,
        baseDelayMs: 300,
        timeoutMs: 10_000,
      }
    );

    return NextResponse.json(
      {
        engineUsed: `cloud_gemini (${model})`,
        answer: (response.text ?? '').trim() || offlineAnswer,
        matchedDocs: hits,
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: SECURE_API_HEADERS }
    );
  } catch (err) {
    const classified = classifyGeminiError(err);
    return NextResponse.json(
      {
        error: `${classified.message} You can also switch to the Offline Deterministic REA Engine.`,
        code: classified.code,
        retryable: classified.retryable,
        fallbackAnswer: offlineAnswer,
        matchedDocs: hits,
      },
      { status: classified.status, headers: SECURE_API_HEADERS }
    );
  }
}
