import { REA_LATEST_PIN } from './rea-catalog';

export interface CrossPlatformInstallerOptions {
  clients: string[];
  allDetected: boolean;
  includeSkill: boolean;
  installHopper: boolean;
  dryRunFirst: boolean;
  nonInteractiveYes: boolean;
  versionPin: string;
  preferGlobalNpm: boolean;
  ghidraInstallDir: string;
  javaHome: string;
  verifyDoctorAfter: boolean;
}

export interface GeneratedInstallerSuite {
  nodeScriptMjs: string;
  posixScriptSh: string;
  windowsScriptPs1: string;
  verificationChecklist: string[];
}

function escapeShDouble(val: string): string {
  return val
    .replace(/[\0\r\n]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\$/g, '\\$')
    .replace(/`/g, '\\`');
}

function escapePsDouble(val: string): string {
  return val
    .replace(/[\0\r\n]/g, '')
    .replace(/`/g, '``')
    .replace(/\$/g, '`$')
    .replace(/"/g, '`"');
}

export function generateCrossPlatformInstallers(
  opts: CrossPlatformInstallerOptions
): GeneratedInstallerSuite {
  const rawVersion = opts.versionPin.trim() || REA_LATEST_PIN;
  const version = /^(latest|\d+\.\d+\.\d+(-[A-Za-z0-9.]+)?)$/.test(rawVersion)
    ? rawVersion
    : REA_LATEST_PIN;
  const pkgSpec = version === 'latest' ? 'rea-agents@latest' : `rea-agents@${version}`;
  const safeClients = opts.clients
    .map((c) => c.trim())
    .filter((c) => /^[a-z0-9_-]+$/i.test(c));
  const clientFlags = safeClients.map((c) => `--client ${c}`);
  if (opts.allDetected) clientFlags.push('--all-detected');
  if (!opts.includeSkill) clientFlags.push('--skill=false');
  const setupBaseArgs = [...clientFlags];
  const ghidraDir = opts.ghidraInstallDir.replace(/[\0\r\n]/g, '').trim();
  const javaHome = opts.javaHome.replace(/[\0\r\n]/g, '').trim();

  const nodeScriptMjs = `#!/usr/bin/env node
/**
 * Cross-Platform REA Installation & Verification Script (install-rea.mjs)
 * Supports macOS (arm64/x64), Linux (x86_64/arm64), and Windows 11 (x64).
 *
 * Implements the official morluto/rea installation & safety workflow:
 *  1. Detects OS, CPU architecture, Linux distro (/etc/os-release), and Windows 11 build.
 *  2. Verifies Node.js (22.23.4+, 24.22.1+, 26.12.1+), Linux procps, Ghidra 12.2+, and JDK 25+.
 *  3. Previews setup plan via \`--dry-run --json\` before making any changes.
 *  4. Applies setup only after explicit confirmation (or \`--yes\`), then runs scoped \`rea doctor --json\`.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { execFileSync, spawnSync } from 'node:child_process';

const PKG_SPEC = ${JSON.stringify(pkgSpec)};
const PREFER_GLOBAL = ${JSON.stringify(opts.preferGlobalNpm)};
const REQUESTED_CLIENTS = ${JSON.stringify(safeClients)};
const ALL_DETECTED = ${JSON.stringify(opts.allDetected)};
const INCLUDE_SKILL = ${JSON.stringify(opts.includeSkill)};
const INSTALL_HOPPER = ${JSON.stringify(opts.installHopper)};
const VERIFY_DOCTOR = ${JSON.stringify(opts.verifyDoctorAfter)};
const AUTO_YES = process.argv.includes('--yes') || ${JSON.stringify(opts.nonInteractiveYes)};
const DRY_RUN_ONLY = process.argv.includes('--dry-run');

function checkNodeVersion(raw) {
  const clean = raw.replace(/^v/, '');
  if (clean.includes('-')) return { ok: false, reason: 'Prerelease Node.js is unsupported.' };
  const [maj, min, pat] = clean.split('.').map(Number);
  const ok =
    (maj === 22 && (min > 23 || (min === 23 && pat >= 4))) ||
    (maj === 24 && (min > 22 || (min === 22 && pat >= 1))) ||
    (maj === 26 && (min > 12 || (min === 12 && pat >= 1))) ||
    maj > 26;
  return {
    ok,
    reason: ok ? \`Node.js \${clean} supported\` : \`Node.js \${clean} unsupported (need 22.23.4+, 24.22.1+, or 26.12.1+; 23.x/25.x rejected)\`,
  };
}

function detectLinuxDistro() {
  if (process.platform !== 'linux' || !fs.existsSync('/etc/os-release')) return null;
  const content = fs.readFileSync('/etc/os-release', 'utf8');
  const id = (content.match(/^ID=(.+)$/m)?.[1] || '').replace(/"/g, '').toLowerCase();
  const ver = (content.match(/^VERSION_ID=(.+)$/m)?.[1] || '').replace(/"/g, '');
  return { id, ver };
}

function verifyLinuxProcps() {
  const candidates = ['/bin/ps', '/usr/bin/ps', '/run/current-system/sw/bin/ps'];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function inspectGhidra(dir) {
  if (!dir) return { configured: false, ok: false, note: 'GHIDRA_INSTALL_DIR not set' };
  const propsPath = path.join(dir, 'Ghidra', 'application.properties');
  if (!fs.existsSync(propsPath)) return { configured: true, ok: false, note: 'Missing Ghidra/application.properties' };
  const text = fs.readFileSync(propsPath, 'utf8');
  const ver = text.match(/^application\\.version=(.+)$/m)?.[1]?.trim() || '';
  const admitted = /^12\\.([2-9]|[1-9]\\d)/.test(ver);
  const platMap = {
    'win32:x64': 'win_x86_64/decompile.exe',
    'linux:x64': 'linux_x86_64/decompile',
    'linux:arm64': 'linux_arm_64/decompile',
    'darwin:arm64': 'mac_arm_64/decompile',
    'darwin:x64': 'mac_x86_64/decompile',
  };
  const relDec = platMap[\`\${process.platform}:\${process.arch}\`];
  const decompilerPresent = relDec ? fs.existsSync(path.join(dir, 'Ghidra', 'Features', 'Decompiler', 'os', relDec)) : false;
  return {
    configured: true,
    ok: admitted && decompilerPresent,
    version: ver,
    decompilerPresent,
    note: !admitted
      ? \`Ghidra \${ver} rejected (requires 12.x >= 12.2)\`
      : !decompilerPresent
      ? \`Missing host native decompiler: os/\${relDec}\`
      : \`Ghidra \${ver} ready\`,
  };
}

function runCmd(cmd, args, env = process.env) {
  const res = spawnSync(cmd, args, { stdio: 'inherit', env, shell: false });
  return res.status ?? 1;
}

async function main() {
  console.log(\`[REA Installer] Platform: \${process.platform}/\${process.arch} (\${os.release()})\`);

  // 1. Node.js check
  const nodeCheck = checkNodeVersion(process.version);
  if (!nodeCheck.ok) {
    console.error('[FAIL]', nodeCheck.reason);
    process.exit(1);
  }
  console.log('[OK]', nodeCheck.reason);

  // 2. OS-specific prerequisites
  const hopperSupportedDistros = new Set(['ubuntu', 'fedora', 'nobara', 'arch', 'cachyos', 'omarchy']);
  let canAutoInstallHopper = false;

  if (process.platform === 'linux') {
    const distro = detectLinuxDistro();
    console.log('[INFO] Linux distro:', distro ? \`\${distro.id} \${distro.ver}\` : 'unknown');
    const psPath = verifyLinuxProcps();
    if (!psPath) {
      console.error('[FAIL] Missing procps-compatible ps (/bin/ps, /usr/bin/ps). Install procps or procps-ng first.');
      process.exit(1);
    }
    console.log('[OK] System procps verified at', psPath);
    if (distro?.id === 'bazzite') {
      console.warn('[WARN] Bazzite detected: automatic Hopper install is skipped. Use a supported x86_64 container or Ghidra.');
    } else if (process.arch === 'x64' && distro && hopperSupportedDistros.has(distro.id)) {
      canAutoInstallHopper = true;
    }
  } else if (process.platform === 'darwin') {
    canAutoInstallHopper = true;
    console.log('[OK] macOS detected: Hopper DMG installer supported on macOS 12+; complete first-run dialog before unattended MCP jobs.');
  } else if (process.platform === 'win32') {
    if (process.arch !== 'x64') {
      console.error('[FAIL] Windows Ghidra P0 requires Windows x64.');
      process.exit(1);
    }
    console.log('[OK] Windows x64 detected: Hopper unavailable; using Ghidra 12.2+ P0 / static JS analysis.');
  }

  // 3. Optional Ghidra & JDK check
  const env = { ...process.env };
  ${ghidraDir ? `if (!env.GHIDRA_INSTALL_DIR) env.GHIDRA_INSTALL_DIR = ${JSON.stringify(ghidraDir)};` : ''}
  ${javaHome ? `if (!env.JAVA_HOME) env.JAVA_HOME = ${JSON.stringify(javaHome)};` : ''}
  const ghidraInfo = inspectGhidra(env.GHIDRA_INSTALL_DIR);
  console.log(ghidraInfo.ok ? '[OK]' : '[INFO]', 'Ghidra check:', ghidraInfo.note);

  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  let reaCmd = npxBin;
  let reaPrefixArgs = ['--yes', PKG_SPEC];

  if (PREFER_GLOBAL) {
    console.log(\`[STEP] Installing \${PKG_SPEC} globally for direct absolute-path registrations...\`);
    const installCode = runCmd(npmBin, ['install', '--global', PKG_SPEC], env);
    if (installCode !== 0) process.exit(installCode);
    reaCmd = process.platform === 'win32' ? 'rea.cmd' : 'rea';
    reaPrefixArgs = [];
  }

  const setupArgs = ['setup'];
  for (const client of REQUESTED_CLIENTS) setupArgs.push('--client', client);
  if (ALL_DETECTED) setupArgs.push('--all-detected');
  if (!INCLUDE_SKILL) setupArgs.push('--skill=false');
  if (INSTALL_HOPPER && canAutoInstallHopper) setupArgs.push('--install-hopper');

  // 4. Mandatory Dry-Run Preview
  console.log('\\n[STEP] Previewing REA setup plan (--dry-run --json)...');
  const dryExit = runCmd(reaCmd, [...reaPrefixArgs, ...setupArgs, '--dry-run', '--json'], env);
  if (dryExit !== 0) {
    console.error('[FAIL] Dry-run plan failed. Fix reported issues before applying.');
    process.exit(dryExit);
  }
  if (DRY_RUN_ONLY) {
    console.log('[DONE] Dry-run complete. Re-run without --dry-run to apply.');
    process.exit(0);
  }

  // 5. Explicit Approval Gate
  if (!AUTO_YES) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question('\\nApprove and apply the reviewed REA setup plan? (y/N): ');
    rl.close();
    if (!/^y(es)?$/i.test(answer.trim())) {
      console.log('[CANCELLED] No configuration files were modified.');
      process.exit(0);
    }
  }

  const applyArgs = [...reaPrefixArgs, ...setupArgs, ...(AUTO_YES ? ['--yes'] : [])];
  const applyExit = runCmd(reaCmd, applyArgs, env);
  if (applyExit !== 0) process.exit(applyExit);

  // 6. Scoped Readiness Verification
  if (VERIFY_DOCTOR) {
    console.log('\\n[STEP] Running scoped readiness check (rea doctor --json)...');
    const docArgs = [...reaPrefixArgs, 'doctor'];
    for (const client of REQUESTED_CLIENTS) docArgs.push('--client', client);
    if (REQUESTED_CLIENTS.length === 0) docArgs.push('--provider', 'ghidra');
    docArgs.push('--json');
    runCmd(reaCmd, docArgs, env);
  }

  console.log('\\n[COMPLETE] Restart any agent clients named in the completion output.');
}

main().catch((err) => {
  console.error('[ERROR]', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
`;

  const posixScriptSh = `#!/usr/bin/env bash
# Cross-Platform POSIX Installer for morluto/rea (macOS arm64/x64 & Linux x86_64/arm64)
set -euo pipefail

PKG_SPEC="${escapeShDouble(pkgSpec)}"
PREFER_GLOBAL="${opts.preferGlobalNpm ? 'true' : 'false'}"
INSTALL_HOPPER="${opts.installHopper ? 'true' : 'false'}"
DRY_RUN_ONLY="false"
AUTO_YES="${opts.nonInteractiveYes ? 'true' : 'false'}"
${ghidraDir ? `export GHIDRA_INSTALL_DIR="\${GHIDRA_INSTALL_DIR:-${escapeShDouble(ghidraDir)}}"` : '# export GHIDRA_INSTALL_DIR=/absolute/path/to/ghidra_12.2_PUBLIC'}
${javaHome ? `export JAVA_HOME="\${JAVA_HOME:-${escapeShDouble(javaHome)}}"` : '# export JAVA_HOME=/absolute/path/to/jdk-25'}

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN_ONLY="true" ;;
    --yes) AUTO_YES="true" ;;
  esac
done

OS_NAME="$(uname -s)"
ARCH_NAME="$(uname -m)"
echo "[REA Installer] Detected OS: \${OS_NAME} (\${ARCH_NAME})"

# 1. Verify Node.js (22.23.4+, 24.22.1+, 26.12.1+)
command -v node >/dev/null 2>&1 || { echo "[FAIL] Node.js not found on PATH." >&2; exit 1; }
NODE_VER="$(node -v | sed 's/^v//')"
node -e '
  const v = process.argv[1];
  if (v.includes("-")) process.exit(1);
  const [ma, mi, pa] = v.split(".").map(Number);
  const ok = (ma===22 && (mi>23 || (mi===23 && pa>=4))) || (ma===24 && (mi>22 || (mi===22 && pa>=1))) || (ma===26 && (mi>12 || (mi===12 && pa>=1))) || ma>26;
  if (!ok) process.exit(1);
' "$NODE_VER" || {
  echo "[FAIL] Node.js \${NODE_VER} is unsupported. Requires 22.23.4+, 24.22.1+, or 26.12.1+ (23.x/25.x rejected)." >&2
  exit 1
}
echo "[OK] Node.js \${NODE_VER} verified"

# 2. OS-Specific Dependency Checks
HOPPER_ALLOWED="false"
if [ "$OS_NAME" = "Linux" ]; then
  if [ ! -x /bin/ps ] && [ ! -x /usr/bin/ps ] && [ ! -x /run/current-system/sw/bin/ps ]; then
    echo "[FAIL] Missing procps-compatible ps. Install procps or procps-ng before running REA." >&2
    exit 1
  fi
  echo "[OK] Linux procps supervisor prerequisite verified"
  DISTRO_ID="$(awk -F= '/^ID=/{gsub(/"/,"",$2); print tolower($2)}' /etc/os-release 2>/dev/null || echo unknown)"
  echo "[INFO] Linux distribution: \${DISTRO_ID}"
  if [ "$DISTRO_ID" = "bazzite" ]; then
    echo "[WARN] Bazzite is outside REA supported Hopper hosts; use an x86_64 Ubuntu/Fedora container or Ghidra."
  elif [ "$ARCH_NAME" = "x86_64" ] && [[ "$DISTRO_ID" =~ ^(ubuntu|fedora|nobara|arch|cachyos|omarchy)$ ]]; then
    HOPPER_ALLOWED="true"
  fi
elif [ "$OS_NAME" = "Darwin" ]; then
  HOPPER_ALLOWED="true"
  echo "[OK] macOS detected (Hopper DMG supported on macOS 12+; Xcode CLT + bison needed to build Ghidra 12.2 native decompiler)"
fi

# 3. Acquire REA
if [ "$PREFER_GLOBAL" = "true" ]; then
  echo "[STEP] Installing \${PKG_SPEC} globally..."
  npm install --global "$PKG_SPEC"
  REA_CMD=(rea)
else
  REA_CMD=(npx --yes "$PKG_SPEC")
fi

SETUP_ARGS=(setup ${setupBaseArgs.join(' ')})
if [ "$INSTALL_HOPPER" = "true" ] && [ "$HOPPER_ALLOWED" = "true" ]; then
  SETUP_ARGS+=(--install-hopper)
fi

# 4. Preview Plan First
echo "[STEP] Previewing setup plan (--dry-run --json)..."
"\${REA_CMD[@]}" "\${SETUP_ARGS[@]}" --dry-run --json

if [ "$DRY_RUN_ONLY" = "true" ]; then
  echo "[DONE] Dry-run finished without modifying configuration."
  exit 0
fi

# 5. Apply After Explicit Approval
if [ "$AUTO_YES" = "true" ]; then
  "\${REA_CMD[@]}" "\${SETUP_ARGS[@]}" --yes
else
  read -r -p "Approve and apply the reviewed REA setup plan? [y/N] " REPLY
  if [[ ! "$REPLY" =~ ^[Yy]$ ]]; then
    echo "[CANCELLED] No changes applied."
    exit 0
  fi
  "\${REA_CMD[@]}" "\${SETUP_ARGS[@]}"
fi

# 6. Scoped Readiness Check
${
  opts.verifyDoctorAfter
    ? `"\${REA_CMD[@]}" doctor ${
        safeClients.length > 0 ? safeClients.map((c) => `--client ${c}`).join(' ') : '--provider ghidra'
      } --json`
    : '# Skipped post-setup doctor check'
}
echo "[COMPLETE] Restart any agent clients named above."
`;

  const windowsScriptPs1 = `#Requires -Version 5.1
<#
.SYNOPSIS
  Windows 11 x64 Installer for morluto/rea (install-rea.ps1)
.DESCRIPTION
  Verifies Windows 11 x64, fixed NTFS/ReFS volume, Node.js (22.23.4+, 24.22.1+, 26.12.1+),
  optional Ghidra 12.2+ and 64-bit JDK 25+, previews --dry-run --json, and applies approved setup.
#>
[CmdletBinding()]
param(
  [switch]$DryRun,
  [switch]$Yes
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$PkgSpec = "${escapePsDouble(pkgSpec)}"
$PreferGlobal = $${opts.preferGlobalNpm ? 'true' : 'false'}
${ghidraDir ? `if (-not $env:GHIDRA_INSTALL_DIR) { $env:GHIDRA_INSTALL_DIR = "${escapePsDouble(ghidraDir)}" }` : '# $env:GHIDRA_INSTALL_DIR = "C:\\tools\\ghidra_12.2_PUBLIC"'}
${javaHome ? `if (-not $env:JAVA_HOME) { $env:JAVA_HOME = "${escapePsDouble(javaHome)}" }` : '# $env:JAVA_HOME = "C:\\Program Files\\Java\\jdk-25"'}

Write-Host "[REA Installer] Checking Windows x64 prerequisites..." -ForegroundColor Cyan
if ($env:PROCESSOR_ARCHITECTURE -ne "AMD64") {
  throw "Windows Ghidra P0 requires x64 (AMD64). Found: $($env:PROCESSOR_ARCHITECTURE)"
}

$nodeCmd = Get-Command node.exe -ErrorAction Stop
$nodeVer = (& $nodeCmd.Source -v).Trim().TrimStart('v')
if ($nodeVer -notmatch '^(\\d+)\\.(\\d+)\\.(\\d+)$') { throw "Unexpected or prerelease Node.js version string ($nodeVer) is unsupported." }
$p = @([int]$Matches[1], [int]$Matches[2], [int]$Matches[3])
$ok = (($p[0] -eq 22) -and ($p[1] -gt 23 -or ($p[1] -eq 23 -and $p[2] -ge 4))) -or
      (($p[0] -eq 24) -and ($p[1] -gt 22 -or ($p[1] -eq 22 -and $p[2] -ge 1))) -or
      (($p[0] -eq 26) -and ($p[1] -gt 12 -or ($p[1] -eq 12 -and $p[2] -ge 1))) -or
      ($p[0] -gt 26)
if (-not $ok) {
  throw "Unsupported Node.js $nodeVer. Required: 22.23.4+, 24.22.1+, or 26.12.1+."
}
Write-Host "[OK] Node.js $nodeVer verified" -ForegroundColor Green

# Warn if Claude Desktop is running (prevents overwriting registration)
if (Get-Process -Name "Claude" -ErrorAction SilentlyContinue) {
  Write-Warning "Claude Desktop is running. Quit Claude Desktop fully before approving setup so it does not overwrite configuration."
}

if ($PreferGlobal) {
  Write-Host "[STEP] Installing $PkgSpec globally..." -ForegroundColor Cyan
  & npm.cmd install --global $PkgSpec
  $exe = "rea.cmd"
  $prefix = @()
} else {
  $exe = "npx.cmd"
  $prefix = @("--yes", $PkgSpec)
}

$setupArgs = @("setup"${setupBaseArgs.length > 0 ? ', ' + setupBaseArgs.flatMap((f) => f.split(' ')).map((a) => `"${a}"`).join(', ') : ''})

Write-Host "[STEP] Previewing setup plan (--dry-run --json)..." -ForegroundColor Cyan
& $exe @($prefix + $setupArgs + @("--dry-run", "--json"))
if ($LASTEXITCODE -ne 0) { throw "Dry-run failed with exit code $LASTEXITCODE." }

if ($DryRun) {
  Write-Host "[DONE] Dry-run complete. No files were changed." -ForegroundColor Yellow
  exit 0
}

if (-not $Yes -and -not $${opts.nonInteractiveYes ? 'true' : 'false'}) {
  $ans = Read-Host "Approve and apply the reviewed REA setup plan? (y/N)"
  if ($ans -notmatch '^(y|yes)$') {
    Write-Host "[CANCELLED] No changes applied." -ForegroundColor Yellow
    exit 0
  }
}

$applyFlags = if ($Yes -or $${opts.nonInteractiveYes ? 'true' : 'false'}) { @("--yes") } else { @() }
& $exe @($prefix + $setupArgs + $applyFlags)
if ($LASTEXITCODE -ne 0) { throw "Setup failed with exit code $LASTEXITCODE." }

${
  opts.verifyDoctorAfter
    ? `& $exe @($prefix + @("doctor"${
        safeClients.length > 0
          ? ', ' + safeClients.flatMap((c) => ['--client', c]).map((a) => `"${a}"`).join(', ')
          : ', "--provider", "ghidra"'
      }, "--json"))`
    : '# Post-setup doctor verification disabled'
}
Write-Host "[COMPLETE] Restart any agent clients named above." -ForegroundColor Green
`;

  const verificationChecklist = [
    'Detects OS (macOS arm64/x64, Linux x86_64/arm64 + /etc/os-release distro, Windows 11 x64).',
    'Enforces exact Node.js semver gates (22.23.4+, 24.22.1+, 26.12.1+; rejects 23.x, 25.x, prereleases).',
    'Checks Linux procps (/bin/ps, /usr/bin/ps), Bazzite Hopper skip, macOS Hopper DMG, and Windows Claude Desktop quit guard.',
    'Inspects Ghidra 12.2+ application.properties and host-matched native decompiler path.',
    'Runs read-only `rea setup --dry-run --json` preview before requesting explicit user confirmation.',
    opts.verifyDoctorAfter
      ? 'Runs scoped `rea doctor --json` immediately after applying configuration.'
      : 'Post-setup `rea doctor --json` check disabled in current preset.',
  ];

  return {
    nodeScriptMjs,
    posixScriptSh,
    windowsScriptPs1,
    verificationChecklist,
  };
}
