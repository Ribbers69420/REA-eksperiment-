import { NextRequest, NextResponse } from 'next/server';
import { buildReadinessReport } from '@/lib/readiness-engine';
import {
  clearManagedWorkbenchEnv,
  collectHostProbe,
  persistManagedWorkbenchEnv,
  sanitizePathInput,
  verifyGeminiApiKeyLive,
  type ProbeOverrides,
} from '@/lib/host-probe';
import {
  parseBoundedJsonBody,
  SECURE_API_HEADERS,
  verifyLocalMutationAuth,
} from '@/lib/local-auth-guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Strictly read-only host readiness & attestation probe.
 * Never creates `.rea-runtime`, never writes echo stubs, never mutates caches.
 */
export async function GET() {
  const snapshot = collectHostProbe({}, { runFunctionalChecks: true });
  const report = buildReadinessReport(snapshot);
  return NextResponse.json(report, { status: 200, headers: SECURE_API_HEADERS });
}

/**
 * Supports read-only probing with optional user-entered path overrides, explicit
 * live Gemini provider testing (`verifyGeminiLive: true`), and opt-in persistence
 * ONLY when `persist === true` (never by default).
 */
export async function POST(req: NextRequest) {
  const auth = verifyLocalMutationAuth(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason || 'Unauthorized readiness mutation request.' },
      { status: 403, headers: SECURE_API_HEADERS }
    );
  }

  try {
    const parsed = await parseBoundedJsonBody(req, { maxBytes: 32 * 1024, allowEmpty: true });
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error },
        { status: parsed.status, headers: SECURE_API_HEADERS }
      );
    }
    const body = parsed.data;

    if (body.resetDefaults === true) {
      clearManagedWorkbenchEnv();
    }

    const overrides: ProbeOverrides = {
      ghidraPath: sanitizePathInput(body.ghidraPath),
      javaHome: sanitizePathInput(body.javaHome),
      hopperPath: sanitizePathInput(body.hopperPath),
      ghidraHeadlessMaxMem: sanitizePathInput(body.ghidraHeadlessMaxMem),
      reaStartupTimeoutMs: sanitizePathInput(body.reaStartupTimeoutMs),
      reaDecompileTimeoutSec: sanitizePathInput(body.reaDecompileTimeoutSec),
      reaAnalysisProvider: sanitizePathInput(body.reaAnalysisProvider),
      reaLogLevel: sanitizePathInput(body.reaLogLevel),
    };

    const snapshot = collectHostProbe(overrides, { runFunctionalChecks: true });

    if (body.verifyGeminiLive === true) {
      const liveCheck = await verifyGeminiApiKeyLive();
      snapshot.functionalChecks = {
        ...(snapshot.functionalChecks || {}),
        geminiApi: liveCheck,
      };
    }

    // Opt-in persistence ONLY — probing and testing never write `.rea-runtime`
    if (body.persist === true) {
      persistManagedWorkbenchEnv({
        ghidraPath: snapshot.env.ghidraInstallDir,
        javaHome: snapshot.env.javaHome,
        hopperPath: snapshot.env.hopperPath,
        ghidraHeadlessMaxMem: snapshot.env.ghidraHeadlessMaxMem,
        reaStartupTimeoutMs: snapshot.env.reaStartupTimeoutMs,
        reaDecompileTimeoutSec: snapshot.env.reaDecompileTimeoutSec,
        reaAnalysisProvider: snapshot.env.reaAnalysisProvider,
        reaLogLevel: snapshot.env.reaLogLevel,
      });
    }

    const report = buildReadinessReport(snapshot);
    return NextResponse.json(report, { status: 200, headers: SECURE_API_HEADERS });
  } catch {
    return NextResponse.json(
      { error: 'Unable to execute setup validation probe.' },
      { status: 400, headers: SECURE_API_HEADERS }
    );
  }
}
