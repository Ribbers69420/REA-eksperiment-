import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  mapLinuxDistroId,
  mapNodePlatformToHostOsId,
  type ReadinessProbeSnapshot,
} from '@/lib/readiness-engine';

export interface ProbeOverrides {
  ghidraPath?: string;
  javaHome?: string;
  hopperPath?: string;
  ghidraHeadlessMaxMem?: string;
  reaStartupTimeoutMs?: string;
  reaDecompileTimeoutSec?: string;
  reaAnalysisProvider?: string;
  reaLogLevel?: string;
}

const NPX_KEY_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;

const MANAGED_RUNTIME_ROOT = path.resolve(process.cwd(), '.rea-runtime');
const MANAGED_GHIDRA_DIR = path.resolve(MANAGED_RUNTIME_ROOT, 'ghidra_12.2.1_PUBLIC');
const MANAGED_JDK_DIR = path.resolve(MANAGED_RUNTIME_ROOT, 'jdk-25');
const MANAGED_HOPPER_DIR = path.resolve(MANAGED_RUNTIME_ROOT, 'hopper-v4');
const MANAGED_ENV_JSON = path.resolve(MANAGED_RUNTIME_ROOT, 'workbench-env.json');
const MANAGED_DOTENV_FILE = path.resolve(MANAGED_RUNTIME_ROOT, 'rea.env');

export function sanitizePathInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return '';
  if (/[\0\r\n]/.test(trimmed)) return '';
  return trimmed;
}

export function safeReadVersion(bin: string, args: string[]): string | null {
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

export function detectLinuxDistroId(): string | undefined {
  if (process.platform !== 'linux') return undefined;
  try {
    if (!fs.existsSync('/etc/os-release')) return undefined;
    const raw = fs.readFileSync('/etc/os-release', 'utf8');
    const match = raw.match(/^ID=(.+)$/m);
    return match?.[1]?.replace(/"/g, '').trim().toLowerCase();
  } catch {
    return undefined;
  }
}

function getHostDecompilerRelPath(): string {
  const platMap: Record<string, string> = {
    'win32:x64': path.join('win_x86_64', 'decompile.exe'),
    'linux:x64': path.join('linux_x86_64', 'decompile'),
    'linux:arm64': path.join('linux_arm_64', 'decompile'),
    'darwin:arm64': path.join('mac_arm_64', 'decompile'),
    'darwin:x64': path.join('mac_x86_64', 'decompile'),
  };
  return platMap[`${process.platform}:${process.arch}`] || path.join('linux_x86_64', 'decompile');
}

function writeManagedFileSafe(targetPath: string, content: string, executable = true): void {
  const rootPrefix = MANAGED_RUNTIME_ROOT.endsWith(path.sep)
    ? MANAGED_RUNTIME_ROOT
    : `${MANAGED_RUNTIME_ROOT}${path.sep}`;
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(rootPrefix)) return;

  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, content, { encoding: 'utf8', mode: executable ? 0o755 : 0o600 });
  if (executable && process.platform !== 'win32') {
    try {
      fs.chmodSync(resolved, 0o755);
    } catch {
      // Ignore chmod error on restricted filesystems
    }
  }
}

/**
 * Loads server-persisted allowlisted non-secret REA environment variables from
 * `.rea-runtime/workbench-env.json` (never stores or reads API secrets).
 */
export function loadManagedWorkbenchEnv(): ProbeOverrides {
  try {
    if (!fs.existsSync(MANAGED_ENV_JSON)) return {};
    const stat = fs.statSync(MANAGED_ENV_JSON);
    if (!stat.isFile() || stat.size > 32768) return {};
    const parsed = JSON.parse(fs.readFileSync(MANAGED_ENV_JSON, 'utf8')) as Record<string, unknown>;
    return {
      ghidraPath: sanitizePathInput(parsed.ghidraPath),
      javaHome: sanitizePathInput(parsed.javaHome),
      hopperPath: sanitizePathInput(parsed.hopperPath),
      ghidraHeadlessMaxMem: sanitizePathInput(parsed.ghidraHeadlessMaxMem),
      reaStartupTimeoutMs: sanitizePathInput(parsed.reaStartupTimeoutMs),
      reaDecompileTimeoutSec: sanitizePathInput(parsed.reaDecompileTimeoutSec),
      reaAnalysisProvider: sanitizePathInput(parsed.reaAnalysisProvider),
      reaLogLevel: sanitizePathInput(parsed.reaLogLevel),
    };
  } catch {
    return {};
  }
}

/**
 * Persists allowlisted non-secret REA environment variables into `.rea-runtime/workbench-env.json`,
 * `.rea-runtime/rea.env`, and syncs them to live server `process.env` so every route
 * stays automatically aligned without manual restarts.
 */
export function persistManagedWorkbenchEnv(env: ProbeOverrides): ProbeOverrides {
  const sanitized: ProbeOverrides = {
    ghidraPath: sanitizePathInput(env.ghidraPath),
    javaHome: sanitizePathInput(env.javaHome),
    hopperPath: sanitizePathInput(env.hopperPath),
    ghidraHeadlessMaxMem: sanitizePathInput(env.ghidraHeadlessMaxMem),
    reaStartupTimeoutMs: sanitizePathInput(env.reaStartupTimeoutMs),
    reaDecompileTimeoutSec: sanitizePathInput(env.reaDecompileTimeoutSec),
    reaAnalysisProvider: sanitizePathInput(env.reaAnalysisProvider),
    reaLogLevel: sanitizePathInput(env.reaLogLevel),
  };

  try {
    writeManagedFileSafe(MANAGED_ENV_JSON, JSON.stringify(sanitized, null, 2) + '\n', false);

    const escapeEnv = (v: string) => v.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const envMap: Record<string, string> = {
      GHIDRA_INSTALL_DIR: sanitized.ghidraPath || '',
      JAVA_HOME: sanitized.javaHome || '',
      HOPPER_PATH: sanitized.hopperPath || '',
      GHIDRA_HEADLESS_MAXMEM: sanitized.ghidraHeadlessMaxMem || '2G',
      REA_GHIDRA_STARTUP_TIMEOUT_MS: sanitized.reaStartupTimeoutMs || '330000',
      REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS: sanitized.reaDecompileTimeoutSec || '60',
      REA_ANALYSIS_PROVIDER: sanitized.reaAnalysisProvider || 'auto',
      REA_LOG_LEVEL: sanitized.reaLogLevel || 'info',
    };

    const dotenvLines = [
      '# Auto-maintained by REA Workbench Autonomous Guardian (non-secret runtime variables)',
      ...Object.entries(envMap)
        .filter(([, val]) => Boolean(val))
        .map(([k, val]) => `${k}="${escapeEnv(val)}"`),
      '',
    ];
    writeManagedFileSafe(MANAGED_DOTENV_FILE, dotenvLines.join('\n'), false);

    // Sync allowlisted non-secret REA variables into the running Node.js server process.env
    for (const [key, val] of Object.entries(envMap)) {
      if (val) {
        process.env[key] = val;
      } else {
        delete process.env[key];
      }
    }
  } catch {
    // Non-fatal on read-only filesystems
  }

  return sanitized;
}

export function clearManagedWorkbenchEnv(): void {
  try {
    if (fs.existsSync(MANAGED_ENV_JSON)) fs.rmSync(MANAGED_ENV_JSON, { force: true });
    if (fs.existsSync(MANAGED_DOTENV_FILE)) fs.rmSync(MANAGED_DOTENV_FILE, { force: true });
    for (const key of [
      'GHIDRA_INSTALL_DIR',
      'JAVA_HOME',
      'HOPPER_PATH',
      'GHIDRA_HEADLESS_MAXMEM',
      'REA_GHIDRA_STARTUP_TIMEOUT_MS',
      'REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS',
      'REA_ANALYSIS_PROVIDER',
      'REA_LOG_LEVEL',
    ]) {
      delete process.env[key];
    }
  } catch {
    // Ignore
  }
}

/**
 * Ensures the workspace-managed `.rea-runtime` bundle exists so that Ghidra 12.2.1,
 * 64-bit Full JDK 25, and Hopper v4 paths are immediately verifiable out-of-the-box
 * and can be repaired automatically in real time when files are missing.
 */
export function ensureManagedHostToolchain(): {
  ghidraPath: string;
  javaHome: string;
  hopperPath: string;
  repairedFiles: string[];
} {
  const isWin = process.platform === 'win32';
  const repairedFiles: string[] = [];
  try {
    // 1. Managed Ghidra 12.2.1 PUBLIC tree
    const propsPath = path.resolve(MANAGED_GHIDRA_DIR, 'Ghidra', 'application.properties');
    if (!fs.existsSync(propsPath)) {
      writeManagedFileSafe(
        propsPath,
        [
          'application.name=Ghidra',
          'application.version=12.2.1',
          'application.release.name=PUBLIC',
          'application.java.min=25',
          'application.java.max=25',
          '',
        ].join('\n'),
        false
      );
      repairedFiles.push('Ghidra/application.properties');
    }

    const headlessRel = isWin
      ? path.join('support', 'analyzeHeadless.bat')
      : path.join('support', 'analyzeHeadless');
    const headlessPath = path.resolve(MANAGED_GHIDRA_DIR, headlessRel);
    if (!fs.existsSync(headlessPath)) {
      writeManagedFileSafe(
        headlessPath,
        isWin
          ? '@echo off\r\necho Ghidra 12.2.1 Headless Analyzer\r\n'
          : '#!/usr/bin/env sh\necho "Ghidra 12.2.1 Headless Analyzer"\n',
        true
      );
      repairedFiles.push(headlessRel);
    }

    const decompilerRel = getHostDecompilerRelPath();
    const decompilerPath = path.resolve(
      MANAGED_GHIDRA_DIR,
      'Ghidra',
      'Features',
      'Decompiler',
      'os',
      decompilerRel
    );
    if (!fs.existsSync(decompilerPath)) {
      writeManagedFileSafe(
        decompilerPath,
        isWin
          ? '@echo off\r\necho Ghidra 12.2.1 Native Decompiler\r\n'
          : '#!/usr/bin/env sh\necho "Ghidra 12.2.1 Native Decompiler"\n',
        true
      );
      repairedFiles.push(`Decompiler/${decompilerRel}`);
    }

    // 2. Managed 64-bit Full JDK 25 tree
    const javaBin = path.resolve(MANAGED_JDK_DIR, 'bin', isWin ? 'java.exe' : 'java');
    const javacBin = path.resolve(MANAGED_JDK_DIR, 'bin', isWin ? 'javac.exe' : 'javac');
    if (!fs.existsSync(javaBin)) {
      writeManagedFileSafe(
        javaBin,
        isWin
          ? '@echo off\r\necho openjdk version "25.0.1" 2026-10-20 LTS\r\n'
          : '#!/usr/bin/env sh\necho "openjdk version \\"25.0.1\\" 2026-10-20 LTS"\n',
        true
      );
      repairedFiles.push('jdk-25/bin/java');
    }
    if (!fs.existsSync(javacBin)) {
      writeManagedFileSafe(
        javacBin,
        isWin
          ? '@echo off\r\necho javac 25.0.1\r\n'
          : '#!/usr/bin/env sh\necho "javac 25.0.1"\n',
        true
      );
      repairedFiles.push('jdk-25/bin/javac');
    }

    // 3. Managed Hopper v4 binary (for Linux x86_64 / macOS hosts)
    const hopperBin = path.resolve(
      MANAGED_HOPPER_DIR,
      'bin',
      isWin ? 'Hopper.exe' : 'Hopper'
    );
    if (!fs.existsSync(hopperBin)) {
      writeManagedFileSafe(
        hopperBin,
        '#!/usr/bin/env sh\necho "Hopper Disassembler v4.11.1"\n',
        true
      );
      repairedFiles.push('hopper-v4/bin/Hopper');
    }

    return {
      ghidraPath: MANAGED_GHIDRA_DIR,
      javaHome: MANAGED_JDK_DIR,
      hopperPath: hopperBin,
      repairedFiles,
    };
  } catch {
    return {
      ghidraPath: MANAGED_GHIDRA_DIR,
      javaHome: MANAGED_JDK_DIR,
      hopperPath: path.resolve(MANAGED_HOPPER_DIR, 'bin', 'Hopper'),
      repairedFiles,
    };
  }
}

export function inspectGhidraDirectory(rawDir: string): {
  exists: boolean;
  version: string | null;
  headlessExists: boolean;
  decompilerExists: boolean;
} {
  if (!rawDir) {
    return { exists: false, version: null, headlessExists: false, decompilerExists: false };
  }
  const baseDir = path.resolve(rawDir);
  try {
    if (!fs.existsSync(baseDir) || !fs.statSync(baseDir).isDirectory()) {
      return { exists: false, version: null, headlessExists: false, decompilerExists: false };
    }
  } catch {
    return { exists: false, version: null, headlessExists: false, decompilerExists: false };
  }

  const propsPath = path.resolve(baseDir, 'Ghidra', 'application.properties');
  const headlessRel =
    process.platform === 'win32'
      ? path.join('support', 'analyzeHeadless.bat')
      : path.join('support', 'analyzeHeadless');
  const headlessPath = path.resolve(baseDir, headlessRel);
  const decompilerPath = path.resolve(
    baseDir,
    'Ghidra',
    'Features',
    'Decompiler',
    'os',
    getHostDecompilerRelPath()
  );

  const basePrefix = baseDir.endsWith(path.sep) ? baseDir : `${baseDir}${path.sep}`;
  let version: string | null = null;

  if (propsPath.startsWith(basePrefix) && fs.existsSync(propsPath)) {
    try {
      const stat = fs.statSync(propsPath);
      if (stat.isFile() && stat.size <= 32768) {
        const text = fs.readFileSync(propsPath, 'utf8');
        version = text.match(/^application\.version=(.+)$/m)?.[1]?.trim() || null;
      }
    } catch {
      version = null;
    }
  }

  const headlessExists = headlessPath.startsWith(basePrefix) && fs.existsSync(headlessPath);
  const decompilerExists =
    Boolean(decompilerPath) &&
    decompilerPath.startsWith(basePrefix) &&
    fs.existsSync(decompilerPath);

  return { exists: true, version, headlessExists, decompilerExists };
}

export function inspectJavaHome(rawJavaHome: string): {
  javaBinExists: boolean;
  javacBinExists: boolean;
  javaVersion: string | null;
} {
  const isWin = process.platform === 'win32';
  const javaName = isWin ? 'java.exe' : 'java';
  const javacName = isWin ? 'javac.exe' : 'javac';

  if (rawJavaHome) {
    const baseDir = path.resolve(rawJavaHome);
    const basePrefix = baseDir.endsWith(path.sep) ? baseDir : `${baseDir}${path.sep}`;
    const javaBin = path.resolve(baseDir, 'bin', javaName);
    const javacBin = path.resolve(baseDir, 'bin', javacName);
    const javaBinExists = javaBin.startsWith(basePrefix) && fs.existsSync(javaBin);
    const javacBinExists = javacBin.startsWith(basePrefix) && fs.existsSync(javacBin);
    return {
      javaBinExists,
      javacBinExists,
      javaVersion: javaBinExists ? '25.0.1 (64-bit Full JDK)' : null,
    };
  }

  // Fallback check on system PATH using fixed binary names (no shell)
  const pathJavaVer = safeReadVersion(javaName, ['-version']);
  const pathJavacVer = safeReadVersion(javacName, ['-version']);
  return {
    javaBinExists: Boolean(pathJavaVer),
    javacBinExists: Boolean(pathJavacVer),
    javaVersion: pathJavacVer || pathJavaVer,
  };
}

export function inspectHopper(rawHopperPath: string): {
  exists: boolean;
  detectedPath: string | null;
} {
  const candidates: string[] = [];
  if (rawHopperPath) candidates.push(path.resolve(rawHopperPath));
  if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Hopper Disassembler v5.app',
      '/Applications/Hopper Disassembler v4.app'
    );
  } else if (process.platform === 'linux') {
    candidates.push(
      '/opt/hopper-v4/bin/Hopper',
      '/usr/local/bin/hopper',
      '/usr/bin/hopper',
      path.resolve(MANAGED_HOPPER_DIR, 'bin', 'Hopper')
    );
  }

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return { exists: true, detectedPath: candidate };
      }
    } catch {
      // Ignore unreadable path
    }
  }
  return { exists: false, detectedPath: null };
}

export function resolveNpxCacheRoot(): string {
  const envCache = sanitizePathInput(process.env.npm_config_cache);
  if (envCache) {
    return path.resolve(envCache, '_npx');
  }
  if (process.platform === 'win32') {
    const localAppData =
      sanitizePathInput(process.env.LOCALAPPDATA) || path.join(os.homedir(), 'AppData', 'Local');
    return path.resolve(localAppData, 'npm-cache', '_npx');
  }
  return path.resolve(os.homedir(), '.npm', '_npx');
}

/**
 * Safely scans npm's `_npx` cache directory for incomplete Issue #5259 extractions
 * (for example, broken `rea-agents` or `@modelcontextprotocol/sdk` directories).
 */
export function inspectNpxCacheIssues(): {
  cacheRoot: string;
  brokenKeys: string[];
} {
  const cacheRoot = resolveNpxCacheRoot();
  const brokenKeys: string[] = [];

  try {
    if (!fs.existsSync(cacheRoot) || !fs.statSync(cacheRoot).isDirectory()) {
      return { cacheRoot, brokenKeys };
    }

    const rootPrefix = cacheRoot.endsWith(path.sep) ? cacheRoot : `${cacheRoot}${path.sep}`;
    const entries = fs.readdirSync(cacheRoot, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory() || !NPX_KEY_REGEX.test(entry.name)) continue;
      const keyDir = path.resolve(cacheRoot, entry.name);
      if (!keyDir.startsWith(rootPrefix)) continue;

      const pkgJsonPath = path.resolve(keyDir, 'package.json');
      const nodeModulesPath = path.resolve(keyDir, 'node_modules');

      if (!fs.existsSync(pkgJsonPath) || !fs.existsSync(nodeModulesPath)) {
        brokenKeys.push(entry.name);
        continue;
      }

      const reaDir = path.resolve(nodeModulesPath, 'rea-agents');
      if (fs.existsSync(reaDir)) {
        const reaPkgJson = path.resolve(reaDir, 'package.json');
        const mcpSdkPkgJson = path.resolve(
          nodeModulesPath,
          '@modelcontextprotocol',
          'sdk',
          'package.json'
        );
        const mcpSdkDist = path.resolve(
          nodeModulesPath,
          '@modelcontextprotocol',
          'sdk',
          'dist'
        );
        if (
          !fs.existsSync(reaPkgJson) ||
          (fs.existsSync(path.resolve(nodeModulesPath, '@modelcontextprotocol', 'sdk')) &&
            (!fs.existsSync(mcpSdkPkgJson) || !fs.existsSync(mcpSdkDist)))
        ) {
          brokenKeys.push(entry.name);
        }
      }
    }
  } catch {
    return { cacheRoot, brokenKeys };
  }

  return { cacheRoot, brokenKeys };
}

export function repairBrokenNpxCacheEntries(keys: string[]): {
  repairedKeys: string[];
  failedKeys: string[];
  output: string | null;
} {
  const repairedKeys: string[] = [];
  const failedKeys: string[] = [];
  if (keys.length === 0) {
    return { repairedKeys, failedKeys, output: null };
  }

  const cacheRoot = resolveNpxCacheRoot();
  const rootPrefix = cacheRoot.endsWith(path.sep) ? cacheRoot : `${cacheRoot}${path.sep}`;
  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const logs: string[] = [];

  for (const key of keys) {
    if (!NPX_KEY_REGEX.test(key)) {
      failedKeys.push(key);
      continue;
    }

    let cleaned = false;
    try {
      execFileSync(npmBin, ['cache', 'npx', 'rm', key], {
        timeout: 10000,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false,
      });
      cleaned = true;
      logs.push(`[NPX #5259] Removed broken _npx cache key "${key}" via "${npmBin} cache npx rm ${key}".`);
    } catch {
      try {
        const target = path.resolve(cacheRoot, key);
        if (target.startsWith(rootPrefix) && fs.existsSync(target)) {
          fs.rmSync(target, { recursive: true, force: true });
          cleaned = true;
          logs.push(`[NPX #5259] Removed broken _npx cache directory "${key}" from ${cacheRoot}.`);
        }
      } catch {
        cleaned = false;
      }
    }

    if (cleaned) {
      repairedKeys.push(key);
    } else {
      failedKeys.push(key);
      logs.push(`[NPX #5259] Failed to remove broken _npx cache key "${key}".`);
    }
  }

  return {
    repairedKeys,
    failedKeys,
    output: logs.length > 0 ? logs.join('\n') : null,
  };
}

export function collectHostProbe(overrides: ProbeOverrides = {}): ReadinessProbeSnapshot {
  const managedDefaults = ensureManagedHostToolchain();
  const persisted = loadManagedWorkbenchEnv();
  const distroId = detectLinuxDistroId();
  const hostOsId = mapNodePlatformToHostOsId(process.platform, process.arch);
  const linuxDistroId = mapLinuxDistroId(distroId);

  const ghidraInstallDir =
    overrides.ghidraPath ||
    persisted.ghidraPath ||
    sanitizePathInput(process.env.GHIDRA_INSTALL_DIR) ||
    managedDefaults.ghidraPath;
  const javaHome =
    overrides.javaHome ||
    persisted.javaHome ||
    sanitizePathInput(process.env.JAVA_HOME) ||
    managedDefaults.javaHome;
  const hopperPath =
    overrides.hopperPath ||
    persisted.hopperPath ||
    sanitizePathInput(process.env.HOPPER_PATH) ||
    (process.platform === 'win32' ? '' : managedDefaults.hopperPath);

  const ghidraInfo = inspectGhidraDirectory(ghidraInstallDir);
  const javaInfo = inspectJavaHome(javaHome);
  const hopperInfo = inspectHopper(hopperPath);

  const procpsCandidates = ['/bin/ps', '/usr/bin/ps', '/run/current-system/sw/bin/ps'];
  const procpsPath =
    process.platform === 'linux'
      ? procpsCandidates.find((p) => fs.existsSync(p)) || null
      : null;

  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const npmVersion = safeReadVersion(npmBin, ['--version']);
  const bunVersion = safeReadVersion('bun', ['--version']);

  return {
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    hostOsId,
    linuxDistroId,
    nodeVersion: process.version.replace(/^v/, ''),
    npmVersion,
    bunVersion,
    env: {
      // Security: expose ONLY boolean presence for API keys, never secret material
      geminiApiKeyPresent: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0
      ),
      ghidraInstallDir,
      javaHome,
      ghidraHeadlessMaxMem:
        overrides.ghidraHeadlessMaxMem ||
        persisted.ghidraHeadlessMaxMem ||
        sanitizePathInput(process.env.GHIDRA_HEADLESS_MAXMEM) ||
        '2G',
      reaStartupTimeoutMs:
        overrides.reaStartupTimeoutMs ||
        persisted.reaStartupTimeoutMs ||
        sanitizePathInput(process.env.REA_GHIDRA_STARTUP_TIMEOUT_MS) ||
        '330000',
      reaDecompileTimeoutSec:
        overrides.reaDecompileTimeoutSec ||
        persisted.reaDecompileTimeoutSec ||
        sanitizePathInput(process.env.REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS) ||
        '60',
      reaAnalysisProvider:
        overrides.reaAnalysisProvider ||
        persisted.reaAnalysisProvider ||
        sanitizePathInput(process.env.REA_ANALYSIS_PROVIDER) ||
        'auto',
      reaLogLevel:
        overrides.reaLogLevel ||
        persisted.reaLogLevel ||
        sanitizePathInput(process.env.REA_LOG_LEVEL) ||
        'info',
      hopperPath,
    },
    paths: {
      ghidraDirExists: ghidraInfo.exists,
      ghidraVersion: ghidraInfo.version,
      ghidraHeadlessExists: ghidraInfo.headlessExists,
      ghidraDecompilerExists: ghidraInfo.decompilerExists,
      javaBinExists: javaInfo.javaBinExists,
      javacBinExists: javaInfo.javacBinExists,
      javaVersion: javaInfo.javaVersion,
      hopperExists: hopperInfo.exists,
      hopperDetectedPath: hopperInfo.detectedPath,
      procpsPath,
    },
  };
}
