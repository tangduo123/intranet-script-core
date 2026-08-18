import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  MANAGED_PROCESS_COMPLETE,
  MAX_MANAGED_PROCESS_STDIN_BYTES,
  runManagedProcess as runManagedProcessImplementation,
} from "../scripts/lib/intranet-managed-process.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fakeCli = path.join(root, "tests-node", "fixtures", "intranet-opencode-fake-cli.mjs");
const managedProcessModule = path.join(root, "scripts", "lib", "intranet-managed-process.mjs");
const windowsJobRunnerBin = path.join(root, "config", "intranet-opencode", "bin");

async function materializeWindowsJobRunnerDirectory(parent, name = "windows-job-runner") {
  const directory = path.join(parent, name);
  const [manifestBytes, carrierBytes] = await Promise.all([
    fs.readFile(path.join(windowsJobRunnerBin, "intranet-windows-job-runner.manifest.json")),
    fs.readFile(path.join(windowsJobRunnerBin, "intranet-windows-job-runner.exe.hex")),
  ]);
  const carrierSource = carrierBytes.toString("utf8");
  assert.match(carrierSource, /^(?:[a-f0-9]{2})+\n$/u);
  const executableBytes = Buffer.from(carrierSource.slice(0, -1), "hex");
  await fs.mkdir(directory, { recursive: true });
  await Promise.all([
    fs.writeFile(
      path.join(directory, "intranet-windows-job-runner.manifest.json"),
      manifestBytes,
      { flag: "wx" },
    ),
    fs.writeFile(
      path.join(directory, "intranet-windows-job-runner.exe"),
      executableBytes,
      { flag: "wx" },
    ),
  ]);
  return directory;
}

const sharedRunnerRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-shared-runner-"));
const sharedWindowsJobRunnerDirectory = await materializeWindowsJobRunnerDirectory(sharedRunnerRoot);
after(async () => {
  await fs.rm(sharedRunnerRoot, { recursive: true, force: true });
});

function runManagedProcess(options) {
  return runManagedProcessImplementation({
    windowsJobRunnerDirectory: sharedWindowsJobRunnerDirectory,
    ...options,
  });
}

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

async function waitForProcessStopped(pid, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!processIsRunning(pid)) return;
    await delay(20);
  }
  throw new Error(`timed out waiting for PID ${pid} to stop`);
}

function detachedLeafCommand({ mode, leafPidFile, lateFile, triggerFile }) {
  const leafSource = [
    'const { appendFileSync, existsSync } = require("node:fs");',
    "const [lateFile, triggerFile] = process.argv.slice(1);",
    "const watcher = setInterval(() => {",
    "  if (!existsSync(triggerFile)) return;",
    "  clearInterval(watcher);",
    "  appendFileSync(lateFile, 'orphan-leaf-wrote\\n');",
    "  process.exit(0);",
    "}, 25);",
    "setTimeout(() => process.exit(0), 15000);",
  ].join("\n");
  const middleSource = [
    'const { spawn } = require("node:child_process");',
    'const { writeFileSync } = require("node:fs");',
    "const [leafPidFile, lateFile, triggerFile, leafSource] = process.argv.slice(1);",
    "const leaf = spawn(process.execPath, ['-e', leafSource, lateFile, triggerFile], {",
    "  detached: true,",
    "  stdio: 'ignore',",
    "});",
    "leaf.unref();",
    "writeFileSync(leafPidFile, String(leaf.pid), 'utf8');",
  ].join("\n");
  const rootSource = [
    'const { spawn } = require("node:child_process");',
    "const [mode, leafPidFile, lateFile, triggerFile, middleSource, leafSource] = process.argv.slice(1);",
    "const middle = spawn(process.execPath, [",
    "  '-e', middleSource, leafPidFile, lateFile, triggerFile, leafSource,",
    "], { detached: true, stdio: 'ignore' });",
    "middle.once('close', () => {",
    "  process.stdout.write('root-and-middle-released\\n');",
    "  if (mode === 'nonzero') { process.exitCode = 17; return; }",
    "  if (mode === 'normal') return;",
    "  if (mode === 'inspector') process.stdout.write('forbidden-detached-leaf\\n');",
    "  setInterval(() => {}, 100);",
    "});",
  ].join("\n");
  return {
    command: process.execPath,
    args: [
      "-e", rootSource, mode, leafPidFile, lateFile, triggerFile, middleSource, leafSource,
    ],
  };
}

async function createIsolatedManagedProcessProduct(tempRoot) {
  const moduleDirectory = path.join(tempRoot, "scripts", "lib");
  const binDirectory = path.join(tempRoot, "config", "intranet-opencode", "bin");
  const isolatedModule = path.join(moduleDirectory, "intranet-managed-process.mjs");
  const manifest = path.join(binDirectory, "intranet-windows-job-runner.manifest.json");
  const executable = path.join(binDirectory, "intranet-windows-job-runner.exe");
  await fs.mkdir(moduleDirectory, { recursive: true });
  await Promise.all([
    fs.copyFile(managedProcessModule, isolatedModule),
    materializeWindowsJobRunnerDirectory(
      tempRoot,
      path.join("config", "intranet-opencode", "bin"),
    ),
  ]);
  const isolated = await import(pathToFileURL(isolatedModule).href);
  return {
    ...isolated,
    executable,
    manifest,
    runManagedProcess(options) {
      return isolated.runManagedProcess({ windowsJobRunnerDirectory: binDirectory, ...options });
    },
    windowsJobRunnerDirectory: binDirectory,
  };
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
  assert.equal(Object.hasOwn(result, "completionReason"), false);
  assert.equal(result.stdoutBytes, Buffer.byteLength(result.stdout));
  assert.equal(result.stderrBytes, Buffer.byteLength(result.stderr));
});

test("managed process preserves empty, quoted, slashed, spaced, and Unicode argv exactly", async () => {
  const exactArgs = [
    "",
    'quote"inside',
    "trailing-backslash\\",
    'slashes-before-quote\\\\"kept',
    "space then slash \\",
    "参数-🚀",
  ];
  const marker = '环境值 "原样" \\ 🚀';
  const result = await runManagedProcess({
    command: process.execPath,
    args: [fakeCli, "normal", ...exactArgs],
    cwd: root,
    env: { ...process.env, INTRA_FAKE_MARKER: marker },
    timeoutMs: 5_000,
    maxStdoutBytes: 4_096,
    maxStderrBytes: 4_096,
  });

  assert.deepEqual(JSON.parse(result.stdout), { args: exactArgs, marker });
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

test("the Windows supervisor strips COMMIT and preserves arbitrary target stdin bytes", async () => {
  const stdin = Buffer.concat([
    Buffer.from("INTRAJOBCOMMIT1 not-a-control-frame-after-target-start\n", "ascii"),
    Buffer.from([0x00, 0xff, 0x80, 0x0a, 0x0d, 0x00]),
    Buffer.alloc(128 * 1_024, 0xa5),
  ]);
  const result = await runManagedProcess({
    command: process.execPath,
    args: [fakeCli, "stdin-digest", "binary-body"],
    cwd: root,
    env: { ...process.env },
    timeoutMs: 5_000,
    stdin,
    maxStdinBytes: 256 * 1_024,
    maxStdoutBytes: 4_096,
    maxStderrBytes: 4_096,
  });

  assert.deepEqual(JSON.parse(result.stdout), {
    args: ["binary-body"],
    byteCount: stdin.length,
    digest: createHash("sha256").update(stdin).digest("hex"),
  });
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

test("Windows managed processes require an explicit Job Runner directory", {
  skip: process.platform !== "win32",
}, async () => {
  await assert.rejects(
    runManagedProcessImplementation({
      command: process.execPath,
      args: [fakeCli, "normal"],
      cwd: root,
      env: { ...process.env },
      timeoutMs: 5_000,
      maxStdoutBytes: 4_096,
      maxStderrBytes: 4_096,
    }),
    (error) => {
      assert.equal(error.code, "PROCESS_SPAWN_FAILED");
      assert.equal(
        error.cause?.message,
        "windowsJobRunnerDirectory must be an explicit absolute path on Windows.",
      );
      return true;
    },
  );
});

test("Windows managed processes use only the explicit two-file Job Runner directory", {
  skip: process.platform !== "win32",
}, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-explicit-runner-"));
  try {
    const windowsJobRunnerDirectory = await materializeWindowsJobRunnerDirectory(tempRoot);
    const result = await runManagedProcess({
      command: process.execPath,
      args: [fakeCli, "normal", "explicit-runner"],
      cwd: root,
      env: {
        ...process.env,
        AIAUTOTEST_WINDOWS_JOB_RUNNER_DIRECTORY: path.join(tempRoot, "ignored-fallback"),
        INTRA_FAKE_MARKER: "explicit-directory",
      },
      timeoutMs: 5_000,
      maxStdoutBytes: 4_096,
      maxStderrBytes: 4_096,
      windowsJobRunnerDirectory,
    });
    assert.deepEqual(JSON.parse(result.stdout), {
      args: ["explicit-runner"],
      marker: "explicit-directory",
    });
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("Windows managed processes reject non-exact or linked Job Runner directories before target spawn", {
  skip: process.platform !== "win32",
}, async (t) => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-runner-shape-"));
  const marker = path.join(tempRoot, "target-started");
  t.after(() => fs.rm(tempRoot, { recursive: true, force: true }));
  const cases = [
    {
      name: "sidecar",
      async prepare(caseRoot) {
        const directory = await materializeWindowsJobRunnerDirectory(caseRoot);
        await fs.writeFile(path.join(directory, "sidecar"), "unowned", { flag: "wx" });
        return directory;
      },
    },
    {
      name: "hardlinked manifest",
      async prepare(caseRoot) {
        const directory = await materializeWindowsJobRunnerDirectory(caseRoot);
        await fs.link(
          path.join(directory, "intranet-windows-job-runner.manifest.json"),
          path.join(caseRoot, "manifest-peer"),
        );
        return directory;
      },
    },
    {
      name: "linked directory",
      async prepare(caseRoot) {
        const directory = await materializeWindowsJobRunnerDirectory(caseRoot, "real-runner");
        const linked = path.join(caseRoot, "linked-runner");
        await fs.symlink(directory, linked, "junction");
        return linked;
      },
    },
  ];

  for (const fixture of cases) {
    await t.test(fixture.name, async () => {
      const caseRoot = path.join(tempRoot, fixture.name.replaceAll(" ", "-"));
      await fs.mkdir(caseRoot);
      const windowsJobRunnerDirectory = await fixture.prepare(caseRoot);
      await assert.rejects(
        runManagedProcess({
          command: process.execPath,
          args: ["-e", 'require("node:fs").writeFileSync(process.argv[1], "started")', marker],
          cwd: tempRoot,
          env: { ...process.env },
          timeoutMs: 5_000,
          maxStdoutBytes: 4_096,
          maxStderrBytes: 4_096,
          windowsJobRunnerDirectory,
        }),
        ({ code }) => code === "PROCESS_SPAWN_FAILED",
      );
      await assert.rejects(fs.access(marker), ({ code }) => code === "ENOENT");
    });
  }
});

test("Windows managed processes reject Job Runner closure drift after the target exits", {
  skip: process.platform !== "win32",
}, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-runner-drift-"));
  try {
    const windowsJobRunnerDirectory = await materializeWindowsJobRunnerDirectory(tempRoot);
    const started = path.join(tempRoot, "target-started");
    const release = path.join(tempRoot, "release-target");
    const targetSource = [
      'const fs = require("node:fs");',
      "const [started, release] = process.argv.slice(1);",
      'fs.writeFileSync(started, "started", "utf8");',
      "const timer = setInterval(() => {",
      "  if (!fs.existsSync(release)) return;",
      "  clearInterval(timer);",
      "}, 20);",
    ].join("\n");
    const run = runManagedProcess({
      command: process.execPath,
      args: ["-e", targetSource, started, release],
      cwd: tempRoot,
      env: { ...process.env },
      timeoutMs: 5_000,
      maxStdoutBytes: 4_096,
      maxStderrBytes: 4_096,
      windowsJobRunnerDirectory,
    });
    await waitForFile(started);
    await fs.writeFile(path.join(windowsJobRunnerDirectory, "late-sidecar"), "drift", { flag: "wx" });
    await fs.writeFile(release, "release", { flag: "wx" });
    await assert.rejects(run, (error) => {
      assert.equal(error.code, "PROCESS_SPAWN_FAILED");
      assert.equal(error.cause?.message, "Windows job runner identity changed after spawn.");
      return true;
    });
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("Windows supervisor command-boundary limits are rejected before spawn", {
  skip: process.platform !== "win32",
}, async () => {
  const base = {
    command: process.execPath,
    args: [],
    cwd: root,
    env: { SAFE: "yes" },
    timeoutMs: 5_000,
    maxStdoutBytes: 4_096,
    maxStderrBytes: 4_096,
  };
  const oversizedEnvironment = Object.fromEntries(
    Array.from({ length: 1_025 }, (_, index) => [`INTRA_ENV_${index}`, String(index)]),
  );
  const cases = [
    [{ args: Array.from({ length: 1_025 }, (_, index) => String(index)) }, /args exceeds the Windows supervisor 1024 entry limit/],
    [{ env: oversizedEnvironment }, /env exceeds the Windows supervisor 1024 entry limit/],
    [{ args: ["x".repeat(256 * 1_024 + 1)] }, /command boundary string exceeds the 262144 byte limit/],
    [{ env: { Path: "one", PATH: "two" } }, /env keys must be unique without regard to ASCII case/],
  ];

  for (const [override, expected] of cases) {
    await assert.rejects(runManagedProcess({ ...base, ...override }), (error) => {
      assert.equal(error.code, "PROCESS_SPAWN_FAILED");
      assert.match(error.cause?.message ?? "", expected);
      return true;
    });
  }
});

test("oversized Windows supervisor assets fail closed before their first read or target spawn", {
  skip: process.platform !== "win32",
}, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-asset-bounds-"));
  const marker = path.join(tempRoot, "target-started");
  const assetSentinel = "SENSITIVE-JOB-RUNNER-ASSET-CONTENT";

  try {
    const isolated = await createIsolatedManagedProcessProduct(tempRoot);
    const canonicalManifest = await fs.readFile(isolated.manifest);
    const cases = [
      {
        file: isolated.manifest,
        label: "Windows job runner manifest",
        limitBytes: 16 * 1_024,
      },
      {
        file: isolated.executable,
        label: "Windows job runner executable",
        limitBytes: 1_024 * 1_024,
        restoreManifest: true,
      },
    ];

    for (const current of cases) {
      if (current.restoreManifest) {
        await fs.writeFile(isolated.manifest, canonicalManifest);
      }
      const oversized = Buffer.alloc(current.limitBytes + 1, 0x20);
      Buffer.from(assetSentinel, "utf8").copy(oversized);
      await fs.writeFile(current.file, oversized);
      assert.equal((await fs.stat(current.file)).size, current.limitBytes + 1);

      await assert.rejects(
        isolated.runManagedProcess({
          command: process.execPath,
          args: [
            "-e",
            'require("node:fs").writeFileSync(process.argv[1], "started", "utf8")',
            marker,
          ],
          cwd: tempRoot,
          env: { ...process.env },
          timeoutMs: 5_000,
          maxStdoutBytes: 4_096,
          maxStderrBytes: 4_096,
        }),
        (error) => {
          assert.equal(error.code, "PROCESS_SPAWN_FAILED");
          assert.equal(
            error.cause?.message,
            `${current.label} must be a single-link regular file.`,
          );
          const publicError = [String(error), String(error.cause), JSON.stringify(error)].join("\n");
          assert.equal(publicError.includes(tempRoot), false);
          assert.equal(publicError.includes(current.file), false);
          assert.equal(publicError.includes(assetSentinel), false);
          return true;
        },
      );
      await assert.rejects(fs.access(marker), { code: "ENOENT" });
    }
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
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
        assert.equal(Object.hasOwn(error, "completionReason"), false);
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
      assert.equal(Object.hasOwn(error, "completionReason"), false);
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
        assert.equal(Object.hasOwn(error, "completionReason"), false);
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

test("an output-inspector completion reports its owned boundary after descendant cleanup", { timeout: 10_000 }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-complete-"));
  const pidFile = path.join(tempRoot, "descendant.pid");
  const lateFile = path.join(tempRoot, "late-output.txt");
  const triggerFile = path.join(tempRoot, "trigger-late-output");
  let descendantPid;
  let inspected = "";

  try {
    const result = await runManagedProcess({
      command: process.execPath,
      args: [fakeCli, "policy-tree", pidFile, lateFile, triggerFile, "5000"],
      cwd: root,
      env: { ...process.env },
      timeoutMs: 5_000,
      maxStdoutBytes: 4_096,
      maxStderrBytes: 4_096,
      inspectChunk({ stream, chunk }) {
        if (stream !== "stdout") return undefined;
        inspected += chunk.toString("utf8");
        return inspected.includes("forbidden-tool:filesystem")
          ? MANAGED_PROCESS_COMPLETE
          : undefined;
      },
    });

    assert.equal(result.completionReason, "output-inspector");
    assert.match(result.stdout, /forbidden-tool:filesystem/);
    descendantPid = Number(await fs.readFile(pidFile, "utf8"));
    assert.equal(processIsRunning(descendantPid), false, `descendant PID ${descendantPid} survived completion`);
    await fs.writeFile(triggerFile, "write now", "utf8");
    await delay(500);
    await assert.rejects(fs.access(lateFile), { code: "ENOENT" });
  } finally {
    forceStopProcessTree(descendantPid);
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("an output-inspector boundary cannot hide a concurrent stdin failure", { timeout: 10_000 }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-complete-stdin-"));
  const pidFile = path.join(tempRoot, "descendant.pid");
  const lateFile = path.join(tempRoot, "late-output.txt");
  const triggerFile = path.join(tempRoot, "trigger-late-output");
  const childSource = [
    'const { spawn } = require("node:child_process");',
    'const { writeFileSync } = require("node:fs");',
    "const [pidFile, lateFile, triggerFile] = process.argv.slice(1);",
    "const descendant = spawn(process.execPath, [",
    "  '-e',",
    "  'const { appendFileSync, existsSync } = require(\"node:fs\"); const [lateFile, triggerFile] = process.argv.slice(1); setInterval(() => { if (existsSync(triggerFile)) appendFileSync(lateFile, \"late-output\\n\"); }, 25);',",
    "  lateFile,",
    "  triggerFile,",
    "], { stdio: 'ignore' });",
    "writeFileSync(pidFile, String(descendant.pid), 'utf8');",
    "process.stdin.destroy();",
    "process.stdout.write('owned-boundary\\n');",
    "setInterval(() => {}, 100);",
  ].join("\n");
  let descendantPid;
  let inspected = "";

  try {
    await assert.rejects(
      runManagedProcess({
        command: process.execPath,
        args: ["-e", childSource, pidFile, lateFile, triggerFile],
        cwd: root,
        env: { ...process.env },
        timeoutMs: 5_000,
        stdin: Buffer.alloc(MAX_MANAGED_PROCESS_STDIN_BYTES, "s"),
        maxStdinBytes: MAX_MANAGED_PROCESS_STDIN_BYTES,
        maxStdoutBytes: 4_096,
        maxStderrBytes: 4_096,
        inspectChunk({ stream, chunk }) {
          if (stream !== "stdout") return undefined;
          inspected += chunk.toString("utf8");
          return inspected.includes("owned-boundary")
            ? MANAGED_PROCESS_COMPLETE
            : undefined;
        },
      }),
      (error) => {
        assert.equal(error.code, "PROCESS_STDIN_FAILED");
        assert.equal(Object.hasOwn(error, "completionReason"), false);
        return true;
      },
    );

    descendantPid = Number(await fs.readFile(pidFile, "utf8"));
    assert.equal(processIsRunning(descendantPid), false, `descendant PID ${descendantPid} survived stdin failure`);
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

test("a successful root and intermediate exit cannot orphan a detached leaf", { timeout: 15_000 }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-grandchild-success-"));
  const leafPidFile = path.join(tempRoot, "leaf.pid");
  const lateFile = path.join(tempRoot, "late-output.txt");
  const triggerFile = path.join(tempRoot, "trigger-late-output");
  const target = detachedLeafCommand({
    mode: "normal",
    leafPidFile,
    lateFile,
    triggerFile,
  });
  let leafPid;

  try {
    const result = await runManagedProcess({
      ...target,
      cwd: root,
      env: { ...process.env },
      timeoutMs: 5_000,
      maxStdoutBytes: 4_096,
      maxStderrBytes: 4_096,
    });

    assert.equal(result.exitCode, 0);
    await waitForFile(leafPidFile);
    leafPid = Number(await fs.readFile(leafPidFile, "utf8"));
    assert.equal(processIsRunning(leafPid), false, `detached leaf PID ${leafPid} survived success`);
    await fs.writeFile(triggerFile, "write now", "utf8");
    await delay(500);
    await assert.rejects(fs.access(lateFile), { code: "ENOENT" });
  } finally {
    forceStopProcessTree(leafPid);
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("a nonzero root exit is preserved only after its detached leaf is gone", { timeout: 15_000 }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-grandchild-nonzero-"));
  const leafPidFile = path.join(tempRoot, "leaf.pid");
  const lateFile = path.join(tempRoot, "late-output.txt");
  const triggerFile = path.join(tempRoot, "trigger-late-output");
  const target = detachedLeafCommand({
    mode: "nonzero",
    leafPidFile,
    lateFile,
    triggerFile,
  });
  let leafPid;

  try {
    await assert.rejects(
      runManagedProcess({
        ...target,
        cwd: root,
        env: { ...process.env },
        timeoutMs: 5_000,
        maxStdoutBytes: 4_096,
        maxStderrBytes: 4_096,
      }),
      (error) => {
        assert.equal(error.code, "PROCESS_EXIT_NONZERO");
        assert.equal(error.exitCode, 17);
        assert.match(error.stdout, /root-and-middle-released/);
        return true;
      },
    );

    leafPid = Number(await fs.readFile(leafPidFile, "utf8"));
    assert.equal(processIsRunning(leafPid), false, `detached leaf PID ${leafPid} survived nonzero exit`);
    await fs.writeFile(triggerFile, "write now", "utf8");
    await delay(500);
    await assert.rejects(fs.access(lateFile), { code: "ENOENT" });
  } finally {
    forceStopProcessTree(leafPid);
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("timeout settles only after an escaped intermediate leaf is gone", { timeout: 15_000 }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-grandchild-timeout-"));
  const leafPidFile = path.join(tempRoot, "leaf.pid");
  const lateFile = path.join(tempRoot, "late-output.txt");
  const triggerFile = path.join(tempRoot, "trigger-late-output");
  const target = detachedLeafCommand({
    mode: "hold",
    leafPidFile,
    lateFile,
    triggerFile,
  });
  let leafPid;

  try {
    await assert.rejects(
      runManagedProcess({
        ...target,
        cwd: root,
        env: { ...process.env },
        timeoutMs: 1_000,
        maxStdoutBytes: 4_096,
        maxStderrBytes: 4_096,
      }),
      (error) => {
        assert.equal(error.code, "PROCESS_TIMEOUT");
        assert.match(error.stdout, /root-and-middle-released/);
        return true;
      },
    );

    leafPid = Number(await fs.readFile(leafPidFile, "utf8"));
    assert.equal(processIsRunning(leafPid), false, `detached leaf PID ${leafPid} survived timeout`);
    await fs.writeFile(triggerFile, "write now", "utf8");
    await delay(500);
    await assert.rejects(fs.access(lateFile), { code: "ENOENT" });
  } finally {
    forceStopProcessTree(leafPid);
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("abort settles only after an escaped intermediate leaf is gone", { timeout: 15_000 }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-grandchild-abort-"));
  const leafPidFile = path.join(tempRoot, "leaf.pid");
  const lateFile = path.join(tempRoot, "late-output.txt");
  const triggerFile = path.join(tempRoot, "trigger-late-output");
  const target = detachedLeafCommand({
    mode: "hold",
    leafPidFile,
    lateFile,
    triggerFile,
  });
  const controller = new AbortController();
  const reason = new Error("detached-leaf abort");
  let capturedStdout = "";
  let markRootReleased;
  const rootReleased = new Promise((resolve) => { markRootReleased = resolve; });
  let leafPid;

  try {
    const run = runManagedProcess({
      ...target,
      cwd: root,
      env: { ...process.env },
      timeoutMs: 5_000,
      signal: controller.signal,
      maxStdoutBytes: 4_096,
      maxStderrBytes: 4_096,
      inspectChunk({ stream, chunk }) {
        if (stream !== "stdout") return undefined;
        capturedStdout += chunk.toString("utf8");
        if (capturedStdout.includes("root-and-middle-released")) markRootReleased();
        return undefined;
      },
    });
    await waitForFile(leafPidFile);
    await Promise.race([
      rootReleased,
      delay(2_000).then(() => { throw new Error("timed out waiting for captured root release"); }),
    ]);
    controller.abort(reason);
    await assert.rejects(run, (error) => {
      assert.equal(error.code, "PROCESS_ABORTED");
      assert.equal(error.cause, reason);
      assert.match(error.stdout, /root-and-middle-released/);
      return true;
    });

    leafPid = Number(await fs.readFile(leafPidFile, "utf8"));
    assert.equal(processIsRunning(leafPid), false, `detached leaf PID ${leafPid} survived abort`);
    await fs.writeFile(triggerFile, "write now", "utf8");
    await delay(500);
    await assert.rejects(fs.access(lateFile), { code: "ENOENT" });
  } finally {
    forceStopProcessTree(leafPid);
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("output rejection settles only after an escaped intermediate leaf is gone", { timeout: 15_000 }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-grandchild-policy-"));
  const leafPidFile = path.join(tempRoot, "leaf.pid");
  const lateFile = path.join(tempRoot, "late-output.txt");
  const triggerFile = path.join(tempRoot, "trigger-late-output");
  const target = detachedLeafCommand({
    mode: "inspector",
    leafPidFile,
    lateFile,
    triggerFile,
  });
  const rejection = new Error("detached leaf forbidden");
  let inspected = "";
  let leafPid;

  try {
    await assert.rejects(
      runManagedProcess({
        ...target,
        cwd: root,
        env: { ...process.env },
        timeoutMs: 5_000,
        maxStdoutBytes: 4_096,
        maxStderrBytes: 4_096,
        inspectChunk({ stream, chunk }) {
          if (stream !== "stdout") return;
          inspected += chunk.toString("utf8");
          if (inspected.includes("forbidden-detached-leaf")) throw rejection;
        },
      }),
      (error) => {
        assert.equal(error.code, "PROCESS_OUTPUT_REJECTED");
        assert.equal(error.cause, rejection);
        assert.match(error.stdout, /root-and-middle-released/);
        return true;
      },
    );

    leafPid = Number(await fs.readFile(leafPidFile, "utf8"));
    assert.equal(processIsRunning(leafPid), false, `detached leaf PID ${leafPid} survived output rejection`);
    await fs.writeFile(triggerFile, "write now", "utf8");
    await delay(500);
    await assert.rejects(fs.access(lateFile), { code: "ENOENT" });
  } finally {
    forceStopProcessTree(leafPid);
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("output completion settles only after an escaped intermediate leaf is gone", { timeout: 15_000 }, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-grandchild-complete-"));
  const leafPidFile = path.join(tempRoot, "leaf.pid");
  const lateFile = path.join(tempRoot, "late-output.txt");
  const triggerFile = path.join(tempRoot, "trigger-late-output");
  const target = detachedLeafCommand({
    mode: "inspector",
    leafPidFile,
    lateFile,
    triggerFile,
  });
  let inspected = "";
  let leafPid;

  try {
    const result = await runManagedProcess({
      ...target,
      cwd: root,
      env: { ...process.env },
      timeoutMs: 5_000,
      maxStdoutBytes: 4_096,
      maxStderrBytes: 4_096,
      inspectChunk({ stream, chunk }) {
        if (stream !== "stdout") return undefined;
        inspected += chunk.toString("utf8");
        return inspected.includes("forbidden-detached-leaf")
          ? MANAGED_PROCESS_COMPLETE
          : undefined;
      },
    });

    assert.equal(result.completionReason, "output-inspector");
    assert.match(result.stdout, /root-and-middle-released/);
    leafPid = Number(await fs.readFile(leafPidFile, "utf8"));
    assert.equal(processIsRunning(leafPid), false, `detached leaf PID ${leafPid} survived output completion`);
    await fs.writeFile(triggerFile, "write now", "utf8");
    await delay(500);
    await assert.rejects(fs.access(lateFile), { code: "ENOENT" });
  } finally {
    forceStopProcessTree(leafPid);
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("managed cleanup never terminates an unrelated sentinel process", { timeout: 15_000 }, async () => {
  const sentinel = spawn(process.execPath, ["-e", "setInterval(() => {}, 100)"], {
    cwd: root,
    env: { ...process.env },
    detached: true,
    stdio: "ignore",
  });
  sentinel.unref();

  try {
    assert.equal(processIsRunning(sentinel.pid), true);
    await assert.rejects(
      runManagedProcess({
        command: process.execPath,
        args: ["-e", "process.stdout.write('owned-ready\\n'); setInterval(() => {}, 100)"],
        cwd: root,
        env: { ...process.env },
        timeoutMs: 350,
        maxStdoutBytes: 4_096,
        maxStderrBytes: 4_096,
      }),
      (error) => {
        assert.equal(error.code, "PROCESS_TIMEOUT");
        assert.match(error.stdout, /owned-ready/);
        return true;
      },
    );
    assert.equal(processIsRunning(sentinel.pid), true, `unrelated sentinel PID ${sentinel.pid} was terminated`);
  } finally {
    forceStopProcessTree(sentinel.pid);
  }
});

test("the Windows supervisor kills its job when the runManagedProcess parent dies", {
  timeout: 20_000,
  skip: process.platform !== "win32",
}, async () => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-managed-parent-death-"));
  const leafPidFile = path.join(tempRoot, "leaf.pid");
  const lateFile = path.join(tempRoot, "late-output.txt");
  const triggerFile = path.join(tempRoot, "trigger-late-output");
  const target = detachedLeafCommand({
    mode: "hold",
    leafPidFile,
    lateFile,
    triggerFile,
  });
  const moduleUrl = new URL("../scripts/lib/intranet-managed-process.mjs", import.meta.url).href;
  const wrapperSource = [
    "const [moduleUrl, targetJson, cwd, windowsJobRunnerDirectory] = process.argv.slice(1);",
    "const { runManagedProcess } = await import(moduleUrl);",
    "const target = JSON.parse(targetJson);",
    "await runManagedProcess({",
    "  ...target, cwd, env: { ...process.env }, timeoutMs: 15000,",
    "  maxStdoutBytes: 4096, maxStderrBytes: 4096,",
    "  windowsJobRunnerDirectory,",
    "}).catch(() => {});",
  ].join("\n");
  const wrapper = spawn(process.execPath, [
    "-e", wrapperSource, moduleUrl, JSON.stringify(target), root, sharedWindowsJobRunnerDirectory,
  ], {
    cwd: root,
    env: { ...process.env },
    stdio: "ignore",
  });
  const wrapperClosed = new Promise((resolve) => wrapper.once("close", resolve));
  let leafPid;

  try {
    await waitForFile(leafPidFile, 5_000);
    leafPid = Number(await fs.readFile(leafPidFile, "utf8"));
    assert.equal(processIsRunning(leafPid), true);
    assert.equal(wrapper.kill("SIGKILL"), true);
    await wrapperClosed;
    await waitForProcessStopped(leafPid, 5_000);
    await fs.writeFile(triggerFile, "write now", "utf8");
    await delay(500);
    await assert.rejects(fs.access(lateFile), { code: "ENOENT" });
  } finally {
    forceStopProcessTree(wrapper.pid);
    forceStopProcessTree(leafPid);
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test("a reserved Windows supervisor failure is never reported as a target exit", {
  skip: process.platform !== "win32",
}, async () => {
  const missingCommand = path.join(os.tmpdir(), `intra-missing-target-${process.pid}.exe`);
  await assert.rejects(
    runManagedProcess({
      command: missingCommand,
      args: [],
      cwd: root,
      env: { ...process.env },
      timeoutMs: 5_000,
      maxStdoutBytes: 4_096,
      maxStderrBytes: 4_096,
    }),
    (error) => {
      assert.equal(error.code, "PROCESS_SPAWN_FAILED");
      assert.equal(error.exitCode, 246);
      assert.equal(error.stdout, "");
      assert.equal(error.stderr, "");
      return true;
    },
  );
});
