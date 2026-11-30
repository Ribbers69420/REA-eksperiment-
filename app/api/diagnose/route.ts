import { NextRequest, NextResponse } from 'next/server';
import { ThinkingLevel } from '@google/genai';
import {
  FALLBACK_GEMINI_MODEL,
  PRIMARY_GEMINI_MODEL,
  classifyGeminiError,
  getGeminiClient,
  runGeminiWithRetry,
} from '@/lib/gemini';
import { buildOfflineDiagnosisMarkdown } from '@/lib/offline-re-advisor';
import {
  parseBoundedJsonBody,
  SECURE_API_HEADERS,
  verifyLocalMutationAuth,
} from '@/lib/local-auth-guard';

const SYSTEM_INSTRUCTION = `You are a Principal Reverse-Engineering Systems Engineer specializing in morluto/rea (Reverse Engineer Anything), Windows 11 offline air-gapped deployments (Ghidra 12.2+ P0, JDK 25+, NTFS/ReFS DACLs, Job Objects, local stdio MCP for llama.cpp/LM Studio), macOS/Linux Hopper & Ghidra setups, and MCP client troubleshooting.

When diagnosing a user's \`rea doctor --json\` output, installation error, or offline Windows 11 architecture question:
1. Identify the exact root cause and cite relevant REA rules (Node.js 22.23.4+/24.22.1+/26.12.1+, Ghidra 12.x >=12.2, ghidra-9996/ghidra-10154, macOS arm64 decompiler build, Linux procps / libpython3.X, npx _npx cache #5259, EOVERRIDE #3690, macOS Apple Events TCC, Hopper PGP verification, Windows P0 read-only boundary).
2. Provide concise, copy-ready remediation commands (distinguishing PowerShell for Windows 11 vs POSIX bash for macOS/Linux).
3. Include verification steps (scoped \`rea doctor --json\` or \`binary_session\` checks) and clear rollback/safety notes.
Keep the output crisp, structured with clean Markdown headings, and completely factual.`;

export async function POST(req: NextRequest) {
  const auth = verifyLocalMutationAuth(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason || 'Unauthorized diagnostic request.' },
      { status: 403, headers: SECURE_API_HEADERS }
    );
  }

  const parsed = await parseBoundedJsonBody<{
    diagnosticInput?: unknown;
    hostOs?: unknown;
    context?: unknown;
  }>(req, { maxBytes: 64 * 1024, allowEmpty: false });

  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: parsed.status, headers: SECURE_API_HEADERS }
    );
  }

  const body = parsed.data;
  const diagnosticInput =
    typeof body.diagnosticInput === 'string' ? body.diagnosticInput.trim() : '';
  const hostOs =
    typeof body.hostOs === 'string' && body.hostOs.trim()
      ? body.hostOs.trim().slice(0, 64)
      : 'windows_11_x64';
  const context = typeof body.context === 'string' ? body.context.trim().slice(0, 2000) : '';

  if (!diagnosticInput || diagnosticInput.length > 20000) {
    return NextResponse.json(
      { error: 'Please provide a diagnostic log or question (between 1 and 20,000 characters).' },
      { status: 400, headers: SECURE_API_HEADERS }
    );
  }

  try {
    const ai = getGeminiClient();
    const prompt = [
      `Target Host Environment: ${hostOs}`,
      context ? `Additional Operator Context: ${context}` : '',
      'Diagnostic Input / Error Report:',
      '```',
      diagnosticInput,
      '```',
    ]
      .filter(Boolean)
      .join('\n\n');

    const { result: response, model } = await runGeminiWithRetry(
      (activeModel) =>
        ai.models.generateContent({
          model: activeModel,
          contents: prompt,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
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
        timeoutMs: 8000,
      }
    );

    const analysis = response.text?.trim() || '';
    if (!analysis) {
      const offlineAnalysis = buildOfflineDiagnosisMarkdown({ diagnosticInput, hostOs, context });
      return NextResponse.json(
        {
          analysis: offlineAnalysis,
          model: 'rea-local-engine',
          thinkingLevel: 'DETERMINISTIC',
          fallback: true,
          fallbackNotice:
            'Cloud model returned an empty response — served via Local REA Offline Engine.',
        },
        { status: 200, headers: SECURE_API_HEADERS }
      );
    }

    return NextResponse.json(
      {
        analysis,
        model,
        thinkingLevel: model === PRIMARY_GEMINI_MODEL ? 'LOW' : 'DEFAULT',
        fallback: false,
      },
      { status: 200, headers: SECURE_API_HEADERS }
    );
  } catch (error) {
    const classified = classifyGeminiError(error);
    const offlineAnalysis = buildOfflineDiagnosisMarkdown({ diagnosticInput, hostOs, context });
    const reason =
      classified.code === 'RESOURCE_EXHAUSTED'
        ? 'Cloud Gemini quota reached (429)'
        : classified.code === 'API_KEY_MISSING'
        ? 'Offline mode (no cloud key configured)'
        : `Cloud Gemini temporarily unavailable (${classified.status})`;

    return NextResponse.json(
      {
        analysis: offlineAnalysis,
        model: 'rea-local-engine',
        thinkingLevel: 'DETERMINISTIC',
        fallback: true,
        fallbackNotice: `${reason} — served automatically via Local REA Offline Engine.`,
      },
      { status: 200, headers: SECURE_API_HEADERS }
    );
  }
}
