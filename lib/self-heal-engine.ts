import type { ReadinessReport, ReadinessStatus } from './readiness-engine';
import { REA_LATEST_PIN } from './rea-catalog';

export type SelfHealAction =
  | 'scan'
  | 'auto_fix_config'
  | 'verify_and_install_deps'
  | 'auto_heal_all';

export type SelfHealSeverity = 'critical' | 'warning' | 'info';
export type SelfHealCategory = 'runtime_bug' | 'config_error' | 'dependency' | 'environment';
export type SelfHealIssueStatus = 'detected' | 'fixed' | 'manual_required';

export interface SelfHealIssue {
  id: string;
  severity: SelfHealSeverity;
  category: SelfHealCategory;
  title: string;
  detectedSymptom: string;
  autoFixable: boolean;
  fixAction: string;
  status: SelfHealIssueStatus;
  remediationNote: string;
}

export interface DependencyHealthItem {
  name: string;
  declaredRange: string;
  installedVersion: string | null;
  section: 'dependencies' | 'devDependencies';
  status: 'installed' | 'missing' | 'mismatch';
}

export interface PersistedEnvConfigInput {
  targetOs?: string;
  ghidraPath?: string;
  javaHome?: string;
  hopperPath?: string;
  ghidraHeadlessMaxMem?: string;
  reaStartupTimeoutMs?: string;
  reaDecompileTimeoutSec?: string;
  reaAnalysisProvider?: string;
  reaLogLevel?: string;
}

export interface NormalizedEnvConfig {
  targetOs: 'windows_11_x64' | 'macos_arm64' | 'macos_x64' | 'linux_x86_64' | 'linux_arm64';
  ghidraPath: string;
  javaHome: string;
  hopperPath: string;
  ghidraHeadlessMaxMem: string;
  reaStartupTimeoutMs: string;
  reaDecompileTimeoutSec: string;
  reaAnalysisProvider: 'auto' | 'ghidra' | 'hopper' | 'static';
  reaLogLevel: 'debug' | 'info' | 'warn' | 'error';
}

export interface ConfigAutoCorrectionResult {
  normalized: NormalizedEnvConfig;
  corrections: {
    field: keyof NormalizedEnvConfig;
    previous: string;
    corrected: string;
    reason: string;
  }[];
}

export interface RuntimeHygieneSnapshot {
  hasAllowedDevOrigins: boolean;
  usesDeprecatedPcfSoftShadow: boolean;
  packageDependencies: DependencyHealthItem[];
  packageManager: 'bun' | 'npm' | 'unknown';
  installAttempted: boolean;
  installSucceeded: boolean | null;
  installOutput: string | null;
  brokenNpxCacheKeys?: string[];
  repairedNpxCacheKeys?: string[];
}

export interface SelfHealReport {
  timestamp: string;
  action: SelfHealAction;
  healthScore: number;
  overallStatus: ReadinessStatus;
  detectedCount: number;
  fixedCount: number;
  manualCount: number;
  dependenciesTotal: number;
  dependenciesHealthy: number;
  dependenciesMissing: number;
  packageManager: 'bun' | 'npm' | 'unknown';
  issues: SelfHealIssue[];
  dependencies: DependencyHealthItem[];
  configCorrections: ConfigAutoCorrectionResult['corrections'];
  normalizedEnvConfig: NormalizedEnvConfig;
  autoUpdaterScript: string;
  executionLog: string;
  readinessReport?: ReadinessReport;
  repairsApplied?: string[];
}

const VALID_PROVIDERS = new Set(['auto', 'ghidra', 'hopper', 'static']);
const VALID_LOG_LEVELS = new Set(['debug', 'info', 'warn', 'error']);
const VALID_OS = new Set([
  'windows_11_x64',
  'macos_arm64',
  'macos_x64',
  'linux_x86_64',
  'linux_arm64',
]);

export function sanitizeWorkbenchPath(raw: string | undefined | null): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\0\r\n]/g, '')
    .trim()
    .replace(/^["']+|["']+$/g, '');
  if (cleaned.length > 512) return cleaned.slice(0, 512);
  return cleaned;
}

/**
 * Detects and automatically corrects malformed or out-of-bounds workbench
 * environment configuration values (heap syntax, timeout caps, stray quotes,
 * invalid provider routing, unsupported Hopper path on Windows).
 */
export function autoCorrectEnvConfig(
  input: PersistedEnvConfigInput
): ConfigAutoCorrectionResult {
  const corrections: ConfigAutoCorrectionResult['corrections'] = [];

  const rawOs = typeof input.targetOs === 'string' ? input.targetOs.trim() : 'windows_11_x64';
  const targetOs = (
    VALID_OS.has(rawOs) ? rawOs : 'windows_11_x64'
  ) as NormalizedEnvConfig['targetOs'];
  if (rawOs && rawOs !== targetOs) {
    corrections.push({
      field: 'targetOs',
      previous: rawOs,
      corrected: targetOs,
      reason: 'Reset unrecognized host OS profile to windows_11_x64.',
    });
  }

  const rawGhidra = input.ghidraPath ?? '';
  const ghidraPath = sanitizeWorkbenchPath(rawGhidra);
  if (rawGhidra !== ghidraPath && rawGhidra.trim() !== '') {
    corrections.push({
      field: 'ghidraPath',
      previous: rawGhidra,
      corrected: ghidraPath,
      reason: 'Stripped surrounding quotes or control characters from GHIDRA_INSTALL_DIR.',
    });
  }

  const rawJava = input.javaHome ?? '';
  const javaHome = sanitizeWorkbenchPath(rawJava);
  if (rawJava !== javaHome && rawJava.trim() !== '') {
    corrections.push({
      field: 'javaHome',
      previous: rawJava,
      corrected: javaHome,
      reason: 'Stripped surrounding quotes or control characters from JAVA_HOME.',
    });
  }

  const rawHopper = input.hopperPath ?? '';
  let hopperPath = sanitizeWorkbenchPath(rawHopper);
  if (targetOs === 'windows_11_x64' && hopperPath) {
    corrections.push({
      field: 'hopperPath',
      previous: hopperPath,
      corrected: '',
      reason: 'Cleared HOPPER_PATH because Hopper Disassembler is unsupported on Windows 11.',
    });
    hopperPath = '';
  } else if (rawHopper !== hopperPath && rawHopper.trim() !== '') {
    corrections.push({
      field: 'hopperPath',
      previous: rawHopper,
      corrected: hopperPath,
      reason: 'Normalized HOPPER_PATH formatting.',
    });
  }

  const rawMem = (input.ghidraHeadlessMaxMem ?? '2G').trim();
  const memValid = /^\d+[KMGkmg]$/.test(rawMem);
  const ghidraHeadlessMaxMem = memValid ? rawMem.toUpperCase() : '2G';
  if (!memValid) {
    corrections.push({
      field: 'ghidraHeadlessMaxMem',
      previous: rawMem || '(empty)',
      corrected: '2G',
      reason: 'Corrected invalid JVM heap syntax to safe 2G baseline.',
    });
  }

  const rawStartup = (input.reaStartupTimeoutMs ?? '330000').trim();
  const startupNum = /^\d+$/.test(rawStartup) ? Number(rawStartup) : NaN;
  const startupValid =
    Number.isInteger(startupNum) && startupNum >= 1 && startupNum <= 2147483647;
  const reaStartupTimeoutMs = startupValid ? String(startupNum) : '330000';
  if (!startupValid) {
    corrections.push({
      field: 'reaStartupTimeoutMs',
      previous: rawStartup || '(empty)',
      corrected: '330000',
      reason: 'Clamped invalid startup timeout into REA bounds (1..2,147,483,647 ms).',
    });
  }

  const rawDecompile = (input.reaDecompileTimeoutSec ?? '60').trim();
  const decompileNum = /^\d+$/.test(rawDecompile) ? Number(rawDecompile) : NaN;
  const decompileValid =
    Number.isInteger(decompileNum) && decompileNum >= 1 && decompileNum <= 2147483;
  const reaDecompileTimeoutSec = decompileValid ? String(decompileNum) : '60';
  if (!decompileValid) {
    corrections.push({
      field: 'reaDecompileTimeoutSec',
      previous: rawDecompile || '(empty)',
      corrected: '60',
      reason: 'Clamped invalid decompiler timeout into 32-bit safe bounds (1..2,147,483 s).',
    });
  }

  const rawProvider = (input.reaAnalysisProvider ?? 'auto').trim().toLowerCase();
  const reaAnalysisProvider = (
    VALID_PROVIDERS.has(rawProvider) ? rawProvider : 'auto'
  ) as NormalizedEnvConfig['reaAnalysisProvider'];
  if (rawProvider && rawProvider !== reaAnalysisProvider) {
    corrections.push({
      field: 'reaAnalysisProvider',
      previous: rawProvider,
      corrected: 'auto',
      reason: 'Reset invalid REA_ANALYSIS_PROVIDER value to "auto".',
    });
  }

  const rawLogLevel = (input.reaLogLevel ?? 'info').trim().toLowerCase();
  const reaLogLevel = (
    VALID_LOG_LEVELS.has(rawLogLevel) ? rawLogLevel : 'info'
  ) as NormalizedEnvConfig['reaLogLevel'];
  if (rawLogLevel && rawLogLevel !== reaLogLevel) {
    corrections.push({
      field: 'reaLogLevel',
      previous: rawLogLevel,
      corrected: 'info',
      reason: 'Reset invalid REA_LOG_LEVEL value to "info".',
    });
  }

  return {
    normalized: {
      targetOs,
      ghidraPath,
      javaHome,
      hopperPath,
      ghidraHeadlessMaxMem,
      reaStartupTimeoutMs,
      reaDecompileTimeoutSec,
      reaAnalysisProvider,
      reaLogLevel,
    },
    corrections,
  };
}

export function generateHostAutoUpdaterScript(
  config: NormalizedEnvConfig,
  brokenNpxKeys: string[] = []
): string {
  const ghidraDir =
    config.ghidraPath ||
    (config.targetOs === 'windows_11_x64'
      ? 'C:\\tools\\ghidra_12.2_PUBLIC'
      : '/opt/ghidra_12.2_PUBLIC');
  const javaDir =
    config.javaHome ||
    (config.targetOs === 'windows_11_x64'
      ? 'C:\\Program Files\\Java\\jdk-25'
      : '/usr/lib/jvm/jdk-25');
  const safeKeys = brokenNpxKeys.filter((k) => /^[a-zA-Z0-9_-]{4,64}$/.test(k));

  return `#!/usr/bin/env node
/**
 * REA Workbench Self-Heal & Dependency Auto-Updater (rea-self-heal.mjs)
 * Verifies Node.js semver, installs/updates rea-agents@${REA_LATEST_PIN}, repairs stale npx #5259 caches,
 * and validates Ghidra / JDK / Hopper host paths without shell injection.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_REA_PKG = 'rea-agents@${REA_LATEST_PIN}';
const BROKEN_NPX_KEYS = ${JSON.stringify(safeKeys)};
const CONFIG = ${JSON.stringify(
    {
      GHIDRA_INSTALL_DIR: ghidraDir,
      JAVA_HOME: javaDir,
      HOPPER_PATH: config.hopperPath || null,
      GHIDRA_HEADLESS_MAXMEM: config.ghidraHeadlessMaxMem,
      REA_GHIDRA_STARTUP_TIMEOUT_MS: config.reaStartupTimeoutMs,
      REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS: config.reaDecompileTimeoutSec,
      REA_ANALYSIS_PROVIDER: config.reaAnalysisProvider,
      REA_LOG_LEVEL: config.reaLogLevel,
    },
    null,
    2
  )};

function runSafe(bin, args) {
  return execFileSync(bin, args, { stdio: 'inherit', shell: false });
}

console.log('[REA Self-Heal] Host:', process.platform, process.arch, 'Node:', process.version);

const [maj, min, pat] = process.versions.node.split('.').map(Number);
const nodeOk =
  (maj === 22 && (min > 23 || (min === 23 && pat >= 4))) ||
  (maj === 24 && (min > 22 || (min === 22 && pat >= 1))) ||
  (maj === 26 && (min > 12 || (min === 12 && pat >= 1))) ||
  maj > 26;

if (!nodeOk) {
  console.error('[FAIL] Unsupported Node.js release. Upgrade to 22.23.4+, 24.22.1+, or 26.12.1+.');
  process.exit(1);
}

const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
for (const key of BROKEN_NPX_KEYS) {
  console.log('[REA Self-Heal] Pruning incomplete _npx #5259 cache key:', key);
  try {
    runSafe(npmBin, ['cache', 'npx', 'rm', key]);
  } catch {
    console.warn('[WARN] Could not prune _npx cache key via npm cache npx rm:', key);
  }
}

console.log('[REA Self-Heal] Installing / updating', TARGET_REA_PKG);
runSafe(npmBin, ['install', '-g', TARGET_REA_PKG]);

if (CONFIG.GHIDRA_INSTALL_DIR && !fs.existsSync(CONFIG.GHIDRA_INSTALL_DIR)) {
  console.warn('[WARN] GHIDRA_INSTALL_DIR not found:', CONFIG.GHIDRA_INSTALL_DIR);
} else if (CONFIG.GHIDRA_INSTALL_DIR) {
  console.log('[OK] Verified GHIDRA_INSTALL_DIR:', CONFIG.GHIDRA_INSTALL_DIR);
}

if (CONFIG.JAVA_HOME && !fs.existsSync(path.join(CONFIG.JAVA_HOME, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac'))) {
  console.warn('[WARN] Full JDK (javac) not detected under JAVA_HOME:', CONFIG.JAVA_HOME);
} else if (CONFIG.JAVA_HOME) {
  console.log('[OK] Verified Full JDK JAVA_HOME:', CONFIG.JAVA_HOME);
}

console.log('[REA Self-Heal] Running rea doctor verification...');
const reaBin = process.platform === 'win32' ? 'rea.cmd' : 'rea';
try {
  runSafe(reaBin, ['doctor', '--json']);
} catch {
  console.warn('[WARN] rea doctor reported host advisories. Review output above.');
}
console.log('[REA Self-Heal] Completed at', new Date().toISOString(), 'on', os.hostname());
`;
}

export function buildSelfHealReport(params: {
  action: SelfHealAction;
  readiness: ReadinessReport;
  hygiene: RuntimeHygieneSnapshot;
  envConfigInput: PersistedEnvConfigInput;
  timestampIso?: string;
}): SelfHealReport {
  const { action, readiness, hygiene, envConfigInput } = params;
  const timestamp = params.timestampIso || new Date().toISOString();
  const autoFixEnabled = action === 'auto_fix_config' || action === 'auto_heal_all';
  const correctionResult = autoCorrectEnvConfig(envConfigInput);

  const issues: SelfHealIssue[] = [];

  // 1. Next.js dev origin warning check
  issues.push({
    id: 'nextjs_allowed_dev_origins',
    severity: hygiene.hasAllowedDevOrigins ? 'info' : 'warning',
    category: 'runtime_bug',
    title: 'Next.js Cross-Origin Preview Header Configuration',
    detectedSymptom: hygiene.hasAllowedDevOrigins
      ? 'allowedDevOrigins is configured in next.config.ts for preview host requests.'
      : 'Next.js reported cross-origin /_next/* dev warnings because allowedDevOrigins was unset.',
    autoFixable: true,
    fixAction: 'Configure allowedDevOrigins in next.config.ts',
    status: hygiene.hasAllowedDevOrigins ? 'fixed' : 'detected',
    remediationNote: hygiene.hasAllowedDevOrigins
      ? 'Verified clean — preview hosts are explicitly allowlisted.'
      : 'Add allowedDevOrigins to next.config.ts to prevent future Next.js dev asset blocks.',
  });

  // 2. Three.js r187 PCFSoftShadowMap deprecation check
  issues.push({
    id: 'threejs_shadowmap_deprecation',
    severity: hygiene.usesDeprecatedPcfSoftShadow ? 'warning' : 'info',
    category: 'runtime_bug',
    title: 'Three.js r187 WebGLShadowMap Compatibility',
    detectedSymptom: hygiene.usesDeprecatedPcfSoftShadow
      ? 'Detected deprecated THREE.PCFSoftShadowMap usage causing console warnings.'
      : '3D topology renderer uses THREE.PCFShadowMap cleanly with zero deprecation warnings.',
    autoFixable: true,
    fixAction: 'Migrate PCFSoftShadowMap -> PCFShadowMap',
    status: hygiene.usesDeprecatedPcfSoftShadow ? 'detected' : 'fixed',
    remediationNote: hygiene.usesDeprecatedPcfSoftShadow
      ? 'Switch renderer.shadowMap.type to THREE.PCFShadowMap.'
      : 'Verified clean on Three.js r187+.',
  });

  // 3. Workspace npm/bun dependency integrity
  const missingDeps = hygiene.packageDependencies.filter((d) => d.status !== 'installed');
  if (missingDeps.length > 0) {
    issues.push({
      id: 'workspace_missing_dependencies',
      severity: 'critical',
      category: 'dependency',
      title: `Workspace Package Integrity (${missingDeps.length} Missing)`,
      detectedSymptom: `Missing or unlinked packages in node_modules: ${missingDeps
        .map((d) => d.name)
        .join(', ')}.`,
      autoFixable: true,
      fixAction: `Run ${hygiene.packageManager === 'bun' ? 'bun install' : 'npm install'} to restore declared dependencies`,
      status:
        hygiene.installAttempted && hygiene.installSucceeded ? 'fixed' : 'detected',
      remediationNote:
        hygiene.installAttempted && hygiene.installSucceeded
          ? 'Missing packages were automatically installed and verified.'
          : 'Click "Verify & Install Dependencies" to install missing packages declared in package.json.',
    });
  } else {
    issues.push({
      id: 'workspace_dependencies_verified',
      severity: 'info',
      category: 'dependency',
      title: `All ${hygiene.packageDependencies.length} Workspace Dependencies Verified`,
      detectedSymptom: `Every package declared in package.json is present in node_modules (${hygiene.packageManager}).`,
      autoFixable: true,
      fixAction: 'Lockfile & node_modules verification',
      status: 'fixed',
      remediationNote: 'Zero missing packages detected across dependencies and devDependencies.',
    });
  }

  // 4. Incomplete npm _npx cache entries (Issue #5259)
  const brokenNpx = hygiene.brokenNpxCacheKeys ?? [];
  const repairedNpx = hygiene.repairedNpxCacheKeys ?? [];
  if (brokenNpx.length > 0) {
    issues.push({
      id: 'npx_incomplete_cache_5259',
      severity: 'critical',
      category: 'dependency',
      title: `Incomplete npm _npx Cache Entry (#5259 · ${brokenNpx.length} Key)`,
      detectedSymptom: `Damaged _npx cache key(s) detected: ${brokenNpx.join(', ')}. Running npm cache verify will not restore extracted files.`,
      autoFixable: true,
      fixAction: `Run npm cache npx rm ${brokenNpx[0]} and reinstall rea-agents@${REA_LATEST_PIN}`,
      status: 'detected',
      remediationNote:
        'Click "Verify & Install Deps" or "Auto-Detect & Fix All" to safely remove only the broken _npx key(s), preserving all REA configs and Evidence.',
    });
  } else if (repairedNpx.length > 0) {
    issues.push({
      id: 'npx_incomplete_cache_5259',
      severity: 'info',
      category: 'dependency',
      title: `Repaired Incomplete npm _npx Cache (#5259)`,
      detectedSymptom: `Removed broken _npx cache key(s): ${repairedNpx.join(', ')}.`,
      autoFixable: true,
      fixAction: 'npm cache npx rm <key>',
      status: 'fixed',
      remediationNote: 'Incomplete _npx cache key(s) were pruned cleanly without touching Evidence or MCP configs.',
    });
  } else {
    issues.push({
      id: 'npx_cache_hygiene_5259',
      severity: 'info',
      category: 'dependency',
      title: 'npm _npx Cache Integrity (#5259 Guard)',
      detectedSymptom: 'Zero incomplete extracted _npx cache entries detected on the server.',
      autoFixable: true,
      fixAction: 'Inspect _npx cache subdirectories',
      status: 'fixed',
      remediationNote: 'Prefer global npm install or direct scripts/rea.mjs execution on Windows 11.',
    });
  }

  // 5. Persisted environment configuration anomalies
  if (correctionResult.corrections.length > 0) {
    for (const c of correctionResult.corrections) {
      issues.push({
        id: `env_autocorrect_${c.field}`,
        severity: 'warning',
        category: 'config_error',
        title: `Configuration Anomaly in ${c.field}`,
        detectedSymptom: `Observed "${c.previous}" -> recommended "${c.corrected || '(cleared)'}".`,
        autoFixable: true,
        fixAction: `Normalize ${c.field} to "${c.corrected || '(cleared)'}"`,
        status: autoFixEnabled ? 'fixed' : 'detected',
        remediationNote: c.reason,
      });
    }
  }

  // 6. External native tool readiness issues (Node.js, Ghidra, JDK, Hopper, Supervisor)
  for (const tool of readiness.toolChecks) {
    if (tool.status === 'ready' || tool.status === 'unsupported') continue;
    issues.push({
      id: `external_tool_${tool.id}`,
      severity: tool.id === 'nodejs' || tool.id === 'supervisor' ? 'critical' : 'warning',
      category: 'environment',
      title: `${tool.name} Requires Host Configuration`,
      detectedSymptom: tool.detail,
      autoFixable: false,
      fixAction: 'Run generated rea-self-heal.mjs updater on target workstation',
      status: 'manual_required',
      remediationNote: tool.remediation,
    });
  }

  const detectedCount = issues.filter((i) => i.status === 'detected').length;
  const fixedCount = issues.filter((i) => i.status === 'fixed').length;
  const manualCount = issues.filter((i) => i.status === 'manual_required').length;
  const dependenciesHealthy = hygiene.packageDependencies.filter(
    (d) => d.status === 'installed'
  ).length;
  const dependenciesMissing = hygiene.packageDependencies.length - dependenciesHealthy;

  // Weighted health score combining runtime hygiene, dependencies, _npx hygiene, and host readiness
  const hygienePoints =
    (hygiene.hasAllowedDevOrigins ? 20 : 0) +
    (!hygiene.usesDeprecatedPcfSoftShadow ? 20 : 0) +
    (dependenciesMissing === 0 ? 30 : Math.max(0, 30 - dependenciesMissing * 10)) -
    (brokenNpx.length > 0 ? 15 : 0) +
    Math.round(readiness.overallScore * 0.3);

  const healthScore = Math.max(0, Math.min(100, hygienePoints));
  const overallStatus: ReadinessStatus =
    healthScore >= 85 ? 'ready' : healthScore >= 55 ? 'warning' : 'missing';

  const autoUpdaterScript = generateHostAutoUpdaterScript(
    correctionResult.normalized,
    brokenNpx
  );

  const logLines = [
    `[REA Self-Heal Engine] ${timestamp} · Action: ${action}`,
    `Workbench Health: ${healthScore}% (${overallStatus.toUpperCase()}) · Dependencies: ${dependenciesHealthy}/${hygiene.packageDependencies.length} installed`,
    `Issues -> Fixed/Verified: ${fixedCount} | Active Auto-Fixable: ${detectedCount} | Host Tool Setup Needed: ${manualCount}`,
    '------------------------------------------------------------------------',
    ...issues.map(
      (i) =>
        `[${i.status.toUpperCase().padEnd(15)}] (${i.category}) ${i.title}\n                  ${i.detectedSymptom}`
    ),
    ...(hygiene.installOutput
      ? ['------------------------------------------------------------------------', hygiene.installOutput]
      : []),
  ];

  return {
    timestamp,
    action,
    healthScore,
    overallStatus,
    detectedCount,
    fixedCount,
    manualCount,
    dependenciesTotal: hygiene.packageDependencies.length,
    dependenciesHealthy,
    dependenciesMissing,
    packageManager: hygiene.packageManager,
    issues,
    dependencies: hygiene.packageDependencies,
    configCorrections: correctionResult.corrections,
    normalizedEnvConfig: correctionResult.normalized,
    autoUpdaterScript,
    executionLog: logLines.join('\n'),
  };
}
