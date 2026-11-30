export type CompatStatus = 'supported' | 'experimental_p0' | 'unavailable';

export interface Win11CompatRow {
  id: string;
  component: string;
  status: CompatStatus;
  statusLabel: string;
  details: string;
}

export interface GhidraDefectInfo {
  id: string;
  severity: 'amber' | 'red';
  title: string;
  summary: string;
  statusNote: string;
}

export interface OfflineChecklistStep {
  id: string;
  title: string;
  description: string;
  command: string;
}

export type ScopeWorkflowMode =
  | 'standard'
  | 'claude_profile'
  | 'project_local'
  | 'source_checkout';

export interface Win11BuilderState {
  scopeMode: ScopeWorkflowMode;
  nodePath: string;
  reaScript: string;
  ghidraDir: string;
  javaHome: string;
  maxMem: string;
  customMem: string;
  startupTimeout: string;
  decompileTimeout: string;
  disabledAnalyzers: string;
  langId: string;
  cspecId: string;
  clientTarget: string;
  claudeProfileDir: string;
  projectDir: string;
  checkoutDir: string;
  includeGhidraEnv: boolean;
  mcpProvider: '' | 'ghidra';
  mcpSchemaProfile: string;
  mcpMaxBytes: string;
  mcpToolFamilies: string;
}

export interface Win11BuilderValidation {
  errors: string[];
  warnings: string[];
  invalidFields: Record<string, boolean>;
}

export interface GeneratedPowerShellOutput {
  filename: string;
  script: string;
}

export interface GeneratedMcpConfigs {
  mcpConfigJson: string;
  llamaSnippetJson: string;
}

export interface ClientMinReleaseGroup {
  versionBadge: string;
  tone: 'emerald' | 'cyan' | 'amber';
  clientIds: string[];
  notes: string;
}

export interface TroubleshootingTopic {
  id: string;
  badge: string;
  badgeTone: 'cyan' | 'red' | 'amber' | 'emerald';
  title: string;
  searchKeywords: string;
  defaultOpen?: boolean;
}

export const DEFAULT_WIN11_BUILDER_STATE: Win11BuilderState = {
  scopeMode: 'standard',
  nodePath: 'C:\\Program Files\\nodejs\\node.exe',
  reaScript: 'C:\\tools\\rea\\scripts\\rea.mjs',
  ghidraDir: 'C:\\tools\\ghidra_12.2_PUBLIC',
  javaHome: 'C:\\Program Files\\Java\\jdk-25',
  maxMem: '2G',
  customMem: '6G',
  startupTimeout: '330000',
  decompileTimeout: '',
  disabledAnalyzers: '',
  langId: '',
  cspecId: '',
  clientTarget: 'claude_code',
  claudeProfileDir: '.claude-rea',
  projectDir: 'C:\\projects\\my-analysis-project',
  checkoutDir: 'C:\\tools\\rea',
  includeGhidraEnv: true,
  mcpProvider: '',
  mcpSchemaProfile: '',
  mcpMaxBytes: '',
  mcpToolFamilies: '',
};

export const WIN11_COMPAT_MATRIX: Win11CompatRow[] = [
  {
    id: 'node_runtime',
    component: 'Node.js Runtime',
    status: 'supported',
    statusLabel: 'Supported',
    details:
      'Requires 22.x (>=22.23.4), 24.x (>=24.22.1), or 26.12.1+. Uses its bundled npm and never auto-upgrades Node.js or npm.',
  },
  {
    id: 'bun_runtime',
    component: 'Bun Runtime',
    status: 'supported',
    statusLabel: 'Supported',
    details:
      'Requires Bun >=1.2.17 for global updates (`bun info`). On Windows, Job Objects cap each JS helper at its heap budget + 512 MiB reserve (requires bundled Windows native artifact). CI tests Node.js only.',
  },
  {
    id: 'ghidra_p0',
    component: 'Ghidra 12.x (>=12.2) + JDK 25+',
    status: 'experimental_p0',
    statusLabel: 'Experimental P0',
    details:
      'Requires Ghidra 12.2+ (12.1 rejected due to 4-arg PrototypeModel.getStorageLocations), 64-bit full JDK matching application.java.min/max with javac.exe, and os\\win_x86_64 decompiler. Exposes 27 read-only operations (15 inventory/search + 12 function analysis).',
  },
  {
    id: 'binary_formats',
    component: 'Admitted Binary Formats (Win P0)',
    status: 'supported',
    statusLabel: 'Supported',
    details:
      'Native x86, x86-64, ARMNT (Thumb-2), and ARM64 PE applications/DLLs, DOS MZ executables, and explicitly selected raw NMOS 6502 images (entry at file offset 0) on fixed local NTFS/ReFS volumes.',
  },
  {
    id: 'static_js',
    component: 'Static JS / Electron Analysis',
    status: 'supported',
    statusLabel: 'Supported',
    details:
      'Complete static analysis via CLI (`rea analyze-javascript-application PATH --json`) or MCP. Produces full Evidence without Ghidra, JDK, or any native reverse-engineering engine.',
  },
  {
    id: 'win_security',
    component: 'Windows Security & Isolation',
    status: 'supported',
    statusLabel: 'Built-in (npm)',
    details:
      'The npm release bundles native Windows Job Object process ownership, private owner-only runtime DACLs, handle-based path validation, and authenticated IPv4 loopback transport with a private bearer descriptor.',
  },
  {
    id: 'hopper',
    component: 'Hopper Disassembler',
    status: 'unavailable',
    statusLabel: 'Not on Windows',
    details:
      'Available only on macOS 12+ and supported Linux x86_64 distributions. `rea setup` never offers Hopper installation on Windows.',
  },
  {
    id: 'ghidra_edits',
    component: 'Ghidra Editing / Annotation',
    status: 'unavailable',
    statusLabel: 'Not on Win P0',
    details:
      '`annotate_native_function`, `set_address_name`, and `set_addresses_names` are Linux/macOS only. Windows P0 is strictly read-only; GUI controls require Hopper.',
  },
  {
    id: 'checkpoints',
    component: 'Auto-Checkpoints (REA_GHIDRA_CHECKPOINT_DIR)',
    status: 'unavailable',
    statusLabel: 'POSIX Only',
    details:
      'Automatic `.gzf` Program checkpointing is unsupported on Windows (Linux/macOS only). Do not set this variable in Windows environments.',
  },
  {
    id: 'gpr_reuse',
    component: 'Existing .gpr Project Reuse (REA_GHIDRA_PROJECT_PATH)',
    status: 'unavailable',
    statusLabel: 'POSIX Only',
    details:
      'Opening existing `.gpr`/`.rep` projects is POSIX-only. Windows P0 always performs a fresh ephemeral import.',
  },
  {
    id: 'blocked_runtimes',
    component: 'Other Raw CPU Families & Node 23/25',
    status: 'unavailable',
    statusLabel: 'Blocked',
    details:
      'Raw CPU families other than NMOS 6502 are declined on Windows P0. Node.js 23.x, 25.x, earlier 26.x releases, and prereleases are unsupported.',
  },
];

export const GHIDRA_KNOWN_DEFECTS: GhidraDefectInfo[] = [
  {
    id: 'ghidra-9996',
    severity: 'amber',
    title: 'Clang -O0 x86-64 switch tables (case labels > 0)',
    summary:
      'Applies when Ghidra application.version is 12.2 / 12.2.0 (including suffixes). Clang -O0 x86-64 switch statements with case labels starting above 0 can lose jump-table flow references and produce incomplete decompilation.',
    statusNote:
      'Fixed in commit c93917a622211349998f641de54cfdbe0e0e5bee — automatically cleared on parsed 12.2.1+ and later. Attached only to x86-64 targets (or unknown architecture).',
  },
  {
    id: 'ghidra-10154',
    severity: 'red',
    title: 'AArch64 byte-offset switch bounded by `and #0xff`',
    summary:
      'Applies to all admitted Ghidra builds (including 12.2.1). An AArch64 byte-offset switch bounded only by `and #0xff` (e.g. optimized Swift enum switches) loses its jump table and stops function body recovery at the indirect branch.',
    statusNote:
      'Open without fix commit or milestone. Compare-bounded byte switches still recover. Attached to arm64 / arm64_32 targets (or unknown architecture).',
  },
];

export const GHIDRA_DEFECT_EXEMPT_OPS = [
  'read_bytes',
  'search_strings',
  'list_strings',
  'list_names',
  'list_segments',
  'inspect_native_load_image',
  'inspect_native_data_type',
  'address lookups',
  'renames',
  'health',
];

export const OFFLINE_CHECKLIST_STEPS: OfflineChecklistStep[] = [
  {
    id: 'step_node',
    title: '1. Install Node.js (22.23.4+, 24.22.1+, or 26.12.1+) on a fixed local NTFS/ReFS drive',
    description:
      'Avoid Node.js 23, 25, earlier 26.x versions, and prereleases. Verify the installed version in PowerShell immediately after installation.',
    command: 'node --version; npm --version',
  },
  {
    id: 'step_jdk',
    title: '2. Install 64-bit full JDK 25+ and record JAVA_HOME',
    description:
      'The JDK must match Ghidra application.java.min/max (Ghidra 12.2 requires JDK 25+), include javac.exe, and match the host x64 architecture without emulation.',
    command: '"C:\\Program Files\\Java\\jdk-25\\bin\\javac.exe" -version',
  },
  {
    id: 'step_ghidra',
    title: '3. Extract Ghidra 12.2+ PUBLIC onto a fixed local NTFS/ReFS disk',
    description:
      'Extract to e.g. C:\\tools\\ghidra_12.2_PUBLIC. Verify that support\\analyzeHeadless.bat and the native decompiler at Ghidra\\Features\\Decompiler\\os\\win_x86_64\\decompile.exe exist.',
    command:
      'Test-Path "C:\\tools\\ghidra_12.2_PUBLIC\\support\\analyzeHeadless.bat"; Test-Path "C:\\tools\\ghidra_12.2_PUBLIC\\Ghidra\\Features\\Decompiler\\os\\win_x86_64\\decompile.exe"',
  },
  {
    id: 'step_rea_install',
    title: '4. Install rea-agents permanently (eliminate npx for offline operation)',
    description:
      'Use either a global npm install (includes the prebuilt Windows native security module) or a local source checkout (npm ci + npm run build:cached + Windows x64 native addon from native/windows/README.md).',
    command: 'npm install --global rea-agents',
  },
  {
    id: 'step_claude_quit',
    title: '5. Quit Claude Desktop completely and check MSIX AppData redirection',
    description:
      'A running Claude Desktop app can overwrite its config from memory and erase REA. Fully quit from the system tray. On Windows, REA refuses writes diverted by MSIX AppData redirection.',
    command: 'Get-Process -Name "Claude" -ErrorAction SilentlyContinue',
  },
  {
    id: 'step_doctor',
    title: '6. Run rea doctor --json and rea providers --json (read-only validation)',
    description:
      'Verify Node/Bun runtime, Ghidra 12.2+, 64-bit full JDK, and Windows P0 provider readiness before writing any client config files.',
    command: 'rea doctor --provider ghidra --json; rea providers --json',
  },
  {
    id: 'step_setup_dryrun',
    title: '7. Preview rea setup --dry-run (or direct-path MCP JSON) and verify backups',
    description:
      'Review exact file paths and direct launcher commands without npx. Approved writes preserve .rea.backup and create verified .rea.backup.<sha256>.recovery snapshots.',
    command: 'rea setup --client claude_code --dry-run --json',
  },
];

export const CLIENT_MIN_RELEASE_GROUPS: ClientMinReleaseGroup[] = [
  {
    versionBadge: 'Base / All',
    tone: 'emerald',
    clientIds: [
      'claude_code',
      'claude_desktop',
      'codex',
      'cursor',
      'codebuddy',
      'cline',
      'gemini_cli',
      'windsurf',
      'devin',
      'opencode',
      'antigravity',
      'copilot_cli',
      'commandcode',
      'qwen_code',
      'vscode',
      'grok_build',
      'omp',
      'pi',
      'hermes',
    ],
    notes:
      'Fully quit Claude Desktop before setup. Codex & Grok Build receive startup_timeout_sec = 30 if no positive timeout exists.',
  },
  {
    versionBadge: '>= 6.5.0',
    tone: 'cyan',
    clientIds: ['droid', 'dsh', 'kimi', 'qoder', 'trae', 'workbuddy', 'zcode'],
    notes:
      'Requires rea-agents@6.5.0 or newer. DeepSeek Harness (dsh) preserves !!js tags unevaluated.',
  },
  {
    versionBadge: '>= 6.8.0',
    tone: 'cyan',
    clientIds: ['freebuff'],
    notes: 'Older releases reject --client freebuff as unsupported.',
  },
  {
    versionBadge: '> 6.8.0',
    tone: 'amber',
    clientIds: ['lm_studio'],
    notes: 'Requires a release newer than 6.8.0 (e.g. 6.9.0+ / 6.10.1).',
  },
  {
    versionBadge: '> 6.9.0',
    tone: 'amber',
    clientIds: [
      'cline_vscode',
      'cline_vscode_insiders',
      'cline_vscodium',
      'cline_cursor',
      'cline_windsurf',
      'kiro',
      'mastracode',
      'zed',
      'amp',
      'mcporter',
      'fx',
      'junie',
      'goose',
      'kilo',
    ],
    notes:
      'Requires a release newer than 6.9.0. fx follows FX_HOME (rejects . / ..). kilo never edits KILO_CONFIG_CONTENT. mcporter is manual --client only.',
  },
];

export const TROUBLESHOOTING_TOPICS: TroubleshootingTopic[] = [
  {
    id: 'scoped_doctor',
    badge: 'Diagnostics',
    badgeTone: 'cyan',
    title: 'Scoped rea doctor commands & live MCP binary_session',
    searchKeywords:
      'doctor scoped provider ghidra client skill filter-output binary_session tool_availability rea_log_level healthy diagnostics analyze-javascript-application',
    defaultOpen: true,
  },
  {
    id: 'npx_5259',
    badge: 'Issue #5259',
    badgeTone: 'red',
    title: 'Recover corrupted _npx cache entry (ERR_MODULE_NOT_FOUND)',
    searchKeywords:
      'npx err_module_not_found 5259 cache key npm.cmd modelcontextprotocol index.mjs index.cjs windows security defender recovery',
    defaultOpen: true,
  },
  {
    id: 'msix_backups',
    badge: 'MSIX & Backups',
    badgeTone: 'amber',
    title: 'Claude Desktop MSIX AppData redirection, .rea.backup & transactional rollback',
    searchKeywords:
      'claude desktop msix appdata redirection backup recovery sha256 hard link symlink enotdir unmanaged conflict rollback foreign launcher',
  },
  {
    id: 'eoverride_3690',
    badge: 'Issue #3690',
    badgeTone: 'amber',
    title: 'npm workspace EOVERRIDE failure before REA even starts',
    searchKeywords:
      'npm workspace eoverride 3690 npx global installation direct launcher working directory package.json overrides',
  },
  {
    id: 'update_uninstall',
    badge: 'Maintenance',
    badgeTone: 'cyan',
    title: 'rea update, rea uninstall, and --purge-data preservation rules',
    searchKeywords:
      'update uninstall purge-data rea.json evidence captures kuna cache bun 1.2.17 ignore-scripts scope local',
  },
  {
    id: 'win_verify_lanes',
    badge: 'Verification',
    badgeTone: 'emerald',
    title: 'Windows Ghidra verification lanes & first-request timeouts',
    searchKeywords:
      'verify:ghidra:windows verify:ghidra:windows:package timeout update_analysis_settings open_binary lazy 330000 decompile 2147483',
  },
];

export function exportChecklistToMarkdown(
  steps: OfflineChecklistStep[],
  checkedState: Record<string, boolean>
): string {
  const lines = [
    '# REA Offline & Air-Gap Checklist (Windows 11 x64)',
    '',
    'Generated locally from REA Offline Workbench — Windows 11 Edition.',
    '',
  ];
  for (const step of steps) {
    const mark = checkedState[step.id] ? 'x' : ' ';
    lines.push(`- [${mark}] **${step.title}**`);
    lines.push(`  - ${step.description}`);
    lines.push(`  - PowerShell: \`${step.command}\``);
  }
  return lines.join('\n');
}

export function getEffectiveMaxMem(state: Win11BuilderState): string {
  return state.maxMem === 'CUSTOM' ? state.customMem.trim() || '2G' : state.maxMem;
}

export function psQuote(val: string): string {
  const clean = String(val || '').replace(/[\0\r\n]/g, ' ');
  return `"${clean.replace(/`/g, '``').replace(/\$/g, '`$').replace(/"/g, '`"')}"`;
}

export function sanitizeClientTarget(raw: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || 'claude_code';
}

export function validateWin11Builder(state: Win11BuilderState): Win11BuilderValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const invalidFields: Record<string, boolean> = {};

  const startupTrim = state.startupTimeout.trim();
  if (startupTrim !== '') {
    const st = Number(startupTrim);
    if (!/^\d+$/.test(startupTrim) || st < 1 || st > 2147483647) {
      errors.push(
        'REA_GHIDRA_STARTUP_TIMEOUT_MS must be an integer between 1 and 2,147,483,647 ms (invalid values fail startup validation).'
      );
      invalidFields.startupTimeout = true;
    }
  }

  const decompileTrim = state.decompileTimeout.trim();
  if (decompileTrim !== '') {
    const dt = Number(decompileTrim);
    if (!/^\d+$/.test(decompileTrim) || dt < 1 || dt > 2147483) {
      errors.push(
        'REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS must be an integer between 1 and 2,147,483 seconds (prevents 32-bit ms overflow in Ghidra).'
      );
      invalidFields.decompileTimeout = true;
    }
  }

  if (state.cspecId.trim() && !state.langId.trim()) {
    errors.push(
      'REA_GHIDRA_COMPILER_SPEC_ID requires REA_GHIDRA_LANGUAGE_ID to also be set — otherwise setup and doctor block execution.'
    );
    invalidFields.cspecId = true;
  }

  if (state.langId.trim()) {
    warnings.push(
      `REA_GHIDRA_LANGUAGE_ID ("${state.langId.trim()}") applies to ALL Ghidra imports in this server until restart. DOS, raw, DOL, and PSP opens are rejected, and processor is not verified against the binary header.`
    );
  }

  if (state.disabledAnalyzers.trim()) {
    const names = state.disabledAnalyzers
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length > 32) {
      errors.push('REA_GHIDRA_DISABLED_ANALYZERS permits at most 32 analyzer names.');
      invalidFields.disabledAnalyzers = true;
    }
    const badName = names.find(
      (n) => n.length > 120 || !/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(n)
    );
    if (badName) {
      errors.push(
        `Invalid analyzer name in REA_GHIDRA_DISABLED_ANALYZERS: "${badName}". Must start with alphanumeric and contain only letters, digits, spaces, ., _, - (max 120 chars).`
      );
      invalidFields.disabledAnalyzers = true;
    }
  }

  if (state.maxMem === 'CUSTOM' && !/^\d+[KMGkmg]$/.test(state.customMem.trim())) {
    warnings.push(
      'GHIDRA_HEADLESS_MAXMEM should be a valid JVM heap string (e.g. 512M, 1536M, or 6G), otherwise Java fails to start.'
    );
    invalidFields.customMem = true;
  }

  const maxBytesTrim = state.mcpMaxBytes.trim();
  if (maxBytesTrim !== '') {
    const mb = Number(maxBytesTrim);
    if (!/^\d+$/.test(maxBytesTrim) || mb < 1024) {
      errors.push('REA_MCP_MAX_RESPONSE_BYTES must be an integer >= 1024 bytes.');
      invalidFields.mcpMaxBytes = true;
    }
  }

  if (state.clientTarget === 'claude_desktop') {
    warnings.push(
      'Claude Desktop selected: quit Claude Desktop completely from the system tray before setup. On Windows, MSIX-redirected configs are automatically declined.'
    );
  }

  if (state.clientTarget === 'mcporter') {
    warnings.push(
      'MCPorter already imports other clients’ registrations. Setup never auto-selects it on detection — explicit --client mcporter is required.'
    );
  }

  if (state.clientTarget && !/^[a-zA-Z0-9_-]+$/.test(state.clientTarget)) {
    errors.push(
      'Target --client identifier must contain only letters, digits, underscores, or hyphens.'
    );
    invalidFields.clientTarget = true;
  }

  return { errors, warnings, invalidFields };
}

function buildPsEnvLines(state: Win11BuilderState, indent: string): string[] {
  const lines: string[] = [];
  if (state.ghidraDir.trim()) {
    lines.push(`${indent}$env:GHIDRA_INSTALL_DIR = ${psQuote(state.ghidraDir.trim())}`);
  }
  if (state.javaHome.trim()) {
    lines.push(`${indent}$env:JAVA_HOME = ${psQuote(state.javaHome.trim())}`);
  }
  const mem = getEffectiveMaxMem(state);
  if (mem) {
    lines.push(`${indent}$env:GHIDRA_HEADLESS_MAXMEM = ${psQuote(mem)}`);
  }
  const startup = state.startupTimeout.trim();
  if (startup && startup !== '330000') {
    lines.push(`${indent}$env:REA_GHIDRA_STARTUP_TIMEOUT_MS = ${psQuote(startup)}`);
  } else if (startup === '330000') {
    lines.push(`${indent}# Default startup timeout is 330000 ms (set explicitly for traceability)`);
    lines.push(`${indent}$env:REA_GHIDRA_STARTUP_TIMEOUT_MS = "330000"`);
  }
  if (state.decompileTimeout.trim()) {
    lines.push(
      `${indent}$env:REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS = ${psQuote(state.decompileTimeout.trim())}`
    );
  }
  if (state.disabledAnalyzers.trim()) {
    lines.push(
      `${indent}$env:REA_GHIDRA_DISABLED_ANALYZERS = ${psQuote(state.disabledAnalyzers.trim())}`
    );
  }
  if (state.langId.trim()) {
    lines.push(`${indent}$env:REA_GHIDRA_LANGUAGE_ID = ${psQuote(state.langId.trim())}`);
  }
  if (state.cspecId.trim()) {
    lines.push(`${indent}$env:REA_GHIDRA_COMPILER_SPEC_ID = ${psQuote(state.cspecId.trim())}`);
  }
  return lines;
}

export function generateWin11PowerShell(state: Win11BuilderState): GeneratedPowerShellOutput {
  const nodeExe = state.nodePath.trim() || 'C:\\Program Files\\nodejs\\node.exe';
  const reaMjs = state.reaScript.trim() || 'C:\\tools\\rea\\scripts\\rea.mjs';
  const client = sanitizeClientTarget(state.clientTarget || 'claude_code');
  const lines: string[] = [
    '# ============================================================================',
    '# REA Offline Workbench — Generated Windows 11 PowerShell Script',
    '# Platform: Windows 11 x64 | Ghidra P0 (Read-Only) | Offline / Direct Path',
    '# ============================================================================',
    '$ErrorActionPreference = "Stop"',
    '',
  ];

  let filename = 'rea-win11-session.ps1';

  if (state.scopeMode === 'standard') {
    filename = 'rea-win11-session.ps1';
    lines.push('# 1. Set Ghidra 12.2+ and 64-bit full JDK environment variables for this session');
    lines.push(...buildPsEnvLines(state, ''));
    lines.push('');
    lines.push('# 2. Read-only diagnostics for Ghidra P0 and registered providers');
    lines.push('Write-Host "Running read-only REA diagnostics..." -ForegroundColor Cyan');
    lines.push(`& ${psQuote(nodeExe)} ${psQuote(reaMjs)} doctor --provider ghidra --json`);
    lines.push(`& ${psQuote(nodeExe)} ${psQuote(reaMjs)} providers --json`);
    lines.push('');
    lines.push('# 3. Preview setup plan for the selected client without writing files (--dry-run)');
    lines.push(
      `& ${psQuote(nodeExe)} ${psQuote(reaMjs)} setup --client ${client} --dry-run --json`
    );
    lines.push('');
    lines.push('# Once approved (and target GUI client is closed), run without --dry-run:');
    lines.push(`# & ${psQuote(nodeExe)} ${psQuote(reaMjs)} setup --client ${client}`);
  } else if (state.scopeMode === 'claude_profile') {
    filename = 'rea-claude-isolated-profile.ps1';
    const prof = state.claudeProfileDir.trim() || '.claude-rea';
    const isAbs = /^[A-Za-z]:\\/.test(prof);
    const profExpr = isAbs ? psQuote(prof) : `Join-Path $HOME ${psQuote(prof)}`;

    lines.push(
      '# Isolated Claude Code profile via CLAUDE_CONFIG_DIR with safe try/finally restore'
    );
    lines.push('$previousClaudeConfigDir = $env:CLAUDE_CONFIG_DIR');
    lines.push('try {');
    lines.push(`  $env:CLAUDE_CONFIG_DIR = ${profExpr}`);
    lines.push(...buildPsEnvLines(state, '  '));
    lines.push('');
    lines.push('  # Preview plan for the isolated profile first (--dry-run)');
    lines.push(`  & ${psQuote(nodeExe)} ${psQuote(reaMjs)} setup --client claude_code --dry-run`);
    lines.push('');
    lines.push('  # After approval, uncomment below to write registration + bundled skill');
    lines.push(`  # & ${psQuote(nodeExe)} ${psQuote(reaMjs)} setup --client claude_code`);
    lines.push('');
    lines.push('  # Inspect profile MCP list and scoped doctor status');
    lines.push('  claude mcp list');
    lines.push(
      `  & ${psQuote(nodeExe)} ${psQuote(reaMjs)} doctor --client claude_code --skill --json`
    );
    lines.push('');
    lines.push('  # Launch Claude Code inside the isolated profile:');
    lines.push('  # claude');
    lines.push('');
    lines.push('  # Optional cleanup for this profile only (preserves other clients):');
    lines.push('  # claude mcp remove --scope user rea');
    lines.push('} finally {');
    lines.push('  if ($null -eq $previousClaudeConfigDir) {');
    lines.push('    Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue');
    lines.push('  } else {');
    lines.push('    $env:CLAUDE_CONFIG_DIR = $previousClaudeConfigDir');
    lines.push('  }');
    lines.push('}');
  } else if (state.scopeMode === 'project_local') {
    filename = 'rea-claude-local-project.ps1';
    const projDir = state.projectDir.trim() || 'C:\\projects\\my-analysis-project';

    lines.push('# Register REA strictly for a single project via Claude Code local scope');
    lines.push('# Avoids --scope project (.mcp.json in repo) and uses the default user profile.');
    lines.push('');
    lines.push('# 1. Ensure CLAUDE_CONFIG_DIR is unset for the entire local-scope lifecycle');
    lines.push('$previousClaudeConfigDir = $env:CLAUDE_CONFIG_DIR');
    lines.push('Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue');
    lines.push('');
    lines.push('try {');
    lines.push(`  Set-Location ${psQuote(projDir)}`);
    lines.push('');
    lines.push('  # 2. Register direct absolute launcher with explicit --env values');

    const envFlags: string[] = [];
    if (state.ghidraDir.trim()) {
      envFlags.push(`--env ${psQuote(`GHIDRA_INSTALL_DIR=${state.ghidraDir.trim()}`)}`);
    }
    if (state.javaHome.trim()) {
      envFlags.push(`--env ${psQuote(`JAVA_HOME=${state.javaHome.trim()}`)}`);
    }
    const mem = getEffectiveMaxMem(state);
    if (mem) {
      envFlags.push(`--env ${psQuote(`GHIDRA_HEADLESS_MAXMEM=${mem}`)}`);
    }
    if (state.startupTimeout.trim()) {
      envFlags.push(
        `--env ${psQuote(`REA_GHIDRA_STARTUP_TIMEOUT_MS=${state.startupTimeout.trim()}`)}`
      );
    }
    if (state.decompileTimeout.trim()) {
      envFlags.push(
        `--env ${psQuote(`REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS=${state.decompileTimeout.trim()}`)}`
      );
    }
    if (state.disabledAnalyzers.trim()) {
      envFlags.push(
        `--env ${psQuote(`REA_GHIDRA_DISABLED_ANALYZERS=${state.disabledAnalyzers.trim()}`)}`
      );
    }
    if (state.langId.trim()) {
      envFlags.push(`--env ${psQuote(`REA_GHIDRA_LANGUAGE_ID=${state.langId.trim()}`)}`);
    }
    if (state.cspecId.trim()) {
      envFlags.push(`--env ${psQuote(`REA_GHIDRA_COMPILER_SPEC_ID=${state.cspecId.trim()}`)}`);
    }

    const envStr = envFlags.length > 0 ? ` ${envFlags.join(' ')}` : '';
    lines.push(
      `  claude mcp add --scope local${envStr} rea -- ${psQuote(nodeExe)} ${psQuote(reaMjs)} mcp`
    );
    lines.push('');
    lines.push('  # 3. Verify from inside the project directory (compare from another directory)');
    lines.push('  claude mcp list');
    lines.push('');
    lines.push('  # Note: rea doctor / rea update / rea uninstall do not track --scope local.');
    lines.push('  # To remove later from this same project folder:');
    lines.push('  # claude mcp remove --scope local rea');
    lines.push('} finally {');
    lines.push('  if ($null -ne $previousClaudeConfigDir) {');
    lines.push('    $env:CLAUDE_CONFIG_DIR = $previousClaudeConfigDir');
    lines.push('  }');
    lines.push('}');
  } else {
    filename = 'rea-offline-source-build.ps1';
    const chkDir = state.checkoutDir.trim() || 'C:\\tools\\rea';

    lines.push('# Build a local REA source checkout and refresh client skills without npx');
    lines.push('# IMPORTANT: NEVER run "npx rea-agents" from inside a source checkout!');
    lines.push('');
    lines.push(`Set-Location ${psQuote(chkDir)}`);
    lines.push('');
    lines.push(
      '# 1. Install dependencies (requires offline npm cache or pre-populated node_modules) & build'
    );
    lines.push('npm ci');
    lines.push('npm run build:cached');
    lines.push('');
    lines.push('# WINDOWS NOTE: npm ci + build:cached does NOT compile the Windows x64 native addon.');
    lines.push(
      '# Follow CONTRIBUTING.md#windows-source-checkouts / native/windows/README.md for native checks.'
    );
    lines.push('');
    lines.push('# 2. Export Ghidra/JDK env and verify the local checkout directly via node.exe');
    lines.push(...buildPsEnvLines(state, ''));
    lines.push(
      `& ${psQuote(nodeExe)} ${psQuote(`${chkDir}\\scripts\\rea.mjs`)} doctor --provider ghidra --json`
    );
    lines.push('');
    lines.push(`# 3. Preview and update only skill files for the selected client (${client})`);
    lines.push(
      `& ${psQuote(nodeExe)} ${psQuote(`${chkDir}\\scripts\\rea.mjs`)} setup --skill-client ${client} --dry-run --json`
    );
    lines.push('# After reviewing the plan, apply and restart the client:');
    lines.push(
      `# & ${psQuote(nodeExe)} ${psQuote(`${chkDir}\\scripts\\rea.mjs`)} setup --skill-client ${client} --yes --json`
    );
  }

  return { filename, script: lines.join('\n') };
}

export function generateDirectMcpConfigs(state: Win11BuilderState): GeneratedMcpConfigs {
  const nodeExe = state.nodePath.trim() || 'C:\\Program Files\\nodejs\\node.exe';
  const reaMjs = state.reaScript.trim() || 'C:\\tools\\rea\\scripts\\rea.mjs';

  const envObj: Record<string, string> = {};
  if (state.includeGhidraEnv) {
    if (state.ghidraDir.trim()) envObj.GHIDRA_INSTALL_DIR = state.ghidraDir.trim();
    if (state.javaHome.trim()) envObj.JAVA_HOME = state.javaHome.trim();
    const mem = getEffectiveMaxMem(state);
    if (mem) envObj.GHIDRA_HEADLESS_MAXMEM = mem;
    if (state.startupTimeout.trim()) {
      envObj.REA_GHIDRA_STARTUP_TIMEOUT_MS = state.startupTimeout.trim();
    }
    if (state.decompileTimeout.trim()) {
      envObj.REA_GHIDRA_DECOMPILE_TIMEOUT_SECONDS = state.decompileTimeout.trim();
    }
    if (state.disabledAnalyzers.trim()) {
      envObj.REA_GHIDRA_DISABLED_ANALYZERS = state.disabledAnalyzers.trim();
    }
    if (state.langId.trim()) envObj.REA_GHIDRA_LANGUAGE_ID = state.langId.trim();
    if (state.cspecId.trim()) envObj.REA_GHIDRA_COMPILER_SPEC_ID = state.cspecId.trim();
  }

  if (state.mcpProvider) envObj.REA_ANALYSIS_PROVIDER = state.mcpProvider;
  if (state.mcpSchemaProfile.trim()) {
    envObj.REA_MCP_OUTPUT_SCHEMA_PROFILE = state.mcpSchemaProfile.trim();
  }
  if (state.mcpMaxBytes.trim()) {
    envObj.REA_MCP_MAX_RESPONSE_BYTES = state.mcpMaxBytes.trim();
  }
  if (state.mcpToolFamilies.trim()) {
    envObj.REA_MCP_TOOL_FAMILIES = state.mcpToolFamilies.trim();
  }

  const reaEntry: {
    command: string;
    args: string[];
    env?: Record<string, string>;
  } = {
    command: nodeExe,
    args: [reaMjs, 'mcp'],
  };
  if (Object.keys(envObj).length > 0) {
    reaEntry.env = envObj;
  }

  const mcpConfigJson = JSON.stringify(
    {
      mcpServers: {
        rea: reaEntry,
      },
    },
    null,
    2
  );

  const llamaEntry: {
    name: string;
    transport: string;
    command: string;
    args: string[];
    env?: Record<string, string>;
  } = {
    name: 'rea',
    transport: 'stdio',
    command: nodeExe,
    args: [reaMjs, 'mcp'],
  };
  if (Object.keys(envObj).length > 0) {
    llamaEntry.env = envObj;
  }

  const llamaSnippetJson = JSON.stringify(llamaEntry, null, 2);

  return { mcpConfigJson, llamaSnippetJson };
}

export function generateNpx5259Recovery(rawCacheKey: string): string {
  const sanitizedKey = (rawCacheKey.trim() || 'REA_CACHE_KEY').replace(/[^A-Za-z0-9_.-]/g, '');
  const key = sanitizedKey || 'REA_CACHE_KEY';
  return [
    '# 1. Stop REA processes and agent clients referencing this _npx cache entry',
    '# 2. Locate the npm cache directory and inspect the damaged entry:',
    'npm.cmd config get cache',
    'npm.cmd cache npx ls',
    `npm.cmd cache npx info ${key}`,
    '',
    '# 3. Remove ONLY the damaged cache key and reinstall/verify (preserves REA configs, skills & Evidence):',
    `npm.cmd cache npx rm ${key}`,
    'npx.cmd --yes rea-agents@6.10.1 doctor --json',
  ].join('\n');
}
