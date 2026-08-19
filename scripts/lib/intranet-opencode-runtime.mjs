import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  realpath,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { createServer, isIP } from "node:net";
import { StringDecoder } from "node:string_decoder";
import { setTimeout as delay } from "node:timers/promises";

import {
  MANAGED_PROCESS_COMPLETE,
  runManagedProcess,
} from "./intranet-managed-process.mjs";
import { verifyGenerationOnboarding } from "./intranet-generation-onboarding.mjs";
import {
  classifyGenerationSpecExecution,
  containsPlaywrightFixme,
  createOpenCodeGenerationAdapter,
  normalizeGenerationSpecStaticBlockers,
  PLAYWRIGHT_SPEC_PARSER_IDENTITY,
  validateGenerationSpecContent,
} from "./intranet-opencode-generation.mjs";

const PROFILE_PATH_ENV = "INTRANET_GENERATION_PROFILE_PATH";
const CLI_PATH_ENV = "OPENCODE_CLI_PATH";
const STAGING_ROOT_ENV = "INTRANET_OPENCODE_STAGING_ROOT";
const SUPPORT_MANIFEST_PATH = path.join("config", "intranet-opencode-supported-combinations.json");
const OPENCODE_TEMPLATE_PATH = path.join("config", "intranet-opencode", "opencode.json.template");
const MCP_LAUNCHER_PATH = path.join("config", "intranet-opencode", "bin", "playwright-mcp-launcher.mjs");
const WINDOWS_JOB_RUNNER_MANIFEST_PATH = path.join(
  "config", "intranet-opencode", "bin", "intranet-windows-job-runner.manifest.json",
);
const WINDOWS_JOB_RUNNER_CARRIER_PATH = path.join(
  "config", "intranet-opencode", "bin", "intranet-windows-job-runner.exe.hex",
);
const WINDOWS_JOB_RUNNER_EXECUTABLE_PATH = path.join(
  "config", "intranet-opencode", "bin", "intranet-windows-job-runner.exe",
);
const DATA_LOADER_PATH = path.join("src", "data", "testData.ts");
const ORCHESTRATOR = "intranet-script-core-orchestrator";
const PROJECT_NAME = "chromium";
const TARGET_BASE_URL_ENV = "AIAUTOTEST_TARGET_BASE_URL";
const MCP_ROLE_ENV = "AIAUTOTEST_MCP_ROLE";
const MCP_PLAN_PATH_ENV = "AIAUTOTEST_MCP_PLAN_PATH";
const MCP_SEED_PATH_ENV = "AIAUTOTEST_MCP_SEED_PATH";
const MCP_PROJECT_ENV = "AIAUTOTEST_MCP_PROJECT";
const MCP_PLAN_SHA256_ENV = "AIAUTOTEST_MCP_PLAN_SHA256";
const MCP_SEED_SHA256_ENV = "AIAUTOTEST_MCP_SEED_SHA256";
const HEALER_PRETEST_ENDPOINT_ENV = "AIAUTOTEST_HEALER_PRETEST_ENDPOINT";
const HEALER_PRETEST_TOKEN_ENV = "AIAUTOTEST_HEALER_PRETEST_TOKEN";
const HEALER_PRETEST_REQUEST_SCHEMA_VERSION = "intranet-opencode-healer-pretest-request.v1";
const HEALER_PRETEST_RESPONSE_SCHEMA_VERSION = "intranet-opencode-healer-pretest-response.v1";
const HEALER_PRETEST_MAX_MESSAGE_BYTES = 16 * 1024;
const HEALER_PRETEST_OPERATION_TIMEOUT_MS = 4_500;
const HEALER_PRETEST_TRANSPORT_TIMEOUT_MS = 5_000;
const HEALER_EXECUTION_PREFIX = "healer-execution-";
const HEALER_EXECUTION_NAME_PATTERN = /^healer-execution-[a-zA-Z0-9_-]{6,128}$/u;
const HEALER_EXECUTION_OWNER_FILE = ".aiautotest-healer-execution-owner.json";
const HEALER_EXECUTION_OWNER_SCHEMA_VERSION = "intranet-opencode-healer-execution-owner.v1";
const HEALER_EXECUTION_SCAN_LIMIT = 4_096;
const GENERATION_STDIN_LIMIT = 768 * 1024;
const GENERATION_INSPECTOR_LINE_LIMIT = 8 * 1024 * 1024;
const GENERATION_ROLE_TIMEOUT_MS = 30 * 60 * 1_000;
const GENERATION_REQUEST_TIMEOUT_MS = 180 * 60 * 1_000;
const PREFLIGHT_STDIN_LIMIT = 16 * 1024;
const CAPABILITY_PROBE_AGENT = "intranet-opencode-capability-probe";
const CAPABILITY_PROBE_COMMAND = "intranet-opencode-capability-probe";
const CAPABILITY_PROBE_DESCRIPTION = "Verify the selected OpenCode model can execute a governed subtask";
const CAPABILITY_PROBE_NONCE_PREFIX = "AIAUTOTEST-OPENCODE-CAPABILITY-PROBE-V1";
const OPENCODE_CAPABILITY_CONTRACT_ID = "intranet-opencode-capability-contract.v2";
const OPENCODE_CAPABILITY_DEFINITIONS = Object.freeze([
  Object.freeze({
    id: "cli.direct-spawn",
    label: "OpenCode can be spawned directly as the reviewed native executable.",
    recoveryAction: "Reinstall the native OpenCode CLI, then rerun the Generation compatibility check.",
  }),
  Object.freeze({
    id: "cli.required-command-arguments",
    label: "OpenCode exposes the required commands and argument shapes.",
    recoveryAction: "Install an OpenCode build with the required run, session, export, debug, models, and MCP options, then rerun the compatibility check.",
  }),
  Object.freeze({
    id: "cli.debug-config-json",
    label: "OpenCode emits the effective configuration as JSON.",
    recoveryAction: "Rerun the compatibility check with an OpenCode build that supports JSON effective-config inspection.",
  }),
  Object.freeze({
    id: "cli.session-list-json",
    label: "OpenCode emits the isolated session inventory as JSON.",
    recoveryAction: "Rerun the compatibility check with an OpenCode build that supports JSON session inventory.",
  }),
  Object.freeze({
    id: "cli.session-delete",
    label: "OpenCode can delete the exact capability-check session.",
    recoveryAction: "Resolve the OpenCode session cleanup failure, then rerun the compatibility check.",
  }),
  Object.freeze({
    id: "cli.export-session-json",
    label: "OpenCode can export the exact capability-check session as JSON.",
    recoveryAction: "Install an OpenCode build with JSON session export, then rerun the compatibility check.",
  }),
  Object.freeze({
    id: "config.pure-isolation",
    label: "OpenCode pure mode isolates ambient plugins and instructions.",
    recoveryAction: "Remove ambient OpenCode configuration influence or install a build with pure configuration isolation, then rerun the check.",
  }),
  Object.freeze({
    id: "config.permission-agent-options",
    label: "OpenCode preserves the reviewed permission and agent option contract.",
    recoveryAction: "Use an OpenCode build with the reviewed permission and agent option shape, then rerun the compatibility check.",
  }),
  Object.freeze({
    id: "events.generation-jsonl",
    label: "OpenCode emits the governed Generation event stream as JSONL.",
    recoveryAction: "Use an OpenCode build with the required JSONL event protocol, then rerun the compatibility check.",
  }),
  Object.freeze({
    id: "generation.command-subtask-v1",
    label: "OpenCode can execute a governed command through a model-backed subtask.",
    recoveryAction: "Use an OpenCode build that supports command, subtask, session export, and the selected model, then rerun the check.",
  }),
  Object.freeze({
    id: "transcript.export-envelope",
    label: "OpenCode session export preserves the required transcript envelope.",
    recoveryAction: "Use an OpenCode build with the required transcript export envelope, then rerun the compatibility check.",
  }),
]);
const OPENCODE_REQUIRED_CAPABILITIES = Object.freeze(
  OPENCODE_CAPABILITY_DEFINITIONS.map(({ id }) => id),
);
const OPENCODE_DEFERRED_CAPABILITIES = Object.freeze([
  "generation.role-output-v2",
  "transcript.role-tool-contract",
]);
const OPENCODE_CAPABILITY_CONTRACT = Object.freeze({
  schemaVersion: OPENCODE_CAPABILITY_CONTRACT_ID,
  requiredCapabilities: OPENCODE_REQUIRED_CAPABILITIES,
  deferredCapabilities: OPENCODE_DEFERRED_CAPABILITIES,
});
const OPENCODE_CAPABILITY_CONTRACT_DIGEST = digest(OPENCODE_CAPABILITY_CONTRACT);
const DOCTOR_TTL_MS = 5 * 60 * 1000;
const ORPHAN_STAGE_TTL_MS = 24 * 60 * 60 * 1000;
const STAGE_OWNER_FILE = ".aiautotest-stage-owner.json";
const STAGE_RUNTIME_DIRECTORY = ".aiautotest-runtime";
const STAGE_EXECUTION_DIRECTORY = ".aiautotest-execution";
const STAGE_WINDOWS_JOB_RUNNER_DIRECTORY = ".aiautotest-windows-job-runner";
const STAGE_EXECUTION_MANIFEST = "identity.json";
const MCP_OUTPUT_DIRECTORY = ".playwright-mcp";
const PLAYWRIGHT_ARTIFACT_DIRECTORY_PATTERN =
  /^test-results\/\.playwright-artifacts-(?:0|[1-9]\d{0,5})$/u;
const PLAYWRIGHT_ARTIFACT_DIRECTORY_LIMIT = 64;
const ROLE_EXPORT_SETTLE_ATTEMPTS = 5;
const ROLE_EXPORT_SETTLE_DELAY_MS = 250;
const UNSETTLED_ROLE_TOOL_SNAPSHOTS = new WeakMap();
const ROLE_TOOL_FAILURE_RECOVERY = new WeakMap();
const HEALER_PRETEST_BROKER_STATE = new WeakMap();
const ROLE_TOOL_FAILURE_ATTEMPT_LIMIT = 6;
const OPENCODE_INVALID_TOOL_NAME_LIMIT = 512;
const OPENCODE_INVALID_TOOL_ERROR_LIMIT = 64 * 1024;
const OPENCODE_INVALID_TOOL_OUTPUT_PREFIX = "The arguments provided to the tool are invalid: ";
const GENERATION_ROLE_PHASES = Object.freeze(["planner", "generator", "healer"]);
const SAFE_GENERATION_SECONDARY_FAILURE_CODES = new Set([
  "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
  "GENERATION_TOOL_IDENTITY_CHANGED",
]);
const TOOL_SEQUENCE_PREDICATES = new Set([
  "HEALER_LIFECYCLE_INVALID",
  "PLAN_READ_INPUT_INVALID",
  "PLANNER_LIFECYCLE_INVALID",
  "READ_LOG_COUNT_INVALID",
  "READ_LOG_INPUT_INVALID",
  "READ_LOG_ORDER_INVALID",
  "ROLE_EVIDENCE_INVALID",
  "SETUP_COUNT_INVALID",
  "SETUP_INPUT_INVALID",
  "SETUP_ORDER_INVALID",
  "WRITE_COUNT_INVALID",
  "WRITE_INPUT_INVALID",
  "WRITE_NOT_LAST",
]);
const STAGE_VOLATILE_LIMITS = Object.freeze({
  [STAGE_RUNTIME_DIRECTORY]: 64 * 1024 * 1024,
  [STAGE_EXECUTION_DIRECTORY]: (512 * 1024 * 1024) + (64 * 1024),
  [MCP_OUTPUT_DIRECTORY]: 8 * 1024 * 1024,
});
const OFFICIAL_PLAYWRIGHT_MAX_STDOUT_BYTES = 8 * 1024 * 1024;
const OFFICIAL_PLAYWRIGHT_MAX_STDERR_BYTES = 1024 * 1024;
const OFFICIAL_PLAYWRIGHT_PROCESS_OUTCOMES = new Set([
  "exit-nonzero",
  "exit-zero",
  "other-managed-failure",
  "spawn-failed",
]);
const OFFICIAL_PLAYWRIGHT_REPORT_OUTCOMES = new Set(["absent", "invalid"]);
const OFFICIAL_PLAYWRIGHT_OTHER_MANAGED_FAILURE_CODES = new Set([
  "PROCESS_OUTPUT_LIMIT",
  "PROCESS_STDIN_FAILED",
  "PROCESS_TREE_CLEANUP_FAILED",
]);
const SESSION_ID_PATTERN = /^ses_[a-zA-Z0-9_-]{8,155}$/;
const MESSAGE_ID_PATTERN = /^msg_[a-zA-Z0-9_-]{8,155}$/;
const SAFE_PACKAGE_VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const SAFE_IDENTIFIER_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
const OPENCODE_MODEL_SELECTION_MAX_BYTES = 1024;
const OPENCODE_VARIANT_SELECTION_MAX_BYTES = 512;
const PLACEHOLDER_VALUES = new Set([
  "", "auto", "changeme", "default", "latest", "not-configured", "placeholder", "todo", "unknown", "unset",
]);
const ROLE_CONTRACTS = Object.freeze([
  Object.freeze({
    role: "playwright-test-planner",
    promptName: "playwright-test-planner.md",
    requiredTools: Object.freeze(["planner_setup_page", "planner_save_plan"]),
  }),
  Object.freeze({
    role: "playwright-test-generator",
    promptName: "playwright-test-generator.md",
    requiredTools: Object.freeze(["generator_setup_page", "generator_read_log", "generator_write_test"]),
  }),
  Object.freeze({
    role: "playwright-test-healer",
    promptName: "playwright-test-healer.md",
    requiredTools: Object.freeze(["test_run"]),
  }),
]);
const GENERATION_COMMAND_CONTRACTS = Object.freeze([
  Object.freeze({
    phase: "planner",
    command: "intranet-playwright-plan",
    description: "Plan one governed Playwright scenario",
    role: "playwright-test-planner",
  }),
  Object.freeze({
    phase: "generator",
    command: "intranet-playwright-generate",
    description: "Generate one governed Playwright spec",
    role: "playwright-test-generator",
  }),
  Object.freeze({
    phase: "healer",
    command: "intranet-playwright-heal",
    description: "Validate and heal the governed Playwright spec",
    role: "playwright-test-healer",
  }),
]);
const SAFE_CHILD_ENV_KEYS = new Set([
  "COMSPEC", "LANG", "LC_ALL",
  "NO_COLOR", "OPENCODE_GIT_BASH_PATH", "PATH", "PATHEXT",
  "PLAYWRIGHT_BROWSERS_PATH",
  "SYSTEMROOT", "TEMP", "TMP", "WINDIR",
]);
const SIMPLE_RUNTIME_ENV_KEYS = new Set([
  ...SAFE_CHILD_ENV_KEYS,
  "APPDATA", "HOME", "LOCALAPPDATA", "USERPROFILE",
  "XDG_CONFIG_HOME", "XDG_DATA_HOME",
  "OPENCODE_MODEL", "OPENCODE_VARIANT",
  CLI_PATH_ENV, STAGING_ROOT_ENV,
  "AIAUTOTEST_NODE_PATH", "AIAUTOTEST_PLAYWRIGHT_CLI_PATH",
]);
const PROXY_ENVIRONMENT_KEYS = new Set([
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY",
]);
const PROXY_ENVIRONMENT_AUTHORIZATION = "INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT";

// Creates the simple local runtime without a sealed deployment profile. The
// operator supplies the OpenCode model selection through the launch
// environment; the SUT target remains configurable in the service session.
// A sealed deployment profile is still accepted for backwards compatibility
// when INTRANET_GENERATION_PROFILE_PATH is present.
export async function createInstalledOpenCodeRuntime({
  workspaceRoot,
  env = process.env,
  runProcess = runManagedProcess,
  now = () => new Date().toISOString(),
  isProcessAlive = defaultProcessAlive,
  probeCliIdentity = resolveCliIdentity,
  getWindowsBuild = currentWindowsBuild,
} = {}) {
  if (typeof workspaceRoot !== "string" || !workspaceRoot.trim()) {
    throw new TypeError("workspaceRoot is required");
  }
  if (!env || typeof env !== "object" || Array.isArray(env)) {
    throw new TypeError("env must be an object");
  }
  const configuredProfilePath = String(env[PROFILE_PATH_ENV] || "").trim();
  const simpleMode = !configuredProfilePath;
  env = simpleMode ? captureSimpleEnvironment(env) : captureEnvironment(env);
  const simpleProxySensitiveValues = simpleMode
    ? proxyEnvironmentSensitiveValues(env)
    : Object.freeze([]);
  const simpleModel = simpleMode
    ? String(env.OPENCODE_MODEL || "").trim()
    : "";
  const simpleVariant = simpleMode
    ? String(env.OPENCODE_VARIANT || "").trim()
    : "";
  const unverifiedCompatibility = unverifiedOpenCodeCompatibility(env);
  if (typeof runProcess !== "function") throw new TypeError("runProcess must be a function");
  if (typeof now !== "function") throw new TypeError("now must be a function");
  if (typeof isProcessAlive !== "function") throw new TypeError("isProcessAlive must be a function");
  if (typeof probeCliIdentity !== "function") throw new TypeError("probeCliIdentity must be a function");
  if (typeof getWindowsBuild !== "function") throw new TypeError("getWindowsBuild must be a function");

  const resolvedWorkspaceRoot = path.resolve(workspaceRoot);

  let generationProfiles = [];
  let resolveExecutionTarget = null;
  try {
    if (simpleMode && !simpleModel && simpleVariant) {
      throw blocker("GENERATION_OPENCODE_VARIANT_SELECTION_INVALID");
    }
    if (simpleMode && !simpleModel) {
      throw blocker("GENERATION_OPENCODE_MODEL_SELECTION_REQUIRED");
    }
    if (simpleMode && !isSafeOpenCodeModelSelection(simpleModel)) {
      throw blocker("GENERATION_OPENCODE_MODEL_SELECTION_INVALID");
    }
    if (simpleMode && simpleVariant && !isSafeOpenCodeVariantSelection(simpleVariant)) {
      throw blocker("GENERATION_OPENCODE_VARIANT_SELECTION_INVALID");
    }
    const manifest = await readJsonContract(
      path.join(resolvedWorkspaceRoot, SUPPORT_MANIFEST_PATH),
      "GENERATION_SUPPORT_MANIFEST_INVALID",
    );
    const supported = selectSupportedCombination(manifest);
    const playwrightVersion = supported.playwrightVersion;
    let profilePath = null;
    let releaseDigest = null;
    let sealVerification = null;
    let profile;
    if (simpleMode) {
      profile = createSimpleProfileConfiguration({ model: simpleModel });
    } else {
      profilePath = resolveProfilePath(resolvedWorkspaceRoot, configuredProfilePath);
      const preliminaryProfile = normalizeProfileConfiguration(
        await readJsonContract(profilePath, "GENERATION_PROFILE_INVALID"),
      );
      validateProfileBindings(preliminaryProfile);
      releaseDigest = String(env.INTRANET_RELEASE_DIGEST || "").trim();
      if (!SHA256_PATTERN.test(releaseDigest)) {
        throw blocker("GENERATION_RELEASE_DIGEST_REQUIRED");
      }
      sealVerification = await verifyRuntimeGenerationSeal({
        workspaceRoot: resolvedWorkspaceRoot,
        releaseDigest,
        profilePath,
        env,
      });
      profile = normalizeProfileConfiguration(sealVerification.verifiedProfile);
      validateProfileBindings(profile);
    }
    generationProfiles = [profile.generationProfile];
    if (process.versions.node !== supported.nodeVersion) {
      throw blocker("GENERATION_NODE_VERSION_UNSUPPORTED");
    }

    const assets = await readShippedOpenCodeAssets(resolvedWorkspaceRoot, supported);
    const assetDigestContracts = [
      ["config", assets.configDigest, supported.configDigest],
      ["prompts", assets.promptSetDigest, supported.promptSetDigest],
      ["roles", assets.roleContractDigest, supported.roleContractDigest],
      ["agent-tools", assets.agentToolContractDigest, supported.agentToolContractDigest],
      ["data-loader", assets.dataLoaderDigest, supported.dataLoaderDigest],
      ["mcp-launcher", assets.mcpLauncherDigest, supported.mcpLauncherDigest],
      [
        "windows-job-runner-manifest",
        assets.windowsJobRunner.manifestDigest,
        supported.windowsJobRunnerManifestDigest,
      ],
    ];
    const mismatchedAsset = assetDigestContracts.find(([, actual, expected]) => actual !== expected);
    if (mismatchedAsset) {
      throw blocker("GENERATION_OPENCODE_ASSETS_UNSUPPORTED");
    }

    let target = simpleMode
      ? await bindSimpleTarget({
          baseUrl: null,
          profile,
          workspaceRoot: resolvedWorkspaceRoot,
          windowsJobRunner: assets.windowsJobRunner,
        })
      : await bindReviewedTarget({
          assets,
          workspaceRoot: resolvedWorkspaceRoot,
          profileRoot: path.dirname(profilePath),
          profile,
          env,
          sealVerification,
          supported,
        });
    let targetGeneration = 1;
    resolveExecutionTarget = createExecutionTargetResolver({
      generationProfile: profile.generationProfile,
      getTarget: () => target,
    });
    const tooling = await bindTooling({
      workspaceRoot: resolvedWorkspaceRoot,
      env,
      playwrightVersion,
      probeCliIdentity,
      simpleMode,
    });
    if (
      PLAYWRIGHT_SPEC_PARSER_IDENTITY.sha256 !== supported.playwrightSpecParserDigest
      || tooling.playwrightSpecParser.sha256 !== supported.playwrightSpecParserDigest
      || tooling.playwrightSpecParser.sha256 !== PLAYWRIGHT_SPEC_PARSER_IDENTITY.sha256
    ) {
      throw blocker("GENERATION_PLAYWRIGHT_SPEC_PARSER_UNSUPPORTED");
    }
    const stagingRoot = await ensureSafeStagingRoot({
      workspaceRoot: resolvedWorkspaceRoot,
      configuredRoot: String(env[STAGING_ROOT_ENV] || "").trim(),
    });
    await sweepOrphanStages({ stagingRoot, isProcessAlive });
    const combination = publicCombination({
      openCodeCapabilityContractId: supported.openCodeCapabilityContractId,
      openCodeCapabilityContractDigest: supported.openCodeCapabilityContractDigest,
      nodeVersion: supported.nodeVersion,
      playwrightVersion: supported.playwrightVersion,
      provider: profile.provider,
      model: profile.model,
      cliContractVersion: supported.cliContractVersion,
      exportContractVersion: supported.exportContractVersion,
      generationOutputProtocolVersion: supported.generationOutputProtocolVersion,
      roleContractVersion: supported.roleContractVersion,
      promptPolicyVersion: supported.promptPolicyVersion,
    });
    const supportedCombination = publicCombination({
      ...supported,
      provider: profile.provider,
      model: profile.model,
    });
    let combinationDigest = digest(combination);
    const compatibilityFor = ({
      status,
      verifiedCapabilities = [],
      missingCapabilities = [],
    }) => openCodeCompatibility({
      status,
      supported,
      tooling,
      verifiedCapabilities,
      missingCapabilities,
    });
    let activeDoctor = null;
    let doctorLease = null;
    let preflightInFlight = null;
    let runtimeOperationTail = Promise.resolve();
    const withRuntimeOperation = (operation) => {
      const queued = runtimeOperationTail.then(operation);
      runtimeOperationTail = queued.catch(() => undefined);
      return queued;
    };
    installExecutionTargetLease({
      generationProfile: profile.generationProfile,
      getTarget: () => target,
      resolver: resolveExecutionTarget,
      withRuntimeOperation,
    });
    let diagnosis = Object.freeze({
      ok: true,
      ready: false,
      toolAvailable: true,
      toolStatus: "available",
      blockers: Object.freeze(["GENERATION_DOCTOR_NOT_RUN"]),
      combination: clone(combination),
      supportedCombination: clone(supportedCombination),
      doctorReceipt: null,
      targetConfiguration: publicTargetConfiguration(profile, target),
      compatibility: compatibilityFor({ status: "revalidation-required" }),
    });
    const currentDiagnosis = () => doctorLease
      ? diagnosisForLease({ diagnosis, doctorLease, now })
      : clone(diagnosis);
    const assertProfileIdentity = simpleMode
      ? async () => undefined
      : async () => assertRuntimeGenerationSeal({
          workspaceRoot: resolvedWorkspaceRoot,
          releaseDigest,
          profilePath,
          env,
          expected: sealVerification,
        });
    const assertWindowsJobRunnerReady = async () => {
      await assertWindowsJobRunnerIdentity({
        expected: assets.windowsJobRunner,
        supported,
        workspaceRoot: resolvedWorkspaceRoot,
      });
      assertWindowsJobRunnerHostSupport({
        getWindowsBuild,
        minimumWindowsBuild: assets.windowsJobRunner.minimumWindowsBuild,
      });
    };

    const performExplicitPreflight = async () => {
      const preflightTarget = target;
      const preflightTargetGeneration = targetGeneration;
      requireConfiguredTarget(preflightTarget);
      await assertWindowsJobRunnerReady();
      await assertProfileIdentity();
      await assertTargetIdentity(preflightTarget);
      await assertToolingIdentity(tooling);
      const doctor = await (simpleMode ? runSimpleDoctorWithRetry : runDoctor)({
        assets,
        env,
        inheritOpenCodeUserEnvironment: simpleMode,
        manifest,
        playwrightVersion,
        profile,
        runProcess,
        simpleModel,
        simpleVariant,
        stagingRoot,
        supported,
        target: preflightTarget,
        tooling,
      });
      if (simpleMode) {
        profile.provider = doctor.provider;
        profile.model = doctor.model;
        combination.provider = doctor.provider;
        combination.model = doctor.model;
        supportedCombination.provider = doctor.provider;
        supportedCombination.model = doctor.model;
        combinationDigest = digest(combination);
      }
      await assertProfileIdentity();
      await assertTargetIdentity(preflightTarget);
      await assertToolingIdentity(tooling);
      await assertWindowsJobRunnerReady();
      const nextDoctorLease = createDoctorLease(now);
      const simpleCapabilityBinding = simpleMode
        ? createSimpleDoctorCapabilityBinding({
            doctor,
            profile,
            target: preflightTarget,
            targetGeneration: preflightTargetGeneration,
            tooling,
          })
        : null;
      const doctorPayload = {
        schemaVersion: simpleMode
          ? "intranet-opencode-runtime-doctor.v4"
          : "intranet-opencode-runtime-doctor.v3",
        status: "passed",
        verifiedAt: nextDoctorLease.verifiedAt,
        expiresAt: nextDoctorLease.expiresAt,
        combinationDigest,
        supportManifestDigest: digest(manifest),
        ...(simpleMode ? {} : {
          releaseDigest,
          generationSealDigest: sealVerification.sealDigest,
          generationReviewDigest: sealVerification.reviewDigest,
          attestationPayloadDigest: sealVerification.attestationPayloadDigest,
        }),
        generationProfileDigest: profile.generationProfile.digest,
        targetBindingDigest: profile.targetBinding.digest,
        targetGeneration: preflightTargetGeneration,
        targetSnapshotDigest: digestTargetSnapshot({
          profile,
          target: preflightTarget,
          targetGeneration: preflightTargetGeneration,
        }),
        seedDigest: preflightTarget.seed.sha256,
        seedBundleDigest: preflightTarget.seedBundle.digest,
        ...(simpleMode ? {
          capabilityBinding: simpleCapabilityBinding,
          capabilityBindingDigest: digest(simpleCapabilityBinding),
        } : preflightTarget.capabilityBinding ? {
          capabilityBinding: clone(preflightTarget.capabilityBinding),
          capabilityBindingDigest: digest(preflightTarget.capabilityBinding),
        } : {}),
        cliIdentityDigest: tooling.cli.identityDigest,
        nodeIdentityDigest: tooling.node.identityDigest,
        playwrightCliIdentityDigest: tooling.playwright.identityDigest,
        playwrightModuleIdentityDigest: tooling.playwrightModule.identityDigest,
        playwrightSpecParserIdentityDigest: tooling.playwrightSpecParser.identityDigest,
        mcpLauncherDigest: assets.mcpLauncherDigest,
        windowsJobRunnerContractVersion: assets.windowsJobRunner.contractVersion,
        windowsJobRunnerExecutableDigest: assets.windowsJobRunner.executableDigest,
        windowsJobRunnerManifestDigest: assets.windowsJobRunner.manifestDigest,
        configDigest: assets.configDigest,
        promptSetDigest: assets.promptSetDigest,
        roleContractDigest: assets.roleContractDigest,
        agentToolContractVersion: supported.agentToolContractVersion,
        agentToolContractDigest: assets.agentToolContractDigest,
        doctorEvidenceDigest: doctor.evidenceDigest,
        openCodeCapabilityContractId: supported.openCodeCapabilityContractId,
        openCodeCapabilityContractDigest: supported.openCodeCapabilityContractDigest,
        openCodeVerifiedCapabilities: clone(doctor.verifiedCapabilities),
        openCodeDeferredCapabilities: clone(OPENCODE_DEFERRED_CAPABILITIES),
        openCodeCapabilityEvidenceDigest: doctor.capabilityEvidenceDigest,
        roleConclusions: assets.roleConclusions,
        protocols: {
          cli: supported.cliContractVersion,
          export: supported.exportContractVersion,
          output: supported.generationOutputProtocolVersion,
          promptPolicy: supported.promptPolicyVersion,
          roles: supported.roleContractVersion,
          agentTools: supported.agentToolContractVersion,
        },
      };
      const doctorReceipt = { ...doctorPayload, digest: digest(doctorPayload) };
      activeDoctor = doctor;
      doctorLease = nextDoctorLease;
      diagnosis = Object.freeze({
        ok: true,
        ready: true,
        toolAvailable: true,
        toolStatus: "available",
        blockers: Object.freeze([]),
        combination: clone(combination),
        supportedCombination: clone(supportedCombination),
        doctorReceipt: clone(doctorReceipt),
        targetConfiguration: publicTargetConfiguration(profile, preflightTarget),
        compatibility: compatibilityFor({
          status: "compatible",
          verifiedCapabilities: doctor.verifiedCapabilities,
        }),
      });
      return currentDiagnosis();
    };
    const runExplicitPreflight = async () => {
      const cached = currentDiagnosis();
      if (cached.ready) {
        await assertWindowsJobRunnerReady();
        await assertProfileIdentity();
        await assertTargetIdentity(target);
        await assertToolingIdentity(tooling);
        return cached;
      }
      if (preflightInFlight) return preflightInFlight;
      preflightInFlight = performExplicitPreflight();
      try {
        return await preflightInFlight;
      } finally {
        preflightInFlight = null;
      }
    };

    const generationRecoveryToken = Object.freeze({});
    const generationHarness = {
      async run(request, recoveryToken = null) {
        validateGenerationRequestBinding(request, profile.generationProfile);
        if (!activeDoctor || !doctorLease) throw configurationBlocked(["GENERATION_DOCTOR_NOT_RUN"]);
        await assertWindowsJobRunnerReady();
        const generationDoctor = activeDoctor;
        const generationDoctorLease = doctorLease;
        const generationTarget = target;
        const recoveryState = recoveryToken === generationRecoveryToken
          ? ROLE_TOOL_FAILURE_RECOVERY.get(request) || null
          : null;
        if (!recoveryState) {
          assertDoctorLeaseFresh({ doctorLease: generationDoctorLease, now });
        }
        await assertTargetIdentity(generationTarget);
        await assertToolingIdentity(tooling);
        const taskId = String(request.frozenInput.task.id);
        const paths = {
          seed: generationTarget.seed.path,
          plan: `plans/${taskId}.plan.md`,
          spec: `tests/generated/${taskId}.spec.ts`,
        };
        const recoveryContext = recoveryState
          ? {
              blockerCodes: normalizeGenerationSpecStaticBlockers(recoveryState.blockerCodes),
              role: recoveryState.activeRole,
              toolClass: recoveryState.toolClass,
              errorClass: recoveryState.errorClass,
            }
          : null;
        const generationDeadline = recoveryState?.generationDeadline
          ?? (Date.now() + GENERATION_REQUEST_TIMEOUT_MS);
        const roleExecutionCounts = Object.fromEntries(
          GENERATION_ROLE_PHASES.map((role) => [
            role,
            Number.isSafeInteger(recoveryState?.roleExecutionCounts?.[role])
              ? recoveryState.roleExecutionCounts[role]
              : 0,
          ]),
        );
        const priorObservedErrorToolPartCounts = Object.fromEntries(
          GENERATION_ROLE_PHASES.map((role) => [
            role,
            nonNegativeSafeInteger(recoveryState?.observedErrorToolPartCounts?.[role]),
          ]),
        );
        const stageObservedErrorToolPartCounts = Object.fromEntries(
          GENERATION_ROLE_PHASES.map((role) => [role, 0]),
        );
        const roleTasks = governedRoleTasks({ request, paths, recoveryContext });
        if (roleTasks.some(({ prompt }) => (
          Buffer.byteLength(prompt, "utf8") > GENERATION_STDIN_LIMIT
        ))) {
          throw runtimeError(409, "GENERATION_REQUEST_TOO_LARGE", "The frozen generation request is too large.");
        }
        const stage = await createStage({
          assets,
          env,
          inheritOpenCodeUserEnvironment: simpleMode,
          model: profile.model,
          stagingRoot,
          target: generationTarget,
          tooling,
          prefix: "generation-",
          datasetFixture: createDatasetFixture(request),
          healerPreTestPolicy: { generationDeadline, request, specPath: paths.spec },
          mutablePaths: [paths.plan, paths.spec, "test-results/.last-run.json"],
          requiredMutablePaths: [paths.plan, paths.spec],
        });
        const stageRunProcess = createStageProcessRunner({ runProcess, stage, tooling });
        const sessions = {
          parent: null,
          children: [],
          observedChildren: [],
          observedRoots: [],
          verifiedChildren: [],
          runStarted: false,
          title: createSessionTitle(),
        };
        let primaryError = null;
        let retryIsolationConfirmed = false;
        let resultValue = null;
        const conclusions = [];
        try {
          const roleRefs = [];
          let parentContinuityEvidence = {
            taskCarrierDigests: [],
            terminalPartBindings: [],
          };
          let plannerPlanDigest = null;
          for (const roleTask of roleTasks) {
            let result;
            const roleBoundaryInspector = createGovernedRoleBoundaryInspector({
              profile,
              roleTask,
              sessions,
            });
            const roleTimeoutMs = remainingGenerationTimeout(
              generationDeadline,
              GENERATION_ROLE_TIMEOUT_MS,
              { role: roleTask.phase, stage: "next-role-budget" },
            );
            try {
              roleExecutionCounts[roleTask.phase] += 1;
              sessions.runStarted = true;
              result = await stageRunProcess({
                command: tooling.cli.commandPath,
                args: [
                  "--pure",
                  "run",
                  "--agent",
                  ORCHESTRATOR,
                  "--format",
                  "json",
                  "--model",
                  profile.model,
                  ...(simpleVariant ? ["--variant", simpleVariant] : []),
                  "--command",
                  roleTask.command,
                  ...(sessions.parent
                    ? ["--session", sessions.parent]
                    : ["--title", sessions.title]),
                  "--dir",
                  stage.directory,
                ],
                cwd: stage.directory,
                env: roleMcpBoundaryEnvironment({
                  environment: stage.environment,
                  paths,
                  planDigest: plannerPlanDigest,
                  role: roleTask.phase,
                  seedDigest: generationTarget.seed.sha256,
                  healerPreTest: stage.healerPreTest,
                }),
                stdin: roleTask.prompt,
                maxStdinBytes: GENERATION_STDIN_LIMIT,
                timeoutMs: roleTimeoutMs,
                signal: request.signal,
                maxStdoutBytes: 8 * 1024 * 1024,
                maxStderrBytes: 1024 * 1024,
                inspectChunk: roleBoundaryInspector.inspectChunk,
              });
            } catch (error) {
              collectSessionIdsBestEffort(error?.stdout, sessions);
              await verifyStageManifest(stage, { requireMutable: false });
              throw withGenerationTimeoutContext(error, {
                role: roleTask.phase,
                stage: "role-run",
              });
            }
            collectSessionIdsBestEffort(result?.stdout, sessions);
            await verifyStageManifest(stage, { requireMutable: false });
            await assertTargetIdentity(generationTarget);
            await assertToolingIdentity(tooling);
            const roleBoundaryEvidence = roleBoundaryInspector.evidence();
            const inspectorOwnedCompletion = result?.completionReason === "output-inspector"
              && roleBoundaryEvidence !== null;
            if (result?.exitCode !== 0 && !inspectorOwnedCompletion) {
              throw runtimeError(
                502,
                "GENERATION_OPENCODE_PROCESS_FAILED",
                "OpenCode generation exited unsuccessfully.",
              );
            }
            let roleRef;
            try {
              roleRef = decodeGenerationCommandEvents({
                stdout: result.stdout,
                profile,
                roleTask,
                sessions,
              });
            } catch (error) {
              collectSessionIdsBestEffort(result.stdout, sessions);
              throw error;
            }
            if (inspectorOwnedCompletion) {
              roleRef = { ...roleRef, ...roleBoundaryEvidence };
            }
            roleRefs.push(roleRef);
            if (inspectorOwnedCompletion) {
              let parentPrefixResult;
              try {
                parentPrefixResult = await exportOpenCodeSession({
                  command: tooling.cli.commandPath,
                  environment: stage.environment,
                  runProcess: stageRunProcess,
                  sessionId: sessions.parent,
                  signal: request.signal,
                  stageDirectory: stage.directory,
                  timeoutMs: remainingGenerationTimeout(
                    generationDeadline,
                    60_000,
                    { role: roleTask.phase, stage: "parent-continuity-export" },
                  ),
                });
              } catch (error) {
                throw withGenerationTimeoutContext(error, {
                  role: roleTask.phase,
                  stage: "parent-continuity-export",
                });
              }
              parentContinuityEvidence = verifyExportedParentContinuity({
                parentSessionId: sessions.parent,
                priorEvidence: parentContinuityEvidence,
                profile,
                roleRefs,
                roleTasks: roleTasks.slice(0, roleRefs.length),
                stdout: parentPrefixResult.stdout,
              }).evidence;
            }
            const roleTranscriptStdout = await exportSettledRoleTranscript({
              allowedTools: assets.allowedToolsByRole[roleRef.role],
              command: tooling.cli.commandPath,
              environment: stage.environment,
              generationDeadline,
              parentSessionId: sessions.parent,
              paths,
              profile,
              role: roleTask.phase,
              roleRef,
              runProcess: stageRunProcess,
              signal: request.signal,
              stageDirectory: stage.directory,
            });
            const phaseEvidence = await verifyGenerationPhaseOutput({
              directory: stage.directory,
              paths,
              phase: roleTask.phase,
              plannerPlanDigest,
            });
            plannerPlanDigest = phaseEvidence.planDigest;
            const roleOutput = await materializeRoleCheckpointOutput({
              directory: stage.directory,
              paths,
              phase: roleTask.phase,
            });
            const roleConclusion = verifyExportedRoleSession({
              allowedTools: assets.allowedToolsByRole[roleRef.role],
              output: roleOutput,
              parentSessionId: sessions.parent,
              paths,
              profile,
              roleRef,
              setupBinding: roleTask.phase === "generator"
                ? createMcpSetupBinding({
                    launcherDigest: assets.mcpLauncherDigest,
                    planDigest: phaseEvidence.planDigest,
                    seedDigest: generationTarget.seed.sha256,
                    seedPath: paths.seed,
                    windowsJobRunnerManifestDigest: assets.windowsJobRunner.manifestDigest,
                  })
                : null,
              stageDirectory: stage.directory,
              stdout: roleTranscriptStdout,
            });
            addRoleErrorToolPartCount(
              stageObservedErrorToolPartCounts,
              exportedRoleCategory(roleConclusion.role),
              roleConclusion.observedErrorToolPartCount,
            );
            if (roleTask.phase === "generator") {
              if (roleConclusion.lifecycleEvidence.checkpoint.content !== roleOutput.spec.content) {
                throw toolSequenceError({ role: "generator", predicate: "ROLE_EVIDENCE_INVALID" });
              }
              validateRoleStaticSpec({
                content: roleOutput.spec.content,
                predicate: "GENERATOR_CHECKPOINT_STATIC_INVALID",
                request,
                role: "generator",
                toolClass: "generator-write",
              });
            }
            conclusions.push(roleConclusion);
          }
          await verifyStageManifest(stage);
          const materialized = await materializeStagedOutput({
            directory: stage.directory,
            generationOutputProtocolVersion: supported.generationOutputProtocolVersion,
            paths,
          });
          const output = materialized.output;
          const transcript = await verifyRoleTranscripts({
            command: tooling.cli.commandPath,
            conclusions,
            environment: stage.environment,
            generationDeadline,
            output,
            parentSessionId: sessions.parent,
            parentContinuityEvidence,
            role: "healer",
            paths,
            profile,
            roleRefs,
            roleTasks,
            runProcess: stageRunProcess,
            signal: request.signal,
            stageDirectory: stage.directory,
          });
          const healerEvidence = transcript.roleEvidence.healer;
          validateRoleStaticSpec({
            content: output.spec.content,
            healerCompleted: true,
            healerFixmeProvenance: Boolean(
              healerEvidence.changedSpec
              && healerEvidence.debugCount > 0
              && healerEvidence.editCount > 0
            ),
            predicate: "HEALER_FINAL_STATIC_INVALID",
            request,
            role: "healer",
            toolClass: "file-edit",
          });
          const provisionalBrowserAssertionCount = conclusions.reduce((count, conclusion) => (
            count + (conclusion.provisionalBrowserAssertionCount || 0)
          ), 0);
          if (
            provisionalBrowserAssertionCount > 0
            && (
              healerEvidence.changedSpec
              || healerEvidence.debugCount > 0
              || healerEvidence.editCount > 0
            )
          ) {
            const error = runtimeError(
              502,
              "GENERATION_OPENCODE_PROVISIONAL_ASSERTION_NOT_PROVEN",
              "A provisional browser assertion was not proven by an unchanged passing script.",
            );
            error.details = {
              errorClass: "assertion-not-satisfied",
              role: "generator",
              toolClass: "browser-assertion",
            };
            throw error;
          }
          const executionDisposition = classifyGenerationSpecExecution(output.spec.content, {
            healerCompleted: true,
            healerFixmeProvenance: Boolean(
              healerEvidence.changedSpec
              && healerEvidence.debugCount > 0
              && healerEvidence.editCount > 0
            ),
          });
          const officialValidation = await verifyOfficialPlaywrightJsonValidation({
            environment: stage.playwrightEnvironment,
            executionDisposition,
            generationDeadline,
            paths,
            request,
            runProcess: stageRunProcess,
            signal: request.signal,
            specContent: output.spec.content,
            stageDirectory: stage.directory,
            target: generationTarget,
            tooling,
          });
          const generationEvidence = {
            ...transcript.roleEvidence,
            schemaVersion: "intranet-opencode-generation-evidence.v4",
            healer: {
              ...transcript.roleEvidence.healer,
              officialValidation,
            },
          };
          await verifyStageManifest(stage);
          await assertTargetIdentity(generationTarget);
          await assertToolingIdentity(tooling);
          const bindings = {
            inputDigest: request.inputDigest,
            generationRequestDigest: digestGenerationRequest(request),
            outputDigest: digest(output),
            profileDigest: profile.generationProfile.digest,
            combinationDigest,
            configDigest: assets.configDigest,
            promptSetDigest: assets.promptSetDigest,
            roleContractDigest: assets.roleContractDigest,
          };
          const receiptPayload = {
            schemaVersion: "intranet-opencode-transcript-receipt.v4",
            status: "passed",
            protocols: {
              events: supported.cliContractVersion,
              export: supported.exportContractVersion,
              output: supported.generationOutputProtocolVersion,
              roles: supported.roleContractVersion,
            },
            roles: transcript.conclusions.map(({ role }) => {
              const phase = exportedRoleCategory(role);
              return {
                role,
                status: "passed",
                observedErrorToolPartCount: addSafeIntegers(
                  priorObservedErrorToolPartCounts[phase],
                  stageObservedErrorToolPartCounts[phase],
                ),
                provisionalErrorToolPartCount: phase === "generator"
                  ? provisionalBrowserAssertionCount
                  : 0,
              };
            }),
            bindings,
            generationEvidence,
            transcriptDigest: digest({
              parent: transcript.parent,
              sessions: transcript.conclusions,
              stagedOutput: {
                ...materialized.evidence,
                officialValidationDigest: digest(officialValidation),
                reportDigest: officialValidation.reportDigest,
              },
            }),
          };
          resultValue = {
            output,
            transcriptReceipt: { ...receiptPayload, digest: digest(receiptPayload) },
          };
        } catch (error) {
          addRoleErrorToolPartCount(
            stageObservedErrorToolPartCounts,
            error?.details?.role,
            error?.details?.errorToolPartCount,
          );
          primaryError = error;
        } finally {
          const cleanupError = await cleanupRun({
            command: tooling.cli.commandPath,
            environment: stage.environment,
            expectedCommandIdentity: tooling.cli,
            runProcess: stageRunProcess,
            sessions,
            stage,
          });
          if (cleanupError) primaryError = retainSecondaryFailure(primaryError, cleanupError);
          let toolingIdentityError = null;
          try {
            await assertToolingIdentity(tooling);
          } catch (error) {
            toolingIdentityError = error;
            primaryError = retainSecondaryFailure(primaryError, error);
          }
          retryIsolationConfirmed = cleanupError === null && toolingIdentityError === null;
        }
        if (primaryError) {
          const failedRole = primaryError.details?.role;
          const attemptedRoles = Array.isArray(recoveryState?.attemptedRoles)
            ? recoveryState.attemptedRoles
            : [];
          const priorFailureAttempts = Array.isArray(recoveryState?.attempts)
            ? recoveryState.attempts
            : [];
          const roleRecoveryAttempted = attemptedRoles.includes(failedRole);
          const currentFailureAttempt = isRecoverableRoleToolFailure(primaryError)
            ? {
                attempt: roleExecutionCounts[failedRole] || (roleRecoveryAttempted ? 2 : 1),
                errorClass: primaryError.details?.errorClass,
                role: failedRole,
                toolClass: primaryError.details?.toolClass,
              }
            : null;
          const failureAttempts = currentFailureAttempt
            ? [...priorFailureAttempts, currentFailureAttempt].slice(-ROLE_TOOL_FAILURE_ATTEMPT_LIMIT)
            : priorFailureAttempts;
          if (failureAttempts.length > 0) {
            primaryError.details = {
              ...primaryError.details,
              attempts: failureAttempts,
            };
          }
          const observedErrorToolPartCounts = Object.fromEntries(
            GENERATION_ROLE_PHASES.map((role) => [
              role,
              addSafeIntegers(
                priorObservedErrorToolPartCounts[role],
                stageObservedErrorToolPartCounts[role],
              ),
            ]),
          );
          if (
            isRecoverableRoleToolFailure(primaryError)
            && retryIsolationConfirmed
            && ["planner", "generator", "healer"].includes(failedRole)
            && !roleRecoveryAttempted
          ) {
            const ownsRecoveryState = recoveryState === null;
            ROLE_TOOL_FAILURE_RECOVERY.set(request, {
              activeRole: failedRole,
              attemptedRoles: [...attemptedRoles, failedRole],
              attempts: failureAttempts,
              blockerCodes: normalizeGenerationSpecStaticBlockers(primaryError.details?.blockers),
              errorClass: primaryError.details?.errorClass,
              generationDeadline,
              observedErrorToolPartCounts,
              roleExecutionCounts: { ...roleExecutionCounts },
              toolClass: primaryError.details?.toolClass,
            });
            try {
              return await generationHarness.run(request, generationRecoveryToken);
            } finally {
              if (ownsRecoveryState) ROLE_TOOL_FAILURE_RECOVERY.delete(request);
            }
          }
          if (isRecoverableRoleToolFailure(primaryError)) {
            primaryError.details = {
              ...primaryError.details,
              attempts: failureAttempts,
              downstreamRolesStarted: 0,
              recoveryAttempted: roleRecoveryAttempted,
              roleAttempt: roleExecutionCounts[failedRole] || (roleRecoveryAttempted ? 2 : 1),
            };
          }
          throw primaryError;
        }
        return resultValue;
      },
    };

    const createValidator = (captureReceipt, runtimeRequest) => createOpenCodeGenerationAdapter({
      supportedCombination: {
        ...supportedCombination,
        mcpLauncherDigest: assets.mcpLauncherDigest,
        windowsJobRunnerContractVersion: assets.windowsJobRunner.contractVersion,
        windowsJobRunnerExecutableDigest: assets.windowsJobRunner.executableDigest,
        windowsJobRunnerManifestDigest: assets.windowsJobRunner.manifestDigest,
      },
      configuration: combination,
      expectedMcpSetupBinding: {
        launcherDigest: assets.mcpLauncherDigest,
        project: PROJECT_NAME,
        seedDigest: target.seed.sha256,
        seedPath: target.seed.path,
        windowsJobRunnerManifestDigest: assets.windowsJobRunner.manifestDigest,
      },
      processHarness: {
        async run(request) {
          const value = await generationHarness.run(runtimeRequest || request);
          if (typeof captureReceipt === "function") captureReceipt(value.transcriptReceipt);
          return { ...value.output, transcriptReceipt: value.transcriptReceipt };
        },
      },
      now,
      requireDoctorReceipt: false,
    });
    const validator = createValidator();
    const scriptDevelopment = Object.freeze({
      async getTargetConfiguration() {
        return publicTargetConfiguration(profile, target);
      },
      async configureTarget({ baseUrl } = {}) {
        if (typeof baseUrl !== "string") {
          throw runtimeError(
            400,
            "GENERATION_BASE_URL_INVALID",
            "The SUT base URL must be a primitive string.",
          );
        }
        const submittedBaseUrl = baseUrl.trim();
        return withRuntimeOperation(async () => {
          if (profile.targetBinding.targetClass === "reviewed-intranet") {
            throw runtimeError(
              409,
              "GENERATION_TARGET_UI_REVIEW_REQUIRED",
              "Reviewed intranet targets must be resealed outside the running service.",
            );
          }
          let normalizedBaseUrl;
          try {
            validateBaseUrl(submittedBaseUrl, profile.targetBinding.targetClass);
            const parsedBaseUrl = new URL(submittedBaseUrl);
            normalizedBaseUrl = parsedBaseUrl.pathname === "/"
              ? parsedBaseUrl.origin
              : parsedBaseUrl.toString();
          } catch (error) {
            throw runtimeError(
              400,
              String(error?.blockerCode || "GENERATION_BASE_URL_INVALID"),
              "The SUT base URL must be a valid HTTP or HTTPS URL.",
            );
          }
          if (normalizedBaseUrl === target.baseUrl) return publicTargetConfiguration(profile, target);
          if (targetGeneration >= Number.MAX_SAFE_INTEGER) {
            throw runtimeError(
              409,
              "GENERATION_TARGET_GENERATION_EXHAUSTED",
              "The runtime target generation counter is exhausted.",
            );
          }
          const nextTarget = simpleMode
          ? await bindSimpleTarget({
              baseUrl: normalizedBaseUrl,
              profile,
              workspaceRoot: resolvedWorkspaceRoot,
              windowsJobRunner: assets.windowsJobRunner,
            })
            : await bindReviewedTarget({
                assets,
                workspaceRoot: resolvedWorkspaceRoot,
                profileRoot: path.dirname(profilePath),
                profile,
                env: Object.freeze({
                  ...env,
                  [profile.targetBinding.baseUrlRef]: normalizedBaseUrl,
                }),
                sealVerification,
                supported,
              });
          target = nextTarget;
          targetGeneration += 1;
          activeDoctor = null;
          doctorLease = null;
          diagnosis = Object.freeze({
            ok: true,
            ready: false,
            toolAvailable: true,
            toolStatus: "available",
            blockers: Object.freeze(["GENERATION_DOCTOR_NOT_RUN"]),
            combination: clone(combination),
            supportedCombination: clone(supportedCombination),
            doctorReceipt: null,
            targetConfiguration: publicTargetConfiguration(profile, target),
            compatibility: compatibilityFor({ status: "revalidation-required" }),
          });
          return publicTargetConfiguration(profile, target);
        });
      },
      async doctor() {
        return withRuntimeOperation(async () => {
          try {
            await assertWindowsJobRunnerReady();
            await assertProfileIdentity();
            await assertTargetIdentity(target);
            await assertToolingIdentity(tooling);
            return currentDiagnosis();
          } catch (error) {
            activeDoctor = null;
            doctorLease = null;
            diagnosis = Object.freeze({
              ...currentDiagnosis(),
              ready: false,
              toolAvailable: error?.code === "GENERATION_TOOL_IDENTITY_CHANGED" ? false : true,
              toolStatus: error?.code === "GENERATION_TOOL_IDENTITY_CHANGED" ? "unavailable" : "available",
              blockers: [String(error?.code || "GENERATION_SEAL_IDENTITY_CHANGED")],
              doctorReceipt: null,
              compatibility: compatibilityFor({ status: "revalidation-required" }),
            });
            return currentDiagnosis();
          }
        });
      },
      async preflight() {
        return withRuntimeOperation(async () => {
          try {
            return await runExplicitPreflight();
          } catch (error) {
            activeDoctor = null;
            doctorLease = null;
            diagnosis = Object.freeze({
              ok: true,
              ready: false,
              toolAvailable: error?.code === "GENERATION_TOOL_IDENTITY_CHANGED" ? false : true,
              toolStatus: error?.code === "GENERATION_TOOL_IDENTITY_CHANGED" ? "unavailable" : "available",
              blockers: Object.freeze([String(error?.code || error?.blockerCode || "GENERATION_DOCTOR_FAILED")]),
              combination: clone(combination),
              supportedCombination: clone(supportedCombination),
              doctorReceipt: null,
              targetConfiguration: publicTargetConfiguration(profile, target),
              compatibility: compatibilityFor({
                status: error?.blockerCode === "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED"
                  ? "unsupported"
                  : "revalidation-required",
                verifiedCapabilities: error?.verifiedCapabilities || [],
                missingCapabilities: error?.missingCapabilities || [],
              }),
            });
            return currentDiagnosis();
          }
        });
      },
      async develop(request) {
        return withRuntimeOperation(async () => {
          requireConfiguredTarget(target);
          await assertProfileIdentity();
          const activeDiagnosis = currentDiagnosis();
          if (!activeDiagnosis.ready) throw configurationBlocked(activeDiagnosis.blockers);
          const frozenDoctorReceipt = request?.frozenInput?.doctorReceipt;
          if (canonicalJson(frozenDoctorReceipt) !== canonicalJson(activeDiagnosis.doctorReceipt)) {
            throw runtimeError(
              409,
              "GENERATION_TARGET_SNAPSHOT_CHANGED",
              "The doctor receipt no longer belongs to the active target snapshot.",
            );
          }
          let receipt = null;
          const output = await createValidator((value) => {
            receipt = clone(value);
          }, request).develop(initialGenerationValidationRequest(request));
          if (!receipt) {
            throw runtimeError(502, "GENERATION_TRANSCRIPT_RECEIPT_MISSING", "OpenCode transcript proof is missing.");
          }
          return {
            ...output,
            transcriptReceipt: validateTranscriptReceipt({
              receipt,
              request,
              output,
              supported,
              expectedMcpSetupBinding: {
                launcherDigest: assets.mcpLauncherDigest,
                seedDigest: target.seed.sha256,
                seedPath: target.seed.path,
                windowsJobRunnerManifestDigest: assets.windowsJobRunner.manifestDigest,
              },
              expectedStaticBindings: {
                combinationDigest,
                configDigest: assets.configDigest,
                profileDigest: profile.generationProfile.digest,
                promptSetDigest: assets.promptSetDigest,
                roleContractDigest: assets.roleContractDigest,
              },
            }),
          };
        });
      },
      async validate(input) {
        const output = await validator.validate({
          ...input,
          request: initialGenerationValidationRequest(input?.request),
        });
        if (input?.output?.transcriptReceipt === undefined) return output;
        return {
          ...output,
          transcriptReceipt: validateTranscriptReceipt({
            receipt: input.output.transcriptReceipt,
            request: input.request,
            output,
            supported,
            expectedMcpSetupBinding: {
              launcherDigest: assets.mcpLauncherDigest,
              seedDigest: target.seed.sha256,
              seedPath: target.seed.path,
              windowsJobRunnerManifestDigest: assets.windowsJobRunner.manifestDigest,
            },
            expectedStaticBindings: {
              combinationDigest,
              configDigest: assets.configDigest,
              profileDigest: profile.generationProfile.digest,
              promptSetDigest: assets.promptSetDigest,
              roleContractDigest: assets.roleContractDigest,
            },
          }),
        };
      },
    });
    const runtime = {
      scriptDevelopment,
      generationProfiles: Object.freeze([clone(profile.generationProfile)]),
    };
    Object.defineProperty(runtime, "diagnosis", {
      enumerable: true,
      get: currentDiagnosis,
    });
    Object.defineProperty(runtime, "resolvedSensitiveValues", {
      enumerable: false,
      configurable: false,
      get() {
        return Object.freeze([...new Set([
          ...target.sensitiveValues,
          ...simpleProxySensitiveValues,
        ])]);
      },
    });
    Object.defineProperty(runtime, "resolveExecutionTarget", {
      enumerable: false,
      configurable: false,
      writable: false,
      value: resolveExecutionTarget,
    });
    return Object.freeze(runtime);
  } catch (error) {
    return blockedRuntime({
      blockers: [String(error?.blockerCode || "GENERATION_RUNTIME_INITIALIZATION_FAILED")],
      compatibility: unverifiedCompatibility,
      generationProfiles,
      resolveExecutionTarget,
      resolvedSensitiveValues: simpleProxySensitiveValues,
    });
  }
}

function createExecutionTargetResolver({ generationProfile, getTarget }) {
  return async ({ projectId, profileSnapshot, targetRef, signal } = {}) => {
    if (signal?.aborted) {
      throw runtimeError(409, "RUN_CANCELLED", "The Run target resolution was cancelled.");
    }
    if (
      projectId !== generationProfile.projectId
      || canonicalJson(profileSnapshot) !== canonicalJson(generationProfile)
      || canonicalJson(targetRef) !== canonicalJson(generationProfile.targetRef)
    ) {
      throw runtimeError(
        409,
        "RUN_EXECUTION_PROFILE_DRIFT",
        "The reviewed execution profile or target binding changed.",
      );
    }
    const target = getTarget();
    await assertTargetIdentity(target);
    requireConfiguredTarget(target);
    return {
      baseURL: target.baseUrl,
      environment: clone(target.browserEnvironment),
      capabilityBindingDigest: digest(target.capabilityBinding),
    };
  };
}

function installExecutionTargetLease({ generationProfile, getTarget, resolver, withRuntimeOperation }) {
  Object.defineProperty(resolver, "acquireLease", {
    enumerable: false,
    configurable: false,
    writable: false,
    value: async ({ projectId, signal } = {}) => {
      if (signal?.aborted) {
        throw runtimeError(409, "RUN_CANCELLED", "The Run target lease was cancelled before acquisition.");
      }
      if (projectId !== generationProfile.projectId) {
        throw runtimeError(
          409,
          "RUN_EXECUTION_PROFILE_DRIFT",
          "The Run project does not match the reviewed target lease.",
        );
      }
      let reportAcquired;
      let reportAcquireFailure;
      let unlock;
      let acquired = false;
      let releaseRequested = false;
      const acquisition = new Promise((resolve, reject) => {
        reportAcquired = resolve;
        reportAcquireFailure = reject;
      });
      const unlocked = new Promise((resolve) => { unlock = resolve; });
      const heldOperation = withRuntimeOperation(async () => {
        try {
          if (signal?.aborted) {
            throw runtimeError(409, "RUN_CANCELLED", "The Run target lease was cancelled before acquisition.");
          }
          const leasedTarget = getTarget();
          await assertTargetIdentity(leasedTarget);
          acquired = true;
          reportAcquired(leasedTarget);
          await unlocked;
          await assertTargetIdentity(leasedTarget);
        } catch (error) {
          if (!acquired) reportAcquireFailure(error);
          throw error;
        }
      });
      heldOperation.catch(() => undefined);
      const leasedTarget = await acquisition;
      const leasedResolver = createExecutionTargetResolver({
        generationProfile,
        getTarget: () => leasedTarget,
      });
      const release = async () => {
        if (!releaseRequested) {
          releaseRequested = true;
          unlock();
        }
        return heldOperation;
      };
      return Object.freeze({
        async resolve(input) {
          if (releaseRequested) {
            throw runtimeError(409, "RUN_TARGET_LEASE_RELEASED", "The Run target lease has already been released.");
          }
          return leasedResolver(input);
        },
        release,
      });
    },
  });
}

function publicTargetConfiguration(profile, target) {
  const editable = ["runtime-configurable", "neutral-loopback"].includes(
    profile.targetBinding.targetClass,
  );
  return Object.freeze({
    targetClass: profile.targetBinding.targetClass,
    editable,
    persistence: editable ? "service-session" : "sealed-profile",
    baseUrl: editable ? target.baseUrl : null,
  });
}

function requireConfiguredTarget(target) {
  if (typeof target?.baseUrl !== "string" || !target.baseUrl) {
    throw runtimeError(
      409,
      "TARGET_REQUIRED",
      "Set the SUT URL before preflight, script generation, or execution.",
    );
  }
}

function digestTargetSnapshot({ profile, target, targetGeneration }) {
  return digest({
    schemaVersion: "intranet-runtime-target-snapshot.v1",
    generationProfileDigest: profile.generationProfile.digest,
    targetBindingDigest: profile.targetBinding.digest,
    targetGeneration,
    capabilityBindingDigest: digest(target.capabilityBinding),
    targetConfiguration: publicTargetConfiguration(profile, target),
  });
}

async function assertTargetIdentity(target) {
  try {
    if (target.caIdentity) {
      const observed = await inspectRegularFileIdentity(target.caIdentity.commandPath);
      if (!sameToolIdentity(target.caIdentity, observed)) throw new Error("CA identity changed");
    }
  } catch {
    throw runtimeError(
      409,
      "GENERATION_TARGET_BINDING_CHANGED",
      "A reviewed generation target binding changed after doctor verification.",
    );
  }
}

function blockedRuntime({
  blockers,
  compatibility = null,
  combination = null,
  supportedCombination = null,
  doctorReceipt = null,
  generationProfiles = [],
  resolveExecutionTarget = null,
  resolvedSensitiveValues = [],
}) {
  const diagnosis = Object.freeze({
    ok: true,
    ready: false,
    toolAvailable: compatibility?.toolAvailable === true,
    toolStatus: compatibility?.toolAvailable === true ? "available" : "unavailable",
    blockers: Object.freeze([...new Set(blockers)].sort()),
    combination: clone(combination),
    supportedCombination: clone(supportedCombination),
    doctorReceipt: clone(doctorReceipt),
    compatibility: clone(compatibility),
  });
  const scriptDevelopment = Object.freeze({
    async doctor() {
      return clone(diagnosis);
    },
    async preflight() {
      return clone(diagnosis);
    },
    async develop() {
      throw configurationBlocked(diagnosis.blockers);
    },
    async validate() {
      throw configurationBlocked(diagnosis.blockers);
    },
  });
  const runtime = {
    scriptDevelopment,
    generationProfiles: Object.freeze(clone(generationProfiles)),
    diagnosis: clone(diagnosis),
  };
  Object.defineProperty(runtime, "resolvedSensitiveValues", {
    enumerable: false,
    configurable: false,
    writable: false,
    value: Object.freeze([...new Set(resolvedSensitiveValues)]),
  });
  if (typeof resolveExecutionTarget === "function") {
    Object.defineProperty(runtime, "resolveExecutionTarget", {
      enumerable: false,
      configurable: false,
      writable: false,
      value: resolveExecutionTarget,
    });
  }
  return Object.freeze(runtime);
}

async function readJsonContract(filePath, blockerCode) {
  try {
    const bytes = await readRegularFile(filePath, {
      blockerCode,
      maxBytes: 1024 * 1024,
      requirePathIdentity: true,
    });
    return JSON.parse(bytes.toString("utf8"));
  } catch (error) {
    if (error?.blockerCode) throw error;
    throw blocker(blockerCode);
  }
}

function selectSupportedCombination(manifest) {
  const keys = [
    "agentToolContractDigest", "agentToolContractVersion",
    "cliContractVersion", "configDigest", "dataLoaderDigest", "exportContractVersion", "generationOutputProtocolVersion",
    "id", "mcpLauncherDigest", "nodeVersion", "openCodeCapabilityContractDigest", "openCodeCapabilityContractId",
    "playwrightSpecParserDigest", "playwrightVersion", "promptSetDigest",
    "promptPolicyVersion", "roleContractDigest", "roleContractVersion",
    "windowsJobRunnerContractVersion", "windowsJobRunnerManifestDigest",
  ];
  const combination = manifest?.combinations?.[0];
  if (
    !hasExactKeys(manifest, ["combinations", "schemaVersion"])
    || manifest.schemaVersion !== "intranet-opencode-supported-combinations.v1"
    || !Array.isArray(manifest.combinations)
    || manifest.combinations.length !== 1
    || !hasSupportedCombinationKeys(combination, keys)
    || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{7,159}$/.test(String(combination.id || ""))
    || ["nodeVersion", "playwrightVersion"].some((key) => (
      !/^\d+\.\d+\.\d+$/.test(String(combination[key] || ""))
    ))
    || [
      "cliContractVersion", "exportContractVersion", "generationOutputProtocolVersion",
      "openCodeCapabilityContractId", "promptPolicyVersion", "roleContractVersion", "agentToolContractVersion",
      "windowsJobRunnerContractVersion",
    ].some((key) => !/^[a-zA-Z0-9][a-zA-Z0-9._-]{3,159}$/.test(String(combination[key] || "")))
    || [
      "agentToolContractDigest", "configDigest", "dataLoaderDigest", "mcpLauncherDigest",
      "openCodeCapabilityContractDigest", "playwrightSpecParserDigest", "promptSetDigest", "roleContractDigest",
      "windowsJobRunnerManifestDigest",
    ].some((key) => (
      !SHA256_PATTERN.test(String(combination[key] || ""))
    ))
    || combination.openCodeCapabilityContractId !== OPENCODE_CAPABILITY_CONTRACT_ID
    || combination.openCodeCapabilityContractDigest !== OPENCODE_CAPABILITY_CONTRACT_DIGEST
  ) throw blocker("GENERATION_SUPPORT_MANIFEST_INVALID");
  return Object.fromEntries(keys.map((key) => [key, clone(combination[key])]));
}

function hasSupportedCombinationKeys(combination, requiredKeys) {
  if (!isPlainObject(combination)) return false;
  const allowed = new Set([...requiredKeys, "openCodeVersion", "openCodeVersionPolicy"]);
  return requiredKeys.every((key) => Object.hasOwn(combination, key))
    && Object.keys(combination).every((key) => allowed.has(key));
}

function resolveProfilePath(workspaceRoot, configuredPath) {
  const resolved = path.isAbsolute(configuredPath)
    ? path.resolve(configuredPath)
    : path.resolve(workspaceRoot, configuredPath);
  if (!path.isAbsolute(configuredPath) && !isInsideOrSame(workspaceRoot, resolved)) {
    throw blocker("GENERATION_PROFILE_PATH_FORBIDDEN");
  }
  return resolved;
}

async function verifyRuntimeGenerationSeal({ workspaceRoot, releaseDigest, profilePath, env }) {
  try {
    return await verifyGenerationOnboarding({
      releaseRoot: workspaceRoot,
      releaseDigest,
      profileFile: profilePath,
      env,
    });
  } catch (error) {
    const mapped = new Map([
      ["LIFECYCLE_GENERATION_PROFILE_INVALID", "GENERATION_PROFILE_INVALID"],
      ["LIFECYCLE_GENERATION_ISOLATION_ATTESTATION_INVALID", "GENERATION_ISOLATION_CONTRACT_ATTESTATION_INVALID"],
      ["LIFECYCLE_GENERATION_ENDPOINT_RECEIPT_INVALID", "GENERATION_MODEL_ENDPOINT_RECEIPT_INVALID"],
      ["LIFECYCLE_GENERATION_NETWORK_RECEIPT_INVALID", "GENERATION_NETWORK_POLICY_RECEIPT_INVALID"],
      ["LIFECYCLE_GENERATION_HOST_APPROVAL_MISSING", "GENERATION_TARGET_HOST_APPROVAL_MISSING"],
      ["LIFECYCLE_GENERATION_HOST_APPROVAL_INVALID", "GENERATION_TARGET_HOST_APPROVAL_INVALID"],
      ["LIFECYCLE_GENERATION_HOST_APPROVAL_MISMATCH", "GENERATION_TARGET_HOST_APPROVAL_MISMATCH"],
      ["LIFECYCLE_GENERATION_SECRET_RECEIPT_INVALID", "GENERATION_SECRET_ISOLATION_RECEIPT_INVALID"],
      ["LIFECYCLE_GENERATION_PLAN_RELEASE_DRIFT", "GENERATION_PROFILE_RELEASE_DRIFT"],
    ]);
    const blockerCode = mapped.get(error?.code) || "GENERATION_SEAL_INVALID";
    throw blocker(blockerCode);
  }
}

async function assertRuntimeGenerationSeal({
  workspaceRoot,
  releaseDigest,
  profilePath,
  env,
  expected,
}) {
  let observed;
  try {
    observed = await verifyRuntimeGenerationSeal({ workspaceRoot, releaseDigest, profilePath, env });
  } catch (error) {
    throw runtimeError(503, "GENERATION_SEAL_IDENTITY_CHANGED", "The verified Generation seal changed after doctor.", undefined, error);
  }
  if (
    observed.releaseDigest !== expected.releaseDigest
    || observed.reviewDigest !== expected.reviewDigest
    || observed.sealDigest !== expected.sealDigest
    || observed.profileSha256 !== expected.profileSha256
    || observed.attestationPayloadDigest !== expected.attestationPayloadDigest
    || observed.verificationMode !== expected.verificationMode
    || observed.osVerificationExecuted !== false
    || canonicalJson(observed.verifiedProfile) !== canonicalJson(expected.verifiedProfile)
    || canonicalJson(observed.verifiedSeal) !== canonicalJson(expected.verifiedSeal)
    || canonicalJson(observed.verifiedAttestation) !== canonicalJson(expected.verifiedAttestation)
    || canonicalJson(observed.verifiedPlanEvidence) !== canonicalJson(expected.verifiedPlanEvidence)
  ) throw runtimeError(503, "GENERATION_SEAL_IDENTITY_CHANGED", "The verified Generation seal changed after doctor.");
}

function normalizeProfileConfiguration(value) {
  if (
    !hasExactKeys(value, [
      "generationProfile", "model", "provider", "schemaVersion", "targetBinding",
    ])
    || value.schemaVersion !== "intranet-generation-profile.v3"
  ) throw blocker("GENERATION_PROFILE_INVALID");
  const generationProfile = value.generationProfile;
  const targetBinding = value.targetBinding;
  if (
    !hasExactKeys(generationProfile, [
      "digest", "id", "projectId", "reviewStatus", "secretRefs", "targetRef", "version",
    ])
    || !hasExactKeys(generationProfile?.targetRef, ["id", "kind"])
    || !hasExactKeys(targetBinding, [
      "baseUrlRef", "bindingMacKeyRef", "browserTransport", "credentialRef", "digest",
      "hostnameApprovalRef", "id", "isolationContractAttestation", "modelEndpointPolicyRef", "modelEndpointReceipt",
      "modelTransport", "networkPolicyRef", "networkReceipt", "reviewStatus",
      "secretIsolationReceipt", "seedBundle", "targetClass", "targetRef", "version",
    ])
    || !hasExactKeys(targetBinding?.targetRef, ["id", "kind"])
    || !hasExactKeys(targetBinding?.modelTransport, [
      "endpointHostRef", "gatewayUrlRef", "httpProxyRef", "httpsProxyRef", "noProxyRef",
      "nodeExtraCaCertRef",
    ])
    || !hasExactKeys(targetBinding?.browserTransport, ["proxyRef", "strategy"])
    || !hasExactKeys(targetBinding?.credentialRef, ["id", "kind"])
    || !validSeedBundleReference(targetBinding?.seedBundle)
    || !validNetworkPolicyReference(targetBinding?.networkPolicyRef)
    || !validNetworkPolicyReference(targetBinding?.modelEndpointPolicyRef)
    || !validNetworkReceiptReference(targetBinding?.networkReceipt)
    || !validNetworkReceiptReference(targetBinding?.modelEndpointReceipt)
    || !validNetworkReceiptReference(targetBinding?.isolationContractAttestation)
    || !validNetworkReceiptReference(targetBinding?.secretIsolationReceipt)
  ) throw blocker("GENERATION_PROFILE_FIELD_FORBIDDEN");
  const referencedEnvironmentKeys = [
    targetBinding.baseUrlRef,
    targetBinding.bindingMacKeyRef,
    ...(targetBinding.hostnameApprovalRef === null ? [] : [targetBinding.hostnameApprovalRef]),
    ...generationProfile.secretRefs,
    ...Object.values(targetBinding.modelTransport).filter((entry) => entry !== null),
    ...(targetBinding.browserTransport.proxyRef === null ? [] : [targetBinding.browserTransport.proxyRef]),
  ];
  if (
    typeof value.provider !== "string"
    || typeof value.model !== "string"
    || (!isPlaceholder(value.provider) && !isSafeOpenCodeProviderSelection(value.provider))
    || (!isPlaceholder(value.model) && !isSafeOpenCodeModelSelection(value.model))
    || !SAFE_IDENTIFIER_PATTERN.test(String(generationProfile.id || ""))
    || !SAFE_IDENTIFIER_PATTERN.test(String(generationProfile.projectId || ""))
    || !Number.isSafeInteger(generationProfile.version)
    || generationProfile.version <= 0
    || !SHA256_PATTERN.test(String(generationProfile.digest || ""))
    || generationProfile.reviewStatus !== "approved"
    || !validTargetRef(generationProfile.targetRef)
    || !Array.isArray(generationProfile.secretRefs)
    || generationProfile.secretRefs.length > 32
    || generationProfile.secretRefs.some((key) => !validEnvironmentReference(key))
    || new Set(generationProfile.secretRefs).size !== generationProfile.secretRefs.length
    || canonicalJson(generationProfile.secretRefs) !== canonicalJson([...generationProfile.secretRefs].sort())
    || !SAFE_IDENTIFIER_PATTERN.test(String(targetBinding.id || ""))
    || !Number.isSafeInteger(targetBinding.version)
    || targetBinding.version <= 0
    || targetBinding.reviewStatus !== "approved"
    || !SHA256_PATTERN.test(String(targetBinding.digest || ""))
    || !["runtime-configurable", "neutral-loopback", "reviewed-intranet"].includes(targetBinding.targetClass)
    || !validTargetRef(targetBinding.targetRef)
    || !validEnvironmentReference(targetBinding.baseUrlRef)
    || targetBinding.bindingMacKeyRef !== "INTRANET_BINDING_MAC_KEY"
    || !SAFE_IDENTIFIER_PATTERN.test(String(targetBinding.credentialRef.id || ""))
    || targetBinding.credentialRef.kind !== "opencode-auth"
    || targetBinding.modelEndpointPolicyRef === null
    || (["runtime-configurable", "neutral-loopback"].includes(targetBinding.targetClass)
      && targetBinding.hostnameApprovalRef !== null)
    || (targetBinding.targetClass === "reviewed-intranet"
      && !validEnvironmentReference(targetBinding.hostnameApprovalRef))
    || Object.values(targetBinding.modelTransport).some((ref) => (
      ref !== null && !validEnvironmentReference(ref)
    ))
    || (targetBinding.browserTransport.proxyRef !== null
      && !validEnvironmentReference(targetBinding.browserTransport.proxyRef))
    || !["direct", "playwright-proxy"].includes(targetBinding.browserTransport.strategy)
    || (targetBinding.browserTransport.strategy === "direct"
      && targetBinding.browserTransport.proxyRef !== null)
    || (targetBinding.browserTransport.strategy === "playwright-proxy"
      && targetBinding.browserTransport.proxyRef === null)
    || new Set(referencedEnvironmentKeys).size !== referencedEnvironmentKeys.length
  ) throw blocker("GENERATION_PROFILE_INVALID");
  return clone(value);
}

function validSeedBundleReference(value) {
  return hasExactKeys(value, ["digest", "entry", "files", "id", "manifest"])
    && SAFE_IDENTIFIER_PATTERN.test(String(value.id || ""))
    && isSafeRelativePath(String(value.entry || ""))
    && String(value.entry).startsWith("tests/")
    && hasExactKeys(value.manifest, ["path", "sha256"])
    && isSafeRelativePath(String(value.manifest.path || ""))
    && SHA256_PATTERN.test(String(value.manifest.sha256 || ""))
    && SHA256_PATTERN.test(String(value.digest || ""))
    && Array.isArray(value.files)
    && value.files.length > 0
    && value.files.length <= 32
    && value.files.every((file) => (
      hasExactKeys(file, ["path", "sha256"])
      && isSafeRelativePath(String(file.path || ""))
      && String(file.path).startsWith("tests/")
      && SHA256_PATTERN.test(String(file.sha256 || ""))
    ))
    && new Set(value.files.map(({ path: filePath }) => filePath)).size === value.files.length
    && value.files.some(({ path: filePath }) => filePath === value.entry);
}

function validNetworkPolicyReference(value) {
  return value === null || (
    hasExactKeys(value, ["digest", "id"])
    && SAFE_IDENTIFIER_PATTERN.test(String(value.id || ""))
    && SHA256_PATTERN.test(String(value.digest || ""))
  );
}

function validNetworkReceiptReference(value) {
  return value === null || (
    hasExactKeys(value, ["path", "sha256"])
    && isSafeRelativePath(String(value.path || ""))
    && SHA256_PATTERN.test(String(value.sha256 || ""))
  );
}

function validEnvironmentReference(value) {
  return /^[A-Z][A-Z0-9_]{0,127}$/.test(String(value || ""))
    && !isForbiddenTargetEnvRef(value);
}

function validateProfileBindings(profile) {
  if (isPlaceholder(profile.provider)) throw blocker("GENERATION_PROVIDER_PLACEHOLDER");
  if (isPlaceholder(profile.model)) throw blocker("GENERATION_MODEL_PLACEHOLDER");
  if (!profile.model.startsWith(`${profile.provider}/`)) {
    throw blocker("GENERATION_MODEL_PROVIDER_MISMATCH");
  }
  if (digest(omitDigest(profile.generationProfile)) !== profile.generationProfile.digest) {
    throw blocker("GENERATION_PROFILE_DIGEST_MISMATCH");
  }
  if (digest(omitDigest(profile.targetBinding)) !== profile.targetBinding.digest) {
    throw blocker("GENERATION_TARGET_BINDING_DIGEST_MISMATCH");
  }
  if (canonicalJson(profile.generationProfile.targetRef) !== canonicalJson(profile.targetBinding.targetRef)) {
    throw blocker("GENERATION_TARGET_BINDING_REF_MISMATCH");
  }
}

function createSimpleProfileConfiguration({ model }) {
  const [provider] = model.split("/");
  const targetRef = Object.freeze({
    kind: "runtime-configurable-target",
    id: "TARGET-LOCAL",
  });
  const generationProfilePayload = {
    id: "PROFILE-LOCAL",
    projectId: "project-local",
    version: 1,
    reviewStatus: "approved",
    targetRef: clone(targetRef),
    secretRefs: [],
  };
  const targetBindingPayload = {
    id: "TARGET-BINDING-LOCAL",
    version: 1,
    reviewStatus: "approved",
    targetClass: "runtime-configurable",
    targetRef: clone(targetRef),
  };
  return {
    schemaVersion: "intranet-generation-profile.simple.v1",
    provider,
    model,
    generationProfile: Object.freeze({
      ...generationProfilePayload,
      digest: digest(generationProfilePayload),
    }),
    targetBinding: Object.freeze({
      ...targetBindingPayload,
      digest: digest(targetBindingPayload),
    }),
  };
}

async function bindSimpleTarget({ baseUrl, profile, windowsJobRunner, workspaceRoot }) {
  if (baseUrl !== null) validateBaseUrl(baseUrl, "runtime-configurable");
  const manifestPath = path.join(
    workspaceRoot,
    "config",
    "intranet-opencode",
    "seed",
    "manifest.json",
  );
  const manifestBytes = await readRegularFile(manifestPath, {
    blockerCode: "GENERATION_SEED_MANIFEST_INVALID",
    maxBytes: 1024 * 1024,
    requirePathIdentity: true,
  });
  let manifest;
  try {
    manifest = JSON.parse(manifestBytes.toString("utf8"));
  } catch {
    throw blocker("GENERATION_SEED_MANIFEST_INVALID");
  }
  if (!hasExactKeys(manifest, ["digest", "entry", "files", "id", "schemaVersion"])) {
    throw blocker("GENERATION_SEED_MANIFEST_INVALID");
  }
  const seedBundle = await bindSeedBundle({
    workspaceRoot,
    reference: {
      id: manifest.id,
      entry: manifest.entry,
      files: manifest.files,
      digest: manifest.digest,
      manifest: {
        path: "config/intranet-opencode/seed/manifest.json",
        sha256: rawDigest(manifestBytes),
      },
    },
  });
  const seed = seedBundle.files.find(({ path: filePath }) => filePath === seedBundle.entry);
  const capabilityBinding = Object.freeze({
    schemaVersion: "intranet-runtime-target-binding.simple.v1",
    generationProfileDigest: profile.generationProfile.digest,
    targetBindingDigest: profile.targetBinding.digest,
    targetClass: "runtime-configurable",
    targetRef: clone(profile.generationProfile.targetRef),
    baseUrlDigest: baseUrl === null ? null : rawDigest(baseUrl),
    seedBundleDigest: seedBundle.digest,
    windowsJobRunner: windowsJobRunnerCapabilityBinding(windowsJobRunner),
  });
  return Object.freeze({
    baseUrl,
    baseUrlRef: null,
    browserEnvironment: Object.freeze({}),
    browserProxy: null,
    capabilityBinding,
    seed: Object.freeze(seed),
    seedBundle,
    transportEnvironment: Object.freeze({}),
    sensitiveValues: Object.freeze(baseUrl === null ? [] : [baseUrl]),
    caIdentity: null,
  });
}

function createSimpleDoctorCapabilityBinding({
  doctor,
  profile,
  target,
  targetGeneration,
  tooling,
}) {
  return Object.freeze({
    schemaVersion: "intranet-opencode-capability-binding.simple.v3",
    generationProfileDigest: profile.generationProfile.digest,
    targetBindingDigest: profile.targetBinding.digest,
    targetGeneration,
    targetSnapshotDigest: digest(target.capabilityBinding),
    provider: doctor.provider,
    model: doctor.model,
    variant: doctor.variant || null,
    cliIdentityDigest: tooling.cli.identityDigest,
    nodeIdentityDigest: tooling.node.identityDigest,
    playwrightCliIdentityDigest: tooling.playwright.identityDigest,
    windowsJobRunner: clone(target.capabilityBinding.windowsJobRunner),
    seedBundle: Object.freeze({
      id: target.seedBundle.id,
      entry: target.seedBundle.entry,
      manifestDigest: target.seedBundle.manifestDigest,
      bundleDigest: target.seedBundle.digest,
      files: Object.freeze(target.seedBundle.files.map(({ path: filePath, sha256 }) => ({
        path: filePath,
        sha256,
      }))),
    }),
  });
}

function windowsJobRunnerCapabilityBinding(windowsJobRunner) {
  if (
    !isPlainObject(windowsJobRunner)
    || !SAFE_IDENTIFIER_PATTERN.test(String(windowsJobRunner.contractVersion || ""))
    || !SHA256_PATTERN.test(String(windowsJobRunner.manifestDigest || ""))
    || !SHA256_PATTERN.test(String(windowsJobRunner.executableDigest || ""))
  ) throw blocker("GENERATION_WINDOWS_JOB_RUNNER_INVALID");
  return Object.freeze({
    contractVersion: windowsJobRunner.contractVersion,
    manifestDigest: windowsJobRunner.manifestDigest,
    executableDigest: windowsJobRunner.executableDigest,
  });
}

async function bindReviewedTarget({
  assets,
  workspaceRoot,
  profileRoot,
  profile,
  env,
  sealVerification,
  supported,
}) {
  const baseUrl = String(env[profile.targetBinding.baseUrlRef] || "").trim() || null;
  if (baseUrl === null && profile.targetBinding.targetClass !== "runtime-configurable") {
    throw blocker("GENERATION_BASE_URL_MISSING");
  }
  const baseUrlHostname = baseUrl === null
    ? null
    : validateBaseUrl(baseUrl, profile.targetBinding.targetClass);
  const bindingMacKey = String(env[profile.targetBinding.bindingMacKeyRef] || "");
  if (
    Buffer.byteLength(bindingMacKey, "utf8") < 32
    || Buffer.byteLength(bindingMacKey, "utf8") > 1024
    || /[\u0000\r\n]/.test(bindingMacKey)
  ) throw blocker("GENERATION_BINDING_MAC_KEY_INVALID");
  const hostnameApproval = bindTargetHostnameApproval({
    baseUrlHostname,
    bindingMacKey,
    env,
    reference: profile.targetBinding.hostnameApprovalRef,
    targetClass: profile.targetBinding.targetClass,
  });
  const endpointHost = String(env[profile.targetBinding.modelTransport.endpointHostRef] || "").trim();
  if (!isValidEndpointHost(endpointHost)) throw blocker("GENERATION_MODEL_ENDPOINT_HOST_INVALID");
  const gatewayUrl = profile.targetBinding.modelTransport.gatewayUrlRef === null
    ? null
    : String(env[profile.targetBinding.modelTransport.gatewayUrlRef] || "").trim();
  if (gatewayUrl !== null) validateGatewayUrl(gatewayUrl);
  const targetPolicyDigest = digest({
    schemaVersion: "intranet-target-capability-policy.v1",
    generationProfileDigest: profile.generationProfile.digest,
    targetBinding: targetCapabilityPolicy(profile.targetBinding),
  });
  if (profile.targetBinding.modelEndpointReceipt === null) {
    throw blocker("GENERATION_MODEL_ENDPOINT_RECEIPT_REQUIRED");
  }
  const modelTransport = await bindModelTransport({
    bindingMacKey,
    env,
    references: profile.targetBinding.modelTransport,
  });
  const browserTransport = bindBrowserTransport({
    bindingMacKey,
    env,
    reference: profile.targetBinding.browserTransport,
  });
  const attestation = sealVerification.verifiedAttestation;
  const endpointReceipt = await readDeploymentReceipt({
    profileRoot,
    reference: profile.targetBinding.modelEndpointReceipt,
    blockerCode: "GENERATION_MODEL_ENDPOINT_RECEIPT_INVALID",
  });
  const endpointHostMac = capabilityValueMac(bindingMacKey, "modelEndpointHost", endpointHost);
  const gatewayUrlMac = gatewayUrl === null
    ? null
    : capabilityValueMac(bindingMacKey, "modelGatewayUrl", gatewayUrl);
  validateModelEndpointReceipt({
    receipt: endpointReceipt.value,
    profile,
    targetPolicyDigest,
    endpointHostMac,
    gatewayUrlMac,
  });
  const networkPolicy = await bindNetworkPolicy({
    baseUrl,
    bindingMacKey,
    hostnameApproval,
    profile,
    profileRoot,
    targetPolicyDigest,
  });
  const secretIsolation = await bindSecretIsolation({
    profile,
    profileRoot,
    targetPolicyDigest,
  });
  const seedBundle = await bindSeedBundle({
    workspaceRoot,
    reference: profile.targetBinding.seedBundle,
  });
  const seed = seedBundle.files.find(({ path: filePath }) => filePath === seedBundle.entry);
  const capabilityBinding = Object.freeze({
    schemaVersion: "intranet-opencode-capability-binding.v1",
    generationProfileDigest: profile.generationProfile.digest,
    targetBindingDigest: profile.targetBinding.digest,
    targetClass: profile.targetBinding.targetClass,
    targetRef: clone(profile.targetBinding.targetRef),
    baseUrl: baseUrl === null ? null : Object.freeze({
      ref: profile.targetBinding.baseUrlRef,
      valueMac: capabilityValueMac(bindingMacKey, "baseUrl", baseUrl),
    }),
    secretRefs: Object.freeze([...profile.generationProfile.secretRefs]),
    credentialRef: clone(profile.targetBinding.credentialRef),
    modelTransport: Object.freeze({
      endpointHost: Object.freeze({
        ref: profile.targetBinding.modelTransport.endpointHostRef,
        valueMac: endpointHostMac,
      }),
      gatewayUrl: gatewayUrl === null ? null : Object.freeze({
        ref: profile.targetBinding.modelTransport.gatewayUrlRef,
        valueMac: gatewayUrlMac,
      }),
      httpProxy: modelTransport.capability.httpProxy,
      httpsProxy: modelTransport.capability.httpsProxy,
      noProxy: modelTransport.capability.noProxy,
      nodeExtraCaCert: modelTransport.capability.nodeExtraCaCert,
    }),
    browserTransport: Object.freeze({
      strategy: browserTransport.capability.strategy,
      proxy: browserTransport.capability.proxy,
    }),
    networkPolicy: networkPolicy.capability,
    modelEndpointPolicy: Object.freeze({
      ref: clone(profile.targetBinding.modelEndpointPolicyRef),
      receipt: receiptEvidence(profile.targetBinding.modelEndpointReceipt, endpointReceipt.digest),
    }),
    isolationContractAttestation: Object.freeze({
      receipt: receiptEvidence(
        profile.targetBinding.isolationContractAttestation,
        profile.targetBinding.isolationContractAttestation.sha256,
      ),
      assuranceClass: "operator-reviewed-contract",
      payloadDigest: sealVerification.attestationPayloadDigest,
    }),
    secretIsolation,
    windowsJobRunner: windowsJobRunnerCapabilityBinding(assets.windowsJobRunner),
    seedBundle: Object.freeze({
      id: seedBundle.id,
      entry: seedBundle.entry,
      manifestDigest: seedBundle.manifestDigest,
      bundleDigest: seedBundle.digest,
      files: Object.freeze(seedBundle.files.map(({ path: filePath, sha256 }) => ({
        path: filePath,
        sha256,
      }))),
    }),
  });
  return Object.freeze({
    baseUrl,
    baseUrlRef: profile.targetBinding.baseUrlRef,
    browserEnvironment: Object.freeze({ ...browserTransport.environment }),
    browserProxy: browserTransport.runtime,
    capabilityBinding,
    seed: Object.freeze(seed),
    seedBundle,
    transportEnvironment: Object.freeze({
      ...modelTransport.environment,
      ...browserTransport.environment,
    }),
    sensitiveValues: Object.freeze([
      baseUrl,
      hostnameApproval?.source,
      hostnameApproval?.value,
      endpointHost,
      gatewayUrl,
      providerAuthenticationEnvironment(env).OPENCODE_AUTH_CONTENT,
      ...providerAuthenticationSensitiveValues(env.OPENCODE_AUTH_CONTENT),
      ...profile.generationProfile.secretRefs.map((reference) => env[reference]),
      ...modelTransport.sensitiveValues,
      ...browserTransport.sensitiveValues,
    ].filter((value) => typeof value === "string" && value)),
    caIdentity: modelTransport.caIdentity,
  });
}

async function bindSecretIsolation({ profile, profileRoot, targetPolicyDigest }) {
  const { secretRefs } = profile.generationProfile;
  const reference = profile.targetBinding.secretIsolationReceipt;
  if (secretRefs.length === 0) {
    if (reference !== null) throw blocker("GENERATION_SECRET_ISOLATION_RECEIPT_FORBIDDEN");
    return null;
  }
  if (reference === null) throw blocker("GENERATION_SECRET_ISOLATION_REQUIRED");
  const bound = await readDeploymentReceipt({
    profileRoot,
    reference,
    blockerCode: "GENERATION_SECRET_ISOLATION_RECEIPT_INVALID",
  });
  const receipt = bound.value;
  const expectedControls = {
    modelPromptAccessToRawValues: false,
    mcpAccessToRawValues: false,
    runtimePassesRawValuesToChildren: false,
    runtimeReadsForExfiltrationGuardOnly: true,
  };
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
    || canonicalJson(receipt.secretRefs) !== canonicalJson(secretRefs)
    || receipt.accessMode !== "out-of-band/preauthenticated"
    || canonicalJson(receipt.controls) !== canonicalJson(expectedControls)
  ) throw blocker("GENERATION_SECRET_ISOLATION_RECEIPT_INVALID");
  return Object.freeze({
    receipt: receiptEvidence(reference, bound.digest),
  });
}

async function bindModelTransport({ bindingMacKey, env, references }) {
  const capability = {};
  const environment = {};
  const sensitiveValues = [];
  const proxyContracts = [
    ["httpProxyRef", "httpProxy", "HTTP_PROXY", "modelHttpProxy"],
    ["httpsProxyRef", "httpsProxy", "HTTPS_PROXY", "modelHttpsProxy"],
  ];
  for (const [refKey, capabilityKey, environmentKey, label] of proxyContracts) {
    const ref = references[refKey];
    if (ref === null) {
      capability[capabilityKey] = null;
      continue;
    }
    const value = String(env[ref] || "").trim();
    if (!value) throw blocker("GENERATION_MODEL_PROXY_MISSING");
    validateProxyUrl(value);
    environment[environmentKey] = value;
    sensitiveValues.push(value);
    capability[capabilityKey] = Object.freeze({
      ref,
      valueMac: capabilityValueMac(bindingMacKey, label, value),
    });
  }
  if (references.noProxyRef === null) {
    capability.noProxy = null;
  } else {
    const value = String(env[references.noProxyRef] || "").trim();
    if (!value) throw blocker("GENERATION_NO_PROXY_MISSING");
    validateNoProxy(value);
    environment.NO_PROXY = value;
    sensitiveValues.push(value);
    capability.noProxy = Object.freeze({
      ref: references.noProxyRef,
      valueMac: capabilityValueMac(bindingMacKey, "modelNoProxy", value),
    });
  }
  let caIdentity = null;
  if (references.nodeExtraCaCertRef === null) {
    capability.nodeExtraCaCert = null;
  } else {
    const configuredPath = String(env[references.nodeExtraCaCertRef] || "").trim();
    if (!configuredPath || !path.isAbsolute(configuredPath)) {
      throw blocker("GENERATION_CA_CERT_INVALID");
    }
    const resolvedPath = path.resolve(configuredPath);
    const bytes = await readRegularFile(resolvedPath, {
      blockerCode: "GENERATION_CA_CERT_INVALID",
      maxBytes: 4 * 1024 * 1024,
      requirePathIdentity: true,
    });
    validatePemCertificates(bytes);
    caIdentity = Object.freeze({
      commandPath: resolvedPath,
      bytes: bytes.length,
      sha256: rawDigest(bytes),
      identityDigest: digest({ bytes: bytes.length, sha256: rawDigest(bytes) }),
    });
    environment.NODE_EXTRA_CA_CERTS = resolvedPath;
    sensitiveValues.push(resolvedPath);
    capability.nodeExtraCaCert = Object.freeze({
      ref: references.nodeExtraCaCertRef,
      identityMac: capabilityValueMac(bindingMacKey, "nodeExtraCaCertIdentity", {
        bytes: caIdentity.bytes,
        sha256: caIdentity.sha256,
      }),
    });
  }
  return Object.freeze({
    capability: Object.freeze(capability),
    environment: Object.freeze(environment),
    sensitiveValues: Object.freeze(sensitiveValues),
    caIdentity,
  });
}

function bindBrowserTransport({ bindingMacKey, env, reference }) {
  if (reference.strategy === "direct") {
    return Object.freeze({
      capability: Object.freeze({ strategy: "direct", proxy: null }),
      environment: Object.freeze({}),
      runtime: null,
      sensitiveValues: Object.freeze([]),
    });
  }
  const value = String(env[reference.proxyRef] || "").trim();
  if (!value) throw blocker("GENERATION_BROWSER_PROXY_MISSING");
  validateProxyUrl(value);
  return Object.freeze({
    capability: Object.freeze({
      strategy: "playwright-proxy",
      proxy: Object.freeze({
        ref: reference.proxyRef,
        valueMac: capabilityValueMac(bindingMacKey, "browserProxy", value),
      }),
    }),
    environment: Object.freeze({ AIAUTOTEST_BROWSER_PROXY: value }),
    runtime: Object.freeze({ environmentKey: "AIAUTOTEST_BROWSER_PROXY" }),
    sensitiveValues: Object.freeze([value]),
  });
}

async function bindNetworkPolicy({
  baseUrl,
  bindingMacKey,
  hostnameApproval,
  profile,
  profileRoot,
  targetPolicyDigest,
}) {
  const { targetBinding } = profile;
  if (["runtime-configurable", "neutral-loopback"].includes(targetBinding.targetClass)) {
    if (targetBinding.networkPolicyRef !== null || targetBinding.networkReceipt !== null) {
      throw blocker("GENERATION_LOOPBACK_NETWORK_POLICY_FORBIDDEN");
    }
    return Object.freeze({ capability: Object.freeze({ ref: null, receipt: null }) });
  }
  if (targetBinding.networkPolicyRef === null || targetBinding.networkReceipt === null) {
    throw blocker("GENERATION_NETWORK_POLICY_RECEIPT_REQUIRED");
  }
  const bound = await readDeploymentReceipt({
    profileRoot,
    reference: targetBinding.networkReceipt,
    blockerCode: "GENERATION_NETWORK_POLICY_RECEIPT_INVALID",
  });
  const receipt = bound.value;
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
    || receipt.targetClass !== "reviewed-intranet"
    || canonicalJson(receipt.targetRef) !== canonicalJson(targetBinding.targetRef)
    || canonicalJson(receipt.policyRef) !== canonicalJson(targetBinding.networkPolicyRef)
    || receipt.baseUrlMac !== capabilityValueMac(bindingMacKey, "baseUrl", baseUrl)
    || receipt.hostnameApprovalMode !== hostnameApproval?.mode
    || receipt.hostnameApprovalMac !== hostnameApproval?.valueMac
  ) throw blocker("GENERATION_NETWORK_POLICY_RECEIPT_INVALID");
  return Object.freeze({
    capability: Object.freeze({
      ref: clone(targetBinding.networkPolicyRef),
      receipt: receiptEvidence(targetBinding.networkReceipt, bound.digest),
      hostnameApproval: Object.freeze({
        mode: hostnameApproval.mode,
        valueMac: hostnameApproval.valueMac,
      }),
    }),
  });
}

function validateProxyUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw blocker("GENERATION_PROXY_URL_INVALID");
  }
  if (
    !["http:", "https:"].includes(url.protocol)
    || !url.hostname
    || url.username
    || url.password
    || url.hash
    || url.search
    || (url.pathname && url.pathname !== "/")
  ) throw blocker("GENERATION_PROXY_URL_INVALID");
}

function validateNoProxy(value) {
  if (
    Buffer.byteLength(value, "utf8") > 4096
    || /[\u0000\r\n]/.test(value)
    || value.split(",").some((entry) => !entry.trim() || entry.trim() === "*")
  ) throw blocker("GENERATION_NO_PROXY_INVALID");
}

function validatePemCertificates(bytes) {
  const source = bytes.toString("utf8");
  if (/PRIVATE KEY/i.test(source)) throw blocker("GENERATION_CA_CERT_INVALID");
  const blocks = source.match(/-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----/g) || [];
  if (blocks.length === 0 || blocks.reduce((text, block) => text.replace(block, ""), source).trim()) {
    throw blocker("GENERATION_CA_CERT_INVALID");
  }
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

async function readDeploymentReceipt({ profileRoot, reference, blockerCode }) {
  try {
    const receiptPath = path.resolve(profileRoot, ...reference.path.split("/"));
    if (!isStrictlyInside(profileRoot, receiptPath)) throw new Error("receipt escaped profile root");
    const bytes = await readRegularFile(receiptPath, {
      blockerCode,
      maxBytes: 1024 * 1024,
      requirePathIdentity: true,
    });
    const receiptDigest = rawDigest(bytes);
    if (receiptDigest !== reference.sha256) throw new Error("receipt digest mismatch");
    const value = JSON.parse(bytes.toString("utf8"));
    return Object.freeze({ value, digest: receiptDigest });
  } catch {
    throw blocker(blockerCode);
  }
}

function validateModelEndpointReceipt({
  receipt,
  profile,
  targetPolicyDigest,
  endpointHostMac,
  gatewayUrlMac,
}) {
  if (
    !hasExactKeys(receipt, [
      "credentialRef", "endpointHostMac", "gatewayUrlMac", "generationProfileDigest",
      "model", "policyRef", "provider", "schemaVersion", "status", "targetPolicyDigest",
      "verificationScope",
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
    || receipt.endpointHostMac !== endpointHostMac
    || receipt.gatewayUrlMac !== gatewayUrlMac
  ) throw blocker("GENERATION_MODEL_ENDPOINT_RECEIPT_INVALID");
}

function receiptEvidence(reference, receiptDigest) {
  return Object.freeze({
    pathDigest: rawDigest(reference.path.replaceAll("\\", "/")),
    receiptDigest,
  });
}

function isValidEndpointHost(value) {
  const host = String(value || "").trim().toLowerCase();
  if (!host || host.length > 253 || /[\s/:?#@\[\]]/.test(host)) return false;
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
  } catch {
    throw blocker("GENERATION_MODEL_GATEWAY_URL_INVALID");
  }
  if (
    !["http:", "https:"].includes(url.protocol)
    || !url.hostname
    || url.username
    || url.password
    || url.hash
    || url.search
  ) throw blocker("GENERATION_MODEL_GATEWAY_URL_INVALID");
}

async function bindSeedBundle({ workspaceRoot, reference }) {
  const manifestPath = path.resolve(workspaceRoot, reference.manifest.path);
  if (!isInsideOrSame(workspaceRoot, manifestPath)) throw blocker("GENERATION_SEED_PATH_FORBIDDEN");
  const manifestBytes = await readRegularFile(manifestPath, {
    blockerCode: "GENERATION_SEED_MANIFEST_INVALID",
    maxBytes: 1024 * 1024,
    requirePathIdentity: true,
  });
  if (rawDigest(manifestBytes) !== reference.manifest.sha256) {
    throw blocker("GENERATION_SEED_MANIFEST_DIGEST_MISMATCH");
  }
  let manifest;
  try {
    manifest = JSON.parse(manifestBytes.toString("utf8"));
  } catch {
    throw blocker("GENERATION_SEED_MANIFEST_INVALID");
  }
  if (
    !hasExactKeys(manifest, ["digest", "entry", "files", "id", "schemaVersion"])
    || manifest.schemaVersion !== "intranet-playwright-seed-bundle.v1"
    || !validSeedBundleReference({
      id: manifest.id,
      entry: manifest.entry,
      manifest: reference.manifest,
      files: manifest.files,
      digest: manifest.digest,
    })
    || digest(omitDigest(manifest)) !== manifest.digest
    || canonicalJson({
      id: manifest.id,
      entry: manifest.entry,
      files: manifest.files,
      digest: manifest.digest,
    }) !== canonicalJson({
      id: reference.id,
      entry: reference.entry,
      files: reference.files,
      digest: reference.digest,
    })
  ) throw blocker("GENERATION_SEED_MANIFEST_INVALID");
  const sourceRoot = path.dirname(manifestPath);
  await verifySeedBundleInventory({
    sourceRoot,
    manifestName: path.basename(manifestPath),
    filePaths: manifest.files.map(({ path: filePath }) => filePath),
  });
  const files = [];
  for (const file of manifest.files) {
    const sourcePath = path.resolve(sourceRoot, ...file.path.split("/"));
    if (!isStrictlyInside(sourceRoot, sourcePath)) throw blocker("GENERATION_SEED_PATH_FORBIDDEN");
    const bytes = await readRegularFile(sourcePath, {
      blockerCode: "GENERATION_SEED_INVALID",
      maxBytes: 1024 * 1024,
      requirePathIdentity: true,
    });
    if (rawDigest(bytes) !== file.sha256) throw blocker("GENERATION_SEED_DIGEST_MISMATCH");
    files.push(Object.freeze({ bytes, path: file.path, sha256: file.sha256 }));
  }
  return Object.freeze({
    id: manifest.id,
    entry: manifest.entry,
    manifestDigest: reference.manifest.sha256,
    digest: manifest.digest,
    files: Object.freeze(files),
  });
}

async function verifySeedBundleInventory({ sourceRoot, manifestName, filePaths }) {
  let inventory;
  try {
    inventory = await inventorySeedBundle(sourceRoot);
  } catch {
    throw blocker("GENERATION_SEED_BUNDLE_INVENTORY_INVALID");
  }
  const expectedFiles = [manifestName, ...filePaths].sort();
  const expectedDirectories = new Set();
  for (const filePath of filePaths) {
    let parent = path.posix.dirname(filePath);
    while (parent !== ".") {
      expectedDirectories.add(parent);
      parent = path.posix.dirname(parent);
    }
  }
  const actualFiles = inventory.filter(({ type }) => type === "file").map(({ logicalPath }) => logicalPath).sort();
  const actualDirectories = inventory
    .filter(({ type }) => type === "directory")
    .map(({ logicalPath }) => logicalPath)
    .sort();
  if (
    canonicalJson(actualFiles) !== canonicalJson(expectedFiles)
    || canonicalJson(actualDirectories) !== canonicalJson([...expectedDirectories].sort())
  ) throw blocker("GENERATION_SEED_BUNDLE_INVENTORY_INVALID");
}

async function inventorySeedBundle(directory, relativeDirectory = "") {
  const absoluteDirectory = relativeDirectory
    ? path.join(directory, ...relativeDirectory.split("/"))
    : directory;
  const names = (await readdir(absoluteDirectory)).sort();
  const entries = [];
  for (const name of names) {
    if (!name || name === "." || name === ".." || name.includes("/") || name.includes("\\")) {
      throw new Error("unsafe seed entry");
    }
    const logicalPath = relativeDirectory ? `${relativeDirectory}/${name}` : name;
    const absolutePath = path.join(absoluteDirectory, name);
    const info = await lstat(absolutePath);
    if (info.isSymbolicLink()) throw new Error("linked seed entry");
    if (info.isDirectory()) {
      if (!pathEquals(await realpath(absolutePath), absolutePath)) throw new Error("redirected seed directory");
      entries.push({ logicalPath, type: "directory" });
      entries.push(...await inventorySeedBundle(directory, logicalPath));
    } else if (info.isFile()) {
      if (!pathEquals(await realpath(absolutePath), absolutePath)) throw new Error("redirected seed file");
      entries.push({ logicalPath, type: "file" });
    } else {
      throw new Error("unsupported seed entry");
    }
  }
  return entries;
}

function capabilityValueMac(key, label, value) {
  return createHmac("sha256", key).update(canonicalJson({
    schemaVersion: "intranet-opencode-capability-value.v1",
    label,
    value,
  })).digest("hex");
}


function validateBaseUrl(value, targetClass) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw blocker("GENERATION_BASE_URL_INVALID");
  }
  if (
    !["http:", "https:"].includes(url.protocol)
    || !url.hostname
    || url.username
    || url.password
    || url.hash
    || url.search
  ) throw blocker("GENERATION_BASE_URL_INVALID");
  const hostname = normalizeTargetHostname(url.hostname);
  if (hostname === null) throw blocker("GENERATION_BASE_URL_INVALID");
  if (
    targetClass === "neutral-loopback"
    && !["127.0.0.1", "::1", "localhost"].includes(hostname)
  ) {
    throw blocker("GENERATION_BASE_URL_NOT_LOOPBACK");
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
  const source = String(env[reference] || "").trim();
  if (!source) throw blocker("GENERATION_TARGET_HOST_APPROVAL_MISSING");
  const separator = source.indexOf(":");
  const form = separator < 0 ? "" : source.slice(0, separator);
  const candidate = separator < 0 ? "" : source.slice(separator + 1);
  const value = normalizeTargetHostname(candidate);
  const isSuffix = form === "suffix";
  if (
    !["exact", "suffix"].includes(form)
    || value === null
    || (isSuffix && (isIP(value) !== 0 || !value.includes(".")))
  ) throw blocker("GENERATION_TARGET_HOST_APPROVAL_INVALID");
  const matches = form === "exact"
    ? baseUrlHostname === value
    : baseUrlHostname === value || baseUrlHostname.endsWith(`.${value}`);
  if (!matches) throw blocker("GENERATION_TARGET_HOST_APPROVAL_MISMATCH");
  const mode = form === "exact" ? "exact-hostname" : "dns-suffix";
  return Object.freeze({
    mode,
    source,
    value,
    valueMac: capabilityValueMac(bindingMacKey, "targetHostnameApproval", { mode, value }),
  });
}

function normalizeTargetHostname(value) {
  const hostname = String(value || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname || hostname.length > 253 || hostname.endsWith(".")) return null;
  if (isIP(hostname) !== 0) return hostname;
  return hostname.split(".").every((label) => (
    label.length > 0
    && label.length <= 63
    && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)
  )) ? hostname : null;
}

async function bindTooling({
  workspaceRoot,
  env,
  playwrightVersion,
  probeCliIdentity,
  simpleMode = false,
}) {
  const configuredCli = String(env[CLI_PATH_ENV] || "").trim() || "opencode";
  let cli;
  try {
    const identityProbe = simpleMode && probeCliIdentity === resolveCliIdentity
      ? resolveSimpleCliIdentity
      : probeCliIdentity;
    const validatedCli = validateToolIdentity(await identityProbe({
      command: configuredCli,
      cwd: workspaceRoot,
      env,
    }));
    cli = Object.freeze({
      ...validatedCli,
      verificationMode: simpleMode ? "stable-native" : "reviewed-package",
    });
  } catch {
    throw blocker("GENERATION_OPENCODE_CLI_IDENTITY_INVALID");
  }
  const configuredNode = String(env.AIAUTOTEST_NODE_PATH || "").trim() || process.execPath;
  const configuredPlaywright = String(env.AIAUTOTEST_PLAYWRIGHT_CLI_PATH || "").trim()
    || path.join(workspaceRoot, "node_modules", "@playwright", "test", "cli.js");
  const nodePath = path.isAbsolute(configuredNode)
    ? path.resolve(configuredNode)
    : path.resolve(workspaceRoot, configuredNode);
  const playwrightPath = path.isAbsolute(configuredPlaywright)
    ? path.resolve(configuredPlaywright)
    : path.resolve(workspaceRoot, configuredPlaywright);
  let node;
  let playwright;
  try {
    node = await inspectRegularFileIdentity(nodePath);
  } catch {
    throw blocker("GENERATION_NODE_IDENTITY_INVALID");
  }
  try {
    playwright = await inspectRegularFileIdentity(playwrightPath);
  } catch {
    throw blocker("GENERATION_PLAYWRIGHT_CLI_IDENTITY_INVALID");
  }
  const dependency = await bindPlaywrightDependencyRoot({
    playwright,
    playwrightVersion,
  });
  return Object.freeze({
    cli,
    node,
    playwright,
    nodeModulesRoot: dependency.nodeModulesRoot,
    playwrightModule: dependency.moduleIdentity,
    playwrightPackageManifestDigest: dependency.packageManifestDigest,
    playwrightSpecParser: dependency.specParserIdentity,
  });
}

async function bindPlaywrightDependencyRoot({ playwright, playwrightVersion }) {
  const packageRoot = path.dirname(playwright.commandPath);
  const scopeRoot = path.dirname(packageRoot);
  const nodeModulesRoot = path.dirname(scopeRoot);
  if (
    path.basename(playwright.commandPath).toLowerCase() !== "cli.js"
    || path.basename(packageRoot).toLowerCase() !== "test"
    || path.basename(scopeRoot).toLowerCase() !== "@playwright"
    || path.basename(nodeModulesRoot).toLowerCase() !== "node_modules"
  ) throw blocker("GENERATION_PLAYWRIGHT_DEPENDENCY_ROOT_INVALID");
  try {
    for (const directory of [nodeModulesRoot, scopeRoot, packageRoot]) {
      const info = await lstat(directory);
      if (!info.isDirectory() || info.isSymbolicLink() || !pathEquals(await realpath(directory), directory)) {
        throw new Error("redirected dependency directory");
      }
    }
    const packageSource = await readRegularFile(path.join(packageRoot, "package.json"), {
      blockerCode: "GENERATION_PLAYWRIGHT_DEPENDENCY_ROOT_INVALID",
      maxBytes: 1024 * 1024,
      requirePathIdentity: true,
    });
    const packageManifest = JSON.parse(packageSource.toString("utf8"));
    if (
      !isPlainObject(packageManifest)
      || packageManifest.name !== "@playwright/test"
      || packageManifest.version !== playwrightVersion
      || packageManifest.dependencies?.playwright !== playwrightVersion
    ) throw new Error("unexpected Playwright package identity");
    const resolver = createRequire(path.join(path.dirname(nodeModulesRoot), "aiautotest-playwright-resolver.cjs"));
    const moduleEntry = resolver.resolve("@playwright/test");
    if (!isStrictlyInside(packageRoot, moduleEntry)) throw new Error("module escaped package root");
    const moduleIdentity = await inspectRegularFileIdentity(moduleEntry);
    const playwrightRuntimeRoot = path.join(nodeModulesRoot, "playwright");
    const runtimeInfo = await lstat(playwrightRuntimeRoot);
    if (
      !runtimeInfo.isDirectory()
      || runtimeInfo.isSymbolicLink()
      || !pathEquals(await realpath(playwrightRuntimeRoot), playwrightRuntimeRoot)
    ) throw new Error("redirected Playwright runtime directory");
    const runtimeManifestSource = await readRegularFile(path.join(playwrightRuntimeRoot, "package.json"), {
      blockerCode: "GENERATION_PLAYWRIGHT_DEPENDENCY_ROOT_INVALID",
      maxBytes: 1024 * 1024,
      requirePathIdentity: true,
    });
    const runtimeManifest = JSON.parse(runtimeManifestSource.toString("utf8"));
    if (
      !isPlainObject(runtimeManifest)
      || runtimeManifest.name !== "playwright"
      || runtimeManifest.version !== playwrightVersion
    ) throw new Error("unexpected Playwright runtime package identity");
    const specParserEntry = resolver.resolve(PLAYWRIGHT_SPEC_PARSER_IDENTITY.specifier);
    if (!isStrictlyInside(playwrightRuntimeRoot, specParserEntry)) {
      throw new Error("Playwright spec parser escaped package root");
    }
    const specParserIdentity = await inspectRegularFileIdentity(specParserEntry);
    return Object.freeze({
      nodeModulesRoot,
      moduleIdentity,
      packageManifestDigest: rawDigest(packageSource),
      specParserIdentity,
    });
  } catch (error) {
    if (error?.blockerCode) throw error;
    throw blocker("GENERATION_PLAYWRIGHT_DEPENDENCY_ROOT_INVALID");
  }
}

async function resolveCliIdentity({ command, cwd, env }) {
  const commandPath = await resolveCommandPath(command, cwd, env);
  const nativeCommandPath = await resolveWindowsNpmOpenCodeExecutable(commandPath);
  return inspectOpenCodeCliIdentity(nativeCommandPath);
}

async function resolveSimpleCliIdentity({ command, cwd, env }) {
  const commandPath = await resolveCommandPath(command, cwd, env);
  let nativeCommandPath = commandPath;
  if (process.platform === "win32" && path.extname(commandPath).toLowerCase() === ".cmd") {
    if (path.basename(commandPath).toLowerCase() !== "opencode.cmd") {
      throw new Error("unsupported OpenCode command wrapper");
    }
    const packageRoot = path.join(path.dirname(commandPath), "node_modules", "opencode-ai");
    const packageSource = await readRegularFile(path.join(packageRoot, "package.json"), {
      blockerCode: "IDENTITY_INVALID",
      maxBytes: 1024 * 1024,
      requirePathIdentity: true,
    });
    const packageManifest = JSON.parse(packageSource.toString("utf8"));
    const binEntry = String(packageManifest?.bin?.opencode || "").replaceAll("\\", "/");
    if (
      packageManifest?.name !== "opencode-ai"
      || !/^\.\/[a-zA-Z0-9._/-]+\.exe$/u.test(binEntry)
    ) throw new Error("unexpected OpenCode package manifest");
    nativeCommandPath = path.resolve(packageRoot, ...binEntry.slice(2).split("/"));
    if (!isStrictlyInside(packageRoot, nativeCommandPath)) {
      throw new Error("OpenCode executable escaped its package");
    }
  }
  if (
    process.platform === "win32"
    && path.extname(nativeCommandPath).toLowerCase() !== ".exe"
  ) throw new Error("OpenCode native executable is required");
  return inspectStableNativeOpenCodeIdentity(nativeCommandPath);
}

async function resolveWindowsNpmOpenCodeExecutable(commandPath) {
  if (process.platform !== "win32" || path.extname(commandPath).toLowerCase() !== ".cmd") {
    return commandPath;
  }
  if (path.basename(commandPath).toLowerCase() !== "opencode.cmd") {
    throw new Error("unsupported Windows command shim");
  }

  const shimSource = await readRegularFile(commandPath, {
    blockerCode: "IDENTITY_INVALID",
    maxBytes: 64 * 1024,
    requirePathIdentity: true,
  });
  const expectedShimLines = [
    "@echo off",
    "goto start",
    ":find_dp0",
    "set dp0=%~dp0",
    "exit /b",
    ":start",
    "setlocal",
    "call :find_dp0",
    '"%dp0%\\node_modules\\opencode-ai\\bin\\opencode.exe" %*',
  ];
  const observedShimLines = normalizeText(shimSource.toString("utf8"))
    .split("\n")
    .map((line) => line.trim().replace(/[ \t]+/g, " ").toLowerCase())
    .filter(Boolean);
  if (canonicalJson(observedShimLines) !== canonicalJson(expectedShimLines)) {
    throw new Error("unrecognized Windows OpenCode npm shim");
  }

  const npmRoot = path.dirname(commandPath);
  const nodeModulesRoot = path.join(npmRoot, "node_modules");
  const packageRoot = path.join(nodeModulesRoot, "opencode-ai");
  const binRoot = path.join(packageRoot, "bin");
  for (const directory of [nodeModulesRoot, packageRoot, binRoot]) {
    const info = await lstat(directory);
    if (
      !info.isDirectory()
      || info.isSymbolicLink()
      || !pathEquals(await realpath(directory), directory)
    ) {
      throw new Error("redirected Windows OpenCode package directory");
    }
  }

  const packageSource = await readRegularFile(path.join(packageRoot, "package.json"), {
    blockerCode: "IDENTITY_INVALID",
    maxBytes: 1024 * 1024,
    requirePathIdentity: true,
  });
  const packageManifest = JSON.parse(packageSource.toString("utf8"));
  if (
    !isPlainObject(packageManifest)
    || packageManifest.name !== "opencode-ai"
    || !isPlainObject(packageManifest.bin)
    || String(packageManifest.bin.opencode || "").replaceAll("\\", "/") !== "./bin/opencode.exe"
  ) {
    throw new Error("unexpected Windows OpenCode package identity");
  }
  const nativeCommandPath = path.resolve(packageRoot, packageManifest.bin.opencode);
  if (
    !isStrictlyInside(packageRoot, nativeCommandPath)
    || !pathEquals(nativeCommandPath, path.join(binRoot, "opencode.exe"))
  ) {
    throw new Error("Windows OpenCode package executable escaped its package root");
  }
  return nativeCommandPath;
}

async function resolveCommandPath(command, cwd, env) {
  const hasSeparator = command.includes("/") || command.includes("\\");
  if (path.isAbsolute(command) || hasSeparator) {
    return path.resolve(cwd, command);
  }
  const directories = String(env.PATH || env.Path || env.path || "")
    .split(path.delimiter)
    .filter(Boolean);
  const extensions = process.platform === "win32"
    ? String(env.PATHEXT || ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
    : [""];
  for (const directory of directories) {
    for (const extension of extensions) {
      const candidate = path.resolve(directory, `${command}${extension}`);
      try {
        const info = await lstat(candidate);
        if (info.isFile() && !info.isSymbolicLink()) return candidate;
      } catch {
        // Continue through the explicit PATH search.
      }
    }
  }
  throw new Error("command not found");
}

async function inspectOpenCodeCliIdentity(filePath) {
  const resolved = resolveSafeLocalIdentityPath(filePath);
  const hardLinkPeerPath = await resolveWindowsNpmOpenCodeHardLinkPeer(resolved);
  return inspectRegularFileIdentity(resolved, { hardLinkPeerPath });
}

function inspectStableNativeOpenCodeIdentity(filePath) {
  return inspectRegularFileIdentity(filePath, { allowMultipleHardLinks: true });
}

async function resolveWindowsNpmOpenCodeHardLinkPeer(filePath) {
  if (process.platform !== "win32") return null;
  const resolved = resolveSafeLocalIdentityPath(filePath);
  const info = await lstat(resolved);
  if (info.nlink === 1) return null;
  if (info.nlink !== 2 || path.basename(resolved).toLowerCase() !== "opencode.exe") {
    throw new Error("unsupported OpenCode executable hardlink topology");
  }
  const binRoot = path.dirname(resolved);
  const packageRoot = path.dirname(binRoot);
  const nodeModulesRoot = path.dirname(packageRoot);
  if (
    path.basename(binRoot).toLowerCase() !== "bin"
    || path.basename(packageRoot).toLowerCase() !== "opencode-ai"
    || path.basename(nodeModulesRoot).toLowerCase() !== "node_modules"
  ) throw new Error("OpenCode hardlink escaped the npm package topology");

  for (const directory of [nodeModulesRoot, packageRoot, binRoot]) {
    const directoryInfo = await lstat(directory);
    if (
      !directoryInfo.isDirectory()
      || directoryInfo.isSymbolicLink()
      || !pathEquals(await realpath(directory), directory)
    ) throw new Error("redirected OpenCode npm package topology");
  }
  const packageSource = await readRegularFile(path.join(packageRoot, "package.json"), {
    blockerCode: "IDENTITY_INVALID",
    maxBytes: 1024 * 1024,
    requirePathIdentity: true,
  });
  const packageManifest = JSON.parse(packageSource.toString("utf8"));
  if (
    !isPlainObject(packageManifest)
    || packageManifest.name !== "opencode-ai"
    || !SAFE_PACKAGE_VERSION_PATTERN.test(String(packageManifest.version || ""))
    || !isPlainObject(packageManifest.bin)
    || String(packageManifest.bin.opencode || "").replaceAll("\\", "/") !== "./bin/opencode.exe"
    || !isPlainObject(packageManifest.optionalDependencies)
  ) throw new Error("unexpected OpenCode npm package manifest");

  const platformNames = [
    `opencode-windows-${process.arch}`,
    `opencode-windows-${process.arch}-baseline`,
  ];
  const matches = [];
  for (const platformName of platformNames) {
    if (packageManifest.optionalDependencies[platformName] !== packageManifest.version) continue;
    const platformRoot = path.join(packageRoot, "node_modules", platformName);
    const platformBinRoot = path.join(platformRoot, "bin");
    const peerPath = path.join(platformBinRoot, "opencode.exe");
    try {
      for (const directory of [path.join(packageRoot, "node_modules"), platformRoot, platformBinRoot]) {
        const directoryInfo = await lstat(directory);
        if (
          !directoryInfo.isDirectory()
          || directoryInfo.isSymbolicLink()
          || !pathEquals(await realpath(directory), directory)
        ) throw new Error("redirected OpenCode platform package topology");
      }
      const platformSource = await readRegularFile(path.join(platformRoot, "package.json"), {
        blockerCode: "IDENTITY_INVALID",
        maxBytes: 1024 * 1024,
        requirePathIdentity: true,
      });
      const platformManifest = JSON.parse(platformSource.toString("utf8"));
      if (
        !isPlainObject(platformManifest)
        || platformManifest.name !== platformName
        || platformManifest.version !== packageManifest.version
        || !Array.isArray(platformManifest.os)
        || !platformManifest.os.includes("win32")
        || !Array.isArray(platformManifest.cpu)
        || !platformManifest.cpu.includes(process.arch)
      ) throw new Error("unexpected OpenCode platform package manifest");
      await inspectExactHardLinkPair(resolved, peerPath);
      matches.push(peerPath);
    } catch {
      // Try the other package variant; exactly one must own the npm hardlink.
    }
  }
  if (matches.length !== 1) throw new Error("OpenCode npm hardlink peer is not uniquely verified");
  return matches[0];
}

async function inspectRegularFileIdentity(filePath, {
  hardLinkPeerPath = null,
  allowMultipleHardLinks = false,
} = {}) {
  const resolved = resolveSafeLocalIdentityPath(filePath);
  let handle;
  try {
    const pathInfo = await lstat(resolved);
    if (
      !pathInfo.isFile()
      || pathInfo.isSymbolicLink()
      || !validIdentityLinkCount(pathInfo, hardLinkPeerPath, allowMultipleHardLinks)
    ) throw new Error("not a regular identity file");
    const initialHardLinkPair = hardLinkPeerPath === null
      ? null
      : await inspectExactHardLinkPair(resolved, hardLinkPeerPath);
    handle = await open(resolved, "r");
    const info = await handle.stat();
    if (
      !info.isFile()
      || !validIdentityLinkCount(info, hardLinkPeerPath, allowMultipleHardLinks)
      || info.size <= 0
      || info.size > 512 * 1024 * 1024
      || !sameStableFileSnapshot(pathInfo, info)
      || pathInfo.nlink !== info.nlink
      || !pathEquals(await realpath(resolved), resolved)
    ) throw new Error("not a stable bounded identity file");
    const sha256 = await hashFileHandleExactly(handle, info.size);
    const middle = await handle.stat();
    const secondSha256 = await hashFileHandleExactly(handle, info.size);
    const after = await handle.stat();
    const finalPath = await lstat(resolved);
    if (
      sha256 !== secondSha256
      || !sameStableFileSnapshot(info, middle)
      || !sameStableFileSnapshot(info, after)
      || !sameStableFileSnapshot(info, finalPath)
      || info.nlink !== middle.nlink
      || info.nlink !== after.nlink
      || info.nlink !== finalPath.nlink
      || !validIdentityLinkCount(finalPath, hardLinkPeerPath, allowMultipleHardLinks)
      || finalPath.isSymbolicLink()
      || !pathEquals(await realpath(resolved), resolved)
    ) throw new Error("identity file changed while hashing");
    if (hardLinkPeerPath !== null) {
      const finalHardLinkPair = await inspectExactHardLinkPair(resolved, hardLinkPeerPath);
      if (!sameHardLinkPairSnapshot(initialHardLinkPair, finalHardLinkPair)) {
        throw new Error("identity hardlink topology changed while hashing");
      }
    }
    const payload = { bytes: info.size, sha256 };
    return Object.freeze({
      commandPath: resolved,
      bytes: info.size,
      sha256,
      identityDigest: digest(payload),
    });
  } catch {
    throw blocker("IDENTITY_INVALID");
  } finally {
    await handle?.close().catch(() => {});
  }
}

async function materializePrivateOpenCodeExecution({ sourceIdentity, stageDirectory }) {
  const executionDirectory = path.join(stageDirectory, STAGE_EXECUTION_DIRECTORY);
  const commandName = process.platform === "win32" ? "opencode.exe" : "opencode";
  const commandPath = path.join(executionDirectory, commandName);
  const manifestPath = path.join(executionDirectory, STAGE_EXECUTION_MANIFEST);
  try {
    await mkdir(executionDirectory, { mode: 0o700 });
    const directoryInfo = await lstat(executionDirectory);
    if (
      !directoryInfo.isDirectory()
      || directoryInfo.isSymbolicLink()
      || !isStrictlyInside(stageDirectory, executionDirectory)
      || !pathEquals(await realpath(executionDirectory), executionDirectory)
    ) throw new Error("unsafe private execution directory");
    const commandIdentity = await copyVerifiedOpenCodeBytes({
      sourceIdentity,
      targetPath: commandPath,
    });
    const manifestPayload = {
      schemaVersion: "intranet-opencode-private-execution.v1",
      sourceIdentity: {
        bytes: sourceIdentity.bytes,
        sha256: sourceIdentity.sha256,
        identityDigest: sourceIdentity.identityDigest,
      },
      executable: {
        path: `${STAGE_EXECUTION_DIRECTORY}/${commandName}`,
        bytes: commandIdentity.bytes,
        sha256: commandIdentity.sha256,
        identityDigest: commandIdentity.identityDigest,
      },
    };
    const manifestSource = `${JSON.stringify(manifestPayload, null, 2)}\n`;
    await writeFile(manifestPath, manifestSource, {
      encoding: "utf8",
      flag: "wx",
      mode: 0o400,
    });
    const manifestIdentity = await inspectRegularFileIdentity(manifestPath);
    return Object.freeze({
      stageDirectory,
      directory: executionDirectory,
      commandName,
      commandPath,
      commandIdentity,
      manifestPath,
      manifestDigest: rawDigest(manifestSource),
      manifestIdentity,
    });
  } catch (error) {
    if (Number.isInteger(error?.status)) throw error;
    throw runtimeError(
      503,
      "GENERATION_TOOL_IDENTITY_CHANGED",
      "The verified OpenCode bytes could not be bound to a private execution identity.",
    );
  }
}

async function copyVerifiedOpenCodeBytes({ sourceIdentity, targetPath }) {
  let sourceHandle;
  let targetHandle;
  try {
    const observedBefore = await inspectBoundOpenCodeCliIdentity(sourceIdentity);
    if (!sameToolIdentity(sourceIdentity, observedBefore)) throw new Error("source identity drifted");
    const sourcePathInfo = await lstat(sourceIdentity.commandPath);
    sourceHandle = await open(sourceIdentity.commandPath, "r");
    const sourceInfo = await sourceHandle.stat();
    if (
      !sourceInfo.isFile()
      || sourceInfo.size !== sourceIdentity.bytes
      || !sameStableFileSnapshot(sourcePathInfo, sourceInfo)
    ) throw new Error("source identity changed before private copy");
    targetHandle = await open(targetPath, "wx", 0o500);
    const copiedSha256 = await copyFileHandleExactly(sourceHandle, targetHandle, sourceInfo.size);
    await targetHandle.sync();
    const [sourceAfter, targetAfter] = await Promise.all([
      sourceHandle.stat(),
      targetHandle.stat(),
    ]);
    if (
      copiedSha256 !== sourceIdentity.sha256
      || !sameStableFileSnapshot(sourceInfo, sourceAfter)
      || !targetAfter.isFile()
      || targetAfter.nlink !== 1
      || targetAfter.size !== sourceIdentity.bytes
    ) throw new Error("private executable bytes are not the verified source bytes");
    await targetHandle.close();
    targetHandle = null;
    await sourceHandle.close();
    sourceHandle = null;
    const [observedAfter, privateIdentity] = await Promise.all([
      inspectBoundOpenCodeCliIdentity(sourceIdentity),
      inspectRegularFileIdentity(targetPath),
    ]);
    if (
      !sameToolIdentity(sourceIdentity, observedAfter)
      || privateIdentity.bytes !== sourceIdentity.bytes
      || privateIdentity.sha256 !== sourceIdentity.sha256
      || privateIdentity.identityDigest !== sourceIdentity.identityDigest
    ) throw new Error("private executable identity is not bound to the verified source");
    return privateIdentity;
  } catch {
    throw runtimeError(
      503,
      "GENERATION_TOOL_IDENTITY_CHANGED",
      "The verified OpenCode bytes changed while creating a private execution identity.",
    );
  } finally {
    await targetHandle?.close().catch(() => {});
    await sourceHandle?.close().catch(() => {});
  }
}

async function copyFileHandleExactly(sourceHandle, targetHandle, size) {
  const chunk = Buffer.allocUnsafe(Math.min(size, 256 * 1024));
  const hash = createHash("sha256");
  let position = 0;
  while (position < size) {
    const length = Math.min(chunk.length, size - position);
    const { bytesRead } = await sourceHandle.read(chunk, 0, length, position);
    if (bytesRead !== length) throw new Error("short executable read");
    hash.update(chunk.subarray(0, bytesRead));
    let written = 0;
    while (written < bytesRead) {
      const { bytesWritten } = await targetHandle.write(
        chunk,
        written,
        bytesRead - written,
        position + written,
      );
      if (bytesWritten < 1) throw new Error("short executable write");
      written += bytesWritten;
    }
    position += bytesRead;
  }
  return hash.digest("hex");
}

async function assertPrivateOpenCodeExecution({ sourceIdentity, execution }) {
  try {
    const [sourceObserved, commandObserved, manifestBytes, stageInfo, directoryInfo, entries] = await Promise.all([
      inspectBoundOpenCodeCliIdentity(sourceIdentity),
      inspectRegularFileIdentity(execution.commandPath),
      readRegularFile(execution.manifestPath, {
        blockerCode: "IDENTITY_INVALID",
        maxBytes: 64 * 1024,
        requirePathIdentity: true,
      }),
      lstat(execution.stageDirectory),
      lstat(execution.directory),
      readdir(execution.directory, { withFileTypes: true }),
    ]);
    const entryNames = entries
      .map((entry) => `${entry.isFile() && !entry.isSymbolicLink() ? "file" : "other"}:${entry.name}`)
      .sort();
    if (
      !sameToolIdentity(sourceIdentity, sourceObserved)
      || !sameToolIdentity(execution.commandIdentity, commandObserved)
      || rawDigest(manifestBytes) !== execution.manifestDigest
      || !stageInfo.isDirectory()
      || stageInfo.isSymbolicLink()
      || !directoryInfo.isDirectory()
      || directoryInfo.isSymbolicLink()
      || !isStrictlyInside(execution.stageDirectory, execution.directory)
      || !isStrictlyInside(execution.directory, execution.commandPath)
      || !isStrictlyInside(execution.directory, execution.manifestPath)
      || !pathEquals(await realpath(execution.stageDirectory), execution.stageDirectory)
      || !pathEquals(await realpath(execution.directory), execution.directory)
      || canonicalJson(entryNames) !== canonicalJson([
        `file:${STAGE_EXECUTION_MANIFEST}`,
        `file:${execution.commandName}`,
      ].sort())
    ) throw new Error("private execution closure changed");
  } catch {
    throw runtimeError(
      503,
      "GENERATION_TOOL_IDENTITY_CHANGED",
      "The private OpenCode execution identity changed before or after spawn.",
    );
  }
}

function createStageProcessRunner({ runProcess, stage, tooling }) {
  return async (options) => {
    const boundOptions = {
      ...options,
      windowsJobRunnerDirectory: stage.windowsJobRunnerDirectory,
    };
    if (!pathEquals(options?.command, tooling.cli.commandPath)) return runProcess(boundOptions);
    await assertPrivateOpenCodeExecution({
      sourceIdentity: tooling.cli,
      execution: stage.openCodeExecution,
    });
    try {
      return await runProcess({
        ...boundOptions,
        command: stage.openCodeExecution.commandPath,
      });
    } finally {
      await assertPrivateOpenCodeExecution({
        sourceIdentity: tooling.cli,
        execution: stage.openCodeExecution,
      });
    }
  };
}

async function assertToolingIdentity(tooling) {
  try {
    const observed = await Promise.all([
      inspectBoundOpenCodeCliIdentity(tooling.cli),
      inspectRegularFileIdentity(tooling.node.commandPath),
      inspectRegularFileIdentity(tooling.playwright.commandPath),
      inspectRegularFileIdentity(tooling.playwrightModule.commandPath),
      inspectRegularFileIdentity(tooling.playwrightSpecParser.commandPath),
    ]);
    if (
      !sameToolIdentity(tooling.cli, observed[0])
      || !sameToolIdentity(tooling.node, observed[1])
      || !sameToolIdentity(tooling.playwright, observed[2])
      || !sameToolIdentity(tooling.playwrightModule, observed[3])
      || !sameToolIdentity(tooling.playwrightSpecParser, observed[4])
    ) throw new Error("tool identity changed");
  } catch {
    throw runtimeError(
      503,
      "GENERATION_TOOL_IDENTITY_CHANGED",
      "A pinned generation tool identity changed after doctor verification.",
    );
  }
}

async function commandIdentityMatches(expected) {
  try {
    return sameToolIdentity(
      expected,
      await inspectBoundOpenCodeCliIdentity(expected),
    );
  } catch {
    return false;
  }
}

function inspectBoundOpenCodeCliIdentity(expected) {
  return expected?.verificationMode === "stable-native"
    ? inspectStableNativeOpenCodeIdentity(expected.commandPath)
    : inspectOpenCodeCliIdentity(expected.commandPath);
}

function sameToolIdentity(expected, observed) {
  return pathEquals(expected.commandPath, observed.commandPath)
    && expected.identityDigest === observed.identityDigest
    && expected.sha256 === observed.sha256
    && expected.bytes === observed.bytes;
}

function validateToolIdentity(value) {
  if (
    !hasExactKeys(value, ["bytes", "commandPath", "identityDigest", "sha256"])
    || !path.isAbsolute(value.commandPath)
    || !Number.isSafeInteger(value.bytes)
    || value.bytes <= 0
    || !SHA256_PATTERN.test(String(value.sha256 || ""))
    || value.identityDigest !== digest({ bytes: value.bytes, sha256: value.sha256 })
  ) throw new Error("invalid tool identity");
  return Object.freeze(clone(value));
}

async function ensureSafeStagingRoot({ workspaceRoot, configuredRoot }) {
  const root = configuredRoot
    ? path.resolve(configuredRoot)
    : path.join(os.tmpdir(), "aiautotest-opencode-runtime");
  if (
    root === path.parse(root).root
    || (configuredRoot && !path.isAbsolute(configuredRoot))
    || isInsideOrSame(workspaceRoot, root)
    || isInsideOrSame(root, workspaceRoot)
  ) throw blocker("GENERATION_STAGING_ROOT_INVALID");
  try {
    await mkdir(root, { recursive: true });
    const info = await lstat(root);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("unsafe root");
    const actual = await realpath(root);
    if (!pathEquals(actual, root)) throw new Error("redirected root");
  } catch {
    throw blocker("GENERATION_STAGING_ROOT_INVALID");
  }
  return root;
}

async function sweepOrphanStages({ stagingRoot, isProcessAlive }) {
  let entries;
  try {
    entries = await readdir(stagingRoot, { withFileTypes: true });
  } catch {
    throw blocker("GENERATION_STAGING_ORPHAN_CLEANUP_FAILED");
  }
  const cutoff = Date.now() - ORPHAN_STAGE_TTL_MS;
  for (const entry of entries) {
    if (HEALER_EXECUTION_NAME_PATTERN.test(entry.name)) {
      await sweepOrphanHealerExecution({
        cutoff,
        entry,
        isProcessAlive,
        stagingRoot,
      });
      continue;
    }
    if (!/^(?:doctor|generation)-[a-zA-Z0-9_-]{6,128}$/.test(entry.name)) continue;
    const directory = path.join(stagingRoot, entry.name);
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
    let marker;
    try {
      const directoryInfo = await lstat(directory);
      if (
        !directoryInfo.isDirectory()
        || directoryInfo.isSymbolicLink()
        || !isStrictlyInside(stagingRoot, directory)
        || !pathEquals(await realpath(directory), directory)
      ) continue;
      const markerBytes = await readRegularFile(path.join(directory, STAGE_OWNER_FILE), {
        blockerCode: "GENERATION_STAGING_ORPHAN_CLEANUP_FAILED",
        maxBytes: 4096,
        requirePathIdentity: true,
      });
      marker = JSON.parse(markerBytes.toString("utf8"));
    } catch {
      continue;
    }
    const createdAtMs = Date.parse(String(marker?.createdAt || ""));
    if (
      !hasExactKeys(marker, ["createdAt", "kind", "ownerToken", "pid", "schemaVersion"])
      || marker.schemaVersion !== "intranet-opencode-stage-owner.v1"
      || marker.kind !== (entry.name.startsWith("doctor-") ? "doctor" : "generation")
      || !Number.isSafeInteger(marker.pid)
      || marker.pid <= 0
      || !SHA256_PATTERN.test(String(marker.ownerToken || ""))
      || !Number.isFinite(createdAtMs)
      || createdAtMs > cutoff
    ) continue;
    let alive = true;
    try {
      alive = await isProcessAlive(marker.pid);
    } catch {
      alive = true;
    }
    if (alive) continue;
    try {
      await safeRemoveStage({ directory, stagingRoot });
    } catch {
      throw blocker("GENERATION_STAGING_ORPHAN_CLEANUP_FAILED");
    }
  }
}

async function sweepOrphanHealerExecution({ cutoff, entry, isProcessAlive, stagingRoot }) {
  if (!entry.isDirectory() || entry.isSymbolicLink()) return;
  const directory = path.join(stagingRoot, entry.name);
  let owner;
  try {
    const directoryInfo = await lstat(directory);
    if (
      !directoryInfo.isDirectory()
      || directoryInfo.isSymbolicLink()
      || !isStrictlyInside(stagingRoot, directory)
      || !pathEquals(await realpath(directory), directory)
    ) return;
    owner = await readHealerExecutionOwner(directory);
  } catch {
    return;
  }
  const createdAtMs = Date.parse(owner.createdAt);
  if (!Number.isFinite(createdAtMs) || createdAtMs > cutoff) return;
  let alive = true;
  try {
    alive = await isProcessAlive(owner.pid);
  } catch {
    alive = true;
  }
  if (alive || !(await healerExecutionOwnerStageIsInactive({ cutoff, owner, stagingRoot }))) {
    return;
  }
  try {
    await safeRemoveHealerExecutionMirror({
      directory: path.join(stagingRoot, owner.mirrorName),
      owner,
      stagingRoot,
    });
  } catch {
    throw blocker("GENERATION_STAGING_ORPHAN_CLEANUP_FAILED");
  }
}

async function healerExecutionOwnerStageIsInactive({ cutoff, owner, stagingRoot }) {
  const stageDirectory = path.join(stagingRoot, owner.stageName);
  let stageMarker;
  try {
    const info = await lstat(stageDirectory);
    if (
      !info.isDirectory()
      || info.isSymbolicLink()
      || !isStrictlyInside(stagingRoot, stageDirectory)
      || !pathEquals(await realpath(stageDirectory), stageDirectory)
    ) return false;
    const markerBytes = await readRegularFile(path.join(stageDirectory, STAGE_OWNER_FILE), {
      blockerCode: "GENERATION_STAGING_ORPHAN_CLEANUP_FAILED",
      maxBytes: 4_096,
      requirePathIdentity: true,
    });
    stageMarker = JSON.parse(markerBytes.toString("utf8"));
  } catch (error) {
    return error?.code === "ENOENT";
  }
  const stageCreatedAt = Date.parse(String(stageMarker?.createdAt || ""));
  if (
    !hasExactKeys(stageMarker, ["createdAt", "kind", "ownerToken", "pid", "schemaVersion"])
    || stageMarker.schemaVersion !== "intranet-opencode-stage-owner.v1"
    || stageMarker.kind !== "generation"
    || !Number.isSafeInteger(stageMarker.pid)
    || stageMarker.pid <= 0
    || !SHA256_PATTERN.test(String(stageMarker.ownerToken || ""))
    || !Number.isFinite(stageCreatedAt)
  ) return false;
  if (
    stageMarker.ownerToken !== owner.stageOwnerToken
    || stageMarker.pid !== owner.pid
  ) return true;
  return stageCreatedAt <= cutoff;
}

function defaultProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

async function readShippedOpenCodeAssets(workspaceRoot, supported) {
  let templateSource;
  try {
    templateSource = normalizeText((await readRegularFile(
      path.join(workspaceRoot, OPENCODE_TEMPLATE_PATH),
      {
        blockerCode: "GENERATION_OPENCODE_ASSETS_INVALID",
        maxBytes: 1024 * 1024,
        requirePathIdentity: true,
      },
    )).toString("utf8"));
  } catch {
    throw blocker("GENERATION_OPENCODE_ASSETS_INVALID");
  }
  let template;
  try {
    template = JSON.parse(templateSource);
  } catch {
    throw blocker("GENERATION_OPENCODE_ASSETS_INVALID");
  }
  const expectedMcpCommand = [
    "{env:AIAUTOTEST_NODE_PATH}",
    "{env:AIAUTOTEST_MCP_LAUNCHER_PATH}",
    "{env:AIAUTOTEST_NODE_PATH}",
    "{env:AIAUTOTEST_PLAYWRIGHT_CLI_PATH}",
    "run-test-mcp-server",
  ];
  const expectedCommands = Object.fromEntries([
    [
      CAPABILITY_PROBE_COMMAND,
      {
        description: CAPABILITY_PROBE_DESCRIPTION,
        template: "$ARGUMENTS",
        agent: CAPABILITY_PROBE_AGENT,
        subtask: true,
      },
    ],
    ...GENERATION_COMMAND_CONTRACTS.map((contract) => [
      contract.command,
      {
        description: contract.description,
        template: "$ARGUMENTS",
        agent: contract.role,
        subtask: true,
      },
    ]),
  ]);
  if (
    !isPlainObject(template)
    || template.autoupdate !== false
    || template.share !== "disabled"
    || template.snapshot !== false
    || Object.hasOwn(template, "model")
    || template.tools?.["*"] !== false
    || template.tools?.task !== false
    || canonicalJson(template.command) !== canonicalJson(expectedCommands)
    || Object.values(template.command || {}).some((command) => Object.hasOwn(command, "model"))
    || !isPlainObject(template.mcp?.["playwright-test"])
    || template.mcp["playwright-test"].type !== "local"
    || template.mcp["playwright-test"].enabled !== true
    || canonicalJson(template.mcp["playwright-test"].command) !== canonicalJson(expectedMcpCommand)
    || !isPlainObject(template.agent?.[ORCHESTRATOR])
    || template.agent[ORCHESTRATOR].mode !== "primary"
    || template.agent[ORCHESTRATOR].tools?.["*"] !== false
    || template.agent[ORCHESTRATOR].tools?.task !== false
    || template.agent[ORCHESTRATOR].permission?.task !== "deny"
    || !isPlainObject(template.agent?.[CAPABILITY_PROBE_AGENT])
    || !hasExactKeys(template.agent[CAPABILITY_PROBE_AGENT], ["description", "mode", "permission", "tools"])
    || template.agent[CAPABILITY_PROBE_AGENT].description !== "Return the requested capability challenge without using tools."
    || template.agent[CAPABILITY_PROBE_AGENT].mode !== "subagent"
    || Object.hasOwn(template.agent[CAPABILITY_PROBE_AGENT], "model")
    || canonicalJson(template.agent[CAPABILITY_PROBE_AGENT].tools) !== canonicalJson({ "*": false })
    || canonicalJson(template.agent[CAPABILITY_PROBE_AGENT].permission) !== canonicalJson({ "*": "deny" })
  ) throw blocker("GENERATION_OPENCODE_ASSETS_INVALID");

  const prompts = {};
  const allowedToolsByRole = {};
  const roleDigestInput = [];
  const agentToolDigestInput = [];
  for (const contract of ROLE_CONTRACTS) {
    const agent = template.agent[contract.role];
    const promptPath = `config/intranet-opencode/prompts/${contract.promptName}`;
    if (
      !isPlainObject(agent)
      || agent.mode !== "subagent"
      || agent.prompt !== `{file:${promptPath}}`
      || Object.hasOwn(agent, "model")
      || Object.hasOwn(agent, "variant")
      || agent.tools?.["*"] !== false
      || agent.permission?.task !== "deny"
      || contract.requiredTools.some((suffix) => agent.tools?.[`playwright-test*${suffix}`] !== true)
    ) throw blocker("GENERATION_OPENCODE_ASSETS_INVALID");
    const configuredTools = Object.entries(agent.tools)
      .filter(([name, enabled]) => name !== "*" && enabled === true)
      .map(([name]) => name);
    const allowedTools = configuredTools.map(normalizeConfiguredToolName).sort();
    if (allowedTools.length === 0 || allowedTools.length !== new Set(allowedTools).size) {
      throw blocker("GENERATION_OPENCODE_ASSETS_INVALID");
    }
    let prompt;
    try {
      prompt = normalizeText((await readRegularFile(
        path.join(workspaceRoot, "config", "intranet-opencode", "prompts", contract.promptName),
        {
          blockerCode: "GENERATION_OPENCODE_ASSETS_INVALID",
          maxBytes: 1024 * 1024,
          requirePathIdentity: true,
        },
      )).toString("utf8"));
    } catch {
      throw blocker("GENERATION_OPENCODE_ASSETS_INVALID");
    }
    if (!prompt.trim()) throw blocker("GENERATION_OPENCODE_ASSETS_INVALID");
    const promptDigest = rawDigest(prompt);
    prompts[contract.promptName] = prompt;
    allowedToolsByRole[contract.role] = allowedTools;
    roleDigestInput.push({
      role: contract.role,
      promptPath,
      promptDigest,
      allowedTools,
      requiredTools: contract.requiredTools.map((suffix) => `playwright-test_${suffix}`),
    });
    agentToolDigestInput.push({ role: contract.role, tools: configuredTools });
  }
  const stagedTemplate = clone(template);
  stagedTemplate.default_agent = ORCHESTRATOR;
  const configContent = `${JSON.stringify(stagedTemplate, null, 2)}\n`;
  const agentToolContractDigest = digest(agentToolDigestInput);
  let dataLoaderContent;
  try {
    dataLoaderContent = (await readRegularFile(path.join(workspaceRoot, DATA_LOADER_PATH), {
      blockerCode: "GENERATION_DATA_LOADER_INVALID",
      maxBytes: 1024 * 1024,
      requirePathIdentity: true,
    })).toString("utf8");
  } catch {
    throw blocker("GENERATION_DATA_LOADER_INVALID");
  }
  let mcpLauncherContent;
  try {
    mcpLauncherContent = (await readRegularFile(path.join(workspaceRoot, MCP_LAUNCHER_PATH), {
      blockerCode: "GENERATION_MCP_LAUNCHER_INVALID",
      maxBytes: 1024 * 1024,
      requirePathIdentity: true,
    })).toString("utf8");
  } catch {
    throw blocker("GENERATION_MCP_LAUNCHER_INVALID");
  }
  if (!mcpLauncherContent.startsWith("#!/usr/bin/env node\n")) {
    throw blocker("GENERATION_MCP_LAUNCHER_INVALID");
  }
  const windowsJobRunner = await readWindowsJobRunnerAssets({ supported, workspaceRoot });
  return Object.freeze({
    configContent,
    prompts: Object.freeze(prompts),
    allowedToolsByRole: Object.freeze(allowedToolsByRole),
    configDigest: rawDigest(configContent),
    promptSetDigest: digest(roleDigestInput.map(({ role, promptPath, promptDigest }) => ({
      role,
      promptPath,
      promptDigest,
    }))),
    roleContractDigest: digest(roleDigestInput),
    agentToolContractDigest,
    dataLoaderContent,
    dataLoaderDigest: rawDigest(dataLoaderContent),
    mcpLauncherContent,
    mcpLauncherDigest: rawDigest(mcpLauncherContent),
    windowsJobRunner,
    roleConclusions: Object.freeze(ROLE_CONTRACTS.map(({ role }) => ({ role, status: "configured" }))),
  });
}

async function readWindowsJobRunnerAssets({ supported, workspaceRoot }) {
  try {
    const manifestPath = path.join(workspaceRoot, WINDOWS_JOB_RUNNER_MANIFEST_PATH);
    const assetDirectory = path.dirname(manifestPath);
    const manifestBytes = await readRegularFile(manifestPath, {
      blockerCode: "GENERATION_WINDOWS_JOB_RUNNER_INVALID",
      maxBytes: 16 * 1024,
      requirePathIdentity: true,
    });
    const manifestDigest = rawDigest(manifestBytes);
    const manifest = JSON.parse(manifestBytes.toString("utf8"));
    if (
      !hasExactKeys(manifest, [
        "carrier", "compiler", "executable", "minimumWindows", "normalizer", "protocolVersion",
        "schemaVersion", "source",
      ])
      || manifest.schemaVersion !== "intranet-windows-job-runner-manifest.v2"
      || manifest.protocolVersion !== supported.windowsJobRunnerContractVersion
      || manifestDigest !== supported.windowsJobRunnerManifestDigest
      || !hasExactKeys(manifest.minimumWindows, ["build", "jobListAttribute"])
      || !Number.isSafeInteger(manifest.minimumWindows.build)
      || manifest.minimumWindows.build < 10_240
      || manifest.minimumWindows.build > 999_999
      || manifest.minimumWindows.jobListAttribute !== "PROC_THREAD_ATTRIBUTE_JOB_LIST"
      || !validWindowsJobRunnerSourceManifest(manifest.source)
      || !validWindowsJobRunnerCarrierManifest(manifest.carrier)
      || !validWindowsJobRunnerExecutableManifest(manifest.executable)
      || !validWindowsJobRunnerCompilerManifest(manifest.compiler)
      || !validWindowsJobRunnerNormalizerManifest(manifest.normalizer)
    ) throw new Error("invalid Windows Job Runner manifest");
    const sourcePath = path.join(assetDirectory, manifest.source.path);
    const carrierPath = path.join(assetDirectory, manifest.carrier.path);
    const [sourceBytes, carrierBytes] = await Promise.all([
      readRegularFile(sourcePath, {
        blockerCode: "GENERATION_WINDOWS_JOB_RUNNER_INVALID",
        maxBytes: 1024 * 1024,
        requirePathIdentity: true,
      }),
      readRegularFile(carrierPath, {
        blockerCode: "GENERATION_WINDOWS_JOB_RUNNER_INVALID",
        maxBytes: 1024 * 1024,
        requirePathIdentity: true,
      }),
    ]);
    if (
      sourceBytes.length !== manifest.source.bytes
      || rawDigest(sourceBytes) !== manifest.source.sha256
      || carrierBytes.length !== manifest.carrier.bytes
      || rawDigest(carrierBytes) !== manifest.carrier.sha256
    ) throw new Error("invalid Windows Job Runner asset identity");
    const executableBytes = decodeWindowsJobRunnerCarrier({ carrierBytes, manifest });
    return Object.freeze({
      carrierDigest: manifest.carrier.sha256,
      carrierPath,
      contractVersion: manifest.protocolVersion,
      minimumWindowsBuild: manifest.minimumWindows.build,
      manifestDigest,
      manifestBytes,
      manifestPath,
      sourceDigest: manifest.source.sha256,
      sourcePath,
      executableDigest: manifest.executable.sha256,
      executableBytes,
    });
  } catch (error) {
    if (error?.blockerCode === "GENERATION_WINDOWS_JOB_RUNNER_INVALID") throw error;
    throw blocker("GENERATION_WINDOWS_JOB_RUNNER_INVALID");
  }
}

function validWindowsJobRunnerCarrierManifest(value) {
  return hasExactKeys(value, ["bytes", "encoding", "path", "sha256"])
    && value.path === "intranet-windows-job-runner.exe.hex"
    && value.encoding === "lowercase-hex-lf-utf8.v1"
    && Number.isSafeInteger(value.bytes)
    && value.bytes > 0
    && value.bytes <= 2 * 1024 * 1024 + 1
    && SHA256_PATTERN.test(String(value.sha256 || ""));
}

function decodeWindowsJobRunnerCarrier({ carrierBytes, manifest }) {
  const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(carrierBytes);
  if (
    !Buffer.from(source, "utf8").equals(carrierBytes)
    || !/^(?:[a-f0-9]{2})+\n$/u.test(source)
    || source.length !== manifest.executable.bytes * 2 + 1
  ) throw new Error("invalid Windows Job Runner carrier encoding");
  const executableBytes = Buffer.from(source.slice(0, -1), "hex");
  if (
    executableBytes.length !== manifest.executable.bytes
    || rawDigest(executableBytes) !== manifest.executable.sha256
    || !isPe32PlusX64Executable(executableBytes)
  ) throw new Error("invalid Windows Job Runner decoded identity");
  return executableBytes;
}

function validWindowsJobRunnerSourceManifest(value) {
  return hasExactKeys(value, ["bytes", "path", "sha256"])
    && value.path === "intranet-windows-job-runner.cs"
    && Number.isSafeInteger(value.bytes)
    && value.bytes > 0
    && value.bytes <= 1024 * 1024
    && SHA256_PATTERN.test(String(value.sha256 || ""));
}

function validWindowsJobRunnerExecutableManifest(value) {
  return hasExactKeys(value, ["architecture", "bytes", "path", "peMachine", "runtime", "sha256"])
    && value.path === "intranet-windows-job-runner.exe"
    && value.peMachine === "0x8664"
    && value.architecture === "x64"
    && value.runtime === "netfx4"
    && Number.isSafeInteger(value.bytes)
    && value.bytes > 0
    && value.bytes <= 1024 * 1024
    && SHA256_PATTERN.test(String(value.sha256 || ""));
}

function validWindowsJobRunnerCompilerManifest(value) {
  return hasExactKeys(value, ["arguments", "fileVersion", "path", "sha256"])
    && value.path === "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    && typeof value.fileVersion === "string"
    && value.fileVersion.length > 0
    && value.fileVersion.length <= 160
    && SHA256_PATTERN.test(String(value.sha256 || ""))
    && Array.isArray(value.arguments)
    && value.arguments.length > 0
    && value.arguments.length <= 32
    && value.arguments.every((entry) => (
      typeof entry === "string"
      && entry.length > 0
      && entry.length <= 256
      && !/[\u0000\r\n]/u.test(entry)
    ));
}

function validWindowsJobRunnerNormalizerManifest(value) {
  return hasExactKeys(value, ["bytes", "path", "policy", "sha256"])
    && value.path === "scripts/intranet-windows-job-runner-build.mjs"
    && value.policy === "pe-coff-timestamp-zero-and-module-mvid-zero.v1"
    && Number.isSafeInteger(value.bytes)
    && value.bytes > 0
    && value.bytes <= 1024 * 1024
    && SHA256_PATTERN.test(String(value.sha256 || ""));
}

function isPe32PlusX64Executable(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 256 || bytes.readUInt16LE(0) !== 0x5a4d) return false;
  const peOffset = bytes.readUInt32LE(0x3c);
  if (peOffset < 64 || peOffset > bytes.length - 24) return false;
  const optionalHeaderSize = bytes.readUInt16LE(peOffset + 20);
  return bytes.readUInt32LE(peOffset) === 0x00004550
    && bytes.readUInt16LE(peOffset + 4) === 0x8664
    && bytes.readUInt32LE(peOffset + 8) === 0
    && bytes.readUInt16LE(peOffset + 6) > 0
    && optionalHeaderSize >= 240
    && peOffset + 24 + optionalHeaderSize <= bytes.length
    && (bytes.readUInt16LE(peOffset + 22) & 0x0002) === 0x0002
    && (bytes.readUInt16LE(peOffset + 22) & 0x2000) === 0
    && bytes.readUInt16LE(peOffset + 24) === 0x020b;
}

async function assertWindowsJobRunnerIdentity({ expected, supported, workspaceRoot }) {
  try {
    const observed = await readWindowsJobRunnerAssets({ supported, workspaceRoot });
    if (
      observed.contractVersion !== expected.contractVersion
      || observed.minimumWindowsBuild !== expected.minimumWindowsBuild
      || observed.manifestDigest !== expected.manifestDigest
      || observed.sourceDigest !== expected.sourceDigest
      || observed.carrierDigest !== expected.carrierDigest
      || observed.executableDigest !== expected.executableDigest
      || !pathEquals(observed.manifestPath, expected.manifestPath)
      || !pathEquals(observed.sourcePath, expected.sourcePath)
      || !pathEquals(observed.carrierPath, expected.carrierPath)
    ) throw new Error("Windows Job Runner identity changed");
  } catch {
    throw runtimeError(
      409,
      "GENERATION_WINDOWS_JOB_RUNNER_IDENTITY_CHANGED",
      "The pinned Windows process containment identity changed after runtime startup.",
    );
  }
}

function assertWindowsJobRunnerHostSupport({ getWindowsBuild, minimumWindowsBuild }) {
  if (process.platform !== "win32") return;
  let windowsBuild;
  try {
    windowsBuild = getWindowsBuild();
  } catch {
    windowsBuild = null;
  }
  if (
    process.arch !== "x64"
    || !Number.isSafeInteger(windowsBuild)
    || windowsBuild < minimumWindowsBuild
  ) {
    throw runtimeError(
      409,
      "GENERATION_WINDOWS_JOB_RUNNER_UNSUPPORTED",
      "This Windows host cannot provide the required process containment contract.",
    );
  }
}

function currentWindowsBuild() {
  const match = /^\d+\.\d+\.(\d+)(?:\.\d+)?$/u.exec(os.release());
  const build = match ? Number.parseInt(match[1], 10) : Number.NaN;
  if (!Number.isSafeInteger(build)) throw new Error("invalid Windows build identity");
  return build;
}

async function createStage({
  assets,
  datasetFixture = null,
  env,
  healerPreTestPolicy = null,
  inheritOpenCodeUserEnvironment = false,
  model = null,
  stagingRoot,
  target,
  tooling,
  prefix,
  mutablePaths = ["test-results/.last-run.json"],
  requiredMutablePaths = [],
}) {
  let directory;
  let healerPreTest = null;
  try {
    directory = await mkdtemp(path.join(stagingRoot, prefix));
    const info = await lstat(directory);
    const actual = await realpath(directory);
    if (
      !info.isDirectory()
      || info.isSymbolicLink()
      || !isStrictlyInside(stagingRoot, directory)
      || !pathEquals(actual, directory)
    ) throw new Error("unsafe stage");
  } catch {
    throw runtimeError(503, "GENERATION_STAGING_CREATE_FAILED", "An isolated OpenCode stage could not be created.");
  }
  try {
    const ownerKind = prefix.startsWith("doctor-") ? "doctor" : "generation";
    const ownerPayload = {
      schemaVersion: "intranet-opencode-stage-owner.v1",
      kind: ownerKind,
      pid: process.pid,
      createdAt: new Date().toISOString(),
      ownerToken: randomBytes(32).toString("hex"),
    };
    await writeFile(
      path.join(directory, STAGE_OWNER_FILE),
      `${JSON.stringify(ownerPayload)}\n`,
      { encoding: "utf8", flag: "wx" },
    );
    const promptRoot = path.join(directory, "config", "intranet-opencode", "prompts");
    const launcherPath = path.join(directory, MCP_LAUNCHER_PATH);
    const windowsJobRunnerManifestPath = path.join(directory, WINDOWS_JOB_RUNNER_MANIFEST_PATH);
    const windowsJobRunnerExecutablePath = path.join(directory, WINDOWS_JOB_RUNNER_EXECUTABLE_PATH);
    const windowsJobRunnerDirectory = path.join(directory, STAGE_WINDOWS_JOB_RUNNER_DIRECTORY);
    const directWindowsJobRunnerManifestPath = path.join(
      windowsJobRunnerDirectory,
      path.basename(WINDOWS_JOB_RUNNER_MANIFEST_PATH),
    );
    const directWindowsJobRunnerExecutablePath = path.join(
      windowsJobRunnerDirectory,
      path.basename(WINDOWS_JOB_RUNNER_EXECUTABLE_PATH),
    );
    const runtimeRoot = path.join(directory, STAGE_RUNTIME_DIRECTORY);
    const runtimePaths = {
      appData: path.join(runtimeRoot, "appdata", "roaming"),
      cache: path.join(runtimeRoot, "cache"),
      config: path.join(runtimeRoot, "config"),
      data: path.join(runtimeRoot, "data"),
      home: path.join(runtimeRoot, "home"),
      localAppData: path.join(runtimeRoot, "appdata", "local"),
      state: path.join(runtimeRoot, "state"),
      temp: path.join(runtimeRoot, "temp"),
    };
    const mcpOutputDirectory = path.join(directory, MCP_OUTPUT_DIRECTORY);
    await mkdir(promptRoot, { recursive: true });
    await mkdir(path.dirname(launcherPath), { recursive: true });
    await Promise.all(Object.values(runtimePaths).map((runtimePath) => mkdir(runtimePath, { recursive: true })));
    await mkdir(path.join(runtimePaths.config, "opencode"), { recursive: true });
    await mkdir(mcpOutputDirectory, { recursive: true });
    await mkdir(windowsJobRunnerDirectory, { recursive: false, mode: 0o700 });
    await mkdir(path.join(directory, "plans"), { recursive: true });
    await mkdir(path.join(directory, "tests", "generated"), { recursive: true });
    await mkdir(path.join(directory, "test-results"), { recursive: true });
    await mkdir(path.join(directory, "src", "data"), { recursive: true });
    const openCodeExecution = await materializePrivateOpenCodeExecution({
      sourceIdentity: tooling.cli,
      stageDirectory: directory,
    });
    const configPath = path.join(directory, "opencode.json");
    await writeFile(configPath, assets.configContent, { encoding: "utf8", flag: "wx" });
    await writeFile(launcherPath, assets.mcpLauncherContent, { encoding: "utf8", flag: "wx" });
    await writeFile(windowsJobRunnerManifestPath, assets.windowsJobRunner.manifestBytes, { flag: "wx" });
    await writeFile(windowsJobRunnerExecutablePath, assets.windowsJobRunner.executableBytes, { flag: "wx" });
    await writeFile(
      directWindowsJobRunnerManifestPath,
      assets.windowsJobRunner.manifestBytes,
      { flag: "wx" },
    );
    await writeFile(
      directWindowsJobRunnerExecutablePath,
      assets.windowsJobRunner.executableBytes,
      { flag: "wx" },
    );
    for (const contract of ROLE_CONTRACTS) {
      await writeFile(
        path.join(promptRoot, contract.promptName),
        assets.prompts[contract.promptName],
        { encoding: "utf8", flag: "wx" },
      );
    }
    await writeFile(
      path.join(directory, "src", "data", "testData.ts"),
      assets.dataLoaderContent,
      { encoding: "utf8", flag: "wx" },
    );
    if (datasetFixture) {
      const datasetTarget = path.join(directory, ...datasetFixture.path.split("/"));
      assertInside(directory, datasetTarget);
      await mkdir(path.dirname(datasetTarget), { recursive: true });
      await writeFile(datasetTarget, datasetFixture.content, { encoding: "utf8", flag: "wx" });
    }
    for (const seedFile of target.seedBundle.files) {
      const seedTarget = path.join(directory, ...seedFile.path.split("/"));
      assertInside(directory, seedTarget);
      await mkdir(path.dirname(seedTarget), { recursive: true });
      await writeFile(seedTarget, seedFile.bytes, { flag: "wx" });
    }
    await writeFile(
      path.join(directory, "playwright.config.ts"),
      deterministicPlaywrightConfig(target),
      { encoding: "utf8", flag: "wx" },
    );
    await writeFile(
      path.join(directory, "playwright.healer.config.ts"),
      deterministicHealerPlaywrightConfig(target),
      { encoding: "utf8", flag: "wx" },
    );
    const userEnvironment = inheritOpenCodeUserEnvironment
      ? openCodeUserEnvironment(env, runtimePaths)
      : {
          HOME: runtimePaths.home,
          USERPROFILE: runtimePaths.home,
          APPDATA: runtimePaths.appData,
          LOCALAPPDATA: runtimePaths.localAppData,
          XDG_CONFIG_HOME: runtimePaths.config,
          XDG_DATA_HOME: runtimePaths.data,
        };
    const environment = {
      ...childEnvironment(env),
      ...(inheritOpenCodeUserEnvironment ? openCodeProxyEnvironment(env) : {}),
      ...userEnvironment,
      TEMP: runtimePaths.temp,
      TMP: runtimePaths.temp,
      XDG_CACHE_HOME: runtimePaths.cache,
      XDG_CONFIG_HOME: runtimePaths.config,
      XDG_STATE_HOME: runtimePaths.state,
      OPENCODE_CONFIG: configPath,
      OPENCODE_DB: path.join(runtimePaths.data, "opencode.db"),
      ...(model ? { OPENCODE_MODEL: model } : {}),
      OPENCODE_DISABLE_AUTOUPDATE: "1",
      OPENCODE_DISABLE_CLAUDE_CODE: "1",
      ...(inheritOpenCodeUserEnvironment ? {} : { OPENCODE_DISABLE_DEFAULT_PLUGINS: "1" }),
      OPENCODE_DISABLE_LSP_DOWNLOAD: "1",
      OPENCODE_DISABLE_MODELS_FETCH: "1",
      OPENCODE_DISABLE_PROJECT_CONFIG: "1",
      ...(inheritOpenCodeUserEnvironment ? {} : providerAuthenticationEnvironment(env)),
      AIAUTOTEST_NODE_PATH: openCodeConfigPath(tooling.node.commandPath),
      AIAUTOTEST_MCP_COMMAND_SHA256: tooling.playwright.sha256,
      AIAUTOTEST_MCP_LAUNCHER_PATH: openCodeConfigPath(launcherPath),
      AIAUTOTEST_MCP_OUTPUT_DIR: mcpOutputDirectory,
      AIAUTOTEST_PLAYWRIGHT_CLI_PATH: openCodeConfigPath(tooling.playwright.commandPath),
      NODE_PATH: tooling.nodeModulesRoot,
      [TARGET_BASE_URL_ENV]: target.baseUrl,
      ...target.transportEnvironment,
    };
    const playwrightEnvironment = createPlaywrightChildEnvironment({ environment, target });
    const immutablePaths = [
      STAGE_OWNER_FILE,
      "opencode.json",
      MCP_LAUNCHER_PATH,
      WINDOWS_JOB_RUNNER_MANIFEST_PATH,
      WINDOWS_JOB_RUNNER_EXECUTABLE_PATH,
      path.join(STAGE_WINDOWS_JOB_RUNNER_DIRECTORY, path.basename(WINDOWS_JOB_RUNNER_MANIFEST_PATH)),
      path.join(STAGE_WINDOWS_JOB_RUNNER_DIRECTORY, path.basename(WINDOWS_JOB_RUNNER_EXECUTABLE_PATH)),
      ...ROLE_CONTRACTS.map(({ promptName }) => (
        `config/intranet-opencode/prompts/${promptName}`
      )),
      ...target.seedBundle.files.map(({ path: seedPath }) => seedPath),
      "src/data/testData.ts",
      ...(datasetFixture ? [datasetFixture.path] : []),
      "playwright.config.ts",
      "playwright.healer.config.ts",
    ];
    const manifest = await createStageManifest({
      directory,
      immutablePaths,
      mutablePaths,
      requiredMutablePaths,
      seedBundleDigest: target.seedBundle.digest,
    });
    healerPreTest = healerPreTestPolicy
      ? await startHealerPreTestBroker({
          datasetFixture,
          directory,
          generationDeadline: healerPreTestPolicy.generationDeadline,
          manifest,
          request: healerPreTestPolicy.request,
          specPath: healerPreTestPolicy.specPath,
          stageOwner: ownerPayload,
          stagingRoot,
        })
      : null;
    return Object.freeze({
      directory,
      environment: Object.freeze(environment),
      healerPreTest,
      openCodeExecution,
      playwrightEnvironment,
      manifest,
      stagingRoot,
      windowsJobRunnerDirectory,
    });
  } catch (error) {
    await closeHealerPreTestBroker(healerPreTest).catch(() => {});
    await safeRemoveStage({ directory, stagingRoot }).catch(() => {});
    if (Number.isInteger(error?.status) || error?.blockerCode) throw error;
    throw runtimeError(503, "GENERATION_STAGING_CREATE_FAILED", "The governed OpenCode stage could not be materialized.");
  }
}

async function startHealerPreTestBroker({
  datasetFixture,
  directory,
  generationDeadline,
  manifest,
  request,
  specPath,
  stageOwner,
  stagingRoot,
}) {
  const normalizedSpecPath = normalizeStageLogicalPath(specPath);
  if (
    !manifest.mutable.includes(normalizedSpecPath)
    || !manifest.requiredMutable.includes(normalizedSpecPath)
  ) throw stageManifestError();
  const validationRequest = createHealerPreTestValidationRequest(request);
  let state = null;
  try {
    const mirror = await createHealerExecutionMirror({
      datasetFixture,
      manifest,
      stageOwner,
      stageDirectory: directory,
      stagingRoot,
    });
    const endpoint = createHealerPreTestEndpoint(mirror.directory);
    const token = randomBytes(32).toString("hex");
    state = {
      activeSnapshotDigest: null,
      closing: false,
      cleanupFailed: false,
      endpoint,
      generationDeadline,
      inFlight: false,
      manifest,
      mirror,
      operations: new Set(),
      request: validationRequest,
      server: null,
      snapshotDigests: new Set(),
      sockets: new Set(),
      specPath: normalizedSpecPath,
      stageDirectory: directory,
      stagingRoot,
      tokenBytes: Buffer.from(token, "hex"),
      usedNonces: new Set(),
    };
    const server = createServer({ allowHalfOpen: true }, (socket) => {
      handleHealerPreTestConnection(state, socket);
    });
    state.server = server;
    await listenHealerPreTestBroker(server, endpoint);
    const broker = Object.freeze({ endpoint, token });
    HEALER_PRETEST_BROKER_STATE.set(broker, state);
    return broker;
  } catch (error) {
    await closeHealerPreTestBrokerState(state).catch(() => {});
    if (Number.isInteger(error?.status) || error?.blockerCode) throw error;
    throw runtimeError(
      503,
      "GENERATION_HEALER_PRETEST_BROKER_FAILED",
      "The Healer pre-test boundary could not be prepared.",
    );
  }
}

function createHealerPreTestValidationRequest(request) {
  let records;
  try {
    records = JSON.parse(JSON.stringify(request?.frozenInput?.dataset?.records));
  } catch {
    throw runtimeError(409, "GENERATION_DATASET_BINDING_INVALID", "The frozen dataset binding is invalid.");
  }
  const datasetId = String(request?.frozenInput?.dataset?.ref?.datasetId || "");
  if (
    !/^DATA-[A-Z0-9][A-Z0-9._-]{5,74}$/u.test(datasetId)
    || !validHealerPreTestRecords(records)
  ) throw runtimeError(409, "GENERATION_DATASET_BINDING_INVALID", "The frozen dataset binding is invalid.");
  return Object.freeze({
    frozenInput: Object.freeze({
      dataset: Object.freeze({
        records: Object.freeze(records),
        ref: Object.freeze({ datasetId }),
      }),
    }),
  });
}

async function createHealerExecutionMirror({
  datasetFixture,
  manifest,
  stageOwner,
  stageDirectory,
  stagingRoot,
}) {
  let directory = null;
  let owner = null;
  try {
    directory = await mkdtemp(path.join(stagingRoot, HEALER_EXECUTION_PREFIX));
    const info = await lstat(directory);
    if (
      !info.isDirectory()
      || info.isSymbolicLink()
      || path.dirname(directory) !== stagingRoot
      || !isStrictlyInside(stagingRoot, directory)
      || !pathEquals(await realpath(directory), directory)
      || pathEquals(directory, stageDirectory)
    ) throw new Error("unsafe Healer execution mirror");
    owner = createHealerExecutionOwner({ directory, stageDirectory, stageOwner });
    const ownerBytes = Buffer.from(`${canonicalJson(owner)}\n`, "utf8");
    const ownerPath = path.join(directory, HEALER_EXECUTION_OWNER_FILE);
    await writeFile(ownerPath, ownerBytes, { flag: "wx", mode: 0o400 });
    const confirmedOwnerBytes = await readRegularFile(ownerPath, {
      blockerCode: "GENERATION_HEALER_PRETEST_MIRROR_INVALID",
      maxBytes: 4_096,
      requirePathIdentity: true,
    });
    if (!confirmedOwnerBytes.equals(ownerBytes)) throw new Error("mirror owner changed");
    const datasetPath = normalizeStageLogicalPath(datasetFixture?.path);
    const copiedInputs = [
      { source: "playwright.healer.config.ts", target: "playwright.config.ts" },
      { source: "src/data/testData.ts", target: "src/data/testData.ts" },
      { source: datasetPath, target: datasetPath },
    ];
    if (
      new Set(copiedInputs.map(({ source }) => source)).size !== copiedInputs.length
      || new Set(copiedInputs.map(({ target }) => target)).size !== copiedInputs.length
    ) throw new Error("invalid mirror inputs");
    const governedDirectories = new Set(["tests", "tests/generated"]);
    for (const { target } of copiedInputs) {
      let parent = path.posix.dirname(target);
      while (parent !== ".") {
        governedDirectories.add(parent);
        parent = path.posix.dirname(parent);
      }
    }
    await Promise.all([
      mkdir(path.join(directory, "src", "data"), { recursive: true }),
      mkdir(path.join(directory, "tests", "generated"), { recursive: true }),
      mkdir(path.join(directory, ...path.posix.dirname(datasetPath).split("/")), { recursive: true }),
    ]);
    const copied = { [HEALER_EXECUTION_OWNER_FILE]: rawDigest(ownerBytes) };
    for (const input of copiedInputs) {
      const expectedDigest = manifest.immutable[input.source];
      if (!SHA256_PATTERN.test(String(expectedDigest || ""))) {
        throw new Error("unbound mirror input");
      }
      const sourcePath = path.resolve(stageDirectory, ...input.source.split("/"));
      assertInside(stageDirectory, sourcePath);
      const bytes = await readRegularFile(sourcePath, {
        blockerCode: "GENERATION_HEALER_PRETEST_MIRROR_INVALID",
        maxBytes: 2 * 1024 * 1024,
        requirePathIdentity: true,
      });
      if (rawDigest(bytes) !== expectedDigest) throw new Error("mirror input changed");
      const targetPath = path.resolve(directory, ...input.target.split("/"));
      assertInside(directory, targetPath);
      await mkdir(path.dirname(targetPath), { recursive: true });
      await writeFile(targetPath, bytes, { flag: "wx", mode: 0o400 });
      const confirmation = await readRegularFile(targetPath, {
        blockerCode: "GENERATION_HEALER_PRETEST_MIRROR_INVALID",
        maxBytes: 2 * 1024 * 1024,
        requirePathIdentity: true,
      });
      if (!confirmation.equals(bytes)) throw new Error("mirror input copy changed");
      copied[input.target] = expectedDigest;
    }
    return Object.freeze({
      configPath: path.join(directory, "playwright.config.ts"),
      copied: Object.freeze(copied),
      directory,
      governedDirectories: Object.freeze([...governedDirectories].sort()),
      owner,
    });
  } catch (error) {
    if (directory) {
      try {
        if (owner) await safeRemoveHealerExecutionMirror({ directory, owner, stagingRoot });
        else await safeRemoveFreshHealerExecutionMirror({ directory, stagingRoot });
      } catch {
        throw new Error("Healer execution mirror preparation cleanup failed", { cause: error });
      }
    }
    throw error;
  }
}

function createHealerExecutionOwner({ directory, stageDirectory, stageOwner }) {
  const stageName = path.basename(stageDirectory);
  const mirrorName = path.basename(directory);
  if (
    !hasExactKeys(stageOwner, ["createdAt", "kind", "ownerToken", "pid", "schemaVersion"])
    || stageOwner.schemaVersion !== "intranet-opencode-stage-owner.v1"
    || stageOwner.kind !== "generation"
    || stageOwner.pid !== process.pid
    || !SHA256_PATTERN.test(String(stageOwner.ownerToken || ""))
    || !/^generation-[a-zA-Z0-9_-]{6,128}$/u.test(stageName)
    || !HEALER_EXECUTION_NAME_PATTERN.test(mirrorName)
  ) throw new Error("invalid Healer execution owner binding");
  return Object.freeze({
    createdAt: new Date().toISOString(),
    kind: "healer-execution",
    mirrorName,
    ownerToken: randomBytes(32).toString("hex"),
    pid: process.pid,
    schemaVersion: HEALER_EXECUTION_OWNER_SCHEMA_VERSION,
    stageName,
    stageOwnerToken: stageOwner.ownerToken,
  });
}

function createHealerPreTestEndpoint(mirrorDirectory) {
  const nonce = randomBytes(24).toString("hex");
  return process.platform === "win32"
    ? `\\\\.\\pipe\\intranet-opencode-healer-pretest-${nonce}`
    : path.join(path.dirname(mirrorDirectory), `.healer-pretest-${nonce}.sock`);
}

function listenHealerPreTestBroker(server, endpoint) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.removeListener("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener("error", onError);
      server.on("error", () => {});
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(endpoint);
  });
}

function handleHealerPreTestConnection(state, socket) {
  if (state.closing || state.inFlight || state.sockets.size >= 4) {
    socket.destroy();
    return;
  }
  state.inFlight = true;
  state.sockets.add(socket);
  const chunks = [];
  let totalBytes = 0;
  let invalid = false;
  let processing = false;
  let operationSettled = false;
  let socketClosed = false;
  socket.setTimeout(HEALER_PRETEST_TRANSPORT_TIMEOUT_MS, () => socket.destroy());
  socket.on("data", (chunk) => {
    if (processing) {
      invalid = true;
      socket.destroy();
      return;
    }
    totalBytes += chunk.length;
    if (totalBytes > HEALER_PRETEST_MAX_MESSAGE_BYTES) {
      invalid = true;
      socket.destroy();
      return;
    }
    chunks.push(Buffer.from(chunk));
    const newlineIndex = chunk.indexOf(0x0a);
    if (newlineIndex === -1) return;
    if (newlineIndex !== chunk.length - 1 || chunk.indexOf(0x0a, newlineIndex + 1) !== -1) {
      invalid = true;
      socket.destroy();
      return;
    }
    processing = true;
    socket.setTimeout(0);
    const operation = processHealerPreTestFrame(
      state,
      socket,
      Buffer.concat(chunks, totalBytes),
    );
    state.operations.add(operation);
    void operation.finally(() => {
      state.operations.delete(operation);
      operationSettled = true;
      if (socketClosed) state.inFlight = false;
    }).catch(() => {});
  });
  socket.once("error", () => {});
  socket.once("close", () => {
    socketClosed = true;
    state.sockets.delete(socket);
    if (!processing || operationSettled) state.inFlight = false;
  });
  socket.once("end", () => {
    if (!processing && !invalid) socket.destroy();
  });
}

async function processHealerPreTestFrame(state, socket, bytes) {
  if (state.closing || socket.destroyed) {
    socket.destroy();
    return;
  }
  let authenticated;
  try {
    authenticated = authenticateHealerPreTestRequest(state, bytes);
  } catch {
    socket.destroy();
    return;
  }
  let accepted = false;
  let result = {};
  let operationExpired = false;
  let operationDeadline = Number.POSITIVE_INFINITY;
  let operationTimer = null;
  try {
    const timeoutMs = remainingGenerationTimeout(
      state.generationDeadline,
      HEALER_PRETEST_OPERATION_TIMEOUT_MS,
    );
    operationDeadline = Date.now() + timeoutMs;
    operationTimer = setTimeout(() => {
      operationExpired = true;
      state.cleanupFailed = true;
      socket.destroy();
    }, timeoutMs);
    result = await executeHealerPreTestOperation(state, authenticated);
    if (operationExpired || Date.now() >= operationDeadline) {
      state.cleanupFailed = true;
      throw new Error("Healer pre-test operation timed out");
    }
    accepted = true;
  } catch {
    if (operationExpired || Date.now() >= operationDeadline || Date.now() >= state.generationDeadline) {
      state.cleanupFailed = true;
    }
    accepted = false;
    result = {};
  } finally {
    if (operationTimer !== null) clearTimeout(operationTimer);
  }
  const response = signHealerPreTestResponse(state, {
    accepted,
    nonce: authenticated.nonce,
    result,
  });
  const responseBytes = Buffer.from(`${canonicalJson(response)}\n`, "utf8");
  if (
    responseBytes.length > HEALER_PRETEST_MAX_MESSAGE_BYTES
    || state.closing
    || socket.destroyed
  ) {
    socket.destroy();
    return;
  }
  socket.setTimeout(HEALER_PRETEST_TRANSPORT_TIMEOUT_MS);
  socket.end(responseBytes);
}

function authenticateHealerPreTestRequest(state, bytes) {
  if (
    !Buffer.isBuffer(bytes)
    || bytes.length < 2
    || bytes.length > HEALER_PRETEST_MAX_MESSAGE_BYTES
    || bytes.at(-1) !== 0x0a
    || bytes.subarray(0, -1).includes(0x0a)
  ) throw new Error("invalid broker frame");
  const payloadBytes = bytes.subarray(0, -1);
  const source = payloadBytes.toString("utf8");
  if (!Buffer.from(source, "utf8").equals(payloadBytes)) throw new Error("invalid broker utf8");
  let request;
  try {
    request = JSON.parse(source);
  } catch {
    throw new Error("invalid broker json");
  }
  if (
    source !== canonicalJson(request)
    || !hasExactKeys(request, ["arguments", "mac", "nonce", "operation", "schemaVersion"])
    || request.schemaVersion !== HEALER_PRETEST_REQUEST_SCHEMA_VERSION
    || !SHA256_PATTERN.test(String(request.nonce || ""))
    || !SHA256_PATTERN.test(String(request.mac || ""))
    || !new Set(["prepare", "test_debug", "test_run"]).has(request.operation)
    || state.usedNonces.has(request.nonce)
    || state.usedNonces.size >= 1_024
  ) throw new Error("invalid broker request");
  const unsigned = {
    arguments: request.arguments,
    nonce: request.nonce,
    operation: request.operation,
    schemaVersion: request.schemaVersion,
  };
  const expectedMac = Buffer.from(healerPreTestMac(state.tokenBytes, unsigned), "hex");
  const submittedMac = Buffer.from(request.mac, "hex");
  if (
    submittedMac.length !== expectedMac.length
    || !timingSafeEqual(submittedMac, expectedMac)
  ) throw new Error("invalid broker authentication");
  state.usedNonces.add(request.nonce);
  return Object.freeze(unsigned);
}

async function executeHealerPreTestOperation(state, request) {
  if (state.cleanupFailed) throw new Error("Healer execution mirror cleanup is unconfirmed");
  const stage = Object.freeze({
    directory: state.stageDirectory,
    manifest: state.manifest,
  });
  await verifyStageManifest(stage);
  const spec = await readHealerPreTestSpec(state.stageDirectory, state.specPath);
  validateGenerationSpecContent(spec.content, state.request, {
    healerCompleted: true,
    healerFixmeProvenance: false,
  });
  await verifyPreparedHealerExecutionMirror(state);
  if (request.operation === "prepare" && hasExactKeys(request.arguments, [])) {
    return Object.freeze({
      configPath: state.mirror.configPath,
      workingDirectory: state.mirror.directory,
    });
  }
  if (
    request.operation === "test_run"
    && validHealerPreTestToolArguments("test_run", request.arguments, state.specPath)
  ) {
    const snapshot = await materializeHealerPreTestSnapshot(state, spec);
    await retireHealerPreTestSnapshots(state, snapshot.digest);
    state.activeSnapshotDigest = snapshot.digest;
    return Object.freeze({
      arguments: Object.freeze({
        locations: Object.freeze([snapshot.logicalPath]),
        projects: Object.freeze([PROJECT_NAME]),
      }),
      snapshotDigest: snapshot.digest,
    });
  }
  if (
    request.operation === "test_debug"
    && validHealerPreTestToolArguments("test_debug", request.arguments, state.specPath)
    && SHA256_PATTERN.test(String(state.activeSnapshotDigest || ""))
    && spec.digest === state.activeSnapshotDigest
  ) {
    await verifyHealerPreTestSnapshot(state.mirror, state.activeSnapshotDigest);
    return Object.freeze({
      arguments: Object.freeze({
        test: Object.freeze({
          id: request.arguments.test.id,
          title: request.arguments.test.title,
        }),
      }),
      snapshotDigest: state.activeSnapshotDigest,
    });
  }
  throw new Error("unsupported broker operation");
}

async function readHealerPreTestSpec(stageDirectory, specPath) {
  const filePath = path.resolve(stageDirectory, ...specPath.split("/"));
  assertInside(stageDirectory, filePath);
  const bytes = await readRegularFile(filePath, {
    blockerCode: "GENERATION_HEALER_PRETEST_BOUNDARY_REJECTED",
    maxBytes: 1024 * 1024,
    requirePathIdentity: true,
  });
  const content = bytes.toString("utf8");
  if (!Buffer.from(content, "utf8").equals(bytes)) throw new Error("invalid spec encoding");
  return Object.freeze({ bytes, content, digest: rawDigest(bytes) });
}

async function materializeHealerPreTestSnapshot(state, spec) {
  const logicalPath = `tests/generated/${spec.digest}.spec.ts`;
  const snapshotPath = path.resolve(state.mirror.directory, ...logicalPath.split("/"));
  assertInside(state.mirror.directory, snapshotPath);
  let existing = null;
  try {
    existing = await readRegularFile(snapshotPath, {
      blockerCode: "GENERATION_HEALER_PRETEST_MIRROR_INVALID",
      maxBytes: 1024 * 1024,
      requirePathIdentity: true,
    });
  } catch (error) {
    if (error?.blockerCode !== "GENERATION_HEALER_PRETEST_MIRROR_INVALID") throw error;
  }
  if (existing === null) {
    await writeFile(snapshotPath, spec.bytes, { flag: "wx", mode: 0o400 });
    existing = await readRegularFile(snapshotPath, {
      blockerCode: "GENERATION_HEALER_PRETEST_MIRROR_INVALID",
      maxBytes: 1024 * 1024,
      requirePathIdentity: true,
    });
  }
  if (!existing.equals(spec.bytes) || rawDigest(existing) !== spec.digest) {
    throw new Error("execution snapshot identity changed");
  }
  state.snapshotDigests.add(spec.digest);
  return Object.freeze({ digest: spec.digest, logicalPath });
}

async function verifyHealerPreTestSnapshot(mirror, snapshotDigest) {
  const logicalPath = `tests/generated/${snapshotDigest}.spec.ts`;
  const snapshotPath = path.resolve(mirror.directory, ...logicalPath.split("/"));
  assertInside(mirror.directory, snapshotPath);
  const bytes = await readRegularFile(snapshotPath, {
    blockerCode: "GENERATION_HEALER_PRETEST_MIRROR_INVALID",
    maxBytes: 1024 * 1024,
    requirePathIdentity: true,
  });
  if (rawDigest(bytes) !== snapshotDigest) throw new Error("execution snapshot changed");
}

async function retireHealerPreTestSnapshots(state, activeSnapshotDigest) {
  const retired = [...state.snapshotDigests]
    .filter((snapshotDigest) => snapshotDigest !== activeSnapshotDigest)
    .sort();
  try {
    for (const snapshotDigest of retired) {
      await verifyHealerPreTestSnapshot(state.mirror, snapshotDigest);
      const snapshotPath = path.resolve(
        state.mirror.directory,
        "tests",
        "generated",
        `${snapshotDigest}.spec.ts`,
      );
      assertInside(state.mirror.directory, snapshotPath);
      await rm(snapshotPath, { force: false });
      try {
        await lstat(snapshotPath);
      } catch (error) {
        if (error?.code === "ENOENT") continue;
        throw error;
      }
      throw new Error("retired Healer snapshot survived deletion");
    }
    state.snapshotDigests.clear();
    state.snapshotDigests.add(activeSnapshotDigest);
  } catch (error) {
    state.cleanupFailed = true;
    throw error;
  }
}

async function verifyPreparedHealerExecutionMirror(state) {
  const { mirror } = state;
  const directoryInfo = await lstat(mirror.directory);
  if (
    !directoryInfo.isDirectory()
    || directoryInfo.isSymbolicLink()
    || !pathEquals(await realpath(mirror.directory), mirror.directory)
    || mirror.configPath !== path.join(mirror.directory, "playwright.config.ts")
  ) throw new Error("invalid execution mirror");
  const inventory = await inventoryStage(mirror.directory);
  const isVolatile = ({ logicalPath }) => (
    logicalPath === "test-results" || logicalPath.startsWith("test-results/")
  );
  const nonVolatile = inventory.filter((entry) => !isVolatile(entry));
  const actualDirectories = nonVolatile
    .filter(({ type }) => type === "directory")
    .map(({ logicalPath }) => logicalPath)
    .sort();
  if (canonicalJson(actualDirectories) !== canonicalJson(mirror.governedDirectories)) {
    throw new Error("execution mirror directory inventory changed");
  }
  const snapshotPaths = [...state.snapshotDigests]
    .map((snapshotDigest) => `tests/generated/${snapshotDigest}.spec.ts`)
    .sort();
  const expectedFiles = [...Object.keys(mirror.copied), ...snapshotPaths].sort();
  const actualFiles = nonVolatile
    .filter(({ type }) => type === "file")
    .map(({ logicalPath }) => logicalPath)
    .sort();
  if (canonicalJson(actualFiles) !== canonicalJson(expectedFiles)) {
    throw new Error("execution mirror file inventory changed");
  }
  const volatileBytes = inventory
    .filter(({ type, ...entry }) => type === "file" && isVolatile(entry))
    .reduce((total, { bytes }) => total + bytes, 0);
  if (!Number.isSafeInteger(volatileBytes) || volatileBytes > 64 * 1024 * 1024) {
    throw new Error("execution mirror volatile output exceeded its bound");
  }
  for (const [logicalPath, expectedDigest] of Object.entries(mirror.copied)) {
    const filePath = path.resolve(mirror.directory, ...logicalPath.split("/"));
    assertInside(mirror.directory, filePath);
    const bytes = await readRegularFile(filePath, {
      blockerCode: "GENERATION_HEALER_PRETEST_MIRROR_INVALID",
      maxBytes: 2 * 1024 * 1024,
      requirePathIdentity: true,
    });
    if (rawDigest(bytes) !== expectedDigest) throw new Error("execution mirror changed");
  }
  for (const snapshotDigest of state.snapshotDigests) {
    await verifyHealerPreTestSnapshot(mirror, snapshotDigest);
  }
}

function signHealerPreTestResponse(state, { accepted, nonce, result }) {
  const unsigned = {
    accepted,
    nonce,
    result,
    schemaVersion: HEALER_PRETEST_RESPONSE_SCHEMA_VERSION,
  };
  return Object.freeze({
    ...unsigned,
    mac: healerPreTestMac(state.tokenBytes, unsigned),
  });
}

function healerPreTestMac(tokenBytes, value) {
  return createHmac("sha256", tokenBytes).update(canonicalJson(value)).digest("hex");
}

async function closeHealerPreTestBroker(broker) {
  if (broker === null || broker === undefined) return;
  const state = HEALER_PRETEST_BROKER_STATE.get(broker);
  if (!state) throw new Error("unknown Healer pre-test broker");
  try {
    await closeHealerPreTestBrokerState(state);
  } finally {
    HEALER_PRETEST_BROKER_STATE.delete(broker);
  }
}

async function closeHealerPreTestBrokerState(state) {
  if (!state) return;
  state.closing = true;
  for (const socket of state.sockets || []) socket.destroy();
  if (state.server) {
    await new Promise((resolve, reject) => {
      if (!state.server.listening) {
        resolve();
        return;
      }
      state.server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
  await Promise.allSettled([...(state.operations || [])]);
  if (process.platform !== "win32" && typeof state.endpoint === "string") {
    await rm(state.endpoint, { force: true }).catch((error) => {
      if (error?.code !== "ENOENT") throw error;
    });
  }
  if (state.mirror) {
    await safeRemoveHealerExecutionMirror({
      directory: state.mirror.directory,
      owner: state.mirror.owner,
      stagingRoot: state.stagingRoot,
    });
  }
  if (state.cleanupFailed) throw new Error("Healer pre-test broker cleanup was not confirmed");
}

async function safeRemoveHealerExecutionMirror({ directory, owner, stagingRoot }) {
  if (
    !validHealerExecutionOwner(owner)
    || path.basename(directory) !== owner.mirrorName
    || path.dirname(directory) !== stagingRoot
  ) throw new Error("invalid Healer execution mirror cleanup binding");
  const matches = await findHealerExecutionMirrors({ owner, stagingRoot });
  if (matches.length !== 1) throw new Error("Healer execution mirror cleanup identity is ambiguous");
  await removeIdentifiedHealerExecutionMirror({ directory: matches[0], owner, stagingRoot });
  if ((await findHealerExecutionMirrors({ owner, stagingRoot })).length !== 0) {
    throw new Error("Healer execution mirror survived cleanup");
  }
}

async function findHealerExecutionMirrors({ owner, stagingRoot }) {
  if (!validHealerExecutionOwner(owner)) throw new Error("invalid Healer execution owner");
  const entries = await readdir(stagingRoot, { withFileTypes: true });
  if (entries.length > HEALER_EXECUTION_SCAN_LIMIT) {
    throw new Error("Healer execution mirror scan exceeded its bound");
  }
  const matches = [];
  for (const entry of entries) {
    if (!HEALER_EXECUTION_NAME_PATTERN.test(entry.name) || !entry.isDirectory() || entry.isSymbolicLink()) {
      continue;
    }
    const candidate = path.join(stagingRoot, entry.name);
    try {
      const info = await lstat(candidate);
      if (
        !info.isDirectory()
        || info.isSymbolicLink()
        || !isStrictlyInside(stagingRoot, candidate)
        || !pathEquals(await realpath(candidate), candidate)
      ) continue;
      const candidateOwner = await readHealerExecutionOwner(candidate);
      if (canonicalJson(candidateOwner) === canonicalJson(owner)) matches.push(candidate);
    } catch {
      // Unowned or malformed same-prefix content is never selected for deletion.
    }
  }
  return matches.sort();
}

async function removeIdentifiedHealerExecutionMirror({ directory, owner, stagingRoot }) {
  const info = await lstat(directory);
  if (
    !info.isDirectory()
    || info.isSymbolicLink()
    || path.dirname(directory) !== stagingRoot
    || !HEALER_EXECUTION_NAME_PATTERN.test(path.basename(directory))
    || !isStrictlyInside(stagingRoot, directory)
    || !pathEquals(await realpath(directory), directory)
  ) throw new Error("unsafe Healer execution mirror cleanup");
  if (canonicalJson(await readHealerExecutionOwner(directory)) !== canonicalJson(owner)) {
    throw new Error("Healer execution mirror owner changed");
  }
  await rm(directory, { recursive: true, force: false });
  try {
    await lstat(directory);
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
  throw new Error("Healer execution mirror survived cleanup");
}

async function safeRemoveFreshHealerExecutionMirror({ directory, stagingRoot }) {
  let info;
  try {
    info = await lstat(directory);
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
  if (
    !info.isDirectory()
    || info.isSymbolicLink()
    || path.dirname(directory) !== stagingRoot
    || !HEALER_EXECUTION_NAME_PATTERN.test(path.basename(directory))
    || !isStrictlyInside(stagingRoot, directory)
    || !pathEquals(await realpath(directory), directory)
  ) throw new Error("unsafe fresh Healer execution mirror cleanup");
  await rm(directory, { recursive: true, force: false });
  try {
    await lstat(directory);
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
  throw new Error("fresh Healer execution mirror survived cleanup");
}

async function readHealerExecutionOwner(directory) {
  const bytes = await readRegularFile(path.join(directory, HEALER_EXECUTION_OWNER_FILE), {
    blockerCode: "GENERATION_HEALER_PRETEST_MIRROR_INVALID",
    maxBytes: 4_096,
    requirePathIdentity: true,
  });
  const source = bytes.toString("utf8");
  if (!Buffer.from(source, "utf8").equals(bytes)) throw new Error("invalid mirror owner encoding");
  let owner;
  try {
    owner = JSON.parse(source);
  } catch {
    throw new Error("invalid mirror owner JSON");
  }
  if (!validHealerExecutionOwner(owner) || source !== `${canonicalJson(owner)}\n`) {
    throw new Error("invalid mirror owner");
  }
  return Object.freeze(owner);
}

function validHealerExecutionOwner(value) {
  const createdAt = Date.parse(String(value?.createdAt || ""));
  return hasExactKeys(value, [
    "createdAt", "kind", "mirrorName", "ownerToken", "pid", "schemaVersion", "stageName",
    "stageOwnerToken",
  ])
    && value.schemaVersion === HEALER_EXECUTION_OWNER_SCHEMA_VERSION
    && value.kind === "healer-execution"
    && HEALER_EXECUTION_NAME_PATTERN.test(String(value.mirrorName || ""))
    && /^generation-[a-zA-Z0-9_-]{6,128}$/u.test(String(value.stageName || ""))
    && SHA256_PATTERN.test(String(value.ownerToken || ""))
    && SHA256_PATTERN.test(String(value.stageOwnerToken || ""))
    && Number.isSafeInteger(value.pid)
    && value.pid > 0
    && Number.isFinite(createdAt)
    && new Date(createdAt).toISOString() === value.createdAt;
}

function validHealerPreTestRecords(records) {
  if (
    !Array.isArray(records)
    || records.length === 0
    || records.length > 10_000
    || records.some((record) => (
      !isPlainObject(record)
      || typeof record.name !== "string"
      || !record.name.trim()
      || record.name.length > 240
      || typeof record.enabled !== "boolean"
      || !isPlainObject(record.data)
    ))
  ) return false;
  try {
    return Buffer.byteLength(JSON.stringify(records), "utf8") <= 1024 * 1024;
  } catch {
    return false;
  }
}

function validHealerPreTestToolArguments(toolName, input, specPath) {
  if (toolName === "test_list") return false;
  if (toolName === "test_run") {
    return hasExactKeys(input, ["locations", "projects"])
      && Array.isArray(input.locations)
      && input.locations.length === 1
      && input.locations[0] === specPath
      && Array.isArray(input.projects)
      && input.projects.length === 1
      && input.projects[0] === PROJECT_NAME;
  }
  if (toolName !== "test_debug") return false;
  return hasExactKeys(input, ["test"])
    && hasExactKeys(input.test, ["id", "title"])
    && validHealerDebugIdentity(input.test.id)
    && validHealerDebugIdentity(input.test.title);
}

function validHealerDebugIdentity(value) {
  return typeof value === "string"
    && value.trim().length > 0
    && Buffer.byteLength(value, "utf8") <= 1_024;
}

function openCodeUserEnvironment(env, runtimePaths) {
  const home = String(env.HOME || env.USERPROFILE || "").trim();
  const userProfile = String(env.USERPROFILE || env.HOME || "").trim();
  const selected = {
    ...(home ? { HOME: home } : {}),
    ...(userProfile ? { USERPROFILE: userProfile } : {}),
  };
  for (const key of ["APPDATA", "LOCALAPPDATA", "XDG_CONFIG_HOME", "XDG_DATA_HOME"]) {
    const value = String(env[key] || "").trim();
    if (value) selected[key] = value;
  }
  if (!selected.HOME && !selected.USERPROFILE) {
    selected.HOME = runtimePaths.home;
    selected.USERPROFILE = runtimePaths.home;
  }
  return selected;
}

function openCodeConfigPath(value) {
  const source = String(value || "");
  return process.platform === "win32" ? source.replaceAll("\\", "/") : source;
}

function deterministicPlaywrightConfig(target) {
  const browserProxy = target.browserProxy
    ? `process.env.${target.browserProxy.environmentKey}`
    : null;
  return [
    'import { defineConfig } from "@playwright/test";',
    "",
    `const baseURL = process.env.${TARGET_BASE_URL_ENV};`,
    `if (!baseURL) throw new Error("${TARGET_BASE_URL_ENV} is required");`,
    "",
    "export default defineConfig({",
    '  testDir: "./tests",',
    '  testMatch: ["**/*.spec.ts"],',
    '  outputDir: "./test-results",',
    '  reporter: [["line"]],',
    "  forbidOnly: true,",
    "  retries: 0,",
    "  workers: 1,",
    browserProxy
      ? `  use: { baseURL, proxy: { server: ${browserProxy} }, trace: "off", screenshot: "off", video: "off" },`
      : '  use: { baseURL, trace: "off", screenshot: "off", video: "off" },',
    '  projects: [{ name: "chromium", use: { browserName: "chromium" } }],',
    "});",
    "",
  ].join("\n");
}

function deterministicHealerPlaywrightConfig(target) {
  return deterministicPlaywrightConfig(target)
    .replace('  testDir: "./tests",', '  testDir: "./tests/generated",')
    .replace('  testMatch: ["**/*.spec.ts"],', '  testMatch: ["*.spec.ts"],');
}

async function createStageManifest({
  directory,
  immutablePaths,
  mutablePaths,
  requiredMutablePaths,
  seedBundleDigest,
}) {
  const normalizedImmutable = immutablePaths.map(normalizeStageLogicalPath);
  const normalizedMutable = mutablePaths.map(normalizeStageLogicalPath);
  const normalizedRequiredMutable = requiredMutablePaths.map(normalizeStageLogicalPath);
  if (
    new Set(normalizedImmutable).size !== normalizedImmutable.length
    || new Set(normalizedMutable).size !== normalizedMutable.length
    || new Set(normalizedRequiredMutable).size !== normalizedRequiredMutable.length
    || normalizedMutable.some((logicalPath) => normalizedImmutable.includes(logicalPath))
    || normalizedRequiredMutable.some((logicalPath) => !normalizedMutable.includes(logicalPath))
  ) throw stageManifestError();
  const immutable = {};
  for (const logicalPath of normalizedImmutable) {
    const bytes = await readStageManifestFile(directory, logicalPath, 2 * 1024 * 1024);
    immutable[logicalPath] = rawDigest(bytes);
  }
  const volatileDirectories = Object.freeze({ ...STAGE_VOLATILE_LIMITS });
  const volatileRoots = Object.keys(volatileDirectories);
  if ([...normalizedImmutable, ...normalizedMutable].some((logicalPath) => (
    volatileRoots.some((root) => logicalPath === root || logicalPath.startsWith(`${root}/`))
  ))) throw stageManifestError();
  const directories = new Set(["plans", "tests/generated", "test-results"]);
  for (const logicalPath of [...normalizedImmutable, ...normalizedMutable]) {
    let parent = path.posix.dirname(logicalPath);
    while (parent !== ".") {
      directories.add(parent);
      parent = path.posix.dirname(parent);
    }
  }
  return Object.freeze({
    directories: Object.freeze([...directories].sort()),
    immutable: Object.freeze(immutable),
    mutable: Object.freeze([...normalizedMutable].sort()),
    requiredMutable: Object.freeze([...normalizedRequiredMutable].sort()),
    seedBundleDigest,
    volatileDirectories,
  });
}

async function verifyStageManifest(stage, { requireMutable = true } = {}) {
  let inventory;
  try {
    inventory = await inventoryStage(stage.directory);
    if (await removeEmptyPlaywrightArtifactDirectories(stage.directory, inventory)) {
      inventory = await inventoryStage(stage.directory);
    }
  } catch (error) {
    if (error?.code === "GENERATION_OPENCODE_STAGE_MANIFEST_INVALID") throw error;
    throw stageManifestError();
  }
  validateVolatileStageInventory(inventory, stage.manifest.volatileDirectories);
  const volatileRoots = Object.keys(stage.manifest.volatileDirectories);
  const isVolatile = (logicalPath) => volatileRoots.some((root) => (
    logicalPath === root || logicalPath.startsWith(`${root}/`)
  ));
  const actualDirectories = inventory
    .filter(({ type }) => type === "directory")
    .filter(({ logicalPath }) => !isVolatile(logicalPath))
    .map(({ logicalPath }) => logicalPath)
    .sort();
  if (canonicalJson(actualDirectories) !== canonicalJson(stage.manifest.directories)) {
    throw stageManifestError();
  }
  const actualFiles = inventory
    .filter(({ type }) => type === "file")
    .filter(({ logicalPath }) => !isVolatile(logicalPath))
    .map(({ logicalPath }) => logicalPath)
    .sort();
  const immutablePaths = Object.keys(stage.manifest.immutable).sort();
  const allowedFiles = new Set([...immutablePaths, ...stage.manifest.mutable]);
  if (actualFiles.some((logicalPath) => !allowedFiles.has(logicalPath))) {
    throw stageManifestError();
  }
  if (immutablePaths.some((logicalPath) => !actualFiles.includes(logicalPath))) {
    throw immutableStageInputChanged();
  }
  if (
    requireMutable
    && stage.manifest.requiredMutable.some((logicalPath) => !actualFiles.includes(logicalPath))
  ) {
    throw stageManifestError();
  }
  for (const logicalPath of immutablePaths) {
    const bytes = await readStageManifestFile(stage.directory, logicalPath, 2 * 1024 * 1024)
      .catch(() => null);
    if (!bytes || rawDigest(bytes) !== stage.manifest.immutable[logicalPath]) {
      throw immutableStageInputChanged();
    }
  }
  for (const logicalPath of stage.manifest.mutable) {
    if (!actualFiles.includes(logicalPath)) continue;
    const limit = logicalPath === "test-results/.last-run.json" ? 64 * 1024 : 1024 * 1024;
    const bytes = await readStageManifestFile(stage.directory, logicalPath, limit)
      .catch(() => null);
    if (!bytes) throw stageManifestError();
    if (logicalPath === "test-results/.last-run.json") {
      validateLastRunState(bytes);
    }
  }
}

async function removeEmptyPlaywrightArtifactDirectories(directory, inventory) {
  const artifactDirectories = inventory.filter(({ logicalPath, type }) => (
    type === "directory" && PLAYWRIGHT_ARTIFACT_DIRECTORY_PATTERN.test(logicalPath)
  ));
  if (artifactDirectories.length > PLAYWRIGHT_ARTIFACT_DIRECTORY_LIMIT) {
    throw stageManifestError();
  }
  for (const { logicalPath } of artifactDirectories) {
    if (inventory.some(({ logicalPath: candidate }) => candidate.startsWith(`${logicalPath}/`))) {
      throw stageManifestError();
    }
    const artifactDirectory = path.resolve(directory, ...logicalPath.split("/"));
    assertInside(directory, artifactDirectory);
    let info;
    let actual;
    try {
      info = await lstat(artifactDirectory);
      actual = await realpath(artifactDirectory);
    } catch (error) {
      if (error?.code === "ENOENT") continue;
      throw error;
    }
    if (!info.isDirectory() || info.isSymbolicLink() || !pathEquals(actual, artifactDirectory)) {
      throw stageManifestError();
    }
    await rmdir(artifactDirectory).catch((error) => {
      if (error?.code !== "ENOENT") throw error;
    });
  }
  return artifactDirectories.length;
}

async function inventoryStage(directory, relativeDirectory = "") {
  const absoluteDirectory = relativeDirectory
    ? path.join(directory, ...relativeDirectory.split("/"))
    : directory;
  const names = (await readdir(absoluteDirectory)).sort();
  const entries = [];
  for (const name of names) {
    if (!name || name === "." || name === ".." || name.includes("/") || name.includes("\\")) {
      throw stageManifestError();
    }
    const logicalPath = relativeDirectory ? `${relativeDirectory}/${name}` : name;
    const absolutePath = path.join(absoluteDirectory, name);
    const info = await lstat(absolutePath);
    if (info.isSymbolicLink()) throw stageManifestError();
    if (info.isDirectory()) {
      entries.push({ logicalPath, type: "directory" });
      entries.push(...await inventoryStage(directory, logicalPath));
    } else if (info.isFile()) {
      entries.push({ logicalPath, type: "file", bytes: info.size });
    } else {
      throw stageManifestError();
    }
  }
  return entries;
}

function validateVolatileStageInventory(inventory, volatileDirectories) {
  if (!isPlainObject(volatileDirectories)) throw stageManifestError();
  for (const [root, maxBytes] of Object.entries(volatileDirectories)) {
    if (
      !isSafeRelativePath(root)
      || !Number.isSafeInteger(maxBytes)
      || maxBytes <= 0
      || !inventory.some(({ logicalPath, type }) => logicalPath === root && type === "directory")
    ) throw stageManifestError();
    const totalBytes = inventory
      .filter(({ logicalPath, type }) => type === "file" && logicalPath.startsWith(`${root}/`))
      .reduce((total, entry) => total + entry.bytes, 0);
    if (!Number.isSafeInteger(totalBytes) || totalBytes > maxBytes) throw stageManifestError();
  }
}

function validateLastRunState(bytes, { requirePassed = false } = {}) {
  let value;
  try {
    value = JSON.parse(bytes.toString("utf8"));
  } catch {
    throw stageManifestError();
  }
  if (
    !hasExactKeys(value, ["failedTests", "status"])
    || !new Set(["failed", "interrupted", "passed", "timedout"]).has(value.status)
    || !Array.isArray(value.failedTests)
    || value.failedTests.some((testId) => typeof testId !== "string")
  ) throw stageManifestError();
  if (requirePassed && (value.status !== "passed" || value.failedTests.length !== 0)) {
    throw runtimeError(
      502,
      "GENERATION_PLAYWRIGHT_VALIDATION_FAILED",
      "The final product-owned Playwright validation did not pass.",
    );
  }
  return value;
}

async function readStageManifestFile(directory, logicalPath, maxBytes) {
  const filePath = path.resolve(directory, ...logicalPath.split("/"));
  assertInside(directory, filePath);
  return readRegularFile(filePath, {
    blockerCode: "STAGE_MANIFEST_FILE_INVALID",
    maxBytes,
    requirePathIdentity: true,
  });
}

function normalizeStageLogicalPath(value) {
  const logicalPath = String(value || "").replaceAll("\\", "/");
  if (!isSafeRelativePath(logicalPath)) throw stageManifestError();
  return logicalPath;
}

function stageManifestError() {
  return runtimeError(
    502,
    "GENERATION_OPENCODE_STAGE_MANIFEST_INVALID",
    "The OpenCode stage contained an unapproved path or file type.",
  );
}

function immutableStageInputChanged() {
  return runtimeError(
    502,
    "GENERATION_OPENCODE_STAGE_IMMUTABLE_INPUT_CHANGED",
    "An immutable OpenCode stage input changed during generation.",
  );
}

function childEnvironment(env) {
  const names = Object.keys(env)
    .filter((key) => SAFE_CHILD_ENV_KEYS.has(key.toUpperCase()))
    .sort((left, right) => left.localeCompare(right));
  const entries = [];
  for (const key of names) {
    const value = env[key];
    if (typeof value === "string") entries.push([key, value]);
  }
  return Object.fromEntries(entries);
}

function openCodeProxyEnvironment(env) {
  const entries = Object.keys(env)
    .filter((key) => PROXY_ENVIRONMENT_KEYS.has(key.toUpperCase()))
    .sort((left, right) => left.localeCompare(right, "en"))
    .flatMap((key) => typeof env[key] === "string" ? [[key, env[key]]] : []);
  return Object.fromEntries(entries);
}

function proxyEnvironmentSensitiveValues(env) {
  const values = new Set();
  for (const [key, value] of Object.entries(openCodeProxyEnvironment(env))) {
    if (!value) continue;
    values.add(value);
    if (key.toUpperCase() === "NO_PROXY") continue;
    try {
      const parsed = new URL(value);
      for (const credential of [parsed.username, parsed.password]) {
        if (!credential) continue;
        values.add(credential);
        try {
          values.add(decodeURIComponent(credential));
        } catch {
          // The full proxy value and encoded credential remain sensitive.
        }
      }
    } catch {
      // Non-URL proxy syntax remains sensitive as a complete value.
    }
  }
  return Object.freeze([...values]);
}

function createPlaywrightChildEnvironment({ environment, target }) {
  const allowed = new Set([
    "APPDATA",
    "COMSPEC",
    "HOME",
    "LANG",
    "LC_ALL",
    "LOCALAPPDATA",
    "NODE_EXTRA_CA_CERTS",
    "NODE_PATH",
    "NO_COLOR",
    "PATH",
    "PATHEXT",
    "PLAYWRIGHT_BROWSERS_PATH",
    "SYSTEMROOT",
    "TEMP",
    "TMP",
    "USERPROFILE",
    "WINDIR",
    "XDG_CACHE_HOME",
    "XDG_CONFIG_HOME",
    "XDG_DATA_HOME",
    "XDG_STATE_HOME",
    TARGET_BASE_URL_ENV,
  ]);
  if (target.browserProxy?.environmentKey) allowed.add(target.browserProxy.environmentKey);
  const entries = [];
  for (const key of [...allowed].sort((left, right) => left.localeCompare(right))) {
    const value = canonicalEnvironmentValue(environment, key);
    if (typeof value === "string" && value) entries.push([key, value]);
  }
  return Object.freeze(Object.fromEntries(entries));
}

function canonicalEnvironmentValue(environment, canonicalKey) {
  const matches = Object.keys(environment)
    .filter((key) => key.toUpperCase() === canonicalKey)
    .flatMap((key) => typeof environment[key] === "string" ? [environment[key]] : []);
  if (matches.length === 0) return undefined;
  if (matches.some((value) => value !== matches[0])) {
    throw new TypeError("case-insensitive environment keys must have one unambiguous value");
  }
  return matches[0];
}

function providerAuthenticationEnvironment(env) {
  const value = env.OPENCODE_AUTH_CONTENT;
  if (value === undefined || value === null || value === "") return {};
  if (
    typeof value !== "string"
    || Buffer.byteLength(value, "utf8") > 256 * 1024
    || /[\u0000]/.test(value)
  ) throw blocker("GENERATION_OPENCODE_AUTH_CONTENT_INVALID");
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw blocker("GENERATION_OPENCODE_AUTH_CONTENT_INVALID");
  }
  if (!isPlainObject(parsed) || Object.keys(parsed).length === 0) {
    throw blocker("GENERATION_OPENCODE_AUTH_CONTENT_INVALID");
  }
  return { OPENCODE_AUTH_CONTENT: value };
}

function providerAuthenticationSensitiveValues(value) {
  if (typeof value !== "string" || !value) return [];
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    return [];
  }
  const values = new Set();
  const visit = (current, key = "", secretContext = false) => {
    const nextSecretContext = secretContext || /(?:auth|credential|key|password|secret|token)/iu.test(key);
    if (typeof current === "string") {
      if (
        nextSecretContext
        && current.length >= 8
        && Buffer.byteLength(current, "utf8") <= 64 * 1024
        && !isPlaceholder(current)
      ) values.add(current);
      return;
    }
    if (Array.isArray(current)) {
      current.forEach((entry) => visit(entry, key, nextSecretContext));
      return;
    }
    if (!isPlainObject(current)) return;
    for (const [childKey, childValue] of Object.entries(current)) {
      visit(childValue, childKey, nextSecretContext);
    }
  };
  visit(parsed);
  return [...values];
}

function createCapabilityProbeChallenge() {
  const nonce = `${CAPABILITY_PROBE_NONCE_PREFIX}-${randomBytes(24).toString("hex")}`;
  const prompt = [
    "This is a governed OpenCode command/subtask capability check.",
    "Return the fresh nonce below somewhere in your response; prose or markdown is allowed.",
    "Do not omit, shorten, translate, or alter the nonce.",
    `FRESH_CAPABILITY_NONCE:${nonce}`,
  ].join("\n");
  if (Buffer.byteLength(prompt, "utf8") > PREFLIGHT_STDIN_LIMIT) {
    throw blocker("GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED");
  }
  return Object.freeze({ nonce, prompt });
}

async function runCapabilityProbe({
  model,
  runProcess,
  sessions,
  stage,
  tooling,
  variant = null,
  verifiedCapabilities = null,
}) {
  const challenges = [createCapabilityProbeChallenge(), createCapabilityProbeChallenge()];
  if (challenges[0].nonce === challenges[1].nonce) {
    throw blocker("GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED");
  }
  sessions.runStarted = true;
  const roleRefs = [];
  for (let index = 0; index < challenges.length; index += 1) {
    const challenge = challenges[index];
    let result;
    try {
      result = await doctorCommand({
        blockerCode: "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED",
        runProcess,
        options: processOptions({
          command: tooling.cli.commandPath,
          args: [
            "--pure",
            "run",
            "--agent",
            ORCHESTRATOR,
            "--format",
            "json",
            "--model",
            model,
            ...(variant ? ["--variant", variant] : []),
            "--command",
            CAPABILITY_PROBE_COMMAND,
            ...(index === 0
              ? ["--title", sessions.title]
              : ["--session", sessions.parent]),
            "--dir",
            stage.directory,
          ],
          stage,
          stdin: challenge.prompt,
          maxStdinBytes: PREFLIGHT_STDIN_LIMIT,
          maxStdoutBytes: 1024 * 1024,
          timeoutMs: 120_000,
        }),
      });
    } catch (error) {
      collectSessionIdsBestEffort(error?.eventStdout, sessions);
      throw error;
    }
    try {
      roleRefs.push(verifyCapabilityProbeEvents({
        environment: stage.environment,
        model,
        prompt: challenge.prompt,
        sessions,
        stdout: result.stdout,
      }));
    } catch (error) {
      collectSessionIdsBestEffort(result.stdout, sessions);
      throw error;
    }
  }
  verifiedCapabilities?.add("events.generation-jsonl");
  verifiedCapabilities?.add("generation.command-subtask-v1");
  const exportSession = async (sessionId) => {
    let exportResult;
    try {
      exportResult = await doctorCommand({
        blockerCode: "GENERATION_OPENCODE_EXPORT_FAILED",
        runProcess,
        options: processOptions({
          command: tooling.cli.commandPath,
          args: ["--pure", "export", sessionId],
          stage,
          maxStdoutBytes: 8 * 1024 * 1024,
          timeoutMs: 60_000,
        }),
      });
    } catch (error) {
      throw capabilityUnsupported([
        error?.argumentContractFailure
          ? "cli.required-command-arguments"
          : "cli.export-session-json",
      ]);
    }
    const exported = decodeCapabilityExportJson(exportResult.stdout);
    verifiedCapabilities?.add("cli.export-session-json");
    return exported;
  };
  const parent = verifyCapabilityProbeParentExport({
    exported: await exportSession(sessions.parent),
    model,
    parentSessionId: sessions.parent,
    prompts: challenges.map(({ prompt }) => prompt),
    roleRefs,
  });
  const children = [];
  for (let index = 0; index < roleRefs.length; index += 1) {
    children.push(verifyCapabilityProbeChildExport({
      exported: await exportSession(roleRefs[index].sessionId),
      model,
      nonce: challenges[index].nonce,
      parentSessionId: sessions.parent,
      sessionId: roleRefs[index].sessionId,
    }));
  }
  if (new Set(children.map(({ model: childModel }) => childModel)).size !== 1) {
    throw blocker("GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED");
  }
  verifiedCapabilities?.add("transcript.export-envelope");
  const child = Object.freeze({
    count: children.length,
    envelopeDigest: digest(children.map(({ envelopeDigest }) => envelopeDigest)),
    model: children[0].model,
    provider: children[0].provider,
    status: "passed",
  });
  return Object.freeze({
    evidence: Object.freeze({
      child,
      events: Object.freeze({
        count: roleRefs.length,
        digest: digest(roleRefs.map(({ evidence }) => evidence)),
        status: "passed",
      }),
      nonceDigests: Object.freeze(challenges.map(({ nonce }) => rawDigest(nonce))),
      parent,
      status: "passed",
    }),
    provider: child.provider,
    model: child.model,
  });
}

function verifyCapabilityProbeEvents({
  environment,
  model,
  prompt,
  sessions,
  stdout,
}) {
  let events;
  try {
    events = jsonEventLines(stdout, "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED");
  } catch {
    throw capabilityUnsupported(["events.generation-jsonl"]);
  }
  let taskPart = null;
  for (const event of events) {
    const sessionId = String(event.sessionID || "");
    if (!SESSION_ID_PATTERN.test(sessionId)) {
      throw capabilityUnsupported(["events.generation-jsonl"]);
    }
    if (sessions.parent === null) sessions.parent = sessionId;
    if (sessions.parent !== sessionId) {
      throw capabilityUnsupported(["generation.command-subtask-v1"]);
    }
    if (event.type === "error") throw classifyPreflightEventFailure({ environment, event });
    if (event.type === "tool_use") {
      if (taskPart !== null || event.part?.tool !== "task") {
        throw capabilityUnsupported(["generation.command-subtask-v1"]);
      }
      taskPart = event.part;
      continue;
    }
    if (
      event.type === "text"
      && (!isPlainObject(event.part) || event.part.type !== "text" || typeof event.part.text !== "string")
    ) throw capabilityUnsupported(["events.generation-jsonl"]);
    if (
      event.type === "reasoning"
      && (!isPlainObject(event.part) || event.part.type !== "reasoning")
    ) throw capabilityUnsupported(["events.generation-jsonl"]);
  }
  const [providerID, ...modelParts] = model.split("/");
  const input = taskPart?.state?.input;
  const metadata = taskPart?.state?.metadata;
  const childSessionId = metadata?.sessionId;
  if (
    !isPlainObject(taskPart)
    || taskPart.type !== "tool"
    || taskPart.tool !== "task"
    || taskPart.sessionID !== sessions.parent
    || !MESSAGE_ID_PATTERN.test(String(taskPart.messageID || ""))
    || !isPlainObject(taskPart.state)
    || taskPart.state.status !== "completed"
    || !isPlainObject(input)
    || !hasExactKeys(input, ["command", "description", "prompt", "subagent_type"])
    || input.command !== CAPABILITY_PROBE_COMMAND
    || input.description !== CAPABILITY_PROBE_DESCRIPTION
    || input.prompt !== prompt
    || input.subagent_type !== CAPABILITY_PROBE_AGENT
    || !isPlainObject(metadata)
    || metadata.parentSessionId !== sessions.parent
    || !isPlainObject(metadata.model)
    || !SESSION_ID_PATTERN.test(String(childSessionId || ""))
    || childSessionId === sessions.parent
    || sessions.children.includes(childSessionId)
  ) throw capabilityUnsupported(["generation.command-subtask-v1"]);
  if (
    metadata.model.providerID !== providerID
    || metadata.model.modelID !== modelParts.join("/")
  ) throw blocker("GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED");
  sessions.children.push(childSessionId);
  return Object.freeze({
    role: CAPABILITY_PROBE_AGENT,
    sessionId: childSessionId,
    evidence: Object.freeze({
      commandDigest: rawDigest(CAPABILITY_PROBE_COMMAND),
      eventCount: events.length,
      inputDigest: digest(input),
      modelDigest: digest(metadata.model),
      status: "passed",
    }),
  });
}

function verifyCapabilityProbeParentExport({
  exported,
  model,
  parentSessionId,
  prompts,
  roleRefs,
}) {
  const assistantMessages = Array.isArray(exported?.messages)
    ? exported.messages.filter((message) => message?.info?.role === "assistant")
    : [];
  const [providerID, ...modelParts] = model.split("/");
  if (
    !hasRequiredKeys(exported, ["info", "messages"])
    || !isPlainObject(exported.info)
    || exported.info.id !== parentSessionId
    || (exported.info.parentID !== undefined && exported.info.parentID !== null)
    || !Array.isArray(exported.messages)
    || exported.messages.length === 0
    || exported.messages.some((message) => !hasRequiredKeys(message, ["info", "parts"]))
    || assistantMessages.length === 0
    || assistantMessages.some((message) => (
      !isPlainObject(message.info)
      || message.info.sessionID !== parentSessionId
      || !Array.isArray(message.parts)
    ))
  ) throw capabilityUnsupported(["transcript.export-envelope"]);
  if (assistantMessages.some((message) => Object.hasOwn(message.info, "error"))) {
    throw blocker("GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED");
  }
  if (assistantMessages.some((message) => (
    message.info.providerID !== providerID
    || message.info.modelID !== modelParts.join("/")
  ))) throw blocker("GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED");
  const taskParts = [];
  for (const message of assistantMessages) {
    const toolParts = message.parts.filter((part) => part?.type === "tool");
    if (message.info.agent === ORCHESTRATOR) {
      if (toolParts.length !== 0) throw capabilityUnsupported(["generation.command-subtask-v1"]);
      continue;
    }
    if (
      message.info.agent !== CAPABILITY_PROBE_AGENT
      || toolParts.length !== 1
    ) throw capabilityUnsupported(["generation.command-subtask-v1"]);
    taskParts.push(toolParts[0]);
  }
  if (
    !Array.isArray(prompts)
    || !Array.isArray(roleRefs)
    || prompts.length !== 2
    || roleRefs.length !== prompts.length
    || taskParts.length !== prompts.length
    || new Set(roleRefs.map(({ sessionId }) => sessionId)).size !== roleRefs.length
  ) throw capabilityUnsupported(["generation.command-subtask-v1"]);
  const taskEvidence = [];
  for (let index = 0; index < taskParts.length; index += 1) {
    const taskPart = taskParts[index];
    const input = taskPart?.state?.input;
    const metadata = taskPart?.state?.metadata;
    if (
      !isPlainObject(taskPart)
      || taskPart.sessionID !== parentSessionId
      || taskPart.tool !== "task"
      || !isPlainObject(taskPart.state)
      || taskPart.state.status !== "completed"
      || !isPlainObject(input)
      || !hasExactKeys(input, ["command", "description", "prompt", "subagent_type"])
      || input.command !== CAPABILITY_PROBE_COMMAND
      || input.description !== CAPABILITY_PROBE_DESCRIPTION
      || input.prompt !== prompts[index]
      || input.subagent_type !== CAPABILITY_PROBE_AGENT
      || !isPlainObject(metadata)
      || metadata.parentSessionId !== parentSessionId
      || metadata.sessionId !== roleRefs[index].sessionId
      || !isPlainObject(metadata.model)
    ) throw capabilityUnsupported(["generation.command-subtask-v1"]);
    if (
      metadata.model.providerID !== providerID
      || metadata.model.modelID !== modelParts.join("/")
    ) throw blocker("GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED");
    taskEvidence.push({
      inputDigest: digest(input),
      sessionId: roleRefs[index].sessionId,
    });
  }
  const actualModel = `${assistantMessages[0].info.providerID}/${assistantMessages[0].info.modelID}`;
  return Object.freeze({
    envelopeDigest: digest({
      model: actualModel,
      parentSessionId,
      role: CAPABILITY_PROBE_AGENT,
      tasks: taskEvidence,
    }),
    taskCount: taskEvidence.length,
    status: "passed",
  });
}

function verifyCapabilityProbeChildExport({
  exported,
  model,
  nonce,
  parentSessionId,
  sessionId,
}) {
  const assistantMessages = Array.isArray(exported?.messages)
    ? exported.messages.filter((message) => message?.info?.role === "assistant")
    : [];
  const [providerID, ...modelParts] = model.split("/");
  if (
    !hasRequiredKeys(exported, ["info", "messages"])
    || !isPlainObject(exported.info)
    || exported.info.id !== sessionId
    || exported.info.parentID !== parentSessionId
    || !Array.isArray(exported.messages)
    || exported.messages.length === 0
    || exported.messages.some((message) => !hasRequiredKeys(message, ["info", "parts"]))
    || assistantMessages.length === 0
  ) throw capabilityUnsupported(["transcript.export-envelope"]);
  if (assistantMessages.some((message) => (
    isPlainObject(message.info) && Object.hasOwn(message.info, "error")
  ))) throw blocker("GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED");
  const outputText = [];
  for (const message of assistantMessages) {
    if (
      !isPlainObject(message.info)
      || message.info.sessionID !== sessionId
      || message.info.agent !== CAPABILITY_PROBE_AGENT
      || !Array.isArray(message.parts)
      || message.parts.some((part) => part?.type === "tool")
    ) throw capabilityUnsupported(["generation.command-subtask-v1"]);
    for (const part of message.parts) {
      if (part?.type === "text" && typeof part.text === "string") outputText.push(part.text);
    }
  }
  const actualModels = new Set(assistantMessages.map((message) => (
    `${String(message.info.providerID || "")}/${String(message.info.modelID || "")}`
  )));
  const [actualModel] = actualModels;
  if (
    actualModels.size !== 1
    || !isSafeOpenCodeModelSelection(actualModel)
    || actualModel !== `${providerID}/${modelParts.join("/")}`
  ) throw blocker("GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED");
  if (!outputText.join("\n").includes(nonce)) {
    throw blocker("GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED");
  }
  return Object.freeze({
    envelopeDigest: digest(assistantMessages.map((message) => ({
      agent: message.info.agent,
      modelID: message.info.modelID,
      partTypes: message.parts.map((part) => String(part?.type || "")),
      providerID: message.info.providerID,
    }))),
    model: actualModel,
    nonceDigest: rawDigest(nonce),
    provider: actualModel.split("/")[0],
    status: "passed",
  });
}

async function runSimpleDoctorWithRetry(options) {
  try {
    return await runSimpleDoctor(options);
  } catch (error) {
    if (
      error?.blockerCode !== "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED"
      || !Array.isArray(error.missingCapabilities)
      || error.missingCapabilities.length !== 1
      || error.missingCapabilities[0] !== "generation.command-subtask-v1"
    ) throw error;
    return runSimpleDoctor(options);
  }
}

async function runSimpleDoctor({
  assets,
  env,
  inheritOpenCodeUserEnvironment,
  profile,
  runProcess,
  simpleModel,
  simpleVariant,
  stagingRoot,
  supported,
  target,
  tooling,
}) {
  const verifiedCapabilities = new Set();
  const stage = await createStage({
    assets,
    env,
    inheritOpenCodeUserEnvironment,
    model: simpleModel,
    stagingRoot,
    target,
    tooling,
    prefix: "doctor-",
  });
  const stageRunProcess = createStageProcessRunner({ runProcess, stage, tooling });
  const sessions = {
    parent: null,
    children: [],
    observedChildren: [],
    observedRoots: [],
    runStarted: false,
    title: createSessionTitle(),
  };
  let primaryError = null;
  let value = null;
  let capabilityEvidence = null;
  try {
    let configResult;
    try {
      configResult = await doctorCommand({
        blockerCode: "GENERATION_OPENCODE_EFFECTIVE_CONFIG_INVALID",
        runProcess: stageRunProcess,
        options: processOptions({
          command: tooling.cli.commandPath,
          args: ["--pure", "debug", "config"],
          stage,
          maxStdoutBytes: 4 * 1024 * 1024,
        }),
      });
    } catch (error) {
      throw capabilityUnsupported([
        error?.argumentContractFailure
          ? "cli.required-command-arguments"
          : "cli.debug-config-json",
      ]);
    }
    const configEvidence = verifyEffectiveConfig({
      assets,
      environment: stage.environment,
      stdout: configResult.stdout,
    });
    verifiedCapabilities.add("cli.direct-spawn");
    verifiedCapabilities.add("cli.debug-config-json");
    verifiedCapabilities.add("config.pure-isolation");
    verifiedCapabilities.add("config.permission-agent-options");

    const selectedModel = await runCapabilityProbe({
      model: simpleModel,
      runProcess: stageRunProcess,
      sessions,
      stage,
      tooling,
      variant: simpleVariant,
      verifiedCapabilities,
    });
    verifiedCapabilities.add("events.generation-jsonl");
    verifiedCapabilities.add("generation.command-subtask-v1");
    if (selectedModel.model !== simpleModel) {
      throw blocker("GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED");
    }
    verifiedCapabilities.add("cli.export-session-json");
    verifiedCapabilities.add("transcript.export-envelope");
    verifiedCapabilities.add("cli.required-command-arguments");
    capabilityEvidence = {
      config: configEvidence,
      invocation: "explicit-operator-model",
      preflight: selectedModel.evidence,
      selectedModelDigest: rawDigest(selectedModel.model),
      transcriptEnvelopeDigest: digest({
        child: selectedModel.evidence.child.envelopeDigest,
        parent: selectedModel.evidence.parent.envelopeDigest,
      }),
    };
    value = {
      provider: selectedModel.provider,
      model: selectedModel.model,
      variant: simpleVariant || null,
      nodeVersion: process.versions.node,
      playwrightVersion: supported.playwrightVersion,
      verifiedCapabilities: OPENCODE_REQUIRED_CAPABILITIES.filter((id) => (
        verifiedCapabilities.has(id)
      )),
      capabilityEvidenceDigest: digest(capabilityEvidence),
      evidenceDigest: digest({
        ...capabilityEvidence,
        profileDigest: profile.generationProfile.digest,
      }),
    };
  } catch (caughtError) {
    const error = caughtError?.argumentContractFailure
      ? capabilityUnsupported(["cli.required-command-arguments"])
      : caughtError;
    collectSessionIdsBestEffort(caughtError?.eventStdout, sessions);
    if (error?.blockerCode === "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED") {
      error.verifiedCapabilities = OPENCODE_REQUIRED_CAPABILITIES.filter((id) => (
        verifiedCapabilities.has(id) && !error.missingCapabilities.includes(id)
      ));
    }
    primaryError = error;
  } finally {
    const cleanupError = await cleanupRun({
      command: tooling.cli.commandPath,
      environment: stage.environment,
      expectedCommandIdentity: tooling.cli,
      runProcess: stageRunProcess,
      sessions,
      stage,
    });
    if (cleanupError) {
      const identityError = cleanupError.code === "GENERATION_TOOL_IDENTITY_CHANGED"
        ? cleanupError
        : primaryError?.code === "GENERATION_TOOL_IDENTITY_CHANGED"
          ? primaryError
          : null;
      if (identityError) primaryError = identityError;
      else if (primaryError?.blockerCode === "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED") {
        primaryError = capabilityUnsupported([
          ...primaryError.missingCapabilities,
          "cli.session-delete",
        ], {
          verifiedCapabilities: [...verifiedCapabilities],
        });
      } else {
        primaryError = retainSecondaryFailure(primaryError, cleanupError);
      }
    }
    else if (value) {
      verifiedCapabilities.add("cli.session-list-json");
      verifiedCapabilities.add("cli.session-delete");
      value.verifiedCapabilities = OPENCODE_REQUIRED_CAPABILITIES.filter((id) => (
        verifiedCapabilities.has(id)
      ));
      const completedEvidence = {
        ...capabilityEvidence,
        cleanup: {
          sessionDelete: "passed",
          sessionList: "passed",
        },
      };
      value.capabilityEvidenceDigest = digest(completedEvidence);
      value.evidenceDigest = digest({
        ...completedEvidence,
        profileDigest: profile.generationProfile.digest,
      });
    }
  }
  if (primaryError) throw primaryError;
  const missingCapabilities = OPENCODE_REQUIRED_CAPABILITIES.filter((id) => (
    !verifiedCapabilities.has(id)
  ));
  if (missingCapabilities.length > 0) {
    throw capabilityUnsupported(missingCapabilities, {
      verifiedCapabilities: [...verifiedCapabilities],
    });
  }
  return value;
}

async function runDoctor({
  assets,
  env,
  manifest,
  playwrightVersion,
  profile,
  runProcess,
  stagingRoot,
  supported,
  target,
  tooling,
}) {
  const verifiedCapabilities = new Set();
  const capabilityEvidence = {};
  const stage = await createStage({
    assets,
    env,
    model: profile.model,
    stagingRoot,
    target,
    tooling,
    prefix: "doctor-",
  });
  const stageRunProcess = createStageProcessRunner({ runProcess, stage, tooling });
  const sessions = {
    parent: null,
    children: [],
    observedChildren: [],
    observedRoots: [],
    runStarted: false,
    title: createSessionTitle(),
  };
  let primaryError = null;
  let value = null;
  let configEvidence = null;
  let preflightEvidence = null;
  try {
    const nodeVersionResult = await doctorCommand({
      blockerCode: "GENERATION_NODE_VERSION_UNAVAILABLE",
      runProcess: stageRunProcess,
      options: processOptions({
        command: tooling.node.commandPath,
        args: ["--version"],
        stage,
      }),
    });
    const nodeVersion = parseNodeVersion(nodeVersionResult.stdout);
    if (nodeVersion !== supported.nodeVersion) throw blocker("GENERATION_NODE_VERSION_UNSUPPORTED");
    const playwrightVersionResult = await doctorCommand({
      blockerCode: "GENERATION_PLAYWRIGHT_VERSION_UNAVAILABLE",
      runProcess: stageRunProcess,
      options: processOptions({
        command: tooling.node.commandPath,
        args: [tooling.playwright.commandPath, "--version"],
        stage,
      }),
    });
    const actualPlaywrightVersion = parsePlaywrightVersion(playwrightVersionResult.stdout);
    if (
      actualPlaywrightVersion !== supported.playwrightVersion
      || actualPlaywrightVersion !== playwrightVersion
    ) throw blocker("GENERATION_PLAYWRIGHT_VERSION_UNSUPPORTED");

    let configResult;
    try {
      configResult = await doctorCommand({
        blockerCode: "GENERATION_OPENCODE_EFFECTIVE_CONFIG_INVALID",
        runProcess: stageRunProcess,
        options: processOptions({
          command: tooling.cli.commandPath,
          args: ["--pure", "debug", "config"],
          stage,
          maxStdoutBytes: 4 * 1024 * 1024,
        }),
      });
    } catch (error) {
      throw capabilityUnsupported([
        error?.argumentContractFailure
          ? "cli.required-command-arguments"
          : "cli.debug-config-json",
      ]);
    }
    configEvidence = verifyEffectiveConfig({
      assets,
      environment: stage.environment,
      model: profile.model,
      stdout: configResult.stdout,
    });
    verifiedCapabilities.add("cli.direct-spawn");
    capabilityEvidence.cliSpawn = {
      commandIdentityDigest: tooling.cli.identityDigest,
      status: "passed",
    };
    verifiedCapabilities.add("cli.debug-config-json");
    verifiedCapabilities.add("config.pure-isolation");
    verifiedCapabilities.add("config.permission-agent-options");

    let sessionListResult;
    try {
      sessionListResult = await doctorCommand({
        blockerCode: "GENERATION_OPENCODE_SESSION_LIST_INVALID",
        runProcess: stageRunProcess,
        options: processOptions({
          command: tooling.cli.commandPath,
          args: ["--pure", "session", "list", "--format", "json"],
          stage,
          maxStdoutBytes: 4 * 1024 * 1024,
        }),
      });
      const sessionsBeforeProbe = parseRootSessionList(sessionListResult.stdout);
      capabilityEvidence.sessionList = {
        inventoryDigest: digest(sessionsBeforeProbe),
        status: "passed",
      };
    } catch (error) {
      throw capabilityUnsupported([
        error?.argumentContractFailure
          ? "cli.required-command-arguments"
          : "cli.session-list-json",
      ]);
    }
    verifiedCapabilities.add("cli.session-list-json");
    const modelsResult = await doctorCommand({
      blockerCode: "GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED",
      runProcess: stageRunProcess,
      options: processOptions({
        command: tooling.cli.commandPath,
        args: ["--pure", "models", profile.provider],
        stage,
        maxStdoutBytes: 1024 * 1024,
      }),
    });
    const modelEvidence = verifyModelDiscovery({
      provider: profile.provider,
      model: profile.model,
      stdout: modelsResult.stdout,
    });
    const mcpResult = await doctorCommand({
      blockerCode: "GENERATION_OPENCODE_MCP_NOT_READY",
      runProcess: stageRunProcess,
      options: processOptions({
        command: tooling.cli.commandPath,
        args: ["--pure", "mcp", "list"],
        stage,
        maxStdoutBytes: 1024 * 1024,
        timeoutMs: 60_000,
      }),
    });
    const mcpEvidence = verifyMcpList(mcpResult.stdout);

    const capabilityProbe = await runCapabilityProbe({
      model: profile.model,
      runProcess: stageRunProcess,
      sessions,
      stage,
      tooling,
      verifiedCapabilities,
    });
    preflightEvidence = capabilityProbe.evidence;
    verifiedCapabilities.add("events.generation-jsonl");
    verifiedCapabilities.add("generation.command-subtask-v1");
    verifiedCapabilities.add("cli.export-session-json");
    capabilityEvidence.export = {
      childEnvelopeDigest: capabilityProbe.evidence.child.envelopeDigest,
      parentEnvelopeDigest: capabilityProbe.evidence.parent.envelopeDigest,
      status: "passed",
    };
    verifiedCapabilities.add("transcript.export-envelope");
    capabilityEvidence.commandArguments = {
      invocationShapeDigest: digest([
        "--pure debug config",
        "--pure models <provider>",
        "--pure mcp list",
        "--pure run --agent <primary> --format json --model <model> --command <probe> --title <opaque> --dir <stage>",
        "--pure run --agent <primary> --format json --model <model> --command <probe> --session <root> --dir <stage>",
        "--pure session list --format json",
        "--pure export <session-id>",
      ]),
      status: "passed",
    };
    verifiedCapabilities.add("cli.required-command-arguments");

    value = {
      nodeVersion,
      playwrightVersion: actualPlaywrightVersion,
      verifiedCapabilities: OPENCODE_REQUIRED_CAPABILITIES.filter((id) => verifiedCapabilities.has(id)),
      capabilityEvidenceDigest: digest({
        ...capabilityEvidence,
        config: configEvidence,
        preflight: preflightEvidence,
      }),
      evidenceDigest: digest({
        capability: {
          ...capabilityEvidence,
          config: configEvidence,
          preflight: preflightEvidence,
        },
        config: configEvidence,
        manifest: digest(manifest),
        mcp: mcpEvidence,
        model: modelEvidence,
        preflight: preflightEvidence,
      }),
    };
  } catch (caughtError) {
    const error = caughtError?.argumentContractFailure
      ? capabilityUnsupported(["cli.required-command-arguments"])
      : caughtError;
    if (error?.blockerCode === "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED") {
      error.verifiedCapabilities = OPENCODE_REQUIRED_CAPABILITIES.filter((id) => (
        verifiedCapabilities.has(id) && !error.missingCapabilities.includes(id)
      ));
    }
    primaryError = error;
  } finally {
    const cleanupError = await cleanupRun({
      command: tooling.cli.commandPath,
      environment: stage.environment,
      expectedCommandIdentity: tooling.cli,
      runProcess: stageRunProcess,
      sessions,
      stage,
    });
    if (cleanupError) {
      const identityError = cleanupError.code === "GENERATION_TOOL_IDENTITY_CHANGED"
        ? cleanupError
        : primaryError?.code === "GENERATION_TOOL_IDENTITY_CHANGED"
          ? primaryError
          : null;
      primaryError = identityError || capabilityUnsupported([
        ...(primaryError?.blockerCode === "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED"
          ? primaryError.missingCapabilities
          : []),
        "cli.session-delete",
      ], {
          verifiedCapabilities: [...verifiedCapabilities],
      });
    }
    else if (value) {
      verifiedCapabilities.add("cli.session-delete");
      value.verifiedCapabilities = OPENCODE_REQUIRED_CAPABILITIES.filter((id) => verifiedCapabilities.has(id));
      value.capabilityEvidenceDigest = digest({
        ...capabilityEvidence,
        cleanup: { sessionDelete: "passed" },
        config: configEvidence,
        preflight: preflightEvidence,
      });
    }
  }
  if (primaryError) {
    if (
      primaryError?.blockerCode
      || primaryError?.code === "GENERATION_TOOL_IDENTITY_CHANGED"
    ) throw primaryError;
    throw blocker("GENERATION_OPENCODE_DOCTOR_FAILED");
  }
  return value;
}

function processOptions({
  command,
  args,
  stage,
  stdin,
  maxStdinBytes,
  timeoutMs = 30_000,
  maxStdoutBytes = 64 * 1024,
}) {
  return {
    command,
    args,
    cwd: stage.directory,
    env: stage.environment,
    ...(stdin === undefined ? {} : { stdin, maxStdinBytes }),
    timeoutMs,
    maxStdoutBytes,
    maxStderrBytes: 64 * 1024,
  };
}

async function doctorCommand({ runProcess, options, blockerCode }) {
  let result;
  try {
    result = await runProcess(options);
  } catch (cause) {
    const error = blocker(classifyDoctorCommandFailureCode({
      blockerCode,
      environment: options?.env,
      failure: cause,
      stdout: cause?.stdout,
      stderr: cause?.stderr,
    }));
    error.eventStdout = sessionEventEvidence(cause?.stdout);
    error.argumentContractFailure = isCliArgumentContractFailure(cause?.stderr);
    throw error;
  }
  if (result?.exitCode !== 0) {
    const error = blocker(classifyDoctorCommandFailureCode({
      blockerCode,
      environment: options?.env,
      failure: result,
      stdout: result?.stdout,
      stderr: result?.stderr,
    }));
    error.eventStdout = sessionEventEvidence(result?.stdout);
    error.argumentContractFailure = isCliArgumentContractFailure(result?.stderr);
    throw error;
  }
  return result;
}

function classifyDoctorCommandFailureCode({ blockerCode, environment, failure, stdout, stderr }) {
  const eventEvidence = preflightStdoutFailureEvidence(stdout);
  return classifyDoctorFailureCode({
    blockerCode,
    environment,
    failure: eventEvidence
      ? {
          code: failure?.code,
          cause: failure?.cause,
          eventCode: eventEvidence.code,
          eventName: eventEvidence.name,
          eventStatus: eventEvidence.status,
          eventStatusCode: eventEvidence.statusCode,
          name: failure?.name,
          status: failure?.status,
          statusCode: failure?.statusCode,
        }
      : failure,
    stderr: [stderr, eventEvidence?.message]
      .filter((value) => typeof value === "string" && value.length > 0)
      .join(" "),
  });
}

function classifyDoctorFailureCode({ blockerCode, environment, failure, stderr }) {
  if (blockerCode !== "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED") return blockerCode;
  const failureCodes = [failure?.code, failure?.cause?.code, failure?.eventCode];
  const evidence = stripAnsi([
    stderr,
    failure?.name,
    failure?.eventName,
    ...failureCodes,
    failure?.status,
    failure?.statusCode,
    failure?.eventStatus,
    failure?.eventStatusCode,
  ].filter((value) => typeof value === "string" || Number.isFinite(value)).join(" "))
    .slice(0, 64 * 1024)
    .replace(/\s+/g, " ")
    .trim();
  if (failureCodes.some((code) => [
    "PROCESS_TIMEOUT",
    "ETIMEDOUT",
    "ESOCKETTIMEDOUT",
    "UND_ERR_CONNECT_TIMEOUT",
    "UND_ERR_HEADERS_TIMEOUT",
    "UND_ERR_BODY_TIMEOUT",
  ].includes(code))) {
    return "GENERATION_OPENCODE_NETWORK_TIMEOUT";
  }
  if (/model\s+is\s+not\s+available\s+in\s+(?:your|this|the)\s+region/i.test(evidence)) {
    return "GENERATION_OPENCODE_REGION_UNAVAILABLE";
  }
  const proxyConfigured = Object.entries(environment || {}).some(([key, value]) => (
    PROXY_ENVIRONMENT_KEYS.has(key.toUpperCase())
    && key.toUpperCase() !== "NO_PROXY"
    && typeof value === "string"
    && value.length > 0
  ));
  if (
    proxyConfigured
    && (
      failureCodes.some((code) => [
        "EAI_AGAIN", "ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH", "ENOTFOUND",
        "ERR_PROXY_CONNECTION_FAILED",
      ].includes(code))
      || /\b(?:EAI_AGAIN|ECONNREFUSED|ECONNRESET|EHOSTUNREACH|ENETUNREACH|ENOTFOUND|ERR_PROXY_CONNECTION_FAILED)\b|connection\s+refused|(?:name|host)\s+(?:resolution|lookup)\s+failed/i
        .test(evidence)
    )
  ) return "GENERATION_OPENCODE_PROXY_FAILED";
  if (
    /\b407\b|proxy\s+authentication\s+required|tunnell?ing\s+socket|(?:proxy|socks).{0,80}(?:connection|connect|failed|failure|refused|unreachable)/i
      .test(evidence)
  ) return "GENERATION_OPENCODE_PROXY_FAILED";
  if (
    /(?:connect(?:ion)?|network|request|gateway|upstream).{0,80}(?:timed?\s*out|time-?out)|\bdeadline\s+exceeded\b|\bE(?:SOCKET)?TIMEDOUT\b/i
      .test(evidence)
  ) return "GENERATION_OPENCODE_NETWORK_TIMEOUT";
  if (
    /\b401\b|\bunauthori[sz]ed\b|authentication\s+(?:failed|required)|provider\s*auth(?:entication)?\s*error|invalid\s+(?:api\s+)?(?:key|token|credential)|opencode\s+auth\s+login/i
      .test(evidence)
  ) return "GENERATION_OPENCODE_AUTH_FAILED";
  if (
    /(?:unknown|invalid|unsupported)\s+model|model.{0,120}(?:not\s+found|does\s+not\s+exist|not\s+available|unavailable)/i
      .test(evidence)
  ) return "GENERATION_OPENCODE_MODEL_UNAVAILABLE";
  return blockerCode;
}

function isCliArgumentContractFailure(stderr) {
  const value = stripAnsi(stderr).replace(/\s+/g, " ").trim();
  return /(?:unknown|unrecognized|unsupported|invalid)\s+(?:option|argument|command)|unexpected\s+argument|not\s+a\s+valid\s+(?:option|command)/i.test(value);
}

function sessionEventEvidence(stdout) {
  const events = [];
  for (const line of String(stdout || "").split(/\r?\n/)) {
    let source;
    try {
      source = JSON.parse(line);
    } catch {
      continue;
    }
    const parent = SESSION_ID_PATTERN.test(String(source?.sessionID || ""))
      ? String(source.sessionID)
      : null;
    const child = SESSION_ID_PATTERN.test(String(source?.part?.state?.metadata?.sessionId || ""))
      ? String(source.part.state.metadata.sessionId)
      : null;
    const childParent = SESSION_ID_PATTERN.test(String(
      source?.part?.state?.metadata?.parentSessionId || "",
    ))
      ? String(source.part.state.metadata.parentSessionId)
      : null;
    if (!parent && !child) continue;
    events.push({
      ...(parent ? { sessionID: parent } : {}),
      ...(child ? {
        part: {
          state: {
            metadata: {
              ...(childParent ? { parentSessionId: childParent } : {}),
              sessionId: child,
            },
          },
        },
      } : {}),
    });
  }
  return events.length > 0 ? `${events.map(canonicalJson).join("\n")}\n` : "";
}

function preflightStdoutFailureEvidence(stdout) {
  for (const line of String(stdout || "").split(/\r?\n/)) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event?.type === "error") return preflightEventFailureEvidence(event);
  }
  return null;
}

function verifyEffectiveConfig({ assets, environment, model: _model, stdout }) {
  let value;
  try {
    value = JSON.parse(String(stdout || "").trim());
  } catch {
    throw capabilityUnsupported(["cli.debug-config-json"]);
  }
  const expected = normalizeOpenCodePermissionConfig(JSON.parse(assets.configContent));
  if (!isPlainObject(value)) throw capabilityUnsupported(["cli.debug-config-json"]);
  const actualAgentKeys = Object.keys(value?.agent || {}).sort();
  const expectedAgentKeys = Object.keys(expected.agent).sort();
  const actualMcpKeys = Object.keys(value?.mcp || {}).sort();
  if (
    (value.instructions !== undefined && canonicalJson(value.instructions) !== "[]")
    || (value.plugin !== undefined && canonicalJson(value.plugin) !== "[]")
    || (value.plugins !== undefined && canonicalJson(value.plugins) !== "[]")
  ) throw capabilityUnsupported(["config.pure-isolation"]);
  if (
    !isPlainObject(value.permission)
    || canonicalJson(value.permission) !== canonicalJson(expected.permission)
    || expectedAgentKeys.some((name) => (
      !isPlainObject(value.agent?.[name]?.permission)
      || !isPlainObject(value.agent?.[name]?.options)
      || canonicalJson(value.agent[name].permission) !== canonicalJson(expected.agent[name].permission)
      || canonicalJson(value.agent[name].options) !== canonicalJson(expected.agent[name].options)
    ))
  ) throw capabilityUnsupported(["config.permission-agent-options"]);
  if (
    value.default_agent !== ORCHESTRATOR
    || value.autoupdate !== false
    || value.share !== "disabled"
    || value.snapshot !== false
    || canonicalJson(value.tools) !== canonicalJson(expected.tools)
    || canonicalJson(value.command) !== canonicalJson(expected.command)
    || Object.values(value.command || {}).some((command) => Object.hasOwn(command, "model"))
    || canonicalJson(actualAgentKeys) !== canonicalJson(expectedAgentKeys)
    || canonicalJson(actualMcpKeys) !== canonicalJson(["playwright-test"])
  ) throw blocker("GENERATION_OPENCODE_EFFECTIVE_CONFIG_INVALID");
  const expectedMcp = {
    ...expected.mcp["playwright-test"],
    command: [
      environment.AIAUTOTEST_NODE_PATH,
      environment.AIAUTOTEST_MCP_LAUNCHER_PATH,
      environment.AIAUTOTEST_NODE_PATH,
      environment.AIAUTOTEST_PLAYWRIGHT_CLI_PATH,
      "run-test-mcp-server",
    ],
  };
  if (canonicalJson(value.mcp["playwright-test"]) !== canonicalJson(expectedMcp)) {
    throw blocker("GENERATION_OPENCODE_EFFECTIVE_CONFIG_INVALID");
  }
  for (const name of expectedAgentKeys) {
    const actual = value.agent[name];
    const desired = expected.agent[name];
    if (
      !isPlainObject(actual)
      || !hasExactKeys(actual, Object.keys(desired))
      || actual.description !== desired.description
      || actual.mode !== desired.mode
      || canonicalJson(actual.tools) !== canonicalJson(desired.tools)
    ) throw blocker("GENERATION_OPENCODE_EFFECTIVE_CONFIG_INVALID");
    if (desired.prompt !== undefined) {
      const promptName = ROLE_CONTRACTS.find(({ role }) => role === name)?.promptName;
      const shippedPrompt = assets.prompts[promptName];
      const allowedPrompts = new Set([
        desired.prompt,
        shippedPrompt,
        shippedPrompt.endsWith("\n") ? shippedPrompt.slice(0, -1) : shippedPrompt,
      ]);
      if (!allowedPrompts.has(actual.prompt)) {
        throw blocker("GENERATION_OPENCODE_EFFECTIVE_CONFIG_INVALID");
      }
    } else if (actual.prompt !== undefined) {
      throw blocker("GENERATION_OPENCODE_EFFECTIVE_CONFIG_INVALID");
    }
  }
  return { digest: digest(securityRelevantConfig(value)) };
}

function normalizeOpenCodePermissionConfig(value) {
  const config = clone(value);
  config.permission = {
    ...openCodeToolPermission(config.tools),
    ...(config.permission || {}),
  };
  config.agent = Object.fromEntries(Object.entries(config.agent).map(([name, agent]) => [
    name,
    {
      ...agent,
      options: { ...(agent.options || {}) },
      permission: {
        ...openCodeToolPermission(agent.tools),
        ...(agent.permission || {}),
      },
    },
  ]));
  return config;
}

function openCodeToolPermission(tools) {
  const permission = {};
  for (const [name, enabled] of Object.entries(tools || {})) {
    permission[["write", "edit", "patch"].includes(name) ? "edit" : name] = enabled
      ? "allow"
      : "deny";
  }
  return permission;
}

function securityRelevantConfig(value) {
  return {
    model: value.model,
    default_agent: value.default_agent,
    autoupdate: value.autoupdate,
    share: value.share,
    snapshot: value.snapshot,
    tools: value.tools,
    command: value.command,
    mcp: value.mcp,
    agent: value.agent,
    instructions: value.instructions || [],
    plugin: value.plugin || value.plugins || [],
    permission: value.permission || {},
  };
}

function verifyModelDiscovery({ provider, model, stdout }) {
  const lines = stripAnsi(stdout).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (
    lines.length === 0
    || lines.some((line) => !line.startsWith(`${provider}/`) || /\s/.test(line))
    || !lines.includes(model)
    || new Set(lines).size !== lines.length
  ) throw blocker("GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED");
  return { modelDigest: rawDigest(model), catalogDigest: digest([...lines].sort()) };
}

function verifyMcpList(stdout) {
  const lines = stripAnsi(stdout).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const statusLines = lines.filter((line) => /\b(?:connected|failed|error|disabled|disconnected)\b/i.test(line));
  if (
    statusLines.length !== 1
    || !/\bplaywright-test\b/.test(statusLines[0])
    || !/\bconnected\b/i.test(statusLines[0])
    || /\b(?:failed|error|disabled|disconnected)\b/i.test(statusLines[0])
  ) throw blocker("GENERATION_OPENCODE_MCP_NOT_READY");
  return { serverDigest: rawDigest("playwright-test"), status: "connected" };
}

function classifyPreflightEventFailure({ environment, event }) {
  const evidence = preflightEventFailureEvidence(event);
  return blocker(classifyDoctorFailureCode({
    blockerCode: "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED",
    environment,
    failure: evidence,
    stderr: evidence.message,
  }));
}

function preflightEventFailureEvidence(event) {
  const eventError = isPlainObject(event?.error) ? event.error : {};
  const eventData = isPlainObject(eventError.data) ? eventError.data : {};
  return Object.freeze({
    code: typeof eventError.code === "string" || Number.isFinite(eventError.code)
      ? eventError.code
      : eventData.code,
    name: eventError.name,
    status: eventError.status ?? eventData.status,
    statusCode: eventError.statusCode ?? eventData.statusCode,
    message: [eventError.message, eventData.message]
      .filter((value) => typeof value === "string")
      .join(" "),
  });
}

function decodeCapabilityExportJson(stdout) {
  try {
    return JSON.parse(String(stdout || "").trim());
  } catch {
    throw capabilityUnsupported(["cli.export-session-json"]);
  }
}

function roleMcpBoundaryEnvironment({
  environment,
  healerPreTest,
  paths,
  planDigest,
  role,
  seedDigest,
}) {
  const scoped = {
    ...environment,
    [MCP_ROLE_ENV]: role,
  };
  if (role === "generator") {
    scoped[MCP_PLAN_PATH_ENV] = normalizeStageLogicalPath(paths.plan);
    scoped[MCP_SEED_PATH_ENV] = normalizeStageLogicalPath(paths.seed);
    scoped[MCP_PROJECT_ENV] = PROJECT_NAME;
    scoped[MCP_PLAN_SHA256_ENV] = requiredSha256(planDigest);
    scoped[MCP_SEED_SHA256_ENV] = requiredSha256(seedDigest);
  }
  if (role === "healer") {
    if (
      !isPlainObject(healerPreTest)
      || typeof healerPreTest.endpoint !== "string"
      || !healerPreTest.endpoint
      || !SHA256_PATTERN.test(String(healerPreTest.token || ""))
    ) throw stageManifestError();
    scoped[HEALER_PRETEST_ENDPOINT_ENV] = healerPreTest.endpoint;
    scoped[HEALER_PRETEST_TOKEN_ENV] = healerPreTest.token;
  }
  return Object.freeze(scoped);
}

function requiredSha256(value) {
  const normalized = String(value || "").toLowerCase();
  if (!SHA256_PATTERN.test(normalized)) throw stageManifestError();
  return normalized;
}

function createMcpSetupBinding({
  launcherDigest,
  planDigest,
  seedDigest,
  seedPath,
  windowsJobRunnerManifestDigest,
}) {
  return Object.freeze({
    schemaVersion: "intranet-opencode-mcp-setup-binding.v1",
    source: "product-mcp-bridge",
    launcherDigest: requiredSha256(launcherDigest),
    planDigest: requiredSha256(planDigest),
    project: PROJECT_NAME,
    seedDigest: requiredSha256(seedDigest),
    seedPath: normalizeStageLogicalPath(seedPath),
    windowsJobRunnerManifestDigest: requiredSha256(windowsJobRunnerManifestDigest),
  });
}

function validMcpSetupBinding(value) {
  if (
    !hasExactKeys(value, [
      "launcherDigest", "planDigest", "project", "schemaVersion", "seedDigest", "seedPath", "source",
      "windowsJobRunnerManifestDigest",
    ])
    || value.schemaVersion !== "intranet-opencode-mcp-setup-binding.v1"
    || value.source !== "product-mcp-bridge"
    || value.project !== PROJECT_NAME
    || ![
      value.launcherDigest,
      value.planDigest,
      value.seedDigest,
      value.windowsJobRunnerManifestDigest,
    ].every((entry) => (
      SHA256_PATTERN.test(String(entry || ""))
    ))
  ) return false;
  try {
    return normalizeStageLogicalPath(value.seedPath) === value.seedPath;
  } catch {
    return false;
  }
}

function validateRoleStaticSpec({
  content,
  healerCompleted = false,
  healerFixmeProvenance = false,
  predicate,
  request,
  role,
  toolClass,
}) {
  try {
    return validateGenerationSpecContent(content, request, {
      healerCompleted,
      healerFixmeProvenance,
    });
  } catch (error) {
    if (error?.code === "GENERATION_SPEC_STATIC_VALIDATION_FAILED") {
      error.details = {
        blockers: normalizeGenerationSpecStaticBlockers(error.details?.blockers),
        errorClass: "static-validation",
        predicate,
        role,
        toolClass,
      };
    }
    throw error;
  }
}

function governedRoleTasks({ request, paths, recoveryContext = null }) {
  const datasetId = String(request.frozenInput.dataset.ref.datasetId);
  const governedInput = canonicalJson({
    task: request.frozenInput.task,
    dataset: request.frozenInput.dataset,
  });
  const recoveryClassification = recoveryContext
    ? canonicalJson({
        errorClass: recoveryContext.errorClass,
        role: recoveryContext.role,
        toolClass: recoveryContext.toolClass,
      })
    : null;
  const recoveryStaticBlockerCodes = recoveryContext?.role === "generator"
    && recoveryContext.errorClass === "static-validation"
    ? normalizeGenerationSpecStaticBlockers(recoveryContext.blockerCodes)
    : [];
  const generatorAssertionPolicy = [
    "Separate live MCP observation from the assertion written into the generated spec. Never intentionally call a tool that is expected to return an error.",
    "For negative expectations, never use a positive visibility verifier to prove that an element or text is absent or hidden.",
    "When, and only when, one specific text must disappear or become hidden, use browser_wait_for with textGone set to that exact text. Do not use textGone to prove every matching element is absent or a collection count is zero.",
    "For general element absence or hidden state, use browser_snapshot only for locator and current-state observation, then write toBeHidden() for hidden-or-detached semantics or toHaveCount(0) for zero matching elements in the generated spec.",
    "For not-equal text, value, or state, use browser_snapshot for observation and write the corresponding Playwright matcher such as not.toHaveText() or not.toHaveValue() in the generated spec, keeping expected data record-derived.",
    "Do not use browser_evaluate as a generation strategy because the Generator journal can turn it into forbidden page.evaluate code.",
    "The product-owned final Playwright run is the pass/fail authority when no non-throwing live verifier exists; an expected MCP ToolPart error is never assertion evidence.",
  ];
  const generatorDatasetPolicy = [
    `Import loadTestRecords from \"../../src/data/testData\", then bind loadTestRecords(\"${datasetId}\") to a local collection such as records before declaring tests.`,
    "Use exactly one supported executable iteration shape: records.forEach((record) => { ... }); or for (const record of records) { ... }. Both official Generator shapes are valid.",
    "Declare exactly one test(...) declaration inside the selected record iteration; the test title must include record.name so each enabled record creates one named test.",
    "Every dataset-derived navigation value, form input, expected value, assertion value, and other sink must read through record.data; never copy a frozen dataset value into the spec.",
    "Concrete values observed in the Generator journal or live MCP are for real-time browser operations only; before writing the spec, replace every dataset-derived observed value with its record.data binding.",
  ];
  const generatorStaticRecoveryActions = recoveryStaticBlockerCodes.flatMap((code) => {
    const action = {
      HARDCODED_DATA_VALUE: "Recovery action for HARDCODED_DATA_VALUE: replace every copied frozen dataset literal with the corresponding record.data property.",
      RECORD_DATA_REFERENCE_MISSING: "Recovery action for RECORD_DATA_REFERENCE_MISSING: read every dataset-derived sink through record.data, including inputs and expected assertion values.",
      RECORD_TEST_SHAPE_INVALID: "Recovery action for RECORD_TEST_SHAPE_INVALID: keep the loader binding before one supported record iteration, put exactly one test(...) declaration inside it, and include record.name in the test title.",
    }[code];
    return action ? [action] : [];
  });
  return [
    {
      phase: "planner",
      command: "intranet-playwright-plan",
      role: "playwright-test-planner",
      description: "Plan one governed Playwright scenario",
      prompt: [
        "Use the exact official Playwright Planner workflow.",
        `Call planner_setup_page once with project \"${PROJECT_NAME}\" and seedFile \"${paths.seed}\".`,
        "Plan exactly one governed scenario from GOVERNED_INPUT_JSON and keep the dataset symbolic.",
        `Use \"${paths.spec}\" as the planned test file.`,
        `Save only to \"${paths.plan}\" with planner_save_plan.`,
        ...(recoveryContext?.role === "planner" ? [
          "This is the single fresh recovery attempt. Do not repeat an operation that is intended to return an error; use non-failing observation before saving the plan.",
          `RECOVERY_FAILURE_CLASSIFICATION_JSON:${recoveryClassification}`,
        ] : []),
        `GOVERNED_INPUT_JSON:${governedInput}`,
      ].join(" "),
    },
    {
      phase: "generator",
      command: "intranet-playwright-generate",
      role: "playwright-test-generator",
      description: "Generate one governed Playwright spec",
      prompt: [
        "Use the exact official Playwright Generator workflow and the saved plan.",
        `Call generator_setup_page exactly once with plan \"product-bound\", project \"${PROJECT_NAME}\", and seedFile \"${paths.seed}\". The product-owned MCP boundary supplies the verified saved plan and replaces that short placeholder at the wire boundary; never copy the complete plan into the tool input. An optional role observation may read \"${paths.plan}\", but that read is not an authority or prerequisite.`,
        `Write only \"${paths.spec}\".`,
        ...generatorDatasetPolicy,
        "Do not hardcode dataset records, credentials, target URLs, or environment values.",
        "Produce an executable deterministic-policy-clean Playwright spec.",
        "Do not use test.fixme, test.skip, test.fail, test.only, describe.only, or any non-executing, focused, expected-failure, or status modifier.",
        "Do not use dynamic code generation or imports, eval, Function, constructor or prototype escape, or process, global, module, or runtime escape.",
        "Never inline a target URL or frozen dataset value; keep target and test data bound to the product-owned runtime and dataset loader.",
        ...generatorAssertionPolicy,
        ...(recoveryContext?.role === "generator" ? [
          "This is the single fresh recovery attempt. Avoid any tool call expected to fail and rebuild the spec only from completed observations.",
          `RECOVERY_FAILURE_CLASSIFICATION_JSON:${recoveryClassification}`,
          ...(recoveryStaticBlockerCodes.length > 0 ? [
            "The prior Generator checkpoint failed deterministic static policy. Produce a new portable policy-clean spec without reusing the rejected source.",
            `RECOVERY_STATIC_BLOCKER_CODES_JSON:${canonicalJson(recoveryStaticBlockerCodes)}`,
            ...generatorStaticRecoveryActions,
          ] : []),
          ...(recoveryContext.toolClass === "browser-assertion"
            && recoveryContext.errorClass === "assertion-not-satisfied" ? [
              "The prior browser assertion was not satisfied. On this recovery attempt, do not call any browser_verify_* tool. For disappearing text, use browser_wait_for with textGone; otherwise use browser_snapshot or a positive replacement state, and put the business assertion in the generated Playwright spec. Do not use browser_evaluate.",
            ] : []),
        ] : []),
        `GOVERNED_INPUT_JSON:${governedInput}`,
      ].join(" "),
    },
    {
      phase: "healer",
      command: "intranet-playwright-heal",
      role: "playwright-test-healer",
      description: "Validate and heal the governed Playwright spec",
      prompt: [
        "Use the exact official Playwright Healer workflow.",
        `Operate only on \"${paths.spec}\".`,
        `Call test_run with locations [\"${paths.spec}\"] and projects [\"${PROJECT_NAME}\"].`,
        "If repair is needed, follow the official run-debug-edit-run lifecycle; the final lifecycle event must be test_run.",
        ...(recoveryContext?.role === "healer" ? [
          "This is the single fresh recovery attempt. Re-run from the clean staged spec and keep only a fully completed debug-edit-run lifecycle.",
          `RECOVERY_FAILURE_CLASSIFICATION_JSON:${recoveryClassification}`,
        ] : []),
      ].join(" "),
    },
  ];
}

function validateGenerationRequestBinding(request, generationProfile) {
  if (
    !isPlainObject(request)
    || !/^GEN-[A-Z0-9][A-Z0-9._-]{7,79}$/.test(String(request.generationRequestId || ""))
    || !SHA256_PATTERN.test(String(request.inputDigest || ""))
    || !isPlainObject(request.frozenInput)
    || request.inputDigest !== digest(request.frozenInput)
    || !/^AUT-\d{6}$/.test(String(request.frozenInput.task?.id || ""))
    || request.frozenInput.profile?.digest !== generationProfile.digest
    || canonicalJson(request.frozenInput.profile?.targetRef) !== canonicalJson(generationProfile.targetRef)
  ) throw runtimeError(409, "GENERATION_REQUEST_BINDING_INVALID", "The frozen generation request binding is invalid.");
}

function createDatasetFixture(request) {
  const dataset = request?.frozenInput?.dataset;
  const datasetId = String(dataset?.ref?.datasetId || "");
  if (
    !/^DATA-[A-Z0-9][A-Z0-9._-]{5,74}$/.test(datasetId)
    || !Array.isArray(dataset?.records)
    || dataset.records.length === 0
    || dataset.records.length > 10_000
    || dataset.records.some((record) => (
      !isPlainObject(record)
      || typeof record.name !== "string"
      || !record.name.trim()
      || record.name.length > 240
      || typeof record.enabled !== "boolean"
      || !isPlainObject(record.data)
    ))
  ) throw runtimeError(409, "GENERATION_DATASET_BINDING_INVALID", "The frozen dataset binding is invalid.");
  const content = `${JSON.stringify({ records: dataset.records }, null, 2)}\n`;
  if (Buffer.byteLength(content, "utf8") > 1024 * 1024) {
    throw runtimeError(409, "GENERATION_DATASET_BINDING_INVALID", "The frozen dataset is too large.");
  }
  return Object.freeze({
    path: `test-data/${datasetId}.json`,
    content,
    sha256: rawDigest(content),
  });
}

function generationRequestBinding(request) {
  return {
    generationRequestId: request.generationRequestId,
    inputDigest: request.inputDigest,
    frozenInput: request.frozenInput,
  };
}

function digestGenerationRequest(request) {
  return digest(generationRequestBinding(request));
}

function initialGenerationValidationRequest(request) {
  if (!isPlainObject(request) || !isPlainObject(request.frozenInput) || !isPlainObject(request.frozenInput.task)) {
    return request;
  }
  const frozenInput = {
    ...request.frozenInput,
    task: { ...request.frozenInput.task, healingRequested: true },
  };
  return { ...request, frozenInput, inputDigest: digest(frozenInput) };
}

function decodeGenerationCommandEvents({ stdout, profile, roleTask, sessions }) {
  const events = jsonEventLines(stdout, "GENERATION_OPENCODE_EVENT_INVALID");
  let taskPart = null;
  for (const event of events) {
    collectValidatedParent(event, sessions);
    if (event.type === "error") {
      throw runtimeError(502, "GENERATION_OPENCODE_SESSION_ERROR", "OpenCode reported a generation session error.");
    }
    if (event.type === "tool_use") {
      if (taskPart !== null || event.part?.tool !== "task") throw taskEventError();
      taskPart = event.part;
      continue;
    }
    if (
      event.type === "text"
      && (!isPlainObject(event.part) || event.part.type !== "text" || typeof event.part.text !== "string")
    ) throw eventError();
    if (
      event.type === "reasoning"
      && (!isPlainObject(event.part) || event.part.type !== "reasoning")
    ) throw eventError();
  }
  const [expectedProviderId, ...expectedModelParts] = profile.model.split("/");
  const input = taskPart?.state?.input;
  const metadata = taskPart?.state?.metadata;
  const childSessionId = metadata?.sessionId;
  if (
    !isPlainObject(taskPart)
    || taskPart.type !== "tool"
    || taskPart.tool !== "task"
    || taskPart.sessionID !== sessions.parent
    || !MESSAGE_ID_PATTERN.test(String(taskPart.messageID || ""))
    || !isPlainObject(taskPart.state)
    || taskPart.state.status !== "completed"
    || !isPlainObject(input)
    || !hasExactKeys(input, ["command", "description", "prompt", "subagent_type"])
    || input.command !== roleTask.command
    || input.description !== roleTask.description
    || input.prompt !== roleTask.prompt
    || input.subagent_type !== roleTask.role
    || !isPlainObject(metadata)
    || metadata.parentSessionId !== sessions.parent
    || !isPlainObject(metadata.model)
    || metadata.model.providerID !== expectedProviderId
    || metadata.model.modelID !== expectedModelParts.join("/")
    || !SESSION_ID_PATTERN.test(String(childSessionId || ""))
    || childSessionId === sessions.parent
    || sessions.verifiedChildren.includes(childSessionId)
  ) throw taskEventError();
  if (!sessions.children.includes(childSessionId)) sessions.children.push(childSessionId);
  sessions.verifiedChildren.push(childSessionId);
  return {
    role: roleTask.role,
    sessionId: childSessionId,
    taskMessageId: taskPart.messageID,
  };
}

function createGovernedRoleBoundaryInspector({ profile, roleTask, sessions }) {
  const decoder = new StringDecoder("utf8");
  let buffered = "";
  let completed = false;
  let invalid = false;
  let parentSessionId = sessions.parent;
  let taskSeen = false;
  let terminalSeen = false;
  let terminalEvidence = null;
  const [expectedProviderId, ...expectedModelParts] = profile.model.split("/");
  const expectedModelId = expectedModelParts.join("/");

  const inspectEvent = (event) => {
    if (terminalSeen) {
      invalid = true;
      return null;
    }
    if (
      !isPlainObject(event)
      || !["step_start", "step_finish", "text", "tool_use", "reasoning", "error"].includes(event.type)
      || !SESSION_ID_PATTERN.test(String(event.sessionID || ""))
    ) {
      invalid = true;
      return null;
    }
    const eventSessionId = String(event.sessionID);
    if (parentSessionId === null) parentSessionId = eventSessionId;
    if (eventSessionId !== parentSessionId) {
      invalid = true;
      return null;
    }
    if (event.type === "error") {
      invalid = true;
      return null;
    }
    if (event.type === "tool_use") {
      const part = event.part;
      const input = part?.state?.input;
      const metadata = part?.state?.metadata;
      const childSessionId = metadata?.sessionId;
      if (
        taskSeen
        || !isPlainObject(part)
        || part.type !== "tool"
        || part.tool !== "task"
        || part.sessionID !== parentSessionId
        || !MESSAGE_ID_PATTERN.test(String(part.messageID || ""))
        || !isPlainObject(part.state)
        || part.state.status !== "completed"
        || !isPlainObject(input)
        || !hasExactKeys(input, ["command", "description", "prompt", "subagent_type"])
        || input.command !== roleTask.command
        || input.description !== roleTask.description
        || input.prompt !== roleTask.prompt
        || input.subagent_type !== roleTask.role
        || !isPlainObject(metadata)
        || metadata.parentSessionId !== parentSessionId
        || !isPlainObject(metadata.model)
        || metadata.model.providerID !== expectedProviderId
        || metadata.model.modelID !== expectedModelId
        || !SESSION_ID_PATTERN.test(String(childSessionId || ""))
        || childSessionId === parentSessionId
        || sessions.verifiedChildren.includes(childSessionId)
      ) {
        invalid = true;
        return null;
      }
      taskSeen = true;
      return null;
    }
    if (event.type === "step_finish") {
      const part = event.part;
      if (
        !taskSeen
        || !isPlainObject(part)
        || part.type !== "step-finish"
        || part.reason !== "stop"
        || part.sessionID !== parentSessionId
        || !MESSAGE_ID_PATTERN.test(String(part.messageID || ""))
      ) {
        invalid = true;
        return null;
      }
      terminalSeen = true;
      terminalEvidence = {
        terminalMessageId: part.messageID,
        terminalPartDigest: digest(part),
      };
    }
    return null;
  };

  return {
    completed: () => completed,
    evidence: () => completed ? { ...terminalEvidence } : null,
    inspectChunk({ stream, chunk }) {
      if (completed || invalid || stream !== "stdout") return null;
      buffered += decoder.write(Buffer.from(chunk));
      if (buffered.length > GENERATION_INSPECTOR_LINE_LIMIT) {
        invalid = true;
        buffered = "";
        return null;
      }
      let lineEnd;
      while (!invalid && (lineEnd = buffered.indexOf("\n")) !== -1) {
        let line = buffered.slice(0, lineEnd);
        buffered = buffered.slice(lineEnd + 1);
        if (line.endsWith("\r")) line = line.slice(0, -1);
        if (!line.trim()) continue;
        let event;
        try {
          event = JSON.parse(line);
        } catch {
          invalid = true;
          return null;
        }
        inspectEvent(event);
      }
      if (!invalid && terminalSeen && !buffered.trim()) {
        completed = true;
        return MANAGED_PROCESS_COMPLETE;
      }
      return null;
    },
  };
}

function taskEventError() {
  return runtimeError(502, "GENERATION_OPENCODE_TASK_EVENT_INVALID", "OpenCode emitted an invalid governed task event.");
}

function jsonEventLines(stdout, code) {
  const lines = String(stdout || "").split(/\r?\n/).filter((line) => line.trim());
  if (lines.length === 0) throw eventFailure(code);
  return lines.map((line) => {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      throw eventFailure(code);
    }
    if (
      !isPlainObject(event)
      || !["step_start", "step_finish", "text", "tool_use", "reasoning", "error"].includes(event.type)
      || !SESSION_ID_PATTERN.test(String(event.sessionID || ""))
    ) throw eventFailure(code);
    return event;
  });
}

function eventFailure(code) {
  if (code === "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED") return blocker(code);
  return runtimeError(502, code, "OpenCode emitted invalid JSON events.");
}

function eventError() {
  return runtimeError(502, "GENERATION_OPENCODE_EVENT_INVALID", "OpenCode emitted an invalid JSON event lifecycle.");
}

function collectValidatedParent(event, sessions) {
  const sessionId = String(event?.sessionID || "");
  if (!SESSION_ID_PATTERN.test(sessionId)) throw eventError();
  if (sessions.parent === null) sessions.parent = sessionId;
  if (sessions.parent !== sessionId) throw eventError();
}

function collectSessionIdsBestEffort(stdout, sessions) {
  const recordObservedRoot = (sessionId) => {
    if (
      SESSION_ID_PATTERN.test(sessionId)
      && Array.isArray(sessions.observedRoots)
      && !sessions.observedRoots.includes(sessionId)
    ) sessions.observedRoots.push(sessionId);
  };
  for (const line of String(stdout || "").split(/\r?\n/)) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    const parent = String(event?.sessionID || "");
    recordObservedRoot(parent);
    if (SESSION_ID_PATTERN.test(parent) && (sessions.parent === null || sessions.parent === parent)) {
      sessions.parent = parent;
    }
    const child = String(event?.part?.state?.metadata?.sessionId || "");
    const observedParent = String(event?.part?.state?.metadata?.parentSessionId || "");
    if (
      SESSION_ID_PATTERN.test(child)
      && SESSION_ID_PATTERN.test(observedParent)
      && child !== observedParent
      && Array.isArray(sessions.observedChildren)
      && !sessions.observedChildren.some((entry) => (
        entry.id === child && entry.parentId === observedParent
      ))
    ) sessions.observedChildren.push({ id: child, parentId: observedParent });
  }
}

async function verifyGenerationPhaseOutput({
  directory,
  paths,
  phase,
  plannerPlanDigest,
}) {
  const planExists = await stagedRegularFileExists(directory, paths.plan);
  const specExists = await stagedRegularFileExists(directory, paths.spec);
  if (
    (phase === "planner" && (!planExists || specExists))
    || (phase === "generator" && (!planExists || !specExists))
    || (phase === "healer" && (!planExists || !specExists))
    || !["planner", "generator", "healer"].includes(phase)
  ) throw stagedOutputError();
  const plan = await readStagedRegularFile(directory, paths.plan);
  const planDigest = rawDigest(plan);
  if (phase !== "planner" && planDigest !== plannerPlanDigest) throw stagedOutputError();
  if (phase !== "planner") await readStagedRegularFile(directory, paths.spec);
  return { planDigest };
}

async function stagedRegularFileExists(directory, logicalPath) {
  const filePath = path.resolve(directory, ...logicalPath.split("/"));
  assertInside(directory, filePath);
  try {
    const info = await lstat(filePath);
    if (!info.isFile() || info.isSymbolicLink()) throw stagedOutputError();
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    if (error?.code === "GENERATION_OPENCODE_STAGED_OUTPUT_INVALID") throw error;
    throw stagedOutputError();
  }
}

function stagedOutputError() {
  return runtimeError(502, "GENERATION_OPENCODE_STAGED_OUTPUT_INVALID", "A staged Playwright output is missing or unsafe.");
}

async function materializeStagedOutput({
  directory,
  generationOutputProtocolVersion,
  paths,
}) {
  const plan = await readStagedRegularFile(directory, paths.plan);
  const spec = await readStagedRegularFile(directory, paths.spec);
  const output = {
    protocolVersion: generationOutputProtocolVersion,
    roles: [
      { role: "planner", status: "completed", tools: ["playwright-planner"], writes: [paths.plan] },
      { role: "generator", status: "completed", tools: ["playwright-generator"], writes: [paths.spec] },
      { role: "healer", status: "completed", tools: ["playwright-healer"], writes: [paths.spec] },
    ],
    plan: { path: paths.plan, content: plan },
    spec: { path: paths.spec, content: spec },
    files: [{ path: paths.spec, content: spec }],
    logSummary: [
      { role: "planner", code: "ROLE_COMPLETED" },
      { role: "generator", code: "ROLE_COMPLETED" },
      { role: "healer", code: "ROLE_COMPLETED" },
    ],
  };
  return {
    output,
    evidence: {
      planDigest: rawDigest(plan),
      specDigest: rawDigest(spec),
    },
  };
}

async function readStagedRegularFile(directory, logicalPath) {
  const filePath = path.resolve(directory, ...logicalPath.split("/"));
  assertInside(directory, filePath);
  try {
    return (await readRegularFile(filePath, {
      blockerCode: "STAGED_FILE_INVALID",
      maxBytes: 1024 * 1024,
      requirePathIdentity: true,
    })).toString("utf8");
  } catch {
    throw stagedOutputError();
  }
}

async function materializeRoleCheckpointOutput({ directory, paths, phase }) {
  const plan = await readStagedRegularFile(directory, paths.plan);
  const spec = phase === "planner" ? "" : await readStagedRegularFile(directory, paths.spec);
  return {
    plan: { path: paths.plan, content: plan },
    spec: { path: paths.spec, content: spec },
  };
}

async function verifyRoleTranscripts({
  command,
  conclusions,
  environment,
  generationDeadline,
  output,
  parentContinuityEvidence,
  parentSessionId,
  paths,
  profile,
  roleRefs,
  role,
  roleTasks,
  runProcess,
  signal,
  stageDirectory,
}) {
  let parentResult;
  try {
    parentResult = await exportOpenCodeSession({
      command,
      environment,
      runProcess,
      sessionId: parentSessionId,
      signal,
      stageDirectory,
      timeoutMs: remainingGenerationTimeout(
        generationDeadline,
        60_000,
        { role, stage: "parent-continuity-export" },
      ),
    });
  } catch (error) {
    throw withGenerationTimeoutContext(error, {
      role,
      stage: "parent-continuity-export",
    });
  }
  const parent = verifyExportedParentContinuity({
    parentSessionId,
    priorEvidence: parentContinuityEvidence,
    profile,
    roleRefs,
    roleTasks,
    stdout: parentResult.stdout,
  }).conclusion;
  return {
    conclusions,
    parent,
    roleEvidence: inspectOfficialRoleGenerationEvidence({ conclusions, output, paths }),
  };
}

async function exportSettledRoleTranscript({
  allowedTools,
  command,
  environment,
  generationDeadline,
  parentSessionId,
  paths,
  profile,
  role,
  roleRef,
  runProcess,
  signal,
  stageDirectory,
}) {
  let previousToolSnapshot = null;
  for (let attempt = 1; attempt <= ROLE_EXPORT_SETTLE_ATTEMPTS; attempt += 1) {
    let result;
    try {
      result = await exportOpenCodeSession({
        command,
        environment,
        runProcess,
        sessionId: roleRef.sessionId,
        signal,
        stageDirectory,
        timeoutMs: remainingGenerationTimeout(
          generationDeadline,
          60_000,
          { role, stage: "role-transcript-export" },
        ),
      });
    } catch (error) {
      throw withGenerationTimeoutContext(error, {
        role,
        stage: "role-transcript-export",
      });
    }
    try {
      verifyExportedRoleSession({
        auditOnly: true,
        allowedTools,
        parentSessionId,
        paths,
        previousToolSnapshot,
        profile,
        roleRef,
        stageDirectory,
        stdout: result.stdout,
      });
      return result.stdout;
    } catch (error) {
      if (error?.code === "GENERATION_OPENCODE_EXPORT_TOOL_NOT_SETTLED") {
        previousToolSnapshot = UNSETTLED_ROLE_TOOL_SNAPSHOTS.get(error) || previousToolSnapshot;
      }
      if (
        error?.code !== "GENERATION_OPENCODE_EXPORT_TOOL_NOT_SETTLED"
        || attempt === ROLE_EXPORT_SETTLE_ATTEMPTS
      ) {
        if (error?.code === "GENERATION_OPENCODE_EXPORT_TOOL_NOT_SETTLED") {
          error.details = { ...error.details, attemptCount: attempt };
        }
        throw error;
      }
      try {
        await delay(
          remainingGenerationTimeout(
            generationDeadline,
            ROLE_EXPORT_SETTLE_DELAY_MS,
            { role, stage: "role-transcript-settle" },
          ),
          undefined,
          { signal },
        );
      } catch (delayError) {
        if (delayError?.name !== "AbortError") throw delayError;
        const aborted = new Error("The managed generation process was cancelled.");
        aborted.code = "PROCESS_ABORTED";
        throw aborted;
      }
    }
  }
  throw runtimeError(502, "GENERATION_OPENCODE_EXPORT_FAILED", "OpenCode session export did not settle.");
}

async function verifyOfficialPlaywrightJsonValidation({
  environment,
  executionDisposition,
  generationDeadline,
  paths,
  request,
  runProcess,
  signal,
  specContent,
  stageDirectory,
  target,
  tooling,
}) {
  await assertTargetIdentity(target);
  await assertToolingIdentity(tooling);
  let beforeSpec;
  try {
    beforeSpec = await readStageManifestFile(stageDirectory, paths.spec, 1024 * 1024);
  } catch {
    throw playwrightJsonValidationError();
  }
  const expectedSpec = Buffer.from(specContent, "utf8");
  if (!beforeSpec.equals(expectedSpec) || rawDigest(beforeSpec) !== rawDigest(expectedSpec)) {
    throw playwrightJsonValidationError();
  }
  const reportPath = path.join(
    stageDirectory,
    STAGE_RUNTIME_DIRECTORY,
    `playwright-validation-${randomBytes(16).toString("hex")}.json`,
  );
  assertInside(stageDirectory, reportPath);
  let result;
  let processFailure = null;
  try {
    result = await runProcess({
      command: tooling.node.commandPath,
      args: [
        tooling.playwright.commandPath,
        "test",
        paths.spec,
        "--project",
        PROJECT_NAME,
        "--workers",
        "1",
        "--config",
        "playwright.config.ts",
        "--reporter",
        "json",
      ],
      cwd: stageDirectory,
      env: {
        ...environment,
        PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath,
      },
      timeoutMs: remainingGenerationTimeout(
        generationDeadline,
        300_000,
        { role: "healer", stage: "final-playwright-validation" },
      ),
      signal,
      maxStdoutBytes: OFFICIAL_PLAYWRIGHT_MAX_STDOUT_BYTES,
      maxStderrBytes: OFFICIAL_PLAYWRIGHT_MAX_STDERR_BYTES,
    });
  } catch (error) {
    processFailure = error;
  }
  await assertTargetIdentity(target);
  await assertToolingIdentity(tooling);
  let afterSpec;
  try {
    afterSpec = await readStageManifestFile(stageDirectory, paths.spec, 1024 * 1024);
  } catch {
    throw playwrightJsonValidationError();
  }
  if (
    !afterSpec.equals(expectedSpec)
    || rawDigest(afterSpec) !== rawDigest(expectedSpec)
    || !afterSpec.equals(beforeSpec)
  ) {
    throw playwrightJsonValidationError();
  }
  if (processFailure?.code === "PROCESS_ABORTED") throw processFailure;
  if (processFailure?.code === "PROCESS_TIMEOUT") {
    const error = runtimeError(
      504,
      "GENERATION_PLAYWRIGHT_VALIDATION_TIMEOUT",
      "The final Playwright validation timed out.",
    );
    error.details = {
      role: "healer",
      stage: "final-playwright-validation",
    };
    throw error;
  }
  let reportBytes;
  try {
    reportBytes = await readRegularFile(reportPath, {
      blockerCode: "GENERATION_PLAYWRIGHT_VALIDATION_MISSING",
      maxBytes: STAGE_VOLATILE_LIMITS[STAGE_RUNTIME_DIRECTORY],
      requirePathIdentity: true,
    });
  } catch {
    const reportOutcome = await classifyUnavailableOfficialReport(reportPath);
    const processOutcome = processFailure?.code === "PROCESS_SPAWN_FAILED"
      ? "spawn-failed"
      : processFailure?.code === "PROCESS_EXIT_NONZERO"
        ? "exit-nonzero"
        : OFFICIAL_PLAYWRIGHT_OTHER_MANAGED_FAILURE_CODES.has(processFailure?.code)
          ? "other-managed-failure"
          : !processFailure && result?.exitCode === 0
            ? "exit-zero"
            : null;
    if (processOutcome !== null) {
      throw playwrightValidationMissing({
        processObservation: processFailure || result,
        processOutcome,
        reportOutcome,
      });
    }
    throw runtimeError(
      502,
      "GENERATION_PLAYWRIGHT_VALIDATION_MISSING",
      "The official Playwright JSON reporter did not produce its result file.",
    );
  }
  const exitedUnsuccessfully = processFailure?.code === "PROCESS_EXIT_NONZERO"
    || (result && result.exitCode !== 0);
  if (processFailure && !exitedUnsuccessfully) throw playwrightJsonValidationError();
  if (exitedUnsuccessfully) {
    throw playwrightValidationFailed(summarizeOfficialPlaywrightFailure(reportBytes, {
      stageDirectory,
      specPath: paths.spec,
    }));
  }
  const records = Array.isArray(request?.frozenInput?.dataset?.records)
    ? request.frozenInput.dataset.records
    : [];
  return validateOfficialPlaywrightJsonReport(reportBytes, {
    enabledRecordCount: records.filter((record) => record?.enabled !== false).length,
    executionDisposition,
    stageDirectory,
    specContent,
    specPath: paths.spec,
  });
}

export function validateOfficialPlaywrightJsonReport(reportBytes, {
  enabledRecordCount,
  executionDisposition,
  stageDirectory,
  specContent,
  specPath,
}) {
  let report;
  try {
    report = JSON.parse(reportBytes.toString("utf8"));
  } catch {
    throw playwrightJsonValidationError();
  }
  const nonExecuting = executionDisposition?.status === "non-executing"
    && executionDisposition.reason === "HEALER_FIXME";
  const executable = executionDisposition?.status === "executable"
    && executionDisposition.reason === null;
  const project = report?.config?.projects;
  const stats = report?.stats;
  if (
    (!executable && !nonExecuting)
    || !Number.isSafeInteger(enabledRecordCount)
    || enabledRecordCount < 1
    || !isPlainObject(report)
    || !Array.isArray(report.errors)
    || report.errors.length !== 0
    || !Array.isArray(report.suites)
    || !Array.isArray(project)
    || project.length !== 1
    || !isPlainObject(project[0])
    || project[0].id !== PROJECT_NAME
    || project[0].name !== PROJECT_NAME
    || project[0].retries !== 0
    || project[0].repeatEach !== 1
    || !isExactPlaywrightOutputDirectory(project[0].outputDir, stageDirectory)
    || !isPlainObject(stats)
    || !["expected", "flaky", "skipped", "unexpected"].every((key) => (
      Number.isSafeInteger(stats[key]) && stats[key] >= 0
    ))
    || stats.flaky !== 0
    || stats.unexpected !== 0
    || (executable && (stats.expected !== enabledRecordCount || stats.skipped !== 0))
    || (nonExecuting && (stats.expected !== 0 || stats.skipped !== enabledRecordCount))
  ) {
    throw playwrightJsonValidationError();
  }

  const stagedSpecPath = normalizeStageLogicalPath(specPath);
  if (!stagedSpecPath.startsWith("tests/")) throw playwrightJsonValidationError();
  const expectedSpecPath = stagedSpecPath.slice("tests/".length);
  const pendingSuites = [...report.suites];
  const specs = [];
  let traversedNodes = 0;
  while (pendingSuites.length > 0) {
    const suite = pendingSuites.pop();
    traversedNodes += 1;
    if (
      traversedNodes > 10_000
      || !isPlainObject(suite)
      || (suite.suites !== undefined && !Array.isArray(suite.suites))
      || (suite.specs !== undefined && !Array.isArray(suite.specs))
    ) {
      throw playwrightJsonValidationError();
    }
    if (suite.suites) pendingSuites.push(...suite.suites);
    if (suite.specs) specs.push(...suite.specs);
  }

  const expectedStatusCounts = { passed: 0, skipped: 0 };
  const resultStatusCounts = { passed: 0, skipped: 0 };
  const statusAnnotationTestCounts = { fail: 0, fixme: 0, skip: 0 };
  const testIds = new Set();
  let testCount = 0;
  let resultCount = 0;
  let retryCount = 0;
  for (const spec of specs) {
    const normalizedFile = normalizeReportedSpecPath(spec?.file);
    if (
      !isPlainObject(spec)
      || normalizedFile !== expectedSpecPath
      || spec.ok !== true
      || !Array.isArray(spec.tests)
      || spec.tests.length !== 1
      || typeof spec.id !== "string"
      || !spec.id
      || testIds.has(spec.id)
    ) {
      throw playwrightJsonValidationError();
    }
    testIds.add(spec.id);
    const [reportedTest] = spec.tests;
    if (
      !isPlainObject(reportedTest)
      || reportedTest.projectId !== PROJECT_NAME
      || reportedTest.projectName !== PROJECT_NAME
      || !Array.isArray(reportedTest.annotations)
      || !Array.isArray(reportedTest.results)
      || reportedTest.results.length !== 1
    ) {
      throw playwrightJsonValidationError();
    }
    const [reportedResult] = reportedTest.results;
    if (
      !isPlainObject(reportedResult)
      || reportedResult.retry !== 0
      || !Array.isArray(reportedResult.annotations)
      || !Array.isArray(reportedResult.errors)
      || reportedResult.errors.length !== 0
      || (reportedResult.error !== undefined && reportedResult.error !== null)
    ) {
      throw playwrightJsonValidationError();
    }
    const annotationTypes = new Set([
      ...reportedTest.annotations,
      ...reportedResult.annotations,
    ].map((annotation) => {
      if (!isPlainObject(annotation) || typeof annotation.type !== "string") {
        throw playwrightJsonValidationError();
      }
      return annotation.type;
    }));
    for (const type of Object.keys(statusAnnotationTestCounts)) {
      if (annotationTypes.has(type)) statusAnnotationTestCounts[type] += 1;
    }
    if (executable) {
      if (
        reportedTest.expectedStatus !== "passed"
        || reportedTest.status !== "expected"
        || reportedResult.status !== "passed"
        || [...annotationTypes].some((type) => ["fail", "fixme", "skip"].includes(type))
      ) throw playwrightJsonValidationError();
      expectedStatusCounts.passed += 1;
      resultStatusCounts.passed += 1;
    } else {
      if (
        reportedTest.expectedStatus !== "skipped"
        || reportedTest.status !== "skipped"
        || reportedResult.status !== "skipped"
        || !annotationTypes.has("fixme")
        || annotationTypes.has("fail")
        || annotationTypes.has("skip")
      ) throw playwrightJsonValidationError();
      expectedStatusCounts.skipped += 1;
      resultStatusCounts.skipped += 1;
    }
    testCount += 1;
    resultCount += 1;
    retryCount += reportedResult.retry;
  }
  if (testCount !== enabledRecordCount || resultCount !== enabledRecordCount || retryCount !== 0) {
    throw playwrightJsonValidationError();
  }
  if (
    (executable && canonicalJson(statusAnnotationTestCounts) !== canonicalJson({ fail: 0, fixme: 0, skip: 0 }))
    || (nonExecuting && canonicalJson(statusAnnotationTestCounts) !== canonicalJson({
      fail: 0,
      fixme: enabledRecordCount,
      skip: 0,
    }))
  ) throw playwrightJsonValidationError();
  return {
    schemaVersion: "intranet-playwright-json-validation-receipt.v2",
    status: executable ? "passed" : "non-executing",
    disposition: executionDisposition.status,
    reason: executionDisposition.reason,
    project: PROJECT_NAME,
    outputDirectory: "test-results",
    enabledRecordCount,
    testCount,
    resultCount,
    retryCount,
    globalErrorCount: report.errors.length,
    stats: {
      expected: stats.expected,
      skipped: stats.skipped,
      unexpected: stats.unexpected,
      flaky: stats.flaky,
    },
    expectedStatusCounts,
    resultStatusCounts,
    statusAnnotationTestCounts,
    specDigest: rawDigest(specContent),
    reportDigest: rawDigest(reportBytes),
  };
}

function isExactPlaywrightOutputDirectory(value, stageDirectory) {
  if (typeof value !== "string"
    || !value
    || typeof stageDirectory !== "string"
    || !path.isAbsolute(stageDirectory)
    || !path.isAbsolute(value)
    || value.includes("\0")) return false;
  if (process.platform === "win32") {
    if (!/^[A-Za-z]:[\\/][^\\/]/u.test(value)
      || (value.includes("/") && value.includes("\\"))) return false;
  } else if (value.includes("\\")) {
    return false;
  }
  const segments = value.replaceAll("\\", "/").split("/");
  if (segments.some((segment) => segment === "." || segment === "..")) return false;
  const normalized = path.normalize(value);
  const resolved = path.resolve(value);
  const expected = path.resolve(stageDirectory, "test-results");
  return normalized === resolved && normalized === expected;
}

function normalizeReportedSpecPath(value) {
  if (typeof value !== "string" || !value || path.isAbsolute(value)) return null;
  try {
    return normalizeStageLogicalPath(value.replaceAll("\\", "/"));
  } catch {
    return null;
  }
}

function summarizeOfficialPlaywrightFailure(reportBytes, { stageDirectory, specPath }) {
  let report;
  try {
    report = JSON.parse(reportBytes.toString("utf8"));
  } catch {
    throw playwrightJsonValidationError();
  }
  const project = report?.config?.projects;
  const stats = report?.stats;
  if (
    !isPlainObject(report)
    || !Array.isArray(report.errors)
    || !Array.isArray(report.suites)
    || !Array.isArray(project)
    || project.length !== 1
    || project[0]?.id !== PROJECT_NAME
    || project[0]?.name !== PROJECT_NAME
    || !isExactPlaywrightOutputDirectory(project[0]?.outputDir, stageDirectory)
    || !isPlainObject(stats)
    || !["expected", "flaky", "skipped", "unexpected"].every((key) => (
      Number.isSafeInteger(stats[key]) && stats[key] >= 0
    ))
  ) throw playwrightJsonValidationError();
  const stagedSpecPath = normalizeStageLogicalPath(specPath);
  if (!stagedSpecPath.startsWith("tests/")) throw playwrightJsonValidationError();
  const expectedSpecPath = stagedSpecPath.slice("tests/".length);
  const pendingSuites = [...report.suites];
  const resultStatuses = [];
  let traversedNodes = 0;
  while (pendingSuites.length > 0) {
    const suite = pendingSuites.pop();
    traversedNodes += 1;
    if (
      traversedNodes > 10_000
      || !isPlainObject(suite)
      || (suite.suites !== undefined && !Array.isArray(suite.suites))
      || (suite.specs !== undefined && !Array.isArray(suite.specs))
    ) throw playwrightJsonValidationError();
    if (suite.suites) pendingSuites.push(...suite.suites);
    for (const spec of suite.specs || []) {
      if (!isPlainObject(spec) || normalizeReportedSpecPath(spec.file) !== expectedSpecPath) {
        throw playwrightJsonValidationError();
      }
      if (!Array.isArray(spec.tests)) throw playwrightJsonValidationError();
      for (const reportedTest of spec.tests) {
        if (
          !isPlainObject(reportedTest)
          || reportedTest.projectId !== PROJECT_NAME
          || reportedTest.projectName !== PROJECT_NAME
          || !Array.isArray(reportedTest.results)
        ) throw playwrightJsonValidationError();
        for (const reportedResult of reportedTest.results) {
          if (!isPlainObject(reportedResult) || typeof reportedResult.status !== "string") {
            throw playwrightJsonValidationError();
          }
          if (["failed", "timedOut", "interrupted"].includes(reportedResult.status)) {
            resultStatuses.push(reportedResult.status);
          }
        }
      }
    }
  }
  const failedTestCount = Math.max(stats.unexpected, resultStatuses.length);
  if (failedTestCount === 0 && report.errors.length === 0) throw playwrightJsonValidationError();
  const validationStatus = resultStatuses.includes("timedOut")
    ? "timedout"
    : resultStatuses.includes("interrupted") ? "interrupted" : "failed";
  return { failedTestCount, validationStatus };
}

function playwrightValidationFailed(details) {
  const error = runtimeError(
    502,
    "GENERATION_PLAYWRIGHT_VALIDATION_FAILED",
    "The final Playwright validation did not pass.",
  );
  error.details = details;
  return error;
}

function playwrightValidationMissing({ processObservation, processOutcome, reportOutcome }) {
  if (
    !OFFICIAL_PLAYWRIGHT_PROCESS_OUTCOMES.has(processOutcome)
    || !OFFICIAL_PLAYWRIGHT_REPORT_OUTCOMES.has(reportOutcome)
  ) throw new TypeError("invalid official Playwright validation diagnostics");
  const error = runtimeError(
    502,
    "GENERATION_PLAYWRIGHT_VALIDATION_MISSING",
    "The official Playwright JSON reporter did not produce its result file.",
  );
  error.details = {
    processOutcome,
    reportOutcome,
    role: "healer",
    stage: "final-playwright-validation",
    stderrBytes: safeProcessByteCount(
      processObservation?.stderrBytes,
      OFFICIAL_PLAYWRIGHT_MAX_STDERR_BYTES,
    ),
    stdoutBytes: safeProcessByteCount(
      processObservation?.stdoutBytes,
      OFFICIAL_PLAYWRIGHT_MAX_STDOUT_BYTES,
    ),
  };
  return error;
}

async function classifyUnavailableOfficialReport(reportPath) {
  try {
    await lstat(reportPath);
    return "invalid";
  } catch (error) {
    return error?.code === "ENOENT" ? "absent" : "invalid";
  }
}

function safeProcessByteCount(value, maximum) {
  return Number.isSafeInteger(value) && value >= 0 && value <= maximum ? value : 0;
}

function playwrightJsonValidationError() {
  return runtimeError(
    502,
    "GENERATION_PLAYWRIGHT_JSON_VALIDATION_FAILED",
    "The official Playwright JSON report did not prove the governed post-Healer result.",
  );
}

async function exportOpenCodeSession({
  command,
  environment,
  runProcess,
  sessionId,
  signal,
  stageDirectory,
  timeoutMs = 60_000,
}) {
  let result;
  try {
    result = await runProcess({
      command,
      args: ["--pure", "export", sessionId],
      cwd: stageDirectory,
      env: environment,
      timeoutMs,
      signal,
      maxStdoutBytes: 8 * 1024 * 1024,
      maxStderrBytes: 1024 * 1024,
    });
  } catch (error) {
    if (error?.code === "PROCESS_ABORTED" || error?.code === "PROCESS_TIMEOUT") throw error;
    throw runtimeError(502, "GENERATION_OPENCODE_EXPORT_FAILED", "OpenCode session export failed.");
  }
  if (result?.exitCode !== 0) {
    throw runtimeError(502, "GENERATION_OPENCODE_EXPORT_FAILED", "OpenCode session export exited unsuccessfully.");
  }
  return result;
}

function remainingGenerationTimeout(generationDeadline, maximum = 60_000, context = null) {
  const remaining = generationDeadline - Date.now();
  if (!Number.isFinite(generationDeadline) || remaining <= 0) {
    const error = new Error("The managed generation process timed out.");
    error.code = "PROCESS_TIMEOUT";
    if (validGenerationTimeoutContext(context)) error.details = { ...context };
    throw error;
  }
  return Math.max(1, Math.min(maximum, remaining));
}

function withGenerationTimeoutContext(error, context) {
  if (
    error?.code === "PROCESS_TIMEOUT"
    && validGenerationTimeoutContext(context)
  ) {
    error.details = { ...context };
  }
  return error;
}

function validGenerationTimeoutContext(value) {
  return isPlainObject(value)
    && GENERATION_ROLE_PHASES.includes(value.role)
    && [
      "final-playwright-validation",
      "next-role-budget",
      "parent-continuity-export",
      "role-run",
      "role-transcript-export",
      "role-transcript-settle",
    ].includes(value.stage);
}

function verifyExportedParentContinuity({ priorEvidence, ...options }) {
  const inspected = inspectExportedParentSession(options);
  if (
    !isPlainObject(priorEvidence)
    || !Array.isArray(priorEvidence.taskCarrierDigests)
    || !Array.isArray(priorEvidence.terminalPartBindings)
    || priorEvidence.taskCarrierDigests.length > inspected.taskCarrierDigests.length
    || priorEvidence.terminalPartBindings.length > inspected.terminalPartBindings.length
    || canonicalJson(inspected.taskCarrierDigests.slice(
      0,
      priorEvidence.taskCarrierDigests.length,
    )) !== canonicalJson(priorEvidence.taskCarrierDigests)
    || canonicalJson(inspected.terminalPartBindings.slice(
      0,
      priorEvidence.terminalPartBindings.length,
    )) !== canonicalJson(priorEvidence.terminalPartBindings)
  ) throw parentExportRoleError();
  return {
    conclusion: inspected.conclusion,
    evidence: {
      taskCarrierDigests: inspected.taskCarrierDigests,
      terminalPartBindings: inspected.terminalPartBindings,
    },
  };
}

function inspectExportedParentSession({
  parentSessionId,
  profile,
  roleRefs,
  roleTasks,
  stdout,
}) {
  let exported;
  try {
    exported = JSON.parse(String(stdout || "").trim());
  } catch {
    throw runtimeError(502, "GENERATION_OPENCODE_EXPORT_INVALID", "OpenCode emitted an invalid session export.");
  }
  if (
    !hasRequiredKeys(exported, ["info", "messages"])
    || !isPlainObject(exported.info)
    || exported.info.id !== parentSessionId
    || (exported.info.parentID !== undefined && exported.info.parentID !== null)
    || !Array.isArray(exported.messages)
    || exported.messages.length === 0
    || exported.messages.some((message) => !hasRequiredKeys(message, ["info", "parts"]))
  ) throw runtimeError(502, "GENERATION_OPENCODE_EXPORT_PROTOCOL_MISMATCH", "OpenCode session export protocol did not match the supported contract.");
  const assistantMessages = exported.messages.filter((message) => message.info?.role === "assistant");
  const [providerID, ...modelParts] = profile.model.split("/");
  if (
    assistantMessages.length === 0
    || !Array.isArray(roleRefs)
    || !Array.isArray(roleTasks)
    || roleRefs.length !== roleTasks.length
    || assistantMessages.some((message) => (
      !isPlainObject(message.info)
      || message.info.sessionID !== parentSessionId
      || message.info.providerID !== providerID
      || message.info.modelID !== modelParts.join("/")
      || !Array.isArray(message.parts)
    ))
  ) throw runtimeError(502, "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", "OpenCode exported the parent session with the wrong agent identity.");
  if (assistantMessages.some((message) => Object.hasOwn(message.info, "error"))) {
    throw runtimeError(
      502,
      "GENERATION_OPENCODE_SESSION_ERROR",
      "OpenCode reported a generation session error.",
    );
  }
  const taskCarriers = [];
  const taskCarrierDigests = [];
  const taskCarrierIndexes = [];
  for (const message of assistantMessages) {
    const toolParts = message.parts.filter((part) => part?.type === "tool");
    if (message.info.agent === ORCHESTRATOR) {
      if (toolParts.length !== 0) throw parentExportRoleError();
      continue;
    }
    const expectedTask = roleTasks[taskCarriers.length];
    const expectedRef = roleRefs[taskCarriers.length];
    if (
      !expectedTask
      || !expectedRef
      || message.info.agent !== expectedTask.role
      || message.info.id !== expectedRef.taskMessageId
      || message.info.finish !== "tool-calls"
      || !isPlainObject(message.info.time)
      || !Number.isFinite(message.info.time.completed)
      || message.parts.length !== 1
      || toolParts.length !== 1
    ) throw parentExportRoleError();
    verifyExportedParentTaskPart({
      parentSessionId,
      part: toolParts[0],
      profile,
      roleRef: expectedRef,
      roleTask: expectedTask,
      taskMessageId: expectedRef.taskMessageId,
    });
    taskCarrierDigests.push(digest(message));
    taskCarrierIndexes.push(exported.messages.indexOf(message));
    taskCarriers.push({
      command: expectedTask.command,
      inputDigest: digest(toolParts[0].state.input),
      role: expectedTask.role,
      sessionId: expectedRef.sessionId,
    });
  }
  if (taskCarriers.length !== roleTasks.length) throw parentExportRoleError();
  const terminalPartBindings = roleRefs.flatMap((roleRef, roleIndex) => {
    const hasTerminalMessageId = Object.hasOwn(roleRef, "terminalMessageId");
    const hasTerminalPartDigest = Object.hasOwn(roleRef, "terminalPartDigest");
    if (!hasTerminalMessageId && !hasTerminalPartDigest) return [];
    if (
      !hasTerminalMessageId
      || !hasTerminalPartDigest
      || !MESSAGE_ID_PATTERN.test(String(roleRef.terminalMessageId || ""))
      || !SHA256_PATTERN.test(String(roleRef.terminalPartDigest || ""))
    ) throw parentExportRoleError();
    const matches = exported.messages.flatMap((message, messageIndex) => (
      message?.info?.id === roleRef.terminalMessageId ? [{ message, messageIndex }] : []
    ));
    if (matches.length !== 1) throw parentExportRoleError();
    const [{ message, messageIndex }] = matches;
    const nextTaskCarrierIndex = taskCarrierIndexes[roleIndex + 1] ?? Number.POSITIVE_INFINITY;
    const windowAssistantMessages = exported.messages.flatMap((candidate, candidateIndex) => (
      candidate?.info?.role === "assistant"
      && candidateIndex > taskCarrierIndexes[roleIndex]
      && candidateIndex < nextTaskCarrierIndex
        ? [{ message: candidate, messageIndex: candidateIndex }]
        : []
    ));
    const windowStopParts = windowAssistantMessages.flatMap(({ message: candidate }) => (
      candidate.parts.filter((part) => part?.type === "step-finish" && part.reason === "stop")
    ));
    if (
      !isPlainObject(message.info)
      || message.info.role !== "assistant"
      || message.info.agent !== ORCHESTRATOR
      || message.info.sessionID !== parentSessionId
      || message.info.providerID !== providerID
      || message.info.modelID !== modelParts.join("/")
      || !Array.isArray(message.parts)
      || messageIndex <= taskCarrierIndexes[roleIndex]
      || messageIndex >= nextTaskCarrierIndex
      || windowAssistantMessages.at(-1)?.messageIndex !== messageIndex
      || windowStopParts.length !== 1
      || message.parts.some((part) => (
        !isPlainObject(part)
        || part.sessionID !== parentSessionId
        || part.messageID !== roleRef.terminalMessageId
        || !["step-start", "text", "reasoning", "step-finish"].includes(part.type)
      ))
    ) throw parentExportRoleError();
    const terminalParts = message.parts.filter((part) => part.type === "step-finish");
    if (
      terminalParts.length !== 1
      || terminalParts[0].reason !== "stop"
      || message.parts.at(-1) !== terminalParts[0]
      || windowStopParts[0] !== terminalParts[0]
      || digest(terminalParts[0]) !== roleRef.terminalPartDigest
    ) throw parentExportRoleError();
    return [{
      agent: ORCHESTRATOR,
      messagePartsDigest: digest(message.parts),
      modelId: modelParts.join("/"),
      parentSessionId,
      providerId: providerID,
      role: roleRef.role,
      sessionId: roleRef.sessionId,
      messageId: roleRef.terminalMessageId,
      partDigest: roleRef.terminalPartDigest,
    }];
  });
  return {
    conclusion: {
      role: ORCHESTRATOR,
      sessionDigest: digest({
        role: ORCHESTRATOR,
        providerID,
        modelID: modelParts.join("/"),
        taskCarriers,
      }),
    },
    taskCarrierDigests,
    terminalPartBindings,
  };
}

function verifyExportedParentTaskPart({
  parentSessionId,
  part,
  profile,
  roleRef,
  roleTask,
  taskMessageId,
}) {
  const [providerID, ...modelParts] = profile.model.split("/");
  const input = part?.state?.input;
  const metadata = part?.state?.metadata;
  if (
    !isPlainObject(part)
    || part.sessionID !== parentSessionId
    || part.messageID !== taskMessageId
    || part.tool !== "task"
    || !isPlainObject(part.state)
    || part.state.status !== "completed"
    || !isPlainObject(input)
    || !hasExactKeys(input, ["command", "description", "prompt", "subagent_type"])
    || input.command !== roleTask.command
    || input.description !== roleTask.description
    || input.prompt !== roleTask.prompt
    || input.subagent_type !== roleTask.role
    || !isPlainObject(metadata)
    || metadata.parentSessionId !== parentSessionId
    || metadata.sessionId !== roleRef.sessionId
    || !isPlainObject(metadata.model)
    || metadata.model.providerID !== providerID
    || metadata.model.modelID !== modelParts.join("/")
  ) throw parentExportRoleError();
}

function parentExportRoleError() {
  return runtimeError(502, "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", "OpenCode exported the parent session with the wrong agent identity.");
}

function verifyExportedRoleSession({
  auditOnly = false,
  allowedTools,
  output,
  parentSessionId,
  paths,
  previousToolSnapshot,
  profile,
  roleRef,
  setupBinding,
  stageDirectory,
  stdout,
}) {
  let exported;
  try {
    exported = JSON.parse(String(stdout || "").trim());
  } catch {
    throw runtimeError(502, "GENERATION_OPENCODE_EXPORT_INVALID", "OpenCode emitted an invalid session export.");
  }
  if (
    !hasRequiredKeys(exported, ["info", "messages"])
    || !isPlainObject(exported.info)
    || exported.info.id !== roleRef.sessionId
    || exported.info.parentID !== parentSessionId
    || !Array.isArray(exported.messages)
    || exported.messages.length === 0
    || exported.messages.some((message) => !hasRequiredKeys(message, ["info", "parts"]))
  ) throw runtimeError(502, "GENERATION_OPENCODE_EXPORT_PROTOCOL_MISMATCH", "OpenCode session export protocol did not match the supported contract.");
  const assistantMessages = exported.messages.filter((message) => message.info?.role === "assistant");
  const [providerID, ...modelParts] = profile.model.split("/");
  if (
    assistantMessages.length === 0
    || assistantMessages.some((message) => (
      !isPlainObject(message.info)
      || typeof message.info.id !== "string"
      || message.info.sessionID !== roleRef.sessionId
      || message.info.agent !== roleRef.role
      || message.info.providerID !== providerID
      || message.info.modelID !== modelParts.join("/")
      || !Array.isArray(message.parts)
    ))
  ) throw runtimeError(502, "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", "OpenCode exported a role session with the wrong agent identity.");
  if (assistantMessages.some((message) => Object.hasOwn(message.info, "error"))) {
    throw runtimeError(
      502,
      "GENERATION_OPENCODE_SESSION_ERROR",
      "OpenCode reported a generation session error.",
    );
  }
  const seenToolPartIds = new Set();
  const validatedToolEvents = assistantMessages
    .flatMap((message) => message.parts.map((part) => ({
      containingMessageId: message.info.id,
      part,
    })))
    .filter(({ part }) => part?.type === "tool")
    .map(({ containingMessageId, part }, eventIndex) => {
      const statusCategory = exportedToolStatusCategory(part?.state);
      if (
        !isPlainObject(part)
        || typeof part.id !== "string"
        || typeof part.messageID !== "string"
        || typeof part.callID !== "string"
        || (Object.hasOwn(part, "metadata") && !isPlainObject(part.metadata))
      ) throw exportedRoleToolInvalid({ eventIndex, role: roleRef.role, statusCategory });
      if (seenToolPartIds.has(part.id)) {
        throw exportedRoleToolInvalid({
          eventIndex,
          predicate: "TOOL_ID_DUPLICATE",
          role: roleRef.role,
          statusCategory,
        });
      }
      seenToolPartIds.add(part.id);
      if (part.messageID !== containingMessageId) {
        throw exportedRoleToolInvalid({
          eventIndex,
          predicate: "TOOL_MESSAGE_MISMATCH",
          role: roleRef.role,
          statusCategory,
        });
      }
      if (typeof part.tool !== "string") {
        throw exportedRoleToolInvalid({
          eventIndex,
          predicate: "TOOL_NAME_INVALID",
          role: roleRef.role,
          statusCategory,
        });
      }
      if (part.sessionID !== roleRef.sessionId) {
        throw exportedRoleToolInvalid({
          eventIndex,
          predicate: "TOOL_SESSION_MISMATCH",
          role: roleRef.role,
          statusCategory,
        });
      }
      if (!isPlainObject(part.state)) {
        throw exportedRoleToolInvalid({
          eventIndex,
          predicate: "TOOL_STATE_INVALID",
          role: roleRef.role,
          statusCategory,
        });
      }
      if (!["completed", "error", "pending", "running"].includes(part.state.status)) {
        throw exportedRoleToolInvalid({
          eventIndex,
          predicate: "TOOL_STATUS_INVALID",
          role: roleRef.role,
          statusCategory,
        });
      }
      if (!isPlainObject(part.state.input)) {
        throw exportedRoleToolInvalid({
          eventIndex,
          predicate: "TOOL_INPUT_INVALID",
          role: roleRef.role,
          statusCategory,
        });
      }
      if (!exportedRoleToolStateMatchesPublicSchema(part.state)) {
        const predicate = part.state.status === "error" && typeof part.state.error !== "string"
          ? "TOOL_ERROR_INVALID"
          : "TOOL_STATE_INVALID";
        throw exportedRoleToolInvalid({ eventIndex, predicate, role: roleRef.role, statusCategory });
      }
      const invalidToolMarker = officialInvalidToolMarker({
        allowedTools,
        eventIndex,
        part,
        role: roleRef.role,
      });
      if (!invalidToolMarker && (!Array.isArray(allowedTools) || !allowedTools.includes(part.tool))) {
        const error = runtimeError(
          502,
          "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED",
          "OpenCode role export contained an unconfigured tool.",
        );
        error.details = {
          eventIndex,
          predicate: "TOOL_NAME_UNAUTHORIZED",
          role: exportedRoleCategory(roleRef.role),
          statusCategory,
        };
        throw error;
      }
      return {
        callID: part.callID,
        ...(part.state.status === "error" ? classifyRoleToolFailure({
          error: part.state.error,
          tool: part.tool,
        }) : {}),
        eventIndex,
        id: part.id,
        input: part.state.input,
        inputDigest: digest(part.state.input),
        messageID: part.messageID,
        sessionID: part.sessionID,
        startTime: part.state.time?.start,
        stateDigest: digest(part.state),
        status: part.state.status,
        tool: part.tool,
        ...(invalidToolMarker ? { invalidToolMarker } : {}),
      };
    });
  const currentToolSnapshot = verifyRoleToolSnapshotContinuity({
    current: validatedToolEvents,
    previous: previousToolSnapshot,
  });
  const {
    repairedEventIndexes: repairedInvalidMarkerIndexes,
    unresolvedMarkers: repairFailures,
  } = bindOfficialInvalidToolMarkers(validatedToolEvents);
  const failedEvents = validatedToolEvents.filter(({ status }) => status === "error");
  const failedEvent = failedEvents[0];
  const completedGeneratorWrite = validatedToolEvents.findLast(({ status, tool }) => (
    status === "completed" && tool === "playwright-test_generator_write_test"
  ));
  const recoveredBrowserAssertions = exportedRoleCategory(roleRef.role) === "generator"
    && completedGeneratorWrite
    && failedEvents.length > 0
    && failedEvents.every((event) => (
      event.toolClass === "browser-assertion"
      && event.errorClass === "assertion-not-satisfied"
      && event.eventIndex < completedGeneratorWrite.eventIndex
    ));
  if (failedEvent && !recoveredBrowserAssertions) {
    const targetBootstrapFailed = failedEvent.toolClass === "setup";
    const error = runtimeError(
      502,
      targetBootstrapFailed
        ? "GENERATION_TARGET_BOOTSTRAP_FAILED"
        : "GENERATION_OPENCODE_ROLE_TOOL_FAILED",
      targetBootstrapFailed
        ? "The governed target could not be bootstrapped."
        : "An OpenCode role tool reported an execution failure.",
    );
    error.details = {
      errorClass: failedEvent.errorClass,
      errorToolPartCount: failedEvents.length,
      eventIndex: failedEvent.eventIndex,
      predicate: "TOOL_STATE_ERROR",
      role: exportedRoleCategory(roleRef.role),
      statusCategory: "error",
      toolClass: failedEvent.toolClass,
    };
    throw error;
  }
  if (repairFailures.length > 0) {
    const repairFailure = repairFailures[0].invalidToolMarker.failure;
    const error = runtimeError(
      502,
      "GENERATION_OPENCODE_ROLE_TOOL_FAILED",
      "An OpenCode role tool reported an execution failure.",
    );
    error.details = {
      ...repairFailure,
      errorToolPartCount: failedEvents.length,
    };
    throw error;
  }
  const unsettledEvent = validatedToolEvents.find(({ status }) => ["pending", "running"].includes(status));
  if (unsettledEvent) {
    const error = runtimeError(
      502,
      "GENERATION_OPENCODE_EXPORT_TOOL_NOT_SETTLED",
      "OpenCode exported a role tool event that has not settled.",
    );
    error.details = {
      eventIndex: unsettledEvent.eventIndex,
      predicate: "TOOL_STATE_NOT_SETTLED",
      role: exportedRoleCategory(roleRef.role),
      statusCategory: unsettledEvent.status,
    };
    UNSETTLED_ROLE_TOOL_SNAPSHOTS.set(error, currentToolSnapshot);
    throw error;
  }
  if (auditOnly) return null;
  const lifecycleToolEvents = validatedToolEvents
    .filter(({ eventIndex }) => !repairedInvalidMarkerIndexes.has(eventIndex))
    .map(({ input, tool }) => ({ input, tool }));
  const lifecycleEvidence = verifyToolLifecycle({
    role: roleRef.role,
    setupBinding,
    stageDirectory,
    toolEvents: lifecycleToolEvents,
    output,
    paths,
  });
  return {
    lifecycleEvidence,
    observedErrorToolPartCount: failedEvents.length,
    provisionalBrowserAssertionCount: recoveredBrowserAssertions ? failedEvents.length : 0,
    role: roleRef.role,
    sessionDigest: digest({
      role: roleRef.role,
      tools: validatedToolEvents.map(({ tool, input }) => ({
        tool,
        inputDigest: digest(input),
      })),
    }),
  };
}

function verifyRoleToolSnapshotContinuity({ current, previous }) {
  const currentByIdentity = new Map(current.map((event) => [roleToolIdentity(event), event]));
  if (currentByIdentity.size !== current.length) throw roleToolSnapshotMismatch();
  if (previous) {
    for (const [index, prior] of previous.entries()) {
      const next = current[index];
      if (
        !next
        || roleToolIdentity(next) !== roleToolIdentity(prior)
        || next.tool !== prior.tool
        || next.sessionID !== prior.sessionID
        || next.messageID !== prior.messageID
        || next.callID !== prior.callID
        || (prior.status === "completed" && (
          next.status !== "completed"
          || next.stateDigest !== prior.stateDigest
        ))
        || (prior.status === "error" && (
          next.status !== "error"
          || next.stateDigest !== prior.stateDigest
        ))
        || (prior.status === "running" && (
          !["completed", "error", "running"].includes(next.status)
          || next.inputDigest !== prior.inputDigest
          || next.startTime !== prior.startTime
        ))
      ) throw roleToolSnapshotMismatch();
    }
  }
  return Object.freeze(current.map(({ input: _input, ...event }) => Object.freeze(event)));
}

function roleToolIdentity({ id }) {
  return id;
}

function roleToolSnapshotMismatch() {
  return runtimeError(
    502,
    "GENERATION_OPENCODE_EXPORT_TOOL_SNAPSHOT_MISMATCH",
    "OpenCode role tool snapshots did not settle monotonically.",
  );
}

function exportedRoleCategory(role) {
  return GENERATION_COMMAND_CONTRACTS.find((contract) => contract.role === role)?.phase;
}

function officialInvalidToolMarker({ allowedTools, eventIndex, part, role }) {
  if (part.tool !== "invalid") return null;
  const state = part.state;
  const input = state.input;
  const time = state.time;
  if (
    state.status !== "completed"
    || !hasExactKeys(state, ["input", "metadata", "output", "status", "time", "title"])
    || !hasExactKeys(input, ["error", "tool"])
    || typeof input.tool !== "string"
    || input.tool.length === 0
    || input.tool.length > OPENCODE_INVALID_TOOL_NAME_LIMIT
    || typeof input.error !== "string"
    || input.error.length === 0
    || Buffer.byteLength(input.error, "utf8") > OPENCODE_INVALID_TOOL_ERROR_LIMIT
    || !Array.isArray(allowedTools)
    || !allowedTools.includes(input.tool)
    || state.title !== "Invalid Tool"
    || !hasExactKeys(state.metadata, [])
    || state.output !== `${OPENCODE_INVALID_TOOL_OUTPUT_PREFIX}${input.error}`
    || !hasExactKeys(time, ["end", "start"])
    || !Number.isSafeInteger(time.start)
    || time.start < 0
    || !Number.isSafeInteger(time.end)
    || time.end < time.start
  ) return null;
  return Object.freeze({
    failure: Object.freeze({
      errorClass: "tool-execution",
      eventIndex,
      predicate: "TOOL_INPUT_INVALID",
      role: exportedRoleCategory(role),
      statusCategory: "completed",
      toolClass: classifyRoleTool(input.tool),
    }),
    tool: input.tool,
  });
}

function bindOfficialInvalidToolMarkers(events) {
  const soleCandidateByMarkerIndex = new Map();
  const laterToolSummaries = new Map();
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event.invalidToolMarker) {
      const summary = laterToolSummaries.get(event.invalidToolMarker.tool);
      soleCandidateByMarkerIndex.set(
        event.eventIndex,
        summary?.count === 1 ? summary.candidate : null,
      );
    }
    const existing = laterToolSummaries.get(event.tool);
    laterToolSummaries.set(event.tool, existing
      ? { candidate: null, count: 2 }
      : { candidate: event, count: 1 });
  }
  const candidateClaimCounts = new Map();
  for (const candidate of soleCandidateByMarkerIndex.values()) {
    if (!candidate) continue;
    candidateClaimCounts.set(
      candidate.eventIndex,
      (candidateClaimCounts.get(candidate.eventIndex) || 0) + 1,
    );
  }
  const repairedEventIndexes = new Set();
  const unresolvedMarkers = [];
  for (const marker of events) {
    if (!marker.invalidToolMarker) continue;
    const candidate = soleCandidateByMarkerIndex.get(marker.eventIndex);
    const unambiguous = candidate
      && candidateClaimCounts.get(candidate.eventIndex) === 1;
    if (unambiguous && candidate.status === "completed") {
      repairedEventIndexes.add(marker.eventIndex);
    } else if (!unambiguous || !["pending", "running"].includes(candidate.status)) {
      unresolvedMarkers.push(marker);
    }
  }
  return { repairedEventIndexes, unresolvedMarkers };
}

function nonNegativeSafeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function addSafeIntegers(left, right) {
  const sum = nonNegativeSafeInteger(left) + nonNegativeSafeInteger(right);
  if (!Number.isSafeInteger(sum)) {
    throw runtimeError(
      502,
      "GENERATION_OPENCODE_TRANSCRIPT_COUNT_INVALID",
      "OpenCode transcript evidence exceeded a safe count boundary.",
    );
  }
  return sum;
}

function addRoleErrorToolPartCount(counts, role, count) {
  if (!GENERATION_ROLE_PHASES.includes(role) || !Number.isSafeInteger(count) || count <= 0) return;
  counts[role] = addSafeIntegers(counts[role], count);
}

function isRecoverableRoleToolFailure(error) {
  return [
    "GENERATION_OPENCODE_ROLE_TOOL_FAILED",
    "GENERATION_TARGET_BOOTSTRAP_FAILED",
  ].includes(error?.code) || (
    error?.code === "GENERATION_SPEC_STATIC_VALIDATION_FAILED"
    && error?.details?.role === "generator"
    && error?.details?.toolClass === "generator-write"
    && error?.details?.errorClass === "static-validation"
  );
}

function classifyRoleToolFailure({ error, tool }) {
  const toolClass = classifyRoleTool(tool);
  const normalizedError = String(error || "").toLowerCase();
  let errorClass = "tool-execution";
  if (/\b(?:timed?\s*out|timeout)\b/u.test(normalizedError)) {
    errorClass = "timeout";
  } else if (toolClass === "setup") {
    errorClass = "target-bootstrap";
  } else if (toolClass === "browser-navigation") {
    errorClass = /\b(?:invalid|malformed|unsupported)\b.{0,32}\burl\b|\burl\b.{0,32}\b(?:invalid|malformed|unsupported)\b/u.test(normalizedError)
      ? "navigation-invalid"
      : "navigation-unreachable";
  } else if (toolClass === "browser-assertion") {
    errorClass = "assertion-not-satisfied";
  } else if (["generator-write", "file-edit", "plan-save"].includes(toolClass)) {
    errorClass = "write-failed";
  } else if (toolClass === "test-run") {
    errorClass = "test-failed";
  }
  return { errorClass, toolClass };
}

function classifyRoleTool(tool) {
  const name = String(tool || "").replace(/^playwright-test_/u, "");
  if (["planner_setup_page", "generator_setup_page"].includes(name)) return "setup";
  if (["browser_navigate", "browser_navigate_back"].includes(name)) return "browser-navigation";
  if (name.startsWith("browser_verify_")) return "browser-assertion";
  if ([
    "browser_console_messages", "browser_evaluate", "browser_network_request",
    "browser_network_requests", "browser_snapshot", "browser_take_screenshot", "browser_wait_for",
  ].includes(name)) return "browser-observation";
  if (name.startsWith("browser_")) return "browser-action";
  if (name === "planner_save_plan") return "plan-save";
  if (name === "generator_read_log") return "generator-log";
  if (name === "generator_write_test") return "generator-write";
  if (name === "test_run") return "test-run";
  if (name === "test_debug") return "test-debug";
  if (["edit", "write"].includes(name)) return "file-edit";
  if (["glob", "grep", "ls", "read"].includes(name)) return "file-read";
  return "unknown-allowed";
}

function exportedToolStatusCategory(state) {
  return ["completed", "error", "pending", "running"].includes(state?.status)
    ? state.status
    : "invalid";
}

function exportedRoleToolStateMatchesPublicSchema(state) {
  if (state.status === "pending") return typeof state.raw === "string";
  if (state.status === "running") {
    return exportedToolTimeValid(state.time)
      && (!Object.hasOwn(state, "title") || typeof state.title === "string")
      && (!Object.hasOwn(state, "metadata") || isPlainObject(state.metadata));
  }
  if (state.status === "completed") {
    return typeof state.output === "string"
      && typeof state.title === "string"
      && isPlainObject(state.metadata)
      && exportedToolTimeValid(state.time, { requireEnd: true })
      && (!Object.hasOwn(state.time, "compacted")
        || (Number.isSafeInteger(state.time.compacted) && state.time.compacted >= 0))
      && (!Object.hasOwn(state, "attachments")
        || (Array.isArray(state.attachments) && state.attachments.every(exportedFilePartValid)));
  }
  return typeof state.error === "string"
    && exportedToolTimeValid(state.time, { requireEnd: true })
    && (!Object.hasOwn(state, "metadata") || isPlainObject(state.metadata));
}

function exportedToolTimeValid(value, { requireEnd = false } = {}) {
  return isPlainObject(value)
    && Number.isSafeInteger(value.start)
    && value.start >= 0
    && (!requireEnd || (Number.isSafeInteger(value.end) && value.end >= 0));
}

function exportedFilePartValid(value) {
  return isPlainObject(value)
    && typeof value.id === "string"
    && typeof value.sessionID === "string"
    && typeof value.messageID === "string"
    && value.type === "file"
    && typeof value.mime === "string"
    && typeof value.url === "string"
    && (!Object.hasOwn(value, "filename") || typeof value.filename === "string")
    && (!Object.hasOwn(value, "source") || exportedFilePartSourceValid(value.source));
}

function exportedFilePartSourceValid(value) {
  if (
    !isPlainObject(value)
    || !isPlainObject(value.text)
    || typeof value.text.value !== "string"
    || !Number.isFinite(value.text.start)
    || !Number.isFinite(value.text.end)
  ) return false;
  if (value.type === "file") return typeof value.path === "string";
  if (value.type === "resource") {
    return typeof value.clientName === "string" && typeof value.uri === "string";
  }
  return value.type === "symbol"
    && typeof value.path === "string"
    && typeof value.name === "string"
    && Number.isSafeInteger(value.kind)
    && value.kind >= 0
    && exportedFilePartRangeValid(value.range);
}

function exportedFilePartRangeValid(value) {
  return isPlainObject(value)
    && [value.start, value.end].every((position) => (
      isPlainObject(position)
      && Number.isSafeInteger(position.line)
      && position.line >= 0
      && Number.isSafeInteger(position.character)
      && position.character >= 0
    ));
}

function exportedRoleToolInvalid({
  eventIndex,
  predicate = "TOOL_STRUCTURE_INVALID",
  role,
  statusCategory,
}) {
  const error = runtimeError(
    502,
    "GENERATION_OPENCODE_EXPORT_TOOL_INVALID",
    "OpenCode exported an invalid role tool event.",
  );
  error.details = {
    eventIndex,
    predicate,
    role: exportedRoleCategory(role),
    statusCategory,
  };
  return error;
}

function verifyToolLifecycle({ role, setupBinding, stageDirectory, toolEvents, output, paths }) {
  const tools = toolEvents.map(({ tool }) => tool);
  const index = (tool) => tools.indexOf(tool);
  if (role === "playwright-test-planner") {
    const setup = "playwright-test_planner_setup_page";
    const save = "playwright-test_planner_save_plan";
    const setupEvents = toolEvents.filter(({ tool }) => tool === setup);
    const saveEvents = toolEvents.filter(({ tool }) => tool === save);
    if (
      setupEvents.length !== 1
      || saveEvents.length !== 1
      || tools[0] !== setup
      || tools.at(-1) !== save
      || setupEvents[0].input.project !== PROJECT_NAME
      || setupEvents[0].input.seedFile !== paths.seed
      || !hasExactKeys(setupEvents[0].input, ["project", "seedFile"])
    ) throw toolSequenceError({ role: "planner", predicate: "PLANNER_LIFECYCLE_INVALID" });
    return validateOfficialPlannerSave({ input: saveEvents[0].input, output, paths });
  }
  if (role === "playwright-test-generator") {
    const setup = "playwright-test_generator_setup_page";
    const readLog = "playwright-test_generator_read_log";
    const write = "playwright-test_generator_write_test";
    const setupEvents = toolEvents.filter(({ tool }) => tool === setup);
    const readEvents = toolEvents.filter(({ tool }) => tool === readLog);
    const writeEvents = toolEvents.filter(({ tool }) => tool === write);
    const invalidPlanReadIndex = toolEvents.findIndex(({ tool, input }) => (
      tool === "read"
      && isGeneratorPlanReadCandidate({ input, paths })
      && !isQualifyingGeneratorPlanRead({ input, paths, stageDirectory })
    ));
    if (
      !validMcpSetupBinding(setupBinding)
      || setupBinding.planDigest !== rawDigest(output.plan.content)
      || setupBinding.project !== PROJECT_NAME
      || setupBinding.seedPath !== paths.seed
    ) throw toolSequenceError({ role: "generator", predicate: "ROLE_EVIDENCE_INVALID" });
    if (setupEvents.length !== 1) {
      throw toolSequenceError({
        counts: { setup: setupEvents.length },
        predicate: "SETUP_COUNT_INVALID",
        role: "generator",
      });
    }
    if (readEvents.length !== 1) {
      throw toolSequenceError({
        counts: { readLog: readEvents.length },
        predicate: "READ_LOG_COUNT_INVALID",
        role: "generator",
      });
    }
    if (writeEvents.length !== 1) {
      throw toolSequenceError({
        counts: { write: writeEvents.length },
        predicate: "WRITE_COUNT_INVALID",
        role: "generator",
      });
    }
    const setupIndex = index(setup);
    const readLogIndex = index(readLog);
    const writeIndex = index(write);
    if (!hasExactKeys(readEvents[0].input, [])) {
      throw toolSequenceError({
        eventIndex: readLogIndex,
        predicate: "READ_LOG_INPUT_INVALID",
        role: "generator",
      });
    }
    if (
      !hasExactKeys(writeEvents[0].input, ["code", "fileName"])
      || writeEvents[0].input.fileName !== paths.spec
      || typeof writeEvents[0].input.code !== "string"
      || Buffer.byteLength(writeEvents[0].input.code, "utf8") === 0
      || Buffer.byteLength(writeEvents[0].input.code, "utf8") > 1024 * 1024
    ) {
      throw toolSequenceError({
        eventIndex: writeIndex,
        predicate: "WRITE_INPUT_INVALID",
        role: "generator",
      });
    }
    if (invalidPlanReadIndex >= 0) {
      throw toolSequenceError({
        eventIndex: invalidPlanReadIndex,
        predicate: "PLAN_READ_INPUT_INVALID",
        role: "generator",
      });
    }
    if (tools.slice(0, setupIndex).some((tool) => !["glob", "grep", "ls", "read"].includes(tool))) {
      throw toolSequenceError({
        eventIndex: setupIndex,
        predicate: "SETUP_ORDER_INVALID",
        role: "generator",
      });
    }
    if (readLogIndex + 1 !== writeIndex) {
      throw toolSequenceError({
        eventIndex: readLogIndex,
        predicate: "READ_LOG_ORDER_INVALID",
        role: "generator",
      });
    }
    if (tools.at(-1) !== write) {
      throw toolSequenceError({
        eventIndex: writeIndex,
        predicate: "WRITE_NOT_LAST",
        role: "generator",
      });
    }
    return {
      checkpoint: {
        path: paths.spec,
        content: writeEvents[0].input.code,
        sha256: rawDigest(writeEvents[0].input.code),
      },
      planDigest: rawDigest(output.plan.content),
      setupBinding: clone(setupBinding),
    };
  }
  const runTool = "playwright-test_test_run";
  const debugTool = "playwright-test_test_debug";
  const lifecycle = tools.filter((tool) => tool === runTool || tool === debugTool);
  const fileEdits = toolEvents.flatMap((event, eventIndex) => (
    event.tool === "edit" || event.tool === "write" ? [{ ...event, eventIndex }] : []
  ));
  if (
    lifecycle.length === 0
    || lifecycle[0] !== runTool
    || lifecycle.at(-1) !== runTool
    || toolEvents.filter(({ tool }) => tool === runTool).some(({ input }) => (
      !hasExactKeys(input, ["locations", "projects"])
      ||
      !Array.isArray(input.locations)
      || input.locations.length !== 1
      || input.locations[0] !== paths.spec
      || !Array.isArray(input.projects)
      || input.projects.length !== 1
      || input.projects[0] !== PROJECT_NAME
    ))
    || toolEvents.filter(({ tool }) => tool === debugTool).some(({ input }) => (
      !hasExactKeys(input, ["test"])
      || !hasExactKeys(input.test, ["id", "title"])
      || typeof input.test.id !== "string"
      || typeof input.test.title !== "string"
    ))
    || fileEdits.some(({ tool, input }) => (
      input.filePath !== paths.spec
      || (tool === "edit" && (
        !hasExactKeys(input, ["filePath", "newString", "oldString"])
        || typeof input.oldString !== "string"
        || input.oldString.length === 0
        || typeof input.newString !== "string"
      ))
      || (tool === "write" && (
        !hasExactKeys(input, ["content", "filePath"])
        || typeof input.content !== "string"
        || Buffer.byteLength(input.content, "utf8") > 1024 * 1024
      ))
    ))
    || fileEdits.some(({ eventIndex }) => {
      const previousLifecycle = tools.slice(0, eventIndex).filter((tool) => (
        tool === runTool || tool === debugTool
      )).at(-1);
      const nextLifecycle = tools.slice(eventIndex + 1).find((tool) => (
        tool === runTool || tool === debugTool
      ));
      return previousLifecycle !== debugTool || nextLifecycle !== runTool;
    })
  ) throw toolSequenceError({ role: "healer", predicate: "HEALER_LIFECYCLE_INVALID" });
  return {
    debugCount: toolEvents.filter(({ tool }) => tool === debugTool).length,
    edits: fileEdits.map(({ tool, input }) => ({ tool, input: clone(input) })),
    finalRunInputDigest: digest(toolEvents.filter(({ tool }) => tool === runTool).at(-1).input),
  };
}

function isGeneratorPlanReadCandidate({ input, paths }) {
  if (!isPlainObject(input) || !Object.hasOwn(input, "filePath")) return true;
  if (typeof input.filePath !== "string") return true;
  const normalized = input.filePath.replaceAll("\\", "/").toLowerCase();
  return normalized.includes(".plan.md")
    || normalized.startsWith("plans/")
    || normalized.includes("/plans/")
    || normalized === String(paths.plan || "").toLowerCase();
}

function isQualifyingGeneratorPlanRead({ input, paths, stageDirectory }) {
  if (
    !isPlainObject(input)
    || !Object.hasOwn(input, "filePath")
    || Object.keys(input).some((key) => !["filePath", "limit", "offset"].includes(key))
    || (Object.hasOwn(input, "offset") && (
      !Number.isSafeInteger(input.offset) || input.offset < 0
    ))
    || (Object.hasOwn(input, "limit") && (
      !Number.isSafeInteger(input.limit) || input.limit < 0
    ))
  ) return false;
  if (input.filePath === paths.plan) return true;
  if (
    typeof input.filePath !== "string"
    || typeof stageDirectory !== "string"
    || !path.isAbsolute(stageDirectory)
    || !path.isAbsolute(input.filePath)
    || !isCanonicalAbsolutePathSyntax(input.filePath)
    || !isSafeAbsolutePath(input.filePath)
  ) return false;
  const expected = path.resolve(stageDirectory, ...paths.plan.split("/"));
  return isStrictlyInside(stageDirectory, input.filePath)
    && pathEquals(input.filePath, expected);
}

function isCanonicalAbsolutePathSyntax(filePath) {
  const nativeCanonical = path.normalize(filePath);
  return filePath === nativeCanonical
    || (process.platform === "win32" && filePath === nativeCanonical.replaceAll("\\", "/"));
}

function validateOfficialPlannerSave({ input, output, paths }) {
  if (
    !hasExactKeys(input, ["fileName", "name", "overview", "suites"])
    || input.fileName !== paths.plan
    || !validPlannerText(input.name)
    || !validPlannerText(input.overview)
    || !Array.isArray(input.suites)
    || input.suites.length !== 1
  ) throw toolSequenceError({ role: "planner", predicate: "PLANNER_LIFECYCLE_INVALID" });
  const suite = input.suites[0];
  if (
    !hasExactKeys(suite, ["name", "seedFile", "tests"])
    || !validPlannerText(suite.name)
    || suite.seedFile !== paths.seed
    || !Array.isArray(suite.tests)
    || suite.tests.length !== 1
  ) throw toolSequenceError({ role: "planner", predicate: "PLANNER_LIFECYCLE_INVALID" });
  const plannedTest = suite.tests[0];
  if (
    !hasExactKeys(plannedTest, ["file", "name", "steps"])
    || !validPlannerText(plannedTest.name)
    || plannedTest.file !== paths.spec
    || !Array.isArray(plannedTest.steps)
    || plannedTest.steps.length === 0
  ) throw toolSequenceError({ role: "planner", predicate: "PLANNER_LIFECYCLE_INVALID" });
  for (const step of plannedTest.steps) {
    const expectedKeys = step?.perform === undefined ? ["expect"] : ["expect", "perform"];
    if (
      !hasExactKeys(step, expectedKeys)
      || (step.perform !== undefined && !validPlannerText(step.perform))
      || !Array.isArray(step.expect)
      || step.expect.length === 0
      || step.expect.some((expectation) => !validPlannerText(expectation))
    ) throw toolSequenceError({ role: "planner", predicate: "PLANNER_LIFECYCLE_INVALID" });
  }
  const rendered = renderOfficialPlaywright161Plan(input);
  if (rendered !== output.plan.content) {
    throw toolSequenceError({ role: "planner", predicate: "PLANNER_LIFECYCLE_INVALID" });
  }
  return {
    planDigest: rawDigest(rendered),
    saveInputDigest: digest(input),
  };
}

function validPlannerText(value) {
  return typeof value === "string"
    && value.length > 0
    && !value.includes("\0");
}

function renderOfficialPlaywright161Plan(params) {
  const lines = [];
  lines.push(`# ${params.name}`);
  lines.push("");
  lines.push("## Application Overview");
  lines.push("");
  lines.push(params.overview);
  lines.push("");
  lines.push("## Test Scenarios");
  for (let i = 0; i < params.suites.length; i += 1) {
    lines.push("");
    const suite = params.suites[i];
    lines.push(`### ${i + 1}. ${suite.name}`);
    lines.push("");
    lines.push(`**Seed:** \`${suite.seedFile}\``);
    for (let j = 0; j < suite.tests.length; j += 1) {
      lines.push("");
      const plannedTest = suite.tests[j];
      lines.push(`#### ${i + 1}.${j + 1}. ${plannedTest.name}`);
      lines.push("");
      lines.push(`**File:** \`${plannedTest.file}\``);
      lines.push("");
      lines.push("**Steps:**");
      for (let k = 0; k < plannedTest.steps.length; k += 1) {
        lines.push(`  ${k + 1}. ${plannedTest.steps[k].perform ?? "-"}`);
        for (const expectation of plannedTest.steps[k].expect) {
          lines.push(`    - expect: ${expectation}`);
        }
      }
    }
  }
  lines.push("");
  return lines.join("\n");
}

function inspectOfficialRoleGenerationEvidence({ conclusions, output, paths }) {
  const planner = conclusions.find(({ role }) => role === "playwright-test-planner")?.lifecycleEvidence;
  const generator = conclusions.find(({ role }) => role === "playwright-test-generator")?.lifecycleEvidence;
  const healer = conclusions.find(({ role }) => role === "playwright-test-healer")?.lifecycleEvidence;
  if (!planner) throw toolSequenceError({ role: "planner", predicate: "ROLE_EVIDENCE_INVALID" });
  if (!generator?.checkpoint || !validMcpSetupBinding(generator.setupBinding)) {
    throw toolSequenceError({ role: "generator", predicate: "ROLE_EVIDENCE_INVALID" });
  }
  if (!healer) throw toolSequenceError({ role: "healer", predicate: "ROLE_EVIDENCE_INVALID" });
  if (
    planner.planDigest !== rawDigest(output.plan.content)
  ) throw toolSequenceError({ role: "planner", predicate: "ROLE_EVIDENCE_INVALID" });
  if (
    generator.planDigest !== rawDigest(output.plan.content)
    || generator.setupBinding.planDigest !== rawDigest(output.plan.content)
    || generator.checkpoint.path !== paths.spec
    || generator.checkpoint.sha256 !== rawDigest(generator.checkpoint.content)
  ) throw toolSequenceError({ role: "generator", predicate: "ROLE_EVIDENCE_INVALID" });
  let replayed = generator.checkpoint.content;
  for (const edit of healer.edits) {
    if (edit.tool === "write") {
      replayed = edit.input.content;
      continue;
    }
    const pieces = replayed.split(edit.input.oldString);
    if (pieces.length !== 2) {
      throw toolSequenceError({ role: "healer", predicate: "ROLE_EVIDENCE_INVALID" });
    }
    replayed = `${pieces[0]}${edit.input.newString}${pieces[1]}`;
  }
  if (replayed !== output.spec.content) {
    throw toolSequenceError({ role: "healer", predicate: "ROLE_EVIDENCE_INVALID" });
  }
  const changedSpec = generator.checkpoint.content !== output.spec.content;
  if (changedSpec !== (healer.edits.length > 0)) {
    throw toolSequenceError({ role: "healer", predicate: "ROLE_EVIDENCE_INVALID" });
  }
  const finalHasFixme = containsPlaywrightFixme(output.spec.content);
  const checkpointHasFixme = containsPlaywrightFixme(generator.checkpoint.content);
  if (
    checkpointHasFixme
    || (finalHasFixme && (!changedSpec || healer.debugCount === 0 || healer.edits.length === 0))
  ) throw toolSequenceError({
    role: checkpointHasFixme ? "generator" : "healer",
    predicate: "ROLE_EVIDENCE_INVALID",
  });
  return {
    schemaVersion: "intranet-opencode-generation-evidence.v1",
    planner: clone(planner),
    generator: clone(generator),
    healer: {
      changedSpec,
      debugCount: healer.debugCount,
      editCount: healer.edits.length,
      finalSpecDigest: rawDigest(output.spec.content),
      lastMcpRunInputDigest: healer.finalRunInputDigest,
    },
  };
}

function toolSequenceError({ counts, eventIndex, predicate, role } = {}) {
  const error = runtimeError(502, "GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID", "OpenCode role export did not prove the required Playwright MCP lifecycle.");
  const safeRole = ["planner", "generator", "healer"].includes(role) ? role : "healer";
  const safePredicate = TOOL_SEQUENCE_PREDICATES.has(predicate)
    ? predicate
    : `${safeRole.toUpperCase()}_LIFECYCLE_INVALID`;
  error.details = {
    ...(isPlainObject(counts) ? {
      counts: Object.fromEntries(
        ["readLog", "setup", "write"].flatMap((key) => (
          Number.isSafeInteger(counts[key]) && counts[key] >= 0 ? [[key, counts[key]]] : []
        )),
      ),
    } : {}),
    ...(Number.isSafeInteger(eventIndex) && eventIndex >= 0 ? { eventIndex } : {}),
    predicate: safePredicate,
    role: safeRole,
    statusCategory: "completed",
  };
  return error;
}

async function cleanupRun({
  command,
  environment,
  expectedCommandIdentity,
  runProcess,
  sessions,
  stage,
}) {
  let cleanupFailed = false;
  let stageRootIds = [];
  const commandTrusted = await commandIdentityMatches(expectedCommandIdentity);
  if (!commandTrusted) cleanupFailed = true;
  if (sessions.runStarted && commandTrusted) {
    try {
      const result = await runProcess({
        command,
        args: ["--pure", "session", "list", "--format", "json"],
        cwd: stage.directory,
        env: environment,
        timeoutMs: 30_000,
        maxStdoutBytes: 4 * 1024 * 1024,
        maxStderrBytes: 64 * 1024,
      });
      if (result?.exitCode !== 0) throw new Error("session list failed");
      const stageRoots = parseRootSessionList(result.stdout).filter((entry) => (
        pathEquals(entry.directory, stage.directory)
      ));
      const discovered = stageRoots.filter((entry) => entry.title === sessions.title);
      if (
        discovered.length !== 1
        || !SESSION_ID_PATTERN.test(discovered[0].id)
        || (sessions.parent !== null && sessions.parent !== discovered[0].id)
      ) throw new Error("session discovery mismatch");
      sessions.parent = discovered[0].id;
      stageRootIds = stageRoots.map(({ id }) => id);
      if ((sessions.observedRoots || []).some((id) => !stageRootIds.includes(id))) {
        cleanupFailed = true;
      }
      if ((sessions.observedChildren || []).some(({ parentId }) => !stageRootIds.includes(parentId))) {
        cleanupFailed = true;
      }
    } catch {
      cleanupFailed = true;
    }
  }
  const stageRootSet = new Set(stageRootIds);
  const ids = commandTrusted
    ? [
        ...[...new Set(sessions.children)].reverse(),
        ...stageRootIds.filter((id) => id !== sessions.parent).reverse(),
        ...(stageRootSet.has(sessions.parent) ? [sessions.parent] : []),
      ]
    : [];
  for (const sessionId of [...new Set(ids)]) {
    try {
      const result = await runProcess({
        command,
        args: ["--pure", "session", "delete", sessionId],
        cwd: stage.directory,
        env: environment,
        timeoutMs: 30_000,
        maxStdoutBytes: 64 * 1024,
        maxStderrBytes: 64 * 1024,
      });
      const deletionConfirmed = confirmsSessionDeletion(result?.stdout, sessionId)
        || confirmsSessionDeletion(result?.stderr, sessionId);
      if (result?.exitCode !== 0 || !deletionConfirmed) cleanupFailed = true;
    } catch {
      cleanupFailed = true;
    }
  }
  try {
    await closeHealerPreTestBroker(stage.healerPreTest);
  } catch {
    cleanupFailed = true;
  }
  try {
    await safeRemoveStage(stage);
  } catch {
    cleanupFailed = true;
  }
  return cleanupFailed
    ? runtimeError(
      503,
      commandTrusted
        ? "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED"
        : "GENERATION_TOOL_IDENTITY_CHANGED",
      commandTrusted
        ? "OpenCode session or staging cleanup could not be confirmed."
        : "The pinned OpenCode identity changed before cleanup.",
    )
    : null;
}

function parseRootSessionList(stdout) {
  const source = String(stdout || "").trim();
  if (!source) return [];
  let value;
  try {
    value = JSON.parse(source);
  } catch {
    throw new Error("invalid session list");
  }
  if (
    !Array.isArray(value)
    || value.some((entry) => (
      !hasRequiredKeys(entry, ["created", "directory", "id", "projectId", "title", "updated"])
      || !SESSION_ID_PATTERN.test(String(entry.id || ""))
      || typeof entry.title !== "string"
      || !Number.isFinite(entry.updated)
      || !Number.isFinite(entry.created)
      || typeof entry.projectId !== "string"
      || typeof entry.directory !== "string"
      || !path.isAbsolute(entry.directory)
    ))
  ) throw new Error("invalid session list");
  return value.map(({ created, directory, id, projectId, title, updated }) => ({
    created,
    directory,
    id,
    projectId,
    title,
    updated,
  }));
}

function createSessionTitle() {
  return `aiautotest-${randomBytes(24).toString("hex")}`;
}

function confirmsSessionDeletion(stdout, sessionId) {
  const value = stripAnsi(stdout).trim().replace(/\s+/g, " ");
  const escaped = escapeRegExp(sessionId);
  return new RegExp(`^(?:Deleted session ${escaped}|Session ${escaped} deleted(?: successfully)?)[.!]?$`, "i").test(value);
}

async function safeRemoveStage({ directory, stagingRoot }) {
  let info;
  try {
    info = await lstat(directory);
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
  if (
    !info.isDirectory()
    || info.isSymbolicLink()
    || !isStrictlyInside(stagingRoot, directory)
    || !pathEquals(await realpath(directory), directory)
  ) throw new Error("unsafe stage cleanup");
  await rm(directory, { recursive: true, force: false });
  try {
    await lstat(directory);
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
  throw new Error("stage survived cleanup");
}

function validateTranscriptReceipt({
  receipt,
  request,
  output,
  supported,
  expectedMcpSetupBinding,
  expectedStaticBindings,
}) {
  const expectedRoles = [
    "playwright-test-planner",
    "playwright-test-generator",
    "playwright-test-healer",
  ];
  const outputWithoutReceipt = isPlainObject(output)
    ? Object.fromEntries(Object.entries(output).filter(([key]) => key !== "transcriptReceipt"))
    : null;
  const expectedBindings = {
    inputDigest: request?.inputDigest,
    generationRequestDigest: digestGenerationRequest(request),
    outputDigest: digest(outputWithoutReceipt),
    ...expectedStaticBindings,
  };
  const currentMcpBindingRequired = expectedMcpSetupBinding !== undefined;
  if (
    !hasExactKeys(receipt, [
      "bindings", "digest", "generationEvidence", "protocols", "roles", "schemaVersion", "status", "transcriptDigest",
    ])
    || ![
      "intranet-opencode-transcript-receipt.v2",
      "intranet-opencode-transcript-receipt.v3",
      "intranet-opencode-transcript-receipt.v4",
    ].includes(receipt.schemaVersion)
    || (currentMcpBindingRequired
      && receipt.schemaVersion !== "intranet-opencode-transcript-receipt.v4")
    || receipt.status !== "passed"
    || !hasExactKeys(receipt.protocols, ["events", "export", "output", "roles"])
    || receipt.protocols.events !== supported.cliContractVersion
    || receipt.protocols.export !== supported.exportContractVersion
    || receipt.protocols.output !== supported.generationOutputProtocolVersion
    || receipt.protocols.roles !== supported.roleContractVersion
    || !hasExactKeys(receipt.bindings, [
      "combinationDigest", "configDigest", "generationRequestDigest", "inputDigest",
      "outputDigest", "profileDigest", "promptSetDigest", "roleContractDigest",
    ])
    || !Object.values(receipt.bindings).every((value) => SHA256_PATTERN.test(String(value || "")))
    || canonicalJson(receipt.bindings) !== canonicalJson(expectedBindings)
    || !validTranscriptReceiptRoles(receipt, expectedRoles)
    || !validReceiptGenerationEvidence(receipt.generationEvidence, outputWithoutReceipt, request, {
      expectedMcpSetupBinding,
      receiptSchemaVersion: receipt.schemaVersion,
    })
    || !validProvisionalReceiptBinding(receipt)
    || !SHA256_PATTERN.test(String(receipt.transcriptDigest || ""))
    || !SHA256_PATTERN.test(String(receipt.digest || ""))
  ) throw runtimeError(409, "GENERATION_TRANSCRIPT_RECEIPT_INVALID", "The OpenCode transcript receipt is invalid.");
  const { digest: claimedDigest, ...payload } = receipt;
  if (digest(payload) !== claimedDigest) {
    throw runtimeError(409, "GENERATION_TRANSCRIPT_RECEIPT_INVALID", "The OpenCode transcript receipt digest is invalid.");
  }
  return clone(receipt);
}

function validTranscriptReceiptRoles(receipt, expectedRoles) {
  if (!Array.isArray(receipt?.roles) || receipt.roles.length !== expectedRoles.length) return false;
  const legacy = receipt.schemaVersion === "intranet-opencode-transcript-receipt.v2";
  const current = [
    "intranet-opencode-transcript-receipt.v3",
    "intranet-opencode-transcript-receipt.v4",
  ].includes(receipt.schemaVersion);
  if (!legacy && !current) return false;
  return receipt.roles.every((conclusion, index) => {
    if (
      !hasExactKeys(conclusion, legacy
        ? ["role", "status"]
        : [
            "observedErrorToolPartCount", "provisionalErrorToolPartCount", "role", "status",
          ])
      || conclusion.role !== expectedRoles[index]
      || conclusion.status !== "passed"
    ) return false;
    if (legacy) return true;
    return Number.isSafeInteger(conclusion.observedErrorToolPartCount)
      && conclusion.observedErrorToolPartCount >= 0
      && Number.isSafeInteger(conclusion.provisionalErrorToolPartCount)
      && conclusion.provisionalErrorToolPartCount >= 0
      && conclusion.provisionalErrorToolPartCount <= conclusion.observedErrorToolPartCount
      && (index === 1 || conclusion.provisionalErrorToolPartCount === 0);
  });
}

function validProvisionalReceiptBinding(receipt) {
  if (![
    "intranet-opencode-transcript-receipt.v3",
    "intranet-opencode-transcript-receipt.v4",
  ].includes(receipt?.schemaVersion)) return true;
  const generatorConclusion = receipt.roles?.[1];
  if (generatorConclusion?.provisionalErrorToolPartCount === 0) return true;
  const checkpoint = receipt.generationEvidence?.generator?.checkpoint;
  const healer = receipt.generationEvidence?.healer;
  const officialValidation = healer?.officialValidation;
  return checkpoint?.sha256 === healer?.finalSpecDigest
    && healer?.finalSpecDigest === officialValidation?.specDigest
    && healer?.changedSpec === false
    && healer?.debugCount === 0
    && healer?.editCount === 0
    && officialValidation?.status === "passed"
    && officialValidation?.disposition === "executable";
}

function validReceiptGenerationEvidence(evidence, output, request, {
  expectedMcpSetupBinding,
  receiptSchemaVersion,
}) {
  const checkpoint = evidence?.generator?.checkpoint;
  const healer = evidence?.healer;
  const officialValidation = healer?.officialValidation;
  const v4 = receiptSchemaVersion === "intranet-opencode-transcript-receipt.v4";
  let expectedSetupBinding = null;
  if (v4) {
    try {
      expectedSetupBinding = createMcpSetupBinding({
        ...expectedMcpSetupBinding,
        planDigest: rawDigest(String(output?.plan?.content || "")),
      });
    } catch {
      return false;
    }
  }
  if (
    !hasExactKeys(evidence, ["generator", "healer", "planner", "schemaVersion"])
    || evidence.schemaVersion !== (v4
      ? "intranet-opencode-generation-evidence.v4"
      : "intranet-opencode-generation-evidence.v3")
    || !hasExactKeys(evidence.planner, ["planDigest", "saveInputDigest"])
    || !hasExactKeys(evidence.generator, v4
      ? ["checkpoint", "planDigest", "setupBinding"]
      : ["checkpoint", "planDigest"])
    || (v4 && (
      !validMcpSetupBinding(evidence.generator.setupBinding)
      || canonicalJson(evidence.generator.setupBinding) !== canonicalJson(expectedSetupBinding)
    ))
    || !hasExactKeys(checkpoint, ["content", "path", "sha256"])
    || !hasExactKeys(healer, [
      "changedSpec", "debugCount", "editCount", "finalSpecDigest", "lastMcpRunInputDigest",
      "officialValidation",
    ])
    || !Object.values(evidence.planner).every((value) => SHA256_PATTERN.test(String(value || "")))
    || !SHA256_PATTERN.test(String(evidence.generator.planDigest || ""))
    || checkpoint.path !== output?.spec?.path
    || typeof checkpoint.content !== "string"
    || Buffer.byteLength(checkpoint.content, "utf8") === 0
    || Buffer.byteLength(checkpoint.content, "utf8") > 1024 * 1024
    || checkpoint.sha256 !== rawDigest(checkpoint.content)
    || typeof healer.changedSpec !== "boolean"
    || !Number.isSafeInteger(healer.debugCount)
    || healer.debugCount < 0
    || !Number.isSafeInteger(healer.editCount)
    || healer.editCount < 0
    || healer.finalSpecDigest !== rawDigest(String(output?.spec?.content || ""))
    || healer.changedSpec !== (checkpoint.content !== output?.spec?.content)
    || !SHA256_PATTERN.test(String(healer.lastMcpRunInputDigest || ""))
    || !validOfficialPlaywrightValidationReceipt(officialValidation, {
      expectedDisposition: expectedGenerationExecutionDisposition({
        healer,
        specContent: output?.spec?.content,
      }),
      expectedEnabledRecordCount: Array.isArray(request?.frozenInput?.dataset?.records)
        ? request.frozenInput.dataset.records.filter((record) => record?.enabled !== false).length
        : undefined,
      specContent: output?.spec?.content,
    })
    || evidence.planner.planDigest !== rawDigest(String(output?.plan?.content || ""))
    || evidence.generator.planDigest !== rawDigest(String(output?.plan?.content || ""))
  ) return false;
  return true;
}

function validOfficialPlaywrightValidationReceipt(receipt, {
  expectedDisposition,
  expectedEnabledRecordCount,
  specContent,
}) {
  if (
    !hasExactKeys(receipt, [
      "disposition", "enabledRecordCount", "expectedStatusCounts", "globalErrorCount", "project",
      "outputDirectory", "reason", "reportDigest", "resultCount", "resultStatusCounts", "retryCount", "schemaVersion",
      "specDigest", "stats", "status", "statusAnnotationTestCounts", "testCount",
    ])
    || receipt.schemaVersion !== "intranet-playwright-json-validation-receipt.v2"
    || receipt.project !== PROJECT_NAME
    || receipt.outputDirectory !== "test-results"
    || !["enabledRecordCount", "globalErrorCount", "resultCount", "retryCount", "testCount"].every((key) => (
      Number.isSafeInteger(receipt[key]) && receipt[key] >= 0
    ))
    || receipt.enabledRecordCount < 1
    || (Number.isSafeInteger(expectedEnabledRecordCount)
      && receipt.enabledRecordCount !== expectedEnabledRecordCount)
    || receipt.testCount !== receipt.enabledRecordCount
    || receipt.resultCount !== receipt.enabledRecordCount
    || receipt.retryCount !== 0
    || receipt.globalErrorCount !== 0
    || !hasExactKeys(receipt.stats, ["expected", "flaky", "skipped", "unexpected"])
    || !hasExactKeys(receipt.expectedStatusCounts, ["passed", "skipped"])
    || !hasExactKeys(receipt.resultStatusCounts, ["passed", "skipped"])
    || !hasExactKeys(receipt.statusAnnotationTestCounts, ["fail", "fixme", "skip"])
    || ![
      ...Object.values(receipt.stats),
      ...Object.values(receipt.expectedStatusCounts),
      ...Object.values(receipt.resultStatusCounts),
      ...Object.values(receipt.statusAnnotationTestCounts),
    ].every((value) => Number.isSafeInteger(value) && value >= 0)
    || receipt.stats.unexpected !== 0
    || receipt.stats.flaky !== 0
    || receipt.statusAnnotationTestCounts.fail !== 0
    || receipt.statusAnnotationTestCounts.skip !== 0
    || (typeof specContent === "string" && !expectedDisposition)
    || !SHA256_PATTERN.test(String(receipt.reportDigest || ""))
    || !SHA256_PATTERN.test(String(receipt.specDigest || ""))
    || (typeof specContent === "string" && receipt.specDigest !== rawDigest(specContent))
    || (expectedDisposition && (
      receipt.disposition !== expectedDisposition.status
      || receipt.reason !== expectedDisposition.reason
    ))
  ) return false;
  if (receipt.disposition === "executable") {
    return receipt.status === "passed"
      && receipt.reason === null
      && receipt.stats.expected === receipt.enabledRecordCount
      && receipt.stats.skipped === 0
      && receipt.expectedStatusCounts.passed === receipt.enabledRecordCount
      && receipt.expectedStatusCounts.skipped === 0
      && receipt.resultStatusCounts.passed === receipt.enabledRecordCount
      && receipt.resultStatusCounts.skipped === 0
      && receipt.statusAnnotationTestCounts.fixme === 0;
  }
  if (receipt.disposition === "non-executing") {
    return receipt.status === "non-executing"
      && receipt.reason === "HEALER_FIXME"
      && receipt.stats.expected === 0
      && receipt.stats.skipped === receipt.enabledRecordCount
      && receipt.expectedStatusCounts.passed === 0
      && receipt.expectedStatusCounts.skipped === receipt.enabledRecordCount
      && receipt.resultStatusCounts.passed === 0
      && receipt.resultStatusCounts.skipped === receipt.enabledRecordCount
      && receipt.statusAnnotationTestCounts.fixme === receipt.enabledRecordCount;
  }
  return false;
}

function expectedGenerationExecutionDisposition({ healer, specContent }) {
  if (typeof specContent !== "string") return null;
  try {
    return classifyGenerationSpecExecution(specContent, {
      healerCompleted: true,
      healerFixmeProvenance: Boolean(
        healer?.changedSpec
        && healer.debugCount > 0
        && healer.editCount > 0
      ),
    });
  } catch {
    return null;
  }
}

async function readRegularFile(filePath, { blockerCode, maxBytes, requirePathIdentity }) {
  let handle;
  try {
    if (isRawWindowsDeviceOrUncPath(filePath)) throw new Error("unsafe raw Windows path");
    const resolved = path.resolve(filePath);
    if (!isSafeAbsolutePath(resolved)) throw new Error("unsafe file path syntax");
    const pathInfo = await lstat(resolved);
    if (!pathInfo.isFile() || pathInfo.isSymbolicLink() || pathInfo.nlink !== 1) {
      throw new Error("not a single-link regular file");
    }
    handle = await open(resolved, "r");
    const info = await handle.stat();
    if (!info.isFile() || info.nlink !== 1 || info.size <= 0 || info.size > maxBytes) {
      throw new Error("not a bounded regular file");
    }
    if (!sameStableFileSnapshot(pathInfo, info)) throw new Error("file changed before open");
    if (requirePathIdentity && !pathEquals(await realpath(resolved), resolved)) {
      throw new Error("file path is redirected");
    }
    const bytes = await readFileHandleExactly(handle, info.size);
    const middle = await handle.stat();
    const second = await readFileHandleExactly(handle, info.size);
    const after = await handle.stat();
    const finalPath = await lstat(resolved);
    if (
      !sameStableFileSnapshot(info, middle)
      || !sameStableFileSnapshot(info, after)
      || !sameStableFileSnapshot(info, finalPath)
      || finalPath.nlink !== 1
      || finalPath.isSymbolicLink()
      || !pathEquals(await realpath(resolved), resolved)
      || !bytes.equals(second)
    ) throw new Error("file changed while reading");
    return bytes;
  } catch {
    throw blocker(blockerCode);
  } finally {
    await handle?.close().catch(() => {});
  }
}

function validIdentityLinkCount(info, hardLinkPeerPath, allowMultipleHardLinks = false) {
  return Number.isSafeInteger(info.nlink)
    && (allowMultipleHardLinks
      ? info.nlink >= 1
      : hardLinkPeerPath === null ? info.nlink === 1 : info.nlink === 2);
}

async function inspectExactHardLinkPair(filePath, peerPath) {
  const resolved = resolveSafeLocalIdentityPath(filePath);
  const resolvedPeer = resolveSafeLocalIdentityPath(peerPath);
  if (
    pathEquals(resolved, resolvedPeer)
  ) throw new Error("unsafe identity hardlink path");
  const [info, peerInfo] = await Promise.all([
    lstat(resolved, { bigint: true }),
    lstat(resolvedPeer, { bigint: true }),
  ]);
  if (
    !info.isFile()
    || info.isSymbolicLink()
    || !peerInfo.isFile()
    || peerInfo.isSymbolicLink()
    || info.nlink !== 2n
    || peerInfo.nlink !== 2n
    || info.dev !== peerInfo.dev
    || info.ino !== peerInfo.ino
    || info.size !== peerInfo.size
    || !pathEquals(await realpath(resolved), resolved)
    || !pathEquals(await realpath(resolvedPeer), resolvedPeer)
  ) throw new Error("identity hardlink peer mismatch");
  return Object.freeze({
    dev: info.dev,
    ino: info.ino,
    size: info.size,
    nlink: info.nlink,
    mtimeNs: info.mtimeNs,
    ctimeNs: info.ctimeNs,
  });
}

function sameHardLinkPairSnapshot(left, right) {
  return left?.dev === right?.dev
    && left?.ino === right?.ino
    && left?.size === right?.size
    && left?.nlink === right?.nlink
    && left?.mtimeNs === right?.mtimeNs
    && left?.ctimeNs === right?.ctimeNs;
}

async function hashFileHandleExactly(handle, size) {
  const chunk = Buffer.allocUnsafe(Math.min(size, 256 * 1024));
  const hash = createHash("sha256");
  let position = 0;
  while (position < size) {
    const length = Math.min(chunk.length, size - position);
    const { bytesRead } = await handle.read(chunk, 0, length, position);
    if (bytesRead < 1) throw new Error("short file read");
    hash.update(chunk.subarray(0, bytesRead));
    position += bytesRead;
  }
  return hash.digest("hex");
}

async function readFileHandleExactly(handle, size) {
  const bytes = Buffer.alloc(size);
  let offset = 0;
  while (offset < bytes.length) {
    const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
    if (bytesRead < 1) throw new Error("short file read");
    offset += bytesRead;
  }
  return bytes;
}

function sameStableFileIdentity(left, right) {
  return left.dev === right.dev && left.ino === right.ino;
}

function sameStableFileSnapshot(left, right) {
  return sameStableFileIdentity(left, right)
    && left.size === right.size
    && left.mtimeMs === right.mtimeMs
    && left.ctimeMs === right.ctimeMs
    && left.nlink === right.nlink;
}

function isRawWindowsDeviceOrUncPath(value) {
  const source = String(value || "");
  return /^(?:\\\\|\/\/)/u.test(source)
    || /^(?:\\\\[?.]\\|\\[?.]\\)/u.test(source)
    || /(?:^|[\\/])GLOBALROOT(?:[\\/]|$)/iu.test(source);
}

function resolveSafeLocalIdentityPath(filePath) {
  if (typeof filePath !== "string" || !filePath || isRawWindowsDeviceOrUncPath(filePath)) {
    throw new Error("unsafe raw Windows path");
  }
  const resolved = path.resolve(filePath);
  if (isRawWindowsDeviceOrUncPath(resolved) || !isSafeAbsolutePath(resolved)) {
    throw new Error("unsafe file path syntax");
  }
  return resolved;
}

function isSafeOpenCodeProviderSelection(value) {
  return isSafeOpenCodeSelectionToken(value, OPENCODE_MODEL_SELECTION_MAX_BYTES)
    && !value.includes("/");
}

function isSafeOpenCodeModelSelection(value) {
  if (!isSafeOpenCodeSelectionToken(value, OPENCODE_MODEL_SELECTION_MAX_BYTES)) return false;
  const segments = value.split("/");
  return segments.length >= 2
    && segments.every((segment) => segment && segment !== "." && segment !== "..")
    && isSafeOpenCodeProviderSelection(segments[0]);
}

function isSafeOpenCodeVariantSelection(value) {
  return isSafeOpenCodeSelectionToken(value, OPENCODE_VARIANT_SELECTION_MAX_BYTES);
}

function isSafeOpenCodeSelectionToken(value, maxBytes) {
  return typeof value === "string"
    && value.length > 0
    && value === value.trim()
    && Buffer.byteLength(value, "utf8") <= maxBytes
    && !value.startsWith("-")
    && !/[\s\p{Cc}\p{Zl}\p{Zp}]/u.test(value);
}

function parseNodeVersion(stdout) {
  return String(stdout || "").trim().match(/^v(\d+\.\d+\.\d+)$/)?.[1] || "";
}

function parsePlaywrightVersion(stdout) {
  return String(stdout || "").trim().match(/^Version\s+(\d+\.\d+\.\d+)$/)?.[1] || "";
}

function validTargetRef(value) {
  return hasExactKeys(value, ["id", "kind"])
    && SAFE_IDENTIFIER_PATTERN.test(String(value.id || ""))
    && SAFE_IDENTIFIER_PATTERN.test(String(value.kind || ""));
}

function isForbiddenTargetEnvRef(value) {
  const key = String(value || "").toUpperCase();
  return key.startsWith("OPENCODE_")
    || key.startsWith("AIAUTOTEST_")
    || SAFE_CHILD_ENV_KEYS.has(key)
    || ["BUN_OPTIONS", "NODE_OPTIONS", "NODE_PATH"].includes(key);
}

function captureEnvironment(env) {
  const entries = Object.entries(env)
    .filter(([key, value]) => typeof key === "string" && typeof value === "string")
    .sort(([left], [right]) => left.localeCompare(right, "en"));
  return Object.freeze(Object.fromEntries(entries));
}

function captureSimpleEnvironment(env) {
  const entries = [];
  const inheritProxyEnvironment = env[PROXY_ENVIRONMENT_AUTHORIZATION] === "1";
  for (const key of Object.keys(env).sort((left, right) => left.localeCompare(right, "en"))) {
    const normalizedKey = key.toUpperCase();
    if (
      !SIMPLE_RUNTIME_ENV_KEYS.has(normalizedKey)
      && !(inheritProxyEnvironment && PROXY_ENVIRONMENT_KEYS.has(normalizedKey))
    ) continue;
    const value = env[key];
    if (typeof value === "string") entries.push([key, value]);
  }
  return Object.freeze(Object.fromEntries(entries));
}

function isPlaceholder(value) {
  return PLACEHOLDER_VALUES.has(String(value ?? "").trim().toLowerCase());
}

function omitDigest(value) {
  const { digest: _ignored, ...payload } = value;
  return payload;
}

function normalizeConfiguredToolName(name) {
  return String(name).replaceAll("*", "_");
}

function normalizeText(value) {
  return String(value).replace(/\r\n?/g, "\n");
}

function stripAnsi(value) {
  return String(value || "").replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, "");
}

function isSafeRelativePath(filePath) {
  const normalized = String(filePath || "").replaceAll("\\", "/");
  return Boolean(normalized)
    && normalized.length <= 240
    && normalized === filePath
    && !normalized.startsWith("/")
    && !/^[a-zA-Z]:\//.test(normalized)
    && normalized.split("/").every(isSafePathSegment);
}

function isSafeAbsolutePath(filePath) {
  if (!path.isAbsolute(filePath) || /[\u0000-\u001f]/u.test(filePath)) return false;
  const root = path.parse(filePath).root;
  const relative = path.relative(root, filePath).replaceAll("\\", "/");
  return Boolean(relative) && relative.split("/").every(isSafePathSegment);
}

function isSafePathSegment(segment) {
  if (
    !segment
    || segment === "."
    || segment === ".."
    || segment !== segment.normalize("NFC")
    || /[<>:"|?*\u0000-\u001f]/u.test(segment)
    || /[. ]$/u.test(segment)
  ) return false;
  const stem = segment.split(".")[0].toLowerCase();
  return !/^(?:aux|clock\$|com[1-9]|con|conin\$|conout\$|lpt[1-9]|nul|prn)$/u.test(stem);
}

function assertInside(root, candidate) {
  if (!isStrictlyInside(root, candidate)) {
    throw runtimeError(409, "GENERATION_STAGING_PATH_INVALID", "The generation staging path is invalid.");
  }
}

function isStrictlyInside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return Boolean(relative)
    && relative !== ".."
    && !relative.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relative);
}

function isInsideOrSame(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === "" || (
    relative !== ".."
    && !relative.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relative)
  );
}

function pathEquals(left, right) {
  const normalize = (value) => {
    const resolved = path.resolve(value);
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(left) === normalize(right);
}

function blocker(code) {
  const error = new Error("The installed OpenCode runtime is not ready.");
  error.blockerCode = code;
  return error;
}

function capabilityUnsupported(missingCapabilities, { verifiedCapabilities = [] } = {}) {
  const allowed = new Set(OPENCODE_REQUIRED_CAPABILITIES);
  const missing = [...new Set(missingCapabilities || [])].filter((id) => allowed.has(id));
  const error = blocker("GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED");
  error.missingCapabilities = missing;
  error.verifiedCapabilities = OPENCODE_REQUIRED_CAPABILITIES.filter((id) => (
    verifiedCapabilities.includes(id) && !missing.includes(id)
  ));
  return error;
}

function runtimeError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function retainSecondaryFailure(primaryError, secondaryError) {
  if (!primaryError) return secondaryError;
  const secondaryCode = String(secondaryError?.code || "");
  if (!SAFE_GENERATION_SECONDARY_FAILURE_CODES.has(secondaryCode)) return primaryError;
  const existingDetails = isPlainObject(primaryError.details) ? primaryError.details : {};
  const existingCodes = Array.isArray(existingDetails.secondaryFailureCodes)
    ? existingDetails.secondaryFailureCodes.filter((code) => (
        SAFE_GENERATION_SECONDARY_FAILURE_CODES.has(code)
      ))
    : [];
  primaryError.details = {
    ...existingDetails,
    secondaryFailureCodes: [...new Set([...existingCodes, secondaryCode])],
  };
  return primaryError;
}

function createDoctorLease(now) {
  let verifiedMs;
  try {
    const value = now();
    verifiedMs = Date.parse(value);
    if (!Number.isFinite(verifiedMs) || new Date(verifiedMs).toISOString() !== value) {
      throw new Error("invalid clock");
    }
  } catch {
    throw blocker("GENERATION_DOCTOR_CLOCK_INVALID");
  }
  return Object.freeze({
    verifiedAt: new Date(verifiedMs).toISOString(),
    expiresAt: new Date(verifiedMs + DOCTOR_TTL_MS).toISOString(),
    verifiedMs,
    expiresMs: verifiedMs + DOCTOR_TTL_MS,
  });
}

function readCurrentTime(now) {
  try {
    const value = now();
    const milliseconds = Date.parse(value);
    if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString() !== value) {
      throw new Error("invalid clock");
    }
    return milliseconds;
  } catch {
    return null;
  }
}

function assertDoctorLeaseFresh({ doctorLease, now }) {
  const current = readCurrentTime(now);
  if (current === null || current < doctorLease.verifiedMs || current >= doctorLease.expiresMs) {
    throw configurationBlocked(["GENERATION_DOCTOR_RECEIPT_EXPIRED"]);
  }
}

function diagnosisForLease({ diagnosis, doctorLease, now }) {
  const current = readCurrentTime(now);
  if (current !== null && current >= doctorLease.verifiedMs && current < doctorLease.expiresMs) {
    return clone(diagnosis);
  }
  return {
    ...clone(diagnosis),
    ready: false,
    blockers: ["GENERATION_DOCTOR_RECEIPT_EXPIRED"],
    doctorReceipt: null,
    compatibility: {
      ...clone(diagnosis.compatibility),
      status: "revalidation-required",
    },
  };
}

function publicCombination(value) {
  return {
    openCodeCapabilityContractId: String(value.openCodeCapabilityContractId || ""),
    openCodeCapabilityContractDigest: String(value.openCodeCapabilityContractDigest || ""),
    nodeVersion: String(value.nodeVersion || ""),
    playwrightVersion: String(value.playwrightVersion || ""),
    provider: String(value.provider || ""),
    model: String(value.model || ""),
    cliContractVersion: String(value.cliContractVersion || ""),
    exportContractVersion: String(value.exportContractVersion || ""),
    generationOutputProtocolVersion: String(value.generationOutputProtocolVersion || ""),
    roleContractVersion: String(value.roleContractVersion || ""),
    promptPolicyVersion: String(value.promptPolicyVersion || ""),
  };
}

function openCodeCompatibility({
  status,
  supported,
  tooling,
  verifiedCapabilities,
  missingCapabilities,
}) {
  const verified = new Set(verifiedCapabilities || []);
  const missing = new Set(missingCapabilities || []);
  return {
    status,
    toolAvailable: true,
    toolStatus: "available",
    executablePath: String(tooling.cli.commandPath || ""),
    contractId: OPENCODE_CAPABILITY_CONTRACT_ID,
    contractDigest: OPENCODE_CAPABILITY_CONTRACT_DIGEST,
    verifiedCapabilities: OPENCODE_REQUIRED_CAPABILITIES.filter((id) => verified.has(id)),
    deferredCapabilities: clone(OPENCODE_DEFERRED_CAPABILITIES),
    missingCapabilities: OPENCODE_CAPABILITY_DEFINITIONS
      .filter(({ id }) => missing.has(id))
      .map(({ id, label, recoveryAction }) => ({ id, label, recoveryAction })),
  };
}

function unverifiedOpenCodeCompatibility(env) {
  const configured = String(env?.[CLI_PATH_ENV] || "").trim();
  const executablePath = (
    configured
    && !configured.includes("\0")
    && path.isAbsolute(configured)
    && path.extname(configured).toLowerCase() === ".exe"
    && !isRawWindowsDeviceOrUncPath(configured)
  ) ? configured : "";
  return {
    status: "revalidation-required",
    toolAvailable: false,
    toolStatus: "unavailable",
    executablePath,
    contractId: OPENCODE_CAPABILITY_CONTRACT_ID,
    contractDigest: OPENCODE_CAPABILITY_CONTRACT_DIGEST,
    verifiedCapabilities: [],
    deferredCapabilities: clone(OPENCODE_DEFERRED_CAPABILITIES),
    missingCapabilities: [],
  };
}

function configurationBlocked(blockers) {
  const error = new Error("The installed OpenCode runtime is not ready.");
  error.status = 409;
  error.code = "GENERATION_CONFIGURATION_BLOCKED";
  error.details = { blockers: [...blockers] };
  return error;
}

function hasExactKeys(value, keys) {
  return isPlainObject(value)
    && canonicalJson(Object.keys(value).sort()) === canonicalJson([...keys].sort());
}

function hasRequiredKeys(value, keys) {
  return isPlainObject(value) && keys.every((key) => Object.hasOwn(value, key));
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function clone(value) {
  return structuredClone(value);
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

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
