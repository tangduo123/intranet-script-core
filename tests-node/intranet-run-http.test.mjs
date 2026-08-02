import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

import { createIntranetPlaywrightRunner } from "../scripts/lib/intranet-playwright-runner.mjs";
import { createIntranetWorkbench } from "../scripts/lib/intranet-workbench.mjs";
import { createIntranetWorkbenchHttp } from "../scripts/lib/intranet-workbench-http.mjs";

const PROJECT_ID = "project-local";
const ACTOR_ID = "local-operator";
const REPOSITORY_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const JSON_HEADERS = Object.freeze({
  "Content-Type": "application/json",
  "X-AIAUTOTEST-PROJECT": PROJECT_ID,
  "X-AIAUTOTEST-ACTOR": ACTOR_ID,
});

test("public Run preview freezes ordered approved scripts and only enabled record snapshots", async (t) => {
  const runner = createRecordingRunner();
  const harness = await createHarness(t, { playwrightRunner: runner.adapter });
  const first = await createApprovedAsset(harness, {
    suffix: "ordered-first",
    title: "First ordered task",
    records: [
      { name: "alpha", data: { label: "first" } },
      { name: "disabled-middle", enabled: false, data: { label: "must-not-run" } },
      { name: "omega", data: { label: "last" } },
    ],
  });
  const second = await createApprovedAsset(harness, {
    suffix: "ordered-second",
    title: "Second ordered task",
    records: [
      { name: "bravo", data: { label: "second-one" } },
      { name: "charlie", data: { label: "second-two" } },
    ],
  });
  const selections = [
    { taskId: second.task.id, scriptVersionId: second.scriptVersion.id },
    { taskId: first.task.id, scriptVersionId: first.scriptVersion.id },
  ];

  const preview = await requestJson(harness.url, "/api/intranet/runs/preview", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ selections }),
  });

  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.eligible, true);
  assert.deepEqual(preview.body.blockers, []);
  assert.match(preview.body.previewDigest, /^[a-f0-9]{64}$/);
  assert.deepEqual(preview.body.selections.map(({ order, taskRef }) => [order, taskRef.id]), [
    [0, second.task.id],
    [1, first.task.id],
  ]);
  assert.deepEqual(preview.body.selections.map(({ specSnapshot }) => specSnapshot), [
    second.scriptVersion.spec,
    first.scriptVersion.spec,
  ]);
  assert.deepEqual(preview.body.selections.map(({ profileSnapshot }) => profileSnapshot), [
    harness.profile,
    harness.profile,
  ]);
  assert.deepEqual(
    preview.body.selections.map(({ datasetRef }) => datasetRef),
    [second.scriptVersion.provenance.datasetRef, first.scriptVersion.provenance.datasetRef],
  );
  assert.deepEqual(
    preview.body.selections[0].recordSnapshots,
    recordSnapshots(second.dataset.records, [0, 1]),
  );
  assert.deepEqual(
    preview.body.selections[1].recordSnapshots,
    recordSnapshots(first.dataset.records, [0, 2]),
  );
  assert.equal(
    preview.body.selections.some((selection) => "executionFiles" in selection),
    false,
    "the public caller must not supply runner-owned loader/config/dataset files",
  );

  const created = await requestJson(harness.url, "/api/intranet/runs", {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, "ordered-run-create-0001"),
    body: JSON.stringify({ confirm: true, previewDigest: preview.body.previewDigest, selections }),
  });

  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.deepEqual(created.body.runIntent.selections, preview.body.selections);
  assert.equal(runner.calls(), 1);
  assert.deepEqual(runner.requests()[0].selections, preview.body.selections);
  assert.deepEqual(
    created.body.runRecord.executions.map(({ order, recordOrder, recordRef }) => [
      order,
      recordOrder,
      recordRef.name,
      recordRef.ordinal,
      recordRef.digest,
    ]),
    [
      [0, 0, "bravo", 0, canonicalDigest(second.dataset.records[0])],
      [0, 1, "charlie", 1, canonicalDigest(second.dataset.records[1])],
      [1, 0, "alpha", 0, canonicalDigest(first.dataset.records[0])],
      [1, 1, "omega", 2, canonicalDigest(first.dataset.records[2])],
    ],
  );
  assert.deepEqual(created.body.runRecord.summary, {
    total: 4,
    passed: 4,
    failed: 0,
    timedOut: 0,
    interrupted: 0,
    skipped: 0,
    blocked: 0,
    quarantined: 0,
  });
});

test("public Run history exposes persisted rule-first classifications derived from native result facts", async (t) => {
  let executionNumber = 0;
  const runner = createRecordingRunner({
    execute(request) {
      executionNumber += 1;
      if (executionNumber === 2) {
        const error = new Error("fixture managed process exited before producing results");
        error.code = "RUNNER_PROCESS_FAILED";
        throw error;
      }
      const base = passedRunnerResult(request);
      const failedFacts = (index, message) => ({
        expectedStatus: "passed",
        actualStatus: "failed",
        nativeOutcome: "unexpected",
        outcome: "failed",
        attempts: [{
          ...base.executions[index].attempts[0],
          status: "failed",
          error: { message },
          errors: [{ message }],
        }],
      });
      const nativeFacts = [
        {
          expectedStatus: "passed",
          actualStatus: "passed",
          nativeOutcome: "expected",
          outcome: "passed",
          attempts: base.executions[0].attempts,
        },
        failedFacts(1, "AssertionError: expect(received).toBe(expected)\nExpected: 2\nReceived: 1"),
        failedFacts(2, 'TimeoutError: locator.click: waiting for locator("#save")'),
        failedFacts(3, "Error: page.goto: net::ERR_NAME_NOT_RESOLVED"),
        failedFacts(4, "Error: APIRequestContext.get: HTTP status 503"),
        failedFacts(5, "Error: opaque neutral failure token"),
        failedFacts(6, "Error: worker process exited unexpectedly with exit code 23"),
        {
          expectedStatus: "passed",
          actualStatus: "timedOut",
          nativeOutcome: "unexpected",
          outcome: "timed-out",
          attempts: [{ ...base.executions[7].attempts[0], status: "timedOut" }],
        },
        {
          expectedStatus: "passed",
          actualStatus: "interrupted",
          nativeOutcome: null,
          outcome: "interrupted",
          attempts: [],
        },
        {
          expectedStatus: "skipped",
          actualStatus: "skipped",
          nativeOutcome: "skipped",
          outcome: "skipped",
          attempts: [],
        },
      ];
      const executions = base.executions.map((execution, index) => ({
        ...execution,
        ...nativeFacts[index],
        durationMs: nativeFacts[index].attempts[0]?.durationMs || 0,
      }));
      return {
        ...base,
        schemaVersion: "intranet-playwright-runner-result.v2",
        status: "interrupted",
        executions,
        summary: {
          total: 10,
          passed: 1,
          failed: 6,
          timedOut: 1,
          interrupted: 1,
          skipped: 1,
          blocked: 0,
          quarantined: 0,
        },
        classification: {
          policyVersion: "untrusted-runner-claim",
          entries: [{ category: "passed" }],
        },
      };
    },
  });
  const harness = await createHarness(t, { playwrightRunner: runner.adapter });
  const asset = await createApprovedAsset(harness, {
    suffix: "classification-native-facts",
    records: [
      "pass", "assertion", "locator", "navigation", "http", "unknown", "worker-crash",
      "timeout", "interrupt", "skip",
    ].map((label) => ({
      name: label,
      data: { label },
    })),
  });
  const selections = [{ taskId: asset.task.id, scriptVersionId: asset.scriptVersion.id }];
  const preview = await previewRun(harness.url, selections);

  const classified = await requestJson(harness.url, "/api/intranet/runs", runRequest({
    key: "classification-native-facts-run-0001",
    previewDigest: preview.body.previewDigest,
    selections,
  }));
  const infrastructure = await requestJson(harness.url, "/api/intranet/runs", runRequest({
    key: "classification-infrastructure-run-0001",
    previewDigest: preview.body.previewDigest,
    selections,
  }));

  assert.equal(classified.status, 201, JSON.stringify(classified.body));
  assert.equal(infrastructure.status, 201, JSON.stringify(infrastructure.body));
  assert.equal(Object.hasOwn(classified.body.runRecord, "classification"), false, "runner claims never enter Run history");
  assert.equal(classified.body.classification.policyVersion, "intranet-run-classification.v2");
  assert.deepEqual(
    classified.body.classification.entries.map(({ category, failureClass }) => [category, failureClass]),
    [
      ["passed", null],
      ["failed", "assertion"],
      ["failed", "locator"],
      ["failed", "navigation"],
      ["failed", "http"],
      ["failed", "unknown"],
      ["infrastructure", "worker-crash"],
      ["timed-out", null],
      ["interrupted", null],
      ["skipped", null],
    ],
  );
  assert.deepEqual(classified.body.classification.summary, {
    total: 10,
    passed: 1,
    failed: 5,
    timedOut: 1,
    interrupted: 1,
    skipped: 1,
    infrastructure: 1,
    nonExecuting: 0,
    failureClasses: {
      assertion: 1,
      locator: 1,
      navigation: 1,
      http: 1,
      workerCrash: 1,
      unknown: 1,
    },
  });
  assert.match(classified.body.classification.sourceFactsDigest, /^[a-f0-9]{64}$/);
  assert.match(classified.body.classification.digest, /^[a-f0-9]{64}$/);
  assert.equal(infrastructure.body.runRecord.summary.passed, 0);
  assert.deepEqual(
    infrastructure.body.classification.entries.map(({ category, failureClass }) => [category, failureClass]),
    Array.from({ length: 10 }, () => ["infrastructure", null]),
  );

  await harness.restart({ playwrightRunner: runner.adapter });
  const history = await requestJson(harness.url, "/api/intranet/runs", { headers: JSON_HEADERS });
  const detail = await requestJson(
    harness.url,
    `/api/intranet/runs/${classified.body.runIntent.id}`,
    { headers: JSON_HEADERS },
  );
  const byId = new Map(history.body.runs.map((entry) => [entry.runIntent.id, entry]));
  assert.deepEqual(byId.get(classified.body.runIntent.id)?.classification, classified.body.classification);
  assert.deepEqual(detail.body.classification, classified.body.classification);
});

test("an explicit authorized action creates one immutable maintenance handoff bound to exact Run lineage", async (t) => {
  const artifactRunner = createArtifactRunner();
  const runner = {
    adapter: {
      ...artifactRunner.adapter,
      async execute(request) {
        const result = await artifactRunner.adapter.execute(request);
        const execution = result.executions[0];
        execution.actualStatus = "failed";
        execution.nativeOutcome = "unexpected";
        execution.outcome = "failed";
        execution.attempts[0].status = "failed";
        result.status = "failed";
        result.summary.passed = 0;
        result.summary.failed = 1;
        return result;
      },
    },
  };
  const harness = await createHarness(t, { playwrightRunner: runner.adapter });
  const asset = await createApprovedAsset(harness, { suffix: "maintenance-handoff" });
  const selections = [{ taskId: asset.task.id, scriptVersionId: asset.scriptVersion.id }];
  const preview = await previewRun(harness.url, selections);
  const run = await requestJson(harness.url, "/api/intranet/runs", runRequest({
    key: "maintenance-handoff-run-0001",
    previewDigest: preview.body.previewDigest,
    selections,
  }));
  assert.equal(run.status, 201, JSON.stringify(run.body));
  assert.equal(run.body.runRecord.status, "failed");
  const frozenRunRecord = structuredClone(run.body.runRecord);
  const generationCallsBeforeHandoff = harness.generation.calls();
  const handoffRequest = {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, "maintenance-handoff-create-0001"),
    body: JSON.stringify({
      confirm: true,
      expectedRunRecordDigest: run.body.runRecord.digest,
      expectedClassificationDigest: run.body.classification.digest,
    }),
  };

  const created = await requestJson(
    harness.url,
    `/api/intranet/runs/${run.body.runIntent.id}/maintenance-handoff`,
    handoffRequest,
  );
  const replay = await requestJson(
    harness.url,
    `/api/intranet/runs/${run.body.runIntent.id}/maintenance-handoff`,
    handoffRequest,
  );
  const read = await requestJson(
    harness.url,
    `/api/intranet/runs/${run.body.runIntent.id}/maintenance-handoff`,
    { headers: JSON_HEADERS },
  );

  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.deepEqual(replay, created);
  assert.deepEqual(read.body.maintenanceHandoff, created.body.maintenanceHandoff);
  const handoff = created.body.maintenanceHandoff;
  assert.equal(handoff.contractVersion, "intranet-run-maintenance-handoff.v1");
  assert.equal(handoff.status, "ready-for-later-maintenance");
  assert.equal(handoff.runId, run.body.runIntent.id);
  assert.equal(handoff.runIntentDigest, run.body.runIntent.digest);
  assert.equal(handoff.runRecordDigest, run.body.runRecord.digest);
  assert.equal(handoff.classificationDigest, run.body.classification.digest);
  assert.equal(handoff.classificationPolicyVersion, run.body.classification.policyVersion);
  assert.equal(handoff.sourceFactsDigest, run.body.classification.sourceFactsDigest);
  assert.deepEqual(handoff.artifactRefs, run.body.runRecord.artifacts);
  assert.match(handoff.artifactLineageDigest, /^[a-f0-9]{64}$/);
  assert.match(handoff.lineageDigest, /^[a-f0-9]{64}$/);
  assert.match(handoff.digest, /^[a-f0-9]{64}$/);
  assert.deepEqual(handoff.dispatch, {
    status: "not-invoked",
    target: "later-ai-or-healer-maintenance-flow",
  });
  assert.equal(harness.generation.calls(), generationCallsBeforeHandoff, "maintenance handoff creation remains model/OpenCode-off");

  const detail = await requestJson(harness.url, `/api/intranet/runs/${run.body.runIntent.id}`, { headers: JSON_HEADERS });
  const list = await requestJson(harness.url, "/api/intranet/runs", { headers: JSON_HEADERS });
  assert.deepEqual(detail.body.runRecord, frozenRunRecord, "creating a handoff never rewrites the historical Run");
  assert.deepEqual(detail.body.maintenanceHandoff, handoff);
  assert.deepEqual(list.body.runs[0].maintenanceHandoff, handoff);

  const secondKey = await requestJson(
    harness.url,
    `/api/intranet/runs/${run.body.runIntent.id}/maintenance-handoff`,
    { ...handoffRequest, headers: withIdempotency(JSON_HEADERS, "maintenance-handoff-create-0002") },
  );
  assert.deepEqual(secondKey.body.maintenanceHandoff, handoff, "the same immutable lineage has exactly one handoff");

  await harness.restart({ playwrightRunner: runner.adapter });
  const afterRestart = await requestJson(
    harness.url,
    `/api/intranet/runs/${run.body.runIntent.id}/maintenance-handoff`,
    { headers: JSON_HEADERS },
  );
  assert.deepEqual(afterRestart.body.maintenanceHandoff, handoff);
});

test("maintenance handoff authorization is checked after terminal facts and before any reference is persisted", async (t) => {
  const phases = [];
  const runAuthorization = {
    async assertAllowed({ phase }) {
      phases.push(phase);
      if (phase === "maintenance-handoff") {
        const error = new Error("maintenance denied by fixture policy");
        error.status = 403;
        error.code = "RUN_MAINTENANCE_FORBIDDEN";
        throw error;
      }
    },
  };
  const runner = createRecordingRunner({
    execute(request) {
      const result = passedRunnerResult(request);
      result.executions[0].actualStatus = "failed";
      result.executions[0].nativeOutcome = "unexpected";
      result.executions[0].outcome = "failed";
      result.executions[0].attempts[0].status = "failed";
      result.status = "failed";
      result.summary.passed = 0;
      result.summary.failed = 1;
      return result;
    },
  });
  const harness = await createHarness(t, { playwrightRunner: runner.adapter, runAuthorization });
  const asset = await createApprovedAsset(harness, { suffix: "maintenance-authorization" });
  const selections = [{ taskId: asset.task.id, scriptVersionId: asset.scriptVersion.id }];
  const preview = await previewRun(harness.url, selections);
  const run = await requestJson(harness.url, "/api/intranet/runs", runRequest({
    key: "maintenance-authorization-run-0001",
    previewDigest: preview.body.previewDigest,
    selections,
  }));

  const denied = await requestJson(
    harness.url,
    `/api/intranet/runs/${run.body.runIntent.id}/maintenance-handoff`,
    {
      method: "POST",
      headers: withIdempotency(JSON_HEADERS, "maintenance-authorization-denied-0001"),
      body: JSON.stringify({
        confirm: true,
        expectedRunRecordDigest: run.body.runRecord.digest,
        expectedClassificationDigest: run.body.classification.digest,
      }),
    },
  );
  const missing = await requestJson(
    harness.url,
    `/api/intranet/runs/${run.body.runIntent.id}/maintenance-handoff`,
    { headers: JSON_HEADERS },
  );
  const detail = await requestJson(harness.url, `/api/intranet/runs/${run.body.runIntent.id}`, { headers: JSON_HEADERS });

  assert.deepEqual([denied.status, denied.body.code], [403, "RUN_MAINTENANCE_FORBIDDEN"]);
  assert.equal(phases.includes("maintenance-handoff"), true);
  assert.deepEqual([missing.status, missing.body.code], [404, "RUN_MAINTENANCE_HANDOFF_NOT_FOUND"]);
  assert.equal(Object.hasOwn(detail.body, "maintenanceHandoff"), false);
  assert.deepEqual(detail.body.runRecord, run.body.runRecord);
});

test("maintenance handoff project, OCC, idempotency, and tamper boundaries fail closed", async (t) => {
  const runner = createRecordingRunner({
    execute(request) {
      const result = passedRunnerResult(request);
      result.executions[0].actualStatus = "failed";
      result.executions[0].nativeOutcome = "unexpected";
      result.executions[0].outcome = "failed";
      result.executions[0].attempts[0].status = "failed";
      result.status = "failed";
      result.summary.passed = 0;
      result.summary.failed = 1;
      return result;
    },
  });
  const harness = await createHarness(t, { playwrightRunner: runner.adapter });
  const asset = await createApprovedAsset(harness, { suffix: "maintenance-fail-closed" });
  const selections = [{ taskId: asset.task.id, scriptVersionId: asset.scriptVersion.id }];
  const preview = await previewRun(harness.url, selections);
  const run = await requestJson(harness.url, "/api/intranet/runs", runRequest({
    key: "maintenance-fail-closed-run-0001",
    previewDigest: preview.body.previewDigest,
    selections,
  }));
  const pathname = `/api/intranet/runs/${run.body.runIntent.id}/maintenance-handoff`;
  const exactBody = {
    confirm: true,
    expectedRunRecordDigest: run.body.runRecord.digest,
    expectedClassificationDigest: run.body.classification.digest,
  };

  const unconfirmed = await requestJson(harness.url, pathname, {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, "maintenance-unconfirmed-0001"),
    body: JSON.stringify({ ...exactBody, confirm: false }),
  });
  const stale = await requestJson(harness.url, pathname, {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, "maintenance-stale-occ-0001"),
    body: JSON.stringify({ ...exactBody, expectedRunRecordDigest: "0".repeat(64) }),
  });
  const crossProjectHeaders = {
    ...withIdempotency(JSON_HEADERS, "maintenance-cross-project-0001"),
    "X-AIAUTOTEST-PROJECT": "project-other",
  };
  const crossProject = await requestJson(harness.url, pathname, {
    method: "POST",
    headers: crossProjectHeaders,
    body: JSON.stringify(exactBody),
  });
  const created = await requestJson(harness.url, pathname, {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, "maintenance-exact-create-0001"),
    body: JSON.stringify(exactBody),
  });
  const reusedForDrift = await requestJson(harness.url, pathname, {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, "maintenance-exact-create-0001"),
    body: JSON.stringify({ ...exactBody, expectedClassificationDigest: "f".repeat(64) }),
  });

  assert.deepEqual(
    [unconfirmed.status, unconfirmed.body.code],
    [400, "RUN_MAINTENANCE_HANDOFF_CONFIRMATION_REQUIRED"],
  );
  assert.deepEqual([stale.status, stale.body.code], [409, "RUN_MAINTENANCE_HANDOFF_DRIFT"]);
  assert.deepEqual([crossProject.status, crossProject.body.code], [404, "RUN_NOT_FOUND"]);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.deepEqual([reusedForDrift.status, reusedForDrift.body.code], [409, "IDEMPOTENCY_KEY_REUSED"]);

  const statePath = path.join(harness.workspaceRoot, "data", "intranet-workbench-state.json");
  const lastGoodPath = path.join(harness.workspaceRoot, "data", "intranet-workbench-state.last-good.json");
  const tampered = JSON.parse(await readFile(statePath, "utf8"));
  tampered.maintenanceHandoffs[run.body.runIntent.id].dispatch.status = "invoked";
  await writeFile(statePath, `${JSON.stringify(tampered, null, 2)}\n`, "utf8");

  const safeRead = await requestJson(harness.url, pathname, { headers: JSON_HEADERS });
  const refusedMutation = await requestJson(harness.url, pathname, {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, "maintenance-after-tamper-0001"),
    body: JSON.stringify(exactBody),
  });
  assert.equal(safeRead.status, 200, JSON.stringify(safeRead.body));
  assert.deepEqual(safeRead.body.maintenanceHandoff, created.body.maintenanceHandoff);
  assert.deepEqual(safeRead.body.recovery, {
    source: "last-good",
    stale: true,
    reason: "CURRENT_STATE_INVALID",
  });
  assert.deepEqual([refusedMutation.status, refusedMutation.body.code], [503, "WORKBENCH_RECOVERY_REQUIRED"]);

  await writeFile(lastGoodPath, `${JSON.stringify(tampered, null, 2)}\n`, "utf8");
  const noTrustedCopy = await requestJson(harness.url, pathname, { headers: JSON_HEADERS });
  assert.deepEqual([noTrustedCopy.status, noTrustedCopy.body.code], [503, "WORKBENCH_STATE_INVALID"]);
  assert.equal(JSON.stringify(noTrustedCopy.body).includes("invoked"), false, "tampered dispatch content is never exposed");
});

test("Run idempotency, authorization, and list/detail history survive restart", async (t) => {
  const runner = createRecordingRunner();
  const harness = await createHarness(t, { playwrightRunner: runner.adapter });
  const first = await createApprovedAsset(harness, {
    suffix: "history-first",
    records: [{ name: "first", data: { label: "one" } }],
  });
  const second = await createApprovedAsset(harness, {
    suffix: "history-second",
    records: [{ name: "second", data: { label: "two" } }],
  });
  const selections = [
    { taskId: first.task.id, scriptVersionId: first.scriptVersion.id },
    { taskId: second.task.id, scriptVersionId: second.scriptVersion.id },
  ];
  const changedSelections = [...selections].reverse();
  const preview = await previewRun(harness.url, selections);
  const changedPreview = await previewRun(harness.url, changedSelections);
  const generationCallsBeforeRuns = harness.generation.calls();
  const firstRequest = runRequest({
    key: "idempotent-run-create-0001",
    previewDigest: preview.body.previewDigest,
    selections,
  });

  const created = await requestJson(harness.url, "/api/intranet/runs", firstRequest);
  const replay = await requestJson(harness.url, "/api/intranet/runs", firstRequest);
  const conflictingReplay = await requestJson(harness.url, "/api/intranet/runs", runRequest({
    key: "idempotent-run-create-0001",
    previewDigest: changedPreview.body.previewDigest,
    selections: changedSelections,
  }));
  const newKeyRun = await requestJson(harness.url, "/api/intranet/runs", runRequest({
    key: "idempotent-run-create-0002",
    previewDigest: preview.body.previewDigest,
    selections,
  }));

  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.deepEqual(replay, created);
  assert.deepEqual(
    [conflictingReplay.status, conflictingReplay.body.code],
    [409, "IDEMPOTENCY_KEY_REUSED"],
    JSON.stringify(conflictingReplay.body),
  );
  assert.equal(newKeyRun.status, 201, JSON.stringify(newKeyRun.body));
  assert.notEqual(newKeyRun.body.runIntent.id, created.body.runIntent.id);
  assert.equal(runner.calls(), 2, "only distinct idempotent commands may start the runner");
  assert.equal(runner.identityCalls() >= 2, true, "each distinct Run must bind a runner identity");
  assert.equal(
    harness.generation.calls(),
    generationCallsBeforeRuns,
    "formal Run creation must remain model/OpenCode-off",
  );

  await harness.restart();
  const replayAfterRestart = await requestJson(harness.url, "/api/intranet/runs", firstRequest);
  const history = await requestJson(harness.url, "/api/intranet/runs", { headers: JSON_HEADERS });
  const firstDetail = await requestJson(
    harness.url,
    `/api/intranet/runs/${created.body.runIntent.id}`,
    { headers: JSON_HEADERS },
  );
  const secondDetail = await requestJson(
    harness.url,
    `/api/intranet/runs/${newKeyRun.body.runIntent.id}`,
    { headers: JSON_HEADERS },
  );

  assert.deepEqual(replayAfterRestart, created);
  assert.equal(runner.calls(), 2, "restart replay and history reads must not execute again");
  assert.equal(history.status, 200, JSON.stringify(history.body));
  assert.deepEqual(
    history.body.runs.map(({ runIntent }) => runIntent.id),
    [newKeyRun.body.runIntent.id, created.body.runIntent.id],
  );
  assert.deepEqual(firstDetail.body.runIntent, created.body.runIntent);
  assert.deepEqual(firstDetail.body.runRecord, created.body.runRecord);
  assert.deepEqual(secondDetail.body.runIntent, newKeyRun.body.runIntent);
  assert.deepEqual(secondDetail.body.runRecord, newKeyRun.body.runRecord);

  const forbiddenActor = await requestJson(
    harness.url,
    `/api/intranet/runs/${created.body.runIntent.id}`,
    { headers: { ...JSON_HEADERS, "X-AIAUTOTEST-ACTOR": "other-operator" } },
  );
  const otherProjectHeaders = {
    ...JSON_HEADERS,
    "X-AIAUTOTEST-PROJECT": "project-other",
  };
  const crossProjectDetail = await requestJson(
    harness.url,
    `/api/intranet/runs/${created.body.runIntent.id}`,
    { headers: otherProjectHeaders },
  );
  const crossProjectList = await requestJson(
    harness.url,
    "/api/intranet/runs",
    { headers: otherProjectHeaders },
  );

  assert.deepEqual(
    [forbiddenActor.status, forbiddenActor.body.code],
    [403, "ACTOR_FORBIDDEN"],
  );
  assert.deepEqual(
    [crossProjectDetail.status, crossProjectDetail.body.code],
    [404, "RUN_NOT_FOUND"],
  );
  assert.equal(crossProjectList.status, 200, JSON.stringify(crossProjectList.body));
  assert.deepEqual(crossProjectList.body.runs, []);
  assert.equal(runner.calls(), 2);
});

test("sealed Run artifacts remain readable after restart and fail closed on scope, missing bytes, or tamper", async (t) => {
  const runner = createArtifactRunner();
  const harness = await createHarness(t, { playwrightRunner: runner.adapter });
  const asset = await createApprovedAsset(harness, { suffix: "artifact-history" });
  const selections = [{ taskId: asset.task.id, scriptVersionId: asset.scriptVersion.id }];
  const preview = await previewRun(harness.url, selections);
  const created = await requestJson(harness.url, "/api/intranet/runs", runRequest({
    key: "artifact-history-run-0001",
    previewDigest: preview.body.previewDigest,
    selections,
  }));

  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.runRecord.status, "passed", JSON.stringify(created.body.runRecord));
  assert.equal(created.body.runRecord.artifacts.length, 1);
  const artifact = created.body.runRecord.artifacts[0];
  await harness.restart({ playwrightRunner: runner.adapter });

  const artifactPath = `/api/intranet/runs/${created.body.runIntent.id}/artifacts/${artifact.id}`;
  const readable = await fetch(`${harness.url}${artifactPath}`, { headers: JSON_HEADERS });
  assert.equal(readable.status, 200);
  assert.equal(readable.headers.get("content-type"), artifact.contentType);
  assert.equal(readable.headers.get("x-content-sha256"), artifact.digest);
  assert.equal(readable.headers.get("x-artifact-id"), artifact.id);
  assert.match(readable.headers.get("content-security-policy"), /sandbox/);
  assert.deepEqual(Buffer.from(await readable.arrayBuffer()), runner.bytes());

  const readsBeforeCrossProject = runner.reads();
  const crossProject = await requestJson(harness.url, artifactPath, {
    headers: { ...JSON_HEADERS, "X-AIAUTOTEST-PROJECT": "project-other" },
  });
  assert.deepEqual([crossProject.status, crossProject.body.code], [404, "RUN_NOT_FOUND"]);
  assert.equal(runner.reads(), readsBeforeCrossProject, "cross-project reads must stop before the artifact adapter");

  runner.setMode("tampered");
  const tampered = await requestJson(harness.url, artifactPath, { headers: JSON_HEADERS });
  assert.deepEqual([tampered.status, tampered.body.code], [409, "RUN_ARTIFACT_INTEGRITY_FAILED"]);

  runner.setMode("missing");
  const missing = await requestJson(harness.url, artifactPath, { headers: JSON_HEADERS });
  assert.deepEqual([missing.status, missing.body.code], [409, "RUN_ARTIFACT_INTEGRITY_FAILED"]);
});

test("public Run HTTP persists a real managed Playwright result and serves its sealed HTML after restart", { timeout: 30_000 }, async (t) => {
  const instanceRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-run-real-http-"));
  const sut = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end('<!doctype html><div role="status">sample</div>');
  });
  await new Promise((resolve, reject) => {
    sut.once("error", reject);
    sut.listen(0, "127.0.0.1", resolve);
  });
  const sutAddress = sut.address();
  const runner = createIntranetPlaywrightRunner({
    productRoot: REPOSITORY_ROOT,
    instanceRoot,
    async resolveTarget(input) {
      return {
        baseURL: `http://127.0.0.1:${sutAddress.port}`,
        environment: {},
        capabilityBindingDigest: input.capabilityBindingDigest,
      };
    },
  });
  const harness = await createHarness(t, { workspaceRoot: instanceRoot, playwrightRunner: runner });
  t.after(async () => {
    await new Promise((resolve) => sut.close(resolve));
    await rm(instanceRoot, { recursive: true, force: true });
  });
  const asset = await createApprovedAsset(harness, {
    suffix: "real-managed-run",
    records: [{ name: "primary", data: { label: "sample" } }],
  });
  const selections = [{ taskId: asset.task.id, scriptVersionId: asset.scriptVersion.id }];
  const preview = await previewRun(harness.url, selections);
  const generationCallsBeforeRun = harness.generation.calls();
  const created = await requestJson(harness.url, "/api/intranet/runs", runRequest({
    key: "real-managed-run-create-0001",
    previewDigest: preview.body.previewDigest,
    selections,
  }));

  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.runRecord.status, "passed", JSON.stringify(created.body.runRecord));
  assert.equal(created.body.runRecord.summary.passed, 1);
  assert.equal(created.body.runRecord.executions[0].nativeOutcome, "expected");
  assert.equal(created.body.runRecord.process.invocations[0].workers, 1);
  assert.equal(created.body.runRecord.process.invocations[0].shell, false);
  assert.equal(harness.generation.calls(), generationCallsBeforeRun, "formal Run execution must remain model/OpenCode-off");
  const htmlArtifact = created.body.runRecord.artifacts.find(({ kind }) => kind === "html-report");
  assert.ok(htmlArtifact, JSON.stringify(created.body.runRecord.artifacts));

  await harness.restart({ playwrightRunner: runner });
  const artifactResponse = await fetch(
    `${harness.url}/api/intranet/runs/${created.body.runIntent.id}/artifacts/${htmlArtifact.id}`,
    { headers: JSON_HEADERS },
  );
  assert.equal(artifactResponse.status, 200);
  assert.equal(artifactResponse.headers.get("x-content-sha256"), htmlArtifact.digest);
  assert.equal((await artifactResponse.text()).includes("playwrightReportBase64"), true);
});

test("real failing Run persists trace, screenshot, video and HTML data with exact restart-readable retention", { timeout: 30_000 }, async (t) => {
  const instanceRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-run-real-media-http-"));
  const sut = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end('<!doctype html><div role="status">different</div>');
  });
  await new Promise((resolve, reject) => {
    sut.once("error", reject);
    sut.listen(0, "127.0.0.1", resolve);
  });
  const sutAddress = sut.address();
  const runner = createIntranetPlaywrightRunner({
    productRoot: REPOSITORY_ROOT,
    instanceRoot,
    async resolveTarget(input) {
      return {
        baseURL: `http://127.0.0.1:${sutAddress.port}`,
        environment: {},
        capabilityBindingDigest: input.capabilityBindingDigest,
      };
    },
  });
  let reportSessionNow = Date.parse("2026-07-31T00:00:00.000Z");
  const harness = await createHarness(t, {
    workspaceRoot: instanceRoot,
    playwrightRunner: runner,
    httpOptions: {
      reportSessionNow: () => reportSessionNow,
      reportSessionTtlMs: 1_000,
      reportSessionLimit: 2,
    },
  });
  t.after(async () => {
    await new Promise((resolve) => sut.close(resolve));
    await rm(instanceRoot, { recursive: true, force: true });
  });
  const asset = await createApprovedAsset(harness, {
    suffix: "real-managed-media",
    records: [{ name: "primary", data: { label: "sample" } }],
  });
  const selections = [selectionFor(asset)];
  const preview = await previewRun(harness.url, selections);
  const created = await requestJson(harness.url, "/api/intranet/runs", runRequest({
    key: "real-managed-media-create-0001",
    previewDigest: preview.body.previewDigest,
    selections,
  }));

  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.runRecord.status, "failed", JSON.stringify(created.body.runRecord));
  assert.equal(created.body.runRecord.summary.passed, 0);
  assert.deepEqual(
    created.body.classification.entries.map(({ category, failureClass }) => [category, failureClass]),
    [["failed", "assertion"]],
  );
  const artifacts = created.body.runRecord.artifacts;
  const structuredIndex = artifacts.find(({ kind }) => kind === "html-report");
  assert.ok(structuredIndex, JSON.stringify(artifacts));
  assert.deepEqual(
    [structuredIndex.retention.class, Date.parse(structuredIndex.retention.eligibleAt) - Date.parse(structuredIndex.retention.createdAt)],
    ["structured-run-result", 180 * 24 * 60 * 60 * 1000],
  );
  const directMedia = artifacts.filter(({ kind, contentType }) => (
    kind === "test-attachment"
    && new Set(["application/zip", "image/png", "video/webm"]).has(contentType)
  ));
  assert.deepEqual(
    new Set(directMedia.map(({ contentType }) => contentType)),
    new Set(["application/zip", "image/png", "video/webm"]),
  );
  const reportData = artifacts.filter(({ kind }) => kind === "html-report-data");
  assert.ok(reportData.length >= directMedia.length, JSON.stringify(artifacts));
  for (const artifact of [...directMedia, ...reportData]) {
    assert.equal(artifact.retention.class, "raw-run-evidence");
    assert.equal(
      Date.parse(artifact.retention.eligibleAt) - Date.parse(artifact.retention.createdAt),
      30 * 24 * 60 * 60 * 1000,
    );
  }
  const reportDataDigests = new Set(reportData.map(({ digest }) => digest));
  for (const artifact of directMedia) {
    assert.ok(reportDataDigests.has(artifact.digest), `HTML report data omitted ${artifact.contentType}`);
  }

  const reportPrefix = structuredIndex.relativePath.slice(0, -"index.html".length);
  const dataResource = reportData.find(({ relativePath }) => relativePath.startsWith(`${reportPrefix}data/`));
  const traceResource = artifacts.find(({ relativePath }) => relativePath.startsWith(`${reportPrefix}trace/`));
  assert.ok(dataResource, JSON.stringify(artifacts));
  assert.ok(traceResource, JSON.stringify(artifacts));
  const reportSessionPath = `/api/intranet/runs/${created.body.runIntent.id}/report-sessions`;
  const reportSessionBody = {
    selectionOrder: structuredIndex.selectionOrder,
    expectedRunRecordDigest: created.body.runRecord.digest,
  };
  const unauthenticated = await requestJson(harness.url, reportSessionPath, {
    method: "POST",
    headers: withIdempotency({ "Content-Type": "application/json" }, "real-media-report-session-no-auth-0001"),
    body: JSON.stringify(reportSessionBody),
  });
  assert.deepEqual([unauthenticated.status, unauthenticated.body.code], [401, "ACTOR_REQUIRED"]);
  const crossProject = await requestJson(harness.url, reportSessionPath, {
    method: "POST",
    headers: withIdempotency({ ...JSON_HEADERS, "X-AIAUTOTEST-PROJECT": "other-project" }, "real-media-report-session-cross-project-0001"),
    body: JSON.stringify(reportSessionBody),
  });
  assert.deepEqual([crossProject.status, crossProject.body.code], [404, "RUN_NOT_FOUND"]);
  assert.equal(JSON.stringify(crossProject.body).includes(created.body.runIntent.id), false);
  const staleDigest = await requestJson(harness.url, reportSessionPath, {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, "real-media-report-session-stale-digest-0001"),
    body: JSON.stringify({ ...reportSessionBody, expectedRunRecordDigest: "0".repeat(64) }),
  });
  assert.deepEqual([staleDigest.status, staleDigest.body.code], [409, "RUN_REPORT_SESSION_DRIFT"]);
  const unknownSelection = await requestJson(harness.url, reportSessionPath, {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, "real-media-report-session-unknown-selection-0001"),
    body: JSON.stringify({ ...reportSessionBody, selectionOrder: structuredIndex.selectionOrder + 1 }),
  });
  assert.deepEqual([unknownSelection.status, unknownSelection.body.code], [409, "RUN_REPORT_SESSION_SELECTION_INVALID"]);
  const sessionRequest = {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, "real-media-report-session-0001"),
    body: JSON.stringify(reportSessionBody),
  };
  const session = await requestJson(
    harness.url,
    reportSessionPath,
    sessionRequest,
  );
  const replay = await requestJson(
    harness.url,
    reportSessionPath,
    sessionRequest,
  );
  assert.equal(session.status, 201, JSON.stringify(session.body));
  assert.deepEqual(replay, session);
  assert.deepEqual(
    {
      ok: session.body.ok,
      runId: session.body.runId,
      selectionOrder: session.body.selectionOrder,
      expiresAt: session.body.expiresAt,
    },
    {
      ok: true,
      runId: created.body.runIntent.id,
      selectionOrder: structuredIndex.selectionOrder,
      expiresAt: "2026-07-31T00:00:01.000Z",
    },
  );
  assert.match(session.body.reportUrl, /^\/api\/intranet\/report-sessions\/[A-Za-z0-9_-]{43}\/index\.html$/);

  await harness.restartWorkbench({ playwrightRunner: runner });
  const reportBase = session.body.reportUrl.slice(0, -"index.html".length);
  const reportIndex = await fetch(`${harness.url}${session.body.reportUrl}`);
  const reportDataResponse = await fetch(
    `${harness.url}${reportBase}${dataResource.relativePath.slice(reportPrefix.length)}`,
  );
  const reportTraceResponse = await fetch(
    `${harness.url}${reportBase}${traceResource.relativePath.slice(reportPrefix.length)}`,
  );
  assert.equal(reportIndex.status, 200);
  assert.equal(reportDataResponse.status, 200);
  assert.equal(reportTraceResponse.status, 200);
  assert.equal(rawDigest(Buffer.from(await reportIndex.arrayBuffer())), structuredIndex.digest);
  assert.equal(rawDigest(Buffer.from(await reportDataResponse.arrayBuffer())), dataResource.digest);
  assert.equal(rawDigest(Buffer.from(await reportTraceResponse.arrayBuffer())), traceResource.digest);
  assert.equal(reportIndex.headers.get("cache-control"), "no-store");
  assert.equal(reportIndex.headers.get("x-content-type-options"), "nosniff");
  assert.equal(reportIndex.headers.get("referrer-policy"), "no-referrer");
  assert.match(reportIndex.headers.get("content-security-policy") || "", /form-action 'none'/);
  assert.match(reportIndex.headers.get("content-security-policy") || "", /object-src 'none'/);
  assert.match(reportIndex.headers.get("content-security-policy") || "", /navigate-to 'self'/);

  const reportBrowser = await chromium.launch({ headless: true });
  try {
    const reportPage = await reportBrowser.newPage();
    await reportPage.goto(`${harness.url}${session.body.reportUrl}`);
    await reportPage.waitForFunction(
      (taskId) => document.body?.innerText?.includes(taskId),
      asset.task.id,
      { timeout: 10_000 },
    );
    assert.match(await reportPage.locator("body").innerText(), new RegExp(asset.task.id));
    const traceLink = reportPage.getByRole("link", { name: "View Trace", exact: true }).first();
    const traceLinkCount = await traceLink.count();
    assert.equal(
      traceLinkCount,
      1,
      "the rendered native Playwright report must expose its trace drilldown",
    );
    await traceLink.click();
    await reportPage.waitForURL(/\/trace\/index\.html(?:\?|$)/, { timeout: 10_000 });
    assert.match(reportPage.url(), /\/trace\/index\.html/);
  } finally {
    await reportBrowser.close();
  }

  const token = /^\/api\/intranet\/report-sessions\/([^/]+)\//.exec(session.body.reportUrl)?.[1];
  assert.ok(token);
  const tamperedToken = `${token[0] === "A" ? "B" : "A"}${token.slice(1)}`;
  for (const unsafePath of [
    `/api/intranet/report-sessions/${tamperedToken}/index.html`,
    `/api/intranet/report-sessions/${token}/unknown.json`,
    `/api/intranet/report-sessions/${token}/data/%2e%2e%2ftrace/index.html`,
    `/api/intranet/report-sessions/${token}/..%2f..%2fselection-002/html/index.html`,
  ]) {
    const rejected = await requestJson(harness.url, unsafePath);
    assert.deepEqual([rejected.status, rejected.body.code], [404, "RUN_REPORT_SESSION_RESOURCE_NOT_FOUND"]);
    assert.equal(JSON.stringify(rejected.body).includes(created.body.runIntent.id), false);
  }

  const conflictingReplay = await requestJson(
    harness.url,
    reportSessionPath,
    {
      ...sessionRequest,
      body: JSON.stringify({
        selectionOrder: structuredIndex.selectionOrder + 1,
        expectedRunRecordDigest: created.body.runRecord.digest,
      }),
    },
  );
  assert.deepEqual([conflictingReplay.status, conflictingReplay.body.code], [409, "IDEMPOTENCY_KEY_REUSED"]);

  reportSessionNow += 1_001;
  const expired = await requestJson(harness.url, session.body.reportUrl);
  assert.deepEqual([expired.status, expired.body.code], [404, "RUN_REPORT_SESSION_RESOURCE_NOT_FOUND"]);

  const replacement = await requestJson(
    harness.url,
    reportSessionPath,
    sessionRequest,
  );
  assert.equal(replacement.status, 201, JSON.stringify(replacement.body));
  assert.notEqual(replacement.body.reportUrl, session.body.reportUrl);
  await harness.restartHttp();
  const lostWithHttpServer = await requestJson(harness.url, replacement.body.reportUrl);
  assert.deepEqual([lostWithHttpServer.status, lostWithHttpServer.body.code], [404, "RUN_REPORT_SESSION_RESOURCE_NOT_FOUND"]);

  const boundedSessions = [];
  for (let index = 0; index < 3; index += 1) {
    const boundedSession = await requestJson(harness.url, reportSessionPath, {
      ...sessionRequest,
      headers: withIdempotency(JSON_HEADERS, `real-media-report-session-bounded-000${index + 1}`),
    });
    assert.equal(boundedSession.status, 201, JSON.stringify(boundedSession.body));
    boundedSessions.push(boundedSession.body);
  }
  const evictedByCapacity = await requestJson(harness.url, boundedSessions[0].reportUrl);
  assert.deepEqual([evictedByCapacity.status, evictedByCapacity.body.code], [404, "RUN_REPORT_SESSION_RESOURCE_NOT_FOUND"]);
  for (const activeSession of boundedSessions.slice(1)) {
    const activeIndex = await fetch(`${harness.url}${activeSession.reportUrl}`);
    assert.equal(activeIndex.status, 200);
    assert.equal(rawDigest(Buffer.from(await activeIndex.arrayBuffer())), structuredIndex.digest);
  }

  await harness.restart({ playwrightRunner: runner });
  for (const artifact of directMedia) {
    const response = await fetch(
      `${harness.url}/api/intranet/runs/${created.body.runIntent.id}/artifacts/${artifact.id}`,
      { headers: JSON_HEADERS },
    );
    assert.equal(response.status, 200);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.length > 0);
    assert.equal(rawDigest(bytes), artifact.digest);
    assert.equal(response.headers.get("x-content-sha256"), artifact.digest);
  }
});

test("Run eligibility rejects each stale or unreviewed public asset state with a stable code", async (t) => {
  await t.test("unapproved ScriptVersion", async (t) => {
    const runner = createRecordingRunner();
    const harness = await createHarness(t, { playwrightRunner: runner.adapter });
    const asset = await createApprovedAsset(harness, {
      suffix: "eligibility-unapproved",
      approve: false,
    });

    await assertRunPreviewBlocked({
      harness,
      runner,
      asset,
      expectedCode: "RUN_SCRIPT_UNAPPROVED",
    });
  });

  await t.test("approved but non-current ScriptVersion", async (t) => {
    const runner = createRecordingRunner();
    const harness = await createHarness(t, { playwrightRunner: runner.adapter });
    const asset = await createApprovedAsset(harness, { suffix: "eligibility-noncurrent-v1" });
    const replacement = await generateCandidate(harness, {
      task: asset.task,
      suffix: "eligibility-noncurrent-v2",
    });
    await approveCandidate(harness, {
      task: asset.task,
      scriptVersion: replacement,
      suffix: "eligibility-noncurrent-v2",
      expectedCurrentPointerVersion: asset.currentApproved.pointerVersion,
    });

    await assertRunPreviewBlocked({
      harness,
      runner,
      asset,
      expectedCode: "RUN_SCRIPT_NOT_CURRENT",
    });
  });

  await t.test("archived current ScriptVersion", async (t) => {
    const runner = createRecordingRunner();
    const harness = await createHarness(t, { playwrightRunner: runner.adapter });
    const asset = await createApprovedAsset(harness, { suffix: "eligibility-script-archive" });
    const replacement = await generateCandidate(harness, {
      task: asset.task,
      suffix: "eligibility-script-archive-replacement",
    });
    await approveCandidate(harness, {
      task: asset.task,
      scriptVersion: replacement,
      suffix: "eligibility-script-archive-replacement",
      expectedCurrentPointerVersion: asset.currentApproved.pointerVersion,
    });
    const archived = await requestJson(
      harness.url,
      `/api/intranet/tasks/${asset.task.id}/script-versions/${asset.scriptVersion.id}/archive`,
      {
        method: "POST",
        headers: withIdempotency(JSON_HEADERS, "eligibility-script-archive-command"),
        body: JSON.stringify({ expectedLifecycleVersion: 0, reason: "verify the execution archive barrier" }),
      },
    );
    assert.equal(archived.status, 200, JSON.stringify(archived.body));

    await assertRunPreviewBlocked({
      harness,
      runner,
      asset,
      expectedCode: "RUN_SCRIPT_ARCHIVED",
    });
  });

  await t.test("task version and digest drift", async (t) => {
    const runner = createRecordingRunner();
    const harness = await createHarness(t, { playwrightRunner: runner.adapter });
    const asset = await createApprovedAsset(harness, { suffix: "eligibility-task-drift" });
    const archived = await requestJson(harness.url, `/api/intranet/tasks/${asset.task.id}/archive`, {
      method: "POST",
      headers: withIdempotency(JSON_HEADERS, "eligibility-task-drift-archive"),
      body: JSON.stringify({ expectedVersion: asset.task.version, reason: "advance the task version" }),
    });
    assert.equal(archived.status, 200, JSON.stringify(archived.body));
    const restored = await requestJson(harness.url, `/api/intranet/tasks/${asset.task.id}/restore`, {
      method: "POST",
      headers: withIdempotency(JSON_HEADERS, "eligibility-task-drift-restore"),
      body: JSON.stringify({ expectedVersion: archived.body.task.version }),
    });
    assert.equal(restored.status, 200, JSON.stringify(restored.body));

    await assertRunPreviewBlocked({
      harness,
      runner,
      asset,
      expectedCode: "RUN_TASK_DRIFT",
    });
  });

  await t.test("dataset version, digest, and record-content drift", async (t) => {
    const runner = createRecordingRunner();
    const harness = await createHarness(t, { playwrightRunner: runner.adapter });
    const asset = await createApprovedAsset(harness, { suffix: "eligibility-dataset-drift" });
    const updated = await requestJson(harness.url, "/api/intranet/datasets", {
      method: "POST",
      headers: withIdempotency(JSON_HEADERS, "eligibility-dataset-drift-update"),
      body: JSON.stringify({
        datasetId: asset.dataset.id,
        expectedVersion: asset.dataset.version,
        name: asset.dataset.name,
        jsonText: JSON.stringify({
          records: [{ name: "primary", data: { label: "changed-public-record" } }],
        }),
      }),
    });
    assert.equal(updated.status, 201, JSON.stringify(updated.body));

    await assertRunPreviewBlocked({
      harness,
      runner,
      asset,
      expectedCode: "RUN_DATASET_DRIFT",
    });
  });

  await t.test("reviewed ExecutionProfile version or digest drift", async (t) => {
    const runner = createRecordingRunner();
    const harness = await createHarness(t, { playwrightRunner: runner.adapter });
    const asset = await createApprovedAsset(harness, { suffix: "eligibility-profile-drift" });
    await harness.restart({
      generationProfiles: [fixtureProfile(PROJECT_ID, { digest: "b".repeat(64) })],
    });

    await assertRunPreviewBlocked({
      harness,
      runner,
      asset,
      expectedCode: "RUN_EXECUTION_PROFILE_DRIFT",
    });
  });

  await t.test("confirmation uses the exact preview and record-snapshot digest", async (t) => {
    const runner = createRecordingRunner();
    const harness = await createHarness(t, { playwrightRunner: runner.adapter });
    const asset = await createApprovedAsset(harness, {
      suffix: "eligibility-preview-drift",
      records: [
        { name: "one", data: { label: "one" } },
        { name: "two", data: { label: "two" } },
      ],
    });
    const selections = [selectionFor(asset)];
    const preview = await previewRun(harness.url, selections);
    assert.deepEqual(
      preview.body.selections[0].recordSnapshots.map(({ digest }) => digest),
      asset.dataset.records.map(canonicalDigest),
    );
    const wrongDigest = preview.body.previewDigest === "f".repeat(64)
      ? "e".repeat(64)
      : "f".repeat(64);
    const rejected = await requestJson(harness.url, "/api/intranet/runs", runRequest({
      key: "eligibility-preview-drift-run",
      previewDigest: wrongDigest,
      selections,
    }));

    assert.deepEqual(
      [rejected.status, rejected.body.code],
      [409, "RUN_PREVIEW_DRIFT"],
      JSON.stringify(rejected.body),
    );
    assert.equal(rejected.body.details.expectedPreviewDigest, wrongDigest);
    assert.equal(rejected.body.details.currentPreviewDigest, preview.body.previewDigest);
    assert.equal(runner.calls(), 0);
  });
});

test("POST Run cancel aborts exactly one in-flight runner and persists an interrupted result", async (t) => {
  let startedResolve;
  let releaseResolve;
  let abortCount = 0;
  const started = new Promise((resolve) => {
    startedResolve = resolve;
  });
  const release = new Promise((resolve) => {
    releaseResolve = resolve;
  });
  const runner = createRecordingRunner({
    async execute(request) {
      startedResolve(request.runIntent.id);
      if (request.signal?.aborted) abortCount += 1;
      else request.signal?.addEventListener("abort", () => {
        abortCount += 1;
        releaseResolve();
      }, { once: true });
      await release;
      return request.signal?.aborted
        ? interruptedRunnerResult(request)
        : passedRunnerResult(request);
    },
  });
  const harness = await createHarness(t, { playwrightRunner: runner.adapter });
  const asset = await createApprovedAsset(harness, { suffix: "cancel-running-run" });
  const selections = [selectionFor(asset)];
  const preview = await previewRun(harness.url, selections);
  const createPromise = requestJson(harness.url, "/api/intranet/runs", runRequest({
    key: "cancel-running-create-0001",
    previewDigest: preview.body.previewDigest,
    selections,
  }));

  const runId = await within(started, 2_000, "the injected Playwright runner did not start");
  const whileRunning = await requestJson(harness.url, "/api/intranet/runs", { headers: JSON_HEADERS });
  const cancelRequest = {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, "cancel-running-command-0001"),
    body: JSON.stringify({}),
  };
  const cancelled = await within(
    requestJson(harness.url, `/api/intranet/runs/${runId}/cancel`, cancelRequest),
    2_000,
    "Run cancellation did not abort and join the in-flight runner",
  );
  const created = await within(createPromise, 2_000, "Run creation did not publish the cancelled terminal result");
  const cancelReplay = await requestJson(
    harness.url,
    `/api/intranet/runs/${runId}/cancel`,
    cancelRequest,
  );
  const detail = await requestJson(harness.url, `/api/intranet/runs/${runId}`, { headers: JSON_HEADERS });

  assert.equal(whileRunning.status, 200, JSON.stringify(whileRunning.body));
  assert.deepEqual(
    whileRunning.body.runs.map(({ runIntent, runRecord }) => [runIntent.id, runRecord.status]),
    [[runId, "running"]],
  );
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
  assert.equal(cancelled.body.cancelRequested, true);
  assert.equal(cancelled.body.runRecord.status, "interrupted");
  assert.equal(cancelled.body.runRecord.summary.passed, 0);
  assert.equal(cancelled.body.runRecord.summary.interrupted, 1);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.runIntent.id, runId);
  assert.equal(created.body.runRecord.status, "interrupted");
  assert.deepEqual(cancelReplay, cancelled);
  assert.equal(detail.body.runRecord.status, "interrupted");
  assert.equal(abortCount, 1);
  assert.equal(runner.calls(), 1);
});

test("disconnecting the public Run client kills the real managed Playwright tree and persists an honest interruption", { timeout: 30_000 }, async (t) => {
  const instanceRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-run-disconnect-http-"));
  let requestStartedResolve;
  const requestStarted = new Promise((resolve) => {
    requestStartedResolve = resolve;
  });
  const sut = createServer((_request, _response) => {
    requestStartedResolve();
    // Deliberately keep the neutral response open. Only termination of the real
    // managed browser/process tree closes this connection.
  });
  await new Promise((resolve, reject) => {
    sut.once("error", reject);
    sut.listen(0, "127.0.0.1", resolve);
  });
  const sutAddress = sut.address();
  const runner = createIntranetPlaywrightRunner({
    productRoot: REPOSITORY_ROOT,
    instanceRoot,
    async resolveTarget(input) {
      return {
        baseURL: `http://127.0.0.1:${sutAddress.port}`,
        environment: {},
        capabilityBindingDigest: input.capabilityBindingDigest,
      };
    },
  });
  const harness = await createHarness(t, { workspaceRoot: instanceRoot, playwrightRunner: runner });
  t.after(async () => {
    sut.closeAllConnections?.();
    await new Promise((resolve) => sut.close(resolve));
    await rm(instanceRoot, { recursive: true, force: true });
  });
  const asset = await createApprovedAsset(harness, { suffix: "client-disconnect" });
  const selections = [{ taskId: asset.task.id, scriptVersionId: asset.scriptVersion.id }];
  const preview = await previewRun(harness.url, selections);
  const controller = new AbortController();
  const clientRequest = fetch(`${harness.url}/api/intranet/runs`, {
    method: "POST",
    signal: controller.signal,
    headers: withIdempotency(JSON_HEADERS, "client-disconnect-run-0001"),
    body: JSON.stringify({ confirm: true, previewDigest: preview.body.previewDigest, selections }),
  }).then(
    (response) => ({ response }),
    (error) => ({ error }),
  );

  await within(requestStarted, 10_000, "the real managed browser did not reach the neutral SUT before client disconnect");
  const whileRunning = await requestJson(harness.url, "/api/intranet/runs", { headers: JSON_HEADERS });
  const active = whileRunning.body.runs.find(({ runRecord }) => runRecord.status === "running");
  assert.ok(active, JSON.stringify(whileRunning.body));
  const runId = active.runIntent.id;
  controller.abort();
  const clientOutcome = await within(clientRequest, 2_000, "the disconnected client request did not settle");
  assert.equal(clientOutcome.error?.name, "AbortError");

  const detail = await within(waitForRunDetail(harness.url, runId, "interrupted"), 10_000, "the interrupted Run was not persisted");
  await within(waitForNoServerConnections(sut), 10_000, "the managed browser connection survived client disconnect");
  assert.equal(detail.runRecord.status, "interrupted");
  assert.equal(detail.runRecord.barrier?.code, "RUN_CLIENT_DISCONNECTED");
  assert.equal(detail.runRecord.summary.passed, 0);
  assert.equal(detail.runRecord.summary.interrupted, 1);
  assert.deepEqual(detail.classification.entries.map(({ category, reasonCode }) => [category, reasonCode]), [
    ["interrupted", "RUN_CLIENT_DISCONNECTED"],
  ]);
  assert.equal(detail.runRecord.artifacts.length, 0, "an aborted managed process cannot publish partial artifacts");

  await harness.restart({ playwrightRunner: runner });
  const afterRestart = await requestJson(harness.url, `/api/intranet/runs/${runId}`, { headers: JSON_HEADERS });
  assert.equal(afterRestart.status, 200, JSON.stringify(afterRestart.body));
  assert.deepEqual(afterRestart.body.runRecord, detail.runRecord);
  assert.deepEqual(afterRestart.body.classification, detail.classification);
});

async function createHarness(t, {
  workspaceRoot,
  playwrightRunner = createRecordingRunner().adapter,
  runAuthorization,
  generationProfiles,
  scriptDevelopment,
  httpOptions = {},
} = {}) {
  const ownedWorkspace = !workspaceRoot;
  const root = workspaceRoot ?? await mkdtemp(path.join(os.tmpdir(), "intranet-run-http-"));
  const clock = createClock();
  const generation = scriptDevelopment ?? createGenerationBoundary();
  const defaultProfile = fixtureProfile(PROJECT_ID);
  let options = {
    playwrightRunner,
    ...(runAuthorization ? { runAuthorization } : {}),
    scriptDevelopment: generation.adapter ?? generation,
    generationProfiles: generationProfiles ?? [defaultProfile],
  };
  let activeHttpOptions = { ...httpOptions };
  let activeWorkbench;
  const workbenchProxy = new Proxy({}, {
    get(_target, property) {
      const value = activeWorkbench?.[property];
      return typeof value === "function" ? value.bind(activeWorkbench) : value;
    },
  });
  let http;
  let server;
  let baseUrl;

  const replaceWorkbench = () => {
    activeWorkbench = createIntranetWorkbench({
      workspaceRoot: root,
      now: clock,
      ...options,
    });
  };
  const listen = async () => {
    server = createServer(async (request, response) => {
      const url = new URL(request.url || "/", "http://127.0.0.1");
      if (!(await http.handle(request, response, url))) response.writeHead(404).end();
    });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;
  };
  const start = async ({ newWorkbench = true, newHttp = true } = {}) => {
    if (newWorkbench) replaceWorkbench();
    if (newHttp) {
      http = createIntranetWorkbenchHttp({ workbench: workbenchProxy, ...activeHttpOptions });
    }
    await listen();
  };
  const close = async () => {
    if (!server) return;
    const closing = server;
    server = undefined;
    await new Promise((resolve) => closing.close(resolve));
  };
  await start();

  const harness = {
    get url() {
      return baseUrl;
    },
    get profile() {
      return structuredClone(options.generationProfiles[0]);
    },
    workspaceRoot: root,
    generation,
    async restart(overrides = {}) {
      await close();
      const { httpOptions: nextHttpOptions, ...workbenchOverrides } = overrides;
      options = { ...options, ...workbenchOverrides };
      if (nextHttpOptions) activeHttpOptions = { ...activeHttpOptions, ...nextHttpOptions };
      await start();
    },
    async restartWorkbench(overrides = {}) {
      options = { ...options, ...overrides };
      replaceWorkbench();
    },
    async restartHttp(overrides = {}) {
      await close();
      activeHttpOptions = { ...activeHttpOptions, ...overrides };
      await start({ newWorkbench: false, newHttp: true });
    },
  };
  t.after(async () => {
    await close();
    if (ownedWorkspace) await rm(root, { recursive: true, force: true });
  });
  return harness;
}

async function createApprovedAsset(harness, {
  suffix,
  title = "Neutral task",
  records = [{ name: "primary", data: { label: "sample" } }],
  approve = true,
  expectedCurrentPointerVersion = 0,
} = {}) {
  const taskResponse = await requestJson(harness.url, "/api/intranet/tasks", {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, `${suffix}-task-create`),
    body: JSON.stringify({ title, scenario: `Verify the independent behavior for ${suffix}.` }),
  });
  assert.equal(taskResponse.status, 201, JSON.stringify(taskResponse.body));
  const datasetResponse = await requestJson(harness.url, "/api/intranet/datasets", {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, `${suffix}-dataset-create`),
    body: JSON.stringify({ name: `${suffix}-records`, jsonText: JSON.stringify({ records }) }),
  });
  assert.equal(datasetResponse.status, 201, JSON.stringify(datasetResponse.body));
  const boundResponse = await requestJson(
    harness.url,
    `/api/intranet/tasks/${taskResponse.body.task.id}/bind-dataset`,
    {
      method: "POST",
      headers: withIdempotency(JSON_HEADERS, `${suffix}-dataset-bind`),
      body: JSON.stringify({
        expectedTaskVersion: taskResponse.body.task.version,
        datasetId: datasetResponse.body.dataset.id,
        datasetVersion: datasetResponse.body.dataset.version,
        datasetDigest: datasetResponse.body.dataset.digest,
      }),
    },
  );
  assert.equal(boundResponse.status, 200, JSON.stringify(boundResponse.body));
  const generated = await generateCandidate(harness, {
    task: boundResponse.body.task,
    suffix,
  });
  if (!approve) {
    return {
      task: boundResponse.body.task,
      dataset: datasetResponse.body.dataset,
      scriptVersion: generated,
      currentApproved: null,
    };
  }
  const approved = await approveCandidate(harness, {
    task: boundResponse.body.task,
    scriptVersion: generated,
    suffix,
    expectedCurrentPointerVersion,
  });
  return {
    task: boundResponse.body.task,
    dataset: datasetResponse.body.dataset,
    scriptVersion: generated,
    currentApproved: approved.currentApproved,
  };
}

async function generateCandidate(harness, { task, suffix }) {
  const generated = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/generate`,
    {
      method: "POST",
      headers: withIdempotency(JSON_HEADERS, `${suffix}-script-generate`),
      body: JSON.stringify({
        expectedTaskVersion: task.version,
        expectedTaskDigest: task.digest,
        profileRef: profileRef(harness.profile),
      }),
    },
  );
  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  return generated.body.scriptVersion;
}

async function approveCandidate(harness, {
  task,
  scriptVersion,
  suffix,
  expectedCurrentPointerVersion = 0,
}) {
  const approved = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${scriptVersion.id}/approve`,
    {
      method: "POST",
      headers: withIdempotency(JSON_HEADERS, `${suffix}-script-approve`),
      body: JSON.stringify({
        expectedScriptVersion: scriptVersion.version,
        expectedScriptDigest: scriptVersion.digest,
        expectedCurrentPointerVersion,
        confirm: true,
      }),
    },
  );
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  return approved.body;
}

function createGenerationBoundary() {
  let generationCalls = 0;
  const combination = Object.freeze({
    openCodeVersion: "offline-fixture",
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
  const adapter = {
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
      generationCalls += 1;
      return generationOutput({
        taskId: frozenInput.task.id,
        datasetId: frozenInput.dataset.ref.datasetId,
      });
    },
    async validate({ output }) {
      return structuredClone(output);
    },
  };
  return { adapter, calls: () => generationCalls };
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
    '    await page.goto("/");',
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

function createRecordingRunner({ execute } = {}) {
  let callCount = 0;
  let identityCount = 0;
  const capturedRequests = [];
  const identity = {
    policyVersion: "intranet-playwright-runner.v1",
    runner: { pathDigest: "1".repeat(64), version: "1.0.0-fixture" },
    node: { pathDigest: "2".repeat(64), version: process.versions.node },
    playwright: { pathDigest: "3".repeat(64), version: "1.61.0" },
  };
  return {
    adapter: {
      async identity() {
        identityCount += 1;
        return structuredClone(identity);
      },
      async execute(request) {
        callCount += 1;
        capturedRequests.push(structuredClone({
          runIntent: request.runIntent,
          selections: request.selections,
        }));
        return execute ? execute(request) : passedRunnerResult(request);
      },
      async readArtifact() {
        const error = new Error("The fixture Run has no artifacts.");
        error.status = 404;
        error.code = "RUN_ARTIFACT_NOT_FOUND";
        throw error;
      },
    },
    calls: () => callCount,
    identityCalls: () => identityCount,
    requests: () => structuredClone(capturedRequests),
  };
}

function createArtifactRunner() {
  const underlying = createRecordingRunner();
  const content = Buffer.from("<!doctype html><title>neutral Run result</title>", "utf8");
  let mode = "valid";
  let readCount = 0;
  return {
    adapter: {
      ...underlying.adapter,
      async execute(request) {
        const result = passedRunnerResult(request);
        const retention = fixtureRetention("html-report", result.completedAt);
        return {
          ...result,
          artifacts: [{
            id: `ART-${canonicalDigest({
              runId: request.runIntent.id,
              selectionOrder: 0,
              kind: "html-report",
              relativePath: "artifacts/selection-001/html/index.html",
              retention,
            }).slice(0, 24)}`,
            kind: "html-report",
            contentType: "text/html; charset=utf-8",
            bytes: content.length,
            relativePath: "artifacts/selection-001/html/index.html",
            digest: rawDigest(content),
            producer: "playwright",
            producerVersion: "1.61.0",
            retention,
            runId: request.runIntent.id,
            selectionOrder: 0,
          }],
        };
      },
      async readArtifact({ artifact }) {
        readCount += 1;
        if (mode === "missing") throw new Error("sealed bytes are missing");
        const bytes = mode === "tampered" ? Buffer.concat([content, Buffer.from("tamper")]) : Buffer.from(content);
        return { bytes, digest: artifact.digest, contentType: artifact.contentType };
      },
    },
    bytes: () => Buffer.from(content),
    reads: () => readCount,
    setMode(value) {
      mode = value;
    },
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
    recordRef: {
      name: snapshot.name,
      ordinal: snapshot.ordinal,
      digest: snapshot.digest,
    },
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

function fixtureRetention(kind, createdAt) {
  const days = new Set(["html-report-data", "test-attachment", "process-log"]).has(kind) ? 30 : 180;
  return {
    policyId: "NFR-014",
    policyVersion: 1,
    class: days === 30 ? "raw-run-evidence" : "structured-run-result",
    createdAt,
    eligibleAt: new Date(Date.parse(createdAt) + (days * 24 * 60 * 60 * 1000)).toISOString(),
  };
}

function interruptedRunnerResult(request) {
  const passed = passedRunnerResult(request);
  return {
    ...passed,
    status: "interrupted",
    executions: passed.executions.map((execution) => ({
      ...execution,
      actualStatus: "interrupted",
      nativeOutcome: null,
      outcome: "interrupted",
      attempts: [],
      durationMs: 0,
    })),
    summary: {
      total: passed.executions.length,
      passed: 0,
      failed: 0,
      timedOut: 0,
      interrupted: passed.executions.length,
      skipped: 0,
      blocked: 0,
      quarantined: 0,
    },
    process: { exitCode: null, signal: "SIGTERM" },
  };
}

function recordSnapshots(records, ordinals) {
  return ordinals.map((ordinal) => ({
    name: records[ordinal].name,
    ordinal,
    digest: canonicalDigest(records[ordinal]),
    record: structuredClone(records[ordinal]),
  }));
}

function fixtureProfile(projectId, overrides = {}) {
  return {
    id: "PROFILE-000001",
    projectId,
    version: 1,
    digest: "a".repeat(64),
    reviewStatus: "approved",
    targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
    secretRefs: [],
    ...overrides,
  };
}

function profileRef(profile) {
  return { id: profile.id, version: profile.version, digest: profile.digest };
}

function withIdempotency(headers, key) {
  return { ...headers, "Idempotency-Key": key };
}

async function previewRun(baseUrl, selections, headers = JSON_HEADERS) {
  const response = await requestJson(baseUrl, "/api/intranet/runs/preview", {
    method: "POST",
    headers,
    body: JSON.stringify({ selections }),
  });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response;
}

async function waitForRunDetail(baseUrl, runId, status) {
  while (true) {
    const response = await requestJson(baseUrl, `/api/intranet/runs/${runId}`, { headers: JSON_HEADERS });
    if (response.status === 200 && response.body.runRecord?.status === status) return response.body;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function assertRunPreviewBlocked({ harness, runner, asset, expectedCode }) {
  const before = runner.calls();
  const response = await requestJson(harness.url, "/api/intranet/runs/preview", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ selections: [selectionFor(asset)] }),
  });
  assert.deepEqual(
    [response.status, response.body.code],
    [409, expectedCode],
    JSON.stringify(response.body),
  );
  assert.equal(runner.calls(), before, `${expectedCode} must not start Playwright`);
}

function selectionFor(asset) {
  return { taskId: asset.task.id, scriptVersionId: asset.scriptVersion.id };
}

function runRequest({ key, previewDigest, selections }) {
  return {
    method: "POST",
    headers: withIdempotency(JSON_HEADERS, key),
    body: JSON.stringify({ confirm: true, previewDigest, selections }),
  };
}

async function requestJson(baseUrl, pathname, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, options);
  return { status: response.status, body: await response.json() };
}

function canonicalDigest(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function rawDigest(value) {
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

async function waitForNoServerConnections(server) {
  while (true) {
    const count = await new Promise((resolve, reject) => {
      server.getConnections((error, value) => error ? reject(error) : resolve(value));
    });
    if (count === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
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
