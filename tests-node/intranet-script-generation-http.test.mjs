import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir as fsMkdir, mkdtemp, readFile, readdir, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  classifyGenerationSpecExecution,
  createOpenCodeGenerationAdapter as createRawOpenCodeGenerationAdapter,
  deriveExpectedMcpSetupBinding,
  digestGenerationCombination,
  readOfficialPlaywrightRoleDefinitions,
  resolveDoctorCapabilityBindingDigest,
  validateGenerationTranscriptReceipt,
} from "../scripts/lib/intranet-opencode-generation.mjs";
import {
  computeOfficialRoleHarnessBindingDigest,
  createManagedOfficialRoleHarness,
  sealOfficialRoleDoctorReceipt,
} from "../scripts/lib/intranet-opencode-role-harness.mjs";
import { createIntranetWorkbench } from "../scripts/lib/intranet-workbench.mjs";
import { createIntranetWorkbenchHttp } from "../scripts/lib/intranet-workbench-http.mjs";

const projectHeaders = {
  "Content-Type": "application/json",
  "X-AIAUTOTEST-PROJECT": "project-local",
  "X-AIAUTOTEST-ACTOR": "local-operator",
};
const frozenOfficialRoleDefinitions = Object.freeze([
  Object.freeze({
    role: "planner",
    path: "config/intranet-opencode/prompts/playwright-test-planner.md",
    digest: "482853e4ebeb3c5df3c839738902b7879bc5689663d27055966cd1c1115c01cf",
    bytes: 1796,
  }),
  Object.freeze({
    role: "generator",
    path: "config/intranet-opencode/prompts/playwright-test-generator.md",
    digest: "e2786b54d14cad61696949bdd2d4e6e8779bf1e78088fd0bdd5553fada4db41a",
    bytes: 2391,
  }),
  Object.freeze({
    role: "healer",
    path: "config/intranet-opencode/prompts/playwright-test-healer.md",
    digest: "a564d2d4c5a55ec8cc7cd8f7135a1d67f198ee0bd0226ea3800b61c7a44a60ae",
    bytes: 2374,
  }),
]);

function createOpenCodeGenerationAdapter(options = {}) {
  return createRawOpenCodeGenerationAdapter({
    ...options,
    trustedReceiptBinding: options.trustedReceiptBinding
      ?? (options.doctorReceipt ? fixtureTrustedReceiptBinding(options.doctorReceipt) : undefined),
  });
}

test("official Playwright role definitions are read-only regular files with frozen SHA-256 identities", async () => {
  const definitions = await readOfficialPlaywrightRoleDefinitions({ workspaceRoot: path.resolve(".") });

  assert.deepEqual(definitions.map(({ role, path: rolePath }) => [role, rolePath]), [
    ["planner", "config/intranet-opencode/prompts/playwright-test-planner.md"],
    ["generator", "config/intranet-opencode/prompts/playwright-test-generator.md"],
    ["healer", "config/intranet-opencode/prompts/playwright-test-healer.md"],
  ]);
  assert.equal(definitions.every(({ digest, bytes }) => /^[a-f0-9]{64}$/.test(digest) && bytes > 0), true);
  assert.deepEqual(definitions, frozenOfficialRoleDefinitions);
});

test("doctor receipts fail closed for missing, auth, tooling, combination, and role-definition verdicts", async () => {
  const combination = fixtureCombination();
  const cases = [
    [undefined, "GENERATION_DOCTOR_RECEIPT_MISSING"],
    [{ authentication: "failed" }, "GENERATION_AUTHENTICATION_FAILED"],
    [{ tooling: "failed" }, "GENERATION_TOOLING_NOT_READY"],
    [{ combinationDigest: "f".repeat(64) }, "GENERATION_DOCTOR_COMBINATION_MISMATCH"],
    [{ roleDefinitions: [] }, "GENERATION_ROLE_DEFINITION_INVALID"],
  ];
  let processCalls = 0;

  for (const [receiptOverride, expectedBlocker] of cases) {
    const adapter = createOpenCodeGenerationAdapter({
      supportedCombination: combination,
      configuration: combination,
      ...(receiptOverride === undefined
        ? {}
        : { doctorReceipt: fixtureDoctorReceipt(combination, receiptOverride) }),
      now: () => "2026-07-28T12:01:00.000Z",
      processHarness: {
        async run() {
          processCalls += 1;
          return fixtureRoleOutput();
        },
      },
    });
    const diagnosis = await adapter.doctor();

    assert.equal(diagnosis.ready, false);
    assert.equal(diagnosis.blockers.includes(expectedBlocker), true, JSON.stringify(diagnosis));
    await assert.rejects(
      adapter.develop({}),
      (error) => (
        error.code === "GENERATION_CONFIGURATION_BLOCKED"
        && error.details.blockers.includes(expectedBlocker)
      ),
    );
  }
  assert.equal(processCalls, 0);
});

test("OpenCode version metadata is optional and never gates generation", async () => {
  const supportedCombination = fixtureCombination();
  delete supportedCombination.openCodeVersion;
  delete supportedCombination.openCodeVersionPolicy;
  const configuration = { ...supportedCombination };
  const adapter = createRawOpenCodeGenerationAdapter({
    supportedCombination,
    configuration,
    requireDoctorReceipt: false,
    processHarness: { async run() { return fixtureRoleOutput(); } },
  });

  const diagnosis = await adapter.doctor();

  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis));
  assert.equal(diagnosis.blockers.some((blocker) => blocker.includes("VERSION")), false);
  assert.equal(Object.hasOwn(diagnosis.combination, "openCodeVersion"), false);
  assert.equal(Object.hasOwn(diagnosis.supportedCombination, "openCodeVersionPolicy"), false);
});

test("placeholder provider or model blocks generation before a process starts or a candidate exists", async (t) => {
  let processCalls = 0;
  const supportedCombination = {
    openCodeVersion: "0.0.0-fixture",
    nodeVersion: process.versions.node,
    playwrightVersion: "1.61.0",
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    cliContractVersion: "opencode-json-v1",
    roleContractVersion: "playwright-planner-generator-healer-v1",
    promptPolicyVersion: "mvp1-prompt-v1",
  };
  const configuration = {
    ...supportedCombination,
    provider: "placeholder",
    model: "TODO",
  };
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination,
    configuration,
    doctorReceipt: fixtureDoctorReceipt(configuration),
    processHarness: {
      async run() {
        processCalls += 1;
        throw new Error("a blocked generation must not start a process");
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    }],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-blocked-placeholder-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: {
        id: "PROFILE-000001",
        version: 1,
        digest: "a".repeat(64),
      },
    }),
  });
  const candidates = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions`,
    { headers: projectHeaders },
  );

  assert.deepEqual([generated.status, generated.body.code], [409, "GENERATION_CONFIGURATION_BLOCKED"]);
  assert.deepEqual(generated.body.details.blockers, [
    "GENERATION_MODEL_PLACEHOLDER",
    "GENERATION_PROVIDER_PLACEHOLDER",
  ]);
  assert.equal(processCalls, 0);
  assert.equal(candidates.status, 200);
  assert.deepEqual(candidates.body.scriptVersions, []);
});

test("an expired doctor receipt blocks generation before a process starts", async (t) => {
  let processCalls = 0;
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination, {
      verifiedAt: "2026-07-28T12:00:00.000Z",
      expiresAt: "2026-07-28T12:05:00.000Z",
    }),
    now: () => "2026-07-28T12:05:00.000Z",
    processHarness: {
      async run() {
        processCalls += 1;
        throw new Error("an expired diagnosis must not start a process");
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const doctor = await requestJson(harness.url, "/api/intranet/generation/doctor", {
    headers: projectHeaders,
  });
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-expired-doctor-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const candidates = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions`,
    { headers: projectHeaders },
  );

  assert.equal(doctor.status, 200);
  assert.equal(doctor.body.ready, false);
  assert.deepEqual(doctor.body.blockers, ["GENERATION_DIAGNOSTIC_EXPIRED"]);
  assert.deepEqual([generated.status, generated.body.code], [409, "GENERATION_CONFIGURATION_BLOCKED"]);
  assert.deepEqual(generated.body.details.blockers, ["GENERATION_DIAGNOSTIC_EXPIRED"]);
  assert.equal(processCalls, 0);
  assert.deepEqual(candidates.body.scriptVersions, []);
});

test("doctor receipt binds the proof decision, toolchain contracts, and neutral fixture before spawn", async () => {
  const combination = fixtureCombination();
  const invalidReceipts = [
    { schemaVersion: "wrong-schema" },
    { proofDecisionId: "https://forbidden.example/proof" },
    { proofDecisionDigest: "not-a-sha256" },
    { cliDigest: "not-a-sha256" },
    { argsContractDigest: "not-a-sha256" },
    { mcpConfigDigest: "not-a-sha256" },
    { promptPolicyDigest: "not-a-sha256" },
    { stagingContractDigest: "not-a-sha256" },
    { fixtureRef: { id: "neutral-interaction-v1", digest: "not-a-sha256" } },
    { fixtureRef: { id: "neutral-interaction-v1", digest: "9".repeat(64), extra: "forbidden" } },
    { verifiedAt: "July 28, 2026 12:00:00 UTC" },
    { verifiedAt: "2098-01-01T00:00:00.000Z", expiresAt: "2099-01-01T00:00:00.000Z" },
  ];
  let processCalls = 0;

  for (const override of invalidReceipts) {
    const adapter = createOpenCodeGenerationAdapter({
      supportedCombination: combination,
      configuration: combination,
      doctorReceipt: fixtureDoctorReceipt(combination, override),
      processHarness: {
        async run() {
          processCalls += 1;
          throw new Error("an invalid receipt must not start a process");
        },
      },
    });

    const doctor = await adapter.doctor();
    assert.equal(doctor.ready, false);
    assert.ok(doctor.blockers.includes("GENERATION_DOCTOR_RECEIPT_INVALID"));
    await assert.rejects(
      adapter.develop({}),
      (error) => error?.code === "GENERATION_CONFIGURATION_BLOCKED"
        && error?.details?.blockers?.includes("GENERATION_DOCTOR_RECEIPT_INVALID"),
    );
  }

  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: { async run() { throw new Error("not needed"); } },
  });
  const doctor = await adapter.doctor();
  assert.equal(doctor.ready, true);
  assert.deepEqual(doctor.doctorReceipt.fixtureRef, {
    id: "neutral-interaction-v1",
    digest: "9eb062856f6cbc47a36eafbf47ebcb39ebff35990646070f3a7de676ad80b0c0",
  });
  assert.equal(doctor.doctorReceipt.proofDecisionId, "OFFLINE-FIXTURE-NOT-AUTHORIZATION");
  assert.equal(doctor.doctorReceipt.proofDecisionDigest, "a".repeat(64));
  assert.equal(doctor.doctorReceipt.cliDigest, "4".repeat(64));
  assert.equal(processCalls, 0);
});

test("a valid-looking doctor receipt is blocked unless it matches an independently trusted proof binding", async () => {
  const combination = fixtureCombination();
  const doctorReceipt = fixtureDoctorReceipt(combination);
  let processCalls = 0;
  const processHarness = {
    async run() {
      processCalls += 1;
      return fixtureRoleOutput();
    },
  };
  const unbound = createRawOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt,
    processHarness,
  });
  const mismatched = createRawOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt,
    trustedReceiptBinding: fixtureTrustedReceiptBinding({
      ...doctorReceipt,
      capabilityBindingDigest: "f".repeat(64),
    }),
    processHarness,
  });

  const unboundDiagnosis = await unbound.doctor();
  const mismatchedDiagnosis = await mismatched.doctor();
  assert.equal(unboundDiagnosis.ready, false);
  assert.ok(unboundDiagnosis.blockers.includes("GENERATION_DOCTOR_TRUST_BINDING_MISSING"));
  assert.equal(mismatchedDiagnosis.ready, false);
  assert.ok(mismatchedDiagnosis.blockers.includes("GENERATION_DOCTOR_TRUST_BINDING_MISMATCH"));
  await assert.rejects(unbound.develop({}), (error) => error.code === "GENERATION_CONFIGURATION_BLOCKED");
  await assert.rejects(mismatched.develop({}), (error) => error.code === "GENERATION_CONFIGURATION_BLOCKED");
  assert.equal(processCalls, 0);
});

test("a legacy doctor receipt cannot retain its capability digest while drifting a trusted stable field", async () => {
  const combination = fixtureCombination();
  const trustedReceipt = fixtureDoctorReceipt(combination);
  const driftedReceipt = {
    ...trustedReceipt,
    cliDigest: "e".repeat(64),
  };
  let processCalls = 0;
  const adapter = createRawOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: driftedReceipt,
    trustedReceiptBinding: fixtureTrustedReceiptBinding(trustedReceipt),
    processHarness: {
      async run() {
        processCalls += 1;
        return fixtureRoleOutput();
      },
    },
  });

  const diagnosis = await adapter.doctor();

  assert.equal(diagnosis.ready, false);
  assert.ok(diagnosis.blockers.includes("GENERATION_DOCTOR_RECEIPT_INVALID"));
  assert.ok(diagnosis.blockers.includes("GENERATION_DOCTOR_TRUST_BINDING_MISMATCH"));
  await assert.rejects(adapter.develop({}), (error) => error.code === "GENERATION_CONFIGURATION_BLOCKED");
  assert.equal(processCalls, 0);
});

test("a valid frozen input publishes one immutable candidate while execution remains closed", async (t) => {
  let processCalls = 0;
  const supportedCombination = fixtureCombination();
  const expectedPublicCombination = fixturePublicCombination();
  const planContent = "# Plan\n\nExercise the frozen AutomationTask with its exact data and profile references.";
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
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination,
    configuration: supportedCombination,
    doctorReceipt: fixtureDoctorReceipt(supportedCombination),
    processHarness: {
      async run() {
        processCalls += 1;
        return {
          protocolVersion: "playwright-role-output.v1",
          roles: [
            { role: "planner", status: "completed", tools: ["playwright-planner"], writes: ["plans/AUT-000001.plan.md"] },
            { role: "generator", status: "completed", tools: ["playwright-generator"], writes: ["tests/generated/AUT-000001.spec.ts"] },
            { role: "healer", status: "completed", tools: ["playwright-healer"], writes: ["tests/generated/AUT-000001.spec.ts"] },
          ],
          plan: { path: "plans/AUT-000001.plan.md", content: planContent },
          spec: { path: "tests/generated/AUT-000001.spec.ts", content: specContent },
          files: [{ path: "tests/generated/AUT-000001.spec.ts", content: specContent }],
          logSummary: [
            { role: "planner", code: "ROLE_COMPLETED" },
            { role: "generator", code: "ROLE_COMPLETED" },
            { role: "healer", code: "ROLE_COMPLETED" },
          ],
        };
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    }],
  });
  const task = await createDataReadyTask(harness.url);
  const request = {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-success-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  };

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, request);
  const replay = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, request);
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  const execution = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/execute`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "execution-must-stay-closed-0001" },
    body: "{}",
  });
  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  assert.equal(generated.body.scriptVersion.id, "SCRIPT-000001");
  assert.equal(generated.body.scriptVersion.version, 1);
  assert.equal(generated.body.scriptVersion.status, "candidate");
  assert.match(generated.body.scriptVersion.digest, /^[a-f0-9]{64}$/);
  assert.deepEqual(generated.body.scriptVersion.provenance.taskRef, {
    id: task.id,
    version: task.version,
    digest: task.digest,
  });
  assert.deepEqual(generated.body.scriptVersion.provenance.datasetRef, task.datasetRef);
  assert.deepEqual(generated.body.scriptVersion.provenance.profileRef, {
    id: "PROFILE-000001",
    version: 1,
    digest: "a".repeat(64),
  });
  assert.deepEqual(generated.body.scriptVersion.provenance.toolchain, expectedPublicCombination);
  assert.equal(Object.hasOwn(generated.body.scriptVersion.provenance.toolchain, "openCodeVersion"), false);
  assert.equal(Object.hasOwn(generated.body.scriptVersion.provenance.toolchain, "openCodeVersionPolicy"), false);
  assert.equal(generated.body.scriptVersion.provenance.doctorReceipt.id, "DOCTOR-FIXTURE-0001");
  assert.match(generated.body.scriptVersion.provenance.doctorReceipt.digest, /^[a-f0-9]{64}$/);
  assert.deepEqual(
    generated.body.scriptVersion.provenance.doctorReceipt.roleDefinitions.map(({ role }) => role),
    ["planner", "generator", "healer"],
  );
  assert.equal(generated.body.scriptVersion.plan.content, planContent);
  assert.equal(generated.body.scriptVersion.spec.content, specContent);
  assert.equal(generated.body.scriptVersion.validation.status, "passed");
  assert.deepEqual(generated.body.currentApproved, null);
  assert.deepEqual(replay.body, generated.body);
  assert.deepEqual(listed.body.scriptVersions, [generated.body.scriptVersion]);
  assert.equal(processCalls, 1);
  assert.deepEqual([execution.status, execution.body.code], [409, "EXECUTION_REQUIRES_PROJECT_RUN"]);
});

test("a v2 transcript receipt is sanitized, persisted, digest-bound, and revalidated unchanged at approval", async (t) => {
  const combination = fixtureCombination();
  const output = fixtureRoleOutputV2();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: { async run() { return structuredClone(output); } },
  });
  const validationReceipts = [];
  const harness = await createHarness(t, {
    scriptDevelopment: {
      doctor: (...args) => adapter.doctor(...args),
      develop: (...args) => adapter.develop(...args),
      async validate(input) {
        validationReceipts.push(structuredClone(input?.output?.transcriptReceipt));
        return adapter.validate(input);
      },
    },
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-v2-receipt-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  const candidate = generated.body.scriptVersion;
  assert.equal(candidate.protocolVersion, "playwright-role-output.v2");
  assert.deepEqual(candidate.provenance.transcriptReceipt, output.transcriptReceipt);
  assert.equal(candidate.provenance.outputDigest, canonicalDigest(output));
  assert.equal(
    /ses_|FROZEN_GENERATION_REQUEST_JSON|Neutral generation task|Verify one independent behavior/.test(
      JSON.stringify(candidate.provenance.transcriptReceipt),
    ),
    false,
  );

  const approved = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "approval-v2-receipt-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );

  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.deepEqual(validationReceipts, [output.transcriptReceipt]);
  assert.equal(approved.body.reviewDecision.validation.outputDigest, canonicalDigest(output));
});

test("strict transcript validation accepts exact legacy v2 and rejects v3 count or provisional tampering", () => {
  const output = fixtureRoleOutputV2Base();
  const legacy = fixtureTranscriptReceipt({ output });
  assert.deepEqual(
    validateGenerationTranscriptReceipt(legacy, {
      expectedEnabledRecordCount: 1,
      output: { ...output, transcriptReceipt: legacy },
    }),
    legacy,
  );

  const current = fixtureTranscriptReceipt({
    output,
    roleCounts: { generator: { observed: 2, provisional: 2 } },
    schemaVersion: "intranet-opencode-transcript-receipt.v3",
  });
  assert.deepEqual(
    validateGenerationTranscriptReceipt(current, {
      expectedEnabledRecordCount: 1,
      output: { ...output, transcriptReceipt: current },
    }),
    current,
  );

  const assertTamperRejected = (mutate) => {
    const receipt = structuredClone(current);
    mutate(receipt);
    const { digest: _oldDigest, ...payload } = receipt;
    receipt.digest = canonicalDigest(payload);
    assert.throws(
      () => validateGenerationTranscriptReceipt(receipt, {
        expectedEnabledRecordCount: 1,
        output: { ...output, transcriptReceipt: receipt },
      }),
      (error) => error?.code === "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
    );
  };
  assertTamperRejected((receipt) => {
    receipt.roles[1].observedErrorToolPartCount = -1;
  });
  assertTamperRejected((receipt) => {
    receipt.roles[1].observedErrorToolPartCount = Number.MAX_SAFE_INTEGER + 1;
  });
  assertTamperRejected((receipt) => {
    receipt.roles[1].provisionalErrorToolPartCount = 3;
  });
  assertTamperRejected((receipt) => {
    receipt.roles[0].observedErrorToolPartCount = 1;
    receipt.roles[0].provisionalErrorToolPartCount = 1;
  });
  assertTamperRejected((receipt) => {
    receipt.generationEvidence.healer.officialValidation.status = "non-executing";
  });
  assertTamperRejected((receipt) => {
    receipt.generationEvidence.healer.officialValidation.disposition = "non-executing";
  });

  const changedCheckpoint = output.spec.content.replace(
    "frozen neutral behavior",
    "prior checkpoint neutral behavior",
  );
  const crossBindingTamper = fixtureTranscriptReceipt({
    checkpointSpecContent: changedCheckpoint,
    output,
    roleCounts: { generator: { observed: 1, provisional: 1 } },
    schemaVersion: "intranet-opencode-transcript-receipt.v3",
  });
  assert.throws(
    () => validateGenerationTranscriptReceipt(crossBindingTamper, {
      expectedEnabledRecordCount: 1,
      output: { ...output, transcriptReceipt: crossBindingTamper },
    }),
    (error) => error?.code === "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
  );
});

test("strict transcript validation accepts a v4 receipt bound to the pinned MCP setup facts", () => {
  const output = fixtureRoleOutputV2Base();
  const expectedMcpSetupBinding = fixtureExpectedMcpSetupBinding();
  const receipt = fixtureTranscriptReceipt({
    expectedMcpSetupBinding,
    output,
    schemaVersion: "intranet-opencode-transcript-receipt.v4",
  });

  assert.deepEqual(
    validateGenerationTranscriptReceipt(receipt, {
      expectedEnabledRecordCount: 1,
      expectedMcpSetupBinding,
      output: { ...output, transcriptReceipt: receipt },
    }),
    receipt,
  );
});

test("the expected MCP setup binding is derived only from a digest-bound doctor target snapshot", () => {
  const capabilityBinding = fixtureCurrentRuntimeCapabilityBinding({
    profileDigest: "a".repeat(64),
    targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
    secretRefs: [],
  });
  const payload = {
    schemaVersion: "intranet-opencode-runtime-doctor.v3",
    status: "passed",
    capabilityBinding,
    capabilityBindingDigest: canonicalDigest(capabilityBinding),
    mcpLauncherDigest: "c".repeat(64),
    seedDigest: "4".repeat(64),
    windowsJobRunnerContractVersion: "intranet-windows-job-runner.v1",
    windowsJobRunnerExecutableDigest: "e".repeat(64),
    windowsJobRunnerManifestDigest: "f".repeat(64),
  };
  const doctorReceipt = { ...payload, digest: canonicalDigest(payload) };

  assert.deepEqual(deriveExpectedMcpSetupBinding({ doctorReceipt }), {
    launcherDigest: "c".repeat(64),
    project: "chromium",
    seedDigest: "4".repeat(64),
    seedPath: "tests/seed.spec.ts",
    windowsJobRunnerManifestDigest: "f".repeat(64),
  });
});

test("MCP setup binding derivation rejects unsealed or internally inconsistent doctor target facts", () => {
  const capabilityBinding = fixtureCurrentRuntimeCapabilityBinding({
    profileDigest: "a".repeat(64),
    targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
    secretRefs: [],
  });
  const payload = {
    schemaVersion: "intranet-opencode-runtime-doctor.v3",
    status: "passed",
    capabilityBinding,
    capabilityBindingDigest: canonicalDigest(capabilityBinding),
    mcpLauncherDigest: "c".repeat(64),
    seedDigest: "4".repeat(64),
    windowsJobRunnerContractVersion: "intranet-windows-job-runner.v1",
    windowsJobRunnerExecutableDigest: "e".repeat(64),
    windowsJobRunnerManifestDigest: "f".repeat(64),
  };
  const current = { ...payload, digest: canonicalDigest(payload) };
  const assertRejected = (mutate, { rebindCapability = false, reseal = true } = {}) => {
    const doctorReceipt = structuredClone(current);
    mutate(doctorReceipt);
    if (rebindCapability) {
      doctorReceipt.capabilityBindingDigest = canonicalDigest(doctorReceipt.capabilityBinding);
    }
    if (reseal) {
      const { digest: _oldDigest, ...nextPayload } = doctorReceipt;
      doctorReceipt.digest = canonicalDigest(nextPayload);
    }
    assert.throws(
      () => deriveExpectedMcpSetupBinding({ doctorReceipt }),
      (error) => error?.code === "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
    );
  };

  assertRejected((receipt) => { receipt.seedDigest = "5".repeat(64); }, { reseal: false });
  assertRejected((receipt) => { receipt.capabilityBindingDigest = "5".repeat(64); });
  assertRejected((receipt) => { receipt.seedDigest = "5".repeat(64); });
  assertRejected((receipt) => { receipt.windowsJobRunnerManifestDigest = "5".repeat(64); });
  assertRejected((receipt) => {
    receipt.capabilityBinding.windowsJobRunner.manifestDigest = "5".repeat(64);
  }, { rebindCapability: true });
  assertRejected(
    (receipt) => { receipt.capabilityBinding.seedBundle.entry = "tests/other.spec.ts"; },
    { rebindCapability: true },
  );
  assertRejected((receipt) => {
    receipt.capabilityBinding.seedBundle.files.push(
      structuredClone(receipt.capabilityBinding.seedBundle.files[0]),
    );
  }, { rebindCapability: true });
  assertRejected((receipt) => {
    receipt.capabilityBinding.seedBundle.entry = "../seed.spec.ts";
    receipt.capabilityBinding.seedBundle.files[0].path = "../seed.spec.ts";
  }, { rebindCapability: true });
});

test("strict v4 transcript validation rejects missing, malformed, drifted, and cross-version setup evidence", () => {
  const output = fixtureRoleOutputV2Base();
  const expectedMcpSetupBinding = fixtureExpectedMcpSetupBinding();
  const current = fixtureTranscriptReceipt({
    expectedMcpSetupBinding,
    output,
    schemaVersion: "intranet-opencode-transcript-receipt.v4",
  });
  const assertRejected = ({
    expected = expectedMcpSetupBinding,
    includeExpected = true,
    mutate,
    receipt = current,
  }) => {
    const candidate = structuredClone(receipt);
    mutate?.(candidate);
    const { digest: _oldDigest, ...payload } = candidate;
    candidate.digest = canonicalDigest(payload);
    assert.throws(
      () => validateGenerationTranscriptReceipt(candidate, {
        expectedEnabledRecordCount: 1,
        ...(includeExpected ? { expectedMcpSetupBinding: expected } : {}),
        output: { ...output, transcriptReceipt: candidate },
      }),
      (error) => error?.code === "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
    );
  };

  assertRejected({ includeExpected: false });
  assertRejected({ mutate(receipt) { delete receipt.generationEvidence.generator.setupBinding; } });
  assertRejected({ mutate(receipt) { receipt.generationEvidence.generator.setupBinding.extra = true; } });
  assertRejected({ mutate(receipt) { receipt.generationEvidence.generator.setupBinding.schemaVersion = "wrong"; } });
  assertRejected({ mutate(receipt) { receipt.generationEvidence.generator.setupBinding.source = "model"; } });
  assertRejected({ mutate(receipt) { receipt.generationEvidence.generator.setupBinding.launcherDigest = "e".repeat(64); } });
  assertRejected({ mutate(receipt) { receipt.generationEvidence.generator.setupBinding.planDigest = "e".repeat(64); } });
  assertRejected({ mutate(receipt) { receipt.generationEvidence.generator.setupBinding.project = "firefox"; } });
  assertRejected({ mutate(receipt) { receipt.generationEvidence.generator.setupBinding.seedDigest = "e".repeat(64); } });
  assertRejected({ mutate(receipt) { receipt.generationEvidence.generator.setupBinding.seedPath = "tests/other.spec.ts"; } });
  assertRejected({ mutate(receipt) { receipt.generationEvidence.generator.setupBinding.seedPath = "../seed.spec.ts"; } });
  assertRejected({ mutate(receipt) { receipt.generationEvidence.generator.setupBinding.seedPath = 42; } });
  assertRejected({ mutate(receipt) { receipt.generationEvidence.generator.setupBinding.windowsJobRunnerManifestDigest = "e".repeat(64); } });
  assertRejected({ mutate(receipt) { receipt.generationEvidence.schemaVersion = "intranet-opencode-generation-evidence.v3"; } });
  assertRejected({ mutate(receipt) { receipt.roles[1].provisionalErrorToolPartCount = 1; } });

  const legacy = fixtureTranscriptReceipt({
    output,
    schemaVersion: "intranet-opencode-transcript-receipt.v3",
  });
  assertRejected({ receipt: legacy });
  assertRejected({
    receipt: legacy,
    mutate(receipt) {
      receipt.generationEvidence.generator.setupBinding = structuredClone(
        current.generationEvidence.generator.setupBinding,
      );
    },
  });

  const changedCheckpoint = output.spec.content.replace(
    "frozen neutral behavior",
    "prior checkpoint neutral behavior",
  );
  const provisionalCrossBinding = fixtureTranscriptReceipt({
    checkpointSpecContent: changedCheckpoint,
    expectedMcpSetupBinding,
    output,
    roleCounts: { generator: { observed: 1, provisional: 1 } },
    schemaVersion: "intranet-opencode-transcript-receipt.v4",
  });
  assertRejected({ receipt: provisionalCrossBinding });
});

test("a current adapter expectation rejects a receipt downgraded from v4 to the legacy v3 shape", async () => {
  const expectedMcpSetupBinding = fixtureExpectedMcpSetupBinding({ seedDigest: "4".repeat(64) });
  const combination = fixtureCurrentCombination({ expectedMcpSetupBinding });
  const capabilityBinding = fixtureCurrentRuntimeCapabilityBinding({
    profileDigest: "a".repeat(64),
    targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
    secretRefs: [],
  });
  const doctorPayload = {
    schemaVersion: "intranet-opencode-runtime-doctor.v3",
    status: "passed",
    capabilityBinding,
    capabilityBindingDigest: canonicalDigest(capabilityBinding),
    mcpLauncherDigest: expectedMcpSetupBinding.launcherDigest,
    seedDigest: expectedMcpSetupBinding.seedDigest,
    protocols: { promptPolicy: combination.promptPolicyVersion },
    windowsJobRunnerContractVersion: "intranet-windows-job-runner.v1",
    windowsJobRunnerExecutableDigest: "e".repeat(64),
    windowsJobRunnerManifestDigest: expectedMcpSetupBinding.windowsJobRunnerManifestDigest,
  };
  const doctorReceipt = { ...doctorPayload, digest: canonicalDigest(doctorPayload) };
  const output = fixtureRoleOutputV2Base();
  const downgradedReceipt = fixtureTranscriptReceipt({
    output,
    schemaVersion: "intranet-opencode-transcript-receipt.v3",
  });
  const adapter = createRawOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    expectedMcpSetupBinding,
    processHarness: {
      async run() {
        return fixtureRoleOutputV2({ transcriptReceipt: downgradedReceipt });
      },
    },
    requireDoctorReceipt: false,
  });

  await assert.rejects(
    adapter.develop({
      frozenInput: {
        doctorReceipt,
        dataset: { ref: { datasetId: "DATA-000001" }, records: [{ enabled: true }] },
        task: { id: "AUT-000001" },
      },
    }),
    (error) => error?.code === "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
  );
});

test("successful HTTP generation exposes only safe v3 ToolPart error counts", async (t) => {
  const combination = fixtureCombination();
  const baseOutput = fixtureRoleOutputV2Base();
  const transcriptReceipt = fixtureTranscriptReceipt({
    output: baseOutput,
    roleCounts: {
      planner: { observed: 1, provisional: 0 },
      generator: { observed: 2, provisional: 2 },
      healer: { observed: 1, provisional: 0 },
    },
    schemaVersion: "intranet-opencode-transcript-receipt.v3",
  });
  const output = fixtureRoleOutputV2({ transcriptReceipt });
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: { async run() { return structuredClone(output); } },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url, undefined, "v3-safe-counts");

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-v3-safe-counts-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  const roles = generated.body.scriptVersion.provenance.transcriptReceipt.roles;
  assert.deepEqual(roles, transcriptReceipt.roles);
  for (const role of roles) {
    assert.deepEqual(Object.keys(role).sort(), [
      "observedErrorToolPartCount",
      "provisionalErrorToolPartCount",
      "role",
      "status",
    ]);
    for (const forbidden of ["tool", "toolName", "input", "output", "error", "errorText"]) {
      assert.equal(Object.hasOwn(role, forbidden), false);
    }
  }
  assert.equal(
    /playwright-test_browser|TOP-SECRET|"(?:tool|input|output|error|errorText)":/u.test(JSON.stringify(roles)),
    false,
  );
});

test("successful HTTP generation persists and revalidates the exact v4 MCP setup binding", async (t) => {
  const expectedMcpSetupBinding = fixtureExpectedMcpSetupBinding({ seedDigest: "4".repeat(64) });
  const combination = fixtureCurrentCombination({ expectedMcpSetupBinding });
  const profile = fixtureProfile();
  const capabilityBinding = fixtureCurrentRuntimeCapabilityBinding({
    profileDigest: profile.digest,
    targetRef: profile.targetRef,
    secretRefs: profile.secretRefs,
  });
  capabilityBinding.secretIsolation = null;
  const doctorPayload = {
    schemaVersion: "intranet-opencode-runtime-doctor.v3",
    status: "passed",
    generationProfileDigest: profile.digest,
    capabilityBinding,
    capabilityBindingDigest: canonicalDigest(capabilityBinding),
    mcpLauncherDigest: expectedMcpSetupBinding.launcherDigest,
    seedDigest: expectedMcpSetupBinding.seedDigest,
    protocols: { promptPolicy: combination.promptPolicyVersion },
    windowsJobRunnerContractVersion: "intranet-windows-job-runner.v1",
    windowsJobRunnerExecutableDigest: "e".repeat(64),
    windowsJobRunnerManifestDigest: expectedMcpSetupBinding.windowsJobRunnerManifestDigest,
  };
  const runtimeDoctorReceipt = { ...doctorPayload, digest: canonicalDigest(doctorPayload) };
  const baseOutput = fixtureRoleOutputV2Base();
  const transcriptReceipt = fixtureTranscriptReceipt({
    expectedMcpSetupBinding,
    output: baseOutput,
    schemaVersion: "intranet-opencode-transcript-receipt.v4",
  });
  const output = fixtureRoleOutputV2({ transcriptReceipt });
  const adapter = createRawOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    expectedMcpSetupBinding,
    processHarness: { async run() { return structuredClone(output); } },
    requireDoctorReceipt: false,
  });
  const publicCombination = {
    ...fixturePublicCombination(),
    agentToolContractVersion: combination.agentToolContractVersion,
    promptPolicyVersion: combination.promptPolicyVersion,
    roleContractVersion: combination.roleContractVersion,
    windowsJobRunnerContractVersion: combination.windowsJobRunnerContractVersion,
    windowsJobRunnerManifestDigest: combination.windowsJobRunnerManifestDigest,
  };
  const harness = await createHarness(t, {
    scriptDevelopment: {
      doctor: async () => ({
        ok: true,
        ready: true,
        blockers: [],
        combination: publicCombination,
        supportedCombination: publicCombination,
        doctorReceipt: structuredClone(runtimeDoctorReceipt),
      }),
      develop: (...args) => adapter.develop(...args),
      validate: (...args) => adapter.validate(...args),
    },
    generationProfiles: [profile],
  });
  const task = await createDataReadyTask(harness.url, undefined, "v4-setup-binding");

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-v4-setup-binding-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: profile.id, version: profile.version, digest: profile.digest },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  assert.deepEqual(
    generated.body.scriptVersion.provenance.transcriptReceipt.generationEvidence.generator.setupBinding,
    transcriptReceipt.generationEvidence.generator.setupBinding,
  );
  const candidate = generated.body.scriptVersion;
  const approved = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "approval-v4-setup-binding-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.deepEqual(
    approved.body.scriptVersion.provenance.transcriptReceipt.generationEvidence.generator.setupBinding,
    transcriptReceipt.generationEvidence.generator.setupBinding,
  );
});

test("a current v8 toolchain rejects a v3 receipt even when the doctor omits its prompt-policy summary", async (t) => {
  const expectedMcpSetupBinding = fixtureExpectedMcpSetupBinding({ seedDigest: "4".repeat(64) });
  const combination = fixtureCurrentCombination({ expectedMcpSetupBinding });
  const profile = fixtureProfile();
  const capabilityBinding = fixtureCurrentRuntimeCapabilityBinding({
    profileDigest: profile.digest,
    targetRef: profile.targetRef,
    secretRefs: profile.secretRefs,
  });
  capabilityBinding.secretIsolation = null;
  const doctorPayload = {
    schemaVersion: "intranet-opencode-runtime-doctor.v3",
    status: "passed",
    generationProfileDigest: profile.digest,
    capabilityBinding,
    capabilityBindingDigest: canonicalDigest(capabilityBinding),
    mcpLauncherDigest: expectedMcpSetupBinding.launcherDigest,
    seedDigest: expectedMcpSetupBinding.seedDigest,
    windowsJobRunnerContractVersion: "intranet-windows-job-runner.v1",
    windowsJobRunnerExecutableDigest: "e".repeat(64),
    windowsJobRunnerManifestDigest: expectedMcpSetupBinding.windowsJobRunnerManifestDigest,
  };
  const doctorReceipt = { ...doctorPayload, digest: canonicalDigest(doctorPayload) };
  const outputBase = fixtureRoleOutputV2Base();
  const legacyReceipt = fixtureTranscriptReceipt({
    output: outputBase,
    schemaVersion: "intranet-opencode-transcript-receipt.v3",
  });
  const output = fixtureRoleOutputV2({ transcriptReceipt: legacyReceipt });
  const publicCombination = {
    ...fixturePublicCombination(),
    promptPolicyVersion: combination.promptPolicyVersion,
    windowsJobRunnerContractVersion: combination.windowsJobRunnerContractVersion,
    windowsJobRunnerManifestDigest: combination.windowsJobRunnerManifestDigest,
  };
  const harness = await createHarness(t, {
    generationProfiles: [profile],
    scriptDevelopment: {
      async doctor() {
        return {
          ready: true,
          blockers: [],
          combination: publicCombination,
          supportedCombination: publicCombination,
          doctorReceipt: structuredClone(doctorReceipt),
        };
      },
      async develop() { return structuredClone(output); },
      async validate({ output: candidateOutput }) { return structuredClone(candidateOutput); },
    },
  });
  const task = await createDataReadyTask(harness.url, undefined, "v8-v3-downgrade");

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-v8-v3-downgrade-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: profile.id, version: profile.version, digest: profile.digest },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_TRANSCRIPT_RECEIPT_INVALID"],
  );
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  assert.deepEqual(listed.body.scriptVersions, []);
});

test("a retired v7 doctor cannot authorize a new current generation request", async (t) => {
  const profile = fixtureProfile();
  const capabilityBinding = fixtureRuntimeCapabilityBinding({
    profileDigest: profile.digest,
    targetRef: profile.targetRef,
    secretRefs: profile.secretRefs,
  });
  capabilityBinding.secretIsolation = null;
  const doctorPayload = {
    schemaVersion: "intranet-opencode-runtime-doctor.v3",
    status: "passed",
    generationProfileDigest: profile.digest,
    capabilityBinding,
    capabilityBindingDigest: canonicalDigest(capabilityBinding),
  };
  const doctorReceipt = { ...doctorPayload, digest: canonicalDigest(doctorPayload) };
  const retiredCombination = {
    ...fixturePublicCombination(),
    agentToolContractVersion: "playwright-1.61.0-opencode-governed-v2",
    promptPolicyVersion: "target-independent-official-v7",
    roleContractVersion: "playwright-1.61.0-official-pgh-v6",
  };
  let generationCalls = 0;
  const harness = await createHarness(t, {
    generationProfiles: [profile],
    scriptDevelopment: {
      async doctor() {
        return {
          ready: true,
          blockers: [],
          combination: retiredCombination,
          supportedCombination: retiredCombination,
          doctorReceipt: structuredClone(doctorReceipt),
        };
      },
      async develop() {
        generationCalls += 1;
        return fixtureRoleOutput();
      },
      async validate({ output }) { return structuredClone(output); },
    },
  });
  const task = await createDataReadyTask(harness.url, undefined, "retired-v7-doctor");

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-retired-v7-doctor-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: profile.id, version: profile.version, digest: profile.digest },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_PROFILE_PREAUTH_REQUIRED"],
  );
  assert.deepEqual(generated.body.details, { secretRefs: [] });
  assert.equal(generationCalls, 0);
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  assert.deepEqual(listed.body.scriptVersions, []);
});

test("v2 approval replays the exact persisted generation request identity for semantic receipt validation", async (t) => {
  const combination = fixtureCombination();
  let originalRequest = null;
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run(request) {
        originalRequest = structuredClone(request);
        const receipt = fixtureTranscriptReceipt();
        receipt.bindings.generationRequestDigest = canonicalDigest({
          generationRequestId: request.generationRequestId,
          inputDigest: request.inputDigest,
          frozenInput: request.frozenInput,
        });
        const { digest: _oldDigest, ...payload } = receipt;
        receipt.digest = canonicalDigest(payload);
        return fixtureRoleOutputV2({ transcriptReceipt: receipt });
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: {
      doctor: (...args) => adapter.doctor(...args),
      develop: (...args) => adapter.develop(...args),
      async validate(input) {
        assert.equal(input.request.generationRequestId, originalRequest.generationRequestId);
        assert.equal(
          canonicalDigest({
            generationRequestId: input.request.generationRequestId,
            inputDigest: input.request.inputDigest,
            frozenInput: input.request.frozenInput,
          }),
          input.output.transcriptReceipt.bindings.generationRequestDigest,
        );
        return adapter.validate(input);
      },
    },
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-v2-semantic-request-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  const candidate = generated.body.scriptVersion;
  assert.match(originalRequest.generationRequestId, /^GEN-[A-Z0-9][A-Z0-9._-]{7,79}$/);
  assert.equal(candidate.provenance.generationRequestId, originalRequest.generationRequestId);

  const approved = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "approval-v2-semantic-request-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );

  assert.equal(approved.status, 200, JSON.stringify(approved.body));
});

test("a persisted v2 generation request identity survives restart and is replayed at approval", async (t) => {
  const adapter = createSemanticV2Adapter();
  const generationProfiles = [fixtureProfile()];
  let approvalRequestId = null;
  const scriptDevelopment = {
    doctor: (...args) => adapter.doctor(...args),
    develop: (...args) => adapter.develop(...args),
    validate(input) {
      approvalRequestId = input.request.generationRequestId;
      return adapter.validate(input);
    },
  };
  const harness = await createHarness(t, { scriptDevelopment, generationProfiles });
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-v2-before-restart-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  const candidate = generated.body.scriptVersion;

  const restarted = createIntranetWorkbench({
    workspaceRoot: harness.workspaceRoot,
    env: {},
    scriptDevelopment,
    generationProfiles,
  });
  const approved = await restarted.approveScriptVersion({
    context: {
      projectId: "project-local",
      actorId: "local-operator",
      idempotencyKey: "approval-v2-after-restart-0001",
    },
    taskId: task.id,
    scriptVersionId: candidate.id,
    expectedScriptVersion: candidate.version,
    expectedScriptDigest: candidate.digest,
    expectedCurrentPointerVersion: 0,
    confirm: true,
  });

  assert.equal(approved.ok, true);
  assert.equal(approvalRequestId, candidate.provenance.generationRequestId);
});

test("missing or tampered persisted v2 request identity falls back to last-good and blocks approval", async (t) => {
  for (const mode of ["missing", "tampered"]) {
    await t.test(mode, async (t) => {
      const adapter = createSemanticV2Adapter();
      const generationProfiles = [fixtureProfile()];
      const harness = await createHarness(t, { scriptDevelopment: adapter, generationProfiles });
      const task = await createDataReadyTask(harness.url);
      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-v2-identity-${mode}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });
      assert.equal(generated.status, 201, JSON.stringify(generated.body));
      const candidate = generated.body.scriptVersion;
      await rewriteCurrentCandidateIdentity(harness.workspaceRoot, candidate, mode);

      const restarted = createIntranetWorkbench({
        workspaceRoot: harness.workspaceRoot,
        env: {},
        scriptDevelopment: adapter,
        generationProfiles,
      });
      const listed = await restarted.listScriptVersions({
        context: { projectId: "project-local", actorId: "local-operator" },
        taskId: task.id,
      });

      assert.deepEqual(listed.scriptVersions, [candidate]);
      assert.deepEqual(listed.recovery, {
        source: "last-good",
        stale: true,
        reason: "CURRENT_STATE_INVALID",
      });
      await assert.rejects(
        restarted.approveScriptVersion({
          context: {
            projectId: "project-local",
            actorId: "local-operator",
            idempotencyKey: `approval-v2-identity-${mode}-0001`,
          },
          taskId: task.id,
          scriptVersionId: candidate.id,
          expectedScriptVersion: candidate.version,
          expectedScriptDigest: candidate.digest,
          expectedCurrentPointerVersion: 0,
          confirm: true,
        }),
        (error) => error.status === 503 && error.code === "WORKBENCH_RECOVERY_REQUIRED",
      );
    });
  }
});

test("legacy v1 candidates remain restart-safe and approvable without a generation request identity", async (t) => {
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: { async run() { return fixtureRoleOutput(); } },
  });
  const generationProfiles = [fixtureProfile()];
  let approvalValidations = 0;
  const scriptDevelopment = {
    doctor: (...args) => adapter.doctor(...args),
    develop: (...args) => adapter.develop(...args),
    validate(input) {
      approvalValidations += 1;
      assert.equal(Object.hasOwn(input.request, "generationRequestId"), false);
      return adapter.validate(input);
    },
  };
  const harness = await createHarness(t, { scriptDevelopment, generationProfiles });
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-v1-before-restart-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  const candidate = generated.body.scriptVersion;
  assert.equal(candidate.protocolVersion, "playwright-role-output.v1");
  assert.equal(Object.hasOwn(candidate.provenance, "generationRequestId"), false);

  const restarted = createIntranetWorkbench({
    workspaceRoot: harness.workspaceRoot,
    env: {},
    scriptDevelopment,
    generationProfiles,
  });
  const approved = await restarted.approveScriptVersion({
    context: {
      projectId: "project-local",
      actorId: "local-operator",
      idempotencyKey: "approval-v1-after-restart-0001",
    },
    taskId: task.id,
    scriptVersionId: candidate.id,
    expectedScriptVersion: candidate.version,
    expectedScriptDigest: candidate.digest,
    expectedCurrentPointerVersion: 0,
    confirm: true,
  });

  assert.equal(approved.ok, true);
  assert.equal(approvalValidations, 1);
});

test("v2 output without an exact untampered transcript receipt fails closed before publication", async (t) => {
  const validReceipt = fixtureTranscriptReceipt();
  const cases = [
    {
      name: "missing",
      receipt: undefined,
      code: "GENERATION_TRANSCRIPT_RECEIPT_MISSING",
    },
    {
      name: "digest-tampered",
      receipt: { ...validReceipt, digest: "0".repeat(64) },
      code: "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
    },
    {
      name: "unsafe-session-field",
      receipt: { ...validReceipt, sessionId: "ses_private_runtime_0001" },
      code: "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
    },
    {
      name: "output-directory-drift",
      receipt: (() => {
        const rebound = structuredClone(validReceipt);
        rebound.generationEvidence.healer.officialValidation.outputDirectory = "../test-results";
        const { digest: _digest, ...payload } = rebound;
        rebound.digest = canonicalDigest(payload);
        return rebound;
      })(),
      code: "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
    },
    {
      name: "output-binding-drift",
      receipt: validReceipt,
      mutateOutput(output) {
        output.roles[0].writes = ["plans/DRIFTED.plan.md"];
      },
      code: "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
    },
  ];

  for (const fixtureCase of cases) {
    const output = fixtureRoleOutputV2();
    if (fixtureCase.receipt === undefined) delete output.transcriptReceipt;
    else output.transcriptReceipt = structuredClone(fixtureCase.receipt);
    fixtureCase.mutateOutput?.(output);
    const harness = await createOutputGenerationHarness(t, output);
    const task = await createDataReadyTask(harness.url);
    const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
      method: "POST",
      headers: {
        ...projectHeaders,
        "Idempotency-Key": `generation-v2-receipt-${fixtureCase.name}-0001`,
      },
      body: JSON.stringify({
        expectedTaskVersion: task.version,
        expectedTaskDigest: task.digest,
        profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
      }),
    });
    const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
      headers: projectHeaders,
    });

    assert.deepEqual(
      [generated.status, generated.body.code],
      [409, fixtureCase.code],
      fixtureCase.name,
    );
    assert.deepEqual(listed.body.scriptVersions, [], fixtureCase.name);
  }
});

test("approval never moves the pointer when runtime receipt revalidation reports missing or tampered proof", async (t) => {
  for (const mode of ["missing", "tampered"]) {
    const combination = fixtureCombination();
    const output = fixtureRoleOutputV2();
    const adapter = createOpenCodeGenerationAdapter({
      supportedCombination: combination,
      configuration: combination,
      doctorReceipt: fixtureDoctorReceipt(combination),
      processHarness: { async run() { return structuredClone(output); } },
    });
    const harness = await createHarness(t, {
      scriptDevelopment: {
        doctor: (...args) => adapter.doctor(...args),
        develop: (...args) => adapter.develop(...args),
        validate(input) {
          const rejected = structuredClone(input);
          if (mode === "missing") delete rejected.output.transcriptReceipt;
          else rejected.output.transcriptReceipt.digest = "0".repeat(64);
          return adapter.validate(rejected);
        },
      },
      generationProfiles: [fixtureProfile()],
    });
    const task = await createDataReadyTask(harness.url);
    const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": `generation-v2-approval-${mode}-0001` },
      body: JSON.stringify({
        expectedTaskVersion: task.version,
        expectedTaskDigest: task.digest,
        profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
      }),
    });
    assert.equal(generated.status, 201, JSON.stringify(generated.body));
    const candidate = generated.body.scriptVersion;

    const approved = await requestJson(
      harness.url,
      `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
      {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `approval-v2-${mode}-0001` },
        body: JSON.stringify({
          expectedScriptVersion: candidate.version,
          expectedScriptDigest: candidate.digest,
          expectedCurrentPointerVersion: 0,
          confirm: true,
        }),
      },
    );
    const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
      headers: projectHeaders,
    });

    assert.deepEqual(
      [approved.status, approved.body.code],
      [409, "SCRIPT_APPROVAL_VALIDATION_BLOCKED"],
      mode,
    );
    assert.deepEqual(listed.body.currentApproved, null, mode);
  }
});

test("the managed real-child role harness plugs into HTTP candidate publication without executing the candidate", async (t) => {
  const stagingParent = await mkdtemp(path.join(os.tmpdir(), "mvp1-role-adapter-http-"));
  const stagingRoot = path.join(stagingParent, "attempts");
  const windowsJobRunnerDirectory = path.join(stagingParent, "windows-job-runner");
  await fsMkdir(stagingRoot);
  await fsMkdir(windowsJobRunnerDirectory);
  const windowsJobRunnerAssetRoot = path.resolve("config", "intranet-opencode", "bin");
  const windowsJobRunnerManifest = await readFile(path.join(
    windowsJobRunnerAssetRoot,
    "intranet-windows-job-runner.manifest.json",
  ));
  const windowsJobRunnerCarrier = await readFile(path.join(
    windowsJobRunnerAssetRoot,
    "intranet-windows-job-runner.exe.hex",
  ), "utf8");
  assert.match(windowsJobRunnerCarrier, /^(?:[a-f0-9]{2})+\n$/u);
  await writeFile(
    path.join(windowsJobRunnerDirectory, "intranet-windows-job-runner.manifest.json"),
    windowsJobRunnerManifest,
    { flag: "wx" },
  );
  await writeFile(
    path.join(windowsJobRunnerDirectory, "intranet-windows-job-runner.exe"),
    Buffer.from(windowsJobRunnerCarrier.slice(0, -1), "hex"),
    { flag: "wx" },
  );
  t.after(() => rm(stagingParent, { recursive: true, force: true }));
  const combination = fixturePublicCombination();
  const prefixArgs = [
    path.resolve("tests-node", "fixtures", "intranet-opencode-fake-cli.mjs"),
    "official-role",
    "happy",
  ];
  const roleDefinitions = frozenOfficialRoleDefinitions.map(({ bytes: _bytes, ...definition }) => ({ ...definition }));
  const fixtureRef = {
    id: "neutral-interaction-v1",
    digest: "9eb062856f6cbc47a36eafbf47ebcb39ebff35990646070f3a7de676ad80b0c0",
  };
  const harnessOptions = {
    supportedCombination: combination,
    mcpConfigDigest: "6".repeat(64),
    promptPolicyDigest: "7".repeat(64),
    fixtureRef,
    roleDefinitions,
    stagingRoot,
    windowsJobRunnerDirectory,
    command: process.execPath,
    prefixArgs,
    argsContractDigest: canonicalDigest(prefixArgs),
    environment: { CI: "1", ...fixtureWindowsBootstrapEnvironment() },
    timeoutMs: 8_000,
    maxStdoutBytes: 64 * 1024,
    maxStderrBytes: 16 * 1024,
  };
  const proofDecision = {
    id: "MVP1-OFFLINE-HARNESS-FIXTURE",
    status: "AUTHORIZED",
    scope: "MVP1-OFFICIAL-ROLE-PROOF",
    expiresAt: "2099-01-01T00:00:00.000Z",
  };
  const doctorReceipt = sealOfficialRoleDoctorReceipt({
    schemaVersion: "intranet-opencode-doctor.v1",
    id: "DOCTOR-OFFLINE-HARNESS-0001",
    proofDecisionId: proofDecision.id,
    proofDecisionDigest: canonicalDigest(proofDecision),
    status: "passed",
    verifiedAt: "2026-07-28T00:00:00.000Z",
    expiresAt: proofDecision.expiresAt,
    combinationDigest: digestGenerationCombination(combination),
    authentication: "passed",
    tooling: "passed",
    cliDigest: createHash("sha256").update(await readFile(process.execPath)).digest("hex"),
    argsContractDigest: harnessOptions.argsContractDigest,
    mcpConfigDigest: harnessOptions.mcpConfigDigest,
    promptPolicyDigest: harnessOptions.promptPolicyDigest,
    stagingContractDigest: computeOfficialRoleHarnessBindingDigest(harnessOptions),
    fixtureRef,
    roleDefinitions,
  });
  const processHarness = createManagedOfficialRoleHarness({
    ...harnessOptions,
    enabled: true,
    proofDecision,
    doctorReceipt,
  });
  const adapter = createRawOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt,
    trustedReceiptBinding: fixtureTrustedReceiptBinding(doctorReceipt),
    processHarness,
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "real-child-role-harness-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const execution = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/execute`, {
    headers: projectHeaders,
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  assert.deepEqual(generated.body.scriptVersion.roles.map(({ role }) => role), ["planner", "generator", "healer"]);
  assert.match(generated.body.scriptVersion.spec.content, /loadTestRecords\("DATA-000001"\)/);
  assert.match(generated.body.scriptVersion.spec.content, /rec\.data\./);
  assert.deepEqual(await readdir(stagingRoot), []);
  assert.deepEqual([execution.status, execution.body.code], [409, "EXECUTION_REQUIRES_PROJECT_RUN"]);
});

test("only an explicit fresh human approval establishes the current approved ScriptVersion", async (t) => {
  const harness = await createReadyGenerationHarness(t);
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-for-approval-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  const candidate = generated.body.scriptVersion;

  const approved = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "explicit-script-approval-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );
  const replay = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "explicit-script-approval-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  const compatibility = await harness.workbench.getCompatibilityHealth({
    context: { projectId: "project-local", actorId: "local-operator" },
  });
  const execution = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/execute`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "approved-still-not-executed-0001" },
    body: "{}",
  });

  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.deepEqual(approved.body.scriptVersion, candidate);
  assert.equal(approved.body.reviewDecision.decision, "approved");
  assert.equal(approved.body.reviewDecision.actorId, "local-operator");
  assert.deepEqual(approved.body.reviewDecision.validation, {
    doctorReceiptDigest: candidate.provenance.doctorReceipt.digest,
    generationDoctorReceiptDigest: candidate.provenance.doctorReceipt.digest,
    capabilityBindingDigest: candidate.provenance.capabilityBindingDigest,
    outputDigest: candidate.provenance.outputDigest,
    validationStatus: "passed",
    executionDisposition: candidate.executionDisposition,
  });
  assert.deepEqual(approved.body.currentApproved, {
    scriptVersionId: candidate.id,
    scriptVersionDigest: candidate.digest,
    pointerVersion: 1,
    approvedAt: approved.body.reviewDecision.decidedAt,
    approvedBy: "local-operator",
    validationStatus: "passed",
    executionDisposition: candidate.executionDisposition,
  });
  assert.deepEqual(replay.body, approved.body);
  assert.deepEqual(listed.body.currentApproved, approved.body.currentApproved);
  assert.equal(compatibility.healthy, true);
  assert.deepEqual(compatibility.approvedScriptBindings, [{
    taskId: task.id,
    caseId: task.compatibilityRefs.caseId,
    scriptFile: null,
    reviewStatus: "approved",
    scriptVersionRef: {
      id: candidate.id,
      version: candidate.version,
      digest: candidate.digest,
      stagingRef: candidate.stagingRef,
    },
  }]);
  assert.equal(harness.processCalls(), 1);
  assert.deepEqual([execution.status, execution.body.code], [409, "EXECUTION_REQUIRES_PROJECT_RUN"]);

  const casesPath = path.join(harness.workspaceRoot, "data", "cases.json");
  const cases = JSON.parse(await readFile(casesPath, "utf8"));
  cases[task.compatibilityRefs.caseId].status = "pending";
  await writeFile(casesPath, `${JSON.stringify(cases, null, 2)}\n`, "utf8");
  const driftedCompatibility = await harness.workbench.getCompatibilityHealth({
    context: { projectId: "project-local", actorId: "local-operator" },
  });
  assert.equal(driftedCompatibility.healthy, false);
  assert.deepEqual(driftedCompatibility.orphanIds, [`task:${task.id}:approved-script`]);
});

test("approval revalidates the immutable runtime manifest before moving the current pointer", async (t) => {
  const harness = await createReadyGenerationHarness(t);
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-for-manifest-review-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const candidate = generated.body.scriptVersion;
  await writeFile(
    path.join(harness.workspaceRoot, ...candidate.stagingRef.split("/")),
    '{"tampered":true}\n',
    "utf8",
  );

  const approved = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "manifest-review-must-fail-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });

  assert.deepEqual(
    [approved.status, approved.body.code],
    [409, "SCRIPT_STAGING_INTEGRITY_FAILED"],
  );
  assert.deepEqual(listed.body.currentApproved, null);
});

test("candidate staging rejects a preplanted runtime symlink or junction that escapes the workspace", async (t) => {
  const harness = await createReadyGenerationHarness(t);
  const task = await createDataReadyTask(harness.url);
  const externalRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-mvp1-staging-escape-"));
  t.after(() => rm(externalRoot, { recursive: true, force: true }));
  const runtimeLink = path.join(harness.workspaceRoot, ".intranet-runtime");
  await symlink(externalRoot, runtimeLink, process.platform === "win32" ? "junction" : "dir");

  let generated;
  try {
    generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "generation-staging-escape-0001" },
      body: JSON.stringify({
        expectedTaskVersion: task.version,
        expectedTaskDigest: task.digest,
        profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
      }),
    });
  } finally {
    await unlink(runtimeLink).catch(() => undefined);
  }

  assert.deepEqual([generated.status, generated.body.code], [409, "SCRIPT_STAGING_ROOT_UNSAFE"]);
  assert.deepEqual(await readdir(externalRoot), []);
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  assert.deepEqual(listed.body.scriptVersions, []);
});

test("approval reruns the current deterministic candidate policy before moving the pointer", async (t) => {
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: { async run() { return fixtureRoleOutput(); } },
  });
  let blockApprovalValidation = false;
  const harness = await createHarness(t, {
    scriptDevelopment: {
      doctor: (...args) => adapter.doctor(...args),
      develop: (...args) => adapter.develop(...args),
      async validate(...args) {
        if (blockApprovalValidation) {
          const error = new Error("changed policy details must stay private");
          error.code = "GENERATION_SPEC_STATIC_VALIDATION_FAILED";
          throw error;
        }
        return adapter.validate(...args);
      },
    },
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-approval-policy-candidate-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  blockApprovalValidation = true;

  const approved = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${generated.body.scriptVersion.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "generation-approval-policy-decision-0001" },
      body: JSON.stringify({
        expectedScriptVersion: generated.body.scriptVersion.version,
        expectedScriptDigest: generated.body.scriptVersion.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });

  assert.deepEqual([approved.status, approved.body.code], [409, "SCRIPT_APPROVAL_VALIDATION_BLOCKED"]);
  assert.equal(JSON.stringify(approved.body).includes("changed policy details"), false);
  assert.deepEqual(listed.body.currentApproved, null);
});

test("rejecting with a reason preserves the immutable candidate and never creates an approved pointer", async (t) => {
  const harness = await createReadyGenerationHarness(t);
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-for-rejection-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const candidate = generated.body.scriptVersion;

  const rejected = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/reject`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "explicit-script-rejection-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        reason: "The generated assertions need revision.",
      }),
    },
  );
  const detail = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}`,
    { headers: projectHeaders },
  );
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });

  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.equal(rejected.body.reviewDecision.decision, "rejected");
  assert.equal(rejected.body.reviewDecision.reason, "The generated assertions need revision.");
  assert.deepEqual(rejected.body.scriptVersion, candidate);
  assert.deepEqual(rejected.body.currentApproved, null);
  assert.deepEqual(detail.body.scriptVersion, candidate);
  assert.deepEqual(detail.body.reviewDecision, rejected.body.reviewDecision);
  assert.deepEqual(listed.body.scriptVersions, [candidate]);
  assert.deepEqual(listed.body.currentApproved, null);
  assert.equal(harness.processCalls(), 1);
});

test("a reviewed candidate cannot be approved or rejected again with a fresh command", async (t) => {
  const harness = await createReadyGenerationHarness(t);
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-for-single-review-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const candidate = generated.body.scriptVersion;
  const rejected = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/reject`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "single-review-reject-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        reason: "Keep this candidate rejected.",
      }),
    },
  );
  const approveAfterReject = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "single-review-approve-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );
  const detail = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}`,
    { headers: projectHeaders },
  );

  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  assert.deepEqual(
    [approveAfterReject.status, approveAfterReject.body.code],
    [409, "SCRIPT_VERSION_ALREADY_REVIEWED"],
  );
  assert.deepEqual(detail.body.reviewDecision, rejected.body.reviewDecision);
  assert.deepEqual(detail.body.currentApproved, null);
});

test("an archived candidate cannot cross the human approval barrier", async (t) => {
  const harness = await createReadyGenerationHarness(t);
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-for-archived-review-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const candidate = generated.body.scriptVersion;
  const archived = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/archive`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "archive-before-review-0001" },
      body: JSON.stringify({ expectedLifecycleVersion: 0, reason: "Withdraw before review." }),
    },
  );
  const approved = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "approve-archived-review-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );

  assert.equal(archived.status, 200, JSON.stringify(archived.body));
  assert.deepEqual(
    [approved.status, approved.body.code],
    [409, "SCRIPT_VERSION_ARCHIVED"],
  );
});

test("a candidate publish fault rolls back before the barrier and a clean retry survives restart", async (t) => {
  let injectManifestFailure = true;
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: { async run() { return fixtureRoleOutput(); } },
  });
  const generationProfiles = [fixtureProfile()];
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles,
    beforeTransactionReplace({ targetPath, phase }) {
      if (
        injectManifestFailure
        && phase === "before-backup"
        && targetPath.includes(`${path.sep}.intranet-runtime${path.sep}`)
      ) {
        injectManifestFailure = false;
        throw new Error("injected candidate manifest replacement failure");
      }
    },
  });
  const task = await createDataReadyTask(harness.url);
  const body = JSON.stringify({
    expectedTaskVersion: task.version,
    expectedTaskDigest: task.digest,
    profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
  });

  const failed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "candidate-atomic-fault-0001" },
    body,
  });
  const afterFailure = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions`,
    { headers: projectHeaders },
  );
  const retried = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "candidate-atomic-retry-0001" },
    body,
  });
  const restarted = createIntranetWorkbench({
    workspaceRoot: harness.workspaceRoot,
    env: {},
    scriptDevelopment: adapter,
    generationProfiles,
  });
  const afterRestart = await restarted.listScriptVersions({
    context: { projectId: "project-local", actorId: "local-operator" },
    taskId: task.id,
  });
  const governance = await restarted.getGovernanceLog({
    context: { projectId: "project-local", actorId: "local-operator" },
  });

  assert.deepEqual([failed.status, failed.body.code], [500, "INTRANET_INTERNAL_ERROR"]);
  assert.deepEqual(afterFailure.body.scriptVersions, []);
  assert.equal(retried.status, 201, JSON.stringify(retried.body));
  assert.equal(retried.body.scriptVersion.id, "SCRIPT-000001");
  assert.deepEqual(afterRestart.scriptVersions, [retried.body.scriptVersion]);
  assert.deepEqual(afterRestart.recovery, { source: "current", stale: false });
  const candidateAudit = governance.audit.filter(({ eventType }) => eventType === "script-version.candidate-created");
  assert.equal(candidateAudit.length, 1);
  assert.match(candidateAudit[0].receiptId, /^RECEIPT-\d{6}$/);
  assert.equal(
    candidateAudit[0].capabilityBindingDigest,
    retried.body.scriptVersion.provenance.capabilityBindingDigest,
  );
  assert.equal(
    candidateAudit[0].doctorReceiptId,
    retried.body.scriptVersion.provenance.doctorReceipt.id,
  );
  assert.equal(
    candidateAudit[0].doctorReceiptDigest,
    retried.body.scriptVersion.provenance.doctorReceipt.digest,
  );
  assert.equal(Object.hasOwn(candidateAudit[0], "doctorReceipt"), false);
  assert.equal(governance.outbox.some(({ auditId }) => auditId === candidateAudit[0].id), true);
});

test("a digest-inconsistent current ScriptVersion falls back to the last-good repository", async (t) => {
  const harness = await createReadyGenerationHarness(t);
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-before-state-tamper-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const statePath = path.join(harness.workspaceRoot, "data", "intranet-workbench-state.json");
  const state = JSON.parse(await readFile(statePath, "utf8"));
  state.scriptVersions[generated.body.scriptVersion.id].plan.content = "tampered without updating digests";
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");

  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });

  assert.equal(listed.status, 200, JSON.stringify(listed.body));
  assert.deepEqual(listed.body.scriptVersions, [generated.body.scriptVersion]);
  assert.deepEqual(listed.body.recovery, {
    source: "last-good",
    stale: true,
    reason: "CURRENT_STATE_INVALID",
  });
});

test("a rehashed candidate with a broken doctor capability chain falls back to last-good", async (t) => {
  const harness = await createReadyGenerationHarness(t);
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-before-binding-tamper-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  assert.equal(generated.status, 201, JSON.stringify(generated.body));

  const candidate = generated.body.scriptVersion;
  const statePath = path.join(harness.workspaceRoot, "data", "intranet-workbench-state.json");
  const manifestPath = path.join(
    harness.workspaceRoot,
    ".intranet-runtime",
    "script-candidates",
    candidate.projectId,
    candidate.id,
    "manifest.json",
  );
  const state = JSON.parse(await readFile(statePath, "utf8"));
  const scriptVersion = state.scriptVersions[candidate.id];
  scriptVersion.provenance.capabilityBindingDigest = "f".repeat(64);
  delete scriptVersion.digest;
  scriptVersion.digest = canonicalDigest(scriptVersion);
  const receipt = Object.values(state.receipts)
    .find((candidateReceipt) => candidateReceipt.scriptVersionId === candidate.id);
  receipt.scriptVersionDigest = scriptVersion.digest;
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  await writeFile(manifestPath, `${JSON.stringify({ scriptVersion, receipt }, null, 2)}\n`, "utf8");

  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  const approval = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "approval-after-binding-tamper-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );

  assert.equal(listed.status, 200, JSON.stringify(listed.body));
  assert.deepEqual(listed.body.scriptVersions, [candidate]);
  assert.deepEqual(listed.body.recovery, {
    source: "last-good",
    stale: true,
    reason: "CURRENT_STATE_INVALID",
  });
  assert.deepEqual([approval.status, approval.body.code], [503, "WORKBENCH_RECOVERY_REQUIRED"]);
});

test("a rehashed candidate cannot hide a stale doctor receipt self-digest", async (t) => {
  const harness = await createReadyGenerationHarness(t);
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-before-doctor-digest-tamper-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  assert.equal(generated.status, 201, JSON.stringify(generated.body));

  const candidate = generated.body.scriptVersion;
  const statePath = path.join(harness.workspaceRoot, "data", "intranet-workbench-state.json");
  const manifestPath = path.join(
    harness.workspaceRoot,
    ".intranet-runtime",
    "script-candidates",
    candidate.projectId,
    candidate.id,
    "manifest.json",
  );
  const state = JSON.parse(await readFile(statePath, "utf8"));
  const scriptVersion = state.scriptVersions[candidate.id];
  scriptVersion.provenance.doctorReceipt.verifiedAt = "2026-07-28T12:00:01.000Z";
  delete scriptVersion.digest;
  scriptVersion.digest = canonicalDigest(scriptVersion);
  const receipt = Object.values(state.receipts)
    .find((candidateReceipt) => candidateReceipt.scriptVersionId === candidate.id);
  receipt.scriptVersionDigest = scriptVersion.digest;
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  await writeFile(manifestPath, `${JSON.stringify({ scriptVersion, receipt }, null, 2)}\n`, "utf8");

  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });

  assert.equal(listed.status, 200, JSON.stringify(listed.body));
  assert.deepEqual(listed.body.scriptVersions, [candidate]);
  assert.deepEqual(listed.body.recovery, {
    source: "last-good",
    stale: true,
    reason: "CURRENT_STATE_INVALID",
  });
});

test("a legacy candidate record without an execution disposition fails closed", async (t) => {
  const harness = await createReadyGenerationHarness(t);
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-before-disposition-removal-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  const candidate = generated.body.scriptVersion;
  const statePath = path.join(harness.workspaceRoot, "data", "intranet-workbench-state.json");
  const manifestPath = path.join(
    harness.workspaceRoot,
    ".intranet-runtime",
    "script-candidates",
    candidate.projectId,
    candidate.id,
    "manifest.json",
  );
  const state = JSON.parse(await readFile(statePath, "utf8"));
  const scriptVersion = state.scriptVersions[candidate.id];
  delete scriptVersion.executionDisposition;
  delete scriptVersion.validation.executionDisposition;
  delete scriptVersion.digest;
  scriptVersion.digest = canonicalDigest(scriptVersion);
  const receipt = Object.values(state.receipts)
    .find((candidateReceipt) => candidateReceipt.scriptVersionId === candidate.id);
  receipt.scriptVersionDigest = scriptVersion.digest;
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  await writeFile(manifestPath, `${JSON.stringify({ scriptVersion, receipt }, null, 2)}\n`, "utf8");

  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });

  assert.equal(listed.status, 200, JSON.stringify(listed.body));
  assert.deepEqual(listed.body.scriptVersions, [candidate]);
  assert.deepEqual(listed.body.recovery, {
    source: "last-good",
    stale: true,
    reason: "CURRENT_STATE_INVALID",
  });
});

test("a schema-v2 approved ScriptVersion missing its disposition migrates as blocked and never executes", async (t) => {
  const harness = await createReadyGenerationHarness(t);
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-before-legacy-v2-migration-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  const candidate = generated.body.scriptVersion;
  const approval = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "approval-before-legacy-v2-migration-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );
  assert.equal(approval.status, 200, JSON.stringify(approval.body));

  const statePath = path.join(harness.workspaceRoot, "data", "intranet-workbench-state.json");
  const manifestPath = path.join(
    harness.workspaceRoot,
    ".intranet-runtime",
    "script-candidates",
    candidate.projectId,
    candidate.id,
    "manifest.json",
  );
  const state = JSON.parse(await readFile(statePath, "utf8"));
  state.schemaVersion = 2;
  delete state.sequences.run;
  delete state.legacyNonExecutingScriptVersions;
  delete state.runIntents;
  delete state.runRecords;
  const legacyScript = state.scriptVersions[candidate.id];
  delete legacyScript.executionDisposition;
  delete legacyScript.validation.executionDisposition;
  delete legacyScript.digest;
  legacyScript.digest = canonicalDigest(legacyScript);
  const receipt = Object.values(state.receipts)
    .find((candidateReceipt) => candidateReceipt.scriptVersionId === candidate.id);
  for (const candidateReceipt of Object.values(state.receipts)) {
    if (candidateReceipt.scriptVersionId === candidate.id) {
      candidateReceipt.scriptVersionDigest = legacyScript.digest;
    }
  }
  state.reviews[candidate.id].scriptVersionDigest = legacyScript.digest;
  delete state.reviews[candidate.id].validation.executionDisposition;
  state.currentApprovedByTask[task.id].scriptVersionDigest = legacyScript.digest;
  delete state.currentApprovedByTask[task.id].executionDisposition;
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  await writeFile(manifestPath, `${JSON.stringify({ scriptVersion: legacyScript, receipt }, null, 2)}\n`, "utf8");

  const migrated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  assert.deepEqual(migrated.body.recovery, { source: "current", stale: false }, JSON.stringify(migrated.body));
  const preview = await requestJson(harness.url, "/api/intranet/runs/preview", {
    method: "POST",
    headers: projectHeaders,
    body: JSON.stringify({ selections: [{ taskId: task.id, scriptVersionId: candidate.id }] }),
  });
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.eligible, false);
  assert.deepEqual(preview.body.blockers, [{
    code: "RUN_SCRIPT_NON_EXECUTING",
    order: 0,
    taskId: task.id,
    scriptVersionId: candidate.id,
    reason: "MISSING_EXECUTION_DISPOSITION",
  }]);
  const blocked = await requestJson(harness.url, "/api/intranet/runs", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "run-legacy-v2-missing-disposition-0001" },
    body: JSON.stringify({
      confirm: true,
      previewDigest: preview.body.previewDigest,
      selections: [{ taskId: task.id, scriptVersionId: candidate.id }],
    }),
  });
  assert.equal(blocked.status, 201, JSON.stringify(blocked.body));
  assert.equal(blocked.body.runRecord.status, "blocked");
  assert.equal(blocked.body.runRecord.summary.passed, 0);
  assert.equal(blocked.body.runRecord.summary.quarantined, 1);
  assert.equal(blocked.body.runRecord.executions[0].executionDisposition.reason, "MISSING_EXECUTION_DISPOSITION");
  assert.equal(harness.processCalls(), 1, "legacy missing disposition must never start formal execution");
});

test("task freshness changing during generation blocks the commit and publishes no late candidate", async (t) => {
  let releaseProcess;
  let markStarted;
  const processStarted = new Promise((resolve) => { markStarted = resolve; });
  const processRelease = new Promise((resolve) => { releaseProcess = resolve; });
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        markStarted();
        await processRelease;
        return fixtureRoleOutput();
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    }],
  });
  const task = await createDataReadyTask(harness.url);

  const generation = requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-late-freshness-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  await processStarted;
  const archived = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/archive`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "archive-during-generation-0001" },
    body: JSON.stringify({ expectedVersion: task.version, reason: "Freshness fault injection" }),
  });
  assert.equal(archived.status, 200, JSON.stringify(archived.body));
  releaseProcess();
  const generated = await generation;
  const restored = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/restore`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "restore-after-generation-drift-0001" },
    body: JSON.stringify({ expectedVersion: archived.body.task.version }),
  });
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });

  assert.deepEqual([generated.status, generated.body.code], [409, "GENERATION_FRESHNESS_CHANGED"]);
  assert.equal(generated.body.details.diagnostics.phase, "finalization");
  assert.equal(
    governance.body.audit.some(({ id, eventType, failureCode, failurePhase }) => (
      id === generated.body.details.diagnostics.auditId
      && eventType === "script-version.generation-failed"
      && failureCode === "GENERATION_FRESHNESS_CHANGED"
      && failurePhase === "finalization"
    )),
    true,
  );
  assert.deepEqual(listed.body.scriptVersions, []);
});

test("different idempotency keys cannot run two generations for the same task concurrently", async (t) => {
  let release;
  let markStarted;
  let calls = 0;
  const started = new Promise((resolve) => { markStarted = resolve; });
  const held = new Promise((resolve) => { release = resolve; });
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        calls += 1;
        markStarted();
        await held;
        return fixtureRoleOutput();
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);
  const body = JSON.stringify({
    expectedTaskVersion: task.version,
    expectedTaskDigest: task.digest,
    profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
  });
  const first = requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-task-busy-first-0001" },
    body,
  });
  await started;
  const secondPromise = requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-task-busy-second-0001" },
    body,
  });
  setTimeout(release, 50);
  const [firstResult, second] = await Promise.all([first, secondPromise]);
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });

  assert.equal(firstResult.status, 201, JSON.stringify(firstResult.body));
  assert.deepEqual([second.status, second.body.code], [409, "GENERATION_TASK_BUSY"]);
  assert.equal(calls, 1);
  assert.equal(listed.body.scriptVersions.length, 1);
});

test("approval after restart accepts a renewed doctor lease with the same stable capability binding", async (t) => {
  const combination = fixtureCombination();
  const generationReceipt = fixtureDoctorReceipt(combination, {
    id: "DOCTOR-FIXTURE-LEASE-0001",
    verifiedAt: "2026-07-28T12:00:00.000Z",
    expiresAt: "2026-07-28T12:05:00.000Z",
  });
  const capabilityBindingDigest = generationReceipt.capabilityBindingDigest;
  const generationAdapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: generationReceipt,
    now: () => "2026-07-28T12:01:00.000Z",
    processHarness: { async run() { return fixtureRoleOutput(); } },
  });
  const generationProfiles = [fixtureProfile()];
  const harness = await createHarness(t, {
    scriptDevelopment: generationAdapter,
    generationProfiles,
  });
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-doctor-lease-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  const candidate = generated.body.scriptVersion;

  const renewedAdapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination, {
      id: "DOCTOR-FIXTURE-LEASE-0002",
      verifiedAt: "2026-07-28T12:06:00.000Z",
      expiresAt: "2026-07-28T12:10:00.000Z",
    }),
    now: () => "2026-07-28T12:07:00.000Z",
    processHarness: { async run() { throw new Error("approval must not regenerate"); } },
  });
  const restarted = createIntranetWorkbench({
    workspaceRoot: harness.workspaceRoot,
    env: {},
    scriptDevelopment: renewedAdapter,
    generationProfiles,
  });
  const approved = await restarted.approveScriptVersion({
    context: {
      projectId: "project-local",
      actorId: "local-operator",
      idempotencyKey: "approval-doctor-lease-0001",
    },
    taskId: task.id,
    scriptVersionId: candidate.id,
    expectedScriptVersion: candidate.version,
    expectedScriptDigest: candidate.digest,
    expectedCurrentPointerVersion: 0,
    confirm: true,
  });

  assert.equal(approved.reviewDecision.decision, "approved");
  assert.equal(candidate.provenance.capabilityBindingDigest, capabilityBindingDigest);
  assert.equal(candidate.provenance.doctorReceipt.id, "DOCTOR-FIXTURE-LEASE-0001");
  assert.equal(approved.reviewDecision.validation.capabilityBindingDigest, capabilityBindingDigest);
  assert.equal(approved.reviewDecision.validation.doctorReceiptDigest, renewedAdapter
    ? (await renewedAdapter.doctor()).doctorReceipt.digest
    : "unreachable");
});

test("approval after restart rejects stable capability drift and leaves regeneration required", async (t) => {
  const combination = fixtureCombination();
  const generationProfiles = [fixtureProfile()];
  const generationAdapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination, {
      id: "DOCTOR-FIXTURE-APPROVAL-0001",
    }),
    processHarness: { async run() { return fixtureRoleOutput(); } },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: generationAdapter,
    generationProfiles,
  });
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-before-approval-binding-drift-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  const candidate = generated.body.scriptVersion;

  const driftedAdapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination, {
      id: "DOCTOR-FIXTURE-APPROVAL-0002",
      promptPolicyDigest: "e".repeat(64),
    }),
    processHarness: { async run() { throw new Error("approval must not regenerate"); } },
  });
  const restarted = createIntranetWorkbench({
    workspaceRoot: harness.workspaceRoot,
    env: {},
    scriptDevelopment: driftedAdapter,
    generationProfiles,
  });

  await assert.rejects(
    restarted.approveScriptVersion({
      context: {
        projectId: "project-local",
        actorId: "local-operator",
        idempotencyKey: "approval-after-binding-drift-0001",
      },
      taskId: task.id,
      scriptVersionId: candidate.id,
      expectedScriptVersion: candidate.version,
      expectedScriptDigest: candidate.digest,
      expectedCurrentPointerVersion: 0,
      confirm: true,
    }),
    (error) => error.code === "SCRIPT_APPROVAL_FRESHNESS_BLOCKED",
  );
  const listed = await restarted.listScriptVersions({
    context: { projectId: "project-local", actorId: "local-operator" },
    taskId: task.id,
  });
  assert.equal(listed.scriptVersions.length, 1);
  assert.equal(listed.scriptVersions[0].reviewDecision, undefined);
});

test("doctor stable capability binding drift during generation blocks the commit even when versions are unchanged", async (t) => {
  const combination = fixtureCombination();
  const firstReceipt = sealFixtureDoctorReceipt(fixtureDoctorReceipt(combination));
  const secondReceipt = sealFixtureDoctorReceipt(fixtureDoctorReceipt(combination, {
    id: "DOCTOR-FIXTURE-0002",
    cliDigest: "d".repeat(64),
  }));
  let doctorCalls = 0;
  const harness = await createHarness(t, {
    scriptDevelopment: {
      async doctor() {
        doctorCalls += 1;
        return {
          ok: true,
          ready: true,
          blockers: [],
          combination,
          supportedCombination: combination,
          doctorReceipt: doctorCalls === 1 ? firstReceipt : secondReceipt,
        };
      },
      async develop() {
        return fixtureRoleOutput();
      },
      async validate({ output }) {
        return output;
      },
    },
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-doctor-drift-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const candidates = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions`,
    { headers: projectHeaders },
  );
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });

  assert.deepEqual([generated.status, generated.body.code], [409, "GENERATION_DOCTOR_CHANGED"]);
  assert.equal(generated.body.details.diagnostics.phase, "finalization");
  assert.equal(
    governance.body.audit.some(({ id, eventType, failureCode, failurePhase }) => (
      id === generated.body.details.diagnostics.auditId
      && eventType === "script-version.generation-failed"
      && failureCode === "GENERATION_DOCTOR_CHANGED"
      && failurePhase === "finalization"
    )),
    true,
  );
  assert.deepEqual(candidates.body.scriptVersions, []);
});

test("an unauthorized role tool terminates generation and publishes no candidate", async (t) => {
  const output = fixtureRoleOutput();
  output.roles[0].tools = ["root-shell"];
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-forbidden-tool-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });

  assert.deepEqual([generated.status, generated.body.code], [409, "GENERATION_ROLE_TOOL_VIOLATION"]);
  assert.deepEqual(listed.body.scriptVersions, []);
  assert.equal(harness.processCalls(), 1);
});

test("a role cannot claim another role's staged write", async (t) => {
  const output = fixtureRoleOutput();
  output.roles[0].writes = [output.spec.path];
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-cross-role-write-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual([generated.status, generated.body.code], [409, "GENERATION_ROLE_PATH_VIOLATION"]);
});

test("unexpected role transcript fields are rejected instead of being persisted", async (t) => {
  const output = fixtureRoleOutput();
  output.roles[1].transcript = "TOP-SECRET-ROLE-TRANSCRIPT";
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-role-extra-field-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_OUTPUT_FIELD_UNEXPECTED"],
  );
  assert.equal(JSON.stringify(generated.body).includes("TOP-SECRET-ROLE-TRANSCRIPT"), false);
  assert.equal(JSON.stringify(governance.body).includes("TOP-SECRET-ROLE-TRANSCRIPT"), false);
});

test("an undeclared extra output file is isolated instead of becoming a candidate", async (t) => {
  const output = fixtureRoleOutput();
  output.files.push({ path: "notes/unexpected.txt", content: "unexpected output" });
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-extra-file-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });

  assert.deepEqual([generated.status, generated.body.code], [409, "GENERATION_FILE_MANIFEST_UNEXPECTED"]);
  assert.deepEqual(listed.body.scriptVersions, []);
});

test("a protected logical output path is rejected even when the child declares it", async (t) => {
  const output = fixtureRoleOutput();
  const protectedPath = "config/intranet-opencode/prompts/playwright-test-planner.md";
  output.spec.path = protectedPath;
  output.files[0].path = protectedPath;
  output.roles[1].writes = [protectedPath];
  output.roles[2].writes = [protectedPath];
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-protected-path-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual([generated.status, generated.body.code], [409, "GENERATION_PROTECTED_PATH"]);
});

test("official Playwright execution-safe APIs remain available to generated specs", async (t) => {
  const cases = [
    ["browser-evaluate-global", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    const href = await page.evaluate(() => window.location.href);\n    expect(href).toMatch(/^https?:/);\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    )],
    ["computed-record-data", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    const field = "label";\n    await expect(page.getByRole("status")).toHaveText(rec.data[field]);',
    )],
    ["step-info-safe", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    await test.step("record context", async step => {\n      await step.attach("record", { body: rec.name, contentType: "text/plain" });\n      expect(step.titlePath.length).toBeGreaterThan(0);\n    });\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    )],
    ["timeouts-use-and-parallel", (source) => source
      .replace(
        'const records = loadTestRecords("DATA-000001");',
        'const records = loadTestRecords("DATA-000001");\ntest.use({ locale: "en-US" });\ntest.describe.configure({ mode: "parallel" });\ntest.describe.parallel("parallel group", () => {});',
      )
      .replace(
        '    await page.goto("/");',
        '    test.setTimeout(30_000);\n    test.slow();\n    await page.goto("/");',
      )],
    ["safe-test-details", (source) => source.replace(
      'test("frozen neutral behavior " + rec.name, async ({ page }) => {',
      'test("frozen neutral behavior " + rec.name, { tag: "@smoke", annotation: { type: "issue", description: "TRACE-1" } }, async ({ page }) => {',
    )],
  ];
  for (const [name, mutate] of cases) {
    await t.test(name, async (t) => {
      const output = fixtureRoleOutput();
      output.spec.content = mutate(output.spec.content);
      output.files[0].content = output.spec.content;
      const harness = await createOutputGenerationHarness(t, output);
      const task = await createDataReadyTask(harness.url);

      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-safe-playwright-${name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });

      assert.equal(generated.status, 201, JSON.stringify(generated.body));
      assert.equal(generated.body.scriptVersion.validation.status, "passed");
    });
  }
});

test("a skipped or focused spec fails static validation before candidate publication", async (t) => {
  const cases = [
    ["skip", (source) => source.replace('test("frozen', 'test.skip("frozen')],
    ["spaced-skip", (source) => source.replace('test("frozen', 'test . skip("frozen')],
    ["computed-skip", (source) => source.replace('test("frozen', 'test["skip"]("frozen')],
    ["indirect-skip-call", (source) => source.replace('test("frozen', 'test["skip"].call(test, "frozen')],
    ["optional-computed-skip", (source) => source.replace('test("frozen', 'test?.["skip"]("frozen')],
    ["only", (source) => source.replace('test("frozen', 'test.only("frozen')],
    ["computed-only", (source) => source.replace('test("frozen', 'test[`only`]("frozen')],
    ["describe-only", (source) => `${source}\ntest.describe.only("focused", () => {});\n`],
    ["computed-describe-only", (source) => `${source}\ntest["describe"]["only"]("focused", () => {});\n`],
    ["describe-fixme", (source) => `${source}\ntest.describe.fixme("disabled", () => {});\n`],
    ["computed-describe-fixme", (source) => `${source}\ntest["describe"]?.["fixme"]("disabled", () => {});\n`],
    ["describe-serial", (source) => `test.describe.serial("serial", () => {});\n${source}`],
    ["describe-configure-serial", (source) => `test.describe.configure({ mode: "serial" });\n${source}`],
    ["describe-configure-computed-serial", (source) => `test.describe.configure({ ["mo" + "de"]: "serial" });\n${source}`],
    ["describe-configure-bound-key-serial", (source) => `const configureKey = "mode";\ntest.describe.configure({ [configureKey]: "serial" });\n${source}`],
    ["describe-configure-spread-serial", (source) => `test.describe.configure({ ...{ mode: "serial" } });\n${source}`],
  ];
  for (const [name, mutate] of cases) {
    await t.test(name, async (t) => {
      const output = fixtureRoleOutput();
      output.spec.content = mutate(output.spec.content);
      output.files[0].content = output.spec.content;
      const harness = await createOutputGenerationHarness(t, output);
      const task = await createDataReadyTask(harness.url);

      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-static-spec-${name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });
      const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
        headers: projectHeaders,
      });

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
      );
      assert.equal(generated.body.details.blockers.includes("NON_EXECUTING_OR_FOCUSED_TEST"), true);
      assert.deepEqual(listed.body.scriptVersions, []);
    });
  }
});

test("a dynamic computed test API fails closed before candidate publication", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'test("frozen',
    'test[rec.data.modifier]("frozen',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-dynamic-test-api-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual([generated.status, generated.body.code], [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"]);
  assert.equal(generated.body.details.blockers.includes("DYNAMIC_TEST_API_FORBIDDEN"), true);
});

test("an indirect reference to the Playwright test binding fails closed", async (t) => {
  const cases = [
    ["alias", "    const t = test;\n    t.fixme();"],
    ["destructure", "    const { fixme } = test;\n    fixme();"],
    ["array", "    [test][0].fixme();"],
    ["conditional", "    (rec.data.useFixme ? test : test).fixme();"],
  ];
  for (const [name, statement] of cases) {
    await t.test(name, async (t) => {
      const output = fixtureRoleOutput();
      output.spec.content = output.spec.content.replace(
        '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
        `${statement}\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);`,
      );
      output.files[0].content = output.spec.content;
      const harness = await createOutputGenerationHarness(t, output);
      const task = await createDataReadyTask(harness.url);

      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-indirect-test-${name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
      );
      assert.equal(generated.body.details.blockers.includes("DYNAMIC_TEST_API_FORBIDDEN"), true);
    });
  }
});

test("a derived or bound Playwright test API cannot hide status controls", async (t) => {
  const cases = [
    ["value-of", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    test.valueOf().fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    )],
    ["chained-extend", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    test.extend({}).fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    )],
    ["extend", (source) => source.replace(
      "for (const rec of records) {",
      'const derived = test.extend({});\nderived("hidden", async ({}, info) => { info.skip(); });\nfor (const rec of records) {',
    )],
    ["bind", (source) => source.replace(
      "for (const rec of records) {",
      'const bound = test.bind(null);\nbound("hidden", async ({}, info) => { info.fixme(); });\nfor (const rec of records) {',
    )],
  ];
  for (const [name, mutate] of cases) {
    await t.test(name, async (t) => {
      const output = fixtureRoleOutput();
      output.spec.content = mutate(output.spec.content);
      output.files[0].content = output.spec.content;
      const harness = await createOutputGenerationHarness(t, output);
      const task = await createDataReadyTask(harness.url);
      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-derived-test-${name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
      );
      assert.equal(generated.body.details.blockers.includes("DYNAMIC_TEST_API_FORBIDDEN"), true);
    });
  }
});

test("non-canonical Playwright test acquisition fails closed", async (t) => {
  const cases = [
    ["namespace", (source) => source
      .replace(
        'import { test, expect } from "@playwright/test";',
        'import * as pw from "@playwright/test";',
      )
      .replace('test("frozen', 'pw.test("frozen'), "PLAYWRIGHT_TEST_BINDING_INVALID"],
    ["aliased-import", (source) => source
      .replace(
        'import { test, expect } from "@playwright/test";',
        'import { test as t, expect } from "@playwright/test";',
      )
      .replace('test("frozen', 't("frozen'), "PLAYWRIGHT_TEST_BINDING_INVALID"],
    ["dynamic-import", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    const pw = await import("@playwright/test");\n    pw.test.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    ), "PLAYWRIGHT_TEST_BINDING_INVALID"],
    ["require", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    const { test: acquiredTest } = require("@playwright/test");\n    acquiredTest.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    ), "PLAYWRIGHT_TEST_BINDING_INVALID"],
    ["member-require", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    module.require("@playwright/test").test.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    ), "PLAYWRIGHT_TEST_BINDING_INVALID"],
    ["create-require", (source) => source
      .replace(
        'import { test, expect } from "@playwright/test";',
        'import { test, expect } from "@playwright/test";\nimport { createRequire } from "node:module";',
      )
      .replace(
        '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
        '    const acquired = createRequire(import.meta.url)("@playwright/test").test;\n    acquired.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      ), "CANDIDATE_IMPORT_INVALID"],
    ["playwright-test-namespace", (source) => source
      .replace(
        'import { test, expect } from "@playwright/test";',
        'import { test, expect } from "@playwright/test";\nimport * as pw from "playwright/test";',
      )
      .replace(
        '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
        '    pw.test.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      ), "CANDIDATE_IMPORT_INVALID"],
    ["loader-namespace", (source) => source
      .replace(
        'import { loadTestRecords } from "../../src/data/testData";',
        'import * as dataLoader from "../../src/data/testData";',
      )
      .replace("loadTestRecords(\"DATA-000001\")", 'dataLoader.loadTestRecords("DATA-000001")'),
      "CANDIDATE_IMPORT_INVALID"],
    ["process-create-require", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    const acquired = process.getBuiltinModule("module").createRequire(import.meta.url)("@playwright/test").test;\n    acquired.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    ), "CANDIDATE_RUNTIME_ACCESS_FORBIDDEN"],
    ["computed-module-require", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    module["re" + "quire"]("@playwright/test").test.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    ), "CANDIDATE_RUNTIME_ACCESS_FORBIDDEN"],
    ["destructured-module-require", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    const { require: acquire } = module;\n    acquire("@playwright/test").test.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    ), "CANDIDATE_RUNTIME_ACCESS_FORBIDDEN"],
    ["reflect-module-require", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    Reflect.get(module, "require")("@playwright/test").test.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    ), "CANDIDATE_RUNTIME_ACCESS_FORBIDDEN"],
    ["ts-import-equals-playwright", (source) => source
      .replace(
        'import { test, expect } from "@playwright/test";',
        'import { test, expect } from "@playwright/test";\nimport pw = require("playwright/test");',
      )
      .replace(
        '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
        '    pw.test.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      ), "CANDIDATE_IMPORT_INVALID"],
    ["ts-import-equals-create-require", (source) => source
      .replace(
        'import { test, expect } from "@playwright/test";',
        'import { test, expect } from "@playwright/test";\nimport Module = require("node:module");',
      )
      .replace(
        '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
        '    const acquired = Module.createRequire(import.meta.url)("@playwright/test").test;\n    acquired.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      ), "CANDIDATE_IMPORT_INVALID"],
    ["global-alias-computed-runtime", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    const g = globalThis;\n    const p = g["pro" + "cess"];\n    const get = p["get" + "BuiltinModule"];\n    const m = get.call(p, "module");\n    const cr = m["create" + "Require"];\n    cr(import.meta.url)("@playwright/test").test.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    ), "CANDIDATE_RUNTIME_ACCESS_FORBIDDEN"],
    ["destructured-global-runtime", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    const { process: p } = globalThis;\n    const { getBuiltinModule: get } = p;\n    const { createRequire: cr } = get("module");\n    const acquired = cr(import.meta.url)("@playwright/test").test;\n    acquired.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    ), "CANDIDATE_RUNTIME_ACCESS_FORBIDDEN"],
    ["global-property-descriptor-runtime", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    const p = Object.getOwnPropertyDescriptor(globalThis, "process").value;\n    const acquired = p.getBuiltinModule("module").createRequire(import.meta.url)("@playwright/test").test;\n    acquired.fixme();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    ), "CANDIDATE_RUNTIME_ACCESS_FORBIDDEN"],
  ];
  for (const [name, mutate, blocker] of cases) {
    await t.test(name, async (t) => {
      const output = fixtureRoleOutput();
      output.spec.content = mutate(output.spec.content);
      output.files[0].content = output.spec.content;
      const harness = await createOutputGenerationHarness(t, output);
      const task = await createDataReadyTask(harness.url);

      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-test-acquisition-${name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
      );
      assert.equal(generated.body.details.blockers.includes(blocker), true);
    });
  }
});

test("test and describe details cannot change expected status through annotations", async (t) => {
  const cases = [
    ["test-skip", (source) => source.replace(
      'test("frozen neutral behavior " + rec.name, async ({ page }) => {',
      'test("frozen neutral behavior " + rec.name, { annotation: { type: "skip" } }, async ({ page }) => {',
    )],
    ["test-fail", (source) => source.replace(
      'test("frozen neutral behavior " + rec.name, async ({ page }) => {',
      'test("frozen neutral behavior " + rec.name, { annotation: [{ type: "fail" }] }, async ({ page }) => {',
    )],
    ["describe-fixme", (source) => source.replace(
      "for (const rec of records) {",
      'test.describe("disabled", { annotation: { type: "fixme" } }, () => {});\nfor (const rec of records) {',
    )],
    ["dynamic-details", (source) => source.replace(
      'test("frozen neutral behavior " + rec.name, async ({ page }) => {',
      'test("frozen neutral behavior " + rec.name, rec.data.details, async ({ page }) => {',
    )],
  ];
  for (const [name, mutate] of cases) {
    await t.test(name, async (t) => {
      const output = fixtureRoleOutput();
      output.spec.content = mutate(output.spec.content);
      output.files[0].content = output.spec.content;
      const harness = await createOutputGenerationHarness(t, output);
      const task = await createDataReadyTask(harness.url);
      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-test-details-${name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
      );
      assert.equal(generated.body.details.blockers.includes("NON_EXECUTING_OR_FOCUSED_TEST"), true);
    });
  }
});

test("eval and dynamic Function execution fail closed", async (t) => {
  const cases = [
    ["direct-eval", '    eval(\'test["fixme"]()\');'],
    ["indirect-eval", "    (0, eval)('test.fixme()');"],
    ["member-eval", "    globalThis.eval('test.fixme()');"],
    ["function", "    Function('test.fixme()')();"],
    ["new-function", "    (new Function('test.fixme()'))();"],
    ["constructor-function", "    (() => {}).constructor('test.fixme()')();"],
    ["reflect-function", '    Reflect.get(globalThis, "Function")("t", "t.fixme()")(test.extend({}));'],
    ["reflect-eval", '    globalThis.__pw = test.extend({});\n    Reflect.get(globalThis, "eval")("__pw.fixme()");'],
    ["computed-constructor", '    const F = (() => {})["con" + "structor"];\n    const acquired = F("return process.getBuiltinModule(\\"module\\").createRequire(import.meta.url)(\\"@playwright/test\\").test")();\n    acquired.fixme();'],
    ["destructured-function", '    const { Function: F } = globalThis;\n    F("test.fixme()")();'],
    ["destructured-reflect", '    const { Reflect: R } = globalThis;\n    R.get(globalThis, "eval")("test.fixme()");'],
    ["destructured-constructor", '    const { constructor: F } = (() => {});\n    F("test.fixme()")();'],
    ["descriptor-constructor", '    const F = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(() => {}), "constructor").value;\n    F("test.fixme()")();'],
  ];
  for (const [name, statement] of cases) {
    await t.test(name, async (t) => {
      const output = fixtureRoleOutput();
      output.spec.content = output.spec.content.replace(
        '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
        `${statement}\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);`,
      );
      output.files[0].content = output.spec.content;
      const harness = await createOutputGenerationHarness(t, output);
      const task = await createDataReadyTask(harness.url);

      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-dynamic-code-${name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
      );
      assert.equal(generated.body.details.blockers.includes("DYNAMIC_CODE_EXECUTION_FORBIDDEN"), true);
    });
  }
});

test("Playwright TestInfo cannot be acquired by test or hook callbacks", async (t) => {
  const cases = [
    ["test-info-skip", (source) => source.replace(
      "async ({ page }) => {",
      "async ({ page }, info) => {\n    info.skip();",
    )],
    ["test-info-fixme", (source) => source.replace(
      "async ({ page }) => {",
      "async ({ page }, info) => {\n    info.fixme();",
    )],
    ["test-info-fail", (source) => source.replace(
      "async ({ page }) => {",
      "async ({ page }, info) => {\n    info.fail();",
    )],
    ["rest-escape", (source) => source.replace(
      "async ({ page }) => {",
      "async (...args) => {\n    const page = args[0].page;\n    args[1].skip();",
    )],
    ["arguments-escape", (source) => source.replace(
      "async ({ page }) => {",
      "async function ({ page }) {\n    arguments[1].fixme();",
    )],
    ["before-each", (source) => source.replace(
      'const records = loadTestRecords("DATA-000001");',
      'const records = loadTestRecords("DATA-000001");\ntest.beforeEach(async ({ page }, info) => { info.skip(); });',
    )],
    ["step-info", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    await test.step("hidden", async step => { step.skip(); });\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    )],
    ["step-info-computed-skip", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    await test.step("hidden", async step => { step["sk" + "ip"](); });\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    )],
    ["step-info-alias", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    await test.step("hidden", async step => { const alias = step; alias.skip(); });\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    )],
    ["step-info-destructure", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    await test.step("hidden", async step => { const { skip } = step; skip(); });\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    )],
    ["step-info-attach-call", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    await test.step("hidden", async step => { await step.attach.call(step, "record", { body: "x", contentType: "text/plain" }); });\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    )],
    ["step-info-dynamic-member", (source) => source.replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    await test.step("hidden", async step => { step[rec.data.method](); });\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    )],
  ];
  for (const [name, mutate] of cases) {
    await t.test(name, async (t) => {
      const output = fixtureRoleOutput();
      output.spec.content = mutate(output.spec.content);
      output.files[0].content = output.spec.content;
      const harness = await createOutputGenerationHarness(t, output);
      const task = await createDataReadyTask(harness.url);

      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-test-info-${name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
      );
      assert.equal(generated.body.details.blockers.includes("TEST_INFO_ACCESS_FORBIDDEN"), true);
    });
  }
});

test("test.info and expected-status controls cannot be classified executable", async (t) => {
  const cases = [
    ["info-skip", "    test.info().skip();", "TEST_INFO_ACCESS_FORBIDDEN"],
    ["info-computed-fixme", '    test["info"]()["fixme"]();', "TEST_INFO_ACCESS_FORBIDDEN"],
    ["fail", "    test.fail();", "NON_EXECUTING_OR_FOCUSED_TEST"],
    ["computed-fail", '    test["fail"]();', "NON_EXECUTING_OR_FOCUSED_TEST"],
    ["step-skip", '    await test.step.skip("hidden", async () => {});', "NON_EXECUTING_OR_FOCUSED_TEST"],
  ];
  for (const [name, statement, blocker] of cases) {
    await t.test(name, async (t) => {
      const output = fixtureRoleOutput();
      output.spec.content = output.spec.content.replace(
        '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
        `${statement}\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);`,
      );
      output.files[0].content = output.spec.content;
      const harness = await createOutputGenerationHarness(t, output);
      const task = await createDataReadyTask(harness.url);
      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-status-control-${name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
      );
      assert.equal(generated.body.details.blockers.includes(blocker), true);
    });
  }
});

test("tagged-template test modifiers fail closed", async (t) => {
  const cases = [
    ["skip", '    test["skip"]`reason`;'],
    ["fixme", "    test.fixme`reason`;"],
    ["fail", "    test.fail`reason`;"],
    ["only", "    test.only`reason`;"],
  ];
  for (const [name, statement] of cases) {
    await t.test(name, async (t) => {
      const output = fixtureRoleOutput();
      output.spec.content = output.spec.content.replace(
        '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
        `${statement}\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);`,
      );
      output.files[0].content = output.spec.content;
      const harness = await createOutputGenerationHarness(t, output);
      const task = await createDataReadyTask(harness.url);
      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-tagged-modifier-${name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
      );
      assert.equal(generated.body.details.blockers.includes("NON_EXECUTING_OR_FOCUSED_TEST"), true);
    });
  }
});

test("a spec parser error fails closed before candidate publication", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = `${output.spec.content}\n{`;
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-spec-parser-error-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual([generated.status, generated.body.code], [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"]);
  assert.equal(generated.body.details.blockers.includes("SPEC_SYNTAX_INVALID"), true);
});

test("a Healer fixme is published only as a non-executing review-required candidate", async (t) => {
  const generatorCheckpoint = fixtureRoleOutput().spec.content;
  const output = fixtureRoleOutputV2Base();
  output.spec.content = output.spec.content.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    test [ "fixme" ] ();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  );
  output.files[0].content = output.spec.content;
  output.transcriptReceipt = fixtureTranscriptReceipt({
    output,
    checkpointSpecContent: generatorCheckpoint,
    debugCount: 1,
    editCount: 1,
  });
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-healer-fixme-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  const candidate = generated.body.scriptVersion;
  assert.deepEqual(candidate.executionDisposition, {
    status: "non-executing",
    reason: "HEALER_FIXME",
    fixmeCount: 1,
  });
  assert.equal(candidate.validation.status, "review-required");
  assert.deepEqual(candidate.validation.executionDisposition, candidate.executionDisposition);

  const approval = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "approval-healer-fixme-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });
  const execution = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/execute`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "execute-healer-fixme-remains-closed-0001" },
    body: "{}",
  });
  const preview = await requestJson(harness.url, "/api/intranet/runs/preview", {
    method: "POST",
    headers: projectHeaders,
    body: JSON.stringify({ selections: [{ taskId: task.id, scriptVersionId: candidate.id }] }),
  });

  assert.equal(approval.status, 200, JSON.stringify(approval.body));
  assert.equal(approval.body.reviewDecision.decision, "approved");
  assert.equal(approval.body.reviewDecision.validation.validationStatus, "review-required");
  assert.deepEqual(
    approval.body.reviewDecision.validation.executionDisposition,
    candidate.executionDisposition,
  );
  assert.equal(approval.body.currentApproved.validationStatus, "review-required");
  assert.deepEqual(approval.body.currentApproved.executionDisposition, candidate.executionDisposition);
  assert.deepEqual([execution.status, execution.body.code], [409, "EXECUTION_REQUIRES_PROJECT_RUN"]);
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.eligible, false);
  assert.deepEqual(preview.body.blockers, [{
    code: "RUN_SCRIPT_NON_EXECUTING",
    order: 0,
    taskId: task.id,
    scriptVersionId: candidate.id,
    reason: "HEALER_FIXME",
  }]);
  const blockedRun = await requestJson(harness.url, "/api/intranet/runs", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "run-healer-fixme-blocked-0001" },
    body: JSON.stringify({
      confirm: true,
      previewDigest: preview.body.previewDigest,
      selections: [{ taskId: task.id, scriptVersionId: candidate.id }],
    }),
  });
  assert.equal(blockedRun.status, 201, JSON.stringify(blockedRun.body));
  assert.equal(blockedRun.body.runRecord.status, "blocked");
  assert.deepEqual(blockedRun.body.runRecord.summary, {
    total: 1,
    passed: 0,
    failed: 0,
    timedOut: 0,
    interrupted: 0,
    skipped: 0,
    blocked: 1,
    quarantined: 1,
  });
  assert.deepEqual(blockedRun.body.runRecord.executions[0].executionDisposition, {
    status: "non-executing",
    reason: "HEALER_FIXME",
  });
  assert.equal(harness.processCalls(), 1, "formal execution must not start for a non-executing ScriptVersion");
  assert.equal(
    governance.body.audit.some(({ eventType, executionDisposition }) => (
      eventType === "script-version.candidate-created"
      && executionDisposition === "non-executing"
    )),
    true,
  );
  assert.equal(
    governance.body.audit.some(({ eventType, executionDisposition, executionReason, validationStatus }) => (
      eventType === "script-version.approved"
      && executionDisposition === "non-executing"
      && executionReason === "HEALER_FIXME"
      && validationStatus === "review-required"
    )),
    true,
  );
  const restarted = createIntranetWorkbench({
    workspaceRoot: harness.workspaceRoot,
    env: {},
    scriptDevelopment: harness.adapter,
    generationProfiles: [fixtureProfile()],
  });
  const afterRestart = await restarted.listScriptVersions({
    context: { projectId: "project-local", actorId: "local-operator" },
    taskId: task.id,
  });
  assert.equal(afterRestart.scriptVersions[0].validation.status, "review-required");
  assert.deepEqual(afterRestart.currentApproved.executionDisposition, candidate.executionDisposition);
  assert.equal(afterRestart.currentApproved.validationStatus, "review-required");
  const restartedHttp = createIntranetWorkbenchHttp({ workbench: restarted });
  const restartedServer = createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    if (!(await restartedHttp.handle(request, response, url))) response.writeHead(404).end();
  });
  await new Promise((resolve, reject) => {
    restartedServer.once("error", reject);
    restartedServer.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve) => restartedServer.close(resolve)));
  const restartedAddress = restartedServer.address();
  const persistedRun = await requestJson(
    `http://127.0.0.1:${restartedAddress.port}`,
    `/api/intranet/runs/${blockedRun.body.runRecord.id}`,
    { headers: projectHeaders },
  );
  assert.equal(persistedRun.status, 200, JSON.stringify(persistedRun.body));
  assert.deepEqual(persistedRun.body.runRecord, blockedRun.body.runRecord);
});

test("a mixed executable and HEALER_FIXME Run blocks executable lineage without quarantining it", async (t) => {
  let generationCalls = 0;
  let runnerCalls = 0;
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run(request) {
        generationCalls += 1;
        let output = fixtureRoleOutputV2Base();
        output = JSON.parse(JSON.stringify(output).replaceAll("AUT-000001", request.frozenInput.task.id));
        const datasetId = request.frozenInput.dataset.ref.datasetId;
        output.spec.content = output.spec.content.replaceAll("DATA-000001", datasetId);
        output.files[0].content = output.spec.content;
        const checkpointSpecContent = output.spec.content;
        if (generationCalls === 2) {
          output.spec.content = output.spec.content.replace(
            '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
            '    test [ "fixme" ] ();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
          );
          output.files[0].content = output.spec.content;
        }
        const receipt = fixtureTranscriptReceipt({
          output,
          checkpointSpecContent,
          debugCount: generationCalls === 2 ? 1 : 0,
          editCount: generationCalls === 2 ? 1 : 0,
        });
        receipt.bindings.generationRequestDigest = canonicalDigest({
          generationRequestId: request.generationRequestId,
          inputDigest: request.inputDigest,
          frozenInput: request.frozenInput,
        });
        const { digest: _oldDigest, ...receiptPayload } = receipt;
        receipt.digest = canonicalDigest(receiptPayload);
        return { ...output, transcriptReceipt: receipt };
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
    playwrightRunner: {
      async identity() { return {}; },
      async execute() {
        runnerCalls += 1;
        throw new Error("mixed blocked Run must not execute");
      },
      async readArtifact() { throw new Error("not exercised"); },
    },
  });

  const generateAndApprove = async (task, suffix) => {
    const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": `mixed-${suffix}-generate-0001` },
      body: JSON.stringify({
        expectedTaskVersion: task.version,
        expectedTaskDigest: task.digest,
        profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
      }),
    });
    assert.equal(generated.status, 201, JSON.stringify(generated.body));
    const scriptVersion = generated.body.scriptVersion;
    const approved = await requestJson(
      harness.url,
      `/api/intranet/tasks/${task.id}/script-versions/${scriptVersion.id}/approve`,
      {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `mixed-${suffix}-approve-0001` },
        body: JSON.stringify({
          expectedScriptVersion: scriptVersion.version,
          expectedScriptDigest: scriptVersion.digest,
          expectedCurrentPointerVersion: 0,
          confirm: true,
        }),
      },
    );
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    return scriptVersion;
  };

  const executableTask = await createDataReadyTask(harness.url, undefined, "mixed-executable");
  const executableScript = await generateAndApprove(executableTask, "executable");
  const fixmeTask = await createDataReadyTask(harness.url, undefined, "mixed-fixme");
  const fixmeScript = await generateAndApprove(fixmeTask, "fixme");
  const selections = [
    { taskId: executableTask.id, scriptVersionId: executableScript.id },
    { taskId: fixmeTask.id, scriptVersionId: fixmeScript.id },
  ];
  const preview = await requestJson(harness.url, "/api/intranet/runs/preview", {
    method: "POST",
    headers: projectHeaders,
    body: JSON.stringify({ selections }),
  });
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.deepEqual(preview.body.blockers.map(({ order, reason }) => [order, reason]), [[1, "HEALER_FIXME"]]);

  const blocked = await requestJson(harness.url, "/api/intranet/runs", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "mixed-disposition-run-0001" },
    body: JSON.stringify({ confirm: true, previewDigest: preview.body.previewDigest, selections }),
  });
  assert.equal(blocked.status, 201, JSON.stringify(blocked.body));
  assert.deepEqual(blocked.body.runRecord.summary, {
    total: 2,
    passed: 0,
    failed: 0,
    timedOut: 0,
    interrupted: 0,
    skipped: 0,
    blocked: 2,
    quarantined: 1,
  });
  assert.deepEqual(
    blocked.body.runRecord.executions.map(({ executionDisposition, outcome }) => [executionDisposition.status, outcome]),
    [["executable", "blocked"], ["non-executing", "quarantined"]],
  );
  assert.deepEqual(
    blocked.body.classification.entries.map(({ category, reasonCode }) => [category, reasonCode]),
    [
      ["non-executing", "RUN_BATCH_CONTAINS_NON_EXECUTING"],
      ["non-executing", "HEALER_FIXME"],
    ],
  );
  assert.equal(blocked.body.classification.summary.passed, 0);
  assert.equal(blocked.body.classification.summary.nonExecuting, 2);
  assert.equal(runnerCalls, 0);
});

test("a fixme without an official Healer lifecycle is rejected before publication", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    test?.["fixme"]();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-fixme-without-healer-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.equal(generated.body.details.blockers.includes("HEALER_FIXME_PROVENANCE_MISSING"), true);
  assert.deepEqual(listed.body.scriptVersions, []);
});

test("a generated plan cannot persist a concrete target base URL", async (t) => {
  const output = fixtureRoleOutput();
  output.plan.content = "# Plan\n\nOpen https://internal-target.example.test/app and verify the reviewed behavior.";
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-plan-url-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_PLAN_STATIC_VALIDATION_FAILED"],
  );
  assert.deepEqual(generated.body.details.blockers, ["INLINE_TARGET_URL"]);
  assert.equal(JSON.stringify(generated.body).includes("internal-target"), false);
});

test("a generated plan cannot persist a reviewed dataset business value", async (t) => {
  const output = fixtureRoleOutput();
  output.plan.content = "# Plan\n\nVerify that the status displays sample after the action.";
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-plan-data-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_PLAN_STATIC_VALIDATION_FAILED"],
  );
  assert.deepEqual(generated.body.details.blockers, ["REVIEWED_DATA_VALUE"]);
  assert.equal(JSON.stringify(generated.body).includes("sample"), false);
});

test("an unreviewed target secret reference blocks before plan generation", async (t) => {
  const output = fixtureRoleOutput();
  output.plan.content = "# Plan\n\nAuthenticate with resolved-plan-secret-sentinel before verifying the behavior.";
  const combination = fixtureCombination();
  let calls = 0;
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: { async run() { calls += 1; return structuredClone(output); } },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [{ ...fixtureProfile(), secretRefs: ["TARGET_TOKEN"] }],
    env: { TARGET_TOKEN: "resolved-plan-secret-sentinel" },
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-plan-secret-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_PROFILE_PREAUTH_REQUIRED"],
  );
  assert.deepEqual(generated.body.details, { secretRefs: ["TARGET_TOKEN"] });
  assert.equal(calls, 0);
  assert.equal(JSON.stringify(generated.body).includes("resolved-plan-secret-sentinel"), false);
});

test("a reviewed out-of-band secret capability generates and approves without reading the raw value", async (t) => {
  const rawTargetSecret = "RAW-TARGET-SECRET-MUST-STAY-OUTSIDE-THE-PLATFORM";
  let targetSecretReads = 0;
  let observedFrozenInput = null;
  const env = new Proxy({ TARGET_TOKEN: rawTargetSecret }, {
    get(target, key, receiver) {
      if (key === "TARGET_TOKEN") targetSecretReads += 1;
      return Reflect.get(target, key, receiver);
    },
  });
  const expectedMcpSetupBinding = fixtureExpectedMcpSetupBinding({ seedDigest: "4".repeat(64) });
  const combination = fixtureCurrentCombination({ expectedMcpSetupBinding });
  const publicCombination = {
    ...fixturePublicCombination(),
    agentToolContractVersion: combination.agentToolContractVersion,
    promptPolicyVersion: combination.promptPolicyVersion,
    roleContractVersion: combination.roleContractVersion,
    windowsJobRunnerContractVersion: combination.windowsJobRunnerContractVersion,
    windowsJobRunnerManifestDigest: combination.windowsJobRunnerManifestDigest,
  };
  const profile = { ...fixtureProfile(), secretRefs: ["TARGET_TOKEN"] };
  const capabilityBinding = fixtureCurrentRuntimeCapabilityBinding({
    profileDigest: profile.digest,
    targetRef: profile.targetRef,
    secretRefs: profile.secretRefs,
  });
  const receiptPayload = {
    schemaVersion: "intranet-opencode-runtime-doctor.v3",
    status: "passed",
    generationProfileDigest: profile.digest,
    capabilityBinding,
    capabilityBindingDigest: canonicalDigest(capabilityBinding),
    mcpLauncherDigest: expectedMcpSetupBinding.launcherDigest,
    seedDigest: expectedMcpSetupBinding.seedDigest,
    protocols: { promptPolicy: combination.promptPolicyVersion },
    windowsJobRunnerContractVersion: "intranet-windows-job-runner.v1",
    windowsJobRunnerExecutableDigest: "e".repeat(64),
    windowsJobRunnerManifestDigest: expectedMcpSetupBinding.windowsJobRunnerManifestDigest,
  };
  const doctorReceipt = { ...receiptPayload, digest: canonicalDigest(receiptPayload) };
  const outputBase = fixtureRoleOutputV2Base();
  const transcriptReceipt = fixtureTranscriptReceipt({
    expectedMcpSetupBinding,
    output: outputBase,
    schemaVersion: "intranet-opencode-transcript-receipt.v4",
  });
  const output = fixtureRoleOutputV2({ transcriptReceipt });
  const harness = await createHarness(t, {
    env,
    generationProfiles: [profile],
    scriptDevelopment: {
      async doctor() {
        return {
          ready: true,
          blockers: [],
          combination: publicCombination,
          supportedCombination: publicCombination,
          doctorReceipt: structuredClone(doctorReceipt),
        };
      },
      async develop({ frozenInput }) {
        observedFrozenInput = structuredClone(frozenInput);
        return structuredClone(output);
      },
      async validate({ output: candidateOutput }) {
        return structuredClone(candidateOutput);
      },
    },
  });
  const task = await createDataReadyTask(harness.url, [{
    name: "primary",
    data: { label: "sample", token: "${env:TARGET_TOKEN}" },
  }]);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-reviewed-secret-capability-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: profile.id, version: profile.version, digest: profile.digest },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  const candidate = generated.body.scriptVersion;
  const approved = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "approval-reviewed-secret-capability-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );
  const persistedState = await readFile(
    path.join(harness.workspaceRoot, "data", "intranet-workbench-state.json"),
    "utf8",
  );

  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(targetSecretReads, 0);
  assert.deepEqual(observedFrozenInput.profile.secretRefs, ["TARGET_TOKEN"]);
  assert.equal(JSON.stringify(observedFrozenInput).includes(rawTargetSecret), false);
  assert.equal(JSON.stringify(generated.body).includes(rawTargetSecret), false);
  assert.equal(persistedState.includes(rawTargetSecret), false);
});

test("unreviewed target secret references block before encoded child output can be published", async (t) => {
  const cases = [
    {
      name: "raw",
      secret: "resolved-spec-secret-sentinel",
      persisted: "resolved-spec-secret-sentinel",
    },
    {
      name: "percent",
      secret: "resolved-spec-secret-sentinel",
      persisted: "resolved%2Dspec%2Dsecret%2Dsentinel",
    },
    {
      name: "html",
      secret: "resolved-spec-secret-sentinel",
      persisted: "resolved&#45;spec&#45;secret&#45;sentinel",
    },
    {
      name: "javascript",
      secret: "resolved-spec-secret-sentinel",
      persisted: "resolved\\u002Dspec\\u002Dsecret\\u002Dsentinel",
    },
    {
      name: "nfd",
      secret: "café-secret-sentinel",
      persisted: "cafe\u0301-secret-sentinel",
    },
    {
      name: "low-entropy-secret",
      secret: "q",
      persisted: "q",
    },
  ];

  for (const fixtureCase of cases) {
    await t.test(fixtureCase.name, async (t) => {
      const output = fixtureRoleOutput();
      output.spec.content = `${output.spec.content}\n// ${fixtureCase.persisted}\n`;
      output.files[0].content = output.spec.content;
      const combination = fixtureCombination();
      let calls = 0;
      const adapter = createOpenCodeGenerationAdapter({
        supportedCombination: combination,
        configuration: combination,
        doctorReceipt: fixtureDoctorReceipt(combination),
        processHarness: { async run() { calls += 1; return structuredClone(output); } },
      });
      const harness = await createHarness(t, {
        scriptDevelopment: adapter,
        generationProfiles: [{ ...fixtureProfile(), secretRefs: ["TARGET_TOKEN"] }],
        env: { TARGET_TOKEN: fixtureCase.secret },
      });
      const task = await createDataReadyTask(harness.url);

      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-spec-secret-${fixtureCase.name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });
      const candidates = await requestJson(
        harness.url,
        `/api/intranet/tasks/${task.id}/script-versions`,
        { headers: projectHeaders },
      );

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_PROFILE_PREAUTH_REQUIRED"],
      );
      assert.deepEqual(generated.body.details, { secretRefs: ["TARGET_TOKEN"] });
      assert.equal(calls, 0);
      if (fixtureCase.secret.length >= 4) {
        assert.equal(JSON.stringify(generated.body).includes(fixtureCase.secret), false);
      }
      assert.deepEqual(candidates.body.scriptVersions, []);
    });
  }
});

test("candidate output rejects resolved target, proxy, and NO_PROXY material without echoing it", async (t) => {
  const cases = [
    {
      name: "explicit-target",
      persisted: "target%2Einternal%2Eexample",
      resolved: "https://target.internal.example/application",
      sensitiveValues: ["https://target.internal.example/application"],
      env: {},
    },
    {
      name: "proxy-env",
      persisted: "proxy%2Einternal",
      resolved: "http://proxy.internal:8080",
      sensitiveValues: ["http://proxy.internal:8080"],
      env: { HTTPS_PROXY: "http://proxy.internal:8080" },
    },
    {
      name: "no-proxy-env",
      persisted: "service%2Ecorp",
      resolved: "localhost,.internal.example,service.corp",
      sensitiveValues: ["localhost,.internal.example,service.corp"],
      env: { NO_PROXY: "localhost,.internal.example,service.corp" },
    },
    {
      name: "escaped-ca-path",
      persisted: String.raw`C:\\private\\ca.pem`,
      resolved: String.raw`C:\private\ca.pem`,
      sensitiveValues: [String.raw`C:\private\ca.pem`],
      env: {},
    },
  ];

  for (const fixtureCase of cases) {
    await t.test(fixtureCase.name, async (t) => {
      const output = fixtureRoleOutput();
      output.spec.content = `${output.spec.content}\n// ${fixtureCase.persisted}\n`;
      output.files[0].content = output.spec.content;
      const combination = fixtureCombination();
      const adapter = createOpenCodeGenerationAdapter({
        supportedCombination: combination,
        configuration: combination,
        doctorReceipt: fixtureDoctorReceipt(combination),
        processHarness: { async run() { return structuredClone(output); } },
      });
      const harness = await createHarness(t, {
        scriptDevelopment: adapter,
        generationProfiles: [fixtureProfile()],
        env: fixtureCase.env,
        sensitiveValues: fixtureCase.sensitiveValues,
      });
      const task = await createDataReadyTask(harness.url);
      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-sensitive-${fixtureCase.name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });
      const candidates = await requestJson(
        harness.url,
        `/api/intranet/tasks/${task.id}/script-versions`,
        { headers: projectHeaders },
      );
      const governance = await requestJson(harness.url, "/api/intranet/governance", {
        headers: projectHeaders,
      });

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_SENSITIVE_CONTENT_REJECTED"],
      );
      assert.deepEqual(generated.body.details.blockers, ["RESOLVED_SENSITIVE_VALUE"]);
      assert.equal(generated.body.details.diagnostics.phase, "generation");
      assert.match(generated.body.details.diagnostics.auditId, /^AUD-\d{6}$/);
      assert.equal(JSON.stringify(generated.body).includes(fixtureCase.persisted), false);
      assert.deepEqual(candidates.body.scriptVersions, []);
      assert.equal(JSON.stringify(governance.body).includes(fixtureCase.persisted), false);
      assert.equal(JSON.stringify(governance.body).includes(fixtureCase.resolved), false);
      assert.equal(
        governance.body.audit.some(({ eventType, failureCode }) => (
          eventType === "script-version.generation-failed"
          && failureCode === "GENERATION_SENSITIVE_CONTENT_REJECTED"
        )),
        true,
      );
    });
  }
});

test("opaque URI sensitive values do not turn the literal null into sensitive material", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = `${output.spec.content}\nconst absentValue = null;\n`;
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output, {
    sensitiveValues: ["mailto:qa@example.test"],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-sensitive-null-origin-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
});

test("bounded canonical plan views reject encoded URLs and reviewed data", async (t) => {
  const cases = [
    {
      name: "double-percent-url",
      plan: "# Plan\n\nOpen https%253A%252F%252Finternal-target.example.test/app.",
      blocker: "INLINE_TARGET_URL",
      leakedValue: "internal-target",
    },
    {
      name: "escaped-slash-url",
      plan: "# Plan\n\nOpen https:\\/\\/internal-target.example.test/app.",
      blocker: "INLINE_TARGET_URL",
      leakedValue: "internal-target",
    },
    {
      name: "numeric-html-url",
      plan: "# Plan\n\nOpen https&#58;//internal-target.example.test/app.",
      blocker: "INLINE_TARGET_URL",
      leakedValue: "internal-target",
    },
    {
      name: "javascript-escape-url",
      plan: "# Plan\n\nOpen https\\u003A\\u002F\\u002Finternal-target.example.test/app.",
      blocker: "INLINE_TARGET_URL",
      leakedValue: "internal-target",
    },
    {
      name: "percent-reviewed-data",
      plan: "# Plan\n\nExpect sensitive%2Dvalue after the symbolic step.",
      blocker: "REVIEWED_DATA_VALUE",
      leakedValue: "sensitive-value",
      records: [{ name: "primary", data: { label: "sensitive-value" } }],
    },
    {
      name: "unicode-normalization-reviewed-data",
      plan: "# Plan\n\nExpect cafe\u0301-value after the symbolic step.",
      blocker: "REVIEWED_DATA_VALUE",
      leakedValue: "café-value",
      records: [{ name: "primary", data: { label: "café-value" } }],
    },
  ];

  for (const fixtureCase of cases) {
    await t.test(fixtureCase.name, async (t) => {
      const output = fixtureRoleOutput();
      output.plan.content = fixtureCase.plan;
      let harness;
      harness = await createOutputGenerationHarness(t, output);
      const task = await createDataReadyTask(harness.url, fixtureCase.records);

      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-plan-${fixtureCase.name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_PLAN_STATIC_VALIDATION_FAILED"],
      );
      assert.deepEqual(generated.body.details.blockers, [fixtureCase.blocker]);
      assert.equal(JSON.stringify(generated.body).includes(fixtureCase.leakedValue), false);
    });
  }
});

test("low-entropy generic dataset primitives remain usable in ordinary plan prose", async (t) => {
  const output = fixtureRoleOutput();
  output.plan.content = "# Plan\n\nUse a structural step, note 1 retry, and continue when true.";
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url, [{
    name: "primary",
    data: { label: "sensitive-label", letter: "a", count: 1, enabled: true },
  }]);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-plan-low-entropy-data-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
});

test("meaningful string and numeric dataset literals remain protected in plan prose", async (t) => {
  for (const fixtureCase of [
    { name: "string", value: "sensitive-value", plan: "Expect sensitive-value." },
    { name: "numeric", value: 42, plan: "Expect threshold 42." },
  ]) {
    await t.test(fixtureCase.name, async (t) => {
      const output = fixtureRoleOutput();
      output.plan.content = `# Plan\n\n${fixtureCase.plan}`;
      const harness = await createOutputGenerationHarness(t, output);
      const task = await createDataReadyTask(harness.url, [{
        name: "primary",
        data: { label: "symbolic-label", value: fixtureCase.value },
      }]);
      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-plan-meaningful-${fixtureCase.name}-0001` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_PLAN_STATIC_VALIDATION_FAILED"],
      );
      assert.deepEqual(generated.body.details.blockers, ["REVIEWED_DATA_VALUE"]);
    });
  }
});

test("even a low-entropy target secret reference requires reviewed preauthentication", async (t) => {
  const output = fixtureRoleOutput();
  output.plan.content = "# Plan\n\nUse a symbolic target reference and verify one behavior.";
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: { async run() { return structuredClone(output); } },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [{ ...fixtureProfile(), secretRefs: ["TARGET_TOKEN"] }],
    env: { TARGET_TOKEN: "a" },
  });
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-plan-low-entropy-secret-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_PROFILE_PREAUTH_REQUIRED"],
  );
  assert.deepEqual(generated.body.details, { secretRefs: ["TARGET_TOKEN"] });
});

test("neutral structural plan prose remains valid without concrete target or business values", async (t) => {
  const output = fixtureRoleOutput();
  output.plan.content = [
    "# Plan",
    "",
    "Use the symbolic target reference and the reviewed dataset binding.",
    "Keep secret references symbolic and verify one independent behavior per enabled record.",
  ].join("\n");
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-plan-neutral-prose-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  assert.equal(generated.body.scriptVersion.plan.content, output.plan.content);
});

test("an unreviewed secret-ref profile cannot create a candidate for later approval", async (t) => {
  const output = fixtureRoleOutput();
  output.plan.content = "# Plan\n\nUse the symbolic target reference and verify one behavior.";
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: { async run() { return structuredClone(output); } },
  });
  const env = { TARGET_TOKEN: "initial-secret-not-in-plan" };
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [{ ...fixtureProfile(), secretRefs: ["TARGET_TOKEN"] }],
    env,
  });
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-plan-secret-rotation-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_PROFILE_PREAUTH_REQUIRED"],
  );
  assert.deepEqual(generated.body.details, { secretRefs: ["TARGET_TOKEN"] });
  env.TARGET_TOKEN = "symbolic";
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  assert.deepEqual(listed.body.scriptVersions, []);
});

test("canonical records.forEach generation succeeds through the public HTTP seam", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput();
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-0001",
  );

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  assert.equal(generated.body.scriptVersion.spec.content, output.spec.content);
});

test("canonical records.forEach allows a transparent alias of one callback data leaf", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    const expectedLabel = rec.data.label;\n    await expect(page.getByRole("status")).toHaveText(expectedLabel);',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-leaf-alias-0001",
  );

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  assert.equal(generated.body.scriptVersion.spec.content, output.spec.content);
});

test("canonical records.forEach still rejects a hardcoded reviewed dataset value", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
      'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      'void rec.data.label;\n    await expect(page.getByRole("status")).toHaveText("sample");',
    ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-hardcoded-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("canonical records.forEach rejects iteration before its dataset loader", async (t) => {
  const loader = 'const records = loadTestRecords("DATA-000001");';
  const output = fixtureCanonicalForEachRoleOutput((source) => (
    `${source.replace(`${loader}\n`, "").trimEnd()}\n${loader}\n`
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-before-loader-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects an iterator wrapped by a conditional", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source
    .replace("records.forEach((rec) => {", "if (true) {\n  records.forEach((rec) => {")
    .replace("\n});\n", "\n  });\n}\n"));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-conditional-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects an iterator outside the Program body", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source
    .replace("records.forEach((rec) => {", "function registerTests() {\n  records.forEach((rec) => {")
    .replace("\n});\n", "\n  });\n}\nregisterTests();\n"));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-nested-function-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects a test call that is not a direct statement", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '  test("frozen neutral behavior " + rec.name,',
    '  void test("frozen neutral behavior " + rec.name,',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-indirect-test-statement-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects a test declaration wrapped by a conditional", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source
    .replace('  test("frozen neutral behavior " + rec.name,', '  if (true) {\n    test("frozen neutral behavior " + rec.name,')
    .replace("\n  });\n});\n", "\n    });\n  }\n});\n"));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-conditional-test-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects a second top-level iterator over the loader binding", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => (
    `${source.trimEnd()}\nrecords.forEach((other) => { void other; });\n`
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-second-top-level-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects a nested second iterator over the loader binding", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    "records.forEach((rec) => {",
    "records.forEach((rec) => {\n  records.forEach((other) => { void other; });",
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-nested-second-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("a dataset loader binding supports exactly one record iterator", async (t) => {
  const appendToRoleOutput = (output, statement) => {
    output.spec.content = `${output.spec.content.trimEnd()}\n${statement}\n`;
    output.files[0].content = output.spec.content;
    return output;
  };
  const cases = [
    {
      name: "for-of plus forEach mutation",
      key: "generation-record-iterator-for-of-foreach-0001",
      output: appendToRoleOutput(
        fixtureRoleOutput(),
        "records.forEach((other) => { other.data.label = other.data.label; });",
      ),
    },
    {
      name: "forEach plus extra for-of",
      key: "generation-record-iterator-foreach-for-of-0001",
      output: appendToRoleOutput(
        fixtureCanonicalForEachRoleOutput(),
        "for (const other of records) { void other; }",
      ),
    },
    {
      name: "two for-of loops",
      key: "generation-record-iterator-two-for-of-0001",
      output: appendToRoleOutput(
        fixtureRoleOutput(),
        "for (const other of records) { void other; }",
      ),
    },
  ];

  for (const fixture of cases) {
    await t.test(fixture.name, async (subtest) => {
      const generated = await generateFixtureOutputThroughPublicHttp(
        subtest,
        fixture.output,
        fixture.key,
      );

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
      );
      assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
    });
  }
});

test("a canonical for-of rejects every additional noncanonical use of its dataset loader binding", async (t) => {
  const appendToRoleOutput = (statement) => {
    const output = fixtureRoleOutput();
    output.spec.content = `${output.spec.content.trimEnd()}\n${statement}\n`;
    output.files[0].content = output.spec.content;
    return output;
  };
  const cases = [
    {
      name: "computed literal forEach",
      key: "generation-record-loader-computed-foreach-0001",
      statement: 'records["forEach"]((other) => { void other; });',
    },
    {
      name: "computed dynamic method",
      key: "generation-record-loader-dynamic-method-0001",
      statement: 'const method = "forEach";\nrecords[method]((other) => { void other; });',
    },
    {
      name: "optional receiver forEach",
      key: "generation-record-loader-optional-receiver-0001",
      statement: "records?.forEach((other) => { void other; });",
    },
    {
      name: "optional forEach call",
      key: "generation-record-loader-optional-call-0001",
      statement: "records.forEach?.((other) => { void other; });",
    },
    {
      name: "aliased forEach method",
      key: "generation-record-loader-aliased-method-0001",
      statement: "const each = records.forEach;\neach((other) => { void other; });",
    },
  ];

  for (const fixture of cases) {
    await t.test(fixture.name, async (subtest) => {
      const generated = await generateFixtureOutputThroughPublicHttp(
        subtest,
        appendToRoleOutput(fixture.statement),
        fixture.key,
      );

      assert.deepEqual(
        [generated.status, generated.body.code],
        [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
      );
      assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
    });
  }
});

test("canonical records.forEach rejects overriding the loader binding forEach property", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    'const records = loadTestRecords("DATA-000001");',
    'const records = loadTestRecords("DATA-000001");\nrecords.forEach = () => {};',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-property-override-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects mutation rooted at a loader record", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    'const records = loadTestRecords("DATA-000001");',
    'const records = loadTestRecords("DATA-000001");\nrecords[0] = records[0];',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-record-mutation-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects mutation rooted at callback record data", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    rec.data.label = rec.data.label;\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-callback-data-mutation-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects destructuring assignment rooted at callback record data", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    ({ value: rec.data.label } = { value: rec.data.label });\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-callback-data-destructure-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects destructuring data from the callback record", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    const { data } = rec;\n    void data.label;\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-record-destructure-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects aliasing the callback record as a whole", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    const alias = rec;\n    void alias.data.label;\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-record-alias-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects aliasing callback record data as a whole", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    const data = rec.data;\n    void data.label;\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-data-alias-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects passing whole callback data to Object.assign", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    Object.assign(rec.data, { other: "value" });\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-object-assign-data-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects passing whole callback data to Object.defineProperty", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    Object.defineProperty(rec.data, "other", { value: "value" });\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-object-define-property-data-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects passing whole callback data to an arbitrary call", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source
    .replace(
      'const records = loadTestRecords("DATA-000001");',
      'function mutate(value) { void value; }\nconst records = loadTestRecords("DATA-000001");',
    )
    .replace(
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      '    mutate(rec.data);\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-arbitrary-data-call-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects using callback data as a whole value", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    void rec.data;\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-whole-data-value-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects using the callback record as a bare value", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    void rec;\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-bare-record-value-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects callback record properties outside name and data", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    void rec.other;\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-other-record-property-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects callback record name references outside the title", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    void rec.name;\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-record-name-body-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects callback data field references outside the test body", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    'test("frozen neutral behavior " + rec.name,',
    'test("frozen neutral behavior " + rec.name + rec.data.label,',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-data-field-title-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects shadowing the callback record inside the test", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    [
      "    void rec.data.label;",
      "    {",
      '      const rec = { data: { label: "shadow-value" } };',
      '      await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      "    }",
    ].join("\n"),
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-record-shadow-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects dataset data used only in the test title", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source
    .replace(
      'test("frozen neutral behavior " + rec.name,',
      'test("frozen neutral behavior " + rec.name + rec.data.label,',
    )
    .replace(
      'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      'await expect(page.getByRole("status")).toBeVisible();',
    ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-title-only-data-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("canonical records.forEach rejects a title without the callback record name", async (t) => {
  const output = fixtureCanonicalForEachRoleOutput((source) => source.replace(
    'test("frozen neutral behavior " + rec.name,',
    'test("frozen neutral behavior",',
  ));
  const generated = await generateFixtureOutputThroughPublicHttp(
    t,
    output,
    "generation-canonical-foreach-title-record-name-0001",
  );

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("RECORD_TEST_SHAPE_INVALID"));
});

test("a spec without the exact dataset loader, record loop, and rec.data references is rejected", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = [
    'import { test, expect } from "@playwright/test";',
    "",
    'test("frozen neutral behavior", async ({ page }) => {',
    "  await expect(page).toHaveURL(/.*/);",
    "});",
    "",
  ].join("\n");
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-data-contract-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.deepEqual(generated.body.details.blockers, [
    "CANDIDATE_IMPORT_INVALID",
    "DATASET_LOADER_MISSING",
    "RECORD_DATA_REFERENCE_MISSING",
    "RECORD_TEST_SHAPE_INVALID",
  ]);
});

test("a generated expectation cannot hardcode a reviewed dataset value", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.label;\n    await expect(page.getByRole("status")).toHaveText("sample");',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-hardcoded-data-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a generated spec cannot hide a reviewed dataset value behind a local alias", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.label;\n    const expectedLabel = "sample";\n    await expect(page.getByRole("status")).toHaveText(expectedLabel);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-aliased-data-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a generated spec cannot assemble a reviewed dataset value from literal fragments", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.label;\n    const expectedLabel = "sam" + "ple";\n    await expect(page.getByRole("status")).toHaveText(expectedLabel);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-assembled-data-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a generated spec cannot escape-encode a reviewed dataset value", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.label;\n    const expectedLabel = "\\x73ample";\n    await expect(page.getByRole("status")).toHaveText(expectedLabel);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-escaped-data-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a generated expectation cannot reuse an observed SUT value as its expected value", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.label;\n    const observed = await page.getByRole("status").textContent();\n    await expect(page.getByRole("status")).toHaveText(observed);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-observed-expected-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("an assertion locator cannot hide a reviewed dataset value", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.label;\n    await expect(page.getByText("sample")).toBeVisible();',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-assertion-locator-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("an assertion role locator cannot hide a reviewed dataset value in its accessible name", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.label;\n    await expect(page.getByRole("status", { name: "sample" })).toBeVisible();',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-role-name-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("an assertion locator filter cannot hide a reviewed dataset text value", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.label;\n    await expect(page.getByRole("status").filter({ hasText: "sample" })).toBeVisible();',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-locator-filter-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a soft assertion locator cannot hide a reviewed dataset value", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.label;\n    await expect.soft(page.getByText("sample")).toBeVisible();',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-soft-assertion-locator-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a matcher cannot hide a reviewed dataset value in a later expected argument", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.label;\n    await expect(page.getByRole("status")).toHaveAttribute("data-label", "sample");',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-later-matcher-argument-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a numeric matcher cannot hardcode a reviewed dataset threshold", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.minimum;\n    expect(await page.getByRole("listitem").count()).toBeGreaterThanOrEqual(3);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url, [
    { name: "primary", data: { minimum: 3 } },
  ]);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-numeric-threshold-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("an accessible-error matcher cannot hardcode a reviewed dataset message", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.errorMessage;\n    await expect(page.getByLabel("Username")).toHaveAccessibleErrorMessage("Username is required.");',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url, [
    { name: "primary", data: { errorMessage: "Username is required." } },
  ]);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-accessible-error-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a page-level input call cannot hide a reviewed dataset value in its second argument", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'await page.fill("#target", "sample");\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-page-input-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("an aliased popup input call cannot hide a reviewed dataset value", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'const popup = await page.waitForEvent("popup");\n    void rec.data.label;\n    await popup.fill("#target", "sample");',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-popup-input-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a Promise.all popup alias cannot hide a reviewed dataset value", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'const [popup] = await Promise.all([page.waitForEvent("popup")]);\n    void rec.data.label;\n    await popup.fill("#target", "sample");',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-popup-promise-all-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a Promise.all popup alias may use the current record value", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'const [popup] = await Promise.all([page.waitForEvent("popup")]);\n    await popup.fill("#target", rec.data.label);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-popup-promise-all-record-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
});

test("an aliased popup input may use the current record value", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'const popup = await page.waitForEvent("popup");\n    await popup.fill("#target", rec.data.label);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-popup-input-record-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
});

test("a locator input with options remains a locator value contract", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'const target = page.getByLabel("Target");\n    await target.fill(rec.data.label, { timeout: 1_000 });',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-locator-input-options-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
});

test("a checked-state input cannot hardcode a reviewed dataset boolean", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.enabled;\n    await page.getByLabel("Enabled").setChecked(true);\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url, [
    { name: "primary", data: { label: "sample", enabled: true } },
  ]);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-checked-input-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a state matcher option cannot hardcode a reviewed dataset boolean", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.enabled;\n    await expect(page.getByLabel("Enabled")).toBeChecked({ checked: true });',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url, [
    { name: "primary", data: { enabled: true } },
  ]);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-state-matcher-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a state matcher option may use the current record boolean", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.label;\n    await expect(page.getByLabel("Enabled")).toBeChecked({ checked: rec.data.enabled });',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url, [
    { name: "primary", data: { label: "sample", enabled: true } },
  ]);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-state-matcher-record-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
});

test("a file input cannot hardcode a reviewed dataset upload path", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.uploadPath;\n    await page.getByLabel("Upload").setInputFiles("fixtures/sample.pdf");',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url, [
    { name: "primary", data: { uploadPath: "fixtures/sample.pdf" } },
  ]);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-file-input-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a local alias remains allowed when it is transparently derived from the current record", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'const expectedLabel = rec.data.label;\n    await expect(page.getByRole("status")).toHaveText(expectedLabel);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-record-alias-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
});

test("a requirement-sourced regular expression remains allowed when it is not reviewed dataset data", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.label;\n    await expect(page.getByRole("status")).toHaveText(/ready/i);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-static-regexp-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
});

test("a regular expression cannot hardcode a reviewed dataset value", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'void rec.data.label;\n    await expect(page.getByRole("status")).toHaveText(/sample/);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-data-regexp-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("HARDCODED_DATA_VALUE"));
});

test("a structural locator literal is allowed when the reviewed value happens to match it", async (t) => {
  const harness = await createOutputGenerationHarness(t, fixtureRoleOutput());
  const task = await createDataReadyTask(harness.url, [
    { name: "primary", data: { label: "status" } },
  ]);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-structural-literal-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
});

test("a structural boolean option is allowed when the reviewed data also contains true", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'page.getByRole("status")',
    "page.getByText(rec.data.label, { exact: true })",
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url, [
    { name: "primary", data: { label: "sample", exact: true } },
  ]);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-structural-boolean-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
});

test("a structural attribute name is exempt while its expected value remains record-derived", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace(
    'await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    'await expect(page.getByRole("status")).toHaveAttribute("data-label", rec.data.label);',
  );
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url, [
    { name: "primary", data: { label: "data-label" } },
  ]);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-structural-attribute-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(generated.status, 201, JSON.stringify(generated.body));
});

test("a generated spec cannot substitute a different stable dataset reference", async (t) => {
  const output = fixtureRoleOutput();
  output.spec.content = output.spec.content.replace("DATA-000001", "DATA-999999");
  output.files[0].content = output.spec.content;
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-dataset-ref-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"],
  );
  assert.ok(generated.body.details.blockers.includes("DATASET_REF_MISMATCH"));
});

test("a reviewed profile with an inline target URL is blocked before generation starts", async (t) => {
  let calls = 0;
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        calls += 1;
        return fixtureRoleOutput();
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: {
        kind: "local-neutral-target",
        id: "TARGET-000001",
        url: "http://127.0.0.1:1/inline-target",
      },
      secretRefs: [],
    }],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-inline-profile-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual([generated.status, generated.body.code], [409, "GENERATION_PROFILE_INLINE_TARGET_FORBIDDEN"]);
  assert.equal(calls, 0);
});

test("profile extensions and unresolved secret references are blocked before generation", async (t) => {
  let calls = 0;
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        calls += 1;
        return fixtureRoleOutput();
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [
      {
        ...fixtureProfile(),
        secretRefs: ["TARGET_TOKEN"],
        credentials: { token: "inline-secret-must-not-reach-the-process" },
      },
    ],
  });
  const task = await createDataReadyTask(harness.url);

  const preflight = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/preflight`,
    { headers: projectHeaders },
  );
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-profile-secret-block-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.equal(preflight.status, 200);
  assert.equal(preflight.body.generationReady, false);
  assert.equal(preflight.body.blockers.some(({ code }) => code === "GENERATION_PROFILE_INLINE_TARGET_FORBIDDEN"), true);
  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_PROFILE_INLINE_TARGET_FORBIDDEN"],
  );
  assert.equal(calls, 0);
});

test("a profile secret reference requires reviewed preauthentication without reading a value", async (t) => {
  let calls = 0;
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        calls += 1;
        return fixtureRoleOutput();
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [{ ...fixtureProfile(), secretRefs: ["TARGET_TOKEN"] }],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-profile-unresolved-secret-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual(
    [generated.status, generated.body.code],
    [409, "GENERATION_PROFILE_PREAUTH_REQUIRED"],
  );
  assert.deepEqual(generated.body.details, { secretRefs: ["TARGET_TOKEN"] });
  assert.equal(calls, 0);
  assert.equal(JSON.stringify(generated.body).includes("inline-secret"), false);
});

test("doctor and task preflight expose generation readiness without OpenCode version metadata", async (t) => {
  const harness = await createReadyGenerationHarness(t);
  const task = await createDataReadyTask(harness.url);
  const expectedCombination = fixtureCombination();
  delete expectedCombination.openCodeVersion;
  delete expectedCombination.openCodeVersionPolicy;

  const doctor = await requestJson(harness.url, "/api/intranet/generation/doctor", {
    headers: projectHeaders,
  });
  const preflight = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/preflight`, {
    headers: projectHeaders,
  });

  assert.equal(doctor.status, 200, JSON.stringify(doctor.body));
  assert.equal(doctor.body.ready, true);
  assert.equal(Object.hasOwn(doctor.body.compatibility, "observedVersion"), false);
  assert.equal(Object.hasOwn(doctor.body.compatibility, "verifiedReferenceVersion"), false);
  assert.equal(doctor.body.toolAvailable, true);
  assert.equal(doctor.body.toolStatus, "available");
  assert.deepEqual(doctor.body.combination, expectedCombination);
  assert.deepEqual(doctor.body.supportedCombination, expectedCombination);
  assert.deepEqual(doctor.body.profiles, [{
    id: "PROFILE-000001",
    version: 1,
    digest: "a".repeat(64),
    reviewStatus: "approved",
    targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
    secretRefs: [],
  }]);
  assert.equal(preflight.body.generationReady, true);
  assert.deepEqual(preflight.body.generation.blockers, []);
  assert.deepEqual(preflight.body.generation.profiles, doctor.body.profiles);
  assert.deepEqual(preflight.body.generation.combination, expectedCombination);
});

test("simple runtime doctor receipts bind the observed local model without a sealed profile", () => {
  const capabilityBinding = {
    schemaVersion: "intranet-opencode-capability-binding.simple.v1",
    generationProfileDigest: "a".repeat(64),
    targetBindingDigest: "b".repeat(64),
    targetGeneration: 1,
    targetSnapshotDigest: "c".repeat(64),
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    cliIdentityDigest: "d".repeat(64),
    nodeIdentityDigest: "e".repeat(64),
    playwrightCliIdentityDigest: "f".repeat(64),
  };
  const receipt = {
    schemaVersion: "intranet-opencode-runtime-doctor.v4",
    capabilityBinding,
    capabilityBindingDigest: canonicalDigest(capabilityBinding),
  };

  assert.equal(
    resolveDoctorCapabilityBindingDigest(receipt),
    receipt.capabilityBindingDigest,
  );
  assert.equal(
    resolveDoctorCapabilityBindingDigest({
      ...receipt,
      capabilityBinding: { ...capabilityBinding, model: "fixture-provider/other" },
    }),
    "",
  );
});

test("GET doctor is local-only and explicit idempotent POST preflight is the only side-effecting path", async (t) => {
  const combination = fixtureCombination();
  const readyAdapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: { async run() { throw new Error("not used"); } },
  });
  const readyDiagnosis = await readyAdapter.doctor();
  let doctorCalls = 0;
  let preflightCalls = 0;
  const scriptDevelopment = {
    async doctor() {
      doctorCalls += 1;
      return {
        ...readyDiagnosis,
        ready: false,
        blockers: ["GENERATION_DOCTOR_NOT_RUN"],
        doctorReceipt: null,
      };
    },
    async preflight() {
      preflightCalls += 1;
      return readyDiagnosis;
    },
    async develop() {
      throw new Error("not used");
    },
    async validate() {
      throw new Error("not used");
    },
  };
  const harness = await createHarness(t, {
    scriptDevelopment,
    generationProfiles: [fixtureProfile()],
  });

  const local = await requestJson(harness.url, "/api/intranet/generation/doctor", {
    headers: projectHeaders,
  });
  assert.equal(local.status, 200);
  assert.equal(local.body.ready, false);
  assert.equal(preflightCalls, 0);
  assert.equal(doctorCalls, 1);

  const missingKey = await requestJson(harness.url, "/api/intranet/generation/preflight", {
    method: "POST",
    headers: projectHeaders,
    body: "{}",
  });
  assert.equal(missingKey.status, 400);
  assert.equal(preflightCalls, 0);

  const wrongProject = await requestJson(harness.url, "/api/intranet/generation/preflight", {
    method: "POST",
    headers: {
      ...projectHeaders,
      "X-AIAUTOTEST-PROJECT": "project-without-reviewed-profile",
      "Idempotency-Key": "generation-preflight-wrong-project-0001",
    },
    body: "{}",
  });
  assert.equal(wrongProject.status, 200);
  assert.equal(wrongProject.body.ready, false);
  assert.ok(wrongProject.body.blockers.includes("GENERATION_PROJECT_SCOPE_MISMATCH"));
  assert.equal(wrongProject.body.blockers.includes("EXECUTION_PROFILE_NOT_READY"), false);
  assert.deepEqual(wrongProject.body.profileBinding, { passedToService: true, loaded: true });
  assert.deepEqual(wrongProject.body.projectBinding, {
    requestedProjectId: "project-without-reviewed-profile",
    availableProjectIds: ["project-local"],
    matched: false,
    recommendedProjectId: "project-local",
  });
  assert.equal(wrongProject.body.recoveryActions[0]?.id, "select-generation-project");
  assert.equal(preflightCalls, 0);

  const explicit = await requestJson(harness.url, "/api/intranet/generation/preflight", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-preflight-0001" },
    body: "{}",
  });
  assert.equal(explicit.status, 200, JSON.stringify(explicit.body));
  assert.equal(explicit.body.ready, true);
  assert.equal(preflightCalls, 1);
});

test("POST preflight fails closed when the configured runtime has no explicit preflight method", async (t) => {
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: { async run() { throw new Error("must not run"); } },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const response = await requestJson(harness.url, "/api/intranet/generation/preflight", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-preflight-unavailable-0001" },
    body: "{}",
  });
  assert.equal(response.status, 409);
  assert.equal(response.body.code, "GENERATION_PREFLIGHT_UNAVAILABLE");
});

test("archiving and restoring a ScriptVersion preserves immutable content and uses lifecycle OCC", async (t) => {
  const harness = await createReadyGenerationHarness(t);
  const task = await createDataReadyTask(harness.url);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-for-lifecycle-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const candidate = generated.body.scriptVersion;

  const archived = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/archive`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "script-archive-0001" },
      body: JSON.stringify({ expectedLifecycleVersion: 0, reason: "Superseded draft" }),
    },
  );
  const hidden = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}`,
    { headers: projectHeaders },
  );
  const emptyList = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  const restored = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/restore`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "script-restore-0001" },
      body: JSON.stringify({ expectedLifecycleVersion: 1 }),
    },
  );
  const visible = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}`,
    { headers: projectHeaders },
  );

  assert.equal(archived.status, 200, JSON.stringify(archived.body));
  assert.equal(archived.body.lifecycle.lifecycleVersion, 1);
  assert.equal(archived.body.lifecycle.reason, "Superseded draft");
  assert.deepEqual([hidden.status, hidden.body.code], [404, "SCRIPT_VERSION_NOT_FOUND"]);
  assert.deepEqual(emptyList.body.scriptVersions, []);
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  assert.equal(restored.body.lifecycle.lifecycleVersion, 2);
  assert.equal(restored.body.lifecycle.archivedAt, null);
  assert.deepEqual(visible.body.scriptVersion, candidate);
  assert.equal(visible.body.scriptVersion.digest, candidate.digest);
});

test("new generations remain versioned and expose a deterministic plan and spec comparison", async (t) => {
  let call = 0;
  const firstOutput = fixtureRoleOutput();
  const secondOutput = fixtureRoleOutput();
  secondOutput.plan.content = "# Frozen plan\n\nAdd one reviewed edge condition.";
  secondOutput.spec.content = secondOutput.spec.content.replace("frozen neutral behavior", "frozen neutral edge behavior");
  secondOutput.files[0].content = secondOutput.spec.content;
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        const output = call === 0 ? firstOutput : secondOutput;
        call += 1;
        return structuredClone(output);
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    }],
  });
  const task = await createDataReadyTask(harness.url);
  const body = JSON.stringify({
    expectedTaskVersion: task.version,
    expectedTaskDigest: task.digest,
    profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
  });
  const first = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-version-one-0001" },
    body,
  });
  const second = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-version-two-0001" },
    body,
  });

  const compared = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${second.body.scriptVersion.id}/compare?against=${first.body.scriptVersion.id}`,
    { headers: projectHeaders },
  );

  assert.equal(first.body.scriptVersion.version, 1);
  assert.equal(second.body.scriptVersion.version, 2);
  assert.notEqual(first.body.scriptVersion.id, second.body.scriptVersion.id);
  assert.equal(compared.status, 200, JSON.stringify(compared.body));
  assert.deepEqual(compared.body.from, {
    id: first.body.scriptVersion.id,
    version: 1,
    digest: first.body.scriptVersion.digest,
  });
  assert.deepEqual(compared.body.to, {
    id: second.body.scriptVersion.id,
    version: 2,
    digest: second.body.scriptVersion.digest,
  });
  assert.equal(compared.body.plan.changed, true);
  assert.equal(compared.body.spec.changed, true);
  assert.equal(compared.body.provenance.changed, false);
  assert.equal(call, 2);
});

test("cancelling before the commit barrier publishes no ScriptVersion", async (t) => {
  let releaseProcess;
  let markStarted;
  const processStarted = new Promise((resolve) => { markStarted = resolve; });
  const processRelease = new Promise((resolve) => { releaseProcess = resolve; });
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        markStarted();
        await processRelease;
        return fixtureRoleOutput();
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    }],
  });
  const task = await createDataReadyTask(harness.url);
  const controller = new AbortController();

  const generation = harness.workbench.generateScriptCandidate({
    context: {
      projectId: "project-local",
      actorId: "local-operator",
      idempotencyKey: "generation-cancel-before-commit-0001",
    },
    taskId: task.id,
    expectedTaskVersion: task.version,
    expectedTaskDigest: task.digest,
    profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    signal: controller.signal,
  });
  await processStarted;
  controller.abort();
  releaseProcess();

  await assert.rejects(generation, (error) => error.status === 409 && error.code === "GENERATION_CANCELLED");
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  assert.deepEqual(listed.body.scriptVersions, []);
});

test("cancellation after the commit barrier preserves one complete recoverable candidate", async (t) => {
  const controller = new AbortController();
  let armBarrierAbort = false;
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: { async run() { return fixtureRoleOutput(); } },
  });
  const generationProfiles = [fixtureProfile()];
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles,
    beforeTransactionReplace({ targetPath, phase }) {
      if (
        armBarrierAbort
        && phase === "after-replace"
        && path.basename(targetPath) === "intranet-workbench-state.json"
      ) {
        controller.abort(new Error("client disconnected after commit barrier"));
      }
    },
  });
  const task = await createDataReadyTask(harness.url);
  armBarrierAbort = true;

  const generated = await harness.workbench.generateScriptCandidate({
    context: {
      projectId: "project-local",
      actorId: "local-operator",
      idempotencyKey: "generation-post-barrier-abort-0001",
    },
    taskId: task.id,
    expectedTaskVersion: task.version,
    expectedTaskDigest: task.digest,
    profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    signal: controller.signal,
  });
  const restarted = createIntranetWorkbench({
    workspaceRoot: harness.workspaceRoot,
    env: {},
    scriptDevelopment: adapter,
    generationProfiles,
  });
  const listed = await restarted.listScriptVersions({
    context: { projectId: "project-local", actorId: "local-operator" },
    taskId: task.id,
  });

  assert.equal(controller.signal.aborted, true);
  assert.equal(generated.scriptVersion.id, "SCRIPT-000001");
  assert.deepEqual(listed.scriptVersions, [generated.scriptVersion]);
  assert.deepEqual(listed.recovery, { source: "current", stale: false });
});

test("an HTTP client disconnect aborts generation before the commit barrier", async (t) => {
  let markStarted;
  let markFinished;
  let releaseWithoutSignal;
  let sawAbort = false;
  const processStarted = new Promise((resolve) => { markStarted = resolve; });
  const processFinished = new Promise((resolve) => { markFinished = resolve; });
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run({ signal }) {
        markStarted();
        try {
          await new Promise((resolve, reject) => {
            releaseWithoutSignal = resolve;
            signal?.addEventListener("abort", () => {
              sawAbort = true;
              const error = new Error("managed process aborted");
              error.status = 409;
              error.code = "PROCESS_ABORTED";
              reject(error);
            }, { once: true });
          });
          return fixtureRoleOutput();
        } finally {
          markFinished();
        }
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [{
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 1,
      digest: "a".repeat(64),
      reviewStatus: "approved",
      targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    }],
  });
  const task = await createDataReadyTask(harness.url);
  const controller = new AbortController();
  const clientRequest = fetch(`${harness.url}/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-http-disconnect-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
    signal: controller.signal,
  }).catch((error) => error);
  await processStarted;
  controller.abort();
  await clientRequest;
  await new Promise((resolve) => setTimeout(resolve, 30));
  if (!sawAbort) releaseWithoutSignal();
  await processFinished;
  await new Promise((resolve) => setTimeout(resolve, 20));
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });

  assert.equal(sawAbort, true);
  assert.deepEqual(listed.body.scriptVersions, []);
});

test("a managed process failure returns a stable safe code and records a redacted governance fact", async (t) => {
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        const error = new Error("provider transcript contains TOP-SECRET-SENTINEL");
        error.code = "PROCESS_TIMEOUT";
        error.stdout = "TOP-SECRET-SENTINEL";
        error.stderr = "TOP-SECRET-SENTINEL";
        error.stdoutBytes = 321;
        error.stderrBytes = 123;
        error.details = {
          attempts: [
            {
              attempt: 1,
              errorClass: "target-bootstrap",
              role: "generator",
              secret: "TOP-SECRET-SENTINEL",
              toolClass: "setup",
            },
            {
              attempt: 2,
              errorClass: "TOP-SECRET-SENTINEL",
              role: "generator",
              toolClass: "setup",
            },
          ],
          role: "generator",
          stage: "role-run",
          path: "C:\\private\\TOP-SECRET-SENTINEL.spec.ts",
          prompt: "TOP-SECRET-SENTINEL",
          stdout: "TOP-SECRET-SENTINEL",
          stderr: "TOP-SECRET-SENTINEL",
        };
        throw error;
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-safe-timeout-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });

  assert.deepEqual([generated.status, generated.body.code], [504, "GENERATION_PROCESS_TIMEOUT"]);
  const { diagnostics, ...httpFailureDetails } = generated.body.details;
  assert.deepEqual(httpFailureDetails, {
    attempts: [{
      attempt: 1,
      errorClass: "target-bootstrap",
      role: "generator",
      toolClass: "setup",
    }],
    role: "generator",
    stage: "role-run",
    stderrBytes: 123,
    stdoutBytes: 321,
  });
  assert.deepEqual(
    {
      taskId: diagnostics.taskId,
      phase: diagnostics.phase,
      governancePath: diagnostics.governancePath,
    },
    {
      taskId: task.id,
      phase: "generation-process",
      governancePath: "/api/intranet/governance",
    },
  );
  assert.match(diagnostics.auditId, /^AUD-\d{6}$/);
  assert.match(diagnostics.generationRequestId, /^GEN-[A-Z0-9]{24}$/);
  assert.equal(Number.isSafeInteger(diagnostics.durationMs), true);
  assert.equal(diagnostics.durationMs >= 0, true);
  assert.equal(JSON.stringify(generated.body).includes("TOP-SECRET-SENTINEL"), false);
  assert.deepEqual(listed.body.scriptVersions, []);
  const failures = governance.body.audit.filter(({ eventType }) => eventType === "script-version.generation-failed");
  assert.equal(failures.length, 1);
  assert.equal(failures[0].failureCode, "GENERATION_PROCESS_TIMEOUT");
  assert.equal(failures[0].failurePhase, "generation-process");
  assert.equal(failures[0].durationMs, diagnostics.durationMs);
  assert.deepEqual(failures[0].failureDetails, {
    attempts: [{
      attempt: 1,
      errorClass: "target-bootstrap",
      role: "generator",
      toolClass: "setup",
    }],
    role: "generator",
    stage: "role-run",
    stderrBytes: 123,
    stdoutBytes: 321,
  });
  assert.deepEqual(failures[0].processBytes, { stdout: 321, stderr: 123 });
  assert.equal(JSON.stringify(governance.body).includes("TOP-SECRET-SENTINEL"), false);
});

test("timeout governance rejects unknown stages and raw process evidence", async (t) => {
  const secret = "TOP-SECRET-UNKNOWN-TIMEOUT-STAGE";
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        const error = new Error(secret);
        error.code = "PROCESS_TIMEOUT";
        error.stdout = secret;
        error.stderr = secret;
        error.details = {
          role: "generator",
          stage: secret,
          path: `C:\\private\\${secret}.spec.ts`,
          prompt: secret,
          stdout: secret,
          stderr: secret,
        };
        throw error;
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-unknown-timeout-stage-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });

  const { diagnostics, ...httpFailureDetails } = generated.body.details;
  assert.deepEqual(httpFailureDetails, { role: "generator" });
  assert.equal(diagnostics.phase, "generation-process");
  const failure = governance.body.audit.find(({ eventType }) => (
    eventType === "script-version.generation-failed"
  ));
  assert.deepEqual(failure.failureDetails, { role: "generator" });
  assert.equal(JSON.stringify(generated.body).includes(secret), false);
  assert.equal(JSON.stringify(failure).includes(secret), false);
});

test("official validation diagnostics stay bounded across HTTP and governance", async (t) => {
  const secret = "TOP-SECRET-OFFICIAL-VALIDATION-DIAGNOSTIC";
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        const error = new Error(secret);
        error.status = 502;
        error.code = "GENERATION_PLAYWRIGHT_VALIDATION_MISSING";
        error.details = {
          processOutcome: "spawn-failed",
          reportOutcome: "absent",
          role: "healer",
          stage: "final-playwright-validation",
          stderrBytes: 67,
          stdoutBytes: 53,
          command: secret,
          path: `C:\\private\\${secret}.spec.ts`,
          prompt: secret,
          sessionId: secret,
          stderr: secret,
          stdout: secret,
        };
        throw error;
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-official-validation-safe-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });

  const expectedDetails = {
    processOutcome: "spawn-failed",
    reportOutcome: "absent",
    role: "healer",
    stage: "final-playwright-validation",
    stderrBytes: 67,
    stdoutBytes: 53,
  };
  assert.deepEqual([generated.status, generated.body.code], [502, "GENERATION_PLAYWRIGHT_VALIDATION_MISSING"]);
  const { diagnostics, ...httpDetails } = generated.body.details;
  assert.deepEqual(httpDetails, expectedDetails);
  assert.equal(diagnostics.phase, "playwright-validation");
  assert.match(diagnostics.auditId, /^AUD-\d{6}$/u);
  const failure = governance.body.audit.find(({ eventType }) => (
    eventType === "script-version.generation-failed"
  ));
  assert.equal(failure.failureCode, "GENERATION_PLAYWRIGHT_VALIDATION_MISSING");
  assert.equal(failure.failurePhase, "playwright-validation");
  assert.deepEqual(failure.failureDetails, expectedDetails);
  assert.deepEqual(failure.processBytes, { stderr: 67, stdout: 53 });
  for (const observable of [JSON.stringify(generated.body), JSON.stringify(failure)]) {
    assert.equal(observable.includes(secret), false);
    assert.equal(observable.includes("private"), false);
    assert.equal(observable.includes("sessionId"), false);
  }
});

test("official validation governance rejects unrecognized outcomes and out-of-bound byte counts", async (t) => {
  const secret = "TOP-SECRET-OFFICIAL-VALIDATION-UNRECOGNIZED";
  const uppercaseSecret = "TOP_SECRET_ENCODED_VALUE";
  const cases = [
    {
      name: "recognized-other-managed-with-out-of-bound-counts",
      details: {
        processOutcome: "other-managed-failure",
        reportOutcome: "absent",
        role: "healer",
        stage: "final-playwright-validation",
        stderrBytes: Number.MAX_SAFE_INTEGER,
        stdoutBytes: Number.MAX_SAFE_INTEGER,
      },
      expectedDetails: {
        processOutcome: "other-managed-failure",
        reportOutcome: "absent",
        role: "healer",
        stage: "final-playwright-validation",
      },
      expectedProcessBytes: { stderr: 0, stdout: 0 },
    },
    {
      name: "unrecognized-outcomes",
      details: {
        processOutcome: secret,
        reportOutcome: secret,
        role: "planner",
        stage: "role-run",
        stderrBytes: 7,
        stdoutBytes: 5,
        blocker: uppercaseSecret,
        triggerCode: uppercaseSecret,
        blockers: [uppercaseSecret],
        secondaryFailureCodes: [
          "GENERATION_TOOL_IDENTITY_CHANGED",
          uppercaseSecret,
          "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
          "GENERATION_TOOL_IDENTITY_CHANGED",
        ],
      },
      expectedDetails: {
        role: "healer",
        stage: "final-playwright-validation",
        stderrBytes: 7,
        stdoutBytes: 5,
        secondaryFailureCodes: [
          "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
          "GENERATION_TOOL_IDENTITY_CHANGED",
        ],
      },
      expectedProcessBytes: { stderr: 7, stdout: 5 },
    },
  ];

  for (const contract of cases) {
    await t.test(contract.name, async (subtest) => {
      const combination = fixtureCombination();
      const adapter = createOpenCodeGenerationAdapter({
        supportedCombination: combination,
        configuration: combination,
        doctorReceipt: fixtureDoctorReceipt(combination),
        processHarness: {
          async run() {
            const error = new Error(secret);
            error.status = 502;
            error.code = "GENERATION_PLAYWRIGHT_VALIDATION_MISSING";
            error.details = contract.details;
            throw error;
          },
        },
      });
      const harness = await createHarness(subtest, {
        scriptDevelopment: adapter,
        generationProfiles: [fixtureProfile()],
      });
      const task = await createDataReadyTask(harness.url);

      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: {
          ...projectHeaders,
          "Idempotency-Key": `generation-official-validation-${contract.name}-0001`,
        },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });
      const governance = await requestJson(harness.url, "/api/intranet/governance", {
        headers: projectHeaders,
      });
      const failure = governance.body.audit.find(({ eventType }) => (
        eventType === "script-version.generation-failed"
      ));
      const { diagnostics, ...httpDetails } = generated.body.details;

      assert.deepEqual([generated.status, generated.body.code], [502, "GENERATION_PLAYWRIGHT_VALIDATION_MISSING"]);
      assert.deepEqual(httpDetails, contract.expectedDetails);
      assert.deepEqual(failure.failureDetails, contract.expectedDetails);
      assert.deepEqual(failure.processBytes, contract.expectedProcessBytes);
      assert.equal(diagnostics.phase, "playwright-validation");
      assert.equal(JSON.stringify(generated.body).includes(secret), false);
      assert.equal(JSON.stringify(failure).includes(secret), false);
      assert.equal(JSON.stringify(generated.body).includes(uppercaseSecret), false);
      assert.equal(JSON.stringify(failure).includes(uppercaseSecret), false);
    });
  }
});

test("OpenCode preflight failures are redacted configuration facts", async (t) => {
  const combination = fixtureCombination();
  const proxySecret = "http://proxy-user:proxy-password@proxy.example.test:8080";
  for (const [index, code] of [
    "GENERATION_OPENCODE_PROXY_FAILED",
    "GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED",
  ].entries()) {
    await t.test(code, async (subtest) => {
      const harness = await createHarness(subtest, {
        scriptDevelopment: {
          async doctor() {
            return {
              ok: true,
              ready: true,
              blockers: [],
              combination,
              supportedCombination: combination,
              doctorReceipt: sealFixtureDoctorReceipt(fixtureDoctorReceipt(combination)),
            };
          },
          async develop() {
            const error = new Error(`proxy preflight failed via ${proxySecret}`);
            error.status = 409;
            error.code = code;
            error.details = { proxyUrl: proxySecret };
            throw error;
          },
          async validate({ output }) {
            return output;
          },
        },
        generationProfiles: [fixtureProfile()],
      });
      const task = await createDataReadyTask(harness.url);

      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: { ...projectHeaders, "Idempotency-Key": `generation-safe-preflight-failure-000${index + 1}` },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });
      const governance = await requestJson(harness.url, "/api/intranet/governance", {
        headers: projectHeaders,
      });
      const persistedState = await readFile(
        path.join(harness.workspaceRoot, "data", "intranet-workbench-state.json"),
        "utf8",
      );

      assert.deepEqual([generated.status, generated.body.code], [409, code]);
      assert.equal(generated.body.details.diagnostics.phase, "configuration");
      const failure = governance.body.audit.find(({ eventType }) => eventType === "script-version.generation-failed");
      assert.equal(failure.failureCode, code);
      assert.equal(failure.failurePhase, "configuration");
      for (const [surface, observable] of [
        ["HTTP response", JSON.stringify(generated.body)],
        ["governance response", JSON.stringify(governance.body)],
        ["persisted state", persistedState],
      ]) {
        assert.equal(observable.includes(proxySecret), false, surface);
        assert.equal(observable.includes("proxy-password"), false, surface);
      }
    });
  }
});

test("an unknown generation failure keeps only its safe governance reference", async (t) => {
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        throw new Error("TOP-SECRET-SENTINEL at C:\\private\\model-output.txt");
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-safe-unknown-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });

  assert.deepEqual([generated.status, generated.body.code], [500, "INTRANET_INTERNAL_ERROR"]);
  assert.deepEqual(Object.keys(generated.body.details), ["diagnostics"]);
  assert.equal(generated.body.details.diagnostics.taskId, task.id);
  assert.equal(generated.body.details.diagnostics.phase, "generation");
  assert.match(generated.body.details.diagnostics.auditId, /^AUD-\d{6}$/);
  assert.equal(JSON.stringify(generated.body).includes("TOP-SECRET-SENTINEL"), false);
  assert.equal(JSON.stringify(generated.body).includes("private"), false);
});

test("unauthorized OpenCode export tools expose only one fixed safe failure contract", async (t) => {
  const combination = fixtureCombination();
  const secret = "TOP-SECRET-UNAUTHORIZED-EXPORT-TOOL";
  const uppercaseSecret = "TOP_SECRET_UNAUTHORIZED_EXPORT_TOOL";
  const harness = await createHarness(t, {
    scriptDevelopment: {
      async doctor() {
        return {
          ok: true,
          ready: true,
          blockers: [],
          combination,
          supportedCombination: combination,
          doctorReceipt: sealFixtureDoctorReceipt(fixtureDoctorReceipt(combination)),
        };
      },
      async develop() {
        const error = new Error(`unauthorized ${secret} at C:\\private\\${secret}.txt`);
        error.status = 409;
        error.code = "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED";
        error.stdoutBytes = 321;
        error.stderrBytes = 123;
        error.details = {
          eventIndex: 7,
          predicate: "TOOL_NAME_UNAUTHORIZED",
          statusCategory: "completed",
          blocker: uppercaseSecret,
          triggerCode: uppercaseSecret,
          blockers: [uppercaseSecret],
          role: "planner",
          stage: "role-run",
          tool: secret,
          input: { password: secret },
          output: secret,
          error: secret,
          secret,
        };
        throw error;
      },
      async validate({ output }) {
        return output;
      },
    },
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-safe-unauthorized-tool-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });
  const persistedStateText = await readFile(
    path.join(harness.workspaceRoot, "data", "intranet-workbench-state.json"),
    "utf8",
  );
  const persistedState = JSON.parse(persistedStateText);
  const expectedDetails = {
    eventIndex: 7,
    predicate: "TOOL_NAME_UNAUTHORIZED",
    statusCategory: "completed",
  };

  assert.deepEqual(
    [generated.status, generated.body.code, generated.body.message],
    [
      502,
      "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED",
      "OpenCode role export contained an unconfigured tool.",
    ],
  );
  const { diagnostics, ...httpDetails } = generated.body.details;
  assert.deepEqual(httpDetails, expectedDetails);
  assert.equal(diagnostics.phase, "agent-flow");
  assert.match(diagnostics.auditId, /^AUD-\d{6}$/u);
  assert.deepEqual(listed.body.scriptVersions, []);
  assert.deepEqual(persistedState.scriptVersions, {});

  const auditFailure = governance.body.audit.find(({ eventType }) => (
    eventType === "script-version.generation-failed"
  ));
  const outboxFailure = governance.body.outbox.find(({ auditId }) => auditId === auditFailure.id);
  const stateAuditFailure = persistedState.audit.find(({ id }) => id === auditFailure.id);
  const stateOutboxFailure = persistedState.outbox.find(({ auditId }) => auditId === auditFailure.id);
  for (const failure of [auditFailure, outboxFailure, stateAuditFailure, stateOutboxFailure]) {
    assert.equal(failure.failureCode, "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED");
    assert.equal(failure.failurePhase, "agent-flow");
    assert.deepEqual(failure.failureDetails, expectedDetails);
    assert.deepEqual(failure.processBytes, { stderr: 0, stdout: 0 });
  }
  for (const [surface, observable] of [
    ["HTTP response", JSON.stringify(generated.body)],
    ["governance audit and outbox", JSON.stringify(governance.body)],
    ["persisted state", persistedStateText],
  ]) {
    assert.equal(observable.includes(secret), false, surface);
    assert.equal(observable.includes(uppercaseSecret), false, surface);
    assert.equal(observable.includes("private"), false, surface);
  }
});

test("unauthorized OpenCode export tool diagnostics reject unreachable lifecycle combinations", async (t) => {
  const combination = fixtureCombination();
  for (const [name, details] of [
    ["invalid-status", {
      eventIndex: 1,
      predicate: "TOOL_NAME_UNAUTHORIZED",
      statusCategory: "invalid",
    }],
    ["wrong-predicate", {
      eventIndex: 1,
      predicate: "TOOL_STATE_ERROR",
      statusCategory: "error",
    }],
  ]) {
    await t.test(name, async (subtest) => {
      const harness = await createHarness(subtest, {
        scriptDevelopment: {
          async doctor() {
            return {
              ok: true,
              ready: true,
              blockers: [],
              combination,
              supportedCombination: combination,
              doctorReceipt: sealFixtureDoctorReceipt(fixtureDoctorReceipt(combination)),
            };
          },
          async develop() {
            const error = new Error("TOP-SECRET-UNREACHABLE-UNAUTHORIZED-TOOL");
            error.status = 502;
            error.code = "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED";
            error.details = details;
            throw error;
          },
          async validate({ output }) {
            return output;
          },
        },
        generationProfiles: [fixtureProfile()],
      });
      const task = await createDataReadyTask(harness.url);

      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: {
          ...projectHeaders,
          "Idempotency-Key": `generation-unauthorized-unreachable-${name}-0001`,
        },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });
      const governance = await requestJson(harness.url, "/api/intranet/governance", {
        headers: projectHeaders,
      });
      const { diagnostics, ...httpDetails } = generated.body.details;
      const auditFailure = governance.body.audit.find(({ eventType }) => (
        eventType === "script-version.generation-failed"
      ));
      const outboxFailure = governance.body.outbox.find(({ auditId }) => auditId === auditFailure.id);

      assert.deepEqual(httpDetails, {});
      assert.deepEqual(auditFailure.failureDetails, {});
      assert.deepEqual(outboxFailure.failureDetails, {});
      assert.equal(diagnostics.phase, "agent-flow");
    });
  }
});

test("unresolved official invalid-tool diagnostics survive every public surface without raw detail bleed", async (t) => {
  const combination = fixtureCombination();
  const secret = "TOP-SECRET-ROLE-TOOL-FAILURE";
  const uppercaseSecret = "TOP_SECRET_ROLE_TOOL_FAILURE";
  const harness = await createHarness(t, {
    scriptDevelopment: {
      async doctor() {
        return {
          ok: true,
          ready: true,
          blockers: [],
          combination,
          supportedCombination: combination,
          doctorReceipt: sealFixtureDoctorReceipt(fixtureDoctorReceipt(combination)),
        };
      },
      async develop() {
        const error = new Error(`role tool failed with ${secret}`);
        error.status = 502;
        error.code = "GENERATION_OPENCODE_ROLE_TOOL_FAILED";
        error.details = {
          attempts: [
            {
              attempt: 1,
              errorClass: "tool-execution",
              role: "healer",
              toolClass: "file-edit",
            },
            {
              attempt: 2,
              errorClass: "tool-execution",
              role: "healer",
              toolClass: "file-edit",
            },
          ],
          downstreamRolesStarted: 0,
          errorClass: "tool-execution",
          errorToolPartCount: 0,
          eventIndex: 3,
          predicate: "TOOL_INPUT_INVALID",
          recoveryAttempted: true,
          role: "healer",
          roleAttempt: 2,
          secondaryFailureCodes: [
            "GENERATION_TOOL_IDENTITY_CHANGED",
            uppercaseSecret,
            "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
          ],
          statusCategory: "completed",
          toolClass: "file-edit",
          blocker: uppercaseSecret,
          triggerCode: uppercaseSecret,
          blockers: [uppercaseSecret],
          stage: "role-run",
          tool: secret,
          input: { token: secret },
          output: secret,
          error: secret,
        };
        throw error;
      },
      async validate({ output }) {
        return output;
      },
    },
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-safe-role-tool-failed-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  const persistedStateText = await readFile(
    path.join(harness.workspaceRoot, "data", "intranet-workbench-state.json"),
    "utf8",
  );
  const persistedState = JSON.parse(persistedStateText);
  const expectedDetails = {
    attempts: [
      {
        attempt: 1,
        errorClass: "tool-execution",
        role: "healer",
        toolClass: "file-edit",
      },
      {
        attempt: 2,
        errorClass: "tool-execution",
        role: "healer",
        toolClass: "file-edit",
      },
    ],
    downstreamRolesStarted: 0,
    errorClass: "tool-execution",
    errorToolPartCount: 0,
    eventIndex: 3,
    predicate: "TOOL_INPUT_INVALID",
    recoveryAttempted: true,
    role: "healer",
    roleAttempt: 2,
    secondaryFailureCodes: [
      "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
      "GENERATION_TOOL_IDENTITY_CHANGED",
    ],
    statusCategory: "completed",
    toolClass: "file-edit",
  };

  assert.deepEqual([generated.status, generated.body.code], [502, "GENERATION_OPENCODE_ROLE_TOOL_FAILED"]);
  const { diagnostics, ...httpDetails } = generated.body.details;
  assert.deepEqual(httpDetails, expectedDetails);
  assert.equal(diagnostics.phase, "agent-flow");
  assert.match(diagnostics.auditId, /^AUD-\d{6}$/u);
  assert.deepEqual(listed.body.scriptVersions, []);
  assert.deepEqual(persistedState.scriptVersions, {});
  const auditFailure = governance.body.audit.find(({ eventType }) => (
    eventType === "script-version.generation-failed"
  ));
  const outboxFailure = governance.body.outbox.find(({ auditId }) => auditId === auditFailure.id);
  const stateAuditFailure = persistedState.audit.find(({ id }) => id === auditFailure.id);
  const stateOutboxFailure = persistedState.outbox.find(({ auditId }) => auditId === auditFailure.id);
  for (const failure of [auditFailure, outboxFailure, stateAuditFailure, stateOutboxFailure]) {
    assert.deepEqual(failure.failureDetails, expectedDetails);
    assert.deepEqual(failure.processBytes, { stderr: 0, stdout: 0 });
  }
  for (const [surface, observable] of [
    ["HTTP response", JSON.stringify(generated.body)],
    ["governance audit and outbox", JSON.stringify(governance.body)],
    ["persisted state", persistedStateText],
  ]) {
    assert.equal(observable.includes(secret), false, surface);
    assert.equal(observable.includes(uppercaseSecret), false, surface);
  }
});

test("Generator invalid-wrapper diagnostics retain recovered assertion error counts", async (t) => {
  const combination = fixtureCombination();
  const secret = "TOP-SECRET-GENERATOR-INVALID-WRAPPER";
  const harness = await createHarness(t, {
    scriptDevelopment: {
      async doctor() {
        return {
          ok: true,
          ready: true,
          blockers: [],
          combination,
          supportedCombination: combination,
          doctorReceipt: sealFixtureDoctorReceipt(fixtureDoctorReceipt(combination)),
        };
      },
      async develop() {
        const error = new Error(`generator invalid wrapper ${secret}`);
        error.status = 502;
        error.code = "GENERATION_OPENCODE_ROLE_TOOL_FAILED";
        error.details = {
          attempts: [
            { attempt: 1, errorClass: "tool-execution", role: "generator", toolClass: "setup" },
            { attempt: 2, errorClass: "tool-execution", role: "generator", toolClass: "setup" },
          ],
          downstreamRolesStarted: 0,
          errorClass: "tool-execution",
          errorToolPartCount: 1,
          eventIndex: 4,
          predicate: "TOOL_INPUT_INVALID",
          recoveryAttempted: true,
          role: "generator",
          roleAttempt: 2,
          statusCategory: "completed",
          toolClass: "setup",
          tool: secret,
          input: { token: secret },
          output: secret,
        };
        throw error;
      },
      async validate({ output }) {
        return output;
      },
    },
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-generator-invalid-wrapper-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });
  const expectedDetails = {
    attempts: [
      { attempt: 1, errorClass: "tool-execution", role: "generator", toolClass: "setup" },
      { attempt: 2, errorClass: "tool-execution", role: "generator", toolClass: "setup" },
    ],
    downstreamRolesStarted: 0,
    errorClass: "tool-execution",
    errorToolPartCount: 1,
    eventIndex: 4,
    predicate: "TOOL_INPUT_INVALID",
    recoveryAttempted: true,
    role: "generator",
    roleAttempt: 2,
    statusCategory: "completed",
    toolClass: "setup",
  };

  assert.deepEqual([generated.status, generated.body.code], [502, "GENERATION_OPENCODE_ROLE_TOOL_FAILED"]);
  const { diagnostics, ...httpDetails } = generated.body.details;
  assert.deepEqual(httpDetails, expectedDetails);
  assert.equal(diagnostics.phase, "agent-flow");
  const failure = governance.body.audit.find(({ eventType }) => (
    eventType === "script-version.generation-failed"
  ));
  assert.deepEqual(failure.failureDetails, expectedDetails);
  assert.equal(JSON.stringify(generated.body).includes(secret), false);
  assert.equal(JSON.stringify(governance.body).includes(secret), false);
});

test("native OpenCode role tool errors retain bounded recovery evidence across every public surface", async (t) => {
  const combination = fixtureCombination();
  const secret = "TOP-SECRET-NATIVE-ROLE-TOOL-ERROR";
  const uppercaseSecret = "TOP_SECRET_NATIVE_ROLE_TOOL_ERROR";
  const harness = await createHarness(t, {
    scriptDevelopment: {
      async doctor() {
        return {
          ok: true,
          ready: true,
          blockers: [],
          combination,
          supportedCombination: combination,
          doctorReceipt: sealFixtureDoctorReceipt(fixtureDoctorReceipt(combination)),
        };
      },
      async develop() {
        const error = new Error(`native role failure ${secret}`);
        error.status = 409;
        error.code = "GENERATION_OPENCODE_ROLE_TOOL_FAILED";
        error.details = {
          attempts: [
            {
              attempt: 1,
              errorClass: "write-failed",
              role: "generator",
              toolClass: "generator-write",
            },
            {
              attempt: 2,
              errorClass: "navigation-unreachable",
              role: "planner",
              toolClass: "browser-navigation",
            },
            {
              attempt: 3,
              role: "planner",
              errorClass: "assertion-not-satisfied",
              toolClass: "browser-assertion",
            },
          ],
          downstreamRolesStarted: 0,
          errorClass: "assertion-not-satisfied",
          errorToolPartCount: 2,
          eventIndex: 5,
          predicate: "TOOL_STATE_ERROR",
          recoveryAttempted: true,
          role: "planner",
          roleAttempt: 3,
          secondaryFailureCodes: [
            "GENERATION_TOOL_IDENTITY_CHANGED",
            uppercaseSecret,
            "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
            "GENERATION_TOOL_IDENTITY_CHANGED",
          ],
          statusCategory: "error",
          toolClass: "browser-assertion",
          blocker: uppercaseSecret,
          stage: "role-run",
          error: secret,
          input: { token: secret },
          output: secret,
          tool: secret,
        };
        throw error;
      },
      async validate({ output }) {
        return output;
      },
    },
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-native-role-tool-error-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const listed = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/script-versions`, {
    headers: projectHeaders,
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });
  const persistedStateText = await readFile(
    path.join(harness.workspaceRoot, "data", "intranet-workbench-state.json"),
    "utf8",
  );
  const persistedState = JSON.parse(persistedStateText);
  const expectedDetails = {
    attempts: [
      {
        attempt: 1,
        errorClass: "write-failed",
        role: "generator",
        toolClass: "generator-write",
      },
      {
        attempt: 2,
        errorClass: "navigation-unreachable",
        role: "planner",
        toolClass: "browser-navigation",
      },
      {
        attempt: 3,
        errorClass: "assertion-not-satisfied",
        role: "planner",
        toolClass: "browser-assertion",
      },
    ],
    downstreamRolesStarted: 0,
    errorClass: "assertion-not-satisfied",
    errorToolPartCount: 2,
    eventIndex: 5,
    predicate: "TOOL_STATE_ERROR",
    recoveryAttempted: true,
    role: "planner",
    roleAttempt: 3,
    secondaryFailureCodes: [
      "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
      "GENERATION_TOOL_IDENTITY_CHANGED",
    ],
    statusCategory: "error",
    toolClass: "browser-assertion",
  };

  assert.deepEqual(
    [generated.status, generated.body.code, generated.body.message],
    [
      502,
      "GENERATION_OPENCODE_ROLE_TOOL_FAILED",
      "An OpenCode role tool reported an execution failure.",
    ],
  );
  const { diagnostics, ...httpDetails } = generated.body.details;
  assert.deepEqual(httpDetails, expectedDetails);
  assert.equal(diagnostics.phase, "agent-flow");
  assert.deepEqual(listed.body.scriptVersions, []);
  assert.deepEqual(persistedState.scriptVersions, {});
  const auditFailure = governance.body.audit.find(({ eventType }) => (
    eventType === "script-version.generation-failed"
  ));
  const outboxFailure = governance.body.outbox.find(({ auditId }) => auditId === auditFailure.id);
  const stateAuditFailure = persistedState.audit.find(({ id }) => id === auditFailure.id);
  const stateOutboxFailure = persistedState.outbox.find(({ auditId }) => auditId === auditFailure.id);
  for (const failure of [auditFailure, outboxFailure, stateAuditFailure, stateOutboxFailure]) {
    assert.deepEqual(failure.failureDetails, expectedDetails);
    assert.deepEqual(failure.processBytes, { stderr: 0, stdout: 0 });
  }
  for (const observable of [
    JSON.stringify(generated.body),
    JSON.stringify(governance.body),
    persistedStateText,
  ]) {
    assert.equal(observable.includes(secret), false);
    assert.equal(observable.includes(uppercaseSecret), false);
  }
});

test("role tool recovery evidence accepts the runtime maximum and rejects overbound or mismatched histories", async (t) => {
  const combination = fixtureCombination();
  const attempt = (number, role, errorClass, toolClass) => ({
    attempt: number,
    errorClass,
    role,
    toolClass,
  });
  const validPrefix = [
    attempt(1, "healer", "test-failed", "test-run"),
    attempt(2, "generator", "write-failed", "generator-write"),
    attempt(3, "planner", "navigation-unreachable", "browser-navigation"),
  ];
  const matchingFourth = attempt(4, "planner", "assertion-not-satisfied", "browser-assertion");
  const cases = [
    {
      name: "runtime-role-attempt-four",
      attempts: [...validPrefix, matchingFourth],
      roleAttempt: 4,
      expectedAttempts: [...validPrefix, matchingFourth],
    },
    {
      name: "role-attempt-over-runtime-limit",
      attempts: [...validPrefix, { ...matchingFourth, attempt: 5 }],
      roleAttempt: 5,
      expectedAttempts: null,
    },
    {
      name: "history-attempt-over-runtime-limit",
      attempts: [
        attempt(5, "generator", "write-failed", "generator-write"),
        matchingFourth,
      ],
      roleAttempt: 4,
      expectedAttempts: null,
    },
    {
      name: "attempt-history-over-persistence-limit",
      attempts: [
        attempt(1, "healer", "test-failed", "test-run"),
        attempt(1, "generator", "write-failed", "generator-write"),
        attempt(2, "planner", "navigation-unreachable", "browser-navigation"),
        attempt(2, "generator", "timeout", "generator-write"),
        attempt(3, "healer", "write-failed", "file-edit"),
        attempt(3, "planner", "navigation-invalid", "browser-navigation"),
        matchingFourth,
      ],
      roleAttempt: 4,
      expectedAttempts: null,
    },
    {
      name: "last-attempt-does-not-match-top-level-failure",
      attempts: [
        ...validPrefix.slice(0, 2),
        attempt(3, "planner", "navigation-unreachable", "browser-navigation"),
      ],
      roleAttempt: 3,
      expectedAttempts: null,
    },
  ];

  for (const contract of cases) {
    await t.test(contract.name, async (subtest) => {
      const harness = await createHarness(subtest, {
        scriptDevelopment: {
          async doctor() {
            return {
              ok: true,
              ready: true,
              blockers: [],
              combination,
              supportedCombination: combination,
              doctorReceipt: sealFixtureDoctorReceipt(fixtureDoctorReceipt(combination)),
            };
          },
          async develop() {
            const error = new Error("TOP-SECRET-RECOVERY-HISTORY");
            error.status = 502;
            error.code = "GENERATION_OPENCODE_ROLE_TOOL_FAILED";
            error.details = {
              attempts: contract.attempts,
              downstreamRolesStarted: 0,
              errorClass: "assertion-not-satisfied",
              errorToolPartCount: 1,
              eventIndex: 4,
              predicate: "TOOL_STATE_ERROR",
              recoveryAttempted: true,
              role: "planner",
              roleAttempt: contract.roleAttempt,
              statusCategory: "error",
              toolClass: "browser-assertion",
            };
            throw error;
          },
          async validate({ output }) {
            return output;
          },
        },
        generationProfiles: [fixtureProfile()],
      });
      const task = await createDataReadyTask(harness.url);

      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: {
          ...projectHeaders,
          "Idempotency-Key": `generation-role-recovery-${contract.name}-0001`,
        },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });
      const governance = await requestJson(harness.url, "/api/intranet/governance", {
        headers: projectHeaders,
      });
      const baseDetails = {
        downstreamRolesStarted: 0,
        errorClass: "assertion-not-satisfied",
        errorToolPartCount: 1,
        eventIndex: 4,
        predicate: "TOOL_STATE_ERROR",
        recoveryAttempted: true,
        role: "planner",
        statusCategory: "error",
        toolClass: "browser-assertion",
      };
      const expectedDetails = contract.expectedAttempts
        ? {
            ...baseDetails,
            attempts: contract.expectedAttempts,
            roleAttempt: contract.roleAttempt,
          }
        : baseDetails;
      const { diagnostics, ...httpDetails } = generated.body.details;
      const failure = governance.body.audit.find(({ eventType }) => (
        eventType === "script-version.generation-failed"
      ));

      assert.deepEqual(httpDetails, expectedDetails);
      assert.deepEqual(failure.failureDetails, expectedDetails);
      assert.equal(diagnostics.phase, "agent-flow");
      assert.equal(JSON.stringify(generated.body).includes("TOP-SECRET-RECOVERY-HISTORY"), false);
    });
  }
});

test("OpenCode role tool failure diagnostics reject every unreachable predicate and status mix", async (t) => {
  const combination = fixtureCombination();
  const invalidCombinations = [
    ["repair-with-error-status", "TOOL_INPUT_INVALID", "error", "tool-execution", "file-edit"],
    ["repair-with-nonexecution-class", "TOOL_INPUT_INVALID", "completed", "timeout", "file-edit"],
    ["non-generator-repair-with-positive-error-parts", "TOOL_INPUT_INVALID", "completed", "tool-execution", "file-edit", 1],
    ["tool-error-with-completed-status", "TOOL_STATE_ERROR", "completed", "write-failed", "file-edit"],
    ["generic-predicate", "TOOL_STATE_INVALID", "error", "write-failed", "file-edit"],
    ["tool-error-with-wrong-class", "TOOL_STATE_ERROR", "error", "tool-execution", "file-edit"],
    ["tool-error-with-static-validation", "TOOL_STATE_ERROR", "error", "static-validation", "file-edit"],
    ["setup-error-uses-another-code", "TOOL_STATE_ERROR", "error", "target-bootstrap", "setup"],
    ["tool-error-with-zero-error-parts", "TOOL_STATE_ERROR", "error", "write-failed", "file-edit", 0],
  ];
  for (const [
    name, predicate, statusCategory, errorClass, toolClass, errorToolPartCount = 1,
  ] of invalidCombinations) {
    await t.test(name, async (subtest) => {
      const harness = await createHarness(subtest, {
        scriptDevelopment: {
          async doctor() {
            return {
              ok: true,
              ready: true,
              blockers: [],
              combination,
              supportedCombination: combination,
              doctorReceipt: sealFixtureDoctorReceipt(fixtureDoctorReceipt(combination)),
            };
          },
          async develop() {
            const error = new Error("TOP-SECRET-ROLE-TOOL-COMBINATION");
            error.status = 502;
            error.code = "GENERATION_OPENCODE_ROLE_TOOL_FAILED";
            error.details = {
              attempts: [{
                attempt: 1,
                errorClass: "tool-execution",
                role: "healer",
                toolClass: "file-edit",
              }],
              downstreamRolesStarted: 0,
              errorClass,
              errorToolPartCount,
              eventIndex: 2,
              predicate,
              recoveryAttempted: true,
              role: "healer",
              roleAttempt: 2,
              secondaryFailureCodes: ["GENERATION_TOOL_IDENTITY_CHANGED"],
              statusCategory,
              toolClass,
            };
            throw error;
          },
          async validate({ output }) {
            return output;
          },
        },
        generationProfiles: [fixtureProfile()],
      });
      const task = await createDataReadyTask(harness.url);

      const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
        method: "POST",
        headers: {
          ...projectHeaders,
          "Idempotency-Key": `generation-role-tool-invalid-${name}-0001`,
        },
        body: JSON.stringify({
          expectedTaskVersion: task.version,
          expectedTaskDigest: task.digest,
          profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
        }),
      });
      const governance = await requestJson(harness.url, "/api/intranet/governance", {
        headers: projectHeaders,
      });
      const { diagnostics, ...httpDetails } = generated.body.details;
      const failure = governance.body.audit.find(({ eventType }) => (
        eventType === "script-version.generation-failed"
      ));

      assert.deepEqual(httpDetails, {});
      assert.deepEqual(failure.failureDetails, {});
      assert.equal(diagnostics.phase, "agent-flow");
    });
  }
});

test("target-bootstrap role-tool diagnostics retain only reviewed metadata across HTTP and governance", async (t) => {
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        const error = new Error("The governed target could not be bootstrapped.");
        error.status = 502;
        error.code = "GENERATION_TARGET_BOOTSTRAP_FAILED";
        error.details = {
          attemptCount: 3,
          attempts: [
            {
              attempt: 1,
              errorClass: "target-bootstrap",
              role: "planner",
              secret: "TOP-SECRET-FIRST-ATTEMPT",
              toolClass: "setup",
            },
            {
              attempt: 2,
              errorClass: "target-bootstrap",
              role: "planner",
              toolClass: "setup",
            },
          ],
          downstreamRolesStarted: 0,
          errorClass: "target-bootstrap",
          eventIndex: 0,
          predicate: "TOOL_STATE_ERROR",
          recoveryAttempted: true,
          role: "planner",
          roleAttempt: 2,
          statusCategory: "error",
          toolClass: "setup",
          tool: "TOP-SECRET-TOOL-NAME",
          toolName: "TOP-SECRET-TOOL-NAME",
          input: { password: "TOP-SECRET-INPUT" },
          output: "TOP-SECRET-OUTPUT",
          secret: "TOP-SECRET-SENTINEL",
        };
        throw error;
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-safe-role-tool-details-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });

  const expectedDetails = {
    attemptCount: 3,
    attempts: [
      {
        attempt: 1,
        errorClass: "target-bootstrap",
        role: "planner",
        toolClass: "setup",
      },
      {
        attempt: 2,
        errorClass: "target-bootstrap",
        role: "planner",
        toolClass: "setup",
      },
    ],
    downstreamRolesStarted: 0,
    errorClass: "target-bootstrap",
    eventIndex: 0,
    predicate: "TOOL_STATE_ERROR",
    recoveryAttempted: true,
    role: "planner",
    roleAttempt: 2,
    statusCategory: "error",
    toolClass: "setup",
  };
  assert.deepEqual(
    [generated.status, generated.body.code],
    [502, "GENERATION_TARGET_BOOTSTRAP_FAILED"],
  );
  const { diagnostics, ...httpDetails } = generated.body.details;
  assert.deepEqual(httpDetails, expectedDetails);
  assert.equal(diagnostics.phase, "target-bootstrap");
  assert.match(diagnostics.auditId, /^AUD-\d{6}$/);
  const failure = governance.body.audit.find(({ eventType }) => eventType === "script-version.generation-failed");
  assert.equal(failure.failureCode, "GENERATION_TARGET_BOOTSTRAP_FAILED");
  assert.equal(failure.failurePhase, "target-bootstrap");
  assert.deepEqual(failure.failureDetails, expectedDetails);
  for (const observable of [JSON.stringify(generated.body), JSON.stringify(failure)]) {
    assert.equal(observable.includes("TOP-SECRET-TOOL-NAME"), false);
    assert.equal(observable.includes("TOP-SECRET-INPUT"), false);
    assert.equal(observable.includes("TOP-SECRET-OUTPUT"), false);
    assert.equal(observable.includes("TOP-SECRET-SENTINEL"), false);
  }
});

test("repeated Generator checkpoint validation diagnostics stay bounded across HTTP and governance", async (t) => {
  const combination = fixtureCombination();
  const secret = "TOP-SECRET-STATIC-CHECKPOINT";
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        const error = new Error("The generated spec failed deterministic static validation.");
        error.status = 409;
        error.code = "GENERATION_SPEC_STATIC_VALIDATION_FAILED";
        error.details = {
          attempts: [
            {
              attempt: 1,
              errorClass: "static-validation",
              role: "generator",
              toolClass: "generator-write",
            },
            {
              attempt: 2,
              errorClass: "static-validation",
              role: "generator",
              toolClass: "generator-write",
              source: secret,
            },
          ],
          blockers: [
            "HEALER_FIXME_PROVENANCE_MISSING",
            "CANDIDATE_IMPORT_INVALID",
            "HEALER_FIXME_PROVENANCE_MISSING",
            "TOP_SECRET_ENCODED_VALUE",
            secret,
          ],
          downstreamRolesStarted: 0,
          errorClass: "static-validation",
          predicate: "GENERATOR_CHECKPOINT_STATIC_INVALID",
          recoveryAttempted: true,
          role: "generator",
          roleAttempt: 2,
          secondaryFailureCodes: [
            "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
            "TOP_SECRET_ENCODED_SECONDARY",
          ],
          source: secret,
          toolClass: "generator-write",
        };
        throw error;
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-static-checkpoint-safe-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });

  const expectedDetails = {
    attempts: [
      {
        attempt: 1,
        errorClass: "static-validation",
        role: "generator",
        toolClass: "generator-write",
      },
      {
        attempt: 2,
        errorClass: "static-validation",
        role: "generator",
        toolClass: "generator-write",
      },
    ],
    blockers: ["CANDIDATE_IMPORT_INVALID", "HEALER_FIXME_PROVENANCE_MISSING"],
    downstreamRolesStarted: 0,
    errorClass: "static-validation",
    predicate: "GENERATOR_CHECKPOINT_STATIC_INVALID",
    recoveryAttempted: true,
    role: "generator",
    roleAttempt: 2,
    secondaryFailureCodes: ["GENERATION_OPENCODE_SESSION_CLEANUP_FAILED"],
    toolClass: "generator-write",
  };
  assert.deepEqual([generated.status, generated.body.code], [409, "GENERATION_SPEC_STATIC_VALIDATION_FAILED"]);
  const { diagnostics, ...httpDetails } = generated.body.details;
  assert.deepEqual(httpDetails, expectedDetails);
  assert.equal(diagnostics.phase, "generation");
  const failure = governance.body.audit.find(({ eventType }) => eventType === "script-version.generation-failed");
  assert.deepEqual(failure.failureDetails, expectedDetails);
  for (const observable of [JSON.stringify(generated.body), JSON.stringify(failure)]) {
    assert.equal(observable.includes(secret), false);
    assert.equal(observable.includes("TOP_SECRET_ENCODED_VALUE"), false);
    assert.equal(observable.includes("TOP_SECRET_ENCODED_SECONDARY"), false);
    assert.equal(observable.includes("private"), false);
  }
});

test("a Healer pre-test broker rejection stays fixed and redacted across HTTP and governance", async (t) => {
  const combination = fixtureCombination();
  const secret = "TOP-SECRET-HEALER-BROKER-TOKEN";
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        const error = new Error(`MCP_LAUNCHER_HEALER_PRETEST_REJECTED ${secret}`);
        error.code = "MCP_LAUNCHER_HEALER_PRETEST_REJECTED";
        error.details = {
          endpoint: `\\\\.\\pipe\\${secret}`,
          source: `C:\\private\\${secret}.spec.ts`,
          token: secret,
        };
        throw error;
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-healer-broker-safe-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });

  assert.deepEqual([generated.status, generated.body.code], [500, "INTRANET_INTERNAL_ERROR"]);
  assert.deepEqual(Object.keys(generated.body.details), ["diagnostics"]);
  const failure = governance.body.audit.find(({ eventType }) => (
    eventType === "script-version.generation-failed"
  ));
  assert.equal(failure.failureCode, "MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
  assert.equal(failure.failurePhase, "generation");
  assert.deepEqual(failure.failureDetails, {});
  for (const observable of [JSON.stringify(generated.body), JSON.stringify(failure)]) {
    assert.equal(observable.includes(secret), false);
    assert.equal(observable.includes("private"), false);
    assert.equal(observable.includes("pipe"), false);
  }
});

test("tool-sequence diagnostics retain only bounded lifecycle evidence across HTTP and governance", async (t) => {
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        const error = new Error("TOP-SECRET-SENTINEL at C:\\private\\plan.md");
        error.status = 502;
        error.code = "GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID";
        error.details = {
          counts: {
            readLog: -1,
            setup: Number.MAX_SAFE_INTEGER + 1,
            write: 1,
            secret: 99,
          },
          eventIndex: 2,
          input: { password: "TOP-SECRET-INPUT" },
          path: "C:\\private\\plan.md",
          predicate: "PLAN_READ_INPUT_INVALID",
          role: "generator",
          statusCategory: "completed",
        };
        throw error;
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-safe-sequence-details-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });

  const expectedDetails = {
    counts: { write: 1 },
    eventIndex: 2,
    predicate: "PLAN_READ_INPUT_INVALID",
    role: "generator",
    statusCategory: "completed",
  };
  assert.deepEqual([generated.status, generated.body.code], [502, "GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID"]);
  const { diagnostics, ...httpDetails } = generated.body.details;
  assert.deepEqual(httpDetails, expectedDetails);
  assert.equal(diagnostics.phase, "agent-flow");
  assert.match(diagnostics.auditId, /^AUD-\d{6}$/);
  const failure = governance.body.audit.find(({ eventType }) => eventType === "script-version.generation-failed");
  assert.equal(failure.failureCode, "GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID");
  assert.equal(failure.failurePhase, "agent-flow");
  assert.deepEqual(failure.failureDetails, expectedDetails);
  for (const observable of [JSON.stringify(generated.body.details), JSON.stringify(failure.failureDetails)]) {
    assert.equal(observable.includes("TOP-SECRET"), false);
    assert.equal(observable.includes("private"), false);
    assert.equal(observable.includes("password"), false);
  }
});

test("a role-harness policy failure returns one stable redacted contract code", async (t) => {
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        const error = new Error("TOP-SECRET-SENTINEL at C:\\private\\output.txt");
        error.code = "ROLE_TOOL_FORBIDDEN";
        error.details = { role: "generator", path: "C:\\private\\output.txt", transcript: "TOP-SECRET-SENTINEL" };
        throw error;
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
  });
  const task = await createDataReadyTask(harness.url);

  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "generation-safe-role-policy-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  const governance = await requestJson(harness.url, "/api/intranet/governance", {
    headers: projectHeaders,
  });

  assert.deepEqual([generated.status, generated.body.code], [409, "GENERATION_ROLE_CONTRACT_VIOLATION"]);
  assert.deepEqual(
    { blocker: generated.body.details.blocker, role: generated.body.details.role },
    { blocker: "ROLE_TOOL_FORBIDDEN", role: "generator" },
  );
  assert.equal(generated.body.details.diagnostics.phase, "agent-flow");
  assert.match(generated.body.details.diagnostics.auditId, /^AUD-\d{6}$/);
  assert.equal(JSON.stringify(generated.body).includes("TOP-SECRET-SENTINEL"), false);
  const failure = governance.body.audit.find(({ eventType }) => eventType === "script-version.generation-failed");
  assert.equal(failure.failureCode, "GENERATION_ROLE_CONTRACT_VIOLATION");
  assert.equal(failure.failurePhase, "agent-flow");
  assert.deepEqual(failure.failureDetails, { blocker: "ROLE_TOOL_FORBIDDEN", role: "generator" });
  assert.equal(JSON.stringify(failure).includes("TOP-SECRET-SENTINEL"), false);
});

async function createHarness(t, {
  scriptDevelopment,
  generationProfiles,
  playwrightRunner,
  beforeTransactionReplace,
  env = {},
  sensitiveValues = [],
}) {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-generation-http-"));
  const workbench = createIntranetWorkbench({
    workspaceRoot,
    env,
    scriptDevelopment,
    generationProfiles,
    playwrightRunner,
    beforeTransactionReplace,
    sensitiveValues,
  });
  const http = createIntranetWorkbenchHttp({ workbench });
  const server = createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    if (!(await http.handle(request, response, url))) response.writeHead(404).end();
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
  return { url, workspaceRoot, workbench };
}

async function createReadyGenerationHarness(t, options = {}) {
  let calls = 0;
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        calls += 1;
        return fixtureRoleOutput();
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
    ...options,
  });
  return { ...harness, adapter, processCalls: () => calls };
}

async function createOutputGenerationHarness(t, output, options = {}) {
  let calls = 0;
  const combination = fixtureCombination();
  const adapter = createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run() {
        calls += 1;
        return structuredClone(output);
      },
    },
  });
  const harness = await createHarness(t, {
    scriptDevelopment: adapter,
    generationProfiles: [fixtureProfile()],
    ...options,
  });
  return { ...harness, adapter, processCalls: () => calls };
}

function fixtureCombination() {
  return {
    openCodeVersion: "0.0.0-fixture",
    openCodeVersionPolicy: "diagnostic-provenance-only",
    openCodeCapabilityContractId: "intranet-opencode-capability-contract.v2",
    openCodeCapabilityContractDigest: "b156677852d4388219b4aed09e1b6a0583e97a568a15007f842f34056ad8b487",
    nodeVersion: process.versions.node,
    playwrightVersion: "1.61.0",
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    cliContractVersion: "opencode-json-v1",
    roleContractVersion: "playwright-planner-generator-healer-v1",
    promptPolicyVersion: "mvp1-prompt-v1",
  };
}

function fixturePublicCombination() {
  const combination = fixtureCombination();
  delete combination.openCodeVersion;
  delete combination.openCodeVersionPolicy;
  return combination;
}

function fixtureProfile() {
  return {
    id: "PROFILE-000001",
    projectId: "project-local",
    version: 1,
    digest: "a".repeat(64),
    reviewStatus: "approved",
    targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
    secretRefs: [],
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

function fixtureRuntimeCapabilityBinding({ profileDigest, targetRef, secretRefs }) {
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
    secretIsolation: { receipt: receiptEvidence() },
    seedBundle: {
      id: "neutral-seed-v1",
      entry: "tests/seed.spec.ts",
      manifestDigest: "2".repeat(64),
      bundleDigest: "3".repeat(64),
      files: [{ path: "tests/seed.spec.ts", sha256: "4".repeat(64) }],
    },
  };
}

function fixtureWindowsJobRunnerIdentity() {
  return {
    contractVersion: "intranet-windows-job-runner.v1",
    executableDigest: "e".repeat(64),
    manifestDigest: "f".repeat(64),
  };
}

function fixtureCurrentRuntimeCapabilityBinding(options) {
  return {
    ...fixtureRuntimeCapabilityBinding(options),
    windowsJobRunner: fixtureWindowsJobRunnerIdentity(),
  };
}

function fixtureExpectedMcpSetupBinding({ seedDigest = "d".repeat(64) } = {}) {
  return {
    launcherDigest: "c".repeat(64),
    project: "chromium",
    seedDigest,
    seedPath: "tests/seed.spec.ts",
    windowsJobRunnerManifestDigest: "f".repeat(64),
  };
}

function fixtureCurrentCombination({ expectedMcpSetupBinding = fixtureExpectedMcpSetupBinding() } = {}) {
  const windowsJobRunner = fixtureWindowsJobRunnerIdentity();
  return {
    ...fixtureCombination(),
    agentToolContractVersion: "playwright-1.61.0-opencode-governed-v2",
    mcpLauncherDigest: expectedMcpSetupBinding.launcherDigest,
    promptPolicyVersion: "target-independent-official-v8",
    roleContractVersion: "playwright-1.61.0-official-pgh-v6",
    windowsJobRunnerContractVersion: windowsJobRunner.contractVersion,
    windowsJobRunnerExecutableDigest: windowsJobRunner.executableDigest,
    windowsJobRunnerManifestDigest: expectedMcpSetupBinding.windowsJobRunnerManifestDigest,
  };
}

function fixtureDoctorReceipt(combination, overrides = {}) {
  const receipt = {
    schemaVersion: "intranet-opencode-doctor.v1",
    id: "DOCTOR-FIXTURE-0001",
    proofDecisionId: "OFFLINE-FIXTURE-NOT-AUTHORIZATION",
    proofDecisionDigest: "a".repeat(64),
    status: "passed",
    verifiedAt: "2026-07-28T12:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    combinationDigest: digestGenerationCombination(combination),
    authentication: "passed",
    tooling: "passed",
    cliDigest: "4".repeat(64),
    argsContractDigest: "5".repeat(64),
    mcpConfigDigest: "6".repeat(64),
    promptPolicyDigest: "7".repeat(64),
    stagingContractDigest: "8".repeat(64),
    fixtureRef: {
      id: "neutral-interaction-v1",
      digest: "9eb062856f6cbc47a36eafbf47ebcb39ebff35990646070f3a7de676ad80b0c0",
    },
    roleDefinitions: frozenOfficialRoleDefinitions.map(({ bytes: _bytes, ...definition }) => ({ ...definition })),
    ...overrides,
  };
  if (!Object.hasOwn(overrides, "capabilityBindingDigest")) {
    receipt.capabilityBindingDigest = canonicalDigest(legacyDoctorCapabilityPayload(receipt));
  }
  return receipt;
}

function legacyDoctorCapabilityPayload(receipt) {
  return {
    schemaVersion: String(receipt.schemaVersion || ""),
    status: String(receipt.status || ""),
    combinationDigest: String(receipt.combinationDigest || ""),
    authentication: String(receipt.authentication || ""),
    tooling: String(receipt.tooling || ""),
    proofDecisionId: String(receipt.proofDecisionId || ""),
    proofDecisionDigest: String(receipt.proofDecisionDigest || ""),
    cliDigest: String(receipt.cliDigest || ""),
    argsContractDigest: String(receipt.argsContractDigest || ""),
    mcpConfigDigest: String(receipt.mcpConfigDigest || ""),
    promptPolicyDigest: String(receipt.promptPolicyDigest || ""),
    stagingContractDigest: String(receipt.stagingContractDigest || ""),
    fixtureRef: structuredClone(receipt.fixtureRef),
    roleDefinitions: structuredClone(receipt.roleDefinitions),
  };
}

function fixtureTrustedReceiptBinding(receipt) {
  return {
    capabilityBindingDigest: receipt.capabilityBindingDigest,
    proofDecisionId: receipt.proofDecisionId,
    proofDecisionDigest: receipt.proofDecisionDigest,
    cliDigest: receipt.cliDigest,
    argsContractDigest: receipt.argsContractDigest,
    mcpConfigDigest: receipt.mcpConfigDigest,
    promptPolicyDigest: receipt.promptPolicyDigest,
    stagingContractDigest: receipt.stagingContractDigest,
    fixtureRef: structuredClone(receipt.fixtureRef),
    roleDefinitions: structuredClone(receipt.roleDefinitions),
  };
}

function sealFixtureDoctorReceipt(receipt) {
  const { digest: _digest, ...payload } = receipt;
  return { ...payload, digest: canonicalDigest(payload) };
}

function canonicalDigest(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function fixtureRoleOutput() {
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
  return {
    protocolVersion: "playwright-role-output.v1",
    roles: [
      { role: "planner", status: "completed", tools: ["playwright-planner"], writes: ["plans/AUT-000001.plan.md"] },
      { role: "generator", status: "completed", tools: ["playwright-generator"], writes: ["tests/generated/AUT-000001.spec.ts"] },
      { role: "healer", status: "completed", tools: ["playwright-healer"], writes: ["tests/generated/AUT-000001.spec.ts"] },
    ],
    plan: { path: "plans/AUT-000001.plan.md", content: "# Frozen plan" },
    spec: { path: "tests/generated/AUT-000001.spec.ts", content: specContent },
    files: [{ path: "tests/generated/AUT-000001.spec.ts", content: specContent }],
    logSummary: [
      { role: "planner", code: "ROLE_COMPLETED" },
      { role: "generator", code: "ROLE_COMPLETED" },
      { role: "healer", code: "ROLE_COMPLETED" },
    ],
  };
}

function fixtureCanonicalForEachRoleOutput(mutate = (source) => source) {
  const output = fixtureRoleOutput();
  output.spec.content = mutate(output.spec.content
    .replace("for (const rec of records) {", "records.forEach((rec) => {")
    .replace("\n}\n", "\n});\n"));
  output.files[0].content = output.spec.content;
  return output;
}

function fixtureRoleOutputV2Base() {
  const legacy = fixtureRoleOutput();
  return {
    protocolVersion: "playwright-role-output.v2",
    roles: legacy.roles.map((role) => structuredClone(role)),
    plan: structuredClone(legacy.plan),
    spec: structuredClone(legacy.spec),
    files: structuredClone(legacy.files),
    logSummary: legacy.logSummary.map((entry) => structuredClone(entry)),
  };
}

function fixtureRoleOutputV2({ transcriptReceipt, checkpointSpecContent } = {}) {
  const output = fixtureRoleOutputV2Base();
  const receipt = transcriptReceipt === undefined
    ? fixtureTranscriptReceipt({ output, checkpointSpecContent })
    : transcriptReceipt;
  return {
    ...output,
    ...(receipt === null ? {} : { transcriptReceipt: structuredClone(receipt) }),
  };
}

function createSemanticV2Adapter() {
  const combination = fixtureCombination();
  return createOpenCodeGenerationAdapter({
    supportedCombination: combination,
    configuration: combination,
    doctorReceipt: fixtureDoctorReceipt(combination),
    processHarness: {
      async run(request) {
        const output = fixtureRoleOutputV2Base();
        const enabledRecordCount = request.frozenInput.dataset.records
          .filter((record) => record.enabled !== false).length;
        const receipt = fixtureTranscriptReceipt({ output, enabledRecordCount });
        receipt.bindings.generationRequestDigest = canonicalDigest({
          generationRequestId: request.generationRequestId,
          inputDigest: request.inputDigest,
          frozenInput: request.frozenInput,
        });
        const { digest: _oldDigest, ...payload } = receipt;
        receipt.digest = canonicalDigest(payload);
        return fixtureRoleOutputV2({ transcriptReceipt: receipt });
      },
    },
  });
}

async function rewriteCurrentCandidateIdentity(workspaceRoot, candidate, mode) {
  const statePath = path.join(workspaceRoot, "data", "intranet-workbench-state.json");
  const manifestPath = path.join(
    workspaceRoot,
    ".intranet-runtime",
    "script-candidates",
    candidate.projectId,
    candidate.id,
    "manifest.json",
  );
  const state = JSON.parse(await readFile(statePath, "utf8"));
  const scriptVersion = state.scriptVersions[candidate.id];
  if (mode === "missing") delete scriptVersion.provenance.generationRequestId;
  else scriptVersion.provenance.generationRequestId = `GEN-${"Z".repeat(24)}`;
  delete scriptVersion.digest;
  scriptVersion.digest = canonicalDigest(scriptVersion);
  const receipt = Object.values(state.receipts)
    .find((candidateReceipt) => candidateReceipt.scriptVersionId === candidate.id);
  receipt.scriptVersionDigest = scriptVersion.digest;
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  await writeFile(
    manifestPath,
    `${JSON.stringify({ scriptVersion, receipt }, null, 2)}\n`,
    "utf8",
  );
}

function fixtureTranscriptReceipt({
  output = fixtureRoleOutputV2Base(),
  checkpointSpecContent = output.spec.content,
  debugCount = checkpointSpecContent === output.spec.content ? 0 : 1,
  editCount = checkpointSpecContent === output.spec.content ? 0 : 1,
  enabledRecordCount = 1,
  expectedMcpSetupBinding = fixtureExpectedMcpSetupBinding(),
  roleCounts = {},
  schemaVersion = "intranet-opencode-transcript-receipt.v2",
} = {}) {
  const planDigest = rawDigest(output.plan.content);
  const changedSpec = checkpointSpecContent !== output.spec.content;
  let disposition = { status: "executable", reason: null };
  try {
    disposition = classifyGenerationSpecExecution(output.spec.content, {
      healerCompleted: true,
      healerFixmeProvenance: changedSpec && debugCount > 0 && editCount > 0,
    });
  } catch {
    // Invalid-spec fixtures are rejected by the production validator; keep the
    // receipt structurally valid so those tests exercise the intended boundary.
  }
  const nonExecuting = disposition.status === "non-executing";
  const officialValidation = {
    schemaVersion: "intranet-playwright-json-validation-receipt.v2",
    status: nonExecuting ? "non-executing" : "passed",
    disposition: nonExecuting ? "non-executing" : "executable",
    reason: nonExecuting ? "HEALER_FIXME" : null,
    project: "chromium",
    outputDirectory: "test-results",
    enabledRecordCount,
    testCount: enabledRecordCount,
    resultCount: enabledRecordCount,
    retryCount: 0,
    globalErrorCount: 0,
    stats: {
      expected: nonExecuting ? 0 : enabledRecordCount,
      skipped: nonExecuting ? enabledRecordCount : 0,
      unexpected: 0,
      flaky: 0,
    },
    expectedStatusCounts: {
      passed: nonExecuting ? 0 : enabledRecordCount,
      skipped: nonExecuting ? enabledRecordCount : 0,
    },
    resultStatusCounts: {
      passed: nonExecuting ? 0 : enabledRecordCount,
      skipped: nonExecuting ? enabledRecordCount : 0,
    },
    statusAnnotationTestCounts: {
      fail: 0,
      fixme: nonExecuting ? enabledRecordCount : 0,
      skip: 0,
    },
    specDigest: rawDigest(output.spec.content),
    reportDigest: canonicalDigest({
      fixture: "official-playwright-json-validation",
      enabledRecordCount,
      disposition: nonExecuting ? "non-executing" : "executable",
      specDigest: rawDigest(output.spec.content),
    }),
  };
  const payload = {
    schemaVersion,
    status: "passed",
    protocols: {
      events: "opencode-event-json-v1",
      export: "opencode-export-json-v1",
      output: "playwright-role-output.v2",
      roles: "playwright-role-transcript-v2",
    },
    bindings: {
      inputDigest: "1".repeat(64),
      generationRequestDigest: "2".repeat(64),
      outputDigest: canonicalDigest(output),
      profileDigest: "4".repeat(64),
      combinationDigest: "5".repeat(64),
      configDigest: "6".repeat(64),
      promptSetDigest: "7".repeat(64),
      roleContractDigest: "8".repeat(64),
    },
    roles: ["planner", "generator", "healer"].map((role) => ({
      role: `playwright-test-${role}`,
      status: "passed",
      ...(["intranet-opencode-transcript-receipt.v3", "intranet-opencode-transcript-receipt.v4"].includes(schemaVersion) ? {
        observedErrorToolPartCount: roleCounts[role]?.observed ?? 0,
        provisionalErrorToolPartCount: roleCounts[role]?.provisional ?? 0,
      } : {}),
    })),
    generationEvidence: {
      schemaVersion: schemaVersion === "intranet-opencode-transcript-receipt.v4"
        ? "intranet-opencode-generation-evidence.v4"
        : "intranet-opencode-generation-evidence.v3",
      planner: {
        planDigest,
        saveInputDigest: "9".repeat(64),
      },
      generator: {
        planDigest,
        ...(schemaVersion === "intranet-opencode-transcript-receipt.v4" ? {
          setupBinding: {
            schemaVersion: "intranet-opencode-mcp-setup-binding.v1",
            source: "product-mcp-bridge",
            launcherDigest: expectedMcpSetupBinding.launcherDigest,
            planDigest,
             project: expectedMcpSetupBinding.project,
             seedDigest: expectedMcpSetupBinding.seedDigest,
             seedPath: expectedMcpSetupBinding.seedPath,
             windowsJobRunnerManifestDigest: expectedMcpSetupBinding.windowsJobRunnerManifestDigest,
           },
        } : {}),
        checkpoint: {
          path: output.spec.path,
          content: checkpointSpecContent,
          sha256: rawDigest(checkpointSpecContent),
        },
      },
      healer: {
        changedSpec,
        debugCount,
        editCount,
        finalSpecDigest: rawDigest(output.spec.content),
        lastMcpRunInputDigest: "a".repeat(64),
        officialValidation,
      },
    },
    transcriptDigest: "b".repeat(64),
  };
  return { ...payload, digest: canonicalDigest(payload) };
}

function rawDigest(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function createDataReadyTask(
  baseUrl,
  records = [{ name: "primary", data: { label: "sample" } }],
  suffix = "",
) {
  const keyPrefix = suffix ? `generation-${suffix}` : "generation";
  const created = await requestJson(baseUrl, "/api/intranet/tasks", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": `${keyPrefix}-task-create-0001` },
    body: JSON.stringify({ title: `Neutral generation task${suffix ? ` ${suffix}` : ""}`, scenario: "Verify one independent behavior." }),
  });
  const saved = await requestJson(baseUrl, "/api/intranet/datasets", {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": `${keyPrefix}-dataset-save-0001` },
    body: JSON.stringify({
      name: `neutral-inputs${suffix ? `-${suffix}` : ""}`,
      jsonText: JSON.stringify({ records }),
    }),
  });
  const bound = await requestJson(baseUrl, `/api/intranet/tasks/${created.body.task.id}/bind-dataset`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": `${keyPrefix}-dataset-bind-0001` },
    body: JSON.stringify({
      expectedTaskVersion: created.body.task.version,
      datasetId: saved.body.dataset.id,
      datasetVersion: saved.body.dataset.version,
      datasetDigest: saved.body.dataset.digest,
    }),
  });
  assert.equal(bound.status, 200, JSON.stringify(bound.body));
  return bound.body.task;
}

async function generateFixtureOutputThroughPublicHttp(t, output, idempotencyKey) {
  const harness = await createOutputGenerationHarness(t, output);
  const task = await createDataReadyTask(harness.url);
  return requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
}

async function requestJson(baseUrl, pathname, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, options);
  return { status: response.status, body: await response.json() };
}

test("an approved current executable ScriptVersion has a digest-bound Run preview", async (t) => {
  let runnerCalls = 0;
  const runtimeIdentity = {
    policyVersion: "intranet-playwright-runner.v1",
    runner: { pathDigest: "1".repeat(64), version: "1.61.0" },
    node: { pathDigest: "2".repeat(64), version: process.versions.node },
    playwright: { pathDigest: "3".repeat(64), version: "1.61.0" },
  };
  const playwrightRunner = {
    async identity() {
      return structuredClone(runtimeIdentity);
    },
    async execute({ runIntent }) {
      runnerCalls += 1;
      const selection = runIntent.selections[0];
      const recordSnapshot = selection.recordSnapshots[0];
      return {
        schemaVersion: "intranet-playwright-runner-result.v2",
        status: "passed",
        startedAt: "2026-07-30T13:30:00.000Z",
        completedAt: "2026-07-30T13:30:00.025Z",
        executions: [{
          id: `${runIntent.id}-EXEC-001-001`,
          order: selection.order,
          recordOrder: 0,
          taskRef: selection.taskRef,
          scriptVersionRef: selection.scriptVersionRef,
          profileRef: selection.profileRef,
          datasetRef: selection.datasetRef,
          recordRef: {
            name: recordSnapshot.name,
            ordinal: recordSnapshot.ordinal,
            digest: recordSnapshot.digest,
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
        }],
        summary: {
          total: 1,
          passed: 1,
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
    },
    async readArtifact() {
      throw new Error("no artifacts in this tracer");
    },
  };
  const harness = await createReadyGenerationHarness(t, { playwrightRunner });
  const task = await createDataReadyTask(harness.url, [
    { name: "primary", data: { label: "sample" } },
    { name: "secondary", enabled: false, data: { label: "unused" } },
  ]);
  const generated = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/generate`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "run-preview-generate-0001" },
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: "PROFILE-000001", version: 1, digest: "a".repeat(64) },
    }),
  });
  assert.equal(generated.status, 201, JSON.stringify(generated.body));
  const candidate = generated.body.scriptVersion;
  const approved = await requestJson(
    harness.url,
    `/api/intranet/tasks/${task.id}/script-versions/${candidate.id}/approve`,
    {
      method: "POST",
      headers: { ...projectHeaders, "Idempotency-Key": "run-preview-approve-0001" },
      body: JSON.stringify({
        expectedScriptVersion: candidate.version,
        expectedScriptDigest: candidate.digest,
        expectedCurrentPointerVersion: 0,
        confirm: true,
      }),
    },
  );
  assert.equal(approved.status, 200, JSON.stringify(approved.body));

  const preview = await requestJson(harness.url, "/api/intranet/runs/preview", {
    method: "POST",
    headers: projectHeaders,
    body: JSON.stringify({ selections: [{ taskId: task.id, scriptVersionId: candidate.id }] }),
  });

  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.eligible, true);
  assert.deepEqual(preview.body.blockers, []);
  assert.match(preview.body.previewDigest, /^[a-f0-9]{64}$/);
  assert.equal(preview.body.selections.length, 1);
  assert.deepEqual(preview.body.selections[0].taskRef, {
    id: task.id,
    version: task.version,
    digest: task.digest,
  });
  assert.deepEqual(preview.body.selections[0].scriptVersionRef, {
    id: candidate.id,
    version: candidate.version,
    digest: candidate.digest,
  });
  assert.equal(
    preview.body.selections[0].capabilityBindingDigest,
    candidate.provenance.capabilityBindingDigest,
  );
  assert.deepEqual(preview.body.selections[0].specSnapshot, candidate.spec);
  assert.deepEqual(preview.body.selections[0].profileRef, candidate.provenance.profileRef);
  assert.deepEqual(preview.body.selections[0].profileSnapshot, fixtureProfile());
  assert.deepEqual(preview.body.selections[0].datasetRef, candidate.provenance.datasetRef);
  assert.deepEqual(
    preview.body.selections[0].recordRefs.map(({ name, ordinal, digest }) => ({ name, ordinal, digest })),
    [{ name: "primary", ordinal: 0, digest: canonicalDigest({ name: "primary", enabled: true, data: { label: "sample" } }) }],
  );
  assert.deepEqual(preview.body.selections[0].recordSnapshots, [{
    name: "primary",
    ordinal: 0,
    digest: canonicalDigest({ name: "primary", enabled: true, data: { label: "sample" } }),
    record: { name: "primary", enabled: true, data: { label: "sample" } },
  }]);

  const runRequest = {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "run-approved-executable-0001" },
    body: JSON.stringify({
      confirm: true,
      previewDigest: preview.body.previewDigest,
      selections: [{ taskId: task.id, scriptVersionId: candidate.id }],
    }),
  };
  const run = await requestJson(harness.url, "/api/intranet/runs", runRequest);
  const replay = await requestJson(harness.url, "/api/intranet/runs", runRequest);
  assert.equal(run.status, 201, JSON.stringify(run.body));
  assert.deepEqual(replay, run);
  assert.deepEqual(run.body.runIntent.runtimeIdentity, runtimeIdentity);
  assert.deepEqual(run.body.runIntent.selections, preview.body.selections);
  assert.equal(run.body.runRecord.status, "passed");
  assert.deepEqual(run.body.runRecord.summary, {
    total: 1,
    passed: 1,
    failed: 0,
    timedOut: 0,
    interrupted: 0,
    skipped: 0,
    blocked: 0,
    quarantined: 0,
  });
  assert.equal(runnerCalls, 1, "an idempotent replay must not start Playwright twice");
  assert.equal(harness.processCalls(), 1, "formal execution must not call OpenCode/model generation again");
  const history = await requestJson(harness.url, "/api/intranet/runs", { headers: projectHeaders });
  assert.equal(history.status, 200, JSON.stringify(history.body));
  assert.deepEqual(history.body.runs, [{
    runIntent: run.body.runIntent,
    runRecord: run.body.runRecord,
    classification: run.body.classification,
  }]);

  const archived = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/archive`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "run-preview-task-archive-0001" },
    body: JSON.stringify({ expectedVersion: task.version, reason: "exercise stale execution barrier" }),
  });
  assert.equal(archived.status, 200, JSON.stringify(archived.body));
  const restored = await requestJson(harness.url, `/api/intranet/tasks/${task.id}/restore`, {
    method: "POST",
    headers: { ...projectHeaders, "Idempotency-Key": "run-preview-task-restore-0001" },
    body: JSON.stringify({ expectedVersion: archived.body.task.version }),
  });
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  const stalePreview = await requestJson(harness.url, "/api/intranet/runs/preview", {
    method: "POST",
    headers: projectHeaders,
    body: JSON.stringify({ selections: [{ taskId: task.id, scriptVersionId: candidate.id }] }),
  });
  assert.deepEqual(
    [stalePreview.status, stalePreview.body.code],
    [409, "RUN_TASK_DRIFT"],
    JSON.stringify(stalePreview.body),
  );
  assert.equal(harness.processCalls(), 1, "a stale task must not start a formal execution process");
});
