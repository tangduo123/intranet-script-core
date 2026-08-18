import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { access, copyFile, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { createIntranetProductionWorkbench } from "../scripts/lib/intranet-production-workbench.mjs";
import { createIntranetWorkbenchHttp } from "../scripts/lib/intranet-workbench-http.mjs";
import { createInstalledOpenCodeRuntime } from "../scripts/lib/intranet-opencode-runtime.mjs";
import { createIntranetPlaywrightRunner } from "../scripts/lib/intranet-playwright-runner.mjs";
import {
  planGenerationOnboarding,
  sealGenerationOnboarding,
} from "../scripts/lib/intranet-generation-onboarding.mjs";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("the shipped intranet entry point has a closed production dependency surface", async () => {
  const source = await readFile(path.join(repositoryRoot, "scripts", "intranet-control-center.mjs"), "utf8");
  const importSpecifiers = [...source.matchAll(/^import(?:[\s\S]*?\sfrom\s*)?["']([^"']+)["'];?$/gm)]
    .map((match) => match[1]);
  const allowedProjectImports = new Set([
    "./lib/intranet-production-workbench.mjs",
    "./lib/intranet-workbench-http.mjs",
  ]);

  assert.ok(importSpecifiers.length > 0);
  for (const specifier of importSpecifiers) {
    assert.equal(
      specifier.startsWith("node:") || allowedProjectImports.has(specifier),
      true,
      `unexpected intranet entry dependency: ${specifier}`,
    );
  }
  assert.match(source, /INTRANET_INSTANCE_ROOT/);
  assert.match(source, /await createIntranetProductionWorkbench\(\{ productRoot: root, instanceRoot \}\)/);
  assert.match(source, /error: "The intranet server failed\."/);
  assert.doesNotMatch(source, /error:\s*String\(error/);
  assert.doesNotMatch(source, /HYBRID_CONTROL_/);
  assert.doesNotMatch(source, /import\s*\(/);
  assert.doesNotMatch(source, /from\s+["']\.\/control-center\.mjs["']/);
});

test("the shipped intranet entry has an exact domain-neutral transitive module closure", async () => {
  const expectedClosure = [
    "scripts/intranet-control-center.mjs",
    "scripts/lib/intranet-generation-onboarding.mjs",
    "scripts/lib/intranet-managed-process.mjs",
    "scripts/lib/intranet-opencode-generation.mjs",
    "scripts/lib/intranet-opencode-runtime.mjs",
    "scripts/lib/intranet-playwright-runner.mjs",
    "scripts/lib/intranet-production-workbench.mjs",
    "scripts/lib/intranet-workbench-http.mjs",
    "scripts/lib/intranet-workbench.mjs",
  ];
  const pending = [expectedClosure[0]];
  const observed = new Set();

  while (pending.length) {
    const relativePath = pending.pop();
    if (observed.has(relativePath)) continue;
    observed.add(relativePath);
    const absolutePath = path.join(repositoryRoot, ...relativePath.split("/"));
    const source = await readFile(absolutePath, "utf8");
    assert.doesNotMatch(
      source,
      /jira|atlassian|mock[-_ ]?jira|push[-_ ]?jira|demobank|courseware|academic[-_ ]?english/i,
      relativePath,
    );

    const specifiers = [
      ...source.matchAll(/^\s*import\s+(?:[^;]*?\s+from\s+)?["']([^"']+)["']\s*;/gm),
      ...source.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g),
    ].map((match) => match[1]);
    for (const specifier of specifiers) {
      if (specifier.startsWith("node:")) continue;
      if (
        relativePath === "scripts/lib/intranet-opencode-generation.mjs"
        && specifier === "playwright/lib/transform/babelBundle"
      ) continue;
      assert.equal(specifier.startsWith("."), true, `${relativePath}: unexpected package import ${specifier}`);
      const resolved = path.resolve(path.dirname(absolutePath), specifier);
      const dependencyPath = path.relative(repositoryRoot, resolved).replaceAll("\\", "/");
      assert.equal(dependencyPath.startsWith("scripts/"), true, `${relativePath}: import escaped scripts: ${specifier}`);
      pending.push(dependencyPath);
    }
  }

  assert.deepEqual([...observed].sort(), expectedClosure.sort());
});

test("production workbench rejects a relative instance root before loading the runtime", async (t) => {
  const productRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-product-root-"));
  t.after(() => rm(productRoot, { recursive: true, force: true }));
  let runtimeCalls = 0;

  await assert.rejects(
    createIntranetProductionWorkbench({
      productRoot,
      instanceRoot: "relative-instance-root",
      runtimeFactory: async () => {
        runtimeCalls += 1;
        throw new Error("runtime must not load for invalid roots");
      },
    }),
    (error) => error instanceof TypeError && error.code === "INTRANET_INSTANCE_ROOT_ABSOLUTE_REQUIRED",
  );
  assert.equal(runtimeCalls, 0);
});

test("production workbench rejects an instance root equal to or nested in the product root", async (t) => {
  const productRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-product-overlap-"));
  const nestedInstanceRoot = path.join(productRoot, "instance");
  await mkdir(nestedInstanceRoot);
  t.after(() => rm(productRoot, { recursive: true, force: true }));
  let runtimeCalls = 0;

  for (const instanceRoot of [productRoot, nestedInstanceRoot]) {
    await assert.rejects(
      createIntranetProductionWorkbench({
        productRoot,
        instanceRoot,
        runtimeFactory: async () => {
          runtimeCalls += 1;
          throw new Error("runtime must not load for overlapping roots");
        },
      }),
      (error) => error instanceof TypeError && error.code === "INTRANET_INSTANCE_ROOT_OVERLAPS_PRODUCT",
    );
  }
  assert.equal(runtimeCalls, 0);
});

test("production workbench rejects an instance root that contains the product root", async (t) => {
  const instanceRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-overlap-instance-parent-"));
  const productRoot = path.join(instanceRoot, "product");
  await mkdir(productRoot);
  t.after(() => rm(instanceRoot, { recursive: true, force: true }));
  let runtimeCalls = 0;

  await assert.rejects(
    createIntranetProductionWorkbench({
      productRoot,
      instanceRoot,
      runtimeFactory: async () => {
        runtimeCalls += 1;
        throw new Error("runtime must not load for overlapping roots");
      },
    }),
    (error) => error instanceof TypeError && error.code === "INTRANET_INSTANCE_ROOT_OVERLAPS_PRODUCT",
  );
  assert.equal(runtimeCalls, 0);
});

test("production workbench requires an existing instance directory before loading the runtime", async (t) => {
  const productRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-product-existing-"));
  const instanceParent = await mkdtemp(path.join(os.tmpdir(), "intranet-instance-missing-parent-"));
  const missingInstanceRoot = path.join(instanceParent, "missing");
  t.after(() => rm(productRoot, { recursive: true, force: true }));
  t.after(() => rm(instanceParent, { recursive: true, force: true }));
  let runtimeCalls = 0;

  await assert.rejects(
    createIntranetProductionWorkbench({
      productRoot,
      instanceRoot: missingInstanceRoot,
      runtimeFactory: async () => {
        runtimeCalls += 1;
        throw new Error("runtime must not load for a missing instance root");
      },
    }),
    (error) => error instanceof TypeError && error.code === "INTRANET_INSTANCE_ROOT_NOT_DIRECTORY",
  );
  assert.equal(runtimeCalls, 0);
});

test("production workbench rejects a symlink or junction instance root before loading the runtime", async (t) => {
  const productRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-product-junction-"));
  const instanceTarget = await mkdtemp(path.join(os.tmpdir(), "intranet-instance-target-"));
  const linkParent = await mkdtemp(path.join(os.tmpdir(), "intranet-instance-link-parent-"));
  const instanceLink = path.join(linkParent, "instance-link");
  await symlink(instanceTarget, instanceLink, process.platform === "win32" ? "junction" : "dir");
  t.after(() => rm(productRoot, { recursive: true, force: true }));
  t.after(() => rm(instanceLink, { recursive: true, force: true }));
  t.after(() => rm(linkParent, { recursive: true, force: true }));
  t.after(() => rm(instanceTarget, { recursive: true, force: true }));
  let runtimeCalls = 0;

  await assert.rejects(
    createIntranetProductionWorkbench({
      productRoot,
      instanceRoot: instanceLink,
      runtimeFactory: async () => {
        runtimeCalls += 1;
        throw new Error("runtime must not load through a linked instance root");
      },
    }),
    (error) => error instanceof TypeError && error.code === "INTRANET_INSTANCE_ROOT_SYMLINK_FORBIDDEN",
  );
  assert.equal(runtimeCalls, 0);
});

test("production workbench rejects an instance root reached through a symlinked parent", async (t) => {
  const productRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-product-linked-parent-"));
  const instanceTarget = await mkdtemp(path.join(os.tmpdir(), "intranet-instance-parent-target-"));
  const realInstanceRoot = path.join(instanceTarget, "instance");
  await mkdir(realInstanceRoot);
  const linkParent = await mkdtemp(path.join(os.tmpdir(), "intranet-instance-parent-link-"));
  const parentLink = path.join(linkParent, "linked-parent");
  await symlink(instanceTarget, parentLink, process.platform === "win32" ? "junction" : "dir");
  const instanceThroughLink = path.join(parentLink, "instance");
  t.after(() => rm(productRoot, { recursive: true, force: true }));
  t.after(() => rm(parentLink, { recursive: true, force: true }));
  t.after(() => rm(linkParent, { recursive: true, force: true }));
  t.after(() => rm(instanceTarget, { recursive: true, force: true }));
  let runtimeCalls = 0;

  await assert.rejects(
    createIntranetProductionWorkbench({
      productRoot,
      instanceRoot: instanceThroughLink,
      runtimeFactory: async () => {
        runtimeCalls += 1;
        throw new Error("runtime must not load through a linked parent");
      },
    }),
    (error) => error instanceof TypeError && error.code === "INTRANET_INSTANCE_ROOT_SYMLINK_FORBIDDEN",
  );
  assert.equal(runtimeCalls, 0);
});

test("the intranet entry requires an explicit instance root before claiming a pid", { timeout: 10_000 }, async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-control-center-instance-required-"));
  const pidPath = path.join(temporaryRoot, "control-center.pid");
  const environment = {
    ...process.env,
    INTRANET_CONTROL_HOST: "127.0.0.1",
    INTRANET_CONTROL_PORT: "0",
    INTRANET_CONTROL_PID_PATH: pidPath,
    NO_COLOR: "1",
  };
  delete environment.INTRANET_INSTANCE_ROOT;

  const child = spawn(process.execPath, [path.join(repositoryRoot, "scripts", "intranet-control-center.mjs")], {
    cwd: repositoryRoot,
    env: environment,
    windowsHide: true,
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { stderr = boundedAppend(stderr, chunk); });
  const exitPromise = once(child, "exit");
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exitPromise.catch(() => undefined);
    await rm(temporaryRoot, { recursive: true, force: true });
  });

  const [exitCode] = await exitPromise;
  assert.notEqual(exitCode, 0, stderr);
  assert.match(stderr, /INTRANET_INSTANCE_ROOT is required/);
  assert.equal(await pathExists(pidPath), false);
});

test("the intranet entry rejects a pid path outside the instance root before listening", { timeout: 10_000 }, async (t) => {
  const instanceRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-control-center-pid-instance-"));
  const outsideRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-control-center-pid-outside-"));
  const pidPath = path.join(outsideRoot, "control-center.pid");
  const environment = {
    ...process.env,
    INTRANET_INSTANCE_ROOT: instanceRoot,
    INTRANET_CONTROL_HOST: "127.0.0.1",
    INTRANET_CONTROL_PORT: "0",
    INTRANET_CONTROL_PID_PATH: pidPath,
    NO_COLOR: "1",
  };

  const child = spawn(process.execPath, [path.join(repositoryRoot, "scripts", "intranet-control-center.mjs")], {
    cwd: repositoryRoot,
    env: environment,
    windowsHide: true,
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { stderr = boundedAppend(stderr, chunk); });
  const exitPromise = once(child, "exit");
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exitPromise.catch(() => undefined);
    await rm(instanceRoot, { recursive: true, force: true });
    await rm(outsideRoot, { recursive: true, force: true });
  });

  const [exitCode] = await exitPromise;
  assert.notEqual(exitCode, 0, stderr);
  assert.match(stderr, /INTRANET_CONTROL_PID_PATH must be a direct child of INTRANET_INSTANCE_ROOT/);
  assert.equal(await pathExists(pidPath), false);
});

test("production task, data set, and candidate mutations stay in the instance root", async (t) => {
  const productRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-read-only-product-"));
  const instanceRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-mutable-instance-"));
  t.after(() => rm(productRoot, { recursive: true, force: true }));
  t.after(() => rm(instanceRoot, { recursive: true, force: true }));
  await mkdir(path.join(productRoot, "config"));
  await writeFile(path.join(productRoot, "product-marker.txt"), "immutable-product\n", "utf8");
  await writeFile(path.join(productRoot, "config", "contract.json"), '{"kind":"product"}\n', "utf8");
  const productBefore = await snapshotRegularTree(productRoot);
  const generationProfile = {
    id: "PROFILE-000001",
    projectId: "project-local",
    version: 1,
    digest: "a".repeat(64),
    reviewStatus: "approved",
    targetRef: { kind: "reviewed-target", id: "TARGET-000001" },
    secretRefs: [],
  };
  const combination = { provider: "fixture", model: "fixture/model" };
  const doctorPayload = {
    schemaVersion: "intranet-opencode-doctor.v1",
    status: "passed",
    combinationDigest: "c".repeat(64),
    authentication: "passed",
    tooling: "passed",
    proofDecisionId: "FIXTURE-PROOF-0001",
    proofDecisionDigest: "1".repeat(64),
    cliDigest: "2".repeat(64),
    argsContractDigest: "3".repeat(64),
    mcpConfigDigest: "4".repeat(64),
    promptPolicyDigest: "5".repeat(64),
    stagingContractDigest: "6".repeat(64),
    fixtureRef: { id: "FIXTURE-NEUTRAL-0001", digest: "7".repeat(64) },
    roleDefinitions: [],
  };
  const doctorReceipt = { ...doctorPayload, digest: fixtureDigest(doctorPayload) };

  const workbench = await createIntranetProductionWorkbench({
    productRoot,
    instanceRoot,
    env: {},
    runtimeFactory: async () => ({
      generationProfiles: [generationProfile],
      resolvedSensitiveValues: [],
      scriptDevelopment: {
        async doctor() {
          return {
            ready: true,
            blockers: [],
            combination,
            supportedCombination: combination,
            doctorReceipt,
          };
        },
        async develop() {
          return fixtureCandidateOutput();
        },
        async validate() {
          throw new Error("not exercised");
        },
      },
    }),
  });
  const baseContext = { projectId: "project-local", actorId: "local-operator" };
  const { task } = await workbench.createTask({
    context: { ...baseContext, idempotencyKey: "isolation-create-task" },
    title: "Verify one neutral behavior",
    scenario: "A neutral page exposes a status derived from the selected data record.",
  });
  const { dataset } = await workbench.saveDataset({
    context: { ...baseContext, idempotencyKey: "isolation-create-dataset" },
    name: "neutral-records",
    jsonText: JSON.stringify({ records: [{ name: "one", data: { label: "ready" } }] }),
  });
  const { task: boundTask } = await workbench.bindDataset({
    context: { ...baseContext, idempotencyKey: "isolation-bind-dataset" },
    taskId: task.id,
    expectedTaskVersion: task.version,
    datasetId: dataset.id,
    datasetVersion: dataset.version,
    datasetDigest: dataset.digest,
  });
  const generated = await workbench.generateScriptCandidate({
    context: { ...baseContext, idempotencyKey: "isolation-generate-candidate" },
    taskId: boundTask.id,
    expectedTaskVersion: boundTask.version,
    expectedTaskDigest: boundTask.digest,
    profileRef: {
      id: generationProfile.id,
      version: generationProfile.version,
      digest: generationProfile.digest,
    },
  });

  assert.equal(generated.scriptVersion.status, "candidate");
  assert.deepEqual(await snapshotRegularTree(productRoot), productBefore);
  assert.equal(await pathExists(path.join(productRoot, "data")), false);
  assert.equal(await pathExists(path.join(productRoot, ".intranet-runtime")), false);
  assert.equal(await pathExists(path.join(instanceRoot, "data", "intranet-workbench-state.json")), true);
  assert.equal(
    await pathExists(path.join(instanceRoot, ...generated.scriptVersion.stagingRef.split("/"))),
    true,
  );
});

test("production factory preserves official Planner Generator Healer evidence through approval and restart", { timeout: 60_000 }, async (t) => {
  const instanceRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-production-offline-e2e-"));
  t.after(() => rm(instanceRoot, { recursive: true, force: true }));
  const prepared = await prepareOfflineProductionRuntime(t);
  const productBefore = await snapshotRegularTree(prepared.productRoot);
  const supportedCombination = JSON.parse(await readFile(
    path.join(prepared.productRoot, "config", "intranet-opencode-supported-combinations.json"),
    "utf8",
  )).combinations[0];
  const launcherDigest = rawFixtureDigest(await readFile(path.join(
    prepared.productRoot,
    "config",
    "intranet-opencode",
    "bin",
    "playwright-mcp-launcher.mjs",
  )));
  const windowsJobRunnerManifestDigest = rawFixtureDigest(await readFile(path.join(
    prepared.productRoot,
    "config",
    "intranet-opencode",
    "bin",
    "intranet-windows-job-runner.manifest.json",
  )));
  const seedDigest = rawFixtureDigest(await readFile(path.join(
    prepared.productRoot,
    "config",
    "intranet-opencode",
    "seed",
    "tests",
    "seed.spec.ts",
  )));
  assert.equal(supportedCombination.mcpLauncherDigest, launcherDigest);
  assert.equal(supportedCombination.windowsJobRunnerManifestDigest, windowsJobRunnerManifestDigest);
  const createWorkbench = () => createIntranetProductionWorkbench({
    productRoot: prepared.productRoot,
    instanceRoot,
    env: prepared.env,
    runtimeFactory: prepared.runtimeFactory,
  });
  const first = await createWorkbench();
  const context = { projectId: "project-local", actorId: "local-operator" };
  assert.equal(prepared.harness.calls.length, 0, "production startup must not spawn OpenCode or contact a model");
  const localDiagnosis = await first.doctorGeneration({ context });
  assert.equal(localDiagnosis.ready, false);
  assert.deepEqual(localDiagnosis.blockers, ["GENERATION_DOCTOR_NOT_RUN"]);
  assert.equal(prepared.harness.calls.length, 0, "local doctor status must remain process-free");
  const diagnosis = await first.preflightGeneration({
    context: { ...context, idempotencyKey: "production-offline-generation-preflight" },
  });
  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis));
  assert.ok(prepared.harness.calls.length > 0);
  const profile = diagnosis.profiles[0];
  const { task } = await first.createTask({
    context: { ...context, idempotencyKey: "production-offline-create-task" },
    title: "Neutral behavior",
    scenario: "Verify a generic status label.",
  });
  const { dataset } = await first.saveDataset({
    context: { ...context, idempotencyKey: "production-offline-create-dataset" },
    name: "neutral-inputs",
    jsonText: JSON.stringify({ records: [{ name: "primary", data: { label: "sample" } }] }),
  });
  const { task: boundTask } = await first.bindDataset({
    context: { ...context, idempotencyKey: "production-offline-bind-dataset" },
    taskId: task.id,
    expectedTaskVersion: task.version,
    datasetId: dataset.id,
    datasetVersion: dataset.version,
    datasetDigest: dataset.digest,
  });
  const generated = await first.generateScriptCandidate({
    context: { ...context, idempotencyKey: "production-offline-generate" },
    taskId: boundTask.id,
    expectedTaskVersion: boundTask.version,
    expectedTaskDigest: boundTask.digest,
    profileRef: { id: profile.id, version: profile.version, digest: profile.digest },
  });
  const candidate = generated.scriptVersion;
  const transcript = candidate.provenance.transcriptReceipt;
  assert.equal(candidate.protocolVersion, "playwright-role-output.v2");
  assert.equal(transcript.schemaVersion, "intranet-opencode-transcript-receipt.v4");
  assert.deepEqual(transcript.roles, [
    {
      role: "playwright-test-planner",
      status: "passed",
      observedErrorToolPartCount: 0,
      provisionalErrorToolPartCount: 0,
    },
    {
      role: "playwright-test-generator",
      status: "passed",
      observedErrorToolPartCount: 0,
      provisionalErrorToolPartCount: 0,
    },
    {
      role: "playwright-test-healer",
      status: "passed",
      observedErrorToolPartCount: 0,
      provisionalErrorToolPartCount: 0,
    },
  ]);
  assert.deepEqual(candidate.roles.map(({ role }) => role), ["planner", "generator", "healer"]);
  assert.equal(candidate.plan.content, officialFixturePlanContent());
  assert.equal(transcript.generationEvidence.planner.planDigest, rawFixtureDigest(candidate.plan.content));
  assert.equal(
    transcript.generationEvidence.generator.checkpoint.sha256,
    rawFixtureDigest(transcript.generationEvidence.generator.checkpoint.content),
  );
  assert.deepEqual(transcript.generationEvidence.generator.setupBinding, {
    schemaVersion: "intranet-opencode-mcp-setup-binding.v1",
    source: "product-mcp-bridge",
    launcherDigest,
    planDigest: rawFixtureDigest(candidate.plan.content),
    project: "chromium",
    seedDigest,
    seedPath: "tests/seed.spec.ts",
    windowsJobRunnerManifestDigest,
  });
  assert.equal(
    transcript.generationEvidence.schemaVersion,
    "intranet-opencode-generation-evidence.v4",
  );
  const officialValidation = transcript.generationEvidence.healer.officialValidation;
  assert.deepEqual(officialValidation, {
    schemaVersion: "intranet-playwright-json-validation-receipt.v2",
    status: "passed",
    disposition: "executable",
    reason: null,
    project: "chromium",
    outputDirectory: "test-results",
    enabledRecordCount: 1,
    testCount: 1,
    resultCount: 1,
    retryCount: 0,
    globalErrorCount: 0,
    stats: { expected: 1, skipped: 0, unexpected: 0, flaky: 0 },
    expectedStatusCounts: { passed: 1, skipped: 0 },
    resultStatusCounts: { passed: 1, skipped: 0 },
    statusAnnotationTestCounts: { fail: 0, fixme: 0, skip: 0 },
    specDigest: rawFixtureDigest(candidate.spec.content),
    reportDigest: officialValidation.reportDigest,
  });
  assert.match(officialValidation.reportDigest, /^[a-f0-9]{64}$/);
  assert.deepEqual(transcript.generationEvidence.healer, {
    changedSpec: false,
    debugCount: 0,
    editCount: 0,
    finalSpecDigest: rawFixtureDigest(candidate.spec.content),
    lastMcpRunInputDigest: fixtureDigest({
      locations: ["tests/generated/AUT-000001.spec.ts"],
      projects: ["chromium"],
    }),
    officialValidation,
  });

  const restarted = await createWorkbench();
  const restartedDiagnosis = await restarted.preflightGeneration({
    context: { ...context, idempotencyKey: "production-offline-restart-preflight" },
  });
  assert.equal(restartedDiagnosis.ready, true, JSON.stringify(restartedDiagnosis));
  const approved = await restarted.approveScriptVersion({
    context: { ...context, idempotencyKey: "production-offline-approve-after-restart" },
    taskId: boundTask.id,
    scriptVersionId: candidate.id,
    expectedScriptVersion: candidate.version,
    expectedScriptDigest: candidate.digest,
    expectedCurrentPointerVersion: 0,
    confirm: true,
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.currentApproved.scriptVersionId, candidate.id);

  const restartedAgain = await createWorkbench();
  const listed = await restartedAgain.listScriptVersions({ context, taskId: boundTask.id });
  assert.deepEqual(listed.scriptVersions, [candidate]);
  assert.equal(listed.currentApproved.scriptVersionId, candidate.id);
  assert.equal(listed.currentApproved.pointerVersion, 1);
  assert.deepEqual(await snapshotRegularTree(prepared.productRoot), productBefore);
  assert.equal(await pathExists(path.join(prepared.productRoot, "data")), false);
  assert.equal(await pathExists(path.join(prepared.productRoot, ".intranet-runtime")), false);
});

test("the intranet control-center rejects non-loopback listener hosts before claiming a pid", { timeout: 10_000 }, async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-control-center-host-"));
  const pidPath = path.join(temporaryRoot, "control-center.pid");
  const environment = {
    ...process.env,
    INTRANET_INSTANCE_ROOT: temporaryRoot,
    INTRANET_CONTROL_HOST: "0.0.0.0",
    INTRANET_CONTROL_PORT: "0",
    INTRANET_CONTROL_PID_PATH: pidPath,
    NO_COLOR: "1",
  };
  delete environment.HYBRID_CONTROL_HOST;
  delete environment.HYBRID_CONTROL_PORT;
  delete environment.HYBRID_CONTROL_PID_PATH;

  const child = spawn(process.execPath, [path.join(repositoryRoot, "scripts", "intranet-control-center.mjs")], {
    cwd: repositoryRoot,
    env: environment,
    windowsHide: true,
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { stderr = boundedAppend(stderr, chunk); });
  const exitPromise = once(child, "exit");
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exitPromise.catch(() => undefined);
    await rm(temporaryRoot, { recursive: true, force: true });
  });

  let timeoutId;
  const result = await Promise.race([
    exitPromise,
    new Promise((resolve) => { timeoutId = setTimeout(() => resolve(null), 3_000); }),
  ]);
  clearTimeout(timeoutId);
  assert.notEqual(result, null, "non-loopback listener remained active instead of failing closed");
  assert.notEqual(result[0], 0, stderr);
  assert.match(stderr, /INTRANET_CONTROL_HOST must be a loopback host/);
  assert.equal(await pathExists(pidPath), false);
});

test("the intranet control-center process starts fail-closed and removes its pid on governed stop", { timeout: 20_000 }, async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-control-center-process-"));
  const pidPath = path.join(temporaryRoot, "control-center.pid");
  const port = await reserveLoopbackPort();
  const releaseId = "intranet-script-core@0.1.0-process-test";
  const releaseDigest = "a".repeat(64);
  const instanceId = "b".repeat(64);
  const guardedWorkspacePaths = [
    path.join(repositoryRoot, ".intranet-runtime"),
    path.join(repositoryRoot, "data", "intranet-workbench-state.json"),
    path.join(repositoryRoot, "data", "intranet-workbench-state.last-good.json"),
  ];
  for (const guardedPath of guardedWorkspacePaths) {
    assert.equal(await pathExists(guardedPath), false, `process smoke requires an empty generated path: ${guardedPath}`);
  }

  const environment = { ...process.env };
  for (const name of [
    "INTRANET_INSTANCE_ROOT",
    "INTRANET_GENERATION_PROFILE_PATH",
    "INTRANET_OPENCODE_STAGING_ROOT",
    "INTRANET_CONTROL_HOST",
    "OPENCODE_CLI_PATH",
    "OPENCODE_MODEL",
    "OPENCODE_VARIANT",
    "AIAUTOTEST_NODE_PATH",
    "AIAUTOTEST_PLAYWRIGHT_CLI_PATH",
    "AIAUTOTEST_TARGET_BASE_URL",
    "HYBRID_CONTROL_HOST",
    "HYBRID_CONTROL_PORT",
    "HYBRID_CONTROL_PID_PATH",
  ]) delete environment[name];
  Object.assign(environment, {
    INTRANET_INSTANCE_ROOT: temporaryRoot,
    INTRANET_CONTROL_PORT: String(port),
    INTRANET_CONTROL_PID_PATH: pidPath,
    INTRANET_RELEASE_ID: releaseId,
    INTRANET_RELEASE_DIGEST: releaseDigest,
    INTRANET_INSTANCE_ID: instanceId,
    NO_COLOR: "1",
  });

  const child = spawn(process.execPath, [path.join(repositoryRoot, "scripts", "intranet-control-center.mjs")], {
    cwd: repositoryRoot,
    env: environment,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => { stdout = boundedAppend(stdout, chunk); });
  child.stderr.on("data", (chunk) => { stderr = boundedAppend(stderr, chunk); });
  const exitPromise = once(child, "exit");
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exitPromise.catch(() => undefined);
    await rm(temporaryRoot, { recursive: true, force: true });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  await waitFor(async () => {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`control center exited before readiness: ${stderr || stdout}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/server/health`);
      return response.status === 200;
    } catch {
      return false;
    }
  });

  assert.equal(await pathExists(pidPath), true);
  assert.equal((await readFile(pidPath, "utf8")).trim(), String(child.pid));
  await waitFor(() => stdout.includes(`http://127.0.0.1:${port}/intranet`));
  const healthResponse = await fetch(`${baseUrl}/api/server/health`);
  assert.equal(healthResponse.status, 200);
  assert.deepEqual(await healthResponse.json(), {
    schemaVersion: "intranet-server-health.v1",
    ok: true,
    releaseId,
    releaseDigest,
    instanceId,
    pid: child.pid,
    stopping: false,
  });
  for (const asset of ["/intranet", "/assets/intranet-workbench.css", "/assets/intranet-workbench.js"]) {
    const response = await fetch(`${baseUrl}${asset}`);
    assert.equal(response.status, 200, `${asset}: ${await response.text()}`);
  }
  for (const route of [
    "/",
    "/intranet/",
    "/demos/example",
    "/api/jira/issues",
    "/api/defects/push-jira",
    "/assets/intranet-workbench.css/extra",
  ]) {
    const response = await fetch(`${baseUrl}${route}`);
    assert.equal(response.status, 404, `${route}: ${await response.text()}`);
  }
  const wrongStopMethodResponse = await fetch(`${baseUrl}/api/server/stop`);
  assert.equal(wrongStopMethodResponse.status, 404, await wrongStopMethodResponse.text());
  const mismatchedStopResponse = await fetch(`${baseUrl}/api/server/stop`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      schemaVersion: "intranet-server-stop.v1",
      releaseId,
      releaseDigest,
      instanceId: "c".repeat(64),
      pid: child.pid,
    }),
  });
  assert.equal(mismatchedStopResponse.status, 409, await mismatchedStopResponse.text());
  assert.equal(child.exitCode, null);
  assert.equal(await pathExists(pidPath), true);

  const contextHeaders = {
    "X-AIAUTOTEST-PROJECT": "project-local",
    "X-AIAUTOTEST-ACTOR": "local-operator",
  };
  const doctorResponse = await fetch(`${baseUrl}/api/intranet/generation/doctor`, { headers: contextHeaders });
  const doctor = await doctorResponse.json();
  assert.equal(doctorResponse.status, 200, JSON.stringify(doctor));
  assert.equal(doctor.ready, false);
  assert.deepEqual(doctor.blockers, [
    "EXECUTION_PROFILE_NOT_READY",
    "GENERATION_OPENCODE_MODEL_SELECTION_REQUIRED",
  ]);
  assert.equal(doctor.combination, null);
  assert.equal(doctor.supportedCombination, null);
  assert.equal(doctor.doctorReceipt, null);
  assert.equal(doctor.compatibility.status, "revalidation-required");
  assert.equal(Object.hasOwn(doctor.compatibility, "observedVersion"), false);
  assert.equal(doctor.toolAvailable, false);
  assert.equal(doctor.toolStatus, "unavailable");
  assert.deepEqual(doctor.compatibility.missingCapabilities, []);
  assert.deepEqual(doctor.profileBinding, { passedToService: null, loaded: false });
  assert.deepEqual(doctor.recoveryActions.map(({ id }) => id), [
    "verify-generation-profile",
    "revalidate-opencode-capabilities",
    "refresh-readiness",
  ]);
  assert.deepEqual(doctor.profiles, []);

  const executeResponse = await fetch(`${baseUrl}/api/intranet/tasks/AUT-SMOKE/execute`, {
    method: "POST",
    headers: { ...contextHeaders, "Idempotency-Key": "process-smoke-execute" },
  });
  const execute = await executeResponse.json();
  assert.equal(executeResponse.status, 409, JSON.stringify(execute));
  assert.equal(execute.code, "EXECUTION_REQUIRES_PROJECT_RUN");
  const resultsResponse = await fetch(`${baseUrl}/api/intranet/tasks/AUT-SMOKE/results`, { headers: contextHeaders });
  const results = await resultsResponse.json();
  assert.equal(resultsResponse.status, 409, JSON.stringify(results));
  assert.equal(results.code, "RESULTS_REQUIRE_PROJECT_RUN");

  const stopResponse = await fetch(`${baseUrl}/api/server/stop`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      schemaVersion: "intranet-server-stop.v1",
      releaseId,
      releaseDigest,
      instanceId,
      pid: child.pid,
    }),
  });
  assert.equal(stopResponse.status, 200, await stopResponse.text());
  const [exitCode, exitSignal] = await exitPromise;
  assert.equal(exitCode, 0, stderr || stdout);
  assert.equal(exitSignal, null);
  assert.equal(await pathExists(pidPath), false, "governed stop must synchronously remove the pid file");
  for (const guardedPath of guardedWorkspacePaths) {
    assert.equal(await pathExists(guardedPath), false, `process smoke created generated state: ${guardedPath}`);
  }
});

test("a failed intranet start never overwrites another process pid file", { timeout: 10_000 }, async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-control-center-pid-owner-"));
  const pidPath = path.join(temporaryRoot, "control-center.pid");
  const existingOwner = "existing-process-owner";
  const blocker = createServer();
  await new Promise((resolve, reject) => {
    blocker.once("error", reject);
    blocker.listen(0, "127.0.0.1", resolve);
  });
  const { port } = blocker.address();
  await writeFile(pidPath, existingOwner, "utf8");
  t.after(() => new Promise((resolve) => blocker.close(resolve)));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));

  const environment = {
    ...process.env,
    INTRANET_INSTANCE_ROOT: temporaryRoot,
    INTRANET_CONTROL_PORT: String(port),
    INTRANET_CONTROL_PID_PATH: pidPath,
    INTRANET_RELEASE_ID: "intranet-script-core@0.1.0-pid-test",
    INTRANET_RELEASE_DIGEST: "a".repeat(64),
    INTRANET_INSTANCE_ID: "b".repeat(64),
    NO_COLOR: "1",
  };
  delete environment.HYBRID_CONTROL_PORT;
  delete environment.HYBRID_CONTROL_PID_PATH;
  const child = spawn(process.execPath, [path.join(repositoryRoot, "scripts", "intranet-control-center.mjs")], {
    cwd: repositoryRoot,
    env: environment,
    windowsHide: true,
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { stderr = boundedAppend(stderr, chunk); });
  const exitPromise = once(child, "exit");
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exitPromise.catch(() => undefined);
  });

  const [exitCode] = await exitPromise;
  assert.notEqual(exitCode, 0, stderr);
  assert.equal(await readFile(pidPath, "utf8"), existingOwner);
});

test("deterministic Run holds the runtime target lease until the child and post-barrier finish", {
  timeout: 30_000,
}, async (t) => {
  const instanceRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-production-run-target-lease-"));
  t.after(() => rm(instanceRoot, { recursive: true, force: true }));
  const capabilityBindingDigest = "e".repeat(64);
  let leaseHeld = false;
  let leaseAcquireCalls = 0;
  let leaseReleaseCalls = 0;
  let releaseLease;
  const leaseReleased = new Promise((resolve) => { releaseLease = resolve; });
  const resolveTarget = async (input) => ({
    baseURL: "http://127.0.0.1:1",
    environment: {},
    capabilityBindingDigest: input.capabilityBindingDigest,
  });
  resolveTarget.acquireLease = async () => {
    leaseAcquireCalls += 1;
    leaseHeld = true;
    return Object.freeze({
      resolve: resolveTarget,
      async release() {
        leaseReleaseCalls += 1;
        leaseHeld = false;
        releaseLease();
      },
    });
  };
  const runner = createIntranetPlaywrightRunner({
    productRoot: repositoryRoot,
    instanceRoot,
    resolveTarget,
  });
  const specContent = [
    'import { test } from "@playwright/test";',
    'import { writeFile } from "node:fs/promises";',
    'import { loadTestRecords } from "../../src/data/testData";',
    'for (const rec of loadTestRecords("DATA-000001")) test(rec.name, async () => {',
    '  await writeFile("test-results/target-lease-child-started.txt", "started\\n", "utf8");',
    '  await new Promise((resolve) => setTimeout(resolve, 1_000));',
    '});',
    '',
  ].join("\n");
  const record = { name: "lease-record", enabled: true, data: { value: "fixture" } };
  const recordDigest = fixtureDigest(record);
  const selection = {
    order: 0,
    capabilityBindingDigest,
    taskRef: { id: "AUT-000001", version: 1, digest: "a".repeat(64) },
    scriptVersionRef: { id: "SCRIPT-000001", version: 1, digest: "b".repeat(64) },
    profileRef: { id: "PROFILE-000001", version: 1, digest: "c".repeat(64) },
    profileSnapshot: {
      id: "PROFILE-000001",
      projectId: "project-alpha",
      version: 1,
      digest: "c".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    },
    datasetRef: { datasetId: "DATA-000001", version: 1, digest: "d".repeat(64) },
    recordRefs: [{ name: record.name, ordinal: 0, digest: recordDigest }],
    recordSnapshots: [{ name: record.name, ordinal: 0, digest: recordDigest, record }],
    specSnapshot: {
      path: "tests/generated/intranet-target-lease.spec.ts",
      content: specContent,
      digest: fixtureDigest(specContent),
    },
  };
  const selections = [selection];
  const runtimeIdentity = await runner.identity();
  const eligibility = { eligible: true, blockers: [] };
  const policyVersion = "intranet-run-eligibility.v1";
  const runPayload = {
    id: "RUN-TARGET-LEASE",
    projectId: "project-alpha",
    actorId: "local-operator",
    idempotencyKey: "idempotency-run-target-lease",
    policyVersion,
    previewDigest: fixtureDigest({
      projectId: "project-alpha",
      policyVersion,
      selections,
      blockers: eligibility.blockers,
    }),
    selections: structuredClone(selections),
    runtimeIdentity: structuredClone(runtimeIdentity),
    runtimeIdentityDigest: fixtureDigest(runtimeIdentity),
    eligibility,
    createdAt: "2026-08-04T00:00:00.000Z",
  };
  const runIntent = { ...runPayload, digest: fixtureDigest(runPayload) };
  const executePromise = runner.execute({ runIntent, selections });
  const childMarker = path.join(
    instanceRoot,
    ".intranet-runtime",
    "playwright-runs",
    "project-alpha",
    runIntent.id,
    "stage",
    "selection-001",
    "test-results",
    "target-lease-child-started.txt",
  );
  await waitForFixturePath(childMarker);

  let configurationSettled = false;
  const configurePromise = (async () => {
    if (leaseHeld) await leaseReleased;
    configurationSettled = true;
  })();
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(configurationSettled, false, "configure must wait while the Run child can affect the SUT");

  const result = await executePromise;
  await configurePromise;
  assert.equal(result.status, "passed");
  assert.equal(configurationSettled, true);
  assert.equal(leaseAcquireCalls, 1);
  assert.equal(leaseReleaseCalls, 1);
});

test("production workbench exposes the deployment-configured OpenCode runtime and reviewed profiles", async (t) => {
  const productRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-production-product-"));
  const instanceRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-production-instance-"));
  t.after(() => rm(productRoot, { recursive: true, force: true }));
  t.after(() => rm(instanceRoot, { recursive: true, force: true }));
  const env = { INTRANET_OPENCODE_RUNTIME_CONFIG: "target-local.json" };
  const combination = {
    openCodeVersion: "1.18.9",
    nodeVersion: "24.14.1",
    playwrightVersion: "1.61.0",
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    cliContractVersion: "opencode-run-json-v1",
    roleContractVersion: "playwright-opencode-subagents-v1",
    promptPolicyVersion: "mvp1-opencode-prompt-v1",
  };
  const doctorReceipt = { id: "DOCTOR-RUNTIME-0001", digest: "d".repeat(64) };
  const generationProfiles = [{
    id: "PROFILE-000001",
    projectId: "project-local",
    version: 1,
    digest: "a".repeat(64),
    reviewStatus: "approved",
    targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
    secretRefs: [],
  }];
  const resolvedSensitiveValues = Object.freeze(["resolved-target-secret-sentinel"]);
  let received;
  let receivedRunner;
  const resolveExecutionTarget = async () => ({ baseURL: "http://127.0.0.1:4173", environment: {} });

  const workbench = await createIntranetProductionWorkbench({
    productRoot,
    instanceRoot,
    env,
    runtimeFactory: async (options) => {
      received = options;
      return {
        scriptDevelopment: {
          async doctor() {
            return {
              ok: true,
              ready: true,
              blockers: [],
              combination,
              supportedCombination: combination,
              doctorReceipt,
            };
          },
          async develop() {
            throw new Error("not exercised");
          },
          async validate() {
            throw new Error("not exercised");
          },
        },
        generationProfiles,
        resolvedSensitiveValues,
        resolveExecutionTarget,
      };
    },
    runnerFactory: async (options) => {
      receivedRunner = options;
      return {
        async identity() { return {}; },
        async execute() { throw new Error("not exercised"); },
        async readArtifact() { throw new Error("not exercised"); },
      };
    },
  });
  const http = createIntranetWorkbenchHttp({ workbench });
  const server = createServer(http.handle);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();

  const response = await fetch(`http://127.0.0.1:${port}/api/intranet/generation/doctor`, {
    headers: {
      "X-AIAUTOTEST-PROJECT": "project-local",
      "X-AIAUTOTEST-ACTOR": "local-operator",
    },
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.ready, true, JSON.stringify(body));
  assert.deepEqual(body.combination, combination);
  assert.deepEqual(body.profiles, generationProfiles.map(({ projectId: _projectId, ...profile }) => profile));
  assert.equal(JSON.stringify(body).includes("resolved-target-secret-sentinel"), false);
  assert.equal(received.workspaceRoot, productRoot);
  assert.equal(received.productRoot, productRoot);
  assert.equal(received.instanceRoot, undefined);
  assert.equal(received.env, env);
  assert.equal(receivedRunner.productRoot, productRoot);
  assert.equal(receivedRunner.instanceRoot, instanceRoot);
  assert.equal(receivedRunner.env, env);
  assert.equal(receivedRunner.resolveTarget, resolveExecutionTarget);

  const productionSource = await readFile(
    path.join(repositoryRoot, "scripts", "lib", "intranet-production-workbench.mjs"),
    "utf8",
  );
  assert.match(productionSource, /sensitiveValues:\s*sessionSensitiveValues/);
  assert.match(productionSource, /runAuthorization:\s*runtime\.runAuthorization/);
});

test("production workbench scans generated content against target values added after reconfiguration", async (t) => {
  const productRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-sensitive-product-"));
  const instanceRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-sensitive-instance-"));
  t.after(() => rm(productRoot, { recursive: true, force: true }));
  t.after(() => rm(instanceRoot, { recursive: true, force: true }));
  const generationProfile = {
    id: "PROFILE-000001",
    projectId: "project-local",
    version: 1,
    digest: "a".repeat(64),
    reviewStatus: "approved",
    targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
    secretRefs: [],
  };
  const combination = { provider: "fixture", model: "fixture/model" };
  const doctorPayload = {
    schemaVersion: "intranet-opencode-doctor.v1",
    status: "passed",
    combinationDigest: "c".repeat(64),
    authentication: "passed",
    tooling: "passed",
    proofDecisionId: "FIXTURE-PROOF-0001",
    proofDecisionDigest: "1".repeat(64),
    cliDigest: "2".repeat(64),
    argsContractDigest: "3".repeat(64),
    mcpConfigDigest: "4".repeat(64),
    promptPolicyDigest: "5".repeat(64),
    stagingContractDigest: "6".repeat(64),
    fixtureRef: { id: "FIXTURE-NEUTRAL-0001", digest: "7".repeat(64) },
    roleDefinitions: [],
  };
  const doctorReceipt = { ...doctorPayload, digest: fixtureDigest(doctorPayload) };
  let resolvedSensitiveValues = ["initial-sensitive-sentinel"];
  const runtime = {
    generationProfiles: [generationProfile],
    get resolvedSensitiveValues() {
      return Object.freeze([...resolvedSensitiveValues]);
    },
    scriptDevelopment: {
      async configureTarget() {
        resolvedSensitiveValues = ["new-target-sensitive-sentinel"];
      },
      async getTargetConfiguration() {
        return {
          targetClass: "neutral-loopback",
          editable: true,
          persistence: "service-session",
          baseUrl: "http://127.0.0.1:4323",
        };
      },
      async doctor() {
        return {
          ready: true,
          blockers: [],
          combination,
          supportedCombination: combination,
          doctorReceipt,
        };
      },
      async develop() {
        const output = fixtureCandidateOutput();
        const leakedSpec = `${output.spec.content}// new-target-sensitive-sentinel\n`;
        return {
          ...output,
          spec: { ...output.spec, content: leakedSpec },
          files: [{ ...output.files[0], content: leakedSpec }],
        };
      },
      async validate() {
        throw new Error("not exercised");
      },
    },
  };
  const workbench = await createIntranetProductionWorkbench({
    productRoot,
    instanceRoot,
    env: {},
    runtimeFactory: async () => runtime,
  });
  const context = { projectId: "project-local", actorId: "local-operator" };
  await workbench.configureGenerationTarget({
    context: { ...context, idempotencyKey: "sensitive-reconfigure" },
    baseUrl: "http://127.0.0.1:4323",
  });
  const { task } = await workbench.createTask({
    context: { ...context, idempotencyKey: "sensitive-create-task" },
    title: "Reject newly resolved target material",
    scenario: "A generated candidate must not persist target-sensitive values.",
  });
  const { dataset } = await workbench.saveDataset({
    context: { ...context, idempotencyKey: "sensitive-create-dataset" },
    name: "sensitive-records",
    jsonText: JSON.stringify({ records: [{ name: "one", data: { label: "ready" } }] }),
  });
  const { task: boundTask } = await workbench.bindDataset({
    context: { ...context, idempotencyKey: "sensitive-bind-dataset" },
    taskId: task.id,
    expectedTaskVersion: task.version,
    datasetId: dataset.id,
    datasetVersion: dataset.version,
    datasetDigest: dataset.digest,
  });

  await assert.rejects(
    workbench.generateScriptCandidate({
      context: { ...context, idempotencyKey: "sensitive-generate" },
      taskId: boundTask.id,
      expectedTaskVersion: boundTask.version,
      expectedTaskDigest: boundTask.digest,
      profileRef: {
        id: generationProfile.id,
        version: generationProfile.version,
        digest: generationProfile.digest,
      },
    }),
    (error) => error?.code === "GENERATION_SENSITIVE_CONTENT_REJECTED"
      && error?.details?.blockers?.includes("RESOLVED_SENSITIVE_VALUE"),
  );
});

async function prepareOfflineProductionRuntime(t) {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-production-runtime-fixture-"));
  const productRoot = path.join(temporaryRoot, "product");
  const stagingRoot = path.join(temporaryRoot, "staging");
  const fakeCliPath = path.join(temporaryRoot, "opencode-fixture.mjs");
  await materializeOfflineProductRoot(productRoot);
  await copyFile(
    path.join(repositoryRoot, "tests-node", "fixtures", "intranet-opencode-runtime-fake-cli.mjs"),
    fakeCliPath,
  );
  const playwrightCliPath = path.join(productRoot, "node_modules", "@playwright", "test", "cli.js");
  await mkdir(stagingRoot, { recursive: true });
  const env = {
    ...process.env,
    INTRANET_OPENCODE_STAGING_ROOT: stagingRoot,
    OPENCODE_CLI_PATH: fakeCliPath,
    AIAUTOTEST_NODE_PATH: process.execPath,
    AIAUTOTEST_PLAYWRIGHT_CLI_PATH: playwrightCliPath,
    FIXTURE_BASE_URL: "http://127.0.0.1:4173",
    FIXTURE_MODEL_ENDPOINT_HOST: "model-gateway.fixture.internal",
    INTRANET_BINDING_MAC_KEY: "fixture binding mac key with at least 32 bytes 0001",
    INTRANET_RELEASE_DIGEST: "a".repeat(64),
    OPENCODE_AUTH_CONTENT: '{"fixture-provider":{"type":"api","key":"provider-secret"}}',
  };
  const inputFile = path.join(temporaryRoot, "generation-onboarding-input.json");
  await writeFile(inputFile, `${JSON.stringify(createOfflineGenerationOnboardingInput(), null, 2)}\n`, "utf8");
  const planned = await planGenerationOnboarding({
    releaseRoot: productRoot,
    releaseDigest: env.INTRANET_RELEASE_DIGEST,
    inputFile,
    outputRoot: path.join(temporaryRoot, "generation-plans"),
  });
  const sealed = await sealGenerationOnboarding({
    releaseRoot: productRoot,
    releaseDigest: env.INTRANET_RELEASE_DIGEST,
    planFile: planned.planPath,
    confirmReviewDigest: planned.reviewDigest,
    outputRoot: path.join(temporaryRoot, "generation-seals"),
    env,
  });
  env.INTRANET_GENERATION_PROFILE_PATH = sealed.profilePath;
  const harness = createOfflineRuntimeProcessHarness({ fakeCliPath, playwrightCliPath });
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  return {
    env,
    harness,
    productRoot,
    runtimeFactory: ({ workspaceRoot, env: runtimeEnv }) => createInstalledOpenCodeRuntime({
      workspaceRoot,
      env: runtimeEnv,
      runProcess: harness.runProcess,
    }),
  };
}

async function materializeOfflineProductRoot(productRoot) {
  const productFiles = [
    "package.json",
    "config/intranet-opencode-supported-combinations.json",
    "config/intranet-opencode/opencode.json.template",
    "config/intranet-opencode/bin/intranet-windows-job-runner.cs",
    "config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex",
    "config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json",
    "config/intranet-opencode/bin/playwright-mcp-launcher.mjs",
    "config/intranet-opencode/prompts/playwright-test-planner.md",
    "config/intranet-opencode/prompts/playwright-test-generator.md",
    "config/intranet-opencode/prompts/playwright-test-healer.md",
    "config/intranet-opencode/seed/manifest.json",
    "config/intranet-opencode/seed/tests/seed.spec.ts",
    "src/data/testData.ts",
    "node_modules/@playwright/test/cli.js",
    "node_modules/@playwright/test/index.js",
    "node_modules/@playwright/test/package.json",
    "node_modules/playwright/lib/transform/babelBundle.js",
    "node_modules/playwright/package.json",
  ];
  for (const relativePath of productFiles) {
    const destination = path.join(productRoot, ...relativePath.split("/"));
    await mkdir(path.dirname(destination), { recursive: true });
    await copyFile(path.join(repositoryRoot, ...relativePath.split("/")), destination);
  }
}

function createOfflineGenerationOnboardingInput() {
  const targetRef = { kind: "neutral-target", id: "TARGET-000001" };
  const credentialRef = { kind: "opencode-auth", id: "fixture-credential" };
  const modelEndpointPolicyRef = { id: "ENDPOINT-POLICY-000001", digest: "9".repeat(64) };
  return {
    schemaVersion: "intranet-generation-onboarding-input.v2",
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    generationProfile: {
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 2,
      targetRef: structuredClone(targetRef),
      secretRefs: [],
    },
    targetBinding: {
      id: "TARGET-BINDING-000001",
      version: 2,
      targetClass: "neutral-loopback",
      targetRef: structuredClone(targetRef),
      baseUrlRef: "FIXTURE_BASE_URL",
      hostnameApprovalRef: null,
      bindingMacKeyRef: "INTRANET_BINDING_MAC_KEY",
      credentialRef: structuredClone(credentialRef),
      modelTransport: {
        endpointHostRef: "FIXTURE_MODEL_ENDPOINT_HOST",
        gatewayUrlRef: null,
        httpProxyRef: null,
        httpsProxyRef: null,
        noProxyRef: null,
        nodeExtraCaCertRef: null,
      },
      browserTransport: { strategy: "direct", proxyRef: null },
      networkPolicyRef: null,
      modelEndpointPolicyRef: structuredClone(modelEndpointPolicyRef),
    },
  };
}

function createOfflineRuntimeProcessHarness({ fakeCliPath, playwrightCliPath }) {
  const rootSessions = new Map();
  const calls = [];
  let generationContract = null;
  let generationRequest = null;
  const runProcess = async (options) => {
    const kind = offlineInvocationKind(options, playwrightCliPath);
    const generationRole = kind === "generation"
      ? offlineGenerationRoleForInvocation(options)
      : null;
    calls.push({ generationRole, kind, options });
    const sessionId = kind === "delete"
      ? options.args[3]
      : kind === "export"
        ? options.args[2]
        : null;
    if (kind === "preflight" || kind === "generation") {
      const titleIndex = options.args.indexOf("--title");
      const id = kind === "preflight" ? "ses_fixture_preflight" : "ses_fixture_parent";
      if (!rootSessions.has(id) || titleIndex !== -1) {
        rootSessions.set(id, {
          id,
          title: titleIndex === -1 ? "" : options.args[titleIndex + 1],
          updated: 2,
          created: 1,
          projectId: "fixture-project",
          directory: options.cwd,
        });
      }
      if (kind === "generation") {
        generationContract = mergeOfflineGenerationContract({
          current: generationContract,
          prompt: options.stdin,
        });
        generationRequest ||= offlineRequestFromRolePrompt(options.stdin);
      }
    }
    let result;
    if (kind === "node-version") {
      result = offlineOutput(`v${process.versions.node}\n`);
    } else if (kind === "playwright-version") {
      result = offlineOutput("Version 1.61.0\n");
    } else if (kind === "playwright-list") {
      const seedName = path.posix.basename(generationContract?.seedFile || "tests/seed.spec.ts");
      const specName = path.posix.basename(generationContract?.specFile || "tests/generated/AUT-000001.spec.ts");
      result = offlineOutput([
        "Listing tests:",
        `  [chromium] › ${seedName}:4:3 › Test group › seed`,
        `  [chromium] › generated/${specName}:6:3 › frozen neutral behavior neutral`,
        "Total: 2 tests in 2 files",
        "",
      ].join("\n"));
    } else if (kind === "playwright-json-validation") {
      result = offlineOutput(`${JSON.stringify(await offlinePlaywrightJsonReport({
        generationContract,
        generationRequest,
        options,
      }))}\n`);
    } else if (kind === "session-list") {
      result = offlineOutput(`${JSON.stringify([...rootSessions.values()])}\n`);
    } else {
      result = await executeOfflineFakeCli({
        fakeCliPath,
        options: kind === "export" && generationContract
          ? {
              ...options,
              env: {
                ...options.env,
                AIAUTOTEST_FIXTURE_CONTRACT_JSON: JSON.stringify(generationContract),
              },
            }
          : options,
      });
    }
    if (kind === "playwright-json-validation" && options.env.PLAYWRIGHT_JSON_OUTPUT_FILE) {
      await mkdir(path.dirname(options.env.PLAYWRIGHT_JSON_OUTPUT_FILE), { recursive: true });
      await writeFile(options.env.PLAYWRIGHT_JSON_OUTPUT_FILE, result.stdout, "utf8");
    }
    if (kind === "delete" && new RegExp(`Session ${escapeRegExp(sessionId)} deleted`, "i").test(result.stdout)) {
      rootSessions.delete(sessionId);
    }
    return result;
  };
  return { calls, runProcess };
}

function offlineInvocationKind(options, playwrightCliPath) {
  const args = options.args;
  if (options.command === process.execPath && args.length === 1 && args[0] === "--version") {
    return "node-version";
  }
  if (
    options.command === process.execPath
    && args.length === 2
    && args[0] === playwrightCliPath
    && args[1] === "--version"
  ) return "playwright-version";
  if (
    options.command === process.execPath
    && args.length === 5
    && args[0] === playwrightCliPath
    && args[1] === "test"
    && args[2] === "--list"
    && args[3] === "--config"
    && args[4] === "playwright.config.ts"
  ) return "playwright-list";
  if (
    options.command === process.execPath
    && args.length === 11
    && args[0] === playwrightCliPath
    && args[1] === "test"
    && args[3] === "--project"
    && args[4] === "chromium"
    && args[5] === "--workers"
    && args[6] === "1"
    && args[7] === "--config"
    && args[8] === "playwright.config.ts"
    && args[9] === "--reporter"
    && args[10] === "json"
  ) return "playwright-json-validation";
  if (args[0] === "--pure" && args[1] === "export") return "export";
  if (args[0] === "--pure" && args[1] === "session" && args[2] === "list") return "session-list";
  if (args[0] === "--pure" && args[1] === "session" && args[2] === "delete") return "delete";
  if (args[0] === "--pure" && args[1] === "run") {
    const commandIndex = args.indexOf("--command");
    return args[commandIndex + 1] === "intranet-opencode-capability-probe"
      ? "preflight"
      : "generation";
  }
  return "opencode";
}

function offlineGenerationRoleForInvocation(options) {
  const commandIndex = options.args.indexOf("--command");
  const command = commandIndex === -1 ? "" : options.args[commandIndex + 1];
  return {
    "intranet-playwright-plan": "planner",
    "intranet-playwright-generate": "generator",
    "intranet-playwright-heal": "healer",
  }[command] || null;
}

function mergeOfflineGenerationContract({ current, prompt }) {
  const source = String(prompt || "");
  const match = (pattern) => source.match(pattern)?.[1];
  return {
    ...(current || {}),
    ...(match(/\bseedFile "([^"]+)"/) ? { seedFile: match(/\bseedFile "([^"]+)"/) } : {}),
    ...(match(/"(plans\/[^"]+\.plan\.md)"/) ? { planFile: match(/"(plans\/[^"]+\.plan\.md)"/) } : {}),
    ...(match(/"(tests\/generated\/[^"]+\.spec\.ts)"/) ? { specFile: match(/"(tests\/generated\/[^"]+\.spec\.ts)"/) } : {}),
  };
}

function offlineRequestFromRolePrompt(prompt) {
  const marker = "GOVERNED_INPUT_JSON:";
  const index = String(prompt || "").lastIndexOf(marker);
  if (index === -1) return null;
  try {
    return { frozenInput: JSON.parse(String(prompt).slice(index + marker.length).trim()) };
  } catch {
    return null;
  }
}

async function offlinePlaywrightJsonReport({ generationContract, generationRequest, options }) {
  const specFile = String(
    generationContract?.specFile || "tests/generated/AUT-000001.spec.ts",
  ).replaceAll("\\", "/");
  const specSource = await readFile(path.join(options.cwd, ...specFile.split("/")), "utf8");
  const nonExecuting = /\bfixme\b/.test(specSource);
  const enabledRecords = (generationRequest?.frozenInput?.dataset?.records || [])
    .filter((record) => record?.enabled !== false);
  const reportedSpecFile = specFile.startsWith("tests/")
    ? specFile.slice("tests/".length)
    : specFile;
  return {
    config: {
      projects: [{
        id: "chromium",
        name: "chromium",
        outputDir: path.join(options.cwd, "test-results"),
        retries: 0,
        repeatEach: 1,
      }],
    },
    suites: [{
      title: path.posix.basename(specFile),
      suites: [],
      specs: enabledRecords.map((record, index) => ({
        id: `offline-${index}`,
        title: `neutral status ${record.name}`,
        file: reportedSpecFile,
        ok: true,
        tests: [{
          projectId: "chromium",
          projectName: "chromium",
          expectedStatus: nonExecuting ? "skipped" : "passed",
          status: nonExecuting ? "skipped" : "expected",
          annotations: nonExecuting ? [{ type: "fixme" }] : [],
          results: [{
            retry: 0,
            status: nonExecuting ? "skipped" : "passed",
            annotations: nonExecuting ? [{ type: "fixme" }] : [],
            errors: [],
          }],
        }],
      })),
    }],
    errors: [],
    stats: {
      expected: nonExecuting ? 0 : enabledRecords.length,
      skipped: nonExecuting ? enabledRecords.length : 0,
      unexpected: 0,
      flaky: 0,
    },
  };
}

function executeOfflineFakeCli({ fakeCliPath, options }) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [fakeCliPath, ...options.args],
      {
        cwd: options.cwd,
        env: { ...process.env, ...options.env },
        timeout: options.timeoutMs,
        windowsHide: true,
        maxBuffer: Math.max(options.maxStdoutBytes || 1024 * 1024, options.maxStderrBytes || 1024 * 1024),
      },
      (error, stdout, stderr) => {
        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          reject(error);
          return;
        }
        resolve({
          exitCode: 0,
          exitSignal: null,
          stdout,
          stderr,
          stdoutBytes: Buffer.byteLength(stdout),
          stderrBytes: Buffer.byteLength(stderr),
        });
      },
    );
    if (options.stdin === undefined) child.stdin.end();
    else child.stdin.end(options.stdin, "utf8");
  });
}

function offlineOutput(stdout) {
  return {
    exitCode: 0,
    exitSignal: null,
    stdout,
    stderr: "",
    stdoutBytes: Buffer.byteLength(stdout),
    stderrBytes: 0,
  };
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function officialFixturePlanContent() {
  return [
    "# Neutral behavior plan",
    "",
    "## Application Overview",
    "",
    "One governed Playwright scenario generated from the frozen AutomationTask.",
    "",
    "## Test Scenarios",
    "",
    "### 1. Neutral behavior",
    "",
    "**Seed:** `tests/seed.spec.ts`",
    "",
    "#### 1.1. Neutral behavior",
    "",
    "**File:** `tests/generated/AUT-000001.spec.ts`",
    "",
    "**Steps:**",
    "  1. Navigate through the governed seed setup.",
    "    - expect: The reviewed neutral behavior is available.",
    "  2. -",
    "    - expect: The generated assertion reads expected values from rec.data.",
    "",
  ].join("\n");
}

function fixtureCandidateOutput() {
  const specContent = [
    'import { test, expect } from "@playwright/test";',
    'import { loadTestRecords } from "../../src/data/testData";',
    "",
    'const records = loadTestRecords("DATA-000001");',
    "for (const rec of records) {",
    '  test("neutral status " + rec.name, async ({ page }) => {',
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
    plan: { path: "plans/AUT-000001.plan.md", content: "# Neutral generation plan" },
    spec: { path: "tests/generated/AUT-000001.spec.ts", content: specContent },
    files: [{ path: "tests/generated/AUT-000001.spec.ts", content: specContent }],
    logSummary: [
      { role: "planner", code: "ROLE_COMPLETED" },
      { role: "generator", code: "ROLE_COMPLETED" },
      { role: "healer", code: "ROLE_COMPLETED" },
    ],
  };
}

async function snapshotRegularTree(rootPath) {
  const snapshot = {};
  const visit = async (directoryPath) => {
    const entries = await readdir(directoryPath, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const absolutePath = path.join(directoryPath, entry.name);
      const relativePath = path.relative(rootPath, absolutePath).replaceAll("\\", "/");
      if (entry.isDirectory()) {
        await visit(absolutePath);
      } else if (entry.isFile()) {
        snapshot[relativePath] = (await readFile(absolutePath)).toString("base64");
      } else {
        snapshot[relativePath] = `<${entry.isSymbolicLink() ? "link" : "special"}>`;
      }
    }
  };
  await visit(rootPath);
  return snapshot;
}

function fixtureDigest(value) {
  return createHash("sha256").update(fixtureCanonicalJson(value)).digest("hex");
}

function rawFixtureDigest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function fixtureCanonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(fixtureCanonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${fixtureCanonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

async function waitForFixturePath(filePath, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await access(filePath);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
  throw new Error(`fixture path was not created: ${filePath}`);
}

async function reserveLoopbackPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

async function pathExists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function waitFor(predicate, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`condition was not satisfied within ${timeoutMs}ms`);
}

function boundedAppend(current, chunk) {
  const next = current + String(chunk);
  return next.length <= 64 * 1024 ? next : next.slice(-64 * 1024);
}
