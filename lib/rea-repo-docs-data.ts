// Generated directly from https://github.com/morluto/rea (v6.10.1)
// Sources: docs/.vitepress/documentation.ts & docs/reference/supported-targets.md

export type ReaTargetCategoryId =
  | "native_binary"
  | "javascript_web"
  | "mobile_managed"
  | "firmware_media"
  | "packages_runtimes"
  | "runtime_data";

export interface ReaSupportedTargetItem {
  id: string;
  category: ReaTargetCategoryId;
  target: string;
  extracts: string;
  requirements: string;
  docSource: string | null;
}

export interface ReaDocGuideItem {
  title: string;
  source: string;
  route: string;
}

export interface ReaDocSection {
  section: string;
  items: ReaDocGuideItem[];
}

export const REA_SUPPORTED_TARGETS: ReaSupportedTargetItem[] = [
  {
    "id": "target_01",
    "category": "native_binary",
    "target": "Desktop installations",
    "extracts": "Runtime candidates, supporting files, component markers and next probes",
    "requirements": "Built-in bounded directory/header inspection; desktop applications",
    "docSource": "desktop-applications.md"
  },
  {
    "id": "target_02",
    "category": "native_binary",
    "target": "Native binaries",
    "extracts": "Pseudocode, assembly, strings, symbols, calls and references",
    "requirements": "Hopper, Ghidra, IDA or Kuna; native analysis",
    "docSource": "guides/native/native-investigation.md"
  },
  {
    "id": "target_03",
    "category": "native_binary",
    "target": "Offline ELF layout",
    "extracts": "Sections, segments, original symbols/relocations and static mitigation candidates",
    "requirements": "Caller-supplied pwntools on Linux x64; binary diagnostics",
    "docSource": "guides/native/binary-diagnostics.md"
  },
  {
    "id": "target_04",
    "category": "native_binary",
    "target": "Go binaries",
    "extracts": "Embedded compiler version, modules, replacements and build settings",
    "requirements": "Built-in static ELF/PE/thin Mach-O inspection; no Go installation required",
    "docSource": null
  },
  {
    "id": "target_05",
    "category": "firmware_media",
    "target": "GPU code objects",
    "extracts": "CUDA/HIP/AMDGPU targets and ABI, kernel and AMD PAL pipeline declarations, retained PTX text",
    "requirements": "Built-in static ELF/PE/fatbin/CUBIN/PTX inspection; GPU code objects",
    "docSource": "gpu-code-objects.md"
  },
  {
    "id": "target_06",
    "category": "packages_runtimes",
    "target": "Model artifacts",
    "extracts": "GGUF / safetensors metadata, tensor declarations and derived totals",
    "requirements": "Built-in header inspection; optional full-file hash; model files",
    "docSource": "model-artifacts.md"
  },
  {
    "id": "target_07",
    "category": "mobile_managed",
    "target": "IL2CPP metadata",
    "extracts": "Unity global-metadata.dat assembly images, type and method names and index ranges",
    "requirements": "Built-in static decoding of versions 24, 27, 29, 31 and 39; no Unity required",
    "docSource": null
  },
  {
    "id": "target_08",
    "category": "firmware_media",
    "target": "Godot PCK",
    "extracts": "Archive inventory and extraction, original header/directory facts and selected content identities",
    "requirements": "Built-in static formats 2, 3 and 4; no Godot required",
    "docSource": null
  },
  {
    "id": "target_09",
    "category": "packages_runtimes",
    "target": "tar archives",
    "extracts": "Member inventory and extraction for stored and gzip tar, including `.unitypackage`",
    "requirements": "Built-in static ustar, pax and GNU headers; tar archives",
    "docSource": "tar-archives.md"
  },
  {
    "id": "target_10",
    "category": "firmware_media",
    "target": "Switch NSO/NRO",
    "extracts": "Module id, segment layout and hashes, NRO icon/NACP/RomFS ranges; LZ4 segments decompressed",
    "requirements": "Built-in static header parsing; Switch executables",
    "docSource": "guides/firmware/switch-executables.md"
  },
  {
    "id": "target_11",
    "category": "firmware_media",
    "target": "GPU asset headers",
    "extracts": "DDS (incl. DX10), GLB, KTX and KTX2 header facts and declared regions; payloads not decoded",
    "requirements": "Built-in static header parsing; GPU asset headers",
    "docSource": "gpu-asset-headers.md"
  },
  {
    "id": "target_12",
    "category": "firmware_media",
    "target": "Media asset headers",
    "extracts": "Ogg Opus, RIFF/XMA2, Bink 2 and Vulkan pipeline-cache header facts and declared regions; payloads not decoded",
    "requirements": "Built-in static header parsing; media asset headers",
    "docSource": "media-asset-headers.md"
  },
  {
    "id": "target_13",
    "category": "firmware_media",
    "target": "Nintendo DS ROMs",
    "extracts": "Cartridge header, ARM9/ARM7 load facts, overlay tables and FNT/FAT file ranges; nothing decrypted",
    "requirements": "Built-in static header and table parsing; Nintendo DS ROMs",
    "docSource": "guides/firmware/nds-roms.md"
  },
  {
    "id": "target_14",
    "category": "firmware_media",
    "target": "Image4 containers",
    "extracts": "IM4P type, compression and keybag presence; IM4M properties and digests; stored payload bytes",
    "requirements": "Built-in static DER parsing; nothing decrypted; Image4 containers",
    "docSource": "guides/apple/image4-containers.md"
  },
  {
    "id": "target_15",
    "category": "firmware_media",
    "target": "Nintendo 64 ROMs",
    "extracts": "Cartridge header, CIC/IPL3 variant, CRC pair and big-endian program.z64; nothing executed",
    "requirements": "Built-in static header parsing; Nintendo 64 ROMs",
    "docSource": "guides/firmware/n64-roms.md"
  },
  {
    "id": "target_16",
    "category": "firmware_media",
    "target": "Sega Mega Drive ROMs",
    "extracts": "Vector table, header fields, declared and computed checksum, ROM and RAM ranges; SMD dumps de-interleaved",
    "requirements": "Built-in static header parsing; Sega Mega Drive ROMs",
    "docSource": "guides/firmware/mega-drive-roms.md"
  },
  {
    "id": "target_17",
    "category": "native_binary",
    "target": "Rust binaries",
    "extracts": "Embedded cargo-auditable crate names, versions, sources and dependency edges",
    "requirements": "Built-in static ELF/PE/thin Mach-O/WebAssembly module inspection; Rust binaries",
    "docSource": "rust-binaries.md"
  },
  {
    "id": "target_18",
    "category": "native_binary",
    "target": "LabVIEW artifacts",
    "extracts": "RSRC container header, LabVIEW version, block inventory and section coding",
    "requirements": "Built-in static RSRC parsing; LabVIEW RSRC containers",
    "docSource": "guides/native/labview-analysis.md"
  },
  {
    "id": "target_19",
    "category": "native_binary",
    "target": "PE certificates",
    "extracts": "Authenticode WIN_CERTIFICATE entries and PKCS#7 signer/X.509 identity fields",
    "requirements": "Built-in static PE inspection; PE certificates",
    "docSource": "pe-certificates.md"
  },
  {
    "id": "target_20",
    "category": "native_binary",
    "target": "PE imports",
    "extracts": "Import and delay-load DLL names, ordinals, IAT RVAs and pefile import hash",
    "requirements": "Built-in static PE inspection; PE imports",
    "docSource": "pe-imports.md"
  },
  {
    "id": "target_21",
    "category": "native_binary",
    "target": "Windows shortcuts",
    "extracts": "Shell Link target, arguments, working dir, ExtraData and Tracker droid facts",
    "requirements": "Built-in static LNK inspection; Windows shortcuts",
    "docSource": "guides/native/windows-shortcut.md"
  },
  {
    "id": "target_22",
    "category": "native_binary",
    "target": "ELF notes",
    "extracts": "PT_NOTE/SHT_NOTE owners, types, and supported note metadata",
    "requirements": "Built-in static ELF inspection; ELF notes",
    "docSource": "elf-notes.md"
  },
  {
    "id": "target_23",
    "category": "native_binary",
    "target": "DWARF compile units",
    "extracts": "Compile-unit name, directory, producer, language, and dwo_name",
    "requirements": "Built-in static ELF, Mach-O, and PE inspection; DWARF compile units",
    "docSource": "guides/native/dwarf-units.md"
  },
  {
    "id": "target_24",
    "category": "native_binary",
    "target": "ELF dependencies",
    "extracts": "DT_NEEDED, SONAME, RPATH/RUNPATH, GNU versions, and undefined imports",
    "requirements": "Built-in static ELF inspection; ELF dependencies",
    "docSource": "elf-dependencies.md"
  },
  {
    "id": "target_25",
    "category": "native_binary",
    "target": "Binary hardening",
    "extracts": "PIE, NX, RELRO, CFG and related header flags for ELF, PE and Mach-O",
    "requirements": "Built-in static header inspection; binary hardening",
    "docSource": "binary-hardening.md"
  },
  {
    "id": "target_26",
    "category": "mobile_managed",
    "target": "Apple IPS crashes",
    "extracts": ".ips metadata, threads, images, registers and documented crash classes",
    "requirements": "Built-in static JSON inspection; Apple IPS",
    "docSource": "apple-ips.md"
  },
  {
    "id": "target_27",
    "category": "native_binary",
    "target": "Linux kernel modules",
    "extracts": ".modinfo keys, __versions CRCs, this_module presence, and signature trailer",
    "requirements": "Built-in static ELF inspection; kernel modules",
    "docSource": "kernel-modules.md"
  },
  {
    "id": "target_28",
    "category": "packages_runtimes",
    "target": "Erlang BEAM",
    "extracts": "IFF chunks, atoms, exports, imports, lambdas and the Code header",
    "requirements": "Built-in static BEAM inspection; Erlang BEAM",
    "docSource": "erlang-beam.md"
  },
  {
    "id": "target_29",
    "category": "packages_runtimes",
    "target": "Debian packages",
    "extracts": "ar members, control identity and relationships, maintainer-script presence, data inventory",
    "requirements": "Built-in static `.deb` inspection; Debian packages",
    "docSource": "deb-package.md"
  },
  {
    "id": "target_30",
    "category": "mobile_managed",
    "target": "NuGet packages",
    "extracts": "Package identity, dependency groups, license, repository and ZIP contents",
    "requirements": "Built-in static .nupkg inspection; NuGet packages",
    "docSource": "guides/managed/nuget-nupkg.md"
  },
  {
    "id": "target_31",
    "category": "mobile_managed",
    "target": "VS Code extensions",
    "extracts": "Identity from both manifests, activation, contributes, native/wasm members and ZIP inventory",
    "requirements": "Built-in static .vsix inspection; VS Code extensions",
    "docSource": "guides/managed/vsix-package.md"
  },
  {
    "id": "target_32",
    "category": "packages_runtimes",
    "target": "OCI image layouts",
    "extracts": "Layout version, index entries, image config, layers and blob digest verification",
    "requirements": "Built-in static directory inspection; OCI image layouts",
    "docSource": "guides/artifacts/oci-image-layout.md"
  },
  {
    "id": "target_33",
    "category": "packages_runtimes",
    "target": "WASM artifact",
    "extracts": "Validation, sections, exact import/export WAT forms and decoded WAT",
    "requirements": "Caller-supplied WABT; `inspect_wasm_artifact`",
    "docSource": "guides/wasm/wasm-artifacts.md"
  },
  {
    "id": "target_34",
    "category": "native_binary",
    "target": "YARA rule matches",
    "extracts": "Matching rules, tags, metadata and string offsets from caller-supplied rule files",
    "requirements": "Caller-supplied yara 4.x; YARA rule matches",
    "docSource": "guides/native/yara-matches.md"
  },
  {
    "id": "target_35",
    "category": "packages_runtimes",
    "target": "EVM bytecode",
    "extracts": "Dispatch selectors, byte offsets, inferred arguments and mutability",
    "requirements": "Local raw/hex carrier on Linux x64; offline EVM guide",
    "docSource": "guides/evm/evm-bytecode.md"
  },
  {
    "id": "target_36",
    "category": "runtime_data",
    "target": "SQLite databases",
    "extracts": "Tables, columns, indexes, views, triggers and selected ordinary-table rows",
    "requirements": "Local database/WAL snapshot; REA on Node.js 24.x or 26.x (unavailable on 22.x)",
    "docSource": null
  },
  {
    "id": "target_37",
    "category": "runtime_data",
    "target": "Recorded Linux crashes",
    "extracts": "Raw notes, every recorded thread's registers/signals and optional mapping candidates",
    "requirements": "Caller-supplied pwntools on Linux x64; optional GDB/pwndbg; recorded crashes",
    "docSource": "guides/native/recorded-crashes.md"
  },
  {
    "id": "target_38",
    "category": "javascript_web",
    "target": "JavaScript / Electron",
    "extracts": "Modules, imports, source maps, routes, IPC, native add-ons, `rea audit-release-exposure`",
    "requirements": "Node.js and npm; Linux: procps-compatible `ps`; application analysis",
    "docSource": "guides/javascript/javascript-application-workflows.md"
  },
  {
    "id": "target_39",
    "category": "javascript_web",
    "target": "Websites",
    "extracts": "Page structure, scripts, network observations and requested screenshots",
    "requirements": "A Chrome-family browser; browser analysis",
    "docSource": "guides/web/browser-observation.md"
  },
  {
    "id": "target_40",
    "category": "javascript_web",
    "target": "Saved network captures",
    "extracts": "Requests, responses, exposed payloads and source locations",
    "requirements": "HAR or Fiddler Everywhere SAZ; mitmdump on Linux for native mitmproxy; capture guide",
    "docSource": "guides/web/web-network-captures.md"
  },
  {
    "id": "target_41",
    "category": "mobile_managed",
    "target": ".NET assemblies",
    "extracts": "Metadata, CIL instructions, declared native dependencies and build comparisons",
    "requirements": "None (static only); managed-code guide",
    "docSource": "guides/managed/managed-code-analysis.md"
  },
  {
    "id": "target_42",
    "category": "mobile_managed",
    "target": "Android APKs",
    "extracts": "Manifest declarations, classes, decompiled methods and references",
    "requirements": "Headless JADX and a full JDK on Linux/macOS/Windows x64; Android guide",
    "docSource": "guides/android/android-analysis.md"
  },
  {
    "id": "target_43",
    "category": "mobile_managed",
    "target": "APK signatures",
    "extracts": "v1/v2/v3/v3.1 signers, certificate fingerprints, key rotation and digest self-consistency",
    "requirements": "None (static only); `inspect_apk_signature`",
    "docSource": null
  },
  {
    "id": "target_44",
    "category": "mobile_managed",
    "target": "Android devices",
    "extracts": "Devices, packages, processes, logs, dumps, screen captures, and APK/file transfers",
    "requirements": "Caller-supplied adb (emulator or hardware); ADB guide",
    "docSource": "guides/android/adb-device-analysis.md"
  },
  {
    "id": "target_45",
    "category": "mobile_managed",
    "target": "JEB projects",
    "extracts": "Engine-backed project units, artifact digests and type/method pseudo-code",
    "requirements": "A caller-started JEB client serving MCP, selected with REA_JEB_MCP_URL; JEB guide",
    "docSource": "providers/jeb-analysis.md"
  },
  {
    "id": "target_46",
    "category": "mobile_managed",
    "target": "Android resources",
    "extracts": "Decoded manifest, string tables, locales and version facts",
    "requirements": "Caller-supplied Apktool launcher; resource guide",
    "docSource": "guides/android/apktool-resource-analysis.md"
  },
  {
    "id": "target_47",
    "category": "mobile_managed",
    "target": "Flutter apps",
    "extracts": "Dart snapshot hash, per-ABI library digests and engine build provenance",
    "requirements": "None (static APK parsing); Flutter guide",
    "docSource": "guides/android/flutter-analysis.md"
  },
  {
    "id": "target_48",
    "category": "firmware_media",
    "target": "Firmware",
    "extracts": "Regions, extraction results and native-analysis handoffs",
    "requirements": "Bundled UEFI/NVAR; external Binwalk/Unblob on Linux; firmware guide",
    "docSource": "guides/firmware/firmware-analysis.md"
  },
  {
    "id": "target_49",
    "category": "runtime_data",
    "target": "Recorded packets",
    "extracts": "Selected fields, repeated values, filters and decode-as rules",
    "requirements": "Linux: TShark 4.x + prlimit; capture guide",
    "docSource": "guides/data/packet-captures.md"
  },
  {
    "id": "target_50",
    "category": "runtime_data",
    "target": "Packet summaries",
    "extracts": "Endpoints, DNS, TLS SNI, protocol distribution and HTTP requests",
    "requirements": "Caller-supplied tshark and capinfos on Linux (prlimit) or Windows; pcap guide",
    "docSource": "guides/data/pcap-analysis.md"
  },
  {
    "id": "target_51",
    "category": "runtime_data",
    "target": "Recorded logic signals",
    "extracts": "Decoder annotations, sample ranges and diagnostics",
    "requirements": "Linux: sigrok-cli 0.7.2 + prlimit; signal recordings",
    "docSource": "guides/signals/signal-recordings.md"
  },
  {
    "id": "target_52",
    "category": "packages_runtimes",
    "target": "Packages and resources",
    "extracts": "File inventories, digests, plists, Apple bundle anatomy and extracted resources",
    "requirements": "Artifact and JavaScript guide, Apple applications",
    "docSource": "guides/javascript/javascript-artifact-reconstruction.md"
  },
  {
    "id": "target_53",
    "category": "runtime_data",
    "target": "Process behavior",
    "extracts": "Terminal output, interactions, exit and filesystem observations, and run comparisons",
    "requirements": "Linux/macOS with a native PTY; process capture",
    "docSource": "guides/runtime/process-capture.md"
  },
  {
    "id": "target_54",
    "category": "packages_runtimes",
    "target": "PyInstaller executables",
    "extracts": "CArchive members, Python version, entry scripts and extracted bytecode",
    "requirements": "None (static only); Python packaged applications",
    "docSource": "python-packaged-applications.md"
  },
  {
    "id": "target_55",
    "category": "packages_runtimes",
    "target": "Deno compile binaries",
    "extracts": "Virtual files, entry point, recorded options, npm snapshot length",
    "requirements": "None (static only); Deno compile executables",
    "docSource": "deno-standalone.md"
  }
];

export const REA_DOCUMENTATION_SECTIONS: ReaDocSection[] = [
  {
    "section": "Getting started",
    "items": [
      {
        "title": "Installation and setup",
        "source": "getting-started/installation.md",
        "route": "/installation"
      },
      {
        "title": "Supported targets and requirements",
        "source": "reference/supported-targets.md",
        "route": "/supported-targets"
      },
      {
        "title": "Client configuration and troubleshooting",
        "source": "getting-started/client-configuration.md",
        "route": "/client-configuration"
      },
      {
        "title": "CLI and Evidence",
        "source": "getting-started/cli.md",
        "route": "/cli"
      },
      {
        "title": "Guided MCP prompts and completion",
        "source": "getting-started/mcp-prompts.md",
        "route": "/mcp-prompts"
      }
    ]
  },
  {
    "section": "Desktop applications",
    "items": [
      {
        "title": "Desktop installation directories",
        "source": "desktop-applications.md",
        "route": "/desktop-applications"
      },
      {
        "title": "Desktop application capture",
        "source": "desktop-application-capture.md",
        "route": "/desktop-application-capture"
      },
      {
        "title": "Desktop application state",
        "source": "desktop-application-state.md",
        "route": "/desktop-application-state"
      },
      {
        "title": "Desktop application tasks",
        "source": "desktop-application-tasks.md",
        "route": "/desktop-application-tasks"
      },
      {
        "title": "Desktop application export",
        "source": "desktop-application-export.md",
        "route": "/desktop-application-export"
      },
      {
        "title": "Desktop build computer",
        "source": "desktop-build-computer.md",
        "route": "/desktop-build-computer"
      },
      {
        "title": "Desktop build witness",
        "source": "desktop-build-witness.md",
        "route": "/desktop-build-witness"
      }
    ]
  },
  {
    "section": "Agent environments",
    "items": [
      {
        "title": "Build RL environments with REA",
        "source": "agent-environments-quickstart.md",
        "route": "/agent-environments-quickstart"
      },
      {
        "title": "Agent environments from recorded captures",
        "source": "agent-environments.md",
        "route": "/agent-environments"
      }
    ]
  },
  {
    "section": "Native binaries",
    "items": [
      {
        "title": "Native binary investigation",
        "source": "guides/native/native-investigation.md",
        "route": "/native-investigation"
      },
      {
        "title": "Go binary build metadata",
        "source": "guides/native/go-binaries.md",
        "route": "/go-binaries"
      },
      {
        "title": "DWARF compile units",
        "source": "guides/native/dwarf-units.md",
        "route": "/dwarf-units"
      },
      {
        "title": "Offline binary diagnostics",
        "source": "guides/native/binary-diagnostics.md",
        "route": "/binary-diagnostics"
      },
      {
        "title": "YARA rule matches",
        "source": "guides/native/yara-matches.md",
        "route": "/yara-matches"
      },
      {
        "title": "ELF separate debug files",
        "source": "guides/native/elf-debug-link.md",
        "route": "/elf-debug-link"
      },
      {
        "title": "ELF and Mach-O initializer functions",
        "source": "guides/native/native-initializers.md",
        "route": "/native-initializers"
      },
      {
        "title": "ELF unwind function ranges",
        "source": "guides/native/elf-unwind-ranges.md",
        "route": "/elf-unwind-ranges"
      },
      {
        "title": "Mach-O function starts",
        "source": "guides/native/macho-function-starts.md",
        "route": "/macho-function-starts"
      },
      {
        "title": "Linux kernel build config",
        "source": "guides/native/kernel-build-config.md",
        "route": "/kernel-build-config"
      },
      {
        "title": "Recorded crash evidence",
        "source": "guides/native/recorded-crashes.md",
        "route": "/recorded-crashes"
      },
      {
        "title": "Windows Shell Link shortcuts",
        "source": "guides/native/windows-shortcut.md",
        "route": "/windows-shortcut"
      },
      {
        "title": "Acquired NTFS metadata",
        "source": "guides/native/ntfs-metadata.md",
        "route": "/ntfs-metadata"
      },
      {
        "title": "Binary hardening",
        "source": "binary-hardening.md",
        "route": "/binary-hardening"
      },
      {
        "title": "ELF note tables",
        "source": "elf-notes.md",
        "route": "/elf-notes"
      },
      {
        "title": "ELF dependency tables",
        "source": "elf-dependencies.md",
        "route": "/elf-dependencies"
      },
      {
        "title": "Linux kernel modules",
        "source": "kernel-modules.md",
        "route": "/kernel-modules"
      },
      {
        "title": "PE Authenticode certificate tables",
        "source": "pe-certificates.md",
        "route": "/pe-certificates"
      },
      {
        "title": "PE import and delay-load tables",
        "source": "pe-imports.md",
        "route": "/pe-imports"
      },
      {
        "title": "PE TLS callbacks and load configuration",
        "source": "pe-load-config.md",
        "route": "/pe-load-config"
      },
      {
        "title": "PE x64 exception-directory function ranges",
        "source": "guides/native/pe-unwind-ranges.md",
        "route": "/pe-unwind-ranges"
      },
      {
        "title": "PE overlay",
        "source": "guides/native/pe-overlay.md",
        "route": "/pe-overlay"
      },
      {
        "title": "Match native functions across builds",
        "source": "native-function-matching.md",
        "route": "/native-function-matching"
      },
      {
        "title": "Rust binary dependency metadata",
        "source": "rust-binaries.md",
        "route": "/rust-binaries"
      },
      {
        "title": "LabVIEW RSRC containers",
        "source": "guides/native/labview-analysis.md",
        "route": "/labview-analysis"
      },
      {
        "title": "Static CUDA and HIP code objects",
        "source": "gpu-code-objects.md",
        "route": "/gpu-code-objects"
      }
    ]
  },
  {
    "section": "JavaScript and Electron",
    "items": [
      {
        "title": "JavaScript Application Graph",
        "source": "guides/javascript/javascript-application-graph.md",
        "route": "/javascript-application-graph"
      },
      {
        "title": "Cross-layer JavaScript application workflows",
        "source": "guides/javascript/javascript-application-workflows.md",
        "route": "/javascript-application-workflows"
      },
      {
        "title": "JavaScript artifact reconstruction",
        "source": "guides/javascript/javascript-artifact-reconstruction.md",
        "route": "/javascript-artifact-reconstruction"
      },
      {
        "title": "JavaScript source recovery",
        "source": "guides/javascript/javascript-recovery.md",
        "route": "/javascript-recovery"
      },
      {
        "title": "Passive Node and Electron runtime observation",
        "source": "guides/javascript/javascript-runtime-observation.md",
        "route": "/javascript-runtime-observation"
      },
      {
        "title": "JavaScript static/runtime reconciliation",
        "source": "guides/javascript/javascript-runtime-reconciliation.md",
        "route": "/javascript-runtime-reconciliation"
      },
      {
        "title": "Electron file-page observation",
        "source": "guides/javascript/electron-observation.md",
        "route": "/electron-observation"
      },
      {
        "title": "V8 code cache inspection",
        "source": "guides/javascript/v8-code-cache.md",
        "route": "/v8-code-cache"
      },
      {
        "title": "Electron fuse state",
        "source": "electron-fuses.md",
        "route": "/electron-fuses"
      },
      {
        "title": "Static JavaScript route inventory",
        "source": "javascript-route-inventory.md",
        "route": "/javascript-route-inventory"
      },
      {
        "title": "Bun standalone executables",
        "source": "bun-standalone.md",
        "route": "/bun-standalone"
      },
      {
        "title": "Deno compile executables",
        "source": "deno-standalone.md",
        "route": "/deno-standalone"
      },
      {
        "title": "Node.js single executable applications",
        "source": "node-sea.md",
        "route": "/node-sea"
      }
    ]
  },
  {
    "section": "Browser and captured websites",
    "items": [
      {
        "title": "Website observation with CDP",
        "source": "guides/web/browser-observation.md",
        "route": "/browser-observation"
      },
      {
        "title": "Browser scenario contract",
        "source": "guides/web/browser-scenario-contract.md",
        "route": "/browser-scenario-contract"
      },
      {
        "title": "Website runtime source attribution",
        "source": "guides/web/web-runtime.md",
        "route": "/web-runtime"
      },
      {
        "title": "Historical web network captures",
        "source": "guides/web/web-network-captures.md",
        "route": "/web-network-captures"
      },
      {
        "title": "HTTP/3 capture lab",
        "source": "http3-capture-lab.md",
        "route": "/http3-capture-lab"
      },
      {
        "title": "Captured website source locations",
        "source": "guides/web/web-source-location.md",
        "route": "/web-source-location"
      },
      {
        "title": "Captured website module relationships",
        "source": "guides/web/website-module-trace.md",
        "route": "/website-module-trace"
      },
      {
        "title": "Captured website scripts and static JavaScript analysis",
        "source": "guides/web/website-script-export.md",
        "route": "/website-script-export"
      },
      {
        "title": "Offline Playwright traces",
        "source": "playwright-traces.md",
        "route": "/playwright-traces"
      }
    ]
  },
  {
    "section": "Android applications",
    "items": [
      {
        "title": "Static Android APK analysis",
        "source": "guides/android/android-analysis.md",
        "route": "/android-analysis"
      },
      {
        "title": "Apktool resource decoding",
        "source": "guides/android/apktool-resource-analysis.md",
        "route": "/apktool-resource-analysis"
      },
      {
        "title": "ADB device inspection and acquisition",
        "source": "guides/android/adb-device-analysis.md",
        "route": "/adb-device-analysis"
      },
      {
        "title": "Flutter build identification",
        "source": "guides/android/flutter-analysis.md",
        "route": "/flutter-analysis"
      },
      {
        "title": "Android boot and vendor_boot images",
        "source": "android-boot-image.md",
        "route": "/android-boot-image"
      },
      {
        "title": "Android DTBO partition images",
        "source": "android-dtbo.md",
        "route": "/android-dtbo"
      },
      {
        "title": "APK signature schemes",
        "source": "apk-signature.md",
        "route": "/apk-signature"
      }
    ]
  },
  {
    "section": "Apple applications",
    "items": [
      {
        "title": "Apple Application Inventory Projection",
        "source": "guides/apple/apple-application-analysis.md",
        "route": "/apple-application-analysis"
      },
      {
        "title": "Apple IPS crash reports",
        "source": "apple-ips.md",
        "route": "/apple-ips"
      }
    ]
  },
  {
    "section": ".NET assemblies",
    "items": [
      {
        "title": "Managed-code analysis",
        "source": "guides/managed/managed-code-analysis.md",
        "route": "/managed-code-analysis"
      },
      {
        "title": "NuGet packages",
        "source": "guides/managed/nuget-nupkg.md",
        "route": "/nuget-nupkg"
      },
      {
        "title": "VS Code extension packages",
        "source": "guides/managed/vsix-package.md",
        "route": "/vsix-package"
      },
      {
        "title": ".NET single-file bundles",
        "source": "dotnet-bundles.md",
        "route": "/dotnet-bundles"
      },
      {
        "title": "IL2CPP metadata",
        "source": "il2cpp-metadata.md",
        "route": "/il2cpp-metadata"
      }
    ]
  },
  {
    "section": "Firmware",
    "items": [
      {
        "title": "Firmware analysis",
        "source": "guides/firmware/firmware-analysis.md",
        "route": "/firmware-analysis"
      },
      {
        "title": "Firmware interrupt and trap vector tables",
        "source": "guides/firmware/firmware-vector-tables.md",
        "route": "/firmware-vector-tables"
      },
      {
        "title": "Android OTA update payloads",
        "source": "guides/firmware/android-ota-payload.md",
        "route": "/android-ota-payload"
      },
      {
        "title": "Android Verified Boot vbmeta images",
        "source": "guides/firmware/android-vbmeta.md",
        "route": "/android-vbmeta"
      },
      {
        "title": "Android sparse images",
        "source": "guides/firmware/android-sparse-image.md",
        "route": "/android-sparse-image"
      },
      {
        "title": "UBI images",
        "source": "guides/firmware/ubi-images.md",
        "route": "/ubi-images"
      },
      {
        "title": "Flattened devicetree inspection",
        "source": "devicetree.md",
        "route": "/devicetree"
      },
      {
        "title": "ESP flash images",
        "source": "esp-flash-image.md",
        "route": "/esp-flash-image"
      },
      {
        "title": "ESP-IDF NVS partitions",
        "source": "guides/firmware/esp-nvs.md",
        "route": "/esp-nvs"
      },
      {
        "title": "ESP images",
        "source": "esp-image.md",
        "route": "/esp-image"
      },
      {
        "title": "U-Boot FIT images",
        "source": "fit-images.md",
        "route": "/fit-images"
      },
      {
        "title": "Qualcomm MBN images",
        "source": "guides/firmware/qualcomm-mbn-images.md",
        "route": "/qualcomm-mbn-images"
      },
      {
        "title": "Image4 containers",
        "source": "guides/apple/image4-containers.md",
        "route": "/image4-containers"
      },
      {
        "title": "Intel HEX and S-record images",
        "source": "hex-records.md",
        "route": "/hex-records"
      },
      {
        "title": "UF2 and DfuSe images",
        "source": "uf2-dfuse.md",
        "route": "/uf2-dfuse"
      },
      {
        "title": "U-Boot legacy uImage containers",
        "source": "uimage.md",
        "route": "/uimage"
      },
      {
        "title": "uClinux bFLT flat executables",
        "source": "bflt-executables.md",
        "route": "/bflt-executables"
      }
    ]
  },
  {
    "section": "Container images",
    "items": [
      {
        "title": "OCI image layouts",
        "source": "guides/artifacts/oci-image-layout.md",
        "route": "/oci-image-layout"
      }
    ]
  },
  {
    "section": "HarmonyOS packages",
    "items": [
      {
        "title": "Static HarmonyOS package inventory",
        "source": "guides/harmony/harmony-analysis.md",
        "route": "/harmony-analysis"
      }
    ]
  },
  {
    "section": "Packages and metadata",
    "items": [
      {
        "title": "Offline API contract inventory",
        "source": "api-contracts.md",
        "route": "/api-contracts"
      },
      {
        "title": "CycloneDX dependencies",
        "source": "guides/native/cyclonedx-view.md",
        "route": "/cyclonedx-view"
      },
      {
        "title": "Maven POM and Gradle module metadata",
        "source": "maven-gradle-metadata.md",
        "route": "/maven-gradle-metadata"
      },
      {
        "title": "Release exposure",
        "source": "release-exposure.md",
        "route": "/release-exposure"
      },
      {
        "title": "Model file declarations",
        "source": "model-artifacts.md",
        "route": "/model-artifacts"
      },
      {
        "title": "Python packaged applications",
        "source": "python-packaged-applications.md",
        "route": "/python-packaged-applications"
      },
      {
        "title": "Debian package inspection",
        "source": "deb-package.md",
        "route": "/deb-package"
      },
      {
        "title": "CPython pyc inspection",
        "source": "python-pyc.md",
        "route": "/python-pyc"
      },
      {
        "title": "Erlang BEAM files",
        "source": "erlang-beam.md",
        "route": "/erlang-beam"
      },
      {
        "title": "Godot PCK archives",
        "source": "godot-pck.md",
        "route": "/godot-pck"
      },
      {
        "title": "UnityFS AssetBundle archives",
        "source": "unityfs.md",
        "route": "/unityfs"
      },
      {
        "title": "iNES containers",
        "source": "ines-containers.md",
        "route": "/ines-containers"
      },
      {
        "title": "Nintendo DS ROMs",
        "source": "guides/firmware/nds-roms.md",
        "route": "/nds-roms"
      },
      {
        "title": "Sega Mega Drive ROMs",
        "source": "guides/firmware/mega-drive-roms.md",
        "route": "/mega-drive-roms"
      },
      {
        "title": "Nintendo 64 ROMs",
        "source": "guides/firmware/n64-roms.md",
        "route": "/n64-roms"
      },
      {
        "title": "WeChat mini-program wxapkg archives",
        "source": "wxapkg.md",
        "route": "/wxapkg"
      },
      {
        "title": "macOS flat installer packages",
        "source": "macos-pkg.md",
        "route": "/macos-pkg"
      },
      {
        "title": "ISO 9660 disc images",
        "source": "guides/firmware/iso9660-images.md",
        "route": "/iso9660-images"
      },
      {
        "title": "tar and gzip-compressed tar archives",
        "source": "tar-archives.md",
        "route": "/tar-archives"
      },
      {
        "title": "Nintendo Switch NSO and NRO executables",
        "source": "guides/firmware/switch-executables.md",
        "route": "/switch-executables"
      },
      {
        "title": "GPU asset headers: DDS, GLB, KTX and KTX2",
        "source": "gpu-asset-headers.md",
        "route": "/gpu-asset-headers"
      },
      {
        "title": "Media and cache asset headers: Ogg Opus, RIFF/XMA2, Bink 2 and Vulkan pipeline caches",
        "source": "media-asset-headers.md",
        "route": "/media-asset-headers"
      }
    ]
  },
  {
    "section": "WebAssembly",
    "items": [
      {
        "title": "Offline WebAssembly artifacts",
        "source": "guides/wasm/wasm-artifacts.md",
        "route": "/wasm-artifacts"
      }
    ]
  },
  {
    "section": "EVM contracts",
    "items": [
      {
        "title": "Offline EVM bytecode",
        "source": "guides/evm/evm-bytecode.md",
        "route": "/evm-bytecode"
      }
    ]
  },
  {
    "section": "Databases and recorded packets",
    "items": [
      {
        "title": "SQLite database snapshots",
        "source": "guides/data/sqlite-databases.md",
        "route": "/sqlite-databases"
      },
      {
        "title": "Recorded packet capture inspection",
        "source": "guides/data/packet-captures.md",
        "route": "/packet-captures"
      },
      {
        "title": "Packet capture summaries",
        "source": "guides/data/pcap-analysis.md",
        "route": "/pcap-analysis"
      }
    ]
  },
  {
    "section": "Process capture and instrumentation",
    "items": [
      {
        "title": "Process capture",
        "source": "guides/runtime/process-capture.md",
        "route": "/process-capture"
      },
      {
        "title": "Frida instrumentation",
        "source": "guides/runtime/frida-instrumentation.md",
        "route": "/frida-instrumentation"
      }
    ]
  },
  {
    "section": "Provider setup and formats",
    "items": [
      {
        "title": "Ghidra provider semantics",
        "source": "providers/ghidra-provider.md",
        "route": "/ghidra-provider"
      },
      {
        "title": "DOS MZ and COM analysis with Ghidra",
        "source": "providers/ghidra-dos.md",
        "route": "/ghidra-dos"
      },
      {
        "title": "Optional NativeAOT metadata recovery",
        "source": "providers/ghidra-nativeaot.md",
        "route": "/ghidra-nativeaot"
      },
      {
        "title": "MIPS ELF analysis through Ghidra",
        "source": "providers/ghidra-mips.md",
        "route": "/ghidra-mips"
      },
      {
        "title": "PSP static ELF analysis through Ghidra",
        "source": "providers/ghidra-psp.md",
        "route": "/ghidra-psp"
      },
      {
        "title": "RISC-V ELF analysis through Ghidra",
        "source": "providers/ghidra-riscv.md",
        "route": "/ghidra-riscv"
      },
      {
        "title": "Windows Ghidra P0",
        "source": "providers/windows-ghidra-p0.md",
        "route": "/windows-ghidra-p0"
      },
      {
        "title": "Headerless raw-binary analysis with Ghidra",
        "source": "providers/raw-binary.md",
        "route": "/raw-binary"
      },
      {
        "title": "IDA provider",
        "source": "providers/ida-provider.md",
        "route": "/ida-provider"
      },
      {
        "title": "JEB instrumentation and analysis",
        "source": "providers/jeb-analysis.md",
        "route": "/jeb-analysis"
      },
      {
        "title": "GameCube DOL analysis through Ghidra",
        "source": "ghidra-dol.md",
        "route": "/ghidra-dol"
      },
      {
        "title": "PowerPC ELF analysis through Ghidra",
        "source": "ghidra-ppc.md",
        "route": "/ghidra-ppc"
      },
      {
        "title": "Kuna provider",
        "source": "kuna-provider.md",
        "route": "/kuna-provider"
      },
      {
        "title": "Reverse-engineering tool integrations",
        "source": "reverse-engineering-tools.md",
        "route": "/reverse-engineering-tools"
      }
    ]
  },
  {
    "section": "Contracts and evidence",
    "items": [
      {
        "title": "MCP runtime contracts",
        "source": "reference/mcp-contracts.md",
        "route": "/mcp-contracts"
      },
      {
        "title": "Target failures",
        "source": "reference/target-failures.md",
        "route": "/target-failures"
      },
      {
        "title": "Directory identity",
        "source": "reference/directory-identity.md",
        "route": "/directory-identity"
      },
      {
        "title": "Reconstruction obligation ledgers",
        "source": "reference/reconstruction-obligation-ledgers.md",
        "route": "/reconstruction-obligation-ledgers"
      },
      {
        "title": "Reconstruction coverage",
        "source": "reconstruction-coverage.md",
        "route": "/reconstruction-coverage"
      }
    ]
  },
  {
    "section": "Development and verification",
    "items": [
      {
        "title": "Documentation ownership and authoring",
        "source": "development/documentation.md",
        "route": "/development/documentation"
      },
      {
        "title": "Settings and recovery",
        "source": "reference/limits-and-recovery.md",
        "route": "/design/limits-and-recovery"
      },
      {
        "title": "REA limit inventory",
        "source": "reference/rea-limit-inventory.md",
        "route": "/design/rea-limit-inventory"
      },
      {
        "title": "MCP tool design",
        "source": "development/tool-design.md",
        "route": "/tool-design"
      },
      {
        "title": "Testing REA",
        "source": "development/testing.md",
        "route": "/testing"
      },
      {
        "title": "Client and agent verification",
        "source": "development/client-verification.md",
        "route": "/client-verification"
      },
      {
        "title": "Reconstruction readiness conformance",
        "source": "development/reconstruction-readiness.md",
        "route": "/reconstruction-readiness"
      },
      {
        "title": "Releasing REA",
        "source": "development/releasing.md",
        "route": "/releasing"
      },
      {
        "title": "Testing lanes and provider verification",
        "source": "testing-lanes.md",
        "route": "/testing-lanes"
      },
      {
        "title": "Measure MCP catalog costs in Codex",
        "source": "mcp-catalog-evaluation.md",
        "route": "/mcp-catalog-evaluation"
      },
      {
        "title": "Static analysis in GitHub Actions",
        "source": "ci-analysis.md",
        "route": "/ci-analysis"
      }
    ]
  },
  {
    "section": "Release migrations",
    "items": [
      {
        "title": "Upgrading from REA 6.1 to 6.2",
        "source": "migrations/migration-6.2.md",
        "route": "/migration-6.2"
      }
    ]
  },
  {
    "section": "Signal recordings",
    "items": [
      {
        "title": "Recorded signal inspection",
        "source": "guides/signals/signal-recordings.md",
        "route": "/signal-recordings"
      }
    ]
  }
];
