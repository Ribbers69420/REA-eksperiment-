import os from 'node:os';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { mapNodePlatformToHostOsId } from '@/lib/readiness-engine';
import {
  inspectGhidraDirectory,
  inspectHopper,
  inspectJavaHome,
  loadManagedWorkbenchEnv,
  runJdkFunctionalSmokeTest,
  sanitizePathInput,
} from '@/lib/host-probe';
import { evaluateRuntimeEnvScan } from '@/lib/runtime-validator';
import {
  parseBoundedJsonBody,
  SECURE_API_HEADERS,
  verifyLocalMutationAuth,
} from '@/lib/local-auth-guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Strictly read-only scan of server process.env and real host binaries.
 * Never creates `.rea-runtime` and never synthesizes fake toolchain stubs.
 */
function scanServerProcessEnv() {
  const ghidraDir = sanitizePathInput(process.env.GHIDRA_INSTALL_DIR);
  const javaHome = sanitizePathInput(process.env.JAVA_HOME);
  const hopperPath = sanitizePathInput(process.env.HOPPER_PATH);

  const ghidraInfo = ghidraDir
    ? inspectGhidraDirectory(ghidraDir)
    : {
        exists: false,
        version: null,
        headlessExists: false,
        decompilerExists: false,
        isStub: false,
        stubReason: null,
      };
  const javaInfo = javaHome
    ? inspectJavaHome(javaHome)
    : {
        javaBinExists: false,
        javacBinExists: false,
        javaBinPath: null,
        javacBinPath: null,
        javaVersion: null,
      };
  const jdkSmoke =
    javaHome && javaInfo.javaBinPath && javaInfo.javacBinPath
      ? runJdkFunctionalSmokeTest(javaInfo.javaBinPath, javaInfo.javacBinPath)
      : null;

  const hopperInfo = hopperPath
    ? inspectHopper(hopperPath)
    : { exists: false, detectedPath: null, isStub: false, stubReason: null };
  const hopperExactExists = Boolean(
    hopperPath &&
      hopperInfo.exists &&
      hopperInfo.detectedPath &&
      path.resolve(hopperInfo.detectedPath) === path.resolve(hopperPath)
  );

  return evaluateRuntimeEnvScan({
    hostname: os.hostname(),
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
        process.env.GEMINI_API_KEY &&
          process.env.GEMINI_API_KEY.trim().length > 0 &&
          process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'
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
      ghidraIsStub: ghidraInfo.isStub,
      ghidraObserved: ghidraInfo.stubReason || undefined,
      javaBinExists: javaInfo.javaBinExists,
      javacBinExists: javaInfo.javacBinExists,
      javaVersion: javaInfo.javaVersion,
      jdkFunctionalPassed: jdkSmoke ? jdkSmoke.passed : null,
      jdkIsStub: jdkSmoke ? jdkSmoke.isStub : false,
      jdkObserved: jdkSmoke ? jdkSmoke.observedOutput : undefined,
      hopperExists: hopperExactExists,
      hopperDetectedPath: hopperExactExists ? hopperInfo.detectedPath : null,
      hopperIsStub: hopperInfo.isStub,
      hopperObserved: hopperInfo.stubReason || undefined,
    },
  });
}

export async function GET() {
  const report = scanServerProcessEnv();
  return NextResponse.json(report, { status: 200, headers: SECURE_API_HEADERS });
}

export async function POST(req: NextRequest) {
  const auth = verifyLocalMutationAuth(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason || 'Unauthorized local mutation.' },
      { status: 403, headers: SECURE_API_HEADERS }
    );
  }
  try {
    const parsed = await parseBoundedJsonBody(req, { maxBytes: 16 * 1024, allowEmpty: true });
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error },
        { status: parsed.status, headers: SECURE_API_HEADERS }
      );
    }
    const body = parsed.data;
    const action = typeof body.action === 'string' ? body.action.trim() : 'strip_java_conflicts';

    if (
      action !== 'strip_java_conflicts' &&
      action !== 'sync_saved_env' &&
      action !== 'hydrate_process_env'
    ) {
      return NextResponse.json(
        { error: 'Unsupported runtime-env action.' },
        { status: 400, headers: SECURE_API_HEADERS }
      );
    }

    if (
      action === 'strip_java_conflicts' ||
      action === 'sync_saved_env' ||
      action === 'hydrate_process_env'
    ) {
      delete process.env._JAVA_OPTIONS;
      delete process.env.JAVA_TOOL_OPTIONS;
    }

    // Only load real, user-saved non-stub paths if the user explicitly saved them earlier;
    // NEVER synthesize fake toolchains or write `.rea-runtime`.
    if (action === 'sync_saved_env' || action === 'hydrate_process_env') {
      const persisted = loadManagedWorkbenchEnv();
      if (persisted.ghidraPath) {
        const gInfo = inspectGhidraDirectory(persisted.ghidraPath);
        if (gInfo.exists && gInfo.headlessExists && gInfo.decompilerExists && !gInfo.isStub) {
          process.env.GHIDRA_INSTALL_DIR = persisted.ghidraPath;
        }
      }
      if (persisted.javaHome) {
        const jInfo = inspectJavaHome(persisted.javaHome);
        if (jInfo.javaBinPath && jInfo.javacBinPath) {
          const smoke = runJdkFunctionalSmokeTest(jInfo.javaBinPath, jInfo.javacBinPath);
          if (smoke.passed && !smoke.isStub) {
            process.env.JAVA_HOME = persisted.javaHome;
          }
        }
      }
      if (persisted.hopperPath && process.platform !== 'win32') {
        const hInfo = inspectHopper(persisted.hopperPath);
        if (hInfo.exists && !hInfo.isStub && hInfo.detectedPath) {
          process.env.HOPPER_PATH = hInfo.detectedPath;
        }
      }
    }

    const report = scanServerProcessEnv();
    return NextResponse.json(report, { status: 200, headers: SECURE_API_HEADERS });
  } catch {
    return NextResponse.json(
      { error: 'Unable to validate server process.env.' },
      { status: 400, headers: SECURE_API_HEADERS }
    );
  }
}
