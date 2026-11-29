import { validateNodeVersion, evaluateHopperEligibility, evaluateGhidraCompatibility } from './rea-engine';
import type { HostOsId, LinuxDistroId } from './rea-catalog';

export type ReadinessStatus = 'ready' | 'warning' | 'missing' | 'unsupported';

export interface EnvVarCheck {
  name: string;
  category: 'ai_runtime' | 'engine' | 'tuning';
  configured: boolean;
  displayValue: string;
  status: ReadinessStatus;
  detail: string;
  requiredFor: string;
}

export interface ExternalToolCheck {
  id: 'nodejs' | 'ghidra' | 'jdk' | 'hopper' | 'supervisor' | 'ai_mcp';
  name: string;
  category: 'Runtime' | 'Native Engine' | 'Host Security' | 'AI Bridge';
  expectedPath: string;
  detectedPath: string | null;
  version: string | null;
  status: ReadinessStatus;
  detail: string;
  osSupport: string;
  remediation: string;
}

export interface ValidationStepResult {
  step: number;
  id: string;
  label: string;
  status: ReadinessStatus;
  detail: string;
  commandHint: string;
}

export interface ReadinessProbeSnapshot {
  platform: string; // process.platform e.g. 'linux' | 'win32' | 'darwin'
  arch: string; // process.arch e.g. 'x64' | 'arm64'
  osRelease: string;
  hostOsId: HostOsId;
  linuxDistroId?: LinuxDistroId;
  nodeVersion: string;
  npmVersion: string | null;
  bunVersion: string | null;
  env: {
    geminiApiKeyPresent: boolean;
    ghidraInstallDir: string;
    javaHome: string;
    ghidraHeadlessMaxMem: string;
    reaStartupTimeoutMs: string;
    reaDecompileTimeoutSec: string;
    reaAnalysisProvider: string;
    reaLogLevel?: string;
    hopperPath: string;
  };
  paths: {
    ghidraDirExists: boolean;
    ghidraVersion: string | null;
    ghidraHeadlessExists: boolean;
    ghidraDecompilerExists: boolean;
    javaBinExists: boolean;
    javacBinExists: boolean;
    javaVersion: string | null;
    hopperExists: boolean;
    hopperDetectedPath: string | null;
    procpsPath: string | null;
  };
}

export interface ReadinessReport {
  timestamp: string;
  hostOsId: HostOsId;
  platform: string;
  arch: string;
  osRelease: string;
  overallScore: number;
  overallStatus: ReadinessStatus;
  summaryText: string;
  envChecks: EnvVarCheck[];
  toolChecks: ExternalToolCheck[];
  validationSteps: ValidationStepResult[];
  validationTranscript: string;
}

export function mapLinuxDistroId(rawDistro?: string): LinuxDistroId {
  const id = (rawDistro || '').trim().toLowerCase();
  if (id === 'ubuntu') return 'ubuntu_24_04';
  if (id === 'fedora') return 'fedora_41';
  if (id === 'nobara') return 'nobara_44';
  if (id === 'arch') return 'arch';
  if (id === 'cachyos') return 'cachyos';
  if (id === 'omarchy') return 'omarchy';
  if (id === 'bazzite') return 'bazzite';
  return 'other_linux';
}

export function mapNodePlatformToHostOsId(platform: string, arch: string): HostOsId {
  if (platform === 'win32') return 'windows_11_x64';
  if (platform === 'darwin') {
    return arch === 'arm64' ? 'macos_arm64' : 'macos_x64';
  }
  if (platform === 'linux') {
    return arch === 'arm64' ? 'linux_arm64' : 'linux_x86_64';
  }
  return 'linux_x86_64';
}

export function evaluateEnvVarChecks(snapshot: ReadinessProbeSnapshot): EnvVarCheck[] {
  const { env, paths, hostOsId, linuxDistroId = 'other_linux' } = snapshot;
  const hopperRule = evaluateHopperEligibility(hostOsId, linuxDistroId);
  const hopperEligible = hopperRule.automatedInstallSupported || hopperRule.manualLauncherSupported;

  const startupNum = env.reaStartupTimeoutMs ? Number(env.reaStartupTimeoutMs) : null;
  const startupValid =
    !env.reaStartupTimeoutMs ||
    (/^\d+$/.test(env.reaStartupTimeoutMs) &&
      startupNum !== null &&
      startupNum >= 1 &&
      startupNum <= 2147483647);

  const decompileNum = env.reaDecompileTimeoutSec ? Number(env.reaDecompileTimeoutSec) : null;
  const decompileValid =
    !env.reaDecompileTimeoutSec ||
    (/^\d+$/.test(env.reaDecompileTimeoutSec) &&
      decompileNum !== null &&
      decompileNum >= 1 &&
      decompileNum <= 2147483);

  const memValid =
    !env.ghidraHeadlessMaxMem || /^\d+[KMGkmg]$/.test(env.ghidraHeadlessMaxMem.trim());

  const logLevelRaw = (env.reaLogLevel || '').trim().toLowerCase();
  const logLevelValid =
    !logLevelRaw || ['debug', 'info', 'warn', 'error'].includes(logLevelRaw);

  return [
    {
      name: 'GEMINI_API_KEY',
      category: 'ai_runtime',
      configured: env.geminiApiKeyPresent,
      displayValue: env.geminiApiKeyPresent ? 'Configured (server-side secret)' : 'Not configured',
      status: env.geminiApiKeyPresent ? 'ready' : 'warning',
      detail: env.geminiApiKeyPresent
        ? 'Server-side AI diagnostics and live search grounding endpoints are ready.'
        : 'Optional for air-gapped local LLM workflows (llama.cpp / LM Studio); required for cloud Doctor & Grounding.',
      requiredFor: 'Cloud Doctor & Grounding API',
    },
    {
      name: 'GHIDRA_INSTALL_DIR',
      category: 'engine',
      configured: Boolean(env.ghidraInstallDir),
      displayValue: env.ghidraInstallDir || 'Not set',
      status: !env.ghidraInstallDir
        ? 'missing'
        : paths.ghidraDirExists && paths.ghidraHeadlessExists && paths.ghidraDecompilerExists
        ? 'ready'
        : 'warning',
      detail: !env.ghidraInstallDir
        ? 'Set to an absolute Ghidra 12.2+ directory for headless PE/ELF/Mach-O analysis.'
        : paths.ghidraDirExists
        ? paths.ghidraDecompilerExists
          ? `Verified Ghidra ${paths.ghidraVersion || '12.2+'} with host native decompiler.`
          : 'Directory exists, but Ghidra 12.2+ application.properties or host native decompiler is incomplete.'
        : 'Configured path does not exist on the inspected host filesystem.',
      requiredFor: 'Ghidra 12.2+ Headless Bridge',
    },
    {
      name: 'JAVA_HOME',
      category: 'engine',
      configured: Boolean(env.javaHome),
      displayValue: env.javaHome || 'Not set',
      status: !env.javaHome
        ? 'missing'
        : paths.javaBinExists && paths.javacBinExists
        ? 'ready'
        : 'warning',
      detail: !env.javaHome
        ? 'Set to a 64-bit full JDK (25+ for Ghidra 12.2) containing both java and javac.'
        : paths.javaBinExists && paths.javacBinExists
        ? `Full JDK verified (${paths.javaVersion || 'javac present'}).`
        : 'Path is missing bin/java or bin/javac (full JDK required, JRE-only is rejected).',
      requiredFor: 'Ghidra Headless JVM',
    },
    {
      name: 'HOPPER_PATH',
      category: 'engine',
      configured: Boolean(env.hopperPath) || Boolean(paths.hopperDetectedPath),
      displayValue:
        env.hopperPath ||
        paths.hopperDetectedPath ||
        (hopperEligible ? 'Not detected' : 'Unavailable on this OS'),
      status: !hopperEligible
        ? 'unsupported'
        : paths.hopperExists
        ? 'ready'
        : 'missing',
      detail: !hopperEligible
        ? hopperRule.summary
        : paths.hopperExists
        ? 'Hopper Disassembler binary detected and eligible for macOS/Linux x86_64.'
        : 'Optional native engine on macOS 12+ and supported Linux x86_64 distros.',
      requiredFor: 'Hopper Disassembler (POSIX)',
    },
    {
      name: 'GHIDRA_HEADLESS_MAXMEM',
      category: 'tuning',
      configured: Boolean(env.ghidraHeadlessMaxMem),
      displayValue: env.ghidraHeadlessMaxMem || '2G (default)',
      status: memValid ? 'ready' : 'warning',
      detail: memValid
        ? 'Valid JVM heap specification (e.g. 2G, 4G). Ambient _JAVA_OPTIONS are stripped automatically.'
        : 'Invalid JVM heap syntax. Expected format like 512M, 2G, or 4G.',
      requiredFor: 'Headless JVM Memory Cap',
    },
    {
      name: 'REA_GHIDRA_STARTUP_TIMEOUT_MS',
      category: 'tuning',
      configured: Boolean(env.reaStartupTimeoutMs),
      displayValue: env.reaStartupTimeoutMs || '330000 (default)',
      status: startupValid ? 'ready' : 'warning',
      detail: startupValid
        ? 'Within admitted bounds (1..2,147,483,647 ms).'
        : 'Out of bounds — must be an integer between 1 and 2,147,483,647 ms.',
      requiredFor: 'Lazy open_binary Startup Guard',
    },
    {
      name: 'REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS',
      category: 'tuning',
      configured: Boolean(env.reaDecompileTimeoutSec),
      displayValue: env.reaDecompileTimeoutSec || '60 (default)',
      status: decompileValid ? 'ready' : 'warning',
      detail: decompileValid
        ? 'Within 32-bit safe cap (1..2,147,483 seconds).'
        : 'Out of bounds — must be an integer between 1 and 2,147,483 seconds.',
      requiredFor: 'Decompiler Per-Function Guard',
    },
    {
      name: 'REA_ANALYSIS_PROVIDER',
      category: 'tuning',
      configured: Boolean(env.reaAnalysisProvider),
      displayValue: env.reaAnalysisProvider || 'auto (default)',
      status: 'ready',
      detail: env.reaAnalysisProvider
        ? `Explicitly pinned to "${env.reaAnalysisProvider}".`
        : 'Auto-selects available provider (Ghidra, Hopper, or engine-free Static JS/Electron).',
      requiredFor: 'Provider Routing',
    },
    {
      name: 'REA_LOG_LEVEL',
      category: 'tuning',
      configured: Boolean(env.reaLogLevel),
      displayValue: env.reaLogLevel || 'info (default)',
      status: logLevelValid ? 'ready' : 'warning',
      detail: logLevelValid
        ? 'Structured diagnostic verbosity (debug, info, warn, error).'
        : 'Invalid REA_LOG_LEVEL — expected debug, info, warn, or error.',
      requiredFor: 'Diagnostic Verbosity',
    },
  ];
}

export function evaluateExternalToolMatrix(
  snapshot: ReadinessProbeSnapshot
): ExternalToolCheck[] {
  const {
    hostOsId,
    linuxDistroId = 'other_linux',
    nodeVersion,
    npmVersion,
    bunVersion,
    env,
    paths,
  } = snapshot;

  const nodeValidation = validateNodeVersion(nodeVersion);
  const hopperEligibility = evaluateHopperEligibility(hostOsId, linuxDistroId);
  const hopperEligible =
    hopperEligibility.automatedInstallSupported || hopperEligibility.manualLauncherSupported;
  const ghidraCompat = evaluateGhidraCompatibility(
    paths.ghidraVersion || '12.2.0',
    hostOsId,
    hostOsId === 'macos_arm64' || hostOsId === 'linux_arm64' ? 'arm64' : 'x86_64'
  );

  const isWindows = hostOsId === 'windows_11_x64';
  const isMac = hostOsId === 'macos_arm64' || hostOsId === 'macos_x64';
  const isLinux = !isWindows && !isMac;

  const ghidraStatus: ReadinessStatus = !env.ghidraInstallDir
    ? 'missing'
    : !paths.ghidraDirExists
    ? 'missing'
    : paths.ghidraHeadlessExists && paths.ghidraDecompilerExists && ghidraCompat.admitted
    ? 'ready'
    : 'warning';

  const jdkStatus: ReadinessStatus =
    paths.javaBinExists && paths.javacBinExists
      ? 'ready'
      : env.javaHome || paths.javaBinExists
      ? 'warning'
      : 'missing';

  const hopperStatus: ReadinessStatus = !hopperEligible
    ? 'unsupported'
    : paths.hopperExists
    ? 'ready'
    : 'missing';

  const supervisorStatus: ReadinessStatus = isLinux
    ? paths.procpsPath
      ? 'ready'
      : 'missing'
    : 'ready';

  const aiMcpStatus: ReadinessStatus =
    nodeValidation.valid && env.geminiApiKeyPresent
      ? 'ready'
      : nodeValidation.valid
      ? 'warning'
      : 'missing';

  return [
    {
      id: 'nodejs',
      name: 'Node.js Runtime',
      category: 'Runtime',
      expectedPath: isWindows ? 'C:\\Program Files\\nodejs\\node.exe' : '/usr/bin/node',
      detectedPath: isWindows ? 'node.exe' : '/usr/bin/node',
      version: `v${nodeVersion.replace(/^v/, '')}${npmVersion ? ` · npm ${npmVersion}` : ''}${
        bunVersion ? ` · bun ${bunVersion}` : ''
      }`,
      status: nodeValidation.valid ? 'ready' : 'warning',
      detail: nodeValidation.reason,
      osSupport: 'Windows 11 x64, macOS 12+, Linux x86_64/arm64',
      remediation:
        'Install Node.js 22.23.4+, 24.22.1+, or 26.12.1+ (23.x, 25.x, and prereleases are rejected by REA).',
    },
    {
      id: 'ghidra',
      name: 'Ghidra 12.2+ Headless',
      category: 'Native Engine',
      expectedPath: isWindows
        ? 'C:\\tools\\ghidra_12.2_PUBLIC'
        : '/opt/ghidra_12.2_PUBLIC',
      detectedPath: paths.ghidraDirExists ? env.ghidraInstallDir : null,
      version: paths.ghidraVersion,
      status: ghidraStatus,
      detail:
        ghidraStatus === 'ready'
          ? `Ghidra ${paths.ghidraVersion || '12.2+'} verified with analyzeHeadless and host native decompiler.`
          : !env.ghidraInstallDir
          ? 'GHIDRA_INSTALL_DIR is not set. Static JS/Electron analysis still works without Ghidra.'
          : !paths.ghidraDirExists
          ? `Path "${env.ghidraInstallDir}" was not found on this host.`
          : ghidraCompat.platformNotes[0] ||
            'Ghidra directory found, but analyzeHeadless or host-matched native decompiler is missing.',
      osSupport: isWindows
        ? 'Win11 x64 Experimental P0 (27 read-only ops)'
        : 'Full headless analysis on macOS & Linux',
      remediation:
        'Extract Ghidra 12.2+ PUBLIC to a fixed local drive and export GHIDRA_INSTALL_DIR.',
    },
    {
      id: 'jdk',
      name: '64-bit Full JDK 25+',
      category: 'Runtime',
      expectedPath: isWindows ? 'C:\\Program Files\\Java\\jdk-25' : '/usr/lib/jvm/jdk-25',
      detectedPath: paths.javaBinExists ? env.javaHome || 'PATH (java)' : null,
      version: paths.javaVersion,
      status: jdkStatus,
      detail:
        jdkStatus === 'ready'
          ? `Full JDK verified (java + javac present${paths.javaVersion ? `, ${paths.javaVersion}` : ''}).`
          : paths.javaBinExists && !paths.javacBinExists
          ? 'Found java runtime, but javac compiler is missing (Ghidra requires a full JDK, not a JRE).'
          : 'No JDK detected. Required only when launching headless Ghidra 12.2+.',
      osSupport: 'Matches host x64/arm64 without emulation',
      remediation:
        'Install a 64-bit full JDK 25+ (matching Ghidra application.java.min/max) and set JAVA_HOME.',
    },
    {
      id: 'hopper',
      name: 'Hopper Disassembler',
      category: 'Native Engine',
      expectedPath: isMac
        ? '/Applications/Hopper Disassembler v4.app'
        : isLinux
        ? '/opt/hopper-v4/bin/Hopper'
        : 'Unavailable on Windows 11',
      detectedPath: paths.hopperDetectedPath,
      version: paths.hopperExists ? 'v4/v5 Detected' : null,
      status: hopperStatus,
      detail: !hopperEligible
        ? hopperEligibility.summary
        : paths.hopperExists
        ? `Hopper executable verified at ${paths.hopperDetectedPath}.`
        : 'Not detected yet. Optional — can be installed via `rea setup --install-hopper` on eligible macOS/Linux x86_64 hosts.',
      osSupport: 'macOS 12+ & Ubuntu/Fedora/Nobara/Arch x86_64 only',
      remediation: !hopperEligible
        ? 'Use Ghidra 12.2+ or engine-free Static JS/Electron analysis on this OS.'
        : 'Run `rea setup --install-hopper --dry-run --json` or set HOPPER_PATH.',
    },
    {
      id: 'supervisor',
      name: isWindows ? 'Win11 Job Objects & DACLs' : 'Host Process Supervisor',
      category: 'Host Security',
      expectedPath: isLinux ? '/usr/bin/ps (procps)' : 'OS Built-in',
      detectedPath: isLinux ? paths.procpsPath : isWindows ? 'Win32 Job Objects' : '/bin/ps',
      version: isLinux ? (paths.procpsPath ? 'procps ready' : null) : 'Native OS',
      status: supervisorStatus,
      detail: isLinux
        ? paths.procpsPath
          ? `Verified procps-compatible ps at ${paths.procpsPath} for REA process supervision.`
          : 'Missing procps-compatible /bin/ps or /usr/bin/ps — install procps / procps-ng.'
        : isWindows
        ? 'Windows 11 x64 uses built-in Job Object ownership and owner-only NTFS DACLs.'
        : 'macOS native BSD process supervision available.',
      osSupport: 'Mandatory on all platforms',
      remediation: isLinux
        ? 'Install procps (`apt install procps` or `dnf install procps-ng`).'
        : 'No extra install required.',
    },
    {
      id: 'ai_mcp',
      name: 'AI & Stdio MCP Bridge',
      category: 'AI Bridge',
      expectedPath: 'scripts/rea.mjs (stdio) + /api/diagnose',
      detectedPath: env.geminiApiKeyPresent ? 'Server Gemini API + Local Stdio MCP' : 'Local Stdio MCP Only',
      version: env.geminiApiKeyPresent ? 'Cloud + Air-Gap Ready' : 'Offline Stdio Ready',
      status: aiMcpStatus,
      detail: env.geminiApiKeyPresent
        ? 'Both server-side Gemini reasoning APIs and zero-npx direct stdio MCP generation are operational.'
        : 'Offline stdio MCP generation is ready; configure server GEMINI_API_KEY to enable cloud Doctor & Grounding.',
      osSupport: 'Claude Code/Desktop, llama.cpp, LM Studio, 42 clients',
      remediation:
        'Configure GEMINI_API_KEY in server secrets for cloud diagnostics, or export direct stdio JSON for offline LLMs.',
    },
  ];
}

export function computeReadinessScore(
  envChecks: EnvVarCheck[],
  toolChecks: ExternalToolCheck[]
): { score: number; status: ReadinessStatus; summaryText: string } {
  const weights: Record<ExternalToolCheck['id'], number> = {
    nodejs: 25,
    supervisor: 15,
    ai_mcp: 20,
    ghidra: 20,
    jdk: 15,
    hopper: 5,
  };

  let earned = 0;
  let possible = 0;

  for (const tool of toolChecks) {
    if (tool.status === 'unsupported') continue;
    const w = weights[tool.id] ?? 10;
    possible += w;
    if (tool.status === 'ready') earned += w;
    else if (tool.status === 'warning') earned += w * 0.55;
  }

  // Minor penalty for invalid tuning env vars
  const invalidTuning = envChecks.filter(
    (e) => e.category === 'tuning' && e.status === 'warning'
  ).length;
  const rawScore = possible > 0 ? Math.round((earned / possible) * 100) : 0;
  const score = Math.max(0, Math.min(100, rawScore - invalidTuning * 5));

  const readyTools = toolChecks.filter((t) => t.status === 'ready').length;
  const applicableTools = toolChecks.filter((t) => t.status !== 'unsupported').length;

  let status: ReadinessStatus = 'ready';
  if (score < 50) status = 'missing';
  else if (score < 85) status = 'warning';

  const summaryText =
    status === 'ready'
      ? `${readyTools}/${applicableTools} applicable subsystems verified. System is ready for full AI-assisted reverse engineering.`
      : status === 'warning'
      ? `${readyTools}/${applicableTools} applicable subsystems verified. Static JS/Electron & MCP workflows are ready; configure native Ghidra/JDK paths for binary decompilation.`
      : `Critical runtime prerequisites require attention (${readyTools}/${applicableTools} subsystems ready). Review remediation items below.`;

  return { score, status, summaryText };
}

export function buildReadinessReport(
  snapshot: ReadinessProbeSnapshot,
  timestampIso?: string
): ReadinessReport {
  const envChecks = evaluateEnvVarChecks(snapshot);
  const toolChecks = evaluateExternalToolMatrix(snapshot);
  const { score, status, summaryText } = computeReadinessScore(envChecks, toolChecks);

  const nodeTool = toolChecks.find((t) => t.id === 'nodejs')!;
  const supervisorTool = toolChecks.find((t) => t.id === 'supervisor')!;
  const ghidraTool = toolChecks.find((t) => t.id === 'ghidra')!;
  const jdkTool = toolChecks.find((t) => t.id === 'jdk')!;
  const hopperTool = toolChecks.find((t) => t.id === 'hopper')!;
  const aiTool = toolChecks.find((t) => t.id === 'ai_mcp')!;

  const validationSteps: ValidationStepResult[] = [
    {
      step: 1,
      id: 'os_arch',
      label: 'Detect Host OS & CPU Architecture',
      status: 'ready',
      detail: `Detected ${snapshot.platform}/${snapshot.arch} (${snapshot.osRelease}) mapped to profile "${snapshot.hostOsId}".`,
      commandHint: 'node -p "`${process.platform}/${process.arch}`"',
    },
    {
      step: 2,
      id: 'node_semver',
      label: 'Verify Node.js Semver Gate (22.23.4+ / 24.22.1+ / 26.12.1+)',
      status: nodeTool.status,
      detail: nodeTool.detail,
      commandHint: 'node --version && npm --version',
    },
    {
      step: 3,
      id: 'host_supervisor',
      label: 'Verify Process Supervisor & OS Isolation Boundary',
      status: supervisorTool.status,
      detail: supervisorTool.detail,
      commandHint:
        snapshot.platform === 'linux'
          ? 'which ps && ps --version'
          : 'Get-Volume -DriveLetter C',
    },
    {
      step: 4,
      id: 'ghidra_jdk',
      label: 'Inspect Ghidra 12.2+ & 64-bit Full JDK Paths',
      status:
        ghidraTool.status === 'ready' && jdkTool.status === 'ready'
          ? 'ready'
          : ghidraTool.status === 'missing' && jdkTool.status === 'missing'
          ? 'missing'
          : 'warning',
      detail: `Ghidra: ${ghidraTool.detail} | JDK: ${jdkTool.detail}`,
      commandHint: 'rea doctor --provider ghidra --json',
    },
    {
      step: 5,
      id: 'hopper_check',
      label: 'Check Hopper Disassembler Eligibility & Binary Path',
      status: hopperTool.status,
      detail: hopperTool.detail,
      commandHint: 'rea providers --json',
    },
    {
      step: 6,
      id: 'ai_mcp_ready',
      label: 'Verify AI Runtime Env Vars & Stdio MCP Readiness',
      status: aiTool.status,
      detail: aiTool.detail,
      commandHint: 'rea setup --client claude_code --dry-run --json',
    },
  ];

  const transcriptLines = [
    `[REA Cross-Platform Validation] ${timestampIso || new Date().toISOString()}`,
    `Host: ${snapshot.platform}/${snapshot.arch} (${snapshot.osRelease}) · Profile: ${snapshot.hostOsId}`,
    `Overall AI Readiness Score: ${score}% (${status.toUpperCase()})`,
    '------------------------------------------------------------------------',
    ...validationSteps.map(
      (s) => `[${s.status.toUpperCase().padEnd(11)}] Step ${s.step}: ${s.label}\n              ${s.detail}`
    ),
    '------------------------------------------------------------------------',
    `Summary: ${summaryText}`,
  ];

  return {
    timestamp: timestampIso || new Date().toISOString(),
    hostOsId: snapshot.hostOsId,
    platform: snapshot.platform,
    arch: snapshot.arch,
    osRelease: snapshot.osRelease,
    overallScore: score,
    overallStatus: status,
    summaryText,
    envChecks,
    toolChecks,
    validationSteps,
    validationTranscript: transcriptLines.join('\n'),
  };
}
