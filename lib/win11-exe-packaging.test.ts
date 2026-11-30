import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWin11ExePackagingBundle } from './win11-exe-packaging';
import { generateWin11OfflineBundle } from './win11-offline';

test('generateWin11ExePackagingBundle builds hardened Electron + WinGet v1.6.0 artifacts', () => {
  const bundle = generateWin11ExePackagingBundle({
    appName: 'REA Offline Workbench',
    publisherName: 'REA Engineering',
    packageIdentifier: 'REA.Workbench',
    version: '6.10.1',
    loopbackPort: 3000,
    installRoot: 'C:\\WinREA',
    ghidraInstallDir: 'C:\\tools\\ghidra_12.2_PUBLIC',
    javaHome: 'C:\\Program Files\\Java\\jdk-25',
    includeWingetGit: true,
    includePortableTarget: true,
  });

  // Electron desktop security controls
  assert.match(bundle.electronMainTs, /contextIsolation:\s*true/);
  assert.match(bundle.electronMainTs, /sandbox:\s*true/);
  assert.match(bundle.electronMainTs, /nodeIntegration:\s*false/);
  assert.match(bundle.electronMainTs, /webSecurity:\s*true/);
  assert.match(bundle.electronMainTs, /127\.0\.0\.1/);
  assert.match(bundle.electronMainTs, /REA_LOCAL_AUTH_TOKEN/);
  assert.match(bundle.electronMainTs, /setWindowOpenHandler/);
  assert.match(bundle.electronPreloadTs, /contextBridge\.exposeInMainWorld/);

  // electron-builder config (.exe NSIS + Portable)
  assert.match(bundle.electronBuilderYml, /target:\s*nsis/);
  assert.match(bundle.electronBuilderYml, /target:\s*portable/);
  assert.match(bundle.electronBuilderYml, /REA-Workbench-Setup-6\.10\.1\.exe/);
  assert.match(bundle.electronBuilderYml, /\.next\/standalone/);

  // Microsoft WinGet provisioner & v1.6.0 singleton manifest
  assert.match(bundle.installPrereqsWingetPs1, /Get-Command winget\.exe/);
  assert.match(bundle.installPrereqsWingetPs1, /OpenJS\.NodeJS\.LTS/);
  assert.match(bundle.installPrereqsWingetPs1, /EclipseAdoptium\.Temurin\.25\.JDK/);
  assert.match(bundle.installPrereqsWingetPs1, /Microsoft\.VCRedist\.2015\+\.x64/);
  assert.match(bundle.installPrereqsWingetPs1, /Git\.Git/);
  assert.match(bundle.wingetManifestYaml, /ManifestVersion:\s*1\.6\.0/);
  assert.match(bundle.wingetManifestYaml, /PackageIdentifier:\s*REA\.Workbench/);
  assert.match(bundle.wingetManifestYaml, /Architecture:\s*x64/);

  // Build pipeline validates Windows 11 Build >= 22000 & hashes exe into YAML
  assert.match(bundle.buildWin11ExePs1, /BuildNumber -lt 22000/);
  assert.match(bundle.buildWin11ExePs1, /electron-builder --win --x64/);
  assert.match(bundle.buildWin11ExePs1, /winget.*validate --manifest/);

  // Honest applicability boundaries
  assert.ok(bundle.wingetApplicability.some((a) => a.mode === 'winget_exact'));
  assert.ok(bundle.wingetApplicability.some((a) => a.mode === 'unavailable_on_windows'));
  assert.ok(bundle.containerBoundaryNotes.some((n) => n.includes('Linux')));
});

test('generateWin11ExePackagingBundle escapes PowerShell subexpressions and rejects malformed versions/ports', () => {
  const hardened = generateWin11ExePackagingBundle({
    appName: 'REA $(Calc.exe)\r\nApp',
    publisherName: 'Pub "Co"',
    packageIdentifier: 'REA.App;rm -rf /',
    version: 'not-a-semver',
    loopbackPort: 80, // below 1024 -> clamps safely to 3000
    installRoot: 'C:\\WinREA',
    ghidraInstallDir: 'C:\\tools\\$(evil)',
    javaHome: 'C:\\jdk\\$HOME',
    includeWingetGit: false,
    includePortableTarget: false,
  });

  assert.match(hardened.installPrereqsWingetPs1, /`\$\(Calc\.exe\)/);
  assert.match(hardened.installPrereqsWingetPs1, /`\$\(evil\)/);
  assert.match(hardened.installPrereqsWingetPs1, /`\$HOME/);
  assert.match(hardened.wingetManifestYaml, /PackageVersion:\s*6\.10\.1/);
  assert.match(hardened.electronMainTs, /LOOPBACK_PORT = 3000/);
  assert.doesNotMatch(hardened.wingetManifestYaml, /;/);
  assert.doesNotMatch(hardened.electronBuilderYml, /target:\s*portable/);
});

test('win11-offline uses bounded chunked I/O and guarded semver parsing', () => {
  const bundle = generateWin11OfflineBundle({
    systemName: 'WinREA$(whoami)',
    installRoot: 'C:\\WinREA',
    nodeExePath: 'C:\\Program Files\\nodejs\\node.exe',
    ghidraInstallDir: 'C:\\tools\\ghidra_12.2_PUBLIC',
    javaHome: 'C:\\Program Files\\Java\\jdk-25',
    aiPlatform: 'llama_cpp',
    ghidraMaxMem: '2G',
    ghidraStartupTimeoutMs: '330000',
    ghidraDecompileTimeoutSec: '60',
    enableStaticJs: true,
    enableRaw6502: true,
    enableDosMz: true,
    strictAirgapFirewallNote: true,
    isolatedProfileName: '.claude-winrea',
  });

  // No whole-file fs.readFileSync(filePath) OOM risk in generated MCP server
  assert.doesNotMatch(bundle.mcpServerMjs, /fs\.readFileSync\(filePath\)/);
  assert.match(bundle.mcpServerMjs, /MAX_SCAN_BYTES = 4 \* 1024 \* 1024/);
  assert.match(bundle.mcpServerMjs, /fs\.readSync\(fd, chunk/);

  // PowerShell $ escaping and guarded semver regex
  assert.match(bundle.bootstrapPs1, /`\$\(whoami\)/);
  assert.match(bundle.bootstrapPs1, /\$nodeVerRaw -notmatch/);
});
