/**
 * Windows 11 Desktop Executable (.exe) & Microsoft Package Manager (WinGet) Packager.
 *
 * Generates cohesive Electron + Next.js Standalone + electron-builder + WinGet v1.6.0 artifacts
 * wired cleanly into REA's hardened M2.4A/M2.4B security & rollback guarantees.
 *
 * Epistemic & Execution Boundary:
 * - Generates valid desktop packaging scripts, Electron main/preload files, and WinGet manifests.
 * - Actual Windows `.exe` compilation (`electron-builder --win --x64`) and `winget` commands
 *   MUST execute on a Windows 11 x64 host (cannot run inside the Linux preview container).
 */

export interface Win11ExePackagingOptions {
  appName: string;
  publisherName: string;
  packageIdentifier: string;
  version: string;
  loopbackPort: number;
  installRoot: string;
  ghidraInstallDir: string;
  javaHome: string;
  includeWingetGit: boolean;
  includePortableTarget: boolean;
}

export interface WingetApplicabilityItem {
  component: string;
  wingetId: string | null;
  supported: boolean;
  mode: 'winget_exact' | 'manual_archive_or_build' | 'unavailable_on_windows';
  notes: string;
}

export interface Win11ExePackagingBundle {
  installPrereqsWingetPs1: string;
  electronMainTs: string;
  electronPreloadTs: string;
  electronBuilderYml: string;
  buildWin11ExePs1: string;
  wingetManifestYaml: string;
  wingetApplicability: WingetApplicabilityItem[];
  containerBoundaryNotes: string[];
}

function stripCtrl(val: string): string {
  return String(val ?? '').replace(/[\0\r\n]/g, ' ').trim();
}

function escapePs(val: string): string {
  return stripCtrl(val)
    .replace(/`/g, '``')
    .replace(/\$/g, '`$')
    .replace(/"/g, '`"');
}

function escapePsComment(val: string): string {
  return stripCtrl(val).replace(/#>/g, '# >');
}

function sanitizeIdentifier(val: string, fallback: string): string {
  const cleaned = stripCtrl(val).replace(/[^A-Za-z0-9._-]/g, '');
  return cleaned || fallback;
}

function sanitizeSemver(val: string): string {
  const cleaned = stripCtrl(val);
  return /^\d+\.\d+\.\d+(-[A-Za-z0-9.]+)?$/.test(cleaned) ? cleaned : '6.10.1';
}

function sanitizePort(port: number): number {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return 3000;
  return port;
}

function escapeYamlScalar(val: string): string {
  return stripCtrl(val).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function generateWin11ExePackagingBundle(
  opts: Win11ExePackagingOptions
): Win11ExePackagingBundle {
  const appName = stripCtrl(opts.appName) || 'REA Offline Workbench';
  const publisherName = stripCtrl(opts.publisherName) || 'REA Engineering';
  const packageIdentifier = sanitizeIdentifier(opts.packageIdentifier, 'REA.Workbench');
  const version = sanitizeSemver(opts.version);
  const port = sanitizePort(opts.loopbackPort);
  const installRoot = stripCtrl(opts.installRoot) || 'C:\\WinREA';
  const ghidraDir = stripCtrl(opts.ghidraInstallDir) || 'C:\\tools\\ghidra_12.2_PUBLIC';
  const javaHome = stripCtrl(opts.javaHome) || 'C:\\Program Files\\Java\\jdk-25';
  const appSlug = appName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'rea-workbench';
  const nsisExeName = `REA-Workbench-Setup-${version}.exe`;
  const portableExeName = `REA-Workbench-Portable-${version}.exe`;

  const installPrereqsWingetPs1 = `#Requires -Version 5.1
<#
.SYNOPSIS
  ${escapePsComment(appName)} — Windows 11 x64 Microsoft Package Manager (winget) Provisioner
.DESCRIPTION
  Installs/upgrades pinned x64 build & runtime prerequisites via winget.exe:
    - OpenJS.NodeJS.LTS (Node.js LTS)
    - EclipseAdoptium.Temurin.25.JDK (64-bit Full JDK 25+ for Ghidra 12.2+)
    - Microsoft.VCRedist.2015+.x64 (native Windows x64 runtime dependency)${
      opts.includeWingetGit ? '\n    - Git.Git (source checkout & release signing tooling)' : ''
    }
  HONEST BOUNDARIES:
    * Air-gapped workstations have zero Microsoft Store / winget CDN access; pre-download MSIs onto removable media instead.
    * Ghidra 12.2+ PUBLIC is distributed as an upstream ZIP archive rather than an official WinGet package.
    * Hopper Disassembler is unsupported on Windows (macOS / Linux x86_64 only).
#>
[CmdletBinding()]
param(
  [switch]$DryRun,
  [switch]$UpgradeExisting
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

Write-Host "=== ${escapePs(appName)} WinGet Prerequisite Check ===" -ForegroundColor Cyan

# 1. Verify Windows 11 x64 (Build >= 22000)
$os = Get-CimInstance Win32_OperatingSystem
$build = [int]$os.BuildNumber
if ($env:PROCESSOR_ARCHITECTURE -ne "AMD64" -or $build -lt 22000) {
  throw "Requires Windows 11 x64 (Build >= 22000). Observed: $($env:PROCESSOR_ARCHITECTURE), Build $build."
}
Write-Host "[OK] Windows 11 x64 detected (Build $build)" -ForegroundColor Green

# 2. Verify winget.exe availability (App Installer)
$wingetCmd = Get-Command winget.exe -ErrorAction SilentlyContinue
if (-not $wingetCmd) {
  throw "Microsoft winget.exe not found. Update 'App Installer' from Microsoft Store, or use offline MSI installers on air-gapped hosts."
}
$wingetVer = (& $wingetCmd.Source --version).Trim()
Write-Host "[OK] Microsoft WinGet detected ($wingetVer)" -ForegroundColor Green

$packages = @(
  [pscustomobject]@{ Id = "OpenJS.NodeJS.LTS";               Name = "Node.js LTS (x64)" },
  [pscustomobject]@{ Id = "EclipseAdoptium.Temurin.25.JDK";  Name = "Eclipse Temurin Full JDK 25 (x64)" },
  [pscustomobject]@{ Id = "Microsoft.VCRedist.2015+.x64";    Name = "Visual C++ 2015-2022 Redistributable (x64)" }${
    opts.includeWingetGit
      ? ',\n  [pscustomobject]@{ Id = "Git.Git";                         Name = "Git for Windows (x64)" }'
      : ''
  }
)

foreach ($pkg in $packages) {
  if ($DryRun) {
    Write-Host "[DRY-RUN] Would verify/install $($pkg.Id) ($($pkg.Name)) via winget" -ForegroundColor Yellow
    continue
  }

  $listed = & $wingetCmd.Source list --id $pkg.Id --exact --accept-source-agreements 2>$null
  if ($LASTEXITCODE -eq 0 -and ($listed -match [regex]::Escape($pkg.Id))) {
    if ($UpgradeExisting) {
      Write-Host "[STEP] Upgrading $($pkg.Id)..." -ForegroundColor Cyan
      & $wingetCmd.Source upgrade --id $pkg.Id --exact --source winget --accept-package-agreements --accept-source-agreements
    } else {
      Write-Host "[OK] Already installed: $($pkg.Id)" -ForegroundColor Green
    }
  } else {
    Write-Host "[STEP] Installing $($pkg.Id) ($($pkg.Name))..." -ForegroundColor Cyan
    & $wingetCmd.Source install --id $pkg.Id --exact --source winget --architecture x64 --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) {
      throw "winget failed installing $($pkg.Id) with exit code $LASTEXITCODE."
    }
  }
}

Write-Host ""
Write-Host "Manual / Offline Boundary Reminders:" -ForegroundColor Yellow
Write-Host "  - Ghidra 12.2+ PUBLIC: extract verified ZIP manually to ${escapePs(ghidraDir)}"
Write-Host "  - Expected JAVA_HOME (or Temurin 25 install path): ${escapePs(javaHome)}"
Write-Host "  - Local WinREA data directory: ${escapePs(installRoot)}"
`;

  const electronMainTs = `// electron/main.ts — Hardened M2.4A Windows 11 Desktop Entrypoint
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { app, BrowserWindow, ipcMain } from 'electron';

const APP_TITLE = ${JSON.stringify(appName)};
const LOOPBACK_HOST = '127.0.0.1';
const LOOPBACK_PORT = ${port};
const EXPECTED_ORIGIN = \`http://\${LOOPBACK_HOST}:\${LOOPBACK_PORT}\`;
const LOCAL_AUTH_TOKEN = crypto.randomBytes(32).toString('hex');

let mainWindow: BrowserWindow | null = null;
let nextServerProc: ChildProcess | null = null;

function assertTrustedSender(event: Electron.IpcMainInvokeEvent): void {
  const url = event.senderFrame?.url ?? '';
  if (!url.startsWith(\`\${EXPECTED_ORIGIN}/\` ) && url !== EXPECTED_ORIGIN) {
    throw new Error(\`Rejected untrusted IPC sender origin: \${url}\`);
  }
}

async function waitForLoopbackReady(timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(\`\${EXPECTED_ORIGIN}/api/health\`, { method: 'GET' });
      if (res.ok) return;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(\`Timed out waiting for local loopback server at \${EXPECTED_ORIGIN}\`);
}

function startStandaloneServer(): void {
  const serverEntry = app.isPackaged
    ? path.join(process.resourcesPath, 'standalone', 'server.js')
    : path.resolve(process.cwd(), '.next', 'standalone', 'server.js');

  if (!fs.existsSync(serverEntry)) {
    throw new Error(\`Missing standalone Next.js server entrypoint: \${serverEntry}\`);
  }

  const userDataDir = app.getPath('userData');
  const artifactStoreDir = path.join(userDataDir, 'artifact-store');
  fs.mkdirSync(artifactStoreDir, { recursive: true });

  // ELECTRON_RUN_AS_NODE=1 reuses the bundled Chromium/Node binary safely without system Node
  nextServerProc = spawn(process.execPath, [serverEntry], {
    cwd: path.dirname(serverEntry),
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      HOSTNAME: LOOPBACK_HOST,
      PORT: String(LOOPBACK_PORT),
      REA_LOCAL_AUTH_TOKEN: LOCAL_AUTH_TOKEN,
      REA_USER_DATA_DIR: userDataDir,
      REA_ARTIFACT_STORE_DIR: artifactStoreDir,
    },
  });
}

function createHardenedWindow(): BrowserWindow {
  const preloadPath = path.join(__dirname, 'preload.js');
  const win = new BrowserWindow({
    title: APP_TITLE,
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged,
    },
  });

  // Deny all popups / external window.open attempts
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // Lock navigation strictly to our authenticated loopback origin
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(EXPECTED_ORIGIN)) {
      event.preventDefault();
    }
  });

  return win;
}

ipcMain.handle('rea:get-runtime-attestation', (event) => {
  assertTrustedSender(event);
  return {
    appName: APP_TITLE,
    appVersion: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    packaged: app.isPackaged,
    sandboxed: true,
    loopbackBound: true,
    origin: EXPECTED_ORIGIN,
    authTokenProvisioned: LOCAL_AUTH_TOKEN.length === 64,
    userArtifactStoreDir: path.join(app.getPath('userData'), 'artifact-store'),
  };
});

ipcMain.handle('rea:get-loopback-auth-header', (event) => {
  assertTrustedSender(event);
  return { 'X-REA-Local-Token': LOCAL_AUTH_TOKEN };
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    startStandaloneServer();
    await waitForLoopbackReady();
    mainWindow = createHardenedWindow();
    await mainWindow.loadURL(EXPECTED_ORIGIN);
  });

  app.on('will-quit', () => {
    if (nextServerProc && !nextServerProc.killed) {
      nextServerProc.kill();
      nextServerProc = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
`;

  const electronPreloadTs = `// electron/preload.ts — Minimal Context-Isolated Renderer Bridge
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('reaDesktopBridge', {
  getRuntimeAttestation: () => ipcRenderer.invoke('rea:get-runtime-attestation'),
  getLoopbackAuthHeader: () => ipcRenderer.invoke('rea:get-loopback-auth-header'),
});
`;

  const targetLines = opts.includePortableTarget
    ? `    - target: nsis
      arch:
        - x64
    - target: portable
      arch:
        - x64`
    : `    - target: nsis
      arch:
        - x64`;

  const electronBuilderYml = `# electron-builder.yml — Windows 11 x64 Native Executable Packaging Config
appId: "${escapeYamlScalar(packageIdentifier.toLowerCase())}"
productName: "${escapeYamlScalar(appName)}"
copyright: "Copyright (c) 2026 ${escapeYamlScalar(publisherName)}"
asar: true

directories:
  output: "dist-win"
  buildResources: "build"

files:
  - "dist-electron/**/*.js"
  - "!node_modules/**/*"

extraResources:
  - from: ".next/standalone"
    to: "standalone"
    filter:
      - "**/*"
  - from: ".next/static"
    to: "standalone/.next/static"
  - from: "public"
    to: "standalone/public"

win:
  target:
${targetLines}
  requestedExecutionLevel: "asInvoker"
  artifactName: "${appSlug}-\${version}-\${arch}.\${ext}"

nsis:
  oneClick: false
  perMachine: false
  allowToChangeInstallationDirectory: true
  createDesktopShortcut: true
  createStartMenuShortcut: true
  shortcutName: "${escapeYamlScalar(appName)}"
  artifactName: "${nsisExeName}"
${
  opts.includePortableTarget
    ? `
portable:
  artifactName: "${portableExeName}"
`
    : ''
}`;

  const buildWin11ExePs1 = `#Requires -Version 5.1
<#
.SYNOPSIS
  ${escapePsComment(appName)} — Windows 11 x64 .exe & WinGet Build Pipeline
.DESCRIPTION
  Runs strictly on a Windows 11 x64 host:
    1. Verifies Windows 11 x64 + winget prerequisites (Node.js LTS, VC++ Redist).
    2. Builds production Next.js standalone server (\`npm run build\`).
    3. Compiles \`electron/main.ts\` & \`electron/preload.ts\` to \`dist-electron/\`.
    4. Packages Windows 11 .exe installer(s) via electron-builder (--win --x64).
    5. Computes the exact SHA-256 of the output .exe, updates \`REA.Workbench.yaml\`,
       and runs \`winget validate --manifest\`.
#>
[CmdletBinding()]
param(
  [switch]$SkipNpmCi,
  [switch]$SkipWingetValidate
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

Write-Host "=== Building ${escapePs(appName)} (${escapePs(version)}) for Windows 11 x64 ===" -ForegroundColor Cyan

$os = Get-CimInstance Win32_OperatingSystem
if ($env:PROCESSOR_ARCHITECTURE -ne "AMD64" -or [int]$os.BuildNumber -lt 22000) {
  throw "Windows 11 x64 (Build >= 22000) is required to build Win11 .exe packages."
}

if (-not $SkipNpmCi) {
  Write-Host "[1/5] Installing deterministic dependencies (npm ci)..." -ForegroundColor Cyan
  & npm.cmd ci
  if ($LASTEXITCODE -ne 0) { throw "npm ci failed with exit code $LASTEXITCODE." }
}

Write-Host "[2/5] Building Next.js standalone production bundle..." -ForegroundColor Cyan
& npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw "npm run build failed with exit code $LASTEXITCODE." }

Write-Host "[3/5] Compiling Electron main & preload processes..." -ForegroundColor Cyan
& npx.cmd tsc --outDir dist-electron --module commonjs --target es2022 --esModuleInterop --strict electron/main.ts electron/preload.ts
if ($LASTEXITCODE -ne 0) { throw "Electron TypeScript compilation failed with exit code $LASTEXITCODE." }

Write-Host "[4/5] Packaging Windows 11 x64 .exe via electron-builder..." -ForegroundColor Cyan
& npx.cmd electron-builder --win --x64 --config electron-builder.yml
if ($LASTEXITCODE -ne 0) { throw "electron-builder failed with exit code $LASTEXITCODE." }

$setupExe = Join-Path (Get-Location) "dist-win\\${escapePs(nsisExeName)}"
if (-not (Test-Path $setupExe)) {
  throw "Expected installer executable not found at: $setupExe"
}

$exeHash = (Get-FileHash -Path $setupExe -Algorithm SHA256).Hash.ToUpperInvariant()
$exeSize = (Get-Item $setupExe).Length
Write-Host "[OK] Built $setupExe ($exeSize bytes)" -ForegroundColor Green
Write-Host "[OK] SHA-256: $exeHash" -ForegroundColor Green

Write-Host "[5/5] Stamping WinGet manifest SHA-256 & validating..." -ForegroundColor Cyan
$manifestPath = Join-Path (Get-Location) "REA.Workbench.yaml"
if (Test-Path $manifestPath) {
  $yamlText = Get-Content -Path $manifestPath -Raw -Encoding UTF8
  $yamlText = $yamlText -replace 'InstallerSha256:\\s*[A-F0-9]{64}|InstallerSha256:\\s*REPLACE_WITH_WINDOWS_BUILD_SHA256', "InstallerSha256: $exeHash"
  Set-Content -Path $manifestPath -Value $yamlText -Encoding UTF8
}

$winget = Get-Command winget.exe -ErrorAction SilentlyContinue
if (-not $SkipWingetValidate -and $winget) {
  & $winget.Source validate --manifest $manifestPath
  if ($LASTEXITCODE -ne 0) { throw "winget validate failed with exit code $LASTEXITCODE." }
  Write-Host "[OK] WinGet manifest validated cleanly." -ForegroundColor Green
}
`;

  const wingetManifestYaml = `# yaml-language-server: $schema=https://aka.ms/winget-manifest.singleton.1.6.0.schema.json
PackageIdentifier: ${packageIdentifier}
PackageVersion: ${version}
PackageLocale: en-US
Publisher: ${escapeYamlScalar(publisherName)}
PackageName: ${escapeYamlScalar(appName)}
License: MIT
ShortDescription: Offline-first reverse-engineering & AI readiness workbench bundled as a hardened Windows 11 desktop executable.
Moniker: rea-workbench
Tags:
  - reverse-engineering
  - ghidra
  - mcp
  - offline-ai
  - windows-11
Installers:
  - Architecture: x64
    InstallerType: nsis
    Scope: user
    InstallerUrl: https://releases.example.invalid/${packageIdentifier}/${version}/${nsisExeName}
    InstallerSha256: REPLACE_WITH_WINDOWS_BUILD_SHA256
    InstallerSwitches:
      Silent: /S
      SilentWithProgress: /S
ManifestType: singleton
ManifestVersion: 1.6.0
`;

  const wingetApplicability: WingetApplicabilityItem[] = [
    {
      component: 'Microsoft WinGet Prerequisites (Node.js LTS, Temurin JDK 25, VC++ Redist)',
      wingetId: 'OpenJS.NodeJS.LTS / EclipseAdoptium.Temurin.25.JDK / Microsoft.VCRedist.2015+.x64',
      supported: true,
      mode: 'winget_exact',
      notes:
        'Pinned `--exact --source winget` installs or upgrades Windows x64 runtime dependencies cleanly on online Windows 11 machines.',
    },
    {
      component: `${appName} Desktop Installer (.exe)`,
      wingetId: packageIdentifier,
      supported: true,
      mode: 'manual_archive_or_build',
      notes:
        'Package this Next.js standalone app with Electron + electron-builder into an NSIS/Portable .exe, then validate and distribute via the generated WinGet 1.6.0 manifest (`REA.Workbench.yaml`).',
    },
    {
      component: 'Ghidra 12.2+ PUBLIC',
      wingetId: null,
      supported: false,
      mode: 'manual_archive_or_build',
      notes:
        'Distributed as an upstream release ZIP archive rather than an official WinGet package; extract onto a fixed NTFS/ReFS drive and verify SHA-256.',
    },
    {
      component: 'Hopper Disassembler',
      wingetId: null,
      supported: false,
      mode: 'unavailable_on_windows',
      notes:
        'Not supported on Windows 11 (macOS 12+ and supported x86_64 Linux distributions only).',
    },
  ];

  const containerBoundaryNotes = [
    'This workspace runs inside a Linux preview container: native Windows .exe compilation (electron-builder --win) and winget.exe execution must be performed on Windows 11 x64.',
    'Air-gapped Windows 11 hosts without internet access cannot reach winget CDN sources — copy the compiled NSIS/Portable .exe and dependency MSIs directly over offline media.',
    'Keep electron & electron-builder as Windows-host build tools via build-win11-exe.ps1 so the container image stays lean and free of Wine/NSIS bloat.',
  ];

  return {
    installPrereqsWingetPs1,
    electronMainTs,
    electronPreloadTs,
    electronBuilderYml,
    buildWin11ExePs1,
    wingetManifestYaml,
    wingetApplicability,
    containerBoundaryNotes,
  };
}
