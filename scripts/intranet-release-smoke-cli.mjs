#!/usr/bin/env node

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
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

const COMMAND_OPTIONS = Object.freeze([
  "archive",
  "checksum",
  "receipt",
  "output",
]);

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
  const stateToken = "__AIAUTOTEST_STATE_ROOT__";
  if (countOccurrences(template, driverToken) !== 1
    || countOccurrences(template, stateToken) !== 1) {
    throw smokeError(
      "RELEASE_SMOKE_NATIVE_FIXTURE_INVALID",
      "The release smoke OpenCode shim template is invalid.",
    );
  }
  const source = template
    .replace(driverToken, csharpString(paths.driverPath))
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
  assertHttp(happy.generated, 201, "RELEASE_SMOKE_GENERATION_FAILED");
  const candidate = happy.generated.body?.scriptVersion;
  if (
    candidate?.status !== "candidate"
    || !/^SCRIPT-[A-Z0-9][A-Z0-9._-]{5,79}$/u.test(String(candidate.id || ""))
    || !/^[a-f0-9]{64}$/u.test(String(candidate.digest || ""))
    || candidate.spec?.path !== `tests/generated/${happy.task.id}.spec.ts`
    || typeof candidate.spec?.content !== "string"
    || candidate.spec.content.length === 0
  ) throw smokeError("RELEASE_SMOKE_CANDIDATE_INVALID", "The generated candidate is invalid.");

  const negative = await runGenerationScenario({
    request,
    suffix: "error",
    scenario: "RELEASE_SMOKE_EXPORT_ERROR: verify terminal role error handling.",
    value: "release-smoke-error",
  });
  if (
    negative.generated.status !== 502
    || negative.generated.body?.code !== "GENERATION_OPENCODE_ROLE_TOOL_FAILED"
    || negative.generated.body?.details?.role !== "planner"
  ) throw smokeError(
    "RELEASE_SMOKE_NEGATIVE_CONTROL_FAILED",
    "The terminal role error was not classified by the public HTTP contract.",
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
    negative: Object.freeze({
      taskId: negative.task.id,
      generateStatus: negative.generated.status,
      errorCode: negative.generated.body.code,
      scriptVersionCount: negativeVersions.body.scriptVersions.length,
    }),
  });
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
  const negativePath = `tests/generated/${http?.negative?.taskId}.spec.ts`;
  if (!Array.isArray(artifacts)
    || artifacts.length !== 2
    || !Array.isArray(testRuns)
    || testRuns.length !== 2
    || http?.happy?.specPath !== artifacts[0]?.path
    || http?.happy?.specDigest !== artifacts[0]?.sha256
    || artifacts[1]?.path !== negativePath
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
    negative: Object.freeze({
      taskId: http.negative.taskId,
      generatedSpecPath: artifacts[1].path,
      generatedSpecDigest: artifacts[1].sha256,
      testRunLocation: testRuns[1].location,
      testRunOutputDigest: testRuns[1].outputSha256,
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
          expectedReleaseRoot,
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
  const info = await lstat(directoryPath).catch(() => null);
  if (!info?.isDirectory() || info.isSymbolicLink()) {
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
        && health.releaseId === releaseId) return health;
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

async function readAndVerifySmokeTrace({ expectedReleaseRoot, expectedTargetBaseUrl, stateRoot }) {
  const installedReleaseRoot = requireAbsolutePath(expectedReleaseRoot, "installed release root");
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
  const sessionStates = events
    .filter(({ event }) => event === "session-export")
    .map(({ state }) => state);
  const stateCounts = Object.fromEntries(
    ["pending", "running", "completed", "error"].map((state) => [
      state,
      sessionStates.filter((value) => value === state).length,
    ]),
  );
  if (canonicalJson(stateCounts) !== canonicalJson({
    pending: 1,
    running: 1,
    completed: 3,
    error: 1,
  })) throw smokeError(
    "RELEASE_SMOKE_SESSION_EXPORT_INCOMPLETE",
    "The release smoke did not prove all four OpenCode tool states.",
  );
  const connections = events.filter(({ event }) => event === "mcp-connected");
  const expectedPhases = ["planner", "generator", "healer", "planner", "generator", "healer"];
  const expectedNodePath = path.join(installedReleaseRoot, "runtime", "node", "node.exe");
  const expectedLauncherPath = path.join(
    installedReleaseRoot,
    "config",
    "intranet-opencode",
    "bin",
    "playwright-mcp-launcher.mjs",
  );
  const expectedPlaywrightCliPath = path.join(
    installedReleaseRoot,
    "node_modules",
    "@playwright",
    "test",
    "cli.js",
  );
  const expectedBrowserPath = path.join(installedReleaseRoot, "runtime", "playwright-browsers");
  const launcherSha256 = rawSha256(await readFile(expectedLauncherPath));
  const playwrightCliSha256 = rawSha256(await readFile(expectedPlaywrightCliPath));
  if (connections.length !== 6
    || connections.some((connection, index) => (
      connection.phase !== expectedPhases[index]
      || connection.headless !== true
      || connection.browserPathConfigured !== true
      || connection.nodePathMatchesProcess !== true
      || !pathsEqual(connection.installedReleaseRoot, installedReleaseRoot)
      || !pathsEqual(connection.nodePath, expectedNodePath)
      || !pathsEqual(connection.launcherPath, expectedLauncherPath)
      || !pathsEqual(connection.playwrightCliPath, expectedPlaywrightCliPath)
      || !pathsEqual(connection.browserPath, expectedBrowserPath)
      || connection.launcherSha256 !== launcherSha256
      || connection.playwrightCliSha256 !== playwrightCliSha256
      || connection.targetBaseUrl !== expectedTargetUrl
    ))) throw smokeError(
    "RELEASE_SMOKE_MCP_INCOMPLETE",
    "The release smoke did not prove the installed MCP/headless/browser binding.",
  );
  const expectedTools = [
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
  ];
  const observedTools = events.filter(({ event }) => event === "mcp-tool").map(({ tool }) => tool);
  if (canonicalJson(observedTools) !== canonicalJson([...expectedTools, ...expectedTools])) {
    throw smokeError(
      "RELEASE_SMOKE_MCP_INCOMPLETE",
      "The release smoke MCP tool sequence is incomplete.",
    );
  }
  const generatedArtifacts = events.filter(({ event }) => event === "mcp-artifact");
  if (generatedArtifacts.length !== 2 || generatedArtifacts.some((artifact) => (
    artifact.phase !== "generator"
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
    sessionExport: Object.freeze({ stateCounts }),
    mcp: Object.freeze({
      connectionCount: connections.length,
      phases: expectedPhases,
      headless: true,
      browserPathConfigured: true,
      installedReleaseRootBound: true,
      targetBound: true,
      launcherDigests: [launcherSha256],
      playwrightCliDigests: [playwrightCliSha256],
      generatedSpecArtifacts: Object.freeze(safeArtifacts),
      testRuns: Object.freeze(safeTestRuns),
      toolSequenceDigest: rawSha256(expectedTools.join("\n")),
      toolSequenceRepeatCount: 2,
    }),
  });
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
