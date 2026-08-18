import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assetDirectory = path.join(root, "config", "intranet-opencode", "bin");
const sourcePath = path.join(assetDirectory, "intranet-windows-job-runner.cs");
const carrierPath = path.join(assetDirectory, "intranet-windows-job-runner.exe.hex");
const forbiddenRawExecutablePath = path.join(assetDirectory, "intranet-windows-job-runner.exe");
const manifestPath = path.join(assetDirectory, "intranet-windows-job-runner.manifest.json");
const compilerRelativePath = path.join(
  "Microsoft.NET",
  "Framework64",
  "v4.0.30319",
  "csc.exe",
);
const expectedCompilerSha256 = "46809206887326d2d24db1eff1f3064de972c3451abe766b49111450a5e08e00";
const expectedCompilerFileVersion = "4.8.9221.0 built by: NET481REL1LAST_25H2";
const canonicalCompilerArguments = [
  "/nologo",
  "/target:exe",
  "/platform:x64",
  "/optimize+",
  "/debug-",
  "/checked+",
  "/warn:4",
  "/warnaserror+",
  "/langversion:5",
  "/filealign:512",
  "/out:<build-root>/intranet-windows-job-runner.exe",
  "<source>/intranet-windows-job-runner.cs",
];
const writeArtifacts = process.argv.slice(2).includes("--write");
if (process.argv.slice(2).some((argument) => argument !== "--write")) {
  throw new Error("JOB_RUNNER_BUILD_ARGUMENTS_INVALID");
}

await main();

async function main() {
  if (process.platform !== "win32") throw new Error("JOB_RUNNER_BUILD_WINDOWS_REQUIRED");
  await refuseRawExecutable();
  const windowsRoot = String(process.env.WINDIR || process.env.SystemRoot || "");
  if (!path.isAbsolute(windowsRoot)) throw new Error("JOB_RUNNER_BUILD_COMPILER_INVALID");
  const compilerPath = path.join(windowsRoot, compilerRelativePath);
  const compilerBytes = await fs.readFile(compilerPath);
  if (digest(compilerBytes) !== expectedCompilerSha256) {
    throw new Error("JOB_RUNNER_BUILD_COMPILER_DIGEST_MISMATCH");
  }
  const compilerFileVersion = readCompilerFileVersion(compilerPath);
  if (compilerFileVersion !== expectedCompilerFileVersion) {
    throw new Error("JOB_RUNNER_BUILD_COMPILER_VERSION_MISMATCH");
  }

  const buildRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-job-runner-build-"));
  try {
    const first = await compileOnce(compilerPath, path.join(buildRoot, "first"));
    const second = await compileOnce(compilerPath, path.join(buildRoot, "second"));
    if (!first.equals(second)) throw new Error("JOB_RUNNER_BUILD_NOT_REPRODUCIBLE");
    const carrierBytes = encodeCarrier(first);

    const [sourceBytes, normalizerBytes] = await Promise.all([
      fs.readFile(sourcePath),
      fs.readFile(fileURLToPath(import.meta.url)),
    ]);
    const manifest = {
      schemaVersion: "intranet-windows-job-runner-manifest.v2",
      protocolVersion: "intranet-windows-job-runner.v1",
      minimumWindows: {
        build: 14393,
        jobListAttribute: "PROC_THREAD_ATTRIBUTE_JOB_LIST",
      },
      source: {
        path: "intranet-windows-job-runner.cs",
        bytes: sourceBytes.length,
        sha256: digest(sourceBytes),
      },
      carrier: {
        path: "intranet-windows-job-runner.exe.hex",
        bytes: carrierBytes.length,
        sha256: digest(carrierBytes),
        encoding: "lowercase-hex-lf-utf8.v1",
      },
      executable: {
        path: "intranet-windows-job-runner.exe",
        bytes: first.length,
        sha256: digest(first),
        peMachine: "0x8664",
        architecture: "x64",
        runtime: "netfx4",
      },
      compiler: {
        path: compilerRelativePath.replaceAll("\\", "/"),
        fileVersion: compilerFileVersion,
        sha256: digest(compilerBytes),
        arguments: canonicalCompilerArguments,
      },
      normalizer: {
        path: "scripts/intranet-windows-job-runner-build.mjs",
        bytes: normalizerBytes.length,
        sha256: digest(normalizerBytes),
        policy: "pe-coff-timestamp-zero-and-module-mvid-zero.v1",
      },
    };
    const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");

    if (writeArtifacts) {
      await Promise.all([
        fs.writeFile(carrierPath, carrierBytes),
        fs.writeFile(manifestPath, manifestBytes),
      ]);
    }
    await refuseRawExecutable();
    const [trackedCarrier, trackedManifest] = await Promise.all([
      fs.readFile(carrierPath),
      fs.readFile(manifestPath),
    ]);
    if (!decodeCarrier(trackedCarrier).equals(first)) {
      throw new Error("JOB_RUNNER_BUILD_TRACKED_CARRIER_MISMATCH");
    }
    if (!trackedCarrier.equals(carrierBytes)) {
      throw new Error("JOB_RUNNER_BUILD_TRACKED_CARRIER_MISMATCH");
    }
    if (!trackedManifest.equals(manifestBytes)) throw new Error("JOB_RUNNER_BUILD_TRACKED_MANIFEST_MISMATCH");
    process.stdout.write(`${JSON.stringify({
      carrierBytes: carrierBytes.length,
      carrierSha256: digest(carrierBytes),
      executableBytes: first.length,
      executableSha256: digest(first),
      manifestBytes: manifestBytes.length,
      manifestSha256: digest(manifestBytes),
      sourceSha256: digest(sourceBytes),
    })}\n`);
  } finally {
    await fs.rm(buildRoot, { recursive: true, force: true });
  }
}

async function refuseRawExecutable() {
  const raw = await fs.lstat(forbiddenRawExecutablePath).catch((error) => {
    if (error?.code === "ENOENT") return null;
    throw error;
  });
  if (raw) throw new Error("JOB_RUNNER_BUILD_TRACKED_RAW_EXE_FORBIDDEN");
}

function encodeCarrier(executableBytes) {
  return Buffer.from(`${executableBytes.toString("hex")}\n`, "utf8");
}

function decodeCarrier(carrierBytes) {
  const source = carrierBytes.toString("utf8");
  if (
    !Buffer.from(source, "utf8").equals(carrierBytes)
    || !/^(?:[a-f0-9]{2})+\n$/u.test(source)
  ) throw new Error("JOB_RUNNER_BUILD_CARRIER_INVALID");
  const executableBytes = Buffer.from(source.slice(0, -1), "hex");
  if (!encodeCarrier(executableBytes).equals(carrierBytes)) {
    throw new Error("JOB_RUNNER_BUILD_CARRIER_INVALID");
  }
  validateNormalizedPortableExecutable(executableBytes);
  return executableBytes;
}

async function compileOnce(compilerPath, buildDirectory) {
  await fs.mkdir(buildDirectory, { recursive: true });
  const localSource = path.join(buildDirectory, "intranet-windows-job-runner.cs");
  const outputPath = path.join(buildDirectory, "intranet-windows-job-runner.exe");
  await fs.copyFile(sourcePath, localSource);
  const compileArguments = [
    "/nologo",
    "/target:exe",
    "/platform:x64",
    "/optimize+",
    "/debug-",
    "/checked+",
    "/warn:4",
    "/warnaserror+",
    "/langversion:5",
    "/filealign:512",
    `/out:${outputPath}`,
    localSource,
  ];
  const result = spawnSync(compilerPath, compileArguments, {
    cwd: buildDirectory,
    encoding: "utf8",
    env: process.env,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    const diagnostic = `${result.stdout || ""}${result.stderr || ""}`.trim();
    throw new Error(`JOB_RUNNER_BUILD_COMPILE_FAILED${diagnostic ? `: ${diagnostic}` : ""}`);
  }
  return normalizeManagedPortableExecutable(await fs.readFile(outputPath));
}

function normalizeManagedPortableExecutable(source) {
  const bytes = Buffer.from(source);
  if (bytes.length < 512 || bytes.readUInt16LE(0) !== 0x5a4d) {
    throw new Error("JOB_RUNNER_BUILD_PE_INVALID");
  }
  const peOffset = bytes.readUInt32LE(0x3c);
  if (peOffset + 24 > bytes.length || bytes.readUInt32LE(peOffset) !== 0x00004550) {
    throw new Error("JOB_RUNNER_BUILD_PE_INVALID");
  }
  const coffOffset = peOffset + 4;
  const machine = bytes.readUInt16LE(coffOffset);
  const sectionCount = bytes.readUInt16LE(coffOffset + 2);
  const optionalHeaderSize = bytes.readUInt16LE(coffOffset + 16);
  const characteristics = bytes.readUInt16LE(coffOffset + 18);
  const optionalHeaderOffset = coffOffset + 20;
  if (
    machine !== 0x8664
    || sectionCount < 1
    || (characteristics & 0x0002) === 0
    || (characteristics & 0x2000) !== 0
    || bytes.readUInt16LE(optionalHeaderOffset) !== 0x20b
  ) {
    throw new Error("JOB_RUNNER_BUILD_PE_SHAPE_INVALID");
  }
  if (optionalHeaderOffset + optionalHeaderSize > bytes.length || optionalHeaderSize < 240) {
    throw new Error("JOB_RUNNER_BUILD_PE_SHAPE_INVALID");
  }
  const dataDirectoryOffset = optionalHeaderOffset + 112;
  const debugRva = bytes.readUInt32LE(dataDirectoryOffset + (6 * 8));
  const debugSize = bytes.readUInt32LE(dataDirectoryOffset + (6 * 8) + 4);
  const certificateOffset = bytes.readUInt32LE(dataDirectoryOffset + (4 * 8));
  const certificateSize = bytes.readUInt32LE(dataDirectoryOffset + (4 * 8) + 4);
  if (debugRva !== 0 || debugSize !== 0 || certificateOffset !== 0 || certificateSize !== 0) {
    throw new Error("JOB_RUNNER_BUILD_PE_UNEXPECTED_DEBUG_OR_SIGNATURE");
  }
  const sectionTableOffset = optionalHeaderOffset + optionalHeaderSize;
  const sections = [];
  for (let index = 0; index < sectionCount; index += 1) {
    const offset = sectionTableOffset + (index * 40);
    if (offset + 40 > bytes.length) throw new Error("JOB_RUNNER_BUILD_PE_SHAPE_INVALID");
    sections.push({
      virtualSize: bytes.readUInt32LE(offset + 8),
      virtualAddress: bytes.readUInt32LE(offset + 12),
      rawSize: bytes.readUInt32LE(offset + 16),
      rawOffset: bytes.readUInt32LE(offset + 20),
    });
  }
  const cliRva = bytes.readUInt32LE(dataDirectoryOffset + (14 * 8));
  const cliSize = bytes.readUInt32LE(dataDirectoryOffset + (14 * 8) + 4);
  if (cliRva === 0 || cliSize < 72) throw new Error("JOB_RUNNER_BUILD_CLI_INVALID");
  const cliOffset = rvaToOffset(cliRva, sections, bytes.length);
  if (cliOffset + cliSize > bytes.length || bytes.readUInt32LE(cliOffset) < 72) {
    throw new Error("JOB_RUNNER_BUILD_CLI_INVALID");
  }
  const strongNameRva = bytes.readUInt32LE(cliOffset + 32);
  const strongNameSize = bytes.readUInt32LE(cliOffset + 36);
  if (strongNameRva !== 0 || strongNameSize !== 0) {
    throw new Error("JOB_RUNNER_BUILD_UNEXPECTED_STRONG_NAME");
  }
  const metadataRva = bytes.readUInt32LE(cliOffset + 8);
  const metadataSize = bytes.readUInt32LE(cliOffset + 12);
  const metadataOffset = rvaToOffset(metadataRva, sections, bytes.length);
  if (metadataOffset + metadataSize > bytes.length || bytes.readUInt32LE(metadataOffset) !== 0x424a5342) {
    throw new Error("JOB_RUNNER_BUILD_METADATA_INVALID");
  }
  const versionLength = bytes.readUInt32LE(metadataOffset + 12);
  let streamCursor = align4(metadataOffset + 16 + versionLength);
  if (streamCursor + 4 > metadataOffset + metadataSize) {
    throw new Error("JOB_RUNNER_BUILD_METADATA_INVALID");
  }
  const streamCount = bytes.readUInt16LE(streamCursor + 2);
  streamCursor += 4;
  let guidHeap = null;
  for (let index = 0; index < streamCount; index += 1) {
    if (streamCursor + 8 > metadataOffset + metadataSize) {
      throw new Error("JOB_RUNNER_BUILD_METADATA_INVALID");
    }
    const relativeOffset = bytes.readUInt32LE(streamCursor);
    const size = bytes.readUInt32LE(streamCursor + 4);
    let nameEnd = streamCursor + 8;
    while (nameEnd < metadataOffset + metadataSize && bytes[nameEnd] !== 0) nameEnd += 1;
    if (nameEnd >= metadataOffset + metadataSize) throw new Error("JOB_RUNNER_BUILD_METADATA_INVALID");
    const name = bytes.subarray(streamCursor + 8, nameEnd).toString("ascii");
    if (name === "#GUID") {
      if (guidHeap) throw new Error("JOB_RUNNER_BUILD_GUID_HEAP_INVALID");
      guidHeap = { offset: metadataOffset + relativeOffset, size };
    }
    streamCursor = align4(nameEnd + 1);
  }
  if (!guidHeap || guidHeap.size !== 16 || guidHeap.offset + guidHeap.size > metadataOffset + metadataSize) {
    throw new Error("JOB_RUNNER_BUILD_GUID_HEAP_INVALID");
  }
  bytes.writeUInt32LE(0, coffOffset + 4);
  bytes.fill(0, guidHeap.offset, guidHeap.offset + guidHeap.size);
  validateNormalizedPortableExecutable(bytes);
  return bytes;
}

function validateNormalizedPortableExecutable(bytes) {
  if (bytes.length < 512 || bytes.readUInt16LE(0) !== 0x5a4d) {
    throw new Error("JOB_RUNNER_BUILD_PE_SHAPE_INVALID");
  }
  const peOffset = bytes.readUInt32LE(0x3c);
  if (
    peOffset < 0x40
    || peOffset + 24 > bytes.length
    || bytes.readUInt32LE(peOffset) !== 0x0000_4550
  ) throw new Error("JOB_RUNNER_BUILD_PE_SHAPE_INVALID");
  const coffOffset = peOffset + 4;
  const optionalHeaderSize = bytes.readUInt16LE(coffOffset + 16);
  const characteristics = bytes.readUInt16LE(coffOffset + 18);
  const optionalHeaderOffset = coffOffset + 20;
  if (
    bytes.readUInt16LE(coffOffset) !== 0x8664
    || bytes.readUInt32LE(coffOffset + 4) !== 0
    || (characteristics & 0x0002) === 0
    || (characteristics & 0x2000) !== 0
    || optionalHeaderSize < 240
    || optionalHeaderOffset + optionalHeaderSize > bytes.length
    || bytes.readUInt16LE(optionalHeaderOffset) !== 0x020b
  ) throw new Error("JOB_RUNNER_BUILD_PE_SHAPE_INVALID");
}

function rvaToOffset(rva, sections, fileLength) {
  for (const section of sections) {
    const size = Math.max(section.virtualSize, section.rawSize);
    if (rva < section.virtualAddress || rva >= section.virtualAddress + size) continue;
    const offset = section.rawOffset + (rva - section.virtualAddress);
    if (offset >= fileLength) break;
    return offset;
  }
  throw new Error("JOB_RUNNER_BUILD_RVA_INVALID");
}

function align4(value) {
  return (value + 3) & ~3;
}

function digest(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function readCompilerFileVersion(compilerPath) {
  const escaped = compilerPath.replaceAll("'", "''");
  const result = spawnSync(
    path.join(String(process.env.SystemRoot || process.env.WINDIR), "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `[Console]::OutputEncoding=[Text.Encoding]::UTF8;(Get-Item -LiteralPath '${escaped}').VersionInfo.FileVersion`,
    ],
    { encoding: "utf8", windowsHide: true },
  );
  if (result.error || result.status !== 0) throw new Error("JOB_RUNNER_BUILD_COMPILER_VERSION_FAILED");
  return String(result.stdout || "").trim();
}
