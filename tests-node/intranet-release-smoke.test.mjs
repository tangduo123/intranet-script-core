import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  assertReleaseSmokeCrossLayerBinding,
  compileReleaseSmokeOpenCode,
  createReleaseSmokeProcessEvidence,
  createReleaseSmokeRuntimeEnvironment,
  finalizeReleaseSmokeReceipt,
  runPublicGenerationCanary,
  runReleaseSmokeStartedScope,
  validateMcpTestRunResult,
} from "../scripts/intranet-release-smoke-cli.mjs";
import { startNeutralLoopbackSut } from "./fixtures/intranet-neutral-loopback-sut.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const smokeCli = path.join(root, "scripts", "intranet-release-smoke-cli.mjs");
const smokeOpenCode = path.join(
  root,
  "tests-node",
  "fixtures",
  "intranet-release-smoke-opencode.mjs",
);
const smokeOpenCodeShimSource = path.join(
  root,
  "tests-node",
  "fixtures",
  "intranet-release-smoke-opencode-shim.cs",
);
const localBrowserRoot = process.platform === "win32"
  ? path.join(String(process.env.LOCALAPPDATA || ""), "ms-playwright")
  : "";

test("release smoke refuses to run without a complete candidate artifact set", () => {
  const result = spawnSync(process.execPath, [smokeCli, "run"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });

  assert.equal(result.status, 2);
  assert.equal(result.stderr, "");
  assert.equal(result.stdout, [
    "INTRANET_RELEASE_SMOKE=FAIL",
    "CODE=RELEASE_SMOKE_ARGUMENT_INVALID",
    "ERROR=Missing option: --archive",
    "",
  ].join("\n"));
});

test("release smoke authenticates the candidate archive before creating output", async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-release-smoke-test-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const archivePath = path.join(temporaryRoot, "candidate.zip");
  const checksumPath = path.join(temporaryRoot, "candidate.zip.sha256");
  const receiptPath = path.join(temporaryRoot, "candidate.receipt.json");
  const outputPath = path.join(temporaryRoot, "smoke.receipt.json");
  await Promise.all([
    writeFile(archivePath, "not-a-zip", "utf8"),
    writeFile(checksumPath, `${"0".repeat(64)}  candidate.zip\n`, "utf8"),
    writeFile(receiptPath, "{}\n", "utf8"),
  ]);

  const result = spawnSync(process.execPath, [
    smokeCli,
    "run",
    "--archive", archivePath,
    "--checksum", checksumPath,
    "--receipt", receiptPath,
    "--output", outputPath,
  ], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });

  assert.equal(result.status, 1);
  assert.equal(result.stderr, "");
  assert.equal(result.stdout, [
    "INTRANET_RELEASE_SMOKE=FAIL",
    "CODE=ARCHIVE_FORMAT_INVALID",
    "ERROR=Archive structure is invalid.",
    "",
  ].join("\n"));
  await assert.rejects(() => import("node:fs/promises").then(({ stat }) => stat(outputPath)), {
    code: "ENOENT",
  });
});

test("release smoke publishes a pass receipt only after evidence cleanup succeeds", async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-release-smoke-receipt-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const outputPath = path.join(temporaryRoot, "receipt", "release-smoke.json");
  const receipt = { schemaVersion: "fixture.v1", status: "passed" };
  const cleanupError = new Error("fixture cleanup failed");
  let failedCleanupRan = false;

  await assert.rejects(
    finalizeReleaseSmokeReceipt({
      cleanup: async () => {
        failedCleanupRan = true;
        await assert.rejects(() => import("node:fs/promises").then(({ stat }) => stat(outputPath)), {
          code: "ENOENT",
        });
        throw cleanupError;
      },
      outputPath,
      receipt,
    }),
    (error) => error === cleanupError,
  );
  assert.equal(failedCleanupRan, true);
  await assert.rejects(() => import("node:fs/promises").then(({ stat }) => stat(outputPath)), {
    code: "ENOENT",
  });

  let successfulCleanupRan = false;
  await finalizeReleaseSmokeReceipt({
    cleanup: async () => {
      successfulCleanupRan = true;
      await assert.rejects(() => import("node:fs/promises").then(({ stat }) => stat(outputPath)), {
        code: "ENOENT",
      });
    },
    outputPath,
    receipt,
  });
  assert.equal(successfulCleanupRan, true);
  assert.deepEqual(JSON.parse(await readFile(outputPath, "utf8")), receipt);
});

test("release smoke isolates host state and persists only digests of child output", async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-release-smoke-env-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const environment = await createReleaseSmokeRuntimeEnvironment({
    fixtureBin: path.join(temporaryRoot, "fixture-bin"),
    hostEnv: {
      PATH: "C:\\Windows\\System32",
      PATHEXT: ".EXE;.CMD",
      SystemRoot: "C:\\Windows",
      WINDIR: "C:\\Windows",
      ComSpec: "C:\\Windows\\System32\\cmd.exe",
      SECRET_TOKEN: "must-not-cross-boundary",
      OPENCODE_AUTH_CONTENT: "must-not-cross-boundary",
      HTTPS_PROXY: "http://secret:password@proxy.invalid",
      USERPROFILE: "C:\\Users\\real-user",
      APPDATA: "C:\\Users\\real-user\\AppData\\Roaming",
    },
    privateRoot: path.join(temporaryRoot, "private"),
  });
  assert.equal(environment.SECRET_TOKEN, undefined);
  assert.equal(environment.OPENCODE_AUTH_CONTENT, undefined);
  assert.equal(environment.HTTPS_PROXY, undefined);
  assert.equal(environment.OPENCODE_MODEL, "fixture-provider/fixture-model");
  assert.equal(environment.PATH.startsWith(path.join(temporaryRoot, "fixture-bin")), true);
  for (const key of [
    "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA",
    "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME",
  ]) assert.equal(path.resolve(environment[key]).startsWith(path.join(temporaryRoot, "private")), true);

  const evidence = createReleaseSmokeProcessEvidence({
    exitCode: 1,
    signal: null,
    stdout: "INTRANET_LIFECYCLE=FAIL\nCOMMAND=start\nCODE=SAFE_FAILURE\nsecret-model-output\n",
    stderr: "secret-token-value",
  });
  const serialized = JSON.stringify(evidence);
  assert.equal(serialized.includes("secret-model-output"), false);
  assert.equal(serialized.includes("secret-token-value"), false);
  assert.deepEqual(evidence.protocol, {
    lifecycle: "FAIL",
    command: "start",
    code: "SAFE_FAILURE",
    releaseDigest: null,
  });
  assert.equal(evidence.stdout.bytes, Buffer.byteLength("INTRANET_LIFECYCLE=FAIL\nCOMMAND=start\nCODE=SAFE_FAILURE\nsecret-model-output\n"));
  assert.match(evidence.stdout.sha256, /^[a-f0-9]{64}$/u);
  assert.equal(evidence.stderr.bytes, Buffer.byteLength("secret-token-value"));
  assert.match(evidence.stderr.sha256, /^[a-f0-9]{64}$/u);
});

test("release smoke always stops with the same isolated boundary after start is attempted", async () => {
  const isolatedEnvironment = Object.freeze({ PATH: "fixture-only" });
  const calls = [];
  const startError = new Error("start protocol failed after listener launch");
  await assert.rejects(
    runReleaseSmokeStartedScope({
      environment: isolatedEnvironment,
      start: async (environment) => {
        calls.push(["start", environment]);
        throw startError;
      },
      execute: async () => assert.fail("execute must not run"),
      stop: async (environment, recovery) => {
        calls.push(["stop", environment, recovery]);
      },
    }),
    (error) => error === startError,
  );
  assert.deepEqual(calls, [
    ["start", isolatedEnvironment],
    ["stop", isolatedEnvironment, true],
  ]);
});

test("release smoke accepts only the official one-test passed semantics from test_run", () => {
  const location = "tests/generated/AUT-000001.spec.ts";
  const passed = {
    content: [{
      type: "text",
      text: "Running 1 test using 1 worker\n  ok 1 [chromium] › tests\\generated\\AUT-000001.spec.ts:6:3 › neutral\n  1 passed (1.2s)\n",
    }],
  };
  assert.deepEqual(validateMcpTestRunResult(passed, { location }), {
    outputBytes: Buffer.byteLength(passed.content[0].text),
    outputSha256: createHash("sha256").update(passed.content[0].text).digest("hex"),
    status: "passed",
  });
  assert.throws(
    () => validateMcpTestRunResult({
      content: [{ type: "text", text: "x 1 [chromium] › tests/generated/AUT-000001.spec.ts\n  1 failed\n" }],
    }, { location }),
    /did not prove one passing test/u,
  );
  assert.throws(
    () => validateMcpTestRunResult({
      content: [{ type: "text", text: "  1 passed (1s)\n" }],
    }, { location }),
    /exact generated spec/u,
  );
});

test("release smoke binds the public candidate and exact healer locations to MCP artifacts", () => {
  const http = {
    happy: {
      scriptVersionId: "SCRIPT-000001",
      specPath: "tests/generated/AUT-000001.spec.ts",
      specDigest: "1".repeat(64),
    },
    negative: {
      taskId: "AUT-000002",
      scriptVersionCount: 0,
    },
  };
  const trace = {
    generatedArtifacts: [
      { path: "tests/generated/AUT-000001.spec.ts", sha256: "1".repeat(64) },
      { path: "tests/generated/AUT-000002.spec.ts", sha256: "2".repeat(64) },
    ],
    testRuns: [
      {
        location: "tests/generated/AUT-000001.spec.ts",
        outputSha256: "3".repeat(64),
      },
      {
        location: "tests/generated/AUT-000002.spec.ts",
        outputSha256: "4".repeat(64),
      },
    ],
  };
  assert.deepEqual(assertReleaseSmokeCrossLayerBinding({ http, trace }), {
    happy: {
      scriptVersionId: "SCRIPT-000001",
      specPath: "tests/generated/AUT-000001.spec.ts",
      specDigest: "1".repeat(64),
      testRunLocation: "tests/generated/AUT-000001.spec.ts",
      testRunOutputDigest: "3".repeat(64),
    },
    negative: {
      taskId: "AUT-000002",
      generatedSpecPath: "tests/generated/AUT-000002.spec.ts",
      generatedSpecDigest: "2".repeat(64),
      testRunLocation: "tests/generated/AUT-000002.spec.ts",
      testRunOutputDigest: "4".repeat(64),
      scriptVersionCount: 0,
    },
  });
  assert.throws(
    () => assertReleaseSmokeCrossLayerBinding({
      http,
      trace: {
        ...trace,
        testRuns: [trace.testRuns[0], { ...trace.testRuns[1], location: "tests/generated/OTHER.spec.ts" }],
      },
    }),
    (error) => error?.code === "RELEASE_SMOKE_CROSS_LAYER_BINDING_INVALID",
  );
});

test("release smoke fake is an OpenCode-compatible process boundary", () => {
  const result = spawnSync(process.execPath, [smokeOpenCode, "--version"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.equal(result.stdout, "opencode 1.18.9\n");
});

test("release smoke compiles a native opencode.exe that preserves the CLI protocol", {
  skip: process.platform !== "win32",
}, async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-release-smoke-shim-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const outputPath = path.join(temporaryRoot, "opencode.exe");
  const stateRoot = path.join(temporaryRoot, "state");
  const environment = await createReleaseSmokeRuntimeEnvironment({
    fixtureBin: temporaryRoot,
    privateRoot: path.join(temporaryRoot, "private-environment"),
  });

  await compileReleaseSmokeOpenCode({
    driverPath: smokeOpenCode,
    environment,
    outputPath,
    sourcePath: smokeOpenCodeShimSource,
    stateRoot,
  });
  const result = spawnSync(outputPath, ["--version"], {
    cwd: root,
    encoding: "utf8",
    env: { ...environment, AIAUTOTEST_NODE_PATH: process.execPath },
    windowsHide: true,
  });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.equal(result.stdout, "opencode 1.18.9\n");
});

test("release smoke fake lists its parent session and settles pending and running exports", async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-release-smoke-export-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const stage = path.join(temporaryRoot, "stage");
  const stateRoot = path.join(temporaryRoot, "state");
  const configPath = path.join(stage, "opencode.json");
  await mkdir(path.join(stage, "tests", "generated"), { recursive: true });
  await writeFile(configPath, "{}\n", "utf8");
  await writeFile(
    path.join(stage, "tests", "generated", "AUT-000001.spec.ts"),
    "// release smoke export fixture\n",
    "utf8",
  );
  const title = `aiautotest-${"a".repeat(48)}`;
  const environment = {
    ...(await createReleaseSmokeRuntimeEnvironment({
      fixtureBin: path.dirname(process.execPath),
      privateRoot: path.join(temporaryRoot, "private-environment"),
    })),
    AIAUTOTEST_RELEASE_SMOKE_SKIP_MCP: "1",
    AIAUTOTEST_RELEASE_SMOKE_STATE_ROOT: stateRoot,
    OPENCODE_CONFIG: configPath,
    OPENCODE_MODEL: "fixture-provider/fixture-model",
  };
  const run = spawnSync(process.execPath, [
    smokeOpenCode,
    "--pure", "run",
    "--agent", "intranet-script-core-orchestrator",
    "--format", "json",
    "--command", "intranet-playwright-plan",
    "--model", "fixture-provider/fixture-model",
    "--title", title,
    "--dir", stage,
  ], {
    cwd: stage,
    encoding: "utf8",
    env: environment,
    input: [
      'Call planner_setup_page with seedFile "tests/seed.spec.ts".',
      'Use "tests/generated/AUT-000001.spec.ts" as the planned test file.',
      'Save only to "plans/AUT-000001.plan.md" with planner_save_plan.',
      "GOVERNED_INPUT_JSON:{}",
    ].join(" "),
    windowsHide: true,
  });
  assert.equal(run.status, 0, run.stderr);

  const listed = spawnSync(process.execPath, [
    smokeOpenCode,
    "--pure", "session", "list", "--format", "json",
  ], { cwd: stage, encoding: "utf8", env: environment, windowsHide: true });
  assert.equal(listed.status, 0, listed.stderr);
  assert.deepEqual(JSON.parse(listed.stdout), [{
    id: "ses_fixture_parent",
    title,
    updated: 2,
    created: 1,
    projectId: "release-smoke",
    directory: stage,
  }]);

  const first = spawnSync(process.execPath, [
    smokeOpenCode,
    "--pure", "export", "ses_fixture_planner",
  ], { cwd: stage, encoding: "utf8", env: environment, windowsHide: true });
  const second = spawnSync(process.execPath, [
    smokeOpenCode,
    "--pure", "export", "ses_fixture_planner",
  ], { cwd: stage, encoding: "utf8", env: environment, windowsHide: true });
  assert.equal(first.status, 0, first.stderr);
  assert.equal(second.status, 0, second.stderr);
  const firstExport = JSON.parse(first.stdout);
  const secondExport = JSON.parse(second.stdout);
  assert.equal(firstExport.messages[0].parts[0].state.status, "pending");
  assert.equal(secondExport.messages[0].parts[0].state.status, "completed");
  assert.deepEqual(
    secondExport.messages[0].parts.map(({ tool }) => tool),
    [
      "playwright-test_planner_setup_page",
      "playwright-test_browser_navigate",
      "playwright-test_browser_snapshot",
      "playwright-test_planner_save_plan",
    ],
  );

  const generatorRun = spawnSync(process.execPath, [
    smokeOpenCode,
    "--pure", "run",
    "--agent", "intranet-script-core-orchestrator",
    "--format", "json",
    "--command", "intranet-playwright-generate",
    "--model", "fixture-provider/fixture-model",
    "--session", "ses_fixture_parent",
    "--dir", stage,
  ], {
    cwd: stage,
    encoding: "utf8",
    env: environment,
    input: [
      'Use seedFile "tests/seed.spec.ts".',
      'Use the official search/read tools to read "plans/AUT-000001.plan.md".',
      'Write only "tests/generated/AUT-000001.spec.ts".',
      'Import loadTestRecords and call loadTestRecords("DATA-000001").',
      "GOVERNED_INPUT_JSON:{}",
    ].join(" "),
    windowsHide: true,
  });
  assert.equal(generatorRun.status, 0, generatorRun.stderr);
  const generatorFirst = spawnSync(process.execPath, [
    smokeOpenCode,
    "--pure", "export", "ses_fixture_generator",
  ], { cwd: stage, encoding: "utf8", env: environment, windowsHide: true });
  const generatorSecond = spawnSync(process.execPath, [
    smokeOpenCode,
    "--pure", "export", "ses_fixture_generator",
  ], { cwd: stage, encoding: "utf8", env: environment, windowsHide: true });
  assert.equal(generatorFirst.status, 0, generatorFirst.stderr);
  assert.equal(generatorSecond.status, 0, generatorSecond.stderr);
  assert.equal(JSON.parse(generatorFirst.stdout).messages[0].parts[0].state.status, "running");
  assert.equal(JSON.parse(generatorSecond.stdout).messages[0].parts[0].state.status, "completed");
});

test("release smoke fake exports a structurally valid terminal role error", async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-release-smoke-error-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const stage = path.join(temporaryRoot, "stage");
  const stateRoot = path.join(temporaryRoot, "state");
  const configPath = path.join(stage, "opencode.json");
  await mkdir(path.join(stage, "tests", "generated"), { recursive: true });
  await Promise.all([
    writeFile(configPath, "{}\n", "utf8"),
    writeFile(
      path.join(stage, "tests", "generated", "AUT-000001.spec.ts"),
      "// release smoke error export fixture\n",
      "utf8",
    ),
  ]);
  const environment = {
    ...(await createReleaseSmokeRuntimeEnvironment({
      fixtureBin: path.dirname(process.execPath),
      privateRoot: path.join(temporaryRoot, "private-environment"),
    })),
    AIAUTOTEST_RELEASE_SMOKE_SKIP_MCP: "1",
    AIAUTOTEST_RELEASE_SMOKE_STATE_ROOT: stateRoot,
    OPENCODE_CONFIG: configPath,
    OPENCODE_MODEL: "fixture-provider/fixture-model",
  };
  const run = spawnSync(process.execPath, [
    smokeOpenCode,
    "--pure", "run",
    "--agent", "intranet-script-core-orchestrator",
    "--format", "json",
    "--command", "intranet-playwright-plan",
    "--model", "fixture-provider/fixture-model",
    "--title", `aiautotest-${"c".repeat(48)}`,
    "--dir", stage,
  ], {
    cwd: stage,
    encoding: "utf8",
    env: environment,
    input: [
      "RELEASE_SMOKE_EXPORT_ERROR",
      'Call planner_setup_page with seedFile "tests/seed.spec.ts".',
      'Use "tests/generated/AUT-000001.spec.ts" as the planned test file.',
      'Save only to "plans/AUT-000001.plan.md" with planner_save_plan.',
      "GOVERNED_INPUT_JSON:{}",
    ].join(" "),
    windowsHide: true,
  });
  assert.equal(run.status, 0, run.stderr);
  const exported = spawnSync(process.execPath, [
    smokeOpenCode,
    "--pure", "export", "ses_fixture_planner",
  ], { cwd: stage, encoding: "utf8", env: environment, windowsHide: true });
  assert.equal(exported.status, 0, exported.stderr);
  assert.deepEqual(JSON.parse(exported.stdout).messages[0].parts[0].state, {
    status: "error",
    input: { project: "chromium", seedFile: "tests/seed.spec.ts" },
    error: "release smoke deterministic role failure",
    time: { start: 1, end: 2 },
  });
});

test("release smoke fake drives the real Playwright MCP launcher and headless browser", {
  skip: !localBrowserRoot || !existsSync(path.join(localBrowserRoot, "chromium_headless_shell-1228")),
  timeout: 60_000,
}, async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-release-smoke-mcp-"));
  const sut = await startNeutralLoopbackSut();
  t.after(async () => {
    await sut.close();
    await removeEventually(temporaryRoot);
  });
  const stage = path.join(temporaryRoot, "stage");
  const stateRoot = path.join(temporaryRoot, "state");
  const outputRoot = path.join(stage, ".playwright-mcp-output");
  const installedReleaseRoot = path.join(temporaryRoot, "installed-release");
  const installedNodePath = path.join(installedReleaseRoot, "runtime", "node", "node.exe");
  const launcherPath = path.join(
    installedReleaseRoot,
    "config",
    "intranet-opencode",
    "bin",
    "playwright-mcp-launcher.mjs",
  );
  const installedNodeModules = path.join(installedReleaseRoot, "node_modules");
  const installedBrowserRoot = path.join(installedReleaseRoot, "runtime", "playwright-browsers");
  const playwrightCliPath = path.join(installedNodeModules, "@playwright", "test", "cli.js");
  const seedPath = path.join(stage, "tests", "seed.spec.ts");
  const configPath = path.join(stage, "opencode.json");
  await Promise.all([
    mkdir(path.dirname(seedPath), { recursive: true }),
    mkdir(outputRoot, { recursive: true }),
    mkdir(path.join(stage, "src", "data"), { recursive: true }),
    mkdir(path.join(stage, "test-data"), { recursive: true }),
    mkdir(path.dirname(installedNodePath), { recursive: true }),
    mkdir(path.dirname(launcherPath), { recursive: true }),
  ]);
  await Promise.all([
    copyFile(process.execPath, installedNodePath),
    copyFile(
      path.join(root, "config", "intranet-opencode", "bin", "playwright-mcp-launcher.mjs"),
      launcherPath,
    ),
    cp(path.join(root, "node_modules"), installedNodeModules, { recursive: true }),
    symlink(localBrowserRoot, installedBrowserRoot, "junction"),
  ]);
  await Promise.all([
    writeFile(seedPath, [
      'import { test } from "@playwright/test";',
      'test("seed", async ({ page }) => { void page; });',
      "",
    ].join("\n"), "utf8"),
    writeFile(path.join(stage, "playwright.config.ts"), [
      'import { defineConfig } from "@playwright/test";',
      "export default defineConfig({",
      '  testDir: "./tests",',
      `  use: { baseURL: ${JSON.stringify(sut.url)}, headless: true },`,
      '  projects: [{ name: "chromium", use: { browserName: "chromium" } }],',
      "});",
      "",
    ].join("\n"), "utf8"),
    writeFile(configPath, `${JSON.stringify({
      mcp: {
        "playwright-test": {
          command: [
            installedNodePath,
            launcherPath,
            installedNodePath,
            playwrightCliPath,
            "run-test-mcp-server",
          ],
        },
      },
    })}\n`, "utf8"),
    writeFile(
      path.join(stage, "src", "data", "testData.ts"),
      await readFile(path.join(root, "src", "data", "testData.ts")),
    ),
    writeFile(
      path.join(stage, "test-data", "DATA-000001.json"),
      `${JSON.stringify({
        records: [{ name: "primary", enabled: true, data: { value: "release-smoke" } }],
      }, null, 2)}\n`,
      "utf8",
    ),
  ]);
  const playwrightDigest = createHash("sha256")
    .update(await readFile(playwrightCliPath))
    .digest("hex");
  const environment = {
    ...(await createReleaseSmokeRuntimeEnvironment({
      fixtureBin: path.dirname(installedNodePath),
      privateRoot: path.join(temporaryRoot, "private-environment"),
    })),
    AIAUTOTEST_MCP_COMMAND_SHA256: playwrightDigest,
    AIAUTOTEST_MCP_LAUNCHER_PATH: launcherPath,
    AIAUTOTEST_MCP_OUTPUT_DIR: outputRoot,
    AIAUTOTEST_NODE_PATH: installedNodePath,
    AIAUTOTEST_PLAYWRIGHT_CLI_PATH: playwrightCliPath,
    AIAUTOTEST_RELEASE_SMOKE_STATE_ROOT: stateRoot,
    AIAUTOTEST_TARGET_BASE_URL: sut.url,
    NODE_PATH: installedNodeModules,
    OPENCODE_CONFIG: configPath,
    OPENCODE_MODEL: "fixture-provider/fixture-model",
    PLAYWRIGHT_BROWSERS_PATH: installedBrowserRoot,
  };
  const result = await runChild(installedNodePath, [
    smokeOpenCode,
    "--pure", "run",
    "--agent", "intranet-script-core-orchestrator",
    "--format", "json",
    "--command", "intranet-playwright-plan",
    "--model", "fixture-provider/fixture-model",
    "--title", `aiautotest-${"b".repeat(48)}`,
    "--dir", stage,
  ], {
    cwd: stage,
    env: environment,
    input: [
      'Call planner_setup_page with seedFile "tests/seed.spec.ts".',
      'Use "tests/generated/AUT-000001.spec.ts" as the planned test file.',
      'Save only to "plans/AUT-000001.plan.md" with planner_save_plan.',
      "GOVERNED_INPUT_JSON:{}",
    ].join(" "),
    timeout: 25_000,
  });
  const traceSource = await readFile(path.join(stateRoot, "trace.jsonl"), "utf8").catch(() => "");
  assert.equal(result.status, 0, [
    result.stderr,
    result.error?.message,
    traceSource,
  ].filter(Boolean).join("\n"));
  const generator = await runChild(installedNodePath, [
    smokeOpenCode,
    "--pure", "run",
    "--agent", "intranet-script-core-orchestrator",
    "--format", "json",
    "--command", "intranet-playwright-generate",
    "--model", "fixture-provider/fixture-model",
    "--session", "ses_fixture_parent",
    "--dir", stage,
  ], {
    cwd: stage,
    env: environment,
    input: [
      'Use seedFile "tests/seed.spec.ts".',
      'Use the official search/read tools to read "plans/AUT-000001.plan.md".',
      'Write only "tests/generated/AUT-000001.spec.ts".',
      'Import loadTestRecords and call loadTestRecords("DATA-000001").',
      "GOVERNED_INPUT_JSON:{}",
    ].join(" "),
    timeout: 30_000,
  });
  assert.equal(generator.status, 0, generator.stderr || generator.error?.message);
  const healer = await runChild(installedNodePath, [
    smokeOpenCode,
    "--pure", "run",
    "--agent", "intranet-script-core-orchestrator",
    "--format", "json",
    "--command", "intranet-playwright-heal",
    "--model", "fixture-provider/fixture-model",
    "--session", "ses_fixture_parent",
    "--dir", stage,
  ], {
    cwd: stage,
    env: environment,
    input: [
      'Operate only on "tests/generated/AUT-000001.spec.ts".',
      'Call test_run with locations ["tests/generated/AUT-000001.spec.ts"] and projects ["chromium"].',
    ].join(" "),
    timeout: 30_000,
  });
  assert.equal(healer.status, 0, healer.stderr || healer.error?.message);
  const finalTraceSource = await readFile(path.join(stateRoot, "trace.jsonl"), "utf8");
  const trace = finalTraceSource
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.deepEqual(
    trace.filter(({ event }) => event === "mcp-tool").map(({ tool }) => tool),
    [
      "planner_setup_page",
      "browser_navigate",
      "browser_snapshot",
      "planner_save_plan",
      "generator_setup_page",
      "browser_navigate",
      "browser_snapshot",
      "generator_read_log",
      "generator_write_test",
      "test_run",
    ],
  );
  assert.deepEqual(
    trace.filter(({ event }) => event === "mcp-connected").map(({
      phase,
      headless,
      installedReleaseRoot: observedReleaseRoot,
    }) => ({ phase, headless, installedReleaseRoot: observedReleaseRoot })),
    [
      { phase: "planner", headless: true, installedReleaseRoot },
      { phase: "generator", headless: true, installedReleaseRoot },
      { phase: "healer", headless: true, installedReleaseRoot },
    ],
  );
  const generatedArtifact = trace.filter(({ event }) => event === "mcp-artifact");
  const generatedSpecPath = path.join(stage, "tests", "generated", "AUT-000001.spec.ts");
  assert.deepEqual(generatedArtifact, [{
    schemaVersion: "intranet-release-smoke-trace.v1",
    event: "mcp-artifact",
    phase: "generator",
    artifact: "generated-spec",
    path: "tests/generated/AUT-000001.spec.ts",
    bytes: Buffer.byteLength(await readFile(generatedSpecPath)),
    sha256: createHash("sha256").update(await readFile(generatedSpecPath)).digest("hex"),
  }]);
  assert.deepEqual(trace.filter(({ event }) => event === "mcp-test-run").map((event) => ({
    location: event.location,
    project: event.project,
    status: event.status,
  })), [{
    location: "tests/generated/AUT-000001.spec.ts",
    project: "chromium",
    status: "passed",
  }]);

  await writeFile(generatedSpecPath, [
    'import { test, expect } from "@playwright/test";',
    'test("deliberate canary failure", async () => { expect(1).toBe(2); });',
    "",
  ].join("\n"), "utf8");
  const failedHealer = await runChild(installedNodePath, [
    smokeOpenCode,
    "--pure", "run",
    "--agent", "intranet-script-core-orchestrator",
    "--format", "json",
    "--command", "intranet-playwright-heal",
    "--model", "fixture-provider/fixture-model",
    "--session", "ses_fixture_parent",
    "--dir", stage,
  ], {
    cwd: stage,
    env: environment,
    input: [
      'Operate only on "tests/generated/AUT-000001.spec.ts".',
      'Call test_run with locations ["tests/generated/AUT-000001.spec.ts"] and projects ["chromium"].',
    ].join(" "),
    timeout: 30_000,
  });
  assert.equal(failedHealer.status, 70, failedHealer.stderr || failedHealer.error?.message);
  const failureTrace = (await readFile(path.join(stateRoot, "trace.jsonl"), "utf8"))
    .trim().split("\n").map((line) => JSON.parse(line));
  assert.equal(
    failureTrace.filter(({ event, tool }) => event === "mcp-tool" && tool === "test_run").length,
    1,
  );
  assert.equal(failureTrace.at(-1).event, "mcp-failed");
});

test("release smoke uses only the public HTTP generation journey and rejects the error candidate", async (t) => {
  const requests = [];
  const exchanges = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    const body = await readRequestJson(request);
    requests.push({
      body,
      idempotencyKey: request.headers["idempotency-key"] || null,
      method: request.method,
      pathname: url.pathname,
      project: request.headers["x-aiautotest-project"],
      actor: request.headers["x-aiautotest-actor"],
    });
    const index = requests.length;
    if (index === 1) return sendFixtureJson(response, 200, { targetConfiguration: { baseUrl: body.baseUrl } });
    if (index === 2) return sendFixtureJson(response, 200, { ready: true });
    const negative = index >= 8;
    const id = negative ? "AUT-000002" : "AUT-000001";
    if (request.method === "POST" && url.pathname === "/api/intranet/tasks") {
      return sendFixtureJson(response, 201, {
        task: { id, version: 1, digest: negative ? "2".repeat(64) : "1".repeat(64) },
      });
    }
    if (request.method === "POST" && url.pathname === "/api/intranet/datasets") {
      return sendFixtureJson(response, 201, {
        dataset: {
          id: negative ? "DATA-000002" : "DATA-000001",
          version: 1,
          digest: negative ? "4".repeat(64) : "3".repeat(64),
        },
      });
    }
    if (request.method === "POST" && url.pathname.endsWith("/bind-dataset")) {
      return sendFixtureJson(response, 200, {
        task: { id, version: 2, digest: negative ? "6".repeat(64) : "5".repeat(64) },
      });
    }
    if (request.method === "GET" && url.pathname.endsWith("/preflight")) {
      return sendFixtureJson(response, 200, {
        generationReady: true,
        generation: {
          profiles: [{ id: "PROFILE-SIMPLE-000001", version: 1, digest: "7".repeat(64) }],
        },
      });
    }
    if (request.method === "POST" && url.pathname.endsWith("/generate") && !negative) {
      return sendFixtureJson(response, 201, {
        scriptVersion: {
          id: "SCRIPT-000001",
          status: "candidate",
          digest: "8".repeat(64),
          spec: { path: "tests/generated/AUT-000001.spec.ts", content: "// fixture\n" },
        },
      });
    }
    if (request.method === "POST" && url.pathname.endsWith("/generate") && negative) {
      return sendFixtureJson(response, 502, {
        ok: false,
        code: "GENERATION_OPENCODE_ROLE_TOOL_FAILED",
        details: { role: "planner", diagnostics: { phase: "agent-flow" } },
      });
    }
    if (request.method === "GET" && url.pathname.endsWith("/script-versions")) {
      return sendFixtureJson(response, 200, { scriptVersions: [] });
    }
    return sendFixtureJson(response, 500, { code: "FIXTURE_ROUTE_UNEXPECTED" });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();

  const result = await runPublicGenerationCanary({
    controlBaseUrl: `http://127.0.0.1:${address.port}`,
    onExchange(exchange) {
      exchanges.push(exchange);
    },
    targetBaseUrl: "http://127.0.0.1:4173/",
  });

  assert.deepEqual(result, {
    targetStatus: 200,
    preflightStatus: 200,
    happy: {
      taskId: "AUT-000001",
      generateStatus: 201,
      scriptVersionId: "SCRIPT-000001",
      scriptVersionDigest: "8".repeat(64),
      specPath: "tests/generated/AUT-000001.spec.ts",
      specDigest: createHash("sha256").update("// fixture\n").digest("hex"),
    },
    negative: {
      taskId: "AUT-000002",
      generateStatus: 502,
      errorCode: "GENERATION_OPENCODE_ROLE_TOOL_FAILED",
      scriptVersionCount: 0,
    },
  });
  assert.deepEqual(requests.map(({ method, pathname }) => `${method} ${pathname}`), [
    "POST /api/intranet/generation/target",
    "POST /api/intranet/generation/preflight",
    "POST /api/intranet/tasks",
    "POST /api/intranet/datasets",
    "POST /api/intranet/tasks/AUT-000001/bind-dataset",
    "GET /api/intranet/tasks/AUT-000001/preflight",
    "POST /api/intranet/tasks/AUT-000001/generate",
    "POST /api/intranet/tasks",
    "POST /api/intranet/datasets",
    "POST /api/intranet/tasks/AUT-000002/bind-dataset",
    "GET /api/intranet/tasks/AUT-000002/preflight",
    "POST /api/intranet/tasks/AUT-000002/generate",
    "GET /api/intranet/tasks/AUT-000002/script-versions",
  ]);
  assert.equal(requests.every(({ project }) => project === "project-local"), true);
  assert.equal(requests.every(({ actor }) => actor === "local-operator"), true);
  assert.equal(
    new Set(requests.filter(({ method }) => method === "POST").map(({ idempotencyKey }) => idempotencyKey)).size,
    requests.filter(({ method }) => method === "POST").length,
  );
  assert.deepEqual(exchanges, [
    ["POST", "/api/intranet/generation/target", 200, null],
    ["POST", "/api/intranet/generation/preflight", 200, null],
    ["POST", "/api/intranet/tasks", 201, null],
    ["POST", "/api/intranet/datasets", 201, null],
    ["POST", "/api/intranet/tasks/AUT-000001/bind-dataset", 200, null],
    ["GET", "/api/intranet/tasks/AUT-000001/preflight", 200, null],
    ["POST", "/api/intranet/tasks/AUT-000001/generate", 201, null],
    ["POST", "/api/intranet/tasks", 201, null],
    ["POST", "/api/intranet/datasets", 201, null],
    ["POST", "/api/intranet/tasks/AUT-000002/bind-dataset", 200, null],
    ["GET", "/api/intranet/tasks/AUT-000002/preflight", 200, null],
    ["POST", "/api/intranet/tasks/AUT-000002/generate", 502, "GENERATION_OPENCODE_ROLE_TOOL_FAILED"],
    ["GET", "/api/intranet/tasks/AUT-000002/script-versions", 200, null],
  ].map(([method, pathname, status, responseCode]) => ({
    method,
    pathname,
    responseCode,
    status,
  })));
});

function runChild(command, args, { cwd, env, input = "", timeout = 10_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    const stdout = [];
    const stderr = [];
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, timeout);
    timer.unref();
    child.stdout.on("data", (chunk) => stdout.push(chunk));
    child.stderr.on("data", (chunk) => stderr.push(chunk));
    child.once("error", reject);
    child.once("close", (status) => {
      clearTimeout(timer);
      resolve({
        error: timedOut ? new Error(`child process timed out after ${timeout}ms`) : null,
        status,
        stderr: Buffer.concat(stderr).toString("utf8"),
        stdout: Buffer.concat(stdout).toString("utf8"),
      });
    });
    child.stdin.end(input);
  });
}

async function removeEventually(target) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      await rm(target, { recursive: true, force: true });
      return;
    } catch (error) {
      if (!new Set(["EBUSY", "EPERM", "ENOTEMPTY"]).has(error?.code) || attempt === 19) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

async function readRequestJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  if (chunks.length === 0) return null;
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function sendFixtureJson(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}
