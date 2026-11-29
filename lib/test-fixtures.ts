import fs from 'node:fs';
import path from 'node:path';

export interface EchoToolchainFixture {
  rootDir: string;
  ghidraDir: string;
  javaHome: string;
  hopperPath: string;
  cleanup: () => void;
}

function getHostDecompilerRelPath(): string {
  const platMap: Record<string, string> = {
    'win32:x64': path.join('win_x86_64', 'decompile.exe'),
    'linux:x64': path.join('linux_x86_64', 'decompile'),
    'linux:arm64': path.join('linux_arm_64', 'decompile'),
    'darwin:arm64': path.join('mac_arm_64', 'decompile'),
    'darwin:x64': path.join('mac_x86_64', 'decompile'),
  };
  return platMap[`${process.platform}:${process.arch}`] || path.join('linux_x86_64', 'decompile');
}

function writeExecutableFile(targetPath: string, content: string, executable = true): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, content, { encoding: 'utf8', mode: executable ? 0o755 : 0o600 });
  if (executable && process.platform !== 'win32') {
    try {
      fs.chmodSync(targetPath, 0o755);
    } catch {
      // Ignore chmod error on restricted filesystems
    }
  }
}

/**
 * TEST-ONLY FIXTURE:
 * Creates echo-script stubs (Ghidra, JDK, Hopper) inside a caller-owned temporary directory
 * exclusively for verifying that `lib/host-probe.ts` and `lib/readiness-engine.ts` detect
 * and reject non-functional echo stubs rather than attesting them as ready.
 *
 * Production status probes MUST NEVER invoke this helper.
 */
export function createEchoToolchainFixture(rootDir: string): EchoToolchainFixture {
  const isWin = process.platform === 'win32';
  const ghidraDir = path.resolve(rootDir, 'ghidra_12.2.1_PUBLIC');
  const javaHome = path.resolve(rootDir, 'jdk-25');
  const hopperPath = path.resolve(rootDir, 'hopper-v4', 'bin', isWin ? 'Hopper.exe' : 'Hopper');

  writeExecutableFile(
    path.resolve(ghidraDir, 'Ghidra', 'application.properties'),
    [
      'application.name=Ghidra',
      'application.version=12.2.1',
      'application.release.name=PUBLIC',
      'application.java.min=25',
      'application.java.max=25',
      '',
    ].join('\n'),
    false
  );

  const headlessRel = isWin
    ? path.join('support', 'analyzeHeadless.bat')
    : path.join('support', 'analyzeHeadless');
  writeExecutableFile(
    path.resolve(ghidraDir, headlessRel),
    isWin
      ? '@echo off\r\necho Ghidra 12.2.1 Headless Analyzer\r\n'
      : '#!/usr/bin/env sh\necho "Ghidra 12.2.1 Headless Analyzer"\n',
    true
  );

  const decompilerRel = getHostDecompilerRelPath();
  writeExecutableFile(
    path.resolve(ghidraDir, 'Ghidra', 'Features', 'Decompiler', 'os', decompilerRel),
    isWin
      ? '@echo off\r\necho Ghidra 12.2.1 Native Decompiler\r\n'
      : '#!/usr/bin/env sh\necho "Ghidra 12.2.1 Native Decompiler"\n',
    true
  );

  writeExecutableFile(
    path.resolve(javaHome, 'bin', isWin ? 'java.exe' : 'java'),
    isWin
      ? '@echo off\r\necho openjdk version "25.0.1" 2026-10-20 LTS\r\n'
      : '#!/usr/bin/env sh\necho "openjdk version \\"25.0.1\\" 2026-10-20 LTS"\n',
    true
  );

  writeExecutableFile(
    path.resolve(javaHome, 'bin', isWin ? 'javac.exe' : 'javac'),
    isWin
      ? '@echo off\r\necho javac 25.0.1\r\n'
      : '#!/usr/bin/env sh\necho "javac 25.0.1"\n',
    true
  );

  writeExecutableFile(
    hopperPath,
    '#!/usr/bin/env sh\necho "Hopper Disassembler v4.11.1"\n',
    true
  );

  return {
    rootDir,
    ghidraDir,
    javaHome,
    hopperPath,
    cleanup: () => {
      try {
        fs.rmSync(rootDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors
      }
    },
  };
}
