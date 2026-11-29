import { validateNodeVersion } from './rea-engine';
import type { HostOsId } from './rea-catalog';

export type RuntimeEnvTier = 'mandatory' | 'recommended' | 'security';
export type RuntimeEnvStatus = 'valid' | 'warning' | 'missing' | 'unsupported';
export type RuntimeEnvSource = 'process.env' | 'default' | 'unset';

export interface RuntimeEnvCheckItem {
  key: string;
  label: string;
  tier: RuntimeEnvTier;
  status: RuntimeEnvStatus;
  source: RuntimeEnvSource;
  presentInProcessEnv: boolean;
  displayValue: string;
  diskVerified: boolean | null;
  detail: string;
  fixHint: string;
}

export interface RuntimeEnvScanInput {
  platform: string;
  arch: string;
  hostOsId: HostOsId;
  nodeVersion: string;
  uptimeSeconds: number;
  processEnv: {
    GHIDRA_INSTALL_DIR?: string;
    JAVA_HOME?: string;
    HOPPER_PATH?: string;
    GHIDRA_HEADLESS_MAXMEM?: string;
    REA_GHIDRA_STARTUP_TIMEOUT_MS?: string;
    REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS?: string;
    REA_ANALYSIS_PROVIDER?: string;
    REA_LOG_LEVEL?: string;
    GEMINI_API_KEY_PRESENT: boolean;
    HAS_JAVA_OPTIONS_CONFLICT: boolean;
    HAS_JAVA_TOOL_OPTIONS_CONFLICT: boolean;
  };
  diskChecks: {
    ghidraDirExists: boolean;
    ghidraHeadlessExists: boolean;
    ghidraDecompilerExists: boolean;
    ghidraVersion: string | null;
    javaBinExists: boolean;
    javacBinExists: boolean;
    javaVersion: string | null;
    hopperExists: boolean;
    hopperDetectedPath: string | null;
  };
}

export interface RuntimeValidationReport {
  timestamp: string;
  platform: string;
  arch: string;
  hostOsId: HostOsId;
  nodeVersion: string;
  uptimeSeconds: number;
  overallStatus: 'ready' | 'degraded' | 'missing_mandatory';
  readinessPercent: number;
  mandatoryPassed: number;
  mandatoryTotal: number;
  totalPassed: number;
  totalApplicable: number;
  ambientConflicts: string[];
  entries: RuntimeEnvCheckItem[];
}

const VALID_PROVIDERS = new Set(['auto', 'ghidra', 'hopper', 'static']);
const VALID_LOG_LEVELS = new Set(['debug', 'info', 'warn', 'error']);

export function evaluateRuntimeEnvScan(
  input: RuntimeEnvScanInput,
  timestampIso: string = new Date().toISOString()
): RuntimeValidationReport {
  const isWin = input.platform === 'win32';
  const nodeGate = validateNodeVersion(input.nodeVersion);
  const env = input.processEnv;
  const disk = input.diskChecks;

  const entries: RuntimeEnvCheckItem[] = [];

  // 1. Mandatory: GHIDRA_INSTALL_DIR
  const ghidraVal = (env.GHIDRA_INSTALL_DIR || '').trim();
  const ghidraDiskOk =
    Boolean(ghidraVal) &&
    disk.ghidraDirExists &&
    disk.ghidraHeadlessExists &&
    disk.ghidraDecompilerExists;
  entries.push({
    key: 'GHIDRA_INSTALL_DIR',
    label: 'Ghidra 12.2+ Headless Directory',
    tier: 'mandatory',
    status: ghidraDiskOk ? 'valid' : ghidraVal ? 'warning' : 'missing',
    source: ghidraVal ? 'process.env' : 'unset',
    presentInProcessEnv: Boolean(ghidraVal),
    displayValue: ghidraVal || 'Not set in process.env',
    diskVerified: Boolean(ghidraVal) ? ghidraDiskOk : false,
    detail: ghidraDiskOk
      ? `Verified Ghidra ${disk.ghidraVersion || '12.2+'} with analyzeHeadless and native decompiler binary.`
      : ghidraVal
      ? 'Path is set in process.env but missing Ghidra 12.2+ analyzeHeadless or native decompiler binary.'
      : 'Mandatory for headless PE/ELF/Mach-O decompilation. Not currently present in process.env.',
    fixHint: 'Export GHIDRA_INSTALL_DIR to a verified Ghidra 12.2+ PUBLIC directory or click Sync Managed Paths.',
  });

  // 2. Mandatory: JAVA_HOME
  const javaVal = (env.JAVA_HOME || '').trim();
  const javaDiskOk = Boolean(javaVal) && disk.javaBinExists && disk.javacBinExists;
  entries.push({
    key: 'JAVA_HOME',
    label: '64-bit Full JDK 25+ Home',
    tier: 'mandatory',
    status: javaDiskOk ? 'valid' : javaVal ? 'warning' : 'missing',
    source: javaVal ? 'process.env' : 'unset',
    presentInProcessEnv: Boolean(javaVal),
    displayValue: javaVal || 'Not set in process.env',
    diskVerified: Boolean(javaVal) ? javaDiskOk : false,
    detail: javaDiskOk
      ? `Verified 64-bit Full JDK (java + javac present${disk.javaVersion ? `, ${disk.javaVersion}` : ''}).`
      : javaVal
      ? 'JAVA_HOME is set in process.env, but java or javac executable was not found inside bin/.'
      : 'Mandatory for launching Ghidra 12.2+ headless JVM. Not currently present in process.env.',
    fixHint: 'Export JAVA_HOME pointing to a 64-bit Full JDK 25+ installation or click Sync Managed Paths.',
  });

  // 3. Mandatory: Node.js Runtime Gate
  entries.push({
    key: 'NODE_RUNTIME',
    label: 'Node.js LTS Semver Gate',
    tier: 'mandatory',
    status: nodeGate.valid ? 'valid' : 'missing',
    source: 'process.env',
    presentInProcessEnv: true,
    displayValue: `v${input.nodeVersion} (${input.platform}/${input.arch})`,
    diskVerified: nodeGate.valid,
    detail: nodeGate.reason,
    fixHint: 'Use Node.js 22.23.4+, 24.22.1+, or 26.12.1+ LTS.',
  });

  // 4. Security / AI Key presence (never exposes secret value)
  entries.push({
    key: 'GEMINI_API_KEY',
    label: 'Server-Side AI Diagnostics Key',
    tier: 'security',
    status: env.GEMINI_API_KEY_PRESENT ? 'valid' : 'warning',
    source: env.GEMINI_API_KEY_PRESENT ? 'process.env' : 'unset',
    presentInProcessEnv: env.GEMINI_API_KEY_PRESENT,
    displayValue: env.GEMINI_API_KEY_PRESENT
      ? 'Configured (masked server secret)'
      : 'Not set (offline-only mode)',
    diskVerified: null,
    detail: env.GEMINI_API_KEY_PRESENT
      ? 'Present in server process.env; value is masked and never transmitted to the browser.'
      : 'Optional for air-gapped local MCP usage; required for server-side cloud AI Doctor & Search Grounding.',
    fixHint: 'Provision GEMINI_API_KEY in server environment secrets (never prefix with NEXT_PUBLIC_).',
  });

  // 5. Recommended: HOPPER_PATH (POSIX only)
  const hopperVal = (env.HOPPER_PATH || '').trim();
  if (isWin) {
    entries.push({
      key: 'HOPPER_PATH',
      label: 'Hopper Disassembler Launcher',
      tier: 'recommended',
      status: 'unsupported',
      source: 'unset',
      presentInProcessEnv: false,
      displayValue: 'N/A on Windows 11',
      diskVerified: null,
      detail: 'Hopper Disassembler is supported only on macOS 12+ and Linux x86_64 hosts.',
      fixHint: 'Use Ghidra 12.2+ or static JS/Electron analysis on Windows 11.',
    });
  } else {
    const hopperDiskOk = Boolean(hopperVal) && disk.hopperExists;
    entries.push({
      key: 'HOPPER_PATH',
      label: 'Hopper Disassembler Launcher',
      tier: 'recommended',
      status: hopperDiskOk ? 'valid' : hopperVal ? 'warning' : 'missing',
      source: hopperVal ? 'process.env' : 'unset',
      presentInProcessEnv: Boolean(hopperVal),
      displayValue: hopperVal || 'Not set in process.env',
      diskVerified: Boolean(hopperVal) ? hopperDiskOk : false,
      detail: hopperDiskOk
        ? `Verified Hopper executable on disk (${disk.hopperDetectedPath || hopperVal}).`
        : hopperVal
        ? 'HOPPER_PATH is set in process.env, but executable was not found at the specified location.'
        : 'Optional native disassembler path not set in process.env.',
      fixHint: 'Set HOPPER_PATH to your Hopper binary or click Sync Managed Paths.',
    });
  }

  // 6. Recommended: GHIDRA_HEADLESS_MAXMEM
  const maxMemVal = (env.GHIDRA_HEADLESS_MAXMEM || '').trim();
  const maxMemValid = !maxMemVal || /^\d+[KMGkmg]$/.test(maxMemVal);
  entries.push({
    key: 'GHIDRA_HEADLESS_MAXMEM',
    label: 'Headless JVM Heap Cap',
    tier: 'recommended',
    status: maxMemValid ? 'valid' : 'warning',
    source: maxMemVal ? 'process.env' : 'default',
    presentInProcessEnv: Boolean(maxMemVal),
    displayValue: maxMemVal || '2G (default)',
    diskVerified: null,
    detail: maxMemValid
      ? 'Valid JVM heap specification (e.g. 2G, 4G, 4096M).'
      : 'Malformed heap cap; must match <digits><K|M|G> (for example 2G or 4G).',
    fixHint: 'Set GHIDRA_HEADLESS_MAXMEM to a value like 2G or 4G.',
  });

  // 7. Recommended: REA_GHIDRA_STARTUP_TIMEOUT_MS
  const startupVal = (env.REA_GHIDRA_STARTUP_TIMEOUT_MS || '').trim();
  const startupNum = Number(startupVal || '330000');
  const startupValid =
    Number.isInteger(startupNum) && startupNum >= 1 && startupNum <= 2147483647;
  entries.push({
    key: 'REA_GHIDRA_STARTUP_TIMEOUT_MS',
    label: 'Ghidra Startup Timeout (ms)',
    tier: 'recommended',
    status: startupValid ? 'valid' : 'warning',
    source: startupVal ? 'process.env' : 'default',
    presentInProcessEnv: Boolean(startupVal),
    displayValue: startupVal || '330000 (default)',
    diskVerified: null,
    detail: startupValid
      ? 'Within admitted 32-bit bounds (1..2,147,483,647 ms).'
      : 'Out of admitted bounds; must be an integer between 1 and 2147483647.',
    fixHint: 'Use 330000 (5.5 min) or higher for large binaries.',
  });

  // 8. Recommended: REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS
  const decompileVal = (env.REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS || '').trim();
  const decompileNum = Number(decompileVal || '60');
  const decompileValid =
    Number.isInteger(decompileNum) && decompileNum >= 1 && decompileNum <= 2147483;
  entries.push({
    key: 'REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS',
    label: 'Per-Function Decompile Cap (s)',
    tier: 'recommended',
    status: decompileValid ? 'valid' : 'warning',
    source: decompileVal ? 'process.env' : 'default',
    presentInProcessEnv: Boolean(decompileVal),
    displayValue: decompileVal || '60 (default)',
    diskVerified: null,
    detail: decompileValid
      ? 'Within safe 32-bit seconds cap (1..2,147,483 s).'
      : 'Invalid per-function decompile timeout.',
    fixHint: 'Use 60 seconds (or 120 for complex functions).',
  });

  // 9. Recommended: REA_ANALYSIS_PROVIDER
  const providerVal = (env.REA_ANALYSIS_PROVIDER || '').trim().toLowerCase();
  const providerValid = !providerVal || VALID_PROVIDERS.has(providerVal);
  entries.push({
    key: 'REA_ANALYSIS_PROVIDER',
    label: 'Analysis Engine Routing',
    tier: 'recommended',
    status: providerValid ? 'valid' : 'warning',
    source: providerVal ? 'process.env' : 'default',
    presentInProcessEnv: Boolean(providerVal),
    displayValue: providerVal || 'auto (default)',
    diskVerified: null,
    detail: providerValid
      ? 'Admitted routing policy (auto | ghidra | hopper | static).'
      : `Unrecognized provider "${providerVal}".`,
    fixHint: 'Set REA_ANALYSIS_PROVIDER to auto, ghidra, hopper, or static.',
  });

  // 10. Recommended: REA_LOG_LEVEL
  const logLevelVal = (env.REA_LOG_LEVEL || '').trim().toLowerCase();
  const logLevelValid = !logLevelVal || VALID_LOG_LEVELS.has(logLevelVal);
  entries.push({
    key: 'REA_LOG_LEVEL',
    label: 'Diagnostic Log Verbosity',
    tier: 'recommended',
    status: logLevelValid ? 'valid' : 'warning',
    source: logLevelVal ? 'process.env' : 'default',
    presentInProcessEnv: Boolean(logLevelVal),
    displayValue: logLevelVal || 'info (default)',
    diskVerified: null,
    detail: logLevelValid
      ? 'Structured logging verbosity (debug | info | warn | error).'
      : `Unrecognized log level "${logLevelVal}".`,
    fixHint: 'Set REA_LOG_LEVEL to info, debug, warn, or error.',
  });

  const ambientConflicts: string[] = [];
  if (env.HAS_JAVA_OPTIONS_CONFLICT) {
    ambientConflicts.push('_JAVA_OPTIONS');
  }
  if (env.HAS_JAVA_TOOL_OPTIONS_CONFLICT) {
    ambientConflicts.push('JAVA_TOOL_OPTIONS');
  }

  const mandatoryItems = entries.filter((e) => e.tier === 'mandatory');
  const mandatoryPassed = mandatoryItems.filter((e) => e.status === 'valid').length;
  const mandatoryTotal = mandatoryItems.length;

  const applicable = entries.filter((e) => e.status !== 'unsupported');
  const totalPassed = applicable.filter((e) => e.status === 'valid').length;
  const totalApplicable = applicable.length;

  let scoreSum = 0;
  for (const item of applicable) {
    if (item.status === 'valid') scoreSum += 1;
    else if (item.status === 'warning') scoreSum += 0.5;
  }
  const conflictPenalty = ambientConflicts.length > 0 ? 5 : 0;
  const readinessPercent =
    totalApplicable > 0
      ? Math.max(0, Math.round((scoreSum / totalApplicable) * 100) - conflictPenalty)
      : 100;

  const overallStatus: RuntimeValidationReport['overallStatus'] =
    mandatoryPassed < mandatoryTotal
      ? 'missing_mandatory'
      : totalPassed === totalApplicable && ambientConflicts.length === 0
      ? 'ready'
      : 'degraded';

  return {
    timestamp: timestampIso,
    platform: input.platform,
    arch: input.arch,
    hostOsId: input.hostOsId,
    nodeVersion: input.nodeVersion,
    uptimeSeconds: Math.max(0, Math.round(input.uptimeSeconds)),
    overallStatus,
    readinessPercent,
    mandatoryPassed,
    mandatoryTotal,
    totalPassed,
    totalApplicable,
    ambientConflicts,
    entries,
  };
}
