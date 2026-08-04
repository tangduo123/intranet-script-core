#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  lstat,
  readFile,
  readdir,
  realpath,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createOfflineLifecycleTransitionPlan } from "./lib/intranet-offline-lifecycle-transition-plan.mjs";

const SCHEMA_VERSION = "intranet-offline-lifecycle-transitions.v1";
const RUNNER_PATH = fileURLToPath(import.meta.url);
const SHA256_PATTERN = /^[a-f0-9]{64}$/u;
const SUPPORTED_OPTIONS = new Set([
  "--baseline-payload-root",
  "--baseline-release-digest",
  "--candidate-payload-root",
  "--candidate-release-digest",
  "--install-root",
  "--minimum-installed-dispatcher-path-length",
  "--receipt",
]);

export async function runOfflineLifecycleTransitions({
  baselinePayloadRoot,
  baselineReleaseDigest,
  candidatePayloadRoot,
  candidateReleaseDigest,
  installRoot,
  minimumInstalledDispatcherPathLength = 261,
  receiptPath,
}) {
  if (process.platform !== "win32") {
    throw runnerError("OFFLINE_TRANSITION_PLATFORM_UNSUPPORTED");
  }
  const baseline = await inspectPayload(
    baselinePayloadRoot,
    baselineReleaseDigest,
    "baseline",
  );
  const candidate = await inspectPayload(
    candidatePayloadRoot,
    candidateReleaseDigest,
    "candidate",
  );
  const destinationRoot = await inspectFreshInstallRoot(installRoot);
  const destination = destinationRoot.path;
  const outputPath = await preflightReceiptDestination(receiptPath, [
    baseline.payloadRoot,
    candidate.payloadRoot,
    destination,
  ]);
  assertPairwiseDisjointTopology([
    { label: "baseline", physicalPath: baseline.physicalPath },
    { label: "candidate", physicalPath: candidate.physicalPath },
    { label: "install", physicalPath: destinationRoot.physicalPath },
    { label: "receipt", physicalPath: outputPath },
  ]);
  if (!destinationRoot.parentIsCanonicalDirectory) {
    throw runnerError("OFFLINE_TRANSITION_INSTALL_ROOT_INVALID");
  }
  if (baseline.releaseDigest === candidate.releaseDigest) {
    throw runnerError("OFFLINE_TRANSITION_RELEASES_NOT_DISTINCT");
  }
  const minimumPathLength = requirePathLength(minimumInstalledDispatcherPathLength);
  const releases = Object.freeze({ baseline, candidate });
  const plan = createOfflineLifecycleTransitionPlan({
    baselineReleaseDigest: baseline.releaseDigest,
    candidateReleaseDigest: candidate.releaseDigest,
  });
  const steps = [];

  for (const step of plan) {
    const target = releases[step.target];
    const executor = releases[step.executor];
    const invocation = step.command === "install"
      ? [
          "install",
          "-PayloadRoot", target.payloadRoot,
          "-InstallRoot", destination,
        ]
      : [
          "rollback",
          "-InstallRoot", destination,
          "-ReleaseId", target.releaseDigest,
        ];
    const result = invokeDispatcher(executor.dispatcherPath, invocation, step.id);
    const outcome = requireOutputValue(result.stdout, "INTRANET_LIFECYCLE", step.id);
    const observedDigest = requireOutputValue(result.stdout, "RELEASE_DIGEST", step.id);
    if (outcome !== step.expectedOutcome || observedDigest !== target.releaseDigest) {
      throw runnerError("OFFLINE_TRANSITION_RESULT_MISMATCH", step.id);
    }
    const pointer = await readJson(path.join(destination, "current-release.json"));
    if (pointer?.releaseDigest !== step.expectedCurrentReleaseDigest) {
      throw runnerError("OFFLINE_TRANSITION_CURRENT_POINTER_MISMATCH", step.id);
    }
    const verification = invokeDispatcher(target.dispatcherPath, [
      "verify",
      "-InstallRoot", destination,
    ], step.id);
    if (requireOutputValue(verification.stdout, "INTRANET_LIFECYCLE", step.id) !== "PASS"
      || requireOutputValue(verification.stdout, "RELEASE_DIGEST", step.id)
        !== step.expectedCurrentReleaseDigest) {
      throw runnerError("OFFLINE_TRANSITION_VERIFY_MISMATCH", step.id);
    }
    steps.push(Object.freeze({
      id: step.id,
      command: step.command,
      target: step.target,
      executor: step.executor,
      outcome,
      currentReleaseDigest: pointer.releaseDigest,
    }));
  }

  const installedReleaseDigests = await inspectInstalledReleaseInventory({
    installRoot: destination,
    expectedReleaseDigests: [baseline.releaseDigest, candidate.releaseDigest],
  });
  const baselineDispatcher = await inspectInstalledDispatcher({
    installRoot: destination,
    release: baseline,
    minimumPathLength,
  });
  const candidateDispatcher = await inspectInstalledDispatcher({
    installRoot: destination,
    release: candidate,
    minimumPathLength,
  });

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    result: "PASS",
    runnerSha256: sha256(await readFile(RUNNER_PATH)),
    dispatcherExecutionMode: "payload-dispatcher-only",
    installRoot: destination,
    minimumInstalledDispatcherPathLength: minimumPathLength,
    baseline: Object.freeze({
      productVersion: baseline.productVersion,
      releaseDigest: baseline.releaseDigest,
      payloadManifestSha256: baseline.payloadManifestSha256,
      payloadDispatcherSha256: baseline.dispatcherSha256,
      installedDispatcher: baselineDispatcher,
    }),
    candidate: Object.freeze({
      productVersion: candidate.productVersion,
      releaseDigest: candidate.releaseDigest,
      payloadManifestSha256: candidate.payloadManifestSha256,
      payloadDispatcherSha256: candidate.dispatcherSha256,
      installedDispatcher: candidateDispatcher,
    }),
    steps: Object.freeze(steps),
    installedReleaseDigests,
    finalCurrentReleaseDigest: candidate.releaseDigest,
  });
}

async function inspectPayload(payloadRoot, releaseDigest, label) {
  const root = requireAbsolutePath(payloadRoot, "OFFLINE_TRANSITION_PAYLOAD_ROOT_INVALID");
  const rootStats = await lstat(root).catch(() => null);
  if (!rootStats?.isDirectory() || rootStats.isSymbolicLink()) {
    throw runnerError("OFFLINE_TRANSITION_PAYLOAD_ROOT_INVALID", label);
  }
  const canonicalRoot = await realpath(root).catch(() => "");
  if (!pathsEqual(canonicalRoot, root)) {
    throw runnerError("OFFLINE_TRANSITION_PAYLOAD_ROOT_INVALID", label);
  }
  const dispatcherPath = path.join(root, "release", "AIAutoTest.ps1");
  const dispatcherStats = await lstat(dispatcherPath).catch(() => null);
  if (!dispatcherStats?.isFile() || dispatcherStats.isSymbolicLink() || dispatcherStats.nlink !== 1) {
    throw runnerError("OFFLINE_TRANSITION_DISPATCHER_INVALID", label);
  }
  const manifestPath = path.join(root, "release", "payload-manifest.json");
  const manifestBytes = await readFile(manifestPath).catch(() => {
    throw runnerError("OFFLINE_TRANSITION_PAYLOAD_MANIFEST_INVALID", label);
  });
  let manifest;
  try {
    manifest = JSON.parse(manifestBytes.toString("utf8"));
  } catch {
    throw runnerError("OFFLINE_TRANSITION_PAYLOAD_MANIFEST_INVALID", label);
  }
  if (manifest?.schemaVersion !== "intranet-release-payload-manifest.v1"
    || manifest?.product?.id !== "intranet-script-core"
    || typeof manifest?.product?.version !== "string") {
    throw runnerError("OFFLINE_TRANSITION_PAYLOAD_MANIFEST_INVALID", label);
  }
  const digest = requireReleaseDigest(releaseDigest, label);
  return Object.freeze({
    payloadRoot: root,
    physicalPath: canonicalRoot,
    dispatcherPath,
    dispatcherSha256: sha256(await readFile(dispatcherPath)),
    payloadManifestSha256: sha256(manifestBytes),
    productVersion: manifest.product.version,
    releaseDigest: digest,
  });
}

async function inspectFreshInstallRoot(installRoot) {
  const destination = requireAbsolutePath(
    installRoot,
    "OFFLINE_TRANSITION_INSTALL_ROOT_INVALID",
  );
  await assertPathMissing(destination, "OFFLINE_TRANSITION_INSTALL_ROOT_NOT_FRESH");
  const parentPath = path.dirname(destination);
  const parentEntryStats = await lstat(parentPath).catch(() => null);
  const canonicalParent = await realpath(parentPath).catch(() => "");
  const canonicalParentStats = canonicalParent
    ? await lstat(canonicalParent).catch(() => null)
    : null;
  if (!parentEntryStats || !canonicalParentStats?.isDirectory()) {
    throw runnerError("OFFLINE_TRANSITION_INSTALL_ROOT_INVALID");
  }
  return Object.freeze({
    path: destination,
    physicalPath: path.join(canonicalParent, path.basename(destination)),
    parentIsCanonicalDirectory: parentEntryStats.isDirectory()
      && !parentEntryStats.isSymbolicLink()
      && pathsEqual(canonicalParent, parentPath),
  });
}

function assertPairwiseDisjointTopology(entries) {
  for (let leftIndex = 0; leftIndex < entries.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < entries.length; rightIndex += 1) {
      const left = entries[leftIndex];
      const right = entries[rightIndex];
      if (isInsideOrEqual(left.physicalPath, right.physicalPath)
        || isInsideOrEqual(right.physicalPath, left.physicalPath)) {
        throw runnerError(
          "OFFLINE_TRANSITION_TOPOLOGY_OVERLAP",
          `${left.label}:${right.label}`,
        );
      }
    }
  }
}

function invokeDispatcher(dispatcherPath, args, stepId) {
  const result = spawnSync("powershell.exe", [
    "-NoLogo",
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy", "Bypass",
    "-File", dispatcherPath,
    ...args,
  ], {
    encoding: "utf8",
    env: process.env,
    windowsHide: true,
  });
  if (result.error || result.status !== 0 || result.stderr !== "") {
    const childCode = /^CODE=([A-Z0-9_]+)$/mu.exec(String(result.stdout ?? ""))?.[1] ?? null;
    throw Object.assign(
      runnerError("OFFLINE_TRANSITION_DISPATCHER_FAILED", stepId),
      { childCode },
    );
  }
  return result;
}

async function inspectInstalledDispatcher({ installRoot, release, minimumPathLength }) {
  const dispatcherPath = path.join(
    installRoot,
    "releases",
    release.releaseDigest,
    "release",
    "AIAutoTest.ps1",
  );
  if (dispatcherPath.length < minimumPathLength) {
    throw runnerError("OFFLINE_TRANSITION_LONG_PATH_NOT_PROVEN", release.productVersion);
  }
  const namespacedPath = path.toNamespacedPath(dispatcherPath);
  const stats = await lstat(namespacedPath).catch(() => null);
  if (!stats?.isFile() || stats.isSymbolicLink() || stats.nlink !== 1) {
    throw runnerError("OFFLINE_TRANSITION_INSTALLED_DISPATCHER_INVALID", release.productVersion);
  }
  const digest = sha256(await readFile(namespacedPath));
  if (digest !== release.dispatcherSha256) {
    throw runnerError("OFFLINE_TRANSITION_INSTALLED_DISPATCHER_DRIFT", release.productVersion);
  }
  return Object.freeze({
    path: dispatcherPath,
    pathLength: dispatcherPath.length,
    sha256: digest,
    regularFile: true,
    reparsePoint: false,
  });
}

async function inspectInstalledReleaseInventory({ installRoot, expectedReleaseDigests }) {
  const releasesRoot = path.join(installRoot, "releases");
  const entries = await readdir(path.toNamespacedPath(releasesRoot), {
    withFileTypes: true,
  }).catch(() => {
    throw runnerError("OFFLINE_TRANSITION_INSTALLED_INVENTORY_MISMATCH");
  });
  const expected = [...expectedReleaseDigests].sort();
  const actual = entries.map(({ name }) => name).sort();
  const unexpected = actual.find((name) => !expected.includes(name));
  const missing = expected.find((name) => !actual.includes(name));
  const unsafe = entries.find((entry) => (
    !entry.isDirectory() || entry.isSymbolicLink()
  ));
  if (entries.length !== expected.length || unexpected || missing || unsafe) {
    throw runnerError(
      "OFFLINE_TRANSITION_INSTALLED_INVENTORY_MISMATCH",
      unexpected ?? missing ?? unsafe?.name ?? null,
    );
  }
  return Object.freeze(actual);
}

function requireOutputValue(stdout, name, stepId) {
  const match = new RegExp(`^${name}=(.+)$`, "m").exec(String(stdout ?? ""));
  if (!match) throw runnerError("OFFLINE_TRANSITION_OUTPUT_INVALID", stepId);
  return match[1];
}

async function readJson(filePath) {
  try {
    return JSON.parse(await readFile(path.toNamespacedPath(filePath), "utf8"));
  } catch {
    throw runnerError("OFFLINE_TRANSITION_STATE_INVALID");
  }
}

function parseArguments(argv) {
  if (argv[0] !== "run") throw runnerError("OFFLINE_TRANSITION_ARGUMENT_INVALID");
  const options = new Map();
  for (let index = 1; index < argv.length; index += 2) {
    const name = argv[index];
    const value = argv[index + 1];
    if (!SUPPORTED_OPTIONS.has(name) || value === undefined || options.has(name)) {
      throw runnerError("OFFLINE_TRANSITION_ARGUMENT_INVALID");
    }
    options.set(name, value);
  }
  for (const name of SUPPORTED_OPTIONS) {
    if (!options.has(name)) throw runnerError("OFFLINE_TRANSITION_ARGUMENT_INVALID");
  }
  return Object.freeze({
    baselinePayloadRoot: options.get("--baseline-payload-root"),
    baselineReleaseDigest: options.get("--baseline-release-digest"),
    candidatePayloadRoot: options.get("--candidate-payload-root"),
    candidateReleaseDigest: options.get("--candidate-release-digest"),
    installRoot: options.get("--install-root"),
    minimumInstalledDispatcherPathLength:
      options.get("--minimum-installed-dispatcher-path-length"),
    receiptPath: options.get("--receipt"),
  });
}

function requireAbsolutePath(value, code) {
  const candidate = String(value ?? "");
  if (!path.isAbsolute(candidate) || path.normalize(candidate) !== candidate) {
    throw runnerError(code);
  }
  return candidate;
}

function requireReleaseDigest(value, detail) {
  const digest = String(value ?? "");
  if (!SHA256_PATTERN.test(digest)) {
    throw runnerError("OFFLINE_TRANSITION_RELEASE_DIGEST_INVALID", detail);
  }
  return digest;
}

function requirePathLength(value) {
  const length = Number(value);
  if (!Number.isSafeInteger(length) || length < 261 || length > 32_767) {
    throw runnerError("OFFLINE_TRANSITION_PATH_LENGTH_INVALID");
  }
  return length;
}

async function assertPathMissing(targetPath, code) {
  const stats = await lstat(path.toNamespacedPath(targetPath)).catch((error) => {
    if (error?.code === "ENOENT") return null;
    throw runnerError(code);
  });
  if (stats) throw runnerError(code);
}

function pathsEqual(left, right) {
  if (!left || !right) return false;
  const normalize = (value) => path.normalize(value).replace(/[\\/]+$/u, "");
  return process.platform === "win32"
    ? normalize(left).toLowerCase() === normalize(right).toLowerCase()
    : normalize(left) === normalize(right);
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function publishReceiptAtomically(receiptPath, value, protectedRoots) {
  const outputPath = await preflightReceiptDestination(receiptPath, protectedRoots);
  const outputParent = path.dirname(outputPath);
  const temporaryPath = path.join(
    outputParent,
    `.${path.basename(outputPath)}.${process.pid}.${randomUUID()}.tmp`,
  );
  try {
    await writeFile(temporaryPath, `${JSON.stringify(value)}\n`, { encoding: "utf8", flag: "wx" });
    await rename(temporaryPath, outputPath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => {});
    if (error?.code === "EEXIST") {
      throw runnerError("OFFLINE_TRANSITION_RECEIPT_NOT_FRESH");
    }
    throw runnerError("OFFLINE_TRANSITION_RECEIPT_PUBLICATION_FAILED");
  }
}

async function preflightReceiptDestination(receiptPath, protectedRoots) {
  const outputPath = requireAbsolutePath(receiptPath, "OFFLINE_TRANSITION_RECEIPT_INVALID");
  const comparableRoots = protectedRoots.filter((root) => isNormalizedAbsolutePath(root));
  if (comparableRoots.some((root) => (
    isInsideOrEqual(root, outputPath) || isInsideOrEqual(outputPath, root)
  ))) {
    throw runnerError("OFFLINE_TRANSITION_RECEIPT_OVERLAP");
  }
  await assertPathMissing(outputPath, "OFFLINE_TRANSITION_RECEIPT_NOT_FRESH");
  const outputParent = path.dirname(outputPath);
  const parentStats = await lstat(outputParent).catch(() => null);
  const canonicalParent = await realpath(outputParent).catch(() => "");
  if (!parentStats?.isDirectory()
    || parentStats.isSymbolicLink()
    || !pathsEqual(canonicalParent, outputParent)) {
    throw runnerError("OFFLINE_TRANSITION_RECEIPT_INVALID");
  }
  return outputPath;
}

function isInsideOrEqual(root, target) {
  const relative = path.relative(root, target);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function isNormalizedAbsolutePath(value) {
  return typeof value === "string"
    && path.isAbsolute(value)
    && path.normalize(value) === value;
}

function runnerError(code, detail = null) {
  return Object.assign(new Error(code), { code, detail });
}

async function main() {
  let parsed = null;
  let preflightedReceiptPath = null;
  let receiptPublished = false;
  try {
    parsed = parseArguments(process.argv.slice(2));
    preflightedReceiptPath = await preflightReceiptDestination(parsed.receiptPath, [
      parsed.baselinePayloadRoot,
      parsed.candidatePayloadRoot,
      parsed.installRoot,
    ]);
    const runResult = await runOfflineLifecycleTransitions(parsed);
    const result = Object.freeze({ ...runResult, receiptPath: parsed.receiptPath });
    await publishReceiptAtomically(preflightedReceiptPath, result, [
      parsed.baselinePayloadRoot,
      parsed.candidatePayloadRoot,
      parsed.installRoot,
    ]);
    receiptPublished = true;
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    const failure = {
      schemaVersion: SCHEMA_VERSION,
      result: "FAIL",
      code: typeof error?.code === "string" ? error.code : "OFFLINE_TRANSITION_UNEXPECTED_FAILURE",
      detail: typeof error?.detail === "string" ? error.detail : null,
      childCode: typeof error?.childCode === "string" ? error.childCode : null,
      receiptPath: parsed?.receiptPath ?? null,
    };
    if (preflightedReceiptPath && !receiptPublished) {
      await publishReceiptAtomically(preflightedReceiptPath, failure, [
        parsed.baselinePayloadRoot,
        parsed.candidatePayloadRoot,
        parsed.installRoot,
      ]).catch(() => {});
    }
    process.stdout.write(`${JSON.stringify(failure)}\n`);
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (pathsEqual(invokedPath, RUNNER_PATH)) {
  await main();
}
