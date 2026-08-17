import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

import { createIntranetWorkbench } from "../scripts/lib/intranet-workbench.mjs";

test("a pasted scenario becomes one draft AutomationTask with one hidden compatibility chain", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));

  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    now: () => "2026-07-28T13:10:00.000Z",
  });

  const created = await workbench.createTask({
    context: {
      projectId: "project-alpha",
      actorId: "local-operator",
      idempotencyKey: "create-checkout-scenario",
    },
    title: "Guest checkout",
    scenario: "A guest submits a valid order and sees its confirmation number.",
  });

  assert.equal(created.task.title, "Guest checkout");
  assert.equal(created.task.status, "draft");
  assert.equal(created.task.projectId, "project-alpha");
  assert.deepEqual(Object.keys(created.task.compatibilityRefs).sort(), ["caseId", "requirementId", "testPointId"]);
  assert.deepEqual(created.task.stages, {
    task: "ready",
    data: "blocked",
    generation: "blocked",
    approval: "blocked",
    execution: "unavailable",
    results: "unavailable",
  });
  assert.match(created.blockers.join("\n"), /JSON data set/i);
  assert.doesNotMatch(created.blockers.join("\n"), /INTRA[-— ]?[23]/iu);

  const visible = await workbench.getTask({
    context: { projectId: "project-alpha", actorId: "local-operator" },
    taskId: created.task.id,
  });
  assert.deepEqual(visible.task, created.task);
});

test("a schema-less JSON data set keeps record enablement, types, secret references, and a stable digest", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));

  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    env: { WORKBENCH_TOKEN: "available-but-never-persisted" },
    now: () => "2026-07-28T13:15:00.000Z",
  });
  const context = {
    projectId: "project-alpha",
    actorId: "local-operator",
    idempotencyKey: "create-checkout-data",
  };
  const jsonText = JSON.stringify({
    records: [
      {
        name: "primary",
        data: {
          customer: { tier: "guest" },
          quantity: 2,
          notify: true,
          token: "${env:WORKBENCH_TOKEN}",
        },
      },
      {
        name: "parked-variant",
        enabled: false,
        data: { customer: { tier: "member" }, quantity: 1, notify: false },
      },
    ],
  });

  const saved = await workbench.saveDataset({ context, name: "checkout-inputs", jsonText });

  assert.equal(saved.dataset.projectId, "project-alpha");
  assert.equal(saved.dataset.version, 1);
  assert.match(saved.dataset.digest, /^[a-f0-9]{64}$/);
  assert.equal(saved.dataset.records.length, 2);
  assert.equal(saved.dataset.records[1].enabled, false);
  assert.equal(saved.dataset.preflight.ready, true);
  assert.deepEqual(saved.dataset.preflight.recordCounts, { enabled: 1, disabled: 1 });
  assert.deepEqual(saved.dataset.preflight.fieldTypes, {
    "customer.tier": "string",
    notify: "boolean",
    quantity: "number",
    token: "secret-ref",
  });
  assert.deepEqual(saved.dataset.preflight.secretRefs, [
    { key: "WORKBENCH_TOKEN", status: "provided" },
  ]);
  assert.equal(JSON.stringify(saved).includes("available-but-never-persisted"), false);

  const repeated = await workbench.saveDataset({ context, name: "checkout-inputs", jsonText });
  assert.deepEqual(repeated.dataset, saved.dataset);
});

test("invalid JSON and a data set with no enabled records fail without leaving a data set", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const workbench = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const baseContext = { projectId: "project-alpha", actorId: "local-operator" };

  await assert.rejects(
    workbench.saveDataset({
      context: { ...baseContext, idempotencyKey: "invalid-json-input" },
      name: "invalid-json",
      jsonText: "{not-json",
    }),
    (error) => error.status === 400 && error.code === "DATASET_JSON_INVALID",
  );
  await assert.rejects(
    workbench.saveDataset({
      context: { ...baseContext, idempotencyKey: "all-records-disabled" },
      name: "disabled-only",
      jsonText: JSON.stringify({ records: [{ name: "off", enabled: false, data: { value: 1 } }] }),
    }),
    (error) => error.status === 400 && error.code === "DATASET_NO_ENABLED_RECORDS",
  );

  const listed = await workbench.listDatasets({ context: baseContext });
  assert.deepEqual(listed.datasets, []);
});

test("binding an exact JSON version makes data ready while generation stays blocked without its adapter and profile", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const workbench = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const base = { projectId: "project-alpha", actorId: "local-operator" };

  const { task } = await workbench.createTask({
    context: { ...base, idempotencyKey: "create-payment-task" },
    title: "Record a payment",
    scenario: "Submit one valid payment and show its immutable receipt reference.",
  });
  const { dataset } = await workbench.saveDataset({
    context: { ...base, idempotencyKey: "create-payment-data" },
    name: "payment-inputs",
    jsonText: JSON.stringify({ records: [{ name: "default", data: { amount: 12.5, currency: "USD" } }] }),
  });

  const bound = await workbench.bindDataset({
    context: { ...base, idempotencyKey: "bind-payment-data" },
    taskId: task.id,
    expectedTaskVersion: 1,
    datasetId: dataset.id,
    datasetVersion: dataset.version,
    datasetDigest: dataset.digest,
  });

  assert.equal(bound.task.version, 2);
  assert.deepEqual(bound.task.datasetRef, {
    datasetId: dataset.id,
    version: dataset.version,
    digest: dataset.digest,
  });
  assert.equal(bound.task.stages.data, "ready");
  assert.equal(bound.task.stages.generation, "preflight-required");

  const preflight = await workbench.preflightTask({ context: base, taskId: task.id });
  assert.equal(preflight.dataReady, true);
  assert.equal(preflight.generationReady, false);
  assert.deepEqual(preflight.blockers.map(({ code }) => code), [
    "EXECUTION_PROFILE_NOT_READY",
    "GENERATION_ADAPTER_NOT_CONFIGURED",
  ]);
});

test("preflight exposes provided, missing, and invalid values without resolving a secret", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    env: {},
  });
  const context = {
    projectId: "project-alpha",
    actorId: "local-operator",
    idempotencyKey: "create-blocked-data",
  };

  const { dataset } = await workbench.saveDataset({
    context,
    name: "blocked-inputs",
    jsonText: JSON.stringify({
      records: [
        { name: "one", data: { label: "first", quantity: 1, token: "${env:MISSING_TOKEN}" } },
        { name: "two", data: { label: "second", quantity: "two" } },
      ],
    }),
  });

  assert.equal(dataset.preflight.ready, false);
  assert.deepEqual(dataset.preflight.records, [
    {
      name: "one",
      fields: {
        label: { status: "provided", type: "string" },
        quantity: { status: "invalid", type: "number" },
        token: { status: "missing", type: "secret-ref", secretKey: "MISSING_TOKEN" },
      },
    },
    {
      name: "two",
      fields: {
        label: { status: "provided", type: "string" },
        quantity: { status: "invalid", type: "string" },
        token: { status: "missing" },
      },
    },
  ]);
  assert.equal(JSON.stringify(dataset).includes("MISSING_TOKEN"), true);
  assert.equal(JSON.stringify(dataset).includes("undefined"), false);
});

test("a versioned data edit makes an old task binding drift and stale writers conflict", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  let tick = 0;
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    now: () => `2026-07-28T13:${20 + tick++}:00.000Z`,
  });
  const base = { projectId: "project-alpha", actorId: "local-operator" };
  const { task } = await workbench.createTask({
    context: { ...base, idempotencyKey: "create-drift-task" },
    title: "Create a receipt",
    scenario: "Create a receipt from one amount and display its reference.",
  });
  const original = await workbench.saveDataset({
    context: { ...base, idempotencyKey: "create-drift-data" },
    name: "receipt-inputs",
    jsonText: JSON.stringify({ records: [{ name: "one", data: { amount: 10 } }] }),
  });
  await workbench.bindDataset({
    context: { ...base, idempotencyKey: "bind-drift-data" },
    taskId: task.id,
    expectedTaskVersion: 1,
    datasetId: original.dataset.id,
    datasetVersion: 1,
    datasetDigest: original.dataset.digest,
  });

  const edited = await workbench.saveDataset({
    context: { ...base, idempotencyKey: "edit-drift-data" },
    datasetId: original.dataset.id,
    expectedVersion: 1,
    name: "receipt-inputs",
    jsonText: JSON.stringify({ records: [{ name: "one", data: { amount: 20 } }] }),
  });
  assert.equal(edited.dataset.version, 2);
  assert.notEqual(edited.dataset.digest, original.dataset.digest);

  const preflight = await workbench.preflightTask({ context: base, taskId: task.id });
  assert.equal(preflight.dataReady, false);
  assert.equal(preflight.blockers[0].code, "DATASET_DIGEST_DRIFT");

  await assert.rejects(
    workbench.saveDataset({
      context: { ...base, idempotencyKey: "stale-drift-edit" },
      datasetId: original.dataset.id,
      expectedVersion: 1,
      name: "receipt-inputs",
      jsonText: JSON.stringify({ records: [{ name: "one", data: { amount: 30 } }] }),
    }),
    (error) => error.status === 409 && error.code === "DATASET_VERSION_CONFLICT",
  );
});

test("project scope is opaque and a cross-project data bind cannot mutate the task", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const workbench = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const alpha = { projectId: "project-alpha", actorId: "local-operator" };
  const beta = { projectId: "project-beta", actorId: "local-operator" };
  const { task: alphaTask } = await workbench.createTask({
    context: { ...alpha, idempotencyKey: "create-alpha-task" },
    title: "Alpha scenario",
    scenario: "Perform one alpha action and verify its visible confirmation.",
  });
  await workbench.createTask({
    context: { ...beta, idempotencyKey: "create-beta-task" },
    title: "Beta scenario",
    scenario: "Perform one beta action and verify its visible confirmation.",
  });
  const { dataset: betaDataset } = await workbench.saveDataset({
    context: { ...beta, idempotencyKey: "create-beta-data" },
    name: "beta-inputs",
    jsonText: JSON.stringify({ records: [{ name: "one", data: { value: 1 } }] }),
  });

  await assert.rejects(
    workbench.bindDataset({
      context: { ...alpha, idempotencyKey: "cross-project-bind" },
      taskId: alphaTask.id,
      expectedTaskVersion: 1,
      datasetId: betaDataset.id,
      datasetVersion: betaDataset.version,
      datasetDigest: betaDataset.digest,
    }),
    (error) => error.status === 404 && error.code === "DATASET_NOT_FOUND",
  );

  const alphaTasks = await workbench.listTasks({ context: alpha });
  assert.deepEqual(alphaTasks.tasks.map(({ title }) => title), ["Alpha scenario"]);
  const unchanged = await workbench.getTask({ context: alpha, taskId: alphaTask.id });
  assert.equal(unchanged.task.version, 1);
  assert.equal(unchanged.task.datasetRef, null);
});

test("idempotency keys are namespaced by project instead of colliding across projects", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const workbench = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const sharedKey = "same-client-request-key";
  const [alpha, beta] = await Promise.all([
    workbench.createTask({
      context: { projectId: "project-alpha", actorId: "local-operator", idempotencyKey: sharedKey },
      title: "Alpha independent scenario",
      scenario: "Create one project-alpha task without consuming project-beta idempotency state.",
    }),
    workbench.createTask({
      context: { projectId: "project-beta", actorId: "local-operator", idempotencyKey: sharedKey },
      title: "Beta independent scenario",
      scenario: "Create one project-beta task without consuming project-alpha idempotency state.",
    }),
  ]);
  assert.notEqual(alpha.task.id, beta.task.id);
  assert.equal((await workbench.listTasks({ context: { projectId: "project-alpha", actorId: "local-operator" } })).tasks.length, 1);
  assert.equal((await workbench.listTasks({ context: { projectId: "project-beta", actorId: "local-operator" } })).tasks.length, 1);
});

test("a compatibility projection failure rolls back the task and all three hidden assets", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const context = {
    projectId: "project-alpha",
    actorId: "local-operator",
    idempotencyKey: "create-atomic-task",
  };
  const failing = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    beforeTransactionReplace: ({ targetPath }) => {
      if (path.basename(targetPath) === "testpoints.json") {
        throw new Error("injected projection failure");
      }
    },
  });

  await assert.rejects(
    failing.createTask({
      context,
      title: "Atomic scenario",
      scenario: "Persist the task only when its complete compatibility chain can be committed.",
    }),
    /injected projection failure/,
  );

  const recovered = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  assert.deepEqual((await recovered.listTasks({ context })).tasks, []);
  assert.deepEqual(await recovered.getCompatibilityHealth({ context }), {
    ok: true,
    healthy: true,
    taskCount: 0,
    requirementCount: 0,
    testPointCount: 0,
    caseCount: 0,
    orphanIds: [],
    approvedScriptBindings: [],
  });
});

test("a replacement failure after the old state is backed up restores the exact previous repository", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const base = { projectId: "project-alpha", actorId: "local-operator" };
  const seed = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const { task: originalTask } = await seed.createTask({
    context: { ...base, idempotencyKey: "create-before-backup-fault" },
    title: "Existing scenario",
    scenario: "This task must survive a failure between backup and replacement.",
  });
  const failing = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    beforeTransactionReplace: ({ targetPath, phase }) => {
      if (path.basename(targetPath) === "intranet-workbench-state.json" && phase === "after-backup") {
        throw new Error("injected after-backup failure");
      }
    },
  });

  await assert.rejects(
    failing.createTask({
      context: { ...base, idempotencyKey: "create-during-backup-fault" },
      title: "Must roll back",
      scenario: "This second task must not survive the injected replacement fault.",
    }),
    /injected after-backup failure/,
  );
  const restarted = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  assert.deepEqual((await restarted.listTasks({ context: base })).tasks.map(({ id }) => id), [originalTask.id]);
  assert.deepEqual(await restarted.getCompatibilityHealth({ context: base }), {
    ok: true,
    healthy: true,
    taskCount: 1,
    requirementCount: 1,
    testPointCount: 1,
    caseCount: 1,
    orphanIds: [],
    approvedScriptBindings: [],
  });
});

test("the canonical state rename is the final publication barrier for a multi-file transaction", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mvp1-barrier-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  let barrierObserved = false;
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    async beforeTransactionReplace({ targetPath, phase }) {
      if (path.basename(targetPath) !== "intranet-workbench-state.json" || phase !== "before-backup") return;
      const [requirements, testpoints, cases, lastGood] = await Promise.all([
        fs.readFile(path.join(workspaceRoot, "data", "requirements.json"), "utf8"),
        fs.readFile(path.join(workspaceRoot, "data", "testpoints.json"), "utf8"),
        fs.readFile(path.join(workspaceRoot, "data", "cases.json"), "utf8"),
        fs.readFile(path.join(workspaceRoot, "data", "intranet-workbench-state.last-good.json"), "utf8"),
      ]);
      assert.equal(Object.keys(JSON.parse(requirements)).length, 1);
      assert.equal(Object.keys(JSON.parse(testpoints)).length, 1);
      assert.equal(Object.keys(JSON.parse(cases)).length, 1);
      assert.equal(Object.keys(JSON.parse(lastGood).tasks).length, 1);
      barrierObserved = true;
    },
  });

  await workbench.createTask({
    context: {
      projectId: "project-alpha",
      actorId: "local-operator",
      idempotencyKey: "verify-canonical-publication-barrier",
    },
    title: "Publication barrier",
    scenario: "Publish the canonical task only after all required compatibility assets are durable.",
  });

  assert.equal(barrierObserved, true);
});

test("archiving hides an AutomationTask and restoring it preserves every stable compatibility ID", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  let tick = 0;
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    now: () => `2026-07-28T14:0${tick++}:00.000Z`,
  });
  const base = { projectId: "project-alpha", actorId: "local-operator" };
  const { task } = await workbench.createTask({
    context: { ...base, idempotencyKey: "create-archivable-task" },
    title: "Recoverable scenario",
    scenario: "Archive this scenario without destroying its compatibility history.",
  });

  const archived = await workbench.archiveTask({
    context: { ...base, idempotencyKey: "archive-task-once" },
    taskId: task.id,
    expectedVersion: 1,
    reason: "暂时不进入后续生成",
  });
  assert.equal(archived.task.version, 2);
  assert.equal(archived.task.status, "archived");
  assert.equal((await workbench.listTasks({ context: base })).tasks.length, 0);

  const restored = await workbench.restoreTask({
    context: { ...base, idempotencyKey: "restore-task-once" },
    taskId: task.id,
    expectedVersion: 2,
  });
  assert.equal(restored.task.version, 3);
  assert.equal(restored.task.status, "draft");
  assert.deepEqual(restored.task.compatibilityRefs, task.compatibilityRefs);
  assert.equal((await workbench.getCompatibilityHealth({ context: base })).healthy, true);
});

test("a corrupt current repository is readable from last-good but rejects new writes", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const base = { projectId: "project-alpha", actorId: "local-operator" };
  const workbench = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const { task } = await workbench.createTask({
    context: { ...base, idempotencyKey: "create-last-good-task" },
    title: "Last-good scenario",
    scenario: "Keep the last valid task readable when the current repository is damaged.",
  });
  await fs.writeFile(
    path.join(workspaceRoot, "data", "intranet-workbench-state.json"),
    "{corrupt",
    "utf8",
  );

  const restarted = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const listed = await restarted.listTasks({ context: base });
  assert.deepEqual(listed.tasks.map(({ id }) => id), [task.id]);
  assert.deepEqual(listed.recovery, {
    source: "last-good",
    stale: true,
    reason: "CURRENT_STATE_INVALID",
  });
  await assert.rejects(
    restarted.createTask({
      context: { ...base, idempotencyKey: "write-over-corrupt-state" },
      title: "Must not write",
      scenario: "Do not overwrite a damaged current repository without an explicit recovery.",
    }),
    (error) => error.status === 503 && error.code === "WORKBENCH_RECOVERY_REQUIRED",
  );
});

test("a syntactically valid but internally inconsistent current state also falls back to last-good", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const base = { projectId: "project-alpha", actorId: "local-operator" };
  const workbench = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const { task } = await workbench.createTask({
    context: { ...base, idempotencyKey: "create-before-logical-corruption" },
    title: "Logical recovery",
    scenario: "Recover when an idempotency record points to a task that disappeared from current state.",
  });
  const statePath = path.join(workspaceRoot, "data", "intranet-workbench-state.json");
  const inconsistent = JSON.parse(await fs.readFile(statePath, "utf8"));
  delete inconsistent.tasks[task.id];
  await fs.writeFile(statePath, `${JSON.stringify(inconsistent, null, 2)}\n`, "utf8");

  const restarted = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const listed = await restarted.listTasks({ context: base });
  assert.deepEqual(listed.tasks.map(({ id }) => id), [task.id]);
  assert.deepEqual(listed.recovery, {
    source: "last-good",
    stale: true,
    reason: "CURRENT_STATE_INVALID",
  });
});

test("persisted Task and Dataset content must still match their canonical digests", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mvp1-digest-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const context = { projectId: "project-alpha", actorId: "local-operator" };
  const workbench = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const { task } = await workbench.createTask({
    context: { ...context, idempotencyKey: "create-before-task-digest-tamper" },
    title: "Digest-bound scenario",
    scenario: "A persisted scenario cannot change while retaining its previously reviewed digest.",
  });
  const { dataset } = await workbench.saveDataset({
    context: { ...context, idempotencyKey: "create-before-dataset-digest-tamper" },
    name: "digest-bound-data",
    jsonText: JSON.stringify({ records: [{ name: "primary", data: { value: "reviewed" } }] }),
  });
  const statePath = path.join(workspaceRoot, "data", "intranet-workbench-state.json");
  const originalState = JSON.parse(await fs.readFile(statePath, "utf8"));

  const taskTamper = structuredClone(originalState);
  taskTamper.tasks[task.id].scenario = "Changed without updating the task digest.";
  await fs.writeFile(statePath, `${JSON.stringify(taskTamper, null, 2)}\n`, "utf8");
  const taskRead = await createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" })
    .listTasks({ context });
  assert.equal(taskRead.tasks[0].scenario, task.scenario);
  assert.deepEqual(taskRead.recovery, {
    source: "last-good",
    stale: true,
    reason: "CURRENT_STATE_INVALID",
  });

  const datasetTamper = structuredClone(originalState);
  datasetTamper.datasets[dataset.id].records[0].data.value = "changed-without-digest";
  await fs.writeFile(statePath, `${JSON.stringify(datasetTamper, null, 2)}\n`, "utf8");
  const datasetRead = await createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" })
    .listDatasets({ context });
  assert.equal(datasetRead.datasets[0].records[0].data.value, "reviewed");
  assert.deepEqual(datasetRead.recovery, {
    source: "last-good",
    stale: true,
    reason: "CURRENT_STATE_INVALID",
  });
});

test("persisted Dataset preflight is rederived from records and the current environment", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mvp1-preflight-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const context = { projectId: "project-alpha", actorId: "local-operator" };
  const workbench = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator", env: {} });
  const { dataset } = await workbench.saveDataset({
    context: { ...context, idempotencyKey: "create-before-preflight-tamper" },
    name: "secret-backed-data",
    jsonText: JSON.stringify({
      records: [{ name: "primary", data: { token: "${env:WORKBENCH_TOKEN}" } }],
    }),
  });
  assert.equal(dataset.preflight.ready, false);
  const statePath = path.join(workspaceRoot, "data", "intranet-workbench-state.json");
  const state = JSON.parse(await fs.readFile(statePath, "utf8"));
  state.datasets[dataset.id].preflight = {
    ready: true,
    recordCounts: { enabled: 1, disabled: 0 },
    fieldTypes: {},
    secretRefs: [],
    issues: [],
    matrix: { fields: [], records: [] },
  };
  await fs.writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");

  const listed = await createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator", env: {} })
    .listDatasets({ context });
  assert.equal(listed.datasets[0].preflight.ready, false);
  assert.deepEqual(listed.datasets[0].preflight.secretRefs, [
    { key: "WORKBENCH_TOKEN", status: "missing" },
  ]);
  assert.deepEqual(listed.recovery, { source: "current", stale: false });
});

test("the JSON boundary rejects unknown keys, dangerous object paths, excessive nesting, and malformed secret references", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const workbench = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const base = { projectId: "project-alpha", actorId: "local-operator" };
  const deeplyNested = {};
  let cursor = deeplyNested;
  for (let index = 0; index < 13; index += 1) {
    cursor.next = {};
    cursor = cursor.next;
  }

  const rejectedInputs = [
    {
      code: "DATASET_ENVELOPE_KEYS_INVALID",
      jsonText: JSON.stringify({ records: [{ name: "one", data: { value: 1 } }], schema: {} }),
    },
    {
      code: "DATASET_RECORD_KEYS_INVALID",
      jsonText: JSON.stringify({ records: [{ name: "one", data: { value: 1 }, internalId: "caller-owned" }] }),
    },
    {
      code: "DATASET_DANGEROUS_KEY",
      jsonText: '{"records":[{"name":"one","data":{"__proto__":{"polluted":true}}}]}',
    },
    {
      code: "DATASET_NESTING_TOO_DEEP",
      jsonText: JSON.stringify({ records: [{ name: "one", data: deeplyNested }] }),
    },
    {
      code: "DATASET_SECRET_REF_INVALID",
      jsonText: JSON.stringify({ records: [{ name: "one", data: { token: "${env:lower-case}" } }] }),
    },
    {
      code: "DATASET_RECORD_LIMIT_EXCEEDED",
      jsonText: JSON.stringify({
        records: Array.from({ length: 201 }, (_, index) => ({ name: `record-${index}`, data: { value: index } })),
      }),
    },
    {
      code: "DATASET_LEAF_LIMIT_EXCEEDED",
      jsonText: JSON.stringify({
        records: [{
          name: "one",
          data: Object.fromEntries(Array.from({ length: 2_001 }, (_, index) => [`field-${index}`, index])),
        }],
      }),
    },
    {
      code: "DATASET_JSON_TOO_LARGE",
      jsonText: JSON.stringify({ records: [{ name: "one", data: { value: "x".repeat(256 * 1024) } }] }),
    },
  ];

  for (const [index, rejected] of rejectedInputs.entries()) {
    await assert.rejects(
      workbench.saveDataset({
        context: { ...base, idempotencyKey: `reject-strict-input-${index}` },
        name: `rejected-${index}`,
        jsonText: rejected.jsonText,
      }),
      (error) => error.status === 400 && error.code === rejected.code,
    );
  }
  assert.deepEqual((await workbench.listDatasets({ context: base })).datasets, []);
  assert.equal({}.polluted, undefined);
});

test("concurrent retries create one task and concurrent stale writers have exactly one winner", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const workbench = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const base = { projectId: "project-alpha", actorId: "local-operator" };
  const createCommand = {
    context: { ...base, idempotencyKey: "same-concurrent-create" },
    title: "One concurrent scenario",
    scenario: "Two identical requests must resolve to one durable task and one compatibility chain.",
  };

  const [left, right] = await Promise.all([
    workbench.createTask(createCommand),
    workbench.createTask(createCommand),
  ]);
  assert.equal(left.task.id, right.task.id);
  assert.equal((await workbench.listTasks({ context: base })).tasks.length, 1);
  assert.equal((await workbench.getCompatibilityHealth({ context: base })).taskCount, 1);

  const { dataset } = await workbench.saveDataset({
    context: { ...base, idempotencyKey: "create-concurrent-data" },
    name: "concurrent-inputs",
    jsonText: JSON.stringify({ records: [{ name: "one", data: { value: 1 } }] }),
  });
  const results = await Promise.allSettled([
    workbench.saveDataset({
      context: { ...base, idempotencyKey: "concurrent-edit-left" },
      datasetId: dataset.id,
      expectedVersion: 1,
      name: dataset.name,
      jsonText: JSON.stringify({ records: [{ name: "one", data: { value: 2 } }] }),
    }),
    workbench.saveDataset({
      context: { ...base, idempotencyKey: "concurrent-edit-right" },
      datasetId: dataset.id,
      expectedVersion: 1,
      name: dataset.name,
      jsonText: JSON.stringify({ records: [{ name: "one", data: { value: 3 } }] }),
    }),
  ]);
  assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1);
  const rejected = results.find(({ status }) => status === "rejected");
  assert.equal(rejected.reason.status, 409);
  assert.equal(rejected.reason.code, "DATASET_VERSION_CONFLICT");
  assert.equal((await workbench.listDatasets({ context: base })).datasets[0].version, 2);
});

test("audit and outbox stay project-scoped and never contain resolved secret values", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    env: { PRIVATE_TOKEN: "resolved-value-must-not-leak" },
  });
  const alpha = { projectId: "project-alpha", actorId: "local-operator" };
  const beta = { projectId: "project-beta", actorId: "local-operator" };
  await workbench.saveDataset({
    context: { ...alpha, idempotencyKey: "audited-data-create" },
    name: "audited-inputs",
    jsonText: JSON.stringify({ records: [{ name: "one", data: { token: "${env:PRIVATE_TOKEN}" } }] }),
  });

  const alphaLog = await workbench.getGovernanceLog({ context: alpha });
  assert.deepEqual(alphaLog.audit.map(({ eventType }) => eventType), ["dataset.created"]);
  assert.equal(alphaLog.outbox.length, 1);
  assert.equal(alphaLog.outbox[0].auditId, alphaLog.audit[0].id);
  assert.equal(JSON.stringify(alphaLog).includes("resolved-value-must-not-leak"), false);
  assert.deepEqual(await workbench.getGovernanceLog({ context: beta }), {
    ok: true,
    audit: [],
    outbox: [],
    recovery: { source: "current", stale: false },
  });
  await assert.rejects(
    workbench.getGovernanceLog({
      context: { projectId: "project-alpha", actorId: "different-operator" },
    }),
    (error) => error.status === 403 && error.code === "ACTOR_FORBIDDEN",
  );
});

test("an explicit last-good restore records recovery and reopens writes", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const base = { projectId: "project-alpha", actorId: "local-operator" };
  const workbench = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const { task } = await workbench.createTask({
    context: { ...base, idempotencyKey: "create-before-explicit-recovery" },
    title: "Recover this scenario",
    scenario: "A deliberate recovery must preserve the task and reopen guarded mutations.",
  });
  await fs.writeFile(path.join(workspaceRoot, "data", "intranet-workbench-state.json"), "{corrupt", "utf8");

  const restarted = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const restored = await restarted.recoverLastGood({
    context: { ...base, idempotencyKey: "explicit-last-good-restore" },
  });
  assert.deepEqual(restored.recovery, {
    source: "current",
    stale: false,
    recoveredFrom: "last-good",
    reason: "CURRENT_STATE_INVALID",
  });
  assert.equal((await restarted.getTask({ context: base, taskId: task.id })).task.id, task.id);
  await restarted.createTask({
    context: { ...base, idempotencyKey: "write-after-explicit-recovery" },
    title: "Writes are open again",
    scenario: "A successful explicit restore allows a new guarded task mutation.",
  });
  const log = await restarted.getGovernanceLog({ context: base });
  assert.equal(log.audit.some(({ eventType }) => eventType === "workbench.last-good-restored"), true);
});

test("compatibility ownership drift is visible and blocks a data bind without mutating the task", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aiautotest-intra1-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const workbench = createIntranetWorkbench({ workspaceRoot, allowedActorId: "local-operator" });
  const base = { projectId: "project-alpha", actorId: "local-operator" };
  const { task } = await workbench.createTask({
    context: { ...base, idempotencyKey: "create-drifted-projection" },
    title: "Projection ownership",
    scenario: "Keep the compatibility tuple private, exact, and owned by one AutomationTask.",
  });
  const { dataset } = await workbench.saveDataset({
    context: { ...base, idempotencyKey: "create-projection-data" },
    name: "projection-inputs",
    jsonText: JSON.stringify({ records: [{ name: "one", data: { value: 1 } }] }),
  });
  const testPointsPath = path.join(workspaceRoot, "data", "testpoints.json");
  const testPoints = JSON.parse(await fs.readFile(testPointsPath, "utf8"));
  testPoints[task.compatibilityRefs.testPointId].caseIds.push("CASE-999");
  await fs.writeFile(testPointsPath, `${JSON.stringify(testPoints, null, 2)}\n`, "utf8");

  const health = await workbench.getCompatibilityHealth({ context: base });
  assert.equal(health.healthy, false);
  assert.deepEqual(health.orphanIds, [`task:${task.id}:links`]);
  await assert.rejects(
    workbench.bindDataset({
      context: { ...base, idempotencyKey: "bind-drifted-projection" },
      taskId: task.id,
      expectedTaskVersion: 1,
      datasetId: dataset.id,
      datasetVersion: dataset.version,
      datasetDigest: dataset.digest,
    }),
    (error) => error.status === 409 && error.code === "COMPATIBILITY_PROJECTION_DRIFT",
  );
  assert.equal((await workbench.getTask({ context: base, taskId: task.id })).task.version, 1);
});

test("generation keeps target secret refs symbolic and requires reviewed preauthentication without reading the environment", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mvp1-secret-boundary-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  let targetSecretReads = 0;
  let developCalls = 0;
  const env = new Proxy({}, {
    get(target, key, receiver) {
      if (key === "TARGET_TOKEN") {
        targetSecretReads += 1;
        throw new Error("target secrets must not be read during generation");
      }
      return Reflect.get(target, key, receiver);
    },
  });
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    env,
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-alpha",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "reviewed-target", id: "TARGET-000001" },
      secretRefs: ["TARGET_TOKEN"],
    }],
    scriptDevelopment: {
      async doctor() {
        return {
          ready: true,
          blockers: [],
          combination: { model: "fixture/model" },
          doctorReceipt: {},
        };
      },
      async develop() {
        developCalls += 1;
        throw new Error("generation must stop before the adapter is called");
      },
      async validate() {
        throw new Error("not exercised");
      },
    },
  });
  const base = { projectId: "project-alpha", actorId: "local-operator" };
  const { task } = await workbench.createTask({
    context: { ...base, idempotencyKey: "create-symbolic-secret-task" },
    title: "Use reviewed target access",
    scenario: "Generate a candidate without exposing target credentials to the model or browser tooling.",
  });
  const { dataset } = await workbench.saveDataset({
    context: { ...base, idempotencyKey: "create-symbolic-secret-data" },
    name: "symbolic-secret-inputs",
    jsonText: JSON.stringify({ records: [{ name: "one", data: { value: "neutral" } }] }),
  });
  const { task: boundTask } = await workbench.bindDataset({
    context: { ...base, idempotencyKey: "bind-symbolic-secret-data" },
    taskId: task.id,
    expectedTaskVersion: task.version,
    datasetId: dataset.id,
    datasetVersion: dataset.version,
    datasetDigest: dataset.digest,
  });

  const readiness = await workbench.doctorGeneration({ context: base });
  assert.deepEqual(readiness.blockers, [
    "EXECUTION_PROFILE_NOT_READY",
    "GENERATION_PROFILE_PREAUTH_REQUIRED",
  ]);
  await assert.rejects(
    workbench.generateScriptCandidate({
      context: { ...base, idempotencyKey: "generate-without-reviewed-preauth" },
      taskId: boundTask.id,
      expectedTaskVersion: boundTask.version,
      expectedTaskDigest: boundTask.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
    (error) => error.status === 409 && error.code === "GENERATION_PROFILE_PREAUTH_REQUIRED",
  );
  assert.equal(targetSecretReads, 0);
  assert.equal(developCalls, 0);
});

test("Generation readiness exposes only safe compatibility and profile handoff diagnostics", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-generation-readiness-diagnostics-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const rawProfilePath = "C:\\operator-private\\sealed-generation-profile.json";
  const rawSecret = "GENERATION-READINESS-SECRET-MUST-NOT-LEAK";
  const executablePath = "C:\\Program Files\\OpenCode\\opencode.exe";
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    scriptDevelopment: {
      async doctor() {
        return {
          ready: false,
          blockers: [
            "EXECUTION_PROFILE_NOT_READY",
            "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED",
          ],
          compatibility: {
            status: "unsupported",
            observedVersion: "1.19.4",
            executablePath,
            contractId: "intranet-opencode-capability-contract.v2",
            verifiedReferenceVersion: "1.18.9",
            contractDigest: "d".repeat(64),
            verifiedCapabilities: ["cli.direct-spawn", "cli.direct-spawn", rawSecret],
            deferredCapabilities: ["generation.role-output-v2"],
            missingCapabilities: [{
              id: "cli.export-session-json",
              label: rawSecret,
              recoveryAction: rawProfilePath,
            }],
            stdout: rawSecret,
          },
          profileBinding: {
            passedToService: false,
            loaded: false,
            path: rawProfilePath,
          },
          stderr: rawSecret,
        };
      },
      async develop() {
        throw new Error("not exercised");
      },
      async validate() {
        throw new Error("not exercised");
      },
    },
  });

  const readiness = await workbench.doctorGeneration({
    context: { projectId: "project-alpha", actorId: "local-operator" },
  });

  assert.deepEqual(readiness.compatibility, {
    status: "unsupported",
    toolAvailable: false,
    toolStatus: "unavailable",
    executablePath,
    contractId: "intranet-opencode-capability-contract.v2",
    contractDigest: "d".repeat(64),
    verifiedCapabilities: ["cli.direct-spawn"],
    deferredCapabilities: ["generation.role-output-v2"],
    missingCapabilities: [{
      id: "cli.export-session-json",
      label: "Exported sessions are valid JSON transcripts",
      recoveryAction: "Install or select an OpenCode CLI that supports JSON session export, then re-run compatibility verification.",
    }],
  });
  assert.deepEqual(readiness.profileBinding, {
    passedToService: false,
    loaded: false,
  });
  assert.deepEqual(readiness.recoveryActions.map(({ id }) => id), [
    "provide-generation-profile",
    "select-compatible-opencode",
    "refresh-readiness",
  ]);
  const serialized = JSON.stringify(readiness);
  assert.equal(serialized.includes(rawProfilePath), false);
  assert.equal(serialized.includes(rawSecret), false);
  assert.equal(serialized.includes("1.19.4"), false);
  assert.equal(serialized.includes("1.18.9"), false);
  assert.equal(serialized.includes("stdout"), false);
  assert.equal(serialized.includes("stderr"), false);
});

test("Generation readiness distinguishes a loaded profile from a mismatched UI project scope", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-generation-project-scope-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const generationProfile = {
    id: "PROFILE-000001",
    projectId: "ai_ui_automation",
    version: 1,
    digest: "a".repeat(64),
    reviewStatus: "approved",
    targetRef: { kind: "reviewed-target", id: "TARGET-000001" },
    secretRefs: [],
  };
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    generationProfiles: [generationProfile],
    scriptDevelopment: {
      async doctor() {
        return {
          ready: false,
          blockers: ["GENERATION_OPENCODE_CLI_IDENTITY_INVALID"],
          compatibility: { status: "revalidation-required" },
        };
      },
      async develop() { throw new Error("not exercised"); },
      async validate() { throw new Error("not exercised"); },
    },
  });

  const mismatch = await workbench.doctorGeneration({
    context: { projectId: "project-local", actorId: "local-operator" },
  });
  assert.deepEqual(mismatch.blockers, [
    "GENERATION_OPENCODE_CLI_IDENTITY_INVALID",
    "GENERATION_PROJECT_SCOPE_MISMATCH",
  ]);
  assert.deepEqual(mismatch.profileBinding, { passedToService: true, loaded: true });
  assert.deepEqual(mismatch.projectBinding, {
    requestedProjectId: "project-local",
    availableProjectIds: ["ai_ui_automation"],
    matched: false,
    recommendedProjectId: "ai_ui_automation",
  });
  assert.deepEqual(mismatch.profiles, []);
  assert.equal(mismatch.recoveryActions[0].id, "select-generation-project");

  const matched = await workbench.doctorGeneration({
    context: { projectId: "ai_ui_automation", actorId: "local-operator" },
  });
  assert.deepEqual(matched.blockers, ["GENERATION_OPENCODE_CLI_IDENTITY_INVALID"]);
  assert.deepEqual(matched.projectBinding, {
    requestedProjectId: "ai_ui_automation",
    availableProjectIds: ["ai_ui_automation"],
    matched: true,
    recommendedProjectId: "ai_ui_automation",
  });
  assert.deepEqual(matched.profiles, [{
    id: generationProfile.id,
    version: generationProfile.version,
    digest: generationProfile.digest,
    reviewStatus: generationProfile.reviewStatus,
    targetRef: generationProfile.targetRef,
    secretRefs: [],
  }]);
});

test("the workbench exposes and updates a session-scoped neutral-loopback SUT target", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-generation-target-settings-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  let baseUrl = "http://127.0.0.1:4173";
  let configureCalls = 0;
  const targetConfiguration = () => ({
    targetClass: "neutral-loopback",
    editable: true,
    persistence: "service-session",
    baseUrl,
  });
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    }],
    scriptDevelopment: {
      async doctor() {
        return { ready: false, blockers: ["GENERATION_DOCTOR_NOT_RUN"] };
      },
      async getTargetConfiguration() { return targetConfiguration(); },
      async configureTarget(input) {
        configureCalls += 1;
        baseUrl = input.baseUrl;
        return targetConfiguration();
      },
      async develop() { throw new Error("not exercised"); },
      async validate() { throw new Error("not exercised"); },
    },
  });
  const context = { projectId: "project-local", actorId: "local-operator" };

  assert.deepEqual((await workbench.doctorGeneration({ context })).targetConfiguration, targetConfiguration());
  const updated = await workbench.configureGenerationTarget({
    context: { ...context, idempotencyKey: "configure-target-1" },
    baseUrl: "http://localhost:4319/app",
  });
  assert.equal(configureCalls, 1);
  assert.deepEqual(updated.targetConfiguration, targetConfiguration());
  assert.equal(updated.targetConfiguration.baseUrl, "http://localhost:4319/app");
});

test("Generation readiness never combines an older target configuration with a newer doctor receipt", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-generation-target-snapshot-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const profile = {
    id: "PROFILE-000001",
    projectId: "project-local",
    version: 1,
    digest: "a".repeat(64),
    reviewStatus: "approved",
    targetRef: { kind: "neutral-target", id: "TARGET-000001" },
    secretRefs: [],
  };
  const targetA = {
    targetClass: "neutral-loopback",
    editable: true,
    persistence: "service-session",
    baseUrl: "http://127.0.0.1:4173/a",
  };
  const targetB = {
    ...targetA,
    baseUrl: "http://127.0.0.1:4173/b",
  };
  const currentToolchain = workbenchCurrentV8ToolchainFixture();
  const capabilityBinding = workbenchCurrentV8CapabilityBinding({
    profileDigest: profile.digest,
    targetRef: profile.targetRef,
    secretRefs: profile.secretRefs,
  });
  capabilityBinding.targetClass = "neutral-loopback";
  capabilityBinding.baseUrl.valueMac = "9".repeat(64);
  const doctorReceipt = workbenchCurrentV8DoctorReceipt({
    capabilityBinding,
    generationProfileDigest: profile.digest,
  });
  let legacyConfigurationReads = 0;
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    generationProfiles: [profile],
    scriptDevelopment: {
      async getTargetConfiguration() {
        legacyConfigurationReads += 1;
        return structuredClone(targetA);
      },
      async doctor() {
        return {
          ready: true,
          blockers: [],
          combination: structuredClone(currentToolchain),
          supportedCombination: structuredClone(currentToolchain),
          doctorReceipt: structuredClone(doctorReceipt),
          targetConfiguration: structuredClone(targetB),
        };
      },
      async develop() { throw new Error("not exercised"); },
      async validate() { throw new Error("not exercised"); },
    },
  });

  const readiness = await workbench.doctorGeneration({
    context: { projectId: profile.projectId, actorId: "local-operator" },
  });
  assert.equal(readiness.ready, true, JSON.stringify(readiness));
  assert.equal(readiness.targetConfiguration.baseUrl, targetB.baseUrl);
  assert.equal(readiness.doctorReceipt.digest, doctorReceipt.digest);
  assert.equal(legacyConfigurationReads, 0);
});

test("concurrent retries with the same target command run the mutation once and share its response", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-generation-target-concurrent-retry-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  let baseUrl = "http://127.0.0.1:4173";
  let configureCalls = 0;
  const targetConfiguration = () => ({
    targetClass: "neutral-loopback",
    editable: true,
    persistence: "service-session",
    baseUrl,
  });
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    }],
    scriptDevelopment: {
      async doctor() { return { ready: false, blockers: ["GENERATION_DOCTOR_NOT_RUN"] }; },
      async getTargetConfiguration() { return targetConfiguration(); },
      async configureTarget(input) {
        configureCalls += 1;
        await new Promise((resolve) => setImmediate(resolve));
        baseUrl = input.baseUrl;
        return targetConfiguration();
      },
      async develop() { throw new Error("not exercised"); },
      async validate() { throw new Error("not exercised"); },
    },
  });
  const command = {
    context: {
      projectId: "project-local",
      actorId: "local-operator",
      idempotencyKey: "configure-target-concurrent-1",
    },
    baseUrl: "http://localhost:4319/app",
  };

  const [first, retry] = await Promise.all([
    workbench.configureGenerationTarget(command),
    workbench.configureGenerationTarget(command),
  ]);

  assert.equal(configureCalls, 1);
  assert.deepEqual(retry, first);
});

test("a concurrent target command rejects different input that reuses the active idempotency key", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-generation-target-concurrent-conflict-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  let releaseConfiguration;
  const configurationReleased = new Promise((resolve) => { releaseConfiguration = resolve; });
  let reportConfigurationStarted;
  const configurationStarted = new Promise((resolve) => { reportConfigurationStarted = resolve; });
  let baseUrl = "http://127.0.0.1:4173";
  let configureCalls = 0;
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    }],
    scriptDevelopment: {
      async doctor() { return { ready: false, blockers: ["GENERATION_DOCTOR_NOT_RUN"] }; },
      async getTargetConfiguration() {
        return {
          targetClass: "neutral-loopback",
          editable: true,
          persistence: "service-session",
          baseUrl,
        };
      },
      async configureTarget(input) {
        configureCalls += 1;
        reportConfigurationStarted();
        await configurationReleased;
        baseUrl = input.baseUrl;
      },
      async develop() { throw new Error("not exercised"); },
      async validate() { throw new Error("not exercised"); },
    },
  });
  const context = {
    projectId: "project-local",
    actorId: "local-operator",
    idempotencyKey: "configure-target-concurrent-conflict-1",
  };
  const first = workbench.configureGenerationTarget({
    context,
    baseUrl: "http://localhost:4319/app",
  });
  await configurationStarted;

  const conflicting = workbench.configureGenerationTarget({
    context,
    baseUrl: "http://localhost:4320/different",
  });
  releaseConfiguration();

  await assert.rejects(
    conflicting,
    (error) => error?.status === 409 && error?.code === "IDEMPOTENCY_KEY_REUSED",
  );

  assert.equal(configureCalls, 1);
  await first;
});

test("target configuration rejects a project that has no loaded sealed Generation profile", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-generation-target-project-binding-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  let configureCalls = 0;
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "ai_ui_automation",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    }],
    scriptDevelopment: {
      async doctor() { return { ready: false, blockers: ["GENERATION_DOCTOR_NOT_RUN"] }; },
      async getTargetConfiguration() {
        return {
          targetClass: "neutral-loopback",
          editable: true,
          persistence: "service-session",
          baseUrl: "http://127.0.0.1:4173",
        };
      },
      async configureTarget() { configureCalls += 1; },
      async develop() { throw new Error("not exercised"); },
      async validate() { throw new Error("not exercised"); },
    },
  });

  await assert.rejects(
    workbench.configureGenerationTarget({
      context: {
        projectId: "project-local",
        actorId: "local-operator",
        idempotencyKey: "configure-target-wrong-project-1",
      },
      baseUrl: "http://localhost:4319/app",
    }),
    (error) => error?.status === 409 && error?.code === "GENERATION_PROJECT_SCOPE_MISMATCH",
  );
  assert.equal(configureCalls, 0);
});

test("target configuration requires baseUrl to be a primitive string", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-generation-target-string-input-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  let configureCalls = 0;
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    }],
    scriptDevelopment: {
      async doctor() { return { ready: false, blockers: ["GENERATION_DOCTOR_NOT_RUN"] }; },
      async configureTarget() { configureCalls += 1; },
      async develop() { throw new Error("not exercised"); },
      async validate() { throw new Error("not exercised"); },
    },
  });

  await assert.rejects(
    workbench.configureGenerationTarget({
      context: {
        projectId: "project-local",
        actorId: "local-operator",
        idempotencyKey: "configure-target-object-input-1",
      },
      baseUrl: { toString: () => "http://localhost:4319/app" },
    }),
    (error) => error?.status === 400 && error?.code === "GENERATION_TARGET_INPUT_INVALID",
  );
  assert.equal(configureCalls, 0);
});

test("generation accepts an exact reviewed secret-isolation binding while keeping raw target secrets outside every candidate input", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mvp1-reviewed-secret-boundary-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  let targetSecretReads = 0;
  let observedFrozenInput = null;
  const rawTargetSecret = "TARGET-SECRET-SENTINEL-MUST-NEVER-LEAVE-VAULT";
  const env = new Proxy({ TARGET_TOKEN: rawTargetSecret }, {
    get(target, key, receiver) {
      if (key === "TARGET_TOKEN") {
        targetSecretReads += 1;
        return rawTargetSecret;
      }
      return Reflect.get(target, key, receiver);
    },
  });
  const currentToolchain = workbenchCurrentV8ToolchainFixture();
  const capabilityBinding = workbenchCurrentV8CapabilityBinding({
    profileDigest: "a".repeat(64),
    targetRef: { kind: "reviewed-target", id: "TARGET-000001" },
    secretRefs: ["TARGET_TOKEN"],
  });
  const doctorReceipt = workbenchCurrentV8DoctorReceipt({
    capabilityBinding,
    generationProfileDigest: "a".repeat(64),
  });
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    env,
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-alpha",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "reviewed-target", id: "TARGET-000001" },
      secretRefs: ["TARGET_TOKEN"],
    }],
    scriptDevelopment: {
      async doctor() {
        return {
          ready: true,
          blockers: [],
          combination: structuredClone(currentToolchain),
          supportedCombination: structuredClone(currentToolchain),
          doctorReceipt: structuredClone(doctorReceipt),
        };
      },
      async develop({ frozenInput }) {
        observedFrozenInput = structuredClone(frozenInput);
        return symbolicSecretFixtureRoleOutput();
      },
      async validate() {
        throw new Error("not exercised");
      },
    },
  });
  const base = { projectId: "project-alpha", actorId: "local-operator" };
  const { task } = await workbench.createTask({
    context: { ...base, idempotencyKey: "create-reviewed-secret-task" },
    title: "Use reviewed target access",
    scenario: "Generate against an out-of-band preauthenticated target without reading its credential.",
  });
  const { dataset } = await workbench.saveDataset({
    context: { ...base, idempotencyKey: "create-reviewed-secret-data" },
    name: "reviewed-secret-inputs",
    jsonText: JSON.stringify({
      records: [{ name: "one", data: { label: "neutral", token: "${env:TARGET_TOKEN}" } }],
    }),
  });
  const { task: boundTask } = await workbench.bindDataset({
    context: { ...base, idempotencyKey: "bind-reviewed-secret-data" },
    taskId: task.id,
    expectedTaskVersion: task.version,
    datasetId: dataset.id,
    datasetVersion: dataset.version,
    datasetDigest: dataset.digest,
  });

  const readiness = await workbench.doctorGeneration({ context: base });
  assert.equal(readiness.ready, true, JSON.stringify(readiness));
  const generated = await workbench.generateScriptCandidate({
    context: { ...base, idempotencyKey: "generate-with-reviewed-preauth" },
    taskId: boundTask.id,
    expectedTaskVersion: boundTask.version,
    expectedTaskDigest: boundTask.digest,
    profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
  });

  assert.equal(targetSecretReads, 0);
  assert.deepEqual(observedFrozenInput.profile.secretRefs, ["TARGET_TOKEN"]);
  assert.deepEqual(observedFrozenInput.doctorReceipt.capabilityBinding.secretRefs, ["TARGET_TOKEN"]);
  assert.equal(JSON.stringify(observedFrozenInput).includes(rawTargetSecret), false);
  assert.equal(JSON.stringify(generated).includes("TARGET_TOKEN"), true);
  assert.equal(JSON.stringify(generated).includes(rawTargetSecret), false);
  const persistedState = await fs.readFile(path.join(workspaceRoot, "data", "intranet-workbench-state.json"), "utf8");
  const stagedCandidate = await fs.readFile(
    path.join(workspaceRoot, ...generated.scriptVersion.stagingRef.split("/")),
    "utf8",
  );
  assert.equal(persistedState.includes(rawTargetSecret), false);
  assert.equal(stagedCandidate.includes(rawTargetSecret), false);
  assert.equal(generated.scriptVersion.status, "candidate");
});

test("the candidate commit barrier rejects an ABA target snapshot even when capability bytes match", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-generation-target-aba-barrier-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const profileDigest = "a".repeat(64);
  const targetRef = { kind: "neutral-target", id: "TARGET-000001" };
  const currentToolchain = workbenchCurrentV8ToolchainFixture();
  const capabilityBinding = workbenchCurrentV8CapabilityBinding({
    profileDigest,
    targetRef,
    secretRefs: [],
  });
  capabilityBinding.targetClass = "neutral-loopback";
  const makeDoctorReceipt = (targetGeneration, targetSnapshotDigest) => (
    workbenchCurrentV8DoctorReceipt({
      capabilityBinding,
      generationProfileDigest: profileDigest,
      targetGeneration,
      targetSnapshotDigest,
    })
  );
  const generationOneReceipt = makeDoctorReceipt(1, "1".repeat(64));
  const generationThreeReceipt = makeDoctorReceipt(3, "3".repeat(64));
  let currentReceipt = generationOneReceipt;
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-alpha",
      version: 1,
      digest: profileDigest,
      reviewStatus: "approved",
      targetRef,
      secretRefs: [],
    }],
    scriptDevelopment: {
      async doctor() {
        return {
          ready: true,
          blockers: [],
          combination: structuredClone(currentToolchain),
          supportedCombination: structuredClone(currentToolchain),
          doctorReceipt: structuredClone(currentReceipt),
        };
      },
      async develop() {
        currentReceipt = generationThreeReceipt;
        return symbolicSecretFixtureRoleOutput();
      },
      async validate() {
        throw new Error("not exercised");
      },
    },
  });
  const base = { projectId: "project-alpha", actorId: "local-operator" };
  const { task } = await workbench.createTask({
    context: { ...base, idempotencyKey: "create-aba-task" },
    title: "Keep one exact target snapshot",
    scenario: "Reject a candidate if the reviewed target leaves and returns before commit.",
  });
  const { dataset } = await workbench.saveDataset({
    context: { ...base, idempotencyKey: "create-aba-data" },
    name: "aba-inputs",
    jsonText: JSON.stringify({ records: [{ name: "one", data: { label: "neutral" } }] }),
  });
  const { task: boundTask } = await workbench.bindDataset({
    context: { ...base, idempotencyKey: "bind-aba-data" },
    taskId: task.id,
    expectedTaskVersion: task.version,
    datasetId: dataset.id,
    datasetVersion: dataset.version,
    datasetDigest: dataset.digest,
  });

  await assert.rejects(
    workbench.generateScriptCandidate({
      context: { ...base, idempotencyKey: "generate-aba-candidate" },
      taskId: boundTask.id,
      expectedTaskVersion: boundTask.version,
      expectedTaskDigest: boundTask.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: profileDigest },
    }),
    (error) => error?.code === "GENERATION_DOCTOR_CHANGED",
  );
});

test("generation rejects capability bindings that drift from the reviewed profile or carry extra credential fields", async (t) => {
  const fixtures = [
    {
      name: "generation profile digest mismatch",
      mutate(binding) {
        binding.generationProfileDigest = "f".repeat(64);
      },
    },
    {
      name: "target ref mismatch",
      mutate(binding) {
        binding.targetRef.id = "TARGET-MISMATCH";
      },
    },
    {
      name: "embedded credentials",
      mutate(binding) {
        binding.credentials = { token: "must-never-be-accepted" };
      },
    },
    {
      name: "secret receipt extra field",
      mutate(binding) {
        binding.secretIsolation.receipt.credentials = "must-never-be-accepted";
      },
    },
  ];
  for (const fixture of fixtures) {
    await t.test(fixture.name, async (subtest) => {
      const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mvp1-secret-binding-negative-"));
      subtest.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
      let developCalls = 0;
      const binding = workbenchFixtureCapabilityBinding({
        profileDigest: "a".repeat(64),
        targetRef: { kind: "reviewed-target", id: "TARGET-000001" },
        secretRefs: ["TARGET_TOKEN"],
      });
      fixture.mutate(binding);
      const doctorReceiptPayload = {
        schemaVersion: "intranet-opencode-runtime-doctor.v3",
        status: "passed",
        generationProfileDigest: "a".repeat(64),
        capabilityBinding: binding,
        capabilityBindingDigest: workbenchFixtureDigest(binding),
      };
      const doctorReceipt = {
        ...doctorReceiptPayload,
        digest: workbenchFixtureDigest(doctorReceiptPayload),
      };
      const workbench = createIntranetWorkbench({
        workspaceRoot,
        allowedActorId: "local-operator",
        generationProfiles: [{
          id: "PROFILE-000001",
          projectId: "project-alpha",
          version: 1,
          digest: "a".repeat(64),
          reviewStatus: "approved",
          targetRef: { kind: "reviewed-target", id: "TARGET-000001" },
          secretRefs: ["TARGET_TOKEN"],
        }],
        scriptDevelopment: {
          async doctor() {
            return {
              ready: true,
              blockers: [],
              combination: { model: "fixture/model" },
              doctorReceipt: structuredClone(doctorReceipt),
            };
          },
          async develop() {
            developCalls += 1;
            throw new Error("malformed preauthentication must block before generation");
          },
          async validate() {
            throw new Error("not exercised");
          },
        },
      });
      const readiness = await workbench.doctorGeneration({
        context: { projectId: "project-alpha", actorId: "local-operator" },
      });
      assert.deepEqual(readiness.blockers, [
        "EXECUTION_PROFILE_NOT_READY",
        "GENERATION_PROFILE_PREAUTH_REQUIRED",
      ]);
      assert.equal(developCalls, 0);
    });
  }
});

test("generation rejects a surplus secret-isolation capability for a profile with no secret refs", async (t) => {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mvp1-surplus-secret-binding-"));
  t.after(() => fs.rm(workspaceRoot, { recursive: true, force: true }));
  const binding = workbenchFixtureCapabilityBinding({
    profileDigest: "a".repeat(64),
    targetRef: { kind: "reviewed-target", id: "TARGET-000001" },
    secretRefs: [],
  });
  binding.secretIsolation = {
    receipt: { pathDigest: "b".repeat(64), receiptDigest: "c".repeat(64) },
  };
  const doctorReceiptPayload = {
    schemaVersion: "intranet-opencode-runtime-doctor.v3",
    status: "passed",
    generationProfileDigest: "a".repeat(64),
    capabilityBinding: binding,
    capabilityBindingDigest: workbenchFixtureDigest(binding),
  };
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    allowedActorId: "local-operator",
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-alpha",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "reviewed-target", id: "TARGET-000001" },
      secretRefs: [],
    }],
    scriptDevelopment: {
      async doctor() {
        return {
          ready: true,
          blockers: [],
          combination: { model: "fixture/model" },
          doctorReceipt: {
            ...doctorReceiptPayload,
            digest: workbenchFixtureDigest(doctorReceiptPayload),
          },
        };
      },
      async develop() {
        throw new Error("surplus secret isolation must block before generation");
      },
      async validate() {
        throw new Error("not exercised");
      },
    },
  });

  const readiness = await workbench.doctorGeneration({
    context: { projectId: "project-alpha", actorId: "local-operator" },
  });
  assert.deepEqual(readiness.blockers, [
    "EXECUTION_PROFILE_NOT_READY",
    "GENERATION_PROFILE_PREAUTH_REQUIRED",
  ]);
});

function workbenchFixtureCapabilityBinding({ profileDigest, targetRef, secretRefs }) {
  const receiptEvidence = () => ({ pathDigest: "b".repeat(64), receiptDigest: "c".repeat(64) });
  const valueBinding = (ref) => ({ ref, valueMac: "d".repeat(64) });
  return {
    schemaVersion: "intranet-opencode-capability-binding.v1",
    generationProfileDigest: profileDigest,
    targetBindingDigest: "e".repeat(64),
    targetClass: "reviewed-intranet",
    targetRef: structuredClone(targetRef),
    baseUrl: valueBinding("FIXTURE_BASE_URL"),
    secretRefs: [...secretRefs],
    credentialRef: { kind: "opencode-auth", id: "fixture-credential" },
    modelTransport: {
      endpointHost: valueBinding("FIXTURE_MODEL_ENDPOINT_HOST"),
      gatewayUrl: null,
      httpProxy: null,
      httpsProxy: null,
      noProxy: null,
      nodeExtraCaCert: null,
    },
    browserTransport: { strategy: "direct", proxy: null },
    networkPolicy: {
      ref: { id: "NETWORK-POLICY-000001", digest: "f".repeat(64) },
      receipt: receiptEvidence(),
    },
    modelEndpointPolicy: {
      ref: { id: "ENDPOINT-POLICY-000001", digest: "1".repeat(64) },
      receipt: receiptEvidence(),
    },
    isolationContractAttestation: {
      assuranceClass: "operator-reviewed-contract",
      payloadDigest: "e".repeat(64),
      receipt: receiptEvidence(),
    },
    secretIsolation: secretRefs.length === 0 ? null : { receipt: receiptEvidence() },
    seedBundle: {
      id: "neutral-seed-v1",
      entry: "tests/seed.spec.ts",
      manifestDigest: "2".repeat(64),
      bundleDigest: "3".repeat(64),
      files: [{ path: "tests/seed.spec.ts", sha256: "4".repeat(64) }],
    },
  };
}

function workbenchCurrentV8ToolchainFixture() {
  return {
    openCodeCapabilityContractId: "intranet-opencode-capability-contract.v2",
    openCodeCapabilityContractDigest: "7".repeat(64),
    nodeVersion: process.versions.node,
    playwrightVersion: "1.61.0",
    provider: "fixture-provider",
    model: "fixture/model",
    cliContractVersion: "opencode-json-v1",
    exportContractVersion: "opencode-export-role-transcript-v2",
    generationOutputProtocolVersion: "playwright-role-output.v2",
    roleContractVersion: "playwright-1.61.0-official-pgh-v6",
    promptPolicyVersion: "target-independent-official-v8",
  };
}

function workbenchCurrentV8CapabilityBinding(options) {
  return {
    ...workbenchFixtureCapabilityBinding(options),
    windowsJobRunner: {
      contractVersion: "intranet-windows-job-runner.v1",
      executableDigest: "5".repeat(64),
      manifestDigest: "6".repeat(64),
    },
  };
}

function workbenchCurrentV8DoctorReceipt({ capabilityBinding, generationProfileDigest, ...extra }) {
  const toolchain = workbenchCurrentV8ToolchainFixture();
  const payload = {
    schemaVersion: "intranet-opencode-runtime-doctor.v3",
    status: "passed",
    generationProfileDigest,
    capabilityBinding,
    capabilityBindingDigest: workbenchFixtureDigest(capabilityBinding),
    mcpLauncherDigest: "8".repeat(64),
    seedDigest: "4".repeat(64),
    protocols: { promptPolicy: toolchain.promptPolicyVersion },
    windowsJobRunnerContractVersion: capabilityBinding.windowsJobRunner.contractVersion,
    windowsJobRunnerExecutableDigest: capabilityBinding.windowsJobRunner.executableDigest,
    windowsJobRunnerManifestDigest: capabilityBinding.windowsJobRunner.manifestDigest,
    ...extra,
  };
  return { ...payload, digest: workbenchFixtureDigest(payload) };
}

function symbolicSecretFixtureRoleOutput() {
  const specContent = [
    'import { test, expect } from "@playwright/test";',
    'import { loadTestRecords } from "../../src/data/testData";',
    "",
    'const records = loadTestRecords("DATA-000001");',
    "for (const rec of records) {",
    '  test("symbolic secret boundary " + rec.name, async ({ page }) => {',
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    "  });",
    "}",
    "",
  ].join("\n");
  return {
    protocolVersion: "playwright-role-output.v1",
    roles: [
      { role: "planner", status: "completed", tools: ["playwright-planner"], writes: ["plans/AUT-000001.plan.md"] },
      { role: "generator", status: "completed", tools: ["playwright-generator"], writes: ["tests/generated/AUT-000001.spec.ts"] },
      { role: "healer", status: "completed", tools: ["playwright-healer"], writes: ["tests/generated/AUT-000001.spec.ts"] },
    ],
    plan: { path: "plans/AUT-000001.plan.md", content: "# Symbolic secret plan" },
    spec: { path: "tests/generated/AUT-000001.spec.ts", content: specContent },
    files: [{ path: "tests/generated/AUT-000001.spec.ts", content: specContent }],
    logSummary: [
      { role: "planner", code: "ROLE_COMPLETED" },
      { role: "generator", code: "ROLE_COMPLETED" },
      { role: "healer", code: "ROLE_COMPLETED" },
    ],
  };
}

function workbenchFixtureDigest(value) {
  return createHash("sha256").update(workbenchFixtureCanonicalJson(value)).digest("hex");
}

function workbenchFixtureCanonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(workbenchFixtureCanonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${workbenchFixtureCanonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
