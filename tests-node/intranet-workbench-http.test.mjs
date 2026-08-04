import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createIntranetWorkbench } from "../scripts/lib/intranet-workbench.mjs";
import { createIntranetWorkbenchHttp } from "../scripts/lib/intranet-workbench-http.mjs";

const projectHeaders = {
  "Content-Type": "application/json",
  "X-AIAUTOTEST-PROJECT": "project-local",
  "X-AIAUTOTEST-ACTOR": "local-operator",
};

test("HTTP task creation is idempotent and visible through the project task list", async (t) => {
  const harness = await createHarness(t);
  const headers = { ...projectHeaders, "Idempotency-Key": "task-create-0001" };
  const body = JSON.stringify({
    title: "Sign-in succeeds",
    scenario: "Given an active user, when valid credentials are submitted, then the workspace opens.",
  });

  const first = await requestJson(harness.url, "/api/intranet/tasks", {
    method: "POST",
    headers,
    body,
  });
  const replay = await requestJson(harness.url, "/api/intranet/tasks", {
    method: "POST",
    headers,
    body,
  });
  const listed = await requestJson(harness.url, "/api/intranet/tasks", {
    headers: projectHeaders,
  });

  assert.equal(first.status, 201);
  assert.equal(replay.status, 201);
  assert.equal(replay.body.task.id, first.body.task.id);
  assert.deepEqual(listed.body.tasks.map(({ id }) => id), [first.body.task.id]);
});

test("HTTP task details, preflight, archive, and restore preserve the versioned lifecycle", async (t) => {
  const harness = await createHarness(t);
  const created = await requestJson(harness.url, "/api/intranet/tasks", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "task-lifecycle-create-0001" },
    body: JSON.stringify({ title: "Lifecycle task", scenario: "Run one independent scenario." }),
  });
  const taskId = created.body.task.id;

  const detail = await requestJson(harness.url, `/api/intranet/tasks/${taskId}`, { headers: projectHeaders });
  const preflight = await requestJson(harness.url, `/api/intranet/tasks/${taskId}/preflight`, {
    headers: projectHeaders,
  });
  const archived = await requestJson(harness.url, `/api/intranet/tasks/${taskId}/archive`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "task-lifecycle-archive-0001" },
    body: JSON.stringify({ expectedVersion: detail.body.task.version, reason: "No longer needed" }),
  });
  assert.equal(archived.status, 200, JSON.stringify(archived.body));
  const hidden = await requestJson(harness.url, `/api/intranet/tasks/${taskId}`, { headers: projectHeaders });
  const restored = await requestJson(harness.url, `/api/intranet/tasks/${taskId}/restore`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "task-lifecycle-restore-0001" },
    body: JSON.stringify({ expectedVersion: archived.body.task.version }),
  });

  assert.equal(detail.status, 200);
  assert.equal(preflight.status, 200);
  assert.equal(preflight.body.generationReady, false);
  assert.equal(archived.body.task.status, "archived");
  assert.deepEqual(hidden.body, {
    ok: false,
    code: "AUTOMATION_TASK_NOT_FOUND",
    message: "AutomationTask was not found in the current project.",
  });
  assert.equal(hidden.status, 404);
  assert.equal(restored.body.task.version, archived.body.task.version + 1);
  assert.equal(restored.body.task.status, "draft");
});

test("HTTP JSON data set save, list, and bind never expose resolved secret values", async (t) => {
  const resolvedSecret = "should-never-appear-in-http";
  const harness = await createHarness(t, { env: { API_TOKEN: resolvedSecret } });
  const task = await requestJson(harness.url, "/api/intranet/tasks", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "dataset-task-create-0001" },
    body: JSON.stringify({ title: "Data task", scenario: "Use one enabled JSON record." }),
  });
  const jsonText = JSON.stringify({
    records: [
      { name: "primary", enabled: true, data: { label: "sample", token: "${env:API_TOKEN}" } },
      { name: "disabled", enabled: false, data: { label: "unused", token: "${env:API_TOKEN}" } },
    ],
  });

  const saved = await requestJson(harness.url, "/api/intranet/datasets", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "dataset-save-0001" },
    body: JSON.stringify({ name: "login-data", jsonText }),
  });
  const listed = await requestJson(harness.url, "/api/intranet/datasets", { headers: projectHeaders });
  const dataset = saved.body.dataset;
  const bound = await requestJson(harness.url, `/api/intranet/tasks/${task.body.task.id}/bind-dataset`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "dataset-bind-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.body.task.version,
      datasetId: dataset.id,
      datasetVersion: dataset.version,
      datasetDigest: dataset.digest,
    }),
  });
  assert.equal(bound.status, 200, JSON.stringify(bound.body));
  const preflight = await requestJson(harness.url, `/api/intranet/tasks/${task.body.task.id}/preflight`, {
    headers: projectHeaders,
  });

  assert.equal(saved.status, 201);
  assert.deepEqual(listed.body.datasets.map(({ id }) => id), [dataset.id]);
  assert.equal(bound.body.task.status, "data-ready");
  assert.equal(preflight.body.dataReady, true);
  assert.deepEqual(dataset.preflight.secretRefs, [{ key: "API_TOKEN", status: "provided" }]);
  assert.equal(JSON.stringify({ saved: saved.body, listed: listed.body, preflight: preflight.body }).includes(resolvedSecret), false);
});

test("HTTP Generation readiness returns actionable compatibility without profile or secret values", async (t) => {
  const rawSecret = "HTTP-GENERATION-SECRET-MUST-NOT-LEAK";
  const rawProfilePath = "C:\\operator-private\\sealed-profile.json";
  const executablePath = "C:\\Program Files\\OpenCode\\opencode.exe";
  const harness = await createHarness(t, {
    workbenchOptions: {
      scriptDevelopment: {
        async doctor() {
          return {
            ready: false,
            blockers: [
              "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED",
              "GENERATION_PROFILE_PATH_MISSING",
            ],
            compatibility: {
              status: "unsupported",
              observedVersion: "1.19.4",
              executablePath,
              contractId: "intranet-opencode-capability-contract.v1",
              contractDigest: "d".repeat(64),
              verifiedReferenceVersion: "1.18.9",
              verifiedCapabilities: ["cli.direct-spawn"],
              deferredCapabilities: ["generation.role-output-v2"],
              missingCapabilities: [{ id: "cli.export-session-json", label: rawSecret }],
            },
            profileBinding: {
              passedToService: false,
              loaded: false,
              path: rawProfilePath,
            },
            stdout: rawSecret,
          };
        },
        async develop() {
          throw new Error("not exercised");
        },
        async validate() {
          throw new Error("not exercised");
        },
      },
    },
  });

  const response = await requestJson(harness.url, "/api/intranet/generation/doctor", {
    headers: projectHeaders,
  });

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.compatibility, {
    status: "unsupported",
    observedVersion: "1.19.4",
    executablePath,
    contractId: "intranet-opencode-capability-contract.v1",
    verifiedReferenceVersion: "1.18.9",
    contractDigest: "d".repeat(64),
    verifiedCapabilities: ["cli.direct-spawn"],
    deferredCapabilities: ["generation.role-output-v2"],
    missingCapabilities: [{
      id: "cli.export-session-json",
      label: "Exported sessions are valid JSON transcripts",
      recoveryAction: "Install or select an OpenCode CLI that supports JSON session export, then re-run compatibility verification.",
    }],
  });
  assert.deepEqual(response.body.profileBinding, { passedToService: false, loaded: false });
  assert.deepEqual(response.body.recoveryActions.map(({ id }) => id), [
    "provide-generation-profile",
    "select-compatible-opencode",
    "refresh-readiness",
  ]);
  const serialized = JSON.stringify(response.body);
  assert.equal(serialized.includes(rawSecret), false);
  assert.equal(serialized.includes(rawProfilePath), false);
  assert.equal(serialized.includes("stdout"), false);
});

test("HTTP updates an editable neutral-loopback Generation target with an idempotent command", async (t) => {
  let baseUrl = "http://127.0.0.1:4173";
  const targetConfiguration = () => ({
    targetClass: "neutral-loopback",
    editable: true,
    persistence: "service-session",
    baseUrl,
  });
  const harness = await createHarness(t, {
    workbenchOptions: {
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
          baseUrl = input.baseUrl;
          return targetConfiguration();
        },
        async develop() { throw new Error("not exercised"); },
        async validate() { throw new Error("not exercised"); },
      },
    },
  });
  const headers = { ...projectHeaders, "Idempotency-Key": "generation-target-update-0001" };
  const response = await requestJson(harness.url, "/api/intranet/generation/target", {
    method: "POST",
    headers,
    body: JSON.stringify({ baseUrl: "http://localhost:4319/app" }),
  });
  const replay = await requestJson(harness.url, "/api/intranet/generation/target", {
    method: "POST",
    headers,
    body: JSON.stringify({ baseUrl: "http://localhost:4319/app" }),
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.targetConfiguration.baseUrl, "http://localhost:4319/app");
  assert.deepEqual(replay.body, response.body);
});

test("HTTP rejects a non-string Generation target before calling the workbench", async (t) => {
  let configureCalls = 0;
  const harness = await createHarness(t, {
    workbench: {
      async configureGenerationTarget() {
        configureCalls += 1;
        return { ok: true };
      },
    },
  });

  const response = await requestJson(harness.url, "/api/intranet/generation/target", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-target-number-input-0001" },
    body: JSON.stringify({ baseUrl: 4319 }),
  });

  assert.deepEqual([response.status, response.body.code], [400, "GENERATION_TARGET_INPUT_INVALID"]);
  assert.equal(configureCalls, 0);
});

test("HTTP errors enforce actor and project isolation with stable codes", async (t) => {
  const harness = await createHarness(t);
  const idempotencyHeaders = { ...projectHeaders, "Idempotency-Key": "stable-error-create-0001" };
  const created = await requestJson(harness.url, "/api/intranet/tasks", {
    method: "POST",
    headers: idempotencyHeaders,
    body: JSON.stringify({ title: "Scoped task", scenario: "Remain opaque outside this project." }),
  });

  const crossProject = await requestJson(harness.url, `/api/intranet/tasks/${created.body.task.id}`, {
    headers: { ...projectHeaders, "X-AIAUTOTEST-PROJECT": "project-other" },
  });
  const crossProjectList = await requestJson(harness.url, "/api/intranet/tasks", {
    headers: { ...projectHeaders, "X-AIAUTOTEST-PROJECT": "project-other" },
  });
  const missingActor = await requestJson(harness.url, "/api/intranet/tasks", {
    headers: { "X-AIAUTOTEST-PROJECT": "project-local" },
  });
  const invalidJson = await requestJson(harness.url, "/api/intranet/tasks", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "invalid-json-request-0001" },
    body: "{",
  });
  const nonObjectJson = await requestJson(harness.url, "/api/intranet/tasks", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "non-object-json-request-0001" },
    body: "null",
  });
  const reusedKey = await requestJson(harness.url, "/api/intranet/tasks", {
    method: "POST",
    headers: idempotencyHeaders,
    body: JSON.stringify({ title: "Different input", scenario: "This must not reuse the prior command." }),
  });

  assert.deepEqual([crossProject.status, crossProject.body.code], [404, "AUTOMATION_TASK_NOT_FOUND"]);
  assert.deepEqual(crossProjectList.body.tasks, []);
  assert.deepEqual([missingActor.status, missingActor.body.code], [401, "ACTOR_REQUIRED"]);
  assert.deepEqual([invalidJson.status, invalidJson.body.code], [400, "REQUEST_JSON_INVALID"]);
  assert.deepEqual([nonObjectJson.status, nonObjectJson.body.code], [400, "REQUEST_JSON_OBJECT_REQUIRED"]);
  assert.deepEqual([reusedKey.status, reusedKey.body.code], [409, "IDEMPOTENCY_KEY_REUSED"]);
});

test("unexpected backend failures collapse to one stable internal error without leaking details", async (t) => {
  const workbench = {
    async listTasks() {
      const error = new Error("Access denied at C:\\sensitive\\internal-state.json");
      error.code = "EACCES";
      throw error;
    },
  };
  const harness = await createHarness(t, { workbench });

  const response = await requestJson(harness.url, "/api/intranet/tasks", { headers: projectHeaders });

  assert.deepEqual(response, {
    status: 500,
    body: {
      ok: false,
      code: "INTRANET_INTERNAL_ERROR",
      message: "An internal intranet workbench error occurred.",
    },
  });
});

test("future execution and results stages fail closed for GET and POST without delegation", async (t) => {
  const failOnDelegation = new Proxy({}, {
    get() {
      throw new Error("A locked future stage must not delegate to the workbench or any backend.");
    },
  });
  const harness = await createHarness(t, { workbench: failOnDelegation });
  const expectedCodes = {
    execute: "EXECUTION_REQUIRES_PROJECT_RUN",
    results: "RESULTS_REQUIRE_PROJECT_RUN",
  };

  for (const [action, expectedCode] of Object.entries(expectedCodes)) {
    for (const method of ["GET", "POST"]) {
      const response = await requestJson(harness.url, `/api/intranet/tasks/AUT-000001/${action}`, {
        method,
        headers: method === "POST"
          ? { ...projectHeaders, "Idempotency-Key": `future-${action}-request-0001` }
          : projectHeaders,
        body: method === "POST" ? "{}" : undefined,
      });
      assert.deepEqual([response.status, response.body.code], [409, expectedCode]);
    }
  }

  const unauthorizedRead = await requestJson(harness.url, "/api/intranet/tasks/AUT-000001/execute", {
    headers: { "X-AIAUTOTEST-PROJECT": "project-local" },
  });
  assert.deepEqual([unauthorizedRead.status, unauthorizedRead.body.code], [401, "ACTOR_REQUIRED"]);
});

test("explicit HTTP last-good recovery reopens writes and is recorded in the project governance log", async (t) => {
  const harness = await createHarness(t);
  await requestJson(harness.url, "/api/intranet/tasks", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "recovery-seed-task-0001" },
    body: JSON.stringify({ title: "Recovery seed", scenario: "Persist a last-good state before fault injection." }),
  });
  await writeFile(path.join(harness.workspaceRoot, "data", "intranet-workbench-state.json"), "{corrupt", "utf8");

  const degraded = await requestJson(harness.url, "/api/intranet/tasks", { headers: projectHeaders });
  const recovered = await requestJson(harness.url, "/api/intranet/recover-last-good", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "explicit-last-good-restore-0001" },
    body: "{}",
  });
  const replay = await requestJson(harness.url, "/api/intranet/recover-last-good", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "explicit-last-good-restore-0001" },
    body: "{}",
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", { headers: projectHeaders });

  assert.deepEqual(degraded.body.recovery, {
    source: "last-good",
    stale: true,
    reason: "CURRENT_STATE_INVALID",
  });
  assert.equal(recovered.status, 200);
  assert.deepEqual(replay.body, recovered.body);
  assert.equal(governance.body.audit.some(({ eventType }) => eventType === "workbench.last-good-restored"), true);
  assert.equal(governance.body.outbox.length, governance.body.audit.length);
});

async function createHarness(t, { env = {}, workbench: injectedWorkbench, workbenchOptions = {} } = {}) {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-http-"));
  const workbench = injectedWorkbench || createIntranetWorkbench({ workspaceRoot, env, ...workbenchOptions });
  const http = createIntranetWorkbenchHttp({ workbench });
  const server = createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    if (!(await http.handle(request, response, url))) {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const url = `http://127.0.0.1:${address.port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(workspaceRoot, { recursive: true, force: true });
  });
  return { url, workspaceRoot };
}

async function requestJson(baseUrl, pathname, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, options);
  return { status: response.status, body: await response.json() };
}
