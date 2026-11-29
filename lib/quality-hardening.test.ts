import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DOCTOR_PRESETS,
  OFFLINE_AI_PLATFORMS,
  REA_LATEST_PIN,
  SUPPORTED_CLIENTS,
} from './rea-catalog';
import { buildSetupPlan, parseDoctorDiagnostic } from './rea-engine';
import { generateWin11OfflineBundle } from './win11-offline';
import { generateCrossPlatformInstallers } from './installer-generator';
import {
  DEFAULT_WIN11_BUILDER_STATE,
  generateDirectMcpConfigs,
  generateWin11PowerShell,
  validateWin11Builder,
} from './win11-workbench';
import {
  buildOfflineDiagnosisMarkdown,
  buildOfflineResearchBriefing,
} from './offline-re-advisor';

test('Quality hardening: every declared npm dependency in package.json is installed in node_modules', () => {
  const pkgPath = path.join(process.cwd(), 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  const allDeps = {
    ...(pkg.dependencies ?? {}),
    ...(pkg.devDependencies ?? {}),
  };
  const missing: string[] = [];

  for (const depName of Object.keys(allDeps)) {
    const depDir = path.join(process.cwd(), 'node_modules', ...depName.split('/'));
    if (!fs.existsSync(depDir)) {
      missing.push(depName);
    }
  }

  assert.deepEqual(missing, [], `Missing installed npm dependencies: ${missing.join(', ')}`);
});

test('Quality hardening: all 42 supported AI assistants have unique IDs and generate valid setup + skill plans', () => {
  assert.equal(SUPPORTED_CLIENTS.length, 42, 'Expected full 42-client REA registry');

  const seenIds = new Set<string>();
  for (const client of SUPPORTED_CLIENTS) {
    assert.ok(client.id.trim().length > 0);
    assert.ok(client.name.trim().length > 0);
    assert.ok(!seenIds.has(client.id), `Duplicate client ID: ${client.id}`);
    seenIds.add(client.id);

    const plan = buildSetupPlan({
      hostOs: 'windows_11_x64',
      acquisition: 'npx',
      clients: [client.id],
      allDetected: false,
      includeSkill: true,
      dryRun: true,
      autoApproveYes: false,
      installHopper: false,
      jsonOutput: true,
      accessible: false,
      noColor: false,
      versionPin: REA_LATEST_PIN,
      claudeIsolation: 'global',
      claudeProfileDir: '.claude-rea',
    });

    assert.match(plan.primaryCommand, new RegExp(`--client ${client.id}`));
    assert.ok(!plan.primaryCommand.includes('--skill=false'));
    assert.ok(plan.safetyGuarantees.length >= 3);
  }
});

test('Quality hardening: all 7 offline AI platforms produce complete WinREA bundles and valid manifests', () => {
  assert.equal(OFFLINE_AI_PLATFORMS.length, 7);

  for (const platform of OFFLINE_AI_PLATFORMS) {
    const bundle = generateWin11OfflineBundle({
      systemName: 'WinREA-Core',
      installRoot: 'C:\\WinREA',
      nodeExePath: 'C:\\Program Files\\nodejs\\node.exe',
      ghidraInstallDir: 'C:\\tools\\ghidra_12.2_PUBLIC',
      javaHome: 'C:\\Program Files\\Java\\jdk-25',
      aiPlatform: platform.id,
      ghidraMaxMem: '4G',
      ghidraStartupTimeoutMs: '330000',
      ghidraDecompileTimeoutSec: '60',
      enableStaticJs: true,
      enableRaw6502: true,
      enableDosMz: true,
      strictAirgapFirewallNote: true,
      isolatedProfileName: '.claude-winrea',
    });

    assert.ok(bundle.bootstrapPs1.includes('WinREA'));
    assert.ok(bundle.mcpServerMjs.includes('jsonrpc'));
    assert.ok(bundle.verifyDoctorPs1.length > 0);
    const trimmedConfig = bundle.aiPlatformConfigJson.trim();
    assert.ok(trimmedConfig.length > 0);
    if (trimmedConfig.startsWith('{')) {
      assert.doesNotThrow(
        () => JSON.parse(trimmedConfig),
        `Invalid MCP JSON generated for platform ${platform.id}`
      );
    }
  }
});

test('Quality hardening: Win11 direct stdio MCP and PowerShell generator pass strict validation', () => {
  const validation = validateWin11Builder(DEFAULT_WIN11_BUILDER_STATE);
  assert.equal(validation.errors.length, 0, `Unexpected Win11 builder errors: ${validation.errors.join('; ')}`);

  const mcp = generateDirectMcpConfigs(DEFAULT_WIN11_BUILDER_STATE);
  const parsedMcp = JSON.parse(mcp.mcpConfigJson) as { mcpServers?: { rea?: { command?: string } } };
  assert.ok(parsedMcp.mcpServers?.rea?.command, 'Direct MCP JSON must declare rea server command');
  assert.doesNotThrow(() => JSON.parse(mcp.llamaSnippetJson), 'llama.cpp snippet must be valid JSON');

  const ps = generateWin11PowerShell(DEFAULT_WIN11_BUILDER_STATE);
  assert.match(ps.script, /GHIDRA_INSTALL_DIR/);
  assert.match(ps.script, /JAVA_HOME/);
});

test('Quality hardening: cross-platform installers generate valid Node, Bash, and PowerShell scripts for AI assistant customization', () => {
  const suite = generateCrossPlatformInstallers({
    clients: ['claude_code', 'lm_studio', 'codex', 'cursor'],
    allDetected: false,
    includeSkill: true,
    installHopper: true,
    dryRunFirst: true,
    nonInteractiveYes: false,
    versionPin: REA_LATEST_PIN,
    preferGlobalNpm: true,
    ghidraInstallDir: '/opt/ghidra_12.2_PUBLIC',
    javaHome: '/usr/lib/jvm/jdk-25',
    verifyDoctorAfter: true,
  });

  assert.match(suite.nodeScriptMjs, /rea-agents/);
  assert.match(suite.nodeScriptMjs, /lm_studio/);
  assert.match(suite.posixScriptSh, /\/bin\/ps/);
  assert.match(suite.windowsScriptPs1, /PROCESSOR_ARCHITECTURE/);
});

test('Quality hardening: every Doctor preset parses cleanly and produces host-matched offline diagnostics', () => {
  assert.ok(DOCTOR_PRESETS.length >= 4);

  for (const preset of DOCTOR_PRESETS) {
    const parsed = parseDoctorDiagnostic(preset.payload);
    assert.ok(parsed.findings.length >= 1, `Preset ${preset.id} produced no findings`);

    const md = buildOfflineDiagnosisMarkdown({
      diagnosticInput: preset.payload,
      hostOs: preset.osHint,
      context: 'Quality hardening verification',
    });
    assert.ok(md.includes('## Root-Cause Summary'));
    assert.ok(md.includes('## AI Assistant MCP & Skill Verification'));
  }

  const briefing = buildOfflineResearchBriefing(
    'Customize Claude Code, Codex, Cursor, and LM Studio with reverse-engineer-anything skill and Ghidra 12.2.1'
  );
  assert.ok(briefing.answer.includes('reverse-engineer-anything'));
  assert.ok(briefing.sources.every((s) => s.uri.startsWith('https://')));
});

test('Quality hardening: Tailwind v4 dark mode custom-variant is configured without !important inversion hacks', () => {
  const globalsCss = fs.readFileSync(path.join(process.cwd(), 'app', 'globals.css'), 'utf8');
  assert.match(
    globalsCss,
    /@custom-variant\s+dark\s+\(&:where\(\.dark,\s*\.dark\s+\*\)\);/,
    'app/globals.css must declare Tailwind v4 @custom-variant dark'
  );
  assert.ok(!globalsCss.includes('!important'), 'globals.css must not use brittle !important dark/light inversion overrides');
});
