#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import {
  appendFile,
  mkdir,
  readFile,
  rename,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  validateMcpTestRunResult,
  verifyReleaseSmokeStagedMcpBinding,
} from "../../scripts/intranet-release-smoke-cli.mjs";

const fixtureRoot = path.dirname(fileURLToPath(import.meta.url));
const delegatedFixture = path.join(fixtureRoot, "intranet-opencode-runtime-fake-cli.mjs");
const args = process.argv.slice(2);
const roleSessions = Object.freeze({
  ses_fixture_planner: "planner",
  ses_fixture_generator: "generator",
  ses_fixture_healer: "healer",
});

await main();

async function main() {
  if (matches("--release-smoke-staging-root-digest")) {
    const stagingRoot = String(process.env.AIAUTOTEST_RELEASE_SMOKE_STAGING_ROOT || "");
    if (!path.isAbsolute(stagingRoot)) throw new Error("release smoke staging root is unavailable");
    process.stdout.write(`${sha256(path.resolve(stagingRoot))}\n`);
    return;
  }

  if (matches("--pure", "session", "list", "--format", "json")) {
    const state = await readState();
    process.stdout.write(`${JSON.stringify(Object.values(state.roots))}\n`);
    return;
  }

  const stdin = isRunInvocation() ? readFileSync(0) : Buffer.alloc(0);
  if (isRunInvocation()) {
    const stage = path.resolve(option("--dir") || process.cwd());
    const command = option("--command");
    const prompt = stdin.toString("utf8");
    const rootId = command === "intranet-opencode-capability-probe"
      ? "ses_fixture_preflight"
      : "ses_fixture_parent";
    const state = await readState(stage);
    const title = option("--title");
    if (title) {
      state.roots[rootId] = {
        id: rootId,
        title,
        updated: 2,
        created: 1,
        projectId: "release-smoke",
        directory: stage,
      };
    }
    if (command === "intranet-playwright-plan") configureGenerationScenario(state, prompt);
    await writeState(state, stage);
    const result = delegate({ stdin });
    if (result.status === 0
      && command !== "intranet-opencode-capability-probe"
      && process.env.AIAUTOTEST_RELEASE_SMOKE_SKIP_MCP !== "1") {
      const phase = {
        "intranet-playwright-plan": "planner",
        "intranet-playwright-generate": "generator",
        "intranet-playwright-heal": "healer",
      }[command];
      try {
        await runRealMcp({ phase, stage, prompt });
      } catch (error) {
        await trace({
          event: "mcp-failed",
          phase: phase || "unknown",
          failureDigest: sha256(String(error?.message || "MCP failed")),
        }).catch(() => {});
        if (result.stderr?.length) process.stderr.write(result.stderr);
        process.stderr.write("RELEASE_SMOKE_REAL_MCP_FAILED\n");
        process.exitCode = 70;
        return;
      }
    }
    publish(result);
    return;
  }

  if (args.length === 3 && args[0] === "--pure" && args[1] === "export") {
    const sessionId = args[2];
    const state = await readState();
    const result = delegate({
      stdin,
      environment: await delegatedEnvironmentForExport(),
    });
    if (result.status !== 0 || !Object.hasOwn(roleSessions, sessionId)) {
      publish(result);
      return;
    }
    let exported;
    try {
      exported = JSON.parse(result.stdout.toString("utf8"));
    } catch {
      publish(result);
      return;
    }
    const phase = roleSessions[sessionId];
    await augmentRoleExport(exported, phase);
    const count = Number(state.exportCounts[sessionId] || 0) + 1;
    state.exportCounts[sessionId] = count;
    const firstTool = exported.messages?.[0]?.parts?.find(({ type }) => type === "tool");
    if (firstTool && phase === "planner" && state.mode === "error") {
      firstTool.state = {
        status: "error",
        input: firstTool.state.input,
        error: "release smoke deterministic role failure",
        time: { start: 1, end: 2 },
      };
      await trace({ event: "session-export", phase, state: "error" });
    } else if (firstTool && phase === "planner" && count === 1) {
      firstTool.state = {
        status: "pending",
        input: firstTool.state.input,
        raw: "release smoke deterministic pending input",
      };
      await trace({ event: "session-export", phase, state: "pending" });
    } else if (firstTool && phase === "generator" && count === 1) {
      firstTool.state = {
        status: "running",
        input: firstTool.state.input,
        time: { start: 1 },
      };
      await trace({ event: "session-export", phase, state: "running" });
    } else {
      await trace({ event: "session-export", phase, state: "completed" });
    }
    await writeState(state);
    process.stdout.write(`${JSON.stringify(exported)}\n`);
    return;
  }

  if (args.length === 4
    && args[0] === "--pure"
    && args[1] === "session"
    && args[2] === "delete") {
    const result = delegate({ stdin });
    if (result.status === 0) {
      const state = await readState();
      delete state.roots[args[3]];
      await writeState(state);
    }
    publish(result);
    return;
  }

  publish(delegate({ stdin }));
}

function delegate({ stdin, environment = fixtureChildEnvironment() }) {
  const nodePath = String(process.env.AIAUTOTEST_NODE_PATH || process.execPath);
  const result = spawnSync(nodePath, [delegatedFixture, ...args], {
    cwd: process.cwd(),
    env: environment,
    input: stdin,
    encoding: null,
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  return result;
}

function publish(result) {
  if (result.stdout?.length) process.stdout.write(result.stdout);
  if (result.stderr?.length) process.stderr.write(result.stderr);
  process.exitCode = Number.isInteger(result.status) ? result.status : 1;
}

async function delegatedEnvironmentForExport() {
  const contract = {};
  for (const phase of ["planner", "generator", "healer"]) {
    const record = await readJsonIfPresent(path.join(
      process.cwd(),
      ".aiautotest-runtime",
      `fixture-command-${phase}.json`,
    ));
    if (record?.contract) Object.assign(contract, record.contract);
  }
  return {
    ...fixtureChildEnvironment(),
    ...(Object.keys(contract).length > 0
      ? { AIAUTOTEST_FIXTURE_CONTRACT_JSON: JSON.stringify(contract) }
      : {}),
  };
}

async function augmentRoleExport(exported, phase) {
  if (!new Set(["planner", "generator"]).has(phase)) return;
  const parts = exported.messages?.[0]?.parts;
  if (!Array.isArray(parts) || parts.length < 2) return;
  if (phase === "generator") {
    const record = await readJsonIfPresent(path.join(
      process.cwd(),
      ".aiautotest-runtime",
      "fixture-command-generator.json",
    ));
    const writeEvent = parts.find(({ tool }) => tool === "playwright-test_generator_write_test");
    if (record?.contract?.specFile && writeEvent?.state?.input) {
      writeEvent.state.input.code = await readFile(path.join(
        process.cwd(),
        ...record.contract.specFile.split("/"),
      ), "utf8");
    }
  }
  if (parts.some(({ tool }) => tool === "playwright-test_browser_snapshot")) return;
  const setupTool = `playwright-test_${phase}_setup_page`;
  const setupIndex = parts.findIndex(({ tool }) => tool === setupTool);
  if (setupIndex < 0) return;
  const template = parts[setupIndex];
  parts.splice(
    setupIndex + 1,
    0,
    completedToolPart(template, "browser_snapshot", {
      intent: "Capture the governed neutral page state.",
    }),
  );
}

function completedToolPart(template, rawTool, input) {
  return {
    id: `${template.id}_${rawTool}`,
    sessionID: template.sessionID,
    messageID: template.messageID,
    type: "tool",
    callID: `${template.callID}_${rawTool}`,
    tool: `playwright-test_${rawTool}`,
    state: {
      status: "completed",
      input,
      output: "release smoke real MCP call completed",
      title: rawTool,
      metadata: {},
      time: { start: 1, end: 2 },
    },
  };
}

async function runRealMcp({ phase, stage, prompt }) {
  if (!new Set(["planner", "generator", "healer"]).has(phase)) {
    throw new Error("unknown release smoke MCP phase");
  }
  const targetUrl = requireLoopbackTarget(process.env.AIAUTOTEST_TARGET_BASE_URL);
  const binding = await verifyReleaseSmokeStagedMcpBinding({
    environment: process.env,
    processPath: process.execPath,
    stageDirectory: stage,
  });
  const command = binding.command;
  const nodeModulesRoot = binding.nodeModulesRoot;
  const resolver = createRequire(path.join(path.dirname(nodeModulesRoot), "release-smoke-resolver.cjs"));
  const utilsBundlePath = resolver.resolve("playwright-core/lib/utilsBundle");
  if (!isStrictlyInside(nodeModulesRoot, utilsBundlePath)) {
    throw new Error("MCP client escaped the installed dependency root");
  }
  const { Client, StdioClientTransport } = resolver(utilsBundlePath);
  const transport = new StdioClientTransport({
    command: command[0],
    args: command.slice(1),
    cwd: stage,
    env: fixtureChildEnvironment(),
    stderr: "pipe",
  });
  let stderrBytes = 0;
  let stderrDigest = createHash("sha256");
  transport.stderr?.on("data", (chunk) => {
    stderrBytes += chunk.length;
    if (stderrBytes <= 1024 * 1024) stderrDigest.update(chunk);
  });
  const client = new Client(
    { name: "intranet-release-smoke", version: "1.0.0" },
    { capabilities: {} },
  );
  try {
    await client.connect(transport);
    const catalog = await client.listTools();
    const toolNames = catalog.tools.map(({ name }) => name).sort();
    const required = phase === "planner"
      ? ["planner_setup_page", "browser_snapshot", "planner_save_plan"]
      : phase === "generator"
        ? [
            "generator_setup_page",
            "browser_snapshot",
            "generator_read_log",
            "generator_write_test",
          ]
        : ["test_run"];
    if (required.some((name) => !toolNames.includes(name))) {
      throw new Error("installed MCP tool catalog is incomplete");
    }
    await trace({
      event: "mcp-connected",
      phase,
      headless: binding.headless,
      launcherBytes: binding.launcherBytes,
      launcherSha256: binding.launcherSha256,
      installedLauncherBytes: binding.installedLauncherBytes,
      installedLauncherSha256: binding.installedLauncherSha256,
      supportedLauncherSha256: binding.supportedLauncherSha256,
      playwrightCliSha256: sha256(await readFile(process.env.AIAUTOTEST_PLAYWRIGHT_CLI_PATH)),
      toolCatalogDigest: sha256(toolNames.join("\n")),
      browserPathConfigured: path.isAbsolute(String(process.env.PLAYWRIGHT_BROWSERS_PATH || "")),
      nodePathMatchesProcess: binding.nodePathMatchesProcess,
      ownerDigest: binding.ownerDigest,
      ownerPid: binding.ownerPid,
      ownerValid: binding.ownerValid,
      installedReleaseRoot: binding.installedReleaseRoot,
      installedLauncherPath: binding.installedLauncherPath,
      stageDirectory: binding.stageDirectory,
      configPath: binding.configPath,
      mcpOutputPath: binding.mcpOutputPath,
      nodePath: binding.nodePath,
      launcherPath: binding.launcherPath,
      playwrightCliPath: binding.playwrightCliPath,
      browserPath: binding.browserPath,
      targetBaseUrl: targetUrl,
    });
    const record = await readJsonIfPresent(path.join(
      stage,
      ".aiautotest-runtime",
      `fixture-command-${phase}.json`,
    ));
    const contract = record?.contract;
    if (!contract || typeof contract !== "object") throw new Error("role contract is unavailable");
    if (phase === "planner") {
      await callMcpTool(client, phase, "planner_setup_page", {
        project: "chromium",
        seedFile: contract.seedFile,
      });
      await callMcpTool(client, phase, "browser_snapshot", {
        intent: "Capture the governed neutral page state.",
      });
      await callMcpTool(client, phase, "planner_save_plan", officialPlanInput(contract));
      return;
    }
    if (phase === "generator") {
      const plan = await readFile(path.join(stage, ...contract.planFile.split("/")), "utf8");
      const spec = generatedSpec({
        datasetId: datasetIdFromPrompt(prompt),
      });
      await callMcpTool(client, phase, "generator_setup_page", {
        plan,
        project: "chromium",
        seedFile: contract.seedFile,
      });
      await callMcpTool(client, phase, "browser_snapshot", {
        intent: "Capture the governed neutral page state.",
      });
      await callMcpTool(client, phase, "generator_read_log", {});
      await callMcpTool(client, phase, "generator_write_test", {
        fileName: contract.specFile,
        code: spec,
      });
      const generatedPath = path.join(stage, ...contract.specFile.split("/"));
      const generatedSource = await readFile(generatedPath);
      if (!generatedSource.equals(Buffer.from(spec, "utf8"))) {
        throw new Error("installed MCP generator artifact drifted");
      }
      await trace({
        event: "mcp-artifact",
        phase,
        artifact: "generated-spec",
        path: contract.specFile,
        bytes: generatedSource.length,
        sha256: sha256(generatedSource),
      });
      return;
    }
    const governedSpecPath = path.resolve(stage, ...contract.specFile.split("/"));
    if (!isStrictlyInside(stage, governedSpecPath)) {
      throw new Error("governed release smoke spec escaped the stage");
    }
    const snapshotLocation = `tests/generated/${sha256(await readFile(governedSpecPath))}.spec.ts`;
    const testRun = await callMcpTool(
      client,
      phase,
      "test_run",
      {
        locations: [contract.specFile],
        projects: ["chromium"],
      },
      { validate: (result) => validateMcpTestRunResult(result, { location: snapshotLocation }) },
    );
    await trace({
      event: "mcp-test-run",
      phase,
      location: contract.specFile,
      project: "chromium",
      ...testRun.validation,
    });
  } finally {
    await client.close().catch(() => {});
    if (stderrBytes > 1024 * 1024) throw new Error("MCP stderr exceeded its release smoke limit");
    void stderrDigest.digest("hex");
  }
}

function fixtureChildEnvironment() {
  const environment = {};
  const exact = new Set([
    "AIAUTOTEST_HEALER_PRETEST_ENDPOINT", "AIAUTOTEST_HEALER_PRETEST_TOKEN",
    "APPDATA", "COMSPEC", "HOME", "LANG", "LC_ALL", "LOCALAPPDATA", "NO_COLOR",
    "NODE_PATH", "OPENCODE_CONFIG", "OPENCODE_MODEL", "PATH", "PATHEXT",
    "PLAYWRIGHT_BROWSERS_PATH", "SYSTEMROOT", "TEMP", "TMP", "TMPDIR", "USERPROFILE",
    "WINDIR", "XDG_CACHE_HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME",
  ]);
  const prefixes = ["AIAUTOTEST_MCP_", "AIAUTOTEST_NODE_", "AIAUTOTEST_PLAYWRIGHT_", "AIAUTOTEST_RELEASE_SMOKE_", "AIAUTOTEST_TARGET_"];
  for (const [key, value] of Object.entries(process.env)) {
    const normalized = key.toUpperCase();
    if (typeof value === "string"
      && (exact.has(normalized) || prefixes.some((prefix) => normalized.startsWith(prefix)))) {
      environment[key] = value;
    }
  }
  return environment;
}

async function callMcpTool(client, phase, tool, input, { validate } = {}) {
  const result = await client.callTool({ name: tool, arguments: input });
  if (result?.isError) {
    throw new Error(`real MCP tool failed: ${tool}`);
  }
  const validation = validate?.(result) || null;
  await trace({ event: "mcp-tool", phase, tool, status: "completed" });
  return Object.freeze({ result, validation });
}

function officialPlanInput({ planFile, seedFile, specFile }) {
  return {
    name: "Neutral behavior plan",
    fileName: planFile,
    overview: "One governed Playwright scenario generated from the frozen AutomationTask.",
    suites: [{
      name: "Neutral behavior",
      seedFile,
      tests: [{
        name: "Neutral behavior",
        file: specFile,
        steps: [
          {
            perform: "Navigate through the governed seed setup.",
            expect: ["The reviewed neutral behavior is available."],
          },
          {
            expect: ["The generated assertion reads expected values from rec.data."],
          },
        ],
      }],
    }],
  };
}

function datasetIdFromPrompt(prompt) {
  const datasetId = String(prompt).match(/loadTestRecords\("(DATA-[A-Z0-9._-]+)"\)/u)?.[1];
  if (!datasetId) throw new Error("governed dataset id is unavailable");
  return datasetId;
}

function generatedSpec({ datasetId }) {
  return [
    'import { test, expect } from "@playwright/test";',
    'import { loadTestRecords } from "../../src/data/testData";',
    "",
    `const records = loadTestRecords(${JSON.stringify(datasetId)});`,
    "for (const rec of records) {",
    '  test("neutral loopback interaction " + rec.name, async ({ page }) => {',
    '    await page.goto("/");',
    '    await page.getByLabel("Value").fill(rec.data.value);',
    '    await page.getByRole("button", { name: "Submit" }).click();',
    '    await expect(page.getByRole("status")).toHaveText("Accepted: " + rec.data.value);',
    "  });",
    "}",
    "",
  ].join("\n");
}

function requireLoopbackTarget(value) {
  const target = new URL(String(value || ""));
  if (target.protocol !== "http:" || !new Set(["127.0.0.1", "::1"]).has(target.hostname)) {
    throw new Error("release smoke target must be loopback HTTP");
  }
  return target.href;
}

function isStrictlyInside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return Boolean(relative)
    && relative !== ".."
    && !relative.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relative);
}

function pathsEqual(left, right) {
  const normalize = process.platform === "win32"
    ? (value) => path.resolve(String(value || "")).toLowerCase()
    : (value) => path.resolve(String(value || ""));
  return normalize(left) === normalize(right);
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function readJsonIfPresent(filePath) {
  try {
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

function isRunInvocation() {
  return args[0] === "--pure" && args[1] === "run";
}

function matches(...expected) {
  return args.length === expected.length
    && args.every((value, index) => value === expected[index]);
}

function option(name) {
  const index = args.indexOf(name);
  return index === -1 ? "" : args[index + 1];
}

function configureGenerationScenario(state, prompt) {
  const recoveryAttempt = prompt.includes("single fresh recovery attempt");
  if (prompt.includes("RELEASE_SMOKE_EXPORT_ERROR_PERSISTENT")) {
    state.mode = "error";
    state.scenario = "persistent";
    state.attempt = recoveryAttempt ? 2 : 1;
    return;
  }
  if (prompt.includes("RELEASE_SMOKE_EXPORT_ERROR_ONCE")) {
    state.mode = recoveryAttempt ? "success" : "error";
    state.scenario = "recovery";
    state.attempt = recoveryAttempt ? 2 : 1;
    return;
  }
  state.mode = "success";
  state.scenario = "happy";
  state.attempt = 1;
}

function requireStateRoot() {
  const value = String(process.env.AIAUTOTEST_RELEASE_SMOKE_STATE_ROOT || "");
  if (!path.isAbsolute(value)) throw new Error("release smoke state root is unavailable");
  return path.resolve(value);
}

function statePath(stage = process.cwd()) {
  const key = createHash("sha256")
    .update(path.resolve(stage).toLowerCase())
    .digest("hex");
  return path.join(requireStateRoot(), `stage-${key}.json`);
}

async function readState(stage = process.cwd()) {
  const filePath = statePath(stage);
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8"));
    return {
      mode: parsed.mode === "error" ? "error" : "success",
      scenario: ["happy", "recovery", "persistent"].includes(parsed.scenario)
        ? parsed.scenario
        : "happy",
      attempt: [1, 2].includes(parsed.attempt) ? parsed.attempt : 1,
      roots: parsed.roots && typeof parsed.roots === "object" ? parsed.roots : {},
      exportCounts: parsed.exportCounts && typeof parsed.exportCounts === "object"
        ? parsed.exportCounts
        : {},
    };
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    return { mode: "success", scenario: "happy", attempt: 1, roots: {}, exportCounts: {} };
  }
}

async function writeState(state, stage = process.cwd()) {
  const filePath = statePath(stage);
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(state)}\n`, { encoding: "utf8", flag: "wx" });
  await rename(temporaryPath, filePath);
}

async function trace(event) {
  const root = requireStateRoot();
  const state = await readState();
  await mkdir(root, { recursive: true });
  await appendFile(
    path.join(root, "trace.jsonl"),
    `${JSON.stringify({
      schemaVersion: "intranet-release-smoke-trace.v1",
      stageDirectory: path.resolve(process.cwd()),
      scenario: state.scenario,
      attempt: state.attempt,
      ...event,
    })}\n`,
    "utf8",
  );
}
