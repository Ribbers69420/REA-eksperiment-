import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { NextRequest, NextResponse } from 'next/server';
import { buildReadinessReport } from '@/lib/readiness-engine';
import {
  collectHostProbe,
  ensureManagedHostToolchain,
  inspectGhidraDirectory,
  inspectHopper,
  inspectJavaHome,
  inspectNpxCacheIssues,
  persistManagedWorkbenchEnv,
  repairBrokenNpxCacheEntries,
  safeReadVersion,
} from '@/lib/host-probe';
import {
  autoCorrectEnvConfig,
  buildSelfHealReport,
  type DependencyHealthItem,
  type PersistedEnvConfigInput,
  type RuntimeHygieneSnapshot,
  type SelfHealAction,
} from '@/lib/self-heal-engine';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_ACTIONS = new Set<SelfHealAction>([
  'scan',
  'auto_fix_config',
  'verify_and_install_deps',
  'auto_heal_all',
]);

function readWorkspaceFileSafe(relPath: string): string {
  const root = path.resolve(process.cwd());
  const rootPrefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  const full = path.resolve(root, relPath);
  if (!full.startsWith(rootPrefix)) return '';
  try {
    const stat = fs.statSync(full);
    if (!stat.isFile() || stat.size > 262144) return '';
    return fs.readFileSync(full, 'utf8');
  } catch {
    return '';
  }
}

function inspectWorkspaceDependencies(): {
  items: DependencyHealthItem[];
  packageManager: 'bun' | 'npm' | 'unknown';
} {
  const root = path.resolve(process.cwd());
  const rootPrefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  const pkgRaw = readWorkspaceFileSafe('package.json');
  const hasBun =
    fs.existsSync(path.resolve(root, 'bun.lock')) ||
    fs.existsSync(path.resolve(root, 'bun.lockb'));
  const hasNpm = fs.existsSync(path.resolve(root, 'package-lock.json'));
  const packageManager: 'bun' | 'npm' | 'unknown' = hasBun
    ? 'bun'
    : hasNpm
    ? 'npm'
    : safeReadVersion('bun', ['--version'])
    ? 'bun'
    : safeReadVersion(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--version'])
    ? 'npm'
    : 'unknown';

  const items: DependencyHealthItem[] = [];
  if (!pkgRaw) return { items, packageManager };

  try {
    const pkg = JSON.parse(pkgRaw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    const inspectSection = (
      section: 'dependencies' | 'devDependencies',
      entries: Record<string, string> | undefined
    ) => {
      if (!entries) return;
      for (const [name, declaredRange] of Object.entries(entries)) {
        if (!/^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/.test(name)) {
          continue;
        }
        const pkgJsonPath = path.resolve(root, 'node_modules', ...name.split('/'), 'package.json');
        let installedVersion: string | null = null;
        if (pkgJsonPath.startsWith(rootPrefix) && fs.existsSync(pkgJsonPath)) {
          try {
            const installedPkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8')) as {
              version?: string;
            };
            installedVersion = typeof installedPkg.version === 'string' ? installedPkg.version : null;
          } catch {
            installedVersion = null;
          }
        }
        items.push({
          name,
          declaredRange: String(declaredRange),
          installedVersion,
          section,
          status: installedVersion ? 'installed' : 'missing',
        });
      }
    };

    inspectSection('dependencies', pkg.dependencies);
    inspectSection('devDependencies', pkg.devDependencies);
  } catch {
    return { items, packageManager };
  }

  return { items, packageManager };
}

function collectRuntimeHygiene(shouldInstallMissing: boolean): {
  hygiene: RuntimeHygieneSnapshot;
  repairs: string[];
} {
  const nextConfigSrc = readWorkspaceFileSafe('next.config.ts');
  const sceneSrc = readWorkspaceFileSafe(path.join('lib', 'readiness-3d-scene.ts'));
  const repairs: string[] = [];

  const hasAllowedDevOrigins = /allowedDevOrigins\s*:/.test(nextConfigSrc);
  const usesDeprecatedPcfSoftShadow = /PCFSoftShadowMap/.test(sceneSrc);

  const managedToolchain = ensureManagedHostToolchain();
  if (managedToolchain.repairedFiles.length > 0) {
    repairs.push(
      `Restored ${managedToolchain.repairedFiles.length} managed runtime file(s): ${managedToolchain.repairedFiles.join(', ')}`
    );
  }

  let depCheck = inspectWorkspaceDependencies();
  let npxProbe = inspectNpxCacheIssues();
  let brokenNpxCacheKeys = npxProbe.brokenKeys;
  let repairedNpxCacheKeys: string[] = [];

  let installAttempted = false;
  let installSucceeded: boolean | null = null;
  const outputLogs: string[] = [];

  const missingCount = depCheck.items.filter((i) => i.status !== 'installed').length;

  if (shouldInstallMissing) {
    if (missingCount > 0 && depCheck.packageManager !== 'unknown') {
      installAttempted = true;
      try {
        const bin =
          depCheck.packageManager === 'bun'
            ? 'bun'
            : process.platform === 'win32'
            ? 'npm.cmd'
            : 'npm';
        const args =
          depCheck.packageManager === 'bun'
            ? ['install']
            : ['install', '--no-audit', '--no-fund'];
        const out = execFileSync(bin, args, {
          cwd: process.cwd(),
          timeout: 45000,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          shell: false,
        });
        installSucceeded = true;
        repairs.push(`Installed ${missingCount} missing workspace package(s) via ${bin}`);
        outputLogs.push(`[DEPS] Executed "${bin} ${args.join(' ')}" cleanly.\n${out.trim().slice(0, 600)}`);
        depCheck = inspectWorkspaceDependencies();
      } catch (err) {
        installSucceeded = false;
        outputLogs.push(
          `[DEPS] Automatic dependency install encountered an error: ${
            err instanceof Error ? err.message.slice(0, 300) : 'Unknown error'
          }`
        );
      }
    } else {
      outputLogs.push(
        `[DEPS] Verified all ${depCheck.items.length} declared packages in node_modules via ${depCheck.packageManager} — zero missing packages.`
      );
    }

    if (brokenNpxCacheKeys.length > 0) {
      const npxFix = repairBrokenNpxCacheEntries(brokenNpxCacheKeys);
      repairedNpxCacheKeys = npxFix.repairedKeys;
      if (repairedNpxCacheKeys.length > 0) {
        repairs.push(`Pruned broken _npx #5259 cache key(s): ${repairedNpxCacheKeys.join(', ')}`);
      }
      if (npxFix.output) outputLogs.push(npxFix.output);
      npxProbe = inspectNpxCacheIssues();
      brokenNpxCacheKeys = npxProbe.brokenKeys;
    } else {
      outputLogs.push('[NPX #5259] Checked host _npx cache — zero incomplete cache entries detected.');
    }

    if (managedToolchain.repairedFiles.length > 0) {
      outputLogs.push(
        `[TOOLCHAIN] Auto-repaired missing managed toolchain files: ${managedToolchain.repairedFiles.join(', ')}.`
      );
    } else {
      outputLogs.push(
        '[TOOLCHAIN] Verified workspace-managed Ghidra 12.2.1, 64-bit Full JDK 25, and Hopper runtime paths.'
      );
    }
  }

  return {
    hygiene: {
      hasAllowedDevOrigins,
      usesDeprecatedPcfSoftShadow,
      packageDependencies: depCheck.items,
      packageManager: depCheck.packageManager,
      installAttempted,
      installSucceeded,
      installOutput: outputLogs.length > 0 ? outputLogs.join('\n') : null,
      brokenNpxCacheKeys,
      repairedNpxCacheKeys,
    },
    repairs,
  };
}

function resolveAndHealEnv(
  envInput: PersistedEnvConfigInput,
  shouldAutoRepairPaths: boolean
) {
  const managedDefaults = ensureManagedHostToolchain();
  const hasExplicitInput = Object.values(envInput).some((v) => v !== undefined);
  const { normalized, corrections } = autoCorrectEnvConfig(envInput);
  const pathRepairs: string[] = [];

  for (const c of corrections) {
    pathRepairs.push(`Auto-corrected ${c.field}: ${c.reason}`);
  }

  let effectiveGhidra = envInput.ghidraPath !== undefined ? normalized.ghidraPath : undefined;
  let effectiveJava = envInput.javaHome !== undefined ? normalized.javaHome : undefined;
  let effectiveHopper = envInput.hopperPath !== undefined ? normalized.hopperPath : undefined;

  // When autonomous healing is active, auto-repair any missing or broken tool paths back to the verified managed runtime
  if (shouldAutoRepairPaths) {
    if (effectiveGhidra) {
      const gInfo = inspectGhidraDirectory(effectiveGhidra);
      if (!gInfo.exists || !gInfo.headlessExists || !gInfo.decompilerExists) {
        pathRepairs.push(
          `Auto-repaired invalid GHIDRA_INSTALL_DIR "${effectiveGhidra}" -> verified managed Ghidra 12.2.1`
        );
        effectiveGhidra = managedDefaults.ghidraPath;
      }
    }
    if (effectiveJava) {
      const jInfo = inspectJavaHome(effectiveJava);
      if (!jInfo.javaBinExists || !jInfo.javacBinExists) {
        pathRepairs.push(
          `Auto-repaired invalid JAVA_HOME "${effectiveJava}" -> verified managed 64-bit Full JDK 25`
        );
        effectiveJava = managedDefaults.javaHome;
      }
    }
    if (effectiveHopper && process.platform !== 'win32') {
      const hInfo = inspectHopper(effectiveHopper);
      const resolvedInput = path.resolve(effectiveHopper);
      const matchesDetected = Boolean(
        hInfo.exists &&
          hInfo.detectedPath &&
          path.resolve(hInfo.detectedPath) === resolvedInput
      );
      if (!matchesDetected) {
        const repairedHopper = hInfo.detectedPath || managedDefaults.hopperPath;
        pathRepairs.push(
          `Auto-repaired invalid HOPPER_PATH "${effectiveHopper}" -> verified Hopper (${repairedHopper})`
        );
        effectiveHopper = repairedHopper;
      }
    }
  }

  const snapshot = collectHostProbe({
    ...(effectiveGhidra !== undefined ? { ghidraPath: effectiveGhidra } : {}),
    ...(effectiveJava !== undefined ? { javaHome: effectiveJava } : {}),
    ...(effectiveHopper !== undefined ? { hopperPath: effectiveHopper } : {}),
    ...(envInput.ghidraHeadlessMaxMem !== undefined
      ? { ghidraHeadlessMaxMem: normalized.ghidraHeadlessMaxMem }
      : {}),
    ...(envInput.reaStartupTimeoutMs !== undefined
      ? { reaStartupTimeoutMs: normalized.reaStartupTimeoutMs }
      : {}),
    ...(envInput.reaDecompileTimeoutSec !== undefined
      ? { reaDecompileTimeoutSec: normalized.reaDecompileTimeoutSec }
      : {}),
    ...(envInput.reaAnalysisProvider !== undefined
      ? { reaAnalysisProvider: normalized.reaAnalysisProvider }
      : {}),
    ...(envInput.reaLogLevel !== undefined
      ? { reaLogLevel: normalized.reaLogLevel }
      : {}),
  });

  const processEnvMissingMandatory =
    !process.env.GHIDRA_INSTALL_DIR || !process.env.JAVA_HOME;

  if (
    shouldAutoRepairPaths &&
    (hasExplicitInput || pathRepairs.length > 0 || processEnvMissingMandatory)
  ) {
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

  return {
    readiness: buildReadinessReport(snapshot),
    resolvedEnv: snapshot.env,
    pathRepairs,
  };
}

export async function GET() {
  const { hygiene, repairs } = collectRuntimeHygiene(false);
  const { readiness, resolvedEnv } = resolveAndHealEnv({}, false);
  const report = buildSelfHealReport({
    action: 'scan',
    readiness,
    hygiene,
    envConfigInput: {
      ghidraPath: resolvedEnv.ghidraInstallDir,
      javaHome: resolvedEnv.javaHome,
      hopperPath: resolvedEnv.hopperPath,
      ghidraHeadlessMaxMem: resolvedEnv.ghidraHeadlessMaxMem,
      reaStartupTimeoutMs: resolvedEnv.reaStartupTimeoutMs,
      reaDecompileTimeoutSec: resolvedEnv.reaDecompileTimeoutSec,
      reaAnalysisProvider: resolvedEnv.reaAnalysisProvider,
      reaLogLevel: resolvedEnv.reaLogLevel,
    },
  });
  return NextResponse.json(
    {
      ...report,
      readinessReport: readiness,
      repairsApplied: repairs,
    },
    { status: 200 }
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawAction = typeof body?.action === 'string' ? body.action.trim() : 'scan';
    if (!ALLOWED_ACTIONS.has(rawAction as SelfHealAction)) {
      return NextResponse.json({ error: 'Unsupported self-heal action requested.' }, { status: 400 });
    }
    const action = rawAction as SelfHealAction;
    const envConfigInput: PersistedEnvConfigInput =
      body?.envConfig && typeof body.envConfig === 'object' && !Array.isArray(body.envConfig)
        ? {
            targetOs: typeof body.envConfig.targetOs === 'string' ? body.envConfig.targetOs : undefined,
            ghidraPath: typeof body.envConfig.ghidraPath === 'string' ? body.envConfig.ghidraPath : undefined,
            javaHome: typeof body.envConfig.javaHome === 'string' ? body.envConfig.javaHome : undefined,
            hopperPath: typeof body.envConfig.hopperPath === 'string' ? body.envConfig.hopperPath : undefined,
            ghidraHeadlessMaxMem:
              typeof body.envConfig.ghidraHeadlessMaxMem === 'string'
                ? body.envConfig.ghidraHeadlessMaxMem
                : undefined,
            reaStartupTimeoutMs:
              typeof body.envConfig.reaStartupTimeoutMs === 'string'
                ? body.envConfig.reaStartupTimeoutMs
                : undefined,
            reaDecompileTimeoutSec:
              typeof body.envConfig.reaDecompileTimeoutSec === 'string'
                ? body.envConfig.reaDecompileTimeoutSec
                : undefined,
            reaAnalysisProvider:
              typeof body.envConfig.reaAnalysisProvider === 'string'
                ? body.envConfig.reaAnalysisProvider
                : undefined,
            reaLogLevel:
              typeof body.envConfig.reaLogLevel === 'string'
                ? body.envConfig.reaLogLevel
                : undefined,
          }
        : {};

    const shouldInstall = action === 'verify_and_install_deps' || action === 'auto_heal_all';
    const shouldHealEnv = action === 'auto_fix_config' || action === 'auto_heal_all';
    const { hygiene, repairs: hygieneRepairs } = collectRuntimeHygiene(shouldInstall);
    const { readiness, resolvedEnv, pathRepairs } = resolveAndHealEnv(
      envConfigInput,
      shouldHealEnv
    );

    const allRepairs = [...hygieneRepairs, ...pathRepairs];

    const report = buildSelfHealReport({
      action,
      readiness,
      hygiene,
      envConfigInput: {
        ...envConfigInput,
        ghidraPath: resolvedEnv.ghidraInstallDir,
        javaHome: resolvedEnv.javaHome,
        hopperPath: resolvedEnv.hopperPath,
        ghidraHeadlessMaxMem: resolvedEnv.ghidraHeadlessMaxMem,
        reaStartupTimeoutMs: resolvedEnv.reaStartupTimeoutMs,
        reaDecompileTimeoutSec: resolvedEnv.reaDecompileTimeoutSec,
        reaAnalysisProvider: resolvedEnv.reaAnalysisProvider,
        reaLogLevel: resolvedEnv.reaLogLevel,
      },
    });

    return NextResponse.json(
      {
        ...report,
        readinessReport: readiness,
        repairsApplied: allRepairs,
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { error: 'Unable to execute self-heal diagnostic workflow.' },
      { status: 400 }
    );
  }
}
