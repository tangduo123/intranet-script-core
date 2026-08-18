import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";

import { MANAGED_PROCESS_COMPLETE, runManagedProcess } from "./intranet-managed-process.mjs";

export const CANONICAL_OFFICIAL_ROLE_JSONL_PROTOCOL = "aiautotest-official-role-jsonl.v1";

const DOCTOR_RECEIPT_SCHEMA = "intranet-opencode-doctor.v1";
const PROOF_SCOPE = "MVP1-OFFICIAL-ROLE-PROOF";
const MAX_JSONL_LINE_BYTES = 64 * 1024;
const MAX_STAGED_FILE_BYTES = 1024 * 1024;
const SAFE_BASE_ENV_KEYS = new Set([
  "CI",
  "ComSpec",
  "FORCE_COLOR",
  "LANG",
  "LC_ALL",
  "NO_COLOR",
  "PATH",
  "PATHEXT",
  "PLAYWRIGHT_BROWSERS_PATH",
  "SystemRoot",
  "TEMP",
  "TMP",
  "WINDIR",
].map((key) => key.toUpperCase()));
const RESERVED_ENV_KEYS = new Set([
  "AIAUTOTEST_INPUT_DIGEST",
  "AIAUTOTEST_REQUEST_ID",
  "AIAUTOTEST_ROLE",
].map((key) => key.toUpperCase()));
const ROLE_ORDER = ["planner", "generator", "healer"];
const ROLE_SUMMARY_TOOL = {
  planner: "playwright-planner",
  generator: "playwright-generator",
  healer: "playwright-healer",
};
const TOOL_PATH_CONTRACT = Object.freeze({
  planner_setup_page: undefined,
  planner_save_plan: "plan.md",
  generator_setup_page: undefined,
  generator_read_log: undefined,
  generator_write_test: "spec.ts",
  test_run: undefined,
  edit: "spec.ts",
});
const OFFICIAL_ROLE_DEFINITIONS = Object.freeze([
  Object.freeze({ role: "planner", path: "config/intranet-opencode/prompts/playwright-test-planner.md" }),
  Object.freeze({ role: "generator", path: "config/intranet-opencode/prompts/playwright-test-generator.md" }),
  Object.freeze({ role: "healer", path: "config/intranet-opencode/prompts/playwright-test-healer.md" }),
]);
const DEFAULT_ROLE_POLICY = Object.freeze({
  planner: Object.freeze({
    allowedTools: Object.freeze([
      "planner_setup_page", "planner_save_plan", "search", "browser_click", "browser_close", "browser_console_messages",
      "browser_drag", "browser_evaluate", "browser_file_upload", "browser_handle_dialog", "browser_hover",
      "browser_navigate", "browser_navigate_back", "browser_network_request", "browser_network_requests",
      "browser_press_key", "browser_run_code_unsafe", "browser_select_option", "browser_snapshot",
      "browser_take_screenshot", "browser_type", "browser_wait_for",
    ]),
    startTool: "planner_setup_page",
    endTools: Object.freeze(["planner_save_plan"]),
    writes: Object.freeze(["plan.md", "handoff.txt"]),
    files: Object.freeze(["input.json", "plan.md", "handoff.txt"]),
    requiresHandoff: false,
  }),
  generator: Object.freeze({
    allowedTools: Object.freeze([
      "generator_setup_page", "generator_read_log", "generator_write_test", "search", "browser_click", "browser_drag",
      "browser_evaluate", "browser_file_upload", "browser_handle_dialog", "browser_hover", "browser_navigate",
      "browser_press_key", "browser_select_option", "browser_snapshot", "browser_type",
      "browser_verify_element_visible", "browser_verify_list_visible", "browser_verify_text_visible",
      "browser_verify_value", "browser_wait_for",
    ]),
    startTool: "generator_setup_page",
    endTools: Object.freeze(["generator_read_log", "generator_write_test"]),
    writes: Object.freeze(["spec.ts"]),
    files: Object.freeze(["input.json", "plan.md", "handoff.txt", "spec.ts"]),
    requiresHandoff: true,
  }),
  healer: Object.freeze({
    allowedTools: Object.freeze([
      "test_run", "test_debug", "search", "edit", "browser_console_messages", "browser_evaluate",
      "browser_generate_locator", "browser_network_request", "browser_network_requests", "browser_snapshot",
    ]),
    startTool: "test_run",
    endTools: Object.freeze(["test_run"]),
    writes: Object.freeze(["spec.ts"]),
    files: Object.freeze(["input.json", "plan.md", "handoff.txt", "spec.ts"]),
    requiresHandoff: false,
  }),
});
const BLOCKER_PRIORITY = [
  "ROLE_HARNESS_DISABLED",
  "ROLE_PROOF_DECISION_REQUIRED",
  "ROLE_PROOF_DECISION_INVALID",
  "ROLE_PROOF_DECISION_EXPIRED",
  "ROLE_DOCTOR_RECEIPT_REQUIRED",
  "ROLE_DOCTOR_RECEIPT_INVALID",
  "ROLE_DOCTOR_RECEIPT_EXPIRED",
  "ROLE_DOCTOR_RECEIPT_MISMATCH",
  "ROLE_COMMAND_NOT_TRUSTED",
  "ROLE_STAGING_ROOT_FORBIDDEN",
];

export class OfficialRoleHarnessError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = "OfficialRoleHarnessError";
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function computeOfficialRoleHarnessBindingDigest(options = {}) {
  return digest(bindingDescriptor(options));
}

export function sealOfficialRoleDoctorReceipt(fields = {}) {
  const receipt = clone(fields);
  delete receipt.digest;
  return Object.freeze({ ...receipt, digest: digest(receipt) });
}

export function createManagedOfficialRoleHarness({
  enabled = false,
  proofDecision,
  doctorReceipt,
  supportedCombination,
  mcpConfigDigest,
  promptPolicyDigest,
  fixtureRef,
  roleDefinitions,
  stagingRoot,
  windowsJobRunnerDirectory,
  command,
  prefixArgs = [],
  argsContractDigest,
  environment = {},
  timeoutMs,
  maxStdoutBytes,
  maxStderrBytes,
  decoderContractVersion = CANONICAL_OFFICIAL_ROLE_JSONL_PROTOCOL,
  decodeEvent = decodeCanonicalOfficialRoleEvent,
  rolePolicy = DEFAULT_ROLE_POLICY,
  runProcess = runManagedProcess,
  now = () => Date.now(),
} = {}) {
  const fixed = validateFixedConfiguration({
    supportedCombination,
    mcpConfigDigest,
    promptPolicyDigest,
    fixtureRef,
    roleDefinitions,
    stagingRoot,
    windowsJobRunnerDirectory,
    command,
    prefixArgs,
    argsContractDigest,
    environment,
    timeoutMs,
    maxStdoutBytes,
    maxStderrBytes,
    decoderContractVersion,
    decodeEvent,
    rolePolicy,
    runProcess,
    now,
  });
  const frozenDecision = clone(proofDecision);
  const frozenReceipt = clone(doctorReceipt);

  const diagnose = async () => {
    const base = diagnoseReadiness({
      enabled,
      proofDecision: frozenDecision,
      doctorReceipt: frozenReceipt,
      fixed,
    });
    if (!base.ready) return base;
    const runtimeBlockers = await diagnoseTrustedRuntime({ fixed, doctorReceipt: frozenReceipt });
    return { ...base, ready: runtimeBlockers.length === 0, blockers: stableBlockers(runtimeBlockers) };
  };

  const assertReady = async () => {
    const diagnosis = await diagnose();
    if (!diagnosis.ready) {
      const code = firstBlocker(diagnosis.blockers);
      throw new OfficialRoleHarnessError(code, "The managed official-role harness is not ready.");
    }
    return diagnosis;
  };

  return Object.freeze({
    async doctor() {
      return diagnose();
    },

    async run(request) {
      await assertReady();
      return runOfficialRoles({ request, fixed, assertReady, doctorReceipt: frozenReceipt });
    },
  });
}

async function runOfficialRoles({ request, fixed, assertReady, doctorReceipt }) {
  const normalized = validateGenerationRequest(request, fixed.supportedCombination, doctorReceipt);
  throwIfAborted(normalized.signal);
  const realStagingRoot = await fs.realpath(fixed.stagingRoot);
  const attemptRoot = await fs.mkdtemp(path.join(realStagingRoot, "attempt-"));
  assertInside(realStagingRoot, attemptRoot, "ROLE_STAGING_PATH_FORBIDDEN");
  try {
    const deadline = fixed.now() + fixed.timeoutMs;
    const inputText = `${JSON.stringify(normalized.frozenInput, null, 2)}\n`;
    const inputBuffer = Buffer.from(inputText, "utf8");

    const planner = await prepareRoleDirectory(attemptRoot, "planner", {
      "input.json": inputBuffer,
    });
  await assertReady();
  const plannerRun = await executeRole({
    role: "planner",
    cwd: planner,
    normalized,
    fixed,
    deadline,
  });
  const plannerFiles = await auditRoleDirectory(planner, fixed.rolePolicy.planner, plannerRun.inspection, realStagingRoot);
  assertBufferEqual(plannerFiles.get("input.json"), inputBuffer, "ROLE_FROZEN_INPUT_DRIFT");
  const planBuffer = requiredFile(plannerFiles, "plan.md");
  const handoffBuffer = requiredFile(plannerFiles, "handoff.txt");
  const handoffDigest = digestBuffer(handoffBuffer);

  const generator = await prepareRoleDirectory(attemptRoot, "generator", {
    "input.json": inputBuffer,
    "plan.md": planBuffer,
    "handoff.txt": handoffBuffer,
  });
  await assertReady();
  const generatorRun = await executeRole({
    role: "generator",
    cwd: generator,
    normalized,
    fixed,
    deadline,
    expectedHandoffDigest: handoffDigest,
  });
  const generatorFiles = await auditRoleDirectory(generator, fixed.rolePolicy.generator, generatorRun.inspection, realStagingRoot);
  assertBufferEqual(generatorFiles.get("input.json"), inputBuffer, "ROLE_FROZEN_INPUT_DRIFT");
  assertBufferEqual(generatorFiles.get("plan.md"), planBuffer, "ROLE_PLAN_HANDOFF_DRIFT");
  assertBufferEqual(generatorFiles.get("handoff.txt"), handoffBuffer, "ROLE_HANDOFF_DRIFT");
  const generatedSpecBuffer = requiredFile(generatorFiles, "spec.ts");

  const healer = await prepareRoleDirectory(attemptRoot, "healer", {
    "input.json": inputBuffer,
    "plan.md": planBuffer,
    "handoff.txt": handoffBuffer,
    "spec.ts": generatedSpecBuffer,
  });
  await assertReady();
  const healerRun = await executeRole({
    role: "healer",
    cwd: healer,
    normalized,
    fixed,
    deadline,
  });
  const healerFiles = await auditRoleDirectory(healer, fixed.rolePolicy.healer, healerRun.inspection, realStagingRoot);
  assertBufferEqual(healerFiles.get("input.json"), inputBuffer, "ROLE_FROZEN_INPUT_DRIFT");
  assertBufferEqual(healerFiles.get("plan.md"), planBuffer, "ROLE_PLAN_HANDOFF_DRIFT");
  assertBufferEqual(healerFiles.get("handoff.txt"), handoffBuffer, "ROLE_HANDOFF_DRIFT");
  const finalSpecBuffer = requiredFile(healerFiles, "spec.ts");

  await assertReady();
  const taskId = normalized.frozenInput.task.id;
  const plan = { path: `plans/${taskId}.plan.md`, content: planBuffer.toString("utf8") };
  const spec = { path: `tests/generated/${taskId}.spec.ts`, content: finalSpecBuffer.toString("utf8") };
    return {
      protocolVersion: "playwright-role-output.v1",
      roles: ROLE_ORDER.map((role) => ({
        role,
        status: "completed",
        tools: [ROLE_SUMMARY_TOOL[role]],
        writes: role === "planner" ? [plan.path] : [spec.path],
      })),
      plan,
      spec,
      files: [spec],
      logSummary: ROLE_ORDER.map((role) => ({ role, code: "ROLE_COMPLETED" })),
    };
  } finally {
    await removeAttemptRoot(realStagingRoot, attemptRoot);
  }
}

async function removeAttemptRoot(realStagingRoot, attemptRoot) {
  try {
    assertInside(realStagingRoot, attemptRoot, "ROLE_STAGING_PATH_FORBIDDEN");
    const quarantine = `${attemptRoot}.cleanup`;
    await fs.rename(attemptRoot, quarantine);
    const stats = await fs.lstat(quarantine);
    if (stats.isSymbolicLink()) await fs.unlink(quarantine);
    else {
      if (!stats.isDirectory()) throw new Error("attempt quarantine is not a directory");
      const realQuarantine = await fs.realpath(quarantine);
      assertInside(realStagingRoot, realQuarantine, "ROLE_STAGING_PATH_FORBIDDEN");
      await fs.rm(realQuarantine, { recursive: true, force: false });
    }
  } catch (error) {
    if (error instanceof OfficialRoleHarnessError) throw error;
    if (error?.code === "ENOENT") return;
    throw new OfficialRoleHarnessError("ROLE_STAGING_CLEANUP_FAILED", "The isolated role attempt could not be removed.");
  }
}

async function executeRole({
  role,
  cwd,
  normalized,
  fixed,
  deadline,
  expectedHandoffDigest,
}) {
  throwIfAborted(normalized.signal);
  const remaining = Math.floor(deadline - fixed.now());
  if (remaining <= 0) {
    throw new OfficialRoleHarnessError("ROLE_DEADLINE_EXCEEDED", "The shared official-role deadline expired.", { role });
  }
  const inspector = createJsonlInspector({
    role,
    policy: fixed.rolePolicy[role],
    expectedHandoffDigest,
    decodeEvent: fixed.decodeEvent,
  });
  const env = {
    ...fixed.environment,
    CI: "1",
    FORCE_COLOR: "0",
    NO_COLOR: "1",
    AIAUTOTEST_INPUT_DIGEST: normalized.inputDigest,
    AIAUTOTEST_REQUEST_ID: normalized.generationRequestId,
    AIAUTOTEST_ROLE: role,
  };
  try {
    await fixed.runProcess({
      command: fixed.command,
      args: [...fixed.prefixArgs, role, normalized.generationRequestId, normalized.inputDigest],
      cwd,
      windowsJobRunnerDirectory: fixed.windowsJobRunnerDirectory,
      env,
      timeoutMs: remaining,
      signal: normalized.signal,
      maxStdoutBytes: fixed.maxStdoutBytes,
      maxStderrBytes: fixed.maxStderrBytes,
      inspectChunk: inspector.inspectChunk,
    });
    inspector.finish();
    return { inspection: inspector.result() };
  } catch (error) {
    throw mapRoleProcessError(error, role);
  }
}

function createJsonlInspector({ role, policy, expectedHandoffDigest, decodeEvent }) {
  const decoder = new StringDecoder("utf8");
  const fatalDecoder = new TextDecoder("utf-8", { fatal: true });
  let pending = "";
  let started = false;
  let completed = false;
  let handoffAccepted = false;
  const tools = [];
  const artifacts = new Map();

  const consumeLine = (line) => {
    if (!line || line.includes("\0") || line.charCodeAt(0) === 0xfeff) {
      throw new OfficialRoleHarnessError("ROLE_JSONL_INVALID", "The official-role JSONL stream contains an invalid record.");
    }
    let event;
    try {
      event = decodeEvent(line, { role });
    } catch (error) {
      if (error instanceof OfficialRoleHarnessError) throw error;
      throw new OfficialRoleHarnessError("ROLE_JSONL_INVALID", "The official-role JSONL decoder rejected an event.");
    }
    consumeCanonicalEvent(event);
  };

  const drain = (flush = false) => {
    let newline;
    while ((newline = pending.indexOf("\n")) >= 0) {
      const framed = pending.slice(0, newline);
      pending = pending.slice(newline + 1);
      if (Buffer.byteLength(framed, "utf8") > MAX_JSONL_LINE_BYTES) {
        throw new OfficialRoleHarnessError("ROLE_JSONL_LINE_TOO_LARGE", "An official-role JSONL line exceeded its limit.");
      }
      const line = framed.replace(/\r$/, "");
      consumeLine(line);
    }
    if (Buffer.byteLength(pending, "utf8") > MAX_JSONL_LINE_BYTES) {
      throw new OfficialRoleHarnessError("ROLE_JSONL_LINE_TOO_LARGE", "An official-role JSONL line exceeded its limit.");
    }
    if (flush && pending) throw new OfficialRoleHarnessError("ROLE_JSONL_TRUNCATED", "The official-role JSONL stream ended without a final newline.");
    if (completed && pending) throw new OfficialRoleHarnessError("ROLE_EVENT_SEQUENCE_INVALID", "Bytes arrived after role completion.");
  };

  const consumeCanonicalEvent = (event) => {
    if (!isPlainObject(event)) {
      throw new OfficialRoleHarnessError("ROLE_JSONL_INVALID", "The decoded official-role event is invalid.");
    }
    if (event.protocolVersion !== CANONICAL_OFFICIAL_ROLE_JSONL_PROTOCOL) {
      throw new OfficialRoleHarnessError("ROLE_JSONL_PROTOCOL_INVALID", "The canonical role event protocol is invalid.");
    }
    if (event.role !== role || event.role === "root") {
      throw new OfficialRoleHarnessError("ROLE_EVENT_ROLE_FORBIDDEN", "A role event used an unexpected role identity.");
    }
    if (completed) {
      throw new OfficialRoleHarnessError("ROLE_EVENT_SEQUENCE_INVALID", "An event arrived after role completion.");
    }
    if (event.type === "role.started") {
      assertExactKeys(event, ["protocolVersion", "role", "type"]);
      if (started) throw new OfficialRoleHarnessError("ROLE_EVENT_SEQUENCE_INVALID", "The role started more than once.");
      started = true;
      return;
    }
    if (!started) throw new OfficialRoleHarnessError("ROLE_EVENT_SEQUENCE_INVALID", "A role event arrived before start.");
    if (event.type === "handoff.accepted") {
      assertExactKeys(event, ["digest", "protocolVersion", "role", "type"]);
      if (!policy.requiresHandoff || handoffAccepted || tools.length > 0 || artifacts.size > 0
        || event.digest !== expectedHandoffDigest) {
        throw new OfficialRoleHarnessError("ROLE_HANDOFF_DRIFT", "The Generator handoff digest changed.");
      }
      handoffAccepted = true;
      return;
    }
    if (event.type === "tool.called") {
      assertExactKeys(event, event.path === undefined
        ? ["protocolVersion", "role", "tool", "type"]
        : ["path", "protocolVersion", "role", "tool", "type"]);
      if (policy.requiresHandoff && !handoffAccepted) {
        throw new OfficialRoleHarnessError("ROLE_HANDOFF_DRIFT", "The Generator used a tool before accepting its frozen handoff.");
      }
      if (!policy.allowedTools.includes(event.tool) || !toolLifecycleAllows(policy, tools, event.tool)) {
        throw new OfficialRoleHarnessError("ROLE_TOOL_FORBIDDEN", "A role used an unknown, root, or out-of-order tool.");
      }
      if (event.path !== undefined) assertAllowedRolePath(event.path, policy.files);
      const expectedPath = TOOL_PATH_CONTRACT[event.tool];
      if (event.path !== expectedPath) {
        throw new OfficialRoleHarnessError("ROLE_PATH_FORBIDDEN", "A tool event used a path outside its exact contract.");
      }
      tools.push(event.tool);
      return;
    }
    if (event.type === "artifact.written") {
      assertExactKeys(event, ["digest", "path", "protocolVersion", "role", "type"]);
      assertAllowedRolePath(event.path, policy.writes);
      if (!toolLifecycleComplete(policy, tools)) {
        throw new OfficialRoleHarnessError("ROLE_EVENT_SEQUENCE_INVALID", "An artifact was reported before its governed writer completed.");
      }
      const expectedArtifact = policy.writes[artifacts.size];
      if (event.path !== expectedArtifact || !isDigest(event.digest) || artifacts.has(event.path)) {
        throw new OfficialRoleHarnessError("ROLE_ARTIFACT_EVENT_INVALID", "A role emitted an invalid artifact event.");
      }
      artifacts.set(event.path, event.digest);
      return;
    }
    if (event.type === "role.completed") {
      assertExactKeys(event, ["protocolVersion", "role", "type"]);
      if (!toolLifecycleComplete(policy, tools) || artifacts.size !== policy.writes.length) {
        throw new OfficialRoleHarnessError("ROLE_EVENT_SEQUENCE_INVALID", "The role completed before its fixed contract.");
      }
      if (policy.requiresHandoff !== handoffAccepted) {
        throw new OfficialRoleHarnessError("ROLE_HANDOFF_DRIFT", "The Generator did not accept the exact handoff.");
      }
      completed = true;
      return;
    }
    throw new OfficialRoleHarnessError("ROLE_EVENT_TYPE_FORBIDDEN", "An unknown or root event type was emitted.");
  };

  return Object.freeze({
    inspectChunk({ stream, chunk }) {
      if (stream !== "stdout") return;
      try {
        fatalDecoder.decode(chunk, { stream: true });
      } catch {
        throw new OfficialRoleHarnessError("ROLE_JSONL_ENCODING_INVALID", "The official-role JSONL stream is not valid UTF-8.");
      }
      pending += decoder.write(chunk);
      drain();
      return completed ? MANAGED_PROCESS_COMPLETE : undefined;
    },
    finish() {
      try {
        fatalDecoder.decode();
      } catch {
        throw new OfficialRoleHarnessError("ROLE_JSONL_ENCODING_INVALID", "The official-role JSONL stream ended with invalid UTF-8.");
      }
      pending += decoder.end();
      drain(true);
      if (!completed) {
        throw new OfficialRoleHarnessError("ROLE_EVENT_SEQUENCE_INVALID", "The role JSONL stream ended before completion.");
      }
    },
    result() {
      return { role, tools: [...tools], artifacts: new Map(artifacts) };
    },
  });
}

export function decodeCanonicalOfficialRoleEvent(line) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    throw new OfficialRoleHarnessError("ROLE_JSONL_INVALID", "An official-role JSONL line is not valid JSON.");
  }
  assertNoDuplicateJsonKeys(line);
  return event;
}

function assertNoDuplicateJsonKeys(source) {
  let cursor = 0;
  const fail = () => {
    throw new OfficialRoleHarnessError("ROLE_JSONL_INVALID", "An official-role JSONL record contains duplicate or ambiguous keys.");
  };
  const skipWhitespace = () => {
    while (/\s/.test(source[cursor] || "")) cursor += 1;
  };
  const parseString = () => {
    if (source[cursor] !== '"') fail();
    const start = cursor;
    cursor += 1;
    while (cursor < source.length) {
      if (source[cursor] === "\\") {
        cursor += 2;
        continue;
      }
      if (source[cursor] === '"') {
        cursor += 1;
        try {
          return JSON.parse(source.slice(start, cursor));
        } catch {
          fail();
        }
      }
      cursor += 1;
    }
    fail();
  };
  const parseValue = (depth = 0) => {
    if (depth > 128) fail();
    skipWhitespace();
    if (source[cursor] === "{") {
      cursor += 1;
      skipWhitespace();
      const keys = new Set();
      if (source[cursor] === "}") {
        cursor += 1;
        return;
      }
      while (cursor < source.length) {
        const key = parseString();
        if (keys.has(key)) fail();
        keys.add(key);
        skipWhitespace();
        if (source[cursor] !== ":") fail();
        cursor += 1;
        parseValue(depth + 1);
        skipWhitespace();
        if (source[cursor] === "}") {
          cursor += 1;
          return;
        }
        if (source[cursor] !== ",") fail();
        cursor += 1;
        skipWhitespace();
      }
      fail();
    }
    if (source[cursor] === "[") {
      cursor += 1;
      skipWhitespace();
      if (source[cursor] === "]") {
        cursor += 1;
        return;
      }
      while (cursor < source.length) {
        parseValue(depth + 1);
        skipWhitespace();
        if (source[cursor] === "]") {
          cursor += 1;
          return;
        }
        if (source[cursor] !== ",") fail();
        cursor += 1;
      }
      fail();
    }
    if (source[cursor] === '"') {
      parseString();
      return;
    }
    const start = cursor;
    while (cursor < source.length && !/[\s,}\]]/.test(source[cursor])) cursor += 1;
    if (cursor === start) fail();
  };

  parseValue();
  skipWhitespace();
  if (cursor !== source.length) fail();
}

async function prepareRoleDirectory(attemptRoot, role, files) {
  const directory = path.join(attemptRoot, role);
  assertInside(attemptRoot, directory, "ROLE_STAGING_PATH_FORBIDDEN");
  await fs.mkdir(directory, { recursive: false });
  await assertOwnedDirectory(attemptRoot, directory);
  for (const [name, content] of Object.entries(files)) {
    assertSafeStagingPath(name);
    await fs.writeFile(path.join(directory, name), content, { flag: "wx" });
  }
  return directory;
}

async function auditRoleDirectory(directory, policy, inspection, containmentRoot) {
  const parent = path.dirname(directory);
  await assertOwnedDirectory(parent, directory, containmentRoot);
  const realDirectory = await fs.realpath(directory);
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const caseFolded = new Set();
  const files = new Map();
  for (const entry of entries) {
    assertSafeStagingPath(entry.name);
    const folded = entry.name.toLocaleLowerCase("en-US");
    if (caseFolded.has(folded)) {
      throw new OfficialRoleHarnessError("ROLE_STAGING_CASE_COLLISION", "The role staging tree contains a case collision.");
    }
    caseFolded.add(folded);
    const absolute = path.join(directory, entry.name);
    const stats = await fs.lstat(absolute);
    if (entry.isSymbolicLink() || stats.isSymbolicLink()) {
      throw new OfficialRoleHarnessError("ROLE_STAGING_LINK_FORBIDDEN", "The role staging tree contains a link or reparse point.");
    }
    if (!entry.isFile() || !stats.isFile()) {
      throw new OfficialRoleHarnessError("ROLE_STAGING_EXTRA_FILE", "The role staging tree contains an unexpected entry.");
    }
    if (stats.nlink > 1) {
      throw new OfficialRoleHarnessError("ROLE_STAGING_HARDLINK_FORBIDDEN", "The role staging tree contains a hardlink.");
    }
    if (stats.size > MAX_STAGED_FILE_BYTES) {
      throw new OfficialRoleHarnessError("ROLE_STAGING_FILE_TOO_LARGE", "A role staging file exceeded its size limit.");
    }
    const realFile = await fs.realpath(absolute);
    assertInside(realDirectory, realFile, "ROLE_STAGING_PATH_FORBIDDEN");
    const content = await fs.readFile(realFile);
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(content);
    } catch {
      throw new OfficialRoleHarnessError("ROLE_STAGING_ENCODING_INVALID", "A role staging artifact is not valid UTF-8.");
    }
    files.set(entry.name, content);
  }
  const expected = [...policy.files].sort();
  const actual = [...files.keys()].sort();
  if (canonicalJson(actual) !== canonicalJson(expected)) {
    throw new OfficialRoleHarnessError("ROLE_STAGING_FILE_SET_INVALID", "The role staging file set does not match its contract.");
  }
  for (const artifactPath of policy.writes) {
    const content = requiredFile(files, artifactPath);
    if (inspection.artifacts.get(artifactPath) !== digestBuffer(content)) {
      throw new OfficialRoleHarnessError("ROLE_STAGING_ARTIFACT_DRIFT", "A staged artifact differs from its inspected event.");
    }
  }
  return files;
}

async function assertOwnedDirectory(parent, directory, containmentRoot = parent) {
  const parentStats = await fs.lstat(parent);
  if (!parentStats.isDirectory() || parentStats.isSymbolicLink()) {
    throw new OfficialRoleHarnessError("ROLE_STAGING_LINK_FORBIDDEN", "A role staging parent is a link or reparse point.");
  }
  const stats = await fs.lstat(directory);
  if (!stats.isDirectory() || stats.isSymbolicLink()) {
    throw new OfficialRoleHarnessError("ROLE_STAGING_LINK_FORBIDDEN", "A role staging directory is a link or reparse point.");
  }
  const realParent = await fs.realpath(parent);
  const realDirectory = await fs.realpath(directory);
  const realContainmentRoot = await fs.realpath(containmentRoot);
  assertInside(realParent, realDirectory, "ROLE_STAGING_PATH_FORBIDDEN");
  assertInside(realContainmentRoot, realDirectory, "ROLE_STAGING_PATH_FORBIDDEN");
}

function validateGenerationRequest(request, supportedCombination, doctorReceipt) {
  if (!isPlainObject(request) || !isPlainObject(request.frozenInput)) {
    throw new OfficialRoleHarnessError("ROLE_REQUEST_INVALID", "A frozen generation request is required.");
  }
  const generationRequestId = String(request.generationRequestId || "");
  const inputDigest = String(request.inputDigest || "").toLowerCase();
  const taskId = String(request.frozenInput?.task?.id || "");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{7,159}$/.test(generationRequestId)) {
    throw new OfficialRoleHarnessError("ROLE_REQUEST_INVALID", "The generation request ID is invalid.");
  }
  if (!/^[A-Z][A-Z0-9_-]{2,63}$/.test(taskId) || !isDigest(inputDigest)) {
    throw new OfficialRoleHarnessError("ROLE_REQUEST_INVALID", "The frozen task identity or digest is invalid.");
  }
  if (digest(request.frozenInput) !== inputDigest) {
    throw new OfficialRoleHarnessError("ROLE_INPUT_DIGEST_MISMATCH", "The frozen generation input digest does not match.");
  }
  if (digest(request.frozenInput.toolchain) !== digest(supportedCombination)) {
    throw new OfficialRoleHarnessError("ROLE_TOOLCHAIN_MISMATCH", "The frozen toolchain does not match the harness binding.");
  }
  if (canonicalJson(request.frozenInput.doctorReceipt) !== canonicalJson(doctorReceipt)) {
    throw new OfficialRoleHarnessError("ROLE_DOCTOR_RECEIPT_MISMATCH", "The frozen generation receipt does not match the harness receipt.");
  }
  return {
    generationRequestId,
    frozenInput: clone(request.frozenInput),
    inputDigest,
    signal: request.signal,
  };
}

function validateFixedConfiguration({
  supportedCombination,
  mcpConfigDigest,
  promptPolicyDigest,
  fixtureRef,
  roleDefinitions,
  stagingRoot,
  windowsJobRunnerDirectory,
  command,
  prefixArgs,
  argsContractDigest,
  environment,
  timeoutMs,
  maxStdoutBytes,
  maxStderrBytes,
  decoderContractVersion,
  decodeEvent,
  rolePolicy,
  runProcess,
  now,
}) {
  if (!isPlainObject(supportedCombination)) throw new TypeError("supportedCombination is required");
  if (!isDigest(mcpConfigDigest)) throw new TypeError("mcpConfigDigest must be a SHA-256 digest");
  if (!isDigest(promptPolicyDigest)) throw new TypeError("promptPolicyDigest must be a SHA-256 digest");
  if (!isValidFixtureRef(fixtureRef)) throw new TypeError("fixtureRef is invalid");
  if (!areValidRoleDefinitions(roleDefinitions)) throw new TypeError("roleDefinitions are invalid");
  if (typeof stagingRoot !== "string" || !stagingRoot.trim()) {
    throw new TypeError("stagingRoot must be a non-empty string");
  }
  if (typeof windowsJobRunnerDirectory !== "string"
    || !path.isAbsolute(windowsJobRunnerDirectory)
    || path.normalize(windowsJobRunnerDirectory) !== windowsJobRunnerDirectory) {
    throw new TypeError("windowsJobRunnerDirectory must be a normalized absolute path");
  }
  if (typeof command !== "string" || !command.trim()) throw new TypeError("command must be a non-empty string");
  if (!Array.isArray(prefixArgs) || prefixArgs.some((value) => typeof value !== "string")) {
    throw new TypeError("prefixArgs must contain only strings");
  }
  if (!isDigest(argsContractDigest)) throw new TypeError("argsContractDigest must be a SHA-256 digest");
  if (!isPlainObject(environment) || Object.values(environment).some((value) => typeof value !== "string")) {
    throw new TypeError("environment must contain only string values");
  }
  const seenEnvironmentKeys = new Set();
  for (const [key, value] of Object.entries(environment)) {
    const folded = key.toUpperCase();
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)
      || !SAFE_BASE_ENV_KEYS.has(folded)
      || RESERVED_ENV_KEYS.has(folded)
      || seenEnvironmentKeys.has(folded)
      || value.includes("\0")) {
      throw new TypeError(`environment key is not allowed: ${key}`);
    }
    seenEnvironmentKeys.add(folded);
  }
  for (const [name, value] of Object.entries({ timeoutMs, maxStdoutBytes, maxStderrBytes })) {
    if (!Number.isSafeInteger(value) || value <= 0) throw new TypeError(`${name} must be a positive integer`);
  }
  if (typeof decoderContractVersion !== "string" || !decoderContractVersion) {
    throw new TypeError("decoderContractVersion is required");
  }
  if (typeof decodeEvent !== "function") throw new TypeError("decodeEvent must be a function");
  const normalizedRolePolicy = validateRolePolicy(rolePolicy);
  if (typeof runProcess !== "function") throw new TypeError("runProcess must be a function");
  if (typeof now !== "function") throw new TypeError("now must be a function");
  const bindingDigest = computeOfficialRoleHarnessBindingDigest({
    supportedCombination,
    mcpConfigDigest,
    promptPolicyDigest,
    fixtureRef,
    roleDefinitions,
    stagingRoot,
    windowsJobRunnerDirectory,
    command,
    prefixArgs,
    argsContractDigest,
    environment,
    timeoutMs,
    maxStdoutBytes,
    maxStderrBytes,
    decoderContractVersion,
    rolePolicy: normalizedRolePolicy,
  });
  return Object.freeze({
    supportedCombination: clone(supportedCombination),
    mcpConfigDigest,
    promptPolicyDigest,
    fixtureRef: clone(fixtureRef),
    roleDefinitions: clone(roleDefinitions),
    stagingRoot,
    windowsJobRunnerDirectory,
    command,
    prefixArgs: [...prefixArgs],
    argsContractDigest,
    environment: clone(environment),
    timeoutMs,
    maxStdoutBytes,
    maxStderrBytes,
    decoderContractVersion,
    decodeEvent,
    rolePolicy: normalizedRolePolicy,
    runProcess,
    now,
    bindingDigest,
  });
}

function bindingDescriptor({
  supportedCombination,
  mcpConfigDigest,
  promptPolicyDigest,
  fixtureRef,
  roleDefinitions,
  stagingRoot,
  windowsJobRunnerDirectory,
  command,
  prefixArgs = [],
  argsContractDigest,
  environment = {},
  timeoutMs,
  maxStdoutBytes,
  maxStderrBytes,
  decoderContractVersion = CANONICAL_OFFICIAL_ROLE_JSONL_PROTOCOL,
  rolePolicy = DEFAULT_ROLE_POLICY,
} = {}) {
  return {
    supportedCombination: clone(supportedCombination),
    mcpConfigDigest: String(mcpConfigDigest || ""),
    promptPolicyDigest: String(promptPolicyDigest || ""),
    fixtureRef: clone(fixtureRef),
    roleDefinitions: clone(roleDefinitions),
    stagingRoot: String(stagingRoot || ""),
    windowsJobRunnerDirectory: String(windowsJobRunnerDirectory || ""),
    command: String(command || ""),
    prefixArgs: [...prefixArgs],
    argsContractDigest: String(argsContractDigest || ""),
    environment: Object.fromEntries(Object.entries(environment).sort(([left], [right]) => left.localeCompare(right))),
    timeoutMs,
    maxStdoutBytes,
    maxStderrBytes,
    decoderContractVersion,
    rolePolicy: clone(rolePolicy),
  };
}

async function diagnoseTrustedRuntime({ fixed, doctorReceipt }) {
  const blockers = [];
  const commandInfo = await inspectTrustedLocalPath(fixed.command, { kind: "file", allowFileSystemRoot: false });
  if (!commandInfo) {
    blockers.push("ROLE_COMMAND_NOT_TRUSTED");
  } else {
    try {
      const cliDigest = digestBuffer(await fs.readFile(commandInfo.realPath));
      if (cliDigest !== doctorReceipt.cliDigest) blockers.push("ROLE_DOCTOR_RECEIPT_MISMATCH");
    } catch {
      blockers.push("ROLE_COMMAND_NOT_TRUSTED");
    }
  }
  const stagingInfo = await inspectTrustedLocalPath(fixed.stagingRoot, { kind: "directory", allowFileSystemRoot: false });
  if (!stagingInfo) blockers.push("ROLE_STAGING_ROOT_FORBIDDEN");
  return stableBlockers(blockers);
}

async function inspectTrustedLocalPath(candidate, { kind, allowFileSystemRoot }) {
  if (!isTrustedLocalAbsolutePath(candidate)) return null;
  const resolved = path.resolve(candidate);
  const parsed = path.parse(resolved);
  if (!allowFileSystemRoot && samePath(resolved, parsed.root)) return null;
  const relative = path.relative(parsed.root, resolved);
  const parts = relative ? relative.split(path.sep).filter(Boolean) : [];
  let current = parsed.root;
  try {
    const rootStats = await fs.lstat(current);
    if (!rootStats.isDirectory() || rootStats.isSymbolicLink()) return null;
    for (const part of parts) {
      current = path.join(current, part);
      const stats = await fs.lstat(current);
      if (stats.isSymbolicLink()) return null;
    }
    const stats = await fs.lstat(resolved);
    if (kind === "file" ? !stats.isFile() : !stats.isDirectory()) return null;
    const realPath = await fs.realpath(resolved);
    if (!isTrustedLocalAbsolutePath(realPath)) return null;
    return { path: resolved, realPath, stats };
  } catch {
    return null;
  }
}

function isTrustedLocalAbsolutePath(candidate) {
  const value = String(candidate || "");
  if (!value || value.includes("\0") || /^[/\\]{2}/.test(value) || /^\\\\[?.]\\/.test(value)) return false;
  if (/^[a-zA-Z]:[^/\\]/.test(value) || /^\\[^\\]/.test(value)) return false;
  if (process.platform === "win32") return /^[a-zA-Z]:[\\/](?![\\/])/.test(value);
  return path.posix.isAbsolute(value) && !value.includes("\\");
}

function samePath(left, right) {
  const normalizedLeft = path.resolve(left);
  const normalizedRight = path.resolve(right);
  return process.platform === "win32"
    ? normalizedLeft.toLowerCase() === normalizedRight.toLowerCase()
    : normalizedLeft === normalizedRight;
}

function diagnoseReadiness({ enabled, proofDecision, doctorReceipt, fixed }) {
  const blockers = [];
  const now = fixed.now();
  if (!enabled) blockers.push("ROLE_HARNESS_DISABLED");
  if (!proofDecision) {
    blockers.push("ROLE_PROOF_DECISION_REQUIRED");
  } else if (!isProofDecision(proofDecision)) {
    blockers.push("ROLE_PROOF_DECISION_INVALID");
  } else if (Date.parse(proofDecision.expiresAt) <= now) {
    blockers.push("ROLE_PROOF_DECISION_EXPIRED");
  }
  if (!doctorReceipt) {
    blockers.push("ROLE_DOCTOR_RECEIPT_REQUIRED");
  } else if (!isDoctorReceipt(doctorReceipt)) {
    blockers.push("ROLE_DOCTOR_RECEIPT_INVALID");
  } else if (Date.parse(doctorReceipt.verifiedAt) > now) {
    blockers.push("ROLE_DOCTOR_RECEIPT_INVALID");
  } else if (Date.parse(doctorReceipt.expiresAt) <= now) {
    blockers.push("ROLE_DOCTOR_RECEIPT_EXPIRED");
  } else if (
    !proofDecision
    || doctorReceipt.proofDecisionId !== proofDecision.id
    || doctorReceipt.proofDecisionDigest !== digest(proofDecision)
    || doctorReceipt.combinationDigest !== digest(fixed.supportedCombination)
    || doctorReceipt.argsContractDigest !== fixed.argsContractDigest
    || doctorReceipt.stagingContractDigest !== fixed.bindingDigest
    || doctorReceipt.mcpConfigDigest !== fixed.mcpConfigDigest
    || doctorReceipt.promptPolicyDigest !== fixed.promptPolicyDigest
    || canonicalJson(doctorReceipt.fixtureRef) !== canonicalJson(fixed.fixtureRef)
    || canonicalJson(doctorReceipt.roleDefinitions) !== canonicalJson(fixed.roleDefinitions)
    || Date.parse(doctorReceipt.expiresAt) > Date.parse(proofDecision.expiresAt)
  ) {
    blockers.push("ROLE_DOCTOR_RECEIPT_MISMATCH");
  }
  const stable = stableBlockers(blockers);
  return {
    ok: true,
    ready: stable.length === 0,
    blockers: stable,
    combination: clone(fixed.supportedCombination),
    ...(isDoctorReceipt(doctorReceipt)
      ? { receiptRef: { id: doctorReceipt.id, digest: doctorReceipt.digest, expiresAt: doctorReceipt.expiresAt } }
      : {}),
  };
}

function isProofDecision(value) {
  return isPlainObject(value)
    && value.status === "AUTHORIZED"
    && value.scope === PROOF_SCOPE
    && /^[a-zA-Z0-9][a-zA-Z0-9._:+-]{7,159}$/.test(String(value.id || ""))
    && Number.isFinite(Date.parse(value.expiresAt));
}

function isDoctorReceipt(value) {
  if (!isPlainObject(value) || value.schemaVersion !== DOCTOR_RECEIPT_SCHEMA || value.status !== "passed") return false;
  const expectedKeys = [
    "argsContractDigest", "authentication", "cliDigest", "combinationDigest", "digest", "expiresAt",
    "fixtureRef", "id", "mcpConfigDigest", "promptPolicyDigest", "proofDecisionDigest",
    "proofDecisionId", "roleDefinitions", "schemaVersion", "stagingContractDigest", "status",
    "tooling", "verifiedAt",
  ];
  if (canonicalJson(Object.keys(value).sort()) !== canonicalJson(expectedKeys.sort())) return false;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._:+-]{7,159}$/.test(String(value.id || ""))) return false;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._:+-]{7,159}$/.test(String(value.proofDecisionId || ""))) return false;
  for (const field of [
    "proofDecisionDigest", "combinationDigest", "cliDigest", "argsContractDigest", "mcpConfigDigest",
    "promptPolicyDigest", "stagingContractDigest", "digest",
  ]) {
    if (!isDigest(value[field])) return false;
  }
  if (value.authentication !== "passed" || value.tooling !== "passed") return false;
  if (!isCanonicalUtcTimestamp(value.verifiedAt) || !isCanonicalUtcTimestamp(value.expiresAt)) return false;
  if (Date.parse(value.verifiedAt) >= Date.parse(value.expiresAt)) return false;
  if (!isValidFixtureRef(value.fixtureRef) || !areValidRoleDefinitions(value.roleDefinitions)) return false;
  return sealOfficialRoleDoctorReceipt(value).digest === value.digest;
}

function isValidFixtureRef(value) {
  return isPlainObject(value)
    && canonicalJson(Object.keys(value).sort()) === canonicalJson(["digest", "id"])
    && /^[a-zA-Z0-9][a-zA-Z0-9._:+-]{7,159}$/.test(String(value.id || ""))
    && isDigest(value.digest);
}

function areValidRoleDefinitions(value) {
  if (!Array.isArray(value) || value.length !== OFFICIAL_ROLE_DEFINITIONS.length) return false;
  return OFFICIAL_ROLE_DEFINITIONS.every((expected, index) => {
    const actual = value[index];
    return isPlainObject(actual)
      && canonicalJson(Object.keys(actual).sort()) === canonicalJson(["digest", "path", "role"])
      && actual.role === expected.role
      && String(actual.path || "").replaceAll("\\", "/") === expected.path
      && isDigest(actual.digest);
  });
}

function isCanonicalUtcTimestamp(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(String(value || ""))) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value;
}

function validateRolePolicy(rolePolicy) {
  if (!isPlainObject(rolePolicy)) throw new TypeError("rolePolicy is required");
  const normalized = {};
  for (const role of ROLE_ORDER) {
    const policy = rolePolicy[role];
    if (!isPlainObject(policy)) throw new TypeError(`rolePolicy.${role} is required`);
    for (const field of ["allowedTools", "endTools", "writes", "files"]) {
      if (!Array.isArray(policy[field]) || policy[field].some((value) => typeof value !== "string")) {
        throw new TypeError(`rolePolicy.${role}.${field} must contain only strings`);
      }
    }
    if (typeof policy.startTool !== "string"
      || !policy.allowedTools.includes(policy.startTool)
      || policy.endTools.length === 0
      || policy.endTools.some((tool) => !policy.allowedTools.includes(tool))) {
      throw new TypeError(`rolePolicy.${role} lifecycle anchors are invalid`);
    }
    for (const file of policy.files) assertSafeStagingPath(file);
    for (const file of policy.writes) {
      assertSafeStagingPath(file);
      if (!policy.files.includes(file)) throw new TypeError(`rolePolicy.${role}.writes must be staged files`);
    }
    normalized[role] = Object.freeze({
      allowedTools: Object.freeze([...policy.allowedTools]),
      startTool: policy.startTool,
      endTools: Object.freeze([...policy.endTools]),
      writes: Object.freeze([...policy.writes]),
      files: Object.freeze([...policy.files]),
      requiresHandoff: Boolean(policy.requiresHandoff),
    });
  }
  return Object.freeze(normalized);
}

function toolLifecycleAllows(policy, tools, tool) {
  if (tools.length === 0) return tool === policy.startTool;
  if (tool === policy.startTool && policy.startTool !== policy.endTools.at(-1)) return false;
  if (toolLifecycleComplete(policy, tools) && policy.startTool !== policy.endTools.at(-1)) return false;
  if (policy.endTools.length > 1) {
    const firstEnd = policy.endTools[0];
    const lastTool = tools.at(-1);
    if (lastTool === firstEnd) return tool === policy.endTools[1];
    if (tool === policy.endTools[1]) return lastTool === firstEnd;
  }
  return true;
}

function toolLifecycleComplete(policy, tools) {
  if (tools.length < policy.endTools.length) return false;
  return policy.endTools.every((tool, index) => tools[tools.length - policy.endTools.length + index] === tool);
}

function mapRoleProcessError(error, role) {
  if (error instanceof OfficialRoleHarnessError) {
    return new OfficialRoleHarnessError(error.code, error.message, { role });
  }
  if (error?.code === "PROCESS_OUTPUT_REJECTED" && error.cause instanceof OfficialRoleHarnessError) {
    return new OfficialRoleHarnessError(error.cause.code, error.cause.message, { role });
  }
  if (error?.code === "PROCESS_ABORTED") {
    return new OfficialRoleHarnessError("ROLE_ABORTED", "The official-role attempt was aborted.", { role });
  }
  if (error?.code === "PROCESS_TIMEOUT") {
    return new OfficialRoleHarnessError("ROLE_DEADLINE_EXCEEDED", "The shared official-role deadline expired.", { role });
  }
  return new OfficialRoleHarnessError(
    "ROLE_PROCESS_FAILED",
    "An official-role process failed without exposing its output.",
    { role },
  );
}

function assertAllowedRolePath(filePath, allowedPaths) {
  assertSafeStagingPath(filePath);
  if (!allowedPaths.includes(filePath)) {
    throw new OfficialRoleHarnessError("ROLE_PATH_FORBIDDEN", "A role referenced a path outside its fixed staging contract.");
  }
}

function assertSafeStagingPath(value) {
  const filePath = String(value || "");
  if (
    !filePath
    || filePath.includes("\0")
    || filePath.includes("/")
    || filePath.includes("\\")
    || filePath.includes(":")
    || /[\x01-\x1f<>"|?*]/.test(filePath)
    || path.posix.isAbsolute(filePath)
    || path.win32.isAbsolute(filePath)
    || /^[a-zA-Z]:/.test(filePath)
    || /[. ]$/.test(filePath)
  ) {
    throw new OfficialRoleHarnessError("ROLE_PATH_FORBIDDEN", "A role emitted an unsafe absolute, UNC, ADS, or device path.");
  }
  const base = filePath.split(".")[0].toUpperCase();
  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/.test(base)) {
    throw new OfficialRoleHarnessError("ROLE_PATH_FORBIDDEN", "A role emitted a reserved device path.");
  }
  return filePath;
}

function assertExactKeys(value, expectedKeys) {
  const actual = Object.keys(value).sort();
  const expected = [...expectedKeys].sort();
  if (canonicalJson(actual) !== canonicalJson(expected)) {
    throw new OfficialRoleHarnessError("ROLE_EVENT_FIELDS_FORBIDDEN", "A role event contains unknown or missing fields.");
  }
}

function assertInside(rootPath, childPath, code) {
  const relative = path.relative(path.resolve(rootPath), path.resolve(childPath));
  if (!relative || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new OfficialRoleHarnessError(code, "A role staging path escaped its owned root.");
  }
}

function assertBufferEqual(actual, expected, code) {
  if (!Buffer.isBuffer(actual) || !actual.equals(expected)) {
    throw new OfficialRoleHarnessError(code, "A frozen role handoff file changed.");
  }
}

function requiredFile(files, name) {
  const value = files.get(name);
  if (!Buffer.isBuffer(value)) {
    throw new OfficialRoleHarnessError("ROLE_STAGING_FILE_SET_INVALID", "A required role staging file is missing.");
  }
  return value;
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw new OfficialRoleHarnessError("ROLE_ABORTED", "The official-role attempt was aborted.");
}

function stableBlockers(blockers) {
  return [...new Set(blockers)].sort((left, right) => (
    BLOCKER_PRIORITY.indexOf(left) - BLOCKER_PRIORITY.indexOf(right)
    || left.localeCompare(right)
  ));
}

function firstBlocker(blockers) {
  return stableBlockers(blockers)[0] || "ROLE_HARNESS_NOT_READY";
}

function isDigest(value) {
  return /^[a-f0-9]{64}$/.test(String(value || ""));
}

function digest(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function digestBuffer(value) {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
