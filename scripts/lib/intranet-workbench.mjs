import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

import {
  classifyGenerationSpecExecution,
  containsPlaywrightFixme,
  deriveExpectedMcpSetupBinding,
  normalizeGenerationSpecStaticBlockers,
  resolveDoctorCapabilityBindingDigest,
  validateGenerationPlanContent,
  validateGenerationSensitiveContent,
  validateGenerationTranscriptReceipt,
} from "./intranet-opencode-generation.mjs";

const STATE_VERSION = 4;
const MCP_SETUP_BINDING_PROMPT_POLICIES = new Set(["target-independent-official-v8"]);
const RUNNER_RESULT_SCHEMA_VERSION = "intranet-playwright-runner-result.v2";
const RUN_CLASSIFICATION_POLICY_VERSION = "intranet-run-classification.v2";
const ARTIFACT_RETENTION_POLICY_ID = "NFR-014";
const ARTIFACT_RETENTION_POLICY_VERSION = 1;
const ARTIFACT_RETENTION_DAYS_BY_KIND = Object.freeze({
  "playwright-json": 180,
  "html-report": 180,
  "html-resource": 180,
  "html-report-data": 30,
  "test-attachment": 30,
  "process-log": 30,
});
const DATASET_LIMITS = Object.freeze({
  bytes: 256 * 1024,
  records: 200,
  depth: 12,
  leaves: 2_000,
});
const DANGEROUS_JSON_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const GENERATION_COMPATIBILITY_STATUSES = new Set([
  "compatible",
  "revalidation-required",
  "unsupported",
]);
const SAFE_GENERATION_TOOL_PREDICATES = new Set([
  "GENERATOR_CHECKPOINT_STATIC_INVALID",
  "HEALER_FINAL_STATIC_INVALID",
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
  "TOOL_STRUCTURE_INVALID",
  "TOOL_SESSION_MISMATCH",
  "TOOL_NAME_INVALID",
  "TOOL_STATE_INVALID",
  "TOOL_STATUS_INVALID",
  "TOOL_INPUT_INVALID",
  "TOOL_ERROR_INVALID",
  "TOOL_ID_DUPLICATE",
  "TOOL_MESSAGE_MISMATCH",
  "TOOL_STATE_NOT_SETTLED",
  "TOOL_STATE_ERROR",
  "WRITE_COUNT_INVALID",
  "WRITE_INPUT_INVALID",
  "WRITE_NOT_LAST",
]);
const SAFE_GENERATION_TOOL_CLASSES = new Set([
  "setup",
  "browser-navigation",
  "browser-action",
  "browser-observation",
  "browser-assertion",
  "plan-save",
  "file-read",
  "generator-log",
  "generator-write",
  "test-run",
  "test-debug",
  "file-edit",
  "unknown-allowed",
]);
const SAFE_GENERATION_ERROR_CLASSES = new Set([
  "target-bootstrap",
  "navigation-unreachable",
  "navigation-invalid",
  "assertion-not-satisfied",
  "timeout",
  "write-failed",
  "test-failed",
  "tool-execution",
  "static-validation",
]);
const SAFE_GENERATION_SECONDARY_FAILURE_CODES = new Set([
  "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
  "GENERATION_TOOL_IDENTITY_CHANGED",
]);
const SAFE_GENERATION_TIMEOUT_STAGES = new Set([
  "final-playwright-validation",
  "next-role-budget",
  "parent-continuity-export",
  "role-run",
  "role-transcript-export",
  "role-transcript-settle",
]);
const SAFE_OFFICIAL_VALIDATION_PROCESS_OUTCOMES = new Set([
  "exit-nonzero",
  "exit-zero",
  "other-managed-failure",
  "spawn-failed",
]);
const SAFE_OFFICIAL_VALIDATION_REPORT_OUTCOMES = new Set(["absent", "invalid"]);
const SAFE_OFFICIAL_VALIDATION_STDOUT_BYTES = 8 * 1024 * 1024;
const SAFE_OFFICIAL_VALIDATION_STDERR_BYTES = 1024 * 1024;
const SAFE_ROLE_TOOL_FAILURE_ATTEMPT_LIMIT = 6;
const SAFE_ROLE_TOOL_FAILURE_ROLE_ATTEMPT_LIMIT = 4;
const GENERATION_CAPABILITY_DETAILS = Object.freeze({
  "cli.direct-spawn": Object.freeze({
    label: "The native OpenCode executable can be spawned directly",
    recoveryAction: "Select a native OpenCode executable that can be spawned directly, then re-run compatibility verification.",
  }),
  "cli.required-command-arguments": Object.freeze({
    label: "Required OpenCode commands and argument shapes are supported",
    recoveryAction: "Install or select an OpenCode CLI that supports the required commands and arguments, then re-run compatibility verification.",
  }),
  "cli.debug-config-json": Object.freeze({
    label: "Debug configuration is valid JSON",
    recoveryAction: "Install or select an OpenCode CLI that emits the required debug configuration JSON, then re-run compatibility verification.",
  }),
  "cli.session-list-json": Object.freeze({
    label: "Session listings are valid JSON",
    recoveryAction: "Install or select an OpenCode CLI that supports JSON session listings, then re-run compatibility verification.",
  }),
  "cli.session-delete": Object.freeze({
    label: "Isolated sessions can be deleted",
    recoveryAction: "Install or select an OpenCode CLI that supports isolated session deletion, then re-run compatibility verification.",
  }),
  "cli.export-session-json": Object.freeze({
    label: "Exported sessions are valid JSON transcripts",
    recoveryAction: "Install or select an OpenCode CLI that supports JSON session export, then re-run compatibility verification.",
  }),
  "config.pure-isolation": Object.freeze({
    label: "Pure-mode configuration remains isolated",
    recoveryAction: "Restore OpenCode pure-mode configuration isolation, then re-run compatibility verification.",
  }),
  "config.permission-agent-options": Object.freeze({
    label: "Permission and agent options match the reviewed contract",
    recoveryAction: "Select an OpenCode CLI with the required permission and agent options, then re-run compatibility verification.",
  }),
  "events.generation-jsonl": Object.freeze({
    label: "Generation events follow the reviewed JSONL protocol",
    recoveryAction: "Select an OpenCode CLI with the required Generation JSONL protocol, then re-run compatibility verification.",
  }),
  "generation.command-subtask-v1": Object.freeze({
    label: "A governed OpenCode command can run through a model-backed subtask",
    recoveryAction: "Select an OpenCode CLI with command, subtask, session export, and selected-model support, then re-run compatibility verification.",
  }),
  "transcript.export-envelope": Object.freeze({
    label: "Exported transcripts use the reviewed envelope",
    recoveryAction: "Select an OpenCode CLI with the required transcript export envelope, then re-run compatibility verification.",
  }),
  "generation.role-output-v2": Object.freeze({
    label: "Generation role output follows the reviewed protocol",
    recoveryAction: "Run the explicitly authorized Generation preflight to verify role output before generating a candidate.",
  }),
  "transcript.role-tool-contract": Object.freeze({
    label: "Transcript role and tool evidence follows the reviewed contract",
    recoveryAction: "Run the explicitly authorized Generation preflight to verify role and tool evidence before generating a candidate.",
  }),
});

function publicGenerationCompatibility(diagnosis, blockers) {
  const source = diagnosis?.compatibility || diagnosis?.openCodeCompatibility || {};
  const missingCapabilities = normalizeMissingGenerationCapabilities(
    source.missingCapabilities || diagnosis?.missingCapabilities || [],
  );
  const blockerSet = new Set(blockers);
  const explicitlyUnsupported = blockerSet.has("GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED")
    || missingCapabilities.length > 0;
  const explicitStatus = GENERATION_COMPATIBILITY_STATUSES.has(source.status)
    ? source.status
    : null;
  const status = explicitlyUnsupported
    ? "unsupported"
    : explicitStatus || (diagnosis?.doctorReceipt ? "compatible" : "revalidation-required");
  const executablePath = safeGenerationExecutablePath(
    source.executablePath
      ?? diagnosis?.openCodeExecutablePath
      ?? diagnosis?.cliIdentity?.commandPath
      ?? diagnosis?.tooling?.cli?.commandPath,
  );
  const contractId = safeGenerationDiagnosticToken(
    source.contractId ?? diagnosis?.capabilityContractId,
  );
  const toolAvailable = typeof source.toolAvailable === "boolean"
    ? source.toolAvailable
    : typeof diagnosis?.toolAvailable === "boolean"
      ? diagnosis.toolAvailable
      : Boolean(diagnosis?.doctorReceipt);
  const toolStatus = ["available", "unavailable"].includes(source.toolStatus)
    ? source.toolStatus
    : ["available", "unavailable"].includes(diagnosis?.toolStatus)
      ? diagnosis.toolStatus
      : toolAvailable ? "available" : "unavailable";
  const contractDigest = typeof source.contractDigest === "string"
    && /^[a-f0-9]{64}$/u.test(source.contractDigest)
    ? source.contractDigest
    : null;
  return {
    status,
    toolAvailable,
    toolStatus,
    executablePath,
    contractId,
    contractDigest,
    verifiedCapabilities: normalizeGenerationCapabilityIds(source.verifiedCapabilities),
    deferredCapabilities: normalizeGenerationCapabilityIds(source.deferredCapabilities),
    missingCapabilities,
  };
}

function publicGenerationProfileBinding(diagnosis, blockers, profiles, availableProfileCount = profiles.length) {
  const source = diagnosis?.profileBinding || {};
  let passedToService = typeof source.passedToService === "boolean"
    ? source.passedToService
    : null;
  if (passedToService === null && blockers.includes("GENERATION_PROFILE_PATH_MISSING")) {
    passedToService = false;
  } else if (passedToService === null && (
    profiles.length > 0
    || availableProfileCount > 0
    || diagnosis?.combination
    || blockers.some((code) => code.startsWith("GENERATION_PROFILE_") && code !== "GENERATION_PROFILE_PATH_MISSING")
  )) {
    passedToService = true;
  }
  const loaded = typeof source.loaded === "boolean" ? source.loaded : availableProfileCount > 0;
  return { passedToService, loaded };
}

function publicGenerationTargetConfiguration(value) {
  if (
    !isPlainObject(value)
    || Object.keys(value).sort().join("\n") !== ["baseUrl", "editable", "persistence", "targetClass"].join("\n")
  ) {
    return null;
  }
  if (["runtime-configurable", "neutral-loopback"].includes(value.targetClass)) {
    if (
      value.editable !== true
      || value.persistence !== "service-session"
      || (value.baseUrl !== null && typeof value.baseUrl !== "string")
    ) return null;
    if (value.baseUrl === null) {
      return {
        targetClass: value.targetClass,
        editable: true,
        persistence: value.persistence,
        baseUrl: null,
      };
    }
    let parsed;
    try {
      parsed = new URL(value.baseUrl);
    } catch {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (
      value.editable !== true
      || value.persistence !== "service-session"
      || !["http:", "https:"].includes(parsed.protocol)
      || (value.targetClass === "neutral-loopback"
        && !["127.0.0.1", "::1", "localhost"].includes(hostname))
      || parsed.username
      || parsed.password
      || parsed.search
      || parsed.hash
    ) return null;
    return {
      targetClass: value.targetClass,
      editable: true,
      persistence: value.persistence,
      baseUrl: value.baseUrl,
    };
  }
  if (
    value.targetClass !== "reviewed-intranet"
    || value.editable !== false
    || value.persistence !== "sealed-profile"
    || value.baseUrl !== null
  ) return null;
  return {
    targetClass: value.targetClass,
    editable: false,
    persistence: value.persistence,
    baseUrl: null,
  };
}

function publicGenerationRecoveryActions({ compatibility, profileBinding, projectBinding }) {
  const actions = [];
  if (projectBinding && !projectBinding.matched && projectBinding.recommendedProjectId) {
    actions.push({
      id: "select-generation-project",
      label: "Switch the local workbench to the project bound by the sealed Generation profile.",
    });
  }
  if (profileBinding.passedToService === false) {
    actions.push({
      id: "provide-generation-profile",
      label: "Pass the sealed Generation profile to the service and restart it.",
    });
  } else if (!profileBinding.loaded) {
    actions.push({
      id: "verify-generation-profile",
      label: "Verify and seal the Generation profile, restart the service, then refresh readiness.",
    });
  }
  if (compatibility.status === "unsupported") {
    actions.push({
      id: "select-compatible-opencode",
      label: "Select an OpenCode CLI that satisfies every required capability.",
    });
  } else if (compatibility.status === "revalidation-required") {
    actions.push({
      id: "revalidate-opencode-capabilities",
      label: "Re-run local OpenCode compatibility verification before Generation.",
    });
  }
  actions.push({
    id: "refresh-readiness",
    label: "Refresh local readiness without contacting a model.",
  });
  return actions;
}

function normalizeMissingGenerationCapabilities(values) {
  if (!Array.isArray(values)) return [];
  const seen = new Set();
  const normalized = [];
  for (const value of values) {
    const id = safeGenerationDiagnosticToken(
      typeof value === "string" ? value : value?.id,
    );
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const details = GENERATION_CAPABILITY_DETAILS[id] || {
      label: `Required OpenCode capability: ${id}`,
      recoveryAction: "Select an OpenCode CLI that supports this capability, then re-run compatibility verification.",
    };
    normalized.push({ id, ...details });
  }
  return normalized.sort((left, right) => left.id.localeCompare(right.id));
}

function normalizeGenerationCapabilityIds(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map(safeGenerationDiagnosticToken).filter(Boolean))].sort();
}

function safeGenerationDiagnosticToken(value) {
  const normalized = typeof value === "string" ? value.trim() : "";
  return /^[a-z0-9][a-z0-9._:-]{0,127}$/u.test(normalized) ? normalized : null;
}

function safeGenerationDiagnosticValue(value, { maxLength }) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized || normalized.length > maxLength || /[\u0000-\u001f\u007f]/u.test(normalized)) return null;
  return normalized;
}

function safeGenerationExecutablePath(value) {
  const normalized = safeGenerationDiagnosticValue(value, { maxLength: 2_048 });
  if (!normalized || !path.win32.isAbsolute(normalized) || path.win32.extname(normalized).toLowerCase() !== ".exe") {
    return null;
  }
  return normalized;
}

export function createIntranetWorkbench({
  workspaceRoot,
  allowedActorId = "local-operator",
  env = process.env,
  now = () => new Date().toISOString(),
  beforeTransactionReplace,
  compatibilityAdapter = createRequirementTestPointCaseAdapter(),
  scriptDevelopment = createUnavailableScriptDevelopment(),
  playwrightRunner = createUnavailablePlaywrightRunner(),
  runAuthorization = createAllowAllRunAuthorization(),
  generationProfiles = [],
  sensitiveValues = [],
} = {}) {
  if (!workspaceRoot) {
    throw new Error("workspaceRoot is required");
  }
  for (const operation of ["create", "isExact", "bindDataset", "transitionLifecycle", "approveScriptVersion"]) {
    if (typeof compatibilityAdapter?.[operation] !== "function") {
      throw new Error(`compatibilityAdapter.${operation} is required`);
    }
  }
  for (const operation of ["doctor", "develop", "validate"]) {
    if (typeof scriptDevelopment?.[operation] !== "function") {
      throw new Error(`scriptDevelopment.${operation} is required`);
    }
  }
  for (const operation of ["identity", "execute", "readArtifact"]) {
    if (typeof playwrightRunner?.[operation] !== "function") {
      throw new Error(`playwrightRunner.${operation} is required`);
    }
  }
  if (typeof runAuthorization?.assertAllowed !== "function") {
    throw new Error("runAuthorization.assertAllowed is required");
  }
  if (runAuthorization.subscribe !== undefined && typeof runAuthorization.subscribe !== "function") {
    throw new Error("runAuthorization.subscribe must be a function when provided");
  }
  const generationProfileIndex = new Map(generationProfiles.map((profile) => [String(profile?.id || ""), structuredClone(profile)]));
  const generationProjectIds = Object.freeze([...new Set(
    [...generationProfileIndex.values()]
      .filter((profile) => (
        profile?.reviewStatus === "approved"
        && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(String(profile?.projectId || ""))
      ))
      .map((profile) => profile.projectId),
  )].sort());

  const workspacePath = path.resolve(workspaceRoot);
  const workbenchInstanceId = randomUUID();
  const workbenchProcessId = process.pid;
  const dataRoot = path.join(workspacePath, "data");
  const candidateRuntimeRoot = path.join(workspacePath, ".intranet-runtime", "script-candidates");
  const statePath = path.join(dataRoot, "intranet-workbench-state.json");
  const lastGoodStatePath = path.join(dataRoot, "intranet-workbench-state.last-good.json");
  const mutationLockPath = path.join(dataRoot, ".intranet-workbench-mutation.lock");
  const commit = (entries) => {
    const stateEntry = entries.find(([targetPath]) => path.resolve(targetPath) === statePath);
    const transactionEntries = stateEntry
      ? [
          ...entries.filter(([targetPath]) => path.resolve(targetPath) !== statePath),
          [lastGoodStatePath, stateEntry[1]],
          stateEntry,
        ]
      : entries;
    return writeJsonTransaction(transactionEntries, { beforeReplace: beforeTransactionReplace });
  };
  const loadState = async ({ forMutation = false } = {}) => {
    try {
      return {
        state: await readWorkbenchState(statePath, env),
        recovery: { source: "current", stale: false },
      };
    } catch (currentError) {
      if (currentError?.code === "ENOENT" && !(await exists(lastGoodStatePath))) {
        return {
          state: emptyState(),
          recovery: { source: "current", stale: false },
        };
      }

      let lastGoodState;
      try {
        lastGoodState = await readWorkbenchState(lastGoodStatePath, env);
      } catch {
        throw workbenchError(
          503,
          "WORKBENCH_STATE_INVALID",
          "The current workbench state is invalid and no valid last-good copy is available.",
        );
      }
      const reason = currentError?.code === "ENOENT"
        ? "CURRENT_STATE_MISSING"
        : "CURRENT_STATE_INVALID";
      if (forMutation) {
        throw workbenchError(
          503,
          "WORKBENCH_RECOVERY_REQUIRED",
          "Restore the last-good workbench state before making changes.",
          { reason },
        );
      }
      return {
        state: lastGoodState,
        recovery: { source: "last-good", stale: true, reason },
      };
    }
  };
  let mutationTail = Promise.resolve();
  const generationInFlight = new Map();
  const generationTaskInFlight = new Map();
  const generationTargetInFlight = new Map();
  const generationTargetIdempotency = new Map();
  const runInFlight = new Map();
  const runAbortControllers = new Map();

  const withMutationLock = (operation) => {
    const guardedOperation = async () => {
      const release = await acquireWorkspaceMutationLock(mutationLockPath);
      try {
        return await operation();
      } finally {
        await release();
      }
    };
    const result = mutationTail.then(guardedOperation, guardedOperation);
    mutationTail = result.catch(() => undefined);
    return result;
  };

  const generationReadiness = async (scope, { runPreflight = false } = {}) => {
    if (runPreflight && typeof scriptDevelopment.preflight !== "function") {
      throw workbenchError(
        409,
        "GENERATION_PREFLIGHT_UNAVAILABLE",
        "The configured Generation runtime does not expose explicit preflight.",
      );
    }
    const buildReadiness = (diagnosis, {
      allowPendingPreauthorization = false,
      targetConfiguration = null,
    } = {}) => {
      const blockers = [...new Set(diagnosis?.blockers || [])].sort();
      const profiles = [];
      const projectBinding = {
        requestedProjectId: scope.projectId,
        availableProjectIds: [...generationProjectIds],
        matched: generationProjectIds.includes(scope.projectId),
        recommendedProjectId: generationProjectIds.length === 1 ? generationProjectIds[0] : null,
      };
      for (const profile of generationProfileIndex.values()) {
        if (profile.projectId !== scope.projectId || profile.reviewStatus !== "approved") continue;
        try {
          assertGenerationProfileSafe(profile, diagnosis);
        } catch (error) {
          if (!(allowPendingPreauthorization && error?.code === "GENERATION_PROFILE_PREAUTH_REQUIRED")) {
            blockers.push(String(error?.code || "GENERATION_PROFILE_INLINE_TARGET_FORBIDDEN"));
            continue;
          }
        }
        profiles.push({
          id: profile.id,
          version: profile.version,
          digest: profile.digest,
          reviewStatus: profile.reviewStatus,
          targetRef: structuredClone(profile.targetRef),
          secretRefs: structuredClone(profile.secretRefs),
        });
      }
      profiles.sort((left, right) => left.id.localeCompare(right.id) || left.version - right.version);
      if (profiles.length === 0) {
        blockers.push(
          !projectBinding.matched && projectBinding.recommendedProjectId
            ? "GENERATION_PROJECT_SCOPE_MISMATCH"
            : "EXECUTION_PROFILE_NOT_READY",
        );
      }
      const stableBlockers = [...new Set(blockers)].sort();
      const compatibility = publicGenerationCompatibility(diagnosis, stableBlockers);
      const profileBinding = publicGenerationProfileBinding(
        diagnosis,
        stableBlockers,
        profiles,
        generationProfileIndex.size,
      );
      return {
        ready: Boolean(diagnosis?.ready) && stableBlockers.length === 0,
        toolAvailable: compatibility.toolAvailable,
        toolStatus: compatibility.toolStatus,
        blockers: stableBlockers,
        combination: diagnosis?.combination ? structuredClone(diagnosis.combination) : null,
        supportedCombination: diagnosis?.supportedCombination
          ? structuredClone(diagnosis.supportedCombination)
          : null,
        doctorReceipt: diagnosis?.doctorReceipt ? structuredClone(diagnosis.doctorReceipt) : null,
        compatibility,
        profileBinding,
        projectBinding,
        targetConfiguration: structuredClone(targetConfiguration),
        recoveryActions: publicGenerationRecoveryActions({ compatibility, profileBinding, projectBinding }),
        profiles,
      };
    };
    const localDiagnosis = await scriptDevelopment.doctor();
    const localTargetConfiguration = Object.hasOwn(localDiagnosis || {}, "targetConfiguration")
      ? publicGenerationTargetConfiguration(localDiagnosis.targetConfiguration)
      : !localDiagnosis?.doctorReceipt && typeof scriptDevelopment.getTargetConfiguration === "function"
        ? publicGenerationTargetConfiguration(await scriptDevelopment.getTargetConfiguration())
        : null;
    if (!runPreflight) {
      return buildReadiness(localDiagnosis, { targetConfiguration: localTargetConfiguration });
    }
    const locallyEligible = buildReadiness(localDiagnosis, {
      allowPendingPreauthorization: true,
      targetConfiguration: localTargetConfiguration,
    });
    if (locallyEligible.profiles.length === 0) return locallyEligible;
    const preflightDiagnosis = await scriptDevelopment.preflight();
    const preflightTargetConfiguration = Object.hasOwn(preflightDiagnosis || {}, "targetConfiguration")
      ? publicGenerationTargetConfiguration(preflightDiagnosis.targetConfiguration)
      : !preflightDiagnosis?.doctorReceipt && typeof scriptDevelopment.getTargetConfiguration === "function"
        ? publicGenerationTargetConfiguration(await scriptDevelopment.getTargetConfiguration())
        : null;
    return buildReadiness(preflightDiagnosis, {
      targetConfiguration: preflightTargetConfiguration,
    });
  };

  const verifyScriptStaging = async (state, scriptVersion) => {
    const expectedRef = `.intranet-runtime/script-candidates/${scriptVersion.projectId}/${scriptVersion.id}/manifest.json`;
    const manifestPath = path.join(candidateRuntimeRoot, scriptVersion.projectId, scriptVersion.id, "manifest.json");
    try {
      if (scriptVersion.stagingRef !== expectedRef) throw new Error("staging reference mismatch");
      const { realWorkspaceRoot, realCandidateRoot } = await verifySafeCandidateDirectory({
        workspacePath,
        projectId: scriptVersion.projectId,
        scriptVersionId: scriptVersion.id,
        create: false,
      });
      const fileInfo = await fs.lstat(manifestPath);
      if (!fileInfo.isFile() || fileInfo.isSymbolicLink()) throw new Error("manifest is not a regular file");
      const realManifest = await fs.realpath(manifestPath);
      if (
        !isPathWithin(realWorkspaceRoot, realCandidateRoot)
        || !isPathWithin(realWorkspaceRoot, realManifest)
        || !isPathWithin(realCandidateRoot, realManifest)
      ) throw new Error("manifest escaped candidate runtime root");
      const manifest = JSON.parse(await fs.readFile(realManifest, "utf8"));
      if (
        !isPlainObject(manifest)
        || Object.keys(manifest).sort().join(",") !== "receipt,scriptVersion"
        || digest(manifest.scriptVersion) !== digest(scriptVersion)
        || manifest.scriptVersion?.digest !== scriptVersion.digest
      ) {
        throw new Error("manifest candidate mismatch");
      }
      const receipt = manifest.receipt;
      if (
        !isPlainObject(receipt)
        || receipt.status !== "committed"
        || receipt.scriptVersionId !== scriptVersion.id
        || receipt.scriptVersionDigest !== scriptVersion.digest
        || digest(state.receipts[receipt.id]) !== digest(receipt)
      ) {
        throw new Error("manifest receipt mismatch");
      }
      const { digest: _scriptDigest, ...scriptPayload } = scriptVersion;
      if (
        digest(scriptPayload) !== scriptVersion.digest
        || scriptVersion.plan.digest !== digest(scriptVersion.plan.content)
        || scriptVersion.spec.digest !== digest(scriptVersion.spec.content)
        || scriptVersion.files.some((file) => file.digest !== digest(file.content))
      ) {
        throw new Error("candidate artifact digest mismatch");
      }
    } catch {
      throw workbenchError(
        409,
        "SCRIPT_STAGING_INTEGRITY_FAILED",
        "The candidate staging manifest or artifact digests no longer match the immutable ScriptVersion.",
      );
    }
  };

  const recordGenerationFailure = async ({
    scope,
    taskId,
    generationRequestId,
    inputDigest,
    error,
    startedAt,
    completedAt,
  }) => {
    try {
      return await withMutationLock(async () => {
        const { state } = await loadState({ forMutation: true });
        const task = state.tasks[String(taskId || "")];
        if (!task || task.projectId !== scope.projectId) return null;
        const failureCode = /^[A-Z][A-Z0-9_]{2,79}$/.test(String(error?.code || ""))
          ? String(error.code)
          : "GENERATION_FAILED";
        const failurePhase = generationFailurePhase(failureCode);
        const durationMs = safeDurationMs(startedAt, completedAt);
        const failureDetails = safeGenerationFailureDetails(error);
        const processBytes = {
          stdout: failureDetails.stdoutBytes ?? 0,
          stderr: failureDetails.stderrBytes ?? 0,
        };
        const auditId = appendGovernance(state, {
          actorId: scope.actorId,
          projectId: scope.projectId,
          aggregateId: task.id,
          eventType: "script-version.generation-failed",
          at: completedAt,
          version: task.version,
          generationRequestId,
          inputDigest,
          failureCode,
          failurePhase,
          durationMs,
          failureDetails,
          processBytes,
        });
        await commit([[statePath, state]]);
        return {
          auditId,
          generationRequestId,
          taskId: task.id,
          phase: failurePhase,
          durationMs,
          governancePath: "/api/intranet/governance",
        };
      });
    } catch {
      // Preserve the original safe generation error if local failure-audit persistence is unavailable.
      return null;
    }
  };

  const transitionTaskLifecycle = ({ context, taskId, expectedVersion, reason }, action) => withMutationLock(async () => {
    const scope = authorize(context, allowedActorId, { requireIdempotency: true });
    const normalizedReason = action === "archive" ? requiredText(reason, "reason", 500) : "";
    const commandDigest = digest({
      command: `${action}-task`,
      projectId: scope.projectId,
      taskId,
      expectedVersion: Number(expectedVersion),
      reason: normalizedReason,
    });
    const { state } = await loadState({ forMutation: true });
    const prior = state.idempotency[idempotencyIndex(scope)];
    if (prior) {
      if (prior.commandDigest !== commandDigest || prior.aggregateKind !== "task") {
        throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
      }
      return taskResult(state.tasks[prior.aggregateId]);
    }
    const task = state.tasks[String(taskId || "")];
    if (!task || task.projectId !== scope.projectId) {
      throw workbenchError(404, "AUTOMATION_TASK_NOT_FOUND", "The requested resource was not found in the current project.");
    }
    if (task.version !== Number(expectedVersion)) {
      throw workbenchError(409, "AUTOMATION_TASK_VERSION_CONFLICT", "AutomationTask changed; reload before continuing.", {
        expectedVersion: Number(expectedVersion),
        currentVersion: task.version,
      });
    }
    if (action === "archive" && task.archivedAt) {
      throw workbenchError(409, "AUTOMATION_TASK_ALREADY_ARCHIVED", "AutomationTask is already archived.");
    }
    if (action === "restore" && !task.archivedAt) {
      throw workbenchError(409, "AUTOMATION_TASK_NOT_ARCHIVED", "AutomationTask is not archived.");
    }

    const requirementsPath = path.join(dataRoot, "requirements.json");
    const testpointsPath = path.join(dataRoot, "testpoints.json");
    const casesPath = path.join(dataRoot, "cases.json");
    const [requirements, testpoints, cases] = await Promise.all([
      readJson(requirementsPath, {}),
      readJson(testpointsPath, {}),
      readJson(casesPath, {}),
    ]);
    const requirement = requirements[task.compatibilityRefs.requirementId];
    const testPoint = testpoints[task.compatibilityRefs.testPointId];
    const compatibilityCase = cases[task.compatibilityRefs.caseId];
    if (!requirement || !testPoint || !compatibilityCase) {
      throw workbenchError(409, "COMPATIBILITY_PROJECTION_MISSING", "The hidden compatibility projection is incomplete.");
    }
    if (!compatibilityAdapter.isExact({ task, requirement, testPoint, compatibilityCase })) {
      throw workbenchError(409, "COMPATIBILITY_PROJECTION_DRIFT", "The hidden compatibility projection no longer has exact 1:1:1 ownership.");
    }

    const changedAt = now();
    let updatedTask;
    if (action === "archive") {
      updatedTask = {
        ...task,
        version: task.version + 1,
        status: "archived",
        archivedAt: changedAt,
        archiveReason: normalizedReason,
        updatedAt: changedAt,
      };
    } else {
      const { archivedAt: _taskArchivedAt, archiveReason: _archiveReason, ...activeTask } = task;
      const dataset = activeTask.datasetRef ? state.datasets[activeTask.datasetRef.datasetId] : null;
      const dataReady = Boolean(
        dataset
        && !dataset.archivedAt
        && dataset.version === activeTask.datasetRef.version
        && dataset.digest === activeTask.datasetRef.digest
        && dataset.preflight.ready,
      );
      updatedTask = {
        ...activeTask,
        version: task.version + 1,
        status: activeTask.datasetRef ? (dataReady ? "data-ready" : "data-blocked") : "draft",
        stages: stageState({ hasDataset: dataReady }),
        updatedAt: changedAt,
      };
    }
    compatibilityAdapter.transitionLifecycle({
      action,
      changedAt,
      requirement,
      testPoint,
      compatibilityCase,
      requirements,
      testpoints,
      cases,
    });
    updatedTask.digest = digest({
      projectId: updatedTask.projectId,
      title: updatedTask.title,
      scenario: updatedTask.scenario,
      datasetRef: updatedTask.datasetRef,
      version: updatedTask.version,
      status: updatedTask.status,
    });
    state.tasks[updatedTask.id] = updatedTask;
    state.idempotency[idempotencyIndex(scope)] = {
      commandDigest,
      aggregateKind: "task",
      aggregateId: updatedTask.id,
      createdAt: changedAt,
    };
    appendGovernance(state, {
      actorId: scope.actorId,
      projectId: scope.projectId,
      aggregateId: updatedTask.id,
      eventType: `automation-task.${action}d`,
      at: changedAt,
      version: updatedTask.version,
      ...(normalizedReason ? { reason: normalizedReason } : {}),
    });
    await commit([
      [statePath, state],
      [requirementsPath, requirements],
      [testpointsPath, testpoints],
      [casesPath, cases],
    ]);
    return taskResult(updatedTask);
  });

  const transitionScriptLifecycle = ({
    context,
    taskId,
    scriptVersionId,
    expectedLifecycleVersion,
    reason,
  }, action) => withMutationLock(async () => {
    const scope = authorize(context, allowedActorId, { requireIdempotency: true });
    const normalizedReason = action === "archive" ? requiredText(reason, "reason", 1_000) : "";
    const commandDigest = digest({
      command: `${action}-script-version`,
      projectId: scope.projectId,
      taskId,
      scriptVersionId,
      expectedLifecycleVersion: Number(expectedLifecycleVersion),
      reason: normalizedReason,
    });
    const { state } = await loadState({ forMutation: true });
    const prior = state.idempotency[idempotencyIndex(scope)];
    if (prior) {
      if (prior.commandDigest !== commandDigest || prior.aggregateKind !== "script-lifecycle") {
        throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
      }
      return structuredClone(prior.result);
    }
    const task = scopedEntity(state.tasks, taskId, scope.projectId, "AUTOMATION_TASK_NOT_FOUND");
    const scriptVersion = state.scriptVersions[String(scriptVersionId || "")];
    if (!scriptVersion || scriptVersion.projectId !== scope.projectId || scriptVersion.taskId !== task.id) {
      throw workbenchError(404, "SCRIPT_VERSION_NOT_FOUND", "The requested ScriptVersion was not found in the current project.");
    }
    const lifecycle = state.scriptLifecycles[scriptVersion.id];
    if (!lifecycle || lifecycle.lifecycleVersion !== Number(expectedLifecycleVersion)) {
      throw workbenchError(409, "SCRIPT_LIFECYCLE_VERSION_CONFLICT", "ScriptVersion lifecycle changed; reload before continuing.");
    }
    if (action === "archive" && lifecycle.archivedAt) {
      throw workbenchError(409, "SCRIPT_VERSION_ALREADY_ARCHIVED", "ScriptVersion is already archived.");
    }
    if (action === "restore" && !lifecycle.archivedAt) {
      throw workbenchError(409, "SCRIPT_VERSION_NOT_ARCHIVED", "ScriptVersion is not archived.");
    }
    if (action === "archive" && state.currentApprovedByTask[task.id]?.scriptVersionId === scriptVersion.id) {
      throw workbenchError(409, "CURRENT_APPROVED_SCRIPT_ARCHIVE_BLOCKED", "Move the approved pointer before archiving its ScriptVersion.");
    }
    const changedAt = now();
    const nextLifecycle = action === "archive"
      ? {
        lifecycleVersion: lifecycle.lifecycleVersion + 1,
        archivedAt: changedAt,
        reason: normalizedReason,
        updatedAt: changedAt,
      }
      : {
        lifecycleVersion: lifecycle.lifecycleVersion + 1,
        archivedAt: null,
        reason: null,
        updatedAt: changedAt,
      };
    const receiptId = nextSequenceId("RECEIPT", state, "receipt");
    const receipt = {
      id: receiptId,
      projectId: scope.projectId,
      taskId: task.id,
      scriptVersionId: scriptVersion.id,
      scriptVersionDigest: scriptVersion.digest,
      status: action === "archive" ? "archived" : "restored",
      createdAt: changedAt,
    };
    state.scriptLifecycles[scriptVersion.id] = nextLifecycle;
    state.receipts[receiptId] = receipt;
    const result = {
      ok: true,
      scriptVersion: structuredClone(scriptVersion),
      lifecycle: structuredClone(nextLifecycle),
      currentApproved: state.currentApprovedByTask[task.id] || null,
      receipt: structuredClone(receipt),
    };
    state.idempotency[idempotencyIndex(scope)] = {
      commandDigest,
      aggregateKind: "script-lifecycle",
      aggregateId: scriptVersion.id,
      createdAt: changedAt,
      result,
    };
    appendGovernance(state, {
      actorId: scope.actorId,
      projectId: scope.projectId,
      aggregateId: scriptVersion.id,
      eventType: `script-version.${action}d`,
      at: changedAt,
      version: scriptVersion.version,
      receiptId,
      ...(normalizedReason ? { reason: normalizedReason } : {}),
    });
    await commit([[statePath, state]]);
    return structuredClone(result);
  });

  const buildRunPreview = async ({ state, scope, selections, recovery }) => {
    if (!Array.isArray(selections) || selections.length === 0) {
      throw workbenchError(400, "RUN_SELECTION_REQUIRED", "Select at least one ScriptVersion to preview a Run.");
    }
    const frozenSelections = [];
    const blockers = [];
    const selectedScriptVersions = new Set();
    for (const [order, selection] of selections.entries()) {
      if (
        !isPlainObject(selection)
        || Object.keys(selection).sort().join(",") !== "scriptVersionId,taskId"
      ) {
        throw workbenchError(400, "RUN_SELECTION_INVALID", "Each Run selection must name exactly one task and ScriptVersion.");
      }
      const selectionKey = `${selection.taskId}\n${selection.scriptVersionId}`;
      if (selectedScriptVersions.has(selectionKey)) {
        throw workbenchError(409, "RUN_SELECTION_DUPLICATE", "A ScriptVersion can appear only once in a Run.");
      }
      selectedScriptVersions.add(selectionKey);
      const task = state.tasks[String(selection.taskId || "")];
      if (!task || task.projectId !== scope.projectId) {
        throw workbenchError(404, "AUTOMATION_TASK_NOT_FOUND", "The requested resource was not found in the current project.");
      }
      if (task.archivedAt) {
        throw workbenchError(409, "RUN_TASK_ARCHIVED", "An archived task cannot enter a Run.");
      }
      const scriptVersion = state.scriptVersions[String(selection.scriptVersionId || "")];
      if (
        !scriptVersion
        || scriptVersion.projectId !== scope.projectId
        || scriptVersion.taskId !== task.id
      ) {
        throw workbenchError(404, "RUN_SCRIPT_NOT_FOUND", "ScriptVersion was not found in the current project and task.");
      }
      const lifecycle = state.scriptLifecycles[scriptVersion.id];
      const review = state.reviews[scriptVersion.id];
      const pointer = state.currentApprovedByTask[task.id];
      if (lifecycle?.archivedAt) {
        throw workbenchError(409, "RUN_SCRIPT_ARCHIVED", "An archived ScriptVersion cannot enter a Run.");
      }
      if (review?.decision !== "approved") {
        throw workbenchError(409, "RUN_SCRIPT_UNAPPROVED", "Only a human-approved ScriptVersion can enter a Run.");
      }
      if (pointer?.scriptVersionId !== scriptVersion.id) {
        throw workbenchError(409, "RUN_SCRIPT_NOT_CURRENT", "Only the current approved ScriptVersion can enter a Run.");
      }
      if (pointer.scriptVersionDigest !== scriptVersion.digest) {
        throw workbenchError(409, "RUN_SCRIPT_DIGEST_DRIFT", "The current ScriptVersion pointer digest no longer matches.");
      }
      if (
        task.version !== scriptVersion.provenance?.taskRef?.version
        || task.digest !== scriptVersion.provenance?.taskRef?.digest
        || canonicalJson(task.datasetRef) !== canonicalJson(scriptVersion.provenance?.datasetRef)
      ) {
        throw workbenchError(409, "RUN_TASK_DRIFT", "The selected ScriptVersion no longer matches the current task and data binding.");
      }
      const dataset = state.datasets[scriptVersion.provenance?.datasetRef?.datasetId];
      if (
        !dataset
        || dataset.projectId !== scope.projectId
        || dataset.archivedAt
        || dataset.version !== scriptVersion.provenance.datasetRef.version
        || dataset.digest !== scriptVersion.provenance.datasetRef.digest
        || !dataset.preflight?.ready
      ) {
        throw workbenchError(409, "RUN_DATASET_DRIFT", "The selected ScriptVersion data set is no longer current and executable.");
      }
      const profile = generationProfileIndex.get(String(scriptVersion.provenance?.profileRef?.id || ""));
      if (
        !profile
        || profile.projectId !== scope.projectId
        || profile.reviewStatus !== "approved"
        || profile.version !== scriptVersion.provenance.profileRef.version
        || profile.digest !== scriptVersion.provenance.profileRef.digest
      ) {
        throw workbenchError(409, "RUN_EXECUTION_PROFILE_DRIFT", "The selected ScriptVersion execution profile is no longer current and approved.");
      }
      await verifyScriptStaging(state, scriptVersion);
      if (
        scriptVersion.executionDisposition?.status !== "executable"
        || scriptVersion.validation?.status !== "passed"
      ) {
        blockers.push({
          code: "RUN_SCRIPT_NON_EXECUTING",
          order,
          taskId: task.id,
          scriptVersionId: scriptVersion.id,
          reason: scriptVersion.executionDisposition
            ? String(scriptVersion.executionDisposition.reason || "NON_EXECUTING")
            : "MISSING_EXECUTION_DISPOSITION",
        });
      }
      frozenSelections.push({
        order,
        taskRef: { id: task.id, version: task.version, digest: task.digest },
        scriptVersionRef: { id: scriptVersion.id, version: scriptVersion.version, digest: scriptVersion.digest },
        specSnapshot: structuredClone(scriptVersion.spec),
        profileRef: structuredClone(scriptVersion.provenance.profileRef),
        profileSnapshot: structuredClone(profile),
        capabilityBindingDigest: scriptVersion.provenance.capabilityBindingDigest,
        datasetRef: structuredClone(scriptVersion.provenance.datasetRef),
        recordRefs: dataset.records
          .map((record, ordinal) => ({ record, ordinal }))
          .filter(({ record }) => record.enabled)
          .map(({ record, ordinal }) => ({
            name: record.name,
            ordinal,
            digest: digest(record),
          })),
        recordSnapshots: dataset.records
          .map((record, ordinal) => ({ record, ordinal }))
          .filter(({ record }) => record.enabled)
          .map(({ record, ordinal }) => ({
            name: record.name,
            ordinal,
            digest: digest(record),
            record: structuredClone(record),
          })),
      });
    }
    const policyVersion = "intranet-run-eligibility.v1";
    const previewDigest = digest({ projectId: scope.projectId, policyVersion, selections: frozenSelections, blockers });
    return {
      ok: true,
      eligible: blockers.length === 0,
      blockers,
      policyVersion,
      previewDigest,
      selections: frozenSelections,
      recovery,
    };
  };

  return {
    async createTask({ context, title, scenario } = {}) {
      return withMutationLock(async () => {
        const scope = authorize(context, allowedActorId, { requireIdempotency: true });
        const normalizedTitle = requiredText(title, "title", 160);
        const normalizedScenario = requiredText(scenario, "scenario", 20_000);
        const commandDigest = digest({
          command: "create-task",
          projectId: scope.projectId,
          title: normalizedTitle,
          scenario: normalizedScenario,
        });

        const { state } = await loadState({ forMutation: true });
        const prior = state.idempotency[idempotencyIndex(scope)];
        if (prior) {
          if (prior.commandDigest !== commandDigest) {
            throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
          }
          const task = state.tasks[prior.taskId || prior.aggregateId];
          return taskResult(task);
        }

        const [requirements, testpoints, cases] = await Promise.all([
          readJson(path.join(dataRoot, "requirements.json"), {}),
          readJson(path.join(dataRoot, "testpoints.json"), {}),
          readJson(path.join(dataRoot, "cases.json"), {}),
        ]);

        const taskId = nextSequenceId("AUT", state, "task");
        const createdAt = now();
        const { compatibilityRefs } = compatibilityAdapter.create({
          taskId,
          projectId: scope.projectId,
          title: normalizedTitle,
          scenario: normalizedScenario,
          createdAt,
          requirements,
          testpoints,
          cases,
        });
        const task = {
          id: taskId,
          projectId: scope.projectId,
          title: normalizedTitle,
          scenario: normalizedScenario,
          version: 1,
          digest: digest({ projectId: scope.projectId, title: normalizedTitle, scenario: normalizedScenario }),
          status: "draft",
          datasetRef: null,
          compatibilityRefs,
          stages: stageState({ hasDataset: false }),
          createdAt,
          updatedAt: createdAt,
        };

        state.tasks[taskId] = task;
        state.idempotency[idempotencyIndex(scope)] = { commandDigest, taskId, createdAt };
        appendGovernance(state, {
          actorId: scope.actorId,
          projectId: scope.projectId,
          aggregateId: taskId,
          eventType: "automation-task.created",
          at: createdAt,
          version: task.version,
        });

        await commit([
          [statePath, state],
          [path.join(dataRoot, "requirements.json"), requirements],
          [path.join(dataRoot, "testpoints.json"), testpoints],
          [path.join(dataRoot, "cases.json"), cases],
        ]);

        return taskResult(task);
      });
    },

    async saveDataset({ context, datasetId, expectedVersion, name, jsonText } = {}) {
      return withMutationLock(async () => {
        const scope = authorize(context, allowedActorId, { requireIdempotency: true });
        const normalizedName = datasetName(name);
        const records = parseDatasetRecords(jsonText);
        const preflight = analyzeDataset(records, env);
        if (preflight.recordCounts.enabled === 0) {
          throw workbenchError(400, "DATASET_NO_ENABLED_RECORDS", "At least one JSON record must be enabled.");
        }
        const commandDigest = digest({
          command: "save-dataset",
          projectId: scope.projectId,
          datasetId: datasetId || null,
          expectedVersion: datasetId ? Number(expectedVersion) : null,
          name: normalizedName,
          records,
        });
        const { state } = await loadState({ forMutation: true });
        const prior = state.idempotency[idempotencyIndex(scope)];
        if (prior) {
          if (prior.commandDigest !== commandDigest || prior.aggregateKind !== "dataset") {
            throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
          }
          const dataset = state.datasets[prior.aggregateId];
          return { ok: true, dataset: structuredClone(dataset) };
        }

        const existing = datasetId
          ? scopedEntity(state.datasets, datasetId, scope.projectId, "DATASET_NOT_FOUND")
          : null;
        if (existing && existing.version !== Number(expectedVersion)) {
          throw workbenchError(409, "DATASET_VERSION_CONFLICT", "The data set changed; reload before saving.", {
            expectedVersion: Number(expectedVersion),
            currentVersion: existing.version,
          });
        }
        const duplicate = Object.values(state.datasets).find(
          (item) => item.projectId === scope.projectId
            && item.name === normalizedName
            && !item.archivedAt
            && item.id !== existing?.id,
        );
        if (duplicate) {
          throw workbenchError(409, "DATASET_NAME_EXISTS", "A data set with this name already exists in the current project.");
        }

        const createdAt = now();
        const resolvedDatasetId = existing?.id || nextSequenceId("DATA", state, "dataset");
        const dataset = {
          id: resolvedDatasetId,
          projectId: scope.projectId,
          name: normalizedName,
          version: existing ? existing.version + 1 : 1,
          digest: digest({ name: normalizedName, records }),
          records,
          preflight,
          createdAt: existing?.createdAt || createdAt,
          updatedAt: createdAt,
        };
        state.datasets[resolvedDatasetId] = dataset;
        state.idempotency[idempotencyIndex(scope)] = {
          commandDigest,
          aggregateKind: "dataset",
          aggregateId: resolvedDatasetId,
          createdAt,
        };
        appendGovernance(state, {
          actorId: scope.actorId,
          projectId: scope.projectId,
          aggregateId: resolvedDatasetId,
          eventType: existing ? "dataset.updated" : "dataset.created",
          at: createdAt,
          version: dataset.version,
        });
        await commit([[statePath, state]]);
        return { ok: true, dataset: structuredClone(dataset) };
      });
    },

    async listDatasets({ context } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state, recovery } = await loadState();
      const datasets = Object.values(state.datasets)
        .filter((dataset) => dataset.projectId === scope.projectId && !dataset.archivedAt)
        .sort((left, right) => left.name.localeCompare(right.name))
        .map((dataset) => structuredClone(dataset));
      return { ok: true, datasets, recovery };
    },

    async getGovernanceLog({ context } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state, recovery } = await loadState();
      return {
        ok: true,
        audit: state.audit
          .filter((event) => event.projectId === scope.projectId)
          .map((event) => structuredClone(event)),
        outbox: state.outbox
          .filter((event) => event.projectId === scope.projectId)
          .map((event) => structuredClone(event)),
        recovery,
      };
    },

    async recoverLastGood({ context } = {}) {
      return withMutationLock(async () => {
        const scope = authorize(context, allowedActorId, { requireIdempotency: true });
        const commandDigest = digest({ command: "recover-last-good", projectId: scope.projectId });
        let currentState;
        let currentError;
        try {
          currentState = await readWorkbenchState(statePath, env);
        } catch (error) {
          currentError = error;
        }

        if (currentState) {
          const prior = currentState.idempotency[idempotencyIndex(scope)];
          if (prior) {
            if (prior.commandDigest !== commandDigest || prior.aggregateKind !== "recovery") {
              throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
            }
            return structuredClone(prior.result);
          }
          throw workbenchError(409, "WORKBENCH_RECOVERY_NOT_REQUIRED", "The current workbench state is already valid.");
        }

        let state;
        try {
          state = await readWorkbenchState(lastGoodStatePath, env);
        } catch {
          throw workbenchError(
            503,
            "WORKBENCH_STATE_INVALID",
            "The current workbench state is invalid and no valid last-good copy is available.",
          );
        }
        const reason = currentError?.code === "ENOENT"
          ? "CURRENT_STATE_MISSING"
          : "CURRENT_STATE_INVALID";
        const prior = state.idempotency[idempotencyIndex(scope)];
        if (prior) {
          throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
        }
        const recoveredAt = now();
        const result = {
          ok: true,
          recoveredAt,
          recovery: {
            source: "current",
            stale: false,
            recoveredFrom: "last-good",
            reason,
          },
        };
        state.idempotency[idempotencyIndex(scope)] = {
          commandDigest,
          aggregateKind: "recovery",
          aggregateId: scope.projectId,
          createdAt: recoveredAt,
          result,
        };
        appendGovernance(state, {
          actorId: scope.actorId,
          projectId: scope.projectId,
          aggregateId: scope.projectId,
          eventType: "workbench.last-good-restored",
          at: recoveredAt,
          reason,
        });
        await commit([[statePath, state]]);
        return structuredClone(result);
      });
    },

    async bindDataset({
      context,
      taskId,
      expectedTaskVersion,
      datasetId,
      datasetVersion,
      datasetDigest,
    } = {}) {
      return withMutationLock(async () => {
        const scope = authorize(context, allowedActorId, { requireIdempotency: true });
        const commandDigest = digest({
          command: "bind-dataset",
          projectId: scope.projectId,
          taskId,
          expectedTaskVersion,
          datasetId,
          datasetVersion,
          datasetDigest,
        });
        const { state } = await loadState({ forMutation: true });
        const prior = state.idempotency[idempotencyIndex(scope)];
        if (prior) {
          if (prior.commandDigest !== commandDigest || prior.aggregateKind !== "task") {
            throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
          }
          return taskResult(state.tasks[prior.aggregateId]);
        }

        const task = scopedEntity(state.tasks, taskId, scope.projectId, "AUTOMATION_TASK_NOT_FOUND");
        const dataset = scopedEntity(state.datasets, datasetId, scope.projectId, "DATASET_NOT_FOUND");
        if (task.version !== Number(expectedTaskVersion)) {
          throw workbenchError(409, "AUTOMATION_TASK_VERSION_CONFLICT", "AutomationTask changed; reload before binding data.", {
            expectedVersion: Number(expectedTaskVersion),
            currentVersion: task.version,
          });
        }
        if (dataset.version !== Number(datasetVersion) || dataset.digest !== String(datasetDigest || "")) {
          throw workbenchError(409, "DATASET_VERSION_CONFLICT", "The selected data set version or digest is no longer current.", {
            currentVersion: dataset.version,
            currentDigest: dataset.digest,
          });
        }

        const requirementsPath = path.join(dataRoot, "requirements.json");
        const testpointsPath = path.join(dataRoot, "testpoints.json");
        const casesPath = path.join(dataRoot, "cases.json");
        const [requirements, testpoints, cases] = await Promise.all([
          readJson(requirementsPath, {}),
          readJson(testpointsPath, {}),
          readJson(casesPath, {}),
        ]);
        const compatibilityRequirement = requirements[task.compatibilityRefs.requirementId];
        const compatibilityTestPoint = testpoints[task.compatibilityRefs.testPointId];
        const compatibilityCase = cases[task.compatibilityRefs.caseId];
        if (!compatibilityRequirement || !compatibilityTestPoint || !compatibilityCase) {
          throw workbenchError(409, "COMPATIBILITY_PROJECTION_MISSING", "The hidden Case projection is missing or inconsistent.");
        }
        if (!compatibilityAdapter.isExact({
          task,
          requirement: compatibilityRequirement,
          testPoint: compatibilityTestPoint,
          compatibilityCase,
        })) {
          throw workbenchError(409, "COMPATIBILITY_PROJECTION_DRIFT", "The hidden compatibility projection no longer has exact 1:1:1 ownership.");
        }

        const updatedAt = now();
        const datasetRef = { datasetId: dataset.id, version: dataset.version, digest: dataset.digest };
        const updatedTask = {
          ...task,
          datasetRef,
          version: task.version + 1,
          status: dataset.preflight.ready ? "data-ready" : "data-blocked",
          stages: stageState({ hasDataset: dataset.preflight.ready }),
          updatedAt,
        };
        updatedTask.digest = digest({
          projectId: updatedTask.projectId,
          title: updatedTask.title,
          scenario: updatedTask.scenario,
          datasetRef,
          version: updatedTask.version,
        });
        state.tasks[updatedTask.id] = updatedTask;
        compatibilityAdapter.bindDataset({
          compatibilityCase,
          cases,
          datasetName: dataset.name,
          datasetRef,
        });
        state.idempotency[idempotencyIndex(scope)] = {
          commandDigest,
          aggregateKind: "task",
          aggregateId: updatedTask.id,
          createdAt: updatedAt,
        };
        appendGovernance(state, {
          actorId: scope.actorId,
          projectId: scope.projectId,
          aggregateId: updatedTask.id,
          eventType: "automation-task.dataset-bound",
          at: updatedAt,
          version: updatedTask.version,
        });
        await commit([[statePath, state], [casesPath, cases]]);
        return taskResult(updatedTask);
      });
    },

    async preflightTask({ context, taskId } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state, recovery } = await loadState();
      const task = scopedEntity(state.tasks, taskId, scope.projectId, "AUTOMATION_TASK_NOT_FOUND");
      const blockers = [];
      let dataset = null;
      if (!task.datasetRef) {
        blockers.push({ code: "DATASET_NOT_BOUND", message: "Bind a JSON data set before generation preflight." });
      } else {
        dataset = state.datasets[task.datasetRef.datasetId];
        if (!dataset || dataset.projectId !== scope.projectId || dataset.archivedAt) {
          blockers.push({ code: "DATASET_NOT_FOUND", message: "The bound JSON data set is unavailable." });
        } else if (dataset.version !== task.datasetRef.version || dataset.digest !== task.datasetRef.digest) {
          blockers.push({ code: "DATASET_DIGEST_DRIFT", message: "The bound JSON data changed; review and bind its new version." });
        } else if (!dataset.preflight.ready) {
          blockers.push({
            code: "DATASET_PREFLIGHT_BLOCKED",
            message: "The JSON data set has missing or invalid values.",
            issues: structuredClone(dataset.preflight.issues),
          });
        }
      }
      const generation = await generationReadiness(scope);
      for (const code of generation.blockers) {
        blockers.push({ code, message: "Generation readiness is blocked by a stable local preflight rule." });
      }
      return {
        ok: true,
        taskId: task.id,
        dataReady: blockers.every(({ code }) => !code.startsWith("DATASET_")),
        generationReady: blockers.length === 0,
        dataset: dataset ? structuredClone(dataset) : null,
        blockers,
        generation,
        recovery,
      };
    },

    async doctorGeneration({ context } = {}) {
      const scope = authorize(context, allowedActorId);
      return { ok: true, ...(await generationReadiness(scope)) };
    },

    async configureGenerationTarget({ context, baseUrl } = {}) {
      const scope = authorize(context, allowedActorId, { requireIdempotency: true });
      if (!generationProjectIds.includes(scope.projectId)) {
        throw workbenchError(
          409,
          generationProjectIds.length > 0
            ? "GENERATION_PROJECT_SCOPE_MISMATCH"
            : "EXECUTION_PROFILE_NOT_READY",
          "The selected project is not bound to a loaded sealed Generation profile.",
        );
      }
      if (typeof scriptDevelopment.configureTarget !== "function") {
        throw workbenchError(
          409,
          "GENERATION_TARGET_CONFIGURATION_UNAVAILABLE",
          "The configured Generation runtime does not allow target changes from the workbench.",
        );
      }
      if (typeof baseUrl !== "string") {
        throw workbenchError(
          400,
          "GENERATION_TARGET_INPUT_INVALID",
          "The SUT base URL must be a primitive string.",
        );
      }
      const normalizedBaseUrl = baseUrl.trim();
      const commandDigest = digest({ operation: "configure-generation-target", baseUrl: normalizedBaseUrl });
      const key = idempotencyIndex(scope);
      const prior = generationTargetIdempotency.get(key);
      if (prior) {
        if (prior.commandDigest !== commandDigest) {
          throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
        }
        return structuredClone(prior.response);
      }
      const active = generationTargetInFlight.get(key);
      if (active) {
        if (active.commandDigest !== commandDigest) {
          throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
        }
        return structuredClone(await active.operation);
      }
      let operation;
      operation = Promise.resolve().then(async () => {
        await scriptDevelopment.configureTarget({ baseUrl: normalizedBaseUrl });
        const response = { ok: true, ...(await generationReadiness(scope)) };
        if (generationTargetIdempotency.size >= 256) {
          generationTargetIdempotency.delete(generationTargetIdempotency.keys().next().value);
        }
        generationTargetIdempotency.set(key, { commandDigest, response: structuredClone(response) });
        return response;
      }).finally(() => {
        if (generationTargetInFlight.get(key)?.operation === operation) {
          generationTargetInFlight.delete(key);
        }
      });
      generationTargetInFlight.set(key, { commandDigest, operation });
      return structuredClone(await operation);
    },

    async preflightGeneration({ context } = {}) {
      const scope = authorize(context, allowedActorId, { requireIdempotency: true });
      return { ok: true, ...(await generationReadiness(scope, { runPreflight: true })) };
    },

    async generateScriptCandidate({
      context,
      taskId,
      expectedTaskVersion,
      expectedTaskDigest,
      profileRef,
      signal,
    } = {}) {
      const scope = authorize(context, allowedActorId, { requireIdempotency: true });
      throwIfGenerationCancelled(signal);
      const commandDigest = digest({
        command: "generate-script-candidate",
        projectId: scope.projectId,
        taskId,
        expectedTaskVersion: Number(expectedTaskVersion),
        expectedTaskDigest: String(expectedTaskDigest || ""),
        profileRef,
      });
      const inFlightKey = idempotencyIndex(scope);
      const activeGeneration = generationInFlight.get(inFlightKey);
      if (activeGeneration) {
        if (activeGeneration.commandDigest !== commandDigest) {
          throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
        }
        return activeGeneration.promise;
      }
      const taskFlightKey = `${scope.projectId}\u0000${String(taskId || "")}`;
      if (generationTaskInFlight.has(taskFlightKey)) {
        throw workbenchError(409, "GENERATION_TASK_BUSY", "This AutomationTask already has a generation in progress.");
      }

      const generationPromise = (async () => {
      throwIfGenerationCancelled(signal);
      const { state } = await loadState({ forMutation: true });
      const prior = state.idempotency[inFlightKey];
      if (prior) {
        if (prior.commandDigest !== commandDigest || prior.aggregateKind !== "script-version") {
          throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
        }
        return scriptVersionResult(state, state.scriptVersions[prior.aggregateId], taskId);
      }
      const task = scopedEntity(state.tasks, taskId, scope.projectId, "AUTOMATION_TASK_NOT_FOUND");
      if (task.version !== Number(expectedTaskVersion) || task.digest !== String(expectedTaskDigest || "")) {
        throw workbenchError(409, "AUTOMATION_TASK_FRESHNESS_CONFLICT", "AutomationTask changed; reload before generation.");
      }
      const dataset = task.datasetRef ? state.datasets[task.datasetRef.datasetId] : null;
      if (
        !dataset
        || dataset.projectId !== scope.projectId
        || dataset.archivedAt
        || dataset.version !== task.datasetRef.version
        || dataset.digest !== task.datasetRef.digest
        || !dataset.preflight.ready
      ) {
        throw workbenchError(409, "DATASET_FRESHNESS_CONFLICT", "The exact bound data set is not ready for generation.");
      }
      const frozenProfile = generationProfileIndex.get(String(profileRef?.id || ""));
      if (
        !frozenProfile
        || frozenProfile.projectId !== scope.projectId
        || frozenProfile.reviewStatus !== "approved"
        || frozenProfile.version !== Number(profileRef?.version)
        || frozenProfile.digest !== String(profileRef?.digest || "")
      ) {
        throw workbenchError(404, "GENERATION_PROFILE_NOT_FOUND", "The reviewed generation profile was not found in the current project.");
      }
      const diagnosis = await scriptDevelopment.doctor();
      if (!diagnosis?.ready) {
        throw workbenchError(
          409,
          "GENERATION_CONFIGURATION_BLOCKED",
          "The fixed OpenCode provider/model combination is not ready.",
          { blockers: [...new Set(diagnosis?.blockers || [])].sort() },
        );
      }
      assertGenerationProfileSafe(frozenProfile, diagnosis);
      if (!isPlainObject(diagnosis.doctorReceipt) || !/^[a-f0-9]{64}$/.test(String(diagnosis.doctorReceipt.digest || ""))) {
        throw workbenchError(
          409,
          "GENERATION_DOCTOR_RECEIPT_MISSING",
          "Generation requires a current, digest-bound doctor receipt.",
        );
      }
      const capabilityBindingDigest = requireCapabilityBindingDigest(diagnosis);
      const doctorReceiptSnapshot = canonicalJson(diagnosis.doctorReceipt);
      const frozenInput = freezeGenerationInput({ task, dataset, profile: frozenProfile, diagnosis });
      const inputDigest = digest(frozenInput);
      const generationRequestId = `GEN-${commandDigest.slice(0, 24).toUpperCase()}`;
      const generationStartedAt = now();
      let output;
      let executionDisposition;
      try {
        const developedOutput = await scriptDevelopment.develop({
          generationRequestId,
          frozenInput,
          inputDigest,
          signal,
        });
        output = normalizeGenerationTranscriptReceipt(developedOutput, frozenInput);
        validateGenerationPlanContent(
          output.plan.content,
          { generationRequestId, frozenInput, inputDigest },
        );
        validateGenerationSensitiveContent(output, {
          sensitiveValues: generationSensitiveValues(sensitiveValues),
        });
        executionDisposition = classifyGenerationSpecExecution(output.spec.content, {
          healerCompleted: output.roles.some(({ role }) => role === "healer"),
          healerFixmeProvenance: hasHealerFixmeProvenance(output),
        });
        throwIfGenerationCancelled(signal);

        return await withMutationLock(async () => {
        throwIfGenerationCancelled(signal);
        const { state: currentState } = await loadState({ forMutation: true });
        const committed = currentState.idempotency[inFlightKey];
        if (committed) {
          if (committed.commandDigest !== commandDigest || committed.aggregateKind !== "script-version") {
            throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
          }
          return scriptVersionResult(currentState, currentState.scriptVersions[committed.aggregateId], taskId);
        }
        const currentTask = currentState.tasks[String(taskId || "")];
        const currentDataset = currentTask?.datasetRef
          ? currentState.datasets[currentTask.datasetRef.datasetId]
          : null;
        if (
          !currentTask
          || currentTask.projectId !== scope.projectId
          || currentTask.archivedAt
          || currentTask.version !== task.version
          || currentTask.digest !== task.digest
          || !currentDataset
          || currentDataset.projectId !== scope.projectId
          || currentDataset.archivedAt
          || currentDataset.version !== dataset.version
          || currentDataset.digest !== dataset.digest
          || !currentDataset.preflight.ready
        ) {
          throw workbenchError(409, "GENERATION_FRESHNESS_CHANGED", "Generation input changed before the candidate commit barrier.");
        }
        const currentProfile = generationProfileIndex.get(String(profileRef?.id || ""));
        if (
          !currentProfile
          || currentProfile.projectId !== scope.projectId
          || currentProfile.reviewStatus !== "approved"
          || currentProfile.version !== frozenProfile.version
          || currentProfile.digest !== frozenProfile.digest
        ) {
          throw workbenchError(409, "GENERATION_PROFILE_CHANGED", "The reviewed profile changed before the candidate commit barrier.");
        }
        const currentDiagnosis = await scriptDevelopment.doctor();
        if (!currentDiagnosis?.ready || digest(currentDiagnosis.combination) !== digest(diagnosis.combination)) {
          throw workbenchError(409, "GENERATION_TOOLCHAIN_CHANGED", "The fixed generation toolchain changed before the candidate commit barrier.");
        }
        if (
          requireCapabilityBindingDigest(currentDiagnosis) !== capabilityBindingDigest
          || canonicalJson(currentDiagnosis.doctorReceipt) !== doctorReceiptSnapshot
        ) {
          throw workbenchError(409, "GENERATION_DOCTOR_CHANGED", "The generation doctor receipt changed before the candidate commit barrier.");
        }

        const createdAt = now();
        const scriptVersionId = nextSequenceId("SCRIPT", currentState, "scriptVersion");
        const version = Object.values(currentState.scriptVersions)
          .filter((scriptVersion) => scriptVersion.taskId === task.id)
          .reduce((maximum, scriptVersion) => Math.max(maximum, scriptVersion.version), 0) + 1;
        const plan = { ...output.plan, digest: digest(output.plan.content) };
        const spec = { ...output.spec, digest: digest(output.spec.content) };
        const files = output.files.map((file) => ({ ...file, digest: digest(file.content) }));
        const stagingRef = `.intranet-runtime/script-candidates/${scope.projectId}/${scriptVersionId}/manifest.json`;
        const scriptVersion = {
          id: scriptVersionId,
          projectId: scope.projectId,
          taskId: task.id,
          version,
          status: "candidate",
          protocolVersion: output.protocolVersion,
          provenance: {
            taskRef: { id: task.id, version: task.version, digest: task.digest },
            scenarioDigest: frozenInput.task.scenarioDigest,
            datasetRef: structuredClone(task.datasetRef),
            enabledRecordNames: structuredClone(frozenInput.dataset.enabledRecordNames),
            profileRef: {
              id: frozenProfile.id,
              version: frozenProfile.version,
              digest: frozenProfile.digest,
            },
            toolchain: structuredClone(diagnosis.combination),
            capabilityBindingDigest,
            doctorReceipt: structuredClone(diagnosis.doctorReceipt),
            inputDigest,
            outputDigest: digest(output),
            ...(output.protocolVersion === "playwright-role-output.v2"
              ? {
                  generationRequestId,
                  generationRequestIdentityDigest: digest({ generationRequestId, inputDigest }),
                  transcriptReceipt: structuredClone(output.transcriptReceipt),
                }
              : {}),
          },
          roles: structuredClone(output.roles),
          plan,
          spec,
          files,
          executionDisposition: structuredClone(executionDisposition),
          validation: {
            status: executionDisposition.status === "executable" ? "passed" : "review-required",
            executionDisposition: structuredClone(executionDisposition),
            checks: [
              "frozen-input",
              "official-role-order",
              "doctor-receipt",
              "relative-output-paths",
              "plan-spec-manifest",
              "exact-dataset-loader",
              "one-test-per-enabled-record-shape",
              "no-reviewed-data-literals",
              "post-generation-freshness",
              ...(executionDisposition.status === "non-executing"
                ? ["healer-fixme-non-passing"]
                : ["executable-test"]),
              ...(output.protocolVersion === "playwright-role-output.v2"
                ? ["generation-request-identity", "transcript-receipt"]
                : []),
            ],
          },
          logSummary: structuredClone(output.logSummary),
          stagingRef,
          createdAt,
        };
        scriptVersion.digest = digest(scriptVersion);
        const receiptId = nextSequenceId("RECEIPT", currentState, "receipt");
        const receipt = {
          id: receiptId,
          projectId: scope.projectId,
          taskId: task.id,
          scriptVersionId,
          scriptVersionDigest: scriptVersion.digest,
          status: "committed",
          createdAt,
        };
        currentState.scriptVersions[scriptVersionId] = scriptVersion;
        currentState.scriptLifecycles[scriptVersionId] = {
          lifecycleVersion: 0,
          archivedAt: null,
          reason: null,
          updatedAt: createdAt,
        };
        currentState.receipts[receiptId] = receipt;
        currentState.idempotency[inFlightKey] = {
          commandDigest,
          aggregateKind: "script-version",
          aggregateId: scriptVersionId,
          createdAt,
        };
        appendGovernance(currentState, {
          actorId: scope.actorId,
          projectId: scope.projectId,
          aggregateId: scriptVersionId,
          eventType: "script-version.candidate-created",
          at: createdAt,
          version,
          receiptId,
          capabilityBindingDigest,
          doctorReceiptId: diagnosis.doctorReceipt.id,
          doctorReceiptDigest: diagnosis.doctorReceipt.digest,
          executionDisposition: executionDisposition.status,
        });
        const manifestPath = path.join(candidateRuntimeRoot, scope.projectId, scriptVersionId, "manifest.json");
        throwIfGenerationCancelled(signal);
        await verifySafeCandidateDirectory({
          workspacePath,
          projectId: scope.projectId,
          scriptVersionId,
          create: true,
        });
        await commit([
          [statePath, currentState],
          [manifestPath, { scriptVersion, receipt }],
        ]);
        return scriptVersionResult(currentState, scriptVersion, task.id);
        });
      } catch (error) {
        const completedAt = now();
        if (error?.code === "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED") {
          error.status = 502;
          error.message = "OpenCode role export contained an unconfigured tool.";
        } else if (error?.code === "GENERATION_OPENCODE_ROLE_TOOL_FAILED") {
          error.status = 502;
          error.message = "An OpenCode role tool reported an execution failure.";
        }
        const diagnostics = await recordGenerationFailure({
          scope,
          taskId: task.id,
          generationRequestId,
          inputDigest,
          error,
          startedAt: generationStartedAt,
          completedAt,
        });
        if (error && typeof error === "object") {
          if (error.code === "GENERATION_PLAYWRIGHT_VALIDATION_MISSING") {
            error.message = "The official Playwright JSON reporter did not produce its result file.";
          }
          error.details = {
            ...safeGenerationFailureDetails(error),
            diagnostics: diagnostics || {
              auditId: null,
              generationRequestId,
              taskId: task.id,
              phase: generationFailurePhase(error?.code),
              durationMs: safeDurationMs(generationStartedAt, completedAt),
              governancePath: "/api/intranet/governance",
            },
          };
        }
        throw error;
      }
      })();
      generationInFlight.set(inFlightKey, { commandDigest, promise: generationPromise });
      generationTaskInFlight.set(taskFlightKey, generationPromise);
      try {
        return await generationPromise;
      } finally {
        if (generationInFlight.get(inFlightKey)?.promise === generationPromise) {
          generationInFlight.delete(inFlightKey);
        }
        if (generationTaskInFlight.get(taskFlightKey) === generationPromise) {
          generationTaskInFlight.delete(taskFlightKey);
        }
      }
    },

    async listScriptVersions({ context, taskId } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state, recovery } = await loadState();
      scopedEntity(state.tasks, taskId, scope.projectId, "AUTOMATION_TASK_NOT_FOUND");
      const scriptVersions = Object.values(state.scriptVersions)
        .filter((scriptVersion) => (
          scriptVersion.projectId === scope.projectId
          && scriptVersion.taskId === taskId
          && !state.scriptLifecycles[scriptVersion.id]?.archivedAt
        ))
        .sort((left, right) => left.version - right.version)
        .map((scriptVersion) => structuredClone(scriptVersion));
      return {
        ok: true,
        taskId: String(taskId),
        scriptVersions,
        currentApproved: state.currentApprovedByTask[taskId] || null,
        recovery,
      };
    },

    async previewRun({ context, selections } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state, recovery } = await loadState();
      return buildRunPreview({ state, scope, selections, recovery });
    },

    async createRun({ context, selections, previewDigest, confirm, signal } = {}) {
      const scope = authorize(context, allowedActorId, { requireIdempotency: true });
      if (confirm !== true) {
        throw workbenchError(400, "RUN_CONFIRMATION_REQUIRED", "Explicit human confirmation is required to create a Run.");
      }
      const normalizedPreviewDigest = String(previewDigest || "");
      if (!/^[a-f0-9]{64}$/.test(normalizedPreviewDigest)) {
        throw workbenchError(400, "RUN_PREVIEW_DIGEST_INVALID", "A valid Run preview digest is required.");
      }
      const commandDigest = digest({
        command: "create-run",
        projectId: scope.projectId,
        selections,
        previewDigest: normalizedPreviewDigest,
        confirm: true,
      });
      const flightKey = idempotencyIndex(scope);
      const active = runInFlight.get(flightKey);
      if (active) {
        if (active.commandDigest !== commandDigest) {
          throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
        }
        return active.promise;
      }

      const operation = (async () => {
        const prepared = await withMutationLock(async () => {
          const { state } = await loadState({ forMutation: true });
          const prior = state.idempotency[flightKey];
          if (prior) {
            if (prior.commandDigest !== commandDigest || prior.aggregateKind !== "run") {
              throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
            }
            const runIntent = state.runIntents[prior.aggregateId];
            const runRecord = state.runRecords[prior.aggregateId];
            return {
              terminal: true,
              result: publicRunResult(state, runIntent, runRecord),
            };
          }
          await runAuthorization.assertAllowed({
            phase: "intent",
            scope: structuredClone(scope),
            runIntent: null,
            signal,
          });
          const preview = await buildRunPreview({
            state,
            scope,
            selections,
            recovery: { source: "current", stale: false },
          });
          if (preview.previewDigest !== normalizedPreviewDigest) {
            throw workbenchError(409, "RUN_PREVIEW_DRIFT", "Run eligibility changed; preview and confirm the current inputs again.", {
              expectedPreviewDigest: normalizedPreviewDigest,
              currentPreviewDigest: preview.previewDigest,
            });
          }
          if (preview.blockers.some(({ code }) => code !== "RUN_SCRIPT_NON_EXECUTING")) {
            throw workbenchError(409, "RUN_NOT_EXECUTABLE", "The selected Run contains an execution blocker.");
          }
          const runtimeIdentity = preview.eligible ? await playwrightRunner.identity() : null;
          if (preview.eligible && !isPlainObject(runtimeIdentity)) {
            throw workbenchError(502, "RUNNER_IDENTITY_INVALID", "The Playwright runner identity is invalid.");
          }
          const createdAt = now();
          const runId = nextSequenceId("RUN", state, "run");
          const runIntentPayload = {
            id: runId,
            projectId: scope.projectId,
            actorId: scope.actorId,
            idempotencyKey: scope.idempotencyKey,
            policyVersion: preview.policyVersion,
            previewDigest: preview.previewDigest,
            selections: structuredClone(preview.selections),
            runtimeIdentity: structuredClone(runtimeIdentity),
            runtimeIdentityDigest: runtimeIdentity ? digest(runtimeIdentity) : null,
            eligibility: {
              eligible: preview.eligible,
              blockers: structuredClone(preview.blockers),
            },
            createdAt,
          };
          const runIntent = { ...runIntentPayload, digest: digest(runIntentPayload) };
          let runRecord;
          if (preview.eligible) {
            runRecord = createRunRecord(runIntent, {
              status: "queued",
              startedAt: null,
              completedAt: null,
              executions: [],
              summary: emptyRunSummary(preview.selections.reduce((count, item) => count + item.recordRefs.length, 0)),
              artifacts: [],
              process: null,
              executionOwner: createRunExecutionOwner(workbenchInstanceId, workbenchProcessId, createdAt),
            });
          } else {
            runRecord = createRunRecord(runIntent, blockedRunResult(runIntent, preview.blockers, createdAt));
          }
          state.runIntents[runId] = runIntent;
          setRunRecord(state, runIntent, runRecord);
          const result = publicRunResult(state, runIntent, runRecord);
          state.idempotency[flightKey] = {
            commandDigest,
            aggregateKind: "run",
            aggregateId: runId,
            createdAt,
            result,
          };
          appendGovernance(state, {
            actorId: scope.actorId,
            projectId: scope.projectId,
            aggregateId: runId,
            eventType: preview.eligible ? "run.queued" : "run.blocked",
            at: preview.eligible ? createdAt : runRecord.completedAt,
            status: runRecord.status,
            blocked: Number(runRecord.summary.blocked || 0),
            quarantined: Number(runRecord.summary.quarantined || 0),
          });
          await commit([[statePath, state]]);
          return {
            terminal: !preview.eligible,
            result: structuredClone(result),
            runIntent: structuredClone(runIntent),
          };
        });
        if (prepared.terminal) return prepared.result;

        const runIntent = prepared.runIntent;
        const finalize = (runnerResult, { skipPostBarrier = false } = {}) => withMutationLock(async () => {
          const { state } = await loadState({ forMutation: true });
          const persistedIntent = state.runIntents[runIntent.id];
          const persistedRecord = state.runRecords[runIntent.id];
          if (
            !persistedIntent
            || !persistedRecord
            || persistedIntent.digest !== runIntent.digest
            || persistedIntent.projectId !== scope.projectId
          ) {
            throw workbenchError(409, "RUN_COMMIT_BARRIER_CONFLICT", "The Run changed before its terminal result could be committed.");
          }
          if (isTerminalRunStatus(persistedRecord.status)) {
            return structuredClone({ ok: true, runIntent: persistedIntent, runRecord: persistedRecord });
          }
          if (
            persistedRecord.executionOwner?.instanceId !== workbenchInstanceId
            || persistedRecord.executionOwner?.pid !== workbenchProcessId
          ) {
            throw workbenchError(409, "RUN_EXECUTION_OWNER_CHANGED", "The Run execution owner changed before commit.");
          }
          let finalResult = runnerResult;
          if (persistedRecord.status === "cancelling") {
            finalResult = interruptedRunResult(runIntent, now(), "RUN_CANCELLED");
          } else if (!skipPostBarrier && persistedRecord.status !== "running") {
            finalResult = interruptedRunResult(runIntent, now(), "RUN_COMMIT_STATE_CONFLICT");
          } else {
            try {
              assertRunnerResult(finalResult, runIntent);
              if (!skipPostBarrier) {
                await runAuthorization.assertAllowed({
                  phase: "post",
                  scope: structuredClone(scope),
                  runIntent: structuredClone(runIntent),
                  signal: executionController.signal,
                });
                const currentPreview = await buildRunPreview({
                  state,
                  scope,
                  selections,
                  recovery: { source: "current", stale: false },
                });
                const currentIdentity = await playwrightRunner.identity();
                if (
                  currentPreview.previewDigest !== runIntent.previewDigest
                  || digest(currentIdentity) !== runIntent.runtimeIdentityDigest
                ) {
                  throw workbenchError(409, "RUN_POST_EXECUTION_DRIFT", "Run inputs or runner identity drifted during execution.");
                }
              }
            } catch (error) {
              const code = String(error?.code || (skipPostBarrier ? "RUNNER_RESULT_INVALID" : "RUN_POST_EXECUTION_DRIFT"));
              const preserveTrustedResult = code !== "RUNNER_RESULT_INVALID";
              finalResult = interruptedRunResult(
                runIntent,
                now(),
                code,
                preserveTrustedResult ? finalResult : null,
              );
            }
          }
          try {
            assertRunnerResult(finalResult, runIntent);
          } catch {
            finalResult = interruptedRunResult(runIntent, now(), "RUNNER_RESULT_INVALID");
            assertRunnerResult(finalResult, runIntent);
          }
          const runRecord = createRunRecord(runIntent, finalResult);
          setRunRecord(state, persistedIntent, runRecord);
          const result = publicRunResult(state, persistedIntent, runRecord);
          syncRunIdempotencyResults(state, persistedIntent, runRecord);
          appendGovernance(state, {
            actorId: scope.actorId,
            projectId: scope.projectId,
            aggregateId: runIntent.id,
            eventType: `run.${runRecord.status}`,
            at: runRecord.completedAt,
            status: runRecord.status,
            blocked: Number(runRecord.summary.blocked || 0),
            quarantined: Number(runRecord.summary.quarantined || 0),
            ...(runRecord.barrier ? { barrierCode: runRecord.barrier.code } : {}),
          });
          await commit([[statePath, state]]);
          return structuredClone(result);
        });

        const executionController = new AbortController();
        let unsubscribeRunAuthorization = () => {};
        const abortFromCaller = () => executionController.abort(signal?.reason);
        if (signal?.aborted) abortFromCaller();
        else signal?.addEventListener("abort", abortFromCaller, { once: true });
        const cleanupExecutionController = () => {
          try {
            unsubscribeRunAuthorization();
          } catch {
            // A permission adapter cannot prevent local controller cleanup.
          }
          unsubscribeRunAuthorization = () => {};
          signal?.removeEventListener("abort", abortFromCaller);
          if (runAbortControllers.get(runIntent.id)?.controller === executionController) {
            runAbortControllers.delete(runIntent.id);
          }
        };
        runAbortControllers.set(runIntent.id, {
          projectId: scope.projectId,
          controller: executionController,
          completion: () => runInFlight.get(flightKey)?.promise,
        });

        try {
          if (runAuthorization.subscribe) {
            const unsubscribe = await runAuthorization.subscribe({
              scope: structuredClone(scope),
              runIntent: structuredClone(runIntent),
              onRevoked: (reason) => executionController.abort(
                reason || workbenchError(403, "RUN_AUTHORIZATION_REVOKED", "Run execution permission was revoked."),
              ),
            });
            if (unsubscribe !== undefined && typeof unsubscribe !== "function") {
              throw workbenchError(502, "RUN_AUTHORIZATION_SUBSCRIPTION_INVALID", "Run authorization returned an invalid subscription.");
            }
            unsubscribeRunAuthorization = unsubscribe || (() => {});
          }
          await withMutationLock(async () => {
            if (executionController.signal.aborted) {
              throw workbenchError(409, "RUN_CANCELLED", "The Run was cancelled before Playwright could start.");
            }
            const { state } = await loadState({ forMutation: true });
            const persistedIntent = state.runIntents[runIntent.id];
            const persistedRecord = state.runRecords[runIntent.id];
            if (
              !persistedIntent
              || persistedIntent.digest !== runIntent.digest
              || persistedRecord?.status !== "queued"
              || persistedRecord.executionOwner?.instanceId !== workbenchInstanceId
              || persistedRecord.executionOwner?.pid !== workbenchProcessId
            ) {
              throw workbenchError(409, "RUN_START_STATE_CHANGED", "The queued Run changed before Playwright could start.");
            }
            await runAuthorization.assertAllowed({
              phase: "start",
              scope: structuredClone(scope),
              runIntent: structuredClone(runIntent),
              signal: executionController.signal,
            });
            const currentPreview = await buildRunPreview({
              state,
              scope,
              selections,
              recovery: { source: "current", stale: false },
            });
            const currentIdentity = await playwrightRunner.identity();
            if (
              currentPreview.previewDigest !== runIntent.previewDigest
              || digest(currentIdentity) !== runIntent.runtimeIdentityDigest
            ) {
              throw workbenchError(409, "RUN_START_BARRIER_DRIFT", "Run inputs or runner identity changed before Playwright could start.");
            }
            const startedAt = now();
            const runningRecord = createRunRecord(runIntent, {
              status: "running",
              startedAt,
              completedAt: null,
              executions: [],
              summary: emptyRunSummary(runIntent.selections.reduce((count, item) => count + item.recordRefs.length, 0)),
              artifacts: [],
              process: null,
              executionOwner: structuredClone(persistedRecord.executionOwner),
            });
            setRunRecord(state, state.runIntents[runIntent.id], runningRecord);
            const result = publicRunResult(state, state.runIntents[runIntent.id], runningRecord);
            syncRunIdempotencyResults(state, state.runIntents[runIntent.id], runningRecord);
            appendGovernance(state, {
              actorId: scope.actorId,
              projectId: scope.projectId,
              aggregateId: runIntent.id,
              eventType: "run.started",
              at: startedAt,
              status: "running",
            });
            await commit([[statePath, state]]);
          });
        } catch (error) {
          try {
            const code = String(error?.code || "RUN_START_BARRIER_DRIFT");
            const interruptionCode = String(executionController.signal.reason?.code || "RUN_CANCELLED");
            return await finalize(
              code === "RUN_CANCELLED" || executionController.signal.aborted
                ? interruptedRunResult(runIntent, now(), interruptionCode)
                : blockedBarrierRunResult(runIntent, now(), code),
              { skipPostBarrier: true },
            );
          } finally {
            cleanupExecutionController();
          }
        }

        let runnerResult;
        try {
          runnerResult = await playwrightRunner.execute({
            runIntent: structuredClone(runIntent),
            selections: structuredClone(runIntent.selections),
            signal: executionController.signal,
          });
        } catch (error) {
          runnerResult = interruptedRunResult(
            runIntent,
            now(),
            executionController.signal.aborted
              ? String(executionController.signal.reason?.code || "RUN_CANCELLED")
              : String(error?.code || "RUNNER_PROCESS_FAILED"),
          );
        }
        try {
          return await finalize(runnerResult);
        } finally {
          cleanupExecutionController();
        }
      })();

      runInFlight.set(flightKey, { commandDigest, promise: operation });
      try {
        return await operation;
      } finally {
        if (runInFlight.get(flightKey)?.promise === operation) runInFlight.delete(flightKey);
      }
    },

    async getRun({ context, runId } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state, recovery } = await loadState();
      const runIntent = state.runIntents[String(runId || "")];
      const runRecord = state.runRecords[String(runId || "")];
      if (!runIntent || !runRecord || runIntent.projectId !== scope.projectId) {
        throw workbenchError(404, "RUN_NOT_FOUND", "Run was not found in the current project.");
      }
      return {
        ...publicRunResult(state, runIntent, runRecord),
        recovery,
      };
    },

    async createRunMaintenanceHandoff({
      context,
      runId,
      expectedRunRecordDigest,
      expectedClassificationDigest,
      confirm,
    } = {}) {
      const scope = authorize(context, allowedActorId, { requireIdempotency: true });
      if (confirm !== true) {
        throw workbenchError(
          400,
          "RUN_MAINTENANCE_HANDOFF_CONFIRMATION_REQUIRED",
          "Explicit operator confirmation is required to create a later maintenance handoff.",
        );
      }
      const normalizedRunId = String(runId || "");
      const normalizedRunRecordDigest = String(expectedRunRecordDigest || "");
      const normalizedClassificationDigest = String(expectedClassificationDigest || "");
      if (!isSha256(normalizedRunRecordDigest) || !isSha256(normalizedClassificationDigest)) {
        throw workbenchError(
          400,
          "RUN_MAINTENANCE_HANDOFF_DIGEST_INVALID",
          "Exact RunRecord and classification digests are required.",
        );
      }
      const commandDigest = digest({
        command: "create-run-maintenance-handoff",
        projectId: scope.projectId,
        runId: normalizedRunId,
        expectedRunRecordDigest: normalizedRunRecordDigest,
        expectedClassificationDigest: normalizedClassificationDigest,
        confirm: true,
      });
      const handoffKey = idempotencyIndex(scope);
      return withMutationLock(async () => {
        const { state } = await loadState({ forMutation: true });
        const prior = state.idempotency[handoffKey];
        if (prior) {
          if (prior.commandDigest !== commandDigest || prior.aggregateKind !== "run-maintenance-handoff") {
            throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
          }
          const maintenanceHandoff = state.maintenanceHandoffs[prior.aggregateId];
          return { ok: true, maintenanceHandoff: structuredClone(maintenanceHandoff) };
        }
        const runIntent = state.runIntents[normalizedRunId];
        const runRecord = state.runRecords[normalizedRunId];
        const classification = state.runClassifications[normalizedRunId];
        if (!runIntent || !runRecord || runIntent.projectId !== scope.projectId) {
          throw workbenchError(404, "RUN_NOT_FOUND", "Run was not found in the current project.");
        }
        if (!isTerminalRunStatus(runRecord.status) || !classification) {
          throw workbenchError(409, "RUN_MAINTENANCE_HANDOFF_NOT_TERMINAL", "Only an immutable terminal Run can enter later maintenance.");
        }
        if (
          runRecord.digest !== normalizedRunRecordDigest
          || classification.digest !== normalizedClassificationDigest
        ) {
          throw workbenchError(
            409,
            "RUN_MAINTENANCE_HANDOFF_DRIFT",
            "The Run or deterministic classification changed; reload exact result facts before creating a handoff.",
            {
              currentRunRecordDigest: runRecord.digest,
              currentClassificationDigest: classification.digest,
            },
          );
        }
        if (!classification.entries.some(({ category }) => category !== "passed")) {
          throw workbenchError(409, "RUN_MAINTENANCE_HANDOFF_NOT_REQUIRED", "A passed-only Run has no maintenance result to hand off.");
        }
        await runAuthorization.assertAllowed({
          phase: "maintenance-handoff",
          scope: structuredClone(scope),
          runIntent: structuredClone(runIntent),
        });
        const existing = state.maintenanceHandoffs[normalizedRunId];
        const maintenanceHandoff = existing || buildRunMaintenanceHandoff({
          runIntent,
          runRecord,
          classification,
          actorId: scope.actorId,
          createdAt: now(),
        });
        if (existing && !hasValidRunMaintenanceHandoff(existing, runIntent, runRecord, classification)) {
          throw workbenchError(503, "RUN_MAINTENANCE_HANDOFF_INVALID", "The persisted maintenance handoff failed integrity validation.");
        }
        state.maintenanceHandoffs[normalizedRunId] = maintenanceHandoff;
        const result = { ok: true, maintenanceHandoff: structuredClone(maintenanceHandoff) };
        state.idempotency[handoffKey] = {
          commandDigest,
          aggregateKind: "run-maintenance-handoff",
          aggregateId: normalizedRunId,
          createdAt: now(),
          result,
        };
        if (!existing) {
          appendGovernance(state, {
            actorId: scope.actorId,
            projectId: scope.projectId,
            aggregateId: normalizedRunId,
            eventType: "run.maintenance-handoff-created",
            at: maintenanceHandoff.createdAt,
            maintenanceHandoffDigest: maintenanceHandoff.digest,
            dispatchStatus: maintenanceHandoff.dispatch.status,
          });
        }
        await commit([[statePath, state]]);
        return structuredClone(result);
      });
    },

    async getRunMaintenanceHandoff({ context, runId } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state, recovery } = await loadState();
      const normalizedRunId = String(runId || "");
      const runIntent = state.runIntents[normalizedRunId];
      const maintenanceHandoff = state.maintenanceHandoffs[normalizedRunId];
      if (!runIntent || runIntent.projectId !== scope.projectId || !maintenanceHandoff) {
        throw workbenchError(404, "RUN_MAINTENANCE_HANDOFF_NOT_FOUND", "A maintenance handoff was not found for this Run.");
      }
      return { ok: true, maintenanceHandoff: structuredClone(maintenanceHandoff), recovery };
    },

    async getRunArtifact({ context, runId, artifactId } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state } = await loadState();
      const runIntent = state.runIntents[String(runId || "")];
      const runRecord = state.runRecords[String(runId || "")];
      if (!runIntent || !runRecord || runIntent.projectId !== scope.projectId) {
        throw workbenchError(404, "RUN_NOT_FOUND", "Run was not found in the current project.");
      }
      const artifact = runRecord.artifacts.find((candidate) => candidate.id === String(artifactId || ""));
      if (!artifact) {
        throw workbenchError(404, "RUN_ARTIFACT_NOT_FOUND", "Run artifact was not found.");
      }
      let opened;
      try {
        opened = await playwrightRunner.readArtifact({
          projectId: scope.projectId,
          runId: runIntent.id,
          artifact: structuredClone(artifact),
        });
      } catch (error) {
        if (Number.isInteger(error?.status) && typeof error?.code === "string") throw error;
        throw workbenchError(409, "RUN_ARTIFACT_INTEGRITY_FAILED", "Run artifact could not be verified.");
      }
      const bytes = Buffer.isBuffer(opened?.bytes)
        ? opened.bytes
        : (opened?.bytes instanceof Uint8Array ? Buffer.from(opened.bytes) : null);
      if (
        !bytes
        || bytes.length !== artifact.bytes
        || rawBytesDigest(bytes) !== artifact.digest
        || opened.digest !== artifact.digest
        || opened.contentType !== artifact.contentType
      ) {
        throw workbenchError(409, "RUN_ARTIFACT_INTEGRITY_FAILED", "Run artifact could not be verified.");
      }
      return {
        ok: true,
        artifact: structuredClone(artifact),
        contentType: artifact.contentType,
        bytes,
      };
    },

    async listRuns({ context } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state, recovery } = await loadState();
      const runs = Object.values(state.runIntents)
        .filter((runIntent) => runIntent.projectId === scope.projectId)
        .sort((left, right) => (
          right.createdAt.localeCompare(left.createdAt)
          || right.id.localeCompare(left.id)
        ))
        .map((runIntent) => ({
          runIntent: structuredClone(runIntent),
          runRecord: structuredClone(state.runRecords[runIntent.id]),
          ...(state.runClassifications[runIntent.id]
            ? { classification: structuredClone(state.runClassifications[runIntent.id]) }
            : {}),
          ...(state.maintenanceHandoffs[runIntent.id]
            ? { maintenanceHandoff: structuredClone(state.maintenanceHandoffs[runIntent.id]) }
            : {}),
        }));
      return { ok: true, runs, recovery };
    },

    async cancelRun({ context, runId } = {}) {
      const scope = authorize(context, allowedActorId, { requireIdempotency: true });
      const normalizedRunId = String(runId || "");
      const commandDigest = digest({ command: "cancel-run", projectId: scope.projectId, runId: normalizedRunId });
      const cancelKey = idempotencyIndex(scope);
      const prepared = await withMutationLock(async () => {
        const { state } = await loadState({ forMutation: true });
        const prior = state.idempotency[cancelKey];
        if (prior) {
          if (prior.commandDigest !== commandDigest || prior.aggregateKind !== "run-cancel") {
            throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
          }
          return {
            terminal: true,
            result: {
              ...publicRunResult(
                state,
                state.runIntents[prior.aggregateId],
                state.runRecords[prior.aggregateId],
              ),
              cancelRequested: Boolean(prior.result?.cancelRequested),
            },
          };
        }
        const runIntent = state.runIntents[normalizedRunId];
        let runRecord = state.runRecords[normalizedRunId];
        if (!runIntent || !runRecord || runIntent.projectId !== scope.projectId) {
          throw workbenchError(404, "RUN_NOT_FOUND", "Run was not found in the current project.");
        }
        const cancellable = new Set(["queued", "running", "cancelling"]).has(runRecord.status);
        if (
          cancellable
          && runRecord.executionOwner?.instanceId !== workbenchInstanceId
          && isRunExecutionOwnerAlive(runRecord.executionOwner)
        ) {
          throw workbenchError(
            409,
            "RUN_OWNED_BY_ANOTHER_PROCESS",
            "The Run is still owned by another live workbench process.",
          );
        }
        if (new Set(["queued", "running"]).has(runRecord.status)) {
          runRecord = createRunRecord(runIntent, {
            status: "cancelling",
            startedAt: runRecord.startedAt,
            completedAt: null,
            executions: [],
            summary: emptyRunSummary(runIntent.selections.reduce((count, item) => count + item.recordRefs.length, 0)),
            artifacts: [],
            process: null,
            executionOwner: structuredClone(runRecord.executionOwner),
          });
          setRunRecord(state, runIntent, runRecord);
        }
        const result = {
          ...publicRunResult(state, runIntent, runRecord),
          cancelRequested: cancellable,
        };
        state.idempotency[cancelKey] = {
          commandDigest,
          aggregateKind: "run-cancel",
          aggregateId: normalizedRunId,
          createdAt: now(),
          result,
        };
        syncRunIdempotencyResults(state, runIntent, runRecord);
        appendGovernance(state, {
          actorId: scope.actorId,
          projectId: scope.projectId,
          aggregateId: normalizedRunId,
          eventType: "run.cancel-requested",
          at: now(),
          status: runRecord.status,
          accepted: cancellable,
        });
        await commit([[statePath, state]]);
        return { terminal: !cancellable, result: structuredClone(result) };
      });
      if (prepared.terminal) return prepared.result;

      const active = runAbortControllers.get(normalizedRunId);
      if (active && active.projectId === scope.projectId) {
        active.controller.abort(workbenchError(409, "RUN_CANCELLED", "The Run was cancelled by the operator."));
        try {
          await active.completion();
        } catch {
          // The persisted cancelling state remains authoritative even if the caller disconnected.
        }
      }

      return withMutationLock(async () => {
        const { state } = await loadState({ forMutation: true });
        const prior = state.idempotency[cancelKey];
        if (!prior || prior.commandDigest !== commandDigest || prior.aggregateKind !== "run-cancel") {
          throw workbenchError(409, "RUN_CANCEL_COMMIT_CONFLICT", "The cancellation record changed before completion.");
        }
        const runIntent = state.runIntents[normalizedRunId];
        let runRecord = state.runRecords[normalizedRunId];
        if (!runIntent || !runRecord || runIntent.projectId !== scope.projectId) {
          throw workbenchError(409, "RUN_CANCEL_COMMIT_CONFLICT", "The Run changed before cancellation completion.");
        }
        if (new Set(["queued", "running", "cancelling"]).has(runRecord.status)) {
          runRecord = createRunRecord(runIntent, interruptedRunResult(runIntent, now(), "RUN_CANCELLED"));
          setRunRecord(state, runIntent, runRecord);
          appendGovernance(state, {
            actorId: scope.actorId,
            projectId: scope.projectId,
            aggregateId: normalizedRunId,
            eventType: "run.interrupted",
            at: runRecord.completedAt,
            status: "interrupted",
            barrierCode: "RUN_CANCELLED",
          });
        }
        syncRunIdempotencyResults(state, runIntent, runRecord);
        await commit([[statePath, state]]);
        return structuredClone({
          ...publicRunResult(state, runIntent, runRecord),
          cancelRequested: true,
        });
      });
    },

    async reconcileInterruptedRuns() {
      return withMutationLock(async () => {
        const { state } = await loadState({ forMutation: true });
        const reconciledRunIds = [];
        for (const runIntent of Object.values(state.runIntents)) {
          const current = state.runRecords[runIntent.id];
          if (
            !current
            || !new Set(["queued", "running", "cancelling"]).has(current.status)
            || runAbortControllers.has(runIntent.id)
            || isRunExecutionOwnerAlive(current.executionOwner)
          ) continue;
          const terminal = createRunRecord(
            runIntent,
            interruptedRunResult(runIntent, now(), "RUN_PROCESS_LOST_ON_RESTART"),
          );
          setRunRecord(state, runIntent, terminal);
          syncRunIdempotencyResults(state, runIntent, terminal);
          appendGovernance(state, {
            actorId: "system",
            projectId: runIntent.projectId,
            aggregateId: runIntent.id,
            eventType: "run.interrupted",
            at: terminal.completedAt,
            status: "interrupted",
            barrierCode: "RUN_PROCESS_LOST_ON_RESTART",
          });
          reconciledRunIds.push(runIntent.id);
        }
        if (reconciledRunIds.length > 0) await commit([[statePath, state]]);
        return { ok: true, reconciledRunIds };
      });
    },

    async approveScriptVersion({
      context,
      taskId,
      scriptVersionId,
      expectedScriptVersion,
      expectedScriptDigest,
      expectedCurrentPointerVersion,
      confirm,
    } = {}) {
      return withMutationLock(async () => {
        const scope = authorize(context, allowedActorId, { requireIdempotency: true });
        if (confirm !== true) {
          throw workbenchError(400, "SCRIPT_APPROVAL_CONFIRMATION_REQUIRED", "Explicit human confirmation is required.");
        }
        const commandDigest = digest({
          command: "approve-script-version",
          projectId: scope.projectId,
          taskId,
          scriptVersionId,
          expectedScriptVersion: Number(expectedScriptVersion),
          expectedScriptDigest: String(expectedScriptDigest || ""),
          expectedCurrentPointerVersion: Number(expectedCurrentPointerVersion),
          confirm: true,
        });
        const { state } = await loadState({ forMutation: true });
        const prior = state.idempotency[idempotencyIndex(scope)];
        if (prior) {
          if (prior.commandDigest !== commandDigest || prior.aggregateKind !== "script-review") {
            throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
          }
          return structuredClone(prior.result);
        }
        const task = scopedEntity(state.tasks, taskId, scope.projectId, "AUTOMATION_TASK_NOT_FOUND");
        const scriptVersion = state.scriptVersions[String(scriptVersionId || "")];
        if (!scriptVersion || scriptVersion.projectId !== scope.projectId || scriptVersion.taskId !== task.id) {
          throw workbenchError(404, "SCRIPT_VERSION_NOT_FOUND", "The requested ScriptVersion was not found in the current project.");
        }
        if (
          scriptVersion.version !== Number(expectedScriptVersion)
          || scriptVersion.digest !== String(expectedScriptDigest || "")
        ) {
          throw workbenchError(409, "SCRIPT_VERSION_FRESHNESS_CONFLICT", "ScriptVersion changed; reload before approval.");
        }
        if (state.reviews[scriptVersion.id]) {
          throw workbenchError(409, "SCRIPT_VERSION_ALREADY_REVIEWED", "ScriptVersion already has a review decision.");
        }
        if (state.scriptLifecycles[scriptVersion.id]?.archivedAt) {
          throw workbenchError(409, "SCRIPT_VERSION_ARCHIVED", "An archived ScriptVersion cannot be approved.");
        }
        await verifyScriptStaging(state, scriptVersion);
        const currentPointer = state.currentApprovedByTask[task.id] || null;
        const currentPointerVersion = currentPointer?.pointerVersion || 0;
        if (currentPointerVersion !== Number(expectedCurrentPointerVersion)) {
          throw workbenchError(409, "SCRIPT_APPROVAL_POINTER_CONFLICT", "The approved ScriptVersion pointer changed; reload before approval.");
        }
        const dataset = task.datasetRef ? state.datasets[task.datasetRef.datasetId] : null;
        const profile = generationProfileIndex.get(scriptVersion.provenance.profileRef.id);
        const diagnosis = await scriptDevelopment.doctor();
        const currentCapabilityBindingDigest = diagnosis?.ready
          ? requireCapabilityBindingDigest(diagnosis)
          : "";
        if (
          task.version !== scriptVersion.provenance.taskRef.version
          || task.digest !== scriptVersion.provenance.taskRef.digest
          || !dataset
          || dataset.archivedAt
          || dataset.version !== scriptVersion.provenance.datasetRef.version
          || dataset.digest !== scriptVersion.provenance.datasetRef.digest
          || !dataset.preflight.ready
          || !profile
          || profile.projectId !== scope.projectId
          || profile.reviewStatus !== "approved"
          || profile.version !== scriptVersion.provenance.profileRef.version
          || profile.digest !== scriptVersion.provenance.profileRef.digest
          || !diagnosis?.ready
          || digest(diagnosis.combination) !== digest(scriptVersion.provenance.toolchain)
          || currentCapabilityBindingDigest !== scriptVersion.provenance.capabilityBindingDigest
          || !new Set(["passed", "review-required"]).has(scriptVersion.validation.status)
        ) {
          throw workbenchError(409, "SCRIPT_APPROVAL_FRESHNESS_BLOCKED", "Candidate inputs or validation changed before approval.");
        }
        assertGenerationProfileSafe(profile, diagnosis);
        const approvalFrozenInput = freezeGenerationInput({
          task,
          dataset,
          profile,
          diagnosis: {
            ...diagnosis,
            doctorReceipt: structuredClone(scriptVersion.provenance.doctorReceipt),
          },
        });
        if (digest(approvalFrozenInput) !== scriptVersion.provenance.inputDigest) {
          throw workbenchError(409, "SCRIPT_APPROVAL_FRESHNESS_BLOCKED", "Candidate inputs changed before approval.");
        }
        try {
          const revalidatedOutput = await scriptDevelopment.validate({
            request: {
              ...(scriptVersion.protocolVersion === "playwright-role-output.v2"
                ? { generationRequestId: scriptVersion.provenance.generationRequestId }
                : {}),
              frozenInput: approvalFrozenInput,
              inputDigest: scriptVersion.provenance.inputDigest,
            },
            output: storedGenerationOutput(scriptVersion),
          });
          validateGenerationPlanContent(
            revalidatedOutput.plan.content,
            {
              ...(scriptVersion.protocolVersion === "playwright-role-output.v2"
                ? { generationRequestId: scriptVersion.provenance.generationRequestId }
                : {}),
              frozenInput: approvalFrozenInput,
              inputDigest: scriptVersion.provenance.inputDigest,
            },
          );
          validateGenerationSensitiveContent(revalidatedOutput, {
            sensitiveValues: generationSensitiveValues(sensitiveValues),
          });
          const revalidatedExecutionDisposition = classifyGenerationSpecExecution(
            revalidatedOutput.spec.content,
            {
              healerCompleted: revalidatedOutput.roles.some(({ role }) => role === "healer"),
              healerFixmeProvenance: hasHealerFixmeProvenance(revalidatedOutput),
            },
          );
          if (digest(revalidatedOutput) !== scriptVersion.provenance.outputDigest) {
            throw new Error("candidate output changed under current policy");
          }
          if (
            canonicalJson(revalidatedExecutionDisposition)
            !== canonicalJson(scriptVersion.executionDisposition)
          ) {
            throw new Error("candidate execution disposition changed under current policy");
          }
        } catch {
          throw workbenchError(
            409,
            "SCRIPT_APPROVAL_VALIDATION_BLOCKED",
            "The candidate no longer passes the current deterministic approval policy.",
          );
        }

        const requirementsPath = path.join(dataRoot, "requirements.json");
        const testpointsPath = path.join(dataRoot, "testpoints.json");
        const casesPath = path.join(dataRoot, "cases.json");
        const [requirements, testpoints, cases] = await Promise.all([
          readJson(requirementsPath, {}),
          readJson(testpointsPath, {}),
          readJson(casesPath, {}),
        ]);
        const requirement = requirements[task.compatibilityRefs.requirementId];
        const testPoint = testpoints[task.compatibilityRefs.testPointId];
        const compatibilityCase = cases[task.compatibilityRefs.caseId];
        if (!requirement || !testPoint || !compatibilityCase) {
          throw workbenchError(409, "COMPATIBILITY_PROJECTION_MISSING", "The hidden compatibility projection is incomplete.");
        }
        if (!compatibilityAdapter.isExact({ task, requirement, testPoint, compatibilityCase })) {
          throw workbenchError(409, "COMPATIBILITY_PROJECTION_DRIFT", "The hidden compatibility projection no longer has exact 1:1:1 ownership.");
        }

        const decidedAt = now();
        const reviewDecision = {
          scriptVersionId: scriptVersion.id,
          scriptVersionDigest: scriptVersion.digest,
          decision: "approved",
          actorId: scope.actorId,
          decidedAt,
          validation: {
            doctorReceiptDigest: diagnosis.doctorReceipt.digest,
            generationDoctorReceiptDigest: scriptVersion.provenance.doctorReceipt.digest,
            capabilityBindingDigest: currentCapabilityBindingDigest,
            outputDigest: scriptVersion.provenance.outputDigest,
            validationStatus: scriptVersion.validation.status,
            executionDisposition: structuredClone(scriptVersion.executionDisposition),
          },
        };
        const nextPointer = {
          scriptVersionId: scriptVersion.id,
          scriptVersionDigest: scriptVersion.digest,
          pointerVersion: currentPointerVersion + 1,
          approvedAt: decidedAt,
          approvedBy: scope.actorId,
          validationStatus: scriptVersion.validation.status,
          executionDisposition: structuredClone(scriptVersion.executionDisposition),
        };
        const receiptId = nextSequenceId("RECEIPT", state, "receipt");
        const receipt = {
          id: receiptId,
          projectId: scope.projectId,
          taskId: task.id,
          scriptVersionId: scriptVersion.id,
          scriptVersionDigest: scriptVersion.digest,
          status: "approved",
          createdAt: decidedAt,
        };
        state.reviews[scriptVersion.id] = reviewDecision;
        state.currentApprovedByTask[task.id] = nextPointer;
        state.receipts[receiptId] = receipt;
        compatibilityAdapter.approveScriptVersion({
          compatibilityCase,
          cases,
          scriptVersion,
        });
        const result = {
          ok: true,
          scriptVersion: structuredClone(scriptVersion),
          reviewDecision: structuredClone(reviewDecision),
          currentApproved: structuredClone(nextPointer),
          receipt: structuredClone(receipt),
        };
        state.idempotency[idempotencyIndex(scope)] = {
          commandDigest,
          aggregateKind: "script-review",
          aggregateId: scriptVersion.id,
          createdAt: decidedAt,
          result,
        };
        appendGovernance(state, {
          actorId: scope.actorId,
          projectId: scope.projectId,
          aggregateId: scriptVersion.id,
          eventType: "script-version.approved",
          at: decidedAt,
          version: scriptVersion.version,
          receiptId,
          capabilityBindingDigest: currentCapabilityBindingDigest,
          doctorReceiptId: diagnosis.doctorReceipt.id,
          doctorReceiptDigest: diagnosis.doctorReceipt.digest,
          validationStatus: scriptVersion.validation.status,
          executionDisposition: scriptVersion.executionDisposition.status,
          executionReason: scriptVersion.executionDisposition.reason,
        });
        await commit([
          [statePath, state],
          [casesPath, cases],
        ]);
        return structuredClone(result);
      });
    },

    async rejectScriptVersion({
      context,
      taskId,
      scriptVersionId,
      expectedScriptVersion,
      expectedScriptDigest,
      reason,
    } = {}) {
      return withMutationLock(async () => {
        const scope = authorize(context, allowedActorId, { requireIdempotency: true });
        const normalizedReason = requiredText(reason, "reason", 1_000);
        const commandDigest = digest({
          command: "reject-script-version",
          projectId: scope.projectId,
          taskId,
          scriptVersionId,
          expectedScriptVersion: Number(expectedScriptVersion),
          expectedScriptDigest: String(expectedScriptDigest || ""),
          reason: normalizedReason,
        });
        const { state } = await loadState({ forMutation: true });
        const prior = state.idempotency[idempotencyIndex(scope)];
        if (prior) {
          if (prior.commandDigest !== commandDigest || prior.aggregateKind !== "script-review") {
            throw workbenchError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
          }
          return structuredClone(prior.result);
        }
        const task = scopedEntity(state.tasks, taskId, scope.projectId, "AUTOMATION_TASK_NOT_FOUND");
        const scriptVersion = state.scriptVersions[String(scriptVersionId || "")];
        if (!scriptVersion || scriptVersion.projectId !== scope.projectId || scriptVersion.taskId !== task.id) {
          throw workbenchError(404, "SCRIPT_VERSION_NOT_FOUND", "The requested ScriptVersion was not found in the current project.");
        }
        if (
          scriptVersion.version !== Number(expectedScriptVersion)
          || scriptVersion.digest !== String(expectedScriptDigest || "")
        ) {
          throw workbenchError(409, "SCRIPT_VERSION_FRESHNESS_CONFLICT", "ScriptVersion changed; reload before rejection.");
        }
        if (state.reviews[scriptVersion.id]) {
          throw workbenchError(409, "SCRIPT_VERSION_ALREADY_REVIEWED", "ScriptVersion already has a review decision.");
        }
        if (state.scriptLifecycles[scriptVersion.id]?.archivedAt) {
          throw workbenchError(409, "SCRIPT_VERSION_ARCHIVED", "An archived ScriptVersion cannot be rejected.");
        }
        const decidedAt = now();
        const reviewDecision = {
          scriptVersionId: scriptVersion.id,
          scriptVersionDigest: scriptVersion.digest,
          decision: "rejected",
          reason: normalizedReason,
          actorId: scope.actorId,
          decidedAt,
        };
        const receiptId = nextSequenceId("RECEIPT", state, "receipt");
        const receipt = {
          id: receiptId,
          projectId: scope.projectId,
          taskId: task.id,
          scriptVersionId: scriptVersion.id,
          scriptVersionDigest: scriptVersion.digest,
          status: "rejected",
          createdAt: decidedAt,
        };
        state.reviews[scriptVersion.id] = reviewDecision;
        state.receipts[receiptId] = receipt;
        const result = {
          ok: true,
          scriptVersion: structuredClone(scriptVersion),
          reviewDecision: structuredClone(reviewDecision),
          currentApproved: state.currentApprovedByTask[task.id] || null,
          receipt: structuredClone(receipt),
        };
        state.idempotency[idempotencyIndex(scope)] = {
          commandDigest,
          aggregateKind: "script-review",
          aggregateId: scriptVersion.id,
          createdAt: decidedAt,
          result,
        };
        appendGovernance(state, {
          actorId: scope.actorId,
          projectId: scope.projectId,
          aggregateId: scriptVersion.id,
          eventType: "script-version.rejected",
          at: decidedAt,
          version: scriptVersion.version,
          reason: normalizedReason,
          receiptId,
        });
        await commit([[statePath, state]]);
        return structuredClone(result);
      });
    },

    async getScriptVersion({ context, taskId, scriptVersionId } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state, recovery } = await loadState();
      const task = scopedEntity(state.tasks, taskId, scope.projectId, "AUTOMATION_TASK_NOT_FOUND");
      const scriptVersion = state.scriptVersions[String(scriptVersionId || "")];
      if (
        !scriptVersion
        || scriptVersion.projectId !== scope.projectId
        || scriptVersion.taskId !== task.id
        || state.scriptLifecycles[scriptVersion.id]?.archivedAt
      ) {
        throw workbenchError(404, "SCRIPT_VERSION_NOT_FOUND", "The requested ScriptVersion was not found in the current project.");
      }
      return {
        ok: true,
        scriptVersion: structuredClone(scriptVersion),
        reviewDecision: state.reviews[scriptVersion.id] ? structuredClone(state.reviews[scriptVersion.id]) : null,
        currentApproved: state.currentApprovedByTask[task.id] || null,
        recovery,
      };
    },

    async compareScriptVersions({ context, taskId, scriptVersionId, againstScriptVersionId } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state, recovery } = await loadState();
      const task = scopedEntity(state.tasks, taskId, scope.projectId, "AUTOMATION_TASK_NOT_FOUND");
      const to = state.scriptVersions[String(scriptVersionId || "")];
      const from = state.scriptVersions[String(againstScriptVersionId || "")];
      if (
        !to
        || !from
        || to.projectId !== scope.projectId
        || from.projectId !== scope.projectId
        || to.taskId !== task.id
        || from.taskId !== task.id
        || state.scriptLifecycles[to.id]?.archivedAt
        || state.scriptLifecycles[from.id]?.archivedAt
      ) {
        throw workbenchError(404, "SCRIPT_VERSION_NOT_FOUND", "The requested ScriptVersion was not found in the current project.");
      }
      const provenanceFrom = generationInputProvenance(from.provenance);
      const provenanceTo = generationInputProvenance(to.provenance);
      return {
        ok: true,
        taskId: task.id,
        from: { id: from.id, version: from.version, digest: from.digest },
        to: { id: to.id, version: to.version, digest: to.digest },
        plan: compareArtifact(from.plan, to.plan),
        spec: compareArtifact(from.spec, to.spec),
        provenance: {
          changed: digest(provenanceFrom) !== digest(provenanceTo),
          from: provenanceFrom,
          to: provenanceTo,
        },
        recovery,
      };
    },

    async archiveScriptVersion(command = {}) {
      return transitionScriptLifecycle(command, "archive");
    },

    async restoreScriptVersion(command = {}) {
      return transitionScriptLifecycle(command, "restore");
    },

    async listTasks({ context } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state, recovery } = await loadState();
      const tasks = Object.values(state.tasks)
        .filter((task) => task.projectId === scope.projectId && !task.archivedAt)
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id))
        .map((task) => structuredClone(task));
      return { ok: true, tasks, recovery };
    },

    async getCompatibilityHealth({ context } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state } = await loadState();
      const [requirements, testpoints, cases] = await Promise.all([
        readJson(path.join(dataRoot, "requirements.json"), {}),
        readJson(path.join(dataRoot, "testpoints.json"), {}),
        readJson(path.join(dataRoot, "cases.json"), {}),
      ]);
      const tasks = Object.values(state.tasks).filter((task) => task.projectId === scope.projectId);
      const projectedRequirements = Object.values(requirements).filter(
        (item) => item.projectId === scope.projectId && item.automationTaskId,
      );
      const projectedTestPoints = Object.values(testpoints).filter(
        (item) => item.projectId === scope.projectId && item.automationTaskId,
      );
      const projectedCases = Object.values(cases).filter(
        (item) => item.projectId === scope.projectId && item.automationTaskId,
      );
      const orphanIds = [];
      const approvedScriptBindings = [];
      const taskById = new Map(tasks.map((task) => [task.id, task]));
      for (const [kind, items, refKey] of [
        ["requirement", projectedRequirements, "requirementId"],
        ["test-point", projectedTestPoints, "testPointId"],
        ["case", projectedCases, "caseId"],
      ]) {
        for (const item of items) {
          const task = taskById.get(item.automationTaskId);
          if (!task || task.compatibilityRefs?.[refKey] !== item.id) orphanIds.push(`${kind}:${item.id}`);
        }
      }
      for (const task of tasks) {
        const requirement = requirements[task.compatibilityRefs?.requirementId];
        const testPoint = testpoints[task.compatibilityRefs?.testPointId];
        const compatibilityCase = cases[task.compatibilityRefs?.caseId];
        if (!requirement) orphanIds.push(`task:${task.id}:requirement`);
        if (!testPoint) orphanIds.push(`task:${task.id}:test-point`);
        if (!compatibilityCase) orphanIds.push(`task:${task.id}:case`);
        if (
          requirement
          && testPoint
          && compatibilityCase
          && !compatibilityAdapter.isExact({ task, requirement, testPoint, compatibilityCase })
        ) {
          orphanIds.push(`task:${task.id}:links`);
        }
        const currentPointer = state.currentApprovedByTask[task.id] || null;
        const projectedRef = compatibilityCase?.scriptVersionRef || null;
        if (currentPointer) {
          const approvedVersion = state.scriptVersions[currentPointer.scriptVersionId];
          const projectionMatches = isPlainObject(projectedRef)
            && projectedRef.id === currentPointer.scriptVersionId
            && projectedRef.version === approvedVersion?.version
            && projectedRef.digest === currentPointer.scriptVersionDigest
            && projectedRef.stagingRef === approvedVersion?.stagingRef
            && compatibilityCase?.scriptFile === null
            && compatibilityCase?.status === "script-approved"
            && compatibilityCase?.reviewStatus === "approved";
          if (!projectionMatches) orphanIds.push(`task:${task.id}:approved-script`);
          if (projectionMatches) {
            approvedScriptBindings.push({
              taskId: task.id,
              caseId: compatibilityCase.id,
              scriptFile: compatibilityCase.scriptFile,
              reviewStatus: compatibilityCase.reviewStatus,
              scriptVersionRef: structuredClone(projectedRef),
            });
          }
        } else if (projectedRef) {
          orphanIds.push(`task:${task.id}:unexpected-approved-script`);
        }
      }
      orphanIds.sort();
      approvedScriptBindings.sort((left, right) => left.taskId.localeCompare(right.taskId));
      return {
        ok: true,
        healthy: orphanIds.length === 0,
        taskCount: tasks.length,
        requirementCount: projectedRequirements.length,
        testPointCount: projectedTestPoints.length,
        caseCount: projectedCases.length,
        orphanIds,
        approvedScriptBindings,
      };
    },

    async archiveTask(command = {}) {
      return transitionTaskLifecycle(command, "archive");
    },

    async restoreTask(command = {}) {
      return transitionTaskLifecycle(command, "restore");
    },

    async getTask({ context, taskId } = {}) {
      const scope = authorize(context, allowedActorId);
      const { state, recovery } = await loadState();
      const task = state.tasks[String(taskId || "")];
      if (!task || task.projectId !== scope.projectId || task.archivedAt) {
        throw workbenchError(404, "AUTOMATION_TASK_NOT_FOUND", "AutomationTask was not found in the current project.");
      }
      return { ok: true, task: structuredClone(task), blockers: blockersFor(task), recovery };
    },
  };
}

function createUnavailableScriptDevelopment() {
  return Object.freeze({
    async doctor() {
      return { ok: true, ready: false, blockers: ["GENERATION_ADAPTER_NOT_CONFIGURED"] };
    },
    async develop() {
      throw workbenchError(409, "GENERATION_ADAPTER_NOT_CONFIGURED", "No script development adapter is configured.");
    },
    async validate() {
      throw workbenchError(409, "GENERATION_ADAPTER_NOT_CONFIGURED", "No script development adapter is configured.");
    },
  });
}

function createUnavailablePlaywrightRunner() {
  return Object.freeze({
    async identity() {
      throw workbenchError(409, "RUN_EXECUTION_ADAPTER_NOT_CONFIGURED", "Formal Playwright execution is not configured.");
    },
    async execute() {
      throw workbenchError(409, "RUN_EXECUTION_ADAPTER_NOT_CONFIGURED", "Formal Playwright execution is not configured.");
    },
    async readArtifact() {
      throw workbenchError(409, "RUN_EXECUTION_ADAPTER_NOT_CONFIGURED", "Formal Playwright execution is not configured.");
    },
  });
}

function createAllowAllRunAuthorization() {
  return Object.freeze({
    async assertAllowed() {},
  });
}

async function acquireWorkspaceMutationLock(lockPath, {
  timeoutMs = 30_000,
  retryMs = 20,
  malformedStaleMs = 30_000,
} = {}) {
  await fs.mkdir(path.dirname(lockPath), { recursive: true });
  const token = randomUUID();
  const owner = {
    schemaVersion: "intranet-workbench-mutation-lock.v1",
    pid: process.pid,
    token,
    createdAt: new Date().toISOString(),
  };
  const encodedOwner = `${JSON.stringify(owner)}\n`;
  const deadline = Date.now() + timeoutMs;
  let attempt = 0;
  while (true) {
    let handle;
    try {
      handle = await fs.open(lockPath, "wx", 0o600);
      await handle.writeFile(encodedOwner, "utf8");
      await handle.sync();
      await handle.close();
      handle = null;
      return async () => {
        let current;
        try {
          current = JSON.parse(await fs.readFile(lockPath, "utf8"));
        } catch (error) {
          if (error?.code === "ENOENT") return;
          throw workbenchError(503, "WORKBENCH_MUTATION_LOCK_INVALID", "The workspace mutation lock could not be released safely.");
        }
        if (current?.token !== token || current?.pid !== process.pid) {
          throw workbenchError(503, "WORKBENCH_MUTATION_LOCK_OWNERSHIP_LOST", "The workspace mutation lock ownership changed unexpectedly.");
        }
        await fs.unlink(lockPath);
      };
    } catch (error) {
      if (handle) {
        await handle.close().catch(() => undefined);
        await fs.unlink(lockPath).catch(() => undefined);
      }
      if (error?.code !== "EEXIST") throw error;
    }

    const observed = await inspectWorkspaceMutationLock(lockPath, malformedStaleMs);
    if (observed.stale) {
      try {
        const currentBytes = await fs.readFile(lockPath, "utf8");
        if (currentBytes === observed.bytes) await fs.unlink(lockPath);
        continue;
      } catch (error) {
        if (error?.code === "ENOENT") continue;
        throw error;
      }
    }
    if (Date.now() >= deadline) {
      throw workbenchError(503, "WORKBENCH_MUTATION_LOCK_TIMEOUT", "The workspace is busy with another mutation.");
    }
    attempt += 1;
    await new Promise((resolve) => setTimeout(resolve, Math.min(retryMs + attempt, 100)));
  }
}

async function inspectWorkspaceMutationLock(lockPath, malformedStaleMs) {
  let bytes;
  let stats;
  try {
    [bytes, stats] = await Promise.all([
      fs.readFile(lockPath, "utf8"),
      fs.stat(lockPath),
    ]);
  } catch (error) {
    if (error?.code === "ENOENT") return { bytes: "", stale: false };
    throw error;
  }
  let owner;
  try {
    owner = JSON.parse(bytes);
  } catch {
    owner = null;
  }
  const validOwner = owner?.schemaVersion === "intranet-workbench-mutation-lock.v1"
    && Number.isSafeInteger(owner.pid)
    && owner.pid > 0
    && typeof owner.token === "string"
    && typeof owner.createdAt === "string";
  if (!validOwner) {
    return { bytes, stale: Date.now() - stats.mtimeMs >= malformedStaleMs };
  }
  return {
    bytes,
    stale: owner.pid !== process.pid && !isProcessAlive(owner.pid),
  };
}

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

function emptyRunSummary(total = 0) {
  return {
    total,
    passed: 0,
    failed: 0,
    timedOut: 0,
    interrupted: 0,
    skipped: 0,
    blocked: 0,
    quarantined: 0,
  };
}

function createRunRecord(runIntent, result) {
  const payload = {
    id: runIntent.id,
    projectId: runIntent.projectId,
    runIntentId: runIntent.id,
    runIntentDigest: runIntent.digest,
    status: result.status,
    startedAt: result.startedAt,
    completedAt: result.completedAt,
    executions: structuredClone(result.executions),
    summary: structuredClone(result.summary),
    artifacts: structuredClone(result.artifacts),
    process: structuredClone(result.process ?? null),
    executionOwner: structuredClone(result.executionOwner ?? null),
    ...(result.barrier ? { barrier: structuredClone(result.barrier) } : {}),
  };
  return { ...payload, digest: digest(payload) };
}

function setRunRecord(state, runIntent, runRecord) {
  state.runRecords[runIntent.id] = runRecord;
  if (isTerminalRunStatus(runRecord.status)) {
    const classification = createRunClassification(runIntent, runRecord);
    const existing = state.runClassifications[runIntent.id];
    if (existing && canonicalJson(existing) !== canonicalJson(classification)) {
      throw workbenchError(409, "RUN_CLASSIFICATION_IMMUTABLE", "The persisted Run classification no longer matches immutable result facts.");
    }
    state.runClassifications[runIntent.id] = existing || classification;
  } else if (state.runClassifications[runIntent.id]) {
    throw workbenchError(409, "RUN_CLASSIFICATION_PREMATURE", "A non-terminal Run cannot have a result classification.");
  }
  return runRecord;
}

function publicRunResult(state, runIntent, runRecord, extra = {}) {
  const classification = state.runClassifications[runIntent.id];
  const maintenanceHandoff = state.maintenanceHandoffs[runIntent.id];
  return {
    ok: true,
    runIntent: structuredClone(runIntent),
    runRecord: structuredClone(runRecord),
    ...(classification ? { classification: structuredClone(classification) } : {}),
    ...(maintenanceHandoff ? { maintenanceHandoff: structuredClone(maintenanceHandoff) } : {}),
    ...extra,
  };
}

function createRunExecutionOwner(instanceId, pid, acquiredAt) {
  return { instanceId, pid, acquiredAt };
}

function isRunExecutionOwnerAlive(owner) {
  return isPlainObject(owner)
    && Number.isSafeInteger(owner.pid)
    && owner.pid > 0
    && isProcessAlive(owner.pid);
}

function syncRunIdempotencyResults(state, runIntent, runRecord) {
  for (const record of Object.values(state.idempotency)) {
    if (record.aggregateId !== runIntent.id) continue;
    if (record.aggregateKind === "run") {
      record.result = publicRunResult(state, runIntent, runRecord);
    } else if (record.aggregateKind === "run-cancel") {
      record.result = {
        ...publicRunResult(state, runIntent, runRecord),
        cancelRequested: Boolean(record.result?.cancelRequested),
      };
    }
  }
}

function blockedRunResult(runIntent, blockers, completedAt) {
  const executions = runIntent.selections.flatMap((selection) => {
    const blocker = blockers.find(({ order }) => order === selection.order);
    const nonExecuting = blocker?.code === "RUN_SCRIPT_NON_EXECUTING";
    return selection.recordRefs.map((recordRef, recordOrder) => ({
      id: `${runIntent.id}-EXEC-${String(selection.order + 1).padStart(3, "0")}-${String(recordOrder + 1).padStart(3, "0")}`,
      order: selection.order,
      recordOrder,
      taskRef: structuredClone(selection.taskRef),
      scriptVersionRef: structuredClone(selection.scriptVersionRef),
      profileRef: structuredClone(selection.profileRef),
      datasetRef: structuredClone(selection.datasetRef),
      recordRef: structuredClone(recordRef),
      executionDisposition: {
        status: nonExecuting ? "non-executing" : "executable",
        reason: nonExecuting ? String(blocker.reason || "NON_EXECUTING") : "RUN_BATCH_CONTAINS_NON_EXECUTING",
      },
      nativeStatus: null,
      ...(nonExecuting ? {} : {
        expectedStatus: "passed",
        actualStatus: null,
        nativeOutcome: null,
      }),
      outcome: nonExecuting ? "quarantined" : "blocked",
      attempts: [],
      durationMs: 0,
    }));
  });
  const summary = deriveRunSummary(executions);
  return {
    schemaVersion: RUNNER_RESULT_SCHEMA_VERSION,
    status: "blocked",
    startedAt: null,
    completedAt,
    executions,
    summary,
    artifacts: [],
    process: null,
  };
}

function blockedBarrierRunResult(runIntent, completedAt, code) {
  const executions = runIntent.selections.flatMap((selection) => selection.recordRefs.map((recordRef, recordOrder) => ({
    id: `${runIntent.id}-EXEC-${String(selection.order + 1).padStart(3, "0")}-${String(recordOrder + 1).padStart(3, "0")}`,
    order: selection.order,
    recordOrder,
    taskRef: structuredClone(selection.taskRef),
    scriptVersionRef: structuredClone(selection.scriptVersionRef),
    profileRef: structuredClone(selection.profileRef),
    datasetRef: structuredClone(selection.datasetRef),
    recordRef: structuredClone(recordRef),
    executionDisposition: { status: "executable", reason: null },
    expectedStatus: "passed",
    actualStatus: null,
    nativeOutcome: null,
    outcome: "blocked",
    attempts: [],
    durationMs: 0,
  })));
  const summary = emptyRunSummary(executions.length);
  summary.blocked = executions.length;
  return {
    schemaVersion: RUNNER_RESULT_SCHEMA_VERSION,
    status: "blocked",
    startedAt: null,
    completedAt,
    executions,
    summary,
    artifacts: [],
    process: null,
    barrier: { phase: "start", code },
  };
}

function interruptedRunResult(runIntent, completedAt, code, priorResult = null) {
  const priorExecutions = new Map(
    (Array.isArray(priorResult?.executions) ? priorResult.executions : [])
      .filter((execution) => Number.isSafeInteger(execution?.order) && Number.isSafeInteger(execution?.recordOrder))
      .map((execution) => [`${execution.order}:${execution.recordOrder}`, execution]),
  );
  const executions = runIntent.selections.flatMap((selection) => selection.recordRefs.map((recordRef, recordOrder) => {
    const prior = priorExecutions.get(`${selection.order}:${recordOrder}`);
    return {
        ...(prior ? structuredClone(prior) : {}),
        id: `${runIntent.id}-EXEC-${String(selection.order + 1).padStart(3, "0")}-${String(recordOrder + 1).padStart(3, "0")}`,
        order: selection.order,
        recordOrder,
        taskRef: structuredClone(selection.taskRef),
        scriptVersionRef: structuredClone(selection.scriptVersionRef),
        profileRef: structuredClone(selection.profileRef),
        datasetRef: structuredClone(selection.datasetRef),
        recordRef: structuredClone(recordRef),
        executionDisposition: { status: "executable", reason: null },
        expectedStatus: new Set(["passed", "failed", "skipped"]).has(prior?.expectedStatus)
          ? prior.expectedStatus
          : "passed",
        actualStatus: "interrupted",
        nativeOutcome: null,
        outcome: "interrupted",
        attempts: Array.isArray(prior?.attempts) ? structuredClone(prior.attempts) : [],
        durationMs: Number.isFinite(prior?.durationMs) && prior.durationMs >= 0 ? prior.durationMs : 0,
        barrierCode: code,
      };
  }));
  const summary = emptyRunSummary(executions.length);
  summary.interrupted = executions.length;
  return {
    schemaVersion: RUNNER_RESULT_SCHEMA_VERSION,
    status: "interrupted",
    startedAt: typeof priorResult?.startedAt === "string" ? priorResult.startedAt : null,
    completedAt,
    executions,
    summary,
    artifacts: Array.isArray(priorResult?.artifacts) ? structuredClone(priorResult.artifacts) : [],
    process: structuredClone(priorResult?.process ?? null),
    barrier: { phase: priorResult ? "commit" : "execution", code },
  };
}

function assertRunnerResult(result, runIntent) {
  if (
    !isPlainObject(result)
    || result.schemaVersion !== RUNNER_RESULT_SCHEMA_VERSION
    || !new Set(["blocked", "passed", "failed", "timed-out", "interrupted"]).has(result.status)
    || !Array.isArray(result.executions)
    || !isPlainObject(result.summary)
    || !Array.isArray(result.artifacts)
    || (result.startedAt !== null && typeof result.startedAt !== "string")
    || typeof result.completedAt !== "string"
  ) {
    throw workbenchError(502, "RUNNER_RESULT_INVALID", "The Playwright runner returned an invalid result contract.");
  }
  assertRunExecutionCoverage(result.executions, runIntent, { allowNonExecuting: false });
  const derivedSummary = deriveRunSummary(result.executions);
  if (
    canonicalJson(result.summary) !== canonicalJson(derivedSummary)
    || result.status !== aggregateRunStatus(derivedSummary)
  ) throw workbenchError(502, "RUNNER_RESULT_INVALID", "The Playwright runner summary is not derived from exact execution evidence.");
  const artifactIds = new Set();
  const artifactPaths = new Set();
  for (const artifact of result.artifacts) {
    if (
      !hasValidRunArtifact(
        artifact,
        { id: runIntent.id, projectId: runIntent.projectId, executions: result.executions },
        runIntent,
      )
      || artifactIds.has(artifact.id)
      || artifactPaths.has(artifact.relativePath)
    ) throw workbenchError(502, "RUNNER_RESULT_INVALID", "The Playwright runner returned an invalid artifact reference.");
    artifactIds.add(artifact.id);
    artifactPaths.add(artifact.relativePath);
  }
}

function createRunClassification(runIntent, runRecord) {
  const entries = runRecord.executions.map((execution) => {
    const decision = classifyRunExecution(execution, runRecord);
    return {
      executionId: execution.id,
      executionFactDigest: digest(execution),
      category: decision.category,
      failureClass: decision.failureClass,
      ruleId: decision.ruleId,
      reasonCode: decision.reasonCode,
    };
  });
  const summary = {
    total: entries.length,
    passed: 0,
    failed: 0,
    timedOut: 0,
    interrupted: 0,
    skipped: 0,
    infrastructure: 0,
    nonExecuting: 0,
    failureClasses: {
      assertion: 0,
      locator: 0,
      navigation: 0,
      http: 0,
      workerCrash: 0,
      unknown: 0,
    },
  };
  for (const entry of entries) {
    if (entry.category === "timed-out") summary.timedOut += 1;
    else if (entry.category === "non-executing") summary.nonExecuting += 1;
    else if (Object.hasOwn(summary, entry.category)) summary[entry.category] += 1;
    const failureSummaryKey = entry.failureClass === "worker-crash" ? "workerCrash" : entry.failureClass;
    if (failureSummaryKey && Object.hasOwn(summary.failureClasses, failureSummaryKey)) {
      summary.failureClasses[failureSummaryKey] += 1;
    }
  }
  const sourceFactsDigest = digest({
    runIntentDigest: runIntent.digest,
    runRecordDigest: runRecord.digest,
    executionFactDigests: entries.map(({ executionId, executionFactDigest }) => ({ executionId, executionFactDigest })),
  });
  const payload = {
    policyVersion: RUN_CLASSIFICATION_POLICY_VERSION,
    projectId: runIntent.projectId,
    runId: runIntent.id,
    runIntentDigest: runIntent.digest,
    runRecordDigest: runRecord.digest,
    sourceFactsDigest,
    classifiedAt: runRecord.completedAt,
    entries,
    summary,
  };
  return { ...payload, digest: digest(payload) };
}

function classifyRunExecution(execution, runRecord) {
  const disposition = execution.executionDisposition || {};
  const barrierCode = String(execution.barrierCode || runRecord.barrier?.code || "");
  if (
    disposition.status === "non-executing"
    || disposition.reason === "RUN_BATCH_CONTAINS_NON_EXECUTING"
    || execution.outcome === "quarantined"
  ) {
    return {
      category: "non-executing",
      failureClass: null,
      ruleId: "RUN-CLASSIFY-NON-EXECUTING",
      reasonCode: String(disposition.reason || "NON_EXECUTING"),
    };
  }
  if (barrierCode && !new Set(["RUN_CANCELLED", "RUN_CLIENT_DISCONNECTED"]).has(barrierCode)) {
    return {
      category: "infrastructure",
      failureClass: null,
      ruleId: "RUN-CLASSIFY-INFRASTRUCTURE-BARRIER",
      reasonCode: barrierCode,
    };
  }
  if (execution.actualStatus === "timedOut") {
    return {
      category: "timed-out",
      failureClass: null,
      ruleId: "RUN-CLASSIFY-NATIVE-TIMEOUT",
      reasonCode: "PLAYWRIGHT_TIMED_OUT",
    };
  }
  if (execution.nativeOutcome === "skipped" || execution.actualStatus === "skipped") {
    return {
      category: "skipped",
      failureClass: null,
      ruleId: "RUN-CLASSIFY-NATIVE-SKIPPED",
      reasonCode: "PLAYWRIGHT_SKIPPED",
    };
  }
  if (execution.actualStatus === "interrupted" || execution.outcome === "interrupted") {
    return {
      category: "interrupted",
      failureClass: null,
      ruleId: "RUN-CLASSIFY-INTERRUPTED",
      reasonCode: barrierCode || "PLAYWRIGHT_INTERRUPTED",
    };
  }
  if (execution.nativeOutcome === "unexpected" || execution.actualStatus === "failed") {
    if (execution.nativeOutcome !== "expected") {
      return classifyDeterministicFailure(execution);
    }
  }
  if (
    execution.nativeOutcome === "expected"
    || execution.nativeOutcome === "flaky"
    || execution.actualStatus === "passed"
  ) {
    return {
      category: "passed",
      failureClass: null,
      ruleId: execution.nativeOutcome === "flaky" ? "RUN-CLASSIFY-NATIVE-FLAKY-PASS" : "RUN-CLASSIFY-NATIVE-PASS",
      reasonCode: execution.nativeOutcome === "flaky" ? "PLAYWRIGHT_FLAKY" : "PLAYWRIGHT_EXPECTED",
    };
  }
  return {
    category: "infrastructure",
    failureClass: null,
    ruleId: "RUN-CLASSIFY-UNRESOLVED-FACTS",
    reasonCode: barrierCode || "RUN_RESULT_FACTS_UNRESOLVED",
  };
}

function classifyDeterministicFailure(execution) {
  const facts = deterministicFailureText(execution);
  const rules = [
    {
      failureClass: "worker-crash",
      ruleId: "RUN-CLASSIFY-FAILURE-WORKER-CRASH",
      reasonCode: "PLAYWRIGHT_WORKER_CRASH",
      pattern: /worker process exited unexpectedly|worker.{0,80}(?:crash|exited)|process\.exit|exit code\s*\d+/i,
      category: "infrastructure",
    },
    {
      failureClass: "assertion",
      ruleId: "RUN-CLASSIFY-FAILURE-ASSERTION",
      reasonCode: "ASSERTION_MISMATCH",
      pattern: /\bassertionerror\b|\bexpect(?:\.|\()|\bexpected\s*:|\breceived\s*:/i,
      category: "failed",
    },
    {
      failureClass: "locator",
      ruleId: "RUN-CLASSIFY-FAILURE-LOCATOR",
      reasonCode: "LOCATOR_OR_ELEMENT_FAILURE",
      pattern: /\blocator(?:\.|\(|\s)|strict mode violation|waiting for (?:getby|locator)|element (?:is )?not (?:found|visible|attached)|\bselector\b/i,
      category: "failed",
    },
    {
      failureClass: "navigation",
      ruleId: "RUN-CLASSIFY-FAILURE-NAVIGATION",
      reasonCode: "NAVIGATION_FAILURE",
      pattern: /\b(?:page|frame)\.goto\b|\bnavigation\b|net::err_|waiting for (?:url|load state)|page\.waitforurl/i,
      category: "failed",
    },
    {
      failureClass: "http",
      ruleId: "RUN-CLASSIFY-FAILURE-HTTP",
      reasonCode: "HTTP_FAILURE",
      pattern: /apirequestcontext|\bhttp(?: status)?\s*[45]\d\d\b|\bstatus(?: code)?\s*[45]\d\d\b|\bfetch\b.{0,80}(?:failed|error)/i,
      category: "failed",
    },
  ];
  const matched = rules.find(({ pattern }) => pattern.test(facts));
  if (matched) {
    const { pattern: _pattern, ...decision } = matched;
    return decision;
  }
  return {
    category: "failed",
    failureClass: "unknown",
    ruleId: "RUN-CLASSIFY-FAILURE-UNKNOWN",
    reasonCode: "RULE_UNKNOWN",
  };
}

function deterministicFailureText(execution) {
  const fragments = [];
  let remaining = 64 * 1024;
  const append = (value) => {
    if (remaining <= 0 || value === null || value === undefined) return;
    if (typeof value === "string") {
      const fragment = value.slice(0, remaining);
      fragments.push(fragment);
      remaining -= fragment.length;
      return;
    }
    if (Array.isArray(value)) {
      for (const entry of value) append(entry);
      return;
    }
    if (isPlainObject(value)) {
      for (const key of Object.keys(value).sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))) {
        append(value[key]);
      }
    }
  };
  for (const attempt of Array.isArray(execution.attempts) ? execution.attempts : []) {
    append(attempt?.error);
    append(attempt?.errors);
    append(attempt?.stderr);
  }
  return fragments.join("\n").normalize("NFKC");
}

function hasValidRunClassification(classification, runIntent, runRecord) {
  if (!isPlainObject(classification)) return false;
  try {
    return canonicalJson(classification) === canonicalJson(createRunClassification(runIntent, runRecord));
  } catch {
    return false;
  }
}

function buildRunMaintenanceHandoff({ runIntent, runRecord, classification, actorId, createdAt }) {
  const artifactRefs = structuredClone(runRecord.artifacts);
  const executionRefs = classification.entries.map((entry) => structuredClone(entry));
  const artifactLineageDigest = digest(artifactRefs);
  const executionLineageDigest = digest(executionRefs);
  const lineageDigest = digest({
    runIntentDigest: runIntent.digest,
    runRecordDigest: runRecord.digest,
    classificationDigest: classification.digest,
    sourceFactsDigest: classification.sourceFactsDigest,
    artifactLineageDigest,
    executionLineageDigest,
  });
  const payload = {
    id: `MAINT-${runIntent.id}`,
    contractVersion: "intranet-run-maintenance-handoff.v1",
    status: "ready-for-later-maintenance",
    projectId: runIntent.projectId,
    runId: runIntent.id,
    createdBy: actorId,
    createdAt,
    runIntentDigest: runIntent.digest,
    runRecordDigest: runRecord.digest,
    classificationDigest: classification.digest,
    classificationPolicyVersion: classification.policyVersion,
    sourceFactsDigest: classification.sourceFactsDigest,
    artifactRefs,
    artifactLineageDigest,
    executionRefs,
    executionLineageDigest,
    lineageDigest,
    dispatch: {
      status: "not-invoked",
      target: "later-ai-or-healer-maintenance-flow",
    },
  };
  return { ...payload, digest: digest(payload) };
}

function hasValidRunMaintenanceHandoff(handoff, runIntent, runRecord, classification) {
  if (!isPlainObject(handoff)) return false;
  const { digest: handoffDigest, ...payload } = handoff;
  if (
    !hasExactObjectKeys(handoff, [
      "artifactLineageDigest", "artifactRefs", "classificationDigest", "classificationPolicyVersion",
      "contractVersion", "createdAt", "createdBy", "digest", "dispatch", "executionLineageDigest",
      "executionRefs", "id", "lineageDigest", "projectId", "runId", "runIntentDigest",
      "runRecordDigest", "sourceFactsDigest", "status",
    ])
    || handoff.id !== `MAINT-${runIntent.id}`
    || handoff.contractVersion !== "intranet-run-maintenance-handoff.v1"
    || handoff.status !== "ready-for-later-maintenance"
    || handoff.projectId !== runIntent.projectId
    || handoff.runId !== runIntent.id
    || handoff.createdBy !== runIntent.actorId
    || typeof handoff.createdAt !== "string"
    || !Number.isFinite(Date.parse(handoff.createdAt))
    || new Date(Date.parse(handoff.createdAt)).toISOString() !== handoff.createdAt
    || handoff.runIntentDigest !== runIntent.digest
    || handoff.runRecordDigest !== runRecord.digest
    || handoff.classificationDigest !== classification.digest
    || handoff.classificationPolicyVersion !== classification.policyVersion
    || handoff.sourceFactsDigest !== classification.sourceFactsDigest
    || canonicalJson(handoff.artifactRefs) !== canonicalJson(runRecord.artifacts)
    || handoff.artifactLineageDigest !== digest(handoff.artifactRefs)
    || canonicalJson(handoff.executionRefs) !== canonicalJson(classification.entries)
    || handoff.executionLineageDigest !== digest(handoff.executionRefs)
    || canonicalJson(handoff.dispatch) !== canonicalJson({
      status: "not-invoked",
      target: "later-ai-or-healer-maintenance-flow",
    })
    || handoff.lineageDigest !== digest({
      runIntentDigest: runIntent.digest,
      runRecordDigest: runRecord.digest,
      classificationDigest: classification.digest,
      sourceFactsDigest: classification.sourceFactsDigest,
      artifactLineageDigest: handoff.artifactLineageDigest,
      executionLineageDigest: handoff.executionLineageDigest,
    })
    || !isSha256(String(handoffDigest || ""))
    || digest(payload) !== handoffDigest
  ) return false;
  return classification.entries.some(({ category }) => category !== "passed");
}

function isTerminalRunStatus(status) {
  return new Set(["blocked", "passed", "failed", "timed-out", "interrupted"]).has(status);
}

function assertRunExecutionCoverage(executions, runIntent, { allowNonExecuting }) {
  const expected = runIntent.selections.flatMap((selection) => (
    selection.recordRefs.map((recordRef, recordOrder) => ({ selection, recordRef, recordOrder }))
  ));
  if (executions.length !== expected.length) {
    throw workbenchError(502, "RUNNER_RESULT_INVALID", "The Playwright runner did not cover every frozen record exactly once.");
  }
  for (const [index, execution] of executions.entries()) {
    const { selection, recordRef, recordOrder } = expected[index];
    const expectedId = `${runIntent.id}-EXEC-${String(selection.order + 1).padStart(3, "0")}-${String(recordOrder + 1).padStart(3, "0")}`;
    if (
      !isPlainObject(execution)
      || execution.id !== expectedId
      || execution.order !== selection.order
      || execution.recordOrder !== recordOrder
      || canonicalJson(execution.taskRef) !== canonicalJson(selection.taskRef)
      || canonicalJson(execution.scriptVersionRef) !== canonicalJson(selection.scriptVersionRef)
      || canonicalJson(execution.profileRef) !== canonicalJson(selection.profileRef)
      || canonicalJson(execution.datasetRef) !== canonicalJson(selection.datasetRef)
      || canonicalJson(execution.recordRef) !== canonicalJson(recordRef)
      || !isPlainObject(execution.executionDisposition)
      || !Array.isArray(execution.attempts)
      || !Number.isFinite(execution.durationMs)
      || execution.durationMs < 0
    ) throw workbenchError(502, "RUNNER_RESULT_INVALID", "The Playwright runner execution lineage is incomplete or reordered.");
    if (execution.executionDisposition.status === "non-executing") {
      if (!allowNonExecuting || execution.outcome !== "quarantined" || execution.attempts.length !== 0) {
        throw workbenchError(502, "RUNNER_RESULT_INVALID", "A non-executing script cannot produce formal pass evidence.");
      }
      continue;
    }
    if (execution.executionDisposition.status !== "executable") {
      throw workbenchError(502, "RUNNER_RESULT_INVALID", "The execution disposition is invalid.");
    }
    if (!["passed", "failed", "timed-out", "interrupted", "skipped", "blocked"].includes(execution.outcome)) {
      throw workbenchError(502, "RUNNER_RESULT_INVALID", "The Playwright runner execution outcome is invalid.");
    }
    if (!new Set(["passed", "failed", "skipped"]).has(execution.expectedStatus)) {
      throw workbenchError(502, "RUNNER_RESULT_INVALID", "The Playwright expected status is invalid.");
    }
    if (execution.outcome === "blocked") {
      if (execution.actualStatus !== null || execution.nativeOutcome !== null || execution.attempts.length !== 0) {
        throw workbenchError(502, "RUNNER_RESULT_INVALID", "A start barrier cannot claim native Playwright evidence.");
      }
    } else if (execution.outcome === "interrupted" && execution.actualStatus === "interrupted") {
      if (execution.nativeOutcome !== null) {
        throw workbenchError(502, "RUNNER_RESULT_INVALID", "Interrupted infrastructure evidence cannot claim a native Playwright outcome.");
      }
    } else if (deriveExecutionOutcome(execution) !== execution.outcome) {
      throw workbenchError(502, "RUNNER_RESULT_INVALID", "The Playwright native status does not support the claimed outcome.");
    }
    for (const [attemptOrder, attempt] of execution.attempts.entries()) {
      if (
        !isPlainObject(attempt)
        || attempt.retry !== attemptOrder
        || !new Set(["passed", "failed", "timedOut", "skipped", "interrupted"]).has(attempt.status)
        || !Number.isFinite(attempt.durationMs)
        || attempt.durationMs < 0
      ) throw workbenchError(502, "RUNNER_RESULT_INVALID", "The Playwright attempt evidence is invalid.");
    }
    const finalAttempt = execution.attempts.at(-1);
    if (
      finalAttempt
      && execution.actualStatus !== "interrupted"
      && finalAttempt.status !== execution.actualStatus
    ) throw workbenchError(502, "RUNNER_RESULT_INVALID", "The final Playwright attempt does not match the actual status.");
    if (
      !finalAttempt
      && !new Set(["skipped", "interrupted", "blocked"]).has(execution.outcome)
    ) throw workbenchError(502, "RUNNER_RESULT_INVALID", "A completed Playwright execution requires native attempt evidence.");
  }
}

function deriveExecutionOutcome(execution) {
  if (execution.nativeOutcome === "skipped" || execution.actualStatus === "skipped") return "skipped";
  if (execution.actualStatus === "timedOut") return "timed-out";
  if (execution.actualStatus === "interrupted") return "interrupted";
  if (execution.nativeOutcome === "expected" || execution.nativeOutcome === "flaky") return "passed";
  if (execution.nativeOutcome === "unexpected" || execution.actualStatus === "failed") return "failed";
  if (execution.actualStatus === "passed") return "passed";
  return null;
}

function deriveRunSummary(executions) {
  const summary = emptyRunSummary(executions.length);
  for (const execution of executions) {
    if (execution.outcome === "passed") summary.passed += 1;
    else if (execution.outcome === "failed") summary.failed += 1;
    else if (execution.outcome === "timed-out") summary.timedOut += 1;
    else if (execution.outcome === "interrupted") summary.interrupted += 1;
    else if (execution.outcome === "skipped") summary.skipped += 1;
    else if (execution.outcome === "blocked") summary.blocked += 1;
    else if (execution.outcome === "quarantined") {
      summary.blocked += 1;
      summary.quarantined += 1;
    }
  }
  return summary;
}

function aggregateRunStatus(summary) {
  if (summary.interrupted > 0) return "interrupted";
  if (summary.timedOut > 0) return "timed-out";
  if (summary.failed > 0 || summary.skipped > 0) return "failed";
  if (summary.blocked > 0) return "blocked";
  return "passed";
}

function freezeGenerationInput({ task, dataset, profile, diagnosis }) {
  return {
    task: {
      id: task.id,
      version: task.version,
      digest: task.digest,
      title: task.title,
      scenario: task.scenario,
      scenarioDigest: digest(task.scenario),
    },
    dataset: {
      ref: structuredClone(task.datasetRef),
      records: structuredClone(dataset.records),
      enabledRecordNames: dataset.records.filter(({ enabled }) => enabled).map(({ name }) => name),
    },
    profile: structuredClone(profile),
    toolchain: structuredClone(diagnosis.combination),
    doctorReceipt: structuredClone(diagnosis.doctorReceipt),
  };
}

function requireCapabilityBindingDigest(diagnosis) {
  const receipt = diagnosis?.doctorReceipt;
  const capabilityBindingDigest = resolveDoctorCapabilityBindingDigest(receipt, {
    allowLegacyMissing: true,
  });
  if (!isValidHistoricalDoctorReceipt(receipt) || !capabilityBindingDigest) {
    throw workbenchError(
      409,
      "GENERATION_DOCTOR_RECEIPT_MISSING",
      "Generation requires a stable capability-bound doctor receipt.",
    );
  }
  return capabilityBindingDigest;
}

function isValidHistoricalDoctorReceipt(receipt) {
  if (!isPlainObject(receipt) || !/^[a-f0-9]{64}$/.test(String(receipt.digest || ""))) return false;
  const { digest: receiptDigest, ...payload } = receipt;
  return digest(payload) === receiptDigest
    && Boolean(resolveDoctorCapabilityBindingDigest(receipt, { allowLegacyMissing: true }));
}

function emptyState() {
  return {
    schemaVersion: STATE_VERSION,
    sequences: { task: 0, dataset: 0, scriptVersion: 0, receipt: 0, run: 0, audit: 0, outbox: 0 },
    tasks: {},
    datasets: {},
    scriptVersions: {},
    scriptLifecycles: {},
    currentApprovedByTask: {},
    reviews: {},
    receipts: {},
    legacyNonExecutingScriptVersions: {},
    runIntents: {},
    runRecords: {},
    runClassifications: {},
    legacyRunArtifacts: {},
    maintenanceHandoffs: {},
    idempotency: {},
    audit: [],
    outbox: [],
  };
}

function authorize(context, allowedActorId, { requireIdempotency = false } = {}) {
  const actorId = String(context?.actorId || "").trim();
  const projectId = String(context?.projectId || "").trim();
  const idempotencyKey = String(context?.idempotencyKey || "").trim();
  if (!actorId) {
    throw workbenchError(401, "ACTOR_REQUIRED", "A local operator identity is required.");
  }
  if (actorId !== allowedActorId) {
    throw workbenchError(403, "ACTOR_FORBIDDEN", "The current operator is not allowed to use this local workbench.");
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(projectId)) {
    throw workbenchError(400, "PROJECT_ID_INVALID", "A valid explicit project ID is required.");
  }
  if (requireIdempotency && !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{7,159}$/.test(idempotencyKey)) {
    throw workbenchError(400, "IDEMPOTENCY_KEY_INVALID", "A stable idempotency key is required.");
  }
  return { actorId, projectId, idempotencyKey };
}

function idempotencyIndex(scope) {
  return `${scope.projectId}\n${scope.actorId}\n${scope.idempotencyKey}`;
}

function requiredText(value, field, maxLength) {
  const normalized = String(value || "").trim();
  if (!normalized) {
    throw workbenchError(400, `${field.toUpperCase()}_REQUIRED`, `${field} is required.`);
  }
  if (normalized.length > maxLength) {
    throw workbenchError(400, `${field.toUpperCase()}_TOO_LONG`, `${field} exceeds ${maxLength} characters.`);
  }
  return normalized;
}

function scopedEntity(collection, id, projectId, notFoundCode) {
  const entity = collection[String(id || "")];
  if (!entity || entity.projectId !== projectId || entity.archivedAt) {
    throw workbenchError(404, notFoundCode, "The requested resource was not found in the current project.");
  }
  return entity;
}

function assertGenerationProfileSafe(profile, diagnosis) {
  const allowedProfileKeys = [
    "digest",
    "id",
    "projectId",
    "reviewStatus",
    "secretRefs",
    "targetRef",
    "version",
  ];
  const profileKeys = isPlainObject(profile) ? Object.keys(profile).sort() : [];
  const targetRef = profile?.targetRef;
  const targetKeys = isPlainObject(targetRef) ? Object.keys(targetRef).sort() : [];
  const profileIsReferenceOnly = profileKeys.length === allowedProfileKeys.length
    && profileKeys.every((key, index) => key === allowedProfileKeys[index]);
  const targetIsReferenceOnly = targetKeys.length === 2
    && targetKeys[0] === "id"
    && targetKeys[1] === "kind"
    && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(String(targetRef.id || ""))
    && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(String(targetRef.kind || ""));
  const secretRefsAreReferencesOnly = Array.isArray(profile?.secretRefs)
    && profile.secretRefs.length <= 32
    && profile.secretRefs.every((key) => /^[A-Z][A-Z0-9_]{0,127}$/.test(String(key || "")))
    && new Set(profile.secretRefs).size === profile.secretRefs.length
    && canonicalJson(profile.secretRefs) === canonicalJson([...profile.secretRefs].sort());
  if (!profileIsReferenceOnly || !targetIsReferenceOnly || !secretRefsAreReferencesOnly) {
    throw workbenchError(
      409,
      "GENERATION_PROFILE_INLINE_TARGET_FORBIDDEN",
      "The reviewed profile must contain only neutral target and secret references.",
    );
  }
  const runtimeDoctorRequiresExactBinding = diagnosis?.doctorReceipt?.schemaVersion
    === "intranet-opencode-runtime-doctor.v3";
  if (
    (profile.secretRefs.length > 0 || runtimeDoctorRequiresExactBinding)
    && !hasReviewedGenerationAccess(profile, diagnosis)
  ) {
    throw workbenchError(
      409,
      "GENERATION_PROFILE_PREAUTH_REQUIRED",
      "Generation with target secret references requires a reviewed non-sensitive preauthentication capability.",
      { secretRefs: [...profile.secretRefs].sort() },
    );
  }
}

function hasReviewedGenerationAccess(profile, diagnosis) {
  const receipt = diagnosis?.doctorReceipt;
  const capabilityBinding = receipt?.capabilityBinding;
  const requiresWindowsJobRunner = [
    receipt?.protocols?.promptPolicy,
    diagnosis?.combination?.promptPolicyVersion,
    diagnosis?.supportedCombination?.promptPolicyVersion,
  ].some((policy) => MCP_SETUP_BINDING_PROMPT_POLICIES.has(policy));
  return receipt?.schemaVersion === "intranet-opencode-runtime-doctor.v3"
    && hasCurrentGenerationPromptPolicy(diagnosis)
    && receipt.status === "passed"
    && isValidHistoricalDoctorReceipt(receipt)
    && receipt.generationProfileDigest === profile.digest
    && hasExactRuntimeCapabilityBinding(profile, capabilityBinding, { requiresWindowsJobRunner });
}

function hasCurrentGenerationPromptPolicy(diagnosis) {
  const toolchainPolicies = [
    diagnosis?.combination?.promptPolicyVersion,
    diagnosis?.supportedCombination?.promptPolicyVersion,
  ];
  const receiptPolicy = diagnosis?.doctorReceipt?.protocols?.promptPolicy;
  return toolchainPolicies.every((policy) => (
    typeof policy === "string" && MCP_SETUP_BINDING_PROMPT_POLICIES.has(policy)
  ))
    && (
      receiptPolicy === undefined
      || MCP_SETUP_BINDING_PROMPT_POLICIES.has(receiptPolicy)
    );
}

function hasExactRuntimeCapabilityBinding(profile, binding, { requiresWindowsJobRunner }) {
  const expectedKeys = [
    "baseUrl", "browserTransport", "credentialRef", "isolationContractAttestation",
    "generationProfileDigest", "modelEndpointPolicy", "modelTransport", "networkPolicy",
    "schemaVersion", "secretIsolation", "secretRefs", "seedBundle", "targetBindingDigest",
    "targetClass", "targetRef",
    ...(requiresWindowsJobRunner ? ["windowsJobRunner"] : []),
  ];
  if (
    !hasExactObjectKeys(binding, expectedKeys)
    || binding.schemaVersion !== "intranet-opencode-capability-binding.v1"
    || binding.generationProfileDigest !== profile.digest
    || !isSha256(binding.targetBindingDigest)
    || !["neutral-loopback", "reviewed-intranet"].includes(binding.targetClass)
    || canonicalJson(binding.targetRef) !== canonicalJson(profile.targetRef)
    || !hasExactTargetRef(binding.targetRef)
    || canonicalJson(binding.secretRefs) !== canonicalJson(profile.secretRefs)
    || !hasExactCapabilityValue(binding.baseUrl)
    || !hasExactObjectKeys(binding.credentialRef, ["id", "kind"])
    || binding.credentialRef.kind !== "opencode-auth"
    || !isSafeIdentifier(binding.credentialRef.id)
    || !hasExactModelTransport(binding.modelTransport)
    || !hasExactBrowserTransport(binding.browserTransport)
    || !hasExactNetworkPolicy(binding.networkPolicy)
    || !hasExactPolicyReceipt(binding.modelEndpointPolicy)
    || !hasExactObjectKeys(binding.isolationContractAttestation, ["assuranceClass", "payloadDigest", "receipt"])
    || binding.isolationContractAttestation.assuranceClass !== "operator-reviewed-contract"
    || !isSha256(binding.isolationContractAttestation.payloadDigest)
    || !hasExactReceiptEvidence(binding.isolationContractAttestation.receipt)
    || !hasExactSecretIsolation(profile.secretRefs, binding.secretIsolation)
    || !hasExactSeedBundle(binding.seedBundle)
    || (requiresWindowsJobRunner && !hasExactWindowsJobRunner(binding.windowsJobRunner))
  ) return false;
  return true;
}

function hasExactWindowsJobRunner(value) {
  return hasExactObjectKeys(value, ["contractVersion", "executableDigest", "manifestDigest"])
    && value.contractVersion === "intranet-windows-job-runner.v1"
    && isSha256(value.executableDigest)
    && isSha256(value.manifestDigest);
}

function hasExactObjectKeys(value, keys) {
  return isPlainObject(value)
    && canonicalJson(Object.keys(value).sort()) === canonicalJson([...keys].sort());
}

function hasExactTargetRef(value) {
  return hasExactObjectKeys(value, ["id", "kind"])
    && isSafeIdentifier(value.id)
    && isSafeIdentifier(value.kind);
}

function hasExactCapabilityValue(value) {
  return hasExactObjectKeys(value, ["ref", "valueMac"])
    && isEnvironmentReference(value.ref)
    && isSha256(value.valueMac);
}

function hasExactModelTransport(value) {
  return hasExactObjectKeys(value, [
    "endpointHost", "gatewayUrl", "httpProxy", "httpsProxy", "noProxy", "nodeExtraCaCert",
  ])
    && hasExactCapabilityValue(value.endpointHost)
    && [value.gatewayUrl, value.httpProxy, value.httpsProxy, value.noProxy].every((entry) => (
      entry === null || hasExactCapabilityValue(entry)
    ))
    && (value.nodeExtraCaCert === null || (
      hasExactObjectKeys(value.nodeExtraCaCert, ["identityMac", "ref"])
      && isEnvironmentReference(value.nodeExtraCaCert.ref)
      && isSha256(value.nodeExtraCaCert.identityMac)
    ));
}

function hasExactBrowserTransport(value) {
  return hasExactObjectKeys(value, ["proxy", "strategy"])
    && (
      (value.strategy === "direct" && value.proxy === null)
      || (value.strategy === "playwright-proxy" && hasExactCapabilityValue(value.proxy))
    );
}

function hasExactNetworkPolicy(value) {
  return hasExactObjectKeys(value, ["receipt", "ref"])
    && (
      (value.ref === null && value.receipt === null)
      || (hasExactPolicyRef(value.ref) && hasExactReceiptEvidence(value.receipt))
    );
}

function hasExactPolicyReceipt(value) {
  return hasExactObjectKeys(value, ["receipt", "ref"])
    && hasExactPolicyRef(value.ref)
    && hasExactReceiptEvidence(value.receipt);
}

function hasExactPolicyRef(value) {
  return hasExactObjectKeys(value, ["digest", "id"])
    && isSafeIdentifier(value.id)
    && isSha256(value.digest);
}

function hasExactSecretIsolation(secretRefs, value) {
  if (secretRefs.length === 0) return value === null;
  return hasExactObjectKeys(value, ["receipt"])
    && hasExactReceiptEvidence(value.receipt);
}

function hasExactReceiptEvidence(value) {
  return hasExactObjectKeys(value, ["pathDigest", "receiptDigest"])
    && isSha256(value.pathDigest)
    && isSha256(value.receiptDigest);
}

function hasExactSeedBundle(value) {
  return hasExactObjectKeys(value, ["bundleDigest", "entry", "files", "id", "manifestDigest"])
    && isSafeIdentifier(value.id)
    && isSafeCapabilityPath(value.entry)
    && isSha256(value.manifestDigest)
    && isSha256(value.bundleDigest)
    && Array.isArray(value.files)
    && value.files.length > 0
    && value.files.length <= 32
    && value.files.every((file) => (
      hasExactObjectKeys(file, ["path", "sha256"])
      && isSafeCapabilityPath(file.path)
      && isSha256(file.sha256)
    ))
    && new Set(value.files.map(({ path: filePath }) => filePath)).size === value.files.length
    && value.files.some(({ path: filePath }) => filePath === value.entry);
}

function isSafeCapabilityPath(value) {
  const normalized = String(value || "");
  return normalized.length > 0
    && normalized.length <= 260
    && !normalized.includes("\\")
    && !normalized.startsWith("/")
    && !path.win32.isAbsolute(normalized)
    && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(normalized)
    && normalized.split("/").every((segment) => segment && segment !== "." && segment !== "..");
}

function isEnvironmentReference(value) {
  return /^[A-Z][A-Z0-9_]{0,127}$/.test(String(value || ""));
}

function isSafeIdentifier(value) {
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(String(value || ""));
}

function isSha256(value) {
  return /^[a-f0-9]{64}$/.test(String(value || ""));
}

function hasValidRunSelection(selection, order) {
  if (
    !hasExactObjectKeys(selection, [
      "datasetRef",
      "capabilityBindingDigest",
      "order",
      "profileRef",
      "profileSnapshot",
      "recordRefs",
      "recordSnapshots",
      "scriptVersionRef",
      "specSnapshot",
      "taskRef",
    ])
    || selection.order !== order
    || !hasExactObjectKeys(selection.taskRef, ["digest", "id", "version"])
    || !/^AUT-\d{6}$/.test(selection.taskRef.id)
    || !Number.isSafeInteger(selection.taskRef.version)
    || selection.taskRef.version < 1
    || !isSha256(selection.taskRef.digest)
    || !hasExactObjectKeys(selection.scriptVersionRef, ["digest", "id", "version"])
    || !/^SCRIPT-\d{6}$/.test(selection.scriptVersionRef.id)
    || !Number.isSafeInteger(selection.scriptVersionRef.version)
    || selection.scriptVersionRef.version < 1
    || !isSha256(selection.scriptVersionRef.digest)
    || !hasExactObjectKeys(selection.specSnapshot, ["content", "digest", "path"])
    || !isSafeCapabilityPath(selection.specSnapshot.path)
    || typeof selection.specSnapshot.content !== "string"
    || selection.specSnapshot.digest !== digest(selection.specSnapshot.content)
    || !hasExactObjectKeys(selection.profileRef, ["digest", "id", "version"])
    || !isSafeIdentifier(selection.profileRef.id)
    || !Number.isSafeInteger(selection.profileRef.version)
    || selection.profileRef.version < 1
    || !isSha256(selection.profileRef.digest)
    || !hasExactObjectKeys(selection.profileSnapshot, [
      "digest",
      "id",
      "projectId",
      "reviewStatus",
      "secretRefs",
      "targetRef",
      "version",
    ])
    || selection.profileSnapshot.id !== selection.profileRef.id
    || selection.profileSnapshot.version !== selection.profileRef.version
    || selection.profileSnapshot.digest !== selection.profileRef.digest
    || selection.profileSnapshot.reviewStatus !== "approved"
    || !hasExactTargetRef(selection.profileSnapshot.targetRef)
    || !Array.isArray(selection.profileSnapshot.secretRefs)
    || !isSha256(selection.capabilityBindingDigest)
    || !hasExactObjectKeys(selection.datasetRef, ["datasetId", "digest", "version"])
    || !/^DATA-\d{6}$/.test(selection.datasetRef.datasetId)
    || !Number.isSafeInteger(selection.datasetRef.version)
    || selection.datasetRef.version < 1
    || !isSha256(selection.datasetRef.digest)
    || !Array.isArray(selection.recordRefs)
    || !Array.isArray(selection.recordSnapshots)
    || selection.recordRefs.length === 0
    || selection.recordRefs.length !== selection.recordSnapshots.length
  ) return false;
  for (const [index, recordRef] of selection.recordRefs.entries()) {
    const recordSnapshot = selection.recordSnapshots[index];
    if (
      !hasExactObjectKeys(recordRef, ["digest", "name", "ordinal"])
      || !hasExactObjectKeys(recordSnapshot, ["digest", "name", "ordinal", "record"])
      || typeof recordRef.name !== "string"
      || !Number.isSafeInteger(recordRef.ordinal)
      || recordRef.ordinal < 0
      || !isSha256(recordRef.digest)
      || recordSnapshot.name !== recordRef.name
      || recordSnapshot.ordinal !== recordRef.ordinal
      || recordSnapshot.digest !== recordRef.digest
      || !isPlainObject(recordSnapshot.record)
      || recordSnapshot.record.name !== recordRef.name
      || recordSnapshot.record.enabled !== true
      || recordRef.digest !== digest(recordSnapshot.record)
    ) return false;
  }
  return true;
}

function hasValidRunSummary(runRecord, runIntent) {
  const summaryKeys = ["blocked", "failed", "interrupted", "passed", "quarantined", "skipped", "timedOut", "total"];
  if (
    !hasExactObjectKeys(runRecord.summary, summaryKeys)
    || summaryKeys.some((key) => !Number.isSafeInteger(runRecord.summary[key]) || runRecord.summary[key] < 0)
  ) return false;
  const total = runIntent.selections.reduce((count, selection) => count + selection.recordRefs.length, 0);
  if (runRecord.summary.total !== total || runRecord.summary.quarantined > runRecord.summary.blocked) return false;
  if (new Set(["queued", "running", "cancelling"]).has(runRecord.status)) {
    return runRecord.executions.length === 0
      && runRecord.artifacts.length === 0
      && runRecord.completedAt === null
      && Object.entries(runRecord.summary).every(([key, value]) => key === "total" || value === 0);
  }
  if (typeof runRecord.completedAt !== "string") return false;
  try {
    assertRunExecutionCoverage(runRecord.executions, runIntent, { allowNonExecuting: true });
  } catch {
    return false;
  }
  return canonicalJson(runRecord.summary) === canonicalJson(deriveRunSummary(runRecord.executions))
    && runRecord.status === aggregateRunStatus(runRecord.summary);
}

function hasValidRunArtifact(artifact, runRecord, runIntent = null, { allowLegacyRetention = false } = {}) {
  if (!isPlainObject(artifact)) return false;
  const hasExecutionId = Object.hasOwn(artifact, "executionId");
  const hasAttempt = Object.hasOwn(artifact, "attempt");
  const hasRetention = Object.hasOwn(artifact, "retention");
  const keys = [
    "bytes", "contentType", "digest", "id", "kind", "producer", "producerVersion",
    "relativePath", "runId", "selectionOrder",
    ...(hasRetention ? ["retention"] : []),
    ...(hasExecutionId ? ["executionId"] : []),
    ...(hasAttempt ? ["attempt"] : []),
  ];
  if (
    !hasExactObjectKeys(artifact, keys)
    || !isSafeIdentifier(artifact.id)
    || !isSafeCapabilityPath(artifact.relativePath)
    || !artifact.relativePath.startsWith("artifacts/")
    || !isSha256(artifact.digest)
    || !Number.isSafeInteger(artifact.bytes)
    || artifact.bytes < 0
    || !isSafeArtifactText(artifact.kind, 80)
    || !isSafeArtifactText(artifact.contentType, 255)
    || !isSafeArtifactText(artifact.producer, 80)
    || !isSafeArtifactText(artifact.producerVersion, 80)
    || !Object.hasOwn(ARTIFACT_RETENTION_DAYS_BY_KIND, artifact.kind)
    || !hasValidHtmlArtifactKindPath(artifact)
    || (hasRetention ? !hasValidArtifactRetention(artifact.retention, artifact.kind) : !allowLegacyRetention)
    || artifact.runId !== runRecord.id
    || !Number.isSafeInteger(artifact.selectionOrder)
    || artifact.selectionOrder < 0
    || (runIntent && !runIntent.selections.some(({ order }) => order === artifact.selectionOrder))
    || (hasAttempt && (!hasExecutionId || !Number.isSafeInteger(artifact.attempt) || artifact.attempt < 0))
  ) return false;
  if (hasExecutionId) {
    const execution = Array.isArray(runRecord.executions)
      ? runRecord.executions.find(({ id }) => id === artifact.executionId)
      : null;
    if (
      !isSafeIdentifier(artifact.executionId)
      || !execution
      || execution.order !== artifact.selectionOrder
      || (hasAttempt && !execution.attempts[artifact.attempt])
    ) return false;
  }
  const lineage = {
    runId: artifact.runId,
    selectionOrder: artifact.selectionOrder,
    kind: artifact.kind,
    relativePath: artifact.relativePath,
    ...(hasRetention ? { retention: artifact.retention } : {}),
    ...(hasExecutionId ? { executionId: artifact.executionId } : {}),
    ...(hasAttempt ? { attempt: artifact.attempt } : {}),
  };
  return artifact.id === `ART-${digest(lineage).slice(0, 24)}`;
}

function hasValidHtmlArtifactKindPath(artifact) {
  const selectionName = `selection-${String(artifact.selectionOrder + 1).padStart(3, "0")}`;
  const htmlPrefix = `artifacts/${selectionName}/html/`;
  const isHtmlPath = artifact.relativePath.startsWith(htmlPrefix);
  if (artifact.kind === "html-report") return artifact.relativePath === `${htmlPrefix}index.html`;
  if (artifact.kind === "html-report-data") {
    return artifact.relativePath.startsWith(`${htmlPrefix}data/`)
      && artifact.relativePath.length > `${htmlPrefix}data/`.length;
  }
  if (artifact.kind === "html-resource") {
    return isHtmlPath
      && artifact.relativePath !== `${htmlPrefix}index.html`
      && !artifact.relativePath.startsWith(`${htmlPrefix}data/`);
  }
  return !isHtmlPath;
}

function hasValidArtifactRetention(retention, kind) {
  const days = ARTIFACT_RETENTION_DAYS_BY_KIND[kind];
  if (
    !Number.isSafeInteger(days)
    || !hasExactObjectKeys(retention, ["class", "createdAt", "eligibleAt", "policyId", "policyVersion"])
    || retention.policyId !== ARTIFACT_RETENTION_POLICY_ID
    || retention.policyVersion !== ARTIFACT_RETENTION_POLICY_VERSION
    || typeof retention.createdAt !== "string"
    || typeof retention.eligibleAt !== "string"
  ) return false;
  const createdAt = Date.parse(retention.createdAt);
  const eligibleAt = Date.parse(retention.eligibleAt);
  const expectedClass = days === 30 ? "raw-run-evidence" : "structured-run-result";
  return Number.isFinite(createdAt)
    && Number.isFinite(eligibleAt)
    && new Date(createdAt).toISOString() === retention.createdAt
    && new Date(eligibleAt).toISOString() === retention.eligibleAt
    && eligibleAt === createdAt + (days * 24 * 60 * 60 * 1000)
    && retention.class === expectedClass;
}

function hasValidRunExecutionOwner(owner) {
  return hasExactObjectKeys(owner, ["acquiredAt", "instanceId", "pid"])
    && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(owner.instanceId)
    && Number.isSafeInteger(owner.pid)
    && owner.pid > 0
    && typeof owner.acquiredAt === "string"
    && Number.isFinite(Date.parse(owner.acquiredAt));
}

function isSafeArtifactText(value, maxLength) {
  return typeof value === "string"
    && value.length > 0
    && value.length <= maxLength
    && !/[\r\n\u0000-\u001f\u007f]/.test(value);
}

function generationSensitiveValues(explicitValues) {
  const values = new Set();
  for (const value of Array.isArray(explicitValues) ? explicitValues : []) {
    const resolved = isPlainObject(value) ? value.value : value;
    if (resolved !== undefined && String(resolved).length > 0) values.add(String(resolved));
  }
  return [...values];
}

function throwIfGenerationCancelled(signal) {
  if (signal?.aborted) {
    throw workbenchError(409, "GENERATION_CANCELLED", "Generation was cancelled before the candidate commit barrier.");
  }
}

function datasetName(value) {
  const normalized = String(value || "").trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(normalized)) {
    throw workbenchError(400, "DATASET_NAME_INVALID", "Data set names may contain only letters, numbers, dots, underscores, and hyphens.");
  }
  return normalized;
}

function parseDatasetRecords(jsonText) {
  const source = String(jsonText ?? "");
  if (Buffer.byteLength(source, "utf8") > DATASET_LIMITS.bytes) {
    throw workbenchError(400, "DATASET_JSON_TOO_LARGE", "The JSON data set exceeds the local size limit.");
  }
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw workbenchError(400, "DATASET_JSON_INVALID", "The data set is not valid JSON.");
  }
  if (!isPlainObject(parsed) || !Array.isArray(parsed.records) || parsed.records.length === 0) {
    throw workbenchError(400, "DATASET_RECORDS_REQUIRED", "JSON must contain a non-empty records array.");
  }
  const envelopeKeys = Object.keys(parsed);
  if (envelopeKeys.length !== 1 || envelopeKeys[0] !== "records") {
    throw workbenchError(400, "DATASET_ENVELOPE_KEYS_INVALID", "The JSON envelope may contain only records.");
  }
  if (parsed.records.length > DATASET_LIMITS.records) {
    throw workbenchError(400, "DATASET_RECORD_LIMIT_EXCEEDED", "The JSON data set contains too many records.");
  }
  const names = new Set();
  const budget = { leaves: 0 };
  return parsed.records.map((record, index) => {
    if (!isPlainObject(record) || !isPlainObject(record.data)) {
      throw workbenchError(400, "DATASET_RECORD_INVALID", `Record ${index + 1} must contain a JSON object in data.`);
    }
    const unknownKeys = Object.keys(record).filter((key) => !["name", "enabled", "data"].includes(key));
    if (unknownKeys.length > 0) {
      throw workbenchError(400, "DATASET_RECORD_KEYS_INVALID", `Record ${index + 1} contains unsupported keys.`);
    }
    const name = typeof record.name === "string" ? record.name.trim() : "";
    if (!name || name.length > 120 || names.has(name)) {
      throw workbenchError(400, "DATASET_RECORD_NAME_INVALID", "Each record needs a unique name of 120 characters or fewer.");
    }
    if (record.enabled !== undefined && typeof record.enabled !== "boolean") {
      throw workbenchError(400, "DATASET_RECORD_ENABLED_INVALID", `Record ${name} has a non-boolean enabled value.`);
    }
    inspectDatasetValue(record.data, { depth: 0, budget });
    names.add(name);
    return { name, enabled: record.enabled !== false, data: structuredClone(record.data) };
  });
}

function inspectDatasetValue(value, { depth, budget }) {
  if (depth > DATASET_LIMITS.depth) {
    throw workbenchError(400, "DATASET_NESTING_TOO_DEEP", "The JSON data set exceeds the nesting limit.");
  }
  if (Array.isArray(value)) {
    for (const item of value) inspectDatasetValue(item, { depth: depth + 1, budget });
    return;
  }
  if (isPlainObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      if (DANGEROUS_JSON_KEYS.has(key)) {
        throw workbenchError(400, "DATASET_DANGEROUS_KEY", "The JSON data set contains a forbidden object key.");
      }
      inspectDatasetValue(item, { depth: depth + 1, budget });
    }
    return;
  }
  budget.leaves += 1;
  if (budget.leaves > DATASET_LIMITS.leaves) {
    throw workbenchError(400, "DATASET_LEAF_LIMIT_EXCEEDED", "The JSON data set contains too many values.");
  }
  if (typeof value === "string" && value.includes("${env:") && !secretRefKey(value)) {
    throw workbenchError(
      400,
      "DATASET_SECRET_REF_INVALID",
      "Environment references must use the exact ${env:KEY} form.",
    );
  }
}

function analyzeDataset(records, env) {
  const enabledRecords = records.filter((record) => record.enabled);
  const disabledRecords = records.length - enabledRecords.length;
  const flattened = enabledRecords.map((record) => ({ record, fields: flattenLeaves(record.data) }));
  const paths = [...new Set(flattened.flatMap(({ fields }) => Object.keys(fields)))].sort();
  const fieldTypes = {};
  const issues = [];
  const secretKeys = new Set();

  for (const fieldPath of paths) {
    const observations = flattened
      .filter(({ fields }) => Object.hasOwn(fields, fieldPath))
      .map(({ record, fields }) => ({ record: record.name, value: fields[fieldPath], type: valueType(fields[fieldPath]) }));
    const concreteTypes = [...new Set(observations.map(({ type }) => type))];
    fieldTypes[fieldPath] = concreteTypes.length === 1 ? concreteTypes[0] : "mixed";
    for (const { record, value, type } of observations) {
      if (type === "secret-ref") {
        const key = secretRefKey(value);
        secretKeys.add(key);
        if (!hasEnvironmentReference(env, key)) {
          issues.push({ record, field: fieldPath, status: "missing", code: "ENV_SECRET_MISSING", key });
        }
      }
    }
    if (concreteTypes.length > 1) {
      issues.push({ field: fieldPath, status: "invalid", code: "FIELD_TYPE_MISMATCH", types: concreteTypes.sort() });
    }
    for (const { record } of flattened) {
      if (!Object.hasOwn(flattenLeaves(record.data), fieldPath)) {
        issues.push({ record: record.name, field: fieldPath, status: "missing", code: "FIELD_MISSING" });
      }
    }
  }

  const secretRefs = [...secretKeys].sort().map((key) => ({
    key,
    status: hasEnvironmentReference(env, key) ? "provided" : "missing",
  }));
  const matrixRecords = flattened.map(({ record, fields }) => ({
    name: record.name,
    fields: Object.fromEntries(paths.map((fieldPath) => {
      if (!Object.hasOwn(fields, fieldPath)) {
        return [fieldPath, { status: "missing" }];
      }
      const type = valueType(fields[fieldPath]);
      if (type === "secret-ref") {
        const secretKey = secretRefKey(fields[fieldPath]);
        return [fieldPath, {
          status: hasEnvironmentReference(env, secretKey) ? "provided" : "missing",
          type,
          secretKey,
        }];
      }
      return [fieldPath, {
        status: fieldTypes[fieldPath] === "mixed" ? "invalid" : "provided",
        type,
      }];
    })),
  }));
  return {
    ready: enabledRecords.length > 0 && issues.length === 0,
    recordCounts: { enabled: enabledRecords.length, disabled: disabledRecords },
    fieldTypes,
    secretRefs,
    records: matrixRecords,
    issues,
  };
}

function hasEnvironmentReference(env, key) {
  if ((typeof env !== "object" || env === null) && typeof env !== "function") return false;
  try {
    return Reflect.has(env, key);
  } catch {
    return false;
  }
}

function flattenLeaves(value, prefix = "", out = {}) {
  for (const [key, item] of Object.entries(value || {})) {
    const fieldPath = prefix ? `${prefix}.${key}` : key;
    if (isPlainObject(item)) flattenLeaves(item, fieldPath, out);
    else out[fieldPath] = item;
  }
  return out;
}

function valueType(value) {
  if (typeof value === "string" && secretRefKey(value)) return "secret-ref";
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function secretRefKey(value) {
  return /^\$\{env:([A-Z0-9_]+)\}$/.exec(String(value || ""))?.[1] || "";
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isPathWithin(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

async function verifySafeCandidateDirectory({ workspacePath, projectId, scriptVersionId, create }) {
  const workspaceInfo = await fs.lstat(workspacePath).catch(() => null);
  if (!workspaceInfo?.isDirectory() || workspaceInfo.isSymbolicLink()) {
    throw workbenchError(409, "SCRIPT_STAGING_ROOT_UNSAFE", "Candidate staging requires a regular workspace directory.");
  }
  const realWorkspaceRoot = await fs.realpath(workspacePath);
  let currentPath = workspacePath;
  let realCandidateRoot = "";
  for (const segment of [".intranet-runtime", "script-candidates", projectId, scriptVersionId]) {
    currentPath = path.join(currentPath, segment);
    if (create) {
      try {
        await fs.mkdir(currentPath);
      } catch (error) {
        if (error?.code !== "EEXIST") {
          throw workbenchError(409, "SCRIPT_STAGING_ROOT_UNSAFE", "Candidate staging could not establish an isolated directory.");
        }
      }
    }
    const info = await fs.lstat(currentPath).catch(() => null);
    if (!info?.isDirectory() || info.isSymbolicLink()) {
      throw workbenchError(409, "SCRIPT_STAGING_ROOT_UNSAFE", "Candidate staging contains a linked or invalid directory.");
    }
    const realCurrent = await fs.realpath(currentPath);
    if (!isPathWithin(realWorkspaceRoot, realCurrent)) {
      throw workbenchError(409, "SCRIPT_STAGING_ROOT_UNSAFE", "Candidate staging escaped the workspace boundary.");
    }
    if (segment === "script-candidates") realCandidateRoot = realCurrent;
  }
  return { realWorkspaceRoot, realCandidateRoot };
}

function stageState({ hasDataset }) {
  return {
    task: "ready",
    data: hasDataset ? "ready" : "blocked",
    generation: hasDataset ? "preflight-required" : "blocked",
    approval: "blocked",
    execution: "unavailable",
    results: "unavailable",
  };
}

export function createRequirementTestPointCaseAdapter() {
  return Object.freeze({
    create({ taskId, projectId, title, scenario, createdAt, requirements, testpoints, cases }) {
      const requirementId = nextLegacyId("REQ", requirements);
      const testPointId = nextLegacyId("TP", testpoints);
      const caseId = nextLegacyId("CASE", cases);
      requirements[requirementId] = {
        id: requirementId,
        projectId,
        automationTaskId: taskId,
        title,
        storyText: scenario,
        source: "intranet-manual-scenario",
        version: 1,
        status: "draft",
        updatedAt: createdAt,
      };
      testpoints[testPointId] = {
        id: testPointId,
        projectId,
        automationTaskId: taskId,
        reqId: requirementId,
        title,
        desc: scenario,
        pre: "",
        steps: [scenario],
        expected: [],
        type: "auto",
        typeReason: "User-supplied independent automation scenario",
        status: "pending",
        caseIds: [caseId],
        manualResult: null,
      };
      cases[caseId] = {
        id: caseId,
        projectId,
        automationTaskId: taskId,
        title,
        testPointIds: [testPointId],
        steps: [scenario],
        expected: [],
        dataSet: "",
        datasetRef: null,
        automatable: true,
        scriptFile: null,
        status: "pending",
        reviewStatus: "not-generated",
      };
      return { compatibilityRefs: { requirementId, testPointId, caseId } };
    },

    isExact({ task, requirement, testPoint, compatibilityCase }) {
      const refs = task.compatibilityRefs || {};
      return requirement.id === refs.requirementId
        && requirement.projectId === task.projectId
        && requirement.automationTaskId === task.id
        && testPoint.id === refs.testPointId
        && testPoint.projectId === task.projectId
        && testPoint.automationTaskId === task.id
        && testPoint.reqId === requirement.id
        && testPoint.type === "auto"
        && Array.isArray(testPoint.caseIds)
        && testPoint.caseIds.length === 1
        && testPoint.caseIds[0] === compatibilityCase.id
        && compatibilityCase.id === refs.caseId
        && compatibilityCase.projectId === task.projectId
        && compatibilityCase.automationTaskId === task.id
        && compatibilityCase.automatable === true
        && Array.isArray(compatibilityCase.testPointIds)
        && compatibilityCase.testPointIds.length === 1
        && compatibilityCase.testPointIds[0] === testPoint.id;
    },

    bindDataset({ compatibilityCase, cases, datasetName, datasetRef }) {
      cases[compatibilityCase.id] = {
        ...compatibilityCase,
        dataSet: datasetName,
        datasetRef,
      };
    },

    approveScriptVersion({ compatibilityCase, cases, scriptVersion }) {
      cases[compatibilityCase.id] = {
        ...compatibilityCase,
        scriptFile: null,
        status: "script-approved",
        reviewStatus: "approved",
        scriptVersionRef: {
          id: scriptVersion.id,
          version: scriptVersion.version,
          digest: scriptVersion.digest,
          stagingRef: scriptVersion.stagingRef,
        },
      };
    },

    transitionLifecycle({
      action,
      changedAt,
      requirement,
      testPoint,
      compatibilityCase,
      requirements,
      testpoints,
      cases,
    }) {
      if (action === "archive") {
        requirements[requirement.id] = { ...requirement, status: "archived", archivedAt: changedAt };
        testpoints[testPoint.id] = { ...testPoint, status: "archived", archivedAt: changedAt };
        cases[compatibilityCase.id] = { ...compatibilityCase, status: "archived", archivedAt: changedAt };
        return;
      }
      const { archivedAt: _requirementArchivedAt, ...activeRequirement } = requirement;
      const { archivedAt: _testPointArchivedAt, ...activeTestPoint } = testPoint;
      const { archivedAt: _caseArchivedAt, ...activeCase } = compatibilityCase;
      requirements[requirement.id] = { ...activeRequirement, status: "draft" };
      testpoints[testPoint.id] = { ...activeTestPoint, status: "pending" };
      cases[compatibilityCase.id] = { ...activeCase, status: "pending" };
    },
  });
}

function blockersFor(task) {
  const blockers = [];
  if (!task.datasetRef) {
    blockers.push("Bind a valid JSON data set before generation preflight.");
  } else {
    blockers.push("Run generation preflight against the exact data, profile, and doctor receipt before generation.");
  }
  blockers.push("Approval requires an immutable generated ScriptVersion candidate and explicit human confirmation.");
  blockers.push("Execution and results use the governed project Run contract after script approval.");
  return blockers;
}

function taskResult(task) {
  return { ok: true, task: structuredClone(task), blockers: blockersFor(task) };
}

function scriptVersionResult(state, scriptVersion, taskId) {
  if (!scriptVersion) {
    throw workbenchError(503, "SCRIPT_VERSION_STATE_INVALID", "The stored ScriptVersion is unavailable.");
  }
  return {
    ok: true,
    scriptVersion: structuredClone(scriptVersion),
    currentApproved: state.currentApprovedByTask[String(taskId || "")] || null,
  };
}

function compareArtifact(from, to) {
  return {
    changed: from.digest !== to.digest || from.path !== to.path,
    from: structuredClone(from),
    to: structuredClone(to),
  };
}

function generationInputProvenance(provenance) {
  return {
    taskRef: structuredClone(provenance.taskRef),
    scenarioDigest: provenance.scenarioDigest,
    datasetRef: structuredClone(provenance.datasetRef),
    enabledRecordNames: structuredClone(provenance.enabledRecordNames),
    profileRef: structuredClone(provenance.profileRef),
    toolchain: structuredClone(provenance.toolchain),
    inputDigest: provenance.inputDigest,
  };
}

function normalizeGenerationTranscriptReceipt(output, frozenInput) {
  if (output?.protocolVersion !== "playwright-role-output.v2") return output;
  const outputWithoutReceipt = Object.fromEntries(
    Object.entries(output).filter(([key]) => key !== "transcriptReceipt"),
  );
  const expectedMcpSetupBinding = expectedMcpSetupBindingForDoctor(
    frozenInput?.doctorReceipt,
    frozenInput?.toolchain,
  );
  return {
    ...output,
    transcriptReceipt: validateGenerationTranscriptReceipt(output.transcriptReceipt, {
      expectedEnabledRecordCount: Array.isArray(frozenInput?.dataset?.records)
        ? frozenInput.dataset.records.filter((record) => record?.enabled !== false).length
        : undefined,
      ...(expectedMcpSetupBinding ? { expectedMcpSetupBinding } : {}),
      output: outputWithoutReceipt,
    }),
  };
}

function expectedMcpSetupBindingForDoctor(doctorReceipt, toolchain) {
  const requiresBinding = [
    doctorReceipt?.protocols?.promptPolicy,
    toolchain?.promptPolicyVersion,
  ].some((policy) => MCP_SETUP_BINDING_PROMPT_POLICIES.has(policy));
  if (!requiresBinding) {
    return undefined;
  }
  return deriveExpectedMcpSetupBinding({ doctorReceipt });
}

function storedGenerationOutput(scriptVersion) {
  const artifact = (value) => ({ path: String(value?.path || ""), content: String(value?.content || "") });
  return {
    protocolVersion: scriptVersion.protocolVersion,
    roles: structuredClone(scriptVersion.roles),
    plan: artifact(scriptVersion.plan),
    spec: artifact(scriptVersion.spec),
    files: scriptVersion.files.map(artifact),
    logSummary: structuredClone(scriptVersion.logSummary),
    ...(scriptVersion.protocolVersion === "playwright-role-output.v2"
      ? { transcriptReceipt: structuredClone(scriptVersion.provenance?.transcriptReceipt) }
      : {}),
  };
}

function hasValidStoredGenerationOutput(scriptVersion) {
  try {
    if (!/^[a-f0-9]{64}$/.test(String(scriptVersion.provenance?.outputDigest || ""))) return false;
    if (scriptVersion.protocolVersion === "playwright-role-output.v2") {
      const generationRequestId = String(scriptVersion.provenance?.generationRequestId || "");
      if (!/^GEN-[A-Z0-9][A-Z0-9._-]{7,79}$/.test(generationRequestId)) {
        return false;
      }
      if (
        scriptVersion.provenance?.generationRequestIdentityDigest
        !== digest({ generationRequestId, inputDigest: scriptVersion.provenance?.inputDigest })
      ) {
        return false;
      }
      const storedOutput = storedGenerationOutput(scriptVersion);
      const expectedMcpSetupBinding = expectedMcpSetupBindingForDoctor(
        scriptVersion.provenance?.doctorReceipt,
        scriptVersion.provenance?.toolchain,
      );
      validateGenerationTranscriptReceipt(scriptVersion.provenance?.transcriptReceipt, {
        expectedEnabledRecordCount: Array.isArray(scriptVersion.provenance?.enabledRecordNames)
          ? scriptVersion.provenance.enabledRecordNames.length
          : undefined,
        ...(expectedMcpSetupBinding ? { expectedMcpSetupBinding } : {}),
        output: Object.fromEntries(
          Object.entries(storedOutput).filter(([key]) => key !== "transcriptReceipt"),
        ),
      });
    }
    return digest(storedGenerationOutput(scriptVersion)) === scriptVersion.provenance.outputDigest;
  } catch {
    return false;
  }
}

function hasValidExecutionDisposition(scriptVersion) {
  try {
    const expected = classifyGenerationSpecExecution(scriptVersion.spec?.content, {
      healerCompleted: scriptVersion.roles?.some(({ role }) => role === "healer") === true,
      healerFixmeProvenance: hasHealerFixmeProvenance(storedGenerationOutput(scriptVersion)),
    });
    const expectedValidationStatus = expected.status === "executable" ? "passed" : "review-required";
    const expectedCheck = expected.status === "executable"
      ? "executable-test"
      : "healer-fixme-non-passing";
    return canonicalJson(scriptVersion.executionDisposition) === canonicalJson(expected)
      && scriptVersion.validation?.status === expectedValidationStatus
      && canonicalJson(scriptVersion.validation?.executionDisposition) === canonicalJson(expected)
      && Array.isArray(scriptVersion.validation?.checks)
      && scriptVersion.validation.checks.includes(expectedCheck);
  } catch {
    return false;
  }
}

function hasHealerFixmeProvenance(output) {
  const evidence = output?.transcriptReceipt?.generationEvidence;
  const checkpoint = evidence?.generator?.checkpoint?.content;
  return typeof checkpoint === "string"
    && !containsPlaywrightFixme(checkpoint)
    && evidence?.healer?.changedSpec === true
    && evidence.healer.debugCount > 0
    && evidence.healer.editCount > 0;
}

function nextSequenceId(prefix, state, key) {
  const value = Number(state.sequences[key] || 0) + 1;
  state.sequences[key] = value;
  return `${prefix}-${String(value).padStart(6, "0")}`;
}

function nextLegacyId(prefix, collection) {
  const pattern = new RegExp(`^${prefix}-(\\d+)$`);
  const used = new Set(
    Object.keys(collection || {})
      .map((key) => pattern.exec(key)?.[1])
      .filter(Boolean)
      .map(Number),
  );
  let value = 1;
  while (used.has(value)) value += 1;
  return `${prefix}-${String(value).padStart(3, "0")}`;
}

function appendGovernance(state, event) {
  const auditId = nextSequenceId("AUD", state, "audit");
  const outboxId = nextSequenceId("OUT", state, "outbox");
  state.audit.push({ id: auditId, ...event });
  state.outbox.push({ id: outboxId, auditId, status: "pending", ...event });
  return auditId;
}

function safeDurationMs(startedAt, completedAt) {
  const started = Date.parse(String(startedAt || ""));
  const completed = Date.parse(String(completedAt || ""));
  if (!Number.isFinite(started) || !Number.isFinite(completed) || completed < started) return 0;
  return Math.min(completed - started, Number.MAX_SAFE_INTEGER);
}

function generationFailurePhase(code) {
  const value = String(code || "");
  if (value === "GENERATION_TARGET_BOOTSTRAP_FAILED") return "target-bootstrap";
  if (value.startsWith("GENERATION_PLAYWRIGHT_")) return "playwright-validation";
  if (
    value === "GENERATION_FRESHNESS_CHANGED"
    || value === "GENERATION_PROFILE_CHANGED"
    || value === "GENERATION_TOOLCHAIN_CHANGED"
    || value === "GENERATION_DOCTOR_CHANGED"
    || value.startsWith("SCRIPT_STAGING_")
  ) return "finalization";
  if (value.includes("PROCESS") || value === "GENERATION_CANCELLED") return "generation-process";
  if (
    value.includes("CONFIGURATION")
    || value.includes("DOCTOR")
    || value.includes("PREFLIGHT")
      || /^GENERATION_OPENCODE_(?:AUTH|CAPABILITY|CLI|EFFECTIVE_CONFIG|MCP|MODEL|NETWORK|PROXY|REGION)/u.test(value)
  ) return "configuration";
  if (
    value.startsWith("GENERATION_OPENCODE_")
    || value.startsWith("GENERATION_ROLE_")
    || value.includes("OUTPUT")
    || value.includes("TRANSCRIPT")
  ) return "agent-flow";
  return "generation";
}

function safeGenerationFailureDetails(error) {
  if (error?.code === "GENERATION_PLAYWRIGHT_VALIDATION_MISSING") {
    return safeOfficialValidationMissingDetails(error);
  }
  if (error?.code === "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED") {
    return safeUnauthorizedExportToolDetails(error);
  }
  if (error?.code === "GENERATION_OPENCODE_ROLE_TOOL_FAILED") {
    return safeRoleToolFailureDetails(error);
  }
  const source = isPlainObject(error?.details) ? error.details : {};
  const details = {};
  for (const key of [
    "stderrBytes", "stdoutBytes", "failedTestCount", "limitBytes", "attemptCount", "eventIndex",
    "roleAttempt", "downstreamRolesStarted",
  ]) {
    const value = source[key];
    if (!Number.isSafeInteger(value) || value < 0) continue;
    details[key] = value;
  }
  for (const key of ["blocker", "triggerCode"]) {
    const code = String(source[key] || "");
    if (/^[A-Z][A-Z0-9_]{2,127}$/.test(code)) details[key] = code;
  }
  if (["planner", "generator", "healer"].includes(source.role)) details.role = source.role;
  if (SAFE_GENERATION_TIMEOUT_STAGES.has(source.stage)) details.stage = source.stage;
  if (SAFE_OFFICIAL_VALIDATION_PROCESS_OUTCOMES.has(source.processOutcome)) {
    details.processOutcome = source.processOutcome;
  }
  if (SAFE_OFFICIAL_VALIDATION_REPORT_OUTCOMES.has(source.reportOutcome)) {
    details.reportOutcome = source.reportOutcome;
  }
  if (SAFE_GENERATION_TOOL_PREDICATES.has(source.predicate)) details.predicate = source.predicate;
  if (isPlainObject(source.counts)) {
    const counts = Object.fromEntries(
      ["readLog", "setup", "write"].flatMap((key) => (
        Number.isSafeInteger(source.counts[key]) && source.counts[key] >= 0
          ? [[key, source.counts[key]]]
          : []
      )),
    );
    if (Object.keys(counts).length > 0) details.counts = counts;
  }
  if (SAFE_GENERATION_TOOL_CLASSES.has(source.toolClass)) details.toolClass = source.toolClass;
  if (SAFE_GENERATION_ERROR_CLASSES.has(source.errorClass)) details.errorClass = source.errorClass;
  if (typeof source.recoveryAttempted === "boolean") {
    details.recoveryAttempted = source.recoveryAttempted;
  }
  if (["pending", "running", "completed", "error", "invalid"].includes(source.statusCategory)) {
    details.statusCategory = source.statusCategory;
  }
  if (Array.isArray(source.attempts)) {
    const attempts = source.attempts.slice(0, 6).flatMap((attempt) => (
      isPlainObject(attempt)
      && Number.isSafeInteger(attempt.attempt)
      && attempt.attempt >= 1
      && ["planner", "generator", "healer"].includes(attempt.role)
      && SAFE_GENERATION_TOOL_CLASSES.has(attempt.toolClass)
      && SAFE_GENERATION_ERROR_CLASSES.has(attempt.errorClass)
        ? [{
            attempt: attempt.attempt,
            errorClass: attempt.errorClass,
            role: attempt.role,
            toolClass: attempt.toolClass,
          }]
        : []
    ));
    if (attempts.length > 0) details.attempts = attempts;
  }
  if (["stdout", "stderr"].includes(source.stream)) details.stream = source.stream;
  if (["failed", "interrupted", "timedout"].includes(source.validationStatus)) {
    details.validationStatus = source.validationStatus;
  }
  if (Array.isArray(source.blockers)) {
    const blockers = error?.code === "GENERATION_SPEC_STATIC_VALIDATION_FAILED"
      ? normalizeGenerationSpecStaticBlockers(source.blockers)
      : [...new Set(source.blockers
          .map((value) => String(value || ""))
          .filter((value) => /^[A-Z][A-Z0-9_]{2,127}$/.test(value)))].sort();
    if (blockers.length > 0) details.blockers = blockers;
  }
  if (Array.isArray(source.secondaryFailureCodes)) {
    const secondaryFailureCodes = [...new Set(source.secondaryFailureCodes
      .map((value) => String(value || ""))
      .filter((value) => SAFE_GENERATION_SECONDARY_FAILURE_CODES.has(value)))].sort();
    if (secondaryFailureCodes.length > 0) details.secondaryFailureCodes = secondaryFailureCodes;
  }
  return details;
}

function safeUnauthorizedExportToolDetails(error) {
  const source = isPlainObject(error?.details) ? error.details : {};
  if (
    !Number.isSafeInteger(source.eventIndex)
    || source.eventIndex < 0
    || source.predicate !== "TOOL_NAME_UNAUTHORIZED"
    || !["pending", "running", "completed", "error"].includes(source.statusCategory)
  ) return {};
  return {
    eventIndex: source.eventIndex,
    predicate: source.predicate,
    statusCategory: source.statusCategory,
  };
}

function safeRoleToolFailureDetails(error) {
  const source = isPlainObject(error?.details) ? error.details : {};
  const coreFieldsValid = Number.isSafeInteger(source.eventIndex)
    && source.eventIndex >= 0
    && Number.isSafeInteger(source.errorToolPartCount)
    && source.errorToolPartCount >= 0
    && ["planner", "generator", "healer"].includes(source.role)
    && SAFE_GENERATION_TOOL_CLASSES.has(source.toolClass);
  const repairedInvalidInput = source.predicate === "TOOL_INPUT_INVALID"
    && source.statusCategory === "completed"
    && source.errorClass === "tool-execution"
    && (source.errorToolPartCount === 0 || source.role === "generator");
  const reportedToolError = source.predicate === "TOOL_STATE_ERROR"
    && source.statusCategory === "error"
    && source.errorToolPartCount >= 1
    && roleToolStateErrorClassReachable(source.errorClass, source.toolClass);
  if (!coreFieldsValid || (!repairedInvalidInput && !reportedToolError)) return {};
  const details = {
    errorClass: source.errorClass,
    errorToolPartCount: source.errorToolPartCount,
    eventIndex: source.eventIndex,
    predicate: source.predicate,
    role: source.role,
    statusCategory: source.statusCategory,
    toolClass: source.toolClass,
  };
  if (source.downstreamRolesStarted === 0) details.downstreamRolesStarted = 0;
  if (typeof source.recoveryAttempted === "boolean") {
    details.recoveryAttempted = source.recoveryAttempted;
  }
  const attempts = safeRoleToolFailureAttempts(source);
  if (attempts) {
    details.attempts = attempts;
    details.roleAttempt = source.roleAttempt;
  }
  if (Array.isArray(source.secondaryFailureCodes)) {
    const secondaryFailureCodes = [...new Set(source.secondaryFailureCodes
      .map((value) => String(value || ""))
      .filter((value) => SAFE_GENERATION_SECONDARY_FAILURE_CODES.has(value)))].sort();
    if (secondaryFailureCodes.length > 0) details.secondaryFailureCodes = secondaryFailureCodes;
  }
  return details;
}

function safeRoleToolFailureAttempts(source) {
  if (
    !Array.isArray(source.attempts)
    || source.attempts.length === 0
    || source.attempts.length > SAFE_ROLE_TOOL_FAILURE_ATTEMPT_LIMIT
    || !Number.isSafeInteger(source.roleAttempt)
    || source.roleAttempt < 1
    || source.roleAttempt > SAFE_ROLE_TOOL_FAILURE_ROLE_ATTEMPT_LIMIT
  ) return null;
  const attempts = [];
  for (const attempt of source.attempts) {
    if (
      !isPlainObject(attempt)
      || !Number.isSafeInteger(attempt.attempt)
      || attempt.attempt < 1
      || attempt.attempt > SAFE_ROLE_TOOL_FAILURE_ROLE_ATTEMPT_LIMIT
      || !["planner", "generator", "healer"].includes(attempt.role)
      || !SAFE_GENERATION_TOOL_CLASSES.has(attempt.toolClass)
      || !SAFE_GENERATION_ERROR_CLASSES.has(attempt.errorClass)
    ) return null;
    attempts.push({
      attempt: attempt.attempt,
      errorClass: attempt.errorClass,
      role: attempt.role,
      toolClass: attempt.toolClass,
    });
  }
  const last = attempts.at(-1);
  if (
    last.attempt !== source.roleAttempt
    || last.errorClass !== source.errorClass
    || last.role !== source.role
    || last.toolClass !== source.toolClass
  ) return null;
  return attempts;
}

function roleToolStateErrorClassReachable(errorClass, toolClass) {
  if (!SAFE_GENERATION_ERROR_CLASSES.has(errorClass) || toolClass === "setup") return false;
  if (errorClass === "timeout") return true;
  if (toolClass === "browser-navigation") {
    return ["navigation-invalid", "navigation-unreachable"].includes(errorClass);
  }
  if (toolClass === "browser-assertion") return errorClass === "assertion-not-satisfied";
  if (["generator-write", "file-edit", "plan-save"].includes(toolClass)) {
    return errorClass === "write-failed";
  }
  if (toolClass === "test-run") return errorClass === "test-failed";
  return errorClass === "tool-execution";
}

function safeOfficialValidationMissingDetails(error) {
  const source = isPlainObject(error?.details) ? error.details : {};
  const details = {
    role: "healer",
    stage: "final-playwright-validation",
  };
  if (SAFE_OFFICIAL_VALIDATION_PROCESS_OUTCOMES.has(source.processOutcome)) {
    details.processOutcome = source.processOutcome;
  }
  if (SAFE_OFFICIAL_VALIDATION_REPORT_OUTCOMES.has(source.reportOutcome)) {
    details.reportOutcome = source.reportOutcome;
  }
  if (
    Number.isSafeInteger(source.stderrBytes)
    && source.stderrBytes >= 0
    && source.stderrBytes <= SAFE_OFFICIAL_VALIDATION_STDERR_BYTES
  ) details.stderrBytes = source.stderrBytes;
  if (
    Number.isSafeInteger(source.stdoutBytes)
    && source.stdoutBytes >= 0
    && source.stdoutBytes <= SAFE_OFFICIAL_VALIDATION_STDOUT_BYTES
  ) details.stdoutBytes = source.stdoutBytes;
  if (Array.isArray(source.secondaryFailureCodes)) {
    const secondaryFailureCodes = [...new Set(source.secondaryFailureCodes
      .map((value) => String(value || ""))
      .filter((value) => SAFE_GENERATION_SECONDARY_FAILURE_CODES.has(value)))].sort();
    if (secondaryFailureCodes.length > 0) details.secondaryFailureCodes = secondaryFailureCodes;
  }
  return details;
}

function digest(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function rawBytesDigest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

async function readWorkbenchState(filePath, env) {
  const state = upgradeWorkbenchState(JSON.parse(await fs.readFile(filePath, "utf8")));
  if (!isValidWorkbenchState(state)) {
    throw new SyntaxError("Invalid intranet workbench state shape");
  }
  try {
    for (const dataset of Object.values(state.datasets)) {
      dataset.preflight = analyzeDataset(dataset.records, env);
    }
  } catch {
    throw new SyntaxError("Invalid intranet workbench dataset shape");
  }
  return state;
}

function upgradeWorkbenchState(state) {
  if (!isPlainObject(state)) return state;
  let upgraded = state;
  if (upgraded.schemaVersion === 1) {
    upgraded = {
      ...upgraded,
      schemaVersion: 2,
      sequences: {
        ...upgraded.sequences,
        scriptVersion: 0,
        receipt: 0,
      },
      scriptVersions: {},
      scriptLifecycles: {},
      currentApprovedByTask: {},
      reviews: {},
      receipts: {},
    };
  }
  if (upgraded.schemaVersion === 2) {
    const legacyNonExecutingScriptVersions = Object.fromEntries(
      Object.entries(upgraded.scriptVersions || {})
        .filter(([, scriptVersion]) => !isPlainObject(scriptVersion?.executionDisposition))
        .map(([scriptVersionId]) => [scriptVersionId, "MISSING_EXECUTION_DISPOSITION"]),
    );
    upgraded = {
      ...upgraded,
      schemaVersion: 3,
      sequences: { ...upgraded.sequences, run: 0 },
      legacyNonExecutingScriptVersions,
      runIntents: {},
      runRecords: {},
    };
  }
  if (upgraded.schemaVersion === 3) {
    const runClassifications = {};
    const legacyRunArtifacts = {};
    for (const [runId, runRecord] of Object.entries(upgraded.runRecords || {})) {
      const runIntent = upgraded.runIntents?.[runId];
      if (runIntent && isTerminalRunStatus(runRecord?.status)) {
        runClassifications[runId] = createRunClassification(runIntent, runRecord);
      }
      const legacyArtifactIds = (Array.isArray(runRecord?.artifacts) ? runRecord.artifacts : [])
        .filter((artifact) => !Object.hasOwn(artifact || {}, "retention"))
        .map(({ id }) => id);
      if (legacyArtifactIds.length > 0) legacyRunArtifacts[runId] = legacyArtifactIds;
    }
    upgraded = {
      ...upgraded,
      schemaVersion: STATE_VERSION,
      runClassifications,
      legacyRunArtifacts,
      maintenanceHandoffs: {},
    };
  }
  return upgraded;
}

function isValidWorkbenchState(state) {
  if (
    !isPlainObject(state)
    || state.schemaVersion !== STATE_VERSION
    || !isPlainObject(state.sequences)
    || !isPlainObject(state.tasks)
    || !isPlainObject(state.datasets)
    || !isPlainObject(state.scriptVersions)
    || !isPlainObject(state.scriptLifecycles)
    || !isPlainObject(state.currentApprovedByTask)
    || !isPlainObject(state.reviews)
    || !isPlainObject(state.receipts)
    || !isPlainObject(state.legacyNonExecutingScriptVersions)
    || !isPlainObject(state.runIntents)
    || !isPlainObject(state.runRecords)
    || !isPlainObject(state.runClassifications)
    || !isPlainObject(state.legacyRunArtifacts)
    || !isPlainObject(state.maintenanceHandoffs)
    || !isPlainObject(state.idempotency)
    || !Array.isArray(state.audit)
    || !Array.isArray(state.outbox)
  ) return false;
  for (const key of ["task", "dataset", "scriptVersion", "receipt", "run", "audit", "outbox"]) {
    if (!Number.isSafeInteger(state.sequences[key]) || state.sequences[key] < 0) return false;
  }
  for (const [id, task] of Object.entries(state.tasks)) {
    if (
      !/^AUT-\d{6}$/.test(id)
      || !isPlainObject(task)
      || task.id !== id
      || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(task.projectId)
      || typeof task.title !== "string"
      || typeof task.scenario !== "string"
      || !Number.isSafeInteger(task.version)
      || task.version < 1
      || !new Set(["draft", "data-ready", "data-blocked", "archived"]).has(task.status)
      || !isPlainObject(task.stages)
      || !/^[a-f0-9]{64}$/.test(task.digest)
      || task.digest !== persistedTaskDigest(task, state.audit)
      || !isPlainObject(task.compatibilityRefs)
      || !/^REQ-\d{3,}$/.test(task.compatibilityRefs.requirementId)
      || !/^TP-\d{3,}$/.test(task.compatibilityRefs.testPointId)
      || !/^CASE-\d{3,}$/.test(task.compatibilityRefs.caseId)
    ) return false;
    if (task.datasetRef && !state.datasets[task.datasetRef.datasetId]) return false;
  }
  for (const [id, dataset] of Object.entries(state.datasets)) {
    if (
      !/^DATA-\d{6}$/.test(id)
      || !isPlainObject(dataset)
      || dataset.id !== id
      || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(dataset.projectId)
      || !Number.isSafeInteger(dataset.version)
      || dataset.version < 1
      || !/^[a-f0-9]{64}$/.test(dataset.digest)
      || typeof dataset.name !== "string"
      || !Array.isArray(dataset.records)
      || dataset.digest !== digest({ name: dataset.name, records: dataset.records })
      || !isPlainObject(dataset.preflight)
    ) return false;
  }
  for (const [id, scriptVersion] of Object.entries(state.scriptVersions)) {
    const { digest: scriptDigest, ...scriptPayload } = isPlainObject(scriptVersion) ? scriptVersion : {};
    const legacyMissingDisposition = state.legacyNonExecutingScriptVersions[id] === "MISSING_EXECUTION_DISPOSITION"
      && scriptVersion?.executionDisposition === undefined
      && scriptVersion?.validation?.executionDisposition === undefined;
    if (
      !/^SCRIPT-\d{6}$/.test(id)
      || !isPlainObject(scriptVersion)
      || scriptVersion.id !== id
      || !state.tasks[scriptVersion.taskId]
      || scriptVersion.projectId !== state.tasks[scriptVersion.taskId].projectId
      || !Number.isSafeInteger(scriptVersion.version)
      || scriptVersion.version < 1
      || !new Set(["candidate", "approved", "rejected", "archived"]).has(scriptVersion.status)
      || !new Set(["playwright-role-output.v1", "playwright-role-output.v2"]).has(scriptVersion.protocolVersion)
      || !/^[a-f0-9]{64}$/.test(scriptVersion.digest)
      || !isPlainObject(scriptVersion.provenance)
      || !/^[a-f0-9]{64}$/.test(String(scriptVersion.provenance.capabilityBindingDigest || ""))
      || !isValidHistoricalDoctorReceipt(scriptVersion.provenance.doctorReceipt)
      || scriptVersion.provenance.capabilityBindingDigest !== resolveDoctorCapabilityBindingDigest(
        scriptVersion.provenance.doctorReceipt,
        { allowLegacyMissing: true },
      )
      || !isPlainObject(scriptVersion.plan)
      || !isPlainObject(scriptVersion.spec)
      || !Array.isArray(scriptVersion.files)
      || !isPlainObject(scriptVersion.validation)
      || (!hasValidExecutionDisposition(scriptVersion) && !legacyMissingDisposition)
      || digest(scriptPayload) !== scriptDigest
      || scriptVersion.plan.digest !== digest(scriptVersion.plan.content)
      || scriptVersion.spec.digest !== digest(scriptVersion.spec.content)
      || scriptVersion.files.some((file) => (
        !isPlainObject(file)
        || file.digest !== digest(file.content)
      ))
      || !hasValidStoredGenerationOutput(scriptVersion)
    ) return false;
    const lifecycle = state.scriptLifecycles[id];
    if (
      !isPlainObject(lifecycle)
      || !Number.isSafeInteger(lifecycle.lifecycleVersion)
      || lifecycle.lifecycleVersion < 0
      || (lifecycle.archivedAt !== null && typeof lifecycle.archivedAt !== "string")
    ) return false;
  }
  for (const [scriptVersionId, reason] of Object.entries(state.legacyNonExecutingScriptVersions)) {
    if (
      reason !== "MISSING_EXECUTION_DISPOSITION"
      || !state.scriptVersions[scriptVersionId]
      || state.scriptVersions[scriptVersionId].executionDisposition !== undefined
      || state.scriptVersions[scriptVersionId].validation?.executionDisposition !== undefined
    ) return false;
  }
  if (Object.keys(state.scriptLifecycles).some((id) => !state.scriptVersions[id])) return false;
  for (const [scriptVersionId, review] of Object.entries(state.reviews)) {
    const scriptVersion = state.scriptVersions[scriptVersionId];
    const expectedApprovedValidationKeys = [
      "capabilityBindingDigest",
      "doctorReceiptDigest",
      "executionDisposition",
      "generationDoctorReceiptDigest",
      "outputDigest",
      "validationStatus",
    ];
    const legacyApprovedValidationKeys = expectedApprovedValidationKeys
      .filter((key) => key !== "executionDisposition");
    const validationKeys = isPlainObject(review?.validation) ? Object.keys(review.validation).sort() : [];
    const validValidationKeys = canonicalJson(validationKeys) === canonicalJson(expectedApprovedValidationKeys.sort())
      || (
        state.legacyNonExecutingScriptVersions[scriptVersionId] === "MISSING_EXECUTION_DISPOSITION"
        && canonicalJson(validationKeys) === canonicalJson(legacyApprovedValidationKeys.sort())
      );
    if (
      !scriptVersion
      || !isPlainObject(review)
      || review.scriptVersionId !== scriptVersionId
      || review.scriptVersionDigest !== scriptVersion.digest
      || !new Set(["approved", "rejected"]).has(review.decision)
      || (review.decision === "approved" && (
        !isPlainObject(review.validation)
        || !validValidationKeys
        || !/^[a-f0-9]{64}$/.test(review.validation.doctorReceiptDigest)
        || review.validation.generationDoctorReceiptDigest !== scriptVersion.provenance.doctorReceipt?.digest
        || review.validation.capabilityBindingDigest !== scriptVersion.provenance.capabilityBindingDigest
        || review.validation.outputDigest !== scriptVersion.provenance.outputDigest
        || review.validation.validationStatus !== scriptVersion.validation.status
        || canonicalJson(review.validation.executionDisposition) !== canonicalJson(scriptVersion.executionDisposition)
      ))
      || (review.decision === "rejected" && typeof review.reason !== "string")
    ) return false;
  }
  for (const [taskId, pointer] of Object.entries(state.currentApprovedByTask)) {
    const scriptVersion = state.scriptVersions[pointer?.scriptVersionId];
    const review = state.reviews[pointer?.scriptVersionId];
    if (
      !state.tasks[taskId]
      || !isPlainObject(pointer)
      || !scriptVersion
      || scriptVersion.taskId !== taskId
      || pointer.scriptVersionDigest !== scriptVersion.digest
      || pointer.validationStatus !== scriptVersion.validation.status
      || canonicalJson(pointer.executionDisposition) !== canonicalJson(scriptVersion.executionDisposition)
      || !Number.isSafeInteger(pointer.pointerVersion)
      || pointer.pointerVersion < 1
      || review?.decision !== "approved"
      || state.scriptLifecycles[scriptVersion.id]?.archivedAt
    ) {
      return false;
    }
  }
  for (const [id, receipt] of Object.entries(state.receipts)) {
    if (
      !/^RECEIPT-\d{6}$/.test(id)
      || !isPlainObject(receipt)
      || receipt.id !== id
      || !state.scriptVersions[receipt.scriptVersionId]
      || !/^[a-f0-9]{64}$/.test(receipt.scriptVersionDigest)
      || receipt.scriptVersionDigest !== state.scriptVersions[receipt.scriptVersionId].digest
    ) return false;
  }
  for (const [id, runIntent] of Object.entries(state.runIntents)) {
    const { digest: runIntentDigest, ...runIntentPayload } = isPlainObject(runIntent) ? runIntent : {};
    if (
      !/^RUN-\d{6}$/.test(id)
      || !isPlainObject(runIntent)
      || runIntent.id !== id
      || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(runIntent.projectId)
      || typeof runIntent.actorId !== "string"
      || typeof runIntent.idempotencyKey !== "string"
      || runIntent.policyVersion !== "intranet-run-eligibility.v1"
      || !/^[a-f0-9]{64}$/.test(String(runIntent.previewDigest || ""))
      || !Array.isArray(runIntent.selections)
      || runIntent.selections.length === 0
      || runIntent.selections.some((selection, order) => !hasValidRunSelection(selection, order))
      || !isPlainObject(runIntent.eligibility)
      || typeof runIntent.eligibility.eligible !== "boolean"
      || !Array.isArray(runIntent.eligibility.blockers)
      || runIntent.eligibility.eligible !== (runIntent.eligibility.blockers.length === 0)
      || runIntent.previewDigest !== digest({
        projectId: runIntent.projectId,
        policyVersion: runIntent.policyVersion,
        selections: runIntent.selections,
        blockers: runIntent.eligibility.blockers,
      })
      || (runIntent.runtimeIdentity === null && runIntent.runtimeIdentityDigest !== null)
      || (runIntent.runtimeIdentity !== null && (
        !isPlainObject(runIntent.runtimeIdentity)
        || runIntent.runtimeIdentityDigest !== digest(runIntent.runtimeIdentity)
      ))
      || !/^[a-f0-9]{64}$/.test(String(runIntentDigest || ""))
      || digest(runIntentPayload) !== runIntentDigest
    ) return false;
  }
  for (const [id, runRecord] of Object.entries(state.runRecords)) {
    const { digest: runRecordDigest, ...runRecordPayload } = isPlainObject(runRecord) ? runRecord : {};
    if (
      !/^RUN-\d{6}$/.test(id)
      || !isPlainObject(runRecord)
      || runRecord.id !== id
      || !state.runIntents[runRecord.runIntentId]
      || runRecord.projectId !== state.runIntents[runRecord.runIntentId].projectId
      || runRecord.runIntentDigest !== state.runIntents[runRecord.runIntentId].digest
      || !new Set(["queued", "blocked", "running", "cancelling", "passed", "failed", "timed-out", "interrupted"]).has(runRecord.status)
      || !Array.isArray(runRecord.executions)
      || !isPlainObject(runRecord.summary)
      || !Array.isArray(runRecord.artifacts)
      || (
        new Set(["queued", "running", "cancelling"]).has(runRecord.status)
          ? !hasValidRunExecutionOwner(runRecord.executionOwner)
          : runRecord.executionOwner !== null
      )
      || !hasValidRunSummary(runRecord, state.runIntents[runRecord.runIntentId])
      || (
        isTerminalRunStatus(runRecord.status)
          ? !hasValidRunClassification(
              state.runClassifications[id],
              state.runIntents[runRecord.runIntentId],
              runRecord,
            )
          : state.runClassifications[id] !== undefined
      )
      || runRecord.artifacts.some((artifact) => !hasValidRunArtifact(
        artifact,
        runRecord,
        state.runIntents[runRecord.runIntentId],
        { allowLegacyRetention: (state.legacyRunArtifacts[id] || []).includes(artifact.id) },
      ))
      || new Set(runRecord.artifacts.map(({ id: artifactId }) => artifactId)).size !== runRecord.artifacts.length
      || new Set(runRecord.artifacts.map(({ relativePath }) => relativePath)).size !== runRecord.artifacts.length
      || !/^[a-f0-9]{64}$/.test(String(runRecordDigest || ""))
      || digest(runRecordPayload) !== runRecordDigest
    ) return false;
  }
  if (Object.keys(state.runClassifications).some((id) => !state.runRecords[id])) return false;
  for (const [runId, artifactIds] of Object.entries(state.legacyRunArtifacts)) {
    const runRecord = state.runRecords[runId];
    if (
      !runRecord
      || !Array.isArray(artifactIds)
      || new Set(artifactIds).size !== artifactIds.length
      || artifactIds.some((artifactId) => (
        typeof artifactId !== "string"
        || !runRecord.artifacts.some((artifact) => artifact.id === artifactId && !Object.hasOwn(artifact, "retention"))
      ))
      || runRecord.artifacts.some((artifact) => (
        !Object.hasOwn(artifact, "retention") && !artifactIds.includes(artifact.id)
      ))
    ) return false;
  }
  for (const [runId, maintenanceHandoff] of Object.entries(state.maintenanceHandoffs)) {
    const runIntent = state.runIntents[runId];
    const runRecord = state.runRecords[runId];
    const classification = state.runClassifications[runId];
    if (
      !runIntent
      || !runRecord
      || !classification
      || !hasValidRunMaintenanceHandoff(maintenanceHandoff, runIntent, runRecord, classification)
    ) return false;
  }
  for (const record of Object.values(state.idempotency)) {
    if (!isPlainObject(record) || !/^[a-f0-9]{64}$/.test(record.commandDigest)) return false;
    const taskId = record.taskId || (record.aggregateKind === "task" ? record.aggregateId : "");
    const datasetId = record.aggregateKind === "dataset" ? record.aggregateId : "";
    const scriptVersionId = record.aggregateKind === "script-version" ? record.aggregateId : "";
    const scriptReviewId = record.aggregateKind === "script-review" ? record.aggregateId : "";
    const scriptLifecycleId = record.aggregateKind === "script-lifecycle" ? record.aggregateId : "";
    const runId = record.aggregateKind === "run" ? record.aggregateId : "";
    const cancelledRunId = record.aggregateKind === "run-cancel" ? record.aggregateId : "";
    const maintenanceRunId = record.aggregateKind === "run-maintenance-handoff" ? record.aggregateId : "";
    if (taskId && !state.tasks[taskId]) return false;
    if (datasetId && !state.datasets[datasetId]) return false;
    if (scriptVersionId && !state.scriptVersions[scriptVersionId]) return false;
    if (scriptReviewId && !state.scriptVersions[scriptReviewId]) return false;
    if (scriptLifecycleId && !state.scriptVersions[scriptLifecycleId]) return false;
    if (runId && (
      !state.runIntents[runId]
      || !state.runRecords[runId]
      || record.result?.ok !== true
      || canonicalJson(record.result.runIntent) !== canonicalJson(state.runIntents[runId])
      || canonicalJson(record.result.runRecord) !== canonicalJson(state.runRecords[runId])
    )) return false;
    if (cancelledRunId && (
      !state.runIntents[cancelledRunId]
      || !state.runRecords[cancelledRunId]
      || record.result?.ok !== true
      || canonicalJson(record.result.runIntent) !== canonicalJson(state.runIntents[cancelledRunId])
      || canonicalJson(record.result.runRecord) !== canonicalJson(state.runRecords[cancelledRunId])
    )) return false;
    if (maintenanceRunId && (
      !state.maintenanceHandoffs[maintenanceRunId]
      || record.result?.ok !== true
      || canonicalJson(record.result.maintenanceHandoff) !== canonicalJson(state.maintenanceHandoffs[maintenanceRunId])
    )) return false;
  }
  const auditIds = new Set();
  for (const event of state.audit) {
    if (!isPlainObject(event) || !/^AUD-\d{6}$/.test(event.id) || auditIds.has(event.id)) return false;
    auditIds.add(event.id);
  }
  const outboxIds = new Set();
  for (const event of state.outbox) {
    if (
      !isPlainObject(event)
      || !/^OUT-\d{6}$/.test(event.id)
      || outboxIds.has(event.id)
      || !auditIds.has(event.auditId)
    ) return false;
    outboxIds.add(event.id);
  }
  return state.sequences.task >= maxNumericId(Object.keys(state.tasks), "AUT")
    && state.sequences.dataset >= maxNumericId(Object.keys(state.datasets), "DATA")
    && state.sequences.scriptVersion >= maxNumericId(Object.keys(state.scriptVersions), "SCRIPT")
    && state.sequences.receipt >= maxNumericId(Object.keys(state.receipts), "RECEIPT")
    && state.sequences.run >= maxNumericId(Object.keys(state.runIntents), "RUN")
    && state.sequences.audit >= maxNumericId([...auditIds], "AUD")
    && state.sequences.outbox >= maxNumericId([...outboxIds], "OUT");
}

function persistedTaskDigest(task, audit) {
  const event = [...audit].reverse().find((candidate) => (
    candidate?.aggregateId === task.id
    && candidate?.version === task.version
    && new Set([
      "automation-task.created",
      "automation-task.dataset-bound",
      "automation-task.archived",
      "automation-task.restored",
    ]).has(candidate?.eventType)
  ));
  if (!event) return "";
  const payload = {
    projectId: task.projectId,
    title: task.title,
    scenario: task.scenario,
  };
  if (event.eventType === "automation-task.created") return digest(payload);
  payload.datasetRef = task.datasetRef;
  payload.version = task.version;
  if (event.eventType !== "automation-task.dataset-bound") payload.status = task.status;
  return digest(payload);
}

function maxNumericId(ids, prefix) {
  const pattern = new RegExp(`^${prefix}-(\\d+)$`);
  return ids.reduce((maximum, id) => Math.max(maximum, Number(pattern.exec(id)?.[1] || 0)), 0);
}

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return structuredClone(fallback);
    throw error;
  }
}

async function writeJsonTransaction(entries, { beforeReplace } = {}) {
  const transactionId = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const prepared = [];
  try {
    for (const [targetPath, value] of entries) {
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      const tempPath = `${targetPath}.${transactionId}.tmp`;
      const backupPath = `${targetPath}.${transactionId}.bak`;
      const item = {
        targetPath,
        tempPath,
        backupPath,
        hadTarget: false,
        backedUp: false,
        replaced: false,
      };
      prepared.push(item);
      await fs.writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
      item.hadTarget = await exists(targetPath);
    }

    for (let index = 0; index < prepared.length; index += 1) {
      const item = prepared[index];
      await beforeReplace?.({ index, targetPath: item.targetPath, phase: "before-backup" });
      if (item.hadTarget) {
        await fs.rename(item.targetPath, item.backupPath);
        item.backedUp = true;
      }
      await beforeReplace?.({ index, targetPath: item.targetPath, phase: "after-backup" });
      await fs.rename(item.tempPath, item.targetPath);
      item.replaced = true;
      await beforeReplace?.({ index, targetPath: item.targetPath, phase: "after-replace" });
    }

    await Promise.all(prepared.map((item) => fs.rm(item.backupPath, { force: true }).catch(() => undefined)));
  } catch (error) {
    const rollbackErrors = [];
    for (const item of [...prepared].reverse()) {
      if (item.replaced) {
        await fs.rm(item.targetPath, { force: true }).catch((rollbackError) => rollbackErrors.push(rollbackError));
      }
      if (item.backedUp) {
        try {
          await fs.rename(item.backupPath, item.targetPath);
          item.backedUp = false;
        } catch (rollbackError) {
          rollbackErrors.push(rollbackError);
        }
      }
    }
    await Promise.all(prepared.map((item) => fs.rm(item.tempPath, { force: true }).catch(() => undefined)));
    if (rollbackErrors.length > 0) {
      const recoveryError = workbenchError(
        503,
        "WORKBENCH_TRANSACTION_RECOVERY_REQUIRED",
        "A local transaction failed and could not restore every previous file; preserve backup files for recovery.",
      );
      recoveryError.cause = new AggregateError([error, ...rollbackErrors]);
      throw recoveryError;
    }
    throw error;
  }
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function workbenchError(status, code, message, details) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  if (details !== undefined) error.details = details;
  return error;
}
