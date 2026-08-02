import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  MAX_MANAGED_PROCESS_STDIN_BYTES,
  runManagedProcess,
} from "../scripts/lib/intranet-managed-process.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fakeCli = path.join(root, "tests-node", "fixtures", "intranet-opencode-fake-cli.mjs");

function processIsRunning(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function forceStopProcessTree(pid) {
  if (!Number.isInteger(pid) || pid <= 0 || !processIsRunning(pid)) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // The process may have completed between the liveness check and kill.
    }
  }
}

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function waitForFile(file, timeoutMs = 2_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fs.access(file);
      return;
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
    await delay(20);
  }
  throw new Error(`timed out waiting for ${file}`);
}

test("managed process runs an explicit command without interpreting its arguments as shell syntax", async () => {
  const result = await runManagedProcess({
    command: process.execPath,
    args: [fakeCli, "normal", "literal;&|$()", "space preserved"],
    cwd: root,
    env: { ...process.env, INTRA_FAKE_MARKER: "explicit-env" },
    timeoutMs: 5_000,
    maxStdoutBytes: 4_096,
    maxStderrBytes: 4_096,
  });

  assert.deepEqual(JSON.parse(result.stdout), {
    args: ["literal;&|$()", "space preserved"],
    marker: "explicit-env",
  });
  assert.equal(result.stderr, "fake-cli diagnostic\n");
  assert.equal(result.exitCode, 0);
  assert.equal(result.stdoutBytes, Buffer.byteLength(result.stdout));
  assert.equal(result.stderrBytes, Buffer.byteLength(result.stderr));
});

test("managed process sends large UTF-8 input only through bounded stdin", async () => {
  const stdin = `${JSON.stringify({
    scenario: "用户说：\"保留引号、换行和 Unicode 🚀\"",
    lines: ["第一行", "second line", "emoji: 🧪"],
  }, null, 2)}\n`.repeat(1_024);
  const stdinBytes = Buffer.byteLength(stdin, "utf8");
  assert.ok(stdinBytes > 32 * 1_024);

  const result = await runManagedProcess({
    command: process.execPath,
    args: [fakeCli, "stdin-digest", "argv-is-metadata-only"],
    cwd: root,
    env: { ...process.env },
    timeoutMs: 5_000,
    stdin,
    maxStdinBytes: 512 * 1_024,
    maxStdoutBytes: 4_096,
    maxStderrBytes: 4_096,
  });

  assert.deepEqual(JSON.parse(result.stdout), {
    args: ["argv-is-metadata-only"],
    byteCount: stdinBytes,
    digest: createHash("sha256").update(stdin, "utf8").digest("hex"),
  });
  assert.equal(result.stdout.includes(stdin.slice(0, 64)), false);
});

test("command, args, absolute cwd, and string-only env must all be explicit", () => {
  const valid = {
    command: process.execPath,
    args: [fakeCli, "normal"],
    cwd: root,
    env: { ...process.env },
    timeoutMs: 5_000,
    maxStdoutBytes: 4_096,
    maxStderrBytes: 4_096,
  };

  const invalid = [
    [{ env: undefined }, /env must be an explicit object/],
    [{ command: "" }, /command must be a non-empty string/],
    [{ args: [fakeCli, 7] }, /args must contain only strings/],
    [{ cwd: "relative-directory" }, /cwd must be an absolute path/],
    [{ env: { VALID: "yes", INVALID: undefined } }, /env values must be strings/],
  ];

  for (const [override, expected] of invalid) {
    assert.throws(() => runManagedProcess({ ...valid, ...override }), expected);
  }
});

test("invalid or oversized stdin is rejected before the child can start", async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-stdin-invalid-"));
  const secret = "SENSITIVE-STANDARD-INPUT";
  const cases = [
    [{ stdin: 7 }, /stdin must be a string or Buffer/],
    [{ stdin: secret, maxStdinBytes: 0 }, /maxStdinBytes must be a positive integer/],
    [{ stdin: secret, maxStdinBytes: MAX_MANAGED_PROCESS_STDIN_BYTES + 1 }, /maxStdinBytes must be a positive integer/],
    [{ stdin: secret.repeat(4), maxStdinBytes: 16 }, /stdin exceeds the configured 16 byte limit/],
  ];

  try {
    for (const [index, [override, expected]] of cases.entries()) {
      const marker = path.join(tempRoot, `spawned-${index}`);
      let observedError;
      assert.throws(
        () => runManagedProcess({
          command: process.execPath,
          args: [fakeCli, "spawn-marker", marker],
          cwd: root,
          env: { ...process.env },
          timeoutMs: 5_000,
          maxStdoutBytes: 4_096,
          maxStderrBytes: 4_096,
          ...override,
        }),
        (error) => {
          observedError = error;
          assert.match(error.message, expected);
          return true;
        },
      );
      assert.equal(Object.hasOwn(observedError, "stdin"), false);
      assert.equal(String(observedError).includes(secret), false);
      await assert.rejects(fs.access(marker), { code: "ENOENT" });
    }
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("timeout rejects only after the managed descendant tree is gone and blocks post-settlement output", { timeout: 10_000 }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-timeout-"));
  const pidFile = path.join(tempRoot, "descendant.pid");
  const lateFile = path.join(tempRoot, "late-output.txt");
  const triggerFile = path.join(tempRoot, "trigger-late-output");
  let descendantPid;

  try {
    await assert.rejects(
      runManagedProcess({
        command: process.execPath,
        args: [fakeCli, "tree", pidFile, lateFile, triggerFile, "5000"],
        cwd: root,
        env: { ...process.env },
        timeoutMs: 350,
        stdin: Buffer.alloc(512 * 1_024, "t"),
        maxStdinBytes: 512 * 1_024,
        maxStdoutBytes: 4_096,
        maxStderrBytes: 4_096,
      }),
      (error) => {
        assert.equal(error.code, "PROCESS_TIMEOUT");
        assert.equal(error.stdout.includes("tree-ready:"), true);
        return true;
      },
    );

    descendantPid = Number(await fs.readFile(pidFile, "utf8"));
    assert.equal(processIsRunning(descendantPid), false, `descendant PID ${descendantPid} survived timeout`);
    await fs.writeFile(triggerFile, "write now", "utf8");
    await delay(500);
    await assert.rejects(fs.access(lateFile), { code: "ENOENT" });
  } finally {
    forceStopProcessTree(descendantPid);
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("AbortSignal cancellation preserves its reason and settles after descendant cleanup", { timeout: 10_000 }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-abort-"));
  const pidFile = path.join(tempRoot, "descendant.pid");
  const lateFile = path.join(tempRoot, "late-output.txt");
  const triggerFile = path.join(tempRoot, "trigger-late-output");
  const controller = new AbortController();
  const abortReason = new Error("client disconnected");
  let descendantPid;

  try {
    const run = runManagedProcess({
      command: process.execPath,
      args: [fakeCli, "tree", pidFile, lateFile, triggerFile, "5000"],
      cwd: root,
      env: { ...process.env },
      timeoutMs: 5_000,
      signal: controller.signal,
      stdin: Buffer.alloc(512 * 1_024, "a"),
      maxStdinBytes: 512 * 1_024,
      maxStdoutBytes: 4_096,
      maxStderrBytes: 4_096,
    });
    const rejected = assert.rejects(run, (error) => {
      assert.equal(error.code, "PROCESS_ABORTED");
      assert.equal(error.cause, abortReason);
      assert.equal(error.stdout.includes("tree-ready:"), true);
      return true;
    });

    await waitForFile(pidFile);
    controller.abort(abortReason);
    await rejected;

    descendantPid = Number(await fs.readFile(pidFile, "utf8"));
    assert.equal(processIsRunning(descendantPid), false, `descendant PID ${descendantPid} survived cancellation`);
    await fs.writeFile(triggerFile, "write now", "utf8");
    await delay(500);
    await assert.rejects(fs.access(lateFile), { code: "ENOENT" });
  } finally {
    forceStopProcessTree(descendantPid);
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("an early child stdin close settles without leaking the input", { timeout: 10_000 }, async () => {
  const sentinel = "EARLY-CLOSE-STANDARD-INPUT";
  const run = runManagedProcess({
    command: process.execPath,
    args: [fakeCli, "close-stdin-early"],
    cwd: root,
    env: { ...process.env },
    timeoutMs: 5_000,
    stdin: Buffer.from(sentinel.repeat(32_000), "utf8"),
    maxStdinBytes: MAX_MANAGED_PROCESS_STDIN_BYTES,
    maxStdoutBytes: 4_096,
    maxStderrBytes: 4_096,
  });

  const outcome = await run.then(
    (result) => ({ result }),
    (error) => ({ error }),
  );
  if (outcome.error) {
    assert.equal(outcome.error.code, "PROCESS_STDIN_FAILED");
    assert.equal(Object.hasOwn(outcome.error, "stdin"), false);
    assert.equal(JSON.stringify(outcome.error).includes(sentinel), false);
  } else {
    assert.equal(outcome.result.exitCode, 0);
  }
  await delay(50);
});

test("stdout and stderr capture are independently bounded by raw byte count", async () => {
  for (const stream of ["stdout", "stderr"]) {
    await assert.rejects(
      runManagedProcess({
        command: process.execPath,
        args: [fakeCli, "flood", stream, "256"],
        cwd: root,
        env: { ...process.env },
        timeoutMs: 5_000,
        maxStdoutBytes: 32,
        maxStderrBytes: 32,
      }),
      (error) => {
        assert.equal(error.code, "PROCESS_OUTPUT_LIMIT");
        assert.equal(error.stream, stream);
        assert.equal(error.limitBytes, 32);
        assert.ok(error[`${stream}Bytes`] > 32);
        assert.ok(Buffer.byteLength(error[stream]) <= 32);
        return true;
      },
    );
  }
});

test("a synchronous output inspector rejects forbidden JSONL and cleans the tree before settling", { timeout: 10_000 }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-policy-"));
  const pidFile = path.join(tempRoot, "descendant.pid");
  const lateFile = path.join(tempRoot, "late-output.txt");
  const triggerFile = path.join(tempRoot, "trigger-late-output");
  const policyCause = new Error("forbidden tool event");
  let descendantPid;
  let inspected = "";

  try {
    await assert.rejects(
      runManagedProcess({
        command: process.execPath,
        args: [fakeCli, "policy-tree", pidFile, lateFile, triggerFile, "5000"],
        cwd: root,
        env: { ...process.env },
        timeoutMs: 5_000,
        maxStdoutBytes: 4_096,
        maxStderrBytes: 4_096,
        inspectChunk({ stream, chunk }) {
          if (stream !== "stdout") return;
          inspected += chunk.toString("utf8");
          if (inspected.includes("forbidden-tool:filesystem")) throw policyCause;
        },
      }),
      (error) => {
        assert.equal(error.code, "PROCESS_OUTPUT_REJECTED");
        assert.equal(error.stream, "stdout");
        assert.equal(error.cause, policyCause);
        assert.match(error.stdout, /forbidden-tool:filesystem/);
        return true;
      },
    );

    descendantPid = Number(await fs.readFile(pidFile, "utf8"));
    assert.equal(processIsRunning(descendantPid), false, `descendant PID ${descendantPid} survived policy rejection`);
    await fs.writeFile(triggerFile, "write now", "utf8");
    await delay(500);
    await assert.rejects(fs.access(lateFile), { code: "ENOENT" });
  } finally {
    forceStopProcessTree(descendantPid);
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("successful root exit settles only after its descendant tree is stopped", { timeout: 10_000 }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-success-tree-"));
  const pidFile = path.join(tempRoot, "descendant.pid");
  const lateFile = path.join(tempRoot, "late-output.txt");
  const triggerFile = path.join(tempRoot, "trigger-late-output");
  let descendantPid;

  try {
    const result = await runManagedProcess({
      command: process.execPath,
      args: [fakeCli, "success-orphan", pidFile, lateFile, triggerFile, "5000"],
      cwd: root,
      env: { ...process.env },
      timeoutMs: 5_000,
      maxStdoutBytes: 4_096,
      maxStderrBytes: 4_096,
    });

    assert.match(result.stdout, /success-orphan-ready:/);
    descendantPid = Number(await fs.readFile(pidFile, "utf8"));
    assert.equal(processIsRunning(descendantPid), false, `descendant PID ${descendantPid} survived success`);
    await fs.writeFile(triggerFile, "write now", "utf8");
    await delay(500);
    await assert.rejects(fs.access(lateFile), { code: "ENOENT" });
  } finally {
    forceStopProcessTree(descendantPid);
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});
