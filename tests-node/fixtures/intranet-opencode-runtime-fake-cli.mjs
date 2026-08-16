import { mkdir, readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const fixtureOpenCodeVersion = String(
  process.env.AIAUTOTEST_FIXTURE_OPENCODE_VERSION || "1.18.9",
);
const fixtureCapabilityProbe = Object.freeze({
  command: "intranet-opencode-capability-probe",
  description: "Verify the selected OpenCode model can execute a governed subtask",
  role: "intranet-opencode-capability-probe",
  sessionIds: Object.freeze(["ses_fixture_probe", "ses_fixture_probe_resume"]),
});
const fixtureCommands = Object.freeze({
  "intranet-playwright-plan": Object.freeze({
    phase: "planner",
    description: "Plan one governed Playwright scenario",
    role: "playwright-test-planner",
    sessionId: "ses_fixture_planner",
  }),
  "intranet-playwright-generate": Object.freeze({
    phase: "generator",
    description: "Generate one governed Playwright spec",
    role: "playwright-test-generator",
    sessionId: "ses_fixture_generator",
  }),
  "intranet-playwright-heal": Object.freeze({
    phase: "healer",
    description: "Validate and heal the governed Playwright spec",
    role: "playwright-test-healer",
    sessionId: "ses_fixture_healer",
  }),
});

if (args[0] === "run-test-mcp-server") {
  const visibleKeys = [
    "AIAUTOTEST_BROWSER_PROXY",
    "AIAUTOTEST_TARGET_BASE_URL",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "ALL_PROXY",
    "NODE_PATH",
    "PLAYWRIGHT_BROWSERS_PATH",
    "PLAYWRIGHT_MCP_OUTPUT_DIR",
    "PLAYWRIGHT_MCP_OUTPUT_MAX_SIZE",
  ];
  process.stdout.write(`${JSON.stringify({
    arguments: args,
    environment: Object.fromEntries(
      visibleKeys
        .filter((key) => process.env[key] !== undefined)
        .map((key) => [key, process.env[key]]),
    ),
  })}\n`);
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
  isOpenCodeRun()
  && option("--command") === fixtureCapabilityProbe.command
  && (
    (/^aiautotest-[a-f0-9]{48}$/.test(option("--title")) && !option("--session"))
    || (!option("--title") && option("--session") === "ses_fixture_preflight")
  )
  && option("--dir")
) await runCapabilityProbeCommand();

if (
  isOpenCodeRun()
  && option("--command")
  && option("--command") !== fixtureCapabilityProbe.command
  && option("--dir")
  && Boolean(option("--title")) !== Boolean(option("--session"))
) await runGenerationCommand();

if (args.length === 3 && args[0] === "--pure" && args[1] === "export") {
  const role = {
    ses_fixture_preflight: "intranet-script-core-orchestrator",
    ses_fixture_probe: "intranet-opencode-capability-probe",
    ses_fixture_probe_resume: "intranet-opencode-capability-probe",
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

function isOpenCodeRun() {
  return args[0] === "--pure"
    && args[1] === "run"
    && option("--agent") === "intranet-script-core-orchestrator"
    && option("--format") === "json"
    && (!args.includes("--model") || Boolean(option("--model")));
}

async function runCapabilityProbeCommand() {
  const prompt = readFileSync(0, "utf8");
  const nonce = prompt.match(/FRESH_CAPABILITY_NONCE:(AIAUTOTEST-OPENCODE-CAPABILITY-PROBE-V1-[a-f0-9]{48})/)?.[1];
  if (!nonce) throw new Error("missing fixture capability nonce");
  const stageDirectory = option("--dir");
  const recordPath = path.join(
    stageDirectory,
    ".aiautotest-runtime",
    "fixture-capability-probe.json",
  );
  const resume = Boolean(option("--session"));
  const state = resume
    ? JSON.parse(await readFile(recordPath, "utf8"))
    : { probes: [] };
  if (
    !Array.isArray(state.probes)
    || state.probes.length !== (resume ? 1 : 0)
    || (resume && state.probes[0].nonce === nonce)
  ) throw new Error("invalid fixture capability resume state");
  const record = {
    command: fixtureCapabilityProbe.command,
    description: fixtureCapabilityProbe.description,
    nonce,
    prompt,
    role: fixtureCapabilityProbe.role,
    sessionId: fixtureCapabilityProbe.sessionIds[state.probes.length],
    task: {
      command: fixtureCapabilityProbe.command,
      description: fixtureCapabilityProbe.description,
      prompt,
      subagent_type: fixtureCapabilityProbe.role,
    },
  };
  state.probes.push(record);
  const fixtureRuntimeDirectory = path.join(stageDirectory, ".aiautotest-runtime");
  await mkdir(fixtureRuntimeDirectory, { recursive: true });
  await writeFile(
    recordPath,
    `${JSON.stringify(state)}\n`,
    "utf8",
  );
  emitCommandEvents({
    commandContract: { ...record, phase: "capability-probe" },
    parentSessionId: "ses_fixture_preflight",
    task: record.task,
  });
  process.exit(0);
}

async function runGenerationCommand() {
  const command = option("--command");
  const commandContract = fixtureCommands[command];
  if (!commandContract) throw new Error("unknown fixture generation command");
  const firstCommand = commandContract.phase === "planner";
  if (
    (firstCommand && (!option("--title") || option("--session")))
    || (!firstCommand && (option("--session") !== "ses_fixture_parent" || option("--title")))
  ) throw new Error("invalid fixture generation session binding");
  const prompt = readFileSync(0, "utf8");
  const stageDirectory = option("--dir");
  const contract = fixtureContractFromPrompt({ phase: commandContract.phase, prompt });
  const output = roleOutput({
    planPath: contract.planFile || "plans/AUT-000001.plan.md",
    seedPath: contract.seedFile || "tests/seed.spec.ts",
    specPath: contract.specFile || "tests/generated/AUT-000001.spec.ts",
  });
  if (commandContract.phase === "planner") {
    await mkdir(path.join(stageDirectory, path.dirname(contract.planFile)), { recursive: true });
    await writeFile(path.join(stageDirectory, contract.planFile), output.plan.content, "utf8");
  } else if (commandContract.phase === "generator") {
    await readFile(path.join(stageDirectory, contract.planFile), "utf8");
    await mkdir(path.join(stageDirectory, path.dirname(contract.specFile)), { recursive: true });
    await writeFile(path.join(stageDirectory, contract.specFile), output.spec.content, "utf8");
  } else {
    await readFile(path.join(stageDirectory, contract.specFile), "utf8");
    await mkdir(path.join(stageDirectory, "test-results"), { recursive: true });
    await writeFile(
      path.join(stageDirectory, "test-results", ".last-run.json"),
      `${JSON.stringify({ status: "passed", failedTests: [] })}\n`,
      "utf8",
    );
  }
  const task = {
    command,
    description: commandContract.description,
    prompt,
    subagent_type: commandContract.role,
  };
  const fixtureRuntimeDirectory = path.join(stageDirectory, ".aiautotest-runtime");
  await mkdir(fixtureRuntimeDirectory, { recursive: true });
  await writeFile(
    path.join(fixtureRuntimeDirectory, `fixture-command-${commandContract.phase}.json`),
    `${JSON.stringify({ ...commandContract, command, contract, task })}\n`,
    "utf8",
  );
  emitCommandEvents({
    commandContract,
    parentSessionId: "ses_fixture_parent",
    task,
  });
  process.exit(0);
}

function fixtureContractFromPrompt({ phase, prompt }) {
  const required = (pattern, label) => {
    const value = String(prompt).match(pattern)?.[1];
    if (!value) throw new Error(`missing fixture ${label}`);
    return value;
  };
  if (phase === "planner") {
    return {
      seedFile: required(/\bseedFile \"([^\"]+)\"/, "seed path"),
      planFile: required(/\bSave only to \"([^\"]+\.plan\.md)\"/, "plan path"),
      specFile: required(/\bUse \"([^\"]+\.spec\.ts)\" as the planned test file/, "spec path"),
    };
  }
  if (phase === "generator") {
    return {
      seedFile: required(/\bseedFile \"([^\"]+)\"/, "seed path"),
      planFile: required(/\bread \"([^\"]+\.plan\.md)\"/, "plan path"),
      specFile: required(/\bWrite only \"([^\"]+\.spec\.ts)\"/, "spec path"),
    };
  }
  return {
    specFile: required(/\bOperate only on \"([^\"]+\.spec\.ts)\"/, "spec path"),
  };
}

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

function emitCommandEvents({ commandContract, parentSessionId, task }) {
  const events = [
    {
      ...taskEvent(
        parentSessionId,
        commandContract.role,
        commandContract.sessionId,
        1,
        task,
      ),
      harmlessEnvelopeField: "fixture-compatible-addition",
    },
    { type: "step_start", timestamp: 2, sessionID: parentSessionId, part: { type: "step-start" } },
    {
      type: "reasoning",
      timestamp: 3,
      sessionID: parentSessionId,
      part: { type: "reasoning", text: "fixture summary reasoning" },
    },
    {
      type: "text",
      timestamp: 4,
      sessionID: parentSessionId,
      part: {
        type: "text",
        text: `Role ${commandContract.phase} finished; this summary is deliberately non-JSON.`,
        harmlessPartField: true,
      },
    },
    { type: "step_finish", timestamp: 5, sessionID: parentSessionId, part: { type: "step-finish" } },
  ];
  process.stdout.write(`${events.map((event) => JSON.stringify(event)).join("\n")}\n`);
}

function taskEvent(parentSessionId, role, sessionId, timestamp, task) {
  const { providerID, modelID } = fixtureModelIdentity();
  const generationRoleIndex = [
    "playwright-test-planner",
    "playwright-test-generator",
    "playwright-test-healer",
  ].indexOf(role);
  const messageSuffix = generationRoleIndex === -1
    ? `probe_${String(timestamp).padStart(8, "0")}`
    : `parent_task_${generationRoleIndex}`;
  return {
    type: "tool_use",
    timestamp,
    sessionID: parentSessionId,
    part: {
      id: `prt_fixture_${messageSuffix}`,
      messageID: `msg_fixture_${messageSuffix}`,
      type: "tool",
      callID: `call_fixture_${messageSuffix}`,
      tool: "task",
      sessionID: parentSessionId,
      state: {
        status: "completed",
        input: {
          description: task.description,
          prompt: task.prompt,
          subagent_type: role,
          ...(task.command ? { command: task.command } : {}),
        },
        metadata: {
          parentSessionId,
          sessionId,
          model: { providerID, modelID },
          harmlessMetadataField: "fixture-compatible-addition",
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
    return exportedCapabilityProbeParent({ modelID, providerID, stage });
  }
  if (["ses_fixture_probe", "ses_fixture_probe_resume"].includes(sessionId)) {
    return exportedCapabilityProbeChild({ modelID, providerID, sessionId, stage });
  }
  const contract = JSON.parse(process.env.AIAUTOTEST_FIXTURE_CONTRACT_JSON || "null");
  if (!contract || typeof contract !== "object") throw new Error("missing fixture command contract");
  if (sessionId === "ses_fixture_parent") {
    return exportedParentSession({ modelID, providerID, stage });
  }
  const planPath = contract.planFile;
  const specPath = contract.specFile;
  const seedPath = contract.seedFile;
  const plan = await readOptionalStageFile(path.join(stage, planPath));
  const spec = role === "playwright-test-planner"
    ? ""
    : await readOptionalStageFile(path.join(stage, specPath));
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

async function readOptionalStageFile(filePath) {
  try {
    return await readFile(filePath, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") return "";
    throw error;
  }
}

async function readCapabilityProbeRecord(stage) {
  return JSON.parse(await readFile(
    path.join(stage, ".aiautotest-runtime", "fixture-capability-probe.json"),
    "utf8",
  ));
}

async function exportedCapabilityProbeParent({ modelID, providerID, stage }) {
  const state = await readCapabilityProbeRecord(stage);
  if (!Array.isArray(state.probes) || state.probes.length !== 2) {
    throw new Error("incomplete fixture capability probe state");
  }
  const messages = state.probes.map((record, index) => ({
    info: {
      id: `msg_fixture_probe_task_${index}`,
      sessionID: "ses_fixture_preflight",
      role: "assistant",
      agent: record.role,
      providerID,
      modelID,
      time: { created: index * 3 + 1, completed: index * 3 + 3 },
    },
    parts: [{
      id: `prt_fixture_probe_task_${index}`,
      sessionID: "ses_fixture_preflight",
      messageID: `msg_fixture_probe_task_${index}`,
      type: "tool",
      tool: "task",
      callID: `call_fixture_probe_task_${index}`,
      state: {
        status: "completed",
        input: record.task,
        output: `<task id="${record.sessionId}" state="completed"><task_result>probe complete</task_result></task>`,
        title: record.description,
        metadata: {
          parentSessionId: "ses_fixture_preflight",
          sessionId: record.sessionId,
          model: { providerID, modelID },
          harmlessMetadataField: "fixture-compatible-addition",
        },
        time: { start: index * 3 + 1, end: index * 3 + 3 },
      },
    }],
  }));
  messages.push({
    info: {
      id: "msg_fixture_probe_summary",
      sessionID: "ses_fixture_preflight",
      role: "assistant",
      agent: "intranet-script-core-orchestrator",
      providerID,
      modelID,
      time: { created: 7, completed: 8 },
    },
    parts: [{
      id: "prt_fixture_probe_summary",
      sessionID: "ses_fixture_preflight",
      messageID: "msg_fixture_probe_summary",
      type: "text",
      text: "Arbitrary root summary; it is not capability evidence.",
    }],
  });
  return {
    info: {
      id: "ses_fixture_preflight",
      version: fixtureOpenCodeVersion,
      directory: stage,
      title: "OpenCode capability probe",
      time: { created: 1, updated: 8 },
    },
    messages,
  };
}

async function exportedCapabilityProbeChild({ modelID, providerID, sessionId, stage }) {
  const state = await readCapabilityProbeRecord(stage);
  const record = state.probes?.find((probe) => probe.sessionId === sessionId);
  if (!record) throw new Error("unknown fixture capability probe child");
  return {
    info: {
      id: record.sessionId,
      parentID: "ses_fixture_preflight",
      version: fixtureOpenCodeVersion,
      directory: stage,
      title: "OpenCode capability probe child",
      time: { created: 1, updated: 2 },
    },
    messages: [{
      info: {
        id: "msg_fixture_probe_child",
        sessionID: record.sessionId,
        role: "assistant",
        agent: record.role,
        providerID,
        modelID,
        time: { created: 1, completed: 2 },
      },
      parts: [{
        id: "prt_fixture_probe_child",
        sessionID: record.sessionId,
        messageID: "msg_fixture_probe_child",
        type: "text",
        text: `## Capability response\n\nThe fresh nonce is **${record.nonce}**.`,
      }],
    }],
  };
}

async function exportedParentSession({ modelID, providerID, stage }) {
  const phases = ["planner", "generator", "healer"];
  const tasks = [];
  for (const phase of phases) {
    try {
      tasks.push(JSON.parse(await readFile(
        path.join(stage, ".aiautotest-runtime", `fixture-command-${phase}.json`),
        "utf8",
      )));
    } catch (error) {
      if (error?.code === "ENOENT") break;
      throw error;
    }
  }
  const taskMessages = tasks.map((entry, index) => ({
    info: {
      id: `msg_fixture_parent_task_${index}`,
      sessionID: "ses_fixture_parent",
      role: "assistant",
      agent: entry.role,
      providerID,
      modelID,
      finish: "tool-calls",
      time: { created: index * 3 + 1, completed: index * 3 + 3 },
    },
    parts: [{
      id: `prt_fixture_parent_task_${index}`,
      sessionID: "ses_fixture_parent",
      messageID: `msg_fixture_parent_task_${index}`,
      type: "tool",
      tool: "task",
      callID: `call_fixture_parent_task_${index}`,
      state: {
        status: "completed",
        input: entry.task,
        output: `<task id="${entry.sessionId}" state="completed"><task_result>complete</task_result></task>`,
        title: entry.description,
        metadata: {
          parentSessionId: "ses_fixture_parent",
          sessionId: entry.sessionId,
          model: { providerID, modelID },
          harmlessMetadataField: "fixture-compatible-addition",
        },
        time: { start: index * 3 + 1, end: index * 3 + 2 },
      },
    }],
  }));
  const messages = taskMessages.flatMap((taskMessage, index) => {
    const messageID = `msg_fixture_parent_summary_${index}`;
    return [taskMessage, {
      info: {
        id: messageID,
        sessionID: "ses_fixture_parent",
        role: "assistant",
        agent: "intranet-script-core-orchestrator",
        providerID,
        modelID,
        time: { created: index * 3 + 3 },
      },
      parts: [
        {
          id: `prt_fixture_parent_summary_${index}_step_start`,
          sessionID: "ses_fixture_parent",
          messageID,
          type: "step-start",
        },
        {
          id: `prt_fixture_parent_summary_${index}_text`,
          sessionID: "ses_fixture_parent",
          messageID,
          type: "text",
          text: "governed role complete",
        },
        {
          id: `prt_fixture_parent_summary_${index}_step_finish`,
          sessionID: "ses_fixture_parent",
          messageID,
          type: "step-finish",
          reason: "stop",
          cost: 0,
          tokens: {
            input: 1,
            output: 1,
            reasoning: 0,
            cache: { read: 0, write: 0 },
          },
        },
      ],
    }];
  });
  return {
    info: {
      id: "ses_fixture_parent",
      version: fixtureOpenCodeVersion,
      directory: stage,
      title: "intranet-script-core fixture export",
      time: { created: 1, updated: 11 },
    },
    messages,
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
