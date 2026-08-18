import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  computeOfficialRoleHarnessBindingDigest,
  createManagedOfficialRoleHarness,
  sealOfficialRoleDoctorReceipt,
} from "../scripts/lib/intranet-opencode-role-harness.mjs";
import { runManagedProcess } from "../scripts/lib/intranet-managed-process.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fakeCli = path.join(root, "tests-node", "fixtures", "intranet-opencode-fake-cli.mjs");

test("disabled, missing-proof, and missing-receipt harnesses fail before the process port", async (t) => {
  const stagingRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-role-gates-"));
  t.after(() => fs.rm(stagingRoot, { recursive: true, force: true }));
  let processCalls = 0;
  const runProcess = async () => {
    processCalls += 1;
    throw new Error("a blocked harness must not call the process port");
  };
  const base = fixtureHarnessOptions({ stagingRoot, runProcess });
  const proofDecision = fixtureProofDecision();

  const cases = [
    {
      expected: "ROLE_HARNESS_DISABLED",
      harness: createManagedOfficialRoleHarness({ ...base, enabled: false }),
    },
    {
      expected: "ROLE_PROOF_DECISION_REQUIRED",
      harness: createManagedOfficialRoleHarness({ ...base, enabled: true }),
    },
    {
      expected: "ROLE_DOCTOR_RECEIPT_REQUIRED",
      harness: createManagedOfficialRoleHarness({ ...base, enabled: true, proofDecision }),
    },
  ];

  for (const { expected, harness } of cases) {
    const diagnosis = await harness.doctor();
    assert.equal(diagnosis.ready, false);
    assert.ok(diagnosis.blockers.includes(expected));
    await assert.rejects(harness.run(fixtureRequest()), (error) => error.code === expected);
  }
  assert.equal(processCalls, 0);
  assert.deepEqual(await fs.readdir(stagingRoot), []);
});

test("a valid offline receipt runs planner, generator, and healer in isolated staging and trusts only their files", async (t) => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-role-happy-"));
  const stagingRoot = path.join(tempRoot, "staging");
  const windowsJobRunnerDirectory = path.join(tempRoot, "windows-job-runner");
  await fs.mkdir(stagingRoot);
  await materializeWindowsJobRunnerDirectory(windowsJobRunnerDirectory);
  t.after(() => fs.rm(tempRoot, { recursive: true, force: true }));

  const previousSentinel = process.env.INTRA_UNTRUSTED_SENTINEL;
  process.env.INTRA_UNTRUSTED_SENTINEL = "must-not-reach-child";
  t.after(() => {
    if (previousSentinel === undefined) delete process.env.INTRA_UNTRUSTED_SENTINEL;
    else process.env.INTRA_UNTRUSTED_SENTINEL = previousSentinel;
  });

  const observedCalls = [];
  const runProcess = async (options) => {
    observedCalls.push({ ...structuredClone({
      command: options.command,
      args: options.args,
      cwd: options.cwd,
      env: options.env,
      timeoutMs: options.timeoutMs,
      windowsJobRunnerDirectory: options.windowsJobRunnerDirectory,
    }), signal: options.signal });
    return runManagedProcess(options);
  };
  const proofDecision = fixtureProofDecision();
  const base = fixtureHarnessOptions({
    stagingRoot,
    windowsJobRunnerDirectory,
    runProcess,
    prefixArgs: [fakeCli, "official-role", "happy"],
  });
  const doctorReceipt = await validReceipt(base, proofDecision);
  const harness = createManagedOfficialRoleHarness({
    ...base,
    enabled: true,
    proofDecision,
    doctorReceipt,
  });

  const diagnosis = await harness.doctor();
  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis.blockers));
  assert.equal(diagnosis.receiptRef.digest, doctorReceipt.digest);

  const controller = new AbortController();
  const result = await harness.run(fixtureRequest(doctorReceipt, controller.signal));
  assert.equal(result.protocolVersion, "playwright-role-output.v1");
  assert.deepEqual(result.roles.map(({ role, status }) => [role, status]), [
    ["planner", "completed"],
    ["generator", "completed"],
    ["healer", "completed"],
  ]);
  assert.deepEqual(result.roles.map(({ tools }) => tools), [
    ["playwright-planner"],
    ["playwright-generator"],
    ["playwright-healer"],
  ]);
  assert.equal(result.plan.path, "plans/AUT-000001.plan.md");
  assert.match(result.plan.content, /Official role fixture plan/);
  assert.equal(result.spec.path, "tests/generated/AUT-000001.spec.ts");
  assert.deepEqual(result.files, [result.spec]);

  assert.deepEqual(observedCalls.map(({ args }) => args.at(-3)), ["planner", "generator", "healer"]);
  assert.equal(new Set(observedCalls.map(({ cwd }) => cwd)).size, 3);
  for (const entry of observedCalls) {
    assert.equal(path.isAbsolute(entry.cwd), true);
    assert.equal(isInside(stagingRoot, entry.cwd), true);
    assert.equal(entry.env.INTRA_UNTRUSTED_SENTINEL, undefined);
    assert.equal(entry.signal, controller.signal);
    assert.equal(entry.windowsJobRunnerDirectory, windowsJobRunnerDirectory);
    assert.deepEqual(Object.keys(entry.env).sort(), [
      "AIAUTOTEST_INPUT_DIGEST", "AIAUTOTEST_REQUEST_ID", "AIAUTOTEST_ROLE",
      "CI", "FORCE_COLOR", "NO_COLOR",
      ...Object.keys(fixtureWindowsBootstrapEnvironment()),
    ].sort());
  }
  assert.ok(observedCalls[1].timeoutMs < observedCalls[0].timeoutMs);
  assert.ok(observedCalls[2].timeoutMs < observedCalls[1].timeoutMs);
  assert.deepEqual(await fs.readdir(stagingRoot), []);
});

test("the default role harness accepts the complete Playwright 1.61 official role tool surface", async (t) => {
  const fixture = await readyFixtureHarness(t, "official-complete-tools");
  const result = await fixture.harness.run(fixtureRequest(fixture.doctorReceipt));

  assert.deepEqual(result.roles.map(({ role, status }) => [role, status]), [
    ["planner", "completed"],
    ["generator", "completed"],
    ["healer", "completed"],
  ]);
  assert.deepEqual(fixture.calls.map(({ args }) => args.at(-3)), ["planner", "generator", "healer"]);
  assert.deepEqual(await fs.readdir(fixture.stagingRoot), []);
});

test("the default role harness rejects Healer test_list before accepting role evidence", async (t) => {
  let replaced = false;
  const fixture = await readyFixtureHarness(t, "happy", {
    mutateResult(options, result) {
      if (options.args.at(-3) !== "healer") return result;
      const lines = String(result.stdout || "").trimEnd().split("\n").map((line) => {
        const event = JSON.parse(line);
        if (!replaced && event.type === "tool.called" && event.tool === "test_debug") {
          replaced = true;
          return JSON.stringify({ ...event, tool: "test_list" });
        }
        return line;
      });
      return { ...result, stdout: `${lines.join("\n")}\n` };
    },
  });

  await assert.rejects(
    fixture.harness.run(fixtureRequest(fixture.doctorReceipt)),
    (error) => error?.code === "ROLE_TOOL_FORBIDDEN" && error?.details?.role === "healer",
  );
  assert.equal(replaced, true);
  assert.deepEqual(fixture.calls.map(({ args }) => args.at(-3)), ["planner", "generator", "healer"]);
  assert.deepEqual(await fs.readdir(fixture.stagingRoot), []);
});

test("the frozen doctor receipt binds proof, CLI, args, environment values, staging, and canonical expiry", async (t) => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intra-role-receipt-"));
  const stagingRoot = path.join(tempRoot, "staging");
  await fs.mkdir(stagingRoot);
  t.after(() => fs.rm(tempRoot, { recursive: true, force: true }));
  let processCalls = 0;
  const runProcess = async () => {
    processCalls += 1;
    throw new Error("readiness failures must not spawn");
  };
  const proofDecision = fixtureProofDecision();
  const base = fixtureHarnessOptions({ stagingRoot, runProcess });
  const valid = await validReceipt(base, proofDecision);
  const cases = [
    {
      code: "ROLE_DOCTOR_RECEIPT_MISMATCH",
      options: { ...base, environment: { CI: "different" } },
      receipt: valid,
    },
    {
      code: "ROLE_DOCTOR_RECEIPT_MISMATCH",
      options: { ...base, windowsJobRunnerDirectory: path.join(tempRoot, "different-windows-job-runner") },
      receipt: valid,
    },
    {
      code: "ROLE_DOCTOR_RECEIPT_MISMATCH",
      options: base,
      receipt: await validReceipt(base, proofDecision, { proofDecisionDigest: "f".repeat(64) }),
    },
    {
      code: "ROLE_DOCTOR_RECEIPT_EXPIRED",
      options: base,
      receipt: await validReceipt(base, proofDecision, {
        verifiedAt: "2026-07-27T00:00:00.000Z",
        expiresAt: "2026-07-28T00:00:00.000Z",
      }),
    },
    {
      code: "ROLE_DOCTOR_RECEIPT_MISMATCH",
      options: base,
      receipt: await validReceipt(base, proofDecision, { cliDigest: "e".repeat(64) }),
    },
    {
      code: "ROLE_DOCTOR_RECEIPT_MISMATCH",
      options: base,
      receipt: await validReceipt(base, proofDecision, { mcpConfigDigest: "b".repeat(64) }),
    },
  ];

  const relativeBase = { ...base, command: "relative-opencode" };
  cases.push({
    code: "ROLE_COMMAND_NOT_TRUSTED",
    options: relativeBase,
    receipt: await validReceipt(relativeBase, proofDecision, { cliDigest: "d".repeat(64) }),
  });
  if (process.platform === "win32") {
    const uncBase = { ...base, stagingRoot: "\\\\server\\share\\intra-role-staging" };
    cases.push({
      code: "ROLE_STAGING_ROOT_FORBIDDEN",
      options: uncBase,
      receipt: await validReceipt(uncBase, proofDecision),
    });
  }

  for (const fixture of cases) {
    const harness = createManagedOfficialRoleHarness({
      ...fixture.options,
      enabled: true,
      proofDecision,
      doctorReceipt: fixture.receipt,
    });
    const diagnosis = await harness.doctor();
    assert.equal(diagnosis.ready, false);
    assert.ok(diagnosis.blockers.includes(fixture.code), JSON.stringify(diagnosis.blockers));
    await assert.rejects(harness.run(fixtureRequest()), (error) => error.code === fixture.code);
  }
  const readyHarness = createManagedOfficialRoleHarness({
    ...base,
    enabled: true,
    proofDecision,
    doctorReceipt: valid,
  });
  await assert.rejects(readyHarness.run(fixtureRequest()), (error) => error.code === "ROLE_DOCTOR_RECEIPT_MISMATCH");
  const tamperedRequest = fixtureRequest({ ...valid, proofDecisionId: "DIFFERENT-PROOF-DECISION" });
  await assert.rejects(readyHarness.run(tamperedRequest), (error) => error.code === "ROLE_DOCTOR_RECEIPT_MISMATCH");
  assert.throws(
    () => createManagedOfficialRoleHarness({ ...base, environment: { CI: "1", ci: "2" } }),
    /environment key is not allowed/,
  );
  assert.throws(
    () => createManagedOfficialRoleHarness({ ...base, windowsJobRunnerDirectory: undefined }),
    /windowsJobRunnerDirectory must be a normalized absolute path/,
  );
  assert.equal(processCalls, 0);
  assert.deepEqual(await fs.readdir(stagingRoot), []);
});

test("root events, unknown events, lifecycle disorder, and forbidden paths stop before Generator", {
  // Nine process-backed cases run sequentially; this parent budget is not a production role timeout.
  timeout: 60_000,
}, async (t) => {
  const cases = [
    ["root-role", "ROLE_EVENT_ROLE_FORBIDDEN"],
    ["unknown-event", "ROLE_EVENT_TYPE_FORBIDDEN"],
    ["out-of-order", "ROLE_TOOL_FORBIDDEN"],
    ["artifact-before-tool", "ROLE_EVENT_SEQUENCE_INVALID"],
    ["path-absolute", "ROLE_PATH_FORBIDDEN"],
    ["path-unc", "ROLE_PATH_FORBIDDEN"],
    ["path-ads", "ROLE_PATH_FORBIDDEN"],
    ["path-device", "ROLE_PATH_FORBIDDEN"],
    ["path-protected", "ROLE_PATH_FORBIDDEN"],
  ];
  for (const [behavior, code] of cases) {
    await t.test(behavior, async (t) => {
      let rawProcessError;
      const fixture = await readyFixtureHarness(t, behavior, {
        observeError(error) {
          rawProcessError = safeProcessErrorCodes(error);
        },
      });
      await assert.rejects(fixture.harness.run(fixtureRequest(fixture.doctorReceipt)), (error) => {
        assert.equal(error.code, code);
        assert.deepEqual(error.details, { role: "planner" });
        assert.equal(JSON.stringify(error).includes("protected"), false);
        return true;
      });
      assert.deepEqual(rawProcessError, {
        code: "PROCESS_OUTPUT_REJECTED",
        triggerCode: null,
        causeCode: code,
      });
      assert.deepEqual(fixture.calls.map(({ args }) => args.at(-3)), ["planner"]);
      assert.deepEqual(await fs.readdir(fixture.stagingRoot), []);
    });
  }
});

test("a forbidden-path fixture remains managed after publishing its complete rejection protocol", {
  timeout: 10_000,
}, async (t) => {
  const child = spawn(process.execPath, [
    fakeCli,
    "official-role",
    "path-ads",
    "planner",
    "GEN-FIXTURE-LIVENESS-0001",
    "0".repeat(64),
  ], {
    cwd: root,
    env: {
      AIAUTOTEST_INPUT_DIGEST: "0".repeat(64),
      AIAUTOTEST_REQUEST_ID: "GEN-FIXTURE-LIVENESS-0001",
      AIAUTOTEST_ROLE: "planner",
      CI: "1",
      FORCE_COLOR: "0",
      NO_COLOR: "1",
    },
    shell: false,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => forceStopProcessTree(child.pid));
  child.stderr.resume();

  await waitForStdoutLines(child, 2);
  const closedBeforeManagedShutdown = await closesWithin(child, 500);
  assert.equal(
    closedBeforeManagedShutdown,
    false,
    "the fixture exited before the managed policy boundary could own shutdown",
  );
});

test("JSONL framing is byte-bounded, fatal UTF-8, newline-terminated, and decoder-injectable", { timeout: 20_000 }, async (t) => {
  for (const [behavior, code] of [
    ["oversized-line", "ROLE_JSONL_LINE_TOO_LARGE"],
    ["malformed-utf8", "ROLE_JSONL_ENCODING_INVALID"],
    ["duplicate-key", "ROLE_JSONL_INVALID"],
    ["unterminated", "ROLE_JSONL_TRUNCATED"],
  ]) {
    await t.test(behavior, async (t) => {
      const fixture = await readyFixtureHarness(t, behavior, behavior === "oversized-line"
        ? { maxStdoutBytes: 128 * 1024 }
        : {});
      await assert.rejects(fixture.harness.run(fixtureRequest(fixture.doctorReceipt)), (error) => error.code === code);
      assert.deepEqual(fixture.calls.map(({ args }) => args.at(-3)), ["planner"]);
    });
  }

  await t.test("split multibyte decoder", async (t) => {
    const fixture = await readyFixtureHarness(t, "decoder-split", {
      decoderContractVersion: "fixture-prefixed-jsonl.v1",
      decodeEvent(line) {
        assert.equal(line.startsWith("中"), true);
        return JSON.parse(line.slice(1));
      },
    });
    const result = await fixture.harness.run(fixtureRequest(fixture.doctorReceipt));
    assert.equal(result.roles.length, 3);
    assert.deepEqual(await fs.readdir(fixture.stagingRoot), []);
  });
});

test("one-byte handoff drift, extra files, and links are rejected from actual staging before Healer", { timeout: 20_000 }, async (t) => {
  for (const [behavior, code] of [
    ["handoff-drift", "ROLE_HANDOFF_DRIFT"],
    ["extra-file", "ROLE_STAGING_FILE_SET_INVALID"],
    ["extra-link", "ROLE_STAGING_LINK_FORBIDDEN"],
  ]) {
    await t.test(behavior, async (t) => {
      const fixture = await readyFixtureHarness(t, behavior);
      await assert.rejects(fixture.harness.run(fixtureRequest(fixture.doctorReceipt)), (error) => error.code === code);
      assert.deepEqual(fixture.calls.map(({ args }) => args.at(-3)), ["planner", "generator"]);
      assert.deepEqual(await fs.readdir(fixture.stagingRoot), []);
    });
  }
});

test("forbidden tool rejection cleans a detached descendant and never starts a later role", { timeout: 15_000 }, async (t) => {
  let descendantPid;
  const fixture = await readyFixtureHarness(t, "forbidden-tool-tree", {
    observeError(error) {
      const match = /descendant-pid:(\d+)/.exec(String(error?.stderr || ""));
      if (match) descendantPid = Number(match[1]);
    },
  });
  t.after(() => forceStopProcessTree(descendantPid));

  await assert.rejects(fixture.harness.run(fixtureRequest(fixture.doctorReceipt)), (error) => {
    assert.equal(error.code, "ROLE_TOOL_FORBIDDEN");
    assert.deepEqual(error.details, { role: "planner" });
    assert.equal("stdout" in error, false);
    assert.equal("stderr" in error, false);
    return true;
  });
  assert.equal(Number.isInteger(descendantPid), true);
  assert.equal(processIsRunning(descendantPid), false, `descendant PID ${descendantPid} survived policy rejection`);
  assert.deepEqual(fixture.calls.map(({ args }) => args.at(-3)), ["planner"]);
  assert.deepEqual(await fs.readdir(fixture.stagingRoot), []);
});

function fixtureHarnessOptions({
  stagingRoot,
  runProcess,
  prefixArgs = [fakeCli, "official-role"],
  windowsJobRunnerDirectory = path.join(stagingRoot, "fixture-windows-job-runner"),
}) {
  return {
    supportedCombination: {
      openCodeVersion: "0.0.0-fixture",
      nodeVersion: process.versions.node,
      playwrightVersion: "1.61.0",
      provider: "fixture-provider",
      model: "fixture-provider/fixture-model",
      cliContractVersion: "opencode-json-v1",
      roleContractVersion: "playwright-planner-generator-healer-v1",
      promptPolicyVersion: "mvp1-prompt-v1",
    },
    mcpConfigDigest: "6".repeat(64),
    promptPolicyDigest: "7".repeat(64),
    fixtureRef: {
      id: "neutral-interaction-v1",
      digest: "9".repeat(64),
    },
    roleDefinitions: [
      { role: "planner", path: "config/intranet-opencode/prompts/playwright-test-planner.md", digest: "1".repeat(64) },
      { role: "generator", path: "config/intranet-opencode/prompts/playwright-test-generator.md", digest: "2".repeat(64) },
      { role: "healer", path: "config/intranet-opencode/prompts/playwright-test-healer.md", digest: "3".repeat(64) },
    ],
    stagingRoot,
    windowsJobRunnerDirectory,
    command: process.execPath,
    prefixArgs,
    argsContractDigest: digest(prefixArgs),
    environment: { CI: "1", ...fixtureWindowsBootstrapEnvironment() },
    timeoutMs: 5_000,
    maxStdoutBytes: 64 * 1024,
    maxStderrBytes: 16 * 1024,
    ...(runProcess ? { runProcess } : {}),
  };
}

function fixtureWindowsBootstrapEnvironment() {
  if (process.platform !== "win32") return {};
  const selected = {};
  for (const canonicalName of ["ComSpec", "PATH", "PATHEXT", "SystemRoot", "TEMP", "TMP", "WINDIR"]) {
    const actualName = Object.keys(process.env).find(
      (name) => name.toUpperCase() === canonicalName.toUpperCase(),
    );
    const value = actualName ? process.env[actualName] : undefined;
    if (typeof value === "string" && value) selected[canonicalName] = value;
  }
  return selected;
}

async function validReceipt(base, proofDecision, overrides = {}) {
  const cliDigest = overrides.cliDigest ?? digestBuffer(await fs.readFile(base.command));
  return sealOfficialRoleDoctorReceipt({
    schemaVersion: "intranet-opencode-doctor.v1",
    id: "DOCTOR-RECEIPT-FIXTURE-0001",
    proofDecisionDigest: digest(proofDecision),
    status: "passed",
    proofDecisionId: proofDecision.id,
    verifiedAt: "2026-07-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    combinationDigest: digest(base.supportedCombination),
    authentication: "passed",
    tooling: "passed",
    cliDigest,
    argsContractDigest: base.argsContractDigest,
    mcpConfigDigest: base.mcpConfigDigest,
    promptPolicyDigest: base.promptPolicyDigest,
    stagingContractDigest: computeOfficialRoleHarnessBindingDigest(base),
    fixtureRef: base.fixtureRef,
    roleDefinitions: base.roleDefinitions,
    ...overrides,
  });
}

async function readyFixtureHarness(t, behavior, overrides = {}) {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), `intra-role-${behavior}-`));
  const stagingRoot = path.join(tempRoot, "staging");
  const windowsJobRunnerDirectory = path.join(tempRoot, "windows-job-runner");
  await fs.mkdir(stagingRoot);
  await materializeWindowsJobRunnerDirectory(windowsJobRunnerDirectory);
  t.after(() => fs.rm(tempRoot, { recursive: true, force: true }));
  const calls = [];
  const runProcess = async (options) => {
    calls.push(structuredClone({ args: options.args, cwd: options.cwd, env: options.env, timeoutMs: options.timeoutMs }));
    try {
      if (!overrides.mutateResult) return await runManagedProcess(options);
      let pendingStdout = Buffer.alloc(0);
      const result = await runManagedProcess({
        ...options,
        inspectChunk(event) {
          if (event.stream !== "stdout") return options.inspectChunk?.(event);
          pendingStdout = Buffer.concat([pendingStdout, Buffer.from(event.chunk)]);
          let newline;
          let inspectionResult;
          while ((newline = pendingStdout.indexOf(0x0a)) >= 0) {
            const frame = pendingStdout.subarray(0, newline + 1);
            pendingStdout = pendingStdout.subarray(newline + 1);
            const mutated = overrides.mutateResult(options, { stdout: frame.toString("utf8") });
            inspectionResult = options.inspectChunk?.({
              stream: "stdout",
              chunk: Buffer.from(mutated.stdout, "utf8"),
            });
            if (inspectionResult !== undefined) return inspectionResult;
          }
          return undefined;
        },
      });
      assert.equal(pendingStdout.length, 0);
      return result;
    } catch (error) {
      overrides.observeError?.(error);
      throw error;
    }
  };
  const base = {
    ...fixtureHarnessOptions({
      stagingRoot,
      windowsJobRunnerDirectory,
      runProcess,
      prefixArgs: [fakeCli, "official-role", behavior],
    }),
    ...Object.fromEntries(Object.entries(overrides).filter(([key]) => (
      key !== "observeError" && key !== "mutateResult"
    ))),
  };
  const proofDecision = fixtureProofDecision();
  const doctorReceipt = await validReceipt(base, proofDecision);
  const harness = createManagedOfficialRoleHarness({ ...base, enabled: true, proofDecision, doctorReceipt });
  return { harness, calls, doctorReceipt, stagingRoot, tempRoot };
}

async function materializeWindowsJobRunnerDirectory(directory) {
  const manifestPath = path.join(root, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.manifest.json");
  const carrierPath = path.join(root, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.exe.hex");
  const manifestBytes = await fs.readFile(manifestPath);
  const carrierBytes = await fs.readFile(carrierPath);
  const carrierText = carrierBytes.toString("utf8");
  assert.match(carrierText, /^(?:[a-f0-9]{2})+\n$/);
  await fs.mkdir(directory);
  await fs.writeFile(path.join(directory, "intranet-windows-job-runner.manifest.json"), manifestBytes, { flag: "wx" });
  await fs.writeFile(
    path.join(directory, "intranet-windows-job-runner.exe"),
    Buffer.from(carrierText.slice(0, -1), "hex"),
    { flag: "wx" },
  );
}

function fixtureProofDecision() {
  return {
    id: "MVP1-PROOF-FIXTURE-0001",
    status: "AUTHORIZED",
    scope: "MVP1-OFFICIAL-ROLE-PROOF",
    expiresAt: "2099-01-01T00:00:00.000Z",
  };
}

function fixtureRequest(doctorReceipt, signal) {
  const frozenInput = {
    task: {
      id: "AUT-000001",
      version: 1,
      digest: "a".repeat(64),
      title: "Neutral role harness",
      scenario: "Verify one isolated behavior.",
      scenarioDigest: "b".repeat(64),
    },
    dataset: {
      ref: { datasetId: "DATA-000001", version: 1, digest: "c".repeat(64) },
      records: [{ name: "record-one", enabled: true, data: { value: "neutral" } }],
      enabledRecordNames: ["record-one"],
    },
    profile: {
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 1,
      digest: "d".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    },
    toolchain: fixtureHarnessOptions({ stagingRoot: root, runProcess: async () => {} }).supportedCombination,
    ...(doctorReceipt ? { doctorReceipt: structuredClone(doctorReceipt) } : {}),
  };
  return {
    generationRequestId: "GEN-000000000000000000000001",
    frozenInput,
    inputDigest: digest(frozenInput),
    ...(signal ? { signal } : {}),
  };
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

function isInside(rootPath, childPath) {
  const relative = path.relative(path.resolve(rootPath), path.resolve(childPath));
  return relative !== "" && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function waitForStdoutLines(child, expectedLines, timeoutMs = 5_000) {
  return new Promise((resolve, reject) => {
    let lineCount = 0;
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.stdout.removeListener("data", onData);
      child.removeListener("close", onClose);
      child.removeListener("error", onError);
      callback(value);
    };
    const onData = (chunk) => {
      for (const byte of chunk) {
        if (byte === 0x0a) lineCount += 1;
      }
      if (lineCount >= expectedLines) finish(resolve);
    };
    const onClose = () => finish(reject, new Error("fixture closed before publishing its complete protocol"));
    const onError = () => finish(reject, new Error("fixture could not publish its complete protocol"));
    const timer = setTimeout(
      () => finish(reject, new Error("fixture protocol publication exceeded its bounded deadline")),
      timeoutMs,
    );
    child.stdout.on("data", onData);
    child.once("close", onClose);
    child.once("error", onError);
  });
}

function closesWithin(child, timeoutMs) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (closed) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.removeListener("close", onClose);
      child.removeListener("error", onClose);
      resolve(closed);
    };
    const onClose = () => finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);
    child.once("close", onClose);
    child.once("error", onClose);
  });
}

function safeProcessErrorCodes(error) {
  return {
    code: safeErrorCode(error?.code),
    triggerCode: safeErrorCode(error?.triggerCode),
    causeCode: safeErrorCode(error?.cause?.code),
  };
}

function safeErrorCode(value) {
  return typeof value === "string" && /^[A-Z][A-Z0-9_]{1,79}$/.test(value) ? value : null;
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
  if (!processIsRunning(pid)) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // The test-owned process may have exited between the liveness check and cleanup.
    }
  }
}
