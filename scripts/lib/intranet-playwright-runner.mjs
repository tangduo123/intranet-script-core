import { createHash, randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runManagedProcess } from "./intranet-managed-process.mjs";

const RUNNER_SCHEMA_VERSION = "intranet-playwright-runner-identity.v1";
const RUNNER_NAME = "intranet-managed-playwright";
const RUNNER_VERSION = "1";
const RUN_RESULT_SCHEMA_VERSION = "intranet-playwright-runner-result.v2";
const ARTIFACT_INDEX_SCHEMA_VERSION = "intranet-playwright-artifact-index.v2";
const STAGE_INPUT_MANIFEST_SCHEMA_VERSION = "intranet-playwright-stage-input-manifest.v1";
const STAGE_OUTPUT_FILES = Object.freeze(["playwright-results.json"]);
const STAGE_VOLATILE_ROOTS = Object.freeze(["playwright-report", "test-results"]);
const ARTIFACT_RETENTION_POLICY_ID = "NFR-014";
const ARTIFACT_RETENTION_POLICY_VERSION = 1;
const STRUCTURED_RESULT_RETENTION_CLASS = "structured-run-result";
const RAW_EVIDENCE_RETENTION_CLASS = "raw-run-evidence";
const STRUCTURED_RESULT_RETENTION_DAYS = 180;
const RAW_EVIDENCE_RETENTION_DAYS = 30;
const ARTIFACT_RETENTION_CLASS_BY_KIND = Object.freeze({
  "playwright-json": STRUCTURED_RESULT_RETENTION_CLASS,
  "html-report": STRUCTURED_RESULT_RETENTION_CLASS,
  "html-resource": STRUCTURED_RESULT_RETENTION_CLASS,
  "html-report-data": RAW_EVIDENCE_RETENTION_CLASS,
  "test-attachment": RAW_EVIDENCE_RETENTION_CLASS,
  "process-log": RAW_EVIDENCE_RETENTION_CLASS,
});
const HTML_REPORT_ARTIFACT_KINDS = new Set(["html-report", "html-report-data", "html-resource"]);
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_STDOUT_BYTES = 8 * 1024 * 1024;
const DEFAULT_MAX_STDERR_BYTES = 2 * 1024 * 1024;
const MAX_DATASET_BYTES = 16 * 1024 * 1024;
const WINDOWS_JOB_RUNNER_MANIFEST_NAME = "intranet-windows-job-runner.manifest.json";
const WINDOWS_JOB_RUNNER_CARRIER_NAME = "intranet-windows-job-runner.exe.hex";
const WINDOWS_JOB_RUNNER_EXECUTABLE_NAME = "intranet-windows-job-runner.exe";
const WINDOWS_JOB_RUNNER_MANIFEST_SHA256 = "3052e61e5f9c02def5d1f76319b4cae33124f0dd1c4e0f34ce6a8b5957e16895";
const WINDOWS_JOB_RUNNER_CARRIER_SHA256 = "8c530d4c321d14306c25e2906bea7eae119253c909bc286f5e619e535187458b";
const WINDOWS_JOB_RUNNER_EXECUTABLE_SHA256 = "06a6352541469845a024e4d338f3a8b24ac5e14d16864466dbe2230fbde5c335";
const WINDOWS_JOB_RUNNER_OWNER_SCHEMA_VERSION = "intranet-playwright-job-runner-owner.v1";
const WINDOWS_JOB_RUNNER_OWNER_FILE = ".owner.json";
const WINDOWS_JOB_RUNNER_ROOT_NAME = "playwright-job-runners";
const WINDOWS_JOB_RUNNER_SUPERVISOR_NAME = "supervisor";
const WINDOWS_JOB_RUNNER_DIRECTORY_PATTERN = /^runner-[a-f0-9]{48}$/;
const WINDOWS_JOB_RUNNER_REAP_LIMIT = 32;
const WINDOWS_JOB_RUNNER_ORPHAN_TTL_MS = 15 * 60 * 1000;
const sha256Pattern = /^[a-f0-9]{64}$/;
const safeSegmentPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
const runnerModulePath = fileURLToPath(import.meta.url);
const managedProcessModulePath = fileURLToPath(new URL("./intranet-managed-process.mjs", import.meta.url));

const FIXED_DATA_LOADER = `import fs from "node:fs";
import path from "node:path";

export function loadTestRecords(name) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(name)) throw new Error("Invalid frozen data set reference");
  const expected = process.env.INTRANET_RUN_DATASET_ID;
  if (!expected || name !== expected) throw new Error("Frozen data set reference mismatch");
  const parsed = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "test-data", name + ".json"), "utf8"));
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.records)) throw new Error("Invalid frozen data set");
  return parsed.records.map((record) => ({ name: record.name, data: interpolate(record.data, name) }));
}

export function loadTestData(name) {
  return loadTestRecords(name)[0]?.data ?? {};
}

function interpolate(value, name) {
  if (typeof value === "string") return value.replace(/\\$\\{env:([A-Z][A-Z0-9_]{0,127})\\}/g, (_match, key) => {
    const resolved = process.env[key];
    if (resolved === undefined) throw new Error('Missing required env var "' + key + '" referenced in frozen test-data "' + name + '"');
    return resolved;
  });
  if (Array.isArray(value)) return value.map((entry) => interpolate(entry, name));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, interpolate(entry, name)]));
  return value;
}
`;

const FIXED_PLAYWRIGHT_CONFIG = `const baseURL = process.env.INTRANET_RUN_BASE_URL;
if (!baseURL) throw new Error("Reviewed target resolution is required");
const browserProxy = process.env.AIAUTOTEST_BROWSER_PROXY;

export default {
  testDir: "./tests/generated",
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  workers: 1,
  outputDir: "./test-results",
  reporter: [["json"], ["html", { outputFolder: "./playwright-report", open: "never" }]],
  use: {
    baseURL,
    ...(browserProxy ? { proxy: { server: browserProxy } } : {}),
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
};
`;

export class IntranetPlaywrightRunnerError extends Error {
  constructor(code, message, details = {}) {
    const options = details.cause === undefined ? undefined : { cause: details.cause };
    super(message, options);
    this.name = "IntranetPlaywrightRunnerError";
    this.code = code;
    for (const [key, value] of Object.entries(details)) {
      if (key !== "cause" && value !== undefined) this[key] = value;
    }
  }
}

export function createIntranetPlaywrightRunner({
  productRoot,
  instanceRoot,
  resolveTarget,
  env = process.env,
  now = () => new Date().toISOString(),
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxStdoutBytes = DEFAULT_MAX_STDOUT_BYTES,
  maxStderrBytes = DEFAULT_MAX_STDERR_BYTES,
} = {}) {
  const productPath = requireAbsolutePath(productRoot, "productRoot");
  const instancePath = requireAbsolutePath(instanceRoot, "instanceRoot");
  if (resolveTarget !== undefined && typeof resolveTarget !== "function") {
    throw new TypeError("resolveTarget must be a function");
  }
  if (!env || typeof env !== "object" || Array.isArray(env)) throw new TypeError("env must be an object");
  if (typeof now !== "function") throw new TypeError("now must be a function");
  requirePositiveInteger(timeoutMs, "timeoutMs");
  requirePositiveInteger(maxStdoutBytes, "maxStdoutBytes");
  requirePositiveInteger(maxStderrBytes, "maxStderrBytes");
  const hostEnvironment = Object.freeze(Object.fromEntries(
    Object.entries(env).filter(([, value]) => typeof value === "string"),
  ));
  let identityPromise;

  const identity = async () => {
    if (!identityPromise) {
      identityPromise = buildIdentity(productPath);
      return identityPromise;
    }
    const [frozenIdentity, observedIdentity] = await Promise.all([
      identityPromise,
      buildIdentity(productPath),
    ]);
    if (canonicalJson(observedIdentity) !== canonicalJson(frozenIdentity)) {
      throw runnerError(
        "INTRANET_PLAYWRIGHT_IDENTITY_DRIFT",
        "The exact Node or Playwright runner identity changed after it was frozen.",
      );
    }
    return frozenIdentity;
  };

  return Object.freeze({
    identity,
    async execute(input = {}) {
      if (!isPlainObject(input)) throw new TypeError("execute input must be an object");
      for (const key of Object.keys(input)) {
        if (!["runIntent", "selections", "signal"].includes(key)) {
          throw runnerError(
            "INTRANET_PLAYWRIGHT_FILE_OVERRIDE_FORBIDDEN",
            "Execution files and runtime options are owned by the fixed runner.",
            { key },
          );
        }
      }
      const { signal } = input;
      let runIntent;
      let selections;
      try {
        runIntent = structuredClone(input.runIntent);
        selections = structuredClone(input.selections);
      } catch (cause) {
        throw runnerError("INTRANET_PLAYWRIGHT_RUN_INPUT_INVALID", "Run inputs must be cloneable frozen data.", { cause });
      }
      validateAbortSignal(signal);
      if (signal?.aborted) {
        throw runnerError(
          "INTRANET_PLAYWRIGHT_PROCESS_ABORTED",
          "The managed Playwright Run was cancelled before execution.",
          { processCode: "PROCESS_ABORTED" },
        );
      }
      const runtimeIdentity = await identity();
      await assertRunnerRoots(productPath, instancePath);
      validateExecutionInput({ runIntent, selections, runtimeIdentity, signal });
      if (typeof resolveTarget !== "function") {
        throw runnerError(
          "INTRANET_PLAYWRIGHT_TARGET_RESOLVER_REQUIRED",
          "A reviewed target resolver is required before execution.",
        );
      }

      const targetLease = await acquireReviewedTargetLease(resolveTarget, {
        projectId: runIntent.projectId,
        runId: runIntent.id,
        signal,
      });
      const targetResolver = targetLease?.resolve || resolveTarget;
      let jobRunner = null;
      try {
      jobRunner = await materializeOwnedWindowsJobRunner({
        instanceRoot: instancePath,
        productRoot: productPath,
        runtimeIdentity,
      });

      const runRoot = await createRunRoot(instancePath, runIntent.projectId, runIntent.id);
      const allExecutions = [];
      const allArtifacts = [];
      const invocations = [];
      let earliestStart = null;
      let latestCompletion = null;

      for (const selection of selections) {
        const selectionNumber = selection.order + 1;
        const selectionName = `selection-${String(selectionNumber).padStart(3, "0")}`;
        const selectionRoot = path.join(runRoot, "stage", selectionName);
        await createPrivateDirectory(selectionRoot, instancePath);
        const targetResolutionInput = Object.freeze({
          projectId: runIntent.projectId,
          runId: runIntent.id,
          capabilityBindingDigest: selection.capabilityBindingDigest,
          profileSnapshot: deepFreeze(structuredClone(selection.profileSnapshot)),
          targetRef: deepFreeze(structuredClone(selection.profileSnapshot.targetRef)),
          signal,
        });
        const target = await resolveReviewedTarget(targetResolver, targetResolutionInput, selection.order);
        const materialized = await materializeSelection(selectionRoot, selection);
        const jsonReportPath = path.join(selectionRoot, "playwright-results.json");
        const htmlReportPath = path.join(selectionRoot, "playwright-report");
        const commandEnv = buildExecutionEnvironment({
          hostEnv: hostEnvironment,
          productRoot: productPath,
          target,
          selection,
          jsonReportPath,
          htmlReportPath,
        });
        const cliPath = path.join(productPath, "node_modules", "@playwright", "test", "cli.js");
        const args = [
          cliPath,
          "test",
          materialized.specPath,
          "--config=playwright.config.mjs",
          "--workers=1",
          "--reporter=json,html",
          "--output=test-results",
        ];
        let processResult;
        try {
          processResult = await runManagedProcess({
            command: process.execPath,
            args,
            cwd: selectionRoot,
            windowsJobRunnerDirectory: jobRunner.supervisorDirectory,
            env: commandEnv,
            timeoutMs,
            signal,
            maxStdoutBytes,
            maxStderrBytes,
          });
        } catch (error) {
          if (error?.code === "PROCESS_EXIT_NONZERO") {
            processResult = processSnapshot(error);
          } else {
            throw mapManagedProcessError(error, selection.order);
          }
        }

        const currentTarget = await resolveReviewedTarget(targetResolver, targetResolutionInput, selection.order);
        assertReviewedTargetStable(target, currentTarget, selection.order);
        await verifyStageInputManifest(selectionRoot, materialized.stageInputManifest, selection.order);

        let reportBytes;
        try {
          reportBytes = await readRequiredRegularFile(
            jsonReportPath,
            selectionRoot,
            "INTRANET_PLAYWRIGHT_REPORT_MISSING",
          );
        } catch (error) {
          if (error?.code !== "INTRANET_PLAYWRIGHT_REPORT_MISSING") throw error;
          throw runnerError(
            "INTRANET_PLAYWRIGHT_REPORT_MISSING",
            "Playwright exited without a complete JSON report.",
            {
              cause: error,
              selectionOrder: selection.order,
              exitCode: processResult.exitCode,
              exitSignal: processResult.exitSignal,
              stdoutBytes: processResult.stdoutBytes,
              stderrBytes: processResult.stderrBytes,
              stdoutDigest: sha256(Buffer.from(processResult.stdout || "", "utf8")),
              stderrDigest: sha256(Buffer.from(processResult.stderr || "", "utf8")),
            },
          );
        }
        assertNoSensitiveBytes(reportBytes, target.sensitiveValues);
        const report = parsePlaywrightReport(reportBytes, selection.order);
        validateReportRuntime({
          report,
          selectionRoot,
          selectionOrder: selection.order,
          playwrightVersion: runtimeIdentity.playwright.version,
        });
        const parsed = parseExecutions({
          report,
          selection,
          runId: runIntent.id,
        });
        const artifactCreatedAt = normalizeArtifactTimestamp(now());
        const artifactContext = {
          runRoot,
          runId: runIntent.id,
          selectionOrder: selection.order,
          producerVersion: runtimeIdentity.playwright.version,
          sensitiveValues: target.sensitiveValues,
          artifactCreatedAt,
        };
        const attachmentArtifacts = await sealExecutionAttachments({
          ...artifactContext,
          selectionRoot,
          selectionName,
          executions: parsed.executions,
        });
        allExecutions.push(...parsed.executions);
        earliestStart = earlierIso(earliestStart, parsed.startedAt);
        latestCompletion = laterIso(latestCompletion, parsed.completedAt);

        const jsonArtifact = await sealBytesArtifact({
          ...artifactContext,
          bytes: reportBytes,
          destination: `artifacts/${selectionName}/playwright-results.json`,
          kind: "playwright-json",
          contentType: "application/json",
          producer: "playwright",
        });
        allArtifacts.push(jsonArtifact);
        allArtifacts.push(...attachmentArtifacts);
        allArtifacts.push(...await sealHtmlReport({
          ...artifactContext,
          sourceRoot: htmlReportPath,
          destinationRoot: `artifacts/${selectionName}/html`,
        }));
        allArtifacts.push(...await sealProcessLogs({
          ...artifactContext,
          selectionName,
          processResult,
          producerVersion: runtimeIdentity.runner.version,
        }));

        invocations.push({
          selectionOrder: selection.order,
          command: "node",
          argv: [
            "<playwright-cli>",
            "test",
            selection.specSnapshot.path,
            "--config=playwright.config.mjs",
            "--workers=1",
            "--reporter=json,html",
            "--output=test-results",
          ],
          shell: false,
          workers: 1,
          exitCode: processResult.exitCode,
          exitSignal: processResult.exitSignal,
          stdoutBytes: processResult.stdoutBytes,
          stderrBytes: processResult.stderrBytes,
        });
      }

      const summary = summarizeExecutions(allExecutions);
      const status = aggregateRunStatus(summary);
      const completedAt = latestCompletion || now();
      const startedAt = earliestStart || completedAt;
      const artifactIndexPayload = {
        schemaVersion: ARTIFACT_INDEX_SCHEMA_VERSION,
        projectId: runIntent.projectId,
        runId: runIntent.id,
        artifacts: allArtifacts,
      };
      const artifactIndex = {
        ...artifactIndexPayload,
        digest: canonicalDigest(artifactIndexPayload),
      };
      await writeExclusiveFile(
        path.join(runRoot, "artifact-index.json"),
        Buffer.from(`${JSON.stringify(artifactIndex, null, 2)}\n`, "utf8"),
      );

      return {
        schemaVersion: RUN_RESULT_SCHEMA_VERSION,
        status,
        executions: allExecutions,
        summary,
        artifacts: allArtifacts,
        startedAt,
        completedAt,
        process: {
          runnerIdentityDigest: runtimeIdentity.digest,
          runtimeIdentityDigest: canonicalDigest(runtimeIdentity),
          invocations,
        },
      };
      } finally {
        let cleanupFailure = null;
        if (jobRunner) {
          try {
            await removeOwnedWindowsJobRunner(jobRunner);
          } catch (error) {
            cleanupFailure = error;
          }
        }
        try {
          await releaseReviewedTargetLease(targetLease);
        } catch (error) {
          cleanupFailure ||= error;
        }
        if (cleanupFailure) throw cleanupFailure;
      }
    },
    async readArtifact(input = {}) {
      if (!isPlainObject(input)) throw new TypeError("readArtifact input must be an object");
      if (Object.keys(input).some((key) => !["projectId", "runId", "artifact"].includes(key))) {
        throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_INVALID", "Artifact reads accept only a sealed reference.");
      }
      const projectId = input.projectId;
      const runId = input.runId;
      let artifact;
      try {
        artifact = structuredClone(input.artifact);
      } catch {
        throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_INVALID", "A sealed artifact reference is required.");
      }
      await assertRunnerRoots(productPath, instancePath);
      requireSafeSegment(projectId, "projectId");
      requireSafeSegment(runId, "runId");
      if (!isPlainObject(artifact) || typeof artifact.id !== "string") {
        throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_INVALID", "A sealed artifact reference is required.");
      }
      const runRoot = path.join(
        instancePath,
        ".intranet-runtime",
        "playwright-runs",
        projectId,
        runId,
      );
      const artifactRoots = await verifyArtifactReadRoots({
        instanceRoot: instancePath,
        projectId,
        runId,
      });
      const indexPath = path.join(runRoot, "artifact-index.json");
      let indexBytes;
      try {
        indexBytes = await readRequiredRegularFile(
          indexPath,
          runRoot,
          "INTRANET_PLAYWRIGHT_ARTIFACT_NOT_FOUND",
          [instancePath, artifactRoots.managedRuntimeRoot],
        );
      } catch (error) {
        if (error?.code === "INTRANET_PLAYWRIGHT_ARTIFACT_NOT_FOUND") throw error;
        throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_NOT_FOUND", "The sealed artifact was not found.");
      }
      let index;
      try {
        index = JSON.parse(indexBytes.toString("utf8"));
      } catch {
        throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_INDEX_INVALID", "The artifact index is invalid.");
      }
      validateArtifactIndex(index, projectId, runId);
      const stored = index.artifacts.find(({ id }) => id === artifact.id);
      if (!stored || canonicalJson(stored) !== canonicalJson(artifact)) {
        throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_NOT_FOUND", "The sealed artifact was not found.");
      }
      const relativePath = requireSafeRelativePath(stored.relativePath, "artifact.relativePath");
      const artifactRoot = artifactRoots.artifactRoot;
      const artifactPath = path.join(runRoot, ...relativePath.split("/"));
      const bytes = await readRequiredRegularFile(
        artifactPath,
        artifactRoot,
        "INTRANET_PLAYWRIGHT_ARTIFACT_NOT_FOUND",
        [instancePath, artifactRoots.managedRuntimeRoot, runRoot],
      );
      if (bytes.length !== stored.bytes || sha256(bytes) !== stored.digest) {
        throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_TAMPERED", "The sealed artifact digest no longer matches.");
      }
      return {
        contentType: stored.contentType,
        bytes,
        digest: stored.digest,
      };
    },
  });
}

async function buildIdentity(productRoot) {
  const cliPath = path.join(productRoot, "node_modules", "@playwright", "test", "cli.js");
  const packagePath = path.join(productRoot, "node_modules", "@playwright", "test", "package.json");
  let runnerBytes;
  let managedProcessBytes;
  let nodeBytes;
  let cliBytes;
  let packageBytes;
  let installationSha256;
  let windowsJobRunner;
  try {
    [
      runnerBytes,
      managedProcessBytes,
      nodeBytes,
      cliBytes,
      packageBytes,
      installationSha256,
      windowsJobRunner,
    ] = await Promise.all([
      fs.readFile(runnerModulePath),
      fs.readFile(managedProcessModulePath),
      fs.readFile(process.execPath),
      fs.readFile(cliPath),
      fs.readFile(packagePath),
      hashPlaywrightInstallation(productRoot),
      readWindowsJobRunnerSources(productRoot),
    ]);
  } catch (cause) {
    if (cause instanceof IntranetPlaywrightRunnerError) throw cause;
    throw new IntranetPlaywrightRunnerError(
      "INTRANET_PLAYWRIGHT_IDENTITY_UNAVAILABLE",
      "The exact Node and Playwright runner identity could not be read.",
      { cause },
    );
  }
  let packageDefinition;
  try {
    packageDefinition = JSON.parse(packageBytes.toString("utf8"));
  } catch (cause) {
    throw new IntranetPlaywrightRunnerError(
      "INTRANET_PLAYWRIGHT_IDENTITY_INVALID",
      "The installed Playwright package identity is invalid.",
      { cause },
    );
  }
  if (typeof packageDefinition?.version !== "string" || packageDefinition.version.length === 0) {
    throw new IntranetPlaywrightRunnerError(
      "INTRANET_PLAYWRIGHT_IDENTITY_INVALID",
      "The installed Playwright package version is missing.",
    );
  }

  const payload = {
    schemaVersion: RUNNER_SCHEMA_VERSION,
    runner: {
      name: RUNNER_NAME,
      version: RUNNER_VERSION,
      sha256: sha256(runnerBytes),
      managedProcessSha256: sha256(managedProcessBytes),
    },
    node: {
      version: process.version,
      platform: process.platform,
      arch: process.arch,
      sha256: sha256(nodeBytes),
    },
    playwright: {
      name: "@playwright/test",
      version: packageDefinition.version,
      cliSha256: sha256(cliBytes),
      packageSha256: sha256(packageBytes),
      installationSha256,
    },
    windowsJobRunner: {
      carrierSha256: windowsJobRunner.carrierSha256,
      executableSha256: windowsJobRunner.executableSha256,
      manifestSha256: windowsJobRunner.manifestSha256,
    },
  };
  return deepFreeze({ ...payload, digest: canonicalDigest(payload) });
}

async function hashPlaywrightInstallation(productRoot) {
  const roots = [
    ["@playwright/test", path.join(productRoot, "node_modules", "@playwright", "test")],
    ["playwright", path.join(productRoot, "node_modules", "playwright")],
    ["playwright-core", path.join(productRoot, "node_modules", "playwright-core")],
  ];
  const packages = [];
  for (const [name, root] of roots) {
    const files = [];
    await collectInstallationFiles(root, root, files);
    packages.push({
      name,
      files: files.sort((left, right) => compareText(left.path, right.path)),
    });
  }
  return canonicalDigest(packages);
}

async function collectInstallationFiles(root, current, output) {
  const entries = await fs.readdir(current, { withFileTypes: true });
  for (const entry of entries.sort((left, right) => compareText(left.name, right.name))) {
    const absolute = path.join(current, entry.name);
    if (entry.isSymbolicLink()) {
      throw runnerError(
        "INTRANET_PLAYWRIGHT_IDENTITY_INVALID",
        "The Playwright installation contains an unsupported symbolic link.",
      );
    }
    if (entry.isDirectory()) {
      await collectInstallationFiles(root, absolute, output);
      continue;
    }
    if (!entry.isFile()) {
      throw runnerError(
        "INTRANET_PLAYWRIGHT_IDENTITY_INVALID",
        "The Playwright installation contains an unsupported file type.",
      );
    }
    const bytes = await fs.readFile(absolute);
    output.push({
      path: path.relative(root, absolute).split(path.sep).join("/"),
      bytes: bytes.length,
      sha256: sha256(bytes),
    });
  }
}

function validateExecutionInput({ runIntent, selections, runtimeIdentity, signal }) {
  if (!isPlainObject(runIntent)) {
    throw runnerError("INTRANET_PLAYWRIGHT_RUN_INTENT_INVALID", "A frozen RunIntent is required.");
  }
  requireSafeSegment(runIntent.id, "runIntent.id");
  requireSafeSegment(runIntent.projectId, "runIntent.projectId");
  const { digest: claimedDigest, ...payload } = runIntent;
  if (!sha256Pattern.test(String(claimedDigest || "")) || canonicalDigest(payload) !== claimedDigest) {
    throw runnerError("INTRANET_PLAYWRIGHT_RUN_INTENT_TAMPERED", "The frozen RunIntent digest is invalid.");
  }
  if (
    canonicalJson(runIntent.runtimeIdentity) !== canonicalJson(runtimeIdentity)
    || runIntent.runtimeIdentityDigest !== canonicalDigest(runtimeIdentity)
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_IDENTITY_DRIFT", "The frozen runner identity no longer matches this installation.");
  }
  if (
    !isPlainObject(runIntent.eligibility)
    || runIntent.eligibility.eligible !== true
    || !Array.isArray(runIntent.eligibility.blockers)
    || runIntent.eligibility.blockers.length !== 0
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_RUN_NOT_ELIGIBLE", "Only an eligible frozen RunIntent can be executed.");
  }
  if (
    runIntent.policyVersion !== "intranet-run-eligibility.v1"
    || runIntent.previewDigest !== canonicalDigest({
      projectId: runIntent.projectId,
      policyVersion: runIntent.policyVersion,
      selections: runIntent.selections,
      blockers: runIntent.eligibility.blockers,
    })
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_PREVIEW_DRIFT", "The frozen Run preview digest is invalid.");
  }
  if (!Array.isArray(selections) || selections.length === 0 || selections.length > 100) {
    throw runnerError("INTRANET_PLAYWRIGHT_SELECTIONS_INVALID", "One to one hundred frozen selections are required.");
  }
  if (canonicalJson(runIntent.selections) !== canonicalJson(selections)) {
    throw runnerError("INTRANET_PLAYWRIGHT_SELECTION_DRIFT", "The supplied selections do not match the frozen RunIntent.");
  }
  validateAbortSignal(signal);
  for (const [index, selection] of selections.entries()) {
    validateSelection(selection, index, runIntent.projectId);
  }
}

function validateAbortSignal(signal) {
  if (
    signal !== undefined
    && (typeof signal?.addEventListener !== "function" || typeof signal?.removeEventListener !== "function")
  ) {
    throw new TypeError("signal must be an AbortSignal");
  }
}

function validateSelection(selection, expectedOrder, projectId) {
  if (!isPlainObject(selection) || selection.order !== expectedOrder) {
    throw runnerError("INTRANET_PLAYWRIGHT_SELECTION_ORDER_INVALID", "Selection order must be contiguous and explicit.");
  }
  for (const forbidden of ["executionFiles", "loaderSnapshot", "configSnapshot", "datasetSnapshot"]) {
    if (Object.hasOwn(selection, forbidden)) {
      throw runnerError(
        "INTRANET_PLAYWRIGHT_FILE_OVERRIDE_FORBIDDEN",
        "Loader, data set, and Playwright configuration are owned by the fixed runner.",
      );
    }
  }
  if (!hasExactKeys(selection, [
    "capabilityBindingDigest",
    "datasetRef",
    "order",
    "profileRef",
    "profileSnapshot",
    "recordRefs",
    "recordSnapshots",
    "scriptVersionRef",
    "specSnapshot",
    "taskRef",
  ])) {
    throw runnerError("INTRANET_PLAYWRIGHT_SELECTION_SHAPE_INVALID", "A frozen selection has unsupported fields.");
  }
  if (!sha256Pattern.test(String(selection.capabilityBindingDigest || ""))) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_CAPABILITY_BINDING_INVALID",
      "The frozen ScriptVersion capability binding digest is invalid.",
    );
  }
  validateVersionRef(selection.taskRef, "taskRef");
  validateVersionRef(selection.scriptVersionRef, "scriptVersionRef");
  validateVersionRef(selection.profileRef, "profileRef");
  const profile = selection.profileSnapshot;
  if (
    !hasExactKeys(profile, ["digest", "id", "projectId", "reviewStatus", "secretRefs", "targetRef", "version"])
    || profile.projectId !== projectId
    || profile.reviewStatus !== "approved"
    || profile.id !== selection.profileRef.id
    || profile.version !== selection.profileRef.version
    || profile.digest !== selection.profileRef.digest
    || !hasExactKeys(profile.targetRef, ["id", "kind"])
    || !safeSegmentPattern.test(String(profile.targetRef.id || ""))
    || !safeSegmentPattern.test(String(profile.targetRef.kind || ""))
    || !Array.isArray(profile.secretRefs)
    || profile.secretRefs.some((key) => !/^[A-Z][A-Z0-9_]{0,127}$/.test(String(key || "")))
    || new Set(profile.secretRefs).size !== profile.secretRefs.length
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_PROFILE_INVALID", "The reviewed ExecutionProfile snapshot is invalid.");
  }
  inspectJsonValue(
    profile.targetRef,
    0,
    "INTRANET_PLAYWRIGHT_PROFILE_INVALID",
    "The reviewed target reference must use the JSON data model.",
  );
  const datasetRef = selection.datasetRef;
  if (
    !hasExactKeys(datasetRef, ["datasetId", "digest", "version"])
    || !safeSegmentPattern.test(String(datasetRef.datasetId || ""))
    || !Number.isSafeInteger(datasetRef.version)
    || datasetRef.version < 1
    || !sha256Pattern.test(String(datasetRef.digest || ""))
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_DATASET_REF_INVALID", "The frozen DatasetVersion reference is invalid.");
  }
  if (
    !Array.isArray(selection.recordRefs)
    || !Array.isArray(selection.recordSnapshots)
    || selection.recordRefs.length === 0
    || selection.recordRefs.length !== selection.recordSnapshots.length
    || selection.recordRefs.length > 200
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_RECORDS_INVALID", "Frozen record references and snapshots must be non-empty and aligned.");
  }
  let previousOrdinal = -1;
  for (const [recordOrder, snapshot] of selection.recordSnapshots.entries()) {
    const ref = selection.recordRefs[recordOrder];
    if (
      !isPlainObject(snapshot)
      || !hasExactKeys(snapshot, ["digest", "name", "ordinal", "record"])
      || !hasExactKeys(ref, ["digest", "name", "ordinal"])
      || typeof snapshot.name !== "string"
      || snapshot.name.length === 0
      || snapshot.name.length > 120
      || !Number.isSafeInteger(snapshot.ordinal)
      || snapshot.ordinal <= previousOrdinal
      || snapshot.name !== ref.name
      || snapshot.ordinal !== ref.ordinal
      || snapshot.digest !== ref.digest
      || !sha256Pattern.test(String(snapshot.digest || ""))
      || !isPlainObject(snapshot.record)
      || snapshot.record.name !== snapshot.name
      || snapshot.record.enabled !== true
      || canonicalDigest(snapshot.record) !== snapshot.digest
    ) {
      throw runnerError("INTRANET_PLAYWRIGHT_RECORD_SNAPSHOT_INVALID", "A frozen record snapshot is invalid or has drifted.");
    }
    inspectJsonValue(snapshot.record);
    previousOrdinal = snapshot.ordinal;
  }
  const spec = selection.specSnapshot;
  if (
    !hasExactKeys(spec, ["content", "digest", "path"])
    || typeof spec.content !== "string"
    || Buffer.byteLength(spec.content, "utf8") > 2 * 1024 * 1024
    || !sha256Pattern.test(String(spec.digest || ""))
    || canonicalDigest(spec.content) !== spec.digest
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_SPEC_SNAPSHOT_INVALID", "The approved spec snapshot is invalid or has drifted.");
  }
  const specPath = requireSafeRelativePath(spec.path, "specSnapshot.path");
  const specPathSegments = specPath.split("/");
  if (
    specPathSegments.length !== 3
    || specPathSegments[0] !== "tests"
    || specPathSegments[1] !== "generated"
    || !specPathSegments[2].endsWith(".spec.ts")
  ) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_SPEC_PATH_INVALID",
      "The approved spec must use its tests/generated/*.spec.ts path.",
    );
  }
}

function validateVersionRef(value, name) {
  if (
    !hasExactKeys(value, ["digest", "id", "version"])
    || !safeSegmentPattern.test(String(value.id || ""))
    || !Number.isSafeInteger(value.version)
    || value.version < 1
    || !sha256Pattern.test(String(value.digest || ""))
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_VERSION_REF_INVALID", `The frozen ${name} is invalid.`);
  }
}

async function readWindowsJobRunnerSources(productRoot) {
  const assetRoot = path.join(productRoot, "config", "intranet-opencode", "bin");
  const manifestPath = path.join(assetRoot, WINDOWS_JOB_RUNNER_MANIFEST_NAME);
  const carrierPath = path.join(assetRoot, WINDOWS_JOB_RUNNER_CARRIER_NAME);
  let manifestBytes;
  let carrierBytes;
  try {
    [manifestBytes, carrierBytes] = await Promise.all([
      readStableProductFile(manifestPath, productRoot, 64 * 1024),
      readStableProductFile(carrierPath, productRoot, 128 * 1024),
    ]);
  } catch (cause) {
    if (cause instanceof IntranetPlaywrightRunnerError) throw cause;
    throw runnerError(
      "INTRANET_PLAYWRIGHT_JOB_RUNNER_INVALID",
      "The shipped Windows Job Runner carrier could not be read safely.",
      { cause },
    );
  }
  const manifestSha256 = sha256(manifestBytes);
  const carrierSha256 = sha256(carrierBytes);
  let manifest;
  let carrierText;
  try {
    const manifestSource = new TextDecoder("utf-8", { fatal: true }).decode(manifestBytes);
    carrierText = new TextDecoder("utf-8", { fatal: true }).decode(carrierBytes);
    if (!Buffer.from(manifestSource, "utf8").equals(manifestBytes)) throw new Error("manifest encoding");
    if (!Buffer.from(carrierText, "utf8").equals(carrierBytes)) throw new Error("carrier encoding");
    manifest = JSON.parse(manifestSource);
  } catch (cause) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_JOB_RUNNER_INVALID",
      "The shipped Windows Job Runner carrier is invalid.",
      { cause },
    );
  }
  if (
    manifestSha256 !== WINDOWS_JOB_RUNNER_MANIFEST_SHA256
    || carrierSha256 !== WINDOWS_JOB_RUNNER_CARRIER_SHA256
    || !hasExactKeys(manifest, [
      "schemaVersion", "protocolVersion", "minimumWindows", "source", "carrier", "executable", "compiler", "normalizer",
    ])
    || manifest.schemaVersion !== "intranet-windows-job-runner-manifest.v2"
    || manifest.protocolVersion !== "intranet-windows-job-runner.v1"
    || !hasExactKeys(manifest.carrier, ["path", "bytes", "sha256", "encoding"])
    || manifest.carrier.path !== WINDOWS_JOB_RUNNER_CARRIER_NAME
    || manifest.carrier.bytes !== carrierBytes.length
    || manifest.carrier.sha256 !== carrierSha256
    || manifest.carrier.encoding !== "lowercase-hex-lf-utf8.v1"
    || !hasExactKeys(manifest.executable, ["path", "bytes", "sha256", "peMachine", "architecture", "runtime"])
    || manifest.executable.path !== WINDOWS_JOB_RUNNER_EXECUTABLE_NAME
    || manifest.executable.bytes !== 18_944
    || manifest.executable.sha256 !== WINDOWS_JOB_RUNNER_EXECUTABLE_SHA256
    || manifest.executable.peMachine !== "0x8664"
    || manifest.executable.architecture !== "x64"
    || manifest.executable.runtime !== "netfx4"
    || !/^(?:[a-f0-9]{2})+\n$/u.test(carrierText)
  ) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_JOB_RUNNER_INVALID",
      "The shipped Windows Job Runner carrier identity is invalid.",
    );
  }
  return Object.freeze({
    carrierBytes,
    carrierSha256,
    executableSha256: manifest.executable.sha256,
    manifest,
    manifestBytes,
    manifestSha256,
  });
}

async function readStableProductFile(file, productRoot, maxBytes) {
  assertPathInside(productRoot, file);
  const before = await fs.lstat(file, { bigint: true });
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1n || before.size <= 0n || before.size > BigInt(maxBytes)) {
    throw new Error("unsafe product file");
  }
  const realFile = await fs.realpath(file);
  if (!pathsEqual(realFile, file)) throw new Error("redirected product file");
  const firstBytes = await fs.readFile(realFile);
  const middle = await fs.lstat(file, { bigint: true });
  const bytes = await fs.readFile(realFile);
  const after = await fs.lstat(file, { bigint: true });
  if (
    !sameNativeFileIdentity(before, middle)
    || !sameNativeFileIdentity(middle, after)
    || !firstBytes.equals(bytes)
    || bytes.length !== Number(after.size)
  ) {
    throw new Error("unstable product file");
  }
  return bytes;
}

function sameNativeFileIdentity(left, right) {
  return left.isFile()
    && right.isFile()
    && !left.isSymbolicLink()
    && !right.isSymbolicLink()
    && left.nlink === 1n
    && right.nlink === 1n
    && left.dev === right.dev
    && left.ino === right.ino
    && left.mode === right.mode
    && left.size === right.size
    && left.mtimeNs === right.mtimeNs
    && left.ctimeNs === right.ctimeNs;
}

function decodeWindowsJobRunnerCarrier(assets) {
  const carrierText = new TextDecoder("utf-8", { fatal: true }).decode(assets.carrierBytes);
  if (!/^(?:[a-f0-9]{2})+\n$/u.test(carrierText)) throw new Error("invalid carrier text");
  const executableBytes = Buffer.from(carrierText.slice(0, -1), "hex");
  if (
    executableBytes.length !== assets.manifest.executable.bytes
    || sha256(executableBytes) !== assets.executableSha256
    || !isDeterministicAmd64Pe32PlusExecutable(executableBytes)
  ) throw new Error("invalid decoded executable");
  return executableBytes;
}

function isDeterministicAmd64Pe32PlusExecutable(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 0x100 || bytes[0] !== 0x4d || bytes[1] !== 0x5a) return false;
  const peOffset = bytes.readUInt32LE(0x3c);
  if (peOffset < 0x40 || peOffset + 26 > bytes.length) return false;
  if (bytes.readUInt32LE(peOffset) !== 0x00004550) return false;
  if (bytes.readUInt16LE(peOffset + 4) !== 0x8664 || bytes.readUInt32LE(peOffset + 8) !== 0) return false;
  const characteristics = bytes.readUInt16LE(peOffset + 22);
  return bytes.readUInt16LE(peOffset + 24) === 0x20b
    && (characteristics & 0x0002) !== 0
    && (characteristics & 0x2000) === 0;
}

async function materializeOwnedWindowsJobRunner({ instanceRoot, productRoot, runtimeIdentity }) {
  const assets = await readWindowsJobRunnerSources(productRoot);
  if (canonicalJson(runtimeIdentity.windowsJobRunner) !== canonicalJson({
    carrierSha256: assets.carrierSha256,
    executableSha256: assets.executableSha256,
    manifestSha256: assets.manifestSha256,
  })) {
    throw runnerError("INTRANET_PLAYWRIGHT_IDENTITY_DRIFT", "The Windows Job Runner carrier changed after identity freeze.");
  }
  const managedRuntimeRoot = path.join(instanceRoot, ".intranet-runtime");
  await ensureRealDirectory(managedRuntimeRoot, instanceRoot);
  const jobRunnerRoot = path.join(managedRuntimeRoot, WINDOWS_JOB_RUNNER_ROOT_NAME);
  await ensureRealDirectory(jobRunnerRoot, instanceRoot);
  await reapOwnedWindowsJobRunners(jobRunnerRoot);

  const directoryName = `runner-${randomBytes(24).toString("hex")}`;
  const directory = path.join(jobRunnerRoot, directoryName);
  const supervisorDirectory = path.join(directory, WINDOWS_JOB_RUNNER_SUPERVISOR_NAME);
  const owner = Object.freeze({
    createdAt: new Date().toISOString(),
    directoryName,
    executableSha256: assets.executableSha256,
    manifestSha256: assets.manifestSha256,
    ownerToken: randomBytes(32).toString("hex"),
    pid: process.pid,
    schemaVersion: WINDOWS_JOB_RUNNER_OWNER_SCHEMA_VERSION,
  });
  let created = false;
  try {
    await fs.mkdir(directory, { mode: 0o700 });
    created = true;
    await assertExistingDirectoryWithin(directory, jobRunnerRoot);
    const ownerBytes = Buffer.from(`${canonicalJson(owner)}\n`, "utf8");
    await writeExclusiveFile(path.join(directory, WINDOWS_JOB_RUNNER_OWNER_FILE), ownerBytes);
    const confirmedOwner = await readOwnedWindowsJobRunnerOwner(directory);
    if (canonicalJson(confirmedOwner) !== canonicalJson(owner)) throw new Error("owner marker changed");

    await fs.mkdir(supervisorDirectory, { mode: 0o700 });
    await assertExistingDirectoryWithin(supervisorDirectory, directory);
    const executableBytes = decodeWindowsJobRunnerCarrier(assets);
    await writeExclusiveFile(path.join(supervisorDirectory, WINDOWS_JOB_RUNNER_MANIFEST_NAME), assets.manifestBytes);
    await writeExclusiveFile(path.join(supervisorDirectory, WINDOWS_JOB_RUNNER_EXECUTABLE_NAME), executableBytes);
    const binding = Object.freeze({ directory, jobRunnerRoot, owner, supervisorDirectory });
    if (!(await inspectExactOwnedWindowsJobRunner(binding))) throw new Error("materialized closure changed");
    return binding;
  } catch (cause) {
    if (created) {
      try {
        await removeOwnedWindowsJobRunner({ directory, jobRunnerRoot, owner, supervisorDirectory }, { allowIncomplete: true });
      } catch (cleanupCause) {
        throw runnerError(
          "INTRANET_PLAYWRIGHT_JOB_RUNNER_CLEANUP_FAILED",
          "The private Windows Job Runner directory could not be cleaned safely.",
          { cause: cleanupCause },
        );
      }
    }
    if (cause instanceof IntranetPlaywrightRunnerError) throw cause;
    throw runnerError(
      "INTRANET_PLAYWRIGHT_JOB_RUNNER_INVALID",
      "The private Windows Job Runner directory could not be materialized.",
      { cause },
    );
  }
}

async function reapOwnedWindowsJobRunners(jobRunnerRoot) {
  let entries;
  try {
    entries = await fs.readdir(jobRunnerRoot, { withFileTypes: true });
  } catch (cause) {
    throw runnerError("INTRANET_PLAYWRIGHT_JOB_RUNNER_CLEANUP_FAILED", "Windows Job Runner cleanup could not enumerate its root.", { cause });
  }
  const cutoff = Date.now() - WINDOWS_JOB_RUNNER_ORPHAN_TTL_MS;
  let inspected = 0;
  for (const entry of entries.sort((left, right) => compareText(left.name, right.name))) {
    if (inspected >= WINDOWS_JOB_RUNNER_REAP_LIMIT) break;
    if (!WINDOWS_JOB_RUNNER_DIRECTORY_PATTERN.test(entry.name)) continue;
    inspected += 1;
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
    const directory = path.join(jobRunnerRoot, entry.name);
    let owner;
    try {
      owner = await readOwnedWindowsJobRunnerOwner(directory);
    } catch {
      continue;
    }
    const binding = {
      directory,
      jobRunnerRoot,
      owner,
      supervisorDirectory: path.join(directory, WINDOWS_JOB_RUNNER_SUPERVISOR_NAME),
    };
    if (!(await inspectExactOwnedWindowsJobRunner(binding))) continue;
    const createdAt = Date.parse(owner.createdAt);
    if (!Number.isFinite(createdAt) || createdAt > cutoff || processIsAlive(owner.pid)) continue;
    await removeOwnedWindowsJobRunner(binding);
  }
}

async function inspectExactOwnedWindowsJobRunner({ directory, jobRunnerRoot, owner, supervisorDirectory }, { allowIncomplete = false } = {}) {
  try {
    if (!WINDOWS_JOB_RUNNER_DIRECTORY_PATTERN.test(owner.directoryName)
      || !pathsEqual(directory, path.join(jobRunnerRoot, owner.directoryName))) return false;
    await assertExistingDirectoryWithin(directory, jobRunnerRoot);
    const rootEntries = (await fs.readdir(directory, { withFileTypes: true }))
      .sort((left, right) => compareText(left.name, right.name));
    const rootNames = rootEntries.map(({ name }) => name);
    const allowedRoot = new Set([WINDOWS_JOB_RUNNER_OWNER_FILE, WINDOWS_JOB_RUNNER_SUPERVISOR_NAME]);
    if (rootNames.some((name) => !allowedRoot.has(name))) return false;
    if (!allowIncomplete && canonicalJson(rootNames) !== canonicalJson([WINDOWS_JOB_RUNNER_OWNER_FILE, WINDOWS_JOB_RUNNER_SUPERVISOR_NAME].sort(compareText))) return false;
    const observedOwner = rootNames.includes(WINDOWS_JOB_RUNNER_OWNER_FILE)
      ? await readOwnedWindowsJobRunnerOwner(directory)
      : null;
    if (observedOwner && canonicalJson(observedOwner) !== canonicalJson(owner)) return false;
    if (!rootNames.includes(WINDOWS_JOB_RUNNER_SUPERVISOR_NAME)) return allowIncomplete;
    const supervisorEntry = rootEntries.find(({ name }) => name === WINDOWS_JOB_RUNNER_SUPERVISOR_NAME);
    if (!supervisorEntry?.isDirectory() || supervisorEntry.isSymbolicLink()) return false;
    await assertExistingDirectoryWithin(supervisorDirectory, directory);
    const files = (await fs.readdir(supervisorDirectory, { withFileTypes: true }))
      .sort((left, right) => compareText(left.name, right.name));
    const allowedFiles = new Set([WINDOWS_JOB_RUNNER_MANIFEST_NAME, WINDOWS_JOB_RUNNER_EXECUTABLE_NAME]);
    if (files.some((entry) => !allowedFiles.has(entry.name) || !entry.isFile() || entry.isSymbolicLink())) return false;
    if (!allowIncomplete && canonicalJson(files.map(({ name }) => name)) !== canonicalJson([...allowedFiles].sort(compareText))) return false;
    for (const entry of files) {
      const bytes = await readStableOwnedFile(path.join(supervisorDirectory, entry.name));
      const expected = entry.name === WINDOWS_JOB_RUNNER_MANIFEST_NAME ? owner.manifestSha256 : owner.executableSha256;
      if (sha256(bytes) !== expected) return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function readOwnedWindowsJobRunnerOwner(directory) {
  const bytes = await readStableOwnedFile(path.join(directory, WINDOWS_JOB_RUNNER_OWNER_FILE), 4_096);
  let owner;
  let source;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!Buffer.from(source, "utf8").equals(bytes)) throw new Error("owner encoding");
    owner = JSON.parse(source);
  } catch (cause) {
    throw new Error("invalid owner marker", { cause });
  }
  const createdAt = Date.parse(String(owner?.createdAt || ""));
  if (
    !hasExactKeys(owner, [
      "createdAt", "directoryName", "executableSha256", "manifestSha256", "ownerToken", "pid", "schemaVersion",
    ])
    || owner.schemaVersion !== WINDOWS_JOB_RUNNER_OWNER_SCHEMA_VERSION
    || !WINDOWS_JOB_RUNNER_DIRECTORY_PATTERN.test(String(owner.directoryName || ""))
    || !sha256Pattern.test(String(owner.ownerToken || ""))
    || owner.manifestSha256 !== WINDOWS_JOB_RUNNER_MANIFEST_SHA256
    || owner.executableSha256 !== WINDOWS_JOB_RUNNER_EXECUTABLE_SHA256
    || !Number.isSafeInteger(owner.pid)
    || owner.pid <= 0
    || !Number.isFinite(createdAt)
    || new Date(createdAt).toISOString() !== owner.createdAt
    || source !== `${canonicalJson(owner)}\n`
  ) throw new Error("invalid owner marker");
  return Object.freeze(owner);
}

async function readStableOwnedFile(file, maxBytes = 128 * 1024) {
  const before = await fs.lstat(file, { bigint: true });
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1n || before.size < 0n || before.size > BigInt(maxBytes)) {
    throw new Error("unsafe owned file");
  }
  const realFile = await fs.realpath(file);
  if (!pathsEqual(realFile, file)) throw new Error("redirected owned file");
  const firstBytes = await fs.readFile(realFile);
  const middle = await fs.lstat(file, { bigint: true });
  const bytes = await fs.readFile(realFile);
  const after = await fs.lstat(file, { bigint: true });
  if (
    !sameNativeFileIdentity(before, middle)
    || !sameNativeFileIdentity(middle, after)
    || !firstBytes.equals(bytes)
    || bytes.length !== Number(after.size)
  ) throw new Error("unstable owned file");
  return bytes;
}

async function removeOwnedWindowsJobRunner(binding, { allowIncomplete = false } = {}) {
  if (!(await inspectExactOwnedWindowsJobRunner(binding, { allowIncomplete }))) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_JOB_RUNNER_CLEANUP_FAILED",
      "The private Windows Job Runner directory changed before cleanup.",
    );
  }
  const quarantine = path.join(binding.jobRunnerRoot, `.quarantine-${randomBytes(24).toString("hex")}`);
  try {
    await fs.rename(binding.directory, quarantine);
    const quarantined = {
      ...binding,
      directory: quarantine,
      supervisorDirectory: path.join(quarantine, WINDOWS_JOB_RUNNER_SUPERVISOR_NAME),
    };
    await assertExistingDirectoryWithin(quarantine, binding.jobRunnerRoot);
    const originalDirectoryName = binding.owner.directoryName;
    // The marker remains bound to the original name; validate the renamed bytes and exact closure independently.
    const ownerBytes = await readStableOwnedFile(path.join(quarantine, WINDOWS_JOB_RUNNER_OWNER_FILE), 4_096).catch(() => null);
    if (ownerBytes) {
      const expectedOwnerBytes = Buffer.from(`${canonicalJson({ ...binding.owner, directoryName: originalDirectoryName })}\n`, "utf8");
      if (!ownerBytes.equals(expectedOwnerBytes)) throw new Error("owner changed during quarantine");
    } else if (!allowIncomplete) {
      throw new Error("owner missing during quarantine");
    }
    const rootEntries = (await fs.readdir(quarantine, { withFileTypes: true })).map(({ name }) => name).sort(compareText);
    if (rootEntries.some((name) => !new Set([WINDOWS_JOB_RUNNER_OWNER_FILE, WINDOWS_JOB_RUNNER_SUPERVISOR_NAME]).has(name))) {
      throw new Error("extra quarantine entry");
    }
    if (!allowIncomplete && canonicalJson(rootEntries) !== canonicalJson([WINDOWS_JOB_RUNNER_OWNER_FILE, WINDOWS_JOB_RUNNER_SUPERVISOR_NAME].sort(compareText))) {
      throw new Error("incomplete quarantine");
    }
    if (rootEntries.includes(WINDOWS_JOB_RUNNER_SUPERVISOR_NAME)) {
      await assertExistingDirectoryWithin(quarantined.supervisorDirectory, quarantine);
      const supervisorEntries = (await fs.readdir(quarantined.supervisorDirectory, { withFileTypes: true }));
      const allowed = new Set([WINDOWS_JOB_RUNNER_MANIFEST_NAME, WINDOWS_JOB_RUNNER_EXECUTABLE_NAME]);
      if (supervisorEntries.some((entry) => !allowed.has(entry.name) || !entry.isFile() || entry.isSymbolicLink())) {
        throw new Error("unsafe quarantine supervisor");
      }
      if (!allowIncomplete && supervisorEntries.length !== 2) throw new Error("incomplete quarantine supervisor");
      for (const entry of supervisorEntries) {
        const bytes = await readStableOwnedFile(path.join(quarantined.supervisorDirectory, entry.name));
        const expected = entry.name === WINDOWS_JOB_RUNNER_MANIFEST_NAME
          ? binding.owner.manifestSha256
          : binding.owner.executableSha256;
        if (sha256(bytes) !== expected) throw new Error("quarantine file changed");
      }
    }
    await fs.access(binding.directory).then(
      () => { throw new Error("owned directory name was recreated during cleanup"); },
      (error) => { if (error?.code !== "ENOENT") throw error; },
    );
    await fs.rm(quarantine, { recursive: true, force: false });
    await fs.access(quarantine).then(
      () => { throw new Error("quarantine survived cleanup"); },
      (error) => { if (error?.code !== "ENOENT") throw error; },
    );
  } catch (cause) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_JOB_RUNNER_CLEANUP_FAILED",
      "The private Windows Job Runner directory could not be cleaned safely.",
      { cause },
    );
  }
}

function processIsAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

async function assertRunnerRoots(productRoot, instanceRoot) {
  await Promise.all([
    assertRootDirectory(productRoot, "PRODUCT"),
    assertRootDirectory(instanceRoot, "INSTANCE"),
  ]);
  if (isInsideOrSame(productRoot, instanceRoot) || isInsideOrSame(instanceRoot, productRoot)) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_ROOTS_OVERLAP",
      "Product and instance roots must not overlap.",
    );
  }
}

async function assertRootDirectory(root, kind) {
  let stats;
  try {
    stats = await fs.lstat(root);
  } catch (cause) {
    throw runnerError(`INTRANET_PLAYWRIGHT_${kind}_ROOT_INVALID`, `${kind.toLowerCase()} root is unavailable.`, { cause });
  }
  if (!stats.isDirectory() || stats.isSymbolicLink()) {
    throw runnerError(`INTRANET_PLAYWRIGHT_${kind}_ROOT_INVALID`, `${kind.toLowerCase()} root must be a real directory.`);
  }
  const canonical = await fs.realpath(root);
  if (!pathsEqual(canonical, root)) {
    throw runnerError(`INTRANET_PLAYWRIGHT_${kind}_ROOT_INVALID`, `${kind.toLowerCase()} root must not traverse a link.`);
  }
}

async function createRunRoot(instanceRoot, projectId, runId) {
  requireSafeSegment(projectId, "projectId");
  requireSafeSegment(runId, "runId");
  let current = instanceRoot;
  for (const segment of [".intranet-runtime", "playwright-runs", projectId]) {
    current = path.join(current, segment);
    await ensureRealDirectory(current, instanceRoot);
  }
  const runRoot = path.join(current, runId);
  try {
    await fs.mkdir(runRoot, { mode: 0o700 });
  } catch (cause) {
    if (cause?.code === "EEXIST") {
      throw runnerError("INTRANET_PLAYWRIGHT_RUN_STAGE_EXISTS", "The isolated Run stage already exists.");
    }
    throw cause;
  }
  await assertExistingDirectoryWithin(runRoot, instanceRoot);
  await createPrivateDirectory(path.join(runRoot, "stage"), instanceRoot);
  await createPrivateDirectory(path.join(runRoot, "artifacts"), instanceRoot);
  return runRoot;
}

async function createPrivateDirectory(directory, root) {
  assertPathInside(root, directory);
  try {
    await fs.mkdir(directory, { mode: 0o700 });
  } catch (cause) {
    if (cause?.code !== "EEXIST") throw cause;
  }
  await assertExistingDirectoryWithin(directory, root);
}

async function ensureRealDirectory(directory, root) {
  assertPathInside(root, directory);
  try {
    await fs.mkdir(directory, { mode: 0o700 });
  } catch (cause) {
    if (cause?.code !== "EEXIST") throw cause;
  }
  await assertExistingDirectoryWithin(directory, root);
}

async function assertExistingDirectoryWithin(directory, root) {
  const stats = await fs.lstat(directory);
  if (!stats.isDirectory() || stats.isSymbolicLink()) {
    throw runnerError("INTRANET_PLAYWRIGHT_PATH_UNSAFE", "A managed directory is not a real directory.");
  }
  const [realDirectory, realRoot] = await Promise.all([fs.realpath(directory), fs.realpath(root)]);
  if (!isInsideOrSame(realRoot, realDirectory)) {
    throw runnerError("INTRANET_PLAYWRIGHT_PATH_UNSAFE", "A managed directory escaped the instance root.");
  }
}

async function materializeSelection(selectionRoot, selection) {
  const specPath = requireSafeRelativePath(selection.specSnapshot.path, "specSnapshot.path");
  const datasetPath = `test-data/${selection.datasetRef.datasetId}.json`;
  const datasetPayload = {
    records: selection.recordSnapshots.map(({ record }) => structuredClone(record)),
  };
  const datasetBytes = Buffer.from(`${canonicalJson(datasetPayload)}\n`, "utf8");
  if (datasetBytes.length > MAX_DATASET_BYTES) {
    throw runnerError("INTRANET_PLAYWRIGHT_DATASET_TOO_LARGE", "The frozen data set exceeds the runner staging limit.");
  }
  const files = [
    [specPath, Buffer.from(selection.specSnapshot.content, "utf8")],
    ["src/data/testData.ts", Buffer.from(FIXED_DATA_LOADER, "utf8")],
    [datasetPath, datasetBytes],
    ["playwright.config.mjs", Buffer.from(FIXED_PLAYWRIGHT_CONFIG, "utf8")],
  ];
  for (const [relativePath, bytes] of files) {
    await writeManagedRelativeFile(selectionRoot, relativePath, bytes);
  }
  const stageInputManifest = await createStageInputManifest(selectionRoot, files, selection.order);
  return { specPath, stageInputManifest };
}

async function createStageInputManifest(selectionRoot, files, selectionOrder) {
  const manifestFiles = files
    .map(([relativePath, bytes]) => ({
      relativePath: requireSafeRelativePath(relativePath, "stage input path"),
      bytes: bytes.length,
      digest: sha256(bytes),
    }))
    .sort((left, right) => compareText(left.relativePath, right.relativePath));
  if (new Set(manifestFiles.map(({ relativePath }) => relativePath)).size !== manifestFiles.length) {
    throw stageManifestError(selectionOrder);
  }
  const directories = stageInputDirectories(manifestFiles.map(({ relativePath }) => relativePath));
  const inventory = await inventoryStage(selectionRoot, selectionRoot, selectionOrder);
  const actualFiles = inventory
    .filter(({ type }) => type === "file")
    .map(({ relativePath }) => relativePath)
    .sort(compareText);
  const actualDirectories = inventory
    .filter(({ type }) => type === "directory")
    .map(({ relativePath }) => relativePath)
    .sort(compareText);
  if (
    canonicalJson(actualFiles) !== canonicalJson(manifestFiles.map(({ relativePath }) => relativePath))
    || canonicalJson(actualDirectories) !== canonicalJson(directories)
  ) {
    throw stageManifestError(selectionOrder);
  }
  for (const entry of manifestFiles) {
    const bytes = await readStageInput(selectionRoot, entry.relativePath, selectionOrder);
    if (bytes.length !== entry.bytes || sha256(bytes) !== entry.digest) {
      throw stageInputDrift(selectionOrder);
    }
  }
  const payload = {
    schemaVersion: STAGE_INPUT_MANIFEST_SCHEMA_VERSION,
    directories,
    files: manifestFiles,
  };
  return deepFreeze({ ...payload, digest: canonicalDigest(payload) });
}

async function verifyStageInputManifest(selectionRoot, manifest, selectionOrder) {
  if (!isPlainObject(manifest)) throw stageManifestError(selectionOrder);
  const { digest: claimedDigest, ...payload } = manifest;
  if (
    manifest.schemaVersion !== STAGE_INPUT_MANIFEST_SCHEMA_VERSION
    || !Array.isArray(manifest.directories)
    || !Array.isArray(manifest.files)
    || !sha256Pattern.test(String(claimedDigest || ""))
    || canonicalDigest(payload) !== claimedDigest
  ) {
    throw stageManifestError(selectionOrder);
  }
  const inventory = await inventoryStage(selectionRoot, selectionRoot, selectionOrder);
  const actualFiles = new Set(
    inventory.filter(({ type }) => type === "file").map(({ relativePath }) => relativePath),
  );
  const actualDirectories = new Set(
    inventory.filter(({ type }) => type === "directory").map(({ relativePath }) => relativePath),
  );
  const immutableFiles = new Set(manifest.files.map(({ relativePath }) => relativePath));

  for (const entry of manifest.files) {
    if (
      !isPlainObject(entry)
      || typeof entry.relativePath !== "string"
      || !Number.isSafeInteger(entry.bytes)
      || entry.bytes < 0
      || !sha256Pattern.test(String(entry.digest || ""))
      || !actualFiles.has(entry.relativePath)
    ) {
      throw stageInputDrift(selectionOrder);
    }
    const bytes = await readStageInput(selectionRoot, entry.relativePath, selectionOrder);
    if (bytes.length !== entry.bytes || sha256(bytes) !== entry.digest) {
      throw stageInputDrift(selectionOrder);
    }
  }
  for (const relativePath of actualFiles) {
    if (
      immutableFiles.has(relativePath)
      || STAGE_OUTPUT_FILES.includes(relativePath)
      || isStageVolatilePath(relativePath)
    ) continue;
    throw stageManifestError(selectionOrder);
  }
  for (const relativePath of actualDirectories) {
    if (manifest.directories.includes(relativePath) || isStageVolatilePath(relativePath)) continue;
    throw stageManifestError(selectionOrder);
  }
  if (manifest.directories.some((relativePath) => !actualDirectories.has(relativePath))) {
    throw stageInputDrift(selectionOrder);
  }
}

function stageInputDirectories(relativePaths) {
  const directories = new Set();
  for (const relativePath of relativePaths) {
    let parent = path.posix.dirname(relativePath);
    while (parent !== ".") {
      directories.add(parent);
      parent = path.posix.dirname(parent);
    }
  }
  return [...directories].sort(compareText);
}

async function inventoryStage(root, current, selectionOrder) {
  let entries;
  try {
    entries = await fs.readdir(current, { withFileTypes: true });
  } catch (cause) {
    throw stageManifestError(selectionOrder, cause);
  }
  const inventory = [];
  for (const entry of entries.sort((left, right) => compareText(left.name, right.name))) {
    if (!entry.name || entry.name === "." || entry.name === ".." || /[\\/]/.test(entry.name)) {
      throw stageManifestError(selectionOrder);
    }
    const absolute = path.join(current, entry.name);
    let stats;
    try {
      stats = await fs.lstat(absolute);
    } catch (cause) {
      throw stageManifestError(selectionOrder, cause);
    }
    const relativePath = path.relative(root, absolute).split(path.sep).join("/");
    if (stats.isSymbolicLink()) throw stageManifestError(selectionOrder);
    if (stats.isDirectory()) {
      inventory.push({ relativePath, type: "directory" });
      inventory.push(...await inventoryStage(root, absolute, selectionOrder));
    } else if (stats.isFile()) {
      inventory.push({ relativePath, type: "file" });
    } else {
      throw stageManifestError(selectionOrder);
    }
  }
  return inventory;
}

async function readStageInput(selectionRoot, relativePath, selectionOrder) {
  let normalized;
  try {
    normalized = requireSafeRelativePath(relativePath, "stage input path");
  } catch (cause) {
    throw stageManifestError(selectionOrder, cause);
  }
  try {
    return await readRequiredRegularFile(
      path.join(selectionRoot, ...normalized.split("/")),
      selectionRoot,
      "INTRANET_PLAYWRIGHT_STAGE_INPUT_DRIFT",
    );
  } catch (cause) {
    if (cause?.code === "INTRANET_PLAYWRIGHT_STAGE_INPUT_DRIFT") {
      throw stageInputDrift(selectionOrder, cause);
    }
    throw stageManifestError(selectionOrder, cause);
  }
}

function isStageVolatilePath(relativePath) {
  return STAGE_VOLATILE_ROOTS.some((root) => (
    relativePath === root || relativePath.startsWith(`${root}/`)
  ));
}

function stageManifestError(selectionOrder, cause) {
  return runnerError(
    "INTRANET_PLAYWRIGHT_STAGE_MANIFEST_INVALID",
    "The managed Playwright stage contained an unapproved path or file type.",
    { selectionOrder, cause },
  );
}

function stageInputDrift(selectionOrder, cause) {
  return runnerError(
    "INTRANET_PLAYWRIGHT_STAGE_INPUT_DRIFT",
    "A runner-owned Playwright stage input changed during execution.",
    { selectionOrder, cause },
  );
}

async function writeManagedRelativeFile(root, relativePath, bytes) {
  const normalized = requireSafeRelativePath(relativePath, "managed file path");
  const segments = normalized.split("/");
  let directory = root;
  for (const segment of segments.slice(0, -1)) {
    directory = path.join(directory, segment);
    await ensureRealDirectory(directory, root);
  }
  const target = path.join(root, ...segments);
  await writeExclusiveFile(target, bytes);
  const stats = await fs.lstat(target);
  if (!stats.isFile() || stats.isSymbolicLink()) {
    throw runnerError("INTRANET_PLAYWRIGHT_PATH_UNSAFE", "A managed file is not a regular file.");
  }
}

async function writeExclusiveFile(target, bytes) {
  try {
    await fs.writeFile(target, bytes, { flag: "wx", mode: 0o600 });
  } catch (cause) {
    if (cause?.code === "EEXIST") {
      throw runnerError("INTRANET_PLAYWRIGHT_PATH_ALREADY_EXISTS", "A managed output path already exists.");
    }
    throw cause;
  }
}

async function acquireReviewedTargetLease(resolveTarget, input) {
  if (typeof resolveTarget.acquireLease !== "function") return null;
  let lease;
  try {
    lease = await resolveTarget.acquireLease(Object.freeze({ ...input }));
  } catch (cause) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_TARGET_LEASE_FAILED",
      "The reviewed runtime target lease could not be acquired.",
      { cause },
    );
  }
  if (
    !isPlainObject(lease)
    || typeof lease.resolve !== "function"
    || typeof lease.release !== "function"
  ) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_TARGET_LEASE_INVALID",
      "The reviewed runtime target lease is invalid.",
    );
  }
  return lease;
}

async function releaseReviewedTargetLease(lease) {
  if (!lease) return;
  try {
    await lease.release();
  } catch (cause) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_TARGET_LEASE_RELEASE_FAILED",
      "The reviewed runtime target lease could not be released safely.",
      { cause },
    );
  }
}

async function resolveReviewedTarget(resolver, input, selectionOrder) {
  let resolved;
  try {
    resolved = await resolver(input);
  } catch (cause) {
    if (cause instanceof IntranetPlaywrightRunnerError) throw cause;
    throw runnerError("INTRANET_PLAYWRIGHT_TARGET_RESOLUTION_FAILED", "The reviewed target could not be resolved.", { cause });
  }
  if (
    !isPlainObject(resolved)
    || typeof resolved.baseURL !== "string"
    || resolved.baseURL.length === 0
    || resolved.baseURL.length > 8_192
    || /[\u0000-\u001f\u007f]/.test(resolved.baseURL)
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_TARGET_RESOLUTION_INVALID", "The reviewed target resolver returned an invalid binding.");
  }
  if (
    !sha256Pattern.test(String(resolved.capabilityBindingDigest || ""))
    || resolved.capabilityBindingDigest !== input.capabilityBindingDigest
  ) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_CAPABILITY_BINDING_DRIFT",
      "The resolved target does not match the frozen ScriptVersion capability binding.",
      { selectionOrder },
    );
  }
  let parsed;
  try {
    parsed = new URL(resolved.baseURL);
  } catch {
    throw runnerError("INTRANET_PLAYWRIGHT_TARGET_RESOLUTION_INVALID", "The reviewed target URL is invalid.");
  }
  if (!new Set(["http:", "https:"]).has(parsed.protocol) || parsed.username || parsed.password || parsed.hash) {
    throw runnerError("INTRANET_PLAYWRIGHT_TARGET_RESOLUTION_INVALID", "The reviewed target URL is not an allowed HTTP(S) binding.");
  }
  if (resolved.targetRef !== undefined && canonicalJson(resolved.targetRef) !== canonicalJson(input.targetRef)) {
    throw runnerError("INTRANET_PLAYWRIGHT_TARGET_REF_DRIFT", "The resolved target does not match the reviewed target reference.");
  }
  const environment = resolved.environment ?? {};
  if (!isPlainObject(environment)) {
    throw runnerError("INTRANET_PLAYWRIGHT_TARGET_ENV_INVALID", "The reviewed runtime environment is invalid.");
  }
  const forbidden = /^(?:NODE_OPTIONS|NODE_PATH|PLAYWRIGHT_|INTRANET_|OPENAI|ANTHROPIC|OPENCODE|MCP|LD_|DYLD_)/i;
  const reservedHostKeys = new Set([
    "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "PATH", "TEMP", "TMP",
    "USERPROFILE", "HOME", "LOCALAPPDATA", "APPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)",
    "NO_COLOR", "PWDEBUG", "DEBUG",
  ]);
  for (const [key, value] of Object.entries(environment)) {
    if (
      !/^[A-Z][A-Z0-9_]{0,127}$/.test(key)
      || typeof value !== "string"
      || value.length > 65_536
      || value.includes("\0")
      || forbidden.test(key)
      || reservedHostKeys.has(key)
    ) {
      throw runnerError("INTRANET_PLAYWRIGHT_TARGET_ENV_INVALID", "The reviewed runtime environment contains an unsafe binding.");
    }
  }
  return deepFreeze({
    baseURL: parsed.toString(),
    environment: { ...environment },
    capabilityBindingDigest: resolved.capabilityBindingDigest,
    sensitiveValues: input.profileSnapshot.secretRefs
      .map((key) => environment[key])
      .filter((value) => typeof value === "string" && value.length > 0),
  });
}

function assertReviewedTargetStable(expected, observed, selectionOrder) {
  const binding = (target) => ({
    baseURL: target.baseURL,
    capabilityBindingDigest: target.capabilityBindingDigest,
    environment: target.environment,
  });
  if (canonicalJson(binding(expected)) !== canonicalJson(binding(observed))) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_CAPABILITY_BINDING_DRIFT",
      "The reviewed target or capability binding changed while Playwright was running.",
      { selectionOrder },
    );
  }
}

function buildExecutionEnvironment({ hostEnv, productRoot, target, selection, jsonReportPath, htmlReportPath }) {
  const result = {};
  const allow = new Set([
    "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "PATH", "TEMP", "TMP",
    "USERPROFILE", "HOME", "LOCALAPPDATA", "APPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)",
    "PLAYWRIGHT_BROWSERS_PATH",
  ]);
  for (const [key, value] of Object.entries(hostEnv)) {
    if (typeof value === "string" && allow.has(key.toUpperCase())) result[key] = value;
  }
  Object.assign(result, target.environment);
  result.NODE_PATH = path.join(productRoot, "node_modules");
  result.INTRANET_RUN_BASE_URL = target.baseURL;
  result.INTRANET_RUN_DATASET_ID = selection.datasetRef.datasetId;
  result.PLAYWRIGHT_JSON_OUTPUT_FILE = jsonReportPath;
  result.PLAYWRIGHT_HTML_OUTPUT_DIR = htmlReportPath;
  result.PLAYWRIGHT_HTML_OPEN = "never";
  result.NO_COLOR = "1";
  return result;
}

function processSnapshot(error) {
  return {
    exitCode: error.exitCode,
    exitSignal: error.exitSignal,
    stdout: String(error.stdout || ""),
    stderr: String(error.stderr || ""),
    stdoutBytes: Number(error.stdoutBytes || 0),
    stderrBytes: Number(error.stderrBytes || 0),
  };
}

function mapManagedProcessError(error, selectionOrder) {
  const code = {
    PROCESS_ABORTED: "INTRANET_PLAYWRIGHT_PROCESS_ABORTED",
    PROCESS_TIMEOUT: "INTRANET_PLAYWRIGHT_PROCESS_TIMEOUT",
    PROCESS_OUTPUT_LIMIT: "INTRANET_PLAYWRIGHT_PROCESS_OUTPUT_LIMIT",
    PROCESS_TREE_CLEANUP_FAILED: "INTRANET_PLAYWRIGHT_PROCESS_CLEANUP_FAILED",
    PROCESS_SPAWN_FAILED: "INTRANET_PLAYWRIGHT_PROCESS_SPAWN_FAILED",
  }[error?.code] || "INTRANET_PLAYWRIGHT_PROCESS_FAILED";
  return runnerError(code, "The managed Playwright process failed before a complete result was available.", {
    cause: error,
    selectionOrder,
    processCode: error?.code,
    exitCode: error?.exitCode,
    exitSignal: error?.exitSignal,
    stdoutBytes: error?.stdoutBytes,
    stderrBytes: error?.stderrBytes,
  });
}

function parsePlaywrightReport(bytes, selectionOrder) {
  let report;
  try {
    report = JSON.parse(bytes.toString("utf8"));
  } catch (cause) {
    throw runnerError("INTRANET_PLAYWRIGHT_REPORT_INVALID", "The complete Playwright JSON report is invalid.", {
      cause,
      selectionOrder,
    });
  }
  if (
    !isPlainObject(report)
    || !Array.isArray(report.suites)
    || !Array.isArray(report.errors)
    || !isPlainObject(report.stats)
    || !validIso(report.stats.startTime)
    || !Number.isFinite(report.stats.duration)
    || report.stats.duration < 0
    || report.stats.duration > 2_147_483_647
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_REPORT_INVALID", "The complete Playwright JSON report has an invalid shape.", {
      selectionOrder,
    });
  }
  if (report.errors.length > 0) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_REPORT_RUNNER_ERROR",
      "Playwright reported an error outside a complete business-test execution.",
      { selectionOrder, errorCount: report.errors.length },
    );
  }
  return report;
}

function validateReportRuntime({ report, selectionRoot, selectionOrder, playwrightVersion }) {
  const config = report.config;
  const project = Array.isArray(config?.projects) && config.projects.length === 1
    ? config.projects[0]
    : null;
  const expectedConfig = path.join(selectionRoot, "playwright.config.mjs");
  const expectedTestDir = path.join(selectionRoot, "tests", "generated");
  const expectedOutputDir = path.join(selectionRoot, "test-results");
  if (
    !isPlainObject(config)
    || config.version !== playwrightVersion
    || config.workers !== 1
    || config.fullyParallel !== false
    || config.forbidOnly !== true
    || typeof config.configFile !== "string"
    || !pathsEqual(config.configFile, expectedConfig)
    || !isPlainObject(project)
    || project.id !== "chromium"
    || project.name !== "chromium"
    || project.retries !== 0
    || project.repeatEach !== 1
    || typeof project.testDir !== "string"
    || !pathsEqual(project.testDir, expectedTestDir)
    || typeof project.outputDir !== "string"
    || !pathsEqual(project.outputDir, expectedOutputDir)
  ) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_REPORT_CONFIG_DRIFT",
      "The Playwright report does not prove the fixed one-worker runtime configuration.",
      { selectionOrder },
    );
  }
}

function parseExecutions({ report, selection, runId }) {
  const reportedTests = [];
  collectReportedTests(report.suites, reportedTests);
  const expectedReportFile = path.posix.basename(selection.specSnapshot.path);
  if (reportedTests.some(({ spec }) => spec.file !== expectedReportFile)) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_RESULT_SOURCE_MISMATCH",
      "Playwright reported a business test from outside the approved spec snapshot.",
      { selectionOrder: selection.order },
    );
  }
  if (reportedTests.length !== selection.recordRefs.length) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_RESULT_CARDINALITY_MISMATCH",
      "Playwright did not report exactly one business test per frozen record.",
      { selectionOrder: selection.order, expected: selection.recordRefs.length, actual: reportedTests.length },
    );
  }
  const executions = reportedTests.map(({ spec, test: nativeTest }, recordOrder) => {
    if (
      !isPlainObject(spec)
      || !isPlainObject(nativeTest)
      || nativeTest.projectId !== "chromium"
      || nativeTest.projectName !== "chromium"
      || !new Set(["passed", "failed", "skipped"]).has(nativeTest.expectedStatus)
      || !new Set(["expected", "unexpected", "flaky", "skipped"]).has(nativeTest.status)
      || !Array.isArray(nativeTest.results)
    ) {
      throw runnerError("INTRANET_PLAYWRIGHT_REPORT_INVALID", "A Playwright business-test result has an invalid shape.");
    }
    const attempts = nativeTest.results.map((result, attemptOrder) => normalizeAttempt(result, attemptOrder));
    if (nativeTest.status !== "skipped" && attempts.length === 0) {
      throw runnerError("INTRANET_PLAYWRIGHT_REPORT_INVALID", "A non-skipped Playwright test has no native attempt.");
    }
    const lastAttempt = attempts.at(-1);
    const actualStatus = lastAttempt?.status || (nativeTest.expectedStatus === "skipped" ? "skipped" : null);
    const nativeOutcome = String(nativeTest.status || "");
    const outcome = normalizeOutcome({ nativeOutcome, actualStatus });
    return {
      id: `${runId}-EXEC-${String(selection.order + 1).padStart(3, "0")}-${String(recordOrder + 1).padStart(3, "0")}`,
      order: selection.order,
      recordOrder,
      taskRef: structuredClone(selection.taskRef),
      scriptVersionRef: structuredClone(selection.scriptVersionRef),
      profileRef: structuredClone(selection.profileRef),
      datasetRef: structuredClone(selection.datasetRef),
      recordRef: structuredClone(selection.recordRefs[recordOrder]),
      executionDisposition: { status: "executable", reason: null },
      title: String(spec.title || ""),
      file: String(spec.file || ""),
      line: Number(spec.line || 0),
      column: Number(spec.column || 0),
      projectId: String(nativeTest.projectId || ""),
      projectName: String(nativeTest.projectName || ""),
      expectedStatus: String(nativeTest.expectedStatus || "passed"),
      actualStatus,
      nativeOutcome,
      outcome,
      attempts,
      durationMs: attempts.reduce((sum, attempt) => sum + attempt.durationMs, 0),
    };
  });
  const nativeCounts = { expected: 0, unexpected: 0, flaky: 0, skipped: 0 };
  for (const execution of executions) {
    if (Object.hasOwn(nativeCounts, execution.nativeOutcome)) nativeCounts[execution.nativeOutcome] += 1;
  }
  if (Object.entries(nativeCounts).some(([key, value]) => report.stats[key] !== value)) {
    throw runnerError(
      "INTRANET_PLAYWRIGHT_RESULT_STATS_MISMATCH",
      "Playwright report statistics do not match the complete native execution list.",
      { selectionOrder: selection.order },
    );
  }
  const startedAt = new Date(report.stats.startTime).toISOString();
  const completedAt = new Date(Date.parse(startedAt) + report.stats.duration).toISOString();
  return { executions, startedAt, completedAt };
}

function collectReportedTests(suites, output) {
  for (const suite of suites) {
    if (!isPlainObject(suite)) continue;
    for (const spec of Array.isArray(suite.specs) ? suite.specs : []) {
      for (const nativeTest of Array.isArray(spec?.tests) ? spec.tests : []) output.push({ spec, test: nativeTest });
    }
    collectReportedTests(Array.isArray(suite.suites) ? suite.suites : [], output);
  }
}

function normalizeAttempt(result, attemptOrder) {
  if (!isPlainObject(result)) {
    throw runnerError("INTRANET_PLAYWRIGHT_REPORT_INVALID", "A Playwright attempt has an invalid shape.");
  }
  if (
    !validIso(result.startTime)
    || !Number.isFinite(result.duration)
    || result.duration < 0
    || result.duration > 2_147_483_647
    || !Number.isSafeInteger(result.retry)
    || result.retry < 0
    || !Array.isArray(result.errors)
    || !Array.isArray(result.stdout)
    || !Array.isArray(result.stderr)
    || !Array.isArray(result.attachments)
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_REPORT_INVALID", "A Playwright attempt is missing native result evidence.");
  }
  const startedAt = new Date(result.startTime).toISOString();
  const durationMs = result.duration;
  const status = String(result.status || "unknown");
  if (!new Set(["passed", "failed", "timedOut", "skipped", "interrupted"]).has(status)) {
    throw runnerError("INTRANET_PLAYWRIGHT_REPORT_INVALID", "A Playwright attempt has an unknown native status.");
  }
  return {
    attempt: attemptOrder,
    retry: result.retry,
    status,
    startedAt,
    completedAt: startedAt ? new Date(Date.parse(startedAt) + durationMs).toISOString() : null,
    durationMs,
    error: result.error ? structuredClone(result.error) : null,
    errors: structuredClone(result.errors),
    stdout: structuredClone(result.stdout),
    stderr: structuredClone(result.stderr),
    attachments: structuredClone(result.attachments),
  };
}

function normalizeOutcome({ nativeOutcome, actualStatus }) {
  if (nativeOutcome === "skipped" || actualStatus === "skipped") return "skipped";
  if (actualStatus === "timedOut") return "timed-out";
  if (actualStatus === "interrupted") return "interrupted";
  // Playwright's expected-failure result deliberately has actualStatus=failed.
  // Its native outcome is authoritative for whether that failure satisfied the
  // reviewed expectation; conversely, an expected failure that passes is
  // nativeOutcome=unexpected and must remain a business failure.
  if (nativeOutcome === "expected" || nativeOutcome === "flaky") return "passed";
  if (nativeOutcome === "unexpected" || actualStatus === "failed") return "failed";
  if (actualStatus === "passed") return "passed";
  throw runnerError("INTRANET_PLAYWRIGHT_NATIVE_STATUS_INVALID", "Playwright returned an unknown native status.");
}

function summarizeExecutions(executions) {
  const summary = {
    total: executions.length,
    passed: 0,
    failed: 0,
    timedOut: 0,
    interrupted: 0,
    skipped: 0,
    blocked: 0,
    quarantined: 0,
  };
  for (const execution of executions) {
    if (execution.outcome === "passed") summary.passed += 1;
    else if (execution.outcome === "failed") summary.failed += 1;
    else if (execution.outcome === "timed-out") summary.timedOut += 1;
    else if (execution.outcome === "interrupted") summary.interrupted += 1;
    else if (execution.outcome === "skipped") summary.skipped += 1;
  }
  return summary;
}

function aggregateRunStatus(summary) {
  if (summary.interrupted > 0) return "interrupted";
  if (summary.timedOut > 0) return "timed-out";
  if (summary.failed > 0 || summary.skipped > 0) return "failed";
  return "passed";
}

async function sealHtmlReport({ sourceRoot, destinationRoot, ...context }) {
  const entries = await listRegularFiles(sourceRoot, sourceRoot);
  const artifacts = [];
  for (const relative of entries) {
    const source = path.join(sourceRoot, ...relative.split("/"));
    const bytes = await readRequiredRegularFile(
      source,
      sourceRoot,
      "INTRANET_PLAYWRIGHT_HTML_REPORT_MISSING",
    );
    artifacts.push(await sealBytesArtifact({
      ...context,
      bytes,
      destination: `${destinationRoot}/${relative}`,
      kind: htmlReportArtifactKind(relative),
      contentType: contentTypeFor(relative),
      producer: "playwright",
    }));
  }
  if (!artifacts.some(({ kind }) => kind === "html-report")) {
    throw runnerError("INTRANET_PLAYWRIGHT_HTML_REPORT_MISSING", "The Playwright HTML report is incomplete.");
  }
  return artifacts;
}

async function sealExecutionAttachments({
  executions,
  selectionRoot,
  selectionName,
  ...context
}) {
  const artifacts = [];
  for (const execution of executions) {
    for (const attempt of execution.attempts) {
      const sealedAttachments = [];
      for (const [attachmentOrder, attachment] of attempt.attachments.entries()) {
        if (
          !isPlainObject(attachment)
          || typeof attachment.name !== "string"
          || attachment.name.length === 0
          || attachment.name.length > 255
          || /[\u0000-\u001f\u007f]/.test(attachment.name)
          || typeof attachment.contentType !== "string"
          || attachment.contentType.length === 0
          || attachment.contentType.length > 255
          || /[\r\n\u0000]/.test(attachment.contentType)
        ) {
          throw runnerError("INTRANET_PLAYWRIGHT_ATTACHMENT_INVALID", "A Playwright attachment has invalid metadata.", {
            executionId: execution.id,
            attempt: attempt.attempt,
            attachmentOrder,
          });
        }
        const hasBody = Object.hasOwn(attachment, "body");
        const hasPath = Object.hasOwn(attachment, "path");
        if (hasBody === hasPath) {
          throw runnerError("INTRANET_PLAYWRIGHT_ATTACHMENT_INVALID", "A Playwright attachment must have exactly one body or path.", {
            executionId: execution.id,
            attempt: attempt.attempt,
            attachmentOrder,
          });
        }
        let bytes;
        let extension;
        if (hasBody) {
          bytes = decodeBase64Attachment(attachment.body, execution.id, attempt.attempt, attachmentOrder);
          extension = attachmentExtension(null, attachment.contentType);
        } else {
          if (typeof attachment.path !== "string" || attachment.path.length === 0) {
            throw runnerError("INTRANET_PLAYWRIGHT_ATTACHMENT_INVALID", "A Playwright attachment path is invalid.");
          }
          const source = path.isAbsolute(attachment.path)
            ? path.resolve(attachment.path)
            : path.join(
              selectionRoot,
              ...requireSafeRelativePath(attachment.path, "attachment.path").split("/"),
            );
          bytes = await readRequiredRegularFile(
            source,
            selectionRoot,
            "INTRANET_PLAYWRIGHT_ATTACHMENT_MISSING",
          );
          extension = attachmentExtension(attachment.path, attachment.contentType);
        }
        const destination = [
          "artifacts",
          selectionName,
          "attachments",
          `execution-${String(execution.recordOrder + 1).padStart(3, "0")}`,
          `attempt-${String(attempt.attempt + 1).padStart(3, "0")}`,
          `attachment-${String(attachmentOrder + 1).padStart(3, "0")}${extension}`,
        ].join("/");
        const artifact = await sealBytesArtifact({
          ...context,
          bytes,
          destination,
          kind: "test-attachment",
          contentType: attachment.contentType,
          producer: "playwright",
          executionId: execution.id,
          attempt: attempt.attempt,
        });
        artifacts.push(artifact);
        sealedAttachments.push({
          name: attachment.name,
          contentType: attachment.contentType,
          artifactId: artifact.id,
          bytes: artifact.bytes,
          digest: artifact.digest,
          relativePath: artifact.relativePath,
        });
      }
      attempt.attachments = sealedAttachments;
    }
  }
  return artifacts;
}

function decodeBase64Attachment(value, executionId, attempt, attachmentOrder) {
  if (
    typeof value !== "string"
    || !/^(?:[a-zA-Z0-9+/]{4})*(?:[a-zA-Z0-9+/]{2}==|[a-zA-Z0-9+/]{3}=)?$/.test(value)
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_ATTACHMENT_INVALID", "A Playwright attachment body is not canonical base64.", {
      executionId,
      attempt,
      attachmentOrder,
    });
  }
  const bytes = Buffer.from(value, "base64");
  if (bytes.toString("base64") !== value) {
    throw runnerError("INTRANET_PLAYWRIGHT_ATTACHMENT_INVALID", "A Playwright attachment body is not canonical base64.", {
      executionId,
      attempt,
      attachmentOrder,
    });
  }
  return bytes;
}

function attachmentExtension(sourcePath, contentType) {
  const fromPath = sourcePath ? path.extname(sourcePath).toLowerCase() : "";
  if (/^\.[a-z0-9]{1,10}$/.test(fromPath)) return fromPath;
  return {
    "application/json": ".json",
    "application/zip": ".zip",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/svg+xml": ".svg",
    "text/html": ".html",
    "text/plain": ".txt",
    "video/webm": ".webm",
  }[String(contentType).split(";", 1)[0].trim().toLowerCase()] || ".bin";
}

async function sealProcessLogs({ selectionName, processResult, ...context }) {
  const artifacts = [];
  for (const [stream, content] of [["stdout", processResult.stdout], ["stderr", processResult.stderr]]) {
    if (!content) continue;
    artifacts.push(await sealBytesArtifact({
      ...context,
      bytes: Buffer.from(content, "utf8"),
      destination: `artifacts/${selectionName}/process-${stream}.log`,
      kind: "process-log",
      contentType: "text/plain; charset=utf-8",
      producer: RUNNER_NAME,
    }));
  }
  return artifacts;
}

async function sealBytesArtifact({
  runRoot,
  runId,
  selectionOrder,
  producerVersion,
  sensitiveValues,
  artifactCreatedAt,
  bytes,
  destination,
  kind,
  contentType,
  producer,
  executionId,
  attempt,
}) {
  const relativePath = requireSafeRelativePath(destination, "artifact destination");
  if (!relativePath.startsWith("artifacts/")) {
    throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_PATH_UNSAFE", "Artifact destinations must stay in the Run artifact root.");
  }
  const content = Buffer.from(bytes);
  assertNoSensitiveBytes(content, sensitiveValues);
  await writeManagedRelativeFile(runRoot, relativePath, content);
  const retention = artifactRetention(kind, artifactCreatedAt);
  const lineage = {
    runId,
    selectionOrder,
    kind,
    relativePath,
    retention,
    ...(executionId ? { executionId } : {}),
    ...(attempt !== undefined ? { attempt } : {}),
  };
  return {
    id: `ART-${canonicalDigest(lineage).slice(0, 24)}`,
    kind,
    contentType,
    bytes: content.length,
    relativePath,
    digest: sha256(content),
    producer,
    producerVersion,
    retention,
    runId,
    selectionOrder,
    ...(executionId ? { executionId } : {}),
    ...(attempt !== undefined ? { attempt } : {}),
  };
}

async function listRegularFiles(root, current) {
  let entries;
  try {
    entries = await fs.readdir(current, { withFileTypes: true });
  } catch (cause) {
    throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_MISSING", "A required Playwright artifact directory is missing.", { cause });
  }
  const output = [];
  for (const entry of entries.sort((left, right) => compareText(left.name, right.name))) {
    const absolute = path.join(current, entry.name);
    if (entry.isSymbolicLink()) {
      throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_PATH_UNSAFE", "Symbolic links are forbidden in Playwright artifacts.");
    }
    if (entry.isDirectory()) output.push(...await listRegularFiles(root, absolute));
    else if (entry.isFile()) output.push(path.relative(root, absolute).split(path.sep).join("/"));
    else throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_PATH_UNSAFE", "Only regular Playwright artifact files are allowed.");
  }
  return output.sort();
}

async function verifyArtifactReadRoots({ instanceRoot, projectId, runId }) {
  const managedRuntimeRoot = path.join(instanceRoot, ".intranet-runtime");
  const runsRoot = path.join(managedRuntimeRoot, "playwright-runs");
  const projectRoot = path.join(runsRoot, projectId);
  const runRoot = path.join(projectRoot, runId);
  const artifactRoot = path.join(runRoot, "artifacts");
  try {
    await assertExistingDirectoryWithin(managedRuntimeRoot, instanceRoot);
    await assertExistingDirectoryWithin(runsRoot, managedRuntimeRoot);
    await assertExistingDirectoryWithin(projectRoot, runsRoot);
    await assertExistingDirectoryWithin(runRoot, projectRoot);
    await assertExistingDirectoryWithin(artifactRoot, runRoot);
  } catch (cause) {
    if (cause?.code === "ENOENT" || cause?.code === "ENOTDIR") {
      throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_NOT_FOUND", "The sealed artifact was not found.", { cause });
    }
    throw runnerError(
      "INTRANET_PLAYWRIGHT_ARTIFACT_PATH_UNSAFE",
      "The sealed Run or artifact root escaped its managed instance boundary.",
      { cause },
    );
  }
  return { managedRuntimeRoot, runRoot, artifactRoot };
}

async function readRequiredRegularFile(file, allowedRoot, missingCode, trustedRoots = []) {
  let stats;
  try {
    stats = await fs.lstat(file);
  } catch (cause) {
    throw runnerError(missingCode, "A required managed file is missing.", { cause });
  }
  if (!stats.isFile() || stats.isSymbolicLink()) {
    throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_PATH_UNSAFE", "A managed artifact is not a regular file.");
  }
  let realFile;
  let realRoot;
  let realTrustedRoots;
  try {
    [realFile, realRoot, realTrustedRoots] = await Promise.all([
      fs.realpath(file),
      fs.realpath(allowedRoot),
      Promise.all(trustedRoots.map((root) => fs.realpath(root))),
    ]);
  } catch (cause) {
    throw runnerError(missingCode, "A required managed file is missing.", { cause });
  }
  if (
    !isInsideOrSame(realRoot, realFile)
    || realTrustedRoots.some((trustedRoot) => !isInsideOrSame(trustedRoot, realFile))
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_PATH_UNSAFE", "A managed artifact escaped its allowed root.");
  }
  return fs.readFile(realFile);
}

function validateArtifactIndex(index, projectId, runId) {
  if (!isPlainObject(index)) {
    throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_INDEX_INVALID", "The artifact index is invalid.");
  }
  const { digest: claimedDigest, ...payload } = index;
  if (
    index.schemaVersion !== ARTIFACT_INDEX_SCHEMA_VERSION
    || index.projectId !== projectId
    || index.runId !== runId
    || !Array.isArray(index.artifacts)
    || !sha256Pattern.test(String(claimedDigest || ""))
    || canonicalDigest(payload) !== claimedDigest
  ) {
    throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_INDEX_INVALID", "The artifact index digest or lineage is invalid.");
  }
  const ids = new Set();
  for (const artifact of index.artifacts) {
    let relativePath = null;
    if (isPlainObject(artifact) && typeof artifact.relativePath === "string") {
      try {
        relativePath = requireSafeRelativePath(artifact.relativePath, "artifact.relativePath");
      } catch {
        relativePath = null;
      }
    }
    const hasExecutionId = isPlainObject(artifact) && Object.hasOwn(artifact, "executionId");
    const hasAttempt = isPlainObject(artifact) && Object.hasOwn(artifact, "attempt");
    if (
      !isPlainObject(artifact)
      || !/^ART-[a-f0-9]{24}$/.test(String(artifact.id || ""))
      || ids.has(artifact.id)
      || artifact.runId !== runId
      || !Number.isSafeInteger(artifact.selectionOrder)
      || artifact.selectionOrder < 0
      || artifact.selectionOrder > 99
      || typeof artifact.kind !== "string"
      || artifact.kind.length === 0
      || typeof artifact.contentType !== "string"
      || !Number.isSafeInteger(artifact.bytes)
      || artifact.bytes < 0
      || !sha256Pattern.test(String(artifact.digest || ""))
      || typeof artifact.producer !== "string"
      || artifact.producer.length === 0
      || typeof artifact.producerVersion !== "string"
      || artifact.producerVersion.length === 0
      || !hasValidArtifactRetention(artifact.retention, artifact.kind)
      || !hasValidArtifactKindPath(artifact.kind, relativePath, artifact.selectionOrder)
      || (hasExecutionId && (
        typeof artifact.executionId !== "string"
        || !artifact.executionId.startsWith(`${runId}-EXEC-`)
      ))
      || (hasAttempt && (!hasExecutionId || !Number.isSafeInteger(artifact.attempt) || artifact.attempt < 0))
      || relativePath === null
      || !relativePath.startsWith("artifacts/")
    ) {
      throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_INDEX_INVALID", "An artifact index entry is invalid.");
    }
    const lineage = {
      runId,
      selectionOrder: artifact.selectionOrder,
      kind: artifact.kind,
      relativePath,
      retention: artifact.retention,
      ...(hasExecutionId ? { executionId: artifact.executionId } : {}),
      ...(hasAttempt ? { attempt: artifact.attempt } : {}),
    };
    if (artifact.id !== `ART-${canonicalDigest(lineage).slice(0, 24)}`) {
      throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_INDEX_INVALID", "An artifact lineage identifier is invalid.");
    }
    ids.add(artifact.id);
  }
}

function htmlReportArtifactKind(reportRelativePath) {
  if (reportRelativePath === "index.html") return "html-report";
  if (reportRelativePath.startsWith("data/")) return "html-report-data";
  return "html-resource";
}

function hasValidArtifactKindPath(kind, relativePath, selectionOrder) {
  const selectionName = `selection-${String(selectionOrder + 1).padStart(3, "0")}`;
  const htmlPrefix = `artifacts/${selectionName}/html/`;
  if (relativePath.startsWith(htmlPrefix)) {
    return kind === htmlReportArtifactKind(relativePath.slice(htmlPrefix.length));
  }
  return !HTML_REPORT_ARTIFACT_KINDS.has(kind);
}

function normalizeArtifactTimestamp(value) {
  const timestamp = typeof value === "string" ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(timestamp)) {
    throw runnerError("INTRANET_PLAYWRIGHT_CLOCK_INVALID", "The runner clock did not return a valid timestamp.");
  }
  return new Date(timestamp).toISOString();
}

function artifactRetention(kind, createdAt) {
  const retentionClass = ARTIFACT_RETENTION_CLASS_BY_KIND[kind];
  if (!retentionClass) {
    throw runnerError("INTRANET_PLAYWRIGHT_ARTIFACT_KIND_INVALID", "The artifact kind has no retention policy.");
  }
  const retentionDays = retentionClass === RAW_EVIDENCE_RETENTION_CLASS
    ? RAW_EVIDENCE_RETENTION_DAYS
    : STRUCTURED_RESULT_RETENTION_DAYS;
  return {
    policyId: ARTIFACT_RETENTION_POLICY_ID,
    policyVersion: ARTIFACT_RETENTION_POLICY_VERSION,
    class: retentionClass,
    createdAt,
    eligibleAt: new Date(Date.parse(createdAt) + (retentionDays * DAY_MS)).toISOString(),
  };
}

function hasValidArtifactRetention(retention, kind) {
  if (
    !Object.hasOwn(ARTIFACT_RETENTION_CLASS_BY_KIND, kind)
    || !hasExactKeys(retention, ["class", "createdAt", "eligibleAt", "policyId", "policyVersion"])
    || retention.policyId !== ARTIFACT_RETENTION_POLICY_ID
    || retention.policyVersion !== ARTIFACT_RETENTION_POLICY_VERSION
    || typeof retention.createdAt !== "string"
  ) return false;
  const timestamp = Date.parse(retention.createdAt);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== retention.createdAt) return false;
  return canonicalJson(retention) === canonicalJson(artifactRetention(kind, retention.createdAt));
}

function assertNoSensitiveBytes(bytes, sensitiveValues = []) {
  for (const value of sensitiveValues) {
    const needle = Buffer.from(value, "utf8");
    if (needle.length > 0 && bytes.includes(needle)) {
      throw runnerError("INTRANET_PLAYWRIGHT_SENSITIVE_ARTIFACT", "A Playwright artifact contains a reviewed secret value.");
    }
  }
}

function contentTypeFor(relativePath) {
  const extension = path.posix.extname(relativePath).toLowerCase();
  return {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json",
    ".zip": "application/zip",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".webm": "video/webm",
    ".txt": "text/plain; charset=utf-8",
  }[extension] || "application/octet-stream";
}

function inspectJsonValue(
  value,
  depth = 0,
  code = "INTRANET_PLAYWRIGHT_RECORD_SNAPSHOT_INVALID",
  message = "Frozen record data must use the JSON data model.",
) {
  if (depth > 20) {
    throw runnerError(code, `${message} Maximum nesting depth exceeded.`);
  }
  if (Array.isArray(value)) {
    for (const entry of value) inspectJsonValue(entry, depth + 1, code, message);
    return;
  }
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number" && Number.isFinite(value)) return;
  if (!value || typeof value !== "object") {
    throw runnerError(code, message);
  }
  if (!isPlainObject(value)) {
    throw runnerError(code, message);
  }
  for (const [key, entry] of Object.entries(value)) {
    if (["__proto__", "constructor", "prototype"].includes(key)) {
      throw runnerError(code, `${message} Unsafe object key.`);
    }
    inspectJsonValue(entry, depth + 1, code, message);
  }
}

function requireSafeSegment(value, name) {
  if (!safeSegmentPattern.test(String(value || ""))) {
    throw runnerError("INTRANET_PLAYWRIGHT_PATH_SEGMENT_INVALID", `${name} must be a safe opaque identifier.`);
  }
  return String(value);
}

function requireSafeRelativePath(value, name) {
  if (typeof value !== "string" || value.length === 0 || value.includes("\\") || value.includes("\0")) {
    throw runnerError("INTRANET_PLAYWRIGHT_RELATIVE_PATH_INVALID", `${name} must be a safe POSIX relative path.`);
  }
  if (path.posix.isAbsolute(value) || /^[a-zA-Z]:/.test(value)) {
    throw runnerError("INTRANET_PLAYWRIGHT_RELATIVE_PATH_INVALID", `${name} must not be absolute.`);
  }
  const segments = value.split("/");
  if (segments.some((segment) => segment.length === 0 || segment === "." || segment === "..")) {
    throw runnerError("INTRANET_PLAYWRIGHT_RELATIVE_PATH_INVALID", `${name} must not traverse directories.`);
  }
  if (segments.some((segment) => !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(segment))) {
    throw runnerError("INTRANET_PLAYWRIGHT_RELATIVE_PATH_INVALID", `${name} contains an unsafe path segment.`);
  }
  return segments.join("/");
}

function assertPathInside(root, candidate) {
  if (!isInsideOrSame(path.resolve(root), path.resolve(candidate))) {
    throw runnerError("INTRANET_PLAYWRIGHT_PATH_UNSAFE", "A managed path escaped its allowed root.");
  }
}

function isInsideOrSame(parent, candidate) {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate));
  return relative === "" || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`));
}

function pathsEqual(left, right) {
  const normalizedLeft = path.resolve(left);
  const normalizedRight = path.resolve(right);
  return process.platform === "win32"
    ? normalizedLeft.toLowerCase() === normalizedRight.toLowerCase()
    : normalizedLeft === normalizedRight;
}

function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function earlierIso(current, candidate) {
  if (!candidate) return current;
  if (!current) return candidate;
  return Date.parse(candidate) < Date.parse(current) ? candidate : current;
}

function laterIso(current, candidate) {
  if (!candidate) return current;
  if (!current) return candidate;
  return Date.parse(candidate) > Date.parse(current) ? candidate : current;
}

function validIso(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasExactKeys(value, keys) {
  return isPlainObject(value)
    && canonicalJson(Object.keys(value).sort()) === canonicalJson([...keys].sort());
}

function requirePositiveInteger(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0 || value > 2_147_483_647) {
    throw new TypeError(`${name} must be a positive integer`);
  }
}

function runnerError(code, message, details) {
  return new IntranetPlaywrightRunnerError(code, message, details);
}

function requireAbsolutePath(value, name) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${name} is required`);
  }
  if (!path.isAbsolute(value)) {
    throw new TypeError(`${name} must be an absolute path`);
  }
  return path.resolve(value);
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalDigest(value) {
  return sha256(Buffer.from(canonicalJson(value), "utf8"));
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const nested of Object.values(value)) deepFreeze(nested);
  return Object.freeze(value);
}
