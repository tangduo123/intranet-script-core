import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createIntranetWorkbench } from "../scripts/lib/intranet-workbench.mjs";

const PROJECT_ID = "project-governance";
const ACTOR_ID = "local-operator";
const RUNNER_IDENTITY = Object.freeze({
  policyVersion: "intranet-playwright-runner.v1",
  runner: { pathDigest: "1".repeat(64), version: "1.0.0-governance-fixture" },
  node: { pathDigest: "2".repeat(64), version: process.versions.node },
  playwright: { pathDigest: "3".repeat(64), version: "1.61.0" },
});

test("cancel idempotency conflict is rejected before the active Run is aborted", async (t) => {
  const runner = createBlockingRunner();
  const fixture = await createFixture(t, { playwrightRunner: runner.adapter });
  const selections = [selectionFor(fixture.asset)];
  const preview = await fixture.workbench.previewRun({ context: readContext(), selections });
  const createKey = "governance-create-run-0001";
  const createPromise = fixture.workbench.createRun({
    context: mutationContext(createKey),
    selections,
    previewDigest: preview.previewDigest,
    confirm: true,
  });

  await within(runner.started, 2_000, "The fixture runner did not start.");
  const history = await fixture.workbench.listRuns({ context: readContext() });
  const runId = history.runs[0].runIntent.id;
  let created;
  try {
    await assert.rejects(
      within(
        fixture.workbench.cancelRun({
          context: mutationContext(createKey),
          runId,
        }),
        2_000,
        "The conflicting cancel command did not settle.",
      ),
      (error) => error?.status === 409 && error?.code === "IDEMPOTENCY_KEY_REUSED",
    );
    assert.equal(runner.abortCount(), 0, "a rejected idempotency conflict must not abort Playwright");
  } finally {
    runner.release();
    created = await within(createPromise, 2_000, "The active Run did not settle during cleanup.");
  }

  assert.equal(created.runRecord.status, "passed");
  assert.equal(created.runRecord.summary.passed, 1);
});

test("cancel during the start barrier cannot be overwritten by a later passed result", async (t) => {
  const runner = createStartBarrierRunner();
  const fixture = await createFixture(t, {
    playwrightRunner: runner.adapter,
    suffix: "cancel-start-cas",
  });
  const selections = [selectionFor(fixture.asset)];
  const preview = await fixture.workbench.previewRun({ context: readContext(), selections });
  const createOutcomePromise = fixture.workbench.createRun({
    context: mutationContext("cancel-start-cas-create-0001"),
    selections,
    previewDigest: preview.previewDigest,
    confirm: true,
  }).then(
    (value) => ({ value }),
    (reason) => ({ reason }),
  );

  await within(runner.startIdentityEntered, 2_000, "The Run did not pause at its start barrier.");
  const queued = await fixture.workbench.listRuns({ context: readContext() });
  assert.equal(queued.runs.length, 1);
  assert.equal(queued.runs[0].runRecord.status, "queued");
  const runId = queued.runs[0].runIntent.id;
  const cancelPromise = fixture.workbench.cancelRun({
    context: mutationContext("cancel-start-cas-command-0001"),
    runId,
  });

  let cancelled;
  let created;
  try {
    runner.releaseStartIdentity();
    cancelled = await within(cancelPromise, 2_000, "Cancellation did not settle after the start barrier opened.");
    assert.equal(cancelled.runRecord.status, "interrupted");
  } finally {
    runner.releaseStartIdentity();
    runner.releaseExecution();
    const outcome = await within(createOutcomePromise, 2_000, "The cancelled Run did not reach a terminal state.");
    if (Object.hasOwn(outcome, "reason")) throw outcome.reason;
    created = outcome.value;
    await cancelPromise.catch(() => undefined);
  }

  const detail = await fixture.workbench.getRun({ context: readContext(), runId });
  assert.equal(created.runRecord.status, "interrupted");
  assert.equal(created.runRecord.summary.passed, 0);
  assert.equal(detail.runRecord.status, "interrupted");
  assert.equal(detail.runRecord.summary.passed, 0);
});

test("duplicate execution coverage fails closed without pass inflation", async (t) => {
  const runner = createImmediateRunner({
    execute(request) {
      const forged = passedRunnerResult(request);
      forged.executions = [
        structuredClone(forged.executions[0]),
        {
          ...structuredClone(forged.executions[0]),
          id: forged.executions[1].id,
          recordOrder: 1,
        },
      ];
      return forged;
    },
  });
  const fixture = await createFixture(t, {
    playwrightRunner: runner.adapter,
    suffix: "duplicate-execution",
    records: [
      { name: "first", data: { label: "one" } },
      { name: "second", data: { label: "two" } },
    ],
  });

  const result = await executeRun(fixture.workbench, fixture.asset, "duplicate-execution-run-0001");

  assert.equal(result.runRecord.status, "interrupted");
  assert.equal(result.runRecord.summary.total, 2);
  assert.equal(result.runRecord.summary.passed, 0);
  assert.equal(result.runRecord.summary.interrupted, 2);
  assert.equal(result.runRecord.barrier?.code, "RUNNER_RESULT_INVALID");
});

test("missing execution coverage fails closed without pass inflation", async (t) => {
  const runner = createImmediateRunner({
    execute(request) {
      const truncated = passedRunnerResult(request);
      truncated.executions = truncated.executions.slice(0, 1);
      truncated.summary.total = 1;
      truncated.summary.passed = 1;
      return truncated;
    },
  });
  const fixture = await createFixture(t, {
    playwrightRunner: runner.adapter,
    suffix: "missing-execution",
    records: [
      { name: "first", data: { label: "one" } },
      { name: "second", data: { label: "two" } },
    ],
  });

  const result = await executeRun(fixture.workbench, fixture.asset, "missing-execution-run-0001");

  assert.equal(result.runRecord.status, "interrupted");
  assert.equal(result.runRecord.summary.total, 2);
  assert.equal(result.runRecord.summary.passed, 0);
  assert.equal(result.runRecord.summary.interrupted, 2);
  assert.equal(result.runRecord.barrier?.code, "RUNNER_RESULT_INVALID");
});

test("Windows absolute artifact paths fail closed before artifact bytes are read", async (t) => {
  const artifactBytes = Buffer.from("outside artifact must never be opened", "utf8");
  const relativePath = "C:/outside.html";
  let artifactId;
  const runner = createImmediateRunner({
    execute(request) {
      const result = passedRunnerResult(request);
      const lineage = {
        runId: request.runIntent.id,
        selectionOrder: 0,
        kind: "html-report",
        relativePath,
      };
      artifactId = `ART-${canonicalDigest(lineage).slice(0, 24)}`;
      result.artifacts = [{
        id: artifactId,
        kind: lineage.kind,
        contentType: "text/html; charset=utf-8",
        bytes: artifactBytes.length,
        relativePath,
        digest: bytesDigest(artifactBytes),
        producer: "playwright",
        producerVersion: "1.61.0",
        runId: request.runIntent.id,
        selectionOrder: 0,
      }];
      return result;
    },
    readArtifact() {
      return {
        bytes: artifactBytes,
        digest: bytesDigest(artifactBytes),
        contentType: "text/html; charset=utf-8",
      };
    },
  });
  const fixture = await createFixture(t, {
    playwrightRunner: runner.adapter,
    suffix: "absolute-artifact",
  });

  const result = await executeRun(fixture.workbench, fixture.asset, "absolute-artifact-run-0001");
  await assert.rejects(
    fixture.workbench.getRunArtifact({
      context: readContext(),
      runId: result.runIntent.id,
      artifactId,
    }),
    (error) => error?.status === 404 && error?.code === "RUN_ARTIFACT_NOT_FOUND",
  );

  assert.equal(runner.readArtifactCalls(), 0, "an unsafe artifact path must not cross the reader boundary");
  assert.equal(result.runRecord.status, "interrupted");
  assert.equal(result.runRecord.summary.passed, 0);
  assert.equal(result.runRecord.barrier?.code, "RUNNER_RESULT_INVALID");
  assert.deepEqual(result.runRecord.artifacts, []);
});

test("two workbench instances sharing a workspace execute one idempotent Run", async (t) => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-run-governance-shared-"));
  t.after(() => rm(workspaceRoot, { recursive: true, force: true }));
  const seed = await createFixture(t, {
    workspaceRoot,
    suffix: "shared-workspace",
  });
  const runner = createImmediateRunner();
  const commitBarrier = createTwoPartyCommitBarrier();
  const first = createWorkbench({
    workspaceRoot,
    profile: seed.profile,
    playwrightRunner: runner.adapter,
    beforeTransactionReplace: commitBarrier.first,
  });
  const second = createWorkbench({
    workspaceRoot,
    profile: seed.profile,
    playwrightRunner: runner.adapter,
    beforeTransactionReplace: commitBarrier.second,
  });
  const selections = [selectionFor(seed.asset)];
  const preview = await first.previewRun({ context: readContext(), selections });
  const command = {
    context: mutationContext("shared-workspace-run-0001"),
    selections,
    previewDigest: preview.previewDigest,
    confirm: true,
  };

  const settled = await within(
    Promise.allSettled([
      first.createRun(structuredClone(command)),
      second.createRun(structuredClone(command)),
    ]),
    5_000,
    "Concurrent idempotent Run creation did not settle.",
  );

  assert.equal(
    settled.every(({ status }) => status === "fulfilled"),
    true,
    settled.map((item) => item.status === "rejected" ? String(item.reason?.stack || item.reason) : item.value),
  );
  const results = settled.map(({ value }) => value);
  assert.equal(results[0].runIntent.id, results[1].runIntent.id);
  assert.equal(runner.calls(), 1, "one workspace/idempotency command must launch Playwright exactly once");
  const history = await first.listRuns({ context: readContext() });
  assert.equal(history.runs.length, 1);
  assert.equal(history.runs[0].runRecord.status, "passed");
});

test("a second live workbench cannot reconcile or cancel another instance's active Run", async (t) => {
  const runner = createBlockingRunner();
  const fixture = await createFixture(t, {
    playwrightRunner: runner.adapter,
    suffix: "startup-reconcile",
  });
  const selections = [selectionFor(fixture.asset)];
  const preview = await fixture.workbench.previewRun({ context: readContext(), selections });
  const createPromise = fixture.workbench.createRun({
    context: mutationContext("startup-reconcile-create-0001"),
    selections,
    previewDigest: preview.previewDigest,
    confirm: true,
  });

  await within(runner.started, 2_000, "The orphan fixture did not reach running state.");
  const restarted = createWorkbench({
    workspaceRoot: fixture.workspaceRoot,
    profile: fixture.profile,
    playwrightRunner: createImmediateRunner().adapter,
  });
  const reconciliation = await restarted.reconcileInterruptedRuns();
  const history = await restarted.listRuns({ context: readContext() });
  const runId = history.runs[0].runIntent.id;
  assert.deepEqual(reconciliation.reconciledRunIds, []);
  assert.equal(history.runs[0].runRecord.status, "running");
  await assert.rejects(
    restarted.cancelRun({
      context: mutationContext("foreign-live-run-cancel-0001"),
      runId,
    }),
    (error) => error?.status === 409 && error?.code === "RUN_OWNED_BY_ANOTHER_PROCESS",
  );
  assert.equal(runner.abortCount(), 0);

  runner.release();
  const originalCaller = await within(createPromise, 2_000, "The original caller did not settle.");
  assert.equal(originalCaller.runRecord.status, "passed");
  assert.equal(originalCaller.runRecord.summary.passed, 1);
});

test("startup reconciliation terminalizes a Run whose persisted owner process is gone", async (t) => {
  const runner = createBlockingRunner();
  const fixture = await createFixture(t, {
    playwrightRunner: runner.adapter,
    suffix: "dead-owner-reconcile",
  });
  const selections = [selectionFor(fixture.asset)];
  const preview = await fixture.workbench.previewRun({ context: readContext(), selections });
  const createPromise = fixture.workbench.createRun({
    context: mutationContext("dead-owner-reconcile-create-0001"),
    selections,
    previewDigest: preview.previewDigest,
    confirm: true,
  });
  await within(runner.started, 2_000, "The orphan fixture did not reach running state.");
  const before = await fixture.workbench.listRuns({ context: readContext() });
  const runId = before.runs[0].runIntent.id;
  const statePath = path.join(fixture.workspaceRoot, "data", "intranet-workbench-state.json");
  const state = JSON.parse(await readFile(statePath, "utf8"));
  const runRecord = state.runRecords[runId];
  runRecord.executionOwner.pid = 2_147_483_647;
  delete runRecord.digest;
  runRecord.digest = canonicalDigest(runRecord);
  for (const record of Object.values(state.idempotency)) {
    if (record.aggregateKind === "run" && record.aggregateId === runId) {
      record.result.runRecord = structuredClone(runRecord);
    }
  }
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");

  const restarted = createWorkbench({
    workspaceRoot: fixture.workspaceRoot,
    profile: fixture.profile,
    playwrightRunner: createImmediateRunner().adapter,
  });
  const reconciliation = await restarted.reconcileInterruptedRuns();
  const detail = await restarted.getRun({ context: readContext(), runId });
  assert.deepEqual(reconciliation.reconciledRunIds, [runId]);
  assert.equal(detail.runRecord.status, "interrupted");
  assert.equal(detail.runRecord.summary.passed, 0);
  assert.equal(detail.runRecord.barrier.code, "RUN_PROCESS_LOST_ON_RESTART");

  runner.release();
  const originalCaller = await within(createPromise, 2_000, "The original caller did not observe reconciliation.");
  assert.equal(originalCaller.runRecord.status, "interrupted");
});

test("runtime authorization revocation aborts execution and persists zero passes", async (t) => {
  const authorization = createRevocableRunAuthorization();
  const runner = createBlockingRunner();
  const fixture = await createFixture(t, {
    playwrightRunner: runner.adapter,
    runAuthorization: authorization.adapter,
    suffix: "authorization-revoked",
  });
  const createPromise = executeRun(
    fixture.workbench,
    fixture.asset,
    "authorization-revoked-run-0001",
  );

  await within(runner.started, 2_000, "The authorized Run did not start.");
  assert.deepEqual(authorization.phases(), ["intent", "start"]);
  authorization.revoke();
  const fallbackRelease = setTimeout(runner.release, 100);
  let result;
  try {
    result = await within(createPromise, 2_000, "The revoked Run did not terminate.");
  } finally {
    clearTimeout(fallbackRelease);
    runner.release();
  }

  assert.deepEqual(authorization.phases(), ["intent", "start", "post"]);
  assert.equal(authorization.unsubscribeCount(), 1);
  assert.equal(authorization.activeSubscriptions(), 0);
  assert.equal(runner.abortCount(), 1);
  assert.equal(result.runRecord.status, "interrupted");
  assert.equal(result.runRecord.summary.passed, 0);
  assert.equal(result.runRecord.summary.interrupted, 1);
  assert.equal(result.runRecord.barrier?.code, "RUN_AUTHORIZATION_REVOKED");
});

async function createFixture(t, {
  workspaceRoot,
  playwrightRunner = createImmediateRunner().adapter,
  runAuthorization,
  beforeTransactionReplace,
  records = [{ name: "primary", data: { label: "sample" } }],
  suffix = "governance",
} = {}) {
  const ownsWorkspace = !workspaceRoot;
  const root = workspaceRoot ?? await mkdtemp(path.join(os.tmpdir(), "intranet-run-governance-"));
  const profile = fixtureProfile(PROJECT_ID);
  const generation = createGenerationBoundary();
  const workbench = createWorkbench({
    workspaceRoot: root,
    profile,
    playwrightRunner,
    scriptDevelopment: generation,
    runAuthorization,
    beforeTransactionReplace,
  });
  if (ownsWorkspace) {
    t.after(() => rm(root, { recursive: true, force: true }));
  }
  const asset = await createApprovedAsset(workbench, profile, { suffix, records });
  return { workbench, workspaceRoot: root, profile, generation, asset };
}

function createWorkbench({
  workspaceRoot,
  profile,
  playwrightRunner,
  scriptDevelopment = createGenerationBoundary(),
  runAuthorization,
  beforeTransactionReplace,
}) {
  return createIntranetWorkbench({
    workspaceRoot,
    now: createClock(),
    playwrightRunner,
    scriptDevelopment,
    generationProfiles: [profile],
    ...(runAuthorization ? { runAuthorization } : {}),
    ...(beforeTransactionReplace ? { beforeTransactionReplace } : {}),
  });
}

async function createApprovedAsset(workbench, profile, { suffix, records }) {
  const created = await workbench.createTask({
    context: mutationContext(`${suffix}-task-create`),
    title: `Governance task ${suffix}`,
    scenario: `Verify deterministic Run governance for ${suffix}.`,
  });
  const saved = await workbench.saveDataset({
    context: mutationContext(`${suffix}-dataset-create`),
    name: `${suffix}-records`,
    jsonText: JSON.stringify({ records }),
  });
  const bound = await workbench.bindDataset({
    context: mutationContext(`${suffix}-dataset-bind`),
    taskId: created.task.id,
    expectedTaskVersion: created.task.version,
    datasetId: saved.dataset.id,
    datasetVersion: saved.dataset.version,
    datasetDigest: saved.dataset.digest,
  });
  const generated = await workbench.generateScriptCandidate({
    context: mutationContext(`${suffix}-script-generate`),
    taskId: bound.task.id,
    expectedTaskVersion: bound.task.version,
    expectedTaskDigest: bound.task.digest,
    profileRef: profileRef(profile),
  });
  await workbench.approveScriptVersion({
    context: mutationContext(`${suffix}-script-approve`),
    taskId: bound.task.id,
    scriptVersionId: generated.scriptVersion.id,
    expectedScriptVersion: generated.scriptVersion.version,
    expectedScriptDigest: generated.scriptVersion.digest,
    expectedCurrentPointerVersion: 0,
    confirm: true,
  });
  return {
    task: bound.task,
    dataset: saved.dataset,
    scriptVersion: generated.scriptVersion,
  };
}

function createGenerationBoundary() {
  const combination = Object.freeze({
    openCodeVersion: "offline-governance-fixture",
    nodeVersion: process.versions.node,
    playwrightVersion: "1.61.0",
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    cliContractVersion: "opencode-event-json-v1",
    roleContractVersion: "playwright-planner-generator-healer-v1",
    promptPolicyVersion: "mvp1-prompt-v1",
  });
  const receiptPayload = {
    schemaVersion: "intranet-opencode-doctor.v1",
    status: "passed",
    combinationDigest: canonicalDigest(combination),
    authentication: "passed",
    tooling: "passed",
  };
  const doctorReceipt = { ...receiptPayload, digest: canonicalDigest(receiptPayload) };
  return {
    async doctor() {
      return {
        ready: true,
        blockers: [],
        combination: structuredClone(combination),
        supportedCombination: structuredClone(combination),
        doctorReceipt: structuredClone(doctorReceipt),
      };
    },
    async develop({ frozenInput }) {
      return generationOutput({
        taskId: frozenInput.task.id,
        datasetId: frozenInput.dataset.ref.datasetId,
      });
    },
    async validate({ output }) {
      return structuredClone(output);
    },
  };
}

function generationOutput({ taskId, datasetId }) {
  const planPath = `plans/${taskId}.plan.md`;
  const specPath = `tests/generated/${taskId}.spec.ts`;
  const specContent = [
    'import { test, expect } from "@playwright/test";',
    'import { loadTestRecords } from "../../src/data/testData";',
    "",
    `const records = loadTestRecords("${datasetId}");`,
    "for (const rec of records) {",
    `  test("${taskId} neutral behavior " + rec.name, async ({ page }) => {`,
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    "  });",
    "}",
    "",
  ].join("\n");
  return {
    protocolVersion: "playwright-role-output.v1",
    roles: [
      { role: "planner", status: "completed", tools: ["playwright-planner"], writes: [planPath] },
      { role: "generator", status: "completed", tools: ["playwright-generator"], writes: [specPath] },
      { role: "healer", status: "completed", tools: ["playwright-healer"], writes: [specPath] },
    ],
    plan: { path: planPath, content: `# Neutral plan for ${taskId}\n` },
    spec: { path: specPath, content: specContent },
    files: [{ path: specPath, content: specContent }],
    logSummary: [
      { role: "planner", code: "ROLE_COMPLETED" },
      { role: "generator", code: "ROLE_COMPLETED" },
      { role: "healer", code: "ROLE_COMPLETED" },
    ],
  };
}

function createBlockingRunner() {
  let executeCount = 0;
  let abortCount = 0;
  const started = deferred();
  const releaseGate = deferred();
  return {
    adapter: {
      async identity() {
        return structuredClone(RUNNER_IDENTITY);
      },
      async execute(request) {
        executeCount += 1;
        started.resolve();
        return new Promise((resolve, reject) => {
          let settled = false;
          const finish = (operation) => {
            if (settled) return;
            settled = true;
            request.signal?.removeEventListener("abort", abort);
            operation();
          };
          const abort = () => finish(() => {
            abortCount += 1;
            reject(request.signal?.reason ?? new Error("Run aborted"));
          });
          if (request.signal?.aborted) abort();
          else request.signal?.addEventListener("abort", abort, { once: true });
          releaseGate.promise.then(() => finish(() => resolve(passedRunnerResult(request))));
        });
      },
      async readArtifact() {
        throw publicError(404, "RUN_ARTIFACT_NOT_FOUND", "The fixture has no artifacts.");
      },
    },
    started: started.promise,
    release: releaseGate.resolve,
    calls: () => executeCount,
    abortCount: () => abortCount,
  };
}

function createStartBarrierRunner() {
  let identityCount = 0;
  const startIdentityEntered = deferred();
  const startIdentityGate = deferred();
  const executionGate = deferred();
  return {
    adapter: {
      async identity() {
        identityCount += 1;
        if (identityCount === 2) {
          startIdentityEntered.resolve();
          await startIdentityGate.promise;
        }
        return structuredClone(RUNNER_IDENTITY);
      },
      async execute(request) {
        return new Promise((resolve, reject) => {
          let settled = false;
          const finish = (operation) => {
            if (settled) return;
            settled = true;
            request.signal?.removeEventListener("abort", abort);
            operation();
          };
          const abort = () => finish(() => reject(request.signal?.reason ?? new Error("Run aborted")));
          if (request.signal?.aborted) abort();
          else request.signal?.addEventListener("abort", abort, { once: true });
          executionGate.promise.then(() => finish(() => resolve(passedRunnerResult(request))));
        });
      },
      async readArtifact() {
        throw publicError(404, "RUN_ARTIFACT_NOT_FOUND", "The fixture has no artifacts.");
      },
    },
    startIdentityEntered: startIdentityEntered.promise,
    releaseStartIdentity: startIdentityGate.resolve,
    releaseExecution: executionGate.resolve,
  };
}

function createImmediateRunner({ execute, readArtifact } = {}) {
  let executeCount = 0;
  let readArtifactCount = 0;
  return {
    adapter: {
      async identity() {
        return structuredClone(RUNNER_IDENTITY);
      },
      async execute(request) {
        executeCount += 1;
        return execute ? execute(request) : passedRunnerResult(request);
      },
      async readArtifact(request) {
        readArtifactCount += 1;
        if (readArtifact) return readArtifact(request);
        throw publicError(404, "RUN_ARTIFACT_NOT_FOUND", "The fixture has no artifacts.");
      },
    },
    calls: () => executeCount,
    readArtifactCalls: () => readArtifactCount,
  };
}

function passedRunnerResult({ runIntent, selections }) {
  const executions = selections.flatMap((selection) => selection.recordSnapshots.map((snapshot, recordOrder) => ({
    id: `${runIntent.id}-EXEC-${String(selection.order + 1).padStart(3, "0")}-${String(recordOrder + 1).padStart(3, "0")}`,
    order: selection.order,
    recordOrder,
    taskRef: structuredClone(selection.taskRef),
    scriptVersionRef: structuredClone(selection.scriptVersionRef),
    profileRef: structuredClone(selection.profileRef),
    datasetRef: structuredClone(selection.datasetRef),
    recordRef: { name: snapshot.name, ordinal: snapshot.ordinal, digest: snapshot.digest },
    executionDisposition: { status: "executable", reason: null },
    expectedStatus: "passed",
    actualStatus: "passed",
    nativeOutcome: "expected",
    outcome: "passed",
    attempts: [{
      retry: 0,
      status: "passed",
      startedAt: "2026-07-30T13:30:00.000Z",
      completedAt: "2026-07-30T13:30:00.025Z",
      durationMs: 25,
      errors: [],
      artifacts: [],
    }],
    durationMs: 25,
  })));
  return {
    schemaVersion: "intranet-playwright-runner-result.v2",
    status: "passed",
    startedAt: "2026-07-30T13:30:00.000Z",
    completedAt: "2026-07-30T13:30:00.025Z",
    executions,
    summary: {
      total: executions.length,
      passed: executions.length,
      failed: 0,
      timedOut: 0,
      interrupted: 0,
      skipped: 0,
      blocked: 0,
      quarantined: 0,
    },
    artifacts: [],
    process: { exitCode: 0, signal: null },
  };
}

function fixtureProfile(projectId) {
  return {
    id: "PROFILE-000001",
    projectId,
    version: 1,
    digest: "a".repeat(64),
    reviewStatus: "approved",
    targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
    secretRefs: [],
  };
}

function selectionFor(asset) {
  return { taskId: asset.task.id, scriptVersionId: asset.scriptVersion.id };
}

async function executeRun(workbench, asset, idempotencyKey) {
  const selections = [selectionFor(asset)];
  const preview = await workbench.previewRun({ context: readContext(), selections });
  return workbench.createRun({
    context: mutationContext(idempotencyKey),
    selections,
    previewDigest: preview.previewDigest,
    confirm: true,
  });
}

function profileRef(profile) {
  return { id: profile.id, version: profile.version, digest: profile.digest };
}

function mutationContext(idempotencyKey, projectId = PROJECT_ID) {
  return { actorId: ACTOR_ID, projectId, idempotencyKey };
}

function readContext(projectId = PROJECT_ID) {
  return { actorId: ACTOR_ID, projectId, idempotencyKey: "" };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createTwoPartyCommitBarrier() {
  const release = deferred();
  let arrivals = 0;
  let timeoutId;
  const participant = () => {
    let entered = false;
    return async () => {
      if (entered) return;
      entered = true;
      arrivals += 1;
      if (arrivals === 2) {
        clearTimeout(timeoutId);
        release.resolve();
      } else {
        timeoutId = setTimeout(release.resolve, 250);
      }
      await release.promise;
    };
  };
  return { first: participant(), second: participant() };
}

function createRevocableRunAuthorization() {
  let allowed = true;
  let unsubscribeCount = 0;
  const phaseLog = [];
  const listeners = new Set();
  return {
    adapter: {
      async assertAllowed({ phase, scope, runIntent, signal }) {
        phaseLog.push(phase);
        assert.equal(scope.actorId, ACTOR_ID);
        assert.equal(scope.projectId, PROJECT_ID);
        assert.equal(signal instanceof AbortSignal || signal === undefined, true);
        if (phase === "intent") assert.equal(runIntent, null);
        else assert.equal(runIntent?.projectId, PROJECT_ID);
        if (!allowed) {
          throw publicError(403, "RUN_AUTHORIZATION_REVOKED", "Run execution permission was revoked.");
        }
      },
      subscribe({ scope, runIntent, onRevoked }) {
        assert.equal(scope.projectId, PROJECT_ID);
        assert.equal(runIntent.projectId, PROJECT_ID);
        listeners.add(onRevoked);
        return () => {
          if (listeners.delete(onRevoked)) unsubscribeCount += 1;
        };
      },
    },
    revoke() {
      allowed = false;
      const reason = publicError(403, "RUN_AUTHORIZATION_REVOKED", "Run execution permission was revoked.");
      for (const listener of [...listeners]) listener(reason);
    },
    phases: () => [...phaseLog],
    unsubscribeCount: () => unsubscribeCount,
    activeSubscriptions: () => listeners.size,
  };
}

function canonicalDigest(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function bytesDigest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function createClock() {
  let milliseconds = Date.parse("2026-07-30T13:00:00.000Z");
  return () => new Date(milliseconds++).toISOString();
}

function publicError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

async function within(promise, milliseconds, message) {
  let timeoutId;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error(message)), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timeoutId);
  }
}
