import test from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createIntranetPlaywrightRunner } from "../scripts/lib/intranet-playwright-runner.mjs";

const productRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256Pattern = /^[a-f0-9]{64}$/;
const capabilityBindingDigest = "e".repeat(64);
const rawRetentionKinds = new Set(["html-report-data", "test-attachment", "process-log"]);

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function digest(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function fixtureSelection({ specContent, records, order = 0 } = {}) {
  const snapshots = records.map((record, ordinal) => ({
    name: record.name,
    ordinal,
    digest: digest(record),
    record: structuredClone(record),
  }));
  return {
    order,
    capabilityBindingDigest,
    taskRef: { id: `AUT-${String(order + 1).padStart(6, "0")}`, version: 1, digest: "a".repeat(64) },
    scriptVersionRef: { id: `SCRIPT-${String(order + 1).padStart(6, "0")}`, version: 1, digest: "b".repeat(64) },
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
    recordRefs: snapshots.map(({ name, ordinal, digest: recordDigest }) => ({ name, ordinal, digest: recordDigest })),
    recordSnapshots: snapshots,
    specSnapshot: {
      path: "tests/generated/intranet-runner-pass.spec.ts",
      content: specContent,
      digest: digest(specContent),
    },
  };
}

function resolvedTarget(input) {
  return {
    baseURL: "http://127.0.0.1:1",
    environment: {},
    capabilityBindingDigest: input.capabilityBindingDigest,
  };
}

async function fixtureRun({ runner, selections, id = "RUN-000001" }) {
  const runtimeIdentity = await runner.identity();
  const policyVersion = "intranet-run-eligibility.v1";
  const eligibility = { eligible: true, blockers: [] };
  const payload = {
    id,
    projectId: "project-alpha",
    actorId: "local-operator",
    idempotencyKey: `idempotency-${id}`,
    policyVersion,
    previewDigest: digest({
      projectId: "project-alpha",
      policyVersion,
      selections,
      blockers: eligibility.blockers,
    }),
    selections: structuredClone(selections),
    runtimeIdentity: structuredClone(runtimeIdentity),
    runtimeIdentityDigest: digest(runtimeIdentity),
    eligibility,
    createdAt: "2026-07-30T13:00:00.000Z",
  };
  return { ...payload, digest: digest(payload) };
}

test("runner identity freezes the exact runner, Node, and Playwright installation", async () => {
  const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-identity-"));
  try {
    const runner = createIntranetPlaywrightRunner({ productRoot, instanceRoot });
    assert.deepEqual(Object.keys(runner), ["identity", "execute", "readArtifact"]);
    assert.equal(Object.isFrozen(runner), true);
    const first = await runner.identity();
    const second = await runner.identity();

    assert.strictEqual(first, second);
    assert.equal(first.schemaVersion, "intranet-playwright-runner-identity.v1");
    assert.deepEqual(first.runner.name, "intranet-managed-playwright");
    assert.equal(first.node.version, process.version);
    const playwrightPackage = JSON.parse(await fs.readFile(
      path.join(productRoot, "node_modules", "@playwright", "test", "package.json"),
      "utf8",
    ));
    assert.equal(first.playwright.version, playwrightPackage.version);
    for (const value of [
      first.runner.sha256,
      first.runner.managedProcessSha256,
      first.node.sha256,
      first.playwright.cliSha256,
      first.playwright.packageSha256,
      first.playwright.installationSha256,
      first.digest,
    ]) assert.match(value, sha256Pattern);
    assert.equal(Object.isFrozen(first), true);
    assert.equal(Object.isFrozen(first.runner), true);
    assert.equal(Object.isFrozen(first.node), true);
    assert.equal(Object.isFrozen(first.playwright), true);
    assert.deepEqual(Object.keys(first.windowsJobRunner), [
      "carrierSha256", "executableSha256", "manifestSha256",
    ]);
    assert.equal(first.windowsJobRunner.carrierSha256, "8c530d4c321d14306c25e2906bea7eae119253c909bc286f5e619e535187458b");
    assert.equal(first.windowsJobRunner.executableSha256, "06a6352541469845a024e4d338f3a8b24ac5e14d16864466dbe2230fbde5c335");
    assert.equal(first.windowsJobRunner.manifestSha256, "3052e61e5f9c02def5d1f76319b4cae33124f0dd1c4e0f34ce6a8b5957e16895");
    assert.equal(Object.isFrozen(first.windowsJobRunner), true);
    assert.equal(JSON.stringify(first).includes(productRoot), false);
  } finally {
    await fs.rm(instanceRoot, { recursive: true, force: true });
  }
});

test("each execution uses and cleans one private owned Windows Job Runner closure", { timeout: 30_000 }, async () => {
  const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-job-runner-"));
  const jobRunnerRoot = path.join(instanceRoot, ".intranet-runtime", "playwright-job-runners");
  let targetCalls = 0;
  try {
    const runner = createIntranetPlaywrightRunner({
      productRoot,
      instanceRoot,
      async resolveTarget(input) {
        targetCalls += 1;
        if (targetCalls === 2) {
          const ownedNames = await fs.readdir(jobRunnerRoot);
          assert.equal(ownedNames.length, 1);
          assert.match(ownedNames[0], /^runner-[a-f0-9]{48}$/);
          const ownedRoot = path.join(jobRunnerRoot, ownedNames[0]);
          assert.deepEqual((await fs.readdir(ownedRoot)).sort(), [".owner.json", "supervisor"]);
          assert.deepEqual((await fs.readdir(path.join(ownedRoot, "supervisor"))).sort(), [
            "intranet-windows-job-runner.exe",
            "intranet-windows-job-runner.manifest.json",
          ]);
          const owner = JSON.parse(await fs.readFile(path.join(ownedRoot, ".owner.json"), "utf8"));
          assert.deepEqual(Object.keys(owner).sort(), [
            "createdAt", "directoryName", "executableSha256", "manifestSha256", "ownerToken", "pid", "schemaVersion",
          ]);
          assert.equal(owner.schemaVersion, "intranet-playwright-job-runner-owner.v1");
          assert.equal(owner.directoryName, ownedNames[0]);
          assert.equal(owner.pid, process.pid);
          assert.match(owner.ownerToken, sha256Pattern);
        }
        return resolvedTarget(input);
      },
    });
    const specContent = [
      'import { test, expect } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      'for (const rec of loadTestRecords("DATA-000001")) test(rec.name, async () => expect(rec.data.value).toBe("ok"));',
      '',
    ].join("\n");
    const selections = [fixtureSelection({
      specContent,
      records: [{ name: "one", enabled: true, data: { value: "ok" } }],
    })];
    const runIntent = await fixtureRun({ runner, selections, id: "RUN-JOB-RUNNER" });

    const result = await runner.execute({ runIntent, selections });

    assert.equal(result.status, "passed");
    assert.equal(targetCalls, 2);
    assert.deepEqual(await fs.readdir(jobRunnerRoot), []);
  } finally {
    await fs.rm(instanceRoot, { recursive: true, force: true });
  }
});

test("the bounded orphan reaper removes only expired dead exact closures", { timeout: 30_000 }, async () => {
  const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-job-reaper-"));
  const outsideRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-job-linked-"));
  const jobRunnerRoot = path.join(instanceRoot, ".intranet-runtime", "playwright-job-runners");
  const expiredDead = `runner-${"a".repeat(48)}`;
  const freshDead = `runner-${"b".repeat(48)}`;
  const expiredLive = `runner-${"c".repeat(48)}`;
  const unowned = `runner-${"d".repeat(48)}`;
  const extra = `runner-${"e".repeat(48)}`;
  const linked = `runner-${"f".repeat(48)}`;
  const hardlinked = `runner-${"1".repeat(48)}`;
  try {
    await fs.mkdir(jobRunnerRoot, { recursive: true });
    await materializeOrphanJobRunner(jobRunnerRoot, expiredDead, {
      createdAt: "2000-01-01T00:00:00.000Z",
      pid: 2_147_483_647,
    });
    await materializeOrphanJobRunner(jobRunnerRoot, freshDead, {
      createdAt: new Date().toISOString(),
      pid: 2_147_483_647,
    });
    await materializeOrphanJobRunner(jobRunnerRoot, expiredLive, {
      createdAt: "2000-01-01T00:00:00.000Z",
      pid: process.pid,
    });
    await fs.mkdir(path.join(jobRunnerRoot, unowned));
    await materializeOrphanJobRunner(jobRunnerRoot, extra, {
      createdAt: "2000-01-01T00:00:00.000Z",
      pid: 2_147_483_647,
    });
    await fs.writeFile(path.join(jobRunnerRoot, extra, "sidecar"), "preserve\n", "utf8");
    await fs.writeFile(path.join(outsideRoot, "sentinel"), "preserve\n", "utf8");
    await fs.symlink(outsideRoot, path.join(jobRunnerRoot, linked), process.platform === "win32" ? "junction" : "dir");
    await materializeOrphanJobRunner(jobRunnerRoot, hardlinked, {
      createdAt: "2000-01-01T00:00:00.000Z",
      pid: 2_147_483_647,
    });
    const hardlinkedManifest = path.join(
      jobRunnerRoot, hardlinked, "supervisor", "intranet-windows-job-runner.manifest.json",
    );
    await fs.link(hardlinkedManifest, path.join(outsideRoot, "hardlinked-manifest"));

    const runner = createIntranetPlaywrightRunner({ productRoot, instanceRoot, resolveTarget: resolvedTarget });
    const specContent = [
      'import { test } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      'for (const rec of loadTestRecords("DATA-000001")) test(rec.name, async () => {});',
      '',
    ].join("\n");
    const selections = [fixtureSelection({
      specContent,
      records: [{ name: "one", enabled: true, data: { value: "ok" } }],
    })];
    const runIntent = await fixtureRun({ runner, selections, id: "RUN-JOB-REAPER" });

    await runner.execute({ runIntent, selections });

    assert.deepEqual(
      (await fs.readdir(jobRunnerRoot)).sort(),
      [extra, freshDead, expiredLive, unowned, linked, hardlinked].sort(),
    );
    assert.equal(await fs.readFile(path.join(jobRunnerRoot, extra, "sidecar"), "utf8"), "preserve\n");
    assert.equal(await fs.readFile(path.join(outsideRoot, "sentinel"), "utf8"), "preserve\n");
  } finally {
    await fs.rm(instanceRoot, { recursive: true, force: true });
    await fs.rm(outsideRoot, { recursive: true, force: true });
  }
});

test("one execution reaps at most thirty-two expired owned Job Runner closures", { timeout: 30_000 }, async () => {
  const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-job-reaper-bound-"));
  const jobRunnerRoot = path.join(instanceRoot, ".intranet-runtime", "playwright-job-runners");
  try {
    await fs.mkdir(jobRunnerRoot, { recursive: true });
    for (let index = 0; index < 33; index += 1) {
      await materializeOrphanJobRunner(
        jobRunnerRoot,
        `runner-${index.toString(16).padStart(48, "0")}`,
        { createdAt: "2000-01-01T00:00:00.000Z", pid: 2_147_483_647 },
      );
    }
    const runner = createIntranetPlaywrightRunner({ productRoot, instanceRoot, resolveTarget: resolvedTarget });
    const specContent = [
      'import { test } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      'for (const rec of loadTestRecords("DATA-000001")) test(rec.name, async () => {});',
      '',
    ].join("\n");
    const selections = [fixtureSelection({
      specContent,
      records: [{ name: "one", enabled: true, data: { value: "ok" } }],
    })];
    const runIntent = await fixtureRun({ runner, selections, id: "RUN-JOB-REAPER-BOUND" });

    await runner.execute({ runIntent, selections });

    assert.equal((await fs.readdir(jobRunnerRoot)).length, 1);
  } finally {
    await fs.rm(instanceRoot, { recursive: true, force: true });
  }
});

test("owned Job Runner cleanup fails closed when its directory gains an unowned sidecar", { timeout: 30_000 }, async () => {
  const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-job-cleanup-drift-"));
  const jobRunnerRoot = path.join(instanceRoot, ".intranet-runtime", "playwright-job-runners");
  let targetCalls = 0;
  try {
    const runner = createIntranetPlaywrightRunner({
      productRoot,
      instanceRoot,
      async resolveTarget(input) {
        targetCalls += 1;
        if (targetCalls === 2) {
          const ownedNames = await fs.readdir(jobRunnerRoot);
          assert.equal(ownedNames.length, 1);
          await fs.writeFile(path.join(jobRunnerRoot, ownedNames[0], "unowned-sidecar"), "preserve\n", "utf8");
        }
        return resolvedTarget(input);
      },
    });
    const specContent = [
      'import { test } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      'for (const rec of loadTestRecords("DATA-000001")) test(rec.name, async () => {});',
      '',
    ].join("\n");
    const selections = [fixtureSelection({
      specContent,
      records: [{ name: "one", enabled: true, data: { value: "ok" } }],
    })];
    const runIntent = await fixtureRun({ runner, selections, id: "RUN-JOB-CLEANUP-DRIFT" });

    await assert.rejects(
      runner.execute({ runIntent, selections }),
      ({ code }) => code === "INTRANET_PLAYWRIGHT_JOB_RUNNER_CLEANUP_FAILED",
    );
    const preservedNames = await fs.readdir(jobRunnerRoot);
    assert.equal(preservedNames.length, 1);
    assert.equal(
      await fs.readFile(path.join(jobRunnerRoot, preservedNames[0], "unowned-sidecar"), "utf8"),
      "preserve\n",
    );
  } finally {
    await fs.rm(instanceRoot, { recursive: true, force: true });
  }
});

test("tampered snapshots and caller-owned execution files are rejected before target resolution or staging", async () => {
  const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-reject-"));
  let targetCalls = 0;
  try {
    const runner = createIntranetPlaywrightRunner({
      productRoot,
      instanceRoot,
      resolveTarget: async (input) => {
        targetCalls += 1;
        return resolvedTarget(input);
      },
    });
    const validSpec = [
      'import { test } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      'for (const rec of loadTestRecords("DATA-000001")) test(rec.name, async () => {});',
      '',
    ].join("\n");
    const cases = [
      {
        code: "INTRANET_PLAYWRIGHT_SELECTION_SHAPE_INVALID",
        mutate(selection) { delete selection.capabilityBindingDigest; },
      },
      {
        code: "INTRANET_PLAYWRIGHT_CAPABILITY_BINDING_INVALID",
        mutate(selection) { selection.capabilityBindingDigest = "not-a-sha256"; },
      },
      {
        code: "INTRANET_PLAYWRIGHT_FILE_OVERRIDE_FORBIDDEN",
        mutate(selection) { selection.executionFiles = { config: "caller controlled" }; },
      },
      {
        code: "INTRANET_PLAYWRIGHT_FILE_OVERRIDE_FORBIDDEN",
        mutate(selection) { selection.loaderSnapshot = { content: "caller controlled" }; },
      },
      {
        code: "INTRANET_PLAYWRIGHT_RELATIVE_PATH_INVALID",
        mutate(selection) { selection.specSnapshot.path = "tests/generated/../escape.spec.ts"; },
      },
      {
        code: "INTRANET_PLAYWRIGHT_SPEC_PATH_INVALID",
        mutate(selection) { selection.specSnapshot.path = "tests/generated/nested/escape.spec.ts"; },
      },
      {
        code: "INTRANET_PLAYWRIGHT_SPEC_SNAPSHOT_INVALID",
        mutate(selection) { selection.specSnapshot.content += "// drift\n"; },
      },
      {
        code: "INTRANET_PLAYWRIGHT_RECORD_SNAPSHOT_INVALID",
        mutate(selection) { selection.recordSnapshots[0].record.data.value = "drift"; },
      },
      {
        code: "INTRANET_PLAYWRIGHT_PROFILE_INVALID",
        mutate(selection) { selection.profileSnapshot.reviewStatus = "draft"; },
      },
    ];
    for (const [index, fixture] of cases.entries()) {
      const selection = fixtureSelection({
        specContent: validSpec,
        records: [{ name: "one", enabled: true, data: { value: "ok" } }],
      });
      fixture.mutate(selection);
      const selections = [selection];
      const runIntent = await fixtureRun({ runner, selections, id: `RUN-REJECT-${index + 1}` });
      await assert.rejects(
        runner.execute({ runIntent, selections }),
        ({ code }) => code === fixture.code,
      );
    }
    const validSelection = fixtureSelection({
      specContent: validSpec,
      records: [{ name: "one", enabled: true, data: { value: "ok" } }],
    });
    const validSelections = [validSelection];
    const validRunIntent = await fixtureRun({ runner, selections: validSelections, id: "RUN-REJECT-TOP" });
    await assert.rejects(
      runner.execute({
        runIntent: validRunIntent,
        selections: validSelections,
        configSnapshot: { content: "caller controlled" },
      }),
      ({ code, key }) => code === "INTRANET_PLAYWRIGHT_FILE_OVERRIDE_FORBIDDEN" && key === "configSnapshot",
    );
    const driftedPreviewPayload = {
      ...structuredClone(validRunIntent),
      previewDigest: "f".repeat(64),
    };
    delete driftedPreviewPayload.digest;
    const driftedPreviewIntent = { ...driftedPreviewPayload, digest: digest(driftedPreviewPayload) };
    await assert.rejects(
      runner.execute({ runIntent: driftedPreviewIntent, selections: validSelections }),
      ({ code }) => code === "INTRANET_PLAYWRIGHT_PREVIEW_DRIFT",
    );
    assert.equal(targetCalls, 0);
    await assert.rejects(
      fs.access(path.join(instanceRoot, ".intranet-runtime")),
      ({ code }) => code === "ENOENT",
    );
  } finally {
    await fs.rm(instanceRoot, { recursive: true, force: true });
  }
});

test("target resolution must return the exact frozen capability binding before stage materialization", async () => {
  const specContent = [
    'import { test } from "@playwright/test";',
    'import { loadTestRecords } from "../../src/data/testData";',
    'for (const rec of loadTestRecords("DATA-000001")) test(rec.name, async () => {});',
    '',
  ].join("\n");
  const cases = [
    {
      name: "missing",
      resolve: () => ({ baseURL: "http://127.0.0.1:1", environment: {} }),
    },
    {
      name: "mismatch",
      resolve: () => ({
        baseURL: "http://127.0.0.1:1",
        environment: {},
        capabilityBindingDigest: "f".repeat(64),
      }),
    },
  ];

  for (const [index, fixture] of cases.entries()) {
    const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), `intranet-runner-capability-${fixture.name}-`));
    let resolverInput;
    try {
      const runner = createIntranetPlaywrightRunner({
        productRoot,
        instanceRoot,
        resolveTarget: async (input) => {
          resolverInput = structuredClone(input);
          return fixture.resolve();
        },
      });
      const selections = [fixtureSelection({
        specContent,
        records: [{ name: "one", enabled: true, data: { value: "ok" } }],
      })];
      const runId = `RUN-CAPABILITY-${index + 1}`;
      const runIntent = await fixtureRun({ runner, selections, id: runId });

      await assert.rejects(
        runner.execute({ runIntent, selections }),
        ({ code }) => code === "INTRANET_PLAYWRIGHT_CAPABILITY_BINDING_DRIFT",
      );
      assert.equal(resolverInput.capabilityBindingDigest, capabilityBindingDigest);
      await assert.rejects(
        fs.access(path.join(
          instanceRoot,
          ".intranet-runtime",
          "playwright-runs",
          "project-alpha",
          runId,
          "stage",
          "selection-001",
          "playwright.config.mjs",
        )),
        ({ code }) => code === "ENOENT",
      );
    } finally {
      await fs.rm(instanceRoot, { recursive: true, force: true });
    }
  }
});

test("post-process target resolution rejects capability or reviewed-target drift before any pass is committed", { timeout: 60_000 }, async (t) => {
  const specContent = [
    'import { test, expect } from "@playwright/test";',
    'import { loadTestRecords } from "../../src/data/testData";',
    'for (const rec of loadTestRecords("DATA-000001")) test(rec.name, async () => {',
    '  expect(rec.data.value).toBe("ok");',
    '});',
    '',
  ].join("\n");
  const cases = [
    {
      name: "capability binding digest",
      mutate(input) {
        return { ...resolvedTarget(input), capabilityBindingDigest: "f".repeat(64) };
      },
    },
    {
      name: "normalized reviewed target",
      mutate(input) {
        return { ...resolvedTarget(input), baseURL: "http://127.0.0.1:2" };
      },
    },
    {
      name: "reviewed CA environment",
      mutate(input) {
        return {
          ...resolvedTarget(input),
          environment: { NODE_EXTRA_CA_CERTS: "C:\\reviewed-ca\\changed.pem" },
        };
      },
    },
  ];

  for (const [index, fixture] of cases.entries()) {
    await t.test(fixture.name, { timeout: 30_000 }, async () => {
      const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), `intranet-runner-post-target-${index + 1}-`));
      const runId = `RUN-POST-TARGET-${index + 1}`;
      let targetCalls = 0;
      try {
        const runner = createIntranetPlaywrightRunner({
          productRoot,
          instanceRoot,
          resolveTarget: async (input) => {
            targetCalls += 1;
            return targetCalls === 1 ? resolvedTarget(input) : fixture.mutate(input);
          },
        });
        const selections = [fixtureSelection({
          specContent,
          records: [{ name: "one", enabled: true, data: { value: "ok" } }],
        })];
        const runIntent = await fixtureRun({ runner, selections, id: runId });

        await assert.rejects(
          runner.execute({ runIntent, selections }),
          ({ code }) => code === "INTRANET_PLAYWRIGHT_CAPABILITY_BINDING_DRIFT",
        );
        assert.equal(targetCalls, 2);
        const runRoot = path.join(
          instanceRoot,
          ".intranet-runtime",
          "playwright-runs",
          "project-alpha",
          runId,
        );
        assert.deepEqual(await fs.readdir(path.join(runRoot, "artifacts")), []);
        await assert.rejects(
          fs.access(path.join(runRoot, "artifact-index.json")),
          ({ code }) => code === "ENOENT",
        );
      } finally {
        await fs.rm(instanceRoot, { recursive: true, force: true });
      }
    });
  }
});

test("post-process stage manifest rehashes every runner-owned input and rejects extra input paths", { timeout: 120_000 }, async (t) => {
  const specContent = [
    'import { test, expect } from "@playwright/test";',
    'import { loadTestRecords } from "../../src/data/testData";',
    'for (const rec of loadTestRecords("DATA-000001")) test(rec.name, async () => {',
    '  expect(rec.data.value).toBe("ok");',
    '});',
    '',
  ].join("\n");
  const cases = [
    { name: "generated spec", relativePath: "tests/generated/intranet-runner-pass.spec.ts" },
    { name: "fixed config", relativePath: "playwright.config.mjs" },
    { name: "fixed loader", relativePath: "src/data/testData.ts" },
    { name: "frozen data", relativePath: "test-data/DATA-000001.json" },
    {
      name: "unexpected executable input",
      relativePath: "tests/generated/same-user-swap.spec.ts",
      expectedCode: "INTRANET_PLAYWRIGHT_STAGE_MANIFEST_INVALID",
    },
  ];

  for (const [index, fixture] of cases.entries()) {
    await t.test(fixture.name, { timeout: 30_000 }, async () => {
      const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), `intranet-runner-stage-swap-${index + 1}-`));
      const runId = `RUN-STAGE-SWAP-${index + 1}`;
      const stagedPath = path.join(
        instanceRoot,
        ".intranet-runtime",
        "playwright-runs",
        "project-alpha",
        runId,
        "stage",
        "selection-001",
        ...fixture.relativePath.split("/"),
      );
      let targetCalls = 0;
      try {
        const runner = createIntranetPlaywrightRunner({
          productRoot,
          instanceRoot,
          resolveTarget: async (input) => {
            targetCalls += 1;
            if (targetCalls === 2) {
              await fs.writeFile(stagedPath, "same-user post-process stage swap\n", "utf8");
            }
            return resolvedTarget(input);
          },
        });
        const selections = [fixtureSelection({
          specContent,
          records: [{ name: "one", enabled: true, data: { value: "ok" } }],
        })];
        const runIntent = await fixtureRun({ runner, selections, id: runId });

        await assert.rejects(
          runner.execute({ runIntent, selections }),
          ({ code }) => code === (fixture.expectedCode || "INTRANET_PLAYWRIGHT_STAGE_INPUT_DRIFT"),
        );
        assert.equal(targetCalls, 2);
        const runRoot = path.join(
          instanceRoot,
          ".intranet-runtime",
          "playwright-runs",
          "project-alpha",
          runId,
        );
        assert.deepEqual(await fs.readdir(path.join(runRoot, "artifacts")), []);
        await assert.rejects(
          fs.access(path.join(runRoot, "artifact-index.json")),
          ({ code }) => code === "ENOENT",
        );
      } finally {
        await fs.rm(instanceRoot, { recursive: true, force: true });
      }
    });
  }
});

test("approved frozen input runs through the fixed one-worker Playwright CLI and seals its native result", { timeout: 30_000 }, async () => {
  const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-pass-"));
  const targetCalls = [];
  const artifactCreatedAt = "2026-07-30T12:34:56.000Z";
  try {
    const runner = createIntranetPlaywrightRunner({
      productRoot,
      instanceRoot,
      env: {
        ...process.env,
        HTTP_PROXY: "http://model-user:model-password@model-proxy.fixture.internal:9100",
        https_proxy: "http://model-user:model-password@model-proxy.fixture.internal:9101",
        No_Proxy: "localhost,127.0.0.1",
        all_proxy: "socks5://model-user:model-password@model-proxy.fixture.internal:9102",
      },
      now: () => artifactCreatedAt,
      async resolveTarget(input) {
        targetCalls.push(structuredClone({
          projectId: input.projectId,
          runId: input.runId,
          targetRef: input.targetRef,
        }));
        return resolvedTarget(input);
      },
    });
    const specContent = [
      'import { test, expect } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      'const records = loadTestRecords("DATA-000001");',
      'for (const rec of records) test(`[${rec.name}] passes`, async () => {',
      '  expect(rec.data.value).toBe("ok");',
      '  const modelProxyKeys = new Set(["HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY"]);',
      '  expect(Object.keys(process.env).filter((key) => modelProxyKeys.has(key.toUpperCase()))).toEqual([]);',
      '  await test.info().attach("neutral-evidence", { body: Buffer.from("neutral evidence"), contentType: "text/plain" });',
      '  await test.info().attach("frozen-dataset", { path: "test-data/DATA-000001.json", contentType: "application/json" });',
      '});',
      '',
    ].join("\n");
    const selections = [fixtureSelection({
      specContent,
      records: [{ name: "one", enabled: true, data: { value: "ok" } }],
    })];
    const runIntent = await fixtureRun({ runner, selections });

    const result = await runner.execute({ runIntent, selections });

    assert.equal(result.schemaVersion, "intranet-playwright-runner-result.v2");
    assert.equal(result.status, "passed");
    assert.deepEqual(result.summary, {
      total: 1,
      passed: 1,
      failed: 0,
      timedOut: 0,
      interrupted: 0,
      skipped: 0,
      blocked: 0,
      quarantined: 0,
    });
    assert.equal(result.executions.length, 1);
    assert.equal(result.executions[0].expectedStatus, "passed");
    assert.equal(result.executions[0].actualStatus, "passed");
    assert.equal(result.executions[0].nativeOutcome, "expected");
    assert.equal(result.executions[0].outcome, "passed");
    assert.equal(result.executions[0].attempts.length, 1);
    assert.equal(result.executions[0].attempts[0].retry, 0);
    assert.equal(result.executions[0].attempts[0].status, "passed");
    assert.equal(result.executions[0].attempts[0].attachments.length, 2);
    const expectedTargetCall = {
      projectId: "project-alpha",
      runId: "RUN-000001",
      targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
    };
    assert.deepEqual(targetCalls, [expectedTargetCall, expectedTargetCall]);
    assert.equal(result.process.invocations.length, 1);
    assert.equal(result.process.runtimeIdentityDigest, runIntent.runtimeIdentityDigest);
    assert.equal(result.process.runnerIdentityDigest, runIntent.runtimeIdentity.digest);
    assert.equal(result.process.invocations[0].workers, 1);
    assert.equal(result.process.invocations[0].shell, false);
    assert.equal(result.process.invocations[0].exitCode, 0);
    assert.ok(result.artifacts.some(({ kind, relativePath }) => kind === "playwright-json" && relativePath.endsWith("playwright-results.json")));
    assert.ok(result.artifacts.some(({ kind, relativePath }) => kind === "html-report" && relativePath.endsWith("index.html")));
    assert.equal(result.artifacts.filter(({ kind }) => kind === "test-attachment").length, 2);
    const attachmentReference = result.executions[0].attempts[0].attachments
      .find(({ name }) => name === "neutral-evidence");
    assert.ok(attachmentReference);
    const attachmentArtifact = result.artifacts.find(({ id }) => id === attachmentReference.artifactId);
    assert.ok(attachmentArtifact);
    assert.equal(attachmentArtifact.executionId, result.executions[0].id);
    assert.equal(attachmentArtifact.attempt, 0);
    assert.equal(result.executions[0].attempts[0].attachments[0].artifactId, attachmentArtifact.id);

    for (const artifact of result.artifacts) {
      assert.match(artifact.id, /^ART-[a-f0-9]{24}$/);
      assert.match(artifact.digest, sha256Pattern);
      assert.equal(artifact.runId, "RUN-000001");
      assert.equal(artifact.selectionOrder, 0);
      assert.equal(path.isAbsolute(artifact.relativePath), false);
      assert.equal(artifact.relativePath.includes(".."), false);
      const rawEvidence = rawRetentionKinds.has(artifact.kind);
      assert.deepEqual(artifact.retention, {
        policyId: "NFR-014",
        policyVersion: 1,
        class: rawEvidence ? "raw-run-evidence" : "structured-run-result",
        createdAt: artifactCreatedAt,
        eligibleAt: rawEvidence
          ? "2026-08-29T12:34:56.000Z"
          : "2027-01-26T12:34:56.000Z",
      });
    }
    const jsonArtifact = result.artifacts.find(({ kind }) => kind === "playwright-json");
    const read = await runner.readArtifact({
      projectId: "project-alpha",
      runId: "RUN-000001",
      artifact: jsonArtifact,
    });
    assert.equal(read.contentType, "application/json");
    assert.equal(read.digest, jsonArtifact.digest);
    assert.equal(read.bytes.length, jsonArtifact.bytes);
    assert.equal(JSON.parse(read.bytes.toString("utf8")).stats.expected, 1);

    const selectionStage = path.join(
      instanceRoot,
      ".intranet-runtime",
      "playwright-runs",
      "project-alpha",
      "RUN-000001",
      "stage",
      "selection-001",
    );
    assert.equal(
      await fs.readFile(path.join(selectionStage, ...selections[0].specSnapshot.path.split("/")), "utf8"),
      specContent,
    );
    assert.deepEqual(
      JSON.parse(await fs.readFile(path.join(selectionStage, "test-data", "DATA-000001.json"), "utf8")),
      { records: selections[0].recordSnapshots.map(({ record }) => record) },
    );

    await assert.rejects(
      runner.readArtifact({
        projectId: "project-alpha",
        runId: "RUN-000001",
        artifact: { ...jsonArtifact, digest: "f".repeat(64) },
      }),
      ({ code }) => code === "INTRANET_PLAYWRIGHT_ARTIFACT_NOT_FOUND",
    );
    await assert.rejects(
      runner.readArtifact({
        projectId: "project-alpha",
        runId: "RUN-000001",
        artifact: {
          ...jsonArtifact,
          retention: { ...jsonArtifact.retention, eligibleAt: "2027-01-27T12:34:56.000Z" },
        },
      }),
      ({ code }) => code === "INTRANET_PLAYWRIGHT_ARTIFACT_NOT_FOUND",
    );
    const attachmentPath = path.join(
      instanceRoot,
      ".intranet-runtime",
      "playwright-runs",
      "project-alpha",
      "RUN-000001",
      ...attachmentArtifact.relativePath.split("/"),
    );
    await fs.rm(attachmentPath);
    await assert.rejects(
      runner.readArtifact({ projectId: "project-alpha", runId: "RUN-000001", artifact: attachmentArtifact }),
      ({ code }) => code === "INTRANET_PLAYWRIGHT_ARTIFACT_NOT_FOUND",
    );
    const jsonArtifactPath = path.join(
      instanceRoot,
      ".intranet-runtime",
      "playwright-runs",
      "project-alpha",
      "RUN-000001",
      ...jsonArtifact.relativePath.split("/"),
    );
    await fs.appendFile(jsonArtifactPath, "\n");
    await assert.rejects(
      runner.readArtifact({ projectId: "project-alpha", runId: "RUN-000001", artifact: jsonArtifact }),
      ({ code }) => code === "INTRANET_PLAYWRIGHT_ARTIFACT_TAMPERED",
    );
    const indexPath = path.join(
      instanceRoot,
      ".intranet-runtime",
      "playwright-runs",
      "project-alpha",
      "RUN-000001",
      "artifact-index.json",
    );
    const index = JSON.parse(await fs.readFile(indexPath, "utf8"));
    assert.equal(index.schemaVersion, "intranet-playwright-artifact-index.v2");
    index.artifacts[0].retention.createdAt = "2026-07-31T12:34:56.000Z";
    index.artifacts[0].retention.eligibleAt = rawRetentionKinds.has(index.artifacts[0].kind)
      ? "2026-08-30T12:34:56.000Z"
      : "2027-01-27T12:34:56.000Z";
    const { digest: _oldIndexDigest, ...indexPayload } = index;
    index.digest = digest(indexPayload);
    await fs.writeFile(indexPath, `${JSON.stringify(index, null, 2)}\n`, "utf8");
    await assert.rejects(
      runner.readArtifact({ projectId: "project-alpha", runId: "RUN-000001", artifact: jsonArtifact }),
      ({ code }) => code === "INTRANET_PLAYWRIGHT_ARTIFACT_INDEX_INVALID",
    );
  } finally {
    await fs.rm(instanceRoot, { recursive: true, force: true });
  }
});

test("readArtifact fails closed when sealed Run or artifact roots are redirected outside instanceRoot", { timeout: 30_000 }, async () => {
  const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-root-escape-"));
  const outsideRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-outside-"));
  try {
    const runner = createIntranetPlaywrightRunner({
      productRoot,
      instanceRoot,
      resolveTarget: resolvedTarget,
    });
    const specContent = [
      'import { test, expect } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      'const records = loadTestRecords("DATA-000001");',
      'for (const rec of records) test(`[${rec.name}] seals`, async () => {',
      '  expect(rec.data.value).toBe("ok");',
      '});',
      '',
    ].join("\n");
    const selections = [fixtureSelection({
      specContent,
      records: [{ name: "one", enabled: true, data: { value: "ok" } }],
    })];
    const runIntent = await fixtureRun({ runner, selections, id: "RUN-ROOT-ESCAPE" });
    const result = await runner.execute({ runIntent, selections });
    const artifact = result.artifacts.find(({ kind }) => kind === "playwright-json");
    assert.ok(artifact);

    const runRoot = path.join(
      instanceRoot,
      ".intranet-runtime",
      "playwright-runs",
      "project-alpha",
      "RUN-ROOT-ESCAPE",
    );
    const escapedRunRoot = path.join(outsideRoot, "escaped-run");
    const linkType = process.platform === "win32" ? "junction" : "dir";
    await fs.rename(runRoot, escapedRunRoot);
    await fs.symlink(escapedRunRoot, runRoot, linkType);
    try {
      await assert.rejects(
        runner.readArtifact({ projectId: "project-alpha", runId: "RUN-ROOT-ESCAPE", artifact }),
        ({ code }) => code === "INTRANET_PLAYWRIGHT_ARTIFACT_PATH_UNSAFE",
      );
    } finally {
      await fs.unlink(runRoot);
      await fs.rename(escapedRunRoot, runRoot);
    }

    const artifactRoot = path.join(runRoot, "artifacts");
    const escapedArtifactRoot = path.join(outsideRoot, "escaped-artifacts");
    await fs.rename(artifactRoot, escapedArtifactRoot);
    await fs.symlink(escapedArtifactRoot, artifactRoot, linkType);
    try {
      await assert.rejects(
        runner.readArtifact({ projectId: "project-alpha", runId: "RUN-ROOT-ESCAPE", artifact }),
        ({ code }) => code === "INTRANET_PLAYWRIGHT_ARTIFACT_PATH_UNSAFE",
      );
    } finally {
      await fs.unlink(artifactRoot);
      await fs.rename(escapedArtifactRoot, artifactRoot);
    }
  } finally {
    await fs.rm(instanceRoot, { recursive: true, force: true });
    await fs.rm(outsideRoot, { recursive: true, force: true });
  }
});

test("failed page media and every HTML report data resource use raw retention with exact readable bytes", { timeout: 30_000 }, async () => {
  const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-media-"));
  const artifactCreatedAt = "2026-07-30T12:34:56.000Z";
  try {
    const runner = createIntranetPlaywrightRunner({
      productRoot,
      instanceRoot,
      now: () => artifactCreatedAt,
      resolveTarget: resolvedTarget,
    });
    const specContent = [
      'import { test, expect } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      'const records = loadTestRecords("DATA-000001");',
      'for (const rec of records) test(`[${rec.name}] captures native media`, async ({ page }, testInfo) => {',
      '  await page.setViewportSize({ width: 320, height: 240 });',
      '  await page.setContent(`<main><h1>${rec.data.actualHeading}</h1></main>`);',
      '  await testInfo.attach("static-looking.css", { body: Buffer.from(".neutral { color: currentColor; }"), contentType: "text/css" });',
      '  expect(await page.getByRole("heading").textContent()).toBe(rec.data.expectedHeading);',
      '});',
      '',
    ].join("\n");
    const selections = [fixtureSelection({
      specContent,
      records: [{
        name: "media-failure",
        enabled: true,
        data: { actualHeading: "Neutral page", expectedHeading: "Reviewed expectation" },
      }],
    })];
    const runIntent = await fixtureRun({ runner, selections, id: "RUN-MEDIA" });

    const result = await runner.execute({ runIntent, selections });

    assert.equal(result.status, "failed");
    const reportArtifacts = result.artifacts.filter(({ relativePath }) => (
      relativePath.startsWith("artifacts/selection-001/html/")
    ));
    const reportDataArtifacts = reportArtifacts.filter(({ relativePath }) => (
      relativePath.startsWith("artifacts/selection-001/html/data/")
    ));
    assert.ok(reportDataArtifacts.length >= 4);
    for (const artifact of reportDataArtifacts) {
      assert.equal(artifact.kind, "html-report-data");
      assert.deepEqual(artifact.retention, {
        policyId: "NFR-014",
        policyVersion: 1,
        class: "raw-run-evidence",
        createdAt: artifactCreatedAt,
        eligibleAt: "2026-08-29T12:34:56.000Z",
      });
    }
    const structuredReportArtifacts = reportArtifacts.filter(({ relativePath }) => (
      !relativePath.startsWith("artifacts/selection-001/html/data/")
    ));
    assert.ok(structuredReportArtifacts.some(({ kind }) => kind === "html-report"));
    for (const artifact of structuredReportArtifacts) {
      assert.ok(new Set(["html-report", "html-resource"]).has(artifact.kind));
      assert.equal(artifact.retention.class, "structured-run-result");
      assert.equal(artifact.retention.eligibleAt, "2027-01-26T12:34:56.000Z");
    }
    assert.ok(reportDataArtifacts.some(({ relativePath }) => !/\.(?:zip|png|webm)$/i.test(relativePath)));

    const attemptAttachments = result.executions[0].attempts[0].attachments;
    const mediaContracts = [
      { contentType: "application/zip", extension: ".zip", magic: "504b0304" },
      { contentType: "image/png", extension: ".png", magic: "89504e470d0a1a0a" },
      { contentType: "video/webm", extension: ".webm", magic: "1a45dfa3" },
    ];
    const directMediaArtifacts = [];
    for (const contract of mediaContracts) {
      const attachment = attemptAttachments.find(({ contentType }) => contentType === contract.contentType);
      assert.ok(attachment, `missing ${contract.contentType} attachment`);
      const artifact = result.artifacts.find(({ id }) => id === attachment.artifactId);
      assert.ok(artifact);
      directMediaArtifacts.push(artifact);
      assert.equal(artifact.kind, "test-attachment");
      assert.ok(artifact.relativePath.endsWith(contract.extension));
      assert.equal(artifact.retention.class, "raw-run-evidence");
      assert.equal(artifact.retention.eligibleAt, "2026-08-29T12:34:56.000Z");

      const directRead = await runner.readArtifact({
        projectId: "project-alpha",
        runId: "RUN-MEDIA",
        artifact,
      });
      assert.equal(directRead.contentType, contract.contentType);
      assert.equal(directRead.bytes.length, artifact.bytes);
      assert.equal(createHash("sha256").update(directRead.bytes).digest("hex"), artifact.digest);
      assert.equal(
        directRead.bytes.subarray(0, contract.magic.length / 2).toString("hex"),
        contract.magic,
      );

      const reportCopy = reportDataArtifacts.find(({ digest: reportDigest }) => reportDigest === artifact.digest);
      assert.ok(reportCopy, `missing HTML report copy for ${contract.contentType}`);
      const reportRead = await runner.readArtifact({
        projectId: "project-alpha",
        runId: "RUN-MEDIA",
        artifact: reportCopy,
      });
      assert.deepEqual(reportRead.bytes, directRead.bytes);
    }

    const indexPath = path.join(
      instanceRoot,
      ".intranet-runtime",
      "playwright-runs",
      "project-alpha",
      "RUN-MEDIA",
      "artifact-index.json",
    );
    const originalIndex = JSON.parse(await fs.readFile(indexPath, "utf8"));
    for (const originalArtifact of [reportDataArtifacts[0], directMediaArtifacts[0]]) {
      const forgedIndex = structuredClone(originalIndex);
      const forgedArtifact = forgedIndex.artifacts.find(({ id }) => id === originalArtifact.id);
      forgedArtifact.kind = "html-resource";
      forgedArtifact.retention = {
        policyId: "NFR-014",
        policyVersion: 1,
        class: "structured-run-result",
        createdAt: artifactCreatedAt,
        eligibleAt: "2027-01-26T12:34:56.000Z",
      };
      const lineage = {
        runId: forgedArtifact.runId,
        selectionOrder: forgedArtifact.selectionOrder,
        kind: forgedArtifact.kind,
        relativePath: forgedArtifact.relativePath,
        retention: forgedArtifact.retention,
        ...(forgedArtifact.executionId ? { executionId: forgedArtifact.executionId } : {}),
        ...(forgedArtifact.attempt !== undefined ? { attempt: forgedArtifact.attempt } : {}),
      };
      forgedArtifact.id = `ART-${digest(lineage).slice(0, 24)}`;
      const { digest: _oldDigest, ...forgedPayload } = forgedIndex;
      forgedIndex.digest = digest(forgedPayload);
      await fs.writeFile(indexPath, `${JSON.stringify(forgedIndex, null, 2)}\n`, "utf8");
      await assert.rejects(
        runner.readArtifact({ projectId: "project-alpha", runId: "RUN-MEDIA", artifact: originalArtifact }),
        ({ code }) => code === "INTRANET_PLAYWRIGHT_ARTIFACT_INDEX_INVALID",
      );
      await fs.writeFile(indexPath, `${JSON.stringify(originalIndex, null, 2)}\n`, "utf8");
    }
  } finally {
    await fs.rm(instanceRoot, { recursive: true, force: true });
  }
});

test("nonzero Playwright outcomes retain expected, actual, retry, timeout, and skip semantics", { timeout: 30_000 }, async () => {
  const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-outcomes-"));
  try {
    const runner = createIntranetPlaywrightRunner({
      productRoot,
      instanceRoot,
      resolveTarget: resolvedTarget,
    });
    const specContent = [
      'import { test, expect } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      'const records = loadTestRecords("DATA-000001");',
      'test.describe.configure({ retries: 1 });',
      'for (const rec of records) {',
      '  test(`[${rec.name}] outcome`, async ({}, testInfo) => {',
      '    if (rec.data.mode === "pass") expect(true).toBe(true);',
      '    if (rec.data.mode === "fail") expect(1).toBe(2);',
      '    if (rec.data.mode === "skip") test.skip(true, "frozen skip fixture");',
      '    if (rec.data.mode === "expected-failure") {',
      '      test.fail();',
      '      expect(1).toBe(2);',
      '    }',
      '    if (rec.data.mode === "retry") expect(testInfo.retry).toBe(1);',
      '    if (rec.data.mode === "timeout") {',
      '      test.setTimeout(50);',
      '      await new Promise((resolve) => setTimeout(resolve, 200));',
      '    }',
      '  });',
      '}',
      '',
    ].join("\n");
    const modes = ["pass", "fail", "skip", "expected-failure", "retry", "timeout"];
    const selections = [fixtureSelection({
      specContent,
      records: modes.map((mode) => ({ name: mode, enabled: true, data: { mode } })),
    })];
    const runIntent = await fixtureRun({ runner, selections, id: "RUN-OUTCOMES" });

    const result = await runner.execute({ runIntent, selections });

    assert.equal(result.status, "timed-out");
    assert.deepEqual(result.summary, {
      total: 6,
      passed: 3,
      failed: 1,
      timedOut: 1,
      interrupted: 0,
      skipped: 1,
      blocked: 0,
      quarantined: 0,
    });
    const byName = Object.fromEntries(result.executions.map((execution) => [execution.recordRef.name, execution]));
    assert.deepEqual(
      Object.fromEntries(Object.entries(byName).map(([name, execution]) => [name, {
        expectedStatus: execution.expectedStatus,
        actualStatus: execution.actualStatus,
        nativeOutcome: execution.nativeOutcome,
        outcome: execution.outcome,
      }])),
      {
        pass: { expectedStatus: "passed", actualStatus: "passed", nativeOutcome: "expected", outcome: "passed" },
        fail: { expectedStatus: "passed", actualStatus: "failed", nativeOutcome: "unexpected", outcome: "failed" },
        skip: { expectedStatus: "skipped", actualStatus: "skipped", nativeOutcome: "skipped", outcome: "skipped" },
        "expected-failure": { expectedStatus: "failed", actualStatus: "failed", nativeOutcome: "expected", outcome: "passed" },
        retry: { expectedStatus: "passed", actualStatus: "passed", nativeOutcome: "flaky", outcome: "passed" },
        timeout: { expectedStatus: "passed", actualStatus: "timedOut", nativeOutcome: "unexpected", outcome: "timed-out" },
      },
    );
    assert.deepEqual(byName.retry.attempts.map(({ retry, status }) => ({ retry, status })), [
      { retry: 0, status: "failed" },
      { retry: 1, status: "passed" },
    ]);
    assert.deepEqual(byName.timeout.attempts.map(({ retry, status }) => ({ retry, status })), [
      { retry: 0, status: "timedOut" },
      { retry: 1, status: "timedOut" },
    ]);
    assert.equal(byName.fail.attempts.length, 2);
    assert.ok(byName.fail.attempts[0].errors.length > 0);
    assert.ok(byName.fail.attempts[0].durationMs >= 0);
  } finally {
    await fs.rm(instanceRoot, { recursive: true, force: true });
  }
});

test("a Playwright worker crash is retained as a complete native failed execution", { timeout: 30_000 }, async () => {
  const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-crash-"));
  try {
    const runner = createIntranetPlaywrightRunner({
      productRoot,
      instanceRoot,
      resolveTarget: resolvedTarget,
    });
    const specContent = [
      'import { test } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      'const records = loadTestRecords("DATA-000001");',
      'for (const rec of records) test(`[${rec.name}] crashes`, async () => {',
      '  process.exit(23);',
      '});',
      '',
    ].join("\n");
    const selections = [fixtureSelection({
      specContent,
      records: [{ name: "worker-crash", enabled: true, data: { value: "unused" } }],
    })];
    const runIntent = await fixtureRun({ runner, selections, id: "RUN-CRASH" });

    const result = await runner.execute({ runIntent, selections });

    assert.equal(result.status, "failed");
    assert.deepEqual(result.summary, {
      total: 1,
      passed: 0,
      failed: 1,
      timedOut: 0,
      interrupted: 0,
      skipped: 0,
      blocked: 0,
      quarantined: 0,
    });
    assert.equal(result.process.invocations[0].exitCode, 1);
    assert.equal(result.executions[0].actualStatus, "failed");
    assert.equal(result.executions[0].nativeOutcome, "unexpected");
    assert.equal(result.executions[0].attempts[0].status, "failed");
    assert.match(
      JSON.stringify(result.executions[0].attempts[0].errors),
      /worker process exited unexpectedly|process\.exit|exit code/i,
    );
  } finally {
    await fs.rm(instanceRoot, { recursive: true, force: true });
  }
});

test("a managed-process deadline aborts the isolated Playwright tree with a stable infrastructure code", { timeout: 30_000 }, async () => {
  const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-deadline-"));
  try {
    const runner = createIntranetPlaywrightRunner({
      productRoot,
      instanceRoot,
      timeoutMs: 1_000,
      resolveTarget: resolvedTarget,
    });
    const specContent = [
      'import { test } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      'const records = loadTestRecords("DATA-000001");',
      'for (const rec of records) test(`[${rec.name}] slow`, async () => {',
      '  await new Promise((resolve) => setTimeout(resolve, 10_000));',
      '});',
      '',
    ].join("\n");
    const selections = [fixtureSelection({
      specContent,
      records: [{ name: "deadline", enabled: true, data: { value: "unused" } }],
    })];
    const runIntent = await fixtureRun({ runner, selections, id: "RUN-DEADLINE" });

    await assert.rejects(
      runner.execute({ runIntent, selections }),
      (error) => (
        error.code === "INTRANET_PLAYWRIGHT_PROCESS_TIMEOUT"
        && error.selectionOrder === 0
        && error.processCode === "PROCESS_TIMEOUT"
      ),
    );
    assert.deepEqual(
      await fs.readdir(path.join(instanceRoot, ".intranet-runtime", "playwright-job-runners")),
      [],
    );
  } finally {
    await fs.rm(instanceRoot, { recursive: true, force: true });
  }
});

test("an AbortSignal stops the isolated Playwright tree with a stable cancellation code", { timeout: 30_000 }, async () => {
  const instanceRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-runner-abort-"));
  const controller = new AbortController();
  let abortTimer;
  try {
    const runner = createIntranetPlaywrightRunner({
      productRoot,
      instanceRoot,
      timeoutMs: 30_000,
      resolveTarget: resolvedTarget,
    });
    const specContent = [
      'import { test } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      'const records = loadTestRecords("DATA-000001");',
      'for (const rec of records) test(`[${rec.name}] cancellable`, async () => {',
      '  await new Promise((resolve) => setTimeout(resolve, 10_000));',
      '});',
      '',
    ].join("\n");
    const selections = [fixtureSelection({
      specContent,
      records: [{ name: "cancel", enabled: true, data: { value: "unused" } }],
    })];
    const runIntent = await fixtureRun({ runner, selections, id: "RUN-ABORT" });
    abortTimer = setTimeout(() => controller.abort(new Error("fixture cancellation")), 750);

    await assert.rejects(
      runner.execute({ runIntent, selections, signal: controller.signal }),
      (error) => (
        error.code === "INTRANET_PLAYWRIGHT_PROCESS_ABORTED"
        && error.selectionOrder === 0
        && error.processCode === "PROCESS_ABORTED"
      ),
    );
    assert.deepEqual(
      await fs.readdir(path.join(instanceRoot, ".intranet-runtime", "playwright-job-runners")),
      [],
    );
  } finally {
    clearTimeout(abortTimer);
    await fs.rm(instanceRoot, { recursive: true, force: true });
  }
});

async function materializeOrphanJobRunner(jobRunnerRoot, directoryName, { createdAt, pid }) {
  const directory = path.join(jobRunnerRoot, directoryName);
  const supervisor = path.join(directory, "supervisor");
  const manifestPath = path.join(productRoot, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.manifest.json");
  const carrierPath = path.join(productRoot, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.exe.hex");
  const [manifestBytes, carrierBytes] = await Promise.all([fs.readFile(manifestPath), fs.readFile(carrierPath)]);
  const carrierText = carrierBytes.toString("utf8");
  assert.match(carrierText, /^(?:[a-f0-9]{2})+\n$/);
  const owner = {
    createdAt,
    directoryName,
    executableSha256: "06a6352541469845a024e4d338f3a8b24ac5e14d16864466dbe2230fbde5c335",
    manifestSha256: "3052e61e5f9c02def5d1f76319b4cae33124f0dd1c4e0f34ce6a8b5957e16895",
    ownerToken: "9".repeat(64),
    pid,
    schemaVersion: "intranet-playwright-job-runner-owner.v1",
  };
  await fs.mkdir(supervisor, { recursive: true });
  await fs.writeFile(path.join(directory, ".owner.json"), `${canonicalJson(owner)}\n`, "utf8");
  await fs.writeFile(path.join(supervisor, "intranet-windows-job-runner.manifest.json"), manifestBytes);
  await fs.writeFile(
    path.join(supervisor, "intranet-windows-job-runner.exe"),
    Buffer.from(carrierText.slice(0, -1), "hex"),
  );
}
