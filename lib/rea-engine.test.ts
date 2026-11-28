import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSetupPlan,
  evaluateGhidraCompatibility,
  evaluateHopperEligibility,
  parseDoctorDiagnostic,
  validateEngineEnv,
  validateNodeVersion,
} from './rea-engine';
import { DOCTOR_PRESETS, SUPPORTED_CLIENTS } from './rea-catalog';
import { generateWin11OfflineBundle } from './win11-offline';
import { generateCrossPlatformInstallers } from './installer-generator';

test('validateNodeVersion enforces REA 22.23.4+, 24.22.1+, 26.12.1+ and rejects 23/25/prereleases', () => {
  assert.equal(validateNodeVersion('v22.23.4').valid, true);
  assert.equal(validateNodeVersion('22.23.3').valid, false);
  assert.equal(validateNodeVersion('23.11.0').valid, false);
  assert.equal(validateNodeVersion('24.22.1').valid, true);
  assert.equal(validateNodeVersion('24.22.0').valid, false);
  assert.equal(validateNodeVersion('25.1.0').valid, false);
  assert.equal(validateNodeVersion('26.12.0').valid, false);
  assert.equal(validateNodeVersion('26.12.1').valid, true);
  assert.equal(validateNodeVersion('26.13.0-rc.1').valid, false);
});

test('evaluateHopperEligibility handles macOS, supported Linux x86_64, Bazzite, Linux arm64, and Windows 11', () => {
  assert.equal(evaluateHopperEligibility('macos_arm64', 'ubuntu_24_04').automatedInstallSupported, true);
  assert.equal(evaluateHopperEligibility('linux_x86_64', 'ubuntu_24_04').automatedInstallSupported, true);
  assert.equal(evaluateHopperEligibility('linux_x86_64', 'bazzite').automatedInstallSupported, false);
  assert.equal(evaluateHopperEligibility('linux_arm64', 'ubuntu_24_04').automatedInstallSupported, false);
  assert.equal(evaluateHopperEligibility('windows_11_x64', 'ubuntu_24_04').automatedInstallSupported, false);
});

test('evaluateGhidraCompatibility rejects 12.1, flags ghidra-9996 on 12.2.0 x86_64, clears on 12.2.1', () => {
  assert.equal(evaluateGhidraCompatibility('12.1.0', 'windows_11_x64', 'x86_64').admitted, false);
  const v122 = evaluateGhidraCompatibility('12.2.0', 'macos_arm64', 'x86_64');
  assert.equal(v122.admitted, true);
  assert.equal(v122.nativeDecompilerStatus, 'build_required');
  assert.ok(v122.knownDefects.some((d) => d.id === 'ghidra-9996'));

  const v1221 = evaluateGhidraCompatibility('12.2.1', 'windows_11_x64', 'x86_64');
  assert.equal(v1221.admitted, true);
  assert.equal(v1221.nativeDecompilerStatus, 'bundled');
  assert.equal(v1221.knownDefects.some((d) => d.id === 'ghidra-9996'), false);

  const arm = evaluateGhidraCompatibility('12.2.1', 'macos_arm64', 'arm64');
  assert.ok(arm.knownDefects.some((d) => d.id === 'ghidra-10154'));
});

test('validateEngineEnv enforces timeout bounds, compiler spec language dependency, and checkpoint exclusions', () => {
  const badRes = validateEngineEnv({
    hostOs: 'windows_11_x64',
    provider: 'ghidra',
    ghidraInstallDir: 'C:\\tools\\ghidra_12.2_PUBLIC',
    javaHome: 'C:\\Program Files\\Java\\jdk-25',
    ghidraStartupTimeoutMs: '0',
    ghidraDecompileTimeoutSec: '9999999',
    ghidraMaxMem: '2G',
    ghidraReuseMode: 'checkpoint',
    ghidraCheckpointDir: 'C:\\checkpoints',
    ghidraCheckpointSaveWaitMs: '10',
    ghidraProjectPath: '',
    ghidraProgramName: '',
    ghidraLanguageId: '',
    ghidraCompilerSpecId: 'borlandcpp',
    ghidraSeedFile: '',
    ghidraDisabledAnalyzers: '',
    hopperLauncherPath: '',
    hopperStartupTimeoutMs: '120000',
    hopperDemoDialogTimeoutMs: '10000',
    hopperLoaderArgsJson: '',
  });
  assert.equal(badRes.valid, false);
  assert.ok(badRes.issues.some((i) => i.field === 'REA_GHIDRA_STARTUP_TIMEOUT_MS'));
  assert.ok(badRes.issues.some((i) => i.field === 'REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS'));
  assert.ok(badRes.issues.some((i) => i.field === 'REA_GHIDRA_COMPILER_SPEC_ID'));
  assert.ok(badRes.issues.some((i) => i.field === 'REA_GHIDRA_CHECKPOINT_DIR'));
  assert.ok(badRes.issues.some((i) => i.field === 'REA_GHIDRA_CHECKPOINT_SAVE_WAIT_MS'));

  const goodHopper = validateEngineEnv({
    hostOs: 'macos_arm64',
    provider: 'hopper',
    ghidraInstallDir: '',
    javaHome: '',
    ghidraStartupTimeoutMs: '',
    ghidraDecompileTimeoutSec: '',
    ghidraMaxMem: '2G',
    ghidraReuseMode: 'fresh',
    ghidraCheckpointDir: '',
    ghidraCheckpointSaveWaitMs: '',
    ghidraProjectPath: '',
    ghidraProgramName: '',
    ghidraLanguageId: '',
    ghidraCompilerSpecId: '',
    ghidraSeedFile: '',
    ghidraDisabledAnalyzers: '',
    hopperLauncherPath: '/Applications/Hopper Disassembler v6.app/Contents/MacOS/hopper',
    hopperStartupTimeoutMs: '180000',
    hopperDemoDialogTimeoutMs: '15000',
    hopperLoaderArgsJson: '["-l","Mach-O"]',
  });
  assert.equal(goodHopper.valid, true);
  assert.equal(goodHopper.envMap.HOPPER_LOADER_ARGS_JSON, '["-l","Mach-O"]');
});

test('buildSetupPlan generates CLI flags, Claude PowerShell profile block, and client minimum-version warnings', () => {
  assert.equal(SUPPORTED_CLIENTS.length, 42);
  const plan = buildSetupPlan({
    hostOs: 'windows_11_x64',
    acquisition: 'npx',
    clients: ['claude_code', 'codex', 'zed'],
    allDetected: false,
    includeSkill: false,
    dryRun: true,
    autoApproveYes: false,
    installHopper: true,
    jsonOutput: true,
    accessible: false,
    noColor: false,
    versionPin: '6.10.1',
    claudeIsolation: 'separate_profile',
    claudeProfileDir: '.claude-rea',
  });
  assert.match(plan.primaryCommand, /CLAUDE_CONFIG_DIR/);
  assert.match(plan.primaryCommand, /--client claude_code --client codex --client zed/);
  assert.match(plan.primaryCommand, /--skill=false/);
  assert.match(plan.primaryCommand, /--dry-run/);
  assert.ok(plan.warnings.some((w) => w.includes('Zed')));
  assert.ok(plan.warnings.some((w) => w.includes('--install-hopper')));
});

test('parseDoctorDiagnostic extracts exact failure classes for all 4 presets', () => {
  for (const preset of DOCTOR_PRESETS) {
    const parsed = parseDoctorDiagnostic(preset.payload);
    assert.ok(parsed.findings.length > 0, `Preset ${preset.id} produced no findings`);
  }
  const winNpx = parseDoctorDiagnostic(DOCTOR_PRESETS[0].payload);
  assert.ok(winNpx.findings.some((f) => f.code === 'npx_incomplete_cache_5259'));

  const tcc = parseDoctorDiagnostic(DOCTOR_PRESETS[2].payload);
  assert.ok(tcc.findings.some((f) => f.code === 'apple_events_authorization'));
});

test('generateWin11OfflineBundle and generateCrossPlatformInstallers produce complete scripts', () => {
  const bundle = generateWin11OfflineBundle({
    systemName: 'WinREA-Core',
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
  assert.match(bundle.bootstrapPs1, /\$build -lt 22000/);
  assert.match(bundle.bootstrapPs1, /icacls/);
  assert.match(bundle.mcpServerMjs, /jsonrpc/);
  assert.match(bundle.aiPlatformConfigJson, /winrea-core-server\.mjs/);

  const installers = generateCrossPlatformInstallers({
    clients: ['claude_code', 'codex'],
    allDetected: false,
    includeSkill: true,
    installHopper: false,
    dryRunFirst: true,
    nonInteractiveYes: false,
    versionPin: '6.10.1',
    preferGlobalNpm: true,
    ghidraInstallDir: '/opt/ghidra_12.2_PUBLIC',
    javaHome: '/usr/lib/jvm/jdk-25',
    verifyDoctorAfter: true,
  });
  assert.match(installers.nodeScriptMjs, /process\.platform/);
  assert.match(installers.nodeScriptMjs, /--dry-run/);
  assert.match(installers.posixScriptSh, /\/bin\/ps/);
  assert.match(installers.windowsScriptPs1, /PROCESSOR_ARCHITECTURE/);
});
