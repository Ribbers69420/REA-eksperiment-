import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { NextRequest, NextResponse } from 'next/server';
import {
  buildReadinessReport,
  mapLinuxDistroId,
  mapNodePlatformToHostOsId,
} from '@/lib/readiness-engine';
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

function safeVersion(bin: string, args: string[]): string | null {
  try {
    const out = execFileSync(bin, args, {
      timeout: 2500,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });
    return out.trim().split('\n')[0]?.trim() || null;
  } catch {
    return null;
  }
}

function inspectWorkspaceDependencies(): {
  items: DependencyHealthItem[];
  packageManager: 'bun' | 'npm' | 'unknown';
} {
  const root = path.resolve(process.cwd());
  const rootPrefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  const pkgRaw = readWorkspaceFileSafe('package.json');
  const hasBun = fs.existsSync(path.resolve(root, 'bun.lock')) || fs.existsSync(path.resolve(root, 'bun.lockb'));
  const hasNpm = fs.existsSync(path.resolve(root, 'package-lock.json'));
  const packageManager: 'bun' | 'npm' | 'unknown' = hasBun
    ? 'bun'
    : hasNpm
    ? 'npm'
    : safeVersion('bun', ['--version'])
    ? 'bun'
    : safeVersion(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--version'])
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
        // Strict package name validation before path resolution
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

function collectRuntimeHygiene(shouldInstallMissing: boolean): RuntimeHygieneSnapshot {
  const nextConfigSrc = readWorkspaceFileSafe('next.config.ts');
  const sceneSrc = readWorkspaceFileSafe(path.join('lib', 'readiness-3d-scene.ts'));

  const hasAllowedDevOrigins = /allowedDevOrigins\s*:/.test(nextConfigSrc);
  const usesDeprecatedPcfSoftShadow = /PCFSoftShadowMap/.test(sceneSrc);

  let depCheck = inspectWorkspaceDependencies();
  let installAttempted = false;
  let installSucceeded: boolean | null = null;
  let installOutput: string | null = null;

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
        installOutput = `[DEPS] Executed "${bin} ${args.join(' ')}" cleanly.\n${out.trim().slice(0, 600)}`;
        depCheck = inspectWorkspaceDependencies();
      } catch (err) {
        installSucceeded = false;
        installOutput = `[DEPS] Automatic dependency install encountered an error: ${
          err instanceof Error ? err.message.slice(0, 300) : 'Unknown error'
        }`;
      }
    } else {
      installOutput = `[DEPS] Verified all ${depCheck.items.length} declared packages in node_modules via ${depCheck.packageManager} — no missing packages to install.`;
    }
  }

  return {
    hasAllowedDevOrigins,
    usesDeprecatedPcfSoftShadow,
    packageDependencies: depCheck.items,
    packageManager: depCheck.packageManager,
    installAttempted,
    installSucceeded,
    installOutput,
  };
}

function buildQuickReadiness(envInput: PersistedEnvConfigInput) {
  const { normalized } = autoCorrectEnvConfig(envInput);
  const hostOsId = mapNodePlatformToHostOsId(process.platform, process.arch);

  let rawDistro: string | undefined;
  if (process.platform === 'linux') {
    try {
      if (fs.existsSync('/etc/os-release')) {
        const text = fs.readFileSync('/etc/os-release', 'utf8');
        rawDistro = text.match(/^ID=(.+)$/m)?.[1]?.replace(/"/g, '').trim().toLowerCase();
      }
    } catch {
      rawDistro = undefined;
    }
  }

  const ghidraDir = normalized.ghidraPath || (process.env.GHIDRA_INSTALL_DIR || '').trim();
  const javaHome = normalized.javaHome || (process.env.JAVA_HOME || '').trim();
  const hopperPath = normalized.hopperPath || (process.env.HOPPER_PATH || '').trim();

  const ghidraDirExists = Boolean(ghidraDir) && fs.existsSync(path.resolve(ghidraDir));
  const javaBin = javaHome
    ? path.resolve(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
    : '';
  const javacBin = javaHome
    ? path.resolve(javaHome, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac')
    : '';
  const javaBinExists = javaBin ? fs.existsSync(javaBin) : Boolean(safeVersion('java', ['-version']));
  const javacBinExists = javacBin ? fs.existsSync(javacBin) : Boolean(safeVersion('javac', ['-version']));
  const hopperExists = Boolean(hopperPath) && fs.existsSync(path.resolve(hopperPath));
  const procpsPath =
    process.platform === 'linux'
      ? ['/bin/ps', '/usr/bin/ps'].find((p) => fs.existsSync(p)) || null
      : null;

  return buildReadinessReport({
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    hostOsId,
    linuxDistroId: mapLinuxDistroId(rawDistro),
    nodeVersion: process.version.replace(/^v/, ''),
    npmVersion: safeVersion(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--version']),
    bunVersion: safeVersion('bun', ['--version']),
    env: {
      geminiApiKeyPresent: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0
      ),
      ghidraInstallDir: ghidraDir,
      javaHome,
      ghidraHeadlessMaxMem: normalized.ghidraHeadlessMaxMem,
      reaStartupTimeoutMs: normalized.reaStartupTimeoutMs,
      reaDecompileTimeoutSec: normalized.reaDecompileTimeoutSec,
      reaAnalysisProvider: normalized.reaAnalysisProvider,
      hopperPath,
    },
    paths: {
      ghidraDirExists,
      ghidraVersion: null,
      ghidraHeadlessExists: false,
      ghidraDecompilerExists: false,
      javaBinExists,
      javacBinExists,
      javaVersion: javaBinExists ? 'Detected' : null,
      hopperExists,
      hopperDetectedPath: hopperExists ? path.resolve(hopperPath) : null,
      procpsPath,
    },
  });
}

export async function GET() {
  const hygiene = collectRuntimeHygiene(false);
  const readiness = buildQuickReadiness({});
  const report = buildSelfHealReport({
    action: 'scan',
    readiness,
    hygiene,
    envConfigInput: {},
  });
  return NextResponse.json(report, { status: 200 });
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
          }
        : {};

    const shouldInstall = action === 'verify_and_install_deps' || action === 'auto_heal_all';
    const hygiene = collectRuntimeHygiene(shouldInstall);
    const readiness = buildQuickReadiness(envConfigInput);

    const report = buildSelfHealReport({
      action,
      readiness,
      hygiene,
      envConfigInput,
    });
    return NextResponse.json(report, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Unable to execute self-heal diagnostic workflow.' },
      { status: 400 }
    );
  }
}
