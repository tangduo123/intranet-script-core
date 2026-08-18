#!/usr/bin/env node

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { verifyReleaseArtifacts } from "./intranet-release-cli.mjs";
import { startNeutralLoopbackSut } from "../tests-node/fixtures/intranet-neutral-loopback-sut.mjs";

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const smokeDriverPath = path.join(
  sourceRoot,
  "tests-node",
  "fixtures",
  "intranet-release-smoke-opencode.mjs",
);
const smokeShimSourcePath = path.join(
  sourceRoot,
  "tests-node",
  "fixtures",
  "intranet-release-smoke-opencode-shim.cs",
);
const MCP_LAUNCHER_RELATIVE_PATH = path.join(
  "config",
  "intranet-opencode",
  "bin",
  "playwright-mcp-launcher.mjs",
);
const WINDOWS_JOB_RUNNER_SOURCE_RELATIVE_PATH = path.join(
  "config",
  "intranet-opencode",
  "bin",
  "intranet-windows-job-runner.cs",
);
const WINDOWS_JOB_RUNNER_CARRIER_RELATIVE_PATH = path.join(
  "config",
  "intranet-opencode",
  "bin",
  "intranet-windows-job-runner.exe.hex",
);
const WINDOWS_JOB_RUNNER_EXECUTABLE_RELATIVE_PATH = path.join(
  "config",
  "intranet-opencode",
  "bin",
  "intranet-windows-job-runner.exe",
);
const WINDOWS_JOB_RUNNER_MANIFEST_RELATIVE_PATH = path.join(
  "config",
  "intranet-opencode",
  "bin",
  "intranet-windows-job-runner.manifest.json",
);
const WINDOWS_JOB_RUNNER_PRIVATE_STAGE_DIRECTORY = ".aiautotest-windows-job-runner";
const STAGE_OWNER_RELATIVE_PATH = ".aiautotest-stage-owner.json";
const RELEASE_SMOKE_FULL_PHASES = Object.freeze(["planner", "generator", "healer"]);
const RELEASE_SMOKE_FULL_EXPORT_STATES = freezeTracePairs([
  ["planner", "pending"],
  ["planner", "completed"],
  ["generator", "running"],
  ["generator", "completed"],
  ["healer", "completed"],
]);
const RELEASE_SMOKE_PLANNER_TOOLS = freezeTracePairs([
  ["planner", "planner_setup_page"],
  ["planner", "browser_snapshot"],
  ["planner", "planner_save_plan"],
]);
const RELEASE_SMOKE_FULL_TOOLS = freezeTracePairs([
  ...RELEASE_SMOKE_PLANNER_TOOLS,
  ["generator", "generator_setup_page"],
  ["generator", "browser_snapshot"],
  ["generator", "generator_read_log"],
  ["generator", "generator_write_test"],
  ["healer", "test_run"],
]);
const RELEASE_SMOKE_SCENARIO_TRACE_CONTRACT = Object.freeze([
  freezeScenarioTrace({
    scenario: "happy",
    attempt: 1,
    phases: RELEASE_SMOKE_FULL_PHASES,
    states: RELEASE_SMOKE_FULL_EXPORT_STATES,
    tools: RELEASE_SMOKE_FULL_TOOLS,
  }),
  freezeScenarioTrace({
    scenario: "recovery",
    attempt: 1,
    phases: ["planner"],
    states: [["planner", "error"]],
    tools: RELEASE_SMOKE_PLANNER_TOOLS,
  }),
  freezeScenarioTrace({
    scenario: "recovery",
    attempt: 2,
    phases: RELEASE_SMOKE_FULL_PHASES,
    states: RELEASE_SMOKE_FULL_EXPORT_STATES,
    tools: RELEASE_SMOKE_FULL_TOOLS,
  }),
  freezeScenarioTrace({
    scenario: "persistent",
    attempt: 1,
    phases: ["planner"],
    states: [["planner", "error"]],
    tools: RELEASE_SMOKE_PLANNER_TOOLS,
  }),
  freezeScenarioTrace({
    scenario: "persistent",
    attempt: 2,
    phases: ["planner"],
    states: [["planner", "error"]],
    tools: RELEASE_SMOKE_PLANNER_TOOLS,
  }),
]);

const COMMAND_OPTIONS = Object.freeze([
  "archive",
  "checksum",
  "receipt",
  "output",
]);

function freezeTracePairs(pairs) {
  return Object.freeze(pairs.map((pair) => Object.freeze([...pair])));
}

function freezeScenarioTrace({ attempt, phases, scenario, states, tools }) {
  return Object.freeze({
    attempt,
    phases: Object.freeze([...phases]),
    scenario,
    states: freezeTracePairs(states),
    tools: freezeTracePairs(tools),
  });
}

function smokeError(code, message, exitCode = 1, cause) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.code = code;
  error.exitCode = exitCode;
  return error;
}

function parseArguments(argv) {
  const [command, ...rest] = argv;
  if (command !== "run") {
    throw smokeError(
      "RELEASE_SMOKE_COMMAND_INVALID",
      "The release smoke command is invalid.",
      2,
    );
  }
  const values = {};
  for (let index = 0; index < rest.length; index += 2) {
    const option = rest[index];
    const value = rest[index + 1];
    if (!option?.startsWith("--") || value === undefined || value.startsWith("--")) {
      throw smokeError(
        "RELEASE_SMOKE_ARGUMENT_INVALID",
        "Release smoke arguments must be option/value pairs.",
        2,
      );
    }
    const key = option.slice(2);
    if (!COMMAND_OPTIONS.includes(key) || Object.hasOwn(values, key)) {
      throw smokeError(
        "RELEASE_SMOKE_ARGUMENT_INVALID",
        `Unsupported or duplicate option: ${option}`,
        2,
      );
    }
    values[key] = value;
  }
  for (const option of COMMAND_OPTIONS) {
    if (!values[option]) {
      throw smokeError(
        "RELEASE_SMOKE_ARGUMENT_INVALID",
        `Missing option: --${option}`,
        2,
      );
    }
  }
  return Object.freeze({
    archivePath: path.resolve(values.archive),
    checksumPath: path.resolve(values.checksum),
    receiptPath: path.resolve(values.receipt),
    outputPath: path.resolve(values.output),
  });
}

export async function compileReleaseSmokeOpenCode({
  driverPath,
  environment,
  outputPath,
  sourcePath,
  stagingRoot,
  stateRoot,
}) {
  if (process.platform !== "win32") {
    throw smokeError(
      "RELEASE_SMOKE_PLATFORM_UNSUPPORTED",
      "The release smoke native OpenCode fixture requires Windows.",
    );
  }
  if (!environment || typeof environment !== "object" || Array.isArray(environment)) {
    throw smokeError(
      "RELEASE_SMOKE_ENVIRONMENT_INVALID",
      "The release smoke native fixture environment is invalid.",
      2,
    );
  }
  const paths = Object.fromEntries(Object.entries({
    driverPath,
    outputPath,
    sourcePath,
    stagingRoot,
    stateRoot,
  }).map(([key, value]) => [key, requireAbsolutePath(value, key)]));
  if (path.extname(paths.outputPath).toLowerCase() !== ".exe") {
    throw smokeError(
      "RELEASE_SMOKE_NATIVE_FIXTURE_INVALID",
      "The release smoke OpenCode fixture output must be an .exe file.",
    );
  }
  await mkdir(paths.stateRoot, { recursive: true });
  const template = await readFile(paths.sourcePath, "utf8");
  const driverToken = "__AIAUTOTEST_DRIVER_PATH__";
  const stagingToken = "__AIAUTOTEST_STAGING_ROOT__";
  const stateToken = "__AIAUTOTEST_STATE_ROOT__";
  if (countOccurrences(template, driverToken) !== 1
    || countOccurrences(template, stagingToken) !== 1
    || countOccurrences(template, stateToken) !== 1) {
    throw smokeError(
      "RELEASE_SMOKE_NATIVE_FIXTURE_INVALID",
      "The release smoke OpenCode shim template is invalid.",
    );
  }
  const source = template
    .replace(driverToken, csharpString(paths.driverPath))
    .replace(stagingToken, csharpString(paths.stagingRoot))
    .replace(stateToken, csharpString(paths.stateRoot));
  const sourceBase64 = Buffer.from(source, "utf8").toString("base64");
  const outputBase64 = Buffer.from(paths.outputPath, "utf8").toString("base64");
  const powershellSource = [
    `$source = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${sourceBase64}'))`,
    `$output = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${outputBase64}'))`,
    "Add-Type -TypeDefinition $source -Language CSharp -OutputAssembly $output -OutputType ConsoleApplication | Out-Null",
  ].join("\n");
  const encodedCommand = Buffer.from(powershellSource, "utf16le").toString("base64");
  const result = await runProcess({
    command: "powershell.exe",
    args: [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy", "Bypass",
      "-EncodedCommand", encodedCommand,
    ],
    cwd: path.dirname(paths.outputPath),
    env: environment,
    maxOutputBytes: 1024 * 1024,
  });
  if (result.exitCode !== 0) {
    throw smokeError(
      "RELEASE_SMOKE_NATIVE_FIXTURE_COMPILE_FAILED",
      "The release smoke native OpenCode fixture could not be compiled.",
    );
  }
  return Object.freeze({ outputPath: paths.outputPath, stateRoot: paths.stateRoot });
}

function requireAbsolutePath(value, label) {
  if (typeof value !== "string" || !path.isAbsolute(value)) {
    throw smokeError(
      "RELEASE_SMOKE_PATH_INVALID",
      `The ${label} path must be absolute.`,
      2,
    );
  }
  return path.resolve(value);
}

function countOccurrences(value, token) {
  return value.split(token).length - 1;
}

function csharpString(value) {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

function runProcess({ command, args, cwd, env, maxOutputBytes, timeoutMs = 60_000 }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    const stdout = [];
    const stderr = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let overflow = false;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, timeoutMs);
    timer.unref();
    child.stdout.on("data", (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > maxOutputBytes) {
        overflow = true;
        child.kill("SIGTERM");
      }
      else stdout.push(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderrBytes += chunk.length;
      if (stderrBytes > maxOutputBytes) {
        overflow = true;
        child.kill("SIGTERM");
      }
      else stderr.push(chunk);
    });
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("close", (exitCode, signal) => {
      clearTimeout(timer);
      if (overflow) {
        reject(smokeError(
          "RELEASE_SMOKE_PROCESS_OUTPUT_LIMIT_EXCEEDED",
          "A release smoke child process exceeded its output limit.",
        ));
        return;
      }
      if (timedOut) {
        reject(smokeError(
          "RELEASE_SMOKE_PROCESS_TIMEOUT",
          "A release smoke child process exceeded its time limit.",
        ));
        return;
      }
      resolve(Object.freeze({
        exitCode: Number.isInteger(exitCode) ? exitCode : 1,
        signal,
        stderr: Buffer.concat(stderr).toString("utf8"),
        stdout: Buffer.concat(stdout).toString("utf8"),
      }));
    });
  });
}

export async function runPublicGenerationCanary({
  controlBaseUrl,
  onExchange,
  targetBaseUrl,
  projectId = "project-local",
}) {
  const controlUrl = requireLoopbackHttpUrl(controlBaseUrl, "controlBaseUrl");
  const targetUrl = requireLoopbackHttpUrl(targetBaseUrl, "targetBaseUrl");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/u.test(String(projectId || ""))) {
    throw smokeError("RELEASE_SMOKE_HTTP_INPUT_INVALID", "The release smoke project id is invalid.");
  }
  if (onExchange !== undefined && typeof onExchange !== "function") {
    throw smokeError(
      "RELEASE_SMOKE_HTTP_INPUT_INVALID",
      "The release smoke HTTP exchange observer is invalid.",
      2,
    );
  }
  const request = async (pathname, {
    body,
    idempotencyKey,
    method = "GET",
  } = {}) => {
    const result = await requestJson(controlUrl, pathname, {
      body,
      headers: {
        Accept: "application/json",
        "X-AIAUTOTEST-ACTOR": "local-operator",
        "X-AIAUTOTEST-PROJECT": projectId,
        ...(idempotencyKey ? {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        } : {}),
      },
      method,
    });
    await onExchange?.(Object.freeze({
      method,
      pathname,
      responseCode: /^[A-Z][A-Z0-9_]{0,127}$/u.test(String(result.body?.code || ""))
        ? result.body.code
        : null,
      status: result.status,
    }));
    return result;
  };

  const target = await request("/api/intranet/generation/target", {
    body: { baseUrl: targetUrl.href },
    idempotencyKey: "release-smoke-target-0001",
    method: "POST",
  });
  assertHttp(target, 200, "RELEASE_SMOKE_TARGET_FAILED");
  const preflight = await request("/api/intranet/generation/preflight", {
    idempotencyKey: "release-smoke-preflight-0001",
    method: "POST",
  });
  assertHttp(preflight, 200, "RELEASE_SMOKE_PREFLIGHT_FAILED");
  if (preflight.body?.ready !== true) {
    throw smokeError("RELEASE_SMOKE_PREFLIGHT_NOT_READY", "The installed generation runtime is not ready.");
  }

  const happy = await runGenerationScenario({
    request,
    suffix: "happy",
    scenario: "Verify one neutral loopback interaction.",
    value: "release-smoke-happy",
  });
  const candidate = requireReleaseSmokeCandidate(happy);

  const recovery = await runGenerationScenario({
    request,
    suffix: "recovery",
    scenario: "RELEASE_SMOKE_EXPORT_ERROR_ONCE: recover a legal Planner setup ToolPart error in one fresh stage.",
    value: "release-smoke-recovery",
  });
  const recoveredCandidate = requireReleaseSmokeCandidate(recovery);

  const negative = await runGenerationScenario({
    request,
    suffix: "persistent",
    scenario: "RELEASE_SMOKE_EXPORT_ERROR_PERSISTENT: preserve a Planner setup ToolPart error across recovery.",
    value: "release-smoke-persistent",
  });
  if (
    negative.generated.status !== 502
    || negative.generated.body?.code !== "GENERATION_TARGET_BOOTSTRAP_FAILED"
    || negative.generated.body?.details?.role !== "planner"
    || negative.generated.body?.details?.recoveryAttempted !== true
    || negative.generated.body?.details?.roleAttempt !== 2
    || negative.generated.body?.details?.downstreamRolesStarted !== 0
  ) throw smokeError(
    "RELEASE_SMOKE_NEGATIVE_CONTROL_FAILED",
    "The persistent Planner bootstrap error was not classified by the public HTTP contract.",
  );
  const negativeVersions = await request(
    `/api/intranet/tasks/${encodeURIComponent(negative.task.id)}/script-versions`,
  );
  assertHttp(negativeVersions, 200, "RELEASE_SMOKE_NEGATIVE_CONTROL_FAILED");
  if (!Array.isArray(negativeVersions.body?.scriptVersions)
    || negativeVersions.body.scriptVersions.length !== 0) {
    throw smokeError(
      "RELEASE_SMOKE_NEGATIVE_CONTROL_FAILED",
      "The failed generation unexpectedly created a ScriptVersion.",
    );
  }

  return Object.freeze({
    targetStatus: target.status,
    preflightStatus: preflight.status,
    happy: Object.freeze({
      taskId: happy.task.id,
      generateStatus: happy.generated.status,
      scriptVersionId: candidate.id,
      scriptVersionDigest: candidate.digest,
      specPath: candidate.spec.path,
      specDigest: rawSha256(candidate.spec.content),
    }),
    recovery: Object.freeze({
      taskId: recovery.task.id,
      generateStatus: recovery.generated.status,
      scriptVersionId: recoveredCandidate.id,
      scriptVersionDigest: recoveredCandidate.digest,
      specPath: recoveredCandidate.spec.path,
      specDigest: rawSha256(recoveredCandidate.spec.content),
    }),
    negative: Object.freeze({
      taskId: negative.task.id,
      generateStatus: negative.generated.status,
      errorCode: negative.generated.body.code,
      scriptVersionCount: negativeVersions.body.scriptVersions.length,
    }),
  });
}

function requireReleaseSmokeCandidate(scenario) {
  assertHttp(scenario.generated, 201, "RELEASE_SMOKE_GENERATION_FAILED");
  const candidate = scenario.generated.body?.scriptVersion;
  if (
    candidate?.status !== "candidate"
    || !/^SCRIPT-[A-Z0-9][A-Z0-9._-]{5,79}$/u.test(String(candidate.id || ""))
    || !/^[a-f0-9]{64}$/u.test(String(candidate.digest || ""))
    || candidate.spec?.path !== `tests/generated/${scenario.task.id}.spec.ts`
    || typeof candidate.spec?.content !== "string"
    || candidate.spec.content.length === 0
  ) throw smokeError("RELEASE_SMOKE_CANDIDATE_INVALID", "The generated candidate is invalid.");
  return candidate;
}

async function runGenerationScenario({ request, scenario, suffix, value }) {
  const created = await request("/api/intranet/tasks", {
    body: { title: `Release smoke ${suffix}`, scenario },
    idempotencyKey: `release-smoke-${suffix}-task-0001`,
    method: "POST",
  });
  assertHttp(created, 201, "RELEASE_SMOKE_TASK_CREATE_FAILED");
  const task = created.body?.task;
  if (!task?.id || !Number.isSafeInteger(task.version) || !/^[a-f0-9]{64}$/u.test(String(task.digest || ""))) {
    throw smokeError("RELEASE_SMOKE_TASK_INVALID", "The release smoke task response is invalid.");
  }
  const saved = await request("/api/intranet/datasets", {
    body: {
      name: `release-smoke-${suffix}-data`,
      jsonText: JSON.stringify({
        records: [{ name: "primary", enabled: true, data: { value } }],
      }),
    },
    idempotencyKey: `release-smoke-${suffix}-dataset-0001`,
    method: "POST",
  });
  assertHttp(saved, 201, "RELEASE_SMOKE_DATASET_CREATE_FAILED");
  const dataset = saved.body?.dataset;
  if (!dataset?.id
    || !Number.isSafeInteger(dataset.version)
    || !/^[a-f0-9]{64}$/u.test(String(dataset.digest || ""))) {
    throw smokeError("RELEASE_SMOKE_DATASET_INVALID", "The release smoke dataset response is invalid.");
  }
  const bound = await request(`/api/intranet/tasks/${encodeURIComponent(task.id)}/bind-dataset`, {
    body: {
      expectedTaskVersion: task.version,
      datasetId: dataset.id,
      datasetVersion: dataset.version,
      datasetDigest: dataset.digest,
    },
    idempotencyKey: `release-smoke-${suffix}-bind-0001`,
    method: "POST",
  });
  assertHttp(bound, 200, "RELEASE_SMOKE_DATASET_BIND_FAILED");
  const boundTask = bound.body?.task;
  if (!boundTask?.id
    || !Number.isSafeInteger(boundTask.version)
    || !/^[a-f0-9]{64}$/u.test(String(boundTask.digest || ""))) {
    throw smokeError("RELEASE_SMOKE_TASK_INVALID", "The bound release smoke task is invalid.");
  }
  const taskPreflight = await request(
    `/api/intranet/tasks/${encodeURIComponent(task.id)}/preflight`,
  );
  assertHttp(taskPreflight, 200, "RELEASE_SMOKE_TASK_PREFLIGHT_FAILED");
  const profile = taskPreflight.body?.generation?.profiles?.[0];
  if (taskPreflight.body?.generationReady !== true
    || !profile?.id
    || !Number.isSafeInteger(profile.version)
    || !/^[a-f0-9]{64}$/u.test(String(profile.digest || ""))) {
    throw smokeError("RELEASE_SMOKE_TASK_PREFLIGHT_FAILED", "The release smoke task is not generation-ready.");
  }
  const generated = await request(`/api/intranet/tasks/${encodeURIComponent(task.id)}/generate`, {
    body: {
      expectedTaskVersion: boundTask.version,
      expectedTaskDigest: boundTask.digest,
      profileRef: { id: profile.id, version: profile.version, digest: profile.digest },
    },
    idempotencyKey: `release-smoke-${suffix}-generate-0001`,
    method: "POST",
  });
  return Object.freeze({ generated, task: boundTask });
}

async function requestJson(baseUrl, pathname, { body, headers, method }) {
  let response;
  try {
    response = await fetch(new URL(pathname, baseUrl), {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers,
      method,
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    throw smokeError(
      "RELEASE_SMOKE_HTTP_UNAVAILABLE",
      "The installed control center HTTP endpoint is unavailable.",
      1,
      error,
    );
  }
  let responseBody;
  try {
    const source = await response.text();
    if (Buffer.byteLength(source, "utf8") > 4 * 1024 * 1024) throw new Error("response too large");
    responseBody = JSON.parse(source);
  } catch (error) {
    throw smokeError(
      "RELEASE_SMOKE_HTTP_RESPONSE_INVALID",
      "The installed control center emitted an invalid JSON response.",
      1,
      error,
    );
  }
  return Object.freeze({ body: responseBody, status: response.status });
}

function assertHttp(result, expectedStatus, code) {
  if (result.status !== expectedStatus || result.body?.ok === false) {
    throw smokeError(code, "The installed control center rejected a release smoke operation.");
  }
}

function requireLoopbackHttpUrl(value, label) {
  let parsed;
  try {
    parsed = new URL(String(value || ""));
  } catch (error) {
    throw smokeError("RELEASE_SMOKE_HTTP_INPUT_INVALID", `The ${label} URL is invalid.`, 2, error);
  }
  if (parsed.protocol !== "http:"
    || !new Set(["127.0.0.1", "::1"]).has(parsed.hostname)
    || parsed.username
    || parsed.password
    || parsed.hash) {
    throw smokeError("RELEASE_SMOKE_HTTP_INPUT_INVALID", `The ${label} URL must be loopback HTTP.`, 2);
  }
  return parsed;
}

function rawSha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export async function verifyReleaseSmokeStagedMcpBinding({
  environment = process.env,
  isProcessAlive = defaultIsProcessAlive,
  processPath = process.execPath,
  stageDirectory,
}) {
  if (!environment || typeof environment !== "object" || Array.isArray(environment)
    || typeof isProcessAlive !== "function") {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The release smoke MCP binding inputs are invalid.",
      2,
    );
  }
  const stage = requireAbsolutePath(stageDirectory, "generation stage");
  const stagingRoot = requireEnvironmentPath(
    environment,
    "AIAUTOTEST_RELEASE_SMOKE_STAGING_ROOT",
  );
  const nodePath = requireEnvironmentPath(environment, "AIAUTOTEST_NODE_PATH");
  const releaseRoot = path.dirname(path.dirname(path.dirname(nodePath)));
  const expected = Object.freeze({
    browserPath: path.join(releaseRoot, "runtime", "playwright-browsers"),
    configPath: path.join(stage, "opencode.json"),
    installedLauncherPath: path.join(releaseRoot, MCP_LAUNCHER_RELATIVE_PATH),
    installedJobRunnerSourcePath: path.join(releaseRoot, WINDOWS_JOB_RUNNER_SOURCE_RELATIVE_PATH),
    installedJobRunnerCarrierPath: path.join(
      releaseRoot,
      WINDOWS_JOB_RUNNER_CARRIER_RELATIVE_PATH,
    ),
    installedJobRunnerManifestPath: path.join(
      releaseRoot,
      WINDOWS_JOB_RUNNER_MANIFEST_RELATIVE_PATH,
    ),
    launcherPath: path.join(stage, MCP_LAUNCHER_RELATIVE_PATH),
    launcherDirectory: path.dirname(path.join(stage, MCP_LAUNCHER_RELATIVE_PATH)),
    jobRunnerExecutablePath: path.join(stage, WINDOWS_JOB_RUNNER_EXECUTABLE_RELATIVE_PATH),
    jobRunnerCarrierPath: path.join(stage, WINDOWS_JOB_RUNNER_CARRIER_RELATIVE_PATH),
    jobRunnerManifestPath: path.join(stage, WINDOWS_JOB_RUNNER_MANIFEST_RELATIVE_PATH),
    jobRunnerPrivateDirectory: path.join(stage, WINDOWS_JOB_RUNNER_PRIVATE_STAGE_DIRECTORY),
    mcpOutputPath: path.join(stage, ".playwright-mcp"),
    nodeModulesRoot: path.join(releaseRoot, "node_modules"),
    nodePath: path.join(releaseRoot, "runtime", "node", "node.exe"),
    playwrightCliPath: path.join(releaseRoot, "node_modules", "@playwright", "test", "cli.js"),
  });
  await Promise.all([
    assertRealDirectory(stagingRoot, "RELEASE_SMOKE_MCP_BINDING_INVALID"),
    assertRealDirectory(stage, "RELEASE_SMOKE_MCP_BINDING_INVALID"),
  ]);
  if (!/^generation-[a-zA-Z0-9_-]{6,128}$/u.test(path.basename(stage))
    || !pathsEqual(path.dirname(stage), stagingRoot)
    || !isStrictlyInside(stagingRoot, stage)
    || pathsOverlap(stagingRoot, releaseRoot)
    || pathsOverlap(stage, releaseRoot)
    || !pathsEqual(nodePath, expected.nodePath)
    || !pathsEqual(processPath, expected.nodePath)
    || !pathsEqual(environment.AIAUTOTEST_MCP_LAUNCHER_PATH, expected.launcherPath)
    || !pathsEqual(environment.AIAUTOTEST_PLAYWRIGHT_CLI_PATH, expected.playwrightCliPath)
    || !pathsEqual(environment.NODE_PATH, expected.nodeModulesRoot)
    || !pathsEqual(environment.PLAYWRIGHT_BROWSERS_PATH, expected.browserPath)
    || !pathsEqual(environment.OPENCODE_CONFIG, expected.configPath)
    || !pathsEqual(environment.AIAUTOTEST_MCP_OUTPUT_DIR, expected.mcpOutputPath)) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The release smoke MCP tooling is not bound to one private generation stage.",
    );
  }
  await Promise.all([
    assertRealDirectory(expected.launcherDirectory, "RELEASE_SMOKE_MCP_BINDING_INVALID"),
    assertRealDirectory(
      expected.jobRunnerPrivateDirectory,
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
    ),
    assertRealDirectory(expected.mcpOutputPath, "RELEASE_SMOKE_MCP_BINDING_INVALID"),
  ]);
  await Promise.all([
    assertPathAbsent(
      path.join(releaseRoot, WINDOWS_JOB_RUNNER_EXECUTABLE_RELATIVE_PATH),
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
    ),
    assertPathAbsent(expected.jobRunnerCarrierPath, "RELEASE_SMOKE_MCP_BINDING_INVALID"),
    assertPathAbsent(
      path.join(expected.jobRunnerPrivateDirectory, path.basename(WINDOWS_JOB_RUNNER_CARRIER_RELATIVE_PATH)),
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
    ),
  ]);
  const privateRunnerNames = (await readdir(expected.jobRunnerPrivateDirectory)).sort();
  if (canonicalJson(privateRunnerNames) !== canonicalJson([
    path.basename(WINDOWS_JOB_RUNNER_EXECUTABLE_RELATIVE_PATH),
    path.basename(WINDOWS_JOB_RUNNER_MANIFEST_RELATIVE_PATH),
  ].sort())) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The private Windows Job Runner stage closure is invalid.",
    );
  }
  const launcherNames = (await readdir(expected.launcherDirectory)).sort();
  if (canonicalJson(launcherNames) !== canonicalJson([
    path.basename(MCP_LAUNCHER_RELATIVE_PATH),
    path.basename(WINDOWS_JOB_RUNNER_EXECUTABLE_RELATIVE_PATH),
    path.basename(WINDOWS_JOB_RUNNER_MANIFEST_RELATIVE_PATH),
  ].sort())) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The staged launcher closure is invalid.",
    );
  }

  const ownerBytes = await readRegularNoLinkFile(
    path.join(stage, STAGE_OWNER_RELATIVE_PATH),
    { code: "RELEASE_SMOKE_MCP_BINDING_INVALID", maxBytes: 4096 },
  );
  let owner;
  try {
    owner = JSON.parse(ownerBytes.toString("utf8"));
  } catch (error) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The release smoke generation stage owner is invalid.",
      1,
      error,
    );
  }
  const createdAtMs = Date.parse(String(owner?.createdAt || ""));
  let ownerProcessAlive = false;
  try {
    ownerProcessAlive = owner?.pid > 0 && await isProcessAlive(owner.pid);
  } catch {
    ownerProcessAlive = false;
  }
  if (!hasExactKeys(owner, ["createdAt", "kind", "ownerToken", "pid", "schemaVersion"])
    || owner.schemaVersion !== "intranet-opencode-stage-owner.v1"
    || owner.kind !== "generation"
    || !Number.isSafeInteger(owner.pid)
    || owner.pid <= 0
    || !Number.isFinite(createdAtMs)
    || new Date(createdAtMs).toISOString() !== owner.createdAt
    || !/^[a-f0-9]{64}$/u.test(String(owner.ownerToken || ""))
    || !ownerProcessAlive) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The release smoke generation stage owner is invalid.",
    );
  }

  const [
    installedLauncher,
    installedJobRunnerSource,
    installedJobRunnerCarrier,
    installedJobRunnerManifest,
  ] = await Promise.all([
    readRegularNoLinkFile(expected.installedLauncherPath, {
      code: "RELEASE_SMOKE_MCP_BINDING_INVALID",
      maxBytes: 1024 * 1024,
    }),
    readRegularNoLinkFile(expected.installedJobRunnerSourcePath, {
      code: "RELEASE_SMOKE_MCP_BINDING_INVALID",
      maxBytes: 1024 * 1024,
    }),
    readRegularNoLinkFile(expected.installedJobRunnerCarrierPath, {
      code: "RELEASE_SMOKE_MCP_BINDING_INVALID",
      maxBytes: 1024 * 1024,
    }),
    readRegularNoLinkFile(expected.installedJobRunnerManifestPath, {
      code: "RELEASE_SMOKE_MCP_BINDING_INVALID",
      maxBytes: 16 * 1024,
    }),
  ]);
  const installedLauncherSha256 = rawSha256(installedLauncher);
  const installedJobRunnerManifestSha256 = rawSha256(installedJobRunnerManifest);
  const installedJobRunnerExecutable = decodeWindowsJobRunnerCarrier(installedJobRunnerCarrier);
  if (!installedJobRunnerExecutable) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The installed Windows Job Runner carrier is invalid.",
    );
  }
  const [manifestBytes, supportedBytes] = await Promise.all([
    readRegularNoLinkFile(path.join(releaseRoot, "release", "payload-manifest.json"), {
      code: "RELEASE_SMOKE_MCP_BINDING_INVALID",
      maxBytes: 8 * 1024 * 1024,
    }),
    readRegularNoLinkFile(path.join(
      releaseRoot,
      "config",
      "intranet-opencode-supported-combinations.json",
    ), {
      code: "RELEASE_SMOKE_MCP_BINDING_INVALID",
      maxBytes: 1024 * 1024,
    }),
  ]);
  let manifest;
  let jobRunnerManifest;
  let supported;
  try {
    manifest = JSON.parse(manifestBytes.toString("utf8"));
    jobRunnerManifest = JSON.parse(installedJobRunnerManifest.toString("utf8"));
    supported = JSON.parse(supportedBytes.toString("utf8"));
  } catch (error) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The release smoke MCP binding metadata is invalid.",
      1,
      error,
    );
  }
  const requiredInstalledFiles = [
    [MCP_LAUNCHER_RELATIVE_PATH, installedLauncher],
    [WINDOWS_JOB_RUNNER_SOURCE_RELATIVE_PATH, installedJobRunnerSource],
    [WINDOWS_JOB_RUNNER_CARRIER_RELATIVE_PATH, installedJobRunnerCarrier],
    [WINDOWS_JOB_RUNNER_MANIFEST_RELATIVE_PATH, installedJobRunnerManifest],
  ];
  const manifestEntries = requiredInstalledFiles.map(([relativePath, bytes]) => {
    const matches = Array.isArray(manifest?.files)
      ? manifest.files.filter(({ path: filePath }) => (
        filePath === relativePath.replaceAll("\\", "/")
      ))
      : [];
    return Object.freeze({ bytes, matches });
  });
  const combination = supported?.combinations?.[0];
  if (manifest?.schemaVersion !== "intranet-release-payload-manifest.v1"
    || manifestEntries.some(({ bytes, matches }) => (
      matches.length !== 1
      || !Number.isSafeInteger(matches[0]?.size)
      || matches[0].size <= 0
      || !/^[a-f0-9]{64}$/u.test(String(matches[0]?.sha256 || ""))
      || bytes.length !== matches[0].size
      || rawSha256(bytes) !== matches[0].sha256
    ))
    || supported?.schemaVersion !== "intranet-opencode-supported-combinations.v1"
    || !Array.isArray(supported.combinations)
    || supported.combinations.length !== 1
    || !/^[a-f0-9]{64}$/u.test(String(combination?.mcpLauncherDigest || ""))
    || installedLauncherSha256 !== combination.mcpLauncherDigest
    || !/^[a-f0-9]{64}$/u.test(String(combination?.windowsJobRunnerManifestDigest || ""))
    || installedJobRunnerManifestSha256 !== combination.windowsJobRunnerManifestDigest
    || combination.windowsJobRunnerContractVersion !== jobRunnerManifest?.protocolVersion
    || !isValidWindowsJobRunnerManifest({
      carrierBytes: installedJobRunnerCarrier,
      executableBytes: installedJobRunnerExecutable,
      manifest: jobRunnerManifest,
      manifestBytes: installedJobRunnerManifest,
      sourceBytes: installedJobRunnerSource,
    })) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The installed MCP launcher does not match the release identity.",
    );
  }
  const [
    stagedLauncher,
    stagedJobRunnerExecutable,
    stagedJobRunnerManifest,
    privateJobRunnerExecutable,
    privateJobRunnerManifest,
    configBytes,
  ] = await Promise.all([
    readRegularNoLinkFile(expected.launcherPath, {
      code: "RELEASE_SMOKE_MCP_BINDING_INVALID",
      maxBytes: 1024 * 1024,
    }),
    readRegularNoLinkFile(expected.jobRunnerExecutablePath, {
      code: "RELEASE_SMOKE_MCP_BINDING_INVALID",
      maxBytes: 1024 * 1024,
    }),
    readRegularNoLinkFile(expected.jobRunnerManifestPath, {
      code: "RELEASE_SMOKE_MCP_BINDING_INVALID",
      maxBytes: 16 * 1024,
    }),
    readRegularNoLinkFile(
      path.join(
        expected.jobRunnerPrivateDirectory,
        path.basename(WINDOWS_JOB_RUNNER_EXECUTABLE_RELATIVE_PATH),
      ),
      { code: "RELEASE_SMOKE_MCP_BINDING_INVALID", maxBytes: 1024 * 1024 },
    ),
    readRegularNoLinkFile(
      path.join(
        expected.jobRunnerPrivateDirectory,
        path.basename(WINDOWS_JOB_RUNNER_MANIFEST_RELATIVE_PATH),
      ),
      { code: "RELEASE_SMOKE_MCP_BINDING_INVALID", maxBytes: 16 * 1024 },
    ),
    readRegularNoLinkFile(expected.configPath, {
      code: "RELEASE_SMOKE_MCP_BINDING_INVALID",
      maxBytes: 1024 * 1024,
    }),
  ]);
  const stagedLauncherSha256 = rawSha256(stagedLauncher);
  if (stagedLauncher.length !== installedLauncher.length
    || stagedLauncherSha256 !== installedLauncherSha256
    || !stagedJobRunnerExecutable.equals(installedJobRunnerExecutable)
    || !stagedJobRunnerManifest.equals(installedJobRunnerManifest)
    || !privateJobRunnerExecutable.equals(stagedJobRunnerExecutable)
    || !privateJobRunnerManifest.equals(stagedJobRunnerManifest)) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The staged MCP launcher is not an exact copy of the installed release asset.",
    );
  }
  let config;
  try {
    config = JSON.parse(configBytes.toString("utf8"));
  } catch (error) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The staged MCP command is invalid.",
      1,
      error,
    );
  }
  const configured = config?.mcp?.["playwright-test"]?.command;
  if (!Array.isArray(configured) || configured.length !== 5) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The staged MCP command is invalid.",
    );
  }
  const command = configured.map((value) => {
    const match = String(value).match(/^\{env:([A-Z][A-Z0-9_]*)\}$/u);
    return match ? String(environment[match[1]] || "") : String(value);
  });
  const expectedCommand = [
    expected.nodePath,
    expected.launcherPath,
    expected.nodePath,
    expected.playwrightCliPath,
    "run-test-mcp-server",
  ];
  if (!command.slice(0, 4).every(path.isAbsolute)
    || command.slice(0, 4).some((value, index) => !pathsEqual(value, expectedCommand[index]))
    || command[4] !== expectedCommand[4]) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The staged MCP command binding drifted.",
    );
  }
  const launcherSource = stagedLauncher.toString("utf8");
  const headless = /\[trustedCli,\s*serverCommand,\s*"--headless"\]/u.test(launcherSource);
  const launcherJobRunnerManifestPins = [...launcherSource.matchAll(
    /const WINDOWS_JOB_MANIFEST_SHA256 = "([a-f0-9]{64})";/gu,
  )];
  const launcherJobRunnerManifestDigest = launcherJobRunnerManifestPins.length === 1
    ? launcherJobRunnerManifestPins[0][1]
    : "";
  if (!headless || launcherJobRunnerManifestDigest !== rawSha256(installedJobRunnerManifest)) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The staged MCP launcher is not headless-bound.",
    );
  }
  return Object.freeze({
    browserPath: expected.browserPath,
    command: Object.freeze(expectedCommand),
    configPath: expected.configPath,
    headless,
    installedJobRunnerCarrierPath: expected.installedJobRunnerCarrierPath,
    installedJobRunnerCarrierSha256: rawSha256(installedJobRunnerCarrier),
    installedJobRunnerManifestPath: expected.installedJobRunnerManifestPath,
    installedJobRunnerManifestSha256,
    installedJobRunnerSourcePath: expected.installedJobRunnerSourcePath,
    installedJobRunnerSourceSha256: rawSha256(installedJobRunnerSource),
    installedLauncherBytes: installedLauncher.length,
    installedLauncherPath: expected.installedLauncherPath,
    installedLauncherSha256,
    installedReleaseRoot: releaseRoot,
    launcherBytes: stagedLauncher.length,
    launcherPath: expected.launcherPath,
    launcherSha256: stagedLauncherSha256,
    jobRunnerExecutablePath: expected.jobRunnerExecutablePath,
    jobRunnerExecutableSha256: rawSha256(stagedJobRunnerExecutable),
    jobRunnerManifestPath: expected.jobRunnerManifestPath,
    jobRunnerManifestSha256: rawSha256(stagedJobRunnerManifest),
    jobRunnerPrivateDirectory: expected.jobRunnerPrivateDirectory,
    jobRunnerPrivateExecutableSha256: rawSha256(privateJobRunnerExecutable),
    jobRunnerPrivateManifestSha256: rawSha256(privateJobRunnerManifest),
    mcpOutputPath: expected.mcpOutputPath,
    nodeModulesRoot: expected.nodeModulesRoot,
    nodePath: expected.nodePath,
    nodePathMatchesProcess: true,
    ownerDigest: rawSha256(ownerBytes),
    ownerPid: owner.pid,
    ownerValid: true,
    playwrightCliPath: expected.playwrightCliPath,
    stageDirectory: stage,
    supportedLauncherSha256: combination.mcpLauncherDigest,
  });
}

function isValidWindowsJobRunnerManifest({
  carrierBytes,
  executableBytes,
  manifest,
  manifestBytes,
  sourceBytes,
}) {
  let source;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(sourceBytes);
  } catch {
    return false;
  }
  return Boolean(source)
    && !sourceBytes.includes(0x0d)
    && manifestBytes.equals(Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8"))
    && hasExactKeys(manifest, [
      "carrier",
      "compiler",
      "executable",
      "minimumWindows",
      "normalizer",
      "protocolVersion",
      "schemaVersion",
      "source",
    ])
    && manifest.schemaVersion === "intranet-windows-job-runner-manifest.v2"
    && manifest.protocolVersion === "intranet-windows-job-runner.v1"
    && hasExactKeys(manifest.minimumWindows, ["build", "jobListAttribute"])
    && manifest.minimumWindows.build === 14393
    && manifest.minimumWindows.jobListAttribute === "PROC_THREAD_ATTRIBUTE_JOB_LIST"
    && hasExactKeys(manifest.source, ["bytes", "path", "sha256"])
    && manifest.source.path === "intranet-windows-job-runner.cs"
    && manifest.source.bytes === sourceBytes.length
    && manifest.source.sha256 === rawSha256(sourceBytes)
    && hasExactKeys(manifest.carrier, ["bytes", "encoding", "path", "sha256"])
    && manifest.carrier.path === "intranet-windows-job-runner.exe.hex"
    && manifest.carrier.bytes === carrierBytes.length
    && manifest.carrier.sha256 === rawSha256(carrierBytes)
    && manifest.carrier.encoding === "lowercase-hex-lf-utf8.v1"
    && hasExactKeys(manifest.executable, [
      "architecture",
      "bytes",
      "path",
      "peMachine",
      "runtime",
      "sha256",
    ])
    && manifest.executable.path === "intranet-windows-job-runner.exe"
    && manifest.executable.bytes === executableBytes.length
    && manifest.executable.sha256 === rawSha256(executableBytes)
    && manifest.executable.peMachine === "0x8664"
    && manifest.executable.architecture === "x64"
    && manifest.executable.runtime === "netfx4"
    && isValidWindowsJobRunnerCompiler(manifest.compiler)
    && hasExactKeys(manifest.normalizer, ["bytes", "path", "policy", "sha256"])
    && manifest.normalizer.path === "scripts/intranet-windows-job-runner-build.mjs"
    && Number.isSafeInteger(manifest.normalizer.bytes)
    && manifest.normalizer.bytes > 0
    && /^[a-f0-9]{64}$/u.test(String(manifest.normalizer.sha256 || ""))
    && manifest.normalizer.policy === "pe-coff-timestamp-zero-and-module-mvid-zero.v1"
    && isPe32PlusAmd64Executable(executableBytes);
}

function decodeWindowsJobRunnerCarrier(carrierBytes) {
  let encoded;
  try {
    encoded = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(carrierBytes);
  } catch {
    return null;
  }
  if (!Buffer.from(encoded, "utf8").equals(carrierBytes)
    || !/^(?:[a-f0-9]{2})+\n$/u.test(encoded)) return null;
  return Buffer.from(encoded.slice(0, -1), "hex");
}

function isValidWindowsJobRunnerCompiler(value) {
  if (!hasExactKeys(value, ["arguments", "fileVersion", "path", "sha256"])
    || value.path !== "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    || typeof value.fileVersion !== "string"
    || value.fileVersion.length < 1
    || value.fileVersion.length > 256
    || /[\p{Cc}]/u.test(value.fileVersion)
    || !/^[a-f0-9]{64}$/u.test(String(value.sha256 || ""))
    || !Array.isArray(value.arguments)
    || value.arguments.length < 1
    || value.arguments.length > 32
    || value.arguments.some((argument) => (
      typeof argument !== "string"
      || argument.length < 1
      || Buffer.byteLength(argument, "utf8") > 1024
      || /[\p{Cc}]/u.test(argument)
      || /^(?:[a-zA-Z]:[\\/]|\\\\)/u.test(argument)
    ))) return false;
  const normalizedArguments = value.arguments.map((argument) => argument.toLowerCase());
  return normalizedArguments.includes("/target:exe")
    && normalizedArguments.includes("/platform:x64")
    && value.arguments.filter((argument) => argument.includes("<source>")).length === 1
    && value.arguments.filter((argument) => argument.includes("<build-root>")).length >= 1;
}

function isPe32PlusAmd64Executable(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 256
    || bytes[0] !== 0x4d || bytes[1] !== 0x5a) return false;
  const peOffset = bytes.readUInt32LE(0x3c);
  const optionalHeaderSize = peOffset <= bytes.length - 24
    ? bytes.readUInt16LE(peOffset + 20)
    : 0;
  const characteristics = peOffset <= bytes.length - 24
    ? bytes.readUInt16LE(peOffset + 22)
    : 0;
  return peOffset >= 0x40
    && peOffset <= bytes.length - 26
    && bytes[peOffset] === 0x50
    && bytes[peOffset + 1] === 0x45
    && bytes[peOffset + 2] === 0
    && bytes[peOffset + 3] === 0
    && bytes.readUInt16LE(peOffset + 4) === 0x8664
    && bytes.readUInt16LE(peOffset + 6) >= 1
    && bytes.readUInt32LE(peOffset + 8) === 0
    && optionalHeaderSize >= 0xf0
    && peOffset + 24 + optionalHeaderSize <= bytes.length
    && (characteristics & 0x0002) !== 0
    && (characteristics & 0x2000) === 0
    && bytes.readUInt16LE(peOffset + 24) === 0x20b;
}

export function verifyReleaseSmokeTraceStageBindings({
  connections,
  expectedOwnerPid,
  expectedStagingRoot,
  installedReleaseRoot,
}) {
  const stagingRoot = requireAbsolutePath(expectedStagingRoot, "OpenCode staging root");
  const releaseRoot = requireAbsolutePath(installedReleaseRoot, "installed release root");
  const expectedStagePhases = RELEASE_SMOKE_SCENARIO_TRACE_CONTRACT.map(({ phases }) => phases);
  if (!Array.isArray(connections)
    || connections.length !== expectedStagePhases.flat().length
    || !Number.isSafeInteger(expectedOwnerPid)
    || expectedOwnerPid <= 0) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_INCOMPLETE",
      "The release smoke generation stage evidence is invalid.",
    );
  }
  for (const connection of connections) {
    const stage = String(connection?.stageDirectory || "");
    if (!path.isAbsolute(stage)
      || !/^generation-[a-zA-Z0-9_-]{6,128}$/u.test(path.basename(stage))
      || !isStrictlyInside(stagingRoot, stage)
      || !pathsEqual(path.dirname(stage), stagingRoot)
      || pathsOverlap(stage, releaseRoot)
      || connection.ownerValid !== true
      || connection.ownerPid !== expectedOwnerPid
      || !/^[a-f0-9]{64}$/u.test(String(connection.ownerDigest || ""))
      || !/^[a-f0-9]{64}$/u.test(String(connection.launcherSha256 || ""))
      || !/^[a-f0-9]{64}$/u.test(String(connection.installedLauncherSha256 || ""))
      || !/^[a-f0-9]{64}$/u.test(String(connection.supportedLauncherSha256 || ""))
      || connection.launcherSha256 !== connection.installedLauncherSha256
      || connection.launcherSha256 !== connection.supportedLauncherSha256
      || !pathsEqual(connection.launcherPath, path.join(stage, MCP_LAUNCHER_RELATIVE_PATH))
      || !pathsEqual(connection.configPath, path.join(stage, "opencode.json"))
      || !pathsEqual(connection.mcpOutputPath, path.join(stage, ".playwright-mcp"))) {
      throw smokeError(
        "RELEASE_SMOKE_MCP_INCOMPLETE",
        "The release smoke MCP trace escaped its private generation stage.",
      );
    }
  }
  const stages = [];
  let connectionOffset = 0;
  for (const phases of expectedStagePhases) {
    const stageConnections = connections.slice(connectionOffset, connectionOffset + phases.length);
    connectionOffset += phases.length;
    if (canonicalJson(stageConnections.map(({ phase }) => phase)) !== canonicalJson(phases)
      || !stageConnections.every((connection) => (
        pathsEqual(connection.stageDirectory, stageConnections[0].stageDirectory)
        && connection.ownerDigest === stageConnections[0].ownerDigest
        && connection.launcherSha256 === stageConnections[0].launcherSha256
        && connection.installedLauncherSha256 === stageConnections[0].installedLauncherSha256
        && connection.supportedLauncherSha256 === stageConnections[0].supportedLauncherSha256
    ))) {
      throw smokeError(
        "RELEASE_SMOKE_MCP_INCOMPLETE",
        "One release smoke scenario crossed generation stages.",
      );
    }
    stages.push(Object.freeze({
      launcherDigest: stageConnections[0].launcherSha256,
      ownerDigest: stageConnections[0].ownerDigest,
      ownerValid: true,
      phases: Object.freeze([...phases]),
      stageDigest: rawSha256(String(stageConnections[0].stageDirectory).toLowerCase()),
    }));
  }
  if (new Set(stages.map(({ stageDigest }) => stageDigest)).size !== stages.length
    || new Set(stages.map(({ ownerDigest }) => ownerDigest)).size !== stages.length) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_INCOMPLETE",
      "The release smoke scenarios did not use distinct generation stage owners.",
    );
  }
  return Object.freeze(stages);
}

export function verifyReleaseSmokeScenarioTrace({ connections, sessionExports, toolEvents }) {
  if (!Array.isArray(connections) || !Array.isArray(sessionExports) || !Array.isArray(toolEvents)) {
    throw releaseSmokeScenarioTraceError();
  }
  const expected = RELEASE_SMOKE_SCENARIO_TRACE_CONTRACT;
  if (connections.length !== expected.reduce((total, entry) => total + entry.phases.length, 0)
    || sessionExports.length !== expected.reduce((total, entry) => total + entry.states.length, 0)
    || toolEvents.length !== expected.reduce((total, entry) => total + entry.tools.length, 0)) {
    throw releaseSmokeScenarioTraceError();
  }

  const summaries = [];
  const toolSequence = [];
  const stageDirectories = [];
  let connectionOffset = 0;
  for (const definition of expected) {
    const stageConnections = connections.slice(
      connectionOffset,
      connectionOffset + definition.phases.length,
    );
    connectionOffset += definition.phases.length;
    const stageDirectory = String(stageConnections[0]?.stageDirectory || "");
    if (!stageDirectory
      || stageDirectories.some((observed) => pathsEqual(observed, stageDirectory))
      || !traceContextMatches(stageConnections, definition, stageDirectory)
      || canonicalJson(stageConnections.map(({ phase }) => phase)) !== canonicalJson(definition.phases)) {
      throw releaseSmokeScenarioTraceError();
    }
    stageDirectories.push(stageDirectory);
    const stageExports = sessionExports.filter((event) => pathsEqual(event.stageDirectory, stageDirectory));
    const stageTools = toolEvents.filter((event) => pathsEqual(event.stageDirectory, stageDirectory));
    if (!traceContextMatches(stageExports, definition, stageDirectory)
      || !traceContextMatches(stageTools, definition, stageDirectory)
      || canonicalJson(stageExports.map(({ phase, state }) => [phase, state]))
        !== canonicalJson(definition.states)
      || canonicalJson(stageTools.map(({ phase, tool }) => [phase, tool]))
        !== canonicalJson(definition.tools)) {
      throw releaseSmokeScenarioTraceError();
    }
    const stateCounts = releaseSmokeStateCounts(stageExports.map(({ state }) => state));
    toolSequence.push(...stageTools.map(({ tool }) => tool));
    summaries.push(Object.freeze({
      attempt: definition.attempt,
      connectionCount: stageConnections.length,
      phases: Object.freeze([...definition.phases]),
      scenario: definition.scenario,
      stateCounts: Object.freeze(stateCounts),
      toolCount: stageTools.length,
    }));
  }
  return Object.freeze({
    scenarios: Object.freeze(summaries),
    stateCounts: Object.freeze(releaseSmokeStateCounts(sessionExports.map(({ state }) => state))),
    toolSequence: Object.freeze(toolSequence),
  });
}

function traceContextMatches(events, definition, stageDirectory) {
  return events.every((event) => (
    event?.attempt === definition.attempt
    && event?.scenario === definition.scenario
    && pathsEqual(event?.stageDirectory, stageDirectory)
  ));
}

function releaseSmokeStateCounts(states) {
  return Object.fromEntries(["pending", "running", "completed", "error"].map((state) => [
    state,
    states.filter((value) => value === state).length,
  ]));
}

function releaseSmokeScenarioTraceError() {
  return smokeError(
    "RELEASE_SMOKE_SCENARIO_TRACE_INCOMPLETE",
    "The release smoke trace did not prove the expected happy, recovery, and persistent stages.",
  );
}

function requireEnvironmentPath(environment, key) {
  const value = String(environment?.[key] || "");
  if (!path.isAbsolute(value)) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_BINDING_INVALID",
      "The release smoke MCP tooling path is invalid.",
    );
  }
  return path.resolve(value);
}

async function assertPathAbsent(filePath, code) {
  const info = await lstat(path.resolve(filePath)).catch((error) => {
    if (error?.code === "ENOENT") return null;
    throw smokeError(code, "An excluded release smoke file could not be inspected.", 1, error);
  });
  if (info) {
    throw smokeError(code, "An excluded release smoke file is present.");
  }
}

async function readRegularNoLinkFile(filePath, { code, maxBytes }) {
  const resolved = path.resolve(filePath);
  const before = await lstat(resolved).catch(() => null);
  if (!before?.isFile()
    || before.isSymbolicLink()
    || before.nlink !== 1
    || !Number.isSafeInteger(maxBytes)
    || maxBytes < 1
    || before.size < 1
    || before.size > maxBytes) {
    throw smokeError(code, "An expected release smoke file is missing or unsafe.");
  }
  const actual = await realpath(resolved).catch(() => "");
  if (!actual || !pathsEqual(actual, resolved)) {
    throw smokeError(code, "An expected release smoke file is redirected.");
  }
  const bytes = await readFile(resolved);
  const after = await lstat(resolved).catch(() => null);
  if (!after?.isFile()
    || after.isSymbolicLink()
    || after.nlink !== 1
    || after.dev !== before.dev
    || after.ino !== before.ino
    || after.size !== before.size
    || bytes.length !== before.size) {
    throw smokeError(code, "An expected release smoke file changed during verification.");
  }
  return bytes;
}

function defaultIsProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

function hasExactKeys(value, expected) {
  return Boolean(value)
    && typeof value === "object"
    && !Array.isArray(value)
    && canonicalJson(Object.keys(value).sort()) === canonicalJson([...expected].sort());
}

function pathsOverlap(left, right) {
  return isInsideOrSame(left, right) || isInsideOrSame(right, left);
}

function isInsideOrSame(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === ""
    || (relative !== ".."
      && !relative.startsWith(`..${path.sep}`)
      && !path.isAbsolute(relative));
}

function isStrictlyInside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return Boolean(relative)
    && relative !== ".."
    && !relative.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relative);
}

export async function createReleaseSmokeRuntimeEnvironment({
  fixtureBin,
  hostEnv = process.env,
  privateRoot,
}) {
  const fixtureRoot = requireAbsolutePath(fixtureBin, "fixture bin");
  const isolatedRoot = requireAbsolutePath(privateRoot, "private environment root");
  const directories = Object.freeze({
    HOME: path.join(isolatedRoot, "home"),
    USERPROFILE: path.join(isolatedRoot, "home"),
    APPDATA: path.join(isolatedRoot, "appdata", "roaming"),
    LOCALAPPDATA: path.join(isolatedRoot, "appdata", "local"),
    XDG_CONFIG_HOME: path.join(isolatedRoot, "xdg", "config"),
    XDG_DATA_HOME: path.join(isolatedRoot, "xdg", "data"),
    XDG_CACHE_HOME: path.join(isolatedRoot, "xdg", "cache"),
    XDG_STATE_HOME: path.join(isolatedRoot, "xdg", "state"),
    TEMP: path.join(isolatedRoot, "temp"),
    TMP: path.join(isolatedRoot, "temp"),
    TMPDIR: path.join(isolatedRoot, "temp"),
  });
  await Promise.all([...new Set(Object.values(directories))].map((directory) => (
    mkdir(directory, { recursive: true })
  )));
  const hostPath = hostEnvironmentValue(hostEnv, "PATH");
  if (!hostPath) throw smokeError(
    "RELEASE_SMOKE_ENVIRONMENT_INVALID",
    "The release smoke host executable search path is unavailable.",
  );
  const environment = {
    ...directories,
    PATH: `${fixtureRoot}${path.delimiter}${hostPath}`,
    PATHEXT: ensureExecutableExtension(hostEnvironmentValue(hostEnv, "PATHEXT")),
    OPENCODE_MODEL: "fixture-provider/fixture-model",
    NO_COLOR: "1",
  };
  for (const key of ["SystemRoot", "WINDIR", "ComSpec", "LANG", "LC_ALL"]) {
    const value = hostEnvironmentValue(hostEnv, key);
    if (value) environment[key] = value;
  }
  return environment;
}

function hostEnvironmentValue(environment, key) {
  const observed = Object.keys(environment || {}).find((candidate) => (
    candidate.toUpperCase() === key.toUpperCase()
  ));
  const value = observed ? environment[observed] : undefined;
  return typeof value === "string" && value ? value : "";
}

export function createReleaseSmokeProcessEvidence(result) {
  const stdout = String(result?.stdout || "");
  const stderr = String(result?.stderr || "");
  return Object.freeze({
    schemaVersion: "intranet-release-smoke-process.v2",
    exitCode: Number.isInteger(result?.exitCode) ? result.exitCode : 1,
    signal: typeof result?.signal === "string" && result.signal ? result.signal : null,
    protocol: safeLifecycleProtocol(stdout),
    stdout: Object.freeze({
      bytes: Buffer.byteLength(stdout, "utf8"),
      sha256: rawSha256(stdout),
    }),
    stderr: Object.freeze({
      bytes: Buffer.byteLength(stderr, "utf8"),
      sha256: rawSha256(stderr),
    }),
  });
}

function safeLifecycleProtocol(stdout) {
  const values = Object.fromEntries(String(stdout || "").replaceAll("\r", "").split("\n")
    .map((line) => line.match(/^([A-Z][A-Z0-9_]*)=([^\r\n]*)$/u))
    .filter(Boolean)
    .map((match) => [match[1], match[2]]));
  return Object.freeze({
    lifecycle: /^(?:PASS|NOOP|FAIL)$/u.test(values.INTRANET_LIFECYCLE || "")
      ? values.INTRANET_LIFECYCLE
      : null,
    command: /^(?:install|setup|verify|start|stop)$/u.test(values.COMMAND || "")
      ? values.COMMAND
      : null,
    code: /^[A-Z][A-Z0-9_]{0,127}$/u.test(values.CODE || "") ? values.CODE : null,
    releaseDigest: /^[a-f0-9]{64}$/u.test(values.RELEASE_DIGEST || "")
      ? values.RELEASE_DIGEST
      : null,
  });
}

export function validateMcpTestRunResult(result, { location }) {
  const content = result?.content;
  if (result?.isError === true
    || !Array.isArray(content)
    || content.length !== 1
    || content[0]?.type !== "text"
    || typeof content[0].text !== "string"
    || Buffer.byteLength(content[0].text, "utf8") > 1024 * 1024) {
    throw new Error("MCP test_run did not prove one passing test");
  }
  const output = content[0].text;
  const normalized = stripAnsi(output).replaceAll("\\", "/");
  if (!normalized.includes(String(location).replaceAll("\\", "/"))) {
    throw new Error("MCP test_run did not execute the exact generated spec");
  }
  const passed = /(?:^|\n)\s*1 passed \([^\r\n()]+\)\s*(?:\n|$)/u.test(normalized);
  const failed = /(?:^|\n)\s*\d+ (?:failed|interrupted|flaky|skipped|did not run)(?:\s|$)/u.test(normalized)
    || /(?:^|\n)\s*\d+ errors? (?:was|were) not a part of any test(?:\s|,|$)/u.test(normalized);
  if (!passed || failed) throw new Error("MCP test_run did not prove one passing test");
  return Object.freeze({
    outputBytes: Buffer.byteLength(output, "utf8"),
    outputSha256: rawSha256(output),
    status: "passed",
  });
}

function stripAnsi(value) {
  return String(value || "").replace(/\x1B\[[0-?]*[ -/]*[@-~]/gu, "");
}

export async function runReleaseSmokeStartedScope({ environment, execute, start, stop }) {
  if (typeof start !== "function" || typeof execute !== "function" || typeof stop !== "function") {
    throw smokeError(
      "RELEASE_SMOKE_SERVICE_SCOPE_INVALID",
      "The release smoke service scope is invalid.",
      2,
    );
  }
  let stopped = false;
  try {
    const started = await start(environment);
    const value = await execute(started);
    const stoppedResult = await stop(environment, false);
    stopped = true;
    return Object.freeze({ started, stopped: stoppedResult, value });
  } catch (error) {
    if (!stopped) await stop(environment, true).catch(() => {});
    throw error;
  }
}

export function assertReleaseSmokeCrossLayerBinding({ http, trace }) {
  const artifacts = trace?.generatedArtifacts;
  const testRuns = trace?.testRuns;
  if (!Array.isArray(artifacts)
    || artifacts.length !== 2
    || !Array.isArray(testRuns)
    || testRuns.length !== 2
    || http?.happy?.specPath !== artifacts[0]?.path
    || http?.happy?.specDigest !== artifacts[0]?.sha256
    || http?.recovery?.specPath !== artifacts[1]?.path
    || http?.recovery?.specDigest !== artifacts[1]?.sha256
    || testRuns[0]?.location !== artifacts[0]?.path
    || testRuns[1]?.location !== artifacts[1]?.path) {
    throw smokeError(
      "RELEASE_SMOKE_CROSS_LAYER_BINDING_INVALID",
      "The public ScriptVersion is not bound to the installed MCP generator artifact.",
    );
  }
  return Object.freeze({
    happy: Object.freeze({
      scriptVersionId: http.happy.scriptVersionId,
      specPath: artifacts[0].path,
      specDigest: artifacts[0].sha256,
      testRunLocation: testRuns[0].location,
      testRunOutputDigest: testRuns[0].outputSha256,
    }),
    recovery: Object.freeze({
      scriptVersionId: http.recovery.scriptVersionId,
      specPath: artifacts[1].path,
      specDigest: artifacts[1].sha256,
      testRunLocation: testRuns[1].location,
      testRunOutputDigest: testRuns[1].outputSha256,
    }),
    negative: Object.freeze({
      taskId: http.negative.taskId,
      scriptVersionCount: http.negative.scriptVersionCount,
    }),
  });
}

export async function runReleaseArtifactCanary(input) {
  if (process.platform !== "win32") {
    throw smokeError(
      "RELEASE_SMOKE_PLATFORM_UNSUPPORTED",
      "The release artifact smoke requires Windows.",
    );
  }
  const verified = await verifyReleaseArtifacts(input);
  await assertOutputAvailable(input.outputPath, [
    input.archivePath,
    input.checksumPath,
    input.receiptPath,
  ]);

  const workRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-release-smoke-"));
  const payloadRoot = path.join(workRoot, "payload");
  const installRoot = path.join(workRoot, "install");
  const fixtureBin = path.join(workRoot, "fixture-bin");
  const fixtureStateRoot = path.join(workRoot, "fixture-state");
  const logsRoot = path.join(workRoot, "logs");
  const dispatcherPath = path.join(payloadRoot, "release", "AIAutoTest.ps1");
  let sut = null;
  try {
    await Promise.all([
      mkdir(payloadRoot),
      mkdir(fixtureBin),
      mkdir(fixtureStateRoot),
      mkdir(logsRoot),
    ]);
    const runtimeEnvironment = await createReleaseSmokeRuntimeEnvironment({
      fixtureBin,
      privateRoot: path.join(workRoot, "private-environment"),
    });
    const extraction = await runProcess({
      command: "tar.exe",
      args: ["-xf", input.archivePath, "-C", payloadRoot],
      cwd: payloadRoot,
      env: runtimeEnvironment,
      maxOutputBytes: 1024 * 1024,
      timeoutMs: 300_000,
    });
    await recordProcess(logsRoot, "01-extract", extraction);
    assertProcessSucceeded(extraction, "RELEASE_SMOKE_EXTRACTION_FAILED");
    await assertRegularFile(dispatcherPath, "RELEASE_SMOKE_DISPATCHER_MISSING");

    const nativeFixturePath = path.join(fixtureBin, "opencode.exe");
    await compileReleaseSmokeOpenCode({
      driverPath: smokeDriverPath,
      environment: runtimeEnvironment,
      outputPath: nativeFixturePath,
      sourcePath: smokeShimSourcePath,
      stagingRoot: path.join(runtimeEnvironment.TEMP, "aiautotest-opencode-runtime"),
      stateRoot: fixtureStateRoot,
    });
    const lifecycle = [];
    lifecycle.push(await runDispatcher({
      command: "install",
      dispatcherPath,
      env: runtimeEnvironment,
      installRoot,
      logsRoot,
      options: ["-PayloadRoot", payloadRoot],
      sequence: "02",
      verified,
    }));
    const port = await reserveLoopbackPort();
    lifecycle.push(await runDispatcher({
      command: "setup",
      dispatcherPath,
      env: runtimeEnvironment,
      installRoot,
      logsRoot,
      options: ["-Port", String(port)],
      sequence: "03",
      verified,
    }));
    lifecycle.push(await runDispatcher({
      command: "verify",
      dispatcherPath,
      env: runtimeEnvironment,
      installRoot,
      logsRoot,
      sequence: "04",
      verified,
    }));
    const controlBaseUrl = `http://127.0.0.1:${port}/`;
    const expectedReleaseRoot = path.join(installRoot, "releases", verified.releaseDigest);
    const serviceScope = await runReleaseSmokeStartedScope({
      environment: runtimeEnvironment,
      start: (environment) => runDispatcher({
        command: "start",
        dispatcherPath,
        env: environment,
        installRoot,
        logsRoot,
        options: ["-Port", String(port)],
        sequence: "05",
        timeoutMs: 90_000,
        verified,
      }),
      execute: async () => {
        const health = await waitForInstalledHealth({
          controlBaseUrl,
          releaseDigest: verified.releaseDigest,
          releaseId: `${verified.product.id}@${verified.product.version}`,
        });
        await assertRealDirectory(expectedReleaseRoot, "RELEASE_SMOKE_INSTALLED_RELEASE_MISSING");
        sut = await startNeutralLoopbackSut();
        const targetBaseUrl = sut.url;
        const http = await runPublicGenerationCanary({
          controlBaseUrl,
          onExchange: (exchange) => appendFile(
            path.join(logsRoot, "07-http.jsonl"),
            `${JSON.stringify(exchange)}\n`,
            "utf8",
          ),
          targetBaseUrl,
        });
        const trace = await readAndVerifySmokeTrace({
          expectedOwnerPid: health.pid,
          expectedReleaseRoot,
          expectedStagingRoot: path.join(
            runtimeEnvironment.TEMP,
            "aiautotest-opencode-runtime",
          ),
          expectedTargetBaseUrl: targetBaseUrl,
          stateRoot: fixtureStateRoot,
        });
        const crossLayerBinding = assertReleaseSmokeCrossLayerBinding({ http, trace });
        await sut.close();
        sut = null;
        return Object.freeze({ crossLayerBinding, health, http, trace });
      },
      stop: (environment, recovery) => runDispatcher({
        command: "stop",
        dispatcherPath,
        env: environment,
        installRoot,
        logsRoot,
        sequence: recovery ? "99-failure" : "06",
        timeoutMs: 60_000,
        verified,
      }),
    });
    lifecycle.push(serviceScope.started, serviceScope.stopped);
    const { crossLayerBinding, health, http, trace } = serviceScope.value;

    const receiptPayload = {
      schemaVersion: "intranet-release-smoke-receipt.v1",
      status: "passed",
      artifact: {
        archiveName: verified.archiveName,
        archiveSha256: verified.archiveSha256,
        payloadFileCount: verified.payloadFileCount,
        product: structuredClone(verified.product),
        releaseDigest: verified.releaseDigest,
      },
      lifecycle: {
        commands: lifecycle.map(({ command, status }) => ({ command, status })),
        dispatcher: "release/AIAutoTest.ps1",
        releaseDigest: verified.releaseDigest,
      },
      installedHealth: {
        schemaVersion: health.schemaVersion,
        ok: health.ok,
        ownerPidBound: true,
        releaseDigest: health.releaseDigest,
        releaseId: health.releaseId,
      },
      target: {
        fixture: sutFixtureId(),
        origin: new URL(trace.targetBaseUrl).origin,
        transport: "loopback-http",
      },
      http,
      crossLayerBinding,
      mcp: trace.mcp,
      sessionExport: trace.sessionExport,
      traceDigest: trace.traceDigest,
    };
    const receipt = Object.freeze({
      ...receiptPayload,
      digest: rawSha256(canonicalJson(receiptPayload)),
    });
    await finalizeReleaseSmokeReceipt({
      cleanup: () => rm(workRoot, {
        recursive: true,
        force: true,
        maxRetries: 20,
        retryDelay: 100,
      }),
      outputPath: input.outputPath,
      receipt,
    });
    return receipt;
  } catch (error) {
    await sut?.close().catch(() => {});
    error.evidenceRoot = workRoot;
    throw error;
  }
}

async function runDispatcher({
  command,
  dispatcherPath,
  env,
  installRoot,
  logsRoot,
  options = [],
  sequence,
  timeoutMs = 60_000,
  verified,
}) {
  const result = await runProcess({
    command: "powershell.exe",
    args: [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy", "Bypass",
      "-File", dispatcherPath,
      command,
      ...options,
      "-InstallRoot", installRoot,
    ],
    cwd: path.dirname(path.dirname(dispatcherPath)),
    env,
    maxOutputBytes: 4 * 1024 * 1024,
    timeoutMs,
  });
  await recordProcess(logsRoot, `${sequence}-${command}`, result);
  assertProcessSucceeded(result, `RELEASE_SMOKE_LIFECYCLE_${command.toUpperCase()}_FAILED`);
  const protocol = parseProtocol(result.stdout);
  if (!new Set(["PASS", "NOOP"]).has(protocol.INTRANET_LIFECYCLE)
    || protocol.COMMAND !== command
    || protocol.RELEASE_DIGEST !== verified.releaseDigest) {
    throw smokeError(
      `RELEASE_SMOKE_LIFECYCLE_${command.toUpperCase()}_INVALID`,
      `The shipped dispatcher emitted an invalid ${command} result.`,
    );
  }
  return Object.freeze({ command, status: protocol.INTRANET_LIFECYCLE });
}

function parseProtocol(stdout) {
  const result = {};
  const lines = String(stdout || "").replaceAll("\r", "").split("\n").filter(Boolean);
  for (const line of lines) {
    const separator = line.indexOf("=");
    if (separator < 1) throw smokeError(
      "RELEASE_SMOKE_LIFECYCLE_PROTOCOL_INVALID",
      "The shipped dispatcher emitted malformed output.",
    );
    const key = line.slice(0, separator);
    if (!/^[A-Z][A-Z0-9_]*$/u.test(key) || Object.hasOwn(result, key)) {
      throw smokeError(
        "RELEASE_SMOKE_LIFECYCLE_PROTOCOL_INVALID",
        "The shipped dispatcher emitted malformed output.",
      );
    }
    result[key] = line.slice(separator + 1);
  }
  return result;
}

function assertProcessSucceeded(result, code) {
  if (result.exitCode !== 0 || result.signal) {
    throw smokeError(code, "A release smoke child process exited unsuccessfully.");
  }
}

async function recordProcess(logsRoot, name, result) {
  const payload = createReleaseSmokeProcessEvidence(result);
  await writeFile(path.join(logsRoot, `${name}.json`), `${JSON.stringify(payload, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
  });
}

async function assertOutputAvailable(outputPath, inputs) {
  const output = requireAbsolutePath(outputPath, "output");
  if (inputs.some((input) => pathsEqual(input, output))) {
    throw smokeError("RELEASE_SMOKE_OUTPUT_INVALID", "The release smoke output must be distinct from its inputs.", 2);
  }
  const info = await lstat(output).catch((error) => {
    if (error?.code === "ENOENT") return null;
    throw error;
  });
  if (info) throw smokeError("RELEASE_SMOKE_OUTPUT_EXISTS", "The release smoke output already exists.", 2);
}

async function assertRegularFile(filePath, code) {
  const info = await lstat(filePath).catch(() => null);
  if (!info?.isFile() || info.isSymbolicLink() || info.nlink !== 1) {
    throw smokeError(code, "An expected release smoke file is missing or unsafe.");
  }
}

async function assertRealDirectory(directoryPath, code) {
  const resolved = path.resolve(directoryPath);
  const info = await lstat(resolved).catch(() => null);
  const actual = info?.isDirectory() && !info.isSymbolicLink()
    ? await realpath(resolved).catch(() => "")
    : "";
  if (!info?.isDirectory()
    || info.isSymbolicLink()
    || !actual
    || !pathsEqual(actual, resolved)) {
    throw smokeError(code, "An expected release smoke directory is missing or unsafe.");
  }
}

function ensureExecutableExtension(value) {
  const entries = String(value || ".EXE;.CMD;.BAT;.COM")
    .split(";")
    .map((entry) => entry.trim().toUpperCase())
    .filter(Boolean);
  return [".EXE", ...entries.filter((entry) => entry !== ".EXE")].join(";");
}

function reserveLoopbackPort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((error) => {
        if (error) reject(error);
        else if (!Number.isInteger(port) || port < 1) reject(new Error("loopback port unavailable"));
        else resolve(port);
      });
    });
  });
}

async function waitForInstalledHealth({ controlBaseUrl, releaseDigest, releaseId }) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(new URL("/api/server/health", controlBaseUrl), {
        headers: { Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(1000),
      });
      const health = await response.json();
      if (response.status === 200
        && health?.ok === true
        && health.releaseDigest === releaseDigest
        && health.releaseId === releaseId
        && Number.isSafeInteger(health.pid)
        && health.pid > 0) return health;
    } catch {
      // The shipped start operation may return immediately before the listener accepts a request.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw smokeError(
    "RELEASE_SMOKE_INSTALLED_HEALTH_INVALID",
    "The installed control center did not expose the expected health identity.",
  );
}

async function readAndVerifySmokeTrace({
  expectedOwnerPid,
  expectedReleaseRoot,
  expectedStagingRoot,
  expectedTargetBaseUrl,
  stateRoot,
}) {
  const installedReleaseRoot = requireAbsolutePath(expectedReleaseRoot, "installed release root");
  const stagingRoot = requireAbsolutePath(expectedStagingRoot, "OpenCode staging root");
  if (!Number.isSafeInteger(expectedOwnerPid) || expectedOwnerPid <= 0) {
    throw smokeError("RELEASE_SMOKE_TRACE_INVALID", "The installed service PID is invalid.");
  }
  const expectedTargetUrl = requireLoopbackHttpUrl(
    expectedTargetBaseUrl,
    "expected trace target",
  ).href;
  const tracePath = path.join(stateRoot, "trace.jsonl");
  const source = await readFile(tracePath, "utf8");
  if (Buffer.byteLength(source, "utf8") > 8 * 1024 * 1024 || !source.endsWith("\n")) {
    throw smokeError("RELEASE_SMOKE_TRACE_INVALID", "The release smoke trace is invalid.");
  }
  let events;
  try {
    events = source.trim().split("\n").map((line) => JSON.parse(line));
  } catch (error) {
    throw smokeError("RELEASE_SMOKE_TRACE_INVALID", "The release smoke trace is invalid.", 1, error);
  }
  if (events.some((event) => event?.schemaVersion !== "intranet-release-smoke-trace.v1")) {
    throw smokeError("RELEASE_SMOKE_TRACE_INVALID", "The release smoke trace is invalid.");
  }
  assertReleaseSmokeTraceHasNoMcpFailures(events);
  const connections = events.filter(({ event }) => event === "mcp-connected");
  const sessionExports = events.filter(({ event }) => event === "session-export");
  const toolEvents = events.filter(({ event }) => event === "mcp-tool");
  const scenarioTrace = verifyReleaseSmokeScenarioTrace({
    connections,
    sessionExports,
    toolEvents,
  });
  const expectedPhases = RELEASE_SMOKE_SCENARIO_TRACE_CONTRACT.flatMap(({ phases }) => phases);
  const expectedNodePath = path.join(installedReleaseRoot, "runtime", "node", "node.exe");
  const expectedInstalledLauncherPath = path.join(
    installedReleaseRoot,
    MCP_LAUNCHER_RELATIVE_PATH,
  );
  const expectedPlaywrightCliPath = path.join(
    installedReleaseRoot,
    "node_modules",
    "@playwright",
    "test",
    "cli.js",
  );
  const expectedBrowserPath = path.join(installedReleaseRoot, "runtime", "playwright-browsers");
  const launcherSha256 = rawSha256(await readFile(expectedInstalledLauncherPath));
  const playwrightCliSha256 = rawSha256(await readFile(expectedPlaywrightCliPath));
  const stages = verifyReleaseSmokeTraceStageBindings({
    connections,
    expectedOwnerPid,
    expectedStagingRoot: stagingRoot,
    installedReleaseRoot,
  });
  if (connections.length !== expectedPhases.length
    || connections.some((connection, index) => (
      connection.phase !== expectedPhases[index]
      || connection.headless !== true
      || connection.browserPathConfigured !== true
      || connection.nodePathMatchesProcess !== true
      || !pathsEqual(connection.installedReleaseRoot, installedReleaseRoot)
      || !pathsEqual(connection.installedLauncherPath, expectedInstalledLauncherPath)
      || !pathsEqual(connection.nodePath, expectedNodePath)
      || !pathsEqual(connection.playwrightCliPath, expectedPlaywrightCliPath)
      || !pathsEqual(connection.browserPath, expectedBrowserPath)
      || connection.launcherSha256 !== launcherSha256
      || connection.installedLauncherSha256 !== launcherSha256
      || connection.supportedLauncherSha256 !== launcherSha256
      || connection.launcherBytes !== connection.installedLauncherBytes
      || !Number.isSafeInteger(connection.launcherBytes)
      || connection.launcherBytes < 1
      || connection.playwrightCliSha256 !== playwrightCliSha256
      || connection.targetBaseUrl !== expectedTargetUrl
    ))) throw smokeError(
    "RELEASE_SMOKE_MCP_INCOMPLETE",
    "The release smoke did not prove the staged MCP/headless/browser binding.",
  );
  const generatedArtifacts = events.filter(({ event }) => event === "mcp-artifact");
  const successfulStageContexts = [
    { scenario: "happy", attempt: 1, stageDirectory: connections[0]?.stageDirectory },
    { scenario: "recovery", attempt: 2, stageDirectory: connections[4]?.stageDirectory },
  ];
  if (generatedArtifacts.length !== 2 || generatedArtifacts.some((artifact, index) => (
    artifact.phase !== "generator"
    || !traceContextMatches([artifact], successfulStageContexts[index], successfulStageContexts[index].stageDirectory)
    || artifact.artifact !== "generated-spec"
    || !/^tests\/generated\/AUT-[A-Z0-9._-]+\.spec\.ts$/u.test(String(artifact.path || ""))
    || !Number.isSafeInteger(artifact.bytes)
    || artifact.bytes < 1
    || artifact.bytes > 1024 * 1024
    || !/^[a-f0-9]{64}$/u.test(String(artifact.sha256 || ""))
  ))) throw smokeError(
    "RELEASE_SMOKE_MCP_INCOMPLETE",
    "The release smoke MCP generator artifact binding is incomplete.",
  );
  const testRuns = events.filter(({ event }) => event === "mcp-test-run");
  if (testRuns.length !== 2 || testRuns.some((testRun, index) => (
    testRun.phase !== "healer"
    || !traceContextMatches([testRun], successfulStageContexts[index], successfulStageContexts[index].stageDirectory)
    || testRun.status !== "passed"
    || testRun.project !== "chromium"
    || testRun.location !== generatedArtifacts[index].path
    || !Number.isSafeInteger(testRun.outputBytes)
    || testRun.outputBytes < 1
    || testRun.outputBytes > 1024 * 1024
    || !/^[a-f0-9]{64}$/u.test(String(testRun.outputSha256 || ""))
  ))) throw smokeError(
    "RELEASE_SMOKE_MCP_INCOMPLETE",
    "The release smoke MCP test_run result binding is incomplete.",
  );
  const safeArtifacts = generatedArtifacts.map(({ bytes, path: specPath, sha256 }) => Object.freeze({
    bytes,
    path: specPath,
    sha256,
  }));
  const safeTestRuns = testRuns.map(({ location, outputBytes, outputSha256, project, status }) => (
    Object.freeze({ location, outputBytes, outputSha256, project, status })
  ));
  return Object.freeze({
    generatedArtifacts: Object.freeze(safeArtifacts),
    targetBaseUrl: expectedTargetUrl,
    testRuns: Object.freeze(safeTestRuns),
    traceDigest: rawSha256(source),
    sessionExport: Object.freeze({
      scenarios: scenarioTrace.scenarios,
      stateCounts: scenarioTrace.stateCounts,
    }),
    mcp: Object.freeze({
      connectionCount: connections.length,
      phases: expectedPhases,
      headless: true,
      browserPathConfigured: true,
      installedToolingBound: true,
      stagedLauncherBound: true,
      targetBound: true,
      launcherDigests: [launcherSha256],
      generationStages: Object.freeze(stages),
      playwrightCliDigests: [playwrightCliSha256],
      generatedSpecArtifacts: Object.freeze(safeArtifacts),
      testRuns: Object.freeze(safeTestRuns),
      plannerFailureAttemptCount: 3,
      toolSequenceDigest: rawSha256(scenarioTrace.toolSequence.join("\n")),
      toolSequenceRepeatCount: 2,
    }),
  });
}

export function assertReleaseSmokeTraceHasNoMcpFailures(events) {
  if (!Array.isArray(events)) {
    throw smokeError("RELEASE_SMOKE_TRACE_INVALID", "The release smoke trace is invalid.");
  }
  if (events.some(({ event }) => event === "mcp-failed")) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_INCOMPLETE",
      "The release smoke trace contains a failed MCP connection.",
    );
  }
}

export async function finalizeReleaseSmokeReceipt({ cleanup, outputPath, receipt }) {
  if (typeof cleanup !== "function") {
    throw smokeError(
      "RELEASE_SMOKE_RECEIPT_INPUT_INVALID",
      "The release smoke receipt cleanup callback is invalid.",
      2,
    );
  }
  const resolvedOutputPath = requireAbsolutePath(outputPath, "receipt output");
  await assertOutputAvailable(resolvedOutputPath, []);
  await mkdir(path.dirname(resolvedOutputPath), { recursive: true });
  const temporaryPath = `${resolvedOutputPath}.${process.pid}.pending`;
  await writeFile(temporaryPath, `${JSON.stringify(receipt, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
  });
  try {
    await cleanup();
    await assertOutputAvailable(resolvedOutputPath, []);
    await rename(temporaryPath, resolvedOutputPath);
  } catch (error) {
    await rm(temporaryPath, { force: true }).catch(() => {});
    throw error;
  }
}

function canonicalJson(value) {
  return JSON.stringify(sortValue(value));
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value).sort((left, right) => left.localeCompare(right, "en"))
      .map((key) => [key, sortValue(value[key])]),
  );
}

function pathsEqual(left, right) {
  const normalize = process.platform === "win32"
    ? (value) => path.resolve(value).toLowerCase()
    : (value) => path.resolve(value);
  return normalize(left) === normalize(right);
}

function sutFixtureId() {
  return "neutral-interaction-v1";
}

async function main() {
  try {
    const input = parseArguments(process.argv.slice(2));
    const result = await runReleaseArtifactCanary(input);
    process.stdout.write([
      "INTRANET_RELEASE_SMOKE=PASS",
      `RELEASE_DIGEST=${result.artifact.releaseDigest}`,
      `ARCHIVE_SHA256=${result.artifact.archiveSha256}`,
      `RECEIPT_DIGEST=${result.digest}`,
      `RECEIPT_PATH=${input.outputPath}`,
      "",
    ].join("\n"));
  } catch (error) {
    process.stdout.write([
      "INTRANET_RELEASE_SMOKE=FAIL",
      `CODE=${error?.code || "RELEASE_SMOKE_FAILED"}`,
      `ERROR=${String(error?.message || "Release smoke failed.").replace(/[\r\n]+/gu, " ")}`,
      ...(error?.evidenceRoot ? [`EVIDENCE_ROOT=${error.evidenceRoot}`] : []),
      "",
    ].join("\n"));
    process.exitCode = Number.isInteger(error?.exitCode) ? error.exitCode : 1;
  }
}

const isMain = process.argv[1]
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) await main();
