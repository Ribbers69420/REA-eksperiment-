import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeJavascriptApplicationSource,
  BINARY_SPECIMENS,
  generateRlEnvironmentPlan,
  hexStringToBytes,
  inspectBinaryHeaderBytes,
  JS_ANALYSIS_SPECIMENS,
} from './rea-static-analyzer';

test('analyzeJavascriptApplicationSource extracts Electron IPC boundaries, API origins, and deterministic Evidence ID', () => {
  const specimen = JS_ANALYSIS_SPECIMENS[0];
  const first = analyzeJavascriptApplicationSource({
    appName: specimen.appName,
    files: specimen.files,
  });
  const second = analyzeJavascriptApplicationSource({
    appName: specimen.appName,
    files: specimen.files,
  });

  assert.equal(first.evidence_id, second.evidence_id);
  assert.match(first.evidence_id, /^ev_[0-9a-f]{32}$/);
  assert.equal(first.analysis_profile.executed_target, false);
  assert.ok(first.electronIpcEdges.some((e) => e.channel === 'clipboard:read-rich-blocks' && e.direction === 'main_handle'));
  assert.ok(first.electronIpcEdges.some((e) => e.channel === 'clipboard:read-rich-blocks' && e.direction === 'renderer_invoke'));
  assert.ok(first.discoveredApiOrigins.includes('https://api.notes-example.internal'));
  assert.ok(first.releaseExposures.some((r) => r.category === 'source_map'));
});

test('analyzeJavascriptApplicationSource flags unsafe Electron flags and hardcoded tokens in release exposure audit', () => {
  const specimen = JS_ANALYSIS_SPECIMENS[1];
  const res = analyzeJavascriptApplicationSource({
    appName: specimen.appName,
    files: specimen.files,
  });

  assert.ok(res.releaseExposures.some((r) => r.category === 'secret_leak' && r.severity === 'high'));
  assert.ok(res.releaseExposures.some((r) => r.category === 'electron_security' && r.severity === 'high'));
  assert.ok(res.modules[0].routes.some((rt) => rt.method === 'GET' && rt.path === '/api/v1/workspaces'));
  assert.ok(res.discoveredApiOrigins.includes('https://sync.example-target.io'));
});

test('inspectBinaryHeaderBytes accurately classifies all 8 built-in specimens and generates hex preview + CLI route', () => {
  const expectedFormats: Record<string, string> = {
    elf64_x64: 'elf',
    pe64_win: 'pe_mz',
    macho_arm64: 'macho',
    wasm_v1: 'wasm',
    gguf_v3: 'gguf',
    esp32_img: 'esp32_image',
    android_dex: 'android_dex',
    godot_pck: 'godot_pck',
  };

  for (const spec of BINARY_SPECIMENS) {
    const rawBytes = hexStringToBytes(spec.hexBytes);
    const res = inspectBinaryHeaderBytes({
      fileName: spec.fileName,
      bytes: rawBytes,
    });
    assert.equal(res.formatId, expectedFormats[spec.id], `Mismatch for ${spec.id}`);
    assert.ok(res.hexPreviewLines.length >= 1);
    assert.ok(res.recommendedCli.includes('rea '));
    assert.match(res.sha256, /^[0-9a-f]{64}$/);
    assert.equal(res.sha256Scope, 'full_file');
    assert.equal(res.originalFileSizeBytes, rawBytes.byteLength);
    assert.equal(res.inspectedBytesCount, rawBytes.byteLength);
    assert.equal(res.isPartialWindowInspected, false);
    assert.match(res.evidence_id, /^ev_[0-9a-f]{24}$/);
    assert.match(res.legacy_evidence_id_v1, /^ev_[0-9a-f]{24}$/);
  }
});

test('generateRlEnvironmentPlan builds complete Web App and Linux Desktop AgentEnv plans', () => {
  const webPlan = generateRlEnvironmentPlan({
    mode: 'web_app',
    envName: 'demo-web-env',
    targetUrlOrApp: 'http://127.0.0.1:3000',
    operations: 'creating and deleting folders',
    browserPath: '/usr/bin/chromium',
    outputDir: '/tmp/demo-web-env',
    harOrCapturePath: './trace.har',
    secretEnvVarName: 'APP_PASSWORD',
    dryRun: true,
  });
  assert.match(webPlan.cliCommand, /rea environment-build "\.\/trace\.har" "\/tmp\/demo-web-env" --name "demo-web-env" --dry-run --json/);
  assert.match(webPlan.agentPrompt, /APP_PASSWORD/);
  assert.equal(JSON.parse(webPlan.mcpSequenceJson)[0].tool, 'capture_browser_scenario');

  const desktopPlan = generateRlEnvironmentPlan({
    mode: 'linux_desktop',
    envName: 'inkscape-env',
    targetUrlOrApp: 'inkscape',
    operations: 'change poster headline',
    browserPath: '/usr/bin/chromium',
    outputDir: '/tmp/inkscape-env',
    harOrCapturePath: '',
    secretEnvVarName: 'APP_PASSWORD',
    dryRun: false,
  });
  assert.match(desktopPlan.cliCommand, /rea capture-desktop-application "inkscape"/);
  assert.equal(JSON.parse(desktopPlan.mcpSequenceJson)[0].tool, 'start_build_computer');
});
