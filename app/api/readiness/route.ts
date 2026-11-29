import { NextRequest, NextResponse } from 'next/server';
import { buildReadinessReport } from '@/lib/readiness-engine';
import {
  collectHostProbe,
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
    const report = buildReadinessReport(snapshot);
    return NextResponse.json(report, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Unable to execute setup validation probe.' },
      { status: 400 }
    );
  }
}
