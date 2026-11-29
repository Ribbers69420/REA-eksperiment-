import {
  HOPPER_PGP_FINGERPRINT,
  HOST_OS_OPTIONS,
  type HostOsId,
  OFFLINE_AI_PLATFORMS,
  REA_LATEST_PIN,
  SUPPORTED_CLIENTS,
} from './rea-catalog';
import { parseDoctorDiagnostic } from './rea-engine';
import { WIN11_COMPAT_MATRIX } from './win11-workbench';

export interface OfflineDiagnosisInput {
  diagnosticInput: string;
  hostOs: string;
  context?: string;
}

export interface OfflineResearchSource {
  title: string;
  uri: string;
}

export interface OfflineResearchResult {
  answer: string;
  sources: OfflineResearchSource[];
}

const VALID_HOST_OS_IDS = new Set<string>(HOST_OS_OPTIONS.map((opt) => opt.id));

function normalizeHostOs(rawHostOs: string): HostOsId {
  return VALID_HOST_OS_IDS.has(rawHostOs) ? (rawHostOs as HostOsId) : 'windows_11_x64';
}

/**
 * Deterministic local reverse-engineering & AI-assistant diagnostic advisor.
 * Runs completely offline using the bundled REA rule engine and compatibility
 * catalog whenever cloud Gemini inference is unavailable or quota-limited.
 */
export function buildOfflineDiagnosisMarkdown(input: OfflineDiagnosisInput): string {
  const hostOs = normalizeHostOs(input.hostOs);
  const osMeta = HOST_OS_OPTIONS.find((opt) => opt.id === hostOs) ?? HOST_OS_OPTIONS[0];
  const isWindows = hostOs === 'windows_11_x64';
  const parsed = parseDoctorDiagnostic(input.diagnosticInput);
  const lowerAll = `${input.diagnosticInput}\n${input.context ?? ''}`.toLowerCase();

  const sections: string[] = [];

  sections.push(
    `## Root-Cause Summary (${osMeta.label})`,
    `Analyzed input as **${parsed.format.toUpperCase()}** (scope: \`${parsed.scopeMode}\`) against the local **REA v${REA_LATEST_PIN}** rule matrix.`,
    `- **Host Profile:** ${osMeta.label} (\`${osMeta.platform}/${osMeta.arch}\`, Ghidra decompiler dir \`${osMeta.decompilerDir}\`)`,
    `- **Platform Baseline:** ${osMeta.summary}`
  );

  if (input.context?.trim()) {
    sections.push(`- **Operator Context:** ${input.context.trim()}`);
  }

  // Findings from deterministic rule engine
  sections.push('', '## Detected Issues & REA Policy Rules');
  for (const finding of parsed.findings) {
    const severityTag =
      finding.severity === 'error'
        ? 'CRITICAL'
        : finding.severity === 'warning'
        ? 'WARNING'
        : 'INFO';
    sections.push(
      `### [${severityTag}] ${finding.title} (\`${finding.code}\`)`,
      finding.detail,
      '',
      '**Remediation Steps:**',
      ...finding.remediation.map((step, index) => `${index + 1}. ${step}`),
      ''
    );
  }

  // Copy-ready platform-specific remediation script
  sections.push('## Copy-Ready Remediation & Verification Commands');
  if (isWindows) {
    sections.push(
      '```powershell',
      '# 1. Verify Node.js semver gate (22.23.4+, 24.22.1+, or 26.12.1+)',
      'node -v',
      '',
      '# 2. Verify Ghidra 12.2+ and full 64-bit JDK 25+ (with javac.exe)',
      '& "$env:JAVA_HOME\\bin\\javac.exe" -version',
      'Test-Path (Join-Path $env:GHIDRA_INSTALL_DIR "Ghidra\\Features\\Decompiler\\os\\win_x86_64\\decompile.exe")',
      '',
      `# 3. Run scoped REA doctor verification (Windows P0 read-only boundary)`,
      `npx.cmd --yes rea-agents@${REA_LATEST_PIN} doctor --provider ghidra --json`,
      '```'
    );
  } else {
    sections.push(
      '```bash',
      '# 1. Verify Node.js semver gate (22.23.4+, 24.22.1+, or 26.12.1+)',
      'node -v',
      '',
      `# 2. Verify Ghidra 12.2+ native decompiler (${osMeta.decompilerDir}) and full JDK 25+`,
      '"$JAVA_HOME/bin/javac" -version',
      `ls -la "$GHIDRA_INSTALL_DIR/Ghidra/Features/Decompiler/os/${osMeta.decompilerDir}/decompile"`,
      '',
      '# 3. Run scoped REA doctor verification',
      `npx --yes rea-agents@${REA_LATEST_PIN} doctor --provider ghidra --json`,
      '```'
    );
  }

  // AI Assistant & MCP customization guidance when relevant or always as operational next step
  const mentionsAssistant =
    lowerAll.includes('mcp') ||
    lowerAll.includes('claude') ||
    lowerAll.includes('codex') ||
    lowerAll.includes('cursor') ||
    lowerAll.includes('lm studio') ||
    lowerAll.includes('llama') ||
    lowerAll.includes('skill') ||
    lowerAll.includes('train') ||
    lowerAll.includes('assistant');

  sections.push(
    '',
    '## AI Assistant MCP & Skill Verification',
    mentionsAssistant
      ? 'To ensure your AI assistant receives both the native reverse-engineering tools and the bundled **`reverse-engineer-anything`** training/workflow skill:'
      : 'After applying the remediation above, confirm live MCP tool registration inside your AI assistant:'
  );

  sections.push(
    `- **Direct Stdio MCP Registration:** Prefer absolute Node + \`scripts/rea.mjs mcp\` paths (avoids \`npx\` workspace \`EOVERRIDE\` #3690 and \`_npx\` cache corruption #5259).`,
    `- **Bundled Skill Customization:** Keep \`--skill\` enabled during \`rea setup\` so the \`reverse-engineer-anything\` guidance is installed alongside the MCP server across any of the **${SUPPORTED_CLIENTS.length}** supported clients.`,
    '- **Live Tool Probe:** Invoke `binary_session` with `{}` inside your connected AI assistant and inspect `result.tool_availability` to confirm active Ghidra/Hopper/JS capabilities.'
  );

  // Safety & Rollback
  sections.push(
    '',
    '## Safety & Rollback Notes',
    '- REA retains original `.rea.backup` files and writes SHA-256 verified `.rea.backup.<sha256>.recovery` snapshots before modifying client config files.',
    isWindows
      ? '- Windows 11 P0 enforces read-only Ghidra analysis, fixed local NTFS/ReFS volumes, Job Object process ownership, and owner-only runtime DACLs.'
      : '- POSIX hosts require system `procps` (`/bin/ps`) for owned-process supervision; never bypass symlink refusal checks on skill directories.'
  );

  return sections.join('\n');
}

const OFFICIAL_SOURCES: Record<string, OfflineResearchSource> = {
  reaRepo: {
    title: 'morluto/rea — Reverse Engineer Anything (GitHub Repository)',
    uri: 'https://github.com/morluto/rea',
  },
  reaNpm: {
    title: 'rea-agents — Official npm Package & Version History',
    uri: 'https://www.npmjs.com/package/rea-agents',
  },
  ghidraReleases: {
    title: 'NationalSecurityAgency/ghidra — Official Releases (12.2+)',
    uri: 'https://github.com/NationalSecurityAgency/ghidra/releases',
  },
  hopperApp: {
    title: 'Hopper Disassembler — Official Downloads & PGP Signatures',
    uri: 'https://www.hopperapp.com/',
  },
  llamaCpp: {
    title: 'ggml-org/llama.cpp — llama-server Local Inference & MCP Bridge',
    uri: 'https://github.com/ggml-org/llama.cpp',
  },
  mcpSpec: {
    title: 'Model Context Protocol (MCP) — Stdio Transport Specification',
    uri: 'https://modelcontextprotocol.io/specification',
  },
};

/**
 * Deterministic local knowledge-base research engine for REA, Ghidra, Hopper,
 * and AI assistant reverse-engineering customization queries when live cloud
 * search grounding is unavailable or quota-limited.
 */
export function buildOfflineResearchBriefing(rawQuery: string): OfflineResearchResult {
  const query = rawQuery.trim();
  const lower = query.toLowerCase();

  const sources: OfflineResearchSource[] = [OFFICIAL_SOURCES.reaRepo, OFFICIAL_SOURCES.reaNpm];
  const blocks: string[] = [];

  const addSource = (src: OfflineResearchSource) => {
    if (!sources.some((s) => s.uri === src.uri)) {
      sources.push(src);
    }
  };

  const matchIssues =
    lower.includes('5259') ||
    lower.includes('7018') ||
    lower.includes('7019') ||
    lower.includes('3690') ||
    lower.includes('eoverride') ||
    lower.includes('_npx') ||
    lower.includes('issue');

  const matchGhidra =
    lower.includes('ghidra') ||
    lower.includes('9996') ||
    lower.includes('10154') ||
    lower.includes('jdk') ||
    lower.includes('decompiler');

  const matchHopper =
    lower.includes('hopper') ||
    lower.includes('xvfb') ||
    lower.includes('pgp') ||
    lower.includes('tcc');

  const matchAiAssistants =
    lower.includes('llama') ||
    lower.includes('lm studio') ||
    lower.includes('mcp') ||
    lower.includes('claude') ||
    lower.includes('codex') ||
    lower.includes('cursor') ||
    lower.includes('client') ||
    lower.includes('skill') ||
    lower.includes('assistant') ||
    lower.includes('train') ||
    lower.includes('custom');

  const matchRelease =
    lower.includes('version') ||
    lower.includes('latest') ||
    lower.includes('release') ||
    lower.includes('changelog') ||
    lower.includes('npm') ||
    (!matchIssues && !matchGhidra && !matchHopper && !matchAiAssistants);

  blocks.push(
    `## Local REA Knowledge Briefing`,
    `Query: *"${query}"*`,
    '',
    '> **Offline Verified Baseline:** Compiled from the workbench\'s pinned REA v' +
      `${REA_LATEST_PIN} engineering specification, compatibility matrix, and ${SUPPORTED_CLIENTS.length}-client catalog.`
  );

  if (matchRelease) {
    blocks.push(
      '',
      `### REA Package & Runtime Baseline (\`rea-agents@${REA_LATEST_PIN}\`)`,
      `- **Pinned Workbench Release:** \`rea-agents@${REA_LATEST_PIN}\` (Node.js semver gate: \`22.23.4+\`, \`24.22.1+\`, or \`26.12.1+\`; Node 23.x, 25.x, and prereleases are rejected).`,
      `- **AI Client Coverage:** Supports **${SUPPORTED_CLIENTS.length} AI coding & chat assistants** across Popular CLIs (Claude Code, Claude Desktop, Codex, Cursor, Gemini CLI, OpenCode), IDEs (VS Code, Windsurf, LM Studio, Zed, Kiro, Trae, Antigravity, Junie), Cline variants, and terminal agents.`,
      '- **Engine-Free Capability:** Static JavaScript & Electron analysis (`rea analyze-javascript-application PATH --json`) runs natively without Ghidra, JDK, or Hopper.',
      '- **Backup & Safety Guarantees:** Automatically retains `.rea.backup` and SHA-256 verified `.rea.backup.<sha256>.recovery` snapshots and refuses symlinked skill directories.'
    );
  }

  if (matchIssues) {
    blocks.push(
      '',
      '### Tracked Issue & Compatibility Status',
      '- **Issue `#5259` (Windows `npx ERR_MODULE_NOT_FOUND`):** Caused by partially extracted `_npx/<cache-key>` directories. `npm cache verify` does not repair it; remove only that cache key via `npm.cmd cache npx rm <key>` or switch to a global/direct absolute `node` + `scripts/rea.mjs` registration.',
      '- **Issues `#7018` / `#7019` (Ghidra 12.2 macOS Decompiler):** Official Ghidra 12.2 release archives ship only `linux_x86_64` and `win_x86_64` native decompilers. macOS hosts must compile `ghidra_opt` from `Ghidra/Features/Decompiler/src/decompile/cpp` into `os/mac_arm_64/decompile` or `os/mac_x86_64/decompile`.',
      '- **Issue `#3690` (`EOVERRIDE` Workspace Conflict):** Invoking `npx` inside a repo whose `package.json` contains `overrides` can fail before REA starts. Use `npm install --global rea-agents` and run `rea setup` from outside the target workspace so configs bind direct absolute paths.'
    );
  }

  if (matchGhidra) {
    addSource(OFFICIAL_SOURCES.ghidraReleases);
    blocks.push(
      '',
      '### Ghidra 12.2+ & Known Decompiler Defects',
      '- **Minimum Admitted Version:** Ghidra `12.x (>= 12.2)` paired with a host-architecture **64-bit full JDK 25+** (containing both `java` and `javac`). Ghidra 12.1 is rejected because it lacks the 4-argument `PrototypeModel.getStorageLocations` method.',
      '- **Defect `ghidra-9996` (x86-64, Ghidra 12.2 / 12.2.0):** Clang `-O0` x86-64 switch tables with case labels above zero can lose jump-table flow references; resolved in **Ghidra 12.2.1+**.',
      '- **Defect `ghidra-10154` (arm64 / arm64_32):** AArch64 byte-offset switch tables bounded only by `and #0xff` can lose jump-table recovery at the indirect branch. Cross-check disassembly when analyzing optimized Swift/C++ enum switches.',
      '- **Windows 11 P0 Boundary:** Exposes 27 read-only operations (15 inventory/search + 12 function analysis) for PE/DLL (x86, x86-64, ARMNT, ARM64), DOS MZ, and raw NMOS 6502 on fixed local NTFS/ReFS volumes.'
    );
  }

  if (matchHopper) {
    addSource(OFFICIAL_SOURCES.hopperApp);
    blocks.push(
      '',
      '### Hopper Disassembler Platform Rules',
      `- **Verified PGP Fingerprint:** \`${HOPPER_PGP_FINGERPRINT}\`.`,
      '- **Supported Automated Hosts:** macOS 12+ (DMG into `~/Applications/Hopper Disassembler.app` without sudo) and Linux `x86_64` on Ubuntu 24.04+, Fedora 41+, Nobara 44+, Arch, CachyOS, and Omarchy (headless private Xvfb display + matching `libpython3.X` + `procps`).',
      '- **Unavailable / Manual Hosts:** Windows 11 and Linux `arm64` have no official Hopper installer; immutable distros like Bazzite require running inside a supported `x86_64` container or using Ghidra 12.2+.',
      '- **macOS TCC Caveat:** Disclaimed runtimes like Claude Desktop cannot receive macOS Apple Events Automation approval; launch Hopper workflows from an authorizable client such as Claude Code or Terminal.'
    );
  }

  if (matchAiAssistants) {
    addSource(OFFICIAL_SOURCES.llamaCpp);
    addSource(OFFICIAL_SOURCES.mcpSpec);
    const platformSummary = OFFLINE_AI_PLATFORMS.map(
      (p) => `- **${p.name}** (${p.transport}): \`${p.configPathHint}\` — ${p.description}`
    );
    blocks.push(
      '',
      '### AI Assistant Customization, Skills & Local Stdio MCP',
      'REA customizes AI assistants for reverse engineering using two coordinated layers:',
      '1. **Direct Stdio MCP Server (`scripts/rea.mjs mcp`):** Binds an absolute Node.js binary and local entrypoint with zero `npx` network lookups, preserving `REA_MCP_SCHEMA_PROFILE`, `REA_MCP_MAX_TOOL_RESULT_BYTES`, and `REA_MCP_TOOL_FAMILIES` budgets for smaller local context windows.',
      '2. **Bundled `reverse-engineer-anything` Skill:** Teaches agents structured binary triage, Evidence-backed function naming, Ghidra/Hopper session hygiene (`binary_session`, `open_binary`, `close_binary`), and safe read-only analysis.',
      '',
      '**Offline & Local AI Platform Presets:**',
      ...platformSummary
    );
  }

  // Always include concise Windows 11 compatibility highlights if Windows is mentioned
  if (lower.includes('win11') || lower.includes('windows')) {
    const winHighlights = WIN11_COMPAT_MATRIX.slice(0, 4).map(
      (row) => `- **${row.component}** (*${row.statusLabel}*): ${row.details}`
    );
    blocks.push('', '### Windows 11 Compatibility Matrix Highlights', ...winHighlights);
  }

  return {
    answer: blocks.join('\n'),
    sources,
  };
}
