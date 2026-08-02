import { spawn } from "node:child_process";
import path from "node:path";

export const MANAGED_PROCESS_COMPLETE = Symbol("MANAGED_PROCESS_COMPLETE");
/** Hard memory and pipe budget for one frozen generation request (1 MiB). */
export const MAX_MANAGED_PROCESS_STDIN_BYTES = 1024 * 1024;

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
    try {
      child = spawn(command, args, {
        cwd,
        env,
        shell: false,
        windowsHide: true,
        detached: process.platform !== "win32",
        stdio: [stdinBytes === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      });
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
    const childClosed = new Promise((resolveClosed) => {
      child.once("close", (exitCode, exitSignal) => resolveClosed({ exitCode, exitSignal }));
    });
    const stdinCompletion = stdinBytes === undefined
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

    child.stdout.on("data", (chunk) => capture("stdout", chunk));
    child.stderr.on("data", (chunk) => capture("stderr", chunk));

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
        resolve(snapshot());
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

    void stdinCompletion.then((outcome) => {
      if (outcome.ok || terminalClaimed) return;
      void stopAndReject(
        "PROCESS_STDIN_FAILED",
        "Managed process stdin could not be written.",
        { cause: outcome.cause, stdinBytes: stdinBytes.length, limitBytes: maxStdinBytes },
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
      void stopAndReject("PROCESS_SPAWN_FAILED", "Managed process could not be started.", { cause });
    });
    void childClosed.then(async ({ exitCode, exitSignal }) => {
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
      if (!stdinOutcome.ok) {
        reject(
          new ManagedProcessError(
            "PROCESS_STDIN_FAILED",
            "Managed process stdin could not be written.",
            {
              ...result,
              cause: stdinOutcome.cause,
              stdinBytes: stdinBytes.length,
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
    const taskkillExitCode = await runTaskkill(pid);
    if (taskkillExitCode !== 0) await sweepOrphanedWindowsDescendants(pid);
  } else {
    try {
      process.kill(-pid, "SIGKILL");
    } catch (error) {
      if (error?.code !== "ESRCH") throw error;
    }
  }

  await waitForChildClose(childClosed, 5_000);
}

function runTaskkill(pid) {
  return new Promise((resolve, reject) => {
    let killer;
    let settled = false;
    try {
      const taskkill = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe");
      killer = spawn(taskkill, ["/PID", String(pid), "/T", "/F"], {
        shell: false,
        windowsHide: true,
        stdio: "ignore",
      });
    } catch (error) {
      reject(error);
      return;
    }
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      killer.kill();
      reject(new Error("taskkill exceeded its 5 second cleanup deadline"));
    }, 5_000);
    killer.once("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    // taskkill can report "not found" when the root exits between the policy
    // decision and cleanup. The subsequent close barrier is authoritative.
    killer.once("close", (exitCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(exitCode);
    });
  });
}

function sweepOrphanedWindowsDescendants(rootPid) {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    `$rootProcessId = [uint32]${rootPid}`,
    "$rows = @(Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId)",
    "$owned = New-Object 'System.Collections.Generic.HashSet[uint32]'",
    "$frontier = @($rootProcessId)",
    "while ($frontier.Count -gt 0) {",
    "  $next = @()",
    "  foreach ($row in $rows) {",
    "    $processId = [uint32]$row.ProcessId",
    "    if (($frontier -contains [uint32]$row.ParentProcessId) -and $owned.Add($processId)) { $next += $processId }",
    "  }",
    "  $frontier = $next",
    "}",
    "$targets = @($owned)",
    "[array]::Reverse($targets)",
    "foreach ($processId in $targets) { Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue }",
    "Start-Sleep -Milliseconds 50",
    "foreach ($processId in $targets) { if (Get-Process -Id $processId -ErrorAction SilentlyContinue) { throw \"descendant survived cleanup\" } }",
  ].join("\n");
  const powershell = path.join(
    process.env.SystemRoot || "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  return new Promise((resolve, reject) => {
    let sweeper;
    let settled = false;
    try {
      sweeper = spawn(powershell, [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        script,
      ], {
        shell: false,
        windowsHide: true,
        stdio: "ignore",
      });
    } catch (error) {
      reject(error);
      return;
    }
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      sweeper.kill();
      reject(new Error("Windows descendant sweep exceeded its 5 second cleanup deadline"));
    }, 5_000);
    sweeper.once("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    sweeper.once("close", (exitCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (exitCode === 0) resolve();
      else reject(new Error(`Windows descendant sweep failed with code ${exitCode ?? "null"}`));
    });
  });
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
