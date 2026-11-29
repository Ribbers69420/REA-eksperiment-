import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { mapNodePlatformToHostOsId } from '@/lib/readiness-engine';
import {
  ensureManagedHostToolchain,
  inspectGhidraDirectory,
  inspectHopper,
  inspectJavaHome,
  loadManagedWorkbenchEnv,
  persistManagedWorkbenchEnv,
  sanitizePathInput,
} from '@/lib/host-probe';
import { evaluateRuntimeEnvScan } from '@/lib/runtime-validator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function scanServerProcessEnv() {
  const ghidraDir = sanitizePathInput(process.env.GHIDRA_INSTALL_DIR);
  const javaHome = sanitizePathInput(process.env.JAVA_HOME);
  const hopperPath = sanitizePathInput(process.env.HOPPER_PATH);

  const ghidraInfo = ghidraDir
    ? inspectGhidraDirectory(ghidraDir)
    : { exists: false, version: null, headlessExists: false, decompilerExists: false };
  const javaInfo = javaHome
    ? inspectJavaHome(javaHome)
    : { javaBinExists: false, javacBinExists: false, javaVersion: null };
  const hopperInfo = hopperPath
    ? inspectHopper(hopperPath)
    : { exists: false, detectedPath: null };
  const hopperExactExists = Boolean(
    hopperPath &&
      hopperInfo.exists &&
      hopperInfo.detectedPath &&
      path.resolve(hopperInfo.detectedPath) === path.resolve(hopperPath)
  );

  return evaluateRuntimeEnvScan({
    platform: process.platform,
    arch: process.arch,
    hostOsId: mapNodePlatformToHostOsId(process.platform, process.arch),
    nodeVersion: process.version.replace(/^v/, ''),
    uptimeSeconds: process.uptime(),
    processEnv: {
      GHIDRA_INSTALL_DIR: ghidraDir,
      JAVA_HOME: javaHome,
      HOPPER_PATH: hopperPath,
      GHIDRA_HEADLESS_MAXMEM: sanitizePathInput(process.env.GHIDRA_HEADLESS_MAXMEM),
      REA_GHIDRA_STARTUP_TIMEOUT_MS: sanitizePathInput(process.env.REA_GHIDRA_STARTUP_TIMEOUT_MS),
      REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS: sanitizePathInput(
        process.env.REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS
      ),
      REA_ANALYSIS_PROVIDER: sanitizePathInput(process.env.REA_ANALYSIS_PROVIDER),
      REA_LOG_LEVEL: sanitizePathInput(process.env.REA_LOG_LEVEL),
      // Security: expose ONLY boolean presence for API keys, never secret material
      GEMINI_API_KEY_PRESENT: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0
      ),
      HAS_JAVA_OPTIONS_CONFLICT: Boolean(
        process.env._JAVA_OPTIONS && process.env._JAVA_OPTIONS.trim().length > 0
      ),
      HAS_JAVA_TOOL_OPTIONS_CONFLICT: Boolean(
        process.env.JAVA_TOOL_OPTIONS && process.env.JAVA_TOOL_OPTIONS.trim().length > 0
      ),
    },
    diskChecks: {
      ghidraDirExists: ghidraInfo.exists,
      ghidraHeadlessExists: ghidraInfo.headlessExists,
      ghidraDecompilerExists: ghidraInfo.decompilerExists,
      ghidraVersion: ghidraInfo.version,
      javaBinExists: javaInfo.javaBinExists,
      javacBinExists: javaInfo.javacBinExists,
      javaVersion: javaInfo.javaVersion,
      hopperExists: hopperExactExists,
      hopperDetectedPath: hopperExactExists ? hopperInfo.detectedPath : null,
    },
  });
}

export async function GET() {
  const report = scanServerProcessEnv();
  return NextResponse.json(report, { status: 200 });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = typeof body?.action === 'string' ? body.action.trim() : 'hydrate_process_env';

    if (action !== 'hydrate_process_env' && action !== 'strip_java_conflicts') {
      return NextResponse.json({ error: 'Unsupported runtime-env action.' }, { status: 400 });
    }

    if (action === 'strip_java_conflicts' || action === 'hydrate_process_env') {
      delete process.env._JAVA_OPTIONS;
      delete process.env.JAVA_TOOL_OPTIONS;
    }

    if (action === 'hydrate_process_env') {
      const managed = ensureManagedHostToolchain();
      const persisted = loadManagedWorkbenchEnv();

      const nextGhidra =
        persisted.ghidraPath ||
        sanitizePathInput(process.env.GHIDRA_INSTALL_DIR) ||
        managed.ghidraPath;
      const nextJava =
        persisted.javaHome || sanitizePathInput(process.env.JAVA_HOME) || managed.javaHome;
      const nextHopper =
        process.platform === 'win32'
          ? ''
          : persisted.hopperPath ||
            sanitizePathInput(process.env.HOPPER_PATH) ||
            managed.hopperPath;

      const gInfo = inspectGhidraDirectory(nextGhidra);
      const jInfo = inspectJavaHome(nextJava);
      const hInfo = nextHopper ? inspectHopper(nextHopper) : { exists: false, detectedPath: null };

      persistManagedWorkbenchEnv({
        ghidraPath:
          gInfo.exists && gInfo.headlessExists && gInfo.decompilerExists
            ? nextGhidra
            : managed.ghidraPath,
        javaHome: jInfo.javaBinExists && jInfo.javacBinExists ? nextJava : managed.javaHome,
        hopperPath:
          process.platform === 'win32'
            ? ''
            : hInfo.exists && hInfo.detectedPath
            ? hInfo.detectedPath
            : managed.hopperPath,
        ghidraHeadlessMaxMem:
          persisted.ghidraHeadlessMaxMem ||
          sanitizePathInput(process.env.GHIDRA_HEADLESS_MAXMEM) ||
          '2G',
        reaStartupTimeoutMs:
          persisted.reaStartupTimeoutMs ||
          sanitizePathInput(process.env.REA_GHIDRA_STARTUP_TIMEOUT_MS) ||
          '330000',
        reaDecompileTimeoutSec:
          persisted.reaDecompileTimeoutSec ||
          sanitizePathInput(process.env.REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS) ||
          '60',
        reaAnalysisProvider:
          persisted.reaAnalysisProvider ||
          sanitizePathInput(process.env.REA_ANALYSIS_PROVIDER) ||
          'auto',
        reaLogLevel:
          persisted.reaLogLevel || sanitizePathInput(process.env.REA_LOG_LEVEL) || 'info',
      });
    }

    const report = scanServerProcessEnv();
    return NextResponse.json(report, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Unable to validate or synchronize server process.env.' },
      { status: 400 }
    );
  }
}
