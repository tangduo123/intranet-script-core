#!/usr/bin/env node

import { spawn } from "node:child_process";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { lstat, open, readFile, readdir, realpath } from "node:fs/promises";
import { connect } from "node:net";
import os from "node:os";
import path from "node:path";
import { PassThrough, Transform } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import { fileURLToPath } from "node:url";

const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;
const MAX_CHILD_STDERR_BYTES = 1024 * 1024;
const MAX_PLAN_BYTES = 1024 * 1024;
const MAX_SEED_BYTES = 1024 * 1024;
const MAX_HEALER_PRETEST_CONFIG_BYTES = 2 * 1024 * 1024;
const MAX_HEALER_PRETEST_MESSAGE_BYTES = 16 * 1024;
const MAX_MCP_MESSAGE_BYTES = 8 * 1024 * 1024;
const MAX_MCP_FRAGMENT_COUNT = 4_096;
const MAX_LOGICAL_PATH_BYTES = 512;
const MAX_HEALER_TEST_IDENTITY_BYTES = 1_024;
const CHILD_TERMINATION_GRACE_MS = 2_000;
const WINDOWS_JOB_READY_TIMEOUT_MS = 5_000;
const WINDOWS_JOB_MANIFEST_SHA256 = "3052e61e5f9c02def5d1f76319b4cae33124f0dd1c4e0f34ce6a8b5957e16895";
const WINDOWS_JOB_STAGE_FILES = Object.freeze([
  "intranet-windows-job-runner.exe",
  "intranet-windows-job-runner.manifest.json",
  "playwright-mcp-launcher.mjs",
]);
const WINDOWS_JOB_PRELUDE_MAGIC = Buffer.from("INTRAJOBPRELUDE1", "ascii");
const WINDOWS_JOB_PRELUDE_MAX_PAYLOAD_BYTES = 1024 * 1024;
const WINDOWS_JOB_RESERVED_EXIT_CODES = new Set(Array.from({ length: 11 }, (_, index) => 240 + index));
const MAX_WINDOWS_COMMAND_LINE_CHARS = 32_767;
const MAX_WINDOWS_ENVIRONMENT_CHARS = 32_767;
const MAX_WINDOWS_JOB_ENTRIES = 1_024;
const MAX_WINDOWS_JOB_STRING_BYTES = 256 * 1024;
const HEALER_PRETEST_TIMEOUT_MS = 5_000;
const MCP_ROLES = new Set(["planner", "generator", "healer"]);
const HEALER_PRETEST_ENV_KEYS = Object.freeze([
  "AIAUTOTEST_HEALER_PRETEST_ENDPOINT",
  "AIAUTOTEST_HEALER_PRETEST_TOKEN",
]);
const HEALER_SPEC_LOADING_TOOLS = new Set(["test_debug", "test_run"]);
const HEALER_PRETEST_REQUEST_SCHEMA_VERSION = "intranet-opencode-healer-pretest-request.v1";
const HEALER_PRETEST_RESPONSE_SCHEMA_VERSION = "intranet-opencode-healer-pretest-response.v1";
const SHA256_PATTERN = /^[a-f0-9]{64}$/u;
const SAFE_PROJECT_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/u;
const SAFE_PATH_SEGMENT_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/u;
const WINDOWS_ENVIRONMENT_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_().-]*$/u;
const SYSTEM_ENV_KEYS = ["ComSpec", "PATHEXT", "SystemRoot", "TEMP", "TMP", "WINDIR"];

class LauncherFailure extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

async function main(input) {
  const [commandPath, cliPath, serverCommand, ...extraArguments] = process.argv.slice(2);
  if (
    !path.isAbsolute(String(commandPath || ""))
    || !path.isAbsolute(String(cliPath || ""))
    || serverCommand !== "run-test-mcp-server"
    || extraArguments.length !== 0
  ) fail("MCP_LAUNCHER_ARGUMENTS_INVALID");

  const expectedDigest = String(process.env.AIAUTOTEST_MCP_COMMAND_SHA256 || "").toLowerCase();
  if (!SHA256_PATTERN.test(expectedDigest)) fail("MCP_LAUNCHER_COMMAND_DIGEST_REQUIRED");
  const trustedCommand = await regularIdentityPath(commandPath, "MCP_LAUNCHER_COMMAND_INVALID");
  if (!pathEquals(trustedCommand, process.execPath)) fail("MCP_LAUNCHER_COMMAND_INVALID");
  const trustedCli = await regularIdentityPath(cliPath, "MCP_LAUNCHER_COMMAND_INVALID");
  const commandDigest = createHash("sha256").update(await readFile(trustedCli)).digest("hex");
  if (commandDigest !== expectedDigest) fail("MCP_LAUNCHER_COMMAND_DIGEST_MISMATCH");

  const stageDirectory = await regularDirectoryPath(process.cwd(), "MCP_LAUNCHER_STAGE_INVALID");
  const outputDirectory = await regularDirectoryPath(
    process.env.AIAUTOTEST_MCP_OUTPUT_DIR,
    "MCP_LAUNCHER_OUTPUT_INVALID",
  );
  if (!isStrictlyInside(stageDirectory, outputDirectory)) fail("MCP_LAUNCHER_OUTPUT_INVALID");
  const policy = await loadMcpPolicy(stageDirectory);
  const childWorkingDirectory = policy.role === "healer"
    ? policy.binding.prepare.workingDirectory
    : stageDirectory;

  const childEnvironment = {};
  for (const key of SYSTEM_ENV_KEYS) {
    copyOptionalEnvironment(childEnvironment, key);
  }
  copyOptionalEnvironment(childEnvironment, "NODE_PATH");
  copyOptionalEnvironment(childEnvironment, "PLAYWRIGHT_BROWSERS_PATH");
  copyOptionalEnvironment(childEnvironment, "AIAUTOTEST_TARGET_BASE_URL");
  copyOptionalEnvironment(childEnvironment, "AIAUTOTEST_BROWSER_PROXY");
  childEnvironment.PLAYWRIGHT_MCP_OUTPUT_DIR = outputDirectory;
  childEnvironment.PLAYWRIGHT_MCP_OUTPUT_MAX_SIZE = String(MAX_OUTPUT_BYTES);
  const targetArguments = policy.role === "healer"
    ? [trustedCli, serverCommand, "--headless", "--config", policy.binding.prepare.configPath]
    : [trustedCli, serverCommand, "--headless"];
  const windowsJobRunner = process.platform === "win32"
    ? await loadWindowsJobRunner()
    : null;
  const windowsJobPrelude = windowsJobRunner
    ? encodeWindowsJobPrelude({
      arguments: targetArguments,
      command: trustedCommand,
      environment: childEnvironment,
      workingDirectory: childWorkingDirectory,
    })
    : null;
  const supervisorEnvironment = windowsJobRunner
    ? await windowsSupervisorEnvironment()
    : childEnvironment;
  const child = spawn(
    windowsJobRunner || trustedCommand,
    windowsJobRunner ? [] : targetArguments,
    {
    cwd: childWorkingDirectory,
    detached: process.platform !== "win32",
    env: supervisorEnvironment,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
    },
  );
  let childClosed = false;
  let receivedSignal = null;
  let primaryFailure = null;
  let terminationPromise = null;
  const bridge = new McpPolicyBridge(policy);
  const childOutcome = new Promise((resolve, reject) => {
    child.once("error", () => reject(launcherFailure("MCP_LAUNCHER_SPAWN_FAILED")));
    child.once("close", (code, signal) => {
      childClosed = true;
      resolve({ code, signal });
    });
  });
  const recordFailure = (error, fallbackCode) => {
    if (!primaryFailure) {
      primaryFailure = error instanceof LauncherFailure ? error : launcherFailure(fallbackCode);
    }
  };
  const terminate = (signal = null) => {
    if (signal && !receivedSignal) receivedSignal = signal;
    if (!terminationPromise && !childClosed) {
      terminationPromise = ensureChildTreeTerminated(child, childOutcome).catch((error) => {
        recordFailure(error, "MCP_LAUNCHER_CHILD_TREE_TERMINATION_FAILED");
      });
    }
    return terminationPromise || Promise.resolve();
  };
  const onSigint = () => { void terminate("SIGINT"); };
  const onSigterm = () => { void terminate("SIGTERM"); };
  process.once("SIGINT", onSigint);
  process.once("SIGTERM", onSigterm);

  const responseBridge = policy.role === "healer" ? new McpResponseBridge(policy.binding) : null;
  const observedStdout = responseBridge ? child.stdout.pipe(responseBridge) : child.stdout;
  responseBridge?.once("error", (error) => {
    recordFailure(error, "MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
    child.stdout.unpipe(responseBridge);
    input.unpipe(bridge);
    bridge.unpipe(child.stdin);
    child.stdin.destroy();
    void terminate();
  });
  const stdoutForward = forwardBytes(observedStdout, process.stdout).catch((error) => {
    recordFailure(error, "MCP_LAUNCHER_OUTPUT_STREAM_FAILED");
    void terminate();
  });
  bridge.once("error", (error) => {
    recordFailure(error, "MCP_LAUNCHER_PROTOCOL_INVALID");
    input.unpipe(bridge);
    bridge.unpipe(child.stdin);
    child.stdin.destroy();
    void terminate();
  });
  child.stdin.once("error", (error) => {
    if (childClosed || terminationPromise) return;
    recordFailure(error, "MCP_LAUNCHER_PROTOCOL_STREAM_FAILED");
    void terminate();
  });

  let outcome;
  let stderrDrain = Promise.resolve();
  try {
    if (windowsJobPrelude) {
      await writeToStream(child.stdin, windowsJobPrelude.bytes);
      await waitForWindowsJobRunnerReady(
        child.stderr,
        windowsJobPrelude.digest,
        childOutcome,
      );
      stderrDrain = drainChildStderr(child.stderr).catch((error) => {
        recordFailure(error, "MCP_LAUNCHER_CHILD_STDERR_LIMIT_EXCEEDED");
        void terminate();
      });
      await writeToStream(
        child.stdin,
        Buffer.from(`INTRAJOBCOMMIT1 ${windowsJobPrelude.digest}\n`, "ascii"),
      );
    } else {
      stderrDrain = drainChildStderr(child.stderr).catch((error) => {
        recordFailure(error, "MCP_LAUNCHER_CHILD_STDERR_LIMIT_EXCEEDED");
        void terminate();
      });
    }
    input.pipe(bridge).pipe(child.stdin);
    outcome = await childOutcome;
    if (!terminationPromise) {
      terminationPromise = ensureChildTreeTerminated(child, childOutcome);
    }
    await terminationPromise;
  } catch (error) {
    recordFailure(error, "MCP_LAUNCHER_INTERNAL_FAILURE");
    await terminate();
  } finally {
    process.removeListener("SIGINT", onSigint);
    process.removeListener("SIGTERM", onSigterm);
    input.unpipe(bridge);
    bridge.unpipe(child.stdin);
    bridge.destroy();
    child.stdin.destroy();
  }
  await Promise.all([stdoutForward, stderrDrain]);
  if (policy.role === "healer" && policy.binding.conversation.inFlight !== null) {
    recordFailure(
      launcherFailure("MCP_LAUNCHER_HEALER_PRETEST_REJECTED"),
      "MCP_LAUNCHER_HEALER_PRETEST_REJECTED",
    );
  }
  await validateOutputDirectory(outputDirectory).catch(() => {
    recordFailure(null, "MCP_LAUNCHER_OUTPUT_LIMIT_EXCEEDED");
  });
  if (
    windowsJobRunner
    && Number.isInteger(outcome?.code)
    && WINDOWS_JOB_RESERVED_EXIT_CODES.has(outcome.code)
  ) {
    recordFailure(null, "MCP_LAUNCHER_JOB_RUNNER_FAILED");
  }
  if (primaryFailure) throw primaryFailure;
  if (!outcome) fail("MCP_LAUNCHER_CHILD_TREE_TERMINATION_FAILED");
  const terminatingSignal = receivedSignal || outcome.signal;
  if (terminatingSignal) {
    mirrorSignal(terminatingSignal);
    return;
  }
  process.exitCode = Number.isInteger(outcome.code) ? outcome.code : 1;
}

async function loadWindowsJobRunner() {
  const launcherPath = await regularIdentityPath(
    fileURLToPath(import.meta.url),
    "MCP_LAUNCHER_JOB_RUNNER_INVALID",
  );
  const assetDirectory = path.dirname(launcherPath);
  await assertWindowsJobRunnerStageClosure(assetDirectory);
  const manifestPath = path.join(assetDirectory, "intranet-windows-job-runner.manifest.json");
  const manifestBytes = await readStableAbsoluteFile(
    manifestPath,
    16 * 1024,
    "MCP_LAUNCHER_JOB_RUNNER_INVALID",
  );
  if (createHash("sha256").update(manifestBytes).digest("hex") !== WINDOWS_JOB_MANIFEST_SHA256) {
    fail("MCP_LAUNCHER_JOB_RUNNER_INVALID");
  }
  let manifest;
  try {
    manifest = JSON.parse(decodeUtf8(manifestBytes, "MCP_LAUNCHER_JOB_RUNNER_INVALID"));
  } catch (error) {
    if (error instanceof LauncherFailure) throw error;
    fail("MCP_LAUNCHER_JOB_RUNNER_INVALID");
  }
  if (
    !hasExactKeys(manifest, [
      "carrier",
      "compiler",
      "executable",
      "minimumWindows",
      "normalizer",
      "protocolVersion",
      "schemaVersion",
      "source",
    ])
    || manifest.schemaVersion !== "intranet-windows-job-runner-manifest.v2"
    || manifest.protocolVersion !== "intranet-windows-job-runner.v1"
    || !hasExactKeys(manifest.minimumWindows, ["build", "jobListAttribute"])
    || manifest.minimumWindows.build !== 14_393
    || manifest.minimumWindows.jobListAttribute !== "PROC_THREAD_ATTRIBUTE_JOB_LIST"
    || !hasExactKeys(manifest.carrier, ["bytes", "encoding", "path", "sha256"])
    || manifest.carrier.path !== "intranet-windows-job-runner.exe.hex"
    || manifest.carrier.bytes !== 37_889
    || manifest.carrier.sha256 !== "8c530d4c321d14306c25e2906bea7eae119253c909bc286f5e619e535187458b"
    || manifest.carrier.encoding !== "lowercase-hex-lf-utf8.v1"
    || !hasExactKeys(manifest.executable, [
      "architecture",
      "bytes",
      "path",
      "peMachine",
      "runtime",
      "sha256",
    ])
    || manifest.executable.path !== "intranet-windows-job-runner.exe"
    || !Number.isSafeInteger(manifest.executable.bytes)
    || manifest.executable.bytes <= 0
    || manifest.executable.bytes > 1024 * 1024
    || !SHA256_PATTERN.test(manifest.executable.sha256)
    || manifest.executable.peMachine !== "0x8664"
    || manifest.executable.architecture !== "x64"
    || manifest.executable.runtime !== "netfx4"
  ) fail("MCP_LAUNCHER_JOB_RUNNER_INVALID");
  const windowsBuild = Number.parseInt(os.release().split(".")[2] || "", 10);
  if (!Number.isInteger(windowsBuild) || windowsBuild < manifest.minimumWindows.build) {
    fail("MCP_LAUNCHER_JOB_RUNNER_UNSUPPORTED");
  }
  const executablePath = path.join(assetDirectory, manifest.executable.path);
  const executableBytes = await readStableAbsoluteFile(
    executablePath,
    1024 * 1024,
    "MCP_LAUNCHER_JOB_RUNNER_INVALID",
  );
  if (
    executableBytes.length !== manifest.executable.bytes
    || createHash("sha256").update(executableBytes).digest("hex") !== manifest.executable.sha256
  ) fail("MCP_LAUNCHER_JOB_RUNNER_INVALID");
  validateWindowsJobRunnerPortableExecutable(executableBytes);
  await assertWindowsJobRunnerStageClosure(assetDirectory);
  return executablePath;
}

async function assertWindowsJobRunnerStageClosure(assetDirectory) {
  let names;
  try {
    names = (await readdir(assetDirectory)).sort();
  } catch {
    fail("MCP_LAUNCHER_JOB_RUNNER_INVALID");
  }
  if (
    names.length !== WINDOWS_JOB_STAGE_FILES.length
    || names.some((name, index) => name !== WINDOWS_JOB_STAGE_FILES[index])
  ) fail("MCP_LAUNCHER_JOB_RUNNER_INVALID");
}

function validateWindowsJobRunnerPortableExecutable(bytes) {
  if (bytes.length < 512 || bytes.readUInt16LE(0) !== 0x5a4d) {
    fail("MCP_LAUNCHER_JOB_RUNNER_INVALID");
  }
  const peOffset = bytes.readUInt32LE(0x3c);
  if (
    peOffset < 0x40
    || peOffset + 24 > bytes.length
    || bytes.readUInt32LE(peOffset) !== 0x0000_4550
  ) fail("MCP_LAUNCHER_JOB_RUNNER_INVALID");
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
  ) fail("MCP_LAUNCHER_JOB_RUNNER_INVALID");
}

async function readStableAbsoluteFile(filePath, maxBytes, code) {
  const resolved = path.resolve(filePath);
  let handle;
  try {
    const beforeLink = await lstat(resolved, { bigint: true });
    const beforeRealPath = await realpath(resolved);
    if (
      !beforeLink.isFile()
      || beforeLink.isSymbolicLink()
      || beforeLink.nlink !== 1n
      || !pathEquals(beforeRealPath, resolved)
      || beforeLink.size <= 0n
      || beforeLink.size > BigInt(maxBytes)
    ) fail(code);
    handle = await open(resolved, "r");
    const before = await handle.stat({ bigint: true });
    if (!before.isFile() || before.nlink !== 1n || !sameFileSnapshot(beforeLink, before)) fail(code);
    const bytes = await readExactSnapshot(handle, Number(before.size), code);
    const confirmation = await readExactSnapshot(handle, Number(before.size), code);
    const after = await handle.stat({ bigint: true });
    const afterLink = await lstat(resolved, { bigint: true });
    const afterRealPath = await realpath(resolved);
    if (
      !bytes.equals(confirmation)
      || !sameFileSnapshot(before, after)
      || !sameFileSnapshot(after, afterLink)
      || !pathEquals(afterRealPath, resolved)
    ) fail(code);
    return bytes;
  } catch (error) {
    if (error instanceof LauncherFailure) throw error;
    fail(code);
  } finally {
    await handle?.close().catch(() => {});
  }
}

async function windowsSupervisorEnvironment() {
  const systemRoot = await regularDirectoryPath(
    process.env.SystemRoot,
    "MCP_LAUNCHER_JOB_RUNNER_ENVIRONMENT_INVALID",
  );
  const windowsDirectory = await regularDirectoryPath(
    process.env.WINDIR,
    "MCP_LAUNCHER_JOB_RUNNER_ENVIRONMENT_INVALID",
  );
  if (!pathEquals(systemRoot, windowsDirectory)) {
    fail("MCP_LAUNCHER_JOB_RUNNER_ENVIRONMENT_INVALID");
  }
  const environment = { SystemRoot: systemRoot, WINDIR: windowsDirectory };
  for (const key of ["TEMP", "TMP"]) {
    const value = process.env[key];
    if (typeof value !== "string" || !value) continue;
    environment[key] = await regularDirectoryPath(
      value,
      "MCP_LAUNCHER_JOB_RUNNER_ENVIRONMENT_INVALID",
    );
  }
  return environment;
}

function encodeWindowsJobPrelude({ arguments: targetArguments, command, environment, workingDirectory }) {
  if (
    !path.isAbsolute(command)
    || !path.isAbsolute(workingDirectory)
    || !Array.isArray(targetArguments)
    || targetArguments.length > MAX_WINDOWS_JOB_ENTRIES
  ) fail("MCP_LAUNCHER_JOB_RUNNER_PRELUDE_INVALID");
  const entries = Object.entries(environment);
  if (entries.length > MAX_WINDOWS_JOB_ENTRIES) fail("MCP_LAUNCHER_JOB_RUNNER_PRELUDE_INVALID");
  const normalizedEntries = entries.map(([key, value]) => {
    if (!WINDOWS_ENVIRONMENT_KEY_PATTERN.test(key) || typeof value !== "string") {
      fail("MCP_LAUNCHER_JOB_RUNNER_PRELUDE_INVALID");
    }
    return { key, sortKey: key.toUpperCase(), value };
  }).sort((left, right) => Buffer.compare(
    Buffer.from(left.sortKey, "ascii"),
    Buffer.from(right.sortKey, "ascii"),
  ));
  for (let index = 1; index < normalizedEntries.length; index += 1) {
    if (normalizedEntries[index - 1].sortKey === normalizedEntries[index].sortKey) {
      fail("MCP_LAUNCHER_JOB_RUNNER_PRELUDE_INVALID");
    }
  }
  let environmentCharacters = 1;
  for (const entry of normalizedEntries) {
    environmentCharacters += entry.key.length + 1 + entry.value.length + 1;
  }
  if (environmentCharacters > MAX_WINDOWS_ENVIRONMENT_CHARS) {
    fail("MCP_LAUNCHER_JOB_RUNNER_PRELUDE_INVALID");
  }
  const commandLine = [command, ...targetArguments].map(quoteWindowsArgument).join(" ");
  if (commandLine.length + 1 > MAX_WINDOWS_COMMAND_LINE_CHARS) {
    fail("MCP_LAUNCHER_JOB_RUNNER_PRELUDE_INVALID");
  }
  const payloadParts = [
    encodePreludeString(command),
    encodePreludeString(workingDirectory),
    encodeUint32(targetArguments.length),
    ...targetArguments.map(encodePreludeString),
    encodeUint32(normalizedEntries.length),
    ...normalizedEntries.flatMap(({ key, value }) => [
      encodePreludeString(key),
      encodePreludeString(value),
    ]),
  ];
  const payloadLength = payloadParts.reduce((total, part) => total + part.length, 0);
  if (payloadLength > WINDOWS_JOB_PRELUDE_MAX_PAYLOAD_BYTES) {
    fail("MCP_LAUNCHER_JOB_RUNNER_PRELUDE_INVALID");
  }
  const payload = Buffer.concat(payloadParts, payloadLength);
  const header = Buffer.alloc(56);
  WINDOWS_JOB_PRELUDE_MAGIC.copy(header, 0);
  header.writeUInt32LE(1, 16);
  header.writeUInt32LE(payload.length, 20);
  createHash("sha256").update(payload).digest().copy(header, 24);
  const bytes = Buffer.concat([header, payload], header.length + payload.length);
  return Object.freeze({
    bytes,
    digest: createHash("sha256").update(bytes).digest("hex"),
  });
}

function encodePreludeString(value) {
  if (typeof value !== "string" || value.includes("\0")) {
    fail("MCP_LAUNCHER_JOB_RUNNER_PRELUDE_INVALID");
  }
  const bytes = Buffer.from(value, "utf8");
  if (
    bytes.length > MAX_WINDOWS_JOB_STRING_BYTES
    || bytes.toString("utf8") !== value
  ) fail("MCP_LAUNCHER_JOB_RUNNER_PRELUDE_INVALID");
  return Buffer.concat([encodeUint32(bytes.length), bytes], bytes.length + 4);
}

function encodeUint32(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 0xffff_ffff) {
    fail("MCP_LAUNCHER_JOB_RUNNER_PRELUDE_INVALID");
  }
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
}

function quoteWindowsArgument(value) {
  if (!/[\s"]/u.test(value) && value) return value;
  let result = '"';
  let backslashes = 0;
  for (const character of value) {
    if (character === "\\") {
      backslashes += 1;
      continue;
    }
    if (character === '"') {
      result += "\\".repeat((backslashes * 2) + 1);
      result += '"';
      backslashes = 0;
      continue;
    }
    result += "\\".repeat(backslashes);
    backslashes = 0;
    result += character;
  }
  result += "\\".repeat(backslashes * 2);
  return `${result}"`;
}

function waitForWindowsJobRunnerReady(source, digest, childOutcome) {
  const expected = Buffer.from(`INTRAJOBREADY1 ${digest}\n`, "ascii");
  return new Promise((resolve, reject) => {
    const chunks = [];
    let length = 0;
    let settled = false;
    let timer;
    const finish = (error = null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      source.removeListener("data", onData);
      source.removeListener("end", onEnd);
      source.removeListener("error", onError);
      source.pause();
      if (error) reject(error);
      else resolve();
    };
    const onData = (chunk) => {
      chunks.push(Buffer.from(chunk));
      length += chunk.length;
      if (length > expected.length) {
        finish(launcherFailure("MCP_LAUNCHER_JOB_RUNNER_FAILED"));
        return;
      }
      if (length === expected.length) {
        const observed = Buffer.concat(chunks, length);
        finish(observed.equals(expected)
          ? null
          : launcherFailure("MCP_LAUNCHER_JOB_RUNNER_FAILED"));
      }
    };
    const onEnd = () => finish(launcherFailure("MCP_LAUNCHER_JOB_RUNNER_FAILED"));
    const onError = () => finish(launcherFailure("MCP_LAUNCHER_JOB_RUNNER_FAILED"));
    timer = setTimeout(
      () => finish(launcherFailure("MCP_LAUNCHER_JOB_RUNNER_FAILED")),
      WINDOWS_JOB_READY_TIMEOUT_MS,
    );
    source.on("data", onData);
    source.once("end", onEnd);
    source.once("error", onError);
    childOutcome.then(
      () => finish(launcherFailure("MCP_LAUNCHER_JOB_RUNNER_FAILED")),
      () => finish(launcherFailure("MCP_LAUNCHER_JOB_RUNNER_FAILED")),
    );
  });
}

function writeToStream(stream, bytes) {
  return new Promise((resolve, reject) => {
    if (stream.destroyed || !stream.writable) {
      reject(launcherFailure("MCP_LAUNCHER_PROTOCOL_STREAM_FAILED"));
      return;
    }
    stream.write(bytes, (error) => {
      if (error) reject(launcherFailure("MCP_LAUNCHER_PROTOCOL_STREAM_FAILED"));
      else resolve();
    });
  });
}

function hasExactKeys(value, keys) {
  return isPlainObject(value)
    && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...keys].sort());
}

async function loadMcpPolicy(stageDirectory) {
  const role = String(process.env.AIAUTOTEST_MCP_ROLE || "");
  if (!role) return Object.freeze({ binding: null, role: null, stageDirectory });
  if (!MCP_ROLES.has(role)) fail("MCP_LAUNCHER_POLICY_INVALID");
  if (role === "healer") {
    const environmentBinding = Object.fromEntries(HEALER_PRETEST_ENV_KEYS.map((key) => [
      key,
      String(process.env[key] || ""),
    ]));
    if (Object.values(environmentBinding).some((value) => !value)) {
      fail("MCP_LAUNCHER_HEALER_PRETEST_REQUIRED");
    }
    const binding = await loadHealerPretestBinding(stageDirectory, environmentBinding);
    return Object.freeze({ binding: Object.freeze(binding), role, stageDirectory });
  }
  if (role !== "generator") return Object.freeze({ binding: null, role, stageDirectory });

  const values = {
    planDigest: String(process.env.AIAUTOTEST_MCP_PLAN_SHA256 || ""),
    planPath: String(process.env.AIAUTOTEST_MCP_PLAN_PATH || ""),
    project: String(process.env.AIAUTOTEST_MCP_PROJECT || ""),
    seedDigest: String(process.env.AIAUTOTEST_MCP_SEED_SHA256 || ""),
    seedPath: String(process.env.AIAUTOTEST_MCP_SEED_PATH || ""),
  };
  if (Object.values(values).some((value) => !value)) {
    fail("MCP_LAUNCHER_GENERATOR_BINDING_REQUIRED");
  }
  if (
    !SHA256_PATTERN.test(values.planDigest)
    || !SHA256_PATTERN.test(values.seedDigest)
    || !SAFE_PROJECT_PATTERN.test(values.project)
  ) fail("MCP_LAUNCHER_POLICY_INVALID");
  const controlled = await readControlledBindings(stageDirectory, values);
  const binding = Object.freeze({ ...values, plan: controlled.plan });
  return Object.freeze({ binding, role, stageDirectory });
}

async function loadHealerPretestBinding(stageDirectory, environmentBinding) {
  const endpoint = environmentBinding.AIAUTOTEST_HEALER_PRETEST_ENDPOINT;
  const token = environmentBinding.AIAUTOTEST_HEALER_PRETEST_TOKEN;
  if (!validHealerPretestEndpoint(endpoint) || !SHA256_PATTERN.test(token)) {
    fail("MCP_LAUNCHER_HEALER_PRETEST_INVALID");
  }
  const binding = {
    conversation: {
      completedIds: new Set(),
      inFlight: null,
      requestIds: new Set(),
    },
    endpoint,
    token: Buffer.from(token, "hex"),
    usedNonces: new Set(),
  };
  let prepare;
  try {
    prepare = await requestHealerPretestBroker(binding, "prepare", {});
    prepare = await validateHealerPrepareResult(stageDirectory, prepare);
  } catch (error) {
    if (error instanceof LauncherFailure) throw error;
    fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
  }
  return Object.freeze({ ...binding, prepare });
}

function validHealerPretestEndpoint(value) {
  if (
    typeof value !== "string"
    || value.length === 0
    || Buffer.byteLength(value, "utf8") > 1_024
    || /[\0\r\n]/u.test(value)
  ) return false;
  if (process.platform === "win32") return value.startsWith("\\\\.\\pipe\\") && value.length > 9;
  return path.isAbsolute(value) && path.normalize(value) === value;
}

async function validateHealerPrepareResult(stageDirectory, value) {
  if (
    !isPlainObject(value)
    || !hasExactKeys(value, ["configPath", "workingDirectory"])
    || !path.isAbsolute(String(value.configPath || ""))
    || !path.isAbsolute(String(value.workingDirectory || ""))
  ) fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
  const workingDirectory = await regularDirectoryPath(
    value.workingDirectory,
    "MCP_LAUNCHER_HEALER_PRETEST_REJECTED",
  );
  const stagingRoot = path.dirname(stageDirectory);
  if (
    pathEquals(workingDirectory, stageDirectory)
    || !pathEquals(path.dirname(workingDirectory), stagingRoot)
  ) fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
  const configPath = path.resolve(value.configPath);
  if (!pathEquals(configPath, path.join(workingDirectory, "playwright.config.ts"))) {
    fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
  }
  await readStableAbsoluteFile(
    configPath,
    MAX_HEALER_PRETEST_CONFIG_BYTES,
    "MCP_LAUNCHER_HEALER_PRETEST_REJECTED",
  );
  return Object.freeze({ configPath, workingDirectory });
}

async function requestHealerPretestBroker(binding, operation, argumentsValue) {
  const nonce = freshHealerPretestNonce(binding.usedNonces);
  const unsignedRequest = {
    arguments: argumentsValue,
    nonce,
    operation,
    schemaVersion: HEALER_PRETEST_REQUEST_SCHEMA_VERSION,
  };
  const request = {
    ...unsignedRequest,
    mac: healerPretestMac(binding.token, unsignedRequest),
  };
  const response = await exchangeHealerPretestMessage(
    binding.endpoint,
    Buffer.from(`${canonicalJson(request)}\n`, "utf8"),
  );
  if (
    !isPlainObject(response)
    || !hasExactKeys(response, ["accepted", "mac", "nonce", "result", "schemaVersion"])
    || typeof response.accepted !== "boolean"
    || response.nonce !== nonce
    || !isPlainObject(response.result)
    || response.schemaVersion !== HEALER_PRETEST_RESPONSE_SCHEMA_VERSION
    || !SHA256_PATTERN.test(String(response.mac || ""))
  ) throw new Error("invalid broker response");
  const unsignedResponse = {
    accepted: response.accepted,
    nonce: response.nonce,
    result: response.result,
    schemaVersion: response.schemaVersion,
  };
  if (!equalHealerPretestMac(response.mac, healerPretestMac(binding.token, unsignedResponse))) {
    throw new Error("invalid broker response authentication");
  }
  if (!response.accepted) throw new Error("broker rejected request");
  return response.result;
}

function freshHealerPretestNonce(usedNonces) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const nonce = randomBytes(32).toString("hex");
    if (!usedNonces.has(nonce)) {
      usedNonces.add(nonce);
      return nonce;
    }
  }
  throw new Error("nonce generation failed");
}

function healerPretestMac(token, unsignedMessage) {
  return createHmac("sha256", token).update(canonicalJson(unsignedMessage), "utf8").digest("hex");
}

function equalHealerPretestMac(left, right) {
  const leftBytes = Buffer.from(left, "hex");
  const rightBytes = Buffer.from(right, "hex");
  return leftBytes.length === 32 && rightBytes.length === 32 && timingSafeEqual(leftBytes, rightBytes);
}

function exchangeHealerPretestMessage(endpoint, requestBytes) {
  if (requestBytes.length > MAX_HEALER_PRETEST_MESSAGE_BYTES) {
    return Promise.reject(new Error("broker request too large"));
  }
  return new Promise((resolve, reject) => {
    const socket = connect({ allowHalfOpen: true, path: endpoint });
    const chunks = [];
    let responseBytes = 0;
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      if (error) {
        socket.destroy();
        reject(error);
      } else {
        socket.destroy();
        resolve(value);
      }
    };
    socket.setTimeout(HEALER_PRETEST_TIMEOUT_MS, () => finish(new Error("broker timeout")));
    socket.once("connect", () => {
      socket.write(requestBytes, (error) => {
        if (error) finish(error);
      });
    });
    socket.on("data", (chunk) => {
      responseBytes += chunk.length;
      if (responseBytes > MAX_HEALER_PRETEST_MESSAGE_BYTES) {
        finish(new Error("broker response too large"));
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    socket.once("error", (error) => finish(error));
    socket.once("end", () => {
      try {
        const bytes = Buffer.concat(chunks, responseBytes);
        const source = decodeUtf8(bytes, "MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
        if (
          source.includes("\r")
          || !source.endsWith("\n")
          || source.slice(0, -1).includes("\n")
        ) throw new Error("invalid broker framing");
        const response = JSON.parse(source.slice(0, -1));
        if (source !== `${canonicalJson(response)}\n`) throw new Error("noncanonical broker response");
        finish(null, response);
      } catch (error) {
        finish(error);
      }
    });
    socket.once("close", () => {
      if (!settled) finish(new Error("broker closed without response"));
    });
  });
}

async function readControlledBindings(stageDirectory, binding) {
  const [planBytes] = await Promise.all([
    readStableStagedFile({
      code: "MCP_LAUNCHER_GENERATOR_BINDING_INVALID",
      expectedDigest: binding.planDigest,
      logicalPath: binding.planPath,
      maxBytes: MAX_PLAN_BYTES,
      requireContent: true,
      stageDirectory,
    }),
    readStableStagedFile({
      code: "MCP_LAUNCHER_GENERATOR_BINDING_INVALID",
      expectedDigest: binding.seedDigest,
      logicalPath: binding.seedPath,
      maxBytes: MAX_SEED_BYTES,
      requireContent: true,
      stageDirectory,
    }),
  ]);
  const plan = decodeUtf8(planBytes, "MCP_LAUNCHER_GENERATOR_BINDING_INVALID");
  if (!plan.trim()) fail("MCP_LAUNCHER_GENERATOR_BINDING_INVALID");
  return Object.freeze({ plan });
}

async function readStableStagedFile({
  code,
  expectedDigest,
  logicalPath,
  maxBytes,
  requireContent,
  stageDirectory,
}) {
  const resolved = await stagedLogicalPath(stageDirectory, logicalPath, code);
  let handle;
  try {
    const beforeLink = await lstat(resolved, { bigint: true });
    const beforeRealPath = await realpath(resolved);
    if (
      !beforeLink.isFile()
      || beforeLink.isSymbolicLink()
      || beforeLink.nlink !== 1n
      || !pathEquals(beforeRealPath, resolved)
    ) fail(code);
    handle = await open(resolved, "r");
    const before = await handle.stat({ bigint: true });
    if (
      !before.isFile()
      || before.nlink !== 1n
      || before.size > BigInt(maxBytes)
      || (requireContent && before.size === 0n)
      || !sameFileSnapshot(beforeLink, before)
    ) fail(code);
    const bytes = await readExactSnapshot(handle, Number(before.size), code);
    const confirmation = await readExactSnapshot(handle, Number(before.size), code);
    const after = await handle.stat({ bigint: true });
    const afterLink = await lstat(resolved, { bigint: true });
    const afterRealPath = await realpath(resolved);
    if (
      bytes.length !== Number(before.size)
      || !bytes.equals(confirmation)
      || !sameFileSnapshot(before, after)
      || !sameFileSnapshot(after, afterLink)
      || !pathEquals(afterRealPath, resolved)
    ) fail(code);
    if (createHash("sha256").update(bytes).digest("hex") !== expectedDigest) fail(code);
    return bytes;
  } catch (error) {
    if (error instanceof LauncherFailure) throw error;
    fail(code);
  } finally {
    await handle?.close().catch(() => {});
  }
}

async function readExactSnapshot(handle, size, code) {
  const bytes = Buffer.alloc(size);
  let offset = 0;
  while (offset < size) {
    const result = await handle.read(bytes, offset, size - offset, offset);
    if (!Number.isInteger(result.bytesRead) || result.bytesRead <= 0) fail(code);
    offset += result.bytesRead;
  }
  return bytes;
}

async function stagedLogicalPath(stageDirectory, value, code) {
  const logicalPath = String(value || "");
  if (
    !logicalPath
    || Buffer.byteLength(logicalPath, "utf8") > MAX_LOGICAL_PATH_BYTES
    || logicalPath.includes("\\")
    || logicalPath.startsWith("/")
  ) fail(code);
  const segments = logicalPath.split("/");
  if (segments.some((segment) => !SAFE_PATH_SEGMENT_PATTERN.test(segment))) fail(code);
  const resolved = path.resolve(stageDirectory, ...segments);
  if (!isStrictlyInside(stageDirectory, resolved)) fail(code);
  return resolved;
}

function sameFileSnapshot(left, right) {
  return ["dev", "ino", "mode", "nlink", "size", "mtimeNs", "ctimeNs"].every(
    (key) => left[key] === right[key],
  );
}

class McpPolicyBridge extends Transform {
  constructor(policy) {
    super();
    this.policy = policy;
    this.fragments = [];
    this.remainderBytes = 0;
  }

  _transform(chunk, _encoding, callback) {
    this.drainChunk(Buffer.from(chunk)).then(() => callback(), callback);
  }

  async drainChunk(chunk) {
    let cursor = 0;
    while (cursor < chunk.length) {
      const newlineIndex = chunk.indexOf(0x0a, cursor);
      const end = newlineIndex === -1 ? chunk.length : newlineIndex;
      const fragment = chunk.subarray(cursor, end);
      if (fragment.length > 0) {
        this.fragments.push(fragment);
        this.remainderBytes += fragment.length;
      }
      if (
        this.remainderBytes > MAX_MCP_MESSAGE_BYTES
        || this.fragments.length > MAX_MCP_FRAGMENT_COUNT
      ) fail("MCP_LAUNCHER_PROTOCOL_INVALID");
      if (newlineIndex === -1) return;
      const payload = this.fragments.length === 1
        ? this.fragments[0]
        : Buffer.concat(this.fragments, this.remainderBytes);
      this.fragments = [];
      this.remainderBytes = 0;
      this.push(await rewriteMcpFrame(payload, this.policy));
      cursor = newlineIndex + 1;
    }
  }

  _flush(callback) {
    if (this.remainderBytes !== 0 || this.fragments.length !== 0) {
      callback(launcherFailure("MCP_LAUNCHER_PROTOCOL_INVALID"));
      return;
    }
    callback();
  }
}

class McpResponseBridge extends Transform {
  constructor(binding) {
    super();
    this.binding = binding;
    this.fragments = [];
    this.remainderBytes = 0;
  }

  _transform(chunk, _encoding, callback) {
    try {
      this.drainChunk(Buffer.from(chunk));
      callback();
    } catch (error) {
      callback(error);
    }
  }

  drainChunk(chunk) {
    let cursor = 0;
    while (cursor < chunk.length) {
      const newlineIndex = chunk.indexOf(0x0a, cursor);
      const end = newlineIndex === -1 ? chunk.length : newlineIndex;
      const fragment = chunk.subarray(cursor, end);
      if (fragment.length > 0) {
        this.fragments.push(fragment);
        this.remainderBytes += fragment.length;
      }
      if (
        this.remainderBytes > MAX_MCP_MESSAGE_BYTES
        || this.fragments.length > MAX_MCP_FRAGMENT_COUNT
      ) fail("MCP_LAUNCHER_PROTOCOL_INVALID");
      if (newlineIndex === -1) return;
      const payload = this.fragments.length === 1
        ? this.fragments[0]
        : Buffer.concat(this.fragments, this.remainderBytes);
      this.fragments = [];
      this.remainderBytes = 0;
      observeHealerMcpResponse(payload, this.binding.conversation);
      this.push(Buffer.concat([payload, Buffer.from("\n")]));
      cursor = newlineIndex + 1;
    }
  }

  _flush(callback) {
    if (this.remainderBytes !== 0 || this.fragments.length !== 0) {
      callback(launcherFailure("MCP_LAUNCHER_PROTOCOL_INVALID"));
      return;
    }
    callback();
  }
}

function observeHealerMcpResponse(payload, conversation) {
  if (payload.length === 0) fail("MCP_LAUNCHER_PROTOCOL_INVALID");
  let message;
  try {
    message = JSON.parse(decodeUtf8(payload, "MCP_LAUNCHER_PROTOCOL_INVALID"));
  } catch (error) {
    if (error instanceof LauncherFailure) throw error;
    fail("MCP_LAUNCHER_PROTOCOL_INVALID");
  }
  if (Array.isArray(message) || !isPlainObject(message) || message.jsonrpc !== "2.0") {
    fail("MCP_LAUNCHER_PROTOCOL_INVALID");
  }
  const hasResult = Object.hasOwn(message, "result");
  const hasError = Object.hasOwn(message, "error");
  if (hasResult || hasError) {
    if (hasResult === hasError || Object.hasOwn(message, "method")) {
      fail("MCP_LAUNCHER_PROTOCOL_INVALID");
    }
    const responseId = governedMcpRequestId(message);
    const responseKey = mcpRequestIdKey(responseId);
    if (conversation.completedIds.has(responseKey)) {
      fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
    }
    if (conversation.inFlight?.key === responseKey) {
      const responseField = hasResult ? "result" : "error";
      if (!hasExactKeys(message, ["id", "jsonrpc", responseField])) {
        fail("MCP_LAUNCHER_PROTOCOL_INVALID");
      }
      conversation.completedIds.add(responseKey);
      conversation.inFlight = null;
    }
    return;
  }
  if (typeof message.method !== "string" || message.method.length === 0) {
    fail("MCP_LAUNCHER_PROTOCOL_INVALID");
  }
  if (
    Object.hasOwn(message, "id")
    && conversation.inFlight?.key === mcpRequestIdKey(governedMcpRequestId(message))
  ) fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
}

async function rewriteMcpFrame(payload, policy) {
  if (payload.length === 0) fail("MCP_LAUNCHER_PROTOCOL_INVALID");
  const source = decodeUtf8(payload, "MCP_LAUNCHER_PROTOCOL_INVALID");
  let message;
  try {
    message = JSON.parse(source);
  } catch {
    fail("MCP_LAUNCHER_PROTOCOL_INVALID");
  }
  if (policy.role === "healer" && Array.isArray(message)) {
    fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
  }
  if (
    policy.role === "healer"
    && policy.binding?.conversation.inFlight !== null
    && isPlainObject(message)
    && Object.hasOwn(message, "id")
    && mcpRequestIdKey(governedMcpRequestId(message))
      === policy.binding.conversation.inFlight.key
  ) fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
  if (
    !isPlainObject(message)
    || message.method !== "tools/call"
    || !isPlainObject(message.params)
  ) return Buffer.concat([payload, Buffer.from("\n")]);
  const toolName = message.params.name;
  if (policy.role === "healer" && typeof toolName === "string" && toolName.startsWith("test_")) {
    if (!HEALER_SPEC_LOADING_TOOLS.has(toolName) || !policy.binding) {
      fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
    }
    const governedArguments = validateHealerPretestToolArguments(
      toolName,
      message.params.arguments,
    );
    const requestId = governedMcpRequestId(message);
    const requestIdKey = mcpRequestIdKey(requestId);
    if (
      policy.binding.conversation.inFlight !== null
      || policy.binding.conversation.requestIds.has(requestIdKey)
    ) fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
    policy.binding.conversation.requestIds.add(requestIdKey);
    let brokerResult;
    try {
      brokerResult = await requestHealerPretestBroker(
        policy.binding,
        toolName,
        governedArguments,
      );
    } catch {
      fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
    }
    const rewrittenArguments = validateHealerPretestToolResult(
      toolName,
      governedArguments,
      brokerResult,
    );
    policy.binding.conversation.inFlight = Object.freeze({ id: requestId, key: requestIdKey });
    const rewritten = Buffer.from(JSON.stringify({
      ...message,
      params: {
        ...message.params,
        arguments: rewrittenArguments,
      },
    }), "utf8");
    if (rewritten.length > MAX_MCP_MESSAGE_BYTES) fail("MCP_LAUNCHER_PROTOCOL_INVALID");
    return Buffer.concat([
      rewritten,
      payload.at(-1) === 0x0d ? Buffer.from("\r\n") : Buffer.from("\n"),
    ]);
  }
  if (toolName !== "generator_setup_page") {
    return Buffer.concat([payload, Buffer.from("\n")]);
  }
  if (policy.role !== "generator" || !policy.binding) {
    fail("MCP_LAUNCHER_GENERATOR_BINDING_REQUIRED");
  }
  const rewritten = Buffer.from(JSON.stringify({
    ...message,
    params: {
      ...message.params,
      arguments: {
        plan: policy.binding.plan,
        project: policy.binding.project,
        seedFile: policy.binding.seedPath,
      },
    },
  }), "utf8");
  if (rewritten.length > MAX_MCP_MESSAGE_BYTES) fail("MCP_LAUNCHER_PROTOCOL_INVALID");
  return Buffer.concat([
    rewritten,
    payload.at(-1) === 0x0d ? Buffer.from("\r\n") : Buffer.from("\n"),
  ]);
}

function validateHealerPretestToolArguments(toolName, value) {
  if (!isPlainObject(value)) fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
  if (toolName === "test_run") {
    if (
      !hasExactKeys(value, ["locations", "projects"])
      || !Array.isArray(value.locations)
      || value.locations.length !== 1
      || !validGovernedSpecLocation(value.locations[0])
      || !Array.isArray(value.projects)
      || value.projects.length !== 1
      || value.projects[0] !== "chromium"
    ) fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
    return value;
  }
  if (
    toolName !== "test_debug"
    || !hasExactKeys(value, ["test"])
    || !isPlainObject(value.test)
    || !hasExactKeys(value.test, ["id", "title"])
    || !validBoundedHealerIdentity(value.test.id)
    || !validBoundedHealerIdentity(value.test.title)
  ) fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
  return value;
}

function validGovernedSpecLocation(value) {
  if (
    typeof value !== "string"
    || Buffer.byteLength(value, "utf8") > MAX_LOGICAL_PATH_BYTES
    || value.includes("\\")
  ) return false;
  const segments = value.split("/");
  return segments.length === 3
    && segments[0] === "tests"
    && segments[1] === "generated"
    && SAFE_PATH_SEGMENT_PATTERN.test(segments[2])
    && segments[2].endsWith(".spec.ts");
}

function validBoundedHealerIdentity(value) {
  return typeof value === "string"
    && value.length > 0
    && Buffer.byteLength(value, "utf8") <= MAX_HEALER_TEST_IDENTITY_BYTES
    && !value.includes("\0");
}

function governedMcpRequestId(message) {
  if (message.jsonrpc !== "2.0" || !Object.hasOwn(message, "id")) {
    fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
  }
  if (Number.isSafeInteger(message.id)) return message.id;
  if (
    typeof message.id === "string"
    && message.id.length > 0
    && Buffer.byteLength(message.id, "utf8") <= 1_024
  ) return message.id;
  fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
}

function mcpRequestIdKey(value) {
  return `${typeof value === "number" ? "n" : "s"}:${value}`;
}

function validateHealerPretestToolResult(toolName, originalArguments, value) {
  if (
    !isPlainObject(value)
    || !hasExactKeys(value, ["arguments", "snapshotDigest"])
    || !SHA256_PATTERN.test(String(value.snapshotDigest || ""))
    || !isPlainObject(value.arguments)
  ) fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
  if (toolName === "test_run") {
    const expectedLocation = `tests/generated/${value.snapshotDigest}.spec.ts`;
    if (
      !hasExactKeys(value.arguments, ["locations", "projects"])
      || !Array.isArray(value.arguments.locations)
      || value.arguments.locations.length !== 1
      || value.arguments.locations[0] !== expectedLocation
      || !Array.isArray(value.arguments.projects)
      || value.arguments.projects.length !== 1
      || value.arguments.projects[0] !== "chromium"
    ) fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
    return value.arguments;
  }
  if (
    toolName !== "test_debug"
    || canonicalJson(value.arguments) !== canonicalJson(originalArguments)
  ) fail("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
  return value.arguments;
}

function decodeUtf8(bytes, code) {
  const decoder = new StringDecoder("utf8");
  const value = `${decoder.write(bytes)}${decoder.end()}`;
  if (!Buffer.from(value, "utf8").equals(bytes)) fail(code);
  return value;
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => (
      `${JSON.stringify(key)}:${canonicalJson(value[key])}`
    )).join(",")}}`;
  }
  return JSON.stringify(value);
}

async function forwardBytes(source, target) {
  for await (const chunk of source) {
    if (!target.write(chunk)) await once(target, "drain");
  }
}

async function drainChildStderr(source) {
  let total = 0;
  for await (const chunk of source) {
    total += chunk.length;
    if (total > MAX_CHILD_STDERR_BYTES) fail("MCP_LAUNCHER_CHILD_STDERR_LIMIT_EXCEEDED");
  }
}

async function ensureChildTreeTerminated(child, childOutcome) {
  if (!Number.isInteger(child.pid) || child.pid <= 0) {
    if (await settlesWithin(childOutcome, CHILD_TERMINATION_GRACE_MS)) return;
    fail("MCP_LAUNCHER_CHILD_TREE_TERMINATION_FAILED");
  }
  if (process.platform === "win32") {
    if (child.exitCode !== null || child.signalCode) return;
    try {
      child.kill("SIGTERM");
    } catch {}
    if (await settlesWithin(childOutcome, CHILD_TERMINATION_GRACE_MS)) return;
    try {
      child.kill("SIGKILL");
    } catch {}
    if (await settlesWithin(childOutcome, CHILD_TERMINATION_GRACE_MS)) return;
    fail("MCP_LAUNCHER_CHILD_TREE_TERMINATION_FAILED");
  }
  signalPosixProcessGroup(child.pid, "SIGTERM");
  if (await posixTerminationConfirmed(child.pid, childOutcome, CHILD_TERMINATION_GRACE_MS)) return;
  signalPosixProcessGroup(child.pid, "SIGKILL");
  if (await posixTerminationConfirmed(child.pid, childOutcome, CHILD_TERMINATION_GRACE_MS)) return;
  fail("MCP_LAUNCHER_CHILD_TREE_TERMINATION_FAILED");
}

function signalPosixProcessGroup(processGroupId, signal) {
  try {
    process.kill(-processGroupId, signal);
  } catch (error) {
    if (error?.code !== "ESRCH") fail("MCP_LAUNCHER_CHILD_TREE_TERMINATION_FAILED");
  }
}

async function posixTerminationConfirmed(processGroupId, childOutcome, timeoutMs) {
  const [rootSettled, groupExited] = await Promise.all([
    settlesWithin(childOutcome, timeoutMs),
    waitForPosixProcessGroupExit(processGroupId, timeoutMs),
  ]);
  return rootSettled && groupExited;
}

async function waitForPosixProcessGroupExit(processGroupId, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() <= deadline) {
    try {
      process.kill(-processGroupId, 0);
    } catch (error) {
      if (error?.code === "ESRCH") return true;
      fail("MCP_LAUNCHER_CHILD_TREE_TERMINATION_FAILED");
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return false;
}

function settlesWithin(promise, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    promise.then(() => finish(true), () => finish(true));
  });
}

function mirrorSignal(signal) {
  try {
    process.kill(process.pid, signal);
  } catch {
    process.exitCode = signal === "SIGINT" ? 130 : 143;
  }
}

async function validateOutputDirectory(directory, relativeDirectory = "") {
  const current = relativeDirectory
    ? path.join(directory, ...relativeDirectory.split("/"))
    : directory;
  let total = 0;
  for (const name of await readdir(current)) {
    if (!name || name === "." || name === ".." || name.includes("/") || name.includes("\\")) {
      throw new Error("invalid output name");
    }
    const logicalPath = relativeDirectory ? `${relativeDirectory}/${name}` : name;
    const info = await lstat(path.join(current, name));
    if (info.isSymbolicLink()) throw new Error("redirected output");
    if (info.isDirectory()) total += await validateOutputDirectory(directory, logicalPath);
    else if (info.isFile()) total += info.size;
    else throw new Error("invalid output type");
    if (total > MAX_OUTPUT_BYTES) throw new Error("output too large");
  }
  return total;
}

function copyOptionalEnvironment(target, key) {
  const value = process.env[key];
  if (typeof value !== "string" || !value) return;
  if (value.includes("\0") || value.includes("\r") || value.includes("\n")) {
    fail("MCP_LAUNCHER_ENVIRONMENT_INVALID");
  }
  target[key] = value;
}

async function regularIdentityPath(value, code) {
  const resolved = path.resolve(String(value || ""));
  const info = await lstat(resolved).catch(() => null);
  const actual = await realpath(resolved).catch(() => null);
  if (!info?.isFile() || info.isSymbolicLink() || !actual || !pathEquals(actual, resolved)) fail(code);
  return actual;
}

async function regularDirectoryPath(value, code) {
  if (!path.isAbsolute(String(value || ""))) fail(code);
  const resolved = path.resolve(value);
  const info = await lstat(resolved).catch(() => null);
  const actual = await realpath(resolved).catch(() => null);
  if (!info?.isDirectory() || info.isSymbolicLink() || !actual || !pathEquals(actual, resolved)) fail(code);
  return actual;
}

function isStrictlyInside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return Boolean(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function pathEquals(left, right) {
  const normalize = process.platform === "win32"
    ? (value) => path.resolve(value).toLowerCase()
    : (value) => path.resolve(value);
  return normalize(left) === normalize(right);
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function fail(code) {
  throw launcherFailure(code);
}

function launcherFailure(code) {
  return new LauncherFailure(code);
}

const capturedInput = new PassThrough({ highWaterMark: 64 * 1024 });
process.stdin.pipe(capturedInput);
try {
  await main(capturedInput);
} catch (error) {
  process.stderr.write(`${error instanceof LauncherFailure ? error.code : "MCP_LAUNCHER_INTERNAL_FAILURE"}\n`);
  process.exitCode = 70;
} finally {
  process.stdin.unpipe(capturedInput);
  process.stdin.pause();
  capturedInput.destroy();
}
