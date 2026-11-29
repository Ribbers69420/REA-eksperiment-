import {
  HOPPER_PGP_FINGERPRINT,
  HOST_OS_OPTIONS,
  type HostOsId,
  LINUX_DISTRO_OPTIONS,
  type LinuxDistroId,
  REA_LATEST_PIN,
  SUPPORTED_CLIENTS,
  type AcquisitionMethod,
} from './rea-catalog';

export interface NodeVersionCheckResult {
  valid: boolean;
  parsed?: { major: number; minor: number; patch: number };
  reason: string;
}

/**
 * Validates Node.js version against REA's exact documented support matrix:
 * 22.x (>=22.23.4), 24.x (>=24.22.1), and 26.12.1+.
 * Node.js 23, 25, earlier 26.x releases, and prereleases are unsupported.
 */
export function validateNodeVersion(rawVersion: string): NodeVersionCheckResult {
  const trimmed = rawVersion.trim().replace(/^v/i, '');
  if (!trimmed) {
    return { valid: false, reason: 'Enter a Node.js version such as 22.23.4, 24.22.1, or 26.12.1.' };
  }
  if (trimmed.includes('-')) {
    return { valid: false, reason: `Prerelease "${rawVersion}" is unsupported by REA.` };
  }
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(trimmed);
  if (!match) {
    return { valid: false, reason: `Invalid semver "${rawVersion}". Expected MAJOR.MINOR.PATCH.` };
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);

  const compareTuple = (minMinor: number, minPatch: number) =>
    minor > minMinor || (minor === minMinor && patch >= minPatch);

  if (major === 22 && compareTuple(23, 4)) {
    return { valid: true, parsed: { major, minor, patch }, reason: 'Supported Node.js 22.x LTS release.' };
  }
  if (major === 24 && compareTuple(22, 1)) {
    return { valid: true, parsed: { major, minor, patch }, reason: 'Supported Node.js 24.x LTS release.' };
  }
  if (major === 26 && compareTuple(12, 1)) {
    return { valid: true, parsed: { major, minor, patch }, reason: 'Supported Node.js 26.12.1+ release.' };
  }
  if (major > 26) {
    return { valid: true, parsed: { major, minor, patch }, reason: `Node.js ${major}.x meets the 26.12.1+ baseline.` };
  }
  if (major === 23 || major === 25) {
    return {
      valid: false,
      parsed: { major, minor, patch },
      reason: `Node.js ${major}.x is explicitly unsupported. Use 22.23.4+, 24.22.1+, or 26.12.1+.`,
    };
  }
  return {
    valid: false,
    parsed: { major, minor, patch },
    reason: `Node.js ${trimmed} is below REA's minimum (requires 22.23.4+, 24.22.1+, or 26.12.1+).`,
  };
}

export interface HopperEligibilityResult {
  automatedInstallSupported: boolean;
  manualLauncherSupported: boolean;
  statusLabel: 'Automated Install Ready' | 'Manual / Container Only' | 'Unavailable on Host';
  summary: string;
  guidance: string[];
  pgpFingerprint: string;
}

export function evaluateHopperEligibility(
  hostOs: HostOsId,
  linuxDistro: LinuxDistroId
): HopperEligibilityResult {
  if (hostOs === 'macos_arm64' || hostOs === 'macos_x64') {
    return {
      automatedInstallSupported: true,
      manualLauncherSupported: true,
      statusLabel: 'Automated Install Ready',
      summary: 'Downloads official DMG to ~/Applications/Hopper Disassembler.app without sudo or Homebrew.',
      guidance: [
        'Compares host macOS version with deployment_target and LSMinimumSystemVersion before copy.',
        'Complete Hopper demo/license prompt in the same user session before unattended CLI/MCP jobs.',
        'Saved .hop databases are declined on macOS; open the original executable instead.',
        'FAT32/FAT64 arm64 slice ranking prefers base subtype 0 (arm64) -> 2 (arm64e) -> 1 (arm64v8) -> 12 (arm64e.x1).',
      ],
      pgpFingerprint: HOPPER_PGP_FINGERPRINT,
    };
  }

  if (hostOs === 'linux_x86_64') {
    const distro = LINUX_DISTRO_OPTIONS.find((d) => d.id === linuxDistro);
    if (distro?.hopperAutoSupported) {
      return {
        automatedInstallSupported: true,
        manualLauncherSupported: true,
        statusLabel: 'Automated Install Ready',
        summary: `Supported x86_64 Linux host (${distro.label}). Verifies detached PGP signature and main_exe_hash before package install.`,
        guidance: [
          `Package family: ${distro.pkgFamily}. ${distro.note}`,
          'Runs headless demo on private Xvfb display; automatically falls back to unprivileged user/mount namespace if /tmp/.X11-unix is immutable.',
          'One Linux Hopper demo app is reserved per user across cooperating REA sessions.',
          'Install procps/procps-ng for Linux owned-process verification.',
        ],
        pgpFingerprint: HOPPER_PGP_FINGERPRINT,
      };
    }

    if (linuxDistro === 'bazzite') {
      return {
        automatedInstallSupported: false,
        manualLauncherSupported: true,
        statusLabel: 'Manual / Container Only',
        summary: 'Bazzite is outside REA’s supported Hopper host list even if Xvfb is installed.',
        guidance: [
          'Run REA + Hopper inside an x86_64 Ubuntu 24.04+ or Fedora 41+ container with access to target binaries.',
          'Alternatively configure Ghidra 12.2+ natively on the host.',
        ],
        pgpFingerprint: HOPPER_PGP_FINGERPRINT,
      };
    }

    return {
      automatedInstallSupported: false,
      manualLauncherSupported: true,
      statusLabel: 'Manual / Container Only',
      summary: 'Automatic Hopper package install is skipped; supply an existing launcher via HOPPER_LAUNCHER_PATH.',
      guidance: [
        'Run `ldd /absolute/path/to/Hopper | grep "not found"` to check shared libraries.',
        'Ensure Xvfb, Python 3, libpython3.X, X11, XTEST, and procps are installed.',
      ],
      pgpFingerprint: HOPPER_PGP_FINGERPRINT,
    };
  }

  if (hostOs === 'linux_arm64') {
    return {
      automatedInstallSupported: false,
      manualLauncherSupported: false,
      statusLabel: 'Unavailable on Host',
      summary: 'Official Linux Hopper packages are x86_64-only; configure Ghidra 12.2+ with an arm64 native decompiler instead.',
      guidance: [
        'Build Ghidra native decompiler into Ghidra/Features/Decompiler/os/linux_arm_64/.',
        'Static JavaScript/Electron analysis works natively without Hopper.',
      ],
      pgpFingerprint: HOPPER_PGP_FINGERPRINT,
    };
  }

  return {
    automatedInstallSupported: false,
    manualLauncherSupported: false,
    statusLabel: 'Unavailable on Host',
    summary: 'Hopper installation is unavailable on Windows 11. Use Ghidra 12.2+ Windows P0 and static JS/Electron analysis.',
    guidance: [
      'Windows 11 x64 uses Ghidra 12.2+ with 64-bit JDK 25+ on fixed local NTFS/ReFS volumes.',
      'Native Job Object ownership and authenticated IPv4 loopback transport are built in.',
    ],
    pgpFingerprint: HOPPER_PGP_FINGERPRINT,
  };
}

export interface GhidraCompatibilityResult {
  admitted: boolean;
  minJdkMajor: number;
  knownDefects: { id: string; scope: string; description: string }[];
  nativeDecompilerStatus: 'bundled' | 'build_required';
  nativeBuildCommands: string[];
  platformNotes: string[];
}

export function evaluateGhidraCompatibility(
  versionRaw: string,
  hostOs: HostOsId,
  targetArch: 'x86_64' | 'arm64' | 'unknown'
): GhidraCompatibilityResult {
  const version = versionRaw.trim();
  const match = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(version);
  if (!match) {
    return {
      admitted: false,
      minJdkMajor: 25,
      knownDefects: [],
      nativeDecompilerStatus: 'bundled',
      nativeBuildCommands: [],
      platformNotes: ['Enter a Ghidra version like 12.2, 12.2.0, or 12.2.1.'],
    };
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = match[3] !== undefined ? Number(match[3]) : 0;

  if (major !== 12 || minor < 2) {
    return {
      admitted: false,
      minJdkMajor: 25,
      knownDefects: [],
      nativeDecompilerStatus: 'bundled',
      nativeBuildCommands: [],
      platformNotes: [
        `Ghidra ${version} is rejected. REA requires Ghidra 12.x (>=12.2). Ghidra 12.1 lacks the 4-argument PrototypeModel.getStorageLocations method.`,
      ],
    };
  }

  const knownDefects: { id: string; scope: string; description: string }[] = [];
  if (major === 12 && minor === 2 && patch === 0 && (targetArch === 'x86_64' || targetArch === 'unknown')) {
    knownDefects.push({
      id: 'ghidra-9996',
      scope: 'x86-64 targets (Ghidra 12.2 / 12.2.0)',
      description:
        'Clang -O0 x86-64 switches with case labels starting above zero can lose jump-table flow references. Cleared in 12.2.1+.',
    });
  }
  if (targetArch === 'arm64' || targetArch === 'unknown') {
    knownDefects.push({
      id: 'ghidra-10154',
      scope: 'arm64 / arm64_32 targets (all admitted builds)',
      description:
        'AArch64 byte-offset switch bounded only by `and #0xff` loses its jump table and stops function recovery at the indirect branch.',
    });
  }

  const osMeta = HOST_OS_OPTIONS.find((o) => o.id === hostOs)!;
  let nativeDecompilerStatus: 'bundled' | 'build_required' = 'bundled';
  const nativeBuildCommands: string[] = [];
  const platformNotes: string[] = [
    `Host native decompiler directory: Ghidra/Features/Decompiler/os/${osMeta.decompilerDir}/`,
    'Requires a matching host-architecture 64-bit full JDK >= 25 (with javac); emulated/Rosetta JVMs are rejected.',
  ];

  if (hostOs === 'macos_arm64') {
    nativeDecompilerStatus = 'build_required';
    nativeBuildCommands.push(
      'cd "$GHIDRA_INSTALL_DIR/Ghidra/Features/Decompiler/src/decompile/cpp"',
      'make ghidra_opt ARCH_TYPE="-arch arm64" OSDIR=mac_arm_64',
      'decompiler_dir="$GHIDRA_INSTALL_DIR/Ghidra/Features/Decompiler/os/mac_arm_64"',
      'mkdir -p "$decompiler_dir"',
      'test ! -e "$decompiler_dir/decompile" && test ! -L "$decompiler_dir/decompile" && install -m 755 ghidra_opt "$decompiler_dir/decompile"'
    );
    platformNotes.push(
      'Official Ghidra 12.2 release archives ship only linux_x86_64 and win_x86_64 decompilers (#7018/#7019). Build locally with Xcode CLT + make + bison.'
    );
  } else if (hostOs === 'macos_x64') {
    nativeDecompilerStatus = 'build_required';
    nativeBuildCommands.push(
      'cd "$GHIDRA_INSTALL_DIR/Ghidra/Features/Decompiler/src/decompile/cpp"',
      'make ghidra_opt',
      'decompiler_dir="$GHIDRA_INSTALL_DIR/Ghidra/Features/Decompiler/os/mac_x86_64"',
      'mkdir -p "$decompiler_dir"',
      'test ! -e "$decompiler_dir/decompile" && test ! -L "$decompiler_dir/decompile" && install -m 755 ghidra_opt "$decompiler_dir/decompile"'
    );
    platformNotes.push('Official Ghidra 12.2 archive omits mac_x86_64 native decompiler; build with Xcode CLT + make + bison.');
  } else if (hostOs === 'linux_arm64') {
    nativeDecompilerStatus = 'build_required';
    nativeBuildCommands.push(
      '# Follow Ghidra 12.2 GettingStarted.md native component build for linux_arm_64',
      'cd "$GHIDRA_INSTALL_DIR/Ghidra/Features/Decompiler/src/decompile/cpp"',
      'make ghidra_opt OSDIR=linux_arm_64',
      'mkdir -p "$GHIDRA_INSTALL_DIR/Ghidra/Features/Decompiler/os/linux_arm_64"',
      'install -m 755 ghidra_opt "$GHIDRA_INSTALL_DIR/Ghidra/Features/Decompiler/os/linux_arm_64/decompile"'
    );
    platformNotes.push('Requires procps-compatible /bin/ps and a native linux_arm_64 decompiler binary.');
  } else if (hostOs === 'windows_11_x64') {
    platformNotes.push(
      'Windows P0 is read-only and admits x86, x86-64, ARMNT (Thumb-2), ARM64 PE/DLLs, DOS MZ, and raw NMOS 6502 (entry offset 0) on fixed local NTFS/ReFS volumes.'
    );
  } else {
    platformNotes.push('Linux x86_64 native decompiler is bundled in the official Ghidra 12.2 archive; ensure procps is installed.');
  }

  return {
    admitted: true,
    minJdkMajor: 25,
    knownDefects,
    nativeDecompilerStatus,
    nativeBuildCommands,
    platformNotes,
  };
}

export interface EngineEnvConfig {
  hostOs: HostOsId;
  provider: 'ghidra' | 'hopper';
  ghidraInstallDir: string;
  javaHome: string;
  ghidraStartupTimeoutMs: string;
  ghidraDecompileTimeoutSec: string;
  ghidraMaxMem: string;
  ghidraReuseMode: 'fresh' | 'checkpoint' | 'existing_project';
  ghidraCheckpointDir: string;
  ghidraCheckpointSaveWaitMs: string;
  ghidraProjectPath: string;
  ghidraProgramName: string;
  ghidraLanguageId: string;
  ghidraCompilerSpecId: string;
  ghidraSeedFile: string;
  ghidraDisabledAnalyzers: string;
  hopperLauncherPath: string;
  hopperStartupTimeoutMs: string;
  hopperDemoDialogTimeoutMs: string;
  hopperLoaderArgsJson: string;
}

export interface ValidationIssue {
  field: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface EngineEnvValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  envMap: Record<string, string>;
  shellExports: string;
  mcpEnvJson: string;
}

function validateIntRange(value: string, min: number, max: number): boolean {
  if (!/^\d+$/.test(value.trim())) return false;
  const n = Number(value.trim());
  return Number.isSafeInteger(n) && n >= min && n <= max;
}

export function validateEngineEnv(cfg: EngineEnvConfig): EngineEnvValidationResult {
  const issues: ValidationIssue[] = [];
  const envMap: Record<string, string> = {};

  if (cfg.provider === 'ghidra') {
    envMap.REA_ANALYSIS_PROVIDER = 'ghidra';
    if (cfg.ghidraInstallDir.trim()) {
      envMap.GHIDRA_INSTALL_DIR = cfg.ghidraInstallDir.trim();
    } else {
      issues.push({
        field: 'GHIDRA_INSTALL_DIR',
        severity: 'warning',
        message: 'GHIDRA_INSTALL_DIR is unset; REA will search PATH for ghidra/ghidraRun.',
      });
    }

    if (cfg.javaHome.trim()) {
      envMap.JAVA_HOME = cfg.javaHome.trim();
    }

    if (cfg.ghidraStartupTimeoutMs.trim()) {
      if (!validateIntRange(cfg.ghidraStartupTimeoutMs, 1, 2147483647)) {
        issues.push({
          field: 'REA_GHIDRA_STARTUP_TIMEOUT_MS',
          severity: 'error',
          message: 'Must be an integer between 1 and 2,147,483,647 ms (default 330000).',
        });
      } else {
        envMap.REA_GHIDRA_STARTUP_TIMEOUT_MS = cfg.ghidraStartupTimeoutMs.trim();
      }
    }

    if (cfg.ghidraDecompileTimeoutSec.trim()) {
      if (!validateIntRange(cfg.ghidraDecompileTimeoutSec, 1, 2147483)) {
        issues.push({
          field: 'REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS',
          severity: 'error',
          message: 'Must be an integer between 1 and 2,147,483 seconds to prevent 32-bit ms overflow.',
        });
      } else {
        envMap.REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS = cfg.ghidraDecompileTimeoutSec.trim();
      }
    }

    if (cfg.ghidraMaxMem.trim()) {
      if (!/^\d+[mMgG]$/.test(cfg.ghidraMaxMem.trim())) {
        issues.push({
          field: 'GHIDRA_HEADLESS_MAXMEM',
          severity: 'error',
          message: 'Use a valid JVM heap size like 512M, 1536M, or 2G.',
        });
      } else {
        envMap.GHIDRA_HEADLESS_MAXMEM = cfg.ghidraMaxMem.trim();
      }
    }

    if (cfg.ghidraCompilerSpecId.trim() && !cfg.ghidraLanguageId.trim()) {
      issues.push({
        field: 'REA_GHIDRA_COMPILER_SPEC_ID',
        severity: 'error',
        message: 'REA_GHIDRA_COMPILER_SPEC_ID requires REA_GHIDRA_LANGUAGE_ID to be set.',
      });
    }
    if (cfg.ghidraLanguageId.trim()) {
      envMap.REA_GHIDRA_LANGUAGE_ID = cfg.ghidraLanguageId.trim();
      if (cfg.ghidraCompilerSpecId.trim()) {
        envMap.REA_GHIDRA_COMPILER_SPEC_ID = cfg.ghidraCompilerSpecId.trim();
      }
    }

    if (cfg.ghidraSeedFile.trim()) {
      envMap.REA_GHIDRA_SEED_FILE = cfg.ghidraSeedFile.trim();
    }

    if (cfg.ghidraDisabledAnalyzers.trim()) {
      const names = cfg.ghidraDisabledAnalyzers
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (names.length > 32) {
        issues.push({
          field: 'REA_GHIDRA_DISABLED_ANALYZERS',
          severity: 'error',
          message: 'At most 32 analyzer names are permitted.',
        });
      }
      const badName = names.find((n) => n.length > 120 || !/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(n));
      if (badName) {
        issues.push({
          field: 'REA_GHIDRA_DISABLED_ANALYZERS',
          severity: 'error',
          message: `Invalid analyzer name "${badName}": must start with alphanumeric, <=120 chars, using only letters, digits, spaces, ., _, -.`,
        });
      } else if (names.length > 0) {
        envMap.REA_GHIDRA_DISABLED_ANALYZERS = names.join(', ');
      }
    }

    if (cfg.ghidraReuseMode === 'checkpoint') {
      if (cfg.hostOs === 'windows_11_x64') {
        issues.push({
          field: 'REA_GHIDRA_CHECKPOINT_DIR',
          severity: 'error',
          message: 'Owned Program checkpoints are POSIX-only (Linux/macOS) and are not admitted on Windows P0.',
        });
      }
      if (!cfg.ghidraCheckpointDir.trim()) {
        issues.push({
          field: 'REA_GHIDRA_CHECKPOINT_DIR',
          severity: 'error',
          message: 'Provide an absolute private directory path for REA_GHIDRA_CHECKPOINT_DIR.',
        });
      } else {
        envMap.REA_GHIDRA_CHECKPOINT_DIR = cfg.ghidraCheckpointDir.trim();
      }
      if (cfg.ghidraCheckpointSaveWaitMs.trim()) {
        if (!validateIntRange(cfg.ghidraCheckpointSaveWaitMs, 50, 600000)) {
          issues.push({
            field: 'REA_GHIDRA_CHECKPOINT_SAVE_WAIT_MS',
            severity: 'error',
            message: 'Must be an integer between 50 and 600,000 ms (default 30000).',
          });
        } else {
          envMap.REA_GHIDRA_CHECKPOINT_SAVE_WAIT_MS = cfg.ghidraCheckpointSaveWaitMs.trim();
        }
      }
      if (cfg.ghidraLanguageId.trim() || cfg.ghidraSeedFile.trim() || cfg.ghidraDisabledAnalyzers.trim()) {
        issues.push({
          field: 'REA_GHIDRA_CHECKPOINT_DIR',
          severity: 'error',
          message: 'Checkpoint mode excludes language overrides, seed files, and disabled analyzer overrides. Unset them or reuse a saved .gpr project.',
        });
      }
    } else if (cfg.ghidraReuseMode === 'existing_project') {
      if (cfg.hostOs === 'windows_11_x64') {
        issues.push({
          field: 'REA_GHIDRA_PROJECT_PATH',
          severity: 'error',
          message: 'Existing .gpr project reuse is POSIX-only; Windows P0 requires fresh import.',
        });
      }
      if (!cfg.ghidraProjectPath.trim() || !cfg.ghidraProjectPath.trim().endsWith('.gpr')) {
        issues.push({
          field: 'REA_GHIDRA_PROJECT_PATH',
          severity: 'error',
          message: 'Provide an absolute path ending in .gpr (with matching .rep directory present).',
        });
      } else {
        envMap.REA_GHIDRA_PROJECT_PATH = cfg.ghidraProjectPath.trim();
      }
      if (cfg.ghidraProgramName.trim()) {
        if (/[\\/]|[*?]|^-/.test(cfg.ghidraProgramName.trim())) {
          issues.push({
            field: 'REA_GHIDRA_PROGRAM_NAME',
            severity: 'error',
            message: 'Paths, globs, and command flags are not valid program names.',
          });
        } else {
          envMap.REA_GHIDRA_PROGRAM_NAME = cfg.ghidraProgramName.trim();
        }
      }
      if (cfg.ghidraSeedFile.trim()) {
        issues.push({
          field: 'REA_GHIDRA_SEED_FILE',
          severity: 'error',
          message: 'Analysis seeds apply only to fresh imports; unset REA_GHIDRA_SEED_FILE when reusing a .gpr project.',
        });
      }
    }
  } else {
    envMap.REA_ANALYSIS_PROVIDER = 'hopper';
    if (cfg.hopperLauncherPath.trim()) {
      if (/["\\\r\n]/.test(cfg.hopperLauncherPath)) {
        issues.push({
          field: 'HOPPER_LAUNCHER_PATH',
          severity: 'error',
          message: 'Path cannot contain double quotes, backslashes, or line breaks (argument_encoding refusal).',
        });
      } else {
        envMap.HOPPER_LAUNCHER_PATH = cfg.hopperLauncherPath.trim();
      }
    }
    if (cfg.hopperStartupTimeoutMs.trim()) {
      if (!validateIntRange(cfg.hopperStartupTimeoutMs, 1, 2147483647)) {
        issues.push({
          field: 'REA_HOPPER_STARTUP_TIMEOUT_MS',
          severity: 'error',
          message: 'Must be an integer between 1 and 2,147,483,647 ms (default 120000).',
        });
      } else {
        envMap.REA_HOPPER_STARTUP_TIMEOUT_MS = cfg.hopperStartupTimeoutMs.trim();
      }
    }
    if (cfg.hopperDemoDialogTimeoutMs.trim()) {
      if (!validateIntRange(cfg.hopperDemoDialogTimeoutMs, 1, 2147483647)) {
        issues.push({
          field: 'REA_HOPPER_DEMO_DIALOG_TIMEOUT_MS',
          severity: 'error',
          message: 'Must be an integer between 1 and 2,147,483,647 ms (default 10000).',
        });
      } else {
        envMap.REA_HOPPER_DEMO_DIALOG_TIMEOUT_MS = cfg.hopperDemoDialogTimeoutMs.trim();
      }
    }
    if (cfg.hopperLoaderArgsJson.trim()) {
      try {
        const parsed = JSON.parse(cfg.hopperLoaderArgsJson);
        if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string')) {
          issues.push({
            field: 'HOPPER_LOADER_ARGS_JSON',
            severity: 'error',
            message: 'Must be a JSON array of strings, e.g. ["-l","Mach-O"].',
          });
        } else if (parsed.some((item) => item.includes('\0'))) {
          issues.push({
            field: 'HOPPER_LOADER_ARGS_JSON',
            severity: 'error',
            message: 'NUL bytes are not accepted in HOPPER_LOADER_ARGS_JSON.',
          });
        } else if (parsed.length > 0) {
          envMap.HOPPER_LOADER_ARGS_JSON = JSON.stringify(parsed);
        }
      } catch {
        issues.push({
          field: 'HOPPER_LOADER_ARGS_JSON',
          severity: 'error',
          message: 'Invalid JSON syntax. Example: ["-l","Mach-O"].',
        });
      }
    }
  }

  const isWin = cfg.hostOs === 'windows_11_x64';
  const shellExports = Object.entries(envMap)
    .map(([k, v]) => (isWin ? `$env:${k} = "${v.replace(/"/g, '`"')}"` : `export ${k}="${v.replace(/"/g, '\\"')}"`))
    .join('\n');

  const mcpEnvJson = JSON.stringify({ env: envMap }, null, 2);

  return {
    valid: !issues.some((i) => i.severity === 'error'),
    issues,
    envMap,
    shellExports,
    mcpEnvJson,
  };
}

export interface SetupPlanOptions {
  hostOs: HostOsId;
  acquisition: AcquisitionMethod;
  clients: string[];
  allDetected: boolean;
  includeSkill: boolean;
  dryRun: boolean;
  autoApproveYes: boolean;
  installHopper: boolean;
  jsonOutput: boolean;
  accessible: boolean;
  noColor: boolean;
  versionPin: string;
  claudeIsolation: 'global' | 'separate_profile' | 'local_project';
  claudeProfileDir: string;
}

export interface SetupPlanOutput {
  primaryCommand: string;
  secondaryCommands: string[];
  warnings: string[];
  safetyGuarantees: string[];
}

export function buildSetupPlan(opts: SetupPlanOptions): SetupPlanOutput {
  const warnings: string[] = [];
  const secondaryCommands: string[] = [];
  const isWin = opts.hostOs === 'windows_11_x64';

  const pin = opts.versionPin.trim() || 'latest';
  const pkgSpec = pin === 'latest' ? 'rea-agents@latest' : `rea-agents@${pin}`;

  let runnerPrefix = `npx ${pkgSpec}`;
  if (opts.acquisition === 'bunx') {
    runnerPrefix = `bunx ${pkgSpec}`;
  } else if (opts.acquisition === 'global_npm') {
    runnerPrefix = 'rea';
    secondaryCommands.push(`npm install --global ${pkgSpec}`);
  } else if (opts.acquisition === 'curl_wrapper') {
    runnerPrefix = 'rea';
    const versionFlag = pin !== 'latest' ? ` --version ${pin}` : '';
    secondaryCommands.push(
      `curl -fsSL https://raw.githubusercontent.com/morluto/rea/main/install.sh | bash -s --${opts.dryRun ? ' --dry-run' : ''}${versionFlag}`
    );
  } else if (opts.acquisition === 'source_checkout') {
    runnerPrefix = isWin
      ? 'node "C:\\tools\\rea\\scripts\\rea.mjs"'
      : 'node /absolute/path/to/rea/scripts/rea.mjs';
    secondaryCommands.push(
      'git clone https://github.com/morluto/rea.git && cd rea && npm ci && npm run build:cached'
    );
  } else if (opts.acquisition === 'plugin_claude_codex') {
    warnings.push(
      'Plugin installs do not run `rea setup` and are invisible to `rea doctor --client`. Use the plugin OR `rea setup`, never both.'
    );
    return {
      primaryCommand: `# Claude Code\n/plugin marketplace add morluto/rea\n/plugin install rea@rea\n\n# Codex CLI\ncodex plugin marketplace add morluto/rea\ncodex plugin add rea@rea`,
      secondaryCommands: [
        `npx -y rea-agents@${REA_LATEST_PIN} doctor --provider ghidra --json`,
      ],
      warnings,
      safetyGuarantees: [
        'Pinned to exact npm package version inside plugin manifest with runtime-only npm-shrinkwrap.',
        'Verify live tools by calling `binary_session` with `{}` inside the connected agent.',
      ],
    };
  } else if (opts.acquisition === 'cursor_marketplace') {
    warnings.push(
      'Cursor Marketplace installs `.cursor-plugin/plugin.json` without writing `~/.cursor/mcp.json`. Do not also run `rea setup --client cursor`.'
    );
    return {
      primaryCommand: JSON.stringify(
        {
          mcpServers: {
            rea: {
              command: 'npx',
              args: ['-y', `rea-agents@${REA_LATEST_PIN}`, 'mcp'],
            },
          },
        },
        null,
        2
      ),
      secondaryCommands: [
        `npx -y rea-agents@${REA_LATEST_PIN} doctor --provider ghidra --json`,
      ],
      warnings,
      safetyGuarantees: [
        'Installs reverse-engineer-anything skill and `plugin-rea-rea` MCP server together.',
        'Requires Node.js and npm on Cursor PATH; restart Cursor after install.',
      ],
    };
  } else if (opts.acquisition === 'mcp_registry') {
    return {
      primaryCommand: `# Search official MCP Registry for:\nio.github.morluto/rea`,
      secondaryCommands: [
        `npx -y rea-agents@${REA_LATEST_PIN} setup --dry-run --json`,
      ],
      warnings: [
        'Registry metadata launches via npx; for durable local absolute paths without workspace EOVERRIDE issues, run `rea setup` from a global install.',
      ],
      safetyGuarantees: [
        'Uses the same public `rea-agents` npm package (no second distribution artifact).',
      ],
    };
  }

  const args: string[] = ['setup'];
  for (const cid of opts.clients) {
    args.push('--client', cid);
  }
  if (opts.allDetected) args.push('--all-detected');
  if (!opts.includeSkill) args.push('--skill=false');
  if (opts.dryRun) args.push('--dry-run');
  if (opts.autoApproveYes) args.push('--yes');
  if (opts.installHopper) args.push('--install-hopper');
  if (opts.jsonOutput) args.push('--json');
  if (opts.accessible) args.push('--accessible');

  if (opts.autoApproveYes && opts.clients.length === 0 && !opts.allDetected) {
    warnings.push(
      'Without --client or --all-detected, --yes only refreshes existing REA-owned registrations.'
    );
  }
  if (opts.installHopper && (opts.hostOs === 'windows_11_x64' || opts.hostOs === 'linux_arm64')) {
    warnings.push(
      `--install-hopper is unavailable on ${opts.hostOs}; use Ghidra 12.2+ instead.`
    );
  }

  for (const cid of opts.clients) {
    const spec = SUPPORTED_CLIENTS.find((c) => c.id === cid);
    if (spec?.minRelease) {
      warnings.push(`${spec.name} (${spec.id}) requires rea-agents ${spec.minRelease}.`);
    }
    if (spec?.note) {
      warnings.push(`${spec.name}: ${spec.note}`);
    }
  }

  const envPrefix = opts.noColor && !isWin ? 'NO_COLOR=1 ' : '';
  let primaryCommand = `${envPrefix}${runnerPrefix} ${args.join(' ')}`;

  if (opts.clients.includes('claude_code') && opts.claudeIsolation === 'separate_profile') {
    const profileDir = opts.claudeProfileDir.trim() || (isWin ? '.claude-rea' : '~/.claude-rea');
    if (isWin) {
      primaryCommand = `$previousClaudeConfigDir = $env:CLAUDE_CONFIG_DIR
try {
  $env:CLAUDE_CONFIG_DIR = Join-Path $HOME "${profileDir.replace(/^~[\\/]/, '')}"
  ${runnerPrefix} ${args.join(' ')}
  claude mcp list
  ${runnerPrefix} doctor --client claude_code --skill --json
} finally {
  if ($null -eq $previousClaudeConfigDir) {
    Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue
  } else {
    $env:CLAUDE_CONFIG_DIR = $previousClaudeConfigDir
  }
}`;
    } else {
      primaryCommand = `CLAUDE_CONFIG_DIR=${profileDir} ${runnerPrefix} ${args.join(' ')}
CLAUDE_CONFIG_DIR=${profileDir} claude mcp list
CLAUDE_CONFIG_DIR=${profileDir} ${runnerPrefix} doctor --client claude_code --skill --json`;
    }
  } else if (opts.clients.includes('claude_code') && opts.claudeIsolation === 'local_project') {
    warnings.push(
      'Single-project local scope does not install the bundled skill, and `rea doctor`/`rea update` only track user-level registrations.'
    );
    primaryCommand = isWin
      ? `Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue
claude mcp add --scope local rea -- "C:\\Program Files\\nodejs\\node.exe" "C:\\tools\\rea\\scripts\\rea.mjs" mcp`
      : `unset CLAUDE_CONFIG_DIR
claude mcp add --scope local rea -- "/absolute/path/to/node" "/absolute/path/to/rea/scripts/rea.mjs" mcp`;
  }

  const doctorScopeFlags =
    opts.clients.length > 0 ? opts.clients.map((c) => `--client ${c}`).join(' ') : '--provider ghidra';
  secondaryCommands.push(`${runnerPrefix} doctor ${doctorScopeFlags} --json`);

  return {
    primaryCommand,
    secondaryCommands,
    warnings,
    safetyGuarantees: [
      'Preserves unrelated MCP servers, comments, Codex approval policies, and valid REA_MCP_* overrides.',
      'Retains original .rea.backup and writes verified .rea.backup.<sha256>.recovery snapshots before edits.',
      'Refuses symlinks at skill directories and aborts on foreign/unresolved launcher identity before writing.',
      'Records absolute JavaScript runtime and scripts/rea.mjs directly (avoids npx workspace EOVERRIDE issues).',
    ],
  };
}

export interface DiagnosticFinding {
  code: string;
  severity: 'error' | 'warning' | 'info';
  title: string;
  detail: string;
  remediation: string[];
}

export interface ParsedDoctorReport {
  format: 'json' | 'log';
  overallHealthy: boolean | null;
  scopeMode: string;
  findings: DiagnosticFinding[];
}

export function parseDoctorDiagnostic(rawInput: string): ParsedDoctorReport {
  const trimmed = rawInput.trim();
  const findings: DiagnosticFinding[] = [];

  if (!trimmed) {
    return {
      format: 'log',
      overallHealthy: null,
      scopeMode: 'empty',
      findings: [],
    };
  }

  let parsedJson: Record<string, unknown> | null = null;
  if (trimmed.startsWith('{')) {
    try {
      parsedJson = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      findings.push({
        code: 'malformed_json',
        severity: 'warning',
        title: 'Input looks like JSON but failed to parse',
        detail: 'Analyzing as raw CLI output instead. Check for truncated terminal output.',
        remediation: ['Re-run `rea doctor --json` and redirect stdout cleanly (prompt UI writes to stderr).'],
      });
    }
  }

  const lower = trimmed.toLowerCase();

  // Pattern 1: npx ERR_MODULE_NOT_FOUND (#5259)
  if (lower.includes('err_module_not_found') && lower.includes('_npx')) {
    const keyMatch = /_npx[\\/]([a-zA-Z0-9_-]+)/.exec(trimmed);
    const cacheKey = keyMatch ? keyMatch[1] : '<REA_CACHE_KEY>';
    findings.push({
      code: 'npx_incomplete_cache_5259',
      severity: 'error',
      title: 'Incomplete extracted npx cache entry (Issue #5259)',
      detail: `Missing module inside npm _npx cache key "${cacheKey}". Running npm cache verify will not restore extracted npx files.`,
      remediation: [
        'Stop running REA processes and agent clients referencing that cache entry.',
        `Inspect cache entry: npm.cmd cache npx info ${cacheKey} (or npm cache npx info ${cacheKey} on POSIX).`,
        `Remove only that entry: npm.cmd cache npx rm ${cacheKey}`,
        `Reinstall and verify: npx.cmd --yes rea-agents@${REA_LATEST_PIN} doctor --json`,
      ],
    });
  }

  // Pattern 2: macOS Apple Events TCC
  if (lower.includes('apple_events_authorization') || lower.includes('privacy_security_automation')) {
    findings.push({
      code: 'apple_events_authorization',
      severity: 'error',
      title: 'macOS Apple Events TCC Automation Denied',
      detail:
        'macOS rejected Hopper automation. Clients like Claude Desktop disclaim TCC responsibility so System Settings cannot authorize the runtime.',
      remediation: [
        'Start REA from a client macOS can authorize directly (such as Claude Code or Terminal).',
        'Authorize the responsible client under System Settings -> Privacy & Security -> Automation.',
        'Retrying from an unauthorized disclaimed client will continue failing with retryable: false.',
      ],
    });
  }

  // Pattern 3: Missing Ghidra native decompiler (#7018/#7019)
  if (lower.includes('native_decompiler_missing') || lower.includes('mac_arm_64/decompile')) {
    findings.push({
      code: 'native_decompiler_missing',
      severity: 'error',
      title: 'Missing Host-Matched Ghidra Native Decompiler (#7018 / #7019)',
      detail: 'Ghidra 12.2 official release archives ship only linux_x86_64 and win_x86_64 native decompilers.',
      remediation: [
        'On Apple Silicon (arm64): cd "$GHIDRA_INSTALL_DIR/Ghidra/Features/Decompiler/src/decompile/cpp" && make ghidra_opt ARCH_TYPE="-arch arm64" OSDIR=mac_arm_64',
        'Install into "$GHIDRA_INSTALL_DIR/Ghidra/Features/Decompiler/os/mac_arm_64/decompile" with mode 755.',
        'Re-run `rea doctor --provider ghidra --json` and confirm mach-o arm64 match.',
      ],
    });
  }

  // Pattern 4: Ghidra known defects
  if (lower.includes('ghidra-9996')) {
    findings.push({
      code: 'ghidra-9996',
      severity: 'warning',
      title: 'Known Ghidra 12.2.0 x86-64 Switch Defect (ghidra-9996)',
      detail: 'Clang -O0 x86-64 switches with case labels > 0 can lose jump-table flow references on 12.2.0.',
      remediation: ['Upgrade to Ghidra 12.2.1+ once released, or inspect disassembly directly for -O0 switch tables.'],
    });
  }
  if (lower.includes('ghidra-10154')) {
    findings.push({
      code: 'ghidra-10154',
      severity: 'warning',
      title: 'Open Ghidra AArch64 Byte-Offset Switch Defect (ghidra-10154)',
      detail: 'AArch64 byte-offset switches bounded only by `and #0xff` stop function recovery at the indirect branch.',
      remediation: ['Verify arm64 switch tables against assembly instructions when analyzing optimized Swift/C++ enums.'],
    });
  }

  // Pattern 5: Linux procps missing
  if (lower.includes('procps') || lower.includes('ps_command')) {
    findings.push({
      code: 'linux_missing_procps',
      severity: 'error',
      title: 'Linux Owned-Process Supervisor Missing procps',
      detail: 'REA requires system procps-compatible /bin/ps, /usr/bin/ps, or /run/current-system/sw/bin/ps before launching Ghidra, JADX, or static JS analysis.',
      remediation: [
        'Ubuntu/Debian: sudo apt-get update && sudo apt-get install -y procps',
        'Fedora/RHEL: sudo dnf install -y procps-ng',
        'Arch/CachyOS: sudo pacman -S --needed procps-ng',
      ],
    });
  }

  // Pattern 6: Hopper libpython / demo_dialog_absent
  if (lower.includes('libpython') || lower.includes('demo_dialog_absent') || lower.includes('embedded_python')) {
    findings.push({
      code: 'hopper_demo_runtime',
      severity: 'error',
      title: 'Hopper Linux Embedded Python / Demo Runtime Failure',
      detail: 'Hopper requires the system libpython3.X shared library matching /usr/bin/python3 plus Xvfb/X11/XTEST.',
      remediation: [
        'On Ubuntu 24.04+: sudo apt-get update && sudo apt-get install -y libpython3.12t64 xvfb',
        'Re-run `rea setup --yes --install-hopper` or verify with `rea doctor --provider hopper --json`.',
        'If demo dialog timed out on a slow host, raise REA_HOPPER_DEMO_DIALOG_TIMEOUT_MS (1..2147483647).',
      ],
    });
  }

  // Pattern 7: EOVERRIDE npm workspace conflict (#3690)
  if (lower.includes('eoverride')) {
    findings.push({
      code: 'npm_eoverride_3690',
      severity: 'error',
      title: 'npm Workspace EOVERRIDE Before REA Starts (#3690)',
      detail: 'An npx launch inspected the local workspace package.json before starting REA.',
      remediation: [
        'Install REA globally (`npm install --global rea-agents`) and run `rea setup --client <id> --dry-run` from outside the target repo.',
        'Approve the direct absolute Node + scripts/rea.mjs registration so the client never invokes npx in the project directory.',
      ],
    });
  }

  // Pattern 8: Cleanup incomplete / timeout
  if (lower.includes('cleanup_incomplete')) {
    findings.push({
      code: 'cleanup_incomplete',
      severity: 'warning',
      title: 'Retained Cleanup Pending (cleanup_incomplete)',
      detail: 'REA retained provider document/process ownership until closure is confirmed.',
      remediation: [
        'Address the reported resource path or close the document in Hopper, then retry `close_binary` on the same MCP connection.',
        'Check `binary_session.cleanup_pending` before reopening targets.',
      ],
    });
  }

  if (parsedJson) {
    const scope = parsedJson.scope as { mode?: string } | undefined;
    const healthy = typeof parsedJson.healthy === 'boolean' ? parsedJson.healthy : (typeof parsedJson.ok === 'boolean' ? parsedJson.ok : null);
    if (findings.length === 0) {
      findings.push({
        code: healthy ? 'report_healthy' : 'generic_json_report',
        severity: healthy ? 'info' : 'warning',
        title: healthy ? 'Doctor Report Passed' : 'Structured Diagnostic Report Detected',
        detail: healthy
          ? 'No blocking checks detected in the pasted report.'
          : 'Unrecognized or custom failure code. Use Deep Reasoning Analysis to inspect every field.',
        remediation: [
          'Call `binary_session` with `{}` inside your MCP client to inspect live `result.tool_availability`.',
        ],
      });
    }
    return {
      format: 'json',
      overallHealthy: healthy,
      scopeMode: scope?.mode || 'audit',
      findings,
    };
  }

  if (findings.length === 0) {
    findings.push({
      code: 'unclassified_log',
      severity: 'info',
      title: 'Raw Diagnostic Log Loaded',
      detail: 'No exact static signature matched. Run Deep Reasoning Analysis (High Thinking) for root-cause inspection.',
      remediation: ['Run `rea doctor --json` to capture structured scope_checks and providerInspections.'],
    });
  }

  return {
    format: 'log',
    overallHealthy: false,
    scopeMode: 'raw_log',
    findings,
  };
}
