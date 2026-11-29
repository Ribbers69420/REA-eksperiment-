import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOfflineDiagnosisMarkdown,
  buildOfflineResearchBriefing,
} from './offline-re-advisor';
import { DOCTOR_PRESETS } from './rea-catalog';

test('buildOfflineDiagnosisMarkdown parses Windows #5259 preset and returns PowerShell steps', () => {
  const winPreset = DOCTOR_PRESETS.find((p) => p.id === 'win11_npx_5259');
  assert.ok(winPreset, 'win11_npx_5259 preset should exist');

  const md = buildOfflineDiagnosisMarkdown({
    diagnosticInput: winPreset.payload,
    hostOs: 'windows_11_x64',
    context: 'Air-gapped Windows 11 host with LM Studio and custom MCP skill',
  });

  assert.match(md, /npx_incomplete_cache_5259/);
  assert.match(md, /9a4f1b2c8e7d3a10/);
  assert.match(md, /```powershell/);
  assert.match(md, /reverse-engineer-anything/);
  assert.match(md, /binary_session/);
});

test('buildOfflineDiagnosisMarkdown handles macOS Ghidra arm64 decompiler & POSIX bash commands', () => {
  const macPreset = DOCTOR_PRESETS.find((p) => p.id === 'ghidra_arm64_decompiler');
  assert.ok(macPreset, 'ghidra_arm64_decompiler preset should exist');

  const md = buildOfflineDiagnosisMarkdown({
    diagnosticInput: macPreset.payload,
    hostOs: 'macos_arm64',
  });

  assert.match(md, /native_decompiler_missing/);
  assert.match(md, /ghidra-9996/);
  assert.match(md, /ghidra-10154/);
  assert.match(md, /```bash/);
  assert.match(md, /mac_arm_64/);
});

test('buildOfflineDiagnosisMarkdown safely normalizes unknown hostOs values', () => {
  const md = buildOfflineDiagnosisMarkdown({
    diagnosticInput: 'EOVERRIDE workspace conflict detected',
    hostOs: 'untrusted-os-value',
  });

  assert.match(md, /npm_eoverride_3690/);
  assert.match(md, /Windows 11 \(x64\)/);
});

test('buildOfflineResearchBriefing answers Ghidra + AI assistant customization queries with safe https sources', () => {
  const result = buildOfflineResearchBriefing(
    'How do Ghidra 12.2.1 (#9996, #10154) and llama.cpp / LM Studio stdio MCP work for AI assistant reverse engineering on Windows 11?'
  );

  assert.match(result.answer, /ghidra-9996/);
  assert.match(result.answer, /ghidra-10154/);
  assert.match(result.answer, /llama\.cpp/);
  assert.match(result.answer, /LM Studio/);
  assert.match(result.answer, /reverse-engineer-anything/);
  assert.ok(result.sources.length >= 4);
  for (const src of result.sources) {
    assert.ok(src.uri.startsWith('https://'), `Expected https URI, got ${src.uri}`);
  }
});

test('buildOfflineResearchBriefing handles Hopper & tracked issue queries', () => {
  const result = buildOfflineResearchBriefing(
    'Check status of issues #5259, #7018, #3690 and Hopper PGP fingerprint on Linux'
  );

  assert.match(result.answer, /#5259/);
  assert.match(result.answer, /#7018/);
  assert.match(result.answer, /#3690/);
  assert.match(result.answer, /7C2D73BAFAF5B9A710A69DA1A26DF815099B1BCD/);
  assert.ok(result.sources.some((s) => s.uri.includes('hopperapp.com')));
});
