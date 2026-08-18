import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";

export const MANAGED_PROCESS_COMPLETE = Symbol("MANAGED_PROCESS_COMPLETE");
/** Hard memory and pipe budget for one frozen generation request (1 MiB). */
export const MAX_MANAGED_PROCESS_STDIN_BYTES = 1024 * 1024;

const WINDOWS_JOB_RUNNER_MANIFEST = "intranet-windows-job-runner.manifest.json";
// Replaced only when the canonical manifest and executable have been rebuilt
// and independently reviewed as one immutable product asset pair.
const WINDOWS_JOB_RUNNER_MANIFEST_SHA256 = "3052e61e5f9c02def5d1f76319b4cae33124f0dd1c4e0f34ce6a8b5957e16895";
const WINDOWS_JOB_RUNNER_SCHEMA = "intranet-windows-job-runner-manifest.v2";
const WINDOWS_JOB_RUNNER_PROTOCOL = "intranet-windows-job-runner.v1";
const WINDOWS_JOB_RUNNER_EXECUTABLE = "intranet-windows-job-runner.exe";
const WINDOWS_JOB_RUNNER_PRELUDE_MAGIC = Buffer.from("INTRAJOBPRELUDE1", "ascii");
const WINDOWS_JOB_RUNNER_PRELUDE_VERSION = 1;
const WINDOWS_JOB_RUNNER_READY_PREFIX = "INTRAJOBREADY1 ";
const WINDOWS_JOB_RUNNER_COMMIT_PREFIX = "INTRAJOBCOMMIT1 ";
const WINDOWS_JOB_RUNNER_MAX_PRELUDE_PAYLOAD_BYTES = 1024 * 1024;
const WINDOWS_JOB_RUNNER_MAX_STRING_BYTES = 256 * 1024;
const WINDOWS_JOB_RUNNER_MAX_MANIFEST_BYTES = 16 * 1024;
const WINDOWS_JOB_RUNNER_MAX_EXECUTABLE_BYTES = 1024 * 1024;
const WINDOWS_JOB_RUNNER_MAX_ARGUMENTS = 1024;
const WINDOWS_JOB_RUNNER_MAX_ENVIRONMENT_ENTRIES = 1024;
const WINDOWS_JOB_RUNNER_INFRASTRUCTURE_EXIT_CODES = new Set(
  Array.from({ length: 11 }, (_, index) => 240 + index),
);
const WINDOWS_ENVIRONMENT_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_().-]*$/;

export class ManagedProcessError extends Error {
  constructor(code, message, details = {}) {
    const options = details.cause === undefined ? undefined : { cause: details.cause };
    super(message, options);
    this.name = "ManagedProcessError";
    this.code = code;
    for (const [key, value] of Object.entries(details)) {
      if (key !== "cause" && value !== undefined) this[key] = value;
    }
  }
}

/**
 * Runs one explicitly described child process without a shell.
 *
 * The complete command boundary is supplied by the caller rather than read from
 * process-global configuration so an adapter can freeze and audit every input.
 * Optional stdin is copied once, UTF-8 encoded when supplied as a string, and
 * rejected before spawn when it exceeds maxStdinBytes or the 1 MiB hard cap.
 */
export function runManagedProcess({
  command,
  args,
  cwd,
  env,
  timeoutMs,
  signal,
  stdin,
  maxStdinBytes = MAX_MANAGED_PROCESS_STDIN_BYTES,
  maxStdoutBytes,
  maxStderrBytes,
  inspectChunk,
  windowsJobRunnerDirectory,
}) {
  if (typeof command !== "string" || command.trim().length === 0) {
    throw new TypeError("command must be a non-empty string");
  }
  if (!Array.isArray(args) || args.some((argument) => typeof argument !== "string")) {
    throw new TypeError("args must contain only strings");
  }
  if (typeof cwd !== "string" || !path.isAbsolute(cwd)) {
    throw new TypeError("cwd must be an absolute path");
  }
  if (!env || typeof env !== "object" || Array.isArray(env)) {
    throw new TypeError("env must be an explicit object");
  }
  if (Object.values(env).some((value) => typeof value !== "string")) {
    throw new TypeError("env values must be strings");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2_147_483_647) {
    throw new TypeError("timeoutMs must be a positive integer");
  }
  if (
    signal !== undefined
    && (typeof signal?.addEventListener !== "function" || typeof signal?.removeEventListener !== "function")
  ) {
    throw new TypeError("signal must be an AbortSignal");
  }
  if (stdin !== undefined && typeof stdin !== "string" && !Buffer.isBuffer(stdin)) {
    throw new TypeError("stdin must be a string or Buffer");
  }
  if (
    !Number.isSafeInteger(maxStdinBytes)
    || maxStdinBytes <= 0
    || maxStdinBytes > MAX_MANAGED_PROCESS_STDIN_BYTES
  ) {
    throw new TypeError(
      `maxStdinBytes must be a positive integer no greater than ${MAX_MANAGED_PROCESS_STDIN_BYTES}`,
    );
  }
  const stdinBytes = stdin === undefined
    ? undefined
    : typeof stdin === "string"
      ? Buffer.from(stdin, "utf8")
      : Buffer.from(stdin);
  if (stdinBytes && stdinBytes.length > maxStdinBytes) {
    throw new RangeError(`stdin exceeds the configured ${maxStdinBytes} byte limit`);
  }
  for (const [name, value] of Object.entries({ maxStdoutBytes, maxStderrBytes })) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new TypeError(`${name} must be a positive integer`);
    }
  }
  if (inspectChunk !== undefined && typeof inspectChunk !== "function") {
    throw new TypeError("inspectChunk must be a synchronous function");
  }
  if (signal?.aborted) {
    return Promise.reject(
      new ManagedProcessError("PROCESS_ABORTED", "Managed process was aborted before it started.", {
        cause: signal.reason,
      }),
    );
  }

  return new Promise((resolve, reject) => {
    let child;
    let windowsProtocol = null;
    try {
      windowsProtocol = process.platform === "win32"
        ? createWindowsJobRunnerProtocol({ command, args, cwd, env, windowsJobRunnerDirectory })
        : null;
      child = spawn(
        windowsProtocol?.runnerPath ?? command,
        windowsProtocol ? [] : args,
        {
          cwd: windowsProtocol?.runnerDirectory ?? cwd,
          env: windowsProtocol ? windowsSupervisorEnvironment() : env,
          shell: false,
          windowsHide: true,
          detached: windowsProtocol === null,
          stdio: [windowsProtocol || stdinBytes !== undefined ? "pipe" : "ignore", "pipe", "pipe"],
        },
      );
    } catch (cause) {
      reject(new ManagedProcessError("PROCESS_SPAWN_FAILED", "Managed process could not be started.", { cause }));
      return;
    }

    const stdout = [];
    const stderr = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let retainedStdoutBytes = 0;
    let retainedStderrBytes = 0;
    let terminalClaimed = false;
    let acceptingOutput = true;
    let abortListener;
    let readyComplete = windowsProtocol === null;
    let readyOffset = 0;
    let resolveReady;
    let rejectReady;
    const ready = windowsProtocol === null
      ? Promise.resolve()
      : new Promise((resolveReadyPromise, rejectReadyPromise) => {
          resolveReady = resolveReadyPromise;
          rejectReady = rejectReadyPromise;
        });
    // Attach a rejection path immediately; a supervisor that exits during its
    // authenticated handshake must never create an unhandled promise rejection.
    void ready.catch(() => {});
    const childClosed = new Promise((resolveClosed) => {
      child.once("close", (exitCode, exitSignal) => resolveClosed({ exitCode, exitSignal }));
    });
    const stdinCompletion = windowsProtocol
      ? writeWindowsManagedStdin(child.stdin, {
          prelude: windowsProtocol.prelude,
          ready,
          commit: windowsProtocol.commit,
          stdinBytes,
        }).then(
          () => ({ ok: true }),
          (cause) => ({ ok: false, cause }),
        )
      : stdinBytes === undefined
      ? Promise.resolve({ ok: true })
      : writeManagedStdin(child.stdin, stdinBytes).then(
        () => ({ ok: true }),
        (cause) => ({ ok: false, cause }),
      );

    const snapshot = (exitCode = child.exitCode, exitSignal = child.signalCode) => ({
      exitCode,
      exitSignal,
      stdout: Buffer.concat(stdout).toString("utf8"),
      stderr: Buffer.concat(stderr).toString("utf8"),
      stdoutBytes,
      stderrBytes,
    });

    const capture = (stream, chunk) => {
      if (!acceptingOutput) return;
      const bytes = Buffer.from(chunk);
      const isStdout = stream === "stdout";
      const chunks = isStdout ? stdout : stderr;
      const limitBytes = isStdout ? maxStdoutBytes : maxStderrBytes;
      const retainedBytes = isStdout ? retainedStdoutBytes : retainedStderrBytes;
      const remaining = Math.max(0, limitBytes - retainedBytes);
      if (remaining > 0) chunks.push(Buffer.from(bytes.subarray(0, remaining)));

      if (isStdout) {
        stdoutBytes += bytes.length;
        retainedStdoutBytes += Math.min(remaining, bytes.length);
      } else {
        stderrBytes += bytes.length;
        retainedStderrBytes += Math.min(remaining, bytes.length);
      }

      const observedBytes = isStdout ? stdoutBytes : stderrBytes;
      if (observedBytes > limitBytes) {
        void stopAndReject(
          "PROCESS_OUTPUT_LIMIT",
          `Managed process ${stream} exceeded ${limitBytes} bytes.`,
          { stream, limitBytes },
        );
        return;
      }

      if (inspectChunk) {
        try {
          const inspection = inspectChunk({ stream, chunk: Buffer.from(bytes) });
          if (inspection && typeof inspection.then === "function") {
            void Promise.resolve(inspection).catch(() => {});
            throw new TypeError("inspectChunk must be synchronous");
          }
          if (inspection === MANAGED_PROCESS_COMPLETE) void stopAndResolve();
        } catch (cause) {
          void stopAndReject(
            "PROCESS_OUTPUT_REJECTED",
            `Managed process ${stream} was rejected by the output policy.`,
            { stream, cause },
          );
        }
      }
    };

    child.stdout.on("data", (chunk) => {
      if (windowsProtocol && !readyComplete) {
        const cause = new Error("Windows job runner emitted stdout before READY authentication.");
        rejectReady(cause);
        void stopAndReject(
          "PROCESS_SPAWN_FAILED",
          "Managed process supervisor violated its startup boundary.",
          { cause },
        );
        return;
      }
      capture("stdout", chunk);
    });
    child.stderr.on("data", (chunk) => {
      if (!windowsProtocol || readyComplete) {
        capture("stderr", chunk);
        return;
      }
      const bytes = Buffer.from(chunk);
      const remaining = windowsProtocol.ready.length - readyOffset;
      const compared = Math.min(bytes.length, remaining);
      if (!bytes.subarray(0, compared).equals(
        windowsProtocol.ready.subarray(readyOffset, readyOffset + compared),
      )) {
        const cause = new Error("Windows job runner READY authentication failed.");
        rejectReady(cause);
        void stopAndReject(
          "PROCESS_SPAWN_FAILED",
          "Managed process supervisor could not be authenticated.",
          { cause },
        );
        return;
      }
      readyOffset += compared;
      if (readyOffset !== windowsProtocol.ready.length) return;
      if (bytes.length !== compared) {
        const cause = new Error("Windows job runner emitted bytes before COMMIT authorization.");
        rejectReady(cause);
        void stopAndReject(
          "PROCESS_SPAWN_FAILED",
          "Managed process supervisor violated its startup boundary.",
          { cause },
        );
        return;
      }
      readyComplete = true;
      resolveReady();
    });

    const timer = setTimeout(() => {
      void stopAndReject(
        "PROCESS_TIMEOUT",
        `Managed process timed out after ${timeoutMs}ms.`,
      );
    }, timeoutMs);

    const release = () => {
      clearTimeout(timer);
      acceptingOutput = false;
      if (abortListener) signal.removeEventListener("abort", abortListener);
    };

    async function stopAndReject(code, message, details = {}) {
      if (terminalClaimed) return;
      terminalClaimed = true;
      release();
      try {
        await terminateProcessTree(child, childClosed);
        if (!verifyWindowsSupervisorAfterUse()) return;
        reject(new ManagedProcessError(code, message, { ...snapshot(), ...details }));
      } catch (cause) {
        reject(
          new ManagedProcessError(
            "PROCESS_TREE_CLEANUP_FAILED",
            "Managed process tree could not be confirmed stopped.",
            { ...snapshot(), cause, triggerCode: code },
          ),
        );
      }
    }

    async function stopAndResolve() {
      if (terminalClaimed) return;
      terminalClaimed = true;
      release();
      try {
        await terminateProcessTree(child, childClosed);
        if (!verifyWindowsSupervisorAfterUse()) return;
        const stdinOutcome = await stdinCompletion;
        if (!stdinOutcome.ok) {
          reject(
            new ManagedProcessError(
              "PROCESS_STDIN_FAILED",
              "Managed process stdin could not be written.",
              {
                ...snapshot(),
                cause: stdinOutcome.cause,
                stdinBytes: stdinBytes?.length ?? 0,
                limitBytes: maxStdinBytes,
              },
            ),
          );
          return;
        }
        resolve({ ...snapshot(), completionReason: "output-inspector" });
      } catch (cause) {
        reject(
          new ManagedProcessError(
            "PROCESS_TREE_CLEANUP_FAILED",
            "Managed process tree could not be confirmed stopped.",
            { ...snapshot(), cause, triggerCode: "PROCESS_INSPECTOR_COMPLETE" },
          ),
        );
      }
    }

    function verifyWindowsSupervisorAfterUse() {
      if (!windowsProtocol) return true;
      try {
        assertWindowsJobRunnerIdentityUnchanged(windowsProtocol);
        return true;
      } catch (cause) {
        reject(new ManagedProcessError(
          "PROCESS_SPAWN_FAILED",
          "Managed process supervisor identity changed during execution.",
          { ...snapshot(), cause },
        ));
        return false;
      }
    }

    void stdinCompletion.then(async (outcome) => {
      if (outcome.ok || terminalClaimed) return;
      if (windowsProtocol) {
        await Promise.race([
          childClosed,
          new Promise((resolveDelay) => setTimeout(resolveDelay, 50)),
        ]);
        if (terminalClaimed || child.exitCode !== null || child.signalCode !== null) return;
      }
      void stopAndReject(
        "PROCESS_STDIN_FAILED",
        "Managed process stdin could not be written.",
        { cause: outcome.cause, stdinBytes: stdinBytes?.length ?? 0, limitBytes: maxStdinBytes },
      );
    });

    if (signal) {
      abortListener = () => {
        void stopAndReject("PROCESS_ABORTED", "Managed process was aborted.", {
          cause: signal.reason,
        });
      };
      signal.addEventListener("abort", abortListener, { once: true });
      if (signal.aborted) abortListener();
    }

    child.once("error", (cause) => {
      if (!readyComplete && rejectReady) rejectReady(cause);
      void stopAndReject("PROCESS_SPAWN_FAILED", "Managed process could not be started.", { cause });
    });
    void childClosed.then(async ({ exitCode, exitSignal }) => {
      if (!readyComplete && rejectReady) {
        rejectReady(new Error("Windows job runner exited before READY authentication completed."));
      }
      const stdinOutcome = await stdinCompletion;
      if (terminalClaimed) return;
      terminalClaimed = true;
      release();
      const result = snapshot(exitCode, exitSignal);
      try {
        await terminateProcessTree(child, Promise.resolve({ exitCode, exitSignal }));
      } catch (cause) {
        reject(
          new ManagedProcessError(
            "PROCESS_TREE_CLEANUP_FAILED",
            "Managed process tree could not be confirmed stopped.",
            { ...result, cause, triggerCode: exitCode === 0 ? "PROCESS_EXIT_ZERO" : "PROCESS_EXIT_NONZERO" },
          ),
        );
        return;
      }
      if (!verifyWindowsSupervisorAfterUse()) return;
      if (windowsProtocol && (!readyComplete || WINDOWS_JOB_RUNNER_INFRASTRUCTURE_EXIT_CODES.has(exitCode))) {
        reject(
          new ManagedProcessError(
            "PROCESS_SPAWN_FAILED",
            "Managed process supervisor failed before a trusted target result was available.",
            result,
          ),
        );
        return;
      }
      if (!stdinOutcome.ok) {
        reject(
          new ManagedProcessError(
            "PROCESS_STDIN_FAILED",
            "Managed process stdin could not be written.",
            {
              ...result,
              cause: stdinOutcome.cause,
              stdinBytes: stdinBytes?.length ?? 0,
              limitBytes: maxStdinBytes,
            },
          ),
        );
        return;
      }
      if (exitCode === 0) {
        resolve(result);
      } else {
        reject(
          new ManagedProcessError(
            "PROCESS_EXIT_NONZERO",
            `Managed process exited with code ${exitCode ?? "null"}.`,
            result,
          ),
        );
      }
    });
  });
}

function createWindowsJobRunnerProtocol({ command, args, cwd, env, windowsJobRunnerDirectory }) {
  if (typeof windowsJobRunnerDirectory !== "string" || !path.win32.isAbsolute(windowsJobRunnerDirectory)) {
    throw new TypeError("windowsJobRunnerDirectory must be an explicit absolute path on Windows.");
  }
  if (!path.isAbsolute(command)) {
    throw new TypeError("command must be an absolute path on Windows");
  }
  if (args.length > WINDOWS_JOB_RUNNER_MAX_ARGUMENTS) {
    throw new RangeError(`args exceeds the Windows supervisor ${WINDOWS_JOB_RUNNER_MAX_ARGUMENTS} entry limit`);
  }
  const payloadParts = [encodeWindowsJobRunnerString(command), encodeWindowsJobRunnerString(cwd)];
  payloadParts.push(encodeUnsigned32(args.length));
  for (const argument of args) payloadParts.push(encodeWindowsJobRunnerString(argument));

  const environment = Object.entries(env).map(([key, value]) => {
    if (!WINDOWS_ENVIRONMENT_KEY_PATTERN.test(key)) {
      throw new TypeError("env keys must be portable Windows environment names");
    }
    return { key, value, sortKey: key.toUpperCase() };
  });
  if (environment.length > WINDOWS_JOB_RUNNER_MAX_ENVIRONMENT_ENTRIES) {
    throw new RangeError(
      `env exceeds the Windows supervisor ${WINDOWS_JOB_RUNNER_MAX_ENVIRONMENT_ENTRIES} entry limit`,
    );
  }
  const uniqueKeys = new Set();
  for (const entry of environment) {
    if (uniqueKeys.has(entry.sortKey)) {
      throw new TypeError("env keys must be unique without regard to ASCII case on Windows");
    }
    uniqueKeys.add(entry.sortKey);
  }
  environment.sort((left, right) => Buffer.compare(
    Buffer.from(left.sortKey, "ascii"),
    Buffer.from(right.sortKey, "ascii"),
  ));
  payloadParts.push(encodeUnsigned32(environment.length));
  for (const entry of environment) {
    payloadParts.push(encodeWindowsJobRunnerString(entry.key));
    payloadParts.push(encodeWindowsJobRunnerString(entry.value));
  }

  const payload = Buffer.concat(payloadParts);
  if (payload.length > WINDOWS_JOB_RUNNER_MAX_PRELUDE_PAYLOAD_BYTES) {
    throw new RangeError(
      `managed process command boundary exceeds the ${WINDOWS_JOB_RUNNER_MAX_PRELUDE_PAYLOAD_BYTES} byte limit`,
    );
  }
  const prelude = Buffer.alloc(56 + payload.length);
  WINDOWS_JOB_RUNNER_PRELUDE_MAGIC.copy(prelude, 0);
  prelude.writeUInt32LE(WINDOWS_JOB_RUNNER_PRELUDE_VERSION, 16);
  prelude.writeUInt32LE(payload.length, 20);
  sha256Bytes(payload).copy(prelude, 24);
  payload.copy(prelude, 56);
  const preludeDigest = sha256Hex(prelude);
  const ready = Buffer.from(`${WINDOWS_JOB_RUNNER_READY_PREFIX}${preludeDigest}\n`, "ascii");
  const commit = Buffer.from(`${WINDOWS_JOB_RUNNER_COMMIT_PREFIX}${preludeDigest}\n`, "ascii");
  const runner = verifyWindowsJobRunnerAsset(windowsJobRunnerDirectory);
  return {
    commit,
    prelude,
    ready,
    runnerDirectory: runner.directory,
    runnerIdentity: runner.identity,
    runnerPath: runner.path,
  };
}

function encodeWindowsJobRunnerString(value) {
  if (value.includes("\0") || Buffer.from(value, "utf8").toString("utf8") !== value) {
    throw new TypeError("managed process command boundary strings must be NUL-free well-formed UTF-8");
  }
  const bytes = Buffer.from(value, "utf8");
  if (bytes.length > WINDOWS_JOB_RUNNER_MAX_STRING_BYTES) {
    throw new RangeError(
      `managed process command boundary string exceeds the ${WINDOWS_JOB_RUNNER_MAX_STRING_BYTES} byte limit`,
    );
  }
  return Buffer.concat([encodeUnsigned32(bytes.length), bytes]);
}

function encodeUnsigned32(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 0xffff_ffff) {
    throw new RangeError("managed process command boundary count exceeds uint32");
  }
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value, 0);
  return bytes;
}

function verifyWindowsJobRunnerAsset(directory) {
  const resolvedDirectory = path.resolve(directory);
  const directoryInfo = lstatSync(resolvedDirectory, { bigint: true });
  if (
    !directoryInfo.isDirectory()
    || directoryInfo.isSymbolicLink()
    || !pathsEqual(realpathSync(resolvedDirectory), resolvedDirectory)
  ) {
    throw new Error("Windows job runner directory must be a canonical real directory.");
  }
  const entries = readdirSync(resolvedDirectory, { withFileTypes: true })
    .map((entry) => `${entry.isFile() && !entry.isSymbolicLink() ? "file" : "other"}:${entry.name}`)
    .sort();
  if (JSON.stringify(entries) !== JSON.stringify([
    `file:${WINDOWS_JOB_RUNNER_EXECUTABLE}`,
    `file:${WINDOWS_JOB_RUNNER_MANIFEST}`,
  ].sort())) {
    throw new Error("Windows job runner directory must contain exactly the approved two files.");
  }
  const manifestPath = path.join(resolvedDirectory, WINDOWS_JOB_RUNNER_MANIFEST);
  const manifestFile = readStableRegularFile(
    manifestPath,
    "Windows job runner manifest",
    WINDOWS_JOB_RUNNER_MAX_MANIFEST_BYTES,
  );
  const manifestBytes = manifestFile.bytes;
  if (sha256Hex(manifestBytes) !== WINDOWS_JOB_RUNNER_MANIFEST_SHA256) {
    throw new Error("Windows job runner manifest digest is unsupported.");
  }
  const manifest = parseStrictUtf8Json(manifestBytes, "Windows job runner manifest");
  if (
    !hasExactKeys(manifest, [
      "schemaVersion", "protocolVersion", "minimumWindows", "source", "carrier", "executable", "compiler", "normalizer",
    ])
    || !hasExactKeys(manifest.minimumWindows, ["build", "jobListAttribute"])
    || !hasExactKeys(manifest.source, ["path", "bytes", "sha256"])
    || !hasExactKeys(manifest.carrier, ["path", "bytes", "sha256", "encoding"])
    || !hasExactKeys(manifest.executable, ["path", "bytes", "sha256", "peMachine", "architecture", "runtime"])
    || !hasExactKeys(manifest.compiler, ["path", "fileVersion", "sha256", "arguments"])
    || !hasExactKeys(manifest.normalizer, ["path", "bytes", "sha256", "policy"])
    || manifest.schemaVersion !== WINDOWS_JOB_RUNNER_SCHEMA
    || manifest.protocolVersion !== WINDOWS_JOB_RUNNER_PROTOCOL
    || manifest.minimumWindows.build !== 14393
    || manifest.minimumWindows.jobListAttribute !== "PROC_THREAD_ATTRIBUTE_JOB_LIST"
    || manifest.carrier.path !== "intranet-windows-job-runner.exe.hex"
    || manifest.carrier.encoding !== "lowercase-hex-lf-utf8.v1"
    || !Number.isSafeInteger(manifest.carrier.bytes)
    || manifest.carrier.bytes <= 0
    || !/^[a-f0-9]{64}$/.test(manifest.carrier.sha256)
    || manifest.executable.path !== WINDOWS_JOB_RUNNER_EXECUTABLE
    || manifest.executable.peMachine !== "0x8664"
    || manifest.executable.architecture !== "x64"
    || manifest.executable.runtime !== "netfx4"
    || !Number.isSafeInteger(manifest.executable.bytes)
    || manifest.executable.bytes <= 0
    || !/^[a-f0-9]{64}$/.test(manifest.executable.sha256)
  ) {
    throw new Error("Windows job runner manifest contract is invalid.");
  }

  const runnerPath = path.join(resolvedDirectory, manifest.executable.path);
  const runnerFile = readStableRegularFile(
    runnerPath,
    "Windows job runner executable",
    WINDOWS_JOB_RUNNER_MAX_EXECUTABLE_BYTES,
  );
  const runnerBytes = runnerFile.bytes;
  if (
    runnerBytes.length !== manifest.executable.bytes
    || sha256Hex(runnerBytes) !== manifest.executable.sha256
  ) {
    throw new Error("Windows job runner executable identity is invalid.");
  }
  return {
    directory: resolvedDirectory,
    identity: {
      executable: runnerFile.snapshot,
      manifest: manifestFile.snapshot,
    },
    path: runnerPath,
  };
}

function readStableRegularFile(file, label, maxBytes) {
  const firstStat = assertRegularNonLinkFile(file, label, maxBytes);
  const firstBytes = readFileSync(file);
  const middleStat = assertRegularNonLinkFile(file, label, maxBytes);
  const secondBytes = readFileSync(file);
  const finalStat = assertRegularNonLinkFile(file, label, maxBytes);
  if (
    !sameFileSnapshot(firstStat, middleStat)
    || !sameFileSnapshot(middleStat, finalStat)
    || !firstBytes.equals(secondBytes)
    || BigInt(secondBytes.length) !== finalStat.size
  ) {
    throw new Error(`${label} changed while its identity was being verified.`);
  }
  return { bytes: secondBytes, snapshot: finalStat };
}

function assertWindowsJobRunnerIdentityUnchanged(protocol) {
  try {
    const observed = verifyWindowsJobRunnerAsset(protocol.runnerDirectory);
    if (
      !sameFileSnapshot(protocol.runnerIdentity.manifest, observed.identity.manifest)
      || !sameFileSnapshot(protocol.runnerIdentity.executable, observed.identity.executable)
    ) throw new Error("Windows job runner files were replaced");
  } catch (cause) {
    throw new Error("Windows job runner identity changed after spawn.", { cause });
  }
}

function assertRegularNonLinkFile(file, label, maxBytes) {
  const stat = lstatSync(file, { bigint: true });
  if (
    !stat.isFile()
    || stat.isSymbolicLink()
    || stat.nlink !== 1n
    || stat.size < 1n
    || stat.size > BigInt(maxBytes)
  ) {
    throw new Error(`${label} must be a single-link regular file.`);
  }
  const actual = realpathSync(file);
  if (!pathsEqual(actual, path.resolve(file))) throw new Error(`${label} resolved outside its product path.`);
  return stat;
}

function sameFileSnapshot(left, right) {
  return left.dev === right.dev
    && left.ino === right.ino
    && left.mode === right.mode
    && left.nlink === right.nlink
    && left.size === right.size
    && left.mtimeNs === right.mtimeNs
    && left.ctimeNs === right.ctimeNs;
}

function pathsEqual(left, right) {
  return process.platform === "win32"
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

function parseStrictUtf8Json(bytes, label) {
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (cause) {
    throw new Error(`${label} must be strict UTF-8.`, { cause });
  }
  if (!text.startsWith("{") || text.includes("\r")) throw new Error(`${label} is not canonical JSON.`);
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw new Error(`${label} is not valid JSON.`, { cause });
  }
}

function hasExactKeys(value, expected) {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value)
    && Object.keys(value).length === expected.length
    && expected.every((key) => Object.hasOwn(value, key));
}

function sha256Bytes(value) {
  return createHash("sha256").update(value).digest();
}

function sha256Hex(value) {
  return createHash("sha256").update(value).digest("hex");
}

function windowsSupervisorEnvironment() {
  const systemRoot = process.env.SystemRoot || process.env.WINDIR;
  if (typeof systemRoot !== "string" || !path.win32.isAbsolute(systemRoot) || systemRoot.includes("\0")) {
    throw new Error("A trusted Windows system root is unavailable for the managed process supervisor.");
  }
  const normalizedSystemRoot = path.win32.resolve(systemRoot);
  const temp = [process.env.TEMP, process.env.TMP]
    .find((candidate) => typeof candidate === "string" && path.win32.isAbsolute(candidate) && !candidate.includes("\0"));
  if (!temp) throw new Error("A trusted Windows temporary directory is unavailable for the managed process supervisor.");
  return {
    SystemRoot: normalizedSystemRoot,
    WINDIR: normalizedSystemRoot,
    TEMP: path.win32.resolve(temp),
    TMP: path.win32.resolve(temp),
    ComSpec: path.win32.join(normalizedSystemRoot, "System32", "cmd.exe"),
    PATHEXT: ".COM;.EXE;.BAT;.CMD",
  };
}

function writeWindowsManagedStdin(stream, { prelude, ready, commit, stdinBytes }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      stream.removeListener("close", onClose);
      resolve();
    };
    const fail = (cause) => {
      if (settled) return;
      settled = true;
      stream.removeListener("close", onClose);
      stream.removeListener("finish", finish);
      reject(cause);
    };
    const onClose = () => fail(new Error("Managed process stdin closed before all input was flushed."));
    // Retain the error listener after settlement to consume a late EPIPE from a
    // supervisor or target that exits immediately after its trusted result.
    stream.on("error", fail);
    stream.once("close", onClose);
    stream.once("finish", finish);

    try {
      stream.write(prelude);
    } catch (cause) {
      fail(cause);
      return;
    }
    void ready.then(
      () => {
        if (settled) return;
        try {
          stream.end(stdinBytes === undefined
            ? commit
            : Buffer.concat([commit, stdinBytes]));
        } catch (cause) {
          fail(cause);
        }
      },
      fail,
    );
  });
}

function writeManagedStdin(stream, bytes) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let ending = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      stream.removeListener("close", onClose);
      stream.removeListener("drain", end);
      resolve();
    };
    const fail = (cause) => {
      if (settled) return;
      settled = true;
      stream.removeListener("close", onClose);
      stream.removeListener("drain", end);
      stream.removeListener("finish", finish);
      reject(cause);
    };
    const onClose = () => fail(new Error("Managed process stdin closed before all input was flushed."));
    const onError = (cause) => fail(cause);
    const end = () => {
      if (settled || ending) return;
      ending = true;
      try {
        stream.end();
      } catch (cause) {
        fail(cause);
      }
    };

    // Keep the error handler installed for the stream lifetime so a late EPIPE
    // after timeout/abort settlement can never become an unhandled exception.
    stream.on("error", onError);
    stream.once("close", onClose);
    stream.once("finish", finish);

    try {
      if (bytes.length === 0 || stream.write(bytes)) end();
      else stream.once("drain", end);
    } catch (cause) {
      fail(cause);
    }
  });
}

async function terminateProcessTree(child, childClosed) {
  const pid = child.pid;
  if (!Number.isInteger(pid) || pid <= 0) return;

  if (process.platform === "win32") {
    if (child.exitCode === null && child.signalCode === null) {
      try {
        child.kill("SIGKILL");
      } catch (error) {
        if (error?.code !== "ESRCH") throw error;
      }
    }
  } else {
    try {
      process.kill(-pid, "SIGKILL");
    } catch (error) {
      if (error?.code !== "ESRCH") throw error;
    }
  }

  await waitForChildClose(childClosed, 5_000);
  if (process.platform !== "win32") await waitForProcessGroupEmpty(pid, 5_000);
}

async function waitForProcessGroupEmpty(pid, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    try {
      process.kill(-pid, 0);
    } catch (error) {
      if (error?.code === "ESRCH") return;
      throw error;
    }
    if (Date.now() >= deadline) throw new Error("managed process group survived cleanup deadline");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function waitForChildClose(childClosed, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`managed child did not close within ${timeoutMs}ms`));
    }, timeoutMs);
    void childClosed.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}
