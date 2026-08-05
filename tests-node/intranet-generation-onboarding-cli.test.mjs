import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  link,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  initializeGenerationOnboarding,
  planGenerationOnboarding,
  sealGenerationOnboarding,
  verifyGenerationOnboarding,
} from "../scripts/lib/intranet-generation-onboarding.mjs";

const releaseRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const releaseDigest = "a".repeat(64);
const bindingMacKey = createHash("sha256")
  .update("fixture deployment binding key with random-looking entropy", "utf8")
  .digest("hex");
const authToken = "AUTH-TOKEN-SENTINEL-9d3ac1f7";
const baseEnv = Object.freeze({
  INTRANET_TARGET_BASE_URL: "http://127.0.0.1:4173",
  INTRANET_MODEL_ENDPOINT_HOST: "model-gateway.fixture.internal",
  INTRANET_BINDING_MAC_KEY: bindingMacKey,
  OPENCODE_AUTH_CONTENT: JSON.stringify({
    "fixture-provider": {
      type: "api",
      apiKey: { value: authToken },
    },
  }),
});

test("generation-plan freezes the complete reviewed operator-contract identity", async (t) => {
  const fixture = await createPlanFixture(t);
  const plan = JSON.parse(await readFile(fixture.planned.planPath, "utf8"));
  const supported = JSON.parse(await readFile(
    path.join(releaseRoot, "config", "intranet-opencode-supported-combinations.json"),
    "utf8",
  )).combinations[0];
  const {
    openCodeVersion: _legacyOpenCodeVersion,
    openCodeVersionPolicy: _legacyOpenCodeVersionPolicy,
    ...publicToolchain
  } = supported;

  assert.equal(fixture.planned.status, "PASS");
  assert.equal(plan.schemaVersion, "intranet-generation-onboarding-plan.v2");
  assert.equal(plan.assuranceClass, "operator-reviewed-contract");
  assert.deepEqual(plan.controlDeclarations, {
    filesystemBoundary: "runtime-stage-contract-reviewed",
    networkBoundary: "deployment-policy-contract-reviewed",
    childEnvironment: "allowlist-contract-reviewed",
    targetSecrets: "out-of-band-contract-reviewed",
  });
  assert.deepEqual(plan.toolchain, publicToolchain);
  assert.equal(plan.reviewDigest, digest(withoutKey(plan, "reviewDigest")));
  assert.equal(JSON.stringify(plan).includes(authToken), false);

  const repeated = await planGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    inputFile: fixture.inputFile,
    outputRoot: fixture.planOutputRoot,
  });
  assert.equal(repeated.status, "NOOP");
  assert.equal(repeated.reviewDigest, plan.reviewDigest);
});

test("generation-seal deterministically authors a local HMAC attestation without leaking values", async (t) => {
  const fixture = await createSealedFixture(t);
  const bundleRoot = path.dirname(fixture.sealed.profilePath);
  const profile = JSON.parse(await readFile(fixture.sealed.profilePath, "utf8"));
  const seal = JSON.parse(await readFile(fixture.sealed.sealManifestPath, "utf8"));
  const attestationPath = path.join(
    bundleRoot,
    ...profile.targetBinding.isolationContractAttestation.path.split("/"),
  );
  const attestation = JSON.parse(await readFile(attestationPath, "utf8"));
  const endpoint = JSON.parse(await readFile(
    path.join(bundleRoot, ...profile.targetBinding.modelEndpointReceipt.path.split("/")),
    "utf8",
  ));

  assert.equal(fixture.sealed.status, "PASS");
  assert.equal(profile.schemaVersion, "intranet-generation-profile.v3");
  assert.equal("executionIsolationReceipt" in profile.targetBinding, false);
  assert.equal(attestation.schemaVersion, "intranet-execution-isolation-contract-attestation.v1");
  assert.equal(attestation.assuranceClass, "operator-reviewed-contract");
  assert.deepEqual(attestation.review, { confirmedReviewDigest: fixture.plan.reviewDigest });
  assert.match(attestation.payloadDigest, /^[a-f0-9]{64}$/u);
  assert.match(attestation.payloadMac, /^[a-f0-9]{64}$/u);
  assert.equal(seal.schemaVersion, "intranet-generation-onboarding-seal.v2");
  assert.match(seal.payloadMac, /^[a-f0-9]{64}$/u);
  assert.deepEqual(Object.keys(seal.receipts).sort(), [
    "isolationContractAttestation", "modelEndpoint", "networkPolicy", "secretIsolation",
  ]);
  assert.equal(endpoint.status, "operator-reviewed-contract");
  assert.equal(endpoint.verificationScope, "local-structure-and-binding-only");

  const serialized = (await readBundleFiles(bundleRoot)).join("\n");
  for (const forbidden of [
    authToken,
    baseEnv.OPENCODE_AUTH_CONTENT,
    baseEnv.INTRANET_TARGET_BASE_URL,
    baseEnv.INTRANET_MODEL_ENDPOINT_HOST,
    bindingMacKey,
  ]) assert.equal(serialized.includes(forbidden), false, forbidden);
  assert.doesNotMatch(serialized, /canary|os-enforced|proofClass/iu);

  const repeated = await sealGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    planFile: fixture.planned.planPath,
    confirmReviewDigest: fixture.plan.reviewDigest,
    outputRoot: fixture.sealOutputRoot,
    env: { ...baseEnv },
  });
  assert.equal(repeated.status, "NOOP");
  assert.equal(repeated.sealDigest, fixture.sealed.sealDigest);
});

test("generation-verify returns only local binding and anti-drift evidence", async (t) => {
  const fixture = await createSealedFixture(t);
  const verified = await verifyGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    profileFile: fixture.sealed.profilePath,
    env: { ...baseEnv },
  });

  assert.deepEqual(verified, {
    status: "PASS",
    command: "generation-verify",
    releaseDigest,
    reviewDigest: fixture.plan.reviewDigest,
    sealDigest: fixture.sealed.sealDigest,
    profileSha256: sha256(await readFile(fixture.sealed.profilePath)),
    attestationPayloadDigest: verified.attestationPayloadDigest,
    verificationMode: "local-schema-digest-hmac-binding-anti-drift",
    osVerificationExecuted: false,
  });
  assert.match(verified.attestationPayloadDigest, /^[a-f0-9]{64}$/u);
  assert.equal(verified.verifiedProfile.schemaVersion, "intranet-generation-profile.v3");
  assert.equal(
    verified.verifiedAttestation.schemaVersion,
    "intranet-execution-isolation-contract-attestation.v1",
  );
  assert.equal(verified.verifiedPlanEvidence.reviewDigest, fixture.plan.reviewDigest);
  assert.deepEqual(Object.keys(verified).sort(), [
    "attestationPayloadDigest", "command", "osVerificationExecuted", "profileSha256",
    "releaseDigest", "reviewDigest", "sealDigest", "status", "verificationMode",
  ].sort());
});

test("runtime-configurable profiles seal and verify without a SUT URL", async (t) => {
  const root = await temporaryFixtureRoot(t);
  const initialized = await initializeGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    outputRoot: path.join(root, "initialized"),
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    projectId: "project-local",
  });
  const env = {
    INTRANET_MODEL_ENDPOINT_HOST: baseEnv.INTRANET_MODEL_ENDPOINT_HOST,
    INTRANET_BINDING_MAC_KEY: baseEnv.INTRANET_BINDING_MAC_KEY,
    OPENCODE_AUTH_CONTENT: baseEnv.OPENCODE_AUTH_CONTENT,
  };

  const sealed = await sealGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    planFile: initialized.planPath,
    confirmReviewDigest: initialized.reviewDigest,
    outputRoot: path.join(root, "sealed"),
    env,
  });
  const verified = await verifyGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    profileFile: sealed.profilePath,
    env,
  });

  assert.equal(verified.status, "PASS");
  assert.equal(verified.verifiedProfile.targetBinding.targetClass, "runtime-configurable");
  assert.equal(verified.verifiedAttestation.capabilityBindings.baseUrlMac, null);
  assert.equal(verified.verifiedProfile.targetBinding.networkReceipt, null);
});

test("Generation onboarding does not freeze an OpenCode version into its public toolchain", async (t) => {
  const root = await temporaryFixtureRoot(t);
  const initialized = await initializeGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    outputRoot: path.join(root, "initialized"),
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    projectId: "project-local",
  });
  const plan = JSON.parse(await readFile(initialized.planPath, "utf8"));

  assert.equal(Object.hasOwn(plan.toolchain, "openCodeVersion"), false);
  assert.equal(Object.hasOwn(plan.toolchain, "openCodeVersionPolicy"), false);
});

test("reviewed hostname approval is canonical, HMAC-bound, and reverified without DNS probes", async (t) => {
  const root = await temporaryFixtureRoot(t);
  const initializationRoot = path.join(root, "initialized");
  const initialized = await initializeGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    outputRoot: initializationRoot,
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    projectId: "project-local",
    targetClass: "reviewed-intranet",
  });
  const policyBytes = await readFile(initialized.networkPolicyPath);
  const policy = JSON.parse(policyBytes.toString("utf8"));
  const plan = JSON.parse(await readFile(initialized.planPath, "utf8"));

  assert.deepEqual(policy.hostnameApproval, {
    reference: "INTRANET_TARGET_HOST_APPROVAL",
    acceptedForms: ["exact:<hostname>", "suffix:<dns-suffix>"],
    comparison: "lowercase-ascii-exact-or-label-boundary-suffix",
    dnsResolution: "not-performed",
    valueBinding: "hmac-sha256-at-seal",
  });
  assert.equal(
    policy.urlConstraints.hostValidation,
    "operator-approved-host-rule-at-seal-and-runtime",
  );
  assert.deepEqual(policyBytes, Buffer.from(`${canonicalJson(policy)}\n`, "utf8"));
  assert.equal(initialized.networkPolicySha256, sha256(policyBytes));
  assert.equal(plan.targetBinding.hostnameApprovalRef, "INTRANET_TARGET_HOST_APPROVAL");
  assert.equal(plan.targetBinding.networkPolicyRef.digest, sha256(policyBytes));
  assert.equal(plan.reviewDigest, digest(withoutKey(plan, "reviewDigest")));
  assert.equal(initialized.requiredEnvironmentReferences.includes("INTRANET_TARGET_HOST_APPROVAL"), true);

  const exactEnv = {
    ...baseEnv,
    INTRANET_TARGET_BASE_URL: "https://test.qa.company.com",
    INTRANET_TARGET_HOST_APPROVAL: "exact:test.qa.company.com",
  };
  const exact = await sealGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    planFile: initialized.planPath,
    confirmReviewDigest: initialized.reviewDigest,
    outputRoot: path.join(root, "exact-seal"),
    env: exactEnv,
  });
  const exactVerified = await verifyGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    profileFile: exact.profilePath,
    env: exactEnv,
  });
  assert.equal(exactVerified.status, "PASS");
  const exactProfile = JSON.parse(await readFile(exact.profilePath, "utf8"));
  const exactReceipt = JSON.parse(await readFile(
    path.join(path.dirname(exact.profilePath), ...exactProfile.targetBinding.networkReceipt.path.split("/")),
    "utf8",
  ));
  assert.equal(exactReceipt.schemaVersion, "intranet-network-policy-receipt.v2");
  assert.equal(exactReceipt.hostnameApprovalMode, "exact-hostname");
  assert.match(exactReceipt.hostnameApprovalMac, /^[a-f0-9]{64}$/u);

  const suffixEnv = {
    ...exactEnv,
    INTRANET_TARGET_HOST_APPROVAL: "suffix:qa.company.com",
  };
  await assert.rejects(
    verifyGenerationOnboarding({
      releaseRoot,
      releaseDigest,
      profileFile: exact.profilePath,
      env: suffixEnv,
    }),
    (error) => error?.code === "LIFECYCLE_GENERATION_ISOLATION_ATTESTATION_INVALID",
  );
  const suffix = await sealGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    planFile: initialized.planPath,
    confirmReviewDigest: initialized.reviewDigest,
    outputRoot: path.join(root, "suffix-seal"),
    env: suffixEnv,
  });
  assert.equal((await verifyGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    profileFile: suffix.profilePath,
    env: suffixEnv,
  })).status, "PASS");
  await assert.rejects(
    sealGenerationOnboarding({
      releaseRoot,
      releaseDigest,
      planFile: initialized.planPath,
      confirmReviewDigest: initialized.reviewDigest,
      outputRoot: path.join(root, "mismatch-seal"),
      env: { ...exactEnv, INTRANET_TARGET_HOST_APPROVAL: "suffix:other.company.com" },
    }),
    (error) => error?.code === "LIFECYCLE_GENERATION_HOST_APPROVAL_MISMATCH",
  );

  const serialized = (await readBundleFiles(path.dirname(exact.profilePath))).join("\n");
  assert.equal(serialized.includes(exactEnv.INTRANET_TARGET_BASE_URL), false);
  assert.equal(serialized.includes(exactEnv.INTRANET_TARGET_HOST_APPROVAL), false);
  assert.equal(serialized.includes("test.qa.company.com"), false);
});

test("generation-init publishes no partial inventory on an injected pre-publish fault and retries cleanly", async (t) => {
  const root = await temporaryFixtureRoot(t);
  const outputRoot = path.join(root, "initialized");
  const options = {
    releaseRoot,
    releaseDigest,
    outputRoot,
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    projectId: "project-local",
    targetClass: "neutral-loopback",
  };
  const previousFaultPoint = process.env.INTRANET_LIFECYCLE_FAULT_POINT;
  process.env.INTRANET_LIFECYCLE_FAULT_POINT = "generation-init-before-publish";
  try {
    await assert.rejects(
      initializeGenerationOnboarding(options),
      (error) => error?.exitCode === 15 && error?.code === "LIFECYCLE_FAULT_INJECTED",
    );
  } finally {
    if (previousFaultPoint === undefined) delete process.env.INTRANET_LIFECYCLE_FAULT_POINT;
    else process.env.INTRANET_LIFECYCLE_FAULT_POINT = previousFaultPoint;
  }

  await assert.rejects(readdir(outputRoot), { code: "ENOENT" });
  assert.deepEqual(
    (await readdir(root)).filter((entry) => entry.startsWith(".generation-init-stage-")),
    [],
  );

  const published = await initializeGenerationOnboarding(options);
  assert.equal(published.status, "PASS");
  const before = await snapshotInitializationTree(outputRoot);
  const repeated = await initializeGenerationOnboarding(options);
  assert.equal(repeated.status, "NOOP");
  assert.deepEqual(await snapshotInitializationTree(outputRoot), before);
});

test("generation-init rejects conflicting, hard-linked, and redirected output inventories", async (t) => {
  const optionsFor = (outputRoot) => ({
    releaseRoot,
    releaseDigest,
    outputRoot,
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    projectId: "project-local",
    targetClass: "neutral-loopback",
  });

  await t.test("conflict", async (subtest) => {
    const root = await temporaryFixtureRoot(subtest);
    const outputRoot = path.join(root, "initialized");
    await mkdir(outputRoot);
    const sentinel = path.join(outputRoot, "operator-owned.txt");
    await writeFile(sentinel, "operator-owned", "utf8");
    await assert.rejects(
      initializeGenerationOnboarding(optionsFor(outputRoot)),
      (error) => error?.code === "LIFECYCLE_GENERATION_INIT_CONFLICT",
    );
    assert.equal(await readFile(sentinel, "utf8"), "operator-owned");
    assert.deepEqual(
      (await readdir(root)).filter((entry) => entry.startsWith(".generation-init-stage-")),
      [],
    );
  });

  await t.test("hardlink", async (subtest) => {
    const root = await temporaryFixtureRoot(subtest);
    const outputRoot = path.join(root, "initialized");
    const options = optionsFor(outputRoot);
    const initialized = await initializeGenerationOnboarding(options);
    const original = await readFile(initialized.runtimeConfigPath);
    const linkedSource = path.join(root, "runtime-config-source.json");
    await writeFile(linkedSource, original);
    await unlink(initialized.runtimeConfigPath);
    await link(linkedSource, initialized.runtimeConfigPath);
    await assert.rejects(
      initializeGenerationOnboarding(options),
      (error) => error?.code === "LIFECYCLE_GENERATION_INIT_CONFLICT",
    );
  });

  await t.test("junction", { skip: process.platform !== "win32" }, async (subtest) => {
    const root = await temporaryFixtureRoot(subtest);
    const redirectedRoot = path.join(root, "redirected-target");
    const outputRoot = path.join(root, "initialized");
    await mkdir(redirectedRoot);
    try {
      await symlink(redirectedRoot, outputRoot, "junction");
    } catch (error) {
      if (error?.code === "EPERM") {
        subtest.skip("junction creation is unavailable in this Windows policy");
        return;
      }
      throw error;
    }
    await assert.rejects(
      initializeGenerationOnboarding(optionsFor(outputRoot)),
      (error) => error?.code === "LIFECYCLE_GENERATION_INIT_CONFLICT",
    );
    assert.deepEqual(await readdir(redirectedRoot), []);
  });
});

test("generation-seal requires the exact reviewed digest and publishes nothing on mismatch", async (t) => {
  const fixture = await createPlanFixture(t);
  const sealOutputRoot = path.join(fixture.root, "sealed");
  await assert.rejects(
    sealGenerationOnboarding({
      releaseRoot,
      releaseDigest,
      planFile: fixture.planned.planPath,
      confirmReviewDigest: "b".repeat(64),
      outputRoot: sealOutputRoot,
      env: { ...baseEnv },
    }),
    (error) => error?.code === "LIFECYCLE_GENERATION_REVIEW_CONFIRMATION_REQUIRED",
  );
  await assert.rejects(readdir(sealOutputRoot), { code: "ENOENT" });
});

test("generation-verify rejects replayed base URL and auth content", async (t) => {
  const fixture = await createSealedFixture(t);
  for (const env of [
    { ...baseEnv, INTRANET_TARGET_BASE_URL: "http://localhost:4174" },
    {
      ...baseEnv,
      OPENCODE_AUTH_CONTENT: JSON.stringify({
        "fixture-provider": { type: "api", apiKey: { value: "REPLAYED-TOKEN-00000001" } },
      }),
    },
  ]) {
    await assert.rejects(
      verifyGenerationOnboarding({
        releaseRoot,
        releaseDigest,
        profileFile: fixture.sealed.profilePath,
        env,
      }),
      (error) => error?.code === "LIFECYCLE_GENERATION_ISOLATION_ATTESTATION_INVALID",
    );
  }
});

test("coordinated provider and model edits cannot bypass the reviewed digest graph", async (t) => {
  const fixture = await createSealedFixture(t);
  const bundleRoot = path.dirname(fixture.sealed.profilePath);
  const profile = JSON.parse(await readFile(fixture.sealed.profilePath, "utf8"));
  const endpointPath = path.join(bundleRoot, ...profile.targetBinding.modelEndpointReceipt.path.split("/"));
  const endpoint = JSON.parse(await readFile(endpointPath, "utf8"));
  const seal = JSON.parse(await readFile(fixture.sealed.sealManifestPath, "utf8"));

  profile.provider = "tampered-provider";
  profile.model = "tampered-provider/tampered-model";
  endpoint.provider = profile.provider;
  endpoint.model = profile.model;
  const endpointBytes = jsonBytes(endpoint);
  await writeFile(endpointPath, endpointBytes);
  profile.targetBinding.modelEndpointReceipt.sha256 = sha256(endpointBytes);
  profile.targetBinding.digest = digest(withoutKey(profile.targetBinding, "digest"));
  const profileBytes = jsonBytes(profile);
  await writeFile(fixture.sealed.profilePath, profileBytes);
  seal.profile.sha256 = sha256(profileBytes);
  seal.receipts.modelEndpoint = structuredClone(profile.targetBinding.modelEndpointReceipt);
  seal.digest = digest(withoutKeys(seal, ["digest", "payloadMac"]));
  await writeFile(fixture.sealed.sealManifestPath, jsonBytes(seal));

  await assert.rejects(
    verifyGenerationOnboarding({
      releaseRoot,
      releaseDigest,
      profileFile: fixture.sealed.profilePath,
      env: { ...baseEnv },
    }),
    (error) => error?.code === "LIFECYCLE_GENERATION_SEAL_INVALID",
  );
});

test("exact sealed inventory rejects extra files and hard-linked reviewed files", async (t) => {
  await t.test("extra", async (subtest) => {
    const fixture = await createSealedFixture(subtest);
    await writeFile(path.join(path.dirname(fixture.sealed.profilePath), "unreviewed.txt"), "extra", "utf8");
    await assert.rejects(
      verifyGenerationOnboarding({
        releaseRoot,
        releaseDigest,
        profileFile: fixture.sealed.profilePath,
        env: { ...baseEnv },
      }),
      (error) => error?.code === "LIFECYCLE_GENERATION_SEAL_CONFLICT",
    );
  });

  await t.test("hardlink", async (subtest) => {
    const fixture = await createSealedFixture(subtest);
    const original = await readFile(fixture.sealed.profilePath);
    const source = path.join(fixture.root, "hardlink-profile-source.json");
    await writeFile(source, original);
    await unlink(fixture.sealed.profilePath);
    await link(source, fixture.sealed.profilePath);
    await assert.rejects(
      verifyGenerationOnboarding({
        releaseRoot,
        releaseDigest,
        profileFile: fixture.sealed.profilePath,
        env: { ...baseEnv },
      }),
      (error) => error?.code === "LIFECYCLE_GENERATION_PROFILE_INVALID",
    );
  });
});

test("plan input rejects unsafe refs, placeholder policy digests, and public binding keys", async (t) => {
  for (const mutate of [
    (input) => { input.targetBinding.baseUrlRef = "Intranet_Target_Base_Url"; },
    (input) => { input.targetBinding.modelEndpointPolicyRef.digest = "0".repeat(64); },
    (input) => { input.targetBinding.bindingMacKeyRef = "INTRANET_RELEASE_DIGEST"; },
  ]) {
    const root = await temporaryFixtureRoot(t);
    const input = fixtureInput();
    mutate(input);
    const inputFile = path.join(root, `invalid-${createHash("sha256").update(JSON.stringify(input)).digest("hex")}.json`);
    await writeFile(inputFile, jsonBytes(input));
    await assert.rejects(
      planGenerationOnboarding({
        releaseRoot,
        releaseDigest,
        inputFile,
        outputRoot: path.join(root, "plans"),
      }),
      (error) => error?.code === "LIFECYCLE_GENERATION_INPUT_INVALID",
    );
  }
});

test("plan and seal reject output paths that overlap immutable inputs or the release", async (t) => {
  const root = await temporaryFixtureRoot(t);
  const inputFile = path.join(root, "input.json");
  await writeFile(inputFile, jsonBytes(fixtureInput()));
  for (const outputRoot of [releaseRoot, path.join(releaseRoot, "forbidden-onboarding-output")]) {
    await assert.rejects(
      planGenerationOnboarding({ releaseRoot, releaseDigest, inputFile, outputRoot }),
      (error) => error?.code === "LIFECYCLE_GENERATION_ARGUMENT_INVALID",
    );
  }
  await assert.rejects(
    planGenerationOnboarding({
      releaseRoot,
      releaseDigest,
      inputFile,
      outputRoot: root,
    }),
    (error) => error?.code === "LIFECYCLE_GENERATION_ARGUMENT_INVALID",
  );
});

test("seal rejects runtime-unusable proxy, NO_PROXY, and CA inputs", async (t) => {
  const cases = [
    {
      name: "credentialed proxy",
      configure(input, env) {
        input.targetBinding.modelTransport.httpsProxyRef = "INTRANET_HTTPS_PROXY";
        env.INTRANET_HTTPS_PROXY = "https://user:password@proxy.fixture.internal:8443";
      },
      code: "LIFECYCLE_GENERATION_PROXY_URL_INVALID",
    },
    {
      name: "wildcard no-proxy",
      configure(input, env) {
        input.targetBinding.modelTransport.noProxyRef = "INTRANET_NO_PROXY";
        env.INTRANET_NO_PROXY = "*";
      },
      code: "LIFECYCLE_GENERATION_NO_PROXY_INVALID",
    },
    {
      name: "private key as CA",
      async configure(input, env, root) {
        input.targetBinding.modelTransport.nodeExtraCaCertRef = "INTRANET_CA_PATH";
        const caPath = path.join(root, "not-a-ca.pem");
        await writeFile(caPath, "-----BEGIN PRIVATE KEY-----\nQUJD\n-----END PRIVATE KEY-----\n", "utf8");
        env.INTRANET_CA_PATH = caPath;
      },
      code: "LIFECYCLE_GENERATION_CA_CERT_INVALID",
    },
  ];
  for (const fixtureCase of cases) {
    await t.test(fixtureCase.name, async (subtest) => {
      const root = await temporaryFixtureRoot(subtest);
      const input = fixtureInput();
      const env = { ...baseEnv };
      await fixtureCase.configure(input, env, root);
      const inputFile = path.join(root, "input.json");
      await writeFile(inputFile, jsonBytes(input));
      const planned = await planGenerationOnboarding({
        releaseRoot,
        releaseDigest,
        inputFile,
        outputRoot: path.join(root, "plans"),
      });
      await assert.rejects(
        sealGenerationOnboarding({
          releaseRoot,
          releaseDigest,
          planFile: planned.planPath,
          confirmReviewDigest: planned.reviewDigest,
          outputRoot: path.join(root, "sealed"),
          env,
        }),
        (error) => error?.code === fixtureCase.code,
      );
    });
  }
});

test("Windows device, UNC, reserved, and ADS paths fail before any read", {
  skip: process.platform !== "win32",
}, async (t) => {
  const root = await temporaryFixtureRoot(t);
  for (const inputFile of [
    "\\\\?\\C:\\unsafe\\input.json",
    "\\\\server\\share\\input.json",
    path.join(root, "CON", "input.json"),
    path.join(root, "input.json:unreviewed"),
  ]) {
    await assert.rejects(
      planGenerationOnboarding({
        releaseRoot,
        releaseDigest,
        inputFile,
        outputRoot: path.join(root, "plans"),
      }),
      (error) => error?.code === "LIFECYCLE_GENERATION_ARGUMENT_INVALID",
    );
  }
});

async function createPlanFixture(t, { input = fixtureInput() } = {}) {
  const root = await temporaryFixtureRoot(t);
  const inputFile = path.join(root, "input.json");
  const planOutputRoot = path.join(root, "plans");
  await writeFile(inputFile, jsonBytes(input));
  const planned = await planGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    inputFile,
    outputRoot: planOutputRoot,
  });
  return { input, inputFile, planOutputRoot, planned, root };
}

async function createSealedFixture(t, { input = fixtureInput(), env = { ...baseEnv } } = {}) {
  const fixture = await createPlanFixture(t, { input });
  const plan = JSON.parse(await readFile(fixture.planned.planPath, "utf8"));
  const sealOutputRoot = path.join(fixture.root, "sealed");
  const sealed = await sealGenerationOnboarding({
    releaseRoot,
    releaseDigest,
    planFile: fixture.planned.planPath,
    confirmReviewDigest: plan.reviewDigest,
    outputRoot: sealOutputRoot,
    env,
  });
  return { ...fixture, env, plan, sealOutputRoot, sealed };
}

function fixtureInput() {
  const targetRef = { kind: "neutral-target", id: "TARGET-000001" };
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
      baseUrlRef: "INTRANET_TARGET_BASE_URL",
      hostnameApprovalRef: null,
      bindingMacKeyRef: "INTRANET_BINDING_MAC_KEY",
      credentialRef: { kind: "opencode-auth", id: "fixture-credential" },
      modelTransport: {
        endpointHostRef: "INTRANET_MODEL_ENDPOINT_HOST",
        gatewayUrlRef: null,
        httpProxyRef: null,
        httpsProxyRef: null,
        noProxyRef: null,
        nodeExtraCaCertRef: null,
      },
      browserTransport: { strategy: "direct", proxyRef: null },
      networkPolicyRef: null,
      modelEndpointPolicyRef: { id: "ENDPOINT-POLICY-000001", digest: "9".repeat(64) },
    },
  };
}

async function temporaryFixtureRoot(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "intranet-generation-onboarding-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function readBundleFiles(root, relativeRoot = "") {
  const directory = relativeRoot ? path.join(root, ...relativeRoot.split("/")) : root;
  const output = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relativePath = relativeRoot ? `${relativeRoot}/${entry.name}` : entry.name;
    if (entry.isDirectory()) output.push(...await readBundleFiles(root, relativePath));
    else output.push(await readFile(path.join(directory, entry.name), "utf8"));
  }
  return output;
}

async function snapshotInitializationTree(root, relativeRoot = "") {
  const directory = relativeRoot ? path.join(root, ...relativeRoot.split("/")) : root;
  const snapshot = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relativePath = relativeRoot ? `${relativeRoot}/${entry.name}` : entry.name;
    const absolutePath = path.join(directory, entry.name);
    const stats = await lstat(absolutePath, { bigint: true });
    if (entry.isDirectory()) {
      snapshot.push({
        path: `${relativePath}/`,
        ino: String(stats.ino),
        mtimeNs: String(stats.mtimeNs),
        ctimeNs: String(stats.ctimeNs),
      });
      snapshot.push(...await snapshotInitializationTree(root, relativePath));
    } else {
      const bytes = await readFile(absolutePath);
      snapshot.push({
        path: relativePath,
        size: String(stats.size),
        ino: String(stats.ino),
        mtimeNs: String(stats.mtimeNs),
        ctimeNs: String(stats.ctimeNs),
        sha256: sha256(bytes),
      });
    }
  }
  return snapshot.sort((left, right) => left.path.localeCompare(right.path, "en"));
}

function jsonBytes(value) {
  return Buffer.from(`${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function digest(value) {
  return sha256(canonicalJson(value));
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function withoutKey(value, key) {
  return Object.fromEntries(Object.entries(value).filter(([entry]) => entry !== key));
}

function withoutKeys(value, keys) {
  const omitted = new Set(keys);
  return Object.fromEntries(Object.entries(value).filter(([entry]) => !omitted.has(entry)));
}
