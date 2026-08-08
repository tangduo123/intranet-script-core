import { mkdir, readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const fixtureOpenCodeVersion = String(
  process.env.AIAUTOTEST_FIXTURE_OPENCODE_VERSION || "1.18.9",
);

if (args.length === 1 && args[0] === "run-test-mcp-server") {
  const visibleKeys = [
    "AIAUTOTEST_BROWSER_PROXY",
    "AIAUTOTEST_TARGET_BASE_URL",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "ALL_PROXY",
    "NODE_PATH",
    "PLAYWRIGHT_MCP_OUTPUT_DIR",
    "PLAYWRIGHT_MCP_OUTPUT_MAX_SIZE",
  ];
  process.stdout.write(`${JSON.stringify(Object.fromEntries(
    visibleKeys
      .filter((key) => process.env[key] !== undefined)
      .map((key) => [key, process.env[key]]),
  ))}\n`);
  process.exit(0);
}

if (args.length === 1 && args[0] === "--version") {
  process.stdout.write(`opencode ${fixtureOpenCodeVersion}\n`);
  process.exit(0);
}

if (matches("--pure", "debug", "config")) {
  const source = await readFile(process.env.OPENCODE_CONFIG, "utf8");
  const config = JSON.parse(resolveEnvironmentSource(source));
  process.stdout.write(`${JSON.stringify(normalizeOpenCodePermissionConfig(resolveEnvironment(config)))}\n`);
  process.exit(0);
}

if (args.length === 3 && args[0] === "--pure" && args[1] === "models") {
  process.stdout.write(`${process.env.OPENCODE_MODEL}\n`);
  process.exit(0);
}

if (matches("--pure", "mcp", "list")) {
  process.stdout.write("MCP servers\n● playwright-test connected\n");
  process.exit(0);
}

if (
  [10, 12, 14].includes(args.length)
  && args[0] === "--pure"
  && args[1] === "run"
  && option("--agent") === "intranet-script-core-orchestrator"
  && option("--format") === "json"
  && (!args.includes("--model") || option("--model"))
  && /^aiautotest-[a-f0-9]{48}$/.test(option("--title"))
  && option("--dir")
) {
  const stdin = readFileSync(0, "utf8");
  if (stdin.includes("intranet-opencode-auth-preflight.v1")) {
    emitEvents({
      parentSessionId: "ses_fixture_preflight",
      output: {
        schemaVersion: "intranet-opencode-auth-preflight.v1",
        nonce: "AIAUTOTEST-OPENCODE-AUTH-MODEL-PREFLIGHT-V1",
        outputProtocol: "playwright-role-output.v2",
        completionProtocol: "intranet-opencode-generation-completion.v1",
      },
      roles: [],
    });
    process.exit(0);
  }
  const request = parsePrefixedJson(stdin, "FROZEN_GENERATION_REQUEST_JSON:");
  const contract = parsePrefixedJson(stdin, "COMMAND_CONTRACT_JSON:");
  const output = roleOutput({
    planPath: contract.planFile,
    seedPath: contract.seedFile,
    specPath: contract.specFile,
  });
  const stageDirectory = option("--dir");
  await mkdir(path.join(stageDirectory, path.dirname(contract.planFile)), { recursive: true });
  await mkdir(path.join(stageDirectory, path.dirname(contract.specFile)), { recursive: true });
  await mkdir(path.join(stageDirectory, "test-results"), { recursive: true });
  await writeFile(path.join(stageDirectory, contract.planFile), output.plan.content, "utf8");
  await writeFile(path.join(stageDirectory, contract.specFile), output.spec.content, "utf8");
  await writeFile(
    path.join(stageDirectory, "test-results", ".last-run.json"),
    `${JSON.stringify({ status: "passed", failedTests: [] })}\n`,
    "utf8",
  );
  emitEvents({
    parentSessionId: "ses_fixture_parent",
    output: {
      schemaVersion: "intranet-opencode-generation-completion.v1",
      status: "completed",
      planFile: contract.planFile,
      specFile: contract.specFile,
    },
    roles: contract.roleTasks.map((task, index) => [
      task.role,
      ["ses_fixture_planner", "ses_fixture_generator", "ses_fixture_healer"][index],
      task,
    ]),
  });
  process.exit(0);
}

if (args.length === 3 && args[0] === "--pure" && args[1] === "export") {
  const role = {
    ses_fixture_preflight: "intranet-script-core-orchestrator",
    ses_fixture_parent: "intranet-script-core-orchestrator",
    ses_fixture_planner: "playwright-test-planner",
    ses_fixture_generator: "playwright-test-generator",
    ses_fixture_healer: "playwright-test-healer",
  }[args[2]];
  if (!role) {
    process.stderr.write("unknown fake session\n");
    process.exit(3);
  }
  process.stdout.write(`${JSON.stringify(await exportedSession(args[2], role))}\n`);
  process.exit(0);
}

if (
  args.length === 4
  && args[0] === "--pure"
  && args[1] === "session"
  && args[2] === "delete"
) {
  process.stdout.write(`Session ${args[3]} deleted\n`);
  process.exit(0);
}

process.stderr.write("unsupported fake OpenCode invocation\n");
process.exit(2);

function matches(...expected) {
  return args.length === expected.length && args.every((value, index) => value === expected[index]);
}

function option(name) {
  const index = args.indexOf(name);
  return index === -1 ? "" : args[index + 1];
}

function resolveEnvironment(value) {
  if (Array.isArray(value)) return value.map(resolveEnvironment);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolveEnvironment(item)]));
  }
  const match = typeof value === "string" && value.match(/^\{env:([A-Z][A-Z0-9_]*)\}$/);
  return match ? String(process.env[match[1]] || "") : value;
}

function resolveEnvironmentSource(source) {
  return String(source).replace(/\{env:([A-Z][A-Z0-9_]*)\}/g, (_, name) => (
    String(process.env[name] || "")
  ));
}

function normalizeOpenCodePermissionConfig(value) {
  const config = structuredClone(value);
  config.permission = {
    ...openCodeToolPermission(config.tools),
    ...(config.permission || {}),
  };
  config.agent = Object.fromEntries(Object.entries(config.agent).map(([name, agent]) => [
    name,
    {
      ...agent,
      options: { ...(agent.options || {}) },
      permission: {
        ...openCodeToolPermission(agent.tools),
        ...(agent.permission || {}),
      },
    },
  ]));
  return config;
}

function openCodeToolPermission(tools) {
  const permission = {};
  for (const [name, enabled] of Object.entries(tools || {})) {
    permission[["write", "edit", "patch"].includes(name) ? "edit" : name] = enabled
      ? "allow"
      : "deny";
  }
  return permission;
}

function parsePrefixedJson(stdin, prefix) {
  const line = stdin.split(/\r?\n/).find((value) => value.startsWith(prefix));
  if (!line) throw new Error(`missing ${prefix}`);
  return JSON.parse(line.slice(prefix.length));
}

function emitEvents({ parentSessionId, output, roles }) {
  const events = [
    ...roles.flatMap(([role, sessionId, task], index) => [
      { type: "step_start", timestamp: index * 3 + 1, sessionID: parentSessionId, part: { type: "step-start" } },
      taskEvent(parentSessionId, role, sessionId, index * 3 + 2, task),
      { type: "step_finish", timestamp: index * 3 + 3, sessionID: parentSessionId, part: { type: "step-finish" } },
    ]),
    {
      type: "step_start",
      timestamp: roles.length * 3 + 1,
      sessionID: parentSessionId,
      part: { type: "step-start" },
    },
    {
      type: "text",
      timestamp: roles.length * 3 + 2,
      sessionID: parentSessionId,
      part: { type: "text", text: JSON.stringify(output), time: { end: roles.length * 3 + 2 } },
    },
    {
      type: "step_finish",
      timestamp: roles.length * 3 + 3,
      sessionID: parentSessionId,
      part: { type: "step-finish" },
    },
  ];
  process.stdout.write(`${events.map((event) => JSON.stringify(event)).join("\n")}\n`);
}

function taskEvent(parentSessionId, role, sessionId, timestamp, task) {
  const { providerID, modelID } = fixtureModelIdentity();
  return {
    type: "tool_use",
    timestamp,
    sessionID: parentSessionId,
    part: {
      type: "tool",
      tool: "task",
      sessionID: parentSessionId,
      state: {
        status: "completed",
        input: {
          description: task.description,
          prompt: task.prompt,
          subagent_type: role,
        },
        metadata: {
          parentSessionId,
          sessionId,
          model: { providerID, modelID },
        },
        output: `<task id="${sessionId}" state="completed"><task_result>complete</task_result></task>`,
      },
    },
  };
}

async function exportedSession(sessionId, role) {
  const stage = path.dirname(process.env.OPENCODE_CONFIG);
  const { providerID, modelID } = fixtureModelIdentity();
  if (sessionId === "ses_fixture_preflight") {
    return {
      info: {
        id: sessionId,
        version: fixtureOpenCodeVersion,
        directory: stage,
        title: "OpenCode capability preflight",
        time: { created: 1, updated: 2 },
      },
      messages: [{
        info: {
          id: "msg_fixture_preflight",
          sessionID: sessionId,
          role: "assistant",
          agent: "intranet-script-core-orchestrator",
          providerID,
          modelID,
          time: { created: 1, completed: 2 },
        },
        parts: [{
          id: "prt_fixture_preflight",
          sessionID: sessionId,
          messageID: "msg_fixture_preflight",
          type: "text",
          text: "fixture capability preflight",
        }],
      }],
    };
  }
  const contract = JSON.parse(process.env.AIAUTOTEST_FIXTURE_CONTRACT_JSON || "null");
  if (!contract || typeof contract !== "object") throw new Error("missing fixture command contract");
  const planPath = contract.planFile;
  const specPath = contract.specFile;
  const seedPath = contract.seedFile;
  const plan = await readFile(path.join(stage, planPath), "utf8");
  const spec = await readFile(path.join(stage, specPath), "utf8");
  const generatorCheckpoint = roleOutput({ planPath, seedPath, specPath }).spec.content;
  const plannerInput = officialPlanInput({ planPath, seedPath, specPath });
  const tools = {
    "intranet-script-core-orchestrator": [],
    "playwright-test-planner": [
      ["playwright-test_planner_setup_page", { project: "chromium", seedFile: seedPath }],
      ["playwright-test_planner_save_plan", plannerInput],
    ],
    "playwright-test-generator": [
      ["read", { filePath: planPath }],
      ["playwright-test_generator_setup_page", {
        project: "chromium",
        seedFile: seedPath,
        plan,
      }],
      ["playwright-test_generator_read_log", {}],
      ["playwright-test_generator_write_test", { fileName: specPath, code: generatorCheckpoint }],
    ],
    "playwright-test-healer": [
      ["playwright-test_test_run", { locations: [specPath], projects: ["chromium"] }],
    ],
  }[role];
  return {
    info: {
      id: sessionId,
      ...(role === "intranet-script-core-orchestrator" ? {} : { parentID: "ses_fixture_parent" }),
      version: fixtureOpenCodeVersion,
      directory: stage,
      title: `${role} fixture export`,
      time: { created: 1, updated: 2 },
    },
    messages: [{
      info: {
        id: `msg_${role}`,
        sessionID: sessionId,
        role: "assistant",
        agent: role,
        providerID,
        modelID,
        time: { created: 1, completed: 2 },
      },
      parts: tools.map(([tool, input], index) => ({
        id: `prt_${index}`,
        sessionID: sessionId,
        messageID: `msg_${role}`,
        type: "tool",
        callID: `call_${index}`,
        tool,
        state: {
          status: "completed",
          input,
          output: "fixture complete",
          title: tool,
          metadata: {},
          time: { start: 1, end: 2 },
        },
      })),
    }],
  };
}

function fixtureModelIdentity() {
  const [providerID, ...modelParts] = String(
    process.env.OPENCODE_MODEL || "fixture-provider/fixture-model",
  ).split("/");
  return { providerID, modelID: modelParts.join("/") };
}

function roleOutput({ planPath, seedPath, specPath }) {
  const specContent = [
    'import { test, expect } from "@playwright/test";',
    'import { loadTestRecords } from "../../src/data/testData";',
    "",
    'const records = loadTestRecords("DATA-000001");',
    "for (const rec of records) {",
    '  test("frozen neutral behavior " + rec.name, async ({ page }) => {',
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    "  });",
    "}",
    "",
  ].join("\n");
  const planContent = renderOfficialPlan(officialPlanInput({ planPath, seedPath, specPath }));
  return {
    protocolVersion: "playwright-role-output.v2",
    roles: [
      { role: "planner", status: "completed", tools: ["playwright-planner"], writes: [planPath] },
      { role: "generator", status: "completed", tools: ["playwright-generator"], writes: [specPath] },
      { role: "healer", status: "completed", tools: ["playwright-healer"], writes: [specPath] },
    ],
    plan: { path: planPath, content: planContent },
    spec: { path: specPath, content: specContent },
    files: [{ path: specPath, content: specContent }],
    logSummary: [
      { role: "planner", code: "ROLE_COMPLETED" },
      { role: "generator", code: "ROLE_COMPLETED" },
      { role: "healer", code: "ROLE_COMPLETED" },
    ],
  };
}

function officialPlanInput({ planPath, seedPath, specPath }) {
  return {
    name: "Neutral behavior plan",
    fileName: planPath,
    overview: "One governed Playwright scenario generated from the frozen AutomationTask.",
    suites: [{
      name: "Neutral behavior",
      seedFile: seedPath,
      tests: [{
        name: "Neutral behavior",
        file: specPath,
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

function renderOfficialPlan(params) {
  const lines = [
    `# ${params.name}`,
    "",
    "## Application Overview",
    "",
    params.overview,
    "",
    "## Test Scenarios",
  ];
  for (let i = 0; i < params.suites.length; i += 1) {
    const suite = params.suites[i];
    lines.push("", `### ${i + 1}. ${suite.name}`, "", `**Seed:** \`${suite.seedFile}\``);
    for (let j = 0; j < suite.tests.length; j += 1) {
      const plannedTest = suite.tests[j];
      lines.push(
        "",
        `#### ${i + 1}.${j + 1}. ${plannedTest.name}`,
        "",
        `**File:** \`${plannedTest.file}\``,
        "",
        "**Steps:**",
      );
      for (let k = 0; k < plannedTest.steps.length; k += 1) {
        const step = plannedTest.steps[k];
        lines.push(`  ${k + 1}. ${step.perform ?? "-"}`);
        for (const expected of step.expect) lines.push(`    - expect: ${expected}`);
      }
    }
  }
  lines.push("");
  return lines.join("\n");
}
