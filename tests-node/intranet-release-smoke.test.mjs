import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, cp, link, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  assertReleaseSmokeCrossLayerBinding,
  assertReleaseSmokeTraceHasNoMcpFailures,
  compileReleaseSmokeOpenCode,
  createReleaseSmokeProcessEvidence,
  createReleaseSmokeRuntimeEnvironment,
  finalizeReleaseSmokeReceipt,
  runPublicGenerationCanary,
  runReleaseSmokeStartedScope,
  validateMcpTestRunResult,
  verifyReleaseSmokeStagedMcpBinding,
  verifyReleaseSmokeScenarioTrace,
  verifyReleaseSmokeTraceStageBindings,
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
    recovery: {
      scriptVersionId: "SCRIPT-000002",
      specPath: "tests/generated/AUT-000002.spec.ts",
      specDigest: "2".repeat(64),
    },
    negative: {
      taskId: "AUT-000003",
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
    recovery: {
      scriptVersionId: "SCRIPT-000002",
      specPath: "tests/generated/AUT-000002.spec.ts",
      specDigest: "2".repeat(64),
      testRunLocation: "tests/generated/AUT-000002.spec.ts",
      testRunOutputDigest: "4".repeat(64),
    },
    negative: {
      taskId: "AUT-000003",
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

test("release smoke verifies one private staged launcher against the installed release identity", async (t) => {
  const fixture = await createStagedMcpBindingFixture(t);
  const binding = await verifyReleaseSmokeStagedMcpBinding({
    environment: fixture.environment,
    processPath: fixture.installedNodePath,
    stageDirectory: fixture.stage,
  });

  assert.equal(binding.launcherPath, fixture.stagedLauncherPath);
  assert.equal(binding.installedLauncherPath, fixture.installedLauncherPath);
  assert.equal(binding.configPath, fixture.configPath);
  assert.equal(binding.mcpOutputPath, fixture.outputRoot);
  assert.equal(binding.launcherBytes, fixture.launcherBytes.length);
  assert.equal(binding.installedLauncherBytes, fixture.launcherBytes.length);
  assert.equal(binding.launcherSha256, fixture.launcherDigest);
  assert.equal(binding.installedLauncherSha256, fixture.launcherDigest);
  assert.equal(binding.supportedLauncherSha256, fixture.launcherDigest);
  assert.equal(
    binding.installedJobRunnerSourceSha256,
    createHash("sha256").update(fixture.jobRunnerSourceBytes).digest("hex"),
  );
  assert.equal(
    binding.installedJobRunnerCarrierSha256,
    createHash("sha256").update(fixture.jobRunnerCarrierBytes).digest("hex"),
  );
  assert.equal(binding.installedJobRunnerManifestSha256, fixture.jobRunnerManifestDigest);
  assert.equal(
    binding.jobRunnerExecutableSha256,
    createHash("sha256").update(fixture.jobRunnerExecutableBytes).digest("hex"),
  );
  assert.equal(binding.jobRunnerManifestSha256, binding.installedJobRunnerManifestSha256);
  assert.equal(binding.installedJobRunnerSourcePath, fixture.installedJobRunnerSourcePath);
  assert.equal(binding.installedJobRunnerCarrierPath, fixture.installedJobRunnerCarrierPath);
  assert.equal(binding.installedJobRunnerManifestPath, fixture.installedJobRunnerManifestPath);
  assert.equal(binding.jobRunnerExecutablePath, fixture.stagedJobRunnerExecutablePath);
  assert.equal(binding.jobRunnerManifestPath, fixture.stagedJobRunnerManifestPath);
  assert.equal(binding.jobRunnerPrivateDirectory, fixture.jobRunnerPrivateDirectory);
  assert.equal(
    binding.jobRunnerPrivateExecutableSha256,
    binding.jobRunnerExecutableSha256,
  );
  assert.equal(
    binding.jobRunnerPrivateManifestSha256,
    binding.jobRunnerManifestSha256,
  );
  assert.equal(binding.ownerValid, true);
  assert.equal(binding.ownerPid, process.pid);
  assert.match(binding.ownerDigest, /^[a-f0-9]{64}$/u);
  assert.deepEqual(binding.command, [
    fixture.installedNodePath,
    fixture.stagedLauncherPath,
    fixture.installedNodePath,
    fixture.playwrightCliPath,
    "run-test-mcp-server",
  ]);
  const serialized = JSON.stringify(binding);
  assert.equal(serialized.includes(fixture.owner.ownerToken), false);
  assert.equal(serialized.includes("ownerToken"), false);
});

test("release smoke enforces carrier-only installation and raw-only private staging", async (t) => {
  await t.test("installed raw PE is forbidden", async (subtest) => {
    const fixture = await createStagedMcpBindingFixture(subtest);
    await writeFile(
      path.join(
        fixture.installedReleaseRoot,
        "config",
        "intranet-opencode",
        "bin",
        "intranet-windows-job-runner.exe",
      ),
      fixture.jobRunnerExecutableBytes,
    );
    await assert.rejects(
      verifyStagedMcpFixture(fixture),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });

  await t.test("staged carrier is forbidden", async (subtest) => {
    const fixture = await createStagedMcpBindingFixture(subtest);
    await writeFile(
      path.join(
        fixture.stage,
        "config",
        "intranet-opencode",
        "bin",
        "intranet-windows-job-runner.exe.hex",
      ),
      fixture.jobRunnerCarrierBytes,
    );
    await assert.rejects(
      verifyStagedMcpFixture(fixture),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });
});

test("release smoke strictly decodes the installed Windows Job Runner carrier", async (t) => {
  for (const [name, mutate] of [
    ["UTF-8 BOM", (bytes) => Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes])],
    ["uppercase", (bytes) => Buffer.from(bytes.toString("utf8").toUpperCase(), "utf8")],
    ["missing LF", (bytes) => bytes.subarray(0, -1)],
    ["CRLF", (bytes) => Buffer.concat([bytes.subarray(0, -1), Buffer.from("\r\n")])],
    ["non-hex", (bytes) => Buffer.concat([Buffer.from("g"), bytes.subarray(1)])],
    ["odd hex body", (bytes) => Buffer.concat([bytes.subarray(0, -2), Buffer.from("\n")])],
    ["ASCII whitespace", (bytes) => Buffer.concat([Buffer.from(" "), bytes])],
  ]) {
    await t.test(name, async (subtest) => {
      const fixture = await createStagedMcpBindingFixture(subtest);
      await rebindStagedMcpCarrier(fixture, mutate(fixture.jobRunnerCarrierBytes));
      await assert.rejects(
        verifyStagedMcpFixture(fixture),
        (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
      );
    });
  }
});

test("release smoke requires exactly one launcher Windows Job Runner manifest pin", async (t) => {
  for (const [name, extraLine] of [
    ["duplicate declaration", (digest) => `const WINDOWS_JOB_MANIFEST_SHA256 = "${digest}";`],
    ["commented duplicate", (digest) => `// const WINDOWS_JOB_MANIFEST_SHA256 = "${digest}";`],
  ]) {
    await t.test(name, async (subtest) => {
      const fixture = await createStagedMcpBindingFixture(subtest);
      const launcherBytes = Buffer.from(
        `${fixture.launcherBytes.toString("utf8")}\n${extraLine(fixture.jobRunnerManifestDigest)}\n`,
        "utf8",
      );
      await rebindStagedMcpLauncher(fixture, launcherBytes);
      await assert.rejects(
        verifyStagedMcpFixture(fixture),
        (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
      );
    });
  }
});

test("release smoke accepts production slash-normalized Windows MCP paths", {
  skip: process.platform !== "win32",
}, async (t) => {
  const fixture = await createStagedMcpBindingFixture(t);
  const slash = (value) => value.replaceAll("\\", "/");
  await writeFile(fixture.configPath, `${JSON.stringify({
    mcp: {
      "playwright-test": {
        command: [
          slash(fixture.installedNodePath),
          slash(fixture.stagedLauncherPath),
          slash(fixture.installedNodePath),
          slash(fixture.playwrightCliPath),
          "run-test-mcp-server",
        ],
      },
    },
  })}\n`, "utf8");
  const result = await verifyReleaseSmokeStagedMcpBinding({
    environment: {
      ...fixture.environment,
      AIAUTOTEST_MCP_LAUNCHER_PATH: slash(fixture.stagedLauncherPath),
      AIAUTOTEST_MCP_OUTPUT_DIR: slash(fixture.outputRoot),
      AIAUTOTEST_NODE_PATH: slash(fixture.installedNodePath),
      AIAUTOTEST_PLAYWRIGHT_CLI_PATH: slash(fixture.playwrightCliPath),
      NODE_PATH: slash(fixture.nodeModulesRoot),
      OPENCODE_CONFIG: slash(fixture.configPath),
      PLAYWRIGHT_BROWSERS_PATH: slash(fixture.browserPath),
      TEMP: slash(path.join(fixture.stage, ".aiautotest-runtime", "temp")),
    },
    processPath: fixture.installedNodePath,
    stageDirectory: fixture.stage,
  });
  assert.deepEqual(result.command, [
    fixture.installedNodePath,
    fixture.stagedLauncherPath,
    fixture.installedNodePath,
    fixture.playwrightCliPath,
    "run-test-mcp-server",
  ]);
});

test("release smoke rejects launcher paths that impersonate or escape the active generation stage", async (t) => {
  const fixture = await createStagedMcpBindingFixture(t);
  const checkoutLauncherPath = path.join(
    root,
    "config",
    "intranet-opencode",
    "bin",
    "playwright-mcp-launcher.mjs",
  );
  const otherStage = path.join(path.dirname(fixture.stage), "generation-other123");
  const otherLauncherPath = path.join(
    otherStage,
    "config",
    "intranet-opencode",
    "bin",
    "playwright-mcp-launcher.mjs",
  );
  await mkdir(path.dirname(otherLauncherPath), { recursive: true });
  await copyFile(fixture.installedLauncherPath, otherLauncherPath);

  for (const launcherPath of [
    fixture.installedLauncherPath,
    checkoutLauncherPath,
    otherLauncherPath,
  ]) {
    await assert.rejects(
      verifyReleaseSmokeStagedMcpBinding({
        environment: {
          ...fixture.environment,
          AIAUTOTEST_MCP_LAUNCHER_PATH: launcherPath,
        },
        processPath: fixture.installedNodePath,
        stageDirectory: fixture.stage,
      }),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  }
});

test("release smoke rejects a generation-shaped stage outside its private staging root", async (t) => {
  const fixture = await createStagedMcpBindingFixture(t);
  const escapedStage = path.join(
    path.dirname(fixture.installedReleaseRoot),
    "checkout",
    "generation-checkout123",
  );
  await cp(fixture.stage, escapedStage, { recursive: true });
  const escapedLauncherPath = path.join(
    escapedStage,
    "config",
    "intranet-opencode",
    "bin",
    "playwright-mcp-launcher.mjs",
  );
  const escapedOutputRoot = path.join(escapedStage, ".playwright-mcp");
  const escapedConfigPath = path.join(escapedStage, "opencode.json");
  await writeFile(escapedConfigPath, `${JSON.stringify({
    mcp: {
      "playwright-test": {
        command: [
          fixture.installedNodePath,
          escapedLauncherPath,
          fixture.installedNodePath,
          fixture.playwrightCliPath,
          "run-test-mcp-server",
        ],
      },
    },
  })}\n`, "utf8");
  await assert.rejects(
    verifyReleaseSmokeStagedMcpBinding({
      environment: {
        ...fixture.environment,
        AIAUTOTEST_MCP_LAUNCHER_PATH: escapedLauncherPath,
        AIAUTOTEST_MCP_OUTPUT_DIR: escapedOutputRoot,
        OPENCODE_CONFIG: escapedConfigPath,
      },
      processPath: fixture.installedNodePath,
      stageDirectory: escapedStage,
    }),
    (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
  );
});

test("release smoke rejects reparse-point staging roots and generation stages", {
  skip: process.platform !== "win32",
}, async (t) => {
  await t.test("staging root junction", async (t) => {
    const fixture = await createStagedMcpBindingFixture(t);
    const actualStagingRoot = path.dirname(fixture.stage);
    const junctionRoot = path.join(path.dirname(actualStagingRoot), "staging-root-junction");
    await symlink(actualStagingRoot, junctionRoot, "junction");
    const junctionStage = path.join(junctionRoot, path.basename(fixture.stage));
    const junctionLauncherPath = path.join(
      junctionStage,
      "config",
      "intranet-opencode",
      "bin",
      "playwright-mcp-launcher.mjs",
    );
    const junctionOutputRoot = path.join(junctionStage, ".playwright-mcp");
    const junctionConfigPath = path.join(junctionStage, "opencode.json");
    await writeFile(junctionConfigPath, `${JSON.stringify({
      mcp: {
        "playwright-test": {
          command: [
            fixture.installedNodePath,
            junctionLauncherPath,
            fixture.installedNodePath,
            fixture.playwrightCliPath,
            "run-test-mcp-server",
          ],
        },
      },
    })}\n`, "utf8");
    await assert.rejects(
      verifyReleaseSmokeStagedMcpBinding({
        environment: {
          ...fixture.environment,
          AIAUTOTEST_MCP_LAUNCHER_PATH: junctionLauncherPath,
          AIAUTOTEST_MCP_OUTPUT_DIR: junctionOutputRoot,
          AIAUTOTEST_RELEASE_SMOKE_STAGING_ROOT: junctionRoot,
          OPENCODE_CONFIG: junctionConfigPath,
        },
        processPath: fixture.installedNodePath,
        stageDirectory: junctionStage,
      }),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });

  await t.test("generation stage junction", async (t) => {
    const fixture = await createStagedMcpBindingFixture(t);
    const stagingRoot = path.dirname(fixture.stage);
    const junctionStage = path.join(stagingRoot, "generation-junction123");
    await symlink(fixture.stage, junctionStage, "junction");
    const junctionLauncherPath = path.join(
      junctionStage,
      "config",
      "intranet-opencode",
      "bin",
      "playwright-mcp-launcher.mjs",
    );
    const junctionOutputRoot = path.join(junctionStage, ".playwright-mcp");
    const junctionConfigPath = path.join(junctionStage, "opencode.json");
    await writeFile(junctionConfigPath, `${JSON.stringify({
      mcp: {
        "playwright-test": {
          command: [
            fixture.installedNodePath,
            junctionLauncherPath,
            fixture.installedNodePath,
            fixture.playwrightCliPath,
            "run-test-mcp-server",
          ],
        },
      },
    })}\n`, "utf8");
    await assert.rejects(
      verifyReleaseSmokeStagedMcpBinding({
        environment: {
          ...fixture.environment,
          AIAUTOTEST_MCP_LAUNCHER_PATH: junctionLauncherPath,
          AIAUTOTEST_MCP_OUTPUT_DIR: junctionOutputRoot,
          OPENCODE_CONFIG: junctionConfigPath,
        },
        processPath: fixture.installedNodePath,
        stageDirectory: junctionStage,
      }),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });
});

test("release smoke trace rejects checkout and other-root generation paths", async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-release-smoke-trace-stage-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const stagingRoot = path.join(temporaryRoot, "private", "temp", "aiautotest-opencode-runtime");
  const installedReleaseRoot = path.join(temporaryRoot, "installed-release");
  const stages = ["happy123", "recoverA1", "recoverB2", "persistA1", "persistB2"]
    .map((suffix) => path.join(stagingRoot, `generation-${suffix}`));
  const ownerPid = process.pid;
  const connection = (stageDirectory, ownerDigest, phase) => ({
    configPath: path.join(stageDirectory, "opencode.json"),
    launcherPath: path.join(
      stageDirectory,
      "config",
      "intranet-opencode",
      "bin",
      "playwright-mcp-launcher.mjs",
    ),
    installedLauncherSha256: "1".repeat(64),
    launcherSha256: "1".repeat(64),
    mcpOutputPath: path.join(stageDirectory, ".playwright-mcp"),
    ownerDigest,
    ownerPid,
    ownerValid: true,
    phase,
    stageDirectory,
    supportedLauncherSha256: "1".repeat(64),
  });
  const valid = [
    connection(stages[0], "2".repeat(64), "planner"),
    connection(stages[0], "2".repeat(64), "generator"),
    connection(stages[0], "2".repeat(64), "healer"),
    connection(stages[1], "3".repeat(64), "planner"),
    connection(stages[2], "4".repeat(64), "planner"),
    connection(stages[2], "4".repeat(64), "generator"),
    connection(stages[2], "4".repeat(64), "healer"),
    connection(stages[3], "5".repeat(64), "planner"),
    connection(stages[4], "6".repeat(64), "planner"),
  ];
  const verifiedStages = verifyReleaseSmokeTraceStageBindings({
    connections: valid,
    expectedOwnerPid: ownerPid,
    expectedStagingRoot: stagingRoot,
    installedReleaseRoot,
  });
  assert.deepEqual(verifiedStages.map(({ phases }) => phases), [
    ["planner", "generator", "healer"],
    ["planner"],
    ["planner", "generator", "healer"],
    ["planner"],
    ["planner"],
  ]);
  assert.equal(new Set(verifiedStages.map(({ stageDigest }) => stageDigest)).size, 5);

  for (const escapedStage of [
    path.join(root, "generation-checkout123"),
    path.join(temporaryRoot, "other-root", "generation-external123"),
  ]) {
    await assert.rejects(
      async () => verifyReleaseSmokeTraceStageBindings({
        connections: [connection(escapedStage, "2".repeat(64), "planner"), ...valid.slice(1)],
        expectedOwnerPid: ownerPid,
        expectedStagingRoot: stagingRoot,
        installedReleaseRoot,
      }),
      (error) => error?.code === "RELEASE_SMOKE_MCP_INCOMPLETE",
    );
  }

  for (const tampered of [
    { ...valid[1], ownerDigest: "4".repeat(64) },
    { ...valid[1], launcherSha256: "5".repeat(64) },
    { ...valid[1], installedLauncherSha256: "6".repeat(64) },
    { ...valid[1], supportedLauncherSha256: "7".repeat(64) },
  ]) {
    assert.throws(
      () => verifyReleaseSmokeTraceStageBindings({
        connections: [valid[0], tampered, ...valid.slice(2)],
        expectedOwnerPid: ownerPid,
        expectedStagingRoot: stagingRoot,
        installedReleaseRoot,
      }),
      (error) => error?.code === "RELEASE_SMOKE_MCP_INCOMPLETE",
    );
  }
  assert.throws(
    () => verifyReleaseSmokeTraceStageBindings({
      connections: [
        ...valid.slice(0, 3),
        { ...valid[3], ownerDigest: valid[0].ownerDigest },
        ...valid.slice(4),
      ],
      expectedOwnerPid: ownerPid,
      expectedStagingRoot: stagingRoot,
      installedReleaseRoot,
    }),
    (error) => error?.code === "RELEASE_SMOKE_MCP_INCOMPLETE",
  );
});

test("release smoke trace binds role phases and export states to all five generation stages", () => {
  const fullPhases = ["planner", "generator", "healer"];
  const fullStates = [
    ["planner", "pending"],
    ["planner", "completed"],
    ["generator", "running"],
    ["generator", "completed"],
    ["healer", "completed"],
  ];
  const plannerTools = [
    ["planner", "planner_setup_page"],
    ["planner", "browser_snapshot"],
    ["planner", "planner_save_plan"],
  ];
  const fullTools = [
    ...plannerTools,
    ["generator", "generator_setup_page"],
    ["generator", "browser_snapshot"],
    ["generator", "generator_read_log"],
    ["generator", "generator_write_test"],
    ["healer", "test_run"],
  ];
  const definitions = [
    { scenario: "happy", attempt: 1, phases: fullPhases, states: fullStates, tools: fullTools },
    { scenario: "recovery", attempt: 1, phases: ["planner"], states: [["planner", "error"]], tools: plannerTools },
    { scenario: "recovery", attempt: 2, phases: fullPhases, states: fullStates, tools: fullTools },
    { scenario: "persistent", attempt: 1, phases: ["planner"], states: [["planner", "error"]], tools: plannerTools },
    { scenario: "persistent", attempt: 2, phases: ["planner"], states: [["planner", "error"]], tools: plannerTools },
  ];
  const connections = [];
  const sessionExports = [];
  const toolEvents = [];
  definitions.forEach((definition, index) => {
    const stageDirectory = path.join("D:\\private-smoke", `generation-trace${index + 1}`);
    const context = {
      attempt: definition.attempt,
      scenario: definition.scenario,
      stageDirectory,
    };
    connections.push(...definition.phases.map((phase) => ({ ...context, phase })));
    sessionExports.push(...definition.states.map(([phase, state]) => ({
      ...context,
      phase,
      state,
    })));
    toolEvents.push(...definition.tools.map(([phase, tool]) => ({ ...context, phase, tool })));
  });

  const verified = verifyReleaseSmokeScenarioTrace({ connections, sessionExports, toolEvents });
  assert.deepEqual(verified.stateCounts, {
    pending: 2,
    running: 2,
    completed: 6,
    error: 3,
  });
  assert.deepEqual(verified.scenarios.map((scenario) => ({
    attempt: scenario.attempt,
    connectionCount: scenario.connectionCount,
    phases: scenario.phases,
    scenario: scenario.scenario,
    stateCounts: scenario.stateCounts,
    toolCount: scenario.toolCount,
  })), [
    {
      attempt: 1,
      connectionCount: 3,
      phases: fullPhases,
      scenario: "happy",
      stateCounts: { pending: 1, running: 1, completed: 3, error: 0 },
      toolCount: 8,
    },
    {
      attempt: 1,
      connectionCount: 1,
      phases: ["planner"],
      scenario: "recovery",
      stateCounts: { pending: 0, running: 0, completed: 0, error: 1 },
      toolCount: 3,
    },
    {
      attempt: 2,
      connectionCount: 3,
      phases: fullPhases,
      scenario: "recovery",
      stateCounts: { pending: 1, running: 1, completed: 3, error: 0 },
      toolCount: 8,
    },
    {
      attempt: 1,
      connectionCount: 1,
      phases: ["planner"],
      scenario: "persistent",
      stateCounts: { pending: 0, running: 0, completed: 0, error: 1 },
      toolCount: 3,
    },
    {
      attempt: 2,
      connectionCount: 1,
      phases: ["planner"],
      scenario: "persistent",
      stateCounts: { pending: 0, running: 0, completed: 0, error: 1 },
      toolCount: 3,
    },
  ]);
  assert.equal(verified.toolSequence.length, 25);

  assert.throws(
    () => verifyReleaseSmokeScenarioTrace({
      connections: connections.map((connection, index) => (
        index === connections.length - 1 ? { ...connection, phase: "generator" } : connection
      )),
      sessionExports,
      toolEvents,
    }),
    (error) => error?.code === "RELEASE_SMOKE_SCENARIO_TRACE_INCOMPLETE",
  );
});

test("release smoke rejects an MCP failure even when the trace also contains every success connection", () => {
  const completeSuccessConnections = [
    "planner", "generator", "healer",
    "planner",
    "planner", "generator", "healer",
    "planner",
    "planner",
  ].map((phase) => ({
    schemaVersion: "intranet-release-smoke-trace.v1",
    event: "mcp-connected",
    phase,
  }));
  assert.doesNotThrow(() => assertReleaseSmokeTraceHasNoMcpFailures(completeSuccessConnections));
  assert.throws(
    () => assertReleaseSmokeTraceHasNoMcpFailures([
      ...completeSuccessConnections,
      {
        schemaVersion: "intranet-release-smoke-trace.v1",
        event: "mcp-failed",
        phase: "planner",
        failureDigest: "1".repeat(64),
      },
    ]),
    (error) => error?.code === "RELEASE_SMOKE_MCP_INCOMPLETE",
  );
});

test("release smoke rejects staged launcher tampering and linked installed sources", async (t) => {
  await t.test("one staged byte", async (t) => {
    const fixture = await createStagedMcpBindingFixture(t);
    await writeFile(
      fixture.stagedLauncherPath,
      Buffer.concat([fixture.launcherBytes.subarray(0, -1), Buffer.from([fixture.launcherBytes.at(-1) ^ 1])]),
    );
    await assert.rejects(
      verifyStagedMcpFixture(fixture),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });

  await t.test("hard-linked installed source", async (t) => {
    const fixture = await createStagedMcpBindingFixture(t);
    await link(fixture.installedLauncherPath, `${fixture.installedLauncherPath}.alias`);
    await assert.rejects(
      verifyStagedMcpFixture(fixture),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });

  await t.test("one installed Job Runner carrier byte", async (t) => {
    const fixture = await createStagedMcpBindingFixture(t);
    const carrierBytes = Buffer.from(fixture.jobRunnerCarrierBytes);
    carrierBytes[carrierBytes.length - 2] ^= 1;
    await writeFile(fixture.installedJobRunnerCarrierPath, carrierBytes);
    await assert.rejects(
      verifyStagedMcpFixture(fixture),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });

  await t.test("hard-linked installed Job Runner manifest", async (t) => {
    const fixture = await createStagedMcpBindingFixture(t);
    await link(
      fixture.installedJobRunnerManifestPath,
      `${fixture.installedJobRunnerManifestPath}.alias`,
    );
    await assert.rejects(
      verifyStagedMcpFixture(fixture),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });

  await t.test("private Job Runner copy drift", async (t) => {
    const fixture = await createStagedMcpBindingFixture(t);
    const executableBytes = Buffer.from(fixture.jobRunnerExecutableBytes);
    executableBytes[executableBytes.length - 1] ^= 1;
    await writeFile(fixture.privateJobRunnerExecutablePath, executableBytes);
    await assert.rejects(
      verifyStagedMcpFixture(fixture),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });

  await t.test("private Job Runner closure has an extra file", async (t) => {
    const fixture = await createStagedMcpBindingFixture(t);
    await writeFile(path.join(fixture.jobRunnerPrivateDirectory, "extra.txt"), "extra\n", "utf8");
    await assert.rejects(
      verifyStagedMcpFixture(fixture),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });

  await t.test("launcher closure has an extra file", async (t) => {
    const fixture = await createStagedMcpBindingFixture(t);
    await writeFile(path.join(path.dirname(fixture.stagedLauncherPath), "extra.txt"), "extra\n", "utf8");
    await assert.rejects(
      verifyStagedMcpFixture(fixture),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });
});

test("release smoke rejects a fully rebound non-x64 Windows Job Runner", async (t) => {
  const fixture = await createStagedMcpBindingFixture(t);
  const executableBytes = Buffer.from(fixture.jobRunnerExecutableBytes);
  executableBytes.writeUInt16LE(0x014c, 0x84);
  const carrierBytes = encodeWindowsJobRunnerCarrier(executableBytes);
  const executableDigest = createHash("sha256").update(executableBytes).digest("hex");
  const runnerManifest = structuredClone(fixture.jobRunnerManifest);
  runnerManifest.carrier.bytes = carrierBytes.length;
  runnerManifest.carrier.sha256 = createHash("sha256").update(carrierBytes).digest("hex");
  runnerManifest.executable.sha256 = executableDigest;
  const runnerManifestBytes = Buffer.from(`${JSON.stringify(runnerManifest, null, 2)}\n`, "utf8");
  const runnerManifestDigest = createHash("sha256").update(runnerManifestBytes).digest("hex");
  const launcherBytes = Buffer.from(
    fixture.launcherBytes.toString("utf8").replace(
      fixture.jobRunnerManifestDigest,
      runnerManifestDigest,
    ),
    "utf8",
  );
  const launcherDigest = createHash("sha256").update(launcherBytes).digest("hex");
  await Promise.all([
    writeFile(fixture.installedJobRunnerCarrierPath, carrierBytes),
    writeFile(fixture.stagedJobRunnerExecutablePath, executableBytes),
    writeFile(fixture.privateJobRunnerExecutablePath, executableBytes),
    writeFile(fixture.installedJobRunnerManifestPath, runnerManifestBytes),
    writeFile(fixture.stagedJobRunnerManifestPath, runnerManifestBytes),
    writeFile(fixture.privateJobRunnerManifestPath, runnerManifestBytes),
    writeFile(fixture.installedLauncherPath, launcherBytes),
    writeFile(fixture.stagedLauncherPath, launcherBytes),
  ]);
  const payloadManifest = JSON.parse(await readFile(fixture.manifestPath, "utf8"));
  const changedFiles = new Map([
    ["config/intranet-opencode/bin/playwright-mcp-launcher.mjs", launcherBytes],
    ["config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex", carrierBytes],
    ["config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json", runnerManifestBytes],
  ]);
  for (const entry of payloadManifest.files) {
    const bytes = changedFiles.get(entry.path);
    if (!bytes) continue;
    entry.size = bytes.length;
    entry.sha256 = createHash("sha256").update(bytes).digest("hex");
  }
  const supported = JSON.parse(await readFile(fixture.supportedPath, "utf8"));
  supported.combinations[0].mcpLauncherDigest = launcherDigest;
  supported.combinations[0].windowsJobRunnerManifestDigest = runnerManifestDigest;
  await Promise.all([
    writeFile(fixture.manifestPath, `${JSON.stringify(payloadManifest)}\n`, "utf8"),
    writeFile(fixture.supportedPath, `${JSON.stringify(supported)}\n`, "utf8"),
  ]);

  await assert.rejects(
    verifyStagedMcpFixture(fixture),
    (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
  );
});

test("release smoke rejects fully rebound Windows Job Runner PE structural impersonators", async (t) => {
  for (const [name, mutate] of [
    ["DLL", (bytes, peOffset) => {
      bytes.writeUInt16LE(bytes.readUInt16LE(peOffset + 22) | 0x2000, peOffset + 22);
    }],
    ["truncated optional header", (bytes, peOffset) => {
      bytes.writeUInt16LE(bytes.length, peOffset + 20);
    }],
  ]) {
    await t.test(name, async (subtest) => {
      const fixture = await createStagedMcpBindingFixture(subtest);
      const executableBytes = Buffer.from(fixture.jobRunnerExecutableBytes);
      mutate(executableBytes, executableBytes.readUInt32LE(0x3c));
      await rebindStagedMcpExecutable(fixture, executableBytes);
      await assert.rejects(
        verifyStagedMcpFixture(fixture),
        (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
      );
    });
  }
});

test("release smoke rejects a fully rebound Windows Job Runner when support is not rebound", async (t) => {
  const fixture = await createStagedMcpBindingFixture(t);
  const sourceBytes = Buffer.concat([
    fixture.jobRunnerSourceBytes,
    Buffer.from("// rebound fixture\n", "utf8"),
  ]);
  const executableBytes = Buffer.from(fixture.jobRunnerExecutableBytes);
  executableBytes[executableBytes.length - 1] ^= 1;
  const carrierBytes = encodeWindowsJobRunnerCarrier(executableBytes);
  const runnerManifest = structuredClone(fixture.jobRunnerManifest);
  runnerManifest.source.bytes = sourceBytes.length;
  runnerManifest.source.sha256 = createHash("sha256").update(sourceBytes).digest("hex");
  runnerManifest.executable.bytes = executableBytes.length;
  runnerManifest.executable.sha256 = createHash("sha256").update(executableBytes).digest("hex");
  runnerManifest.carrier.bytes = carrierBytes.length;
  runnerManifest.carrier.sha256 = createHash("sha256").update(carrierBytes).digest("hex");
  const runnerManifestBytes = Buffer.from(`${JSON.stringify(runnerManifest, null, 2)}\n`, "utf8");
  const runnerManifestDigest = createHash("sha256").update(runnerManifestBytes).digest("hex");
  const launcherBytes = Buffer.from(
    fixture.launcherBytes.toString("utf8").replace(
      fixture.jobRunnerManifestDigest,
      runnerManifestDigest,
    ),
    "utf8",
  );
  const launcherDigest = createHash("sha256").update(launcherBytes).digest("hex");
  await Promise.all([
    writeFile(fixture.installedJobRunnerSourcePath, sourceBytes),
    writeFile(fixture.installedJobRunnerCarrierPath, carrierBytes),
    writeFile(fixture.stagedJobRunnerExecutablePath, executableBytes),
    writeFile(fixture.privateJobRunnerExecutablePath, executableBytes),
    writeFile(fixture.installedJobRunnerManifestPath, runnerManifestBytes),
    writeFile(fixture.stagedJobRunnerManifestPath, runnerManifestBytes),
    writeFile(fixture.privateJobRunnerManifestPath, runnerManifestBytes),
    writeFile(fixture.installedLauncherPath, launcherBytes),
    writeFile(fixture.stagedLauncherPath, launcherBytes),
  ]);
  const payloadManifest = JSON.parse(await readFile(fixture.manifestPath, "utf8"));
  const changedFiles = new Map([
    ["config/intranet-opencode/bin/playwright-mcp-launcher.mjs", launcherBytes],
    ["config/intranet-opencode/bin/intranet-windows-job-runner.cs", sourceBytes],
    ["config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex", carrierBytes],
    ["config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json", runnerManifestBytes],
  ]);
  for (const entry of payloadManifest.files) {
    const bytes = changedFiles.get(entry.path);
    if (!bytes) continue;
    entry.size = bytes.length;
    entry.sha256 = createHash("sha256").update(bytes).digest("hex");
  }
  const supported = JSON.parse(await readFile(fixture.supportedPath, "utf8"));
  supported.combinations[0].mcpLauncherDigest = launcherDigest;
  await Promise.all([
    writeFile(fixture.manifestPath, `${JSON.stringify(payloadManifest)}\n`, "utf8"),
    writeFile(fixture.supportedPath, `${JSON.stringify(supported)}\n`, "utf8"),
  ]);

  await assert.rejects(
    verifyStagedMcpFixture(fixture),
    (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
  );
});

test("release smoke rejects Windows Job Runner support identity drift", async (t) => {
  await t.test("manifest digest", async (t) => {
    const fixture = await createStagedMcpBindingFixture(t);
    const supported = JSON.parse(await readFile(fixture.supportedPath, "utf8"));
    supported.combinations[0].windowsJobRunnerManifestDigest = "0".repeat(64);
    await writeFile(fixture.supportedPath, `${JSON.stringify(supported)}\n`, "utf8");

    await assert.rejects(
      verifyStagedMcpFixture(fixture),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });

  await t.test("contract version", async (t) => {
    const fixture = await createStagedMcpBindingFixture(t);
    const supported = JSON.parse(await readFile(fixture.supportedPath, "utf8"));
    supported.combinations[0].windowsJobRunnerContractVersion = "intranet-windows-job-runner.v2";
    await writeFile(fixture.supportedPath, `${JSON.stringify(supported)}\n`, "utf8");

    await assert.rejects(
      verifyStagedMcpFixture(fixture),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });
});

test("release smoke rejects malformed, stale, or unhealthy generation stage owners", async (t) => {
  const invalidOwners = [
    (owner) => ({ ...owner, extra: true }),
    (owner) => ({ ...owner, kind: "doctor" }),
    (owner) => ({ ...owner, pid: 999_999_991 }),
    (owner) => ({ ...owner, createdAt: "2026-08-14 12:00:00" }),
    (owner) => ({ ...owner, ownerToken: "a".repeat(63) }),
  ];
  for (const mutate of invalidOwners) {
    await t.test(String(invalidOwners.indexOf(mutate) + 1), async (t) => {
      const fixture = await createStagedMcpBindingFixture(t);
      await writeFile(fixture.ownerPath, `${JSON.stringify(mutate(fixture.owner))}\n`, "utf8");
      await assert.rejects(
        verifyStagedMcpFixture(fixture),
        (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
      );
    });
  }
});

test("release smoke rejects payload-manifest and supported-combination launcher drift", async (t) => {
  await t.test("payload manifest digest", async (t) => {
    const fixture = await createStagedMcpBindingFixture(t);
    await writeFile(fixture.manifestPath, `${JSON.stringify({
      schemaVersion: "intranet-release-payload-manifest.v1",
      files: [{
        path: "config/intranet-opencode/bin/playwright-mcp-launcher.mjs",
        size: fixture.launcherBytes.length,
        sha256: "0".repeat(64),
      }],
    })}\n`, "utf8");
    await assert.rejects(
      verifyStagedMcpFixture(fixture),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });

  await t.test("supported combination digest", async (t) => {
    const fixture = await createStagedMcpBindingFixture(t);
    await writeFile(fixture.supportedPath, `${JSON.stringify({
      schemaVersion: "intranet-opencode-supported-combinations.v1",
      combinations: [{ mcpLauncherDigest: "0".repeat(64) }],
    })}\n`, "utf8");
    await assert.rejects(
      verifyStagedMcpFixture(fixture),
      (error) => error?.code === "RELEASE_SMOKE_MCP_BINDING_INVALID",
    );
  });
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
  const stagingRoot = path.join(temporaryRoot, "private-environment", "temp", "aiautotest-opencode-runtime");
  const environment = await createReleaseSmokeRuntimeEnvironment({
    fixtureBin: temporaryRoot,
    privateRoot: path.join(temporaryRoot, "private-environment"),
  });

  await assert.rejects(
    compileReleaseSmokeOpenCode({
      driverPath: smokeOpenCode,
      environment,
      outputPath: path.join(temporaryRoot, "missing-staging-root.exe"),
      sourcePath: smokeOpenCodeShimSource,
      stateRoot,
    }),
    (error) => error?.code === "RELEASE_SMOKE_PATH_INVALID",
  );

  await compileReleaseSmokeOpenCode({
    driverPath: smokeOpenCode,
    environment,
    outputPath,
    sourcePath: smokeOpenCodeShimSource,
    stagingRoot,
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

  const forgedStagingRoot = path.join(temporaryRoot, "forged-staging-root");
  const stagingProbe = spawnSync(outputPath, ["--release-smoke-staging-root-digest"], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...environment,
      AIAUTOTEST_NODE_PATH: process.execPath,
      AIAUTOTEST_RELEASE_SMOKE_STAGING_ROOT: forgedStagingRoot,
    },
    windowsHide: true,
  });
  assert.equal(stagingProbe.status, 0, stagingProbe.stderr);
  assert.equal(
    stagingProbe.stdout,
    `${createHash("sha256").update(stagingRoot).digest("hex")}\n`,
  );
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

test("release smoke fake controls one-shot and persistent Planner errors across fresh stages", async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-release-smoke-recovery-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const stateRoot = path.join(temporaryRoot, "state");
  const baseEnvironment = {
    ...(await createReleaseSmokeRuntimeEnvironment({
      fixtureBin: path.dirname(process.execPath),
      privateRoot: path.join(temporaryRoot, "private-environment"),
    })),
    AIAUTOTEST_RELEASE_SMOKE_SKIP_MCP: "1",
    AIAUTOTEST_RELEASE_SMOKE_STATE_ROOT: stateRoot,
    OPENCODE_MODEL: "fixture-provider/fixture-model",
  };
  const runPlannerStage = async (name, marker, recovery) => {
    const stage = path.join(temporaryRoot, name);
    const configPath = path.join(stage, "opencode.json");
    await mkdir(path.join(stage, "tests", "generated"), { recursive: true });
    await Promise.all([
      writeFile(configPath, "{}\n", "utf8"),
      writeFile(
        path.join(stage, "tests", "generated", "AUT-000001.spec.ts"),
        "// release smoke recovery export fixture\n",
        "utf8",
      ),
    ]);
    const environment = { ...baseEnvironment, OPENCODE_CONFIG: configPath };
    const run = spawnSync(process.execPath, [
      smokeOpenCode,
      "--pure", "run",
      "--agent", "intranet-script-core-orchestrator",
      "--format", "json",
      "--command", "intranet-playwright-plan",
      "--model", "fixture-provider/fixture-model",
      "--title", `aiautotest-${"d".repeat(48)}`,
      "--dir", stage,
    ], {
      cwd: stage,
      encoding: "utf8",
      env: environment,
      input: [
        marker,
        ...(recovery ? ["This is the single fresh recovery attempt."] : []),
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
    return JSON.parse(exported.stdout).messages[0].parts[0].state.status;
  };

  assert.equal(await runPlannerStage(
    "generation-initial123",
    "RELEASE_SMOKE_EXPORT_ERROR_ONCE",
    false,
  ), "error");
  assert.equal(await runPlannerStage(
    "generation-recovery456",
    "RELEASE_SMOKE_EXPORT_ERROR_ONCE",
    true,
  ), "pending");
  assert.equal(await runPlannerStage(
    "generation-persistent123",
    "RELEASE_SMOKE_EXPORT_ERROR_PERSISTENT",
    false,
  ), "error");
  assert.equal(await runPlannerStage(
    "generation-persistent456",
    "RELEASE_SMOKE_EXPORT_ERROR_PERSISTENT",
    true,
  ), "error");
  const trace = (await readFile(path.join(stateRoot, "trace.jsonl"), "utf8"))
    .trim().split("\n").map((line) => JSON.parse(line));
  assert.deepEqual(trace.filter(({ event }) => event === "session-export").map(({
    attempt,
    phase,
    scenario,
    stageDirectory,
    state,
  }) => ({ attempt, phase, scenario, stageDirectory: path.basename(stageDirectory), state })), [
    {
      attempt: 1,
      phase: "planner",
      scenario: "recovery",
      stageDirectory: "generation-initial123",
      state: "error",
    },
    {
      attempt: 2,
      phase: "planner",
      scenario: "recovery",
      stageDirectory: "generation-recovery456",
      state: "pending",
    },
    {
      attempt: 1,
      phase: "planner",
      scenario: "persistent",
      stageDirectory: "generation-persistent123",
      state: "error",
    },
    {
      attempt: 2,
      phase: "planner",
      scenario: "persistent",
      stageDirectory: "generation-persistent456",
      state: "error",
    },
  ]);
});

test("release smoke fake exports a structurally valid persistent Planner setup error", async (t) => {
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
      "RELEASE_SMOKE_EXPORT_ERROR_PERSISTENT",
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
  let healerPretest = null;
  t.after(async () => {
    await healerPretest?.close();
    await sut.close();
    await removeEventually(temporaryRoot);
  });
  const privateRoot = path.join(temporaryRoot, "private-environment");
  const stage = path.join(
    privateRoot,
    "temp",
    "aiautotest-opencode-runtime",
    "generation-fixture123",
  );
  const stateRoot = path.join(temporaryRoot, "state");
  const outputRoot = path.join(stage, ".playwright-mcp");
  const stageRuntimeTemp = path.join(stage, ".aiautotest-runtime", "temp");
  const installedReleaseRoot = path.join(temporaryRoot, "installed-release");
  const installedNodePath = path.join(installedReleaseRoot, "runtime", "node", "node.exe");
  const installedLauncherPath = path.join(
    installedReleaseRoot,
    "config",
    "intranet-opencode",
    "bin",
    "playwright-mcp-launcher.mjs",
  );
  const launcherPath = path.join(
    stage,
    "config",
    "intranet-opencode",
    "bin",
    "playwright-mcp-launcher.mjs",
  );
  const installedJobRunnerSourcePath = path.join(
    installedReleaseRoot,
    "config",
    "intranet-opencode",
    "bin",
    "intranet-windows-job-runner.cs",
  );
  const installedJobRunnerCarrierPath = path.join(
    installedReleaseRoot,
    "config",
    "intranet-opencode",
    "bin",
    "intranet-windows-job-runner.exe.hex",
  );
  const installedJobRunnerManifestPath = path.join(
    installedReleaseRoot,
    "config",
    "intranet-opencode",
    "bin",
    "intranet-windows-job-runner.manifest.json",
  );
  const stagedJobRunnerExecutablePath = path.join(
    stage,
    "config",
    "intranet-opencode",
    "bin",
    "intranet-windows-job-runner.exe",
  );
  const stagedJobRunnerManifestPath = path.join(
    stage,
    "config",
    "intranet-opencode",
    "bin",
    "intranet-windows-job-runner.manifest.json",
  );
  const jobRunnerPrivateDirectory = path.join(stage, ".aiautotest-windows-job-runner");
  const privateJobRunnerExecutablePath = path.join(
    jobRunnerPrivateDirectory,
    "intranet-windows-job-runner.exe",
  );
  const privateJobRunnerManifestPath = path.join(
    jobRunnerPrivateDirectory,
    "intranet-windows-job-runner.manifest.json",
  );
  const installedNodeModules = path.join(installedReleaseRoot, "node_modules");
  const installedBrowserRoot = path.join(installedReleaseRoot, "runtime", "playwright-browsers");
  const playwrightCliPath = path.join(installedNodeModules, "@playwright", "test", "cli.js");
  const seedPath = path.join(stage, "tests", "seed.spec.ts");
  const configPath = path.join(stage, "opencode.json");
  const jobRunnerCarrierBytes = await readFile(path.join(
    root,
    "config",
    "intranet-opencode",
    "bin",
    "intranet-windows-job-runner.exe.hex",
  ));
  const jobRunnerCarrierText = jobRunnerCarrierBytes.toString("utf8");
  assert.match(jobRunnerCarrierText, /^(?:[a-f0-9]{2})+\n$/u);
  const jobRunnerExecutableBytes = Buffer.from(jobRunnerCarrierText.slice(0, -1), "hex");
  await Promise.all([
    mkdir(path.dirname(seedPath), { recursive: true }),
    mkdir(outputRoot, { recursive: true }),
    mkdir(path.join(stage, "src", "data"), { recursive: true }),
    mkdir(path.join(stage, "test-data"), { recursive: true }),
    mkdir(stageRuntimeTemp, { recursive: true }),
    mkdir(jobRunnerPrivateDirectory, { recursive: true }),
    mkdir(path.dirname(installedNodePath), { recursive: true }),
    mkdir(path.join(installedReleaseRoot, "release"), { recursive: true }),
    mkdir(path.dirname(installedLauncherPath), { recursive: true }),
    mkdir(path.dirname(launcherPath), { recursive: true }),
  ]);
  await Promise.all([
    copyFile(process.execPath, installedNodePath),
    copyFile(
      path.join(root, "config", "intranet-opencode", "bin", "playwright-mcp-launcher.mjs"),
      installedLauncherPath,
    ),
    copyFile(
      path.join(root, "config", "intranet-opencode", "bin", "playwright-mcp-launcher.mjs"),
      launcherPath,
    ),
    copyFile(
      path.join(root, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.cs"),
      installedJobRunnerSourcePath,
    ),
    writeFile(installedJobRunnerCarrierPath, jobRunnerCarrierBytes),
    writeFile(stagedJobRunnerExecutablePath, jobRunnerExecutableBytes),
    writeFile(privateJobRunnerExecutablePath, jobRunnerExecutableBytes),
    copyFile(
      path.join(root, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.manifest.json"),
      installedJobRunnerManifestPath,
    ),
    copyFile(
      path.join(root, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.manifest.json"),
      stagedJobRunnerManifestPath,
    ),
    copyFile(
      path.join(root, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.manifest.json"),
      privateJobRunnerManifestPath,
    ),
    cp(path.join(root, "node_modules"), installedNodeModules, { recursive: true }),
    symlink(localBrowserRoot, installedBrowserRoot, "junction"),
  ]);
  const installedLauncher = await readFile(installedLauncherPath);
  const launcherDigest = createHash("sha256").update(installedLauncher).digest("hex");
  const jobRunnerFiles = await Promise.all([
    ["config/intranet-opencode/bin/intranet-windows-job-runner.cs", installedJobRunnerSourcePath],
    ["config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex", installedJobRunnerCarrierPath],
    [
      "config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json",
      installedJobRunnerManifestPath,
    ],
  ].map(async ([filePath, absolutePath]) => {
    const bytes = await readFile(absolutePath);
    return {
      path: filePath,
      size: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  }));
  const installedJobRunnerManifest = JSON.parse(
    await readFile(installedJobRunnerManifestPath, "utf8"),
  );
  const installedJobRunnerManifestDigest = jobRunnerFiles.find(({ path: filePath }) => (
    filePath === "config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json"
  )).sha256;
  await Promise.all([
    writeFile(path.join(stage, ".aiautotest-stage-owner.json"), `${JSON.stringify({
      schemaVersion: "intranet-opencode-stage-owner.v1",
      kind: "generation",
      pid: process.pid,
      createdAt: new Date().toISOString(),
      ownerToken: "a".repeat(64),
    })}\n`, "utf8"),
    writeFile(
      path.join(installedReleaseRoot, "release", "payload-manifest.json"),
      `${JSON.stringify({
        schemaVersion: "intranet-release-payload-manifest.v1",
        files: [
          {
            path: "config/intranet-opencode/bin/playwright-mcp-launcher.mjs",
            size: installedLauncher.length,
            sha256: launcherDigest,
          },
          ...jobRunnerFiles,
        ],
      })}\n`,
      "utf8",
    ),
    writeFile(
      path.join(installedReleaseRoot, "config", "intranet-opencode-supported-combinations.json"),
      `${JSON.stringify({
        schemaVersion: "intranet-opencode-supported-combinations.v1",
        combinations: [{
          mcpLauncherDigest: launcherDigest,
          windowsJobRunnerContractVersion: installedJobRunnerManifest.protocolVersion,
          windowsJobRunnerManifestDigest: installedJobRunnerManifestDigest,
        }],
      })}\n`,
      "utf8",
    ),
    writeFile(seedPath, [
      'import { test } from "@playwright/test";',
      'test("seed", async ({ page }) => { await page.goto("/"); });',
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
    writeFile(path.join(stage, "playwright.healer.config.ts"), [
      'import { defineConfig } from "@playwright/test";',
      "export default defineConfig({",
      '  testDir: "./tests/generated",',
      '  testMatch: ["*.spec.ts"],',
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
  healerPretest = await createReleaseSmokeHealerPretest({
    stageDirectory: stage,
    stagingRoot: path.dirname(stage),
  });
  const playwrightDigest = createHash("sha256")
    .update(await readFile(playwrightCliPath))
    .digest("hex");
  const environment = {
    ...(await createReleaseSmokeRuntimeEnvironment({
      fixtureBin: path.dirname(installedNodePath),
      privateRoot,
    })),
    AIAUTOTEST_MCP_COMMAND_SHA256: playwrightDigest,
    AIAUTOTEST_MCP_LAUNCHER_PATH: launcherPath,
    AIAUTOTEST_MCP_OUTPUT_DIR: outputRoot,
    AIAUTOTEST_NODE_PATH: installedNodePath,
    AIAUTOTEST_PLAYWRIGHT_CLI_PATH: playwrightCliPath,
    AIAUTOTEST_RELEASE_SMOKE_STATE_ROOT: stateRoot,
    AIAUTOTEST_RELEASE_SMOKE_STAGING_ROOT: path.dirname(stage),
    AIAUTOTEST_TARGET_BASE_URL: sut.url,
    NODE_PATH: installedNodeModules,
    OPENCODE_CONFIG: configPath,
    OPENCODE_MODEL: "fixture-provider/fixture-model",
    PLAYWRIGHT_BROWSERS_PATH: installedBrowserRoot,
    TEMP: stageRuntimeTemp,
    TMP: stageRuntimeTemp,
  };
  const plannerEnvironment = { ...environment, AIAUTOTEST_MCP_ROLE: "planner" };
  const healerEnvironment = {
    ...environment,
    AIAUTOTEST_HEALER_PRETEST_ENDPOINT: healerPretest.endpoint,
    AIAUTOTEST_HEALER_PRETEST_TOKEN: healerPretest.token,
    AIAUTOTEST_MCP_ROLE: "healer",
  };
  await verifyReleaseSmokeStagedMcpBinding({
    environment,
    processPath: installedNodePath,
    stageDirectory: stage,
  });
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
    env: plannerEnvironment,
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
  const generatedPlanPath = path.join(stage, "plans", "AUT-000001.plan.md");
  const [generatedPlanBytes, seedBytes] = await Promise.all([
    readFile(generatedPlanPath),
    readFile(seedPath),
  ]);
  const generatorEnvironment = {
    ...environment,
    AIAUTOTEST_MCP_ROLE: "generator",
    AIAUTOTEST_MCP_PLAN_PATH: "plans/AUT-000001.plan.md",
    AIAUTOTEST_MCP_PLAN_SHA256: createHash("sha256").update(generatedPlanBytes).digest("hex"),
    AIAUTOTEST_MCP_PROJECT: "chromium",
    AIAUTOTEST_MCP_SEED_PATH: "tests/seed.spec.ts",
    AIAUTOTEST_MCP_SEED_SHA256: createHash("sha256").update(seedBytes).digest("hex"),
  };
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
    env: generatorEnvironment,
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
    env: healerEnvironment,
    input: [
      'Operate only on "tests/generated/AUT-000001.spec.ts".',
      'Call test_run with locations ["tests/generated/AUT-000001.spec.ts"] and projects ["chromium"].',
    ].join(" "),
    timeout: 30_000,
  });
  assert.equal(healer.status, 0, [
    healer.stderr,
    healer.error?.message,
    JSON.stringify({
      brokerOperations: healerPretest.requests.map(({ operation }) => operation),
      snapshotDigests: healerPretest.snapshots.map(({ digest }) => digest),
    }),
    ...healerPretest.errors.map((error) => error.stack || error.message),
  ].filter(Boolean).join("\n"));
  const finalTraceSource = await readFile(path.join(stateRoot, "trace.jsonl"), "utf8");
  assertReleaseSmokeTraceOmitsCredentials(finalTraceSource, healerPretest);
  const trace = finalTraceSource
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.deepEqual(
    trace.filter(({ event }) => event === "mcp-tool").map(({ tool }) => tool),
    [
      "planner_setup_page",
      "browser_snapshot",
      "planner_save_plan",
      "generator_setup_page",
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
      launcherPath: observedLauncherPath,
      ownerPid,
      ownerValid,
      stageDirectory,
    }) => ({
      phase,
      headless,
      installedReleaseRoot: observedReleaseRoot,
      launcherPath: observedLauncherPath,
      ownerPid,
      ownerValid,
      stageDirectory,
    })),
    [
      {
        phase: "planner", headless: true, installedReleaseRoot,
        launcherPath, ownerPid: process.pid, ownerValid: true, stageDirectory: stage,
      },
      {
        phase: "generator", headless: true, installedReleaseRoot,
        launcherPath, ownerPid: process.pid, ownerValid: true, stageDirectory: stage,
      },
      {
        phase: "healer", headless: true, installedReleaseRoot,
        launcherPath, ownerPid: process.pid, ownerValid: true, stageDirectory: stage,
      },
    ],
  );
  const generatedArtifact = trace.filter(({ event }) => event === "mcp-artifact");
  const generatedSpecPath = path.join(stage, "tests", "generated", "AUT-000001.spec.ts");
  const generatedSpecSource = await readFile(generatedSpecPath, "utf8");
  const successfulSnapshotDigest = createHash("sha256").update(generatedSpecSource).digest("hex");
  assert.equal(path.dirname(healerPretest.workingDirectory), path.dirname(stage));
  assert.notEqual(healerPretest.workingDirectory, stage);
  assert.deepEqual(healerPretest.snapshots, [{
    digest: successfulSnapshotDigest,
    logicalPath: `tests/generated/${successfulSnapshotDigest}.spec.ts`,
  }]);
  assert.match(generatedSpecSource, /\.fill\(rec\.data\.value\)/u);
  assert.doesNotMatch(generatedSpecSource, /\.fill\(String\(/u);
  assert.deepEqual(generatedArtifact, [{
    schemaVersion: "intranet-release-smoke-trace.v1",
    stageDirectory: stage,
    scenario: "happy",
    attempt: 1,
    event: "mcp-artifact",
    phase: "generator",
    artifact: "generated-spec",
    path: "tests/generated/AUT-000001.spec.ts",
    bytes: Buffer.byteLength(generatedSpecSource),
    sha256: createHash("sha256").update(generatedSpecSource).digest("hex"),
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

  const deliberateFailureSource = [
    'import { test, expect } from "@playwright/test";',
    'test("deliberate canary failure", async () => { expect(1).toBe(2); });',
    "",
  ].join("\n");
  await writeFile(generatedSpecPath, deliberateFailureSource, "utf8");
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
    env: healerEnvironment,
    input: [
      'Operate only on "tests/generated/AUT-000001.spec.ts".',
      'Call test_run with locations ["tests/generated/AUT-000001.spec.ts"] and projects ["chromium"].',
    ].join(" "),
    timeout: 30_000,
  });
  assert.equal(failedHealer.status, 70, failedHealer.stderr || failedHealer.error?.message);
  assert.deepEqual(healerPretest.requests.map(({ operation }) => operation), [
    "prepare", "test_run", "prepare", "test_run",
  ]);
  const failedSnapshotDigest = createHash("sha256").update(deliberateFailureSource).digest("hex");
  assert.deepEqual(healerPretest.snapshots, [
    {
      digest: successfulSnapshotDigest,
      logicalPath: `tests/generated/${successfulSnapshotDigest}.spec.ts`,
    },
    {
      digest: failedSnapshotDigest,
      logicalPath: `tests/generated/${failedSnapshotDigest}.spec.ts`,
    },
  ]);
  assert.notEqual(successfulSnapshotDigest, failedSnapshotDigest);
  assert.deepEqual(healerPretest.errors, []);
  const failureTraceSource = await readFile(path.join(stateRoot, "trace.jsonl"), "utf8");
  assertReleaseSmokeTraceOmitsCredentials(failureTraceSource, healerPretest);
  const failureTrace = failureTraceSource
    .trim().split("\n").map((line) => JSON.parse(line));
  assert.equal(
    failureTrace.filter(({ event, tool }) => event === "mcp-tool" && tool === "test_run").length,
    1,
  );
  assert.equal(failureTrace.at(-1).event, "mcp-failed");
});

test("release smoke proves happy, recovered, and persistently failed public HTTP generation", async (t) => {
  const requests = [];
  const exchanges = [];
  let taskCount = 0;
  let datasetCount = 0;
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
    if (request.method === "POST" && url.pathname === "/api/intranet/generation/target") {
      return sendFixtureJson(response, 200, { targetConfiguration: { baseUrl: body.baseUrl } });
    }
    if (request.method === "POST" && url.pathname === "/api/intranet/generation/preflight") {
      return sendFixtureJson(response, 200, { ready: true });
    }
    if (request.method === "POST" && url.pathname === "/api/intranet/tasks") {
      taskCount += 1;
      const id = `AUT-${String(taskCount).padStart(6, "0")}`;
      return sendFixtureJson(response, 201, {
        task: { id, version: 1, digest: String(taskCount).repeat(64) },
      });
    }
    if (request.method === "POST" && url.pathname === "/api/intranet/datasets") {
      datasetCount += 1;
      return sendFixtureJson(response, 201, {
        dataset: {
          id: `DATA-${String(datasetCount).padStart(6, "0")}`,
          version: 1,
          digest: String(datasetCount + 3).repeat(64),
        },
      });
    }
    if (request.method === "POST" && url.pathname.endsWith("/bind-dataset")) {
      const id = url.pathname.split("/")[4];
      const ordinal = Number(id.slice(-1));
      return sendFixtureJson(response, 200, {
        task: { id, version: 2, digest: String(ordinal + 5).repeat(64) },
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
    if (request.method === "POST" && url.pathname.endsWith("/generate")) {
      const id = url.pathname.split("/")[4];
      if (id === "AUT-000003") {
        return sendFixtureJson(response, 502, {
          ok: false,
          code: "GENERATION_TARGET_BOOTSTRAP_FAILED",
          details: {
            downstreamRolesStarted: 0,
            recoveryAttempted: true,
            role: "planner",
            roleAttempt: 2,
          },
        });
      }
      const recovery = id === "AUT-000002";
      return sendFixtureJson(response, 201, {
        scriptVersion: {
          id: recovery ? "SCRIPT-000002" : "SCRIPT-000001",
          status: "candidate",
          digest: (recovery ? "9" : "8").repeat(64),
          spec: {
            path: `tests/generated/${id}.spec.ts`,
            content: recovery ? "// recovery fixture\n" : "// happy fixture\n",
          },
        },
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
      specDigest: createHash("sha256").update("// happy fixture\n").digest("hex"),
    },
    recovery: {
      taskId: "AUT-000002",
      generateStatus: 201,
      scriptVersionId: "SCRIPT-000002",
      scriptVersionDigest: "9".repeat(64),
      specPath: "tests/generated/AUT-000002.spec.ts",
      specDigest: createHash("sha256").update("// recovery fixture\n").digest("hex"),
    },
    negative: {
      taskId: "AUT-000003",
      generateStatus: 502,
      errorCode: "GENERATION_TARGET_BOOTSTRAP_FAILED",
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
    "POST /api/intranet/tasks",
    "POST /api/intranet/datasets",
    "POST /api/intranet/tasks/AUT-000003/bind-dataset",
    "GET /api/intranet/tasks/AUT-000003/preflight",
    "POST /api/intranet/tasks/AUT-000003/generate",
    "GET /api/intranet/tasks/AUT-000003/script-versions",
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
    ["POST", "/api/intranet/tasks/AUT-000002/generate", 201, null],
    ["POST", "/api/intranet/tasks", 201, null],
    ["POST", "/api/intranet/datasets", 201, null],
    ["POST", "/api/intranet/tasks/AUT-000003/bind-dataset", 200, null],
    ["GET", "/api/intranet/tasks/AUT-000003/preflight", 200, null],
    ["POST", "/api/intranet/tasks/AUT-000003/generate", 502, "GENERATION_TARGET_BOOTSTRAP_FAILED"],
    ["GET", "/api/intranet/tasks/AUT-000003/script-versions", 200, null],
  ].map(([method, pathname, status, responseCode]) => ({
    method,
    pathname,
    responseCode,
    status,
  })));
});

function createPe64Fixture() {
  const bytes = Buffer.alloc(512);
  bytes.write("MZ", 0, "ascii");
  bytes.writeUInt32LE(0x80, 0x3c);
  bytes.write("PE\0\0", 0x80, "binary");
  bytes.writeUInt16LE(0x8664, 0x84);
  bytes.writeUInt16LE(1, 0x86);
  bytes.writeUInt32LE(0, 0x88);
  bytes.writeUInt16LE(0xf0, 0x94);
  bytes.writeUInt16LE(0x22, 0x96);
  bytes.writeUInt16LE(0x20b, 0x98);
  return bytes;
}

function encodeWindowsJobRunnerCarrier(executableBytes) {
  return Buffer.from(`${executableBytes.toString("hex")}\n`, "utf8");
}

function createWindowsJobRunnerManifest({ sourceBytes, carrierBytes, executableBytes }) {
  return {
    schemaVersion: "intranet-windows-job-runner-manifest.v2",
    protocolVersion: "intranet-windows-job-runner.v1",
    minimumWindows: {
      build: 14393,
      jobListAttribute: "PROC_THREAD_ATTRIBUTE_JOB_LIST",
    },
    source: {
      path: "intranet-windows-job-runner.cs",
      bytes: sourceBytes.length,
      sha256: createHash("sha256").update(sourceBytes).digest("hex"),
    },
    carrier: {
      path: "intranet-windows-job-runner.exe.hex",
      bytes: carrierBytes.length,
      sha256: createHash("sha256").update(carrierBytes).digest("hex"),
      encoding: "lowercase-hex-lf-utf8.v1",
    },
    executable: {
      path: "intranet-windows-job-runner.exe",
      bytes: executableBytes.length,
      sha256: createHash("sha256").update(executableBytes).digest("hex"),
      peMachine: "0x8664",
      architecture: "x64",
      runtime: "netfx4",
    },
    compiler: {
      path: "Microsoft.NET/Framework64/v4.0.30319/csc.exe",
      fileVersion: "4.8.9256.0",
      sha256: "1".repeat(64),
      arguments: [
        "/nologo",
        "/target:exe",
        "/platform:x64",
        "/out:<build-root>/intranet-windows-job-runner.exe",
        "<source>/intranet-windows-job-runner.cs",
      ],
    },
    normalizer: {
      path: "scripts/intranet-windows-job-runner-build.mjs",
      bytes: 1,
      sha256: "2".repeat(64),
      policy: "pe-coff-timestamp-zero-and-module-mvid-zero.v1",
    },
  };
}

async function createStagedMcpBindingFixture(t) {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-release-smoke-binding-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const privateRoot = path.join(temporaryRoot, "private-environment");
  const stage = path.join(
    privateRoot,
    "temp",
    "aiautotest-opencode-runtime",
    "generation-fixture123",
  );
  const installedReleaseRoot = path.join(temporaryRoot, "installed-release");
  const installedNodePath = path.join(installedReleaseRoot, "runtime", "node", "node.exe");
  const installedLauncherPath = path.join(
    installedReleaseRoot,
    "config",
    "intranet-opencode",
    "bin",
    "playwright-mcp-launcher.mjs",
  );
  const stagedLauncherPath = path.join(
    stage,
    "config",
    "intranet-opencode",
    "bin",
    "playwright-mcp-launcher.mjs",
  );
  const installedJobRunnerSourcePath = path.join(
    installedReleaseRoot,
    "config",
    "intranet-opencode",
    "bin",
    "intranet-windows-job-runner.cs",
  );
  const installedJobRunnerCarrierPath = path.join(
    installedReleaseRoot,
    "config",
    "intranet-opencode",
    "bin",
    "intranet-windows-job-runner.exe.hex",
  );
  const installedJobRunnerManifestPath = path.join(
    installedReleaseRoot,
    "config",
    "intranet-opencode",
    "bin",
    "intranet-windows-job-runner.manifest.json",
  );
  const stagedJobRunnerExecutablePath = path.join(
    stage,
    "config",
    "intranet-opencode",
    "bin",
    "intranet-windows-job-runner.exe",
  );
  const stagedJobRunnerManifestPath = path.join(
    stage,
    "config",
    "intranet-opencode",
    "bin",
    "intranet-windows-job-runner.manifest.json",
  );
  const jobRunnerPrivateDirectory = path.join(stage, ".aiautotest-windows-job-runner");
  const privateJobRunnerExecutablePath = path.join(
    jobRunnerPrivateDirectory,
    "intranet-windows-job-runner.exe",
  );
  const privateJobRunnerManifestPath = path.join(
    jobRunnerPrivateDirectory,
    "intranet-windows-job-runner.manifest.json",
  );
  const outputRoot = path.join(stage, ".playwright-mcp");
  const configPath = path.join(stage, "opencode.json");
  const ownerPath = path.join(stage, ".aiautotest-stage-owner.json");
  const manifestPath = path.join(installedReleaseRoot, "release", "payload-manifest.json");
  const supportedPath = path.join(
    installedReleaseRoot,
    "config",
    "intranet-opencode-supported-combinations.json",
  );
  const nodeModulesRoot = path.join(installedReleaseRoot, "node_modules");
  const playwrightCliPath = path.join(nodeModulesRoot, "@playwright", "test", "cli.js");
  const browserPath = path.join(installedReleaseRoot, "runtime", "playwright-browsers");
  await Promise.all([
    mkdir(path.dirname(installedLauncherPath), { recursive: true }),
    mkdir(path.dirname(stagedLauncherPath), { recursive: true }),
    mkdir(jobRunnerPrivateDirectory, { recursive: true }),
    mkdir(outputRoot, { recursive: true }),
    mkdir(path.dirname(manifestPath), { recursive: true }),
  ]);
  const jobRunnerSourceBytes = Buffer.from(
    "using System; namespace IntranetScriptCore { internal static class WindowsJobRunner {} }\n",
    "utf8",
  );
  const jobRunnerExecutableBytes = createPe64Fixture();
  const jobRunnerCarrierBytes = encodeWindowsJobRunnerCarrier(jobRunnerExecutableBytes);
  const jobRunnerManifest = createWindowsJobRunnerManifest({
    sourceBytes: jobRunnerSourceBytes,
    carrierBytes: jobRunnerCarrierBytes,
    executableBytes: jobRunnerExecutableBytes,
  });
  const jobRunnerManifestBytes = Buffer.from(
    `${JSON.stringify(jobRunnerManifest, null, 2)}\n`,
    "utf8",
  );
  const jobRunnerManifestDigest = createHash("sha256")
    .update(jobRunnerManifestBytes)
    .digest("hex");
  const launcherTemplateBytes = await readFile(path.join(
    root,
    "config",
    "intranet-opencode",
    "bin",
    "playwright-mcp-launcher.mjs",
  ));
  const launcherSource = launcherTemplateBytes.toString("utf8").replace(
    /const WINDOWS_JOB_MANIFEST_SHA256 = "[a-f0-9]{64}";/u,
    `const WINDOWS_JOB_MANIFEST_SHA256 = "${jobRunnerManifestDigest}";`,
  );
  assert.notEqual(launcherSource, launcherTemplateBytes.toString("utf8"));
  const launcherBytes = Buffer.from(launcherSource, "utf8");
  const launcherDigest = createHash("sha256").update(launcherBytes).digest("hex");
  const owner = {
    schemaVersion: "intranet-opencode-stage-owner.v1",
    kind: "generation",
    pid: process.pid,
    createdAt: new Date().toISOString(),
    ownerToken: "a".repeat(64),
  };
  await Promise.all([
    writeFile(installedLauncherPath, launcherBytes),
    writeFile(stagedLauncherPath, launcherBytes),
    writeFile(installedJobRunnerSourcePath, jobRunnerSourceBytes),
    writeFile(installedJobRunnerCarrierPath, jobRunnerCarrierBytes),
    writeFile(installedJobRunnerManifestPath, jobRunnerManifestBytes),
    writeFile(stagedJobRunnerExecutablePath, jobRunnerExecutableBytes),
    writeFile(stagedJobRunnerManifestPath, jobRunnerManifestBytes),
    writeFile(privateJobRunnerExecutablePath, jobRunnerExecutableBytes),
    writeFile(privateJobRunnerManifestPath, jobRunnerManifestBytes),
    writeFile(ownerPath, `${JSON.stringify(owner)}\n`, "utf8"),
    writeFile(manifestPath, `${JSON.stringify({
      schemaVersion: "intranet-release-payload-manifest.v1",
      files: [
        {
          path: "config/intranet-opencode/bin/playwright-mcp-launcher.mjs",
          size: launcherBytes.length,
          sha256: launcherDigest,
        },
        {
          path: "config/intranet-opencode/bin/intranet-windows-job-runner.cs",
          size: jobRunnerSourceBytes.length,
          sha256: createHash("sha256").update(jobRunnerSourceBytes).digest("hex"),
        },
        {
          path: "config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex",
          size: jobRunnerCarrierBytes.length,
          sha256: createHash("sha256").update(jobRunnerCarrierBytes).digest("hex"),
        },
        {
          path: "config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json",
          size: jobRunnerManifestBytes.length,
          sha256: jobRunnerManifestDigest,
        },
      ],
    })}\n`, "utf8"),
    writeFile(supportedPath, `${JSON.stringify({
      schemaVersion: "intranet-opencode-supported-combinations.v1",
      combinations: [{
        mcpLauncherDigest: launcherDigest,
        windowsJobRunnerContractVersion: jobRunnerManifest.protocolVersion,
        windowsJobRunnerManifestDigest: jobRunnerManifestDigest,
      }],
    })}\n`, "utf8"),
    writeFile(configPath, `${JSON.stringify({
      mcp: {
        "playwright-test": {
          command: [
            installedNodePath,
            stagedLauncherPath,
            installedNodePath,
            playwrightCliPath,
            "run-test-mcp-server",
          ],
        },
      },
    })}\n`, "utf8"),
  ]);
  const environment = {
    AIAUTOTEST_MCP_LAUNCHER_PATH: stagedLauncherPath,
    AIAUTOTEST_MCP_OUTPUT_DIR: outputRoot,
    AIAUTOTEST_NODE_PATH: installedNodePath,
    AIAUTOTEST_PLAYWRIGHT_CLI_PATH: playwrightCliPath,
    AIAUTOTEST_RELEASE_SMOKE_STAGING_ROOT: path.dirname(stage),
    NODE_PATH: nodeModulesRoot,
    OPENCODE_CONFIG: configPath,
    PLAYWRIGHT_BROWSERS_PATH: browserPath,
    TEMP: path.join(privateRoot, "temp"),
  };
  return Object.freeze({
    browserPath,
    configPath,
    environment: Object.freeze(environment),
    installedLauncherPath,
    installedJobRunnerSourcePath,
    installedJobRunnerCarrierPath,
    installedJobRunnerManifestPath,
    installedNodePath,
    installedReleaseRoot,
    launcherBytes,
    launcherDigest,
    jobRunnerSourceBytes,
    jobRunnerCarrierBytes,
    jobRunnerExecutableBytes,
    jobRunnerManifest,
    jobRunnerManifestBytes,
    jobRunnerManifestDigest,
    jobRunnerPrivateDirectory,
    manifestPath,
    nodeModulesRoot,
    outputRoot,
    owner: Object.freeze(owner),
    ownerPath,
    playwrightCliPath,
    privateJobRunnerExecutablePath,
    privateJobRunnerManifestPath,
    stage,
    stagedLauncherPath,
    stagedJobRunnerExecutablePath,
    stagedJobRunnerManifestPath,
    supportedPath,
  });
}

function verifyStagedMcpFixture(fixture) {
  return verifyReleaseSmokeStagedMcpBinding({
    environment: fixture.environment,
    processPath: fixture.installedNodePath,
    stageDirectory: fixture.stage,
  });
}

async function rebindStagedMcpCarrier(fixture, carrierBytes) {
  const runnerManifest = structuredClone(fixture.jobRunnerManifest);
  runnerManifest.carrier.bytes = carrierBytes.length;
  runnerManifest.carrier.sha256 = createHash("sha256").update(carrierBytes).digest("hex");
  const runnerManifestBytes = Buffer.from(
    `${JSON.stringify(runnerManifest, null, 2)}\n`,
    "utf8",
  );
  const runnerManifestDigest = createHash("sha256").update(runnerManifestBytes).digest("hex");
  const launcherBytes = Buffer.from(
    fixture.launcherBytes.toString("utf8").replace(
      fixture.jobRunnerManifestDigest,
      runnerManifestDigest,
    ),
    "utf8",
  );
  const launcherDigest = createHash("sha256").update(launcherBytes).digest("hex");
  const payloadManifest = JSON.parse(await readFile(fixture.manifestPath, "utf8"));
  const payloadChanges = new Map([
    ["config/intranet-opencode/bin/playwright-mcp-launcher.mjs", launcherBytes],
    ["config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex", carrierBytes],
    [
      "config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json",
      runnerManifestBytes,
    ],
  ]);
  for (const entry of payloadManifest.files) {
    const bytes = payloadChanges.get(entry.path);
    if (!bytes) continue;
    entry.size = bytes.length;
    entry.sha256 = createHash("sha256").update(bytes).digest("hex");
  }
  const supported = JSON.parse(await readFile(fixture.supportedPath, "utf8"));
  supported.combinations[0].mcpLauncherDigest = launcherDigest;
  supported.combinations[0].windowsJobRunnerManifestDigest = runnerManifestDigest;
  await Promise.all([
    writeFile(fixture.installedJobRunnerCarrierPath, carrierBytes),
    writeFile(fixture.installedJobRunnerManifestPath, runnerManifestBytes),
    writeFile(fixture.stagedJobRunnerManifestPath, runnerManifestBytes),
    writeFile(fixture.privateJobRunnerManifestPath, runnerManifestBytes),
    writeFile(fixture.installedLauncherPath, launcherBytes),
    writeFile(fixture.stagedLauncherPath, launcherBytes),
    writeFile(fixture.manifestPath, `${JSON.stringify(payloadManifest)}\n`, "utf8"),
    writeFile(fixture.supportedPath, `${JSON.stringify(supported)}\n`, "utf8"),
  ]);
}

async function rebindStagedMcpLauncher(fixture, launcherBytes) {
  const launcherDigest = createHash("sha256").update(launcherBytes).digest("hex");
  const payloadManifest = JSON.parse(await readFile(fixture.manifestPath, "utf8"));
  const launcherEntry = payloadManifest.files.find(
    ({ path: relativePath }) => relativePath === "config/intranet-opencode/bin/playwright-mcp-launcher.mjs",
  );
  assert.ok(launcherEntry);
  launcherEntry.size = launcherBytes.length;
  launcherEntry.sha256 = launcherDigest;
  const supported = JSON.parse(await readFile(fixture.supportedPath, "utf8"));
  supported.combinations[0].mcpLauncherDigest = launcherDigest;
  await Promise.all([
    writeFile(fixture.installedLauncherPath, launcherBytes),
    writeFile(fixture.stagedLauncherPath, launcherBytes),
    writeFile(fixture.manifestPath, `${JSON.stringify(payloadManifest)}\n`, "utf8"),
    writeFile(fixture.supportedPath, `${JSON.stringify(supported)}\n`, "utf8"),
  ]);
}

async function rebindStagedMcpExecutable(fixture, executableBytes) {
  const carrierBytes = encodeWindowsJobRunnerCarrier(executableBytes);
  const executableDigest = createHash("sha256").update(executableBytes).digest("hex");
  const runnerManifest = structuredClone(fixture.jobRunnerManifest);
  runnerManifest.carrier.bytes = carrierBytes.length;
  runnerManifest.carrier.sha256 = createHash("sha256").update(carrierBytes).digest("hex");
  runnerManifest.executable.bytes = executableBytes.length;
  runnerManifest.executable.sha256 = executableDigest;
  const runnerManifestBytes = Buffer.from(`${JSON.stringify(runnerManifest, null, 2)}\n`, "utf8");
  const runnerManifestDigest = createHash("sha256").update(runnerManifestBytes).digest("hex");
  const launcherBytes = Buffer.from(
    fixture.launcherBytes.toString("utf8").replace(
      fixture.jobRunnerManifestDigest,
      runnerManifestDigest,
    ),
    "utf8",
  );
  const launcherDigest = createHash("sha256").update(launcherBytes).digest("hex");
  const payloadManifest = JSON.parse(await readFile(fixture.manifestPath, "utf8"));
  const payloadChanges = new Map([
    ["config/intranet-opencode/bin/playwright-mcp-launcher.mjs", launcherBytes],
    ["config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex", carrierBytes],
    ["config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json", runnerManifestBytes],
  ]);
  for (const entry of payloadManifest.files) {
    const bytes = payloadChanges.get(entry.path);
    if (!bytes) continue;
    entry.size = bytes.length;
    entry.sha256 = createHash("sha256").update(bytes).digest("hex");
  }
  const supported = JSON.parse(await readFile(fixture.supportedPath, "utf8"));
  supported.combinations[0].mcpLauncherDigest = launcherDigest;
  supported.combinations[0].windowsJobRunnerManifestDigest = runnerManifestDigest;
  await Promise.all([
    writeFile(fixture.installedJobRunnerCarrierPath, carrierBytes),
    writeFile(fixture.stagedJobRunnerExecutablePath, executableBytes),
    writeFile(fixture.privateJobRunnerExecutablePath, executableBytes),
    writeFile(fixture.installedJobRunnerManifestPath, runnerManifestBytes),
    writeFile(fixture.stagedJobRunnerManifestPath, runnerManifestBytes),
    writeFile(fixture.privateJobRunnerManifestPath, runnerManifestBytes),
    writeFile(fixture.installedLauncherPath, launcherBytes),
    writeFile(fixture.stagedLauncherPath, launcherBytes),
    writeFile(fixture.manifestPath, `${JSON.stringify(payloadManifest)}\n`, "utf8"),
    writeFile(fixture.supportedPath, `${JSON.stringify(supported)}\n`, "utf8"),
  ]);
}

async function createReleaseSmokeHealerPretest({ stageDirectory, stagingRoot }) {
  const governedSpecPath = "tests/generated/AUT-000001.spec.ts";
  const resolvedStage = path.resolve(stageDirectory);
  const resolvedStagingRoot = path.resolve(stagingRoot);
  assert.equal(path.dirname(resolvedStage), resolvedStagingRoot);
  const workingDirectory = await mkdtemp(path.join(resolvedStagingRoot, "healer-execution-release-smoke-"));
  assert.equal(path.dirname(workingDirectory), resolvedStagingRoot);
  assert.notEqual(workingDirectory, resolvedStage);
  const configPath = path.join(workingDirectory, "playwright.config.ts");
  await Promise.all([
    mkdir(path.join(workingDirectory, "src", "data"), { recursive: true }),
    mkdir(path.join(workingDirectory, "test-data"), { recursive: true }),
    mkdir(path.join(workingDirectory, "tests", "generated"), { recursive: true }),
  ]);
  await Promise.all([
    copyReleaseSmokeMirrorFile(
      path.join(resolvedStage, "playwright.healer.config.ts"),
      configPath,
    ),
    copyReleaseSmokeMirrorFile(
      path.join(resolvedStage, "src", "data", "testData.ts"),
      path.join(workingDirectory, "src", "data", "testData.ts"),
    ),
    copyReleaseSmokeMirrorFile(
      path.join(resolvedStage, "test-data", "DATA-000001.json"),
      path.join(workingDirectory, "test-data", "DATA-000001.json"),
    ),
  ]);

  const token = randomBytes(32).toString("hex");
  const endpoint = process.platform === "win32"
    ? `\\\\.\\pipe\\intranet-release-smoke-healer-${createHash("sha256").update(workingDirectory).digest("hex").slice(0, 40)}`
    : path.join(workingDirectory, "healer-pretest.sock");
  const errors = [];
  const requests = [];
  const snapshots = [];
  const sockets = new Set();
  const usedNonces = new Set();
  const server = createNetServer({ allowHalfOpen: true }, (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    const chunks = [];
    let bytes = 0;
    let handled = false;
    const handleRequest = async () => {
      if (handled) return;
      handled = true;
      try {
        const source = Buffer.concat(chunks, bytes).toString("utf8");
        assert.equal(source.includes("\r"), false);
        assert.equal(source.endsWith("\n"), true);
        assert.equal(source.slice(0, -1).includes("\n"), false);
        const request = JSON.parse(source.slice(0, -1));
        assert.equal(source, `${releaseSmokeCanonicalJson(request)}\n`);
        assert.deepEqual(Object.keys(request).sort(), [
          "arguments", "mac", "nonce", "operation", "schemaVersion",
        ]);
        assert.equal(request.schemaVersion, "intranet-opencode-healer-pretest-request.v1");
        assert.match(request.nonce, /^[a-f0-9]{64}$/u);
        assert.equal(usedNonces.has(request.nonce), false);
        usedNonces.add(request.nonce);
        const unsignedRequest = {
          arguments: request.arguments,
          nonce: request.nonce,
          operation: request.operation,
          schemaVersion: request.schemaVersion,
        };
        assert.equal(request.mac, releaseSmokeBrokerMac(token, unsignedRequest));
        let result;
        if (request.operation === "prepare") {
          assert.deepEqual(request.arguments, {});
          result = { configPath, workingDirectory };
        } else {
          assert.equal(request.operation, "test_run");
          assert.deepEqual(request.arguments, {
            locations: [governedSpecPath],
            projects: ["chromium"],
          });
          const specBytes = await readFile(path.join(resolvedStage, ...governedSpecPath.split("/")));
          const snapshotDigest = createHash("sha256").update(specBytes).digest("hex");
          const logicalPath = `tests/generated/${snapshotDigest}.spec.ts`;
          const snapshotPath = path.join(workingDirectory, ...logicalPath.split("/"));
          try {
            await writeFile(snapshotPath, specBytes, { flag: "wx" });
          } catch (error) {
            if (error?.code !== "EEXIST") throw error;
          }
          assert.deepEqual(await readFile(snapshotPath), specBytes);
          snapshots.push({ digest: snapshotDigest, logicalPath });
          result = {
            arguments: { locations: [logicalPath], projects: ["chromium"] },
            snapshotDigest,
          };
        }
        requests.push(request);
        const unsignedResponse = {
          accepted: true,
          nonce: request.nonce,
          result,
          schemaVersion: "intranet-opencode-healer-pretest-response.v1",
        };
        socket.end(`${releaseSmokeCanonicalJson({
          ...unsignedResponse,
          mac: releaseSmokeBrokerMac(token, unsignedResponse),
        })}\n`);
      } catch (error) {
        errors.push(error);
        socket.destroy();
      }
    };
    socket.on("data", (chunk) => {
      if (handled) {
        errors.push(new Error("broker client sent bytes after its request frame"));
        socket.destroy();
        return;
      }
      bytes += chunk.length;
      if (bytes > 16 * 1024) {
        errors.push(new Error("broker request exceeded 16 KiB"));
        socket.destroy();
        return;
      }
      chunks.push(Buffer.from(chunk));
      const framed = Buffer.concat(chunks, bytes);
      const newline = framed.indexOf(0x0a);
      if (newline < 0) return;
      if (newline !== framed.length - 1) {
        errors.push(new Error("broker client sent residue after its request frame"));
        socket.destroy();
        return;
      }
      void handleRequest();
    });
    socket.once("end", () => {
      if (!handled) errors.push(new Error("broker client ended before one complete frame"));
    });
    socket.once("error", (error) => errors.push(error));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(endpoint, resolve);
  });
  let closed = false;
  return Object.freeze({
    endpoint,
    errors,
    requests,
    snapshots,
    token,
    workingDirectory,
    async close() {
      if (closed) return;
      closed = true;
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
      if (process.platform !== "win32") await rm(endpoint, { force: true }).catch(() => {});
    },
  });
}

async function copyReleaseSmokeMirrorFile(sourcePath, targetPath) {
  await writeFile(targetPath, await readFile(sourcePath), { flag: "wx" });
}

function releaseSmokeCanonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(releaseSmokeCanonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => (
      `${JSON.stringify(key)}:${releaseSmokeCanonicalJson(value[key])}`
    )).join(",")}}`;
  }
  return JSON.stringify(value);
}

function releaseSmokeBrokerMac(token, unsignedMessage) {
  return createHmac("sha256", Buffer.from(token, "hex"))
    .update(releaseSmokeCanonicalJson(unsignedMessage), "utf8")
    .digest("hex");
}

function assertReleaseSmokeTraceOmitsCredentials(traceSource, { endpoint, token }) {
  for (const credential of [endpoint, token]) {
    assert.equal(traceSource.includes(credential), false);
    assert.equal(traceSource.includes(JSON.stringify(credential).slice(1, -1)), false);
  }
}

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
