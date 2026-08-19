import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { promises as fs } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import playwrightBabelBundle from "playwright/lib/transform/babelBundle";

const PLAYWRIGHT_SPEC_PARSER_SPECIFIER = "playwright/lib/transform/babelBundle";
const playwrightDependencyRequire = createRequire(import.meta.url);
const playwrightSpecParserPath = playwrightDependencyRequire.resolve(PLAYWRIGHT_SPEC_PARSER_SPECIFIER);
const playwrightSpecParserSource = readFileSync(playwrightSpecParserPath);
const { babelParse, traverse: traversePlaywrightAst } = playwrightBabelBundle;
if (typeof babelParse !== "function" || typeof traversePlaywrightAst !== "function") {
  throw new Error("The pinned Playwright spec parser is unavailable.");
}
export const PLAYWRIGHT_SPEC_PARSER_IDENTITY = Object.freeze({
  specifier: PLAYWRIGHT_SPEC_PARSER_SPECIFIER,
  commandPath: playwrightSpecParserPath,
  bytes: playwrightSpecParserSource.length,
  sha256: createHash("sha256").update(playwrightSpecParserSource).digest("hex"),
});

const PLACEHOLDER_VALUES = new Set([
  "",
  "auto",
  "changeme",
  "default",
  "latest",
  "not-configured",
  "unknown",
  "placeholder",
  "todo",
  "unset",
]);

const OFFICIAL_ROLE_FILES = Object.freeze([
  Object.freeze({ role: "planner", path: "config/intranet-opencode/prompts/playwright-test-planner.md" }),
  Object.freeze({ role: "generator", path: "config/intranet-opencode/prompts/playwright-test-generator.md" }),
  Object.freeze({ role: "healer", path: "config/intranet-opencode/prompts/playwright-test-healer.md" }),
]);

const SAFE_RECOVERY_TOOL_CLASSES = new Set([
  "setup", "browser-navigation", "browser-action", "browser-observation",
  "browser-assertion", "plan-save", "file-read", "generator-log",
  "generator-write", "test-run", "test-debug", "file-edit", "unknown-allowed",
]);
const SAFE_RECOVERY_ERROR_CLASSES = new Set([
  "target-bootstrap", "navigation-unreachable", "navigation-invalid",
  "assertion-not-satisfied", "timeout", "write-failed", "test-failed", "tool-execution",
  "static-validation",
]);

const GENERATION_SPEC_STATIC_BLOCKER_CODES = new Set([
  "CANDIDATE_IMPORT_INVALID",
  "CANDIDATE_RUNTIME_ACCESS_FORBIDDEN",
  "DATASET_LOADER_MISSING",
  "DATASET_REF_MISMATCH",
  "DYNAMIC_CODE_EXECUTION_FORBIDDEN",
  "DYNAMIC_TEST_API_FORBIDDEN",
  "HARDCODED_DATA_VALUE",
  "HEALER_FIXME_PROVENANCE_MISSING",
  "HEALER_FIXME_SHAPE_INVALID",
  "INLINE_URL_FORBIDDEN",
  "NON_EXECUTING_OR_FOCUSED_TEST",
  "PLAYWRIGHT_IMPORT_MISSING",
  "PLAYWRIGHT_TEST_BINDING_INVALID",
  "RECORD_DATA_REFERENCE_MISSING",
  "RECORD_TEST_SHAPE_INVALID",
  "RUNTIME_AI_FORBIDDEN",
  "SPEC_SYNTAX_INVALID",
  "TEST_INFO_ACCESS_FORBIDDEN",
]);

export function normalizeGenerationSpecStaticBlockers(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.flatMap((entry) => {
    const code = String(entry || "");
    return GENERATION_SPEC_STATIC_BLOCKER_CODES.has(code) ? [code] : [];
  }))].sort();
}

export function createOpenCodeGenerationAdapter({
  supportedCombination,
  configuration,
  doctorReceipt,
  expectedMcpSetupBinding,
  trustedReceiptBinding,
  processHarness,
  now = () => new Date().toISOString(),
  requireDoctorReceipt = true,
} = {}) {
  if (!supportedCombination || typeof supportedCombination !== "object") {
    throw new Error("supportedCombination is required");
  }
  if (!configuration || typeof configuration !== "object") {
    throw new Error("configuration is required");
  }
  if (typeof processHarness?.run !== "function") {
    throw new Error("processHarness.run is required");
  }

  const doctor = () => {
    const blockers = [];
    if (isPlaceholder(configuration.model)) blockers.push("GENERATION_MODEL_PLACEHOLDER");
    if (isPlaceholder(configuration.provider)) blockers.push("GENERATION_PROVIDER_PLACEHOLDER");
    for (const field of [
      "nodeVersion",
      "playwrightVersion",
      "cliContractVersion",
      "roleContractVersion",
      "promptPolicyVersion",
    ]) {
      if (isPlaceholder(configuration[field])) {
        blockers.push(`GENERATION_${toCode(field)}_MISSING`);
      } else if (String(configuration[field]) !== String(supportedCombination[field] || "")) {
        blockers.push(`GENERATION_${toCode(field)}_UNSUPPORTED`);
      }
    }
    for (const field of [
      "openCodeCapabilityContractId",
      "openCodeCapabilityContractDigest",
    ]) {
      if (
        !isPlaceholder(supportedCombination[field])
        && String(configuration[field] || "") !== String(supportedCombination[field])
      ) blockers.push(`GENERATION_${toCode(field)}_UNSUPPORTED`);
    }
    if (
      !isPlaceholder(configuration.provider)
      && String(configuration.provider) !== String(supportedCombination.provider || "")
    ) blockers.push("GENERATION_PROVIDER_UNSUPPORTED");
    if (
      !isPlaceholder(configuration.model)
      && String(configuration.model) !== String(supportedCombination.model || "")
    ) blockers.push("GENERATION_MODEL_UNSUPPORTED");
    const receipt = normalizeDoctorReceipt({
      receipt: doctorReceipt,
      configuration,
      trustedReceiptBinding,
      now: now(),
      required: requireDoctorReceipt,
      blockers,
    });
    return {
      ok: true,
      ready: blockers.length === 0,
      blockers: blockers.sort(),
      combination: publicCombination(configuration),
      supportedCombination: publicCombination(supportedCombination),
      doctorReceipt: receipt,
    };
  };

  return Object.freeze({
    async doctor() {
      return doctor();
    },

    async develop(request) {
      const diagnosis = doctor();
      if (!diagnosis.ready) {
        throw generationError(
          409,
          "GENERATION_CONFIGURATION_BLOCKED",
          "The fixed OpenCode provider/model combination is not ready.",
          { blockers: diagnosis.blockers },
        );
      }
      try {
        return validateGenerationResult(await processHarness.run(request), request, {
          expectedMcpSetupBinding,
          requireTranscriptReceipt: false,
          supportedCombination,
        });
      } catch (error) {
        throw mapGenerationProcessError(error);
      }
    },

    async validate({ request, output } = {}) {
      return validateGenerationResult(output, request, {
        expectedMcpSetupBinding,
        requireTranscriptReceipt: true,
        supportedCombination,
      });
    },
  });
}

function mapGenerationProcessError(error) {
  if (Number.isInteger(error?.status) && typeof error?.code === "string") return error;
  const roleCode = String(error?.code || "");
  if (/^ROLE_[A-Z0-9_]+$/.test(roleCode)) {
    const details = { blocker: roleCode };
    if (["planner", "generator", "healer"].includes(error?.details?.role)) {
      details.role = error.details.role;
    }
    if (roleCode === "ROLE_ABORTED") {
      return generationError(409, "GENERATION_CANCELLED", "The managed generation process was cancelled.", details);
    }
    if (roleCode === "ROLE_DEADLINE_EXCEEDED") {
      return generationError(504, "GENERATION_PROCESS_TIMEOUT", "The managed generation process timed out.", details);
    }
    if (/^ROLE_(?:HARNESS|PROOF|DOCTOR)_/.test(roleCode)) {
      return generationError(409, "GENERATION_ROLE_HARNESS_BLOCKED", "The official-role harness is not ready.", details);
    }
    if (roleCode.includes("CLEANUP") || roleCode.includes("PROCESS_TREE_LEAK")) {
      return generationError(503, "GENERATION_PROCESS_CLEANUP_FAILED", "The managed generation process tree could not be confirmed stopped.", details);
    }
    if (roleCode === "ROLE_PROCESS_FAILED") {
      return generationError(502, "GENERATION_ROLE_PROCESS_FAILED", "An official-role process failed.", details);
    }
    return generationError(
      409,
      "GENERATION_ROLE_CONTRACT_VIOLATION",
      "The official-role generation contract was rejected.",
      details,
    );
  }
  const mapping = {
    PROCESS_TIMEOUT: [504, "GENERATION_PROCESS_TIMEOUT", "The managed generation process timed out."],
    PROCESS_ABORTED: [409, "GENERATION_CANCELLED", "The managed generation process was cancelled."],
    PROCESS_OUTPUT_LIMIT: [409, "GENERATION_PROCESS_OUTPUT_LIMIT", "The managed generation process exceeded an output limit."],
    PROCESS_OUTPUT_REJECTED: [409, "GENERATION_PROCESS_OUTPUT_REJECTED", "The managed generation process emitted a forbidden event."],
    PROCESS_EXIT_NONZERO: [502, "GENERATION_PROCESS_EXIT_NONZERO", "The managed generation process exited unsuccessfully."],
    PROCESS_SPAWN_FAILED: [503, "GENERATION_PROCESS_SPAWN_FAILED", "The managed generation process could not be started."],
    PROCESS_TREE_CLEANUP_FAILED: [503, "GENERATION_PROCESS_CLEANUP_FAILED", "The managed generation process tree could not be confirmed stopped."],
  };
  const selected = mapping[String(error?.code || "")];
  if (!selected) return error;
  const details = {};
  if (Number.isSafeInteger(error?.stdoutBytes) && error.stdoutBytes >= 0) details.stdoutBytes = error.stdoutBytes;
  if (Number.isSafeInteger(error?.stderrBytes) && error.stderrBytes >= 0) details.stderrBytes = error.stderrBytes;
  if (["stdout", "stderr"].includes(error?.stream)) details.stream = error.stream;
  if (Number.isSafeInteger(error?.limitBytes) && error.limitBytes > 0) details.limitBytes = error.limitBytes;
  if (typeof error?.triggerCode === "string" && /^PROCESS_[A-Z_]+$/.test(error.triggerCode)) {
    details.triggerCode = error.triggerCode;
  }
  if (["planner", "generator", "healer"].includes(error?.details?.role)) {
    details.role = error.details.role;
  }
  if ([
    "final-playwright-validation",
    "next-role-budget",
    "parent-continuity-export",
    "role-run",
    "role-transcript-export",
    "role-transcript-settle",
  ].includes(error?.details?.stage)) {
    details.stage = error.details.stage;
  }
  const recoveryAttempts = safeRecoveryAttempts(error?.details?.attempts);
  if (recoveryAttempts.length > 0) details.attempts = recoveryAttempts;
  return generationError(selected[0], selected[1], selected[2], details);
}

function safeRecoveryAttempts(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 6).flatMap((attempt) => (
    isPlainObject(attempt)
    && Number.isSafeInteger(attempt.attempt)
    && attempt.attempt >= 1
    && ["planner", "generator", "healer"].includes(attempt.role)
    && SAFE_RECOVERY_TOOL_CLASSES.has(attempt.toolClass)
    && SAFE_RECOVERY_ERROR_CLASSES.has(attempt.errorClass)
      ? [{
          attempt: attempt.attempt,
          errorClass: attempt.errorClass,
          role: attempt.role,
          toolClass: attempt.toolClass,
        }]
      : []
  ));
}

export function digestGenerationCombination(value) {
  return digest(publicCombination(value || {}));
}

export function deriveExpectedMcpSetupBinding({ doctorReceipt } = {}) {
  const sha256Pattern = /^[a-f0-9]{64}$/;
  const capabilityBinding = doctorReceipt?.capabilityBinding;
  const seedBundle = capabilityBinding?.seedBundle;
  const seedFiles = seedBundle?.files;
  const windowsJobRunner = capabilityBinding?.windowsJobRunner;
  const { digest: claimedDoctorDigest, ...doctorPayload } = isPlainObject(doctorReceipt)
    ? doctorReceipt
    : {};
  if (
    !isPlainObject(doctorReceipt)
    || ![
      "intranet-opencode-runtime-doctor.v3",
      "intranet-opencode-runtime-doctor.v4",
    ].includes(doctorReceipt.schemaVersion)
    || doctorReceipt.status !== "passed"
    || !sha256Pattern.test(String(claimedDoctorDigest || ""))
    || digest(doctorPayload) !== claimedDoctorDigest
    || !isPlainObject(capabilityBinding)
    || !sha256Pattern.test(String(doctorReceipt.capabilityBindingDigest || ""))
    || digest(capabilityBinding) !== doctorReceipt.capabilityBindingDigest
    || !hasExactKeys(seedBundle, ["bundleDigest", "entry", "files", "id", "manifestDigest"])
    || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(String(seedBundle.id || ""))
    || !isSafeRelativePath(seedBundle.entry)
    || !sha256Pattern.test(String(seedBundle.manifestDigest || ""))
    || !sha256Pattern.test(String(seedBundle.bundleDigest || ""))
    || !Array.isArray(seedFiles)
    || seedFiles.length < 1
    || seedFiles.length > 32
    || seedFiles.some((file) => (
      !hasExactKeys(file, ["path", "sha256"])
      || !isSafeRelativePath(file.path)
      || !sha256Pattern.test(String(file.sha256 || ""))
    ))
    || new Set(seedFiles.map(({ path: filePath }) => filePath)).size !== seedFiles.length
    || !sha256Pattern.test(String(doctorReceipt.mcpLauncherDigest || ""))
    || !sha256Pattern.test(String(doctorReceipt.seedDigest || ""))
    || !hasExactKeys(windowsJobRunner, ["contractVersion", "executableDigest", "manifestDigest"])
    || windowsJobRunner.contractVersion !== "intranet-windows-job-runner.v1"
    || !sha256Pattern.test(String(windowsJobRunner.executableDigest || ""))
    || !sha256Pattern.test(String(windowsJobRunner.manifestDigest || ""))
    || doctorReceipt.windowsJobRunnerContractVersion !== windowsJobRunner.contractVersion
    || doctorReceipt.windowsJobRunnerExecutableDigest !== windowsJobRunner.executableDigest
    || doctorReceipt.windowsJobRunnerManifestDigest !== windowsJobRunner.manifestDigest
  ) {
    throw generationError(
      409,
      "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
      "The generation target cannot establish the expected MCP setup binding.",
    );
  }
  const matchingSeedFiles = seedFiles.filter(({ path: filePath }) => filePath === seedBundle.entry);
  if (
    matchingSeedFiles.length !== 1
    || matchingSeedFiles[0].sha256 !== doctorReceipt.seedDigest
  ) {
    throw generationError(
      409,
      "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
      "The generation target cannot establish the expected MCP setup binding.",
    );
  }
  return {
    launcherDigest: doctorReceipt.mcpLauncherDigest,
    project: "chromium",
    seedDigest: doctorReceipt.seedDigest,
    seedPath: seedBundle.entry,
    windowsJobRunnerManifestDigest: windowsJobRunner.manifestDigest,
  };
}

function resolveExpectedMcpSetupBinding({
  configuredBinding,
  doctorReceipt,
  supportedCombination,
}) {
  const supportedLauncherDigest = String(supportedCombination?.mcpLauncherDigest || "");
  const supportedJobRunnerManifestDigest = String(
    supportedCombination?.windowsJobRunnerManifestDigest || "",
  );
  if (
    !/^[a-f0-9]{64}$/.test(supportedLauncherDigest)
    || !/^[a-f0-9]{64}$/.test(supportedJobRunnerManifestDigest)
    || supportedCombination?.windowsJobRunnerContractVersion !== "intranet-windows-job-runner.v1"
  ) throw invalidExpectedMcpSetupBinding();

  let derivedBinding = null;
  try {
    derivedBinding = deriveExpectedMcpSetupBinding({ doctorReceipt });
  } catch {
    throw invalidExpectedMcpSetupBinding();
  }
  if (configuredBinding === undefined || configuredBinding === null) {
    if (
      derivedBinding === null
      || derivedBinding.launcherDigest !== supportedLauncherDigest
      || derivedBinding.windowsJobRunnerManifestDigest !== supportedJobRunnerManifestDigest
    ) throw invalidExpectedMcpSetupBinding();
    return derivedBinding;
  }
  if (
    !validExpectedMcpSetupBinding(configuredBinding)
    || configuredBinding.launcherDigest !== supportedLauncherDigest
    || configuredBinding.windowsJobRunnerManifestDigest !== supportedJobRunnerManifestDigest
    || !isDigestBoundObject(doctorReceipt)
    || doctorReceipt.status !== "passed"
    || doctorReceipt.mcpLauncherDigest !== configuredBinding.launcherDigest
    || doctorReceipt.windowsJobRunnerManifestDigest !== configuredBinding.windowsJobRunnerManifestDigest
    || doctorReceipt.seedDigest !== configuredBinding.seedDigest
    || canonicalJson(derivedBinding) !== canonicalJson(configuredBinding)
  ) throw invalidExpectedMcpSetupBinding();
  return structuredClone(configuredBinding);
}

function isDigestBoundObject(value) {
  if (!isPlainObject(value) || !/^[a-f0-9]{64}$/.test(String(value.digest || ""))) return false;
  const { digest: claimedDigest, ...payload } = value;
  return digest(payload) === claimedDigest;
}

function invalidExpectedMcpSetupBinding() {
  return generationError(
    409,
    "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
    "The generation target cannot establish the expected MCP setup binding.",
  );
}

export function validateGenerationTranscriptReceipt(receipt, {
  expectedEnabledRecordCount,
  expectedMcpSetupBinding,
  output,
} = {}) {
  if (receipt === undefined || receipt === null) {
    throw generationError(
      409,
      "GENERATION_TRANSCRIPT_RECEIPT_MISSING",
      "The generation output is missing its transcript receipt.",
    );
  }
  const expectedRoles = [
    "playwright-test-planner",
    "playwright-test-generator",
    "playwright-test-healer",
  ];
  const contractIdentifier = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,159}$/;
  const outputWithoutReceipt = isPlainObject(output)
    ? Object.fromEntries(Object.entries(output).filter(([key]) => key !== "transcriptReceipt"))
    : output;
  if (
    !hasExactKeys(receipt, [
      "bindings", "digest", "generationEvidence", "protocols", "roles", "schemaVersion", "status", "transcriptDigest",
    ])
    || ![
      "intranet-opencode-transcript-receipt.v2",
      "intranet-opencode-transcript-receipt.v3",
      "intranet-opencode-transcript-receipt.v4",
    ].includes(receipt.schemaVersion)
    || (
      expectedMcpSetupBinding !== undefined
      && expectedMcpSetupBinding !== null
      && receipt.schemaVersion !== "intranet-opencode-transcript-receipt.v4"
    )
    || receipt.status !== "passed"
    || !hasExactKeys(receipt.protocols, ["events", "export", "output", "roles"])
    || !Object.values(receipt.protocols).every((value) => contractIdentifier.test(String(value || "")))
    || receipt.protocols.output !== "playwright-role-output.v2"
    || !hasExactKeys(receipt.bindings, [
      "combinationDigest",
      "configDigest",
      "generationRequestDigest",
      "inputDigest",
      "outputDigest",
      "profileDigest",
      "promptSetDigest",
      "roleContractDigest",
    ])
    || !Object.values(receipt.bindings).every((value) => /^[a-f0-9]{64}$/.test(String(value || "")))
    || (output !== undefined && receipt.bindings.outputDigest !== digest(outputWithoutReceipt))
    || !validTranscriptReceiptRoles(receipt, expectedRoles)
    || !validTranscriptGenerationEvidence(
      receipt.generationEvidence,
      outputWithoutReceipt,
      expectedEnabledRecordCount,
      {
        expectedMcpSetupBinding,
        receiptSchemaVersion: receipt.schemaVersion,
      },
    )
    || !validV3ProvisionalReceiptBinding(receipt)
    || !/^[a-f0-9]{64}$/.test(String(receipt.transcriptDigest || ""))
    || !/^[a-f0-9]{64}$/.test(String(receipt.digest || ""))
  ) {
    throw generationError(
      409,
      "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
      "The generation transcript receipt is invalid.",
    );
  }
  const { digest: claimedDigest, ...payload } = receipt;
  if (digest(payload) !== claimedDigest) {
    throw generationError(
      409,
      "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
      "The generation transcript receipt digest is invalid.",
    );
  }
  return structuredClone(receipt);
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

function validV3ProvisionalReceiptBinding(receipt) {
  if (!["intranet-opencode-transcript-receipt.v3", "intranet-opencode-transcript-receipt.v4"].includes(
    receipt?.schemaVersion,
  )) return true;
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

function validTranscriptGenerationEvidence(evidence, output, expectedEnabledRecordCount, {
  expectedMcpSetupBinding,
  receiptSchemaVersion,
} = {}) {
  const checkpoint = evidence?.generator?.checkpoint;
  const healer = evidence?.healer;
  const officialValidation = healer?.officialValidation;
  const planContent = output?.plan?.content;
  const specContent = output?.spec?.content;
  const v4 = receiptSchemaVersion === "intranet-opencode-transcript-receipt.v4";
  const expectedSetupBinding = v4 && validExpectedMcpSetupBinding(expectedMcpSetupBinding)
    ? {
        schemaVersion: "intranet-opencode-mcp-setup-binding.v1",
        source: "product-mcp-bridge",
        launcherDigest: expectedMcpSetupBinding.launcherDigest,
        planDigest: typeof planContent === "string" ? digestRaw(planContent) : "",
        project: expectedMcpSetupBinding.project,
        seedDigest: expectedMcpSetupBinding.seedDigest,
        seedPath: expectedMcpSetupBinding.seedPath,
        windowsJobRunnerManifestDigest: expectedMcpSetupBinding.windowsJobRunnerManifestDigest,
      }
    : null;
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
      expectedSetupBinding === null
      || !validMcpSetupBinding(evidence.generator.setupBinding)
      || canonicalJson(evidence.generator.setupBinding) !== canonicalJson(expectedSetupBinding)
    ))
    || !hasExactKeys(checkpoint, ["content", "path", "sha256"])
    || !hasExactKeys(healer, [
      "changedSpec", "debugCount", "editCount", "finalSpecDigest", "lastMcpRunInputDigest",
      "officialValidation",
    ])
    || !Object.values(evidence.planner).every((value) => /^[a-f0-9]{64}$/.test(String(value || "")))
    || !/^[a-f0-9]{64}$/.test(String(evidence.generator.planDigest || ""))
    || typeof checkpoint.path !== "string"
    || typeof checkpoint.content !== "string"
    || Buffer.byteLength(checkpoint.content, "utf8") === 0
    || Buffer.byteLength(checkpoint.content, "utf8") > 1024 * 1024
    || checkpoint.sha256 !== digestRaw(checkpoint.content)
    || typeof healer.changedSpec !== "boolean"
    || !Number.isSafeInteger(healer.debugCount)
    || healer.debugCount < 0
    || !Number.isSafeInteger(healer.editCount)
    || healer.editCount < 0
    || !/^[a-f0-9]{64}$/.test(String(healer.finalSpecDigest || ""))
    || !/^[a-f0-9]{64}$/.test(String(healer.lastMcpRunInputDigest || ""))
    || !validOfficialPlaywrightValidationReceipt(officialValidation, {
      expectedDisposition: expectedGenerationExecutionDisposition({ healer, specContent }),
      expectedEnabledRecordCount,
      specContent,
    })
  ) return false;
  if (output !== undefined) {
    if (
      typeof planContent !== "string"
      || typeof specContent !== "string"
      || checkpoint.path !== output?.spec?.path
      || evidence.planner.planDigest !== digestRaw(planContent)
      || evidence.generator.planDigest !== digestRaw(planContent)
      || healer.finalSpecDigest !== digestRaw(specContent)
      || healer.changedSpec !== (checkpoint.content !== specContent)
    ) return false;
  }
  return true;
}

function validExpectedMcpSetupBinding(value) {
  return hasExactKeys(value, [
    "launcherDigest", "project", "seedDigest", "seedPath", "windowsJobRunnerManifestDigest",
  ])
    && value.project === "chromium"
    && /^[a-f0-9]{64}$/.test(String(value.launcherDigest || ""))
    && /^[a-f0-9]{64}$/.test(String(value.seedDigest || ""))
    && /^[a-f0-9]{64}$/.test(String(value.windowsJobRunnerManifestDigest || ""))
    && isSafeRelativePath(value.seedPath);
}

function validMcpSetupBinding(value) {
  return hasExactKeys(value, [
    "launcherDigest", "planDigest", "project", "schemaVersion", "seedDigest", "seedPath", "source",
    "windowsJobRunnerManifestDigest",
  ])
    && value.schemaVersion === "intranet-opencode-mcp-setup-binding.v1"
    && value.source === "product-mcp-bridge"
    && value.project === "chromium"
    && [
      value.launcherDigest,
      value.planDigest,
      value.seedDigest,
      value.windowsJobRunnerManifestDigest,
    ].every((entry) => (
      /^[a-f0-9]{64}$/.test(String(entry || ""))
    ))
    && isSafeRelativePath(value.seedPath);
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
    || receipt.project !== "chromium"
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
    || !/^[a-f0-9]{64}$/.test(String(receipt.reportDigest || ""))
    || !/^[a-f0-9]{64}$/.test(String(receipt.specDigest || ""))
    || (typeof specContent === "string" && receipt.specDigest !== digestRaw(specContent))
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

function digestRaw(value) {
  return createHash("sha256").update(value).digest("hex");
}

export async function readOfficialPlaywrightRoleDefinitions({ workspaceRoot } = {}) {
  if (typeof workspaceRoot !== "string" || !workspaceRoot.trim()) {
    throw new TypeError("workspaceRoot is required");
  }
  const resolvedRoot = path.resolve(workspaceRoot);
  const definitions = [];
  for (const definition of OFFICIAL_ROLE_FILES) {
    const filePath = path.resolve(resolvedRoot, definition.path);
    if (!isWithin(resolvedRoot, filePath)) {
      throw generationError(409, "GENERATION_ROLE_DEFINITION_INVALID", "An official role definition escaped the workspace.");
    }
    const fileInfo = await fs.lstat(filePath);
    if (!fileInfo.isFile() || fileInfo.isSymbolicLink()) {
      throw generationError(409, "GENERATION_ROLE_DEFINITION_INVALID", "An official role definition is not a regular file.");
    }
    const realPath = await fs.realpath(filePath);
    if (!isWithin(resolvedRoot, realPath)) {
      throw generationError(409, "GENERATION_ROLE_DEFINITION_INVALID", "An official role definition resolved outside the workspace.");
    }
    const content = await fs.readFile(realPath);
    definitions.push({
      role: definition.role,
      path: definition.path,
      digest: createHash("sha256").update(content).digest("hex"),
      bytes: content.length,
    });
  }
  return definitions;
}

function isPlaceholder(value) {
  return PLACEHOLDER_VALUES.has(String(value ?? "").trim().toLowerCase());
}

function normalizeDoctorReceipt({ receipt, configuration, trustedReceiptBinding, now, required, blockers }) {
  if (receipt === undefined || receipt === null) {
    if (required) blockers.push("GENERATION_DOCTOR_RECEIPT_MISSING");
    return null;
  }
  if (!isPlainObject(receipt)) {
    blockers.push("GENERATION_DOCTOR_RECEIPT_INVALID");
    return null;
  }
  const sha256Pattern = /^[a-f0-9]{64}$/;
  const safeIdentifierPattern = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{7,159}$/;
  const fixtureRef = isPlainObject(receipt.fixtureRef)
    ? {
      id: String(receipt.fixtureRef.id || ""),
      digest: String(receipt.fixtureRef.digest || ""),
    }
    : { id: "", digest: "" };
  const fixtureKeys = isPlainObject(receipt.fixtureRef)
    ? Object.keys(receipt.fixtureRef).sort()
    : [];
  const contractDigests = {
    cliDigest: String(receipt.cliDigest || ""),
    argsContractDigest: String(receipt.argsContractDigest || ""),
    mcpConfigDigest: String(receipt.mcpConfigDigest || ""),
    promptPolicyDigest: String(receipt.promptPolicyDigest || ""),
    stagingContractDigest: String(receipt.stagingContractDigest || ""),
  };
  const providedCapabilityBindingDigest = String(receipt.capabilityBindingDigest || "");
  const proofDecisionDigest = String(receipt.proofDecisionDigest || "");
  if (
    receipt.schemaVersion !== "intranet-opencode-doctor.v1"
    || !safeIdentifierPattern.test(String(receipt.proofDecisionId || ""))
    || !sha256Pattern.test(proofDecisionDigest)
    || (providedCapabilityBindingDigest !== "" && !sha256Pattern.test(providedCapabilityBindingDigest))
    || Object.values(contractDigests).some((value) => !sha256Pattern.test(value))
    || fixtureKeys.length !== 2
    || fixtureKeys[0] !== "digest"
    || fixtureKeys[1] !== "id"
    || !safeIdentifierPattern.test(fixtureRef.id)
    || !sha256Pattern.test(fixtureRef.digest)
  ) {
    blockers.push("GENERATION_DOCTOR_RECEIPT_INVALID");
  }
  const expectedRoles = OFFICIAL_ROLE_FILES;
  const roleDefinitions = Array.isArray(receipt.roleDefinitions)
    ? receipt.roleDefinitions.map((definition) => ({
      role: String(definition?.role || ""),
      path: String(definition?.path || "").replaceAll("\\", "/"),
      digest: String(definition?.digest || ""),
    }))
    : [];
  const rolesValid = roleDefinitions.length === expectedRoles.length
    && roleDefinitions.every((definition, index) => (
      definition.role === expectedRoles[index].role
      && definition.path === expectedRoles[index].path
      && sha256Pattern.test(definition.digest)
    ));
  if (!rolesValid) blockers.push("GENERATION_ROLE_DEFINITION_INVALID");
  if (receipt.status !== "passed") blockers.push("GENERATION_DIAGNOSTIC_FAILED");
  if (receipt.authentication !== "passed") blockers.push("GENERATION_AUTHENTICATION_FAILED");
  if (receipt.tooling !== "passed") blockers.push("GENERATION_TOOLING_NOT_READY");
  if (String(receipt.combinationDigest || "") !== digestGenerationCombination(configuration)) {
    blockers.push("GENERATION_DOCTOR_COMBINATION_MISMATCH");
  }
  const verifiedAt = String(receipt.verifiedAt || "");
  const expiresAt = String(receipt.expiresAt || "");
  const verifiedAtMs = Date.parse(verifiedAt);
  const expiresAtMs = Date.parse(expiresAt);
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(String(now || ""));
  if (
    !isCanonicalUtcInstant(verifiedAt)
    || !isCanonicalUtcInstant(expiresAt)
    || !Number.isFinite(verifiedAtMs)
    || !Number.isFinite(expiresAtMs)
    || !Number.isFinite(nowMs)
    || verifiedAtMs > nowMs
    || expiresAtMs <= verifiedAtMs
  ) {
    blockers.push("GENERATION_DOCTOR_RECEIPT_INVALID");
  } else if (expiresAtMs <= nowMs) {
    blockers.push("GENERATION_DIAGNOSTIC_EXPIRED");
  }
  if (!safeIdentifierPattern.test(String(receipt.id || ""))) {
    blockers.push("GENERATION_DOCTOR_RECEIPT_INVALID");
  }
  const publicReceiptWithoutCapability = {
    schemaVersion: String(receipt.schemaVersion || ""),
    id: String(receipt.id || ""),
    proofDecisionId: String(receipt.proofDecisionId || ""),
    proofDecisionDigest,
    status: String(receipt.status || ""),
    verifiedAt,
    expiresAt,
    combinationDigest: String(receipt.combinationDigest || ""),
    authentication: String(receipt.authentication || ""),
    tooling: String(receipt.tooling || ""),
    ...contractDigests,
    fixtureRef,
    roleDefinitions,
  };
  const expectedCapabilityBindingDigest = resolveDoctorCapabilityBindingDigest(publicReceiptWithoutCapability, {
    allowLegacyMissing: true,
  });
  const capabilityBindingDigest = providedCapabilityBindingDigest || expectedCapabilityBindingDigest;
  if (
    providedCapabilityBindingDigest
    && providedCapabilityBindingDigest !== expectedCapabilityBindingDigest
  ) {
    blockers.push("GENERATION_DOCTOR_RECEIPT_INVALID");
  }
  const publicReceipt = providedCapabilityBindingDigest
    ? { ...publicReceiptWithoutCapability, capabilityBindingDigest }
    : publicReceiptWithoutCapability;
  if (!isPlainObject(trustedReceiptBinding)) {
    blockers.push("GENERATION_DOCTOR_TRUST_BINDING_MISSING");
  } else {
    const trustedCapabilityBindingDigest = String(trustedReceiptBinding.capabilityBindingDigest || "");
    if (
      canonicalJson(receiptTrustPayload(publicReceipt)) !== canonicalJson(receiptTrustPayload(trustedReceiptBinding))
      || (trustedCapabilityBindingDigest !== "" && (
        !sha256Pattern.test(trustedCapabilityBindingDigest)
        || trustedCapabilityBindingDigest !== capabilityBindingDigest
      ))
    ) {
      blockers.push("GENERATION_DOCTOR_TRUST_BINDING_MISMATCH");
    }
  }
  return { ...publicReceipt, digest: digest(publicReceipt) };
}

function receiptTrustPayload(value) {
  const fixtureRef = isPlainObject(value?.fixtureRef)
    ? { id: String(value.fixtureRef.id || ""), digest: String(value.fixtureRef.digest || "") }
    : { id: "", digest: "" };
  const roleDefinitions = Array.isArray(value?.roleDefinitions)
    ? value.roleDefinitions.map((definition) => ({
      role: String(definition?.role || ""),
      path: String(definition?.path || "").replaceAll("\\", "/"),
      digest: String(definition?.digest || ""),
    }))
    : [];
  return {
    proofDecisionId: String(value?.proofDecisionId || ""),
    proofDecisionDigest: String(value?.proofDecisionDigest || ""),
    cliDigest: String(value?.cliDigest || ""),
    argsContractDigest: String(value?.argsContractDigest || ""),
    mcpConfigDigest: String(value?.mcpConfigDigest || ""),
    promptPolicyDigest: String(value?.promptPolicyDigest || ""),
    stagingContractDigest: String(value?.stagingContractDigest || ""),
    fixtureRef,
    roleDefinitions,
  };
}

function legacyDoctorCapabilityPayload(value) {
  return {
    schemaVersion: String(value?.schemaVersion || ""),
    status: String(value?.status || ""),
    combinationDigest: String(value?.combinationDigest || ""),
    authentication: String(value?.authentication || ""),
    tooling: String(value?.tooling || ""),
    ...receiptTrustPayload(value),
  };
}

export function resolveDoctorCapabilityBindingDigest(receipt, { allowLegacyMissing = false } = {}) {
  if (!isPlainObject(receipt)) return "";
  const provided = String(receipt.capabilityBindingDigest || "");
  let expected = "";
  if (receipt.schemaVersion === "intranet-opencode-doctor.v1") {
    expected = digest(legacyDoctorCapabilityPayload(receipt));
    if (!provided && allowLegacyMissing) return expected;
  } else if (
    [
      "intranet-opencode-runtime-doctor.v3",
      "intranet-opencode-runtime-doctor.v4",
    ].includes(receipt.schemaVersion)
    && isPlainObject(receipt.capabilityBinding)
  ) {
    expected = digest(receipt.capabilityBinding);
  }
  return /^[a-f0-9]{64}$/.test(provided) && provided === expected ? provided : "";
}

function isCanonicalUtcInstant(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  try {
    return new Date(value).toISOString() === value;
  } catch {
    return false;
  }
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
    roleContractVersion: String(value.roleContractVersion || ""),
    promptPolicyVersion: String(value.promptPolicyVersion || ""),
  };
}

function digest(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function isWithin(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function validateGenerationResult(result, request, {
  expectedMcpSetupBinding,
  requireTranscriptReceipt = false,
  supportedCombination,
} = {}) {
  if (
    !isPlainObject(result)
    || !["playwright-role-output.v1", "playwright-role-output.v2"].includes(result.protocolVersion)
  ) {
    throw generationError(409, "GENERATION_OUTPUT_INVALID", "The generation output protocol is invalid.");
  }
  const expectedRoles = ["planner", "generator", "healer"];
  if (
    requireTranscriptReceipt
    && result.protocolVersion === "playwright-role-output.v2"
    && result.transcriptReceipt === undefined
  ) {
    validateGenerationTranscriptReceipt(undefined);
  }
  const transcriptReceipt = result.protocolVersion === "playwright-role-output.v2"
    && result.transcriptReceipt !== undefined
    ? validateGenerationTranscriptReceipt(result.transcriptReceipt, {
        expectedEnabledRecordCount: Array.isArray(request?.frozenInput?.dataset?.records)
          ? request.frozenInput.dataset.records.filter((record) => record?.enabled !== false).length
          : undefined,
        expectedMcpSetupBinding: (
          expectedMcpSetupBinding !== undefined
          && expectedMcpSetupBinding !== null
        ) || result.transcriptReceipt?.schemaVersion === "intranet-opencode-transcript-receipt.v4"
          ? resolveExpectedMcpSetupBinding({
              configuredBinding: expectedMcpSetupBinding,
              doctorReceipt: request?.frozenInput?.doctorReceipt,
              supportedCombination,
            })
          : undefined,
        output: result,
      })
    : undefined;
  if (
    Array.isArray(result.roles)
    && result.roles.some((role) => (
      isPlainObject(role)
      && Object.keys(role).sort().join(",") !== "role,status,tools,writes"
    ))
  ) {
    throw generationError(409, "GENERATION_OUTPUT_FIELD_UNEXPECTED", "A role emitted an unexpected persisted field.");
  }
  if (
    !Array.isArray(result.roles)
    || result.roles.length !== expectedRoles.length
    || result.roles.some((role, index) => (
      !isPlainObject(role)
      || role.role !== expectedRoles[index]
      || role.status !== "completed"
      || !Array.isArray(role.tools)
      || !Array.isArray(role.writes)
    ))
  ) {
    throw generationError(409, "GENERATION_ROLE_CONTRACT_VIOLATION", "The official role lifecycle is incomplete or out of order.");
  }
  const allowedRoleTools = {
    planner: ["playwright-planner"],
    generator: ["playwright-generator"],
    healer: ["playwright-healer"],
  };
  if (result.roles.some((role) => (
    role.tools.length !== allowedRoleTools[role.role].length
    || role.tools.some((tool, index) => tool !== allowedRoleTools[role.role][index])
  ))) {
    throw generationError(409, "GENERATION_ROLE_TOOL_VIOLATION", "A role used a tool outside its fixed allowlist.");
  }
  const roles = result.roles.map((role) => ({
    role: role.role,
    status: role.status,
    tools: role.tools.map(String),
    writes: role.writes.map(String),
  }));
  const plan = outputFile(result.plan, "plan");
  const spec = outputFile(result.spec, "spec");
  for (const filePath of [plan.path, spec.path]) {
    if (isProtectedLogicalPath(filePath)) {
      throw generationError(409, "GENERATION_PROTECTED_PATH", "The generation output targeted a protected path.");
    }
  }
  const taskId = String(request?.frozenInput?.task?.id || "");
  if (
    !/^AUT-\d{6}$/.test(taskId)
    || plan.path !== `plans/${taskId}.plan.md`
    || spec.path !== `tests/generated/${taskId}.spec.ts`
  ) {
    throw generationError(409, "GENERATION_OUTPUT_PATH_UNEXPECTED", "The generation output does not match the frozen task paths.");
  }
  validateGenerationPlanContent(plan.content, request);
  if (!Array.isArray(result.files) || result.files.length === 0 || result.files.length > 32) {
    throw generationError(409, "GENERATION_FILE_MANIFEST_INVALID", "The generated file manifest is invalid.");
  }
  const files = result.files.map((file) => outputFile(file, "file"));
  if (new Set(files.map(({ path }) => path)).size !== files.length) {
    throw generationError(409, "GENERATION_FILE_MANIFEST_INVALID", "The generated file manifest contains duplicate paths.");
  }
  if (files.length !== 1 || files[0].path !== spec.path) {
    throw generationError(409, "GENERATION_FILE_MANIFEST_UNEXPECTED", "The fixed generation contract produced an unexpected file.");
  }
  if (!files.some((file) => file.path === spec.path && file.content === spec.content)) {
    throw generationError(409, "GENERATION_SPEC_MANIFEST_MISMATCH", "The generated spec does not match the file manifest.");
  }
  const allowedWritesByRole = {
    planner: [plan.path],
    generator: [spec.path],
    healer: [spec.path],
  };
  if (roles.some((role) => (
    role.writes.length !== 1
    || role.writes[0] !== allowedWritesByRole[role.role][0]
  ))) {
    throw generationError(409, "GENERATION_ROLE_PATH_VIOLATION", "A role wrote outside the declared output manifest.");
  }
  const generatorCheckpoint = transcriptReceipt?.generationEvidence?.generator?.checkpoint?.content;
  if (generatorCheckpoint !== undefined) {
    validateGenerationSpecContent(generatorCheckpoint, request, { healerCompleted: false });
  }
  validateGenerationSpecContent(spec.content, request, {
    healerCompleted: roles.some(({ role }) => role === "healer"),
    healerFixmeProvenance: Boolean(
      transcriptReceipt
      && generatorCheckpoint !== undefined
      && !containsPlaywrightFixme(generatorCheckpoint)
      && transcriptReceipt.generationEvidence.healer.changedSpec
      && transcriptReceipt.generationEvidence.healer.debugCount > 0
      && transcriptReceipt.generationEvidence.healer.editCount > 0
    ),
  });
  if (
    !Array.isArray(result.logSummary)
    || result.logSummary.length !== expectedRoles.length
    || result.logSummary.some((entry, index) => (
      !isPlainObject(entry)
      || Object.keys(entry).sort().join(",") !== "code,role"
      || entry.role !== expectedRoles[index]
      || entry.code !== "ROLE_COMPLETED"
    ))
  ) {
    throw generationError(409, "GENERATION_LOG_SUMMARY_INVALID", "The generation log summary is incomplete or unsafe.");
  }
  const logSummary = result.logSummary.map((entry) => ({ role: entry.role, code: entry.code }));
  return {
    protocolVersion: result.protocolVersion,
    roles,
    plan,
    spec,
    files,
    logSummary,
    ...(transcriptReceipt ? { transcriptReceipt } : {}),
  };
}

function isProtectedLogicalPath(filePath) {
  const normalized = String(filePath || "").replaceAll("\\", "/").toLowerCase();
  return normalized === ".mcp.json"
    || normalized === "playwright.config.ts"
    || normalized.startsWith("config/intranet-opencode/prompts/")
    || normalized.startsWith("release/")
    || normalized.startsWith("scripts/")
    || normalized.startsWith("test-data/");
}

export function validateGenerationSpecContent(content, request, {
  healerCompleted = false,
  healerFixmeProvenance = false,
} = {}) {
  const source = String(content || "");
  const blockers = [];
  if (!/from\s+["']@playwright\/test["']/.test(source)) blockers.push("PLAYWRIGHT_IMPORT_MISSING");
  const executionInspection = inspectGenerationSpecExecution(source, {
    healerCompleted,
    healerFixmeProvenance,
  });
  blockers.push(...executionInspection.blockers);
  if (/\b(?:ai|stagehand)\s*\./i.test(source) || /from\s+["'][^"']*stagehand/i.test(source)) {
    blockers.push("RUNTIME_AI_FORBIDDEN");
  }
  if (/https?:\/\//i.test(source)) blockers.push("INLINE_URL_FORBIDDEN");
  const expectedDatasetId = String(request?.frozenInput?.dataset?.ref?.datasetId || "");
  const loaderImport = /import\s*\{[^}]*\bloadTestRecords\b[^}]*\}\s*from\s*["']\.\.\/\.\.\/src\/data\/testData["']/.test(source);
  const loader = source.match(
    /\bconst\s+([a-zA-Z_$][\w$]*)\s*=\s*loadTestRecords\s*(?:<[^>]*>)?\s*\(\s*["']([^"']+)["']\s*\)/,
  );
  if (!loaderImport || !loader) {
    blockers.push("DATASET_LOADER_MISSING");
  } else if (!/^DATA-\d{6}$/.test(expectedDatasetId) || loader[2] !== expectedDatasetId) {
    blockers.push("DATASET_REF_MISMATCH");
  }
  const recordLoop = source.match(
    /\bfor\s*\(\s*const\s+([a-zA-Z_$][\w$]*)\s+of\s+([a-zA-Z_$][\w$]*)\s*\)\s*\{/,
  );
  const testCalls = executionInspection.testDeclarations;
  const recordIterations = inspectSupportedRecordIterations(source, {
    loaderIndex: loader ? Number(loader.index) : -1,
    loaderName: loader?.[1] || "",
  });
  const loopOpenIndex = recordLoop ? Number(recordLoop.index) + recordLoop[0].lastIndexOf("{") : -1;
  const loopCloseIndex = loopOpenIndex >= 0 ? findMatchingBrace(source, loopOpenIndex) : -1;
  const testCallIndex = testCalls.length === 1 ? Number(testCalls[0].index) : -1;
  const recordLoopIsCanonical = Boolean(
    loader
    && recordLoop
    && recordIterations.count === 1
    && recordIterations.forOfIndices.includes(Number(recordLoop.index))
    && Number(loader.index) < Number(recordLoop.index)
    && recordLoop[2] === loader[1]
    && testCalls.length === 1
    && testCallIndex > loopOpenIndex
    && testCallIndex < loopCloseIndex
  );
  const recordForEach = recordIterations.count === 1
    ? inspectCanonicalRecordForEach(source, {
        loaderIndex: loader ? Number(loader.index) : -1,
        loaderName: loader?.[1] || "",
        testCallIndex,
        testCallCount: testCalls.length,
      })
    : null;
  if (!recordLoopIsCanonical && !recordForEach) {
    blockers.push("RECORD_TEST_SHAPE_INVALID");
  }
  const recordVariable = recordLoopIsCanonical
    ? recordLoop[1]
    : recordForEach?.recordVariable || "";
  if (
    !loader
    || !recordVariable
    || !new RegExp(`\\b${escapeRegExp(recordVariable)}\\s*\\.\\s*data(?:\\s*\\.|\\s*\\[)`).test(source)
  ) {
    blockers.push("RECORD_DATA_REFERENCE_MISSING");
  }
  if (containsHardcodedDatasetValue(source, request?.frozenInput?.dataset?.records, recordVariable)) {
    blockers.push("HARDCODED_DATA_VALUE");
  }
  if (blockers.length > 0) {
    throw generationError(
      409,
      "GENERATION_SPEC_STATIC_VALIDATION_FAILED",
      "The generated spec failed deterministic static validation.",
      { blockers: blockers.sort() },
    );
  }
  return executionInspection.disposition;
}

export function classifyGenerationSpecExecution(content, {
  healerCompleted = false,
  healerFixmeProvenance = false,
} = {}) {
  const inspection = inspectGenerationSpecExecution(String(content || ""), {
    healerCompleted,
    healerFixmeProvenance,
  });
  if (inspection.blockers.length > 0) {
    throw generationError(
      409,
      "GENERATION_SPEC_STATIC_VALIDATION_FAILED",
      "The generated spec failed deterministic static validation.",
      { blockers: inspection.blockers.sort() },
    );
  }
  return inspection.disposition;
}

function inspectGenerationSpecExecution(source, { healerCompleted, healerFixmeProvenance }) {
  const blockers = [];
  const calls = [];
  try {
    const ast = babelParse(source, "candidate.spec.ts", true);
    const canonicalTestImport = inspectCandidateImports(ast);
    if (!canonicalTestImport.importsValid) blockers.push("CANDIDATE_IMPORT_INVALID");
    if (!canonicalTestImport.valid) blockers.push("PLAYWRIGHT_TEST_BINDING_INVALID");
    const allowedTestRootIdentifiers = new Set();
    const trustedBrowserCallbackNodes = new Set();
    const bindStaticTestApi = (api, scope) => {
      const binding = scope.getBinding("test");
      if (
        !canonicalTestImport.specifier
        || binding?.path?.node !== canonicalTestImport.specifier
      ) {
        blockers.push("PLAYWRIGHT_TEST_BINDING_INVALID");
        return false;
      }
      allowedTestRootIdentifiers.add(api.root);
      return true;
    };
    const visitCall = (callPath) => {
      if (callPath.node.callee?.type === "Import") {
        blockers.push("PLAYWRIGHT_TEST_BINDING_INVALID");
        blockers.push("CANDIDATE_IMPORT_INVALID");
        return;
      }
      registerTrustedPageEvaluateCallback(
        callPath,
        canonicalTestImport.specifier,
        trustedBrowserCallbackNodes,
      );
      const api = resolveStaticTestApi(callPath.node.callee);
      if (!api) return;
      if (!bindStaticTestApi(api, callPath.scope)) return;
      if (api.segments.join(".") === "step") {
        validateStepInfoCallback(callPath, blockers);
      }
      calls.push({
        arguments: callPath.node.arguments,
        dynamic: api.dynamic,
        index: Number(callPath.node.start),
        optional: callPath.node.type === "OptionalCallExpression" || callPath.node.optional === true,
        segments: api.segments,
        scope: callPath.scope,
        insideDirectTestCallback: isInsideDirectTestCallback(callPath, canonicalTestImport.specifier),
      });
    };
    const visitTaggedTemplate = (tagPath) => {
      const api = resolveStaticTestApi(tagPath.node.tag);
      if (!api || !bindStaticTestApi(api, tagPath.scope)) return;
      const controlsExpectedStatus = api.segments.some((segment) => (
        segment === "configure"
        || segment === "fail"
        || segment === "fixme"
        || segment === "only"
        || segment === "serial"
        || segment === "skip"
      ));
      if (controlsExpectedStatus) blockers.push("NON_EXECUTING_OR_FOCUSED_TEST");
      if (api.segments.includes("info")) blockers.push("TEST_INFO_ACCESS_FORBIDDEN");
      blockers.push("DYNAMIC_TEST_API_FORBIDDEN");
    };
    const visitMember = (memberPath) => {
      const property = staticMemberNameAtPath(memberPath);
      if (DYNAMIC_CODE_MEMBER_NAMES.has(property)) {
        blockers.push("DYNAMIC_CODE_EXECUTION_FORBIDDEN");
      }
      if (property === "require") blockers.push("PLAYWRIGHT_TEST_BINDING_INVALID");
      if (RUNTIME_ACCESS_MEMBER_NAMES.has(property)) {
        blockers.push("CANDIDATE_RUNTIME_ACCESS_FORBIDDEN");
      }
      if (property === null) {
        blockers.push("DYNAMIC_CODE_EXECUTION_FORBIDDEN");
      }
    };
    const visitObjectProperty = (propertyPath) => {
      if (propertyPath.parentPath?.node?.type !== "ObjectPattern") return;
      const property = staticObjectPropertyNameAtPath(propertyPath);
      if (DYNAMIC_CODE_MEMBER_NAMES.has(property) || property === null) {
        blockers.push("DYNAMIC_CODE_EXECUTION_FORBIDDEN");
      }
      if (property === "require") blockers.push("PLAYWRIGHT_TEST_BINDING_INVALID");
      if (RUNTIME_ACCESS_MEMBER_NAMES.has(property)) {
        blockers.push("CANDIDATE_RUNTIME_ACCESS_FORBIDDEN");
      }
    };
    traversePlaywrightAst(ast, {
      CallExpression: visitCall,
      Identifier(identifierPath) {
        if (!identifierPath.isReferencedIdentifier()) return;
        const name = identifierPath.node.name;
        if (name === "eval" || name === "Function" || name === "Reflect") {
          blockers.push("DYNAMIC_CODE_EXECUTION_FORBIDDEN");
        }
        if (name === "require") {
          blockers.push("PLAYWRIGHT_TEST_BINDING_INVALID");
        }
        if (name === "createRequire") {
          blockers.push("CANDIDATE_RUNTIME_ACCESS_FORBIDDEN");
        }
        if (name === "module" || name === "process") {
          blockers.push("CANDIDATE_RUNTIME_ACCESS_FORBIDDEN");
        }
        const trustedBrowserGlobal = ["globalThis", "self", "window"].includes(name)
          && !identifierPath.scope.getBinding(name)
          && isInsideRegisteredCallback(identifierPath, trustedBrowserCallbackNodes);
        if (name === "global" || (["globalThis", "self", "window"].includes(name) && !trustedBrowserGlobal)) {
          blockers.push("DYNAMIC_CODE_EXECUTION_FORBIDDEN");
          blockers.push("CANDIDATE_RUNTIME_ACCESS_FORBIDDEN");
        }
        if (name === "arguments") {
          blockers.push("TEST_INFO_ACCESS_FORBIDDEN");
        }
        if (name !== "test") return;
        const binding = identifierPath.scope.getBinding("test");
        if (
          binding?.path?.node !== canonicalTestImport.specifier
          || !allowedTestRootIdentifiers.has(identifierPath.node)
        ) {
          blockers.push("DYNAMIC_TEST_API_FORBIDDEN");
        }
      },
      MemberExpression: visitMember,
      ObjectProperty: visitObjectProperty,
      OptionalCallExpression: visitCall,
      OptionalMemberExpression: visitMember,
      TaggedTemplateExpression: visitTaggedTemplate,
    });
  } catch {
    blockers.push("SPEC_SYNTAX_INVALID");
  }
  const testDeclarations = [];
  const fixmeCalls = [];
  let hasAnyFixme = false;
  for (const call of calls) {
    if (call.dynamic) {
      blockers.push("DYNAMIC_TEST_API_FORBIDDEN");
      continue;
    }
    const modifier = call.segments.at(-1);
    const controlsExpectedStatus = call.segments.some((segment) => (
      segment === "fail"
      || segment === "only"
      || segment === "serial"
      || segment === "skip"
    )) || hasSerialDescribeConfiguration(call);
    const hasFixme = call.segments.includes("fixme");
    const signature = call.segments.join(".");
    if (call.segments.some((segment) => PLAYWRIGHT_TEST_API_ESCAPE_SEGMENTS.has(segment))) {
      blockers.push("DYNAMIC_TEST_API_FORBIDDEN");
    }
    const shape = inspectPlaywrightCallShape(call);
    if (shape && (!shape.arityValid || shape.payloadValid === false)) {
      blockers.push("DYNAMIC_TEST_API_FORBIDDEN");
      if (signature === "" || signature === "describe" || signature === "describe.parallel") {
        blockers.push("NON_EXECUTING_OR_FOCUSED_TEST");
      }
    }
    if (shape?.statusChangingDetails) blockers.push("NON_EXECUTING_OR_FOCUSED_TEST");
    if (shape?.callbackRequired && !isConstrainedPlaywrightCallback(shape.callback, shape.maxParams)) {
      blockers.push("TEST_INFO_ACCESS_FORBIDDEN");
    }
    if (call.optional) {
      blockers.push("NON_EXECUTING_OR_FOCUSED_TEST");
    }
    if (controlsExpectedStatus) {
      blockers.push("NON_EXECUTING_OR_FOCUSED_TEST");
    }
    if (call.segments.includes("info")) blockers.push("TEST_INFO_ACCESS_FORBIDDEN");
    if (hasFixme) hasAnyFixme = true;
    if (hasFixme && (call.segments.length !== 1 || modifier !== "fixme")) {
      blockers.push("NON_EXECUTING_OR_FOCUSED_TEST");
    }
    if (call.segments.length === 0) {
      testDeclarations.push({ index: call.index });
      continue;
    }
    if (call.segments.length !== 1 || modifier !== "fixme") continue;
    const declaration = isPlaywrightTestDeclarationArguments(call.arguments);
    const validShape = declaration
      || (call.arguments.length === 0 && call.insideDirectTestCallback);
    fixmeCalls.push({ ...call, declaration, validShape });
    if (declaration) testDeclarations.push({ index: call.index });
  }
  if (fixmeCalls.length > 0) {
    if (!healerCompleted || !healerFixmeProvenance) blockers.push("HEALER_FIXME_PROVENANCE_MISSING");
    if (
      fixmeCalls.length !== 1
      || !fixmeCalls[0].validShape
    ) {
      blockers.push("HEALER_FIXME_SHAPE_INVALID");
    }
  }
  return {
    blockers: [...new Set(blockers)],
    hasAnyFixme,
    testDeclarations: testDeclarations.sort((left, right) => left.index - right.index),
    disposition: fixmeCalls.length > 0
      ? { status: "non-executing", reason: "HEALER_FIXME", fixmeCount: fixmeCalls.length }
      : { status: "executable", reason: null, fixmeCount: 0 },
  };
}

export function containsPlaywrightFixme(content) {
  const inspection = inspectGenerationSpecExecution(String(content || ""), {
    healerCompleted: false,
    healerFixmeProvenance: false,
  });
  return inspection.blockers.length > 0 || inspection.hasAnyFixme;
}

const CANDIDATE_PLAYWRIGHT_IMPORT = "@playwright/test";
const CANDIDATE_DATA_LOADER_IMPORT = "../../src/data/testData";
const ALLOWED_CANDIDATE_IMPORTS = new Set([
  CANDIDATE_PLAYWRIGHT_IMPORT,
  CANDIDATE_DATA_LOADER_IMPORT,
]);
const PLAYWRIGHT_TEST_API_ESCAPE_SEGMENTS = new Set([
  "__proto__",
  "apply",
  "bind",
  "call",
  "constructor",
  "extend",
  "mergeTests",
  "prototype",
  "valueOf",
]);
const DYNAMIC_CODE_MEMBER_NAMES = new Set([
  "Function",
  "Reflect",
  "__proto__",
  "constructor",
  "eval",
  "getOwnPropertyDescriptor",
  "getOwnPropertyDescriptors",
  "getOwnPropertyNames",
  "getOwnPropertySymbols",
  "getPrototypeOf",
  "setPrototypeOf",
]);
const RUNTIME_ACCESS_MEMBER_NAMES = new Set([
  "createRequire",
  "getBuiltinModule",
  "module",
  "process",
]);

function inspectCandidateImports(ast) {
  let importsValid = true;
  const testSpecifiers = [];
  const loaderSpecifiers = [];
  for (const declaration of ast?.program?.body || []) {
    if (declaration.type === "TSImportEqualsDeclaration") {
      importsValid = false;
      continue;
    }
    if (
      (declaration.type === "ExportAllDeclaration" || declaration.type === "ExportNamedDeclaration")
      && declaration.source
    ) {
      importsValid = false;
      continue;
    }
    if (declaration.type !== "ImportDeclaration") continue;
    const source = String(declaration.source?.value || "");
    if (
      !ALLOWED_CANDIDATE_IMPORTS.has(source)
      || declaration.specifiers.length === 0
      || declaration.specifiers.some((specifier) => specifier.type !== "ImportSpecifier")
      || (declaration.assertions?.length || 0) > 0
      || (declaration.attributes?.length || 0) > 0
    ) {
      importsValid = false;
      continue;
    }
    for (const specifier of declaration.specifiers) {
      const importedName = specifier.imported?.name ?? specifier.imported?.value;
      const localName = specifier.local?.name;
      const isTypeOnly = declaration.importKind === "type" || specifier.importKind === "type";
      if (isTypeOnly) {
        if (localName === "test" || localName === "loadTestRecords") importsValid = false;
        continue;
      }
      if (source === CANDIDATE_PLAYWRIGHT_IMPORT) {
        if (importedName === "test" && localName === "test") {
          testSpecifiers.push(specifier);
        } else if (!(importedName === "expect" && localName === "expect")) {
          importsValid = false;
        }
        continue;
      }
      if (importedName === "loadTestRecords" && localName === "loadTestRecords") {
        loaderSpecifiers.push(specifier);
      } else {
        importsValid = false;
      }
    }
  }
  if (loaderSpecifiers.length !== 1) importsValid = false;
  const specifier = testSpecifiers.length === 1 ? testSpecifiers[0] : null;
  return {
    importsValid,
    valid: Boolean(specifier),
    specifier,
  };
}

function resolveStaticTestApi(value) {
  const node = unwrapTestApiExpression(value);
  if (!node) return null;
  if (node.type === "Identifier") {
    return node.name === "test" ? { dynamic: false, root: node, segments: [] } : null;
  }
  if (node.type !== "MemberExpression" && node.type !== "OptionalMemberExpression") return null;
  const parent = resolveStaticTestApi(node.object);
  if (!parent) return null;
  const property = staticMemberName(node);
  return {
    dynamic: parent.dynamic || property === null,
    root: parent.root,
    segments: [...parent.segments, ...(property === null ? [] : [property])],
  };
}

function registerTrustedPageEvaluateCallback(callPath, canonicalTestSpecifier, callbacks) {
  const calleePath = callPath.get?.("callee");
  const callee = unwrapTestApiExpression(callPath.node.callee);
  if (
    !calleePath
    || (callee?.type !== "MemberExpression" && callee?.type !== "OptionalMemberExpression")
    || callee.optional === true
    || staticMemberNameAtPath(calleePath) !== "evaluate"
  ) return;
  const receiver = unwrapTestApiExpression(callee.object);
  if (receiver?.type !== "Identifier") return;
  const pageBinding = callPath.scope.getBinding(receiver.name);
  if (!isCanonicalPageFixtureBinding(pageBinding, canonicalTestSpecifier)) return;
  const callbackPath = callPath.get("arguments")?.[0];
  if (
    callbackPath
    && ["ArrowFunctionExpression", "FunctionExpression"].includes(callbackPath.node?.type)
  ) {
    callbacks.add(callbackPath.node);
  }
}

function isCanonicalPageFixtureBinding(binding, canonicalTestSpecifier) {
  if (!binding?.identifier || !canonicalTestSpecifier) return false;
  let callbackPath = binding.path;
  while (callbackPath && !["ArrowFunctionExpression", "FunctionExpression"].includes(callbackPath.node?.type)) {
    callbackPath = callbackPath.parentPath;
  }
  if (!callbackPath || !isCanonicalDirectTestCallbackPath(callbackPath, canonicalTestSpecifier)) {
    return false;
  }
  const fixturePattern = callbackPath.node.params?.[0];
  if (fixturePattern?.type !== "ObjectPattern") return false;
  return fixturePattern.properties.some((property) => (
    property?.type === "ObjectProperty"
    && !property.computed
    && staticObjectPropertyName(property) === "page"
    && property.value?.type === "Identifier"
    && property.value === binding.identifier
  ));
}

function isCanonicalDirectTestCallbackPath(callbackPath, canonicalTestSpecifier) {
  const callPath = callbackPath?.parentPath;
  const call = callPath?.node;
  if (
    !call
    || (call.type !== "CallExpression" && call.type !== "OptionalCallExpression")
    || call.optional === true
    || ![2, 3].includes(call.arguments?.length)
    || call.arguments.at(-1) !== callbackPath.node
  ) return false;
  const api = resolveStaticTestApi(call.callee);
  return Boolean(
    api
    && !api.dynamic
    && api.segments.length === 0
    && callPath.scope.getBinding("test")?.path?.node === canonicalTestSpecifier
  );
}

function isInsideRegisteredCallback(identifierPath, callbacks) {
  for (let cursor = identifierPath.parentPath; cursor; cursor = cursor.parentPath) {
    if (callbacks.has(cursor.node)) return true;
  }
  return false;
}

function validateStepInfoCallback(callPath, blockers) {
  const callbackPath = callPath.get("arguments")?.[1];
  const callback = callbackPath?.node;
  if (!callback || callback.type !== "ArrowFunctionExpression" || callback.params.length === 0) return;
  if (
    callback.params.length !== 1
    || callback.params[0].type !== "Identifier"
  ) {
    blockers.push("TEST_INFO_ACCESS_FORBIDDEN");
    return;
  }
  const parameter = callback.params[0];
  const binding = callbackPath.scope.getBinding(parameter.name);
  if (!binding || binding.identifier !== parameter) {
    blockers.push("TEST_INFO_ACCESS_FORBIDDEN");
    return;
  }
  for (const referencePath of binding.referencePaths) {
    if (!isSafeStepInfoReference(referencePath)) {
      blockers.push("TEST_INFO_ACCESS_FORBIDDEN");
      return;
    }
  }
}

function isSafeStepInfoReference(referencePath) {
  const memberPath = referencePath.parentPath;
  const member = memberPath?.node;
  if (
    !member
    || (member.type !== "MemberExpression" && member.type !== "OptionalMemberExpression")
    || member.optional === true
    || member.object !== referencePath.node
  ) return false;
  const property = staticMemberNameAtPath(memberPath);
  if (property === "attach") {
    const callPath = memberPath.parentPath;
    const call = callPath?.node;
    return Boolean(
      call
      && call.type === "CallExpression"
      && call.optional !== true
      && call.callee === member
    );
  }
  if (property !== "titlePath") return false;
  const parent = memberPath.parentPath?.node;
  if (!parent) return true;
  if (parent.type === "AssignmentExpression" && parent.left === member) return false;
  if (parent.type === "UpdateExpression" && parent.argument === member) return false;
  if (parent.type === "UnaryExpression" && parent.operator === "delete" && parent.argument === member) {
    return false;
  }
  if ((parent.type === "ForInStatement" || parent.type === "ForOfStatement") && parent.left === member) {
    return false;
  }
  if (
    (parent.type === "CallExpression" || parent.type === "OptionalCallExpression" || parent.type === "NewExpression")
    && parent.callee === member
  ) return false;
  if (parent.type === "TaggedTemplateExpression" && parent.tag === member) return false;
  return true;
}

function isInsideDirectTestCallback(callPath, canonicalTestSpecifier) {
  if (!canonicalTestSpecifier) return false;
  for (let cursor = callPath.parentPath; cursor; cursor = cursor.parentPath) {
    if (!["ArrowFunctionExpression", "FunctionExpression", "FunctionDeclaration"].includes(cursor.node?.type)) {
      continue;
    }
    return isCanonicalDirectTestCallbackPath(cursor, canonicalTestSpecifier);
  }
  return false;
}

function unwrapTestApiExpression(value) {
  let node = value;
  while (
    node
    && [
      "ChainExpression",
      "ParenthesizedExpression",
      "TSAsExpression",
      "TSNonNullExpression",
      "TSTypeAssertion",
      "TypeCastExpression",
    ].includes(node.type)
  ) {
    node = node.expression;
  }
  return node;
}

function staticMemberName(node) {
  return staticPropertyName(node.property, node.computed);
}

function staticMemberNameAtPath(memberPath) {
  return staticPropertyName(
    memberPath.node?.property,
    memberPath.node?.computed,
    memberPath.scope,
  );
}

function staticObjectPropertyName(node) {
  return staticPropertyName(node.key, node.computed);
}

function staticObjectPropertyNameAtPath(propertyPath) {
  return staticPropertyName(
    propertyPath.node?.key,
    propertyPath.node?.computed,
    propertyPath.scope,
  );
}

function staticPropertyName(property, computed, scope) {
  if (!computed && property?.type === "Identifier") return property.name;
  const evaluated = evaluateStaticAstPrimitive(property, scope);
  return evaluated.resolved && ["string", "number"].includes(typeof evaluated.value)
    ? String(evaluated.value)
    : null;
}

function evaluateStaticAstPrimitive(node, scope, seenBindings = new Set(), depth = 0) {
  const value = unwrapTestApiExpression(node);
  if (!value || depth > 12) return { resolved: false, value: undefined };
  if (["StringLiteral", "NumericLiteral", "BooleanLiteral"].includes(value.type)) {
    return { resolved: true, value: value.value };
  }
  if (value.type === "Literal" && ["string", "number", "boolean"].includes(typeof value.value)) {
    return { resolved: true, value: value.value };
  }
  if (value.type === "UnaryExpression" && ["+", "-"].includes(value.operator)) {
    const argument = evaluateStaticAstPrimitive(value.argument, scope, seenBindings, depth + 1);
    if (!argument.resolved || typeof argument.value !== "number") {
      return { resolved: false, value: undefined };
    }
    return { resolved: true, value: value.operator === "-" ? -argument.value : argument.value };
  }
  if (value.type === "BinaryExpression" && value.operator === "+") {
    const left = evaluateStaticAstPrimitive(value.left, scope, seenBindings, depth + 1);
    const right = evaluateStaticAstPrimitive(value.right, scope, seenBindings, depth + 1);
    if (!left.resolved || !right.resolved) return { resolved: false, value: undefined };
    if (!["string", "number"].includes(typeof left.value) || !["string", "number"].includes(typeof right.value)) {
      return { resolved: false, value: undefined };
    }
    return { resolved: true, value: left.value + right.value };
  }
  if (value.type === "TemplateLiteral") {
    let result = "";
    for (let index = 0; index < value.quasis.length; index += 1) {
      result += String(value.quasis[index].value?.cooked ?? value.quasis[index].value?.raw ?? "");
      if (index >= value.expressions.length) continue;
      const expression = evaluateStaticAstPrimitive(
        value.expressions[index],
        scope,
        seenBindings,
        depth + 1,
      );
      if (!expression.resolved) return { resolved: false, value: undefined };
      result += String(expression.value);
    }
    return { resolved: true, value: result };
  }
  if (value.type === "Identifier" && scope) {
    const binding = scope.getBinding(value.name);
    if (
      !binding
      || !binding.constant
      || binding.constantViolations?.length > 0
      || seenBindings.has(binding)
      || binding.path?.node?.type !== "VariableDeclarator"
      || binding.path.node.id !== binding.identifier
    ) return { resolved: false, value: undefined };
    seenBindings.add(binding);
    const result = evaluateStaticAstPrimitive(
      binding.path.node.init,
      binding.path.scope,
      seenBindings,
      depth + 1,
    );
    seenBindings.delete(binding);
    return result;
  }
  return { resolved: false, value: undefined };
}

function isPlaywrightTestDeclarationArguments(args) {
  if (!Array.isArray(args) || ![2, 3].includes(args.length)) return false;
  return isConstrainedPlaywrightCallback(args.at(-1), 1)
    && (args.length === 2 || inspectPlaywrightDetails(args[1]).valid);
}

function inspectPlaywrightCallShape(call) {
  const signature = call.segments.join(".");
  if (signature === "") {
    const details = call.arguments.length === 3
      ? inspectPlaywrightDetails(call.arguments[1], call.scope)
      : { valid: true, statusChanging: false };
    return {
      arityValid: [2, 3].includes(call.arguments.length),
      callback: call.arguments.at(-1),
      callbackRequired: true,
      maxParams: 1,
      payloadValid: details.valid,
      statusChangingDetails: details.statusChanging,
    };
  }
  if (signature === "describe" || signature === "describe.parallel") {
    const details = call.arguments.length === 3
      ? inspectPlaywrightDetails(call.arguments[1], call.scope)
      : { valid: true, statusChanging: false };
    return {
      arityValid: [2, 3].includes(call.arguments.length),
      callback: call.arguments.at(-1),
      callbackRequired: true,
      maxParams: 0,
      payloadValid: details.valid,
      statusChangingDetails: details.statusChanging,
    };
  }
  if (signature === "step") {
    return {
      arityValid: call.arguments.length === 2,
      callback: call.arguments[1],
      callbackRequired: true,
      maxParams: 1,
    };
  }
  if (["afterAll", "afterEach", "beforeAll", "beforeEach"].includes(signature)) {
    return {
      arityValid: call.arguments.length === 1 || call.arguments.length === 2,
      callback: call.arguments.at(-1),
      callbackRequired: true,
      maxParams: 1,
    };
  }
  if (signature === "fixme") {
    if (call.arguments.length === 0) {
      return {
        arityValid: call.insideDirectTestCallback,
        callback: null,
        callbackRequired: false,
        maxParams: 0,
      };
    }
    return {
      arityValid: call.arguments.length === 2,
      callback: call.arguments.at(-1),
      callbackRequired: true,
      maxParams: 1,
    };
  }
  if (signature === "use") {
    return {
      arityValid: call.arguments.length === 1,
      callback: null,
      callbackRequired: false,
      maxParams: 0,
      payloadValid: call.arguments.length === 1
        && isSafePlaywrightUseOptions(call.arguments[0], call.scope),
    };
  }
  if (signature === "setTimeout") {
    const timeout = call.arguments.length === 1
      ? evaluateStaticAstPrimitive(call.arguments[0], call.scope)
      : { resolved: false, value: undefined };
    return {
      arityValid: call.arguments.length === 1,
      callback: null,
      callbackRequired: false,
      maxParams: 0,
      payloadValid: timeout.resolved
        && Number.isSafeInteger(timeout.value)
        && timeout.value > 0
        && timeout.value <= 300_000,
    };
  }
  if (signature === "slow") {
    const args = call.arguments;
    const condition = args.length > 0
      ? evaluateStaticAstPrimitive(args[0], call.scope)
      : { resolved: true, value: true };
    const description = args.length > 1
      ? evaluateStaticAstPrimitive(args[1], call.scope)
      : { resolved: true, value: "" };
    return {
      arityValid: args.length <= 2,
      callback: null,
      callbackRequired: false,
      maxParams: 0,
      payloadValid: condition.resolved
        && typeof condition.value === "boolean"
        && description.resolved
        && typeof description.value === "string",
    };
  }
  return null;
}

function inspectPlaywrightDetails(value, scope) {
  if (value?.type !== "ObjectExpression") return { valid: false, statusChanging: false };
  let statusChanging = false;
  for (const property of value.properties) {
    if (
      property?.type !== "ObjectProperty"
      || property.computed
      || property.method
      || property.shorthand
    ) return { valid: false, statusChanging };
    const name = staticObjectPropertyName(property);
    if (name === "tag") {
      if (!isStaticStringOrStringArray(property.value, scope)) {
        return { valid: false, statusChanging };
      }
      continue;
    }
    if (name === "annotation") {
      const annotations = property.value?.type === "ArrayExpression"
        ? property.value.elements
        : [property.value];
      if (annotations.length === 0 || annotations.some((entry) => !entry)) {
        return { valid: false, statusChanging };
      }
      for (const annotation of annotations) {
        const inspected = inspectPlaywrightAnnotation(annotation, scope);
        if (!inspected.valid) return { valid: false, statusChanging };
        statusChanging ||= inspected.statusChanging;
      }
      continue;
    }
    return { valid: false, statusChanging };
  }
  return { valid: true, statusChanging };
}

function inspectPlaywrightAnnotation(value, scope) {
  if (value?.type !== "ObjectExpression") return { valid: false, statusChanging: false };
  let type = null;
  for (const property of value.properties) {
    if (
      property?.type !== "ObjectProperty"
      || property.computed
      || property.method
      || property.shorthand
    ) return { valid: false, statusChanging: false };
    const name = staticObjectPropertyName(property);
    if (name === "type") {
      const evaluated = evaluateStaticAstPrimitive(property.value, scope);
      if (!evaluated.resolved || typeof evaluated.value !== "string" || !evaluated.value) {
        return { valid: false, statusChanging: false };
      }
      type = evaluated.value;
      continue;
    }
    if (name === "description") {
      const evaluated = evaluateStaticAstPrimitive(property.value, scope);
      if (!evaluated.resolved || typeof evaluated.value !== "string") {
        return { valid: false, statusChanging: false };
      }
      continue;
    }
    return { valid: false, statusChanging: false };
  }
  return {
    valid: type !== null,
    statusChanging: ["fail", "fixme", "skip"].includes(String(type || "").toLowerCase()),
  };
}

function isStaticStringOrStringArray(value, scope) {
  if (value?.type === "ArrayExpression") {
    return value.elements.length > 0 && value.elements.every((entry) => {
      const evaluated = evaluateStaticAstPrimitive(entry, scope);
      return evaluated.resolved && typeof evaluated.value === "string" && evaluated.value.length > 0;
    });
  }
  const evaluated = evaluateStaticAstPrimitive(value, scope);
  return evaluated.resolved && typeof evaluated.value === "string" && evaluated.value.length > 0;
}

const FORBIDDEN_TEST_USE_OPTIONS = new Set([
  "baseURL",
  "clientCertificates",
  "connectOptions",
  "extraHTTPHeaders",
  "httpCredentials",
  "ignoreHTTPSErrors",
  "launchOptions",
  "proxy",
  "storageState",
]);

function isSafePlaywrightUseOptions(value) {
  return value?.type === "ObjectExpression" && value.properties.every((property) => (
    property?.type === "ObjectProperty"
    && !property.computed
    && !property.method
    && !property.shorthand
    && !FORBIDDEN_TEST_USE_OPTIONS.has(staticObjectPropertyName(property))
  ));
}

function hasSerialDescribeConfiguration(call) {
  if (call.segments.join(".") !== "describe.configure" || call.arguments.length !== 1) return false;
  const options = call.arguments[0];
  if (options?.type !== "ObjectExpression") return true;
  for (const property of options.properties) {
    if (
      property?.type !== "ObjectProperty"
      || property.method
      || property.shorthand
    ) return true;
    const name = staticPropertyName(property.key, property.computed, call.scope);
    const evaluated = evaluateStaticAstPrimitive(property.value, call.scope);
    if (!evaluated.resolved) return true;
    if (name === "mode") {
      if (!["default", "parallel", "serial"].includes(evaluated.value)) return true;
      if (evaluated.value === "serial") return true;
      continue;
    }
    if (name === "retries") {
      if (!Number.isSafeInteger(evaluated.value) || evaluated.value < 0 || evaluated.value > 10) {
        return true;
      }
      continue;
    }
    if (name === "timeout") {
      if (!Number.isSafeInteger(evaluated.value) || evaluated.value <= 0 || evaluated.value > 300_000) {
        return true;
      }
      continue;
    }
    return true;
  }
  return false;
}

function isConstrainedPlaywrightCallback(value, maxParams) {
  return value?.type === "ArrowFunctionExpression"
    && value.params.length <= maxParams
    && value.params.every((param) => param.type !== "RestElement");
}

const PLAN_CANONICAL_SCAN_LIMITS = Object.freeze({
  bytesPerView: 1_048_576,
  decodeRounds: 3,
});
const PLAN_DATA_LITERAL_POLICY = Object.freeze({
  minimumStringCodePoints: 4,
  minimumStringBytes: 8,
  minimumNumericCharacters: 2,
});

export function validateGenerationPlanContent(content, request, { resolvedSecretValues = [] } = {}) {
  const source = String(content || "");
  const blockers = [];
  const canonical = canonicalPlanViews(source);
  if (canonical.limitExceeded) blockers.push("PLAN_SCAN_LIMIT_EXCEEDED");
  if (canonical.views.some((view) => /\b[a-z][a-z0-9+.-]*:\/\/[^\s<>"'`]+/i.test(view))) {
    blockers.push("INLINE_TARGET_URL");
  }
  const reviewedValues = new Set();
  for (const record of Array.isArray(request?.frozenInput?.dataset?.records)
    ? request.frozenInput.dataset.records
    : []) {
    if (record?.enabled === false) continue;
    collectDatasetPrimitiveValues(record?.data, reviewedValues);
  }
  if ([...reviewedValues]
    .filter(isSensitivePlanDatasetLiteral)
    .some((value) => canonical.views.some((view) => planContainsExactValue(view, value)))) {
    blockers.push("REVIEWED_DATA_VALUE");
  }
  if (resolvedSecretValues.some((value) => (
    canonical.views.some((view) => planContainsExactValue(view, value))
  ))) {
    blockers.push("RESOLVED_SECRET_VALUE");
  }
  if (blockers.length > 0) {
    throw generationError(
      409,
      "GENERATION_PLAN_STATIC_VALIDATION_FAILED",
      "The generated plan failed deterministic static validation.",
      { blockers: blockers.sort() },
    );
  }
}

export function validateGenerationSensitiveContent(output, { sensitiveValues = [] } = {}) {
  const values = normalizeSensitiveValues(sensitiveValues);
  const blockers = new Set();
  const persistableText = [];
  collectPersistableText(output, persistableText);
  for (const source of persistableText) {
    const canonical = canonicalPlanViews(source);
    if (canonical.limitExceeded) blockers.add("SENSITIVE_SCAN_LIMIT_EXCEEDED");
    if (canonical.views.some((view) => /\b[a-z][a-z0-9+.-]*:\/\/[^\s<>"'`]+/i.test(view))) {
      blockers.add("INLINE_TARGET_MATERIAL");
    }
    if (values.some((value) => canonical.views.some((view) => view.includes(value)))) {
      blockers.add("RESOLVED_SENSITIVE_VALUE");
    }
  }
  if (blockers.size > 0) {
    throw generationError(
      409,
      "GENERATION_SENSITIVE_CONTENT_REJECTED",
      "Generated candidate content contains forbidden resolved material.",
      { blockers: [...blockers].sort() },
    );
  }
  return output;
}

function collectPersistableText(value, output) {
  if (typeof value === "string") {
    output.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectPersistableText(item, output);
    return;
  }
  if (isPlainObject(value)) {
    for (const item of Object.values(value)) collectPersistableText(item, output);
  }
}

function normalizeSensitiveValues(values) {
  const normalized = new Set();
  for (const entry of Array.isArray(values) ? values : []) {
    const value = String(isPlainObject(entry) ? entry.value ?? "" : entry);
    if (!value) continue;
    addSensitiveValueVariants(normalized, value);
  }
  return [...normalized];
}

function addSensitiveValueVariants(values, source) {
  const value = source.normalize("NFC");
  values.add(value);
  const jsonEncoded = JSON.stringify(value);
  if (typeof jsonEncoded === "string" && jsonEncoded.length >= 2) {
    values.add(jsonEncoded.slice(1, -1).normalize("NFC"));
  }
  for (const item of value.split(",").map((entry) => entry.trim()).filter(Boolean)) {
    values.add(item);
  }
  try {
    const target = new URL(value);
    for (const item of [target.href, target.origin, target.host, target.hostname]) {
      if (item && item !== "null") values.add(item.normalize("NFC"));
    }
    if (target.username) values.add(decodeURIComponent(target.username).normalize("NFC"));
    if (target.password) values.add(decodeURIComponent(target.password).normalize("NFC"));
  } catch {
    // Non-URL secrets and target material are still scanned as exact normalized values.
  }
}

function canonicalPlanViews(source) {
  const views = [];
  const seen = new Set();
  let limitExceeded = false;
  const add = (candidate) => {
    if (Buffer.byteLength(candidate, "utf8") > PLAN_CANONICAL_SCAN_LIMITS.bytesPerView) {
      limitExceeded = true;
      return false;
    }
    if (!seen.has(candidate)) {
      seen.add(candidate);
      views.push(candidate);
    }
    return true;
  };

  if (!add(source)) return { views, limitExceeded };
  let current = source.normalize("NFC");
  if (!add(current)) return { views, limitExceeded };
  for (let round = 0; round < PLAN_CANONICAL_SCAN_LIMITS.decodeRounds; round += 1) {
    const decoded = decodePlanEncodingLayer(current).normalize("NFC");
    if (decoded === current) break;
    if (!add(decoded)) break;
    current = decoded;
  }
  return { views, limitExceeded };
}

function decodePlanEncodingLayer(source) {
  let decoded = source.replace(/(?:%[0-9a-f]{2})+/gi, (encoded) => {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return encoded;
    }
  });
  decoded = decoded.replace(/&#(?:x([0-9a-f]{1,6})|([0-9]{1,7}));?/gi, (encoded, hex, decimal) => {
    const codePoint = Number.parseInt(hex || decimal, hex ? 16 : 10);
    return isUnicodeScalarValue(codePoint) ? String.fromCodePoint(codePoint) : encoded;
  });
  decoded = decoded.replace(/\\u\{([0-9a-f]{1,6})\}/gi, (encoded, value) => {
    const codePoint = Number.parseInt(value, 16);
    return isUnicodeScalarValue(codePoint) ? String.fromCodePoint(codePoint) : encoded;
  });
  decoded = decoded.replace(/\\u([0-9a-f]{4})/gi, (_encoded, value) => (
    String.fromCharCode(Number.parseInt(value, 16))
  ));
  decoded = decoded.replace(/\\x([0-9a-f]{2})/gi, (_encoded, value) => (
    String.fromCharCode(Number.parseInt(value, 16))
  ));
  return decoded.replace(/\\\//g, "/");
}

function isUnicodeScalarValue(value) {
  return Number.isSafeInteger(value)
    && value >= 0
    && value <= 0x10ffff
    && !(value >= 0xd800 && value <= 0xdfff);
}

// Natural-language prose cannot distinguish generic one-character/single-digit/boolean
// business values without false positives. Plans therefore protect strings with at least
// four code points or eight UTF-8 bytes and numbers with at least two printed characters;
// spec validation remains strict for every reviewed primitive. Resolved secrets have no exemption.
function isSensitivePlanDatasetLiteral(value) {
  if (typeof value === "string") {
    const literal = value.normalize("NFC");
    return [...literal].length >= PLAN_DATA_LITERAL_POLICY.minimumStringCodePoints
      || Buffer.byteLength(literal, "utf8") >= PLAN_DATA_LITERAL_POLICY.minimumStringBytes;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value).length >= PLAN_DATA_LITERAL_POLICY.minimumNumericCharacters;
  }
  return false;
}

function planContainsExactValue(source, value) {
  const literal = String(value).normalize("NFC");
  if (!literal) return false;
  const needsLeftBoundary = /^[A-Za-z0-9_]$/.test(literal[0]);
  const needsRightBoundary = /^[A-Za-z0-9_]$/.test(literal.at(-1));
  let offset = 0;
  while (offset <= source.length - literal.length) {
    const index = source.indexOf(literal, offset);
    if (index < 0) return false;
    const leftValid = !needsLeftBoundary
      || index === 0
      || !/[A-Za-z0-9_]/.test(source[index - 1]);
    const rightIndex = index + literal.length;
    const rightValid = !needsRightBoundary
      || rightIndex === source.length
      || !/[A-Za-z0-9_]/.test(source[rightIndex]);
    if (leftValid && rightValid) return true;
    offset = index + Math.max(literal.length, 1);
  }
  return false;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function inspectSupportedRecordIterations(source, { loaderIndex, loaderName }) {
  const inspection = { count: 0, forOfIndices: [] };
  if (!loaderName || loaderIndex < 0) return inspection;
  let ast;
  try {
    ast = babelParse(source, "candidate.spec.ts", true);
  } catch {
    return inspection;
  }
  traversePlaywrightAst(ast, {
    ForOfStatement(loopPath) {
      const right = loopPath.node.right;
      if (right?.type !== "Identifier" || right.name !== loaderName) return;
      const loaderBinding = loopPath.scope.getBinding(loaderName);
      if (
        !isCanonicalLoaderConstBinding(loaderBinding, loaderName, loaderIndex)
        || !hasExclusiveLoaderBindingReference(loaderBinding, right)
      ) return;
      inspection.count += 1;
      inspection.forOfIndices.push(Number(loopPath.node.start));
    },
    CallExpression(callPath) {
      const callee = callPath.node.callee;
      if (
        callee?.type !== "MemberExpression"
        || callee.computed
        || callee.optional === true
        || callPath.node.optional === true
        || callee.object?.type !== "Identifier"
        || callee.object.name !== loaderName
        || callee.property?.type !== "Identifier"
        || callee.property.name !== "forEach"
      ) return;
      const loaderBinding = callPath.scope.getBinding(loaderName);
      if (
        !isCanonicalLoaderConstBinding(loaderBinding, loaderName, loaderIndex)
        || !hasExclusiveLoaderBindingReference(loaderBinding, callee.object)
      ) return;
      inspection.count += 1;
    },
  });
  return inspection;
}

function inspectCanonicalRecordForEach(source, {
  loaderIndex,
  loaderName,
  testCallIndex,
  testCallCount,
}) {
  if (!loaderName || loaderIndex < 0 || testCallIndex < 0 || testCallCount !== 1) return null;
  let ast;
  try {
    ast = babelParse(source, "candidate.spec.ts", true);
  } catch {
    return null;
  }
  const candidates = [];
  let testDeclaration = null;
  let testDeclarationPath = null;
  let testOwner = null;
  let testStatement = null;
  traversePlaywrightAst(ast, {
    CallExpression(callPath) {
      if (Number(callPath.node.start) === testCallIndex) {
        testDeclaration = callPath.node;
        testDeclarationPath = callPath;
        testOwner = nearestEnclosingFunction(callPath);
        testStatement = callPath.parentPath?.node?.type === "ExpressionStatement"
          ? callPath.parentPath.node
          : null;
      }
      const callee = callPath.node.callee;
      if (
        callee?.type !== "MemberExpression"
        || callee.computed
        || callee.optional === true
        || callPath.node.optional === true
        || callee.object?.type !== "Identifier"
        || callee.object.name !== loaderName
        || callee.property?.type !== "Identifier"
        || callee.property.name !== "forEach"
      ) return;
      const loaderBinding = callPath.scope.getBinding(loaderName);
      if (
        !isCanonicalLoaderConstBinding(loaderBinding, loaderName, loaderIndex)
        || !hasExclusiveLoaderBindingReference(loaderBinding, callee.object)
        || Number(loaderBinding.path.parentPath.node.end) >= Number(callPath.node.start)
      ) return;
      if (
        callPath.parentPath?.node?.type !== "ExpressionStatement"
        || callPath.parentPath?.parentPath?.node?.type !== "Program"
      ) return;
      if (callPath.node.arguments.length !== 1) return;
      const callback = callPath.node.arguments[0];
      if (
        callback?.type !== "ArrowFunctionExpression"
        || callback.async
        || callback.generator
        || callback.params.length !== 1
        || callback.params[0].type !== "Identifier"
        || callback.body?.type !== "BlockStatement"
      ) return;
      const callbackPath = callPath.get("arguments")?.[0];
      const recordBinding = callbackPath?.scope?.getBinding(callback.params[0].name);
      if (
        !recordBinding?.constant
        || recordBinding.constantViolations?.length !== 0
        || recordBinding.identifier !== callback.params[0]
        || bindingHasRootedMutation(recordBinding)
      ) return;
      candidates.push({
        callback,
        recordBinding,
        recordReferences: [...recordBinding.referencePaths],
        recordVariable: callback.params[0].name,
      });
    },
  });
  const testCallback = testDeclaration?.arguments?.at(-1);
  const testTitle = testDeclaration?.arguments?.[0];
  const testCallbackBody = ["ArrowFunctionExpression", "FunctionExpression"].includes(testCallback?.type)
    && testCallback.body?.type === "BlockStatement"
    ? testCallback.body
    : null;
  const matches = candidates.filter(({
    callback,
    recordBinding,
    recordReferences,
    recordVariable,
  }) => (
    callback === testOwner
    && testDeclaration
    && testStatement
    && callback.body.body.includes(testStatement)
    && testCallbackBody
    && testTitle
    && !containsShadowedBinding(testDeclarationPath, recordVariable, recordBinding)
    && hasOnlyCanonicalRecordReferences(recordReferences, { testCallbackBody, testTitle })
  ));
  return candidates.length === 1 && matches.length === 1
    ? { recordVariable: matches[0].recordVariable }
    : null;
}

function containsShadowedBinding(rootPath, name, expectedBinding) {
  let shadowed = false;
  rootPath?.traverse({
    Identifier(identifierPath) {
      if (
        identifierPath.node.name === name
        && identifierPath.scope.getBinding(name) !== expectedBinding
      ) shadowed = true;
    },
  });
  return shadowed;
}

function isDirectRecordDataReference(referencePath) {
  return isDirectRecordPropertyReference(referencePath, "data");
}

function isDirectRecordPropertyReference(referencePath, propertyName) {
  const member = referencePath.parentPath?.node;
  return Boolean(
    member?.type === "MemberExpression"
    && member.object === referencePath.node
    && !member.computed
    && member.optional !== true
    && member.property?.type === "Identifier"
    && member.property.name === propertyName
  );
}

function bindingHasRootedMutation(binding) {
  return binding.referencePaths.some((referencePath) => {
    let targetPath = referencePath;
    while (
      ["MemberExpression", "OptionalMemberExpression"].includes(targetPath.parentPath?.node?.type)
      && targetPath.parentPath.node.object === targetPath.node
    ) {
      targetPath = targetPath.parentPath;
    }
    return isMutationTarget(targetPath);
  });
}

function hasOnlyCanonicalRecordReferences(referencePaths, { testCallbackBody, testTitle }) {
  let hasDataField = false;
  let hasName = false;
  for (const referencePath of referencePaths) {
    if (isDirectRecordPropertyReference(referencePath, "name")) {
      if (!nodeContainsReference(testTitle, referencePath)) return false;
      hasName = true;
      continue;
    }
    if (!isConcreteRecordDataFieldReference(referencePath)) return false;
    if (!nodeContainsReference(testCallbackBody, referencePath)) return false;
    hasDataField = true;
  }
  return hasDataField && hasName;
}

function nodeContainsReference(node, referencePath) {
  return Boolean(
    node
    && Number(referencePath.node.start) >= Number(node.start)
    && Number(referencePath.node.end) <= Number(node.end)
  );
}

function isConcreteRecordDataFieldReference(referencePath) {
  if (!isDirectRecordDataReference(referencePath)) return false;
  const dataMemberPath = referencePath.parentPath;
  const fieldMemberPath = dataMemberPath.parentPath;
  return Boolean(
    fieldMemberPath?.node?.type === "MemberExpression"
    && fieldMemberPath.node.object === dataMemberPath.node
    && fieldMemberPath.node.optional !== true
    && staticMemberNameAtPath(fieldMemberPath) !== null
  );
}

function isMutationTarget(targetPath) {
  let cursor = targetPath;
  while (cursor?.parentPath) {
    const parentPath = cursor.parentPath;
    const parent = parentPath.node;
    if (parent?.type === "AssignmentExpression") return parent.left === cursor.node;
    if (parent?.type === "UpdateExpression") return parent.argument === cursor.node;
    if (parent?.type === "UnaryExpression" && parent.operator === "delete") {
      return parent.argument === cursor.node;
    }
    if (["ForInStatement", "ForOfStatement"].includes(parent?.type)) {
      return parent.left === cursor.node;
    }
    const carriesAssignmentTarget = (
      (parent?.type === "ObjectProperty" && parent.value === cursor.node)
      || (parent?.type === "RestElement" && parent.argument === cursor.node)
      || (parent?.type === "AssignmentPattern" && parent.left === cursor.node)
      || (parent?.type === "ArrayPattern" && parent.elements.includes(cursor.node))
      || (parent?.type === "ObjectPattern" && parent.properties.includes(cursor.node))
      || ([
        "ParenthesizedExpression",
        "TSAsExpression",
        "TSNonNullExpression",
        "TypeCastExpression",
      ].includes(parent?.type) && parent.expression === cursor.node)
    );
    if (!carriesAssignmentTarget) return false;
    cursor = parentPath;
  }
  return false;
}

function nearestEnclosingFunction(targetPath) {
  for (let cursor = targetPath.parentPath; cursor; cursor = cursor.parentPath) {
    if ([
      "ArrowFunctionExpression",
      "ClassMethod",
      "FunctionDeclaration",
      "FunctionExpression",
      "ObjectMethod",
    ].includes(cursor.node?.type)) return cursor.node;
  }
  return null;
}

function isCanonicalLoaderConstBinding(binding, loaderName, loaderIndex) {
  const declarationPath = binding?.path;
  const declaration = declarationPath?.node;
  const statement = declarationPath?.parentPath?.node;
  const initializer = declaration?.init;
  const loaderFunctionBinding = declarationPath?.scope?.getBinding("loadTestRecords");
  return Boolean(
    binding?.constant
    && binding?.constantViolations?.length === 0
    && declaration?.type === "VariableDeclarator"
    && declaration.id?.type === "Identifier"
    && declaration.id.name === loaderName
    && binding?.identifier === declaration.id
    && statement?.type === "VariableDeclaration"
    && statement.kind === "const"
    && Number(statement.start) === loaderIndex
    && initializer?.type === "CallExpression"
    && initializer.optional !== true
    && initializer.callee?.type === "Identifier"
    && initializer.callee.name === "loadTestRecords"
    && initializer.arguments.length === 1
    && ["StringLiteral", "Literal"].includes(initializer.arguments[0]?.type)
    && typeof initializer.arguments[0]?.value === "string"
    && loaderFunctionBinding?.path?.node?.type === "ImportSpecifier"
    && loaderFunctionBinding.path.node.local?.name === "loadTestRecords"
  );
}

function hasExclusiveLoaderBindingReference(binding, expectedNode) {
  return binding?.referencePaths?.length === 1
    && binding.referencePaths[0].node === expectedNode;
}

function findMatchingBrace(source, openIndex) {
  let depth = 0;
  let quote = "";
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let index = openIndex; index < source.length; index += 1) {
    const character = source[index];
    const next = source[index + 1];
    if (lineComment) {
      if (character === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      if (character === "*" && next === "/") {
        blockComment = false;
        index += 1;
      }
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === quote) quote = "";
      continue;
    }
    if (character === "/" && next === "/") {
      lineComment = true;
      index += 1;
      continue;
    }
    if (character === "/" && next === "*") {
      blockComment = true;
      index += 1;
      continue;
    }
    if (character === "'" || character === '"' || character === "`") {
      quote = character;
      continue;
    }
    if (character === "{") depth += 1;
    if (character === "}" && --depth === 0) return index;
  }
  return -1;
}

function containsHardcodedDatasetValue(source, records, recordVariable) {
  const values = new Set();
  for (const record of Array.isArray(records) ? records : []) {
    if (record?.enabled === false) continue;
    collectDatasetPrimitiveValues(record?.data, values);
  }
  if (values.size === 0) return false;
  const reviewedValues = new Set([...values].map(primitiveValueKey));
  const lexical = tokenizeCandidateSource(source);
  if (!lexical.ok) return true;
  const bindings = collectCandidateBindings(lexical.tokens);
  if (locatorViolatesDataProvenance(lexical.tokens, reviewedValues, bindings, recordVariable)) {
    return true;
  }
  for (let index = 0; index < lexical.tokens.length - 1; index += 1) {
    const token = lexical.tokens[index];
    if (
      token.kind === "identifier"
      && MATCHER_OPTION_VALUE_PROPERTIES.has(token.value)
      && lexical.tokens[index + 1]?.value === "("
    ) {
      const callArguments = candidateCallArguments(lexical.tokens, index + 1);
      if (!callArguments) return true;
      for (const propertyName of MATCHER_OPTION_VALUE_PROPERTIES.get(token.value)) {
        const optionValue = objectPropertyValue(callArguments[0], propertyName, bindings);
        if (
          optionValue
          && (
            expressionContainsReviewedValue(optionValue, reviewedValues, bindings)
            || !isTransparentExpectedValue(optionValue, reviewedValues, bindings, recordVariable)
          )
        ) {
          return true;
        }
      }
    }
    if (
      token.kind !== "identifier"
      || !DATA_VALUE_SINK_ARGUMENTS.has(token.value)
      || lexical.tokens[index + 1]?.value !== "("
    ) {
      continue;
    }
    const callArguments = candidateCallArguments(lexical.tokens, index + 1);
    if (!callArguments) return true;
    const argumentIndexes = PAGE_STYLE_INPUT_ARGUMENTS.has(token.value)
      && [".", "?."].includes(lexical.tokens[index - 1]?.value)
      && isPageStyleInputReceiver(lexical.tokens[index - 2], bindings)
      ? PAGE_STYLE_INPUT_ARGUMENTS.get(token.value)
      : DATA_VALUE_SINK_ARGUMENTS.get(token.value);
    for (const argumentIndex of argumentIndexes) {
      const argument = callArguments[argumentIndex];
      if (!argument) continue;
      if (
        expressionContainsReviewedValue(argument, reviewedValues, bindings)
        || !isTransparentExpectedValue(argument, reviewedValues, bindings, recordVariable)
      ) {
        return true;
      }
    }
  }
  return false;
}

function locatorViolatesDataProvenance(target, reviewedValues, bindings, recordVariable) {
  for (let index = 0; index < target.length - 1; index += 1) {
    const token = target[index];
    if (token.kind === "identifier" && token.value === "getByRole" && target[index + 1]?.value === "(") {
      const locatorArguments = candidateCallArguments(target, index + 1);
      if (!locatorArguments) return true;
      for (const propertyName of ROLE_VALUE_OPTIONS) {
        const roleValue = objectPropertyValue(locatorArguments[1], propertyName, bindings);
        if (
          roleValue
          && (
            expressionContainsReviewedValue(roleValue, reviewedValues, bindings)
            || !isTransparentExpectedValue(roleValue, reviewedValues, bindings, recordVariable)
          )
        ) {
          return true;
        }
      }
    }
    if (
      token.kind === "identifier"
      && ["filter", "locator"].includes(token.value)
      && target[index + 1]?.value === "("
    ) {
      const locatorArguments = candidateCallArguments(target, index + 1);
      if (!locatorArguments) return true;
      const options = locatorArguments[token.value === "filter" ? 0 : 1];
      for (const propertyName of FILTER_VALUE_OPTIONS) {
        const textValue = objectPropertyValue(options, propertyName, bindings);
        if (
          textValue
          && (
            expressionContainsReviewedValue(textValue, reviewedValues, bindings)
            || !isTransparentExpectedValue(textValue, reviewedValues, bindings, recordVariable)
          )
        ) {
          return true;
        }
      }
    }
    if (
      token.kind !== "identifier"
      || !ASSERTION_LOCATOR_VALUE_SINKS.has(token.value)
      || target[index + 1]?.value !== "("
    ) {
      continue;
    }
    const argument = firstCallArgument(target, index + 1);
    if (
      !argument
      || expressionContainsReviewedValue(argument, reviewedValues, bindings)
      || !isTransparentExpectedValue(argument, reviewedValues, bindings, recordVariable)
    ) {
      return true;
    }
  }
  return false;
}

function objectPropertyValue(expression, propertyName, bindings, seen = new Set()) {
  if (!expression) return null;
  const normalized = stripOuterParentheses(expression);
  if (normalized.length === 1 && normalized[0].kind === "identifier") {
    const name = normalized[0].value;
    if (seen.has(name)) return null;
    const initializers = bindings.get(name) || [];
    if (initializers.length !== 1) return null;
    return objectPropertyValue(initializers[0], propertyName, bindings, new Set(seen).add(name));
  }
  if (normalized[0]?.value !== "{" || matchingTokenIndex(normalized, 0) !== normalized.length - 1) {
    return null;
  }
  for (const property of splitTopLevel(normalized.slice(1, -1), ",")) {
    const name = property[0];
    if (!name || !["identifier", "string"].includes(name.kind) || name.value !== propertyName) continue;
    if (property.length === 1 && name.kind === "identifier") return [name];
    if (property[1]?.value === ":" && property.length > 2) return property.slice(2);
  }
  return null;
}

function collectDatasetPrimitiveValues(value, values) {
  if (Array.isArray(value)) {
    for (const item of value) collectDatasetPrimitiveValues(item, values);
    return;
  }
  if (isPlainObject(value)) {
    for (const item of Object.values(value)) collectDatasetPrimitiveValues(item, values);
    return;
  }
  if (typeof value === "string") {
    if (!/^\$\{env:[A-Z][A-Z0-9_]{0,127}\}$/.test(value)) values.add(value);
    return;
  }
  if (typeof value === "number" && Number.isFinite(value)) values.add(value);
  if (typeof value === "boolean") values.add(value);
}

const DATA_VALUE_SINK_ARGUMENTS = new Map([
  ["dispatchEvent", [1]],
  ["drop", [0]],
  ["fill", [0]],
  ["pressSequentially", [0]],
  ["selectOption", [0]],
  ["setChecked", [0]],
  ["setInputFiles", [0]],
  ["toBe", [0]],
  ["toBeCloseTo", [0]],
  ["toBeGreaterThan", [0]],
  ["toBeGreaterThanOrEqual", [0]],
  ["toBeLessThan", [0]],
  ["toBeLessThanOrEqual", [0]],
  ["toContain", [0]],
  ["toContainClass", [0]],
  ["toContainEqual", [0]],
  ["toContainText", [0]],
  ["toEqual", [0]],
  ["toHaveAccessibleDescription", [0]],
  ["toHaveAccessibleErrorMessage", [0]],
  ["toHaveAccessibleName", [0]],
  ["toHaveAttribute", [1]],
  ["toHaveClass", [0]],
  ["toHaveCount", [0]],
  ["toHaveCSS", [1]],
  ["toHaveId", [0]],
  ["toHaveJSProperty", [1]],
  ["toHaveLength", [0]],
  ["toHaveText", [0]],
  ["toHaveTitle", [0]],
  ["toHaveURL", [0]],
  ["toHaveValue", [0]],
  ["toHaveValues", [0]],
  ["toHaveProperty", [1]],
  ["toMatch", [0]],
  ["toMatchAriaSnapshot", [0]],
  ["toMatchObject", [0]],
  ["toStrictEqual", [0]],
  ["toThrow", [0]],
  ["toThrowError", [0]],
  ["type", [0]],
]);

const ASSERTION_LOCATOR_VALUE_SINKS = new Set([
  "getByAltText",
  "getByLabel",
  "getByPlaceholder",
  "getByText",
  "getByTitle",
]);

const ROLE_VALUE_OPTIONS = Object.freeze([
  "checked",
  "disabled",
  "expanded",
  "level",
  "name",
  "pressed",
  "selected",
]);

const FILTER_VALUE_OPTIONS = Object.freeze(["hasNotText", "hasText", "visible"]);

const MATCHER_OPTION_VALUE_PROPERTIES = new Map([
  ["toBeAttached", ["attached"]],
  ["toBeChecked", ["checked", "indeterminate"]],
  ["toBeInViewport", ["ratio"]],
  ["toBeVisible", ["visible"]],
]);

const PAGE_STYLE_INPUT_ARGUMENTS = new Map([
  ["dispatchEvent", [2]],
  ["fill", [1]],
  ["selectOption", [1]],
  ["setChecked", [1]],
  ["setInputFiles", [1]],
  ["type", [1]],
]);
const PAGE_STYLE_INPUT_RECEIVERS = new Set(["frame", "page"]);
const PAGE_OR_FRAME_RETURNING_METHODS = new Set([
  "childFrames",
  "contentFrame",
  "frame",
  "frames",
  "mainFrame",
  "newPage",
  "opener",
  "ownerFrame",
  "page",
  "pages",
  "parentFrame",
]);
const PAGE_OR_FRAME_EVENTS = new Set(["frameattached", "framedetached", "framenavigated", "page", "popup"]);

const STATIC_VALUE_UNKNOWN = Symbol("static-value-unknown");

function primitiveValueKey(value) {
  return `${typeof value}:${JSON.stringify(value)}`;
}

function collectCandidateBindings(tokens) {
  const values = new Map();
  for (let index = 0; index < tokens.length - 2; index += 1) {
    const declaration = ["const", "let", "var"].includes(tokens[index].value);
    if (declaration && tokens[index + 1]?.value === "[") {
      const patternEnd = matchingTokenIndex(tokens, index + 1);
      if (patternEnd < 0 || tokens[patternEnd + 1]?.value !== "=") continue;
      const initializers = promiseAllElementInitializers(
        tokensUntilStatementBoundary(tokens, patternEnd + 2),
      );
      if (!initializers) continue;
      const bindings = splitTopLevel(tokens.slice(index + 2, patternEnd), ",");
      for (let bindingIndex = 0; bindingIndex < bindings.length; bindingIndex += 1) {
        const binding = bindings[bindingIndex];
        const initializer = initializers[bindingIndex];
        if (binding?.length !== 1 || binding[0].kind !== "identifier" || !initializer) continue;
        addCandidateBinding(values, binding[0].value, initializer);
      }
      continue;
    }
    const nameIndex = declaration ? index + 1 : index;
    if (
      tokens[nameIndex]?.kind !== "identifier"
      || tokens[nameIndex + 1]?.value !== "="
      || (!declaration && [".", "?."].includes(tokens[nameIndex - 1]?.value))
      || (!declaration && ["const", "let", "var"].includes(tokens[nameIndex - 1]?.value))
    ) {
      continue;
    }
    const expression = tokensUntilStatementBoundary(tokens, nameIndex + 2);
    if (expression.length === 0) continue;
    addCandidateBinding(values, tokens[nameIndex].value, expression);
  }
  return values;
}

function addCandidateBinding(bindings, name, initializer) {
  const current = bindings.get(name) || [];
  current.push(initializer);
  bindings.set(name, current);
}

function promiseAllElementInitializers(expression) {
  let normalized = stripOuterParentheses(expression);
  while (normalized[0]?.kind === "identifier" && normalized[0].value === "await") {
    normalized = stripOuterParentheses(normalized.slice(1));
  }
  if (
    normalized[0]?.kind !== "identifier"
    || normalized[0].value !== "Promise"
    || normalized[1]?.value !== "."
    || normalized[2]?.kind !== "identifier"
    || normalized[2].value !== "all"
    || normalized[3]?.value !== "("
  ) {
    return null;
  }
  const argumentsList = candidateCallArguments(normalized, 3);
  if (!argumentsList || argumentsList.length !== 1) return null;
  const array = stripOuterParentheses(argumentsList[0]);
  if (array[0]?.value !== "[" || matchingTokenIndex(array, 0) !== array.length - 1) return null;
  return splitTopLevel(array.slice(1, -1), ",");
}

function isPageStyleInputReceiver(receiver, bindings, seen = new Set(), depth = 0) {
  if (depth > 64 || receiver?.kind !== "identifier") return false;
  if (PAGE_STYLE_INPUT_RECEIVERS.has(receiver.value)) return true;
  if (seen.has(receiver.value)) return false;
  const initializers = bindings.get(receiver.value) || [];
  if (initializers.length !== 1) return false;
  return expressionReturnsPageOrFrame(
    initializers[0],
    bindings,
    new Set(seen).add(receiver.value),
    depth + 1,
  );
}

function expressionReturnsPageOrFrame(expression, bindings, seen, depth) {
  if (depth > 64) return false;
  let normalized = stripOuterParentheses(expression);
  while (normalized[0]?.kind === "identifier" && normalized[0].value === "await") {
    normalized = stripOuterParentheses(normalized.slice(1));
  }
  if (normalized.length === 1 && normalized[0].kind === "identifier") {
    return isPageStyleInputReceiver(normalized[0], bindings, seen, depth + 1);
  }
  let returnedCall = null;
  for (let index = 2; index < normalized.length - 1; index += 1) {
    if (
      normalized[index].kind !== "identifier"
      || ![".", "?."].includes(normalized[index - 1]?.value)
      || normalized[index + 1]?.value !== "("
    ) {
      continue;
    }
    const closeIndex = matchingTokenIndex(normalized, index + 1);
    if (closeIndex < 0) return false;
    returnedCall = { method: normalized[index].value, openIndex: index + 1 };
  }
  if (!returnedCall) return false;
  if (PAGE_OR_FRAME_RETURNING_METHODS.has(returnedCall.method)) return true;
  if (returnedCall.method !== "waitForEvent") return false;
  const eventArgument = firstCallArgument(normalized, returnedCall.openIndex);
  const eventName = eventArgument
    ? evaluateStaticPrimitive(eventArgument, bindings, seen, depth + 1)
    : STATIC_VALUE_UNKNOWN;
  return typeof eventName === "string" && PAGE_OR_FRAME_EVENTS.has(eventName);
}

function expressionContainsReviewedValue(expression, reviewedValues, bindings, seen = new Set(), depth = 0) {
  if (depth > 64) return true;
  const normalized = stripOuterParentheses(expression);
  const identity = normalized.map((token) => `${token.kind}:${String(token.value)}`).join("\u0000");
  if (seen.has(identity)) return false;
  const nextSeen = new Set(seen).add(identity);
  const evaluated = evaluateStaticPrimitive(normalized, bindings, nextSeen, depth + 1);
  if (evaluated !== STATIC_VALUE_UNKNOWN && reviewedValues.has(primitiveValueKey(evaluated))) return true;
  for (const token of normalized) {
    if (
      ["string", "number", "boolean", "null"].includes(token.kind)
      && reviewedValues.has(primitiveValueKey(token.value))
    ) {
      return true;
    }
    if (token.kind === "regex" && regexContainsReviewedString(token.value, reviewedValues)) return true;
  }
  for (const token of normalized) {
    if (token.kind !== "identifier") continue;
    for (const initializer of bindings.get(token.value) || []) {
      if (expressionContainsReviewedValue(initializer, reviewedValues, bindings, nextSeen, depth + 1)) {
        return true;
      }
    }
  }
  const plusParts = splitTopLevel(normalized, "+");
  if (plusParts.length > 1) {
    let accumulated = STATIC_VALUE_UNKNOWN;
    for (const part of plusParts) {
      const value = evaluateStaticPrimitive(part, bindings, nextSeen, depth + 1);
      if (value === STATIC_VALUE_UNKNOWN) {
        accumulated = STATIC_VALUE_UNKNOWN;
        continue;
      }
      accumulated = accumulated === STATIC_VALUE_UNKNOWN
        ? value
        : addStaticPrimitives(accumulated, value);
      if (reviewedValues.has(primitiveValueKey(accumulated))) return true;
    }
  }
  for (const group of nestedTokenGroups(normalized)) {
    if (expressionContainsReviewedValue(group, reviewedValues, bindings, nextSeen, depth + 1)) {
      return true;
    }
  }
  return false;
}

function isTransparentExpectedValue(
  expression,
  reviewedValues,
  bindings,
  recordVariable,
  seen = new Set(),
  depth = 0,
) {
  if (depth > 64) return false;
  const normalized = stripOuterParentheses(expression);
  if (isRecordDataReference(normalized, recordVariable)) return true;
  if (normalized.length === 1 && normalized[0].kind === "regex") return true;
  if (normalized.length === 1 && normalized[0].kind === "identifier") {
    const name = normalized[0].value;
    if (seen.has(name)) return false;
    const initializers = bindings.get(name) || [];
    return initializers.length === 1 && isTransparentExpectedValue(
      initializers[0],
      reviewedValues,
      bindings,
      recordVariable,
      new Set(seen).add(name),
      depth + 1,
    );
  }
  const value = evaluateStaticPrimitive(normalized, bindings, seen, depth + 1);
  if (value !== STATIC_VALUE_UNKNOWN) return !reviewedValues.has(primitiveValueKey(value));
  if (normalized[0]?.value === "[" && matchingTokenIndex(normalized, 0) === normalized.length - 1) {
    const items = splitTopLevel(normalized.slice(1, -1), ",").filter((item) => item.length > 0);
    return items.every((item) => isTransparentExpectedValue(
      item,
      reviewedValues,
      bindings,
      recordVariable,
      seen,
      depth + 1,
    ));
  }
  if (normalized[0]?.value === "{" && matchingTokenIndex(normalized, 0) === normalized.length - 1) {
    const properties = splitTopLevel(normalized.slice(1, -1), ",").filter((item) => item.length > 0);
    return properties.every((property) => {
      if (property[0]?.value === "...") {
        return isTransparentExpectedValue(
          property.slice(1), reviewedValues, bindings, recordVariable, seen, depth + 1,
        );
      }
      const colonIndex = topLevelTokenIndex(property, ":");
      const propertyValue = colonIndex >= 0 ? property.slice(colonIndex + 1) : property;
      return isTransparentExpectedValue(
        propertyValue, reviewedValues, bindings, recordVariable, seen, depth + 1,
      );
    });
  }
  const plusParts = splitTopLevel(normalized, "+");
  return plusParts.length > 1 && plusParts.every((part) => isTransparentExpectedValue(
    part,
    reviewedValues,
    bindings,
    recordVariable,
    seen,
    depth + 1,
  ));
}

function isRecordDataReference(tokens, recordVariable) {
  if (
    tokens.length < 3
    || tokens[0]?.kind !== "identifier"
    || tokens[0].value !== recordVariable
    || tokens[1]?.value !== "."
    || tokens[2]?.value !== "data"
  ) {
    return false;
  }
  let index = 3;
  while (index < tokens.length) {
    if (tokens[index].value === "." && tokens[index + 1]?.kind === "identifier") {
      index += 2;
      continue;
    }
    if (
      tokens[index].value === "["
      && ["identifier", "string", "number"].includes(tokens[index + 1]?.kind)
      && tokens[index + 2]?.value === "]"
    ) {
      index += 3;
      continue;
    }
    if (tokens[index].value === "!") {
      index += 1;
      continue;
    }
    return false;
  }
  return true;
}

function evaluateStaticPrimitive(expression, bindings, seen = new Set(), depth = 0) {
  if (depth > 64) return STATIC_VALUE_UNKNOWN;
  const tokens = stripOuterParentheses(expression);
  if (tokens.length === 1) {
    const token = tokens[0];
    if (["string", "number", "boolean", "null"].includes(token.kind)) return token.value;
    if (token.kind === "identifier") {
      if (seen.has(token.value)) return STATIC_VALUE_UNKNOWN;
      const initializers = bindings.get(token.value) || [];
      if (initializers.length !== 1) return STATIC_VALUE_UNKNOWN;
      return evaluateStaticPrimitive(
        initializers[0],
        bindings,
        new Set(seen).add(token.value),
        depth + 1,
      );
    }
    return STATIC_VALUE_UNKNOWN;
  }
  if (["+", "-", "!"].includes(tokens[0]?.value)) {
    const operand = evaluateStaticPrimitive(tokens.slice(1), bindings, seen, depth + 1);
    if (operand === STATIC_VALUE_UNKNOWN) return STATIC_VALUE_UNKNOWN;
    if (tokens[0].value === "+") return Number(operand);
    if (tokens[0].value === "-") return -Number(operand);
    return !operand;
  }
  const parts = splitTopLevel(tokens, "+");
  if (parts.length > 1) {
    let value = evaluateStaticPrimitive(parts[0], bindings, seen, depth + 1);
    if (value === STATIC_VALUE_UNKNOWN) return STATIC_VALUE_UNKNOWN;
    for (const part of parts.slice(1)) {
      const right = evaluateStaticPrimitive(part, bindings, seen, depth + 1);
      if (right === STATIC_VALUE_UNKNOWN) return STATIC_VALUE_UNKNOWN;
      value = addStaticPrimitives(value, right);
    }
    return value;
  }
  return STATIC_VALUE_UNKNOWN;
}

function addStaticPrimitives(left, right) {
  return typeof left === "string" || typeof right === "string"
    ? String(left) + String(right)
    : Number(left) + Number(right);
}

function firstCallArgument(tokens, openIndex) {
  return candidateCallArguments(tokens, openIndex)?.[0] || null;
}

function candidateCallArguments(tokens, openIndex) {
  const argumentsList = [];
  let argument = [];
  const stack = [];
  for (let index = openIndex + 1; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (stack.length === 0 && token.value === ",") {
      argumentsList.push(argument);
      argument = [];
      continue;
    }
    if (stack.length === 0 && token.value === ")") {
      if (argument.length > 0) argumentsList.push(argument);
      return argumentsList;
    }
    updateTokenStack(stack, token.value);
    argument.push(token);
  }
  return null;
}

function tokensUntilStatementBoundary(tokens, start) {
  const expression = [];
  const stack = [];
  for (let index = start; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (stack.length === 0 && [",", ";"].includes(token.value)) break;
    updateTokenStack(stack, token.value);
    expression.push(token);
  }
  return expression;
}

function splitTopLevel(tokens, operator) {
  const parts = [];
  let current = [];
  const stack = [];
  for (const token of tokens) {
    if (stack.length === 0 && token.value === operator) {
      parts.push(current);
      current = [];
      continue;
    }
    updateTokenStack(stack, token.value);
    current.push(token);
  }
  parts.push(current);
  return parts;
}

function topLevelTokenIndex(tokens, value) {
  const stack = [];
  for (let index = 0; index < tokens.length; index += 1) {
    if (stack.length === 0 && tokens[index].value === value) return index;
    updateTokenStack(stack, tokens[index].value);
  }
  return -1;
}

function nestedTokenGroups(tokens) {
  const groups = [];
  const stack = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const value = tokens[index].value;
    if (["(", "[", "{"].includes(value)) {
      stack.push({ value, index });
      continue;
    }
    if (![ ")", "]", "}"].includes(value) || stack.length === 0) continue;
    const opening = stack.pop();
    if (stack.length === 0 && index > opening.index + 1) {
      groups.push(tokens.slice(opening.index + 1, index));
    }
  }
  return groups;
}

function stripOuterParentheses(expression) {
  let tokens = expression;
  while (tokens[0]?.value === "(" && matchingTokenIndex(tokens, 0) === tokens.length - 1) {
    tokens = tokens.slice(1, -1);
  }
  return tokens;
}

function matchingTokenIndex(tokens, openIndex) {
  const stack = [];
  for (let index = openIndex; index < tokens.length; index += 1) {
    updateTokenStack(stack, tokens[index].value);
    if (stack.length === 0) return index;
  }
  return -1;
}

function updateTokenStack(stack, value) {
  const closing = { ")": "(", "]": "[", "}": "{" };
  if (["(", "[", "{"].includes(value)) stack.push(value);
  else if (closing[value] && stack.at(-1) === closing[value]) stack.pop();
}

function tokenizeCandidateSource(source) {
  const tokens = [];
  let index = 0;
  while (index < source.length) {
    const character = source[index];
    if (/\s/.test(character)) {
      index += 1;
      continue;
    }
    if (character === "/" && source[index + 1] === "/") {
      index = source.indexOf("\n", index + 2);
      if (index < 0) break;
      continue;
    }
    if (character === "/" && source[index + 1] === "*") {
      const close = source.indexOf("*/", index + 2);
      if (close < 0) return { ok: false, tokens: [] };
      index = close + 2;
      continue;
    }
    if (character === '"' || character === "'") {
      const literal = readQuotedCandidateLiteral(source, index, character);
      if (!literal.ok) return { ok: false, tokens: [] };
      tokens.push({ kind: "string", value: literal.value });
      index = literal.end;
      continue;
    }
    if (character === "`") {
      const literal = readCandidateTemplate(source, index);
      if (!literal.ok) return { ok: false, tokens: [] };
      tokens.push(literal.dynamic
        ? { kind: "dynamic-template", value: literal.value }
        : { kind: "string", value: literal.value });
      index = literal.end;
      continue;
    }
    if (character === "/" && canStartCandidateRegex(tokens)) {
      const literal = readCandidateRegex(source, index);
      if (!literal.ok) return { ok: false, tokens: [] };
      tokens.push({ kind: "regex", value: literal.pattern, flags: literal.flags });
      index = literal.end;
      continue;
    }
    const identifier = source.slice(index).match(/^[A-Za-z_$][\w$]*/);
    if (identifier) {
      const value = identifier[0];
      tokens.push(value === "true" || value === "false"
        ? { kind: "boolean", value: value === "true" }
        : value === "null"
          ? { kind: "null", value: null }
          : { kind: "identifier", value });
      index += value.length;
      continue;
    }
    const numeric = source.slice(index).match(/^(?:0[xX][\da-fA-F](?:_?[\da-fA-F])*|0[bB][01](?:_?[01])*|0[oO][0-7](?:_?[0-7])*|(?:\d(?:_?\d)*)?(?:\.(?:\d(?:_?\d)*)?)?(?:[eE][+-]?\d(?:_?\d)*)?)/)?.[0];
    if (numeric && /\d/.test(numeric)) {
      const value = Number(numeric.replaceAll("_", ""));
      if (!Number.isFinite(value)) return { ok: false, tokens: [] };
      tokens.push({ kind: "number", value });
      index += numeric.length;
      continue;
    }
    const operator = ["===", "!==", "...", "=>", "==", "!=", "<=", ">=", "&&", "||", "??", "?.", "++", "--", "+=", "-=", "*=", "/="].find(
      (candidate) => source.startsWith(candidate, index),
    );
    if (operator) {
      tokens.push({ kind: "punct", value: operator });
      index += operator.length;
      continue;
    }
    tokens.push({ kind: "punct", value: character });
    index += 1;
  }
  return { ok: true, tokens };
}

function canStartCandidateRegex(tokens) {
  const previous = tokens.at(-1);
  if (!previous) return true;
  if (
    previous.kind === "punct"
    && ["(", "[", "{", ",", ":", ";", "=", "=>", "!", "&&", "||", "??", "?"].includes(previous.value)
  ) {
    return true;
  }
  return previous.kind === "identifier"
    && ["await", "case", "delete", "in", "new", "of", "return", "throw", "typeof", "void", "yield"].includes(previous.value);
}

function readCandidateRegex(source, start) {
  let pattern = "";
  let escaped = false;
  let characterClass = false;
  for (let index = start + 1; index < source.length; index += 1) {
    const character = source[index];
    if (character === "\r" || character === "\n") return { ok: false };
    if (escaped) {
      pattern += `\\${character}`;
      escaped = false;
      continue;
    }
    if (character === "\\") {
      escaped = true;
      continue;
    }
    if (character === "[") characterClass = true;
    if (character === "]") characterClass = false;
    if (character === "/" && !characterClass) {
      const flags = source.slice(index + 1).match(/^[dgimsuvy]*/)?.[0] || "";
      return { ok: true, pattern, flags, end: index + 1 + flags.length };
    }
    pattern += character;
  }
  return { ok: false };
}

function regexContainsReviewedString(pattern, reviewedValues) {
  for (const key of reviewedValues) {
    if (!key.startsWith("string:")) continue;
    const value = JSON.parse(key.slice("string:".length));
    if (pattern === escapeRegExp(value) || regexPlainText(pattern) === value) return true;
  }
  return false;
}

function regexPlainText(pattern) {
  let value = "";
  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index];
    if (character !== "\\") {
      if (/[.^$*+?()[\]{}|]/.test(character)) return null;
      value += character;
      continue;
    }
    const escaped = pattern[index + 1];
    if (escaped === undefined || /[AbBdDsSwWZzpkP]/.test(escaped)) return null;
    if (escaped === "x" && /^[\da-fA-F]{2}$/.test(pattern.slice(index + 2, index + 4))) {
      value += String.fromCodePoint(Number.parseInt(pattern.slice(index + 2, index + 4), 16));
      index += 3;
      continue;
    }
    if (escaped === "u" && /^[\da-fA-F]{4}$/.test(pattern.slice(index + 2, index + 6))) {
      value += String.fromCodePoint(Number.parseInt(pattern.slice(index + 2, index + 6), 16));
      index += 5;
      continue;
    }
    value += escaped;
    index += 1;
  }
  return value;
}

function readQuotedCandidateLiteral(source, start, quote) {
  let value = "";
  for (let index = start + 1; index < source.length; index += 1) {
    const character = source[index];
    if (character === quote) return { ok: true, value, end: index + 1 };
    if (character !== "\\") {
      if (character === "\r" || character === "\n") return { ok: false };
      value += character;
      continue;
    }
    const escaped = decodeCandidateEscape(source, index);
    if (!escaped.ok) return { ok: false };
    value += escaped.value;
    index = escaped.end - 1;
  }
  return { ok: false };
}

function decodeCandidateEscape(source, slashIndex) {
  const character = source[slashIndex + 1];
  const simple = { b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "0": "\0" };
  if (Object.hasOwn(simple, character)) return { ok: true, value: simple[character], end: slashIndex + 2 };
  if (character === "\r" || character === "\n") {
    const end = character === "\r" && source[slashIndex + 2] === "\n" ? slashIndex + 3 : slashIndex + 2;
    return { ok: true, value: "", end };
  }
  if (character === "x") {
    const digits = source.slice(slashIndex + 2, slashIndex + 4);
    if (!/^[\da-fA-F]{2}$/.test(digits)) return { ok: false };
    return { ok: true, value: String.fromCodePoint(Number.parseInt(digits, 16)), end: slashIndex + 4 };
  }
  if (character === "u") {
    if (source[slashIndex + 2] === "{") {
      const close = source.indexOf("}", slashIndex + 3);
      const digits = source.slice(slashIndex + 3, close);
      const point = Number.parseInt(digits, 16);
      if (close < 0 || !/^[\da-fA-F]{1,6}$/.test(digits) || point > 0x10ffff) return { ok: false };
      return { ok: true, value: String.fromCodePoint(point), end: close + 1 };
    }
    const digits = source.slice(slashIndex + 2, slashIndex + 6);
    if (!/^[\da-fA-F]{4}$/.test(digits)) return { ok: false };
    return { ok: true, value: String.fromCodePoint(Number.parseInt(digits, 16)), end: slashIndex + 6 };
  }
  if (character === undefined) return { ok: false };
  return { ok: true, value: character, end: slashIndex + 2 };
}

function readCandidateTemplate(source, start) {
  let value = "";
  let dynamic = false;
  for (let index = start + 1; index < source.length; index += 1) {
    const character = source[index];
    if (character === "`") return { ok: true, value, dynamic, end: index + 1 };
    if (character === "\\") {
      const escaped = decodeCandidateEscape(source, index);
      if (!escaped.ok) return { ok: false };
      value += escaped.value;
      index = escaped.end - 1;
      continue;
    }
    if (character === "$" && source[index + 1] === "{") dynamic = true;
    value += character;
  }
  return { ok: false };
}

function outputFile(value, kind) {
  if (!isPlainObject(value)) {
    throw generationError(409, "GENERATION_OUTPUT_INVALID", `The generated ${kind} is invalid.`);
  }
  const filePath = String(value.path || "").replaceAll("\\", "/");
  const content = String(value.content || "");
  if (!isSafeRelativePath(filePath) || !content || Buffer.byteLength(content, "utf8") > 1_048_576) {
    throw generationError(409, "GENERATION_OUTPUT_INVALID", `The generated ${kind} path or content is invalid.`);
  }
  return { path: filePath, content };
}

function isSafeRelativePath(filePath) {
  return typeof filePath === "string"
    && Boolean(filePath)
    && filePath.length <= 240
    && filePath === filePath.replaceAll("\\", "/")
    && !filePath.startsWith("/")
    && !/^[a-zA-Z]:\//.test(filePath)
    && filePath.split("/").every(isSafePathSegment);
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

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasExactKeys(value, expectedKeys) {
  return isPlainObject(value)
    && Object.keys(value).sort().join(",") === [...expectedKeys].sort().join(",");
}

function toCode(value) {
  return String(value).replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase();
}

function generationError(status, code, message, details) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  if (details !== undefined) error.details = details;
  return error;
}
