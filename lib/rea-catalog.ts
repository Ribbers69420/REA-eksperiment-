export type HostOsId =
  | 'windows_11_x64'
  | 'macos_arm64'
  | 'macos_x64'
  | 'linux_x86_64'
  | 'linux_arm64';

export type LinuxDistroId =
  | 'ubuntu_24_04'
  | 'fedora_41'
  | 'nobara_44'
  | 'arch'
  | 'cachyos'
  | 'omarchy'
  | 'bazzite'
  | 'other_linux';

export type AcquisitionMethod =
  | 'npx'
  | 'bunx'
  | 'global_npm'
  | 'curl_wrapper'
  | 'source_checkout'
  | 'plugin_claude_codex'
  | 'cursor_marketplace'
  | 'mcp_registry';

export type ClientCategory = 'popular' | 'ide' | 'cli' | 'cline';

export interface ReaClientSpec {
  id: string;
  name: string;
  category: ClientCategory;
  minRelease?: string;
  note?: string;
  autoDetectExcluded?: boolean;
  timeoutDefaults?: string;
}

export const REA_LATEST_PIN = '6.10.1';
export const HOPPER_PGP_FINGERPRINT = '7C2D73BAFAF5B9A710A69DA1A26DF815099B1BCD';

export const HOST_OS_OPTIONS: {
  id: HostOsId;
  label: string;
  platform: 'win32' | 'darwin' | 'linux';
  arch: 'x64' | 'arm64';
  decompilerDir: string;
  summary: string;
}[] = [
  {
    id: 'windows_11_x64',
    label: 'Windows 11 (x64)',
    platform: 'win32',
    arch: 'x64',
    decompilerDir: 'win_x86_64',
    summary: 'Ghidra 12.2+ P0 (read-only), Job Object isolation, NTFS/ReFS volumes, no Hopper installer',
  },
  {
    id: 'macos_arm64',
    label: 'macOS Apple Silicon (arm64)',
    platform: 'darwin',
    arch: 'arm64',
    decompilerDir: 'mac_arm_64',
    summary: 'Hopper macOS 12+ DMG installer; Ghidra 12.2 requires local arm64 decompiler build',
  },
  {
    id: 'macos_x64',
    label: 'macOS Intel (x64)',
    platform: 'darwin',
    arch: 'x64',
    decompilerDir: 'mac_x86_64',
    summary: 'Hopper macOS 12+ DMG installer; Ghidra 12.2 requires local x86_64 decompiler build',
  },
  {
    id: 'linux_x86_64',
    label: 'Linux (x86_64)',
    platform: 'linux',
    arch: 'x64',
    decompilerDir: 'linux_x86_64',
    summary: 'Hopper headless Xvfb demo + official Ghidra 12.2 x64 decompiler; requires procps',
  },
  {
    id: 'linux_arm64',
    label: 'Linux (arm64)',
    platform: 'linux',
    arch: 'arm64',
    decompilerDir: 'linux_arm_64',
    summary: 'No official Hopper Linux arm64 package; build Ghidra native decompiler + install procps',
  },
];

export const LINUX_DISTRO_OPTIONS: {
  id: LinuxDistroId;
  label: string;
  pkgFamily: 'apt' | 'dnf' | 'pacman' | 'rpm-ostree' | 'other';
  hopperAutoSupported: boolean;
  note: string;
}[] = [
  {
    id: 'ubuntu_24_04',
    label: 'Ubuntu 24.04+',
    pkgFamily: 'apt',
    hopperAutoSupported: true,
    note: 'Run apt-get update on minimal images; verifies libpython3.X (e.g. libpython3.12t64).',
  },
  {
    id: 'fedora_41',
    label: 'Fedora 41+',
    pkgFamily: 'dnf',
    hopperAutoSupported: true,
    note: 'Official signed RPM verified against Hopper PGP fingerprint.',
  },
  {
    id: 'nobara_44',
    label: 'Nobara 44+',
    pkgFamily: 'dnf',
    hopperAutoSupported: true,
    note: 'Official signed RPM verified against Hopper PGP fingerprint.',
  },
  {
    id: 'arch',
    label: 'Arch Linux',
    pkgFamily: 'pacman',
    hopperAutoSupported: true,
    note: 'Watch for zlib-ng-compat conflicts with Hopper versioned zlib dependency.',
  },
  {
    id: 'cachyos',
    label: 'CachyOS',
    pkgFamily: 'pacman',
    hopperAutoSupported: true,
    note: 'Watch for zlib-ng-compat conflicts with Hopper versioned zlib dependency.',
  },
  {
    id: 'omarchy',
    label: 'Omarchy',
    pkgFamily: 'pacman',
    hopperAutoSupported: true,
    note: 'pacman -S --needed used for dependencies.',
  },
  {
    id: 'bazzite',
    label: 'Bazzite (Immutable RPM)',
    pkgFamily: 'rpm-ostree',
    hopperAutoSupported: false,
    note: 'Outside supported Hopper host list; use a supported Linux x86_64 container or Ghidra.',
  },
  {
    id: 'other_linux',
    label: 'Other Linux (apt/dnf/pacman)',
    pkgFamily: 'other',
    hopperAutoSupported: false,
    note: 'REA runs with existing HOPPER_LAUNCHER_PATH or Ghidra; requires procps.',
  },
];

export const SUPPORTED_CLIENTS: ReaClientSpec[] = [
  {
    id: 'claude_code',
    name: 'Claude Code',
    category: 'popular',
    note: 'Supports isolated CLAUDE_CONFIG_DIR profiles or single-project --scope local.',
  },
  {
    id: 'claude_desktop',
    name: 'Claude Desktop',
    category: 'popular',
    note: 'Quit app fully before setup; Windows MSIX AppData redirection is refused if active; macOS disclaims TCC Automation.',
  },
  {
    id: 'codex',
    name: 'Codex',
    category: 'popular',
    timeoutDefaults: 'startup_timeout_sec = 30 + derived tool_timeout_sec',
    note: 'Preserves approval policies and caller-owned server settings.',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    category: 'popular',
    note: 'Use either Cursor Marketplace plugin or rea setup --client cursor, not both.',
  },
  {
    id: 'gemini_cli',
    name: 'Gemini CLI',
    category: 'popular',
    note: 'Fails without writing if system/workspace allowlist excludes rea.',
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    category: 'popular',
    note: 'Preserves per-layer overrides across layered OpenCode configs.',
  },
  {
    id: 'windsurf',
    name: 'Windsurf',
    category: 'ide',
  },
  {
    id: 'vscode',
    name: 'VS Code',
    category: 'ide',
  },
  {
    id: 'lm_studio',
    name: 'LM Studio',
    category: 'ide',
    minRelease: '>6.8.0',
    note: 'Ideal for offline local LLM workflows with stdio MCP.',
  },
  {
    id: 'zed',
    name: 'Zed',
    category: 'ide',
    minRelease: '>6.9.0',
  },
  {
    id: 'kiro',
    name: 'Kiro',
    category: 'ide',
    minRelease: '>6.9.0',
  },
  {
    id: 'trae',
    name: 'Trae',
    category: 'ide',
    minRelease: '6.5.0+',
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    category: 'ide',
  },
  {
    id: 'junie',
    name: 'Junie',
    category: 'ide',
    minRelease: '>6.9.0',
  },
  {
    id: 'codebuddy',
    name: 'CodeBuddy',
    category: 'ide',
  },
  {
    id: 'workbuddy',
    name: 'WorkBuddy',
    category: 'ide',
    minRelease: '6.5.0+',
  },
  {
    id: 'qoder',
    name: 'Qoder',
    category: 'ide',
    minRelease: '6.5.0+',
  },
  {
    id: 'zcode',
    name: 'ZCode',
    category: 'ide',
    minRelease: '6.5.0+',
  },
  {
    id: 'cline',
    name: 'Cline CLI',
    category: 'cline',
  },
  {
    id: 'cline_vscode',
    name: 'Cline VS Code extension',
    category: 'cline',
    minRelease: '>6.9.0',
  },
  {
    id: 'cline_vscode_insiders',
    name: 'Cline in VS Code Insiders',
    category: 'cline',
    minRelease: '>6.9.0',
  },
  {
    id: 'cline_vscodium',
    name: 'Cline in VSCodium',
    category: 'cline',
    minRelease: '>6.9.0',
  },
  {
    id: 'cline_cursor',
    name: 'Cline in Cursor',
    category: 'cline',
    minRelease: '>6.9.0',
  },
  {
    id: 'cline_windsurf',
    name: 'Cline in Windsurf',
    category: 'cline',
    minRelease: '>6.9.0',
  },
  {
    id: 'devin',
    name: 'Devin',
    category: 'cli',
  },
  {
    id: 'copilot_cli',
    name: 'GitHub Copilot CLI',
    category: 'cli',
  },
  {
    id: 'commandcode',
    name: 'Command Code',
    category: 'cli',
  },
  {
    id: 'qwen_code',
    name: 'Qwen Code',
    category: 'cli',
  },
  {
    id: 'kimi',
    name: 'Kimi Code',
    category: 'cli',
    minRelease: '6.5.0+',
  },
  {
    id: 'grok_build',
    name: 'Grok Build',
    category: 'cli',
    timeoutDefaults: 'startup_timeout_sec = 30',
  },
  {
    id: 'omp',
    name: 'OMP',
    category: 'cli',
  },
  {
    id: 'pi',
    name: 'Pi',
    category: 'cli',
  },
  {
    id: 'hermes',
    name: 'Hermes',
    category: 'cli',
  },
  {
    id: 'droid',
    name: 'Factory Droid',
    category: 'cli',
    minRelease: '6.5.0+',
  },
  {
    id: 'dsh',
    name: 'DeepSeek Harness',
    category: 'cli',
    minRelease: '6.5.0+',
    note: 'Preserves unevaluated !!js env expressions; uses Cordis stable entry ID.',
  },
  {
    id: 'freebuff',
    name: 'FreeBuff',
    category: 'cli',
    minRelease: '6.8.0+',
  },
  {
    id: 'mastracode',
    name: 'Mastra Code',
    category: 'cli',
    minRelease: '>6.9.0',
  },
  {
    id: 'amp',
    name: 'Amp',
    category: 'cli',
    minRelease: '>6.9.0',
    note: 'User-level global storage only (fails with --no-global).',
  },
  {
    id: 'mcporter',
    name: 'MCPorter',
    category: 'cli',
    minRelease: '>6.9.0',
    autoDetectExcluded: true,
    note: 'Never auto-selected from detection; imports other client registrations automatically.',
  },
  {
    id: 'fx',
    name: 'fx',
    category: 'cli',
    minRelease: '>6.9.0',
    note: 'Follows FX_HOME; refuses . or .. segments.',
  },
  {
    id: 'goose',
    name: 'Goose',
    category: 'cli',
    minRelease: '>6.9.0',
  },
  {
    id: 'kilo',
    name: 'Kilo Code',
    category: 'cli',
    minRelease: '>6.9.0',
    note: 'KILO_CONFIG_CONTENT is highest precedence layer and never auto-edited.',
  },
];

export type OfflineAiPlatformId =
  | 'llama_cpp'
  | 'lm_studio'
  | 'claude_code_local'
  | 'codex_local'
  | 'opencode_local'
  | 'cline_vscode_local'
  | 'custom_stdio';

export const OFFLINE_AI_PLATFORMS: {
  id: OfflineAiPlatformId;
  name: string;
  transport: string;
  configPathHint: string;
  description: string;
}[] = [
  {
    id: 'llama_cpp',
    name: 'llama.cpp (llama-server)',
    transport: 'Native stdio MCP',
    configPathHint: 'C:\\WinREA\\config\\llama-mcp-servers.json',
    description: 'Air-gapped GGUF inference via llama-server native stdio MCP bridge.',
  },
  {
    id: 'lm_studio',
    name: 'LM Studio (Windows 11)',
    transport: 'Local stdio MCP',
    configPathHint: '%USERPROFILE%\\.lmstudio\\mcp.json',
    description: 'Local desktop LLM runtime with zero outbound calls and direct absolute paths.',
  },
  {
    id: 'claude_code_local',
    name: 'Claude Code (Isolated Profile)',
    transport: 'Isolated CLAUDE_CONFIG_DIR stdio',
    configPathHint: '%USERPROFILE%\\.claude-winrea\\.claude.json',
    description: 'Dedicated local profile separated from default projects using PowerShell try/finally.',
  },
  {
    id: 'codex_local',
    name: 'Codex CLI (Offline Local)',
    transport: 'Local stdio MCP (30s startup timeout)',
    configPathHint: '%USERPROFILE%\\.codex\\config.toml',
    description: 'Direct Node entrypoint with startup_timeout_sec = 30 and Ghidra headroom.',
  },
  {
    id: 'opencode_local',
    name: 'OpenCode (Local Provider)',
    transport: 'Layered local JSON MCP',
    configPathHint: '%USERPROFILE%\\.config\\opencode\\opencode.json',
    description: 'Connects local Ollama/vLLM/llama.cpp models to WinREA stdio tools.',
  },
  {
    id: 'cline_vscode_local',
    name: 'Cline in VS Code / VSCodium',
    transport: 'Local MCP settings JSON',
    configPathHint: '%APPDATA%\\Code\\User\\globalStorage\\saoudrizwan.claude-dev\\settings\\cline_mcp_settings.json',
    description: 'Offline local IDE agent backed by LM Studio or local OpenAI-compatible server.',
  },
  {
    id: 'custom_stdio',
    name: 'Custom Offline AI Platform (JSON-RPC 2.0)',
    transport: 'Standard MCP stdio (newline-delimited JSON-RPC)',
    configPathHint: 'C:\\WinREA\\config\\winrea-mcp-config.json',
    description: 'Generic stdio manifest for your own offline orchestrator or local agent runtime.',
  },
];

export interface DoctorPreset {
  id: string;
  label: string;
  osHint: HostOsId;
  summary: string;
  payload: string;
}

export const DOCTOR_PRESETS: DoctorPreset[] = [
  {
    id: 'win11_npx_5259',
    label: 'Windows 11 npx ERR_MODULE_NOT_FOUND (#5259)',
    osHint: 'windows_11_x64',
    summary: 'Incomplete extracted _npx cache missing @modelcontextprotocol/client/dist/index.mjs on Windows.',
    payload: `Error [ERR_MODULE_NOT_FOUND]: Cannot find module 'C:\\Users\\analyst\\AppData\\Local\\npm-cache\\_npx\\9a4f1b2c8e7d3a10\\node_modules\\@modelcontextprotocol\\client\\dist\\index.mjs' imported from C:\\Users\\analyst\\AppData\\Local\\npm-cache\\_npx\\9a4f1b2c8e7d3a10\\node_modules\\rea-agents\\dist\\mcp.mjs
    at finalizeResolution (node:internal/modules/esm/resolve:275:11)
    at moduleResolve (node:internal/modules/esm/resolve:860:10)`,
  },
  {
    id: 'ghidra_arm64_decompiler',
    label: 'Ghidra 12.2 Missing macOS arm64 Decompiler & ghidra-9996',
    osHint: 'macos_arm64',
    summary: 'Ghidra 12.2.0 archive lacks mac_arm_64 native decompiler and flags ghidra-9996 / ghidra-10154.',
    payload: JSON.stringify(
      {
        ok: false,
        healthy: false,
        environment_healthy: false,
        scope: { mode: 'explicit', providers: ['ghidra'] },
        scope_checks: [
          {
            id: 'ghidra-native_decompiler',
            classification: 'unhealthy',
            code: 'native_decompiler_missing',
            message:
              'Native decompiler not found under Ghidra/Features/Decompiler/os/mac_arm_64/decompile (archive only ships linux_x86_64 and win_x86_64).',
          },
          {
            id: 'ghidra-version',
            classification: 'healthy',
            code: null,
            application_version: '12.2.0',
            known_defects: ['ghidra-9996', 'ghidra-10154'],
          },
        ],
        providerInspections: [
          {
            provider_id: 'ghidra',
            available: false,
            configured: true,
            checks: [
              {
                id: 'native_decompiler',
                classification: 'unhealthy',
                code: 'native_decompiler_missing',
              },
            ],
          },
        ],
      },
      null,
      2
    ),
  },
  {
    id: 'macos_tcc',
    label: 'macOS Hopper Apple Events TCC Rejection',
    osHint: 'macos_arm64',
    summary: 'Claude Desktop disclaims TCC responsibility so macOS denies Apple Events automation.',
    payload: JSON.stringify(
      {
        ok: false,
        code: 'capability_unavailable',
        category: 'unavailable',
        retryable: false,
        details: {
          launch_rejection: {
            boundary: 'apple_events_authorization',
            reason: 'not_authorized',
            responsibility: 'client_or_disclaimed_runtime',
            settings_pane: 'privacy_security_automation',
            entitlement_id: 'com.apple.security.automation.apple-events',
          },
        },
        message: 'macOS denied Apple Events automation when launching Hopper from Claude Desktop.',
      },
      null,
      2
    ),
  },
  {
    id: 'linux_procps_xvfb',
    label: 'Linux Missing procps & Hopper libpython3.12t64',
    osHint: 'linux_x86_64',
    summary: 'Minimal Ubuntu 24.04 container missing procps ps binary and embedded Python shared library.',
    payload: JSON.stringify(
      {
        ok: false,
        healthy: false,
        scope: { mode: 'explicit', providers: ['hopper', 'ghidra'] },
        scope_checks: [
          {
            id: 'linux-owned-process-ps',
            classification: 'unhealthy',
            code: 'capability_unavailable',
            ps_command: '/bin/ps',
            ps_source: 'missing',
            message: 'Required procps-compatible ps executable not found at /bin/ps, /usr/bin/ps, or /run/current-system/sw/bin/ps.',
          },
          {
            id: 'hopper-demo-runtime',
            classification: 'unhealthy',
            code: 'demo_dialog_absent',
            embedded_python: {
              interpreter: '/usr/bin/python3',
              shared_library_loaded: false,
              suggested_package: 'libpython3.12t64',
            },
            message: 'Hopper embedded Python shared library failed to load on private Xvfb display.',
          },
        ],
      },
      null,
      2
    ),
  },
];
