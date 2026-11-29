import {
  REA_DOCUMENTATION_SECTIONS,
  REA_SUPPORTED_TARGETS,
  type ReaDocGuideItem,
  type ReaDocSection,
  type ReaSupportedTargetItem,
  type ReaTargetCategoryId,
} from './rea-repo-docs-data';

export {
  REA_DOCUMENTATION_SECTIONS,
  REA_SUPPORTED_TARGETS,
  type ReaDocGuideItem,
  type ReaDocSection,
  type ReaSupportedTargetItem,
  type ReaTargetCategoryId,
};

export const REA_REPO_META = {
  owner: 'morluto',
  repo: 'rea',
  fullName: 'morluto/rea',
  npmPackage: 'rea-agents',
  version: '6.10.1',
  githubUrl: 'https://github.com/morluto/rea',
  websiteUrl: 'https://rea.tools/',
  guidesUrl: 'https://rea.tools/guides/',
  showcaseUrl: 'https://rea.tools/showcase/',
  npmUrl: 'https://www.npmjs.com/package/rea-agents',
  skillsShUrl: 'https://skills.sh/morluto/rea/reverse-engineer-anything',
  agentEnvVersion: '0.9.1431',
  nodeRequirement: 'Node.js 22.23.4+, 24.22.1+, or 26.12.1+ (23.x, 25.x, prereleases rejected)',
  securityNotice:
    'Get REA strictly from morluto/rea on GitHub, rea.tools, or the rea-agents npm package. REA is intended for lawful research, security auditing, and interoperability analysis of software you own or are authorized to inspect.',
} as const;

export const REA_TARGET_CATEGORIES: {
  id: ReaTargetCategoryId | 'all';
  label: string;
}[] = [
  { id: 'all', label: 'All 55 Targets' },
  { id: 'native_binary', label: 'Native & OS' },
  { id: 'javascript_web', label: 'JS, Electron & Web' },
  { id: 'mobile_managed', label: 'Android, Apple & .NET' },
  { id: 'firmware_media', label: 'Firmware, ROMs & Assets' },
  { id: 'packages_runtimes', label: 'Packages, WASM & Models' },
  { id: 'runtime_data', label: 'Packets, Signals & Runtime' },
];

export const REA_TOOL_FAMILY_IDS = [
  'direct',
  'enhanced',
  'native',
  'artifact',
  'managed',
  'firmware',
  'uefi',
  'android',
  'pcap',
  'flutter',
  'frida',
  'apktool',
  'jeb',
  'adb',
  'browser',
  'electron',
  'javascript-runtime',
  'application',
  'session',
] as const;

export type ReaToolFamilyId = (typeof REA_TOOL_FAMILY_IDS)[number];

export interface ReaToolFamilySpec {
  id: ReaToolFamilyId;
  label: string;
  domain: 'Core & Session' | 'Native & Binary' | 'JS, Web & Desktop' | 'Mobile & Managed' | 'Firmware & Runtime';
  summary: string;
  sampleTools: string[];
  cliCommands: string[];
  defaultSelected: boolean;
}

export const REA_TOOL_FAMILIES: ReaToolFamilySpec[] = [
  {
    id: 'session',
    label: 'Session & Lifecycle',
    domain: 'Core & Session',
    summary: 'Open/close active binary or bundle sessions, inspect provider routing, and retrieve retained Evidence.',
    sampleTools: ['open_binary', 'close_binary', 'binary_session', 'get_evidence_bundle', 'export_evidence_bundle'],
    cliCommands: ['rea providers --json', 'rea capabilities --json', 'rea doctor --json'],
    defaultSelected: true,
  },
  {
    id: 'direct',
    label: 'Direct Provider Operations',
    domain: 'Native & Binary',
    summary: 'List documents, procedures, disassembly, strings, and cross-references directly from Ghidra, Hopper, IDA, or Kuna.',
    sampleTools: ['list_documents', 'list_procedures', 'analyze_function', 'search_strings', 'get_xrefs'],
    cliCommands: ['rea list-procedures <bin> --json', 'rea analyze-function <bin> <addr> --json'],
    defaultSelected: true,
  },
  {
    id: 'enhanced',
    label: 'Enhanced Investigation & Views',
    domain: 'Core & Session',
    summary: 'Summary-first paging (inspect_analysis_view), cross-build comparisons, call paths, and guided workflows.',
    sampleTools: ['inspect_analysis_view', 'compare_functions', 'compare_artifacts', 'build_call_path', 'guided_workflows', 'search_guidance', 'read_guidance_section'],
    cliCommands: ['rea inspect-analysis-view <view.json>', 'rea guided-workflows', 'rea guidance --query "..."'],
    defaultSelected: true,
  },
  {
    id: 'native',
    label: 'Native Binary & Hardening',
    domain: 'Native & Binary',
    summary: 'Static PE, ELF, and Mach-O layout, DWARF units, unwind ranges, hardening flags, objdump, Rizin, GDB, YARA, and native value tracing.',
    sampleTools: ['inspect_binary_layout', 'match_native_functions', 'trace_native_values', 'inspect_with_objdump', 'inspect_dwarf_units', 'inspect_pe_imports'],
    cliCommands: ['rea inspect-go-binary <bin> --json', 'rea inspect-rust-binary <bin> --json', 'rea inspect-with-objdump <bin> --json'],
    defaultSelected: true,
  },
  {
    id: 'artifact',
    label: 'Packages, Archives & Artifacts',
    domain: 'Core & Session',
    summary: 'Static inventories and extraction across ZIP, ASAR, DMG, PKG, DEB, TAR, OCI, PCK, UnityFS, GGUF, Safetensors, PyInstaller, Deno, and Bun.',
    sampleTools: ['inspect_artifact', 'extract_artifact', 'open_bundle_resources', 'inspect_model_artifact', 'inspect_wasm_artifact'],
    cliCommands: ['rea inspect-artifact <file> --detail summary --json', 'rea inspect-model-artifact <model.gguf> --json'],
    defaultSelected: true,
  },
  {
    id: 'application',
    label: 'JS / Electron Application Graph',
    domain: 'JS, Web & Desktop',
    summary: 'Engine-free static JavaScript and Electron bundle module graph, IPC boundaries, route inventory, and release-exposure audits.',
    sampleTools: ['analyze_javascript_application', 'audit_release_exposure', 'inventory_javascript_routes'],
    cliCommands: ['rea analyze-javascript-application <dir> --json', 'rea audit-release-exposure <dir> --json'],
    defaultSelected: true,
  },
  {
    id: 'browser',
    label: 'Browser CDP & RL Environments',
    domain: 'JS, Web & Desktop',
    summary: 'Observe open Chrome-family targets via CDP, run bounded scenarios, inspect HAR/SAZ/mitmproxy/qlog, and export AgentEnv bundles.',
    sampleTools: ['list_browser_targets', 'capture_browser_scenario', 'inspect_web_network_capture', 'export_environment_bundle'],
    cliCommands: ['rea environment-build ./session.har ./my-env --name my-env --json', 'rea capture-browser-scenario <spec.json>'],
    defaultSelected: true,
  },
  {
    id: 'electron',
    label: 'Electron Runtime & Fuses',
    domain: 'JS, Web & Desktop',
    summary: 'Inspect Electron fuses, preload scripts, ASAR integrity, and passive/active Electron page observation.',
    sampleTools: ['inspect_electron_fuses', 'observe_electron_page'],
    cliCommands: ['rea inspect-artifact app.asar --detail summary --json'],
    defaultSelected: true,
  },
  {
    id: 'javascript-runtime',
    label: 'JavaScript Runtime Reconciliation',
    domain: 'JS, Web & Desktop',
    summary: 'Passive Node/Electron runtime inspection, V8 code cache analysis, and static-vs-runtime reconciliation.',
    sampleTools: ['observe_javascript_runtime', 'reconcile_javascript_runtime'],
    cliCommands: ['rea analyze <directory> --json'],
    defaultSelected: false,
  },
  {
    id: 'managed',
    label: '.NET / Managed Assemblies',
    domain: 'Mobile & Managed',
    summary: 'Zero-engine static inspection of .NET PE/CLI metadata, CIL instructions, NuGet/VSIX packages, single-file bundles, and IL2CPP.',
    sampleTools: ['inspect_managed_artifact', 'inspect_managed_members', 'compare_managed_members', 'inspect_il2cpp_metadata'],
    cliCommands: ['rea inspect-managed-artifact Assembly.dll --json', 'rea inspect-il2cpp-metadata global-metadata.dat --json'],
    defaultSelected: true,
  },
  {
    id: 'android',
    label: 'Android APK & JADX',
    domain: 'Mobile & Managed',
    summary: 'Headless JADX decompilation, manifest parsing, APK v1-v3.1 signature verification, and class/method xrefs.',
    sampleTools: ['inspect_android_package', 'inspect_apk_signature'],
    cliCommands: ['rea inspect-android-package app.apk --json', 'rea inspect-apk-signature app.apk --json'],
    defaultSelected: true,
  },
  {
    id: 'apktool',
    label: 'Apktool Resource Decoding',
    domain: 'Mobile & Managed',
    summary: 'Decode Android resource tables, locales, XML manifests, and string tables via caller-supplied Apktool.',
    sampleTools: ['inspect_apktool_resources'],
    cliCommands: ['rea inspect-apktool-resources app.apk --json'],
    defaultSelected: false,
  },
  {
    id: 'flutter',
    label: 'Flutter Engine & Dart Snapshots',
    domain: 'Mobile & Managed',
    summary: 'Static Dart snapshot hashing, per-ABI native library digests, and Flutter engine provenance from APKs.',
    sampleTools: ['inspect_flutter_artifact'],
    cliCommands: ['rea inspect-flutter-artifact app.apk --json'],
    defaultSelected: false,
  },
  {
    id: 'adb',
    label: 'ADB Device Acquisition',
    domain: 'Mobile & Managed',
    summary: 'Inspect connected Android devices/emulators, packages, processes, logs, screen captures, and APK pulls.',
    sampleTools: ['adb_list_devices', 'adb_inspect_package', 'adb_pull_artifact'],
    cliCommands: ['rea adb-devices --json'],
    defaultSelected: false,
  },
  {
    id: 'jeb',
    label: 'JEB MCP Bridge',
    domain: 'Mobile & Managed',
    summary: 'Query a caller-started JEB decompiler instance via REA_JEB_MCP_URL for project units and pseudo-code.',
    sampleTools: ['jeb_list_units', 'jeb_decompile_method'],
    cliCommands: ['REA_JEB_MCP_URL=http://127.0.0.1:16161 rea providers --json'],
    defaultSelected: false,
  },
  {
    id: 'firmware',
    label: 'Firmware, ROMs & Extraction',
    domain: 'Firmware & Runtime',
    summary: 'ESP32 images/NVS, Android OTA/vbmeta/sparse/boot, FIT/uImage/UF2/DFU, UBI, vector tables, Binwalk/Unblob, and retro/console ROMs.',
    sampleTools: ['inspect_firmware_regions', 'extract_firmware'],
    cliCommands: ['rea inspect-artifact firmware.bin --json', 'rea extract-artifact flash.bin --json'],
    defaultSelected: false,
  },
  {
    id: 'uefi',
    label: 'UEFI Firmware & NVAR Stores',
    domain: 'Firmware & Runtime',
    summary: 'Built-in UEFI firmware volume, FFS file, and NVAR variable store inspection without external tools.',
    sampleTools: ['inspect_uefi_firmware'],
    cliCommands: ['rea inspect-artifact bios.rom --json'],
    defaultSelected: false,
  },
  {
    id: 'frida',
    label: 'Frida Dynamic Instrumentation',
    domain: 'Firmware & Runtime',
    summary: 'Bounded Frida instrumentation scripts for live call tracing and runtime hook evidence.',
    sampleTools: ['run_frida_script', 'list_frida_processes'],
    cliCommands: ['rea frida-processes --json'],
    defaultSelected: false,
  },
  {
    id: 'pcap',
    label: 'Packet Captures & Signal Logs',
    domain: 'Firmware & Runtime',
    summary: 'Offline PCAP/PCAPNG summaries via tshark/capinfos and logic-analyzer signal captures via sigrok-cli.',
    sampleTools: ['inspect_packet_capture', 'summarize_pcap', 'inspect_signal_recording'],
    cliCommands: ['rea inspect-packet-capture trace.pcapng --json'],
    defaultSelected: false,
  },
];

export interface ReaGuidedWorkflowSpec {
  id:
    | 'investigate_feature'
    | 'compare_application_versions'
    | 'verify_reconstruction'
    | 'trace_crash'
    | 'audit_residual_unknowns'
    | 'prepare_bounded_process_capture';
  title: string;
  description: string;
  requiredFamilies: ReaToolFamilyId[];
  optionalFamilies: ReaToolFamilyId[];
  arguments: {
    name: string;
    label: string;
    placeholder: string;
    required: boolean;
    completionSource?: string;
  }[];
  startingTools: string[];
}

export const REA_GUIDED_WORKFLOWS: ReaGuidedWorkflowSpec[] = [
  {
    id: 'investigate_feature',
    title: 'Investigate Feature',
    description: 'Trace a feature from discovery into relevant function or JavaScript/Electron module evidence.',
    requiredFamilies: ['session', 'enhanced'],
    optionalFamilies: ['direct', 'native', 'application', 'android', 'managed', 'artifact'],
    arguments: [
      { name: 'feature', label: 'Target Feature', placeholder: 'offline search or clipboard bridge', required: true },
      { name: 'document', label: 'Document / Target Path', placeholder: 'Notes or /abs/path/to/app', required: false, completionSource: 'list_documents' },
      { name: 'procedure', label: 'Starting Procedure (optional)', placeholder: '0x10004a20', required: false, completionSource: 'list_procedures' },
    ],
    startingTools: ['analyze_javascript_application', 'open_binary', 'inspect_analysis_view', 'analyze_function', 'build_call_path'],
  },
  {
    id: 'compare_application_versions',
    title: 'Compare Application Versions',
    description: 'Compare two shipped artifacts or builds using retained Evidence, with optional static and runtime follow-up.',
    requiredFamilies: ['session', 'enhanced', 'artifact'],
    optionalFamilies: ['direct', 'native', 'managed'],
    arguments: [
      { name: 'left_target', label: 'Baseline Build (v1)', placeholder: '/abs/path/v1/app.bin', required: true },
      { name: 'right_target', label: 'Updated Build (v2)', placeholder: '/abs/path/v2/app.bin', required: true },
      { name: 'focus', label: 'Comparison Focus', placeholder: 'export shape, auth parser, or IPC channels', required: false },
    ],
    startingTools: ['open_binary', 'inspect_artifact', 'compare_artifacts', 'match_native_functions', 'compare_functions'],
  },
  {
    id: 'verify_reconstruction',
    title: 'Verify Reconstruction',
    description: 'Evaluate a finite clean-room reconstruction specification against retained comparison Evidence.',
    requiredFamilies: ['session', 'enhanced'],
    optionalFamilies: ['direct', 'native'],
    arguments: [
      { name: 'evidence_id', label: 'Retained Evidence ID', placeholder: 'ev_9c1a7f...', required: true, completionSource: 'session_evidence_ledger' },
      { name: 'spec_summary', label: 'Reconstruction Target', placeholder: 'sound-pan helper or fixed-point angle calculation', required: true },
    ],
    startingTools: ['inspect_analysis_view', 'compare_functions', 'get_evidence_bundle'],
  },
  {
    id: 'trace_crash',
    title: 'Trace Crash',
    description: 'Correlate a crash symptom or recorded crash dump with static code paths and optional process capture evidence.',
    requiredFamilies: ['session', 'enhanced', 'native'],
    optionalFamilies: ['direct'],
    arguments: [
      { name: 'symptom', label: 'Crash Symptom / Signal', placeholder: 'SIGSEGV at 0x4018b0 in parser_loop', required: true },
      { name: 'crash_artifact', label: 'Crash Report / Core Path', placeholder: '/abs/path/report.ips or crash.core', required: false },
    ],
    startingTools: ['open_binary', 'inspect_binary_layout', 'analyze_function', 'build_call_path'],
  },
  {
    id: 'audit_residual_unknowns',
    title: 'Audit Residual Unknowns',
    description: 'Audit current residual-unknown heads and verify evidence-qualified resolution without overclaiming.',
    requiredFamilies: ['session', 'enhanced'],
    optionalFamilies: ['direct', 'application'],
    arguments: [
      { name: 'unknown_id', label: 'Residual Unknown Head (optional)', placeholder: 'unk_01', required: false, completionSource: 'residual_unknown_registry' },
      { name: 'scope', label: 'Audit Scope', placeholder: 'native callbacks and dynamically loaded modules', required: false },
    ],
    startingTools: ['get_evidence_bundle', 'inspect_analysis_view'],
  },
  {
    id: 'prepare_bounded_process_capture',
    title: 'Prepare Bounded Process Capture',
    description: 'Design a bounded, controlled process experiment (inputs, environment, timeout, filesystem scope) before execution.',
    requiredFamilies: ['session', 'enhanced'],
    optionalFamilies: ['native', 'browser'],
    arguments: [
      { name: 'target_command', label: 'Target Executable / App', placeholder: '/abs/path/to/cli --flag', required: true },
      { name: 'hypothesis', label: 'Behavior Hypothesis', placeholder: 'verify config file write and exit status on missing token', required: true },
    ],
    startingTools: ['inspect_analysis_view', 'get_evidence_bundle'],
  },
];

export interface ReaBridgeSubsystem {
  id: string;
  name: string;
  directory: string;
  language: string;
  fileCount: number;
  files: string[];
  role: string;
  supportedHosts: string;
}

export const REA_BRIDGES: ReaBridgeSubsystem[] = [
  {
    id: 'ghidra',
    name: 'Ghidra 12.2+ Headless Bridge',
    directory: 'bridge/ghidra',
    language: 'Java',
    fileCount: 12,
    files: [
      'ReaGhidraBridge.java',
      'ReaGhidraAnalysisOptions.java',
      'ReaGhidraApplySeeds.java',
      'ReaGhidraBundleActivator.java',
      'ReaGhidraExtensions.java',
      'ReaGhidraMipsSoftFloat.java',
      'ReaGhidraNoReturnFix.java',
      'ReaGhidraPrepareCom.java',
      'ReaGhidraPrepareDol.java',
      'ReaGhidraPrepareElfLoad.java',
      'ReaGhidraPrepareRaw.java',
      'ReaGhidraRiscvCallingConvention.java',
    ],
    role: 'Headless decompilation, DOS MZ/COM, GameCube DOL, MIPS soft-float, RISC-V calling conventions, raw binaries, and seed application.',
    supportedHosts: 'Windows 11 x64, macOS, Linux x64/arm64 (JDK 25+)',
  },
  {
    id: 'hopper',
    name: 'Hopper Disassembler Bridge',
    directory: 'bridge/hopper_bridge.py',
    language: 'Python',
    fileCount: 1,
    files: ['hopper_bridge.py'],
    role: 'Scripted Hopper v5/v6 analysis bridge supporting Mach-O, ELF, and PE procedures, strings, and pseudo-code.',
    supportedHosts: 'macOS 12+, Linux x86_64 (Xvfb headless)',
  },
  {
    id: 'ida',
    name: 'IDA Pro & Hex-Rays Bridge',
    directory: 'bridge/ida',
    language: 'Python',
    fileCount: 1,
    files: ['hexrays_queries.py'],
    role: 'Hex-Rays decompiler and IDAPython query bridge with optional native MCP integration.',
    supportedHosts: 'Windows, macOS, Linux (caller-licensed IDA)',
  },
  {
    id: 'nativeaot',
    name: '.NET NativeAOT Ghidra Extension',
    directory: 'bridge/nativeaot',
    language: 'Java',
    fileCount: 4,
    files: [
      'NativeAotDirectory.java',
      'NativeAotExtension.java',
      'NativeAotMethodConventions.java',
      'NativeAotTypeMetadata.java',
    ],
    role: 'Optional metadata, type layout, and method calling-convention recovery for .NET NativeAOT PE/ELF binaries.',
    supportedHosts: 'Ghidra 12.2+ hosts',
  },
  {
    id: 'android',
    name: 'Android JADX Bridge',
    directory: 'bridge/android',
    language: 'Java',
    fileCount: 1,
    files: ['ReaJadxBridge.java'],
    role: 'Headless JADX APK decompilation, class/method cross-references, and manifest inspection.',
    supportedHosts: 'Windows x64, macOS, Linux x64 (Full JDK)',
  },
  {
    id: 'cutter',
    name: 'Cutter / Rizin Bridge',
    directory: 'bridge/cutter',
    language: 'Python',
    fileCount: 1,
    files: ['rea_bridge.py'],
    role: 'Rizin/Cutter analysis and restricted/unrestricted session execution bridge with private ACL guards.',
    supportedHosts: 'macOS, Linux, Windows',
  },
  {
    id: 'native_ui_lldb',
    name: 'macOS Native UI & LLDB Tracer',
    directory: 'bridge/native',
    language: 'Swift & Python',
    fileCount: 4,
    files: ['ReaNativeUI.swift', 'NativeUIChildren.swift', 'NativeUIValues.swift', 'rea_lldb_tracer.py'],
    role: 'macOS accessibility tree/UI inspection and bounded LLDB runtime call tracing.',
    supportedHosts: 'macOS (Swift UI), macOS/Linux (LLDB)',
  },
  {
    id: 'process',
    name: 'Process Run Token Reader',
    directory: 'bridge/process',
    language: 'Swift',
    fileCount: 2,
    files: ['ProcessRunTokenReader.swift', 'ProcessRunTokenReaderMain.swift'],
    role: 'macOS process run-token and bounded execution observation helper.',
    supportedHosts: 'macOS',
  },
  {
    id: 'pwndbg',
    name: 'GDB / pwndbg Core Context',
    directory: 'bridge/pwndbg',
    language: 'Python',
    fileCount: 3,
    files: ['core_context.py', 'launch.py', 'launch_impl.py'],
    role: 'Persistent Linux GDB/pwndbg session launcher and crash core-context extraction.',
    supportedHosts: 'Linux x64',
  },
  {
    id: 'pwntools',
    name: 'pwntools Layout & Crash Bridge',
    directory: 'bridge/pwntools',
    language: 'Python',
    fileCount: 5,
    files: ['decoder_runtime.py', 'layout.py', 'layout_impl.py', 'recorded_crash.py', 'recorded_crash_impl.py'],
    role: 'Offline ELF layout analysis, register/signal extraction from recorded Linux crashes, and decoder runtime.',
    supportedHosts: 'Linux x64',
  },
  {
    id: 'mitmproxy',
    name: 'mitmproxy Traffic Capture Bridge',
    directory: 'bridge/mitmproxy',
    language: 'Python',
    fileCount: 1,
    files: ['capture.py'],
    role: 'Native mitmproxy flow inspection and structured HTTP/HTTPS capture normalization.',
    supportedHosts: 'Linux (mitmdump)',
  },
  {
    id: 'agentenv',
    name: 'AgentEnv RL Environment Bridge',
    directory: 'bridge/agentenv',
    language: 'Python',
    fileCount: 4,
    files: ['capture.py', 'computer.py', 'solve.py', 'solve_cleanup.py'],
    role: 'Desktop build-computer automation, task capture, witness verification, and AgentEnv v0.9.1431 RL export.',
    supportedHosts: 'Linux + Docker (Python 3.12)',
  },
];

export interface ReaShowcaseSpec {
  id: string;
  title: string;
  targetType: string;
  summary: string;
  verificationMetric: string;
  caseStudyUrl: string;
  repoUrl?: string;
  workflowTools: string[];
}

export const REA_SHOWCASES: ReaShowcaseSpec[] = [
  {
    id: 'dx_ball',
    title: 'DX-Ball: Reconstruct a Sound-Pan Calculation',
    targetType: 'Windows x86 Native Binary',
    summary:
      'Recovered a position-to-pan audio helper directly from x86 instructions and verified a clean-room C reconstruction against the compiled original.',
    verificationMetric: '3,205 original-x86 test cases · 63/63 compiled function bytes verified',
    caseStudyUrl: 'https://rea.tools/showcase/dx-ball/',
    repoUrl: 'https://github.com/N0zoM1z0/dx-ball',
    workflowTools: ['open_binary', 'analyze_function', 'compare_functions', 'verify_reconstruction'],
  },
  {
    id: 'notion',
    title: 'Notion: Trace the Electron Clipboard Bridge',
    targetType: 'Electron / JavaScript Application',
    summary:
      'Followed the renderer clipboard API across contextBridge preload boundaries and IPC handlers into the main Electron process to explain rich clipboard handling without source code.',
    verificationMetric: 'Zero native engine required · Full renderer -> preload -> main IPC evidence graph',
    caseStudyUrl: 'https://rea.tools/showcase/notion/',
    workflowTools: ['analyze_javascript_application', 'inspect_artifact', 'inspect_analysis_view', 'investigate_feature'],
  },
  {
    id: 'th04',
    title: 'TH04: Recover a DOS Bullet-Ring Calculation',
    targetType: 'PC-98 16-bit DOS Executable',
    summary:
      'Recovered fixed and aimed bullet-ring angle calculations from 16-bit PC-98 instructions via Ghidra DOS MZ/COM analysis and compared the C++ reconstruction against historical compiler output.',
    verificationMetric: '16-bit DOS MZ/COM via ReaGhidraPrepareCom · Exact historical compiler comparison',
    caseStudyUrl: 'https://rea.tools/showcase/th04/',
    repoUrl: 'https://github.com/N0zoM1z0/th04',
    workflowTools: ['open_binary', 'analyze_function', 'verify_reconstruction'],
  },
];

export interface ReaManagedSkillFile {
  id: string;
  title: string;
  repoPath: string;
  role: string;
}

export const REA_MANAGED_SKILLS: ReaManagedSkillFile[] = [
  {
    id: 'skill_main',
    title: 'SKILL.md — Core Reverse Engineer Anything Skill',
    repoPath: '.agents/skills/reverse-engineer-anything/SKILL.md',
    role: 'Primary agent workflow contract: connection hygiene, target routing, summary-first paging, and evidence discipline.',
  },
  {
    id: 'ref_evidence',
    title: 'Evidence, Comparison & Verification Workflows',
    repoPath: '.agents/skills/reverse-engineer-anything/references/evidence-workflows.md',
    role: 'Canonical Evidence records, retained references, compare_artifacts, compare_functions, and residual-unknown audits.',
  },
  {
    id: 'ref_javascript',
    title: 'JavaScript & Electron Application Artifacts',
    repoPath: '.agents/skills/reverse-engineer-anything/references/javascript-applications.md',
    role: 'ASAR extraction, route inventories, IPC tracing, source maps, and oversized display recovery.',
  },
  {
    id: 'ref_native',
    title: 'Native, Managed & Packaged Artifacts',
    repoPath: '.agents/skills/reverse-engineer-anything/references/native-and-artifacts.md',
    role: 'PE/ELF/Mach-O, Ghidra/Hopper/IDA, Apple resources, Go/Rust metadata, GGUF/Safetensors models, IL2CPP, and ESP32.',
  },
  {
    id: 'ref_android',
    title: 'Android Application Artifacts',
    repoPath: '.agents/skills/reverse-engineer-anything/references/android-applications.md',
    role: 'JADX decompilation, APK v1-v3.1 signatures, Apktool resource tables, Flutter snapshots, and ADB.',
  },
  {
    id: 'ref_runtime',
    title: 'Runtime Observation & Traffic Debugging',
    repoPath: '.agents/skills/reverse-engineer-anything/references/runtime-observation.md',
    role: 'Browser CDP, allowed_origins SPA discovery, Fiddler Everywhere SAZ, mitmproxy, Frida, LLDB, and process capture.',
  },
  {
    id: 'ref_environments',
    title: 'Agent Environments (RL) from Live Apps',
    repoPath: '.agents/skills/reverse-engineer-anything/references/environments.md',
    role: 'Recording web sessions with capture_browser_scenario, checking read/write coverage, and exporting AgentEnv bundles.',
  },
  {
    id: 'ref_desktop_build',
    title: 'Linux Desktop App RL Environment Builds',
    repoPath: '.agents/skills/reverse-engineer-anything/references/desktop-build.md',
    role: 'Driving Linux desktop apps on a build computer (`start_build_computer`), building seeds, and witnessing tasks.',
  },
  {
    id: 'ref_recovery',
    title: 'Connection, Deadlines & Task Recovery',
    repoPath: '.agents/skills/reverse-engineer-anything/references/connection-and-recovery.md',
    role: 'Recovery ladder, plugin vs setup ownership, client vs server deadlines, Codex tool approvals, and editable REA limits.',
  },
];

export const REA_ROOT_DOCS: { id: string; title: string; repoPath: string; description: string }[] = [
  { id: 'readme', title: 'README.md', repoPath: 'README.md', description: 'Official repository overview, quick start, showcases, and FAQ.' },
  { id: 'changelog', title: 'CHANGELOG.md', repoPath: 'CHANGELOG.md', description: 'Complete release history up to rea-agents v6.10.1.' },
  { id: 'security', title: 'SECURITY.md', repoPath: 'SECURITY.md', description: 'Vulnerability reporting and official distribution security policy.' },
  { id: 'disclaimer', title: 'DISCLAIMER.md', repoPath: 'DISCLAIMER.md', description: 'Lawful research, security auditing, and authorized-scope boundaries.' },
];

const ALLOWED_REPO_DOC_PATHS: ReadonlySet<string> = new Set([
  ...REA_ROOT_DOCS.map((d) => d.repoPath),
  ...REA_MANAGED_SKILLS.map((s) => s.repoPath),
  ...REA_DOCUMENTATION_SECTIONS.flatMap((sec) => sec.items.map((item) => `docs/${item.source}`)),
]);

export function isAllowedRepoDocPath(repoPath: string): boolean {
  if (typeof repoPath !== 'string' || repoPath.length === 0 || repoPath.length > 220) {
    return false;
  }
  if (repoPath.includes('..') || repoPath.includes('\\') || repoPath.startsWith('/')) {
    return false;
  }
  return ALLOWED_REPO_DOC_PATHS.has(repoPath);
}

export function getAllAllowedRepoDocPaths(): string[] {
  return Array.from(ALLOWED_REPO_DOC_PATHS);
}

export function isWorkflowAdvertised(
  workflow: ReaGuidedWorkflowSpec,
  selectedFamilies: ReadonlySet<ReaToolFamilyId>
): boolean {
  if (selectedFamilies.size === 0) return true;
  return workflow.requiredFamilies.every((fam) => selectedFamilies.has(fam));
}

export function buildToolFamilyScopeEnv(selectedFamilies: ReadonlySet<ReaToolFamilyId>): string {
  if (selectedFamilies.size === 0 || selectedFamilies.size === REA_TOOL_FAMILY_IDS.length) {
    return '# All 19 tool families advertised (unset REA_MCP_TOOL_FAMILIES)';
  }
  const ordered = REA_TOOL_FAMILY_IDS.filter((id) => selectedFamilies.has(id));
  return `REA_MCP_TOOL_FAMILIES=${ordered.join(',')}`;
}

export function renderGuidedWorkflowArtifacts(
  workflow: ReaGuidedWorkflowSpec,
  args: Record<string, string>,
  selectedFamilies: ReadonlySet<ReaToolFamilyId>
): {
  advertised: boolean;
  missingFamilies: ReaToolFamilyId[];
  mcpGetRequestJson: string;
  cliCommand: string;
  renderedPrompt: string;
} {
  const missingFamilies =
    selectedFamilies.size === 0
      ? []
      : workflow.requiredFamilies.filter((fam) => !selectedFamilies.has(fam));
  const advertised = missingFamilies.length === 0;

  const cleanArgs: Record<string, string> = {};
  for (const arg of workflow.arguments) {
    const val = (args[arg.name] ?? '').trim();
    if (val) {
      cleanArgs[arg.name] = val;
    } else if (arg.required) {
      cleanArgs[arg.name] = arg.placeholder;
    }
  }

  const mcpGetRequestJson = JSON.stringify(
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'prompts/get',
      params: {
        name: workflow.id,
        arguments: cleanArgs,
      },
    },
    null,
    2
  );

  const singleLineJson = JSON.stringify(cleanArgs).replace(/'/g, "'\\''");
  const cliCommand = `rea guided-workflows --action render --workflow-id ${workflow.id} --arguments-json '${singleLineJson}'`;

  const enabledOptional = workflow.optionalFamilies.filter(
    (fam) => selectedFamilies.size === 0 || selectedFamilies.has(fam)
  );

  const promptLines = [
    `# REA Guided Workflow: ${workflow.id}`,
    '',
    `Objective: ${workflow.description}`,
    '',
    '## Untrusted Selection Parameters',
    ...Object.entries(cleanArgs).map(([k, v]) => `- ${k}: ${v}`),
    '',
    '## Evidence & Investigation Rules (morluto/rea Contract)',
    '1. Keep observations, inferences, and residual unknowns strictly separate.',
    '2. Work summary-first (`detail: "summary"`) and page retained dossiers via `inspect_analysis_view` using `{"kind": "retained-evidence", "evidence_id": "<parent_evidence_id>"}`.',
    '3. Do not treat an empty completion list or truncated inventory page as proof of absence.',
    '',
    `## Active Starting Tools (${enabledOptional.length > 0 ? `optional routes: ${enabledOptional.join(', ')}` : 'core routes only'})`,
    ...workflow.startingTools.map((t) => `- ${t}`),
  ];

  return {
    advertised,
    missingFamilies,
    mcpGetRequestJson,
    cliCommand,
    renderedPrompt: promptLines.join('\n'),
  };
}

export function normalizeGitHubMarkdown(rawMarkdown: string, repoPath: string): string {
  const dirParts = repoPath.split('/').slice(0, -1);

  const resolveRepoRelative = (relPath: string): string => {
    const clean = relPath.split('#')[0].split('?')[0].trim();
    const anchor = relPath.includes('#') ? `#${relPath.split('#').slice(1).join('#')}` : '';
    const stack = [...dirParts];
    for (const seg of clean.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') {
        stack.pop();
      } else {
        stack.push(seg);
      }
    }
    return `${REA_REPO_META.githubUrl}/blob/8bb01b514ac766c0c3ecc8f362bd38186eaec9c2/${stack.join('/')}${anchor}`;
  };

  let text = rawMarkdown.replace(/\r\n/g, '\n');

  // Remove VitePress YAML frontmatter if present
  text = text.replace(/^---\n[\s\S]*?\n---\n+/, '');

  // Strip raw HTML badge/picture/table/anchor blocks commonly found in GitHub READMEs so react-markdown stays crisp
  text = text
    .replace(/<picture>[\s\S]*?<\/picture>/gi, '')
    .replace(/<table[\s\S]*?<\/table>/gi, '')
    .replace(/<a\s+[^>]*>\s*<img[^>]*>\s*<\/a>/gi, '')
    .replace(/<img[^>]*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:div|p|span|sub|sup|details|a)\b[^>]*>/gi, '')
    .replace(/<summary>\s*(?:<strong>)?([\s\S]*?)(?:<\/strong>)?\s*<\/summary>/gi, '\n### $1\n')
    .replace(/<code>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<strong>([\s\S]*?)<\/strong>/gi, '**$1**');

  // Remove inline Markdown badge images and relative image links that would otherwise 404 against localhost
  text = text
    .replace(/\[!\[[^\]]*\]\([^)]+\)\]\([^)]+\)/g, '')
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt: string, url: string) => {
      const trimmedUrl = url.trim();
      if (/^https?:\/\//i.test(trimmedUrl)) {
        return alt ? `*[Figure: ${alt}]*` : '';
      }
      return alt ? `*[Figure: ${alt}](${resolveRepoRelative(trimmedUrl)})*` : '';
    });

  // Rewrite relative Markdown links so clicking them opens the official morluto/rea file on GitHub instead of 404ing on localhost
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (full, label: string, href: string) => {
    const trimmed = href.trim();
    if (
      !trimmed ||
      trimmed.startsWith('#') ||
      /^https?:\/\//i.test(trimmed) ||
      /^mailto:/i.test(trimmed)
    ) {
      return full;
    }
    return `[${label}](${resolveRepoRelative(trimmed)})`;
  });

  // Collapse excessive blank lines left after removing raw HTML wrappers
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

