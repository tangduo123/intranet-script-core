import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import {
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  rmdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { isIP } from "node:net";

const SHA256_PATTERN = /^[a-f0-9]{64}$/u;
const SAFE_IDENTIFIER_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/u;
const ENVIRONMENT_REFERENCE_PATTERN = /^[A-Z][A-Z0-9_]{0,127}$/u;
const RESERVED_ENVIRONMENT_REFERENCES = new Set([
  "BUN_OPTIONS", "COMSPEC", "LANG", "LC_ALL", "NODE_OPTIONS", "NODE_PATH", "NO_COLOR",
  "INTRANET_LIFECYCLE_START_RESULT_PATH",
  "OPENCODE_GIT_BASH_PATH", "PATH", "PATHEXT", "PLAYWRIGHT_BROWSERS_PATH", "SYSTEMROOT",
  "TEMP", "TMP", "WINDIR",
]);
const MODEL_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}\/[a-zA-Z0-9][a-zA-Z0-9._:@+-]{0,127}(?:\/[a-zA-Z0-9][a-zA-Z0-9._:@+-]{0,127})*$/u;
const PLAN_INPUT_SCHEMA = "intranet-generation-onboarding-input.v2";
const PLAN_SCHEMA = "intranet-generation-onboarding-plan.v2";
const ISOLATION_ATTESTATION_SCHEMA = "intranet-execution-isolation-contract-attestation.v1";
const SEAL_MANIFEST_SCHEMA = "intranet-generation-onboarding-seal.v2";
const SUPPORTED_COMBINATIONS_SCHEMA = "intranet-opencode-supported-combinations.v1";
const SEED_MANIFEST_SCHEMA = "intranet-playwright-seed-bundle.v1";
const SEED_MANIFEST_PATH = "config/intranet-opencode/seed/manifest.json";
const TOOLCHAIN_KEYS = Object.freeze([
  "id",
  "openCodeCapabilityContractId",
  "openCodeCapabilityContractDigest",
  "nodeVersion",
  "playwrightVersion",
  "playwrightSpecParserDigest",
  "cliContractVersion",
  "exportContractVersion",
  "generationOutputProtocolVersion",
  "roleContractVersion",
  "agentToolContractVersion",
  "agentToolContractDigest",
  "dataLoaderDigest",
  "mcpLauncherDigest",
  "windowsJobRunnerContractVersion",
  "windowsJobRunnerManifestDigest",
  "promptPolicyVersion",
  "configDigest",
  "promptSetDigest",
  "roleContractDigest",
]);
const LEGACY_OPENCODE_VERSION_KEYS = Object.freeze([
  "openCodeVersion",
  "openCodeVersionPolicy",
]);
const TOOLCHAIN_DIGEST_KEYS = Object.freeze([
  "playwrightSpecParserDigest", "agentToolContractDigest", "dataLoaderDigest",
  "mcpLauncherDigest", "windowsJobRunnerManifestDigest", "configDigest",
  "openCodeCapabilityContractDigest", "promptSetDigest", "roleContractDigest",
]);
const TOOLCHAIN_SEMVER_KEYS = Object.freeze(["nodeVersion", "playwrightVersion"]);

export class GenerationOnboardingError extends Error {
  constructor(exitCode, code, message, cause) {
    super(message, cause ? { cause } : undefined);
    this.name = "GenerationOnboardingError";
    this.exitCode = exitCode;
    this.code = code;
  }
}

export async function initializeGenerationOnboarding({
  releaseRoot,
  releaseDigest,
  outputRoot,
  provider,
  model,
  projectId,
  targetClass,
}) {
  targetClass ||= "runtime-configurable";
  const verifiedReleaseRoot = await requireSecureDirectory(releaseRoot, {
    code: "LIFECYCLE_GENERATION_RELEASE_INVALID",
    label: "release root",
  });
  if (!SHA256_PATTERN.test(String(releaseDigest || ""))) {
    throw onboardingError(12, "LIFECYCLE_GENERATION_RELEASE_INVALID", "The verified release digest is invalid.");
  }
  const selection = Object.freeze({
    schemaVersion: "intranet-generation-init-selection.v1",
    provider,
    model,
    projectId,
    targetClass,
  });
  if (
    !SAFE_IDENTIFIER_PATTERN.test(String(provider || ""))
    || !MODEL_PATTERN.test(String(model || ""))
    || !model.startsWith(`${provider}/`)
    || !SAFE_IDENTIFIER_PATTERN.test(String(projectId || ""))
    || !["runtime-configurable", "neutral-loopback", "reviewed-intranet"].includes(targetClass)
  ) {
    throw onboardingError(2, "LIFECYCLE_GENERATION_INIT_INPUT_INVALID", "The Generation initialization choices are invalid.");
  }
  const selectionDigest = digest(selection);
  const identifier = (prefix) => `${prefix}-${rawDigest(Buffer.from(`${prefix}:${selectionDigest}`, "utf8")).slice(0, 16)}`;
  const profileId = identifier("profile");
  const targetId = identifier("target");
  const bindingId = identifier("binding");
  const credentialId = identifier("opencode-auth");
  const endpointPolicyId = identifier("model-endpoint-policy");
  const networkPolicyId = identifier("network-policy");
  const targetRef = Object.freeze({
    kind: targetClass === "reviewed-intranet"
      ? "reviewed-intranet-target"
      : targetClass === "neutral-loopback"
        ? "neutral-target"
        : "runtime-configurable-target",
    id: targetId,
  });
  const networkPolicyDocument = targetClass === "reviewed-intranet"
    ? jsonDocument("target-network-policy.json", Object.freeze({
      schemaVersion: "intranet-target-network-policy.v1",
      id: networkPolicyId,
      version: 1,
      targetClass,
      targetRef,
      baseUrlRef: "INTRANET_TARGET_BASE_URL",
      hostnameApproval: Object.freeze({
        reference: "INTRANET_TARGET_HOST_APPROVAL",
        acceptedForms: Object.freeze(["exact:<hostname>", "suffix:<dns-suffix>"]),
        comparison: "lowercase-ascii-exact-or-label-boundary-suffix",
        dnsResolution: "not-performed",
        valueBinding: "hmac-sha256-at-seal",
      }),
      urlConstraints: Object.freeze({
        allowedSchemes: Object.freeze(["http", "https"]),
        userinfo: "forbidden",
        query: "forbidden",
        fragment: "forbidden",
        hostValidation: "operator-approved-host-rule-at-seal-and-runtime",
        valueBinding: "hmac-sha256-at-seal",
      }),
    }), { canonical: true })
    : null;
  const endpointPolicy = Object.freeze({
    schemaVersion: "intranet-model-endpoint-policy.v1",
    id: endpointPolicyId,
    version: 1,
    provider,
    model,
    targetClass,
    endpointHostRef: "INTRANET_MODEL_ENDPOINT_HOST",
    transport: Object.freeze({
      gatewayUrlRef: null,
      httpProxyRef: null,
      httpsProxyRef: null,
      noProxyRef: null,
      nodeExtraCaCertRef: null,
    }),
  });
  const endpointPolicyDocument = jsonDocument("model-endpoint-policy.json", endpointPolicy, { canonical: true });
  const onboardingInput = Object.freeze({
    schemaVersion: PLAN_INPUT_SCHEMA,
    provider,
    model,
    generationProfile: Object.freeze({
      id: profileId,
      projectId,
      version: 2,
      targetRef,
      secretRefs: Object.freeze([]),
    }),
    targetBinding: Object.freeze({
      id: bindingId,
      version: 2,
      targetClass,
      targetRef,
      baseUrlRef: "INTRANET_TARGET_BASE_URL",
      hostnameApprovalRef: targetClass === "reviewed-intranet"
        ? "INTRANET_TARGET_HOST_APPROVAL"
        : null,
      bindingMacKeyRef: "INTRANET_BINDING_MAC_KEY",
      credentialRef: Object.freeze({ kind: "opencode-auth", id: credentialId }),
      modelTransport: Object.freeze({
        endpointHostRef: "INTRANET_MODEL_ENDPOINT_HOST",
        gatewayUrlRef: null,
        httpProxyRef: null,
        httpsProxyRef: null,
        noProxyRef: null,
        nodeExtraCaCertRef: null,
      }),
      browserTransport: Object.freeze({ strategy: "direct", proxyRef: null }),
      networkPolicyRef: networkPolicyDocument === null
        ? null
        : Object.freeze({ id: networkPolicyId, digest: networkPolicyDocument.sha256 }),
      modelEndpointPolicyRef: Object.freeze({
        id: endpointPolicyId,
        digest: endpointPolicyDocument.sha256,
      }),
    }),
  });
  const runtimeConfiguration = Object.freeze({
    schemaVersion: targetClass === "runtime-configurable"
      ? "intranet-runtime-config.v2"
      : "intranet-runtime-config.v1",
    control: Object.freeze({ port: 4318 }),
    environmentReferences: Object.freeze({
      openCodeCliPath: "OPENCODE_CLI_PATH",
      generationProfilePath: "INTRANET_GENERATION_PROFILE_PATH",
      targetBaseUrl: targetClass === "runtime-configurable" ? null : "INTRANET_TARGET_BASE_URL",
      credentialRefs: Object.freeze([
        "INTRANET_BINDING_MAC_KEY",
        "INTRANET_MODEL_ENDPOINT_HOST",
        ...(targetClass === "reviewed-intranet" ? ["INTRANET_TARGET_HOST_APPROVAL"] : []),
        "OPENCODE_AUTH_CONTENT",
      ]),
      caFileRef: null,
      httpsProxyRef: null,
      noProxyRef: null,
    }),
  });
  const onboardingInputDocument = jsonDocument("generation-onboarding-input.json", onboardingInput, { canonical: true });
  const runtimeConfigurationDocument = jsonDocument("runtime-config.json", runtimeConfiguration, { canonical: true });
  const expectedPlan = await buildGenerationPlan({
    verifiedReleaseRoot,
    releaseDigest,
    input: validatePlanInput(JSON.parse(canonicalJson(onboardingInput))),
  });
  const destinationRoot = requireAbsolutePath(outputRoot, "output root");
  assertDisjointRoots(destinationRoot, verifiedReleaseRoot, "output root", "release root");
  const documents = [
    endpointPolicyDocument,
    ...(networkPolicyDocument === null ? [] : [networkPolicyDocument]),
    onboardingInputDocument,
    runtimeConfigurationDocument,
  ];
  const publicationStatus = await publishGenerationInitialization({
    destinationRoot,
    documents,
    planDocument: expectedPlan.planDocument,
    reviewDigest: expectedPlan.plan.reviewDigest,
  });
  const planPath = path.join(
    destinationRoot,
    "plans",
    expectedPlan.plan.reviewDigest,
    expectedPlan.planDocument.path,
  );
  return Object.freeze({
    status: publicationStatus,
    command: "generation-init",
    onboardingInputPath: path.join(destinationRoot, onboardingInputDocument.path),
    runtimeConfigPath: path.join(destinationRoot, runtimeConfigurationDocument.path),
    modelEndpointPolicyPath: path.join(destinationRoot, endpointPolicyDocument.path),
    modelEndpointPolicySha256: endpointPolicyDocument.sha256,
    ...(networkPolicyDocument === null ? {} : {
      networkPolicyPath: path.join(destinationRoot, networkPolicyDocument.path),
      networkPolicySha256: networkPolicyDocument.sha256,
    }),
    planPath,
    reviewDigest: expectedPlan.plan.reviewDigest,
    requiredEnvironmentReferences: Object.freeze([
      "INTRANET_BINDING_MAC_KEY",
      "INTRANET_GENERATION_PROFILE_PATH",
      "INTRANET_MODEL_ENDPOINT_HOST",
      ...(targetClass === "runtime-configurable" ? [] : ["INTRANET_TARGET_BASE_URL"]),
      ...(targetClass === "reviewed-intranet" ? ["INTRANET_TARGET_HOST_APPROVAL"] : []),
      "OPENCODE_AUTH_CONTENT",
      "OPENCODE_CLI_PATH",
    ]),
    osVerificationExecuted: false,
  });
}

async function publishGenerationInitialization({
  destinationRoot,
  documents,
  planDocument,
  reviewDigest,
}) {
  const destinationParent = await requireSecureDirectory(path.dirname(destinationRoot), {
    code: "LIFECYCLE_GENERATION_OUTPUT_INVALID",
    label: "output parent",
  });
  const parentIdentity = await captureDirectorySnapshot(destinationParent);
  let emptyDestinationIdentity = null;
  if (await pathExists(destinationRoot)) {
    let destinationIdentity;
    try {
      destinationIdentity = await captureDirectorySnapshot(destinationRoot);
      const entries = await readdir(destinationRoot);
      if (entries.length > 0) {
        await verifyInitializationInventory({
          destinationRoot,
          destinationIdentity,
          documents,
          planDocument,
          reviewDigest,
        });
        return "NOOP";
      }
      emptyDestinationIdentity = destinationIdentity;
    } catch (error) {
      if (error instanceof GenerationOnboardingError) throw error;
      throw onboardingError(
        14,
        "LIFECYCLE_GENERATION_INIT_CONFLICT",
        "The existing Generation initialization root is unsafe.",
        error,
      );
    }
  }

  const stageRoot = path.join(
    destinationParent,
    `.generation-init-stage-${process.pid}-${randomUUID()}`,
  );
  const planRelativePath = `plans/${reviewDigest}/${planDocument.path}`;
  const stagedPlanDocument = Object.freeze({ ...planDocument, path: planRelativePath });
  const stagedDocuments = [...documents, stagedPlanDocument];
  let stageIdentity = null;
  const directoryIdentities = new Map();
  let renameAttempted = false;
  let publishedByThisProcess = false;
  try {
    await mkdir(stageRoot, { recursive: false });
    stageIdentity = await captureDirectorySnapshot(stageRoot);
    directoryIdentities.set("", stageIdentity);
    await assertDirectorySnapshot(destinationParent, parentIdentity);
    for (const document of documents) {
      await assertDirectorySnapshot(stageRoot, stageIdentity);
      await writeFile(path.join(stageRoot, document.path), document.bytes, { flag: "wx" });
    }
    const plansRoot = path.join(stageRoot, "plans");
    await mkdir(plansRoot, { recursive: false });
    directoryIdentities.set("plans", await captureDirectorySnapshot(plansRoot));
    await assertSecureDirectoryIdentity(plansRoot, stageRoot);
    const reviewedPlanRoot = path.join(plansRoot, reviewDigest);
    await mkdir(reviewedPlanRoot, { recursive: false });
    directoryIdentities.set(
      `plans/${reviewDigest}`,
      await captureDirectorySnapshot(reviewedPlanRoot),
    );
    await assertSecureDirectoryIdentity(reviewedPlanRoot, plansRoot);
    await writeFile(path.join(reviewedPlanRoot, planDocument.path), planDocument.bytes, { flag: "wx" });
    await verifyPublishedInventory(
      stageRoot,
      stagedDocuments,
      "LIFECYCLE_GENERATION_INIT_PUBLISH_FAILED",
    );
    await assertDirectorySnapshot(destinationParent, parentIdentity);
    if (process.env.INTRANET_LIFECYCLE_FAULT_POINT === "generation-init-before-publish") {
      throw onboardingError(15, "LIFECYCLE_FAULT_INJECTED", "A Generation initialization fault was injected.");
    }
    if (emptyDestinationIdentity !== null) {
      await assertRawDirectorySnapshot(destinationRoot, emptyDestinationIdentity);
      if ((await readdir(destinationRoot)).length !== 0) {
        throw onboardingError(
          14,
          "LIFECYCLE_GENERATION_INIT_CONFLICT",
          "The Generation initialization root changed before publication.",
        );
      }
      await rmdir(destinationRoot);
      await assertDirectorySnapshot(destinationParent, parentIdentity);
    } else if (await pathExists(destinationRoot)) {
      throw onboardingError(
        14,
        "LIFECYCLE_GENERATION_INIT_CONFLICT",
        "The Generation initialization root appeared before publication.",
      );
    }
    renameAttempted = true;
    await rename(stageRoot, destinationRoot);
    publishedByThisProcess = true;
    const destinationIdentity = await captureDirectorySnapshot(destinationRoot);
    await verifyInitializationInventory({
      destinationRoot,
      destinationIdentity,
      documents,
      planDocument,
      reviewDigest,
    });
    await assertDirectorySnapshot(destinationParent, parentIdentity);
    return "PASS";
  } catch (error) {
    await removePrivateInitializationStage({
      stageRoot,
      outputParent: destinationParent,
      outputParentIdentity: parentIdentity,
      stageIdentity,
      directoryIdentities,
      documents: stagedDocuments,
    });
    if (renameAttempted && await pathExists(destinationRoot)) {
      try {
        const destinationIdentity = await captureDirectorySnapshot(destinationRoot);
        await verifyInitializationInventory({
          destinationRoot,
          destinationIdentity,
          documents,
          planDocument,
          reviewDigest,
        });
        return publishedByThisProcess ? "PASS" : "NOOP";
      } catch (conflict) {
        if (conflict instanceof GenerationOnboardingError) throw conflict;
        throw onboardingError(
          14,
          "LIFECYCLE_GENERATION_INIT_CONFLICT",
          "The Generation initialization publication conflicts with another writer.",
          conflict,
        );
      }
    }
    if (error instanceof GenerationOnboardingError) throw error;
    throw onboardingError(
      14,
      "LIFECYCLE_GENERATION_INIT_PUBLISH_FAILED",
      "The Generation initialization inventory could not be published atomically.",
      error,
    );
  }
}

export async function planGenerationOnboarding({
  releaseRoot,
  releaseDigest,
  inputFile,
  outputRoot,
}) {
  const verifiedReleaseRoot = await requireSecureDirectory(releaseRoot, {
    code: "LIFECYCLE_GENERATION_RELEASE_INVALID",
    label: "release root",
  });
  if (!SHA256_PATTERN.test(String(releaseDigest || ""))) {
    throw onboardingError(12, "LIFECYCLE_GENERATION_RELEASE_INVALID", "The verified release digest is invalid.");
  }
  const inputPath = requireExternalFilePath(inputFile, verifiedReleaseRoot, "input file");
  const input = validatePlanInput(await readJsonFile(inputPath, {
    exitCode: 2,
    code: "LIFECYCLE_GENERATION_INPUT_INVALID",
  }));
  const { plan, planDocument } = await buildGenerationPlan({
    verifiedReleaseRoot,
    releaseDigest,
    input,
  });
  const destinationRoot = requireAbsolutePath(outputRoot, "output root");
  assertDisjointRoots(destinationRoot, verifiedReleaseRoot, "output root", "release root");
  assertPathOutsideDirectory(destinationRoot, inputPath, "output root", "input file");
  const destinationIdentity = await ensureOutputRoot(destinationRoot);
  const publishedRoot = path.join(destinationRoot, plan.reviewDigest);
  const planPath = path.join(publishedRoot, "generation-plan.json");
  if (await pathExists(publishedRoot)) {
    await assertDirectorySnapshot(destinationRoot, destinationIdentity);
    await verifyPublishedInventory(publishedRoot, [planDocument], "LIFECYCLE_GENERATION_PLAN_CONFLICT");
    await assertDirectorySnapshot(destinationRoot, destinationIdentity);
    return Object.freeze({
      status: "NOOP",
      command: "generation-plan",
      reviewDigest: plan.reviewDigest,
      planPath,
    });
  }
  const stageRoot = path.join(destinationRoot, `.generation-plan-stage-${process.pid}-${randomUUID()}`);
  let stageIdentity = null;
  try {
    await mkdir(stageRoot, { recursive: false });
    stageIdentity = await captureDirectorySnapshot(stageRoot);
    await assertDirectorySnapshot(destinationRoot, destinationIdentity);
    await assertSecureDirectoryIdentity(stageRoot, destinationRoot);
    await writeFile(path.join(stageRoot, planDocument.path), planDocument.bytes, { flag: "wx" });
    await assertSecureDirectoryIdentity(stageRoot, destinationRoot);
    await assertDirectorySnapshot(destinationRoot, destinationIdentity);
    await rename(stageRoot, publishedRoot);
    await assertDirectorySnapshot(destinationRoot, destinationIdentity);
    await verifyPublishedInventory(publishedRoot, [planDocument], "LIFECYCLE_GENERATION_PLAN_CONFLICT");
    await assertDirectorySnapshot(destinationRoot, destinationIdentity);
  } catch (error) {
    await removePrivateStage({
      stageRoot,
      outputRoot: destinationRoot,
      outputIdentity: destinationIdentity,
      stageIdentity,
      receiptsIdentity: null,
      allowedPaths: [planDocument.path],
    });
    if (await pathExists(publishedRoot)) {
      await assertDirectorySnapshot(destinationRoot, destinationIdentity);
      await verifyPublishedInventory(publishedRoot, [planDocument], "LIFECYCLE_GENERATION_PLAN_CONFLICT");
      await assertDirectorySnapshot(destinationRoot, destinationIdentity);
      return Object.freeze({
        status: "NOOP",
        command: "generation-plan",
        reviewDigest: plan.reviewDigest,
        planPath,
      });
    }
    if (error instanceof GenerationOnboardingError) throw error;
    throw onboardingError(14, "LIFECYCLE_GENERATION_PLAN_PUBLISH_FAILED", "The Generation plan could not be published atomically.", error);
  }
  return Object.freeze({
    status: "PASS",
    command: "generation-plan",
    reviewDigest: plan.reviewDigest,
    planPath,
  });
}

async function buildGenerationPlan({ verifiedReleaseRoot, releaseDigest, input }) {
  const toolchain = await readFrozenToolchain(verifiedReleaseRoot);
  const seedBundle = await readFrozenSeedBundle(verifiedReleaseRoot);
  const generationProfile = Object.freeze({
    ...clone(input.generationProfile),
    reviewStatus: "approved",
  });
  const generationProfileDigest = digest(generationProfile);
  const targetPolicy = Object.freeze({
    ...clone(input.targetBinding),
    reviewStatus: "approved",
    seedBundle,
  });
  const targetPolicyDigest = digest({
    schemaVersion: "intranet-target-capability-policy.v1",
    generationProfileDigest,
    targetBinding: targetPolicy,
  });
  const planPayload = Object.freeze({
    schemaVersion: PLAN_SCHEMA,
    assuranceClass: "operator-reviewed-contract",
    controlDeclarations: isolationControlDeclarations(),
    releaseDigest,
    provider: input.provider,
    model: input.model,
    generationProfile: clone(input.generationProfile),
    targetBinding: clone(input.targetBinding),
    seedBundle,
    toolchain,
    generationProfileDigest,
    targetPolicyDigest,
  });
  const plan = Object.freeze({ ...planPayload, reviewDigest: digest(planPayload) });
  const planDocument = jsonDocument("generation-plan.json", plan);
  return Object.freeze({ plan, planDocument });
}

export async function sealGenerationOnboarding({
  releaseRoot,
  releaseDigest,
  planFile,
  confirmReviewDigest,
  outputRoot,
  env = process.env,
}) {
  const verifiedReleaseRoot = await requireSecureDirectory(releaseRoot, {
    code: "LIFECYCLE_GENERATION_RELEASE_INVALID",
    label: "release root",
  });
  if (!SHA256_PATTERN.test(String(releaseDigest || ""))) {
    throw onboardingError(12, "LIFECYCLE_GENERATION_RELEASE_INVALID", "The verified release digest is invalid.");
  }
  const verifiedPlanPath = requireExternalFilePath(planFile, verifiedReleaseRoot, "plan file");
  const plan = validatePlanDocument(await readJsonFile(verifiedPlanPath, {
    exitCode: 2,
    code: "LIFECYCLE_GENERATION_PLAN_INVALID",
  }), releaseDigest);
  const installedToolchain = await readFrozenToolchain(verifiedReleaseRoot);
  const installedSeedBundle = await readFrozenSeedBundle(verifiedReleaseRoot);
  if (
    canonicalJson(publicToolchain(plan.toolchain)) !== canonicalJson(installedToolchain)
    || canonicalJson(plan.seedBundle) !== canonicalJson(installedSeedBundle)
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_PLAN_RELEASE_DRIFT", "The Generation plan no longer matches the verified installation.");
  if (
    !SHA256_PATTERN.test(String(confirmReviewDigest || ""))
    || confirmReviewDigest !== plan.reviewDigest
  ) throw onboardingError(2, "LIFECYCLE_GENERATION_REVIEW_CONFIRMATION_REQUIRED", "The exact reviewed Generation plan digest must be confirmed.");
  const bindingValues = await bindReferencedValues({ plan, env });
  const generationProfile = Object.freeze({
    ...clone(plan.generationProfile),
    reviewStatus: "approved",
    digest: plan.generationProfileDigest,
  });
  const targetPolicy = Object.freeze({
    ...clone(plan.targetBinding),
    reviewStatus: "approved",
    seedBundle: clone(plan.seedBundle),
  });
  const attestationPayload = Object.freeze({
    schemaVersion: ISOLATION_ATTESTATION_SCHEMA,
    assuranceClass: plan.assuranceClass,
    releaseDigest,
    planReviewDigest: plan.reviewDigest,
    generationProfileDigest: plan.generationProfileDigest,
    targetPolicyDigest: plan.targetPolicyDigest,
    toolchain: clone(plan.toolchain),
    controlDeclarations: clone(plan.controlDeclarations),
    capabilityBindings: clone(bindingValues.capabilityBindings),
    policyRefs: Object.freeze({
      networkPolicyRef: clone(plan.targetBinding.networkPolicyRef),
      modelEndpointPolicyRef: clone(plan.targetBinding.modelEndpointPolicyRef),
    }),
    review: Object.freeze({ confirmedReviewDigest: plan.reviewDigest }),
  });
  const attestationSignedPayload = Object.freeze({
    ...attestationPayload,
    payloadDigest: digest(attestationPayload),
  });
  const isolationAttestation = Object.freeze({
    ...attestationSignedPayload,
    payloadMac: isolationAttestationMac(bindingValues.bindingMacKey, attestationSignedPayload),
  });
  const isolationAttestationDocument = jsonDocument(
    "receipts/isolation-contract-attestation.json",
    isolationAttestation,
  );
  const endpointReceipt = Object.freeze({
    schemaVersion: "intranet-model-endpoint-receipt.v1",
    status: "operator-reviewed-contract",
    verificationScope: "local-structure-and-binding-only",
    generationProfileDigest: plan.generationProfileDigest,
    targetPolicyDigest: plan.targetPolicyDigest,
    provider: plan.provider,
    model: plan.model,
    credentialRef: clone(plan.targetBinding.credentialRef),
    policyRef: clone(plan.targetBinding.modelEndpointPolicyRef),
    endpointHostMac: capabilityValueMac(
      bindingValues.bindingMacKey,
      "modelEndpointHost",
      bindingValues.endpointHost,
    ),
    gatewayUrlMac: bindingValues.gatewayUrl === null
      ? null
      : capabilityValueMac(bindingValues.bindingMacKey, "modelGatewayUrl", bindingValues.gatewayUrl),
  });
  const networkReceipt = plan.targetBinding.targetClass === "reviewed-intranet"
    ? Object.freeze({
      schemaVersion: "intranet-network-policy-receipt.v2",
      status: "operator-reviewed-contract",
      verificationScope: "local-structure-and-binding-only",
      generationProfileDigest: plan.generationProfileDigest,
      targetPolicyDigest: plan.targetPolicyDigest,
      targetClass: plan.targetBinding.targetClass,
      targetRef: clone(plan.targetBinding.targetRef),
      policyRef: clone(plan.targetBinding.networkPolicyRef),
      baseUrlMac: capabilityValueMac(bindingValues.bindingMacKey, "baseUrl", bindingValues.baseUrl),
      hostnameApprovalMode: bindingValues.hostnameApproval.mode,
      hostnameApprovalMac: bindingValues.hostnameApproval.valueMac,
    })
    : null;
  const secretIsolationReceipt = plan.generationProfile.secretRefs.length > 0
    ? Object.freeze({
      schemaVersion: "intranet-secret-isolation-receipt.v1",
      status: "operator-reviewed-contract",
      verificationScope: "local-structure-and-binding-only",
      generationProfileDigest: plan.generationProfileDigest,
      targetPolicyDigest: plan.targetPolicyDigest,
      targetRef: clone(plan.targetBinding.targetRef),
      secretRefs: [...plan.generationProfile.secretRefs],
      accessMode: "out-of-band/preauthenticated",
      controls: Object.freeze({
        modelPromptAccessToRawValues: false,
        mcpAccessToRawValues: false,
        runtimePassesRawValuesToChildren: false,
        runtimeReadsForExfiltrationGuardOnly: true,
      }),
    })
    : null;
  const receiptDocuments = Object.freeze({
    modelEndpoint: jsonDocument("receipts/model-endpoint.json", endpointReceipt),
    networkPolicy: networkReceipt === null
      ? null
      : jsonDocument("receipts/network-policy.json", networkReceipt),
    secretIsolation: secretIsolationReceipt === null
      ? null
      : jsonDocument("receipts/secret-isolation.json", secretIsolationReceipt),
  });
  const receiptReference = (document) => document === null
    ? null
    : Object.freeze({ path: document.path, sha256: document.sha256 });
  const targetBindingPayload = Object.freeze({
    ...targetPolicy,
    networkReceipt: receiptReference(receiptDocuments.networkPolicy),
    modelEndpointReceipt: receiptReference(receiptDocuments.modelEndpoint),
    isolationContractAttestation: receiptReference(isolationAttestationDocument),
    secretIsolationReceipt: receiptReference(receiptDocuments.secretIsolation),
  });
  const profile = Object.freeze({
    schemaVersion: "intranet-generation-profile.v3",
    provider: plan.provider,
    model: plan.model,
    generationProfile,
    targetBinding: Object.freeze({
      ...targetBindingPayload,
      digest: digest(targetBindingPayload),
    }),
  });
  const profileDocument = jsonDocument("generation-profile.json", profile);
  const sealPayload = Object.freeze({
    schemaVersion: SEAL_MANIFEST_SCHEMA,
    releaseDigest,
    reviewDigest: plan.reviewDigest,
    generationProfileDigest: plan.generationProfileDigest,
    targetPolicyDigest: plan.targetPolicyDigest,
    profile: Object.freeze({ path: profileDocument.path, sha256: profileDocument.sha256 }),
    receipts: Object.freeze({
      isolationContractAttestation: receiptReference(isolationAttestationDocument),
      modelEndpoint: receiptReference(receiptDocuments.modelEndpoint),
      networkPolicy: receiptReference(receiptDocuments.networkPolicy),
      secretIsolation: receiptReference(receiptDocuments.secretIsolation),
    }),
  });
  const sealSignedPayload = Object.freeze({ ...sealPayload, digest: digest(sealPayload) });
  const sealManifest = Object.freeze({
    ...sealSignedPayload,
    payloadMac: sealManifestMac(bindingValues.bindingMacKey, sealSignedPayload),
  });
  const sealManifestDocument = jsonDocument("seal-manifest.json", sealManifest);
  const sealedDocuments = sealInventoryDocuments({
    isolationAttestationDocument,
    profileDocument,
    receiptDocuments,
    sealManifestDocument,
  });
  assertNoSensitiveOutput(sealedDocuments, bindingValues.sensitiveValues);
  const destinationRoot = requireAbsolutePath(outputRoot, "output root");
  assertDisjointRoots(destinationRoot, verifiedReleaseRoot, "output root", "release root");
  assertPathOutsideDirectory(destinationRoot, verifiedPlanPath, "output root", "plan file");
  const destinationIdentity = await ensureOutputRoot(destinationRoot);
  const publishedRoot = path.join(destinationRoot, sealManifest.digest);
  const profilePath = path.join(publishedRoot, profileDocument.path);
  const sealManifestPath = path.join(publishedRoot, sealManifestDocument.path);
  if (await pathExists(publishedRoot)) {
    await assertDirectorySnapshot(destinationRoot, destinationIdentity);
    await verifyExistingSeal({
      publishedRoot,
      documents: sealedDocuments,
    });
    await assertDirectorySnapshot(destinationRoot, destinationIdentity);
    return Object.freeze({
      status: "NOOP",
      command: "generation-seal",
      reviewDigest: plan.reviewDigest,
      sealDigest: sealManifest.digest,
      profilePath,
      sealManifestPath,
    });
  }
  const stageRoot = path.join(destinationRoot, `.generation-seal-stage-${process.pid}-${randomUUID()}`);
  let stageIdentity = null;
  let receiptsIdentity = null;
  try {
    await mkdir(stageRoot, { recursive: false });
    stageIdentity = await captureDirectorySnapshot(stageRoot);
    await assertDirectorySnapshot(destinationRoot, destinationIdentity);
    await assertSecureDirectoryIdentity(stageRoot, destinationRoot);
    await mkdir(path.join(stageRoot, "receipts"), { recursive: false });
    receiptsIdentity = await captureDirectorySnapshot(path.join(stageRoot, "receipts"));
    await assertSecureDirectoryIdentity(path.join(stageRoot, "receipts"), stageRoot);
    await writeFile(
      path.join(stageRoot, ...isolationAttestationDocument.path.split("/")),
      isolationAttestationDocument.bytes,
      { flag: "wx" },
    );
    for (const document of Object.values(receiptDocuments).filter(Boolean)) {
      await assertSecureDirectoryIdentity(path.join(stageRoot, "receipts"), stageRoot);
      await writeFile(path.join(stageRoot, ...document.path.split("/")), document.bytes, { flag: "wx" });
    }
    await assertSecureDirectoryIdentity(path.join(stageRoot, "receipts"), stageRoot);
    await writeFile(path.join(stageRoot, profileDocument.path), profileDocument.bytes, { flag: "wx" });
    await writeFile(path.join(stageRoot, sealManifestDocument.path), sealManifestDocument.bytes, { flag: "wx" });
    await assertSecureDirectoryIdentity(stageRoot, destinationRoot);
    await assertDirectorySnapshot(destinationRoot, destinationIdentity);
    await rename(stageRoot, publishedRoot);
    await assertDirectorySnapshot(destinationRoot, destinationIdentity);
    await verifyExistingSeal({
      publishedRoot,
      documents: sealedDocuments,
    });
    await assertDirectorySnapshot(destinationRoot, destinationIdentity);
  } catch (error) {
    await removePrivateStage({
      stageRoot,
      outputRoot: destinationRoot,
      outputIdentity: destinationIdentity,
      stageIdentity,
      receiptsIdentity,
      allowedPaths: sealedDocuments.map(({ path: documentPath }) => documentPath),
    });
    if (await pathExists(publishedRoot)) {
      await assertDirectorySnapshot(destinationRoot, destinationIdentity);
      await verifyExistingSeal({
        publishedRoot,
        documents: sealedDocuments,
      });
      await assertDirectorySnapshot(destinationRoot, destinationIdentity);
      return Object.freeze({
        status: "NOOP",
        command: "generation-seal",
        reviewDigest: plan.reviewDigest,
        sealDigest: sealManifest.digest,
        profilePath,
        sealManifestPath,
      });
    }
    if (error instanceof GenerationOnboardingError) throw error;
    throw onboardingError(14, "LIFECYCLE_GENERATION_SEAL_PUBLISH_FAILED", "The Generation seal could not be published atomically.", error);
  }
  return Object.freeze({
    status: "PASS",
    command: "generation-seal",
    reviewDigest: plan.reviewDigest,
    sealDigest: sealManifest.digest,
    profilePath,
    sealManifestPath,
  });
}

export async function verifyGenerationOnboarding({
  releaseRoot,
  releaseDigest,
  profileFile,
  env = process.env,
}) {
  const verifiedReleaseRoot = await requireSecureDirectory(releaseRoot, {
    code: "LIFECYCLE_GENERATION_RELEASE_INVALID",
    label: "release root",
  });
  if (!SHA256_PATTERN.test(String(releaseDigest || ""))) {
    throw onboardingError(12, "LIFECYCLE_GENERATION_RELEASE_INVALID", "The verified release digest is invalid.");
  }
  const verifiedProfilePath = requireExternalFilePath(profileFile, verifiedReleaseRoot, "profile file");
  const profileDocument = await readJsonDocument(verifiedProfilePath, {
    exitCode: 12,
    code: "LIFECYCLE_GENERATION_PROFILE_INVALID",
  });
  const profileRoot = await requireSecureDirectory(path.dirname(verifiedProfilePath), {
    code: "LIFECYCLE_GENERATION_PROFILE_INVALID",
    label: "profile root",
  });
  if (path.basename(verifiedProfilePath) !== "generation-profile.json") {
    throw onboardingError(12, "LIFECYCLE_GENERATION_PROFILE_INVALID", "The Generation profile filename is invalid.");
  }
  const sealDocument = await readJsonDocument(path.join(profileRoot, "seal-manifest.json"), {
    exitCode: 12,
    code: "LIFECYCLE_GENERATION_SEAL_INVALID",
  });
  const seal = validateSealManifest(sealDocument.value, {
    releaseDigest,
    profileSha256: profileDocument.sha256,
  });
  const verifiedBindingMacKey = validateBindingMacKey(
    typeof env?.INTRANET_BINDING_MAC_KEY === "string" ? env.INTRANET_BINDING_MAC_KEY : "",
    [seal.releaseDigest, seal.reviewDigest, seal.generationProfileDigest, seal.targetPolicyDigest],
  );
  validateSealManifestMac(seal, verifiedBindingMacKey);
  const profile = validateSealedProfile(profileDocument.value);
  const targetPolicyDigest = digest({
    schemaVersion: "intranet-target-capability-policy.v1",
    generationProfileDigest: profile.generationProfile.digest,
    targetBinding: targetCapabilityPolicy(profile.targetBinding),
  });
  if (
    seal.generationProfileDigest !== profile.generationProfile.digest
    || seal.targetPolicyDigest !== targetPolicyDigest
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_SEAL_INVALID", "The Generation seal profile lineage is invalid.");
  const installedToolchain = await readFrozenToolchain(verifiedReleaseRoot);
  const installedSeedBundle = await readFrozenSeedBundle(verifiedReleaseRoot);
  if (canonicalJson(profile.targetBinding.seedBundle) !== canonicalJson(installedSeedBundle)) {
    throw onboardingError(12, "LIFECYCLE_GENERATION_PLAN_RELEASE_DRIFT", "The Generation profile seed bundle no longer matches the verified installation.");
  }
  let reviewedPlanPayload = {
    schemaVersion: PLAN_SCHEMA,
    assuranceClass: "operator-reviewed-contract",
    controlDeclarations: isolationControlDeclarations(),
    releaseDigest,
    provider: profile.provider,
    model: profile.model,
    generationProfile: omitKeys(profile.generationProfile, ["digest", "reviewStatus"]),
    targetBinding: omitKeys(profile.targetBinding, [
      "digest", "isolationContractAttestation", "modelEndpointReceipt", "networkReceipt",
      "reviewStatus", "secretIsolationReceipt", "seedBundle",
    ]),
    seedBundle: installedSeedBundle,
    toolchain: installedToolchain,
    generationProfileDigest: profile.generationProfile.digest,
    targetPolicyDigest,
  };
  if (digest(reviewedPlanPayload) !== seal.reviewDigest) {
    const legacyToolchain = await readFrozenToolchain(verifiedReleaseRoot, { includeLegacy: true });
    const legacyReviewedPlanPayload = { ...reviewedPlanPayload, toolchain: legacyToolchain };
    if (digest(legacyReviewedPlanPayload) !== seal.reviewDigest) {
      throw onboardingError(12, "LIFECYCLE_GENERATION_SEAL_INVALID", "The Generation seal review lineage is invalid.");
    }
    reviewedPlanPayload = legacyReviewedPlanPayload;
  }
  const attestationDocument = await readReferencedDocument(
    profileRoot,
    profile.targetBinding.isolationContractAttestation,
    "LIFECYCLE_GENERATION_ISOLATION_ATTESTATION_INVALID",
  );
  const endpointDocument = await readReferencedDocument(
    profileRoot,
    profile.targetBinding.modelEndpointReceipt,
    "LIFECYCLE_GENERATION_ENDPOINT_RECEIPT_INVALID",
  );
  assertSameReference(
    seal.receipts.isolationContractAttestation,
    profile.targetBinding.isolationContractAttestation,
    "LIFECYCLE_GENERATION_SEAL_INVALID",
  );
  assertSameReference(
    seal.receipts.modelEndpoint,
    profile.targetBinding.modelEndpointReceipt,
    "LIFECYCLE_GENERATION_SEAL_INVALID",
  );
  assertSameReference(
    seal.receipts.networkPolicy,
    profile.targetBinding.networkReceipt,
    "LIFECYCLE_GENERATION_SEAL_INVALID",
  );
  assertSameReference(
    seal.receipts.secretIsolation,
    profile.targetBinding.secretIsolationReceipt,
    "LIFECYCLE_GENERATION_SEAL_INVALID",
  );
  const planEvidence = {
    assuranceClass: "operator-reviewed-contract",
    controlDeclarations: isolationControlDeclarations(),
    releaseDigest,
    reviewDigest: seal.reviewDigest,
    generationProfileDigest: profile.generationProfile.digest,
    targetPolicyDigest,
    toolchain: reviewedPlanPayload.toolchain,
    targetBinding: targetCapabilityPolicy(profile.targetBinding),
    generationProfile: profile.generationProfile,
  };
  const bindingValues = await bindReferencedValues({
    plan: planEvidence,
    env,
    verifiedBindingMacKey,
  });
  validateIsolationContractAttestation(attestationDocument.value, {
    bindingValues,
    plan: planEvidence,
  });
  validateEndpointReceipt(endpointDocument.value, {
    profile,
    targetPolicyDigest,
    bindingValues,
  });
  await verifyNetworkReceipt({
    profileRoot,
    profile,
    targetPolicyDigest,
    bindingValues,
  });
  await verifySecretIsolationReceipt({ profileRoot, profile, targetPolicyDigest });
  const networkDocument = profile.targetBinding.networkReceipt === null
    ? null
    : await readReferencedDocument(
      profileRoot,
      profile.targetBinding.networkReceipt,
      "LIFECYCLE_GENERATION_NETWORK_RECEIPT_INVALID",
    );
  const secretDocument = profile.targetBinding.secretIsolationReceipt === null
    ? null
    : await readReferencedDocument(
      profileRoot,
      profile.targetBinding.secretIsolationReceipt,
      "LIFECYCLE_GENERATION_SECRET_RECEIPT_INVALID",
    );
  await verifyExistingSeal({
    publishedRoot: profileRoot,
    documents: sealInventoryDocuments({
      isolationAttestationDocument: observedDocument(
        profile.targetBinding.isolationContractAttestation.path,
        attestationDocument,
      ),
      profileDocument: observedDocument("generation-profile.json", profileDocument),
      receiptDocuments: {
        modelEndpoint: observedDocument(profile.targetBinding.modelEndpointReceipt.path, endpointDocument),
        networkPolicy: networkDocument === null
          ? null
          : observedDocument(profile.targetBinding.networkReceipt.path, networkDocument),
        secretIsolation: secretDocument === null
          ? null
          : observedDocument(profile.targetBinding.secretIsolationReceipt.path, secretDocument),
      },
      sealManifestDocument: observedDocument("seal-manifest.json", sealDocument),
    }),
  });
  const result = {
    status: "PASS",
    command: "generation-verify",
    releaseDigest,
    reviewDigest: seal.reviewDigest,
    sealDigest: seal.digest,
    profileSha256: profileDocument.sha256,
    attestationPayloadDigest: attestationDocument.value.payloadDigest,
    verificationMode: "local-schema-digest-hmac-binding-anti-drift",
    osVerificationExecuted: false,
  };
  Object.defineProperties(result, {
    verifiedProfile: {
      enumerable: false,
      value: Object.freeze(clone(profile)),
    },
    verifiedSeal: {
      enumerable: false,
      value: Object.freeze(clone(seal)),
    },
    verifiedAttestation: {
      enumerable: false,
      value: Object.freeze(clone(attestationDocument.value)),
    },
    verifiedPlanEvidence: {
      enumerable: false,
      value: Object.freeze(clone(planEvidence)),
    },
  });
  return Object.freeze(result);
}

function validateSealedProfile(profile) {
  if (
    !hasExactKeys(profile, ["generationProfile", "model", "provider", "schemaVersion", "targetBinding"])
    || profile.schemaVersion !== "intranet-generation-profile.v3"
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_PROFILE_INVALID", "The sealed Generation profile schema is invalid.");
  const generationProfile = profile.generationProfile;
  const targetBinding = profile.targetBinding;
  if (
    !hasExactKeys(generationProfile, [
      "digest", "id", "projectId", "reviewStatus", "secretRefs", "targetRef", "version",
    ])
    || !hasExactKeys(targetBinding, [
      "baseUrlRef", "bindingMacKeyRef", "browserTransport", "credentialRef", "digest",
      "hostnameApprovalRef", "id", "isolationContractAttestation", "modelEndpointPolicyRef", "modelEndpointReceipt",
      "modelTransport", "networkPolicyRef", "networkReceipt", "reviewStatus",
      "secretIsolationReceipt", "seedBundle", "targetClass", "targetRef", "version",
    ])
    || generationProfile.reviewStatus !== "approved"
    || targetBinding.reviewStatus !== "approved"
    || !validReceiptReference(targetBinding.isolationContractAttestation, false)
    || !validReceiptReference(targetBinding.modelEndpointReceipt, false)
    || !validReceiptReference(targetBinding.networkReceipt, true)
    || !validReceiptReference(targetBinding.secretIsolationReceipt, true)
    || !validFrozenSeedBundle(targetBinding.seedBundle)
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_PROFILE_INVALID", "The sealed Generation profile fields are invalid.");
  validatePlanInput({
    schemaVersion: PLAN_INPUT_SCHEMA,
    provider: profile.provider,
    model: profile.model,
    generationProfile: omitKeys(generationProfile, ["digest", "reviewStatus"]),
    targetBinding: omitKeys(targetBinding, [
      "digest", "isolationContractAttestation", "modelEndpointReceipt", "networkReceipt",
      "reviewStatus", "secretIsolationReceipt", "seedBundle",
    ]),
  });
  if (
    digest(omitKey(generationProfile, "digest")) !== generationProfile.digest
    || digest(omitKey(targetBinding, "digest")) !== targetBinding.digest
    || (targetBinding.targetClass === "neutral-loopback" && targetBinding.networkReceipt !== null)
    || (targetBinding.targetClass === "reviewed-intranet" && targetBinding.networkReceipt === null)
    || (generationProfile.secretRefs.length === 0 && targetBinding.secretIsolationReceipt !== null)
    || (generationProfile.secretRefs.length > 0 && targetBinding.secretIsolationReceipt === null)
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_PROFILE_INVALID", "The sealed Generation profile digest or receipt set is invalid.");
  return clone(profile);
}

function validateSealManifest(seal, { releaseDigest, profileSha256 }) {
  if (
    !hasExactKeys(seal, [
      "digest", "generationProfileDigest", "profile", "receipts", "releaseDigest",
      "payloadMac", "reviewDigest", "schemaVersion", "targetPolicyDigest",
    ])
    || seal.schemaVersion !== SEAL_MANIFEST_SCHEMA
    || !hasExactKeys(seal.profile, ["path", "sha256"])
    || seal.profile.path !== "generation-profile.json"
    || seal.profile.sha256 !== profileSha256
    || !hasExactKeys(seal.receipts, [
      "isolationContractAttestation", "modelEndpoint", "networkPolicy", "secretIsolation",
    ])
    || !validReceiptReference(seal.receipts.isolationContractAttestation, false)
    || !validReceiptReference(seal.receipts.modelEndpoint, false)
    || !validReceiptReference(seal.receipts.networkPolicy, true)
    || !validReceiptReference(seal.receipts.secretIsolation, true)
    || seal.releaseDigest !== releaseDigest
    || !SHA256_PATTERN.test(String(seal.reviewDigest || ""))
    || !SHA256_PATTERN.test(String(seal.generationProfileDigest || ""))
    || !SHA256_PATTERN.test(String(seal.targetPolicyDigest || ""))
    || !SHA256_PATTERN.test(String(seal.digest || ""))
    || !SHA256_PATTERN.test(String(seal.payloadMac || ""))
    || digest(omitKeys(seal, ["digest", "payloadMac"])) !== seal.digest
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_SEAL_INVALID", "The Generation seal manifest is invalid.");
  return clone(seal);
}

function validateIsolationContractAttestation(attestation, { plan, bindingValues }) {
  const payloadKeys = [
    "assuranceClass", "capabilityBindings", "controlDeclarations", "generationProfileDigest",
    "planReviewDigest", "policyRefs", "releaseDigest", "review", "schemaVersion",
    "targetPolicyDigest", "toolchain",
  ];
  if (
    !hasExactKeys(attestation, [...payloadKeys, "payloadDigest", "payloadMac"])
    || !hasExactKeys(attestation?.capabilityBindings, [
      "baseUrlMac", "browserProxyMac", "gatewayUrlMac", "httpProxyMac", "httpsProxyMac",
      "hostnameApprovalMac", "modelEndpointHostMac", "noProxyMac", "nodeExtraCaCertIdentityMac",
      "opencodeAuthContentMac",
    ])
    || !hasExactKeys(attestation?.policyRefs, ["modelEndpointPolicyRef", "networkPolicyRef"])
    || !hasExactKeys(attestation?.review, ["confirmedReviewDigest"])
    || attestation.schemaVersion !== ISOLATION_ATTESTATION_SCHEMA
    || attestation.assuranceClass !== plan.assuranceClass
    || attestation.releaseDigest !== plan.releaseDigest
    || attestation.planReviewDigest !== plan.reviewDigest
    || attestation.generationProfileDigest !== plan.generationProfileDigest
    || attestation.targetPolicyDigest !== plan.targetPolicyDigest
    || canonicalJson(attestation.toolchain) !== canonicalJson(plan.toolchain)
    || canonicalJson(attestation.controlDeclarations) !== canonicalJson(plan.controlDeclarations)
    || canonicalJson(attestation.capabilityBindings) !== canonicalJson(bindingValues.capabilityBindings)
    || canonicalJson(attestation.policyRefs) !== canonicalJson({
      networkPolicyRef: plan.targetBinding.networkPolicyRef,
      modelEndpointPolicyRef: plan.targetBinding.modelEndpointPolicyRef,
    })
    || attestation.review.confirmedReviewDigest !== plan.reviewDigest
    || !SHA256_PATTERN.test(String(attestation.payloadDigest || ""))
    || !SHA256_PATTERN.test(String(attestation.payloadMac || ""))
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_ISOLATION_ATTESTATION_INVALID", "The reviewed Generation isolation contract attestation is invalid.");
  const payload = Object.fromEntries(payloadKeys.map((key) => [key, attestation[key]]));
  const expectedMac = isolationAttestationMac(
    bindingValues.bindingMacKey,
    { ...payload, payloadDigest: attestation.payloadDigest },
  );
  if (
    digest(payload) !== attestation.payloadDigest
    || !timingSafeHexEqual(expectedMac, attestation.payloadMac)
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_ISOLATION_ATTESTATION_INVALID", "The reviewed Generation isolation contract attestation failed anti-drift verification.");
}

function validateEndpointReceipt(receipt, { profile, targetPolicyDigest, bindingValues }) {
  if (
    !hasExactKeys(receipt, [
      "credentialRef", "endpointHostMac", "gatewayUrlMac", "generationProfileDigest", "model",
      "policyRef", "provider", "schemaVersion", "status", "targetPolicyDigest", "verificationScope",
    ])
    || receipt.schemaVersion !== "intranet-model-endpoint-receipt.v1"
    || receipt.status !== "operator-reviewed-contract"
    || receipt.verificationScope !== "local-structure-and-binding-only"
    || receipt.generationProfileDigest !== profile.generationProfile.digest
    || receipt.targetPolicyDigest !== targetPolicyDigest
    || receipt.provider !== profile.provider
    || receipt.model !== profile.model
    || canonicalJson(receipt.credentialRef) !== canonicalJson(profile.targetBinding.credentialRef)
    || canonicalJson(receipt.policyRef) !== canonicalJson(profile.targetBinding.modelEndpointPolicyRef)
    || receipt.endpointHostMac !== capabilityValueMac(
      bindingValues.bindingMacKey,
      "modelEndpointHost",
      bindingValues.endpointHost,
    )
    || receipt.gatewayUrlMac !== (bindingValues.gatewayUrl === null
      ? null
      : capabilityValueMac(bindingValues.bindingMacKey, "modelGatewayUrl", bindingValues.gatewayUrl))
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_ENDPOINT_RECEIPT_INVALID", "The Generation model-endpoint receipt is invalid.");
}

async function verifyNetworkReceipt({ profileRoot, profile, targetPolicyDigest, bindingValues }) {
  const reference = profile.targetBinding.networkReceipt;
  if (reference === null) return;
  const document = await readReferencedDocument(
    profileRoot,
    reference,
    "LIFECYCLE_GENERATION_NETWORK_RECEIPT_INVALID",
  );
  const receipt = document.value;
  if (
    !hasExactKeys(receipt, [
      "baseUrlMac", "generationProfileDigest", "hostnameApprovalMac", "hostnameApprovalMode",
      "policyRef", "schemaVersion", "status",
      "targetClass", "targetPolicyDigest", "targetRef", "verificationScope",
    ])
    || receipt.schemaVersion !== "intranet-network-policy-receipt.v2"
    || receipt.status !== "operator-reviewed-contract"
    || receipt.verificationScope !== "local-structure-and-binding-only"
    || receipt.generationProfileDigest !== profile.generationProfile.digest
    || receipt.targetPolicyDigest !== targetPolicyDigest
    || receipt.targetClass !== profile.targetBinding.targetClass
    || canonicalJson(receipt.targetRef) !== canonicalJson(profile.targetBinding.targetRef)
    || canonicalJson(receipt.policyRef) !== canonicalJson(profile.targetBinding.networkPolicyRef)
    || receipt.baseUrlMac !== capabilityValueMac(bindingValues.bindingMacKey, "baseUrl", bindingValues.baseUrl)
    || receipt.hostnameApprovalMode !== bindingValues.hostnameApproval?.mode
    || receipt.hostnameApprovalMac !== bindingValues.hostnameApproval?.valueMac
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_NETWORK_RECEIPT_INVALID", "The Generation network-policy receipt is invalid.");
}

async function verifySecretIsolationReceipt({ profileRoot, profile, targetPolicyDigest }) {
  const reference = profile.targetBinding.secretIsolationReceipt;
  if (reference === null) return;
  const document = await readReferencedDocument(
    profileRoot,
    reference,
    "LIFECYCLE_GENERATION_SECRET_RECEIPT_INVALID",
  );
  const receipt = document.value;
  if (
    !hasExactKeys(receipt, [
      "accessMode", "controls", "generationProfileDigest", "schemaVersion", "secretRefs",
      "status", "targetPolicyDigest", "targetRef", "verificationScope",
    ])
    || receipt.schemaVersion !== "intranet-secret-isolation-receipt.v1"
    || receipt.status !== "operator-reviewed-contract"
    || receipt.verificationScope !== "local-structure-and-binding-only"
    || receipt.generationProfileDigest !== profile.generationProfile.digest
    || receipt.targetPolicyDigest !== targetPolicyDigest
    || canonicalJson(receipt.targetRef) !== canonicalJson(profile.targetBinding.targetRef)
    || canonicalJson(receipt.secretRefs) !== canonicalJson(profile.generationProfile.secretRefs)
    || receipt.accessMode !== "out-of-band/preauthenticated"
    || canonicalJson(receipt.controls) !== canonicalJson({
      modelPromptAccessToRawValues: false,
      mcpAccessToRawValues: false,
      runtimePassesRawValuesToChildren: false,
      runtimeReadsForExfiltrationGuardOnly: true,
    })
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_SECRET_RECEIPT_INVALID", "The Generation secret-isolation receipt is invalid.");
}

function targetCapabilityPolicy(targetBinding) {
  return {
    id: targetBinding.id,
    version: targetBinding.version,
    reviewStatus: targetBinding.reviewStatus,
    targetClass: targetBinding.targetClass,
    targetRef: clone(targetBinding.targetRef),
    baseUrlRef: targetBinding.baseUrlRef,
    hostnameApprovalRef: targetBinding.hostnameApprovalRef,
    bindingMacKeyRef: targetBinding.bindingMacKeyRef,
    credentialRef: clone(targetBinding.credentialRef),
    seedBundle: clone(targetBinding.seedBundle),
    modelTransport: clone(targetBinding.modelTransport),
    browserTransport: clone(targetBinding.browserTransport),
    networkPolicyRef: clone(targetBinding.networkPolicyRef),
    modelEndpointPolicyRef: clone(targetBinding.modelEndpointPolicyRef),
  };
}

async function readReferencedDocument(root, reference, code) {
  if (!validReceiptReference(reference, false)) {
    throw onboardingError(12, code, "A Generation receipt reference is invalid.");
  }
  const bytes = await readBytesInside(root, reference.path, { exitCode: 12, code });
  if (rawDigest(bytes) !== reference.sha256) {
    throw onboardingError(12, code, "A Generation receipt digest is invalid.");
  }
  try {
    return Object.freeze({ value: JSON.parse(bytes.toString("utf8")), bytes, sha256: reference.sha256 });
  } catch (error) {
    throw onboardingError(12, code, "A Generation receipt is invalid JSON.", error);
  }
}

function assertSameReference(left, right, code) {
  if (canonicalJson(left) !== canonicalJson(right)) {
    throw onboardingError(12, code, "A Generation receipt reference is not bound to the seal.");
  }
}

function validatePlanDocument(plan, releaseDigest) {
  if (!hasExactKeys(plan, [
    "assuranceClass", "controlDeclarations", "generationProfile", "generationProfileDigest",
    "model", "provider", "releaseDigest", "reviewDigest", "schemaVersion", "seedBundle",
    "targetBinding", "targetPolicyDigest", "toolchain",
  ]) || plan.schemaVersion !== PLAN_SCHEMA) {
    throw onboardingError(12, "LIFECYCLE_GENERATION_PLAN_INVALID", "The Generation plan schema is invalid.");
  }
  validatePlanInput({
    schemaVersion: PLAN_INPUT_SCHEMA,
    provider: plan.provider,
    model: plan.model,
    generationProfile: plan.generationProfile,
    targetBinding: plan.targetBinding,
  });
  if (
    plan.releaseDigest !== releaseDigest
    || plan.assuranceClass !== "operator-reviewed-contract"
    || canonicalJson(plan.controlDeclarations) !== canonicalJson(isolationControlDeclarations())
    || !SHA256_PATTERN.test(String(plan.generationProfileDigest || ""))
    || !SHA256_PATTERN.test(String(plan.targetPolicyDigest || ""))
    || !SHA256_PATTERN.test(String(plan.reviewDigest || ""))
    || !validFrozenToolchain(plan.toolchain)
    || !validFrozenSeedBundle(plan.seedBundle)
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_PLAN_INVALID", "The Generation plan identity is invalid.");
  const generationProfileDigest = digest({
    ...clone(plan.generationProfile),
    reviewStatus: "approved",
  });
  const targetPolicyDigest = digest({
    schemaVersion: "intranet-target-capability-policy.v1",
    generationProfileDigest,
    targetBinding: {
      ...clone(plan.targetBinding),
      reviewStatus: "approved",
      seedBundle: clone(plan.seedBundle),
    },
  });
  if (
    generationProfileDigest !== plan.generationProfileDigest
    || targetPolicyDigest !== plan.targetPolicyDigest
    || digest(omitKey(plan, "reviewDigest")) !== plan.reviewDigest
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_PLAN_INVALID", "The Generation plan digest is invalid.");
  return clone(plan);
}

async function bindReferencedValues({ plan, env, verifiedBindingMacKey = null }) {
  const binding = plan.targetBinding;
  const baseUrl = binding.targetClass === "runtime-configurable"
    ? null
    : requireEnvironmentValue(env, binding.baseUrlRef, "LIFECYCLE_GENERATION_BASE_URL_MISSING");
  const baseUrlHostname = baseUrl === null ? null : validateBaseUrl(baseUrl, binding.targetClass);
  const configuredBindingMacKey = requireEnvironmentValue(
    env,
    binding.bindingMacKeyRef,
    "LIFECYCLE_GENERATION_BINDING_KEY_MISSING",
    false,
  );
  if (verifiedBindingMacKey !== null && configuredBindingMacKey !== verifiedBindingMacKey) {
    throw onboardingError(10, "LIFECYCLE_GENERATION_BINDING_KEY_INVALID", "The Generation binding key changed during verification.");
  }
  const bindingMacKey = validateBindingMacKey(configuredBindingMacKey, [
      plan.releaseDigest,
      plan.reviewDigest,
      plan.generationProfileDigest,
      plan.targetPolicyDigest,
      ...Object.values(plan.toolchain || {}).filter((value) => SHA256_PATTERN.test(String(value || ""))),
  ]);
  const hostnameApproval = bindTargetHostnameApproval({
    baseUrlHostname,
    bindingMacKey,
    env,
    reference: binding.hostnameApprovalRef,
    targetClass: binding.targetClass,
  });
  const endpointHost = requireEnvironmentValue(
    env,
    binding.modelTransport.endpointHostRef,
    "LIFECYCLE_GENERATION_ENDPOINT_HOST_MISSING",
  );
  if (!isValidEndpointHost(endpointHost)) {
    throw onboardingError(10, "LIFECYCLE_GENERATION_ENDPOINT_HOST_INVALID", "The Generation endpoint host is invalid.");
  }
  const gatewayUrl = binding.modelTransport.gatewayUrlRef === null
    ? null
    : requireEnvironmentValue(env, binding.modelTransport.gatewayUrlRef, "LIFECYCLE_GENERATION_GATEWAY_URL_MISSING");
  if (gatewayUrl !== null) validateGatewayUrl(gatewayUrl);
  const referencedValue = (reference, code) => reference === null
    ? null
    : requireEnvironmentValue(env, reference, code, false);
  const httpProxy = referencedValue(binding.modelTransport.httpProxyRef, "LIFECYCLE_GENERATION_HTTP_PROXY_MISSING");
  const httpsProxy = referencedValue(binding.modelTransport.httpsProxyRef, "LIFECYCLE_GENERATION_HTTPS_PROXY_MISSING");
  const noProxy = referencedValue(binding.modelTransport.noProxyRef, "LIFECYCLE_GENERATION_NO_PROXY_MISSING");
  const browserProxy = referencedValue(binding.browserTransport.proxyRef, "LIFECYCLE_GENERATION_BROWSER_PROXY_MISSING");
  for (const proxy of [httpProxy, httpsProxy, browserProxy].filter((value) => value !== null)) {
    validateProxyUrl(proxy);
  }
  if (noProxy !== null) validateNoProxy(noProxy);
  const authContent = requireEnvironmentValue(env, "OPENCODE_AUTH_CONTENT", "LIFECYCLE_GENERATION_AUTH_CONTENT_MISSING", false);
  const authReview = validateAuthContent(authContent);
  let nodeExtraCaCertIdentity = null;
  let nodeExtraCaCertPath = null;
  let nodeExtraCaCertSource = null;
  if (binding.modelTransport.nodeExtraCaCertRef !== null) {
    const caPath = requireEnvironmentValue(
      env,
      binding.modelTransport.nodeExtraCaCertRef,
      "LIFECYCLE_GENERATION_CA_CERT_MISSING",
    );
    const caBytes = await readSecureBoundedFile(caPath, {
      exitCode: 10,
      code: "LIFECYCLE_GENERATION_CA_CERT_INVALID",
      maximumBytes: 4 * 1024 * 1024,
    });
    validatePemCertificates(caBytes);
    nodeExtraCaCertPath = caPath;
    nodeExtraCaCertSource = caBytes.toString("utf8");
    nodeExtraCaCertIdentity = Object.freeze({ bytes: caBytes.length, sha256: rawDigest(caBytes) });
  }
  const valueMac = (value, label) => value === null
    ? null
    : capabilityValueMac(bindingMacKey, label, value);
  const capabilityBindings = Object.freeze({
    baseUrlMac: valueMac(baseUrl, "baseUrl"),
    hostnameApprovalMac: hostnameApproval?.valueMac ?? null,
    modelEndpointHostMac: valueMac(endpointHost, "modelEndpointHost"),
    gatewayUrlMac: valueMac(gatewayUrl, "modelGatewayUrl"),
    httpProxyMac: valueMac(httpProxy, "modelHttpProxy"),
    httpsProxyMac: valueMac(httpsProxy, "modelHttpsProxy"),
    noProxyMac: valueMac(noProxy, "modelNoProxy"),
    nodeExtraCaCertIdentityMac: valueMac(nodeExtraCaCertIdentity, "nodeExtraCaCertIdentity"),
    browserProxyMac: valueMac(browserProxy, "browserProxy"),
    opencodeAuthContentMac: valueMac(authContent, "opencodeAuthContent"),
  });
  return Object.freeze({
    authContent,
    baseUrl,
    bindingMacKey,
    browserProxy,
    capabilityBindings,
    endpointHost,
    hostnameApproval,
    gatewayUrl,
    httpProxy,
    httpsProxy,
    noProxy,
    nodeExtraCaCertIdentity,
    sensitiveValues: Object.freeze([
      bindingMacKey,
      baseUrl,
      hostnameApproval?.source,
      hostnameApproval?.value,
      endpointHost,
      gatewayUrl,
      httpProxy,
      httpsProxy,
      noProxy,
      browserProxy,
      nodeExtraCaCertPath,
      nodeExtraCaCertSource,
      authContent,
      ...authReview.sensitiveValues,
    ].filter((value) => typeof value === "string" && value.length >= 4)),
  });
}

function requireEnvironmentValue(env, reference, code, trim = true) {
  const raw = typeof env?.[reference] === "string" ? env[reference] : "";
  const value = trim ? raw.trim() : raw;
  if (!value) throw onboardingError(10, code, "A required Generation environment reference is unresolved.");
  return value;
}

function validateBindingMacKey(value, publicDigests) {
  if (
    typeof value !== "string"
    || Buffer.byteLength(value, "utf8") < 32
    || Buffer.byteLength(value, "utf8") > 1024
    || /[\u0000\r\n]/u.test(value)
    || new Set(value).size < 8
    || publicDigests.includes(value)
  ) throw onboardingError(10, "LIFECYCLE_GENERATION_BINDING_KEY_INVALID", "The Generation binding key is invalid.");
  return value;
}

async function readSecureBoundedFile(filePath, { exitCode, code, maximumBytes }) {
  try {
    return await readStableRegularFile(requireAbsolutePath(filePath, "trusted file"), {
      minimumBytes: 1,
      maximumBytes,
    });
  } catch (error) {
    if (error instanceof GenerationOnboardingError && error.code === "LIFECYCLE_GENERATION_ARGUMENT_INVALID") {
      throw onboardingError(exitCode, code, "A trusted Generation file is unavailable or unsafe.", error);
    }
    if (error instanceof GenerationOnboardingError) throw error;
    throw onboardingError(exitCode, code, "A trusted Generation file is unavailable or unsafe.", error);
  }
}

function validateAuthContent(value) {
  if (Buffer.byteLength(value, "utf8") > 256 * 1024 || /[\u0000]/u.test(value)) {
    throw onboardingError(10, "LIFECYCLE_GENERATION_AUTH_CONTENT_INVALID", "The OpenCode auth content is invalid.");
  }
  try {
    const parsed = JSON.parse(value);
    if (!isPlainObject(parsed) || Object.keys(parsed).length === 0) {
      throw new Error("auth content must be a non-empty object");
    }
    assertPlainJsonTree(parsed, 0);
    return Object.freeze({
      sensitiveValues: Object.freeze(collectSensitiveJsonScalars(parsed)),
    });
  } catch (error) {
    if (error instanceof GenerationOnboardingError) throw error;
    throw onboardingError(10, "LIFECYCLE_GENERATION_AUTH_CONTENT_INVALID", "The OpenCode auth content is invalid.", error);
  }
}

function assertPlainJsonTree(value, depth) {
  if (depth > 32) throw new Error("auth content nesting is too deep");
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number" && Number.isFinite(value)) return;
  if (Array.isArray(value)) {
    if (value.length > 4096) throw new Error("auth content array is too large");
    for (const entry of value) assertPlainJsonTree(entry, depth + 1);
    return;
  }
  if (!isPlainObject(value) || Object.keys(value).length > 4096) {
    throw new Error("auth content must contain plain JSON values");
  }
  for (const entry of Object.values(value)) assertPlainJsonTree(entry, depth + 1);
}

function collectSensitiveJsonScalars(value, key = "", output = [], sensitiveContext = false) {
  const nextSensitiveContext = sensitiveContext
    || /(?:authorization|credential|password|secret|token|(?:^|[_-])key|apikey|api_key)/iu.test(key);
  if (Array.isArray(value)) {
    for (const entry of value) collectSensitiveJsonScalars(entry, key, output, nextSensitiveContext);
    return output;
  }
  if (isPlainObject(value)) {
    for (const [childKey, entry] of Object.entries(value)) {
      collectSensitiveJsonScalars(entry, childKey, output, nextSensitiveContext);
    }
    return output;
  }
  if (
    nextSensitiveContext
    && ["string", "number", "boolean"].includes(typeof value)
    && String(value).length >= 8
  ) output.push(String(value));
  return output;
}

function validateBaseUrl(value, targetClass) {
  let url;
  try {
    url = new URL(value);
  } catch (error) {
    throw onboardingError(10, "LIFECYCLE_GENERATION_BASE_URL_INVALID", "The Generation base URL is invalid.", error);
  }
  if (
    !["http:", "https:"].includes(url.protocol)
    || !url.hostname
    || url.username
    || url.password
    || url.hash
    || url.search
  ) throw onboardingError(10, "LIFECYCLE_GENERATION_BASE_URL_INVALID", "The Generation base URL is invalid.");
  const hostname = normalizeTargetHostname(url.hostname);
  if (hostname === null) {
    throw onboardingError(10, "LIFECYCLE_GENERATION_BASE_URL_INVALID", "The Generation base URL hostname is invalid.");
  }
  if (targetClass === "neutral-loopback" && !["127.0.0.1", "::1", "localhost"].includes(hostname)) {
    throw onboardingError(10, "LIFECYCLE_GENERATION_BASE_URL_NOT_LOOPBACK", "The neutral Generation base URL is not loopback.");
  }
  return hostname;
}

function bindTargetHostnameApproval({
  baseUrlHostname,
  bindingMacKey,
  env,
  reference,
  targetClass,
}) {
  if (["runtime-configurable", "neutral-loopback"].includes(targetClass)) return null;
  const source = requireEnvironmentValue(
    env,
    reference,
    "LIFECYCLE_GENERATION_HOST_APPROVAL_MISSING",
  );
  const separator = source.indexOf(":");
  const form = separator < 0 ? "" : source.slice(0, separator);
  const candidate = separator < 0 ? "" : source.slice(separator + 1);
  const value = normalizeTargetHostname(candidate);
  const isSuffix = form === "suffix";
  if (
    !["exact", "suffix"].includes(form)
    || value === null
    || (isSuffix && (isIP(value) !== 0 || !value.includes(".")))
  ) {
    throw onboardingError(
      10,
      "LIFECYCLE_GENERATION_HOST_APPROVAL_INVALID",
      "The reviewed Generation target hostname approval is invalid.",
    );
  }
  const matches = form === "exact"
    ? baseUrlHostname === value
    : baseUrlHostname === value || baseUrlHostname.endsWith(`.${value}`);
  if (!matches) {
    throw onboardingError(
      10,
      "LIFECYCLE_GENERATION_HOST_APPROVAL_MISMATCH",
      "The reviewed Generation target hostname is outside the operator-approved rule.",
    );
  }
  const mode = form === "exact" ? "exact-hostname" : "dns-suffix";
  return Object.freeze({
    mode,
    source,
    value,
    valueMac: capabilityValueMac(bindingMacKey, "targetHostnameApproval", { mode, value }),
  });
}

function normalizeTargetHostname(value) {
  const hostname = String(value || "").toLowerCase().replace(/^\[|\]$/gu, "");
  if (!hostname || hostname.length > 253 || hostname.endsWith(".")) return null;
  if (isIP(hostname) !== 0) return hostname;
  return hostname.split(".").every((label) => (
    label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(label)
  )) ? hostname : null;
}

function isValidEndpointHost(value) {
  const host = String(value || "").trim().toLowerCase();
  if (!host || host.length > 253 || /[\s/:?#@\[\]]/u.test(host)) return false;
  try {
    const parsed = new URL(`https://${host}`);
    return parsed.hostname.toLowerCase() === host && parsed.pathname === "/";
  } catch {
    return false;
  }
}

function validateGatewayUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch (error) {
    throw onboardingError(10, "LIFECYCLE_GENERATION_GATEWAY_URL_INVALID", "The Generation gateway URL is invalid.", error);
  }
  if (
    !["http:", "https:"].includes(url.protocol)
    || !url.hostname
    || url.username
    || url.password
    || url.hash
    || url.search
  ) throw onboardingError(10, "LIFECYCLE_GENERATION_GATEWAY_URL_INVALID", "The Generation gateway URL is invalid.");
}

function validateProxyUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch (error) {
    throw onboardingError(10, "LIFECYCLE_GENERATION_PROXY_URL_INVALID", "A Generation proxy URL is invalid.", error);
  }
  if (
    !["http:", "https:"].includes(url.protocol)
    || !url.hostname
    || url.username
    || url.password
    || url.hash
    || url.search
    || (url.pathname && url.pathname !== "/")
  ) throw onboardingError(10, "LIFECYCLE_GENERATION_PROXY_URL_INVALID", "A Generation proxy URL is invalid.");
}

function validateNoProxy(value) {
  if (
    Buffer.byteLength(value, "utf8") > 4096
    || /[\u0000\r\n]/u.test(value)
    || value.split(",").some((entry) => !entry.trim() || entry.trim() === "*")
  ) throw onboardingError(10, "LIFECYCLE_GENERATION_NO_PROXY_INVALID", "The Generation NO_PROXY value is invalid.");
}

function validatePemCertificates(bytes) {
  const source = bytes.toString("utf8");
  if (/PRIVATE KEY/iu.test(source)) {
    throw onboardingError(10, "LIFECYCLE_GENERATION_CA_CERT_INVALID", "The Generation CA certificate bundle is invalid.");
  }
  const blocks = source.match(/-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----/gu) || [];
  if (blocks.length === 0 || blocks.reduce((text, block) => text.replace(block, ""), source).trim()) {
    throw onboardingError(10, "LIFECYCLE_GENERATION_CA_CERT_INVALID", "The Generation CA certificate bundle is invalid.");
  }
}

function isolationControlDeclarations() {
  return Object.freeze({
    filesystemBoundary: "runtime-stage-contract-reviewed",
    networkBoundary: "deployment-policy-contract-reviewed",
    childEnvironment: "allowlist-contract-reviewed",
    targetSecrets: "out-of-band-contract-reviewed",
  });
}

function isolationAttestationMac(key, payload) {
  return createHmac("sha256", key).update(canonicalJson({
    schemaVersion: "intranet-execution-isolation-contract-attestation-mac.v1",
    purpose: "isolationContractAttestation",
    payload,
  })).digest("hex");
}

function sealManifestMac(key, payload) {
  return createHmac("sha256", key).update(canonicalJson({
    schemaVersion: "intranet-generation-onboarding-seal-mac.v1",
    purpose: "generationOnboardingSeal",
    payload,
  })).digest("hex");
}

function validateSealManifestMac(seal, key) {
  const signedPayload = omitKey(seal, "payloadMac");
  if (!timingSafeHexEqual(sealManifestMac(key, signedPayload), seal.payloadMac)) {
    throw onboardingError(12, "LIFECYCLE_GENERATION_SEAL_INVALID", "The Generation seal failed anti-drift verification.");
  }
}

function timingSafeHexEqual(left, right) {
  if (!SHA256_PATTERN.test(String(left || "")) || !SHA256_PATTERN.test(String(right || ""))) return false;
  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

function capabilityValueMac(key, label, value) {
  return createHmac("sha256", key).update(canonicalJson({
    schemaVersion: "intranet-opencode-capability-value.v1",
    label,
    value,
  })).digest("hex");
}

function jsonDocument(relativePath, value, { canonical = false } = {}) {
  const source = canonical ? canonicalJson(value) : JSON.stringify(value, null, 2);
  const bytes = Buffer.from(`${source}\n`, "utf8");
  return Object.freeze({ path: relativePath, bytes, sha256: rawDigest(bytes) });
}

function observedDocument(relativePath, document) {
  return Object.freeze({
    path: relativePath,
    bytes: document.bytes,
    sha256: document.sha256,
  });
}

function sealInventoryDocuments({
  isolationAttestationDocument,
  profileDocument,
  receiptDocuments,
  sealManifestDocument,
}) {
  return [
    isolationAttestationDocument,
    ...Object.values(receiptDocuments).filter(Boolean),
    profileDocument,
    sealManifestDocument,
  ];
}

function assertNoSensitiveOutput(documents, sensitiveValues) {
  const sources = documents.map(({ bytes }) => bytes.toString("utf8"));
  for (const value of new Set(sensitiveValues)) {
    if (sources.some((source) => source.includes(value))) {
      throw onboardingError(
        14,
        "LIFECYCLE_GENERATION_SENSITIVE_OUTPUT_BLOCKED",
        "A Generation artifact would expose a deployment value.",
      );
    }
  }
}

async function verifyExistingSeal({ publishedRoot, documents }) {
  await verifyPublishedInventory(
    publishedRoot,
    documents,
    "LIFECYCLE_GENERATION_SEAL_CONFLICT",
  );
}

async function verifyInitializationInventory({
  destinationRoot,
  destinationIdentity,
  documents,
  planDocument,
  reviewDigest,
}) {
  try {
    await assertRawDirectorySnapshot(destinationRoot, destinationIdentity);
    const expectedDocuments = new Map(documents.map((document) => [document.path, document]));
    const rootEntries = await readdir(destinationRoot, { withFileTypes: true });
    rootEntries.sort((left, right) => left.name.localeCompare(right.name, "en"));
    if (
      rootEntries.length !== expectedDocuments.size + 1
      || rootEntries.map(({ name }) => name).join("\n")
        !== [...expectedDocuments.keys(), "plans"].sort((left, right) => left.localeCompare(right, "en")).join("\n")
    ) throw new Error("initialization root inventory conflict");
    for (const entry of rootEntries) {
      const absolutePath = path.join(destinationRoot, entry.name);
      if (entry.name === "plans") {
        if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error("unsafe plan root");
        await assertSecureDirectoryIdentity(absolutePath, destinationRoot);
        continue;
      }
      const document = expectedDocuments.get(entry.name);
      if (!document || !entry.isFile() || entry.isSymbolicLink()) {
        throw new Error("unsafe initialization document");
      }
      const bytes = await readStableRegularFile(absolutePath, {
        minimumBytes: document.bytes.length,
        maximumBytes: document.bytes.length,
        containingRoot: destinationRoot,
      });
      if (!bytes.equals(document.bytes) || rawDigest(bytes) !== document.sha256) {
        throw new Error("initialization document conflict");
      }
    }
    const planRoot = path.join(destinationRoot, "plans");
    const planRootEntries = await readdir(planRoot, { withFileTypes: true });
    if (
      planRootEntries.length !== 1
      || planRootEntries[0].name !== reviewDigest
      || !planRootEntries[0].isDirectory()
      || planRootEntries[0].isSymbolicLink()
    ) throw new Error("plan root inventory conflict");
    const publishedPlanRoot = path.join(planRoot, reviewDigest);
    await assertSecureDirectoryIdentity(publishedPlanRoot, planRoot);
    const publishedEntries = await readdir(publishedPlanRoot, { withFileTypes: true });
    if (
      publishedEntries.length !== 1
      || publishedEntries[0].name !== planDocument.path
      || !publishedEntries[0].isFile()
      || publishedEntries[0].isSymbolicLink()
    ) throw new Error("published plan inventory conflict");
    const planBytes = await readStableRegularFile(path.join(publishedPlanRoot, planDocument.path), {
      minimumBytes: planDocument.bytes.length,
      maximumBytes: planDocument.bytes.length,
      containingRoot: publishedPlanRoot,
    });
    if (!planBytes.equals(planDocument.bytes) || rawDigest(planBytes) !== planDocument.sha256) {
      throw new Error("published plan conflict");
    }
    await assertRawDirectorySnapshot(destinationRoot, destinationIdentity);
  } catch (error) {
    if (error instanceof GenerationOnboardingError) throw error;
    throw onboardingError(14, "LIFECYCLE_GENERATION_INIT_CONFLICT", "The existing Generation initialization inventory conflicts with the requested choices.", error);
  }
}

async function verifyPublishedInventory(root, documents, code) {
  const expected = new Map(documents.map((document) => [document.path, document]));
  const expectedDirectories = new Set(
    documents.flatMap(({ path: relativePath }) => {
      const segments = relativePath.split("/");
      return segments.slice(0, -1).map((_, index) => segments.slice(0, index + 1).join("/"));
    }),
  );
  const actualFiles = [];
  const actualDirectories = [];
  const visit = async (directory, relativeRoot = "") => {
    let entries;
    try {
      const info = await lstat(directory);
      if (
        !info.isDirectory()
        || info.isSymbolicLink()
        || !pathsEqual(await realpath(directory), directory)
      ) throw new Error("unsafe inventory directory");
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
      throw onboardingError(14, code, "The published Generation inventory is unsafe.", error);
    }
    entries.sort((left, right) => left.name.localeCompare(right.name, "en"));
    for (const entry of entries) {
      const relativePath = relativeRoot ? `${relativeRoot}/${entry.name}` : entry.name;
      if (!isSafeRelativePath(relativePath)) {
        throw onboardingError(14, code, "The published Generation inventory contains an unsafe path.");
      }
      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory() && !entry.isSymbolicLink()) {
        actualDirectories.push(relativePath);
        await visit(absolutePath, relativePath);
        continue;
      }
      if (!entry.isFile() || entry.isSymbolicLink()) {
        throw onboardingError(14, code, "The published Generation inventory contains an unsafe entry.");
      }
      const document = expected.get(relativePath);
      if (!document) {
        throw onboardingError(14, code, "The published Generation inventory contains an extra file.");
      }
      let bytes;
      try {
        bytes = await readStableRegularFile(absolutePath, {
          minimumBytes: document.bytes.length,
          maximumBytes: document.bytes.length,
          containingRoot: root,
        });
      } catch (error) {
        throw onboardingError(14, code, "The published Generation inventory contains an unsafe file.", error);
      }
      if (rawDigest(bytes) !== document.sha256 || !bytes.equals(document.bytes)) {
        throw onboardingError(14, code, "The published Generation inventory conflicts with the reviewed output.");
      }
      actualFiles.push(relativePath);
    }
  };
  await visit(root);
  if (
    canonicalJson(actualFiles.sort()) !== canonicalJson([...expected.keys()].sort())
    || canonicalJson(actualDirectories.sort()) !== canonicalJson([...expectedDirectories].sort())
  ) throw onboardingError(14, code, "The published Generation inventory is incomplete or contains extra entries.");
}

function validatePlanInput(value) {
  if (!hasExactKeys(value, [
    "generationProfile", "model", "provider", "schemaVersion", "targetBinding",
  ]) || value.schemaVersion !== PLAN_INPUT_SCHEMA) {
    throw onboardingError(2, "LIFECYCLE_GENERATION_INPUT_INVALID", "The Generation onboarding input schema is invalid.");
  }
  const profile = value.generationProfile;
  const binding = value.targetBinding;
  if (
    !hasExactKeys(profile, ["id", "projectId", "secretRefs", "targetRef", "version"])
    || !validTargetRef(profile?.targetRef)
    || !hasExactKeys(binding, [
      "baseUrlRef", "bindingMacKeyRef", "browserTransport", "credentialRef", "id",
      "hostnameApprovalRef", "modelEndpointPolicyRef", "modelTransport", "networkPolicyRef", "targetClass",
      "targetRef", "version",
    ])
    || !validTargetRef(binding?.targetRef)
    || !hasExactKeys(binding?.credentialRef, ["id", "kind"])
    || !hasExactKeys(binding?.modelTransport, [
      "endpointHostRef", "gatewayUrlRef", "httpProxyRef", "httpsProxyRef", "noProxyRef",
      "nodeExtraCaCertRef",
    ])
    || !hasExactKeys(binding?.browserTransport, ["proxyRef", "strategy"])
    || !validPolicyRef(binding?.networkPolicyRef, true)
    || !validPolicyRef(binding?.modelEndpointPolicyRef, false)
  ) throw onboardingError(2, "LIFECYCLE_GENERATION_INPUT_INVALID", "The Generation onboarding input contains unsupported fields.");
  const environmentReferences = [
    binding.baseUrlRef,
    binding.bindingMacKeyRef,
    ...(binding.hostnameApprovalRef === null ? [] : [binding.hostnameApprovalRef]),
    ...profile.secretRefs,
    ...Object.values(binding.modelTransport).filter((entry) => entry !== null),
    ...(binding.browserTransport.proxyRef === null ? [] : [binding.browserTransport.proxyRef]),
  ];
  if (
    !SAFE_IDENTIFIER_PATTERN.test(String(value.provider || ""))
    || !MODEL_PATTERN.test(String(value.model || ""))
    || !value.model.startsWith(`${value.provider}/`)
    || !SAFE_IDENTIFIER_PATTERN.test(String(profile.id || ""))
    || !SAFE_IDENTIFIER_PATTERN.test(String(profile.projectId || ""))
    || profile.version !== 2
    || !Array.isArray(profile.secretRefs)
    || profile.secretRefs.length > 32
    || canonicalJson(profile.secretRefs) !== canonicalJson([...profile.secretRefs].sort())
    || !SAFE_IDENTIFIER_PATTERN.test(String(binding.id || ""))
    || binding.version !== 2
    || binding.bindingMacKeyRef !== "INTRANET_BINDING_MAC_KEY"
    || !["runtime-configurable", "neutral-loopback", "reviewed-intranet"].includes(binding.targetClass)
    || canonicalJson(profile.targetRef) !== canonicalJson(binding.targetRef)
    || binding.credentialRef.kind !== "opencode-auth"
    || !SAFE_IDENTIFIER_PATTERN.test(String(binding.credentialRef.id || ""))
    || !environmentReferences.every(validEnvironmentReference)
    || new Set(environmentReferences).size !== environmentReferences.length
    || !["direct", "playwright-proxy"].includes(binding.browserTransport.strategy)
    || (binding.browserTransport.strategy === "direct" && binding.browserTransport.proxyRef !== null)
    || (binding.browserTransport.strategy === "playwright-proxy" && binding.browserTransport.proxyRef === null)
    || (["runtime-configurable", "neutral-loopback"].includes(binding.targetClass) && binding.networkPolicyRef !== null)
    || (binding.targetClass === "reviewed-intranet" && binding.networkPolicyRef === null)
    || (["runtime-configurable", "neutral-loopback"].includes(binding.targetClass) && binding.hostnameApprovalRef !== null)
    || (binding.targetClass === "reviewed-intranet" && !validEnvironmentReference(binding.hostnameApprovalRef))
  ) throw onboardingError(2, "LIFECYCLE_GENERATION_INPUT_INVALID", "The Generation onboarding input is invalid.");
  return clone(value);
}

async function readFrozenToolchain(releaseRoot, { includeLegacy = false } = {}) {
  const manifest = await readJsonInside(releaseRoot, "config/intranet-opencode-supported-combinations.json", {
    exitCode: 12,
    code: "LIFECYCLE_GENERATION_TOOLCHAIN_INVALID",
  });
  if (
    !hasExactKeys(manifest, ["combinations", "schemaVersion"])
    || manifest.schemaVersion !== SUPPORTED_COMBINATIONS_SCHEMA
    || !Array.isArray(manifest.combinations)
    || manifest.combinations.length !== 1
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_TOOLCHAIN_INVALID", "The installed supported-combination manifest is invalid.");
  const combination = manifest.combinations[0];
  if (
    !hasToolchainKeys(combination)
    || !SAFE_IDENTIFIER_PATTERN.test(String(combination?.id || ""))
    || TOOLCHAIN_KEYS.some((key) => typeof combination[key] !== "string" || !combination[key] || combination[key].length > 160)
    || TOOLCHAIN_SEMVER_KEYS.some((key) => !/^\d+\.\d+\.\d+$/u.test(combination[key]))
    || TOOLCHAIN_DIGEST_KEYS.some((key) => !SHA256_PATTERN.test(combination[key]))
    || combination.windowsJobRunnerContractVersion !== "intranet-windows-job-runner.v1"
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_TOOLCHAIN_INVALID", "The installed Generation toolchain identity is invalid.");
  const selectedKeys = includeLegacy
    ? [...TOOLCHAIN_KEYS, ...LEGACY_OPENCODE_VERSION_KEYS.filter((key) => Object.hasOwn(combination, key))]
    : TOOLCHAIN_KEYS;
  return Object.freeze(Object.fromEntries(selectedKeys.map((key) => [key, combination[key]])));
}

async function readFrozenSeedBundle(releaseRoot) {
  const manifestBytes = await readBytesInside(releaseRoot, SEED_MANIFEST_PATH, {
    exitCode: 12,
    code: "LIFECYCLE_GENERATION_SEED_INVALID",
  });
  let manifest;
  try {
    manifest = JSON.parse(manifestBytes.toString("utf8"));
  } catch (error) {
    throw onboardingError(12, "LIFECYCLE_GENERATION_SEED_INVALID", "The installed seed manifest is invalid.", error);
  }
  if (
    !hasExactKeys(manifest, ["digest", "entry", "files", "id", "schemaVersion"])
    || manifest.schemaVersion !== SEED_MANIFEST_SCHEMA
    || !SAFE_IDENTIFIER_PATTERN.test(String(manifest.id || ""))
    || !isSafeRelativePath(manifest.entry)
    || !String(manifest.entry).startsWith("tests/")
    || !Array.isArray(manifest.files)
    || manifest.files.length < 1
    || manifest.files.length > 32
    || !SHA256_PATTERN.test(String(manifest.digest || ""))
    || manifest.files.some((file) => (
      !hasExactKeys(file, ["path", "sha256"])
      || !isSafeRelativePath(file.path)
      || !String(file.path).startsWith("tests/")
      || !SHA256_PATTERN.test(String(file.sha256 || ""))
    ))
    || new Set(manifest.files.map(({ path: filePath }) => filePath)).size !== manifest.files.length
    || !manifest.files.some(({ path: filePath }) => filePath === manifest.entry)
  ) throw onboardingError(12, "LIFECYCLE_GENERATION_SEED_INVALID", "The installed seed manifest is invalid.");
  const { digest: claimedDigest, ...payload } = manifest;
  if (digest(payload) !== claimedDigest) {
    throw onboardingError(12, "LIFECYCLE_GENERATION_SEED_INVALID", "The installed seed manifest digest is invalid.");
  }
  for (const file of manifest.files) {
    const bytes = await readBytesInside(
      releaseRoot,
      `config/intranet-opencode/seed/${file.path}`,
      { exitCode: 12, code: "LIFECYCLE_GENERATION_SEED_INVALID" },
    );
    if (rawDigest(bytes) !== file.sha256) {
      throw onboardingError(12, "LIFECYCLE_GENERATION_SEED_INVALID", "An installed seed file digest is invalid.");
    }
  }
  return Object.freeze({
    id: manifest.id,
    entry: manifest.entry,
    files: clone(manifest.files),
    digest: manifest.digest,
    manifest: Object.freeze({ path: SEED_MANIFEST_PATH, sha256: rawDigest(manifestBytes) }),
  });
}

async function readJsonInside(root, relativePath, errorOptions) {
  const bytes = await readBytesInside(root, relativePath, errorOptions);
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch (error) {
    throw onboardingError(errorOptions.exitCode, errorOptions.code, "A required installed JSON file is invalid.", error);
  }
}

async function readBytesInside(root, relativePath, { exitCode, code }) {
  if (!isSafeRelativePath(relativePath)) {
    throw onboardingError(exitCode, code, "A required installed path is unsafe.");
  }
  const absolutePath = path.join(root, ...relativePath.split("/"));
  try {
    return await readStableRegularFile(absolutePath, {
      minimumBytes: 1,
      maximumBytes: 8 * 1024 * 1024,
      containingRoot: root,
    });
  } catch (error) {
    throw onboardingError(exitCode, code, "A required installed file is unavailable or unsafe.", error);
  }
}

async function readJsonFile(filePath, { exitCode, code }) {
  return (await readJsonDocument(filePath, { exitCode, code })).value;
}

async function readJsonDocument(filePath, { exitCode, code }) {
  const absolutePath = requireAbsolutePath(filePath, "input file");
  try {
    const bytes = await readStableRegularFile(absolutePath, {
      minimumBytes: 2,
      maximumBytes: 1024 * 1024,
    });
    return Object.freeze({
      value: JSON.parse(bytes.toString("utf8")),
      bytes,
      sha256: rawDigest(bytes),
    });
  } catch (error) {
    if (error instanceof GenerationOnboardingError) throw error;
    throw onboardingError(exitCode, code, "The Generation onboarding JSON input is unavailable or invalid.", error);
  }
}

async function readStableRegularFile(absolutePath, {
  minimumBytes,
  maximumBytes,
  containingRoot = null,
}) {
  let handle;
  try {
    const before = await lstat(absolutePath);
    if (!safeRegularFileStats(before, minimumBytes, maximumBytes)) throw new Error("unsafe file identity");
    const resolvedBefore = await realpath(absolutePath);
    if (
      !pathsEqual(resolvedBefore, absolutePath)
      || (containingRoot && !isInsideOrSame(containingRoot, resolvedBefore))
    ) throw new Error("unsafe file path identity");
    handle = await open(absolutePath, "r");
    const opened = await handle.stat();
    if (
      !safeRegularFileStats(opened, minimumBytes, maximumBytes)
      || !sameFileStats(before, opened)
    ) throw new Error("file identity changed while opening");
    const bytes = await readFileHandleExactly(handle, opened.size);
    const repeated = await readFileHandleExactly(handle, opened.size);
    const afterHandle = await handle.stat();
    const afterPath = await lstat(absolutePath);
    const resolvedAfter = await realpath(absolutePath);
    if (
      bytes.length !== opened.size
      || !bytes.equals(repeated)
      || !sameFileStats(opened, afterHandle)
      || !sameFileStats(afterHandle, afterPath)
      || !pathsEqual(resolvedAfter, absolutePath)
      || (containingRoot && !isInsideOrSame(containingRoot, resolvedAfter))
    ) throw new Error("file identity changed while reading");
    return bytes;
  } finally {
    await handle?.close().catch(() => {});
  }
}

function safeRegularFileStats(stats, minimumBytes, maximumBytes) {
  return stats.isFile()
    && !stats.isSymbolicLink()
    && stats.nlink === 1
    && Number.isSafeInteger(stats.size)
    && stats.size >= minimumBytes
    && stats.size <= maximumBytes;
}

function sameFileStats(left, right) {
  return left.dev === right.dev
    && left.ino === right.ino
    && left.size === right.size
    && left.mtimeMs === right.mtimeMs
    && left.ctimeMs === right.ctimeMs
    && left.birthtimeMs === right.birthtimeMs
    && left.nlink === right.nlink;
}

async function readFileHandleExactly(handle, size) {
  const bytes = Buffer.alloc(size);
  let offset = 0;
  while (offset < size) {
    const { bytesRead } = await handle.read(bytes, offset, size - offset, offset);
    if (bytesRead < 1) throw new Error("unexpected end of file");
    offset += bytesRead;
  }
  return bytes;
}

async function removePrivateInitializationStage({
  stageRoot,
  outputParent,
  outputParentIdentity,
  stageIdentity,
  directoryIdentities,
  documents,
}) {
  try {
    await assertDirectorySnapshot(outputParent, outputParentIdentity);
    if (!isStrictlyInside(outputParent, stageRoot)) throw new Error("stage escaped output parent");
    await lstat(stageRoot);
  } catch (error) {
    if (error?.code === "ENOENT") {
      await assertDirectorySnapshot(outputParent, outputParentIdentity);
      return;
    }
    if (error instanceof GenerationOnboardingError) throw error;
    throw stageRecoveryError(error);
  }

  const expectedFiles = new Map(documents.map((document) => [document.path, document]));
  const expectedDirectories = new Set(
    documents.flatMap(({ path: relativePath }) => {
      const segments = relativePath.split("/");
      return segments.slice(0, -1).map((_, index) => segments.slice(0, index + 1).join("/"));
    }),
  );
  const files = [];
  const directories = [];
  const visit = async (directory, relativeRoot = "") => {
    const identity = relativeRoot === "" ? stageIdentity : directoryIdentities.get(relativeRoot);
    if (!identity) throw new Error("stage directory ownership was not captured");
    await assertRawDirectorySnapshot(directory, identity);
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const relativePath = relativeRoot ? `${relativeRoot}/${entry.name}` : entry.name;
      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory() && !entry.isSymbolicLink()) {
        if (!expectedDirectories.has(relativePath)) throw new Error("stage contains an unknown directory");
        directories.push({ absolutePath, identity: directoryIdentities.get(relativePath), relativePath });
        await visit(absolutePath, relativePath);
        continue;
      }
      const document = expectedFiles.get(relativePath);
      if (!document || !entry.isFile() || entry.isSymbolicLink()) {
        throw new Error("stage contains an unknown or unsafe file");
      }
      const bytes = await readStableRegularFile(absolutePath, {
        minimumBytes: document.bytes.length,
        maximumBytes: document.bytes.length,
        containingRoot: stageRoot,
      });
      if (!bytes.equals(document.bytes) || rawDigest(bytes) !== document.sha256) {
        throw new Error("stage contains a file not owned by this publication");
      }
      files.push({ absolutePath, document, parentIdentity: identity });
    }
  };

  try {
    await visit(stageRoot);
    for (const { absolutePath, document, parentIdentity } of files) {
      await assertRawDirectorySnapshot(path.dirname(absolutePath), parentIdentity);
      const bytes = await readStableRegularFile(absolutePath, {
        minimumBytes: document.bytes.length,
        maximumBytes: document.bytes.length,
        containingRoot: stageRoot,
      });
      if (!bytes.equals(document.bytes) || rawDigest(bytes) !== document.sha256) {
        throw new Error("stage file changed before cleanup");
      }
      await unlink(absolutePath);
    }
    directories.sort((left, right) => right.relativePath.split("/").length - left.relativePath.split("/").length);
    for (const { absolutePath, identity } of directories) {
      if (!identity) throw new Error("stage directory ownership was not captured");
      await assertRawDirectorySnapshot(absolutePath, identity);
      await rmdir(absolutePath);
    }
    await assertDirectorySnapshot(outputParent, outputParentIdentity);
    await assertRawDirectorySnapshot(stageRoot, stageIdentity);
    await rmdir(stageRoot);
    await assertDirectorySnapshot(outputParent, outputParentIdentity);
  } catch (error) {
    if (error instanceof GenerationOnboardingError) throw error;
    throw stageRecoveryError(error);
  }
}

async function removePrivateStage({
  stageRoot,
  outputRoot,
  outputIdentity,
  stageIdentity,
  receiptsIdentity,
  allowedPaths,
}) {
  try {
    await assertDirectorySnapshot(outputRoot, outputIdentity);
    if (!isStrictlyInside(outputRoot, stageRoot)) throw new Error("stage escaped output root");
    await lstat(stageRoot);
  } catch (error) {
    if (error?.code === "ENOENT") {
      await assertDirectorySnapshot(outputRoot, outputIdentity);
      return;
    }
    if (error instanceof GenerationOnboardingError) throw error;
    throw stageRecoveryError(error);
  }
  try {
    if (!stageIdentity) throw new Error("stage ownership was not captured");
    await assertRawDirectorySnapshot(stageRoot, stageIdentity);
    const allowed = new Set(allowedPaths);
    const allowsReceipts = allowedPaths.some((allowedPath) => allowedPath.startsWith("receipts/"));
    const entries = await readdir(stageRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (allowsReceipts && entry.name === "receipts" && entry.isDirectory() && !entry.isSymbolicLink()) continue;
      if (!allowed.has(entry.name)) throw new Error("stage contains an unknown entry");
      await assertDisposableRegularFile(path.join(stageRoot, entry.name), stageRoot);
    }
    const receiptsRoot = path.join(stageRoot, "receipts");
    if (entries.some(({ name }) => name === "receipts")) {
      if (!receiptsIdentity) throw new Error("receipt directory ownership was not captured");
      await assertRawDirectorySnapshot(receiptsRoot, receiptsIdentity);
      const receiptEntries = await readdir(receiptsRoot, { withFileTypes: true });
      for (const entry of receiptEntries) {
        const relativePath = `receipts/${entry.name}`;
        if (!allowed.has(relativePath)) throw new Error("stage contains an unknown receipt");
        await assertDisposableRegularFile(path.join(receiptsRoot, entry.name), receiptsRoot);
      }
      for (const entry of receiptEntries) {
        await assertRawDirectorySnapshot(stageRoot, stageIdentity);
        await assertRawDirectorySnapshot(receiptsRoot, receiptsIdentity);
        await unlink(path.join(receiptsRoot, entry.name));
      }
      await assertRawDirectorySnapshot(receiptsRoot, receiptsIdentity);
      await rmdir(receiptsRoot);
    }
    for (const entry of entries.filter(({ name }) => name !== "receipts")) {
      await assertRawDirectorySnapshot(stageRoot, stageIdentity);
      await unlink(path.join(stageRoot, entry.name));
    }
    await assertDirectorySnapshot(outputRoot, outputIdentity);
    await assertRawDirectorySnapshot(stageRoot, stageIdentity);
    await rmdir(stageRoot);
  } catch (error) {
    if (error instanceof GenerationOnboardingError) throw error;
    throw stageRecoveryError(error);
  }
}

async function assertDisposableRegularFile(filePath, containingRoot) {
  const info = await lstat(filePath);
  if (
    !info.isFile()
    || info.isSymbolicLink()
    || info.nlink !== 1
    || !isStrictlyInside(containingRoot, filePath)
    || !pathsEqual(await realpath(filePath), filePath)
  ) throw new Error("stage contains an unsafe file");
}

function stageRecoveryError(cause) {
  return onboardingError(
    14,
    "LIFECYCLE_GENERATION_STAGE_RECOVERY_REQUIRED",
    "A Generation staging directory requires manual recovery.",
    cause,
  );
}

async function requireSecureDirectory(directoryPath, { code, label }) {
  const resolved = requireAbsolutePath(directoryPath, label);
  try {
    const stats = await lstat(resolved);
    if (!stats.isDirectory() || stats.isSymbolicLink() || !pathsEqual(await realpath(resolved), resolved)) {
      throw new Error("unsafe directory identity");
    }
    return resolved;
  } catch (error) {
    throw onboardingError(12, code, `The ${label} is unavailable or unsafe.`, error);
  }
}

async function ensureOutputRoot(outputRoot) {
  try {
    try {
      await lstat(outputRoot);
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
      const parent = path.dirname(outputRoot);
      const parentIdentity = await captureDirectorySnapshot(parent);
      await mkdir(outputRoot, { recursive: false });
      await assertRawDirectorySnapshot(parent, parentIdentity);
    }
    return await captureDirectorySnapshot(outputRoot);
  } catch (error) {
    throw onboardingError(14, "LIFECYCLE_GENERATION_OUTPUT_INVALID", "The Generation output root is unavailable or unsafe.", error);
  }
}

async function captureDirectorySnapshot(directory) {
  const stats = await lstat(directory);
  const resolved = await realpath(directory);
  if (!stats.isDirectory() || stats.isSymbolicLink() || !pathsEqual(resolved, directory)) {
    throw new Error("unsafe directory identity");
  }
  return Object.freeze({ dev: stats.dev, ino: stats.ino, resolved });
}

async function assertDirectorySnapshot(directory, expected) {
  try {
    await assertRawDirectorySnapshot(directory, expected);
  } catch (error) {
    throw onboardingError(
      14,
      "LIFECYCLE_GENERATION_STAGE_RECOVERY_REQUIRED",
      "A Generation staging directory requires manual recovery.",
      error,
    );
  }
}

async function assertRawDirectorySnapshot(directory, expected) {
  const observed = await captureDirectorySnapshot(directory);
  if (
    observed.dev !== expected.dev
    || observed.ino !== expected.ino
    || !pathsEqual(observed.resolved, expected.resolved)
  ) throw new Error("directory identity changed");
}

function validTargetRef(value) {
  return hasExactKeys(value, ["id", "kind"])
    && SAFE_IDENTIFIER_PATTERN.test(String(value.id || ""))
    && SAFE_IDENTIFIER_PATTERN.test(String(value.kind || ""));
}

function validPolicyRef(value, nullable) {
  if (value === null) return nullable;
  return hasExactKeys(value, ["digest", "id"])
    && SAFE_IDENTIFIER_PATTERN.test(String(value.id || ""))
    && SHA256_PATTERN.test(String(value.digest || ""))
    && value.digest !== "0".repeat(64);
}

function validReceiptReference(value, nullable) {
  if (value === null) return nullable;
  return hasExactKeys(value, ["path", "sha256"])
    && isSafeRelativePath(value.path)
    && SHA256_PATTERN.test(String(value.sha256 || ""));
}

function validFrozenToolchain(value) {
  return hasToolchainKeys(value)
    && SAFE_IDENTIFIER_PATTERN.test(String(value.id || ""))
    && TOOLCHAIN_KEYS.every((key) => typeof value[key] === "string" && value[key] && value[key].length <= 160)
    && TOOLCHAIN_SEMVER_KEYS.every((key) => /^\d+\.\d+\.\d+$/u.test(value[key]))
    && TOOLCHAIN_DIGEST_KEYS.every((key) => SHA256_PATTERN.test(value[key]))
    && value.windowsJobRunnerContractVersion === "intranet-windows-job-runner.v1";
}

function hasToolchainKeys(value) {
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  const allowed = new Set([...TOOLCHAIN_KEYS, ...LEGACY_OPENCODE_VERSION_KEYS]);
  return TOOLCHAIN_KEYS.every((key) => Object.hasOwn(value, key))
    && keys.every((key) => allowed.has(key))
    && LEGACY_OPENCODE_VERSION_KEYS.every((key) => (
      !Object.hasOwn(value, key) || typeof value[key] === "string"
    ))
    && (!Object.hasOwn(value, "openCodeVersion")
      || /^\d+\.\d+\.\d+$/u.test(value.openCodeVersion))
    && (!Object.hasOwn(value, "openCodeVersionPolicy")
      || value.openCodeVersionPolicy === "diagnostic-provenance-only");
}

function publicToolchain(value) {
  return Object.fromEntries(TOOLCHAIN_KEYS.map((key) => [key, value[key]]));
}

function validFrozenSeedBundle(value) {
  return hasExactKeys(value, ["digest", "entry", "files", "id", "manifest"])
    && SAFE_IDENTIFIER_PATTERN.test(String(value.id || ""))
    && isSafeRelativePath(value.entry)
    && String(value.entry).startsWith("tests/")
    && SHA256_PATTERN.test(String(value.digest || ""))
    && hasExactKeys(value.manifest, ["path", "sha256"])
    && value.manifest.path === SEED_MANIFEST_PATH
    && SHA256_PATTERN.test(String(value.manifest.sha256 || ""))
    && Array.isArray(value.files)
    && value.files.length >= 1
    && value.files.length <= 32
    && value.files.every((file) => (
      hasExactKeys(file, ["path", "sha256"])
      && isSafeRelativePath(file.path)
      && String(file.path).startsWith("tests/")
      && SHA256_PATTERN.test(String(file.sha256 || ""))
    ))
    && new Set(value.files.map(({ path: filePath }) => filePath)).size === value.files.length
    && value.files.some(({ path: filePath }) => filePath === value.entry);
}

function validEnvironmentReference(value) {
  if (typeof value !== "string" || value !== value.toUpperCase()) return false;
  const key = value;
  return ENVIRONMENT_REFERENCE_PATTERN.test(key)
    && !key.startsWith("OPENCODE_")
    && !key.startsWith("AIAUTOTEST_")
    && !RESERVED_ENVIRONMENT_REFERENCES.has(key);
}

function isSafeRelativePath(value) {
  if (typeof value !== "string" || value !== value.normalize("NFC")) return false;
  const normalized = value.replaceAll("\\", "/");
  return normalized.length > 0
    && normalized.length <= 512
    && normalized === value
    && !normalized.startsWith("/")
    && !normalized.endsWith("/")
    && normalized.split("/").every(isSafePathSegment);
}

function requireAbsolutePath(value, label) {
  if (
    typeof value !== "string"
    || value !== value.normalize("NFC")
    || value.length > 32_767
    || !path.isAbsolute(value)
    || value.startsWith("\\\\")
    || value.startsWith("//")
    || value.startsWith("\\??\\")
  ) {
    throw onboardingError(2, "LIFECYCLE_GENERATION_ARGUMENT_INVALID", `The ${label} must be an absolute path.`);
  }
  const resolved = path.resolve(value);
  const root = path.parse(resolved).root;
  const segments = resolved.slice(root.length).split(/[\\/]/u).filter(Boolean);
  if (pathsEqual(resolved, root) || !segments.every(isSafePathSegment)) {
    throw onboardingError(2, "LIFECYCLE_GENERATION_ARGUMENT_INVALID", `The ${label} is unsafe.`);
  }
  return resolved;
}

function requireExternalFilePath(value, releaseRoot, label) {
  const resolved = requireAbsolutePath(value, label);
  if (isInsideOrSame(releaseRoot, resolved) || isInsideOrSame(resolved, releaseRoot)) {
    throw onboardingError(2, "LIFECYCLE_GENERATION_ARGUMENT_INVALID", `The ${label} must be outside the verified release root.`);
  }
  return resolved;
}

function assertDisjointRoots(left, right, leftLabel, rightLabel) {
  if (isInsideOrSame(left, right) || isInsideOrSame(right, left)) {
    throw onboardingError(
      2,
      "LIFECYCLE_GENERATION_ARGUMENT_INVALID",
      `The ${leftLabel} and ${rightLabel} must not overlap.`,
    );
  }
}

function assertPathOutsideDirectory(directory, candidate, directoryLabel, candidateLabel) {
  if (isInsideOrSame(directory, candidate)) {
    throw onboardingError(
      2,
      "LIFECYCLE_GENERATION_ARGUMENT_INVALID",
      `The ${candidateLabel} must be outside the ${directoryLabel}.`,
    );
  }
}

async function assertSecureDirectoryIdentity(directory, parent) {
  try {
    const info = await lstat(directory);
    if (
      !info.isDirectory()
      || info.isSymbolicLink()
      || !isStrictlyInside(parent, directory)
      || !pathsEqual(await realpath(directory), directory)
    ) throw new Error("unsafe directory identity");
  } catch (error) {
    if (error instanceof GenerationOnboardingError) throw error;
    throw onboardingError(
      14,
      "LIFECYCLE_GENERATION_STAGE_RECOVERY_REQUIRED",
      "A Generation staging directory requires manual recovery.",
      error,
    );
  }
}

function isSafePathSegment(segment) {
  return Boolean(segment)
    && segment === segment.normalize("NFC")
    && segment !== "."
    && segment !== ".."
    && !/[<>:"|?*\u0000-\u001f]/u.test(segment)
    && !/[. ]$/u.test(segment)
    && !/^(?:CON|PRN|AUX|NUL|CLOCK\$|CONIN\$|CONOUT\$|COM[1-9]|LPT[1-9])(?:\..*)?$/iu.test(segment);
}

function isInsideOrSame(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

function isStrictlyInside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return Boolean(relative)
    && relative !== ".."
    && !relative.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relative);
}

function pathsEqual(left, right) {
  return process.platform === "win32"
    ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
    : path.resolve(left) === path.resolve(right);
}

async function pathExists(candidate) {
  try {
    await lstat(candidate);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

function hasExactKeys(value, keys) {
  return Boolean(value)
    && typeof value === "object"
    && !Array.isArray(value)
    && canonicalJson(Object.keys(value).sort()) === canonicalJson([...keys].sort());
}

function isPlainObject(value) {
  return Boolean(value)
    && typeof value === "object"
    && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function clone(value) {
  return structuredClone(value);
}

function omitKey(value, omittedKey) {
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== omittedKey));
}

function omitKeys(value, omittedKeys) {
  const omitted = new Set(omittedKeys);
  return Object.fromEntries(Object.entries(value).filter(([key]) => !omitted.has(key)));
}

function digest(value) {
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

function onboardingError(exitCode, code, message, cause) {
  return new GenerationOnboardingError(exitCode, code, message, cause);
}
