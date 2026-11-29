import { NextRequest, NextResponse } from 'next/server';
import { buildReadinessReport } from '@/lib/readiness-engine';
import {
  clearManagedWorkbenchEnv,
  collectHostProbe,
  persistManagedWorkbenchEnv,
  sanitizePathInput,
  type ProbeOverrides,
} from '@/lib/host-probe';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const snapshot = collectHostProbe();
  const report = buildReadinessReport(snapshot);
  return NextResponse.json(report, { status: 200 });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    if (body?.resetDefaults === true) {
      clearManagedWorkbenchEnv();
    }

    const overrides: ProbeOverrides = {
      ghidraPath: sanitizePathInput(body?.ghidraPath),
      javaHome: sanitizePathInput(body?.javaHome),
      hopperPath: sanitizePathInput(body?.hopperPath),
      ghidraHeadlessMaxMem: sanitizePathInput(body?.ghidraHeadlessMaxMem),
      reaStartupTimeoutMs: sanitizePathInput(body?.reaStartupTimeoutMs),
      reaDecompileTimeoutSec: sanitizePathInput(body?.reaDecompileTimeoutSec),
      reaAnalysisProvider: sanitizePathInput(body?.reaAnalysisProvider),
      reaLogLevel: sanitizePathInput(body?.reaLogLevel),
    };

    const snapshot = collectHostProbe(overrides);

    if (body?.persist !== false) {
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
    return NextResponse.json(report, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Unable to execute setup validation probe.' },
      { status: 400 }
    );
  }
}
