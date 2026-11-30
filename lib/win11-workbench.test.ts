import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WIN11_BUILDER_STATE,
  OFFLINE_CHECKLIST_STEPS,
  WIN11_COMPAT_MATRIX,
  exportChecklistToMarkdown,
  generateDirectMcpConfigs,
  generateNpx5259Recovery,
  generateWin11PowerShell,
  validateWin11Builder,
} from './win11-workbench';

test('WIN11_COMPAT_MATRIX and OFFLINE_CHECKLIST_STEPS contain complete documented items', () => {
  assert.equal(WIN11_COMPAT_MATRIX.length, 11);
  assert.equal(OFFLINE_CHECKLIST_STEPS.length, 7);
  const md = exportChecklistToMarkdown(OFFLINE_CHECKLIST_STEPS, { step_node: true });
  assert.match(md, /- \[x\] \*\*1\. Install Node\.js/);
  assert.match(md, /- \[ \] \*\*2\. Install 64-bit full JDK/);
});

test('validateWin11Builder flags invalid timeouts, orphan compiler spec, bad analyzers, and client advisories', () => {
  const clean = validateWin11Builder(DEFAULT_WIN11_BUILDER_STATE);
  assert.equal(clean.errors.length, 0);

  const bad = validateWin11Builder({
    ...DEFAULT_WIN11_BUILDER_STATE,
    startupTimeout: '0',
    decompileTimeout: '3000000',
    cspecId: 'borlandcpp',
    langId: '',
    disabledAnalyzers: 'ValidAnalyzer, !bad-start',
    maxMem: 'CUSTOM',
    customMem: 'not-a-heap',
    clientTarget: 'claude_desktop',
    mcpMaxBytes: '512',
  });
  assert.equal(bad.invalidFields.startupTimeout, true);
  assert.equal(bad.invalidFields.decompileTimeout, true);
  assert.equal(bad.invalidFields.cspecId, true);
  assert.equal(bad.invalidFields.disabledAnalyzers, true);
  assert.equal(bad.invalidFields.customMem, true);
  assert.equal(bad.invalidFields.mcpMaxBytes, true);
  assert.ok(bad.errors.length >= 5);
  assert.ok(bad.warnings.some((w) => w.includes('MSIX')));
});

test('generateWin11PowerShell produces valid scripts for all 4 scope workflow modes', () => {
  const std = generateWin11PowerShell({ ...DEFAULT_WIN11_BUILDER_STATE, scopeMode: 'standard' });
  assert.equal(std.filename, 'rea-win11-session.ps1');
  assert.match(std.script, /doctor --provider ghidra --json/);
  assert.match(std.script, /setup --client claude_code --dry-run --json/);

  const prof = generateWin11PowerShell({
    ...DEFAULT_WIN11_BUILDER_STATE,
    scopeMode: 'claude_profile',
    claudeProfileDir: '.claude-winrea',
  });
  assert.equal(prof.filename, 'rea-claude-isolated-profile.ps1');
  assert.match(prof.script, /try \{/);
  assert.match(prof.script, /Join-Path \$HOME "\.claude-winrea"/);
  assert.match(prof.script, /finally \{/);

  const local = generateWin11PowerShell({
    ...DEFAULT_WIN11_BUILDER_STATE,
    scopeMode: 'project_local',
    projectDir: 'C:\\work\\target',
  });
  assert.equal(local.filename, 'rea-claude-local-project.ps1');
  assert.match(local.script, /Remove-Item Env:CLAUDE_CONFIG_DIR/);
  assert.match(local.script, /claude mcp add --scope local/);

  const src = generateWin11PowerShell({
    ...DEFAULT_WIN11_BUILDER_STATE,
    scopeMode: 'source_checkout',
    checkoutDir: 'C:\\src\\rea',
  });
  assert.equal(src.filename, 'rea-offline-source-build.ps1');
  assert.match(src.script, /npm run build:cached/);
  assert.match(src.script, /--skill-client claude_code --dry-run --json/);
});

test('generateDirectMcpConfigs syncs Ghidra env and REA_MCP_* overrides into JSON and llama.cpp', () => {
  const out = generateDirectMcpConfigs({
    ...DEFAULT_WIN11_BUILDER_STATE,
    includeGhidraEnv: true,
    mcpProvider: 'ghidra',
    mcpSchemaProfile: 'compact',
    mcpMaxBytes: '65536',
    mcpToolFamilies: 'inventory,decompile',
  });

  const parsedMcp = JSON.parse(out.mcpConfigJson);
  assert.equal(parsedMcp.mcpServers.rea.command, 'C:\\Program Files\\nodejs\\node.exe');
  assert.equal(parsedMcp.mcpServers.rea.env.REA_ANALYSIS_PROVIDER, 'ghidra');
  assert.equal(parsedMcp.mcpServers.rea.env.REA_MCP_OUTPUT_SCHEMA_PROFILE, 'compact');
  assert.equal(parsedMcp.mcpServers.rea.env.REA_MCP_MAX_RESPONSE_BYTES, '65536');
  assert.equal(parsedMcp.mcpServers.rea.env.REA_MCP_TOOL_FAMILIES, 'inventory,decompile');

  const parsedLlama = JSON.parse(out.llamaSnippetJson);
  assert.equal(parsedLlama.transport, 'stdio');
  assert.equal(parsedLlama.env.GHIDRA_HEADLESS_MAXMEM, '2G');

  const noGhidra = generateDirectMcpConfigs({
    ...DEFAULT_WIN11_BUILDER_STATE,
    includeGhidraEnv: false,
  });
  const parsedNoEnv = JSON.parse(noGhidra.mcpConfigJson);
  assert.equal(parsedNoEnv.mcpServers.rea.env, undefined);
});

test('generateNpx5259Recovery sanitizes cache keys and generates targeted rm command', () => {
  const cmd = generateNpx5259Recovery('abc123_def; rm -rf /');
  assert.match(cmd, /npm\.cmd cache npx rm abc123_defrm-rf/);
  assert.doesNotMatch(cmd, /;/);
});

test('psQuote escapes PowerShell subexpressions and rejects unsafe clientTarget strings', () => {
  const malicious = generateWin11PowerShell({
    ...DEFAULT_WIN11_BUILDER_STATE,
    ghidraDir: 'C:\\tools\\$(Calc.exe)`n"; Start-Process calc',
    clientTarget: 'claude_code; rm -rf /',
  });
  assert.match(malicious.script, /`\$\(Calc\.exe\)``n`"/);
  assert.doesNotMatch(malicious.script, /--client claude_code;/);
  assert.match(malicious.script, /--client claude_coderm-rf/);

  const validation = validateWin11Builder({
    ...DEFAULT_WIN11_BUILDER_STATE,
    clientTarget: 'claude_code; bad',
  });
  assert.equal(validation.invalidFields.clientTarget, true);
  assert.ok(validation.errors.some((e) => e.includes('--client')));
});

