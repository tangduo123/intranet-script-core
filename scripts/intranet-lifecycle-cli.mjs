import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import {
  copyFile,
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { request as httpRequest } from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  initializeGenerationOnboarding,
  planGenerationOnboarding,
  sealGenerationOnboarding,
  verifyGenerationOnboarding,
} from "./lib/intranet-generation-onboarding.mjs";
import { verifyIntranetReleasePurity } from "./intranet-release-purity.mjs";

const PAYLOAD_SCHEMA = "intranet-release-payload-manifest.v1";
const POINTER_SCHEMA = "intranet-current-release.v1";
const STATE_SCHEMA = "intranet-lifecycle-state.v1";
const HEALTH_SCHEMA = "intranet-server-health.v1";
const STOP_SCHEMA = "intranet-server-stop.v1";
const RUNTIME_CONFIG_SCHEMA_V1 = "intranet-runtime-config.v1";
const RUNTIME_CONFIG_SCHEMA_V2 = "intranet-runtime-config.v2";
const RUNTIME_CONFIG_SCHEMA_V3 = "intranet-runtime-config.v3";
const RUNTIME_CONFIG_SCHEMA_V4 = "intranet-runtime-config.v4";
const RUNTIME_CONFIG_RECEIPT_SCHEMA = "intranet-runtime-config-receipt.v1";
const LIFECYCLE_LOCK_SCHEMA = "intranet-lifecycle-lock.v1";
const BACKUP_SCHEMA = "intranet-lifecycle-backup.v1";
const BACKUP_RECEIPT_SCHEMA = "intranet-lifecycle-backup-receipt.v1";
const RESTORE_RECEIPT_SCHEMA = "intranet-lifecycle-restore-receipt.v1";
const ROLLBACK_RECEIPT_SCHEMA = "intranet-lifecycle-rollback-receipt.v1";
const DIRECTORY_RECOVERY_CODE = "LIFECYCLE_DIRECTORY_RECOVERY_REQUIRED";
const RUNTIME_ENVIRONMENT_NOT_READY_CODE = "LIFECYCLE_RUNTIME_ENVIRONMENT_NOT_READY";
const RUNTIME_ENVIRONMENT_RECOVERY_ACTION = "Set each listed environment variable in this PowerShell process, then rerun the same start command.";
const HEALTH_PATH = "/api/server/health";
const SHA256_PATTERN = /^[a-f0-9]{64}$/u;
const GIT_OBJECT_PATTERN = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u;
const SAFE_ID_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{0,126}[a-z0-9])?$/u;
const ENVIRONMENT_NAME_PATTERN = /^[A-Z_][A-Z0-9_]*$/u;
const RESERVED_RUNTIME_ENVIRONMENT_REFERENCES = new Set([
  "AIAUTOTEST_NODE_PATH",
  "AIAUTOTEST_PLAYWRIGHT_CLI_PATH",
  "BUN_OPTIONS",
  "COMSPEC",
  "INTRANET_CONTROL_HOST",
  "INTRANET_CONTROL_PORT",
  "INTRANET_INSTANCE_ID",
  "INTRANET_INSTANCE_ROOT",
  "INTRANET_LIFECYCLE_START_RESULT_PATH",
  "INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT",
  "INTRANET_OPENCODE_STAGING_ROOT",
  "INTRANET_RELEASE_DIGEST",
  "INTRANET_RELEASE_ID",
  "LANG",
  "LC_ALL",
  "NODE_OPTIONS",
  "NODE_PATH",
  "NO_COLOR",
  "OPENCODE_GIT_BASH_PATH",
  "PATH",
  "PATHEXT",
  "PLAYWRIGHT_BROWSERS_PATH",
  "SYSTEMROOT",
  "TEMP",
  "TMP",
  "WINDIR",
]);
const SIMPLE_RUNTIME_HOST_ENVIRONMENT_KEYS = Object.freeze([
  "PATH",
  "PATHEXT",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "HOME",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "XDG_CACHE_HOME",
  "XDG_STATE_HOME",
  "OPENCODE_MODEL",
  "OPENCODE_VARIANT",
]);
const SIMPLE_RUNTIME_PROXY_ENVIRONMENT_KEYS = Object.freeze([
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "ALL_PROXY",
]);
const UUID_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;
const REQUIRED_PAYLOAD_IDENTITIES = Object.freeze([
  ["runtime/node/node.exe", "runtime-node", "runtime-node"],
  ["release/AIAutoTest.ps1", "lifecycle-bootstrap", "lifecycle-powershell"],
  ["scripts/intranet-lifecycle-cli.mjs", "lifecycle-bootstrap", "lifecycle-cli"],
  ["scripts/lib/intranet-generation-onboarding.mjs", "product-module", "module-generation-onboarding"],
  ["scripts/intranet-release-purity.mjs", "lifecycle-bootstrap", "release-purity-verifier"],
  ["scripts/intranet-control-center.mjs", "product-entry", "product-entry"],
  ["release/dependency-manifest.json", "dependency-manifest", "dependency-manifest"],
  ["release/sbom.spdx.json", "sbom", "sbom"],
  ["LICENSE", "product-license", "product-license"],
  ["NOTICE", "aggregate-notice", "aggregate-notice"],
  ["LICENSES/nodejs-24.14.1/LICENSE", "third-party-license-supplement", "node-license"],
  ["LICENSES/winldd-1007/LICENSE", "third-party-license-supplement", "winldd-license"],
  ["LICENSES/winldd-1007/NOTICE", "third-party-license-supplement", "winldd-notice"],
]);
const PLATFORM_RUNTIME_FILES = Object.freeze([
  "runtime/node/node.exe",
  "node_modules/@playwright/test/cli.js",
]);
const PLATFORM_BROWSER_ROOTS = Object.freeze([
  "runtime/playwright-browsers/chromium_headless_shell-1228",
  "runtime/playwright-browsers/ffmpeg-1011",
  "runtime/playwright-browsers/winldd-1007",
]);
const TRANSIENT_MANAGED_PATHS = new Set([
  "instance/.intranet-control-center.pid",
  "instance/data/.intranet-workbench-mutation.lock",
]);

export async function installRelease({ payloadRoot, installRoot }) {
  const payload = await verifyPayloadRoot(payloadRoot);
  const destination = requireAbsoluteRootPath(installRoot, "INSTALL_ROOT");
  assertDisjointRoots(payload.root, destination);
  await ensureInstallRoot(destination);
  return withLifecycleLock(destination, "install", () => installReleaseUnlocked({
    payload,
    destination,
  }));
}

async function installReleaseUnlocked({ payload, destination }) {
  const lifecycleStatePath = path.join(destination, "lifecycle-state.json");
  const lifecycleState = await readLifecycleState(lifecycleStatePath);
  if (lifecycleState) {
    if (lifecycleState.status !== "running") {
      throw lifecycleError(14, "LIFECYCLE_STATE_RECOVERY_REQUIRED", "The lifecycle state requires recovery.");
    }
    if (isProcessAlive(lifecycleState.pid)) {
      if (lifecycleState.releaseDigest !== payload.releaseDigest) {
        throw lifecycleError(11, "LIFECYCLE_RUNNING_RELEASE_CONFLICT", "A different release is already running.");
      }
    } else {
      await rm(lifecycleStatePath, { force: true });
    }
  }
  const releasesRoot = path.join(destination, "releases");
  await ensureRealDirectory(releasesRoot, { create: true, parentRoot: destination });
  const releaseRoot = path.join(releasesRoot, payload.releaseDigest);
  const pointer = createPointer(payload);
  const pointerPath = path.join(destination, "current-release.json");
  if (await pathExists(releaseRoot)) {
    const installed = await verifyPayloadRoot(releaseRoot);
    if (installed.releaseDigest !== payload.releaseDigest) {
      throw lifecycleError(12, "LIFECYCLE_INSTALLED_RELEASE_DRIFT", "The existing release failed integrity verification.");
    }
    if (!await pathExists(pointerPath)) {
      await publishCurrentPointer(destination, pointer);
      return Object.freeze({ status: "PASS", command: "install", pointer });
    }
    const current = await readSafeJsonFile(pointerPath, {
      exitCode: 11,
      code: "LIFECYCLE_CURRENT_RELEASE_CONFLICT",
    });
    if (canonicalJson(current) !== canonicalJson(pointer)) {
      throw lifecycleError(11, "LIFECYCLE_CURRENT_RELEASE_CONFLICT", "The existing release is not the current release.");
    }
    return Object.freeze({ status: "NOOP", command: "install", pointer });
  }
  const stageRoot = path.join(destination, `.install-${payload.releaseDigest}-${process.pid}-${randomUUID()}`);
  if (process.env.INTRANET_LIFECYCLE_FAULT_POINT === "install-stage-unbound-before-cleanup") {
    await mkdir(stageRoot, { recursive: false });
    await writeFile(
      path.join(stageRoot, "unbound-sentinel.txt"),
      "preserve unbound\n",
      { encoding: "utf8", flag: "wx" },
    );
    throw directoryRecoveryError();
  }
  let stageBinding = null;
  try {
    stageBinding = await createBoundDirectory(stageRoot);
    for (const entry of payload.entries) {
      const target = path.join(stageRoot, ...entry.path.split("/"));
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(entry.absolutePath, target);
    }
    if (process.env.INTRANET_LIFECYCLE_FAULT_POINT === "install-stage-rebind-before-cleanup") {
      throw lifecycleError(15, "LIFECYCLE_FAULT_INJECTED", "A lifecycle install fault was injected.");
    }
    const staged = await verifyPayloadRoot(stageRoot);
    if (staged.releaseDigest !== payload.releaseDigest) {
      throw lifecycleError(12, "LIFECYCLE_STAGED_RELEASE_DRIFT", "The staged release failed verification.");
    }
    await rename(stageRoot, releaseRoot);
    stageBinding = null;
    await publishCurrentPointer(destination, pointer);
    return Object.freeze({ status: "PASS", command: "install", pointer });
  } catch (error) {
    if (stageBinding) {
      await removeBoundDirectory(stageBinding, {
        faultPoint: "install-stage-rebind-before-cleanup",
      });
    }
    throw error;
  }
}

async function publishCurrentPointer(destination, pointer) {
  try {
    await writeJsonAtomic(destination, "current-release.json", pointer);
  } catch (error) {
    throw lifecycleError(
      14,
      "LIFECYCLE_INSTALL_POINTER_RECOVERY_REQUIRED",
      "The release is installed but the current pointer requires recovery.",
      error,
    );
  }
}

export async function verifyInstallation({ installRoot }) {
  const root = await inspectInstalledRoot(installRoot);
  const pointer = await readCurrentPointer(root);
  const releaseRoot = path.join(root, ...pointer.releasePath.split("/"));
  if (!isInside(root, releaseRoot)) {
    throw lifecycleError(12, "LIFECYCLE_CURRENT_RELEASE_UNSAFE", "The current release path escaped the install root.");
  }
  const release = await verifyPayloadRoot(releaseRoot);
  if (release.releaseDigest !== pointer.releaseDigest
    || release.payloadManifestSha256 !== pointer.payloadManifestSha256
    || release.manifest.purityDigest !== pointer.purityDigest
    || canonicalJson(release.manifest.product) !== canonicalJson(pointer.product)) {
    throw lifecycleError(12, "LIFECYCLE_CURRENT_RELEASE_DRIFT", "The current release pointer failed integrity verification.");
  }
  return Object.freeze({ status: "PASS", command: "verify", pointer, releaseRoot, release });
}

export async function configureInstallation(input) {
  const root = await inspectInstalledRoot(input.installRoot);
  return withLifecycleLock(root, "configure", () => configureInstallationUnlocked(input));
}

export async function setupInstallation(input) {
  const root = await inspectInstalledRoot(input.installRoot);
  return withLifecycleLock(root, "setup", () => setupInstallationUnlocked(input));
}

export async function initializeGenerationInstallation({
  installRoot,
  outputRoot,
  provider,
  model,
  projectId,
  targetClass,
}) {
  const verified = await verifyInstallation({ installRoot });
  assertGenerationOutputDisjoint({
    verified,
    outputRoot,
    sourceFiles: [],
  });
  const result = await initializeGenerationOnboarding({
    releaseRoot: verified.releaseRoot,
    releaseDigest: verified.pointer.releaseDigest,
    outputRoot,
    provider,
    model,
    projectId,
    targetClass,
  });
  return Object.freeze({ ...result, pointer: verified.pointer });
}

export async function planGenerationInstallation({ installRoot, inputFile, outputRoot }) {
  const verified = await verifyInstallation({ installRoot });
  assertGenerationOutputDisjoint({
    verified,
    outputRoot,
    sourceFiles: [inputFile],
  });
  const result = await planGenerationOnboarding({
    releaseRoot: verified.releaseRoot,
    releaseDigest: verified.pointer.releaseDigest,
    inputFile,
    outputRoot,
  });
  return Object.freeze({ ...result, pointer: verified.pointer });
}

export async function sealGenerationInstallation({
  installRoot,
  planFile,
  confirmReviewDigest,
  outputRoot,
}) {
  const verified = await verifyInstallation({ installRoot });
  assertGenerationOutputDisjoint({
    verified,
    outputRoot,
    sourceFiles: [planFile],
  });
  const result = await sealGenerationOnboarding({
    releaseRoot: verified.releaseRoot,
    releaseDigest: verified.pointer.releaseDigest,
    planFile,
    confirmReviewDigest,
    outputRoot,
    env: process.env,
  });
  return Object.freeze({ ...result, pointer: verified.pointer });
}

function assertGenerationOutputDisjoint({ verified, outputRoot, sourceFiles }) {
  const destination = requireAbsoluteRootPath(outputRoot, "OUTPUT_ROOT");
  const installedRoot = path.dirname(path.dirname(verified.releaseRoot));
  if (
    pathsEqual(destination, installedRoot)
    || pathsEqual(destination, verified.releaseRoot)
    || isInside(destination, installedRoot)
    || isInside(installedRoot, destination)
    || isInside(destination, verified.releaseRoot)
    || isInside(verified.releaseRoot, destination)
    || sourceFiles.some((sourceFile) => {
      const source = requireAbsoluteFilePath(sourceFile, "GENERATION_SOURCE_FILE");
      return pathsEqual(destination, source)
        || isInside(destination, source)
        || isInside(source, destination);
    })
  ) {
    throw lifecycleError(
      12,
      "LIFECYCLE_GENERATION_OUTPUT_OVERLAP",
      "The Generation output root overlaps an installation or input path.",
    );
  }
}

export async function verifyGenerationInstallation({ installRoot, profileFile }) {
  const verified = await verifyInstallation({ installRoot });
  const result = await verifyGenerationOnboarding({
    releaseRoot: verified.releaseRoot,
    releaseDigest: verified.pointer.releaseDigest,
    profileFile,
  });
  return Object.freeze({ ...result, pointer: verified.pointer });
}

async function configureInstallationUnlocked({ installRoot, configFile }) {
  const prepared = await prepareRuntimeConfigurationUpdate(installRoot);
  const configuration = await readRuntimeConfigurationInput(configFile);
  return bindRuntimeConfiguration({
    ...prepared,
    configuration,
    command: "configure",
  });
}

async function setupInstallationUnlocked({ installRoot, port = 4318 }) {
  const prepared = await prepareRuntimeConfigurationUpdate(installRoot);
  const configuration = validateRuntimeConfiguration({
    schemaVersion: RUNTIME_CONFIG_SCHEMA_V4,
    mode: "simple",
    control: { port: parsePort(port) },
    network: { inheritProxyEnvironment: false },
  }, {
    exitCode: 2,
    code: "LIFECYCLE_RUNTIME_CONFIG_INVALID",
  });
  return bindRuntimeConfiguration({
    ...prepared,
    configuration,
    command: "setup",
  });
}

async function prepareRuntimeConfigurationUpdate(installRoot) {
  const verified = await verifyInstallation({ installRoot });
  const root = path.dirname(path.dirname(verified.releaseRoot));
  const statePath = path.join(root, "lifecycle-state.json");
  const state = await readLifecycleState(statePath);
  if (state) {
    if (state.status !== "running") {
      throw lifecycleError(14, "LIFECYCLE_STATE_RECOVERY_REQUIRED", "The lifecycle state requires recovery.");
    }
    if (isProcessAlive(state.pid)) {
      throw lifecycleError(11, "LIFECYCLE_RUNNING_CONFIGURATION_CONFLICT", "Configuration requires the service to be stopped.");
    }
    await rm(statePath, { force: true });
  }
  return Object.freeze({ verified, root });
}

async function bindRuntimeConfiguration({ verified, root, configuration, command }) {
  const configDigest = sha256(canonicalJson(configuration));
  const instanceRoot = path.join(root, "instance");
  const configRoot = path.join(instanceRoot, "config");
  const receiptsRoot = path.join(configRoot, "receipts");
  await ensureRealDirectory(instanceRoot, { create: true, parentRoot: root });
  await ensureRealDirectory(configRoot, { create: true, parentRoot: instanceRoot });
  await ensureRealDirectory(receiptsRoot, { create: true, parentRoot: configRoot });
  const receipt = createRuntimeConfigurationReceipt({
    configSchemaVersion: configuration.schemaVersion,
    configDigest,
    releaseDigest: verified.pointer.releaseDigest,
  });
  const receiptDigest = sha256(canonicalJson(receipt));
  const receiptFilename = `${receiptDigest}.json`;
  const receiptPath = path.join(receiptsRoot, receiptFilename);
  const receiptExisted = await pathExists(receiptPath);
  if (receiptExisted) {
    const existingReceipt = await readSafeJsonFile(receiptPath, {
      exitCode: 12,
      code: "LIFECYCLE_RUNTIME_CONFIG_RECEIPT_DRIFT",
    });
    if (canonicalJson(existingReceipt) !== canonicalJson(receipt)) {
      throw lifecycleError(12, "LIFECYCLE_RUNTIME_CONFIG_RECEIPT_DRIFT", "The runtime configuration receipt failed integrity verification.");
    }
  } else {
    await writeJsonAtomic(receiptsRoot, receiptFilename, receipt);
  }
  const configPath = path.join(configRoot, "intranet-runtime.json");
  let currentConfiguration = null;
  if (await pathExists(configPath)) {
    currentConfiguration = validateRuntimeConfiguration(await readSafeJsonFile(configPath, {
      exitCode: 14,
      code: "LIFECYCLE_RUNTIME_CONFIG_RECOVERY_REQUIRED",
    }), {
      exitCode: 14,
      code: "LIFECYCLE_RUNTIME_CONFIG_RECOVERY_REQUIRED",
    });
  }
  if (currentConfiguration
    && sha256(canonicalJson(currentConfiguration)) === configDigest
    && receiptExisted) {
    return Object.freeze({
      status: "NOOP",
      command,
      pointer: verified.pointer,
      configDigest,
      receiptDigest,
    });
  }
  await writeJsonAtomic(configRoot, "intranet-runtime.json", configuration);
  return Object.freeze({
    status: "PASS",
    command,
    pointer: verified.pointer,
    configDigest,
    receiptDigest,
  });
}

export async function backupInstallation({ installRoot, backupRoot }) {
  const root = await inspectInstalledRoot(installRoot);
  const destination = requireAbsoluteRootPath(backupRoot, "BACKUP_ROOT");
  assertDisjointRoots(root, destination);
  return withLifecycleLock(root, "backup", () => backupInstallationUnlocked({
    installRoot: root,
    backupRoot: destination,
  }));
}

async function backupInstallationUnlocked({ installRoot, backupRoot }) {
  const verified = await verifyInstallation({ installRoot });
  const root = path.dirname(path.dirname(verified.releaseRoot));
  await requireStoppedLifecycle(root);
  await readBoundRuntimeConfiguration({ root, pointer: verified.pointer });
  const installedReleases = await listInstalledReleaseIdentities(root);
  await ensureLifecycleOutputRoot(backupRoot, "BACKUP_ROOT");
  const stageRoot = path.join(
    backupRoot,
    `.intranet-backup-stage-${process.pid}-${randomUUID()}`,
  );
  let stageBinding = null;
  try {
    stageBinding = await createBoundDirectory(stageRoot);
    const snapshot = await snapshotManagedState({ root, stageRoot });
    const manifest = Object.freeze({
      schemaVersion: BACKUP_SCHEMA,
      product: verified.pointer.product,
      currentReleaseDigest: verified.pointer.releaseDigest,
      mutableDirectories: snapshot.directories,
      mutableFiles: snapshot.files,
      installedReleases,
    });
    const manifestBytes = Buffer.from(`${canonicalJson(manifest)}\n`, "utf8");
    const backupId = sha256(manifestBytes);
    await writeFile(path.join(stageRoot, "backup.json"), manifestBytes, { flag: "wx" });
    const receipt = createBackupReceipt({ backupId, manifest });
    const receiptDigest = sha256(canonicalJson(receipt));
    const receiptRelativePath = `receipts/${receiptDigest}.json`;
    const stageReceiptsRoot = path.join(stageRoot, "receipts");
    await mkdir(stageReceiptsRoot, { recursive: false });
    await writeFile(
      path.join(stageReceiptsRoot, `${receiptDigest}.json`),
      `${canonicalJson(receipt)}\n`,
      { encoding: "utf8", flag: "wx" },
    );
    let sourceMatches = false;
    try {
      sourceMatches = await managedStateMatchesManifest(root, manifest);
    } catch (error) {
      if (error?.code === DIRECTORY_RECOVERY_CODE) throw error;
      throw lifecycleError(13, "LIFECYCLE_BACKUP_SOURCE_UNSTABLE", "Managed state changed during backup.", error);
    }
    if (!sourceMatches) {
      throw lifecycleError(13, "LIFECYCLE_BACKUP_SOURCE_UNSTABLE", "Managed state changed during backup.");
    }
    await verifyBackupIntegrity(stageRoot, { expectedBackupId: backupId, allowStagingName: true });
    if (process.env.INTRANET_LIFECYCLE_FAULT_POINT === "backup-before-publish") {
      throw lifecycleError(15, "LIFECYCLE_FAULT_INJECTED", "A lifecycle backup fault was injected.");
    }
    if (process.env.INTRANET_LIFECYCLE_FAULT_POINT === "backup-stage-rebind-before-cleanup") {
      throw lifecycleError(15, "LIFECYCLE_FAULT_INJECTED", "A lifecycle backup fault was injected.");
    }
    const backupPath = path.join(backupRoot, backupId);
    if (await pathExists(backupPath)) {
      await verifyBackupIntegrity(backupPath, { expectedBackupId: backupId });
      return Object.freeze({
        status: "NOOP",
        command: "backup",
        pointer: verified.pointer,
        backupId,
        backupPath,
        backupReceiptPath: path.join(backupPath, ...receiptRelativePath.split("/")),
      });
    }
    try {
      await rename(stageRoot, backupPath);
      stageBinding = null;
    } catch (error) {
      if (!await pathExists(backupPath)) throw error;
      await verifyBackupIntegrity(backupPath, { expectedBackupId: backupId });
    }
    const published = await verifyBackupIntegrity(backupPath, { expectedBackupId: backupId });
    return Object.freeze({
      status: "PASS",
      command: "backup",
      pointer: verified.pointer,
      backupId,
      backupPath,
      backupReceiptPath: published.receiptPath,
    });
  } finally {
    if (stageBinding) {
      await removeBoundDirectory(stageBinding, {
        faultPoint: "backup-stage-rebind-before-cleanup",
      });
    }
  }
}

async function snapshotManagedState({ root, stageRoot }) {
  const stateRoot = path.join(stageRoot, "state");
  await mkdir(stateRoot, { recursive: false });
  const files = [];
  const directories = [];
  const windowsKeys = new Set();
  await snapshotManagedFile({
    root,
    relativePath: "current-release.json",
    stateRoot,
    files,
    windowsKeys,
  });
  await snapshotManagedDirectory({
    root,
    relativePath: "instance",
    stateRoot,
    files,
    directories,
    windowsKeys,
  });
  files.sort((left, right) => compareUtf8(left.path, right.path));
  directories.sort(compareUtf8);
  return Object.freeze({
    files: Object.freeze(files),
    directories: Object.freeze(directories),
  });
}

async function snapshotManagedDirectory({
  root,
  relativePath,
  stateRoot,
  files,
  directories,
  windowsKeys,
}) {
  validateManagedRelativePath(relativePath, windowsKeys);
  const absolutePath = path.join(root, ...relativePath.split("/"));
  await inspectSecureDirectoryWithin(root, absolutePath, "LIFECYCLE_BACKUP_SOURCE_UNSAFE");
  directories.push(relativePath);
  await mkdir(path.join(stateRoot, ...relativePath.split("/")), { recursive: false });
  const entries = await readdir(absolutePath, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name, "en"));
  for (const entry of entries) {
    const childRelativePath = `${relativePath}/${entry.name}`;
    if (TRANSIENT_MANAGED_PATHS.has(childRelativePath)) {
      await inspectTransientManagedEntry(root, childRelativePath);
      continue;
    }
    if (entry.isDirectory()) {
      await snapshotManagedDirectory({
        root,
        relativePath: childRelativePath,
        stateRoot,
        files,
        directories,
        windowsKeys,
      });
      continue;
    }
    if (!entry.isFile() || entry.isSymbolicLink()) {
      throw lifecycleError(12, "LIFECYCLE_BACKUP_SOURCE_UNSAFE", "Managed state contains a non-regular entry.");
    }
    await snapshotManagedFile({
      root,
      relativePath: childRelativePath,
      stateRoot,
      files,
      windowsKeys,
    });
  }
}

async function snapshotManagedFile({ root, relativePath, stateRoot, files, windowsKeys }) {
  validateManagedRelativePath(relativePath, windowsKeys);
  const absolutePath = path.join(root, ...relativePath.split("/"));
  const bytes = await readStableFileBytes(absolutePath, {
    exitCode: 12,
    code: "LIFECYCLE_BACKUP_SOURCE_UNSAFE",
  });
  const target = path.join(stateRoot, ...relativePath.split("/"));
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes, { flag: "wx" });
  files.push(Object.freeze({
    path: relativePath,
    sha256: sha256(bytes),
    size: bytes.length,
  }));
}

async function inspectTransientManagedEntry(root, relativePath) {
  const absolutePath = path.join(root, ...relativePath.split("/"));
  let stats;
  try {
    stats = await lstat(absolutePath);
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
  if (!stats.isFile()
    || stats.isSymbolicLink()
    || stats.nlink !== 1
    || !pathsEqual(await realpath(absolutePath), absolutePath)
    || !isInside(root, absolutePath)) {
    throw lifecycleError(12, "LIFECYCLE_BACKUP_SOURCE_UNSAFE", "A transient managed-state entry is unsafe.");
  }
}

function validateManagedRelativePath(relativePath, windowsKeys) {
  const normalized = normalizeRelativePath(relativePath);
  const key = windowsPathKey(normalized);
  if (windowsKeys.has(key)) {
    throw lifecycleError(12, "LIFECYCLE_WINDOWS_PATH_COLLISION", "Managed-state paths collide under Windows name semantics.");
  }
  windowsKeys.add(key);
}

async function inspectSecureDirectoryWithin(root, directory, code) {
  let stats;
  try {
    stats = await lstat(directory);
  } catch (error) {
    throw lifecycleError(12, code, "A managed directory is unavailable.", error);
  }
  if (!stats.isDirectory()
    || stats.isSymbolicLink()
    || !pathsEqual(await realpath(directory), directory)
    || (!pathsEqual(root, directory) && !isInside(root, directory))) {
    throw lifecycleError(12, code, "A managed directory is unsafe.");
  }
}

async function listInstalledReleaseIdentities(root) {
  const releasesRoot = path.join(root, "releases");
  await inspectSecureDirectoryWithin(root, releasesRoot, "LIFECYCLE_INSTALLED_RELEASE_DRIFT");
  const entries = await readdir(releasesRoot, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name, "en"));
  const releases = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || !SHA256_PATTERN.test(entry.name)) {
      throw lifecycleError(12, "LIFECYCLE_INSTALLED_RELEASE_DRIFT", "An installed release entry is unsafe.");
    }
    const releaseRoot = path.join(releasesRoot, entry.name);
    const release = await verifyPayloadRoot(releaseRoot);
    if (release.releaseDigest !== entry.name) {
      throw lifecycleError(12, "LIFECYCLE_INSTALLED_RELEASE_DRIFT", "An installed release identity drifted.");
    }
    releases.push(Object.freeze({
      releaseDigest: release.releaseDigest,
      payloadManifestSha256: release.payloadManifestSha256,
      purityDigest: release.manifest.purityDigest,
      product: release.manifest.product,
    }));
  }
  return Object.freeze(releases);
}

function createBackupReceipt({ backupId, manifest }) {
  const currentRelease = manifest.installedReleases.find(
    (entry) => entry.releaseDigest === manifest.currentReleaseDigest,
  );
  return Object.freeze({
    schemaVersion: BACKUP_RECEIPT_SCHEMA,
    backupId,
    manifestSha256: backupId,
    currentReleaseDigest: manifest.currentReleaseDigest,
    currentPurityDigest: currentRelease.purityDigest,
    mutableFileCount: manifest.mutableFiles.length,
    installedReleaseCount: manifest.installedReleases.length,
  });
}

export async function restoreInstallation({ installRoot, backupPath }) {
  const root = await inspectInstalledRoot(installRoot);
  const source = requireAbsoluteRootPath(backupPath, "BACKUP_PATH");
  assertDisjointRoots(root, source);
  return withLifecycleLock(root, "restore", () => restoreInstallationUnlocked({
    installRoot: root,
    backupPath: source,
  }));
}

async function restoreInstallationUnlocked({ installRoot, backupPath }) {
  const verified = await verifyInstallation({ installRoot });
  const root = path.dirname(path.dirname(verified.releaseRoot));
  await requireStoppedLifecycle(root);
  const backup = await verifyBackupForRestore(backupPath);
  await verifyBackupApplicability({ root, backup });
  const currentInstanceExists = await inspectRestorableCurrentInstance(root);
  const stageRoot = path.join(root, `.intranet-restore-stage-${process.pid}-${randomUUID()}`);
  const previousRoot = path.join(root, `.intranet-restore-previous-${process.pid}-${randomUUID()}`);
  let preserveRecoveryArtifacts = false;
  let stageBinding = null;
  let previousBinding = null;
  try {
    stageBinding = await createBoundDirectory(stageRoot);
    await materializeRestoreStage({ backup, stageRoot });
    const stagedInstanceBinding = await bindDirectoryIdentity(path.join(stageRoot, "instance"));
    if (process.env.INTRANET_LIFECYCLE_FAULT_POINT === "restore-stage-rebind-before-cleanup") {
      throw lifecycleError(15, "LIFECYCLE_FAULT_INJECTED", "A lifecycle restore fault was injected.");
    }
    await verifyBackupIntegrity(backup.backupRoot, { expectedBackupId: backup.backupId });
    const restoredPointer = await readCurrentPointer(stageRoot);
    const receipt = createRestoreReceipt({ root, backup, restoredPointer });
    const existingMatches = currentInstanceExists
      && await managedStateMatchesManifest(root, backup.manifest);
    if (existingMatches) {
      const receiptPath = await ensureLifecycleReceipt(root, "restore", receipt);
      return Object.freeze({
        status: "NOOP",
        command: "restore",
        pointer: restoredPointer,
        backupId: backup.backupId,
        backupPath: backup.backupRoot,
        restoreReceiptPath: receiptPath,
      });
    }
    previousBinding = await createBoundDirectory(previousRoot);
    const switchState = {
      previousInstance: false,
      previousPointer: false,
      publishedInstance: false,
      publishedInstanceBinding: null,
      publishedPointer: false,
    };
    try {
      if (currentInstanceExists) {
        await rename(path.join(root, "instance"), path.join(previousRoot, "instance"));
        switchState.previousInstance = true;
      }
      await rename(path.join(root, "current-release.json"), path.join(previousRoot, "current-release.json"));
      switchState.previousPointer = true;
      await rename(path.join(stageRoot, "instance"), path.join(root, "instance"));
      switchState.publishedInstance = true;
      switchState.publishedInstanceBinding = await moveDirectoryBinding(
        stagedInstanceBinding,
        path.join(root, "instance"),
      );
      if (process.env.INTRANET_LIFECYCLE_FAULT_POINT === "restore-after-instance-switch") {
        throw lifecycleError(15, "LIFECYCLE_FAULT_INJECTED", "A lifecycle restore fault was injected.");
      }
      if (process.env.INTRANET_LIFECYCLE_FAULT_POINT === "restore-published-instance-rebind-before-rollback") {
        throw lifecycleError(15, "LIFECYCLE_FAULT_INJECTED", "A lifecycle restore fault was injected.");
      }
      await rename(path.join(stageRoot, "current-release.json"), path.join(root, "current-release.json"));
      switchState.publishedPointer = true;
      if (process.env.INTRANET_LIFECYCLE_FAULT_POINT === "restore-after-pointer-switch") {
        throw lifecycleError(15, "LIFECYCLE_FAULT_INJECTED", "A lifecycle restore fault was injected.");
      }
      const restored = await verifyInstallation({ installRoot: root });
      await readBoundRuntimeConfiguration({ root, pointer: restored.pointer });
      if (!await managedStateMatchesManifest(root, backup.manifest)) {
        throw lifecycleError(13, "LIFECYCLE_RESTORE_INTEGRITY_FAILURE", "The restored managed state failed verification.");
      }
      const receiptPath = await ensureLifecycleReceipt(root, "restore", receipt);
      await removeBoundDirectory(previousBinding);
      previousBinding = null;
      return Object.freeze({
        status: "PASS",
        command: "restore",
        pointer: restored.pointer,
        backupId: backup.backupId,
        backupPath: backup.backupRoot,
        restoreReceiptPath: receiptPath,
      });
    } catch (error) {
      try {
        await rollBackRestoreSwitch({ root, previousRoot, switchState });
      } catch (recoveryError) {
        preserveRecoveryArtifacts = true;
        throw lifecycleError(
          14,
          "LIFECYCLE_RESTORE_RECOVERY_REQUIRED",
          "The failed restore could not return to its previous state.",
          recoveryError,
        );
      }
      throw error;
    }
  } finally {
    if (!preserveRecoveryArtifacts) {
      if (stageBinding) {
        await removeBoundDirectory(stageBinding, {
          faultPoint: "restore-stage-rebind-before-cleanup",
        });
      }
      if (previousBinding) await removeBoundDirectory(previousBinding);
    }
  }
}

async function inspectRestorableCurrentInstance(root) {
  const instanceRoot = path.join(root, "instance");
  let stats;
  try {
    stats = await lstat(instanceRoot);
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
  if (!stats.isDirectory()
    || stats.isSymbolicLink()
    || !pathsEqual(await realpath(instanceRoot), instanceRoot)
    || !isInside(root, instanceRoot)) {
    throw lifecycleError(14, "LIFECYCLE_RESTORE_RECOVERY_REQUIRED", "The current instance path is unsafe.");
  }
  return true;
}

async function verifyBackupForRestore(backupPath) {
  return verifyBackupIntegrity(backupPath);
}

async function verifyBackupIntegrity(backupPath, options) {
  try {
    return await verifyBackupRoot(backupPath, options);
  } catch (error) {
    if (error?.exitCode === 13 && error?.code === "LIFECYCLE_BACKUP_INTEGRITY_FAILURE") throw error;
    throw lifecycleError(
      13,
      "LIFECYCLE_BACKUP_INTEGRITY_FAILURE",
      "The backup failed integrity verification.",
      error,
    );
  }
}

async function verifyBackupApplicability({ root, backup }) {
  try {
    const stateRoot = path.join(backup.backupRoot, "state");
    const pointer = await readCurrentPointer(stateRoot);
    if (pointer.releaseDigest !== backup.manifest.currentReleaseDigest
      || canonicalJson(pointer.product) !== canonicalJson(backup.manifest.product)) {
      throw lifecycleError(13, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "The backup pointer identity is invalid.");
    }
    await readBoundRuntimeConfiguration({ root: stateRoot, pointer });
    for (const expected of backup.manifest.installedReleases) {
      const releaseRoot = path.join(root, "releases", expected.releaseDigest);
      const observed = await verifyPayloadRoot(releaseRoot);
      if (observed.releaseDigest !== expected.releaseDigest
        || observed.payloadManifestSha256 !== expected.payloadManifestSha256
        || observed.manifest.purityDigest !== expected.purityDigest
        || canonicalJson(observed.manifest.product) !== canonicalJson(expected.product)) {
        throw lifecycleError(13, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "An applicable installed release identity drifted.");
      }
    }
  } catch (error) {
    if (error?.exitCode === 13 && error?.code === "LIFECYCLE_BACKUP_INTEGRITY_FAILURE") throw error;
    throw lifecycleError(
      13,
      "LIFECYCLE_BACKUP_INTEGRITY_FAILURE",
      "The backup is not applicable to the installed releases.",
      error,
    );
  }
}

async function materializeRestoreStage({ backup, stageRoot }) {
  for (const relativePath of backup.manifest.mutableDirectories) {
    await mkdir(path.join(stageRoot, ...relativePath.split("/")), { recursive: true });
  }
  for (const file of backup.manifest.mutableFiles) {
    const source = path.join(backup.backupRoot, "state", ...file.path.split("/"));
    const bytes = await readStableFileBytes(source, {
      exitCode: 13,
      code: "LIFECYCLE_BACKUP_INTEGRITY_FAILURE",
    });
    if (bytes.length !== file.size || sha256(bytes) !== file.sha256) {
      throw lifecycleError(13, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "A backup file changed during restore staging.");
    }
    const target = path.join(stageRoot, ...file.path.split("/"));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, bytes, { flag: "wx" });
  }
  if (!await managedStateMatchesManifest(stageRoot, backup.manifest)) {
    throw lifecycleError(13, "LIFECYCLE_RESTORE_INTEGRITY_FAILURE", "The staged restore failed verification.");
  }
  const pointer = await readCurrentPointer(stageRoot);
  if (pointer.releaseDigest !== backup.manifest.currentReleaseDigest
    || canonicalJson(pointer.product) !== canonicalJson(backup.manifest.product)) {
    throw lifecycleError(13, "LIFECYCLE_RESTORE_INTEGRITY_FAILURE", "The staged restore pointer is invalid.");
  }
  await readBoundRuntimeConfiguration({ root: stageRoot, pointer }).catch((error) => {
    throw lifecycleError(13, "LIFECYCLE_RESTORE_INTEGRITY_FAILURE", "The staged configuration binding is invalid.", error);
  });
}

async function managedStateMatchesManifest(root, manifest) {
  const comparisonRoot = path.join(root, `.intranet-state-check-${process.pid}-${randomUUID()}`);
  let comparisonBinding = null;
  try {
    comparisonBinding = await createBoundDirectory(comparisonRoot);
    const observed = await snapshotManagedState({ root, stageRoot: comparisonRoot });
    return canonicalJson(observed.directories) === canonicalJson(manifest.mutableDirectories)
      && canonicalJson(observed.files) === canonicalJson(manifest.mutableFiles);
  } finally {
    if (comparisonBinding) {
      await removeBoundDirectory(comparisonBinding, {
        faultPoint: "comparison-rebind-before-cleanup",
        quarantineFaultPoint: "comparison-quarantine-rebind-before-delete",
      });
    }
  }
}

function createRestoreReceipt({ root, backup, restoredPointer }) {
  return Object.freeze({
    schemaVersion: RESTORE_RECEIPT_SCHEMA,
    backupId: backup.backupId,
    backupManifestSha256: backup.backupId,
    restoredReleaseDigest: restoredPointer.releaseDigest,
    purityDigest: restoredPointer.purityDigest,
    instanceId: createRuntimeIdentity(restoredPointer, root).instanceId,
  });
}

async function rollBackRestoreSwitch({ root, previousRoot, switchState }) {
  if (switchState.publishedPointer) {
    await rm(path.join(root, "current-release.json"), { force: false });
  }
  if (switchState.publishedInstance) {
    await removeBoundDirectory(switchState.publishedInstanceBinding, {
      faultPoint: "restore-published-instance-rebind-before-rollback",
    });
  }
  if (switchState.previousInstance) {
    await rename(path.join(previousRoot, "instance"), path.join(root, "instance"));
  }
  if (switchState.previousPointer) {
    await rename(path.join(previousRoot, "current-release.json"), path.join(root, "current-release.json"));
  }
  await verifyInstallation({ installRoot: root });
}

export async function rollbackInstallation({ installRoot, releaseId }) {
  const root = await inspectInstalledRoot(installRoot);
  const releaseDigest = requireReleaseDigest(releaseId);
  return withLifecycleLock(root, "rollback", () => rollbackInstallationUnlocked({
    installRoot: root,
    releaseDigest,
  }));
}

async function rollbackInstallationUnlocked({ installRoot, releaseDigest }) {
  const verified = await verifyInstallation({ installRoot });
  const root = path.dirname(path.dirname(verified.releaseRoot));
  await requireStoppedLifecycle(root);
  let target;
  try {
    target = await verifyPayloadRoot(path.join(root, "releases", releaseDigest));
  } catch (error) {
    throw lifecycleError(12, "LIFECYCLE_ROLLBACK_RELEASE_INVALID", "The rollback release failed integrity verification.", error);
  }
  if (target.releaseDigest !== releaseDigest) {
    throw lifecycleError(12, "LIFECYCLE_ROLLBACK_RELEASE_INVALID", "The rollback release identity is invalid.");
  }
  const targetPointer = createPointer(target);
  const receipt = createRollbackReceipt({ root, pointer: targetPointer });
  const releasePath = path.join(root, "releases", releaseDigest);
  if (canonicalJson(targetPointer) === canonicalJson(verified.pointer)) {
    const receiptPath = await ensureLifecycleReceipt(root, "rollback", receipt);
    return Object.freeze({
      status: "NOOP",
      command: "rollback",
      pointer: targetPointer,
      releasePath,
      rollbackReceiptPath: receiptPath,
    });
  }
  let pointerPublished = false;
  try {
    await writeJsonAtomic(root, "current-release.json", targetPointer);
    pointerPublished = true;
    if (process.env.INTRANET_LIFECYCLE_FAULT_POINT === "rollback-after-pointer-publish") {
      throw lifecycleError(15, "LIFECYCLE_FAULT_INJECTED", "A lifecycle rollback fault was injected.");
    }
    const switched = await verifyInstallation({ installRoot: root });
    if (canonicalJson(switched.pointer) !== canonicalJson(targetPointer)) {
      throw lifecycleError(14, "LIFECYCLE_ROLLBACK_RECOVERY_REQUIRED", "The rollback pointer failed verification.");
    }
    const receiptPath = await ensureLifecycleReceipt(root, "rollback", receipt);
    return Object.freeze({
      status: "PASS",
      command: "rollback",
      pointer: targetPointer,
      releasePath,
      rollbackReceiptPath: receiptPath,
    });
  } catch (error) {
    if (pointerPublished) {
      try {
        await writeJsonAtomic(root, "current-release.json", verified.pointer);
        const recovered = await verifyInstallation({ installRoot: root });
        if (canonicalJson(recovered.pointer) !== canonicalJson(verified.pointer)) throw new Error("pointer drift");
      } catch (recoveryError) {
        throw lifecycleError(
          14,
          "LIFECYCLE_ROLLBACK_RECOVERY_REQUIRED",
          "The failed rollback could not restore the previous pointer.",
          recoveryError,
        );
      }
    }
    throw error;
  }
}

function requireReleaseDigest(value) {
  if (typeof value !== "string" || !SHA256_PATTERN.test(value)) {
    throw lifecycleError(2, "LIFECYCLE_RELEASE_ID_INVALID", "release_id must be an exact lowercase SHA-256 digest.");
  }
  return value;
}

function createRollbackReceipt({ root, pointer }) {
  return Object.freeze({
    schemaVersion: ROLLBACK_RECEIPT_SCHEMA,
    releaseDigest: pointer.releaseDigest,
    payloadManifestSha256: pointer.payloadManifestSha256,
    purityDigest: pointer.purityDigest,
    product: pointer.product,
    instanceId: createRuntimeIdentity(pointer, root).instanceId,
  });
}

async function ensureLifecycleReceipt(root, category, receipt) {
  let current = root;
  for (const segment of ["receipts", category]) {
    validateWindowsPathSegment(segment);
    const next = path.join(current, segment);
    await ensureRealDirectory(next, { create: true, parentRoot: current });
    current = next;
  }
  const receiptDigest = sha256(canonicalJson(receipt));
  const filename = `${receiptDigest}.json`;
  const receiptPath = path.join(current, filename);
  if (await pathExists(receiptPath)) {
    const observed = await readSafeJsonFile(receiptPath, {
      exitCode: 12,
      code: "LIFECYCLE_RECEIPT_INTEGRITY_FAILURE",
    });
    if (canonicalJson(observed) !== canonicalJson(receipt)) {
      throw lifecycleError(12, "LIFECYCLE_RECEIPT_INTEGRITY_FAILURE", "A lifecycle receipt failed verification.");
    }
  } else {
    await writeJsonAtomic(current, filename, receipt);
  }
  return receiptPath;
}

export async function doctorInstallation({ installRoot, scope }) {
  if (scope !== "Platform") {
    throw lifecycleError(2, "LIFECYCLE_DOCTOR_SCOPE_INVALID", "The doctor scope is invalid.");
  }
  try {
    const verified = await verifyInstallation({ installRoot });
    await verifyPlatformRuntime(verified.releaseRoot);
    const root = path.dirname(path.dirname(verified.releaseRoot));
    const configPath = path.join(root, "instance", "config", "intranet-runtime.json");
    if (!await pathExists(configPath)) {
      throw platformReadinessError(
        10,
        "LIFECYCLE_PLATFORM_NOT_CONFIGURED",
        "Platform runtime configuration is not ready.",
      );
    }
    const configuration = validateRuntimeConfiguration(await readSafeJsonFile(configPath, {
      exitCode: 12,
      code: "LIFECYCLE_RUNTIME_CONFIG_DRIFT",
    }), {
      exitCode: 12,
      code: "LIFECYCLE_RUNTIME_CONFIG_DRIFT",
    });
    const configDigest = sha256(canonicalJson(configuration));
    const expectedReceipt = createRuntimeConfigurationReceipt({
      configSchemaVersion: configuration.schemaVersion,
      configDigest,
      releaseDigest: verified.pointer.releaseDigest,
    });
    const receiptDigest = sha256(canonicalJson(expectedReceipt));
    const receiptPath = path.join(
      root,
      "instance",
      "config",
      "receipts",
      `${receiptDigest}.json`,
    );
    const observedReceipt = await readSafeJsonFile(receiptPath, {
      exitCode: 12,
      code: "LIFECYCLE_RUNTIME_CONFIG_RECEIPT_DRIFT",
    });
    if (canonicalJson(observedReceipt) !== canonicalJson(expectedReceipt)) {
      throw lifecycleError(12, "LIFECYCLE_RUNTIME_CONFIG_RECEIPT_DRIFT", "The runtime configuration receipt failed integrity verification.");
    }
    const observedReceiptDigest = sha256(canonicalJson(observedReceipt));
    if (observedReceiptDigest !== receiptDigest) {
      throw lifecycleError(12, "LIFECYCLE_RUNTIME_CONFIG_RECEIPT_DRIFT", "The runtime configuration receipt digest failed verification.");
    }
    const lifecycleStatus = await verifyPlatformLifecycleConsistency({
      root,
      pointer: verified.pointer,
      configuration,
    });
    return Object.freeze({
      status: "PASS",
      command: "doctor",
      pointer: verified.pointer,
      scope: "Platform",
      ready: true,
      configDigest,
      receiptDigest: observedReceiptDigest,
      lifecycleStatus,
    });
  } catch (error) {
    if (error?.scope === "Platform") throw error;
    if (Number.isInteger(error?.exitCode)) {
      error.scope = "Platform";
      error.ready = false;
      throw error;
    }
    throw platformReadinessError(15, "LIFECYCLE_INTERNAL_ERROR", "Platform readiness verification failed.", error);
  }
}

function createRuntimeConfigurationReceipt({ configSchemaVersion, configDigest, releaseDigest }) {
  return Object.freeze({
    schemaVersion: RUNTIME_CONFIG_RECEIPT_SCHEMA,
    configSchemaVersion,
    configDigest,
    releaseDigest,
  });
}

async function readBoundRuntimeConfiguration({ root, pointer }) {
  const configPath = path.join(root, "instance", "config", "intranet-runtime.json");
  if (!await pathExists(configPath)) {
    throw lifecycleError(10, "LIFECYCLE_PLATFORM_NOT_CONFIGURED", "Platform runtime configuration is not ready.");
  }
  const configuration = validateRuntimeConfiguration(await readSafeJsonFile(configPath, {
    exitCode: 12,
    code: "LIFECYCLE_RUNTIME_CONFIG_DRIFT",
  }), {
    exitCode: 12,
    code: "LIFECYCLE_RUNTIME_CONFIG_DRIFT",
  });
  const configDigest = sha256(canonicalJson(configuration));
  const expectedReceipt = createRuntimeConfigurationReceipt({
    configSchemaVersion: configuration.schemaVersion,
    configDigest,
    releaseDigest: pointer.releaseDigest,
  });
  const receiptDigest = sha256(canonicalJson(expectedReceipt));
  const receiptPath = path.join(
    root,
    "instance",
    "config",
    "receipts",
    `${receiptDigest}.json`,
  );
  const observedReceipt = await readSafeJsonFile(receiptPath, {
    exitCode: 12,
    code: "LIFECYCLE_RUNTIME_CONFIG_RECEIPT_DRIFT",
  });
  if (canonicalJson(observedReceipt) !== canonicalJson(expectedReceipt)
    || sha256(canonicalJson(observedReceipt)) !== receiptDigest) {
    throw lifecycleError(12, "LIFECYCLE_RUNTIME_CONFIG_RECEIPT_DRIFT", "The runtime configuration receipt failed integrity verification.");
  }
  return Object.freeze({ configuration, configDigest, receiptDigest });
}

async function verifyPlatformLifecycleConsistency({ root, pointer, configuration }) {
  const state = await readLifecycleState(path.join(root, "lifecycle-state.json"));
  if (!state) return "stopped";
  const identity = createRuntimeIdentity(pointer, root);
  if (state.status !== "running"
    || state.releaseDigest !== pointer.releaseDigest
    || state.releaseId !== identity.releaseId
    || state.instanceId !== identity.instanceId
    || state.releasePath !== pointer.releasePath
    || canonicalJson(state.product) !== canonicalJson(pointer.product)
    || state.port !== configuration.control.port
    || !isProcessAlive(state.pid)) {
    throw lifecycleError(14, "LIFECYCLE_PLATFORM_STATE_INCONSISTENT", "The Platform lifecycle and PID state are inconsistent.");
  }
  const health = await readHealth(state.port, 500).catch(() => null);
  if (!health || !healthMatches({ health, identity, pid: state.pid })) {
    throw lifecycleError(14, "LIFECYCLE_PLATFORM_STATE_INCONSISTENT", "The Platform lifecycle, PID, and health identity are inconsistent.");
  }
  return "running";
}

async function verifyPlatformRuntime(releaseRoot) {
  for (const relativePath of PLATFORM_RUNTIME_FILES) {
    const absolutePath = path.join(releaseRoot, ...relativePath.split("/"));
    let stats;
    try {
      stats = await lstat(absolutePath);
    } catch (error) {
      throw lifecycleError(12, "LIFECYCLE_PLATFORM_RUNTIME_DRIFT", "A required platform runtime file is missing.", error);
    }
    if (!stats.isFile()
      || stats.isSymbolicLink()
      || !pathsEqual(await realpath(absolutePath), absolutePath)
      || !isInside(releaseRoot, absolutePath)) {
      throw lifecycleError(12, "LIFECYCLE_PLATFORM_RUNTIME_DRIFT", "A required platform runtime file is unsafe.");
    }
  }
  for (const relativePath of PLATFORM_BROWSER_ROOTS) {
    const absolutePath = path.join(releaseRoot, ...relativePath.split("/"));
    try {
      await ensureRealDirectory(absolutePath, { create: false });
    } catch (error) {
      if (error?.exitCode === 12) throw error;
      throw lifecycleError(12, "LIFECYCLE_PLATFORM_RUNTIME_DRIFT", "A required platform browser root is missing.", error);
    }
    if (!isInside(releaseRoot, absolutePath)) {
      throw lifecycleError(12, "LIFECYCLE_PLATFORM_RUNTIME_DRIFT", "A required platform browser root is unsafe.");
    }
  }
}

async function readRuntimeConfigurationInput(configFile) {
  const filename = requireAbsoluteFilePath(configFile, "CONFIG_FILE");
  const value = await readSafeJsonFile(filename, {
    exitCode: 2,
    code: "LIFECYCLE_RUNTIME_CONFIG_INVALID",
  });
  return validateRuntimeConfiguration(value, {
    exitCode: 2,
    code: "LIFECYCLE_RUNTIME_CONFIG_INVALID",
  });
}

function validateRuntimeConfiguration(value, { exitCode, code }) {
  const invalid = () => {
    throw lifecycleError(exitCode, code, "The runtime configuration contract is invalid.");
  };
  if (!isPlainObject(value)) invalid();
  if (!isPlainObject(value.control)
    || !hasExactKeys(value.control, ["port"])
    || !Number.isInteger(value.control.port)
    || value.control.port < 1
    || value.control.port > 65_535) invalid();
  if (value.schemaVersion === RUNTIME_CONFIG_SCHEMA_V3) {
    if (!hasExactKeys(value, ["schemaVersion", "mode", "control"])
      || value.mode !== "simple") invalid();
    return Object.freeze({
      schemaVersion: RUNTIME_CONFIG_SCHEMA_V3,
      mode: "simple",
      control: Object.freeze({ port: value.control.port }),
    });
  }
  if (value.schemaVersion === RUNTIME_CONFIG_SCHEMA_V4) {
    if (!hasExactKeys(value, ["schemaVersion", "mode", "control", "network"])
      || value.mode !== "simple"
      || !isPlainObject(value.network)
      || !hasExactKeys(value.network, ["inheritProxyEnvironment"])
      || typeof value.network.inheritProxyEnvironment !== "boolean") invalid();
    return Object.freeze({
      schemaVersion: RUNTIME_CONFIG_SCHEMA_V4,
      mode: "simple",
      control: Object.freeze({ port: value.control.port }),
      network: Object.freeze({
        inheritProxyEnvironment: value.network.inheritProxyEnvironment,
      }),
    });
  }
  if (!hasExactKeys(value, [
    "schemaVersion",
    "control",
    "environmentReferences",
  ]) || ![RUNTIME_CONFIG_SCHEMA_V1, RUNTIME_CONFIG_SCHEMA_V2].includes(value.schemaVersion)) invalid();
  if (!isPlainObject(value.environmentReferences)
    || !hasExactKeys(value.environmentReferences, [
      "openCodeCliPath",
      "generationProfilePath",
      "targetBaseUrl",
      "credentialRefs",
      "caFileRef",
      "httpsProxyRef",
      "noProxyRef",
    ])
    || value.environmentReferences.openCodeCliPath !== "OPENCODE_CLI_PATH"
    || value.environmentReferences.generationProfilePath !== "INTRANET_GENERATION_PROFILE_PATH"
    || (value.schemaVersion === RUNTIME_CONFIG_SCHEMA_V1
      && value.environmentReferences.targetBaseUrl !== "INTRANET_TARGET_BASE_URL")
    || (value.schemaVersion === RUNTIME_CONFIG_SCHEMA_V2
      && value.environmentReferences.targetBaseUrl !== null)) invalid();
  const references = value.environmentReferences;
  if (!Array.isArray(references.credentialRefs)
    || references.credentialRefs.some((entry) => (
      typeof entry !== "string"
      || !validReviewedEnvironmentReference(entry, { allowOpenCodeAuthContent: true })
    ))
    || new Set(references.credentialRefs).size !== references.credentialRefs.length
    || !references.credentialRefs.includes("INTRANET_BINDING_MAC_KEY")
    || references.credentialRefs.some((entry, index) => index > 0
      && references.credentialRefs[index - 1].localeCompare(entry, "en") >= 0)) invalid();
  for (const reference of [references.caFileRef, references.httpsProxyRef, references.noProxyRef]) {
    if (reference !== null && (
      typeof reference !== "string"
      || !validReviewedEnvironmentReference(reference)
    )) invalid();
  }
  return Object.freeze({
    schemaVersion: value.schemaVersion,
    control: Object.freeze({ port: value.control.port }),
    environmentReferences: Object.freeze({
      openCodeCliPath: value.environmentReferences.openCodeCliPath,
      generationProfilePath: value.environmentReferences.generationProfilePath,
      targetBaseUrl: value.environmentReferences.targetBaseUrl,
      credentialRefs: Object.freeze([...references.credentialRefs]),
      caFileRef: references.caFileRef,
      httpsProxyRef: references.httpsProxyRef,
      noProxyRef: references.noProxyRef,
    }),
  });
}

function validReviewedEnvironmentReference(value, { allowOpenCodeAuthContent = false } = {}) {
  const key = String(value || "").toUpperCase();
  if (value !== key || !ENVIRONMENT_NAME_PATTERN.test(key)) return false;
  if (allowOpenCodeAuthContent && key === "OPENCODE_AUTH_CONTENT") return true;
  return !key.startsWith("AIAUTOTEST_")
    && !key.startsWith("OPENCODE_")
    && !RESERVED_RUNTIME_ENVIRONMENT_REFERENCES.has(key);
}

export async function startInstallation({ installRoot, port }) {
  const root = await inspectInstalledRoot(installRoot);
  return withLifecycleLock(root, "start", () => startInstallationUnlocked({ installRoot, port }));
}

async function startInstallationUnlocked({ installRoot, port }) {
  const verified = await verifyInstallation({ installRoot });
  const root = path.dirname(path.dirname(verified.releaseRoot));
  const runtimeBinding = await readBoundRuntimeConfiguration({
    root,
    pointer: verified.pointer,
  });
  const configuredPort = runtimeBinding.configuration.control.port;
  if (port !== undefined && parsePort(port) !== configuredPort) {
    throw lifecycleError(2, "LIFECYCLE_START_PORT_CONFLICT", "The requested port differs from the bound runtime configuration.");
  }
  const selectedPort = configuredPort;
  const identity = createRuntimeIdentity(verified.pointer, root);
  const openCodeModelValue = readHostEnvironmentValue("OPENCODE_MODEL");
  const openCodeModelConfigured = typeof openCodeModelValue === "string"
    && openCodeModelValue.trim() !== "";
  const statePath = path.join(root, "lifecycle-state.json");
  const existingState = await readLifecycleState(statePath);
  let staleStatePresent = false;
  if (existingState) {
    if (existingState.status !== "running") {
      throw lifecycleError(14, "LIFECYCLE_STATE_RECOVERY_REQUIRED", "The lifecycle state requires recovery.");
    }
    if (isProcessAlive(existingState.pid)) {
      if (existingState.releaseDigest !== verified.pointer.releaseDigest
        || existingState.releaseId !== identity.releaseId
        || existingState.instanceId !== identity.instanceId
        || existingState.port !== selectedPort) {
        throw lifecycleError(11, "LIFECYCLE_RUNNING_RELEASE_CONFLICT", "A different release or port is already running.");
      }
      const health = await readHealth(existingState.port, 500).catch(() => null);
      if (!health || !healthMatches({
        health,
        identity,
        pid: existingState.pid,
      })) {
        throw lifecycleError(14, "LIFECYCLE_RUNNING_IDENTITY_UNVERIFIED", "The running process identity could not be verified.");
      }
      return Object.freeze({
        status: "NOOP",
        command: "start",
        pointer: verified.pointer,
        state: existingState,
      });
    }
    staleStatePresent = true;
  }
  const instanceRoot = path.join(root, "instance");
  await ensureRealDirectory(instanceRoot, {
    create: true,
    parentRoot: path.dirname(path.dirname(verified.releaseRoot)),
  });
  await reconcileManagedPidFile({
    instanceRoot,
    identity,
    port: selectedPort,
  });
  if (staleStatePresent) await rm(statePath, { force: true });
  const runtimeEnvironmentSnapshot = [RUNTIME_CONFIG_SCHEMA_V3, RUNTIME_CONFIG_SCHEMA_V4]
    .includes(runtimeBinding.configuration.schemaVersion)
    ? captureSimpleRuntimeHostEnvironment({
      inheritProxyEnvironment: runtimeBinding.configuration.schemaVersion === RUNTIME_CONFIG_SCHEMA_V4
        && runtimeBinding.configuration.network.inheritProxyEnvironment,
    })
    : captureRuntimeEnvironmentReferences(runtimeBinding.configuration.environmentReferences);
  const runtimeNodePath = path.join(verified.releaseRoot, "runtime", "node", "node.exe");
  const entryPath = path.join(verified.releaseRoot, "scripts", "intranet-control-center.mjs");
  // Win32 needs namespaced launch paths beyond MAX_PATH, but Node requires an ordinary .mjs argv path.
  const child = spawn(path.toNamespacedPath(runtimeNodePath), [entryPath], {
    cwd: path.toNamespacedPath(verified.releaseRoot),
    detached: true,
    env: createServerEnvironment({
      instanceRoot,
      port: selectedPort,
      identity,
      releaseRoot: verified.releaseRoot,
      runtimeEnvironmentSnapshot,
    }),
    stdio: "ignore",
    windowsHide: true,
  });
  let spawnError = null;
  child.once("error", (error) => {
    spawnError = error;
  });
  if (!Number.isInteger(child.pid) || child.pid < 1) {
    throw lifecycleError(10, "LIFECYCLE_START_NOT_READY", "The bundled runtime did not start.");
  }
  const startingState = createLifecycleState({
    status: "starting",
    pointer: verified.pointer,
    identity,
    pid: child.pid,
    port: selectedPort,
    openCodeModelConfigured,
  });
  await writeJsonAtomic(path.dirname(statePath), path.basename(statePath), startingState);
  let health = null;
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline && !spawnError && isProcessAlive(child.pid)) {
    health = await readHealth(selectedPort, 300).catch(() => null);
    if (healthMatches({ health, identity, pid: child.pid })) break;
    health = null;
    await delay(50);
  }
  if (!health) {
    const stopped = await terminateProcess(child.pid);
    await rm(statePath, { force: true }).catch(() => {});
    if (!stopped) {
      throw lifecycleError(14, "LIFECYCLE_START_RECOVERY_REQUIRED", "The failed start requires manual recovery.", spawnError);
    }
    throw lifecycleError(10, "LIFECYCLE_START_NOT_READY", "The service did not present the expected loopback identity.", spawnError);
  }
  const runningState = createLifecycleState({
    status: "running",
    pointer: verified.pointer,
    identity,
    pid: child.pid,
    port: selectedPort,
    openCodeModelConfigured,
  });
  await writeJsonAtomic(path.dirname(statePath), path.basename(statePath), runningState);
  child.unref();
  return Object.freeze({
    status: "PASS",
    command: "start",
    pointer: verified.pointer,
    state: runningState,
  });
}

export async function stopInstallation({ installRoot }) {
  const root = await inspectInstalledRoot(installRoot);
  return withLifecycleLock(root, "stop", () => stopInstallationUnlocked({ installRoot }));
}

async function stopInstallationUnlocked({ installRoot }) {
  const verified = await verifyInstallation({ installRoot });
  const root = path.dirname(path.dirname(verified.releaseRoot));
  const identity = createRuntimeIdentity(verified.pointer, root);
  const statePath = path.join(root, "lifecycle-state.json");
  const state = await readLifecycleState(statePath);
  if (!state) {
    return Object.freeze({ status: "NOOP", command: "stop", pointer: verified.pointer });
  }
  if (state.status !== "running") {
    throw lifecycleError(14, "LIFECYCLE_STATE_RECOVERY_REQUIRED", "The lifecycle state requires recovery.");
  }
  if (state.releaseDigest !== verified.pointer.releaseDigest
    || state.releaseId !== identity.releaseId
    || state.instanceId !== identity.instanceId
    || canonicalJson(state.product) !== canonicalJson(verified.pointer.product)) {
    throw lifecycleError(11, "LIFECYCLE_RUNNING_RELEASE_CONFLICT", "The running release conflicts with the current release.");
  }
  if (!isProcessAlive(state.pid)) {
    await rm(statePath, { force: true });
    return Object.freeze({ status: "NOOP", command: "stop", pointer: verified.pointer });
  }
  const health = await readHealth(state.port, 500).catch(() => null);
  if (!health || !healthMatches({
    health,
    identity,
    pid: state.pid,
  })) {
    throw lifecycleError(14, "LIFECYCLE_RUNNING_IDENTITY_UNVERIFIED", "The running process identity could not be verified.");
  }
  try {
    await requestStop(state);
  } catch (error) {
    if (error?.exitCode === 14) throw error;
    throw lifecycleError(14, "LIFECYCLE_STOP_RECOVERY_REQUIRED", "The service stop requires manual recovery.", error);
  }
  let stopped = await waitForProcessExit(state.pid, 3_000);
  if (!stopped) {
    const stillOwned = await readHealth(state.port, 300).catch(() => null);
    if (!stillOwned || !healthMatches({
      health: stillOwned,
      identity,
      pid: state.pid,
    })) {
      throw lifecycleError(14, "LIFECYCLE_STOP_RECOVERY_REQUIRED", "The service stop requires manual recovery.");
    }
    stopped = await terminateProcess(state.pid);
  }
  if (!stopped) {
    throw lifecycleError(14, "LIFECYCLE_STOP_RECOVERY_REQUIRED", "The service stop requires manual recovery.");
  }
  await rm(statePath, { force: true });
  return Object.freeze({ status: "PASS", command: "stop", pointer: verified.pointer });
}

function createLifecycleState({ status, pointer, identity, pid, port, openCodeModelConfigured }) {
  return Object.freeze({
    schemaVersion: STATE_SCHEMA,
    status,
    product: pointer.product,
    releaseId: identity.releaseId,
    releaseDigest: pointer.releaseDigest,
    instanceId: identity.instanceId,
    releasePath: pointer.releasePath,
    pid,
    host: "127.0.0.1",
    port,
    healthPath: HEALTH_PATH,
    openCodeModelConfigured,
  });
}

async function readLifecycleState(statePath) {
  let stats;
  try {
    stats = await lstat(statePath);
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
  if (!stats.isFile() || stats.isSymbolicLink() || !pathsEqual(await realpath(statePath), statePath)) {
    throw lifecycleError(12, "LIFECYCLE_STATE_PATH_UNSAFE", "The lifecycle state path is unsafe.");
  }
  const value = await readSafeJsonFile(statePath, {
    exitCode: 14,
    code: "LIFECYCLE_STATE_RECOVERY_REQUIRED",
  });
  if (!isPlainObject(value)
    || value.schemaVersion !== STATE_SCHEMA
    || !new Set(["starting", "running"]).has(value.status)
    || !isPlainObject(value.product)
    || !SAFE_ID_PATTERN.test(String(value.product.id || ""))
    || !SAFE_ID_PATTERN.test(String(value.product.version || ""))
    || value.releaseId !== `${value.product.id}@${value.product.version}`
    || !SHA256_PATTERN.test(String(value.releaseDigest || ""))
    || !SHA256_PATTERN.test(String(value.instanceId || ""))
    || value.releasePath !== `releases/${value.releaseDigest}`
    || !Number.isInteger(value.pid)
    || value.pid < 1
    || value.host !== "127.0.0.1"
    || !Number.isInteger(value.port)
    || value.port < 1
    || value.port > 65_535
    || value.healthPath !== HEALTH_PATH
    || (Object.hasOwn(value, "openCodeModelConfigured")
      && typeof value.openCodeModelConfigured !== "boolean")) {
    throw lifecycleError(14, "LIFECYCLE_STATE_RECOVERY_REQUIRED", "The lifecycle state contract is invalid.");
  }
  return Object.freeze({
    schemaVersion: value.schemaVersion,
    status: value.status,
    product: Object.freeze({ id: value.product.id, version: value.product.version }),
    releaseId: value.releaseId,
    releaseDigest: value.releaseDigest,
    instanceId: value.instanceId,
    releasePath: value.releasePath,
    pid: value.pid,
    host: value.host,
    port: value.port,
    healthPath: value.healthPath,
    ...(Object.hasOwn(value, "openCodeModelConfigured")
      ? { openCodeModelConfigured: value.openCodeModelConfigured }
      : {}),
  });
}

async function reconcileManagedPidFile({ instanceRoot, identity, port }) {
  const pidPath = path.join(instanceRoot, ".intranet-control-center.pid");
  let instanceBinding;
  try {
    instanceBinding = await bindDirectoryIdentity(instanceRoot);
  } catch (error) {
    throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The managed PID directory requires recovery.", error);
  }
  const observed = await readManagedPidFile(pidPath);
  if (!observed) {
    const health = await readHealth(port, 500).catch(() => null);
    if (healthMatches({ health, identity, pid: health?.pid })) {
      throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The configured port already serves this managed instance.");
    }
    return;
  }
  if (isProcessAlive(observed.pid)) {
    throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The managed PID file requires recovery.");
  }
  const health = await readHealth(port, 500).catch(() => null);
  if (healthMatches({ health, identity, pid: health?.pid })) {
    throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The configured port already serves this managed instance.");
  }
  try {
    await assertBoundDirectory(instanceBinding);
  } catch (error) {
    throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The managed PID directory changed during recovery.", error);
  }
  if (process.env.INTRANET_LIFECYCLE_FAULT_POINT === "managed-pid-rebind-before-quarantine") {
    await injectManagedPidRebindFault(pidPath);
  }
  const quarantinePath = path.join(
    instanceRoot,
    `.intranet-pid-quarantine-${process.pid}-${randomUUID()}`,
  );
  try {
    await rename(pidPath, quarantinePath);
  } catch (error) {
    throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The managed PID file changed during recovery.", error);
  }
  let quarantined = null;
  try {
    await assertBoundDirectory(instanceBinding);
    quarantined = await readManagedPidFile(quarantinePath);
    if (!quarantined
      || quarantined.pid !== observed.pid
      || !sameStableFileIdentity(observed.stats, quarantined.stats)
      || !observed.bytes.equals(quarantined.bytes)) {
      throw new Error("managed PID file identity changed during quarantine");
    }
    if (await pathExists(pidPath)) {
      throw new Error("managed PID path was replaced during quarantine");
    }
    await assertBoundDirectory(instanceBinding);
    await rm(quarantinePath);
  } catch (error) {
    if (quarantined?.bytes) {
      await restoreQuarantinedPidFile({
        instanceBinding,
        pidPath,
        bytes: quarantined.bytes,
      });
    }
    throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The managed PID file changed during recovery.", error);
  }
}

async function injectManagedPidRebindFault(pidPath) {
  await rename(pidPath, `${pidPath}.${randomUUID()}.fault-original`);
  await writeFile(pidPath, String(process.ppid), { encoding: "utf8", flag: "wx" });
}

async function restoreQuarantinedPidFile({ instanceBinding, pidPath, bytes }) {
  try {
    await assertBoundDirectory(instanceBinding);
    await writeFile(pidPath, bytes, { flag: "wx" });
    await assertBoundDirectory(instanceBinding);
    return true;
  } catch {
    return false;
  }
}

async function readManagedPidFile(pidPath) {
  let initial;
  try {
    initial = await lstat(pidPath);
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The managed PID file is unavailable.", error);
  }
  if (!initial.isFile()
    || initial.isSymbolicLink()
    || initial.nlink !== 1
    || initial.size < 1
    || initial.size > 16
    || !pathsEqual(await realpath(pidPath), pidPath)) {
    throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The managed PID file is unsafe.");
  }
  let handle;
  try {
    handle = await open(pidPath, "r");
    const opened = await handle.stat();
    if (!opened.isFile()
      || opened.nlink !== 1
      || opened.size < 1
      || opened.size > 16
      || !sameStableFileIdentity(initial, opened)) {
      throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The managed PID file identity is unsafe.");
    }
    const first = await readFileHandleExactly(handle, opened.size);
    const middle = await handle.stat();
    const second = await readFileHandleExactly(handle, opened.size);
    const finalHandle = await handle.stat();
    const finalPath = await lstat(pidPath);
    if (!sameStableFileSnapshot(opened, middle)
      || !sameStableFileSnapshot(opened, finalHandle)
      || !sameStableFileIdentity(opened, finalPath)
      || finalPath.nlink !== 1
      || finalPath.isSymbolicLink()
      || !pathsEqual(await realpath(pidPath), pidPath)
      || !first.equals(second)) {
      throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The managed PID file changed while it was read.");
    }
    const text = first.toString("utf8");
    if (!/^[1-9][0-9]*$/u.test(text)) {
      throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The managed PID file contract is invalid.");
    }
    const pid = Number(text);
    if (!Number.isSafeInteger(pid) || pid > 4_294_967_295) {
      throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The managed PID file contract is invalid.");
    }
    return Object.freeze({ pid, stats: opened, bytes: first });
  } catch (error) {
    if (Number.isInteger(error?.exitCode)) throw error;
    throw lifecycleError(14, "LIFECYCLE_PID_FILE_RECOVERY_REQUIRED", "The managed PID file is unavailable or unstable.", error);
  } finally {
    await handle?.close().catch(() => {});
  }
}

function createRuntimeIdentity(pointer, installRoot) {
  const normalizedRoot = process.platform === "win32"
    ? path.resolve(installRoot).toLowerCase()
    : path.resolve(installRoot);
  return Object.freeze({
    releaseId: `${pointer.product.id}@${pointer.product.version}`,
    releaseDigest: pointer.releaseDigest,
    instanceId: sha256(normalizedRoot),
  });
}

function createServerEnvironment({
  instanceRoot,
  port,
  identity,
  releaseRoot,
  runtimeEnvironmentSnapshot,
}) {
  const environment = {};
  for (const key of ["SystemRoot", "WINDIR", "ComSpec", "PATHEXT", "TEMP", "TMP", "TMPDIR"]) {
    if (typeof process.env[key] === "string" && process.env[key]) environment[key] = process.env[key];
  }
  for (const [key, value] of Object.entries(runtimeEnvironmentSnapshot)) {
    environment[key] = value;
  }
  return {
    ...environment,
    INTRANET_INSTANCE_ROOT: instanceRoot,
    INTRANET_CONTROL_HOST: "127.0.0.1",
    INTRANET_CONTROL_PORT: String(port),
    INTRANET_RELEASE_ID: identity.releaseId,
    INTRANET_RELEASE_DIGEST: identity.releaseDigest,
    INTRANET_INSTANCE_ID: identity.instanceId,
    PLAYWRIGHT_BROWSERS_PATH: path.join(releaseRoot, "runtime", "playwright-browsers"),
    AIAUTOTEST_NODE_PATH: path.join(releaseRoot, "runtime", "node", "node.exe"),
    AIAUTOTEST_PLAYWRIGHT_CLI_PATH: path.join(
      releaseRoot,
      "node_modules",
      "@playwright",
      "test",
      "cli.js",
    ),
  };
}

function captureSimpleRuntimeHostEnvironment({ inheritProxyEnvironment }) {
  const entries = [];
  for (const key of SIMPLE_RUNTIME_HOST_ENVIRONMENT_KEYS) {
    const value = readHostEnvironmentValue(key);
    if (typeof value === "string" && value) entries.push([key, value]);
  }
  if (inheritProxyEnvironment) {
    for (const key of SIMPLE_RUNTIME_PROXY_ENVIRONMENT_KEYS) {
      const value = readHostEnvironmentValue(key);
      if (typeof value === "string" && value) entries.push([key, value]);
    }
    entries.push(["INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT", "1"]);
  }
  return Object.freeze(Object.fromEntries(entries));
}

function readHostEnvironmentValue(key) {
  if (typeof process.env[key] === "string") return process.env[key];
  if (process.platform !== "win32") return undefined;
  const observedKey = Object.keys(process.env).find((candidate) => candidate.toUpperCase() === key);
  return observedKey ? process.env[observedKey] : undefined;
}

function captureRuntimeEnvironmentReferences(environmentReferences) {
  const declaredReferences = [...new Set([
    environmentReferences.openCodeCliPath,
    environmentReferences.generationProfilePath,
    environmentReferences.targetBaseUrl,
    ...environmentReferences.credentialRefs,
    environmentReferences.caFileRef,
    environmentReferences.httpsProxyRef,
    environmentReferences.noProxyRef,
  ].filter((reference) => reference !== null))]
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  const capturedEntries = declaredReferences.map((reference) => [reference, process.env[reference]]);
  const missingEnvironmentReferences = capturedEntries
    .filter(([, value]) => typeof value !== "string" || value.trim() === "")
    .map(([reference]) => reference);
  if (missingEnvironmentReferences.length > 0) {
    const error = lifecycleError(
      10,
      RUNTIME_ENVIRONMENT_NOT_READY_CODE,
      RUNTIME_ENVIRONMENT_RECOVERY_ACTION,
    );
    error.missingEnvironmentReferences = Object.freeze([...missingEnvironmentReferences]);
    error.recoveryAction = RUNTIME_ENVIRONMENT_RECOVERY_ACTION;
    throw error;
  }
  return Object.freeze(Object.fromEntries(capturedEntries));
}

function healthMatches({ health, identity, pid }) {
  return isPlainObject(health)
    && canonicalJson(Object.keys(health).sort()) === canonicalJson([
      "instanceId",
      "ok",
      "pid",
      "releaseDigest",
      "releaseId",
      "schemaVersion",
      "stopping",
    ])
    && health.schemaVersion === HEALTH_SCHEMA
    && health.ok === true
    && health.releaseId === identity.releaseId
    && health.releaseDigest === identity.releaseDigest
    && health.instanceId === identity.instanceId
    && health.pid === pid
    && health.stopping === false;
}

async function readHealth(port, timeoutMs) {
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      agent: false,
      headers: { Accept: "application/json" },
      host: "127.0.0.1",
      method: "GET",
      path: HEALTH_PATH,
      port,
      timeout: timeoutMs,
    }, (response) => {
      const chunks = [];
      let size = 0;
      response.on("data", (chunk) => {
        size += chunk.length;
        if (size > 32_768) {
          request.destroy(new Error("Health response is too large."));
          return;
        }
        chunks.push(chunk);
      });
      response.once("error", reject);
      response.once("end", () => {
        if (response.statusCode !== 200
          || !String(response.headers["content-type"] || "").toLowerCase().startsWith("application/json")) {
          reject(new Error("Health response is not valid."));
          return;
        }
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch (error) {
          reject(error);
        }
      });
    });
    request.once("timeout", () => request.destroy(new Error("Health request timed out.")));
    request.once("error", reject);
    request.end();
  });
}

async function requestStop(state) {
  const body = Buffer.from(canonicalJson({
    schemaVersion: STOP_SCHEMA,
    releaseId: state.releaseId,
    releaseDigest: state.releaseDigest,
    instanceId: state.instanceId,
    pid: state.pid,
  }), "utf8");
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      agent: false,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "Content-Length": String(body.length),
      },
      host: "127.0.0.1",
      method: "POST",
      path: "/api/server/stop",
      port: state.port,
      timeout: 1_000,
    }, (response) => {
      const chunks = [];
      let size = 0;
      response.on("data", (chunk) => {
        size += chunk.length;
        if (size > 32_768) {
          request.destroy(new Error("Stop response is too large."));
          return;
        }
        chunks.push(chunk);
      });
      response.once("error", reject);
      response.once("end", () => {
        if (response.statusCode !== 200
          || !String(response.headers["content-type"] || "").toLowerCase().startsWith("application/json")) {
          reject(lifecycleError(14, "LIFECYCLE_STOP_RECOVERY_REQUIRED", "The service rejected the stop request."));
          return;
        }
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (!isPlainObject(body) || body.ok !== true) {
            reject(lifecycleError(14, "LIFECYCLE_STOP_RECOVERY_REQUIRED", "The service returned an invalid stop receipt."));
            return;
          }
          resolve(body);
        } catch (error) {
          reject(lifecycleError(14, "LIFECYCLE_STOP_RECOVERY_REQUIRED", "The service returned an invalid stop receipt.", error));
        }
      });
    });
    request.once("timeout", () => request.destroy(new Error("Stop request timed out.")));
    request.once("error", reject);
    request.end(body);
  });
}

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

async function terminateProcess(pid) {
  if (!isProcessAlive(pid)) return true;
  try {
    process.kill(pid, "SIGTERM");
  } catch (error) {
    if (error?.code === "ESRCH") return true;
    return false;
  }
  const deadline = Date.now() + 2_000;
  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) return true;
    await delay(25);
  }
  return !isProcessAlive(pid);
}

async function waitForProcessExit(pid, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) return true;
    await delay(25);
  }
  return !isProcessAlive(pid);
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function parsePort(value) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65_535) {
    throw lifecycleError(2, "LIFECYCLE_PORT_INVALID", "The loopback port must be an integer from 1 to 65535.");
  }
  return parsed;
}

function createPointer(payload) {
  return Object.freeze({
    schemaVersion: POINTER_SCHEMA,
    product: payload.manifest.product,
    releaseDigest: payload.releaseDigest,
    releasePath: `releases/${payload.releaseDigest}`,
    payloadManifestSha256: payload.payloadManifestSha256,
    purityDigest: payload.manifest.purityDigest,
  });
}

async function readCurrentPointer(root) {
  const value = await readSafeJsonFile(path.join(root, "current-release.json"), {
    exitCode: 10,
    code: "LIFECYCLE_CURRENT_RELEASE_NOT_READY",
  });
  if (!isPlainObject(value)
    || !hasExactKeys(value, [
      "schemaVersion",
      "product",
      "releaseDigest",
      "releasePath",
      "payloadManifestSha256",
      "purityDigest",
    ])
    || value.schemaVersion !== POINTER_SCHEMA
    || !isPlainObject(value.product)
    || !hasExactKeys(value.product, ["id", "version"])
    || !SAFE_ID_PATTERN.test(String(value.product.id || ""))
    || !SAFE_ID_PATTERN.test(String(value.product.version || ""))
    || !SHA256_PATTERN.test(String(value.releaseDigest || ""))
    || !SHA256_PATTERN.test(String(value.payloadManifestSha256 || ""))
    || !SHA256_PATTERN.test(String(value.purityDigest || ""))
    || value.releasePath !== `releases/${value.releaseDigest}`) {
    throw lifecycleError(14, "LIFECYCLE_CURRENT_RELEASE_RECOVERY_REQUIRED", "The current release pointer requires recovery.");
  }
  return Object.freeze({
    schemaVersion: value.schemaVersion,
    product: Object.freeze({ id: value.product.id, version: value.product.version }),
    releaseDigest: value.releaseDigest,
    releasePath: value.releasePath,
    payloadManifestSha256: value.payloadManifestSha256,
    purityDigest: value.purityDigest,
  });
}

async function verifyPayloadRoot(rootValue) {
  const root = await inspectExistingRoot(rootValue, "PAYLOAD_ROOT");
  const manifestRelativePath = "release/payload-manifest.json";
  const manifestAbsolutePath = path.join(root, "release", "payload-manifest.json");
  const manifestDocument = await readStableJsonDocument(manifestAbsolutePath, {
    exitCode: 12,
    code: "LIFECYCLE_PAYLOAD_MANIFEST_INVALID",
  });
  const manifestBytes = manifestDocument.bytes;
  const manifest = manifestDocument.value;
  const files = validatePayloadManifest(manifest);
  const expectedFiles = new Map(files.map((entry) => [entry.path, entry]));
  if (expectedFiles.has(manifestRelativePath)) {
    throw lifecycleError(12, "LIFECYCLE_PAYLOAD_MANIFEST_INVALID", "The payload manifest cannot list itself.");
  }
  for (const [requiredPath, requiredRole, requiredSourceId] of REQUIRED_PAYLOAD_IDENTITIES) {
    const required = expectedFiles.get(requiredPath);
    if (!required) {
      throw lifecycleError(12, "LIFECYCLE_PAYLOAD_REQUIRED_FILE_MISSING", "The payload omits a required lifecycle file.");
    }
    if (required.role !== requiredRole || required.sourceId !== requiredSourceId) {
      throw lifecycleError(
        12,
        "LIFECYCLE_PAYLOAD_REQUIRED_IDENTITY_INVALID",
        "A required payload file has an invalid role binding.",
      );
    }
  }
  const observed = [];
  await collectRootEntries(root, "", observed);
  const expectedFilePaths = new Set([...expectedFiles.keys(), manifestRelativePath]);
  const expectedDirectoryPaths = expectedDirectories(expectedFilePaths);
  for (const entry of observed) {
    if (entry.kind === "directory") {
      if (!expectedDirectoryPaths.has(entry.path)) {
        throw lifecycleError(12, "LIFECYCLE_PAYLOAD_EXTRA_ENTRY", "The payload contains an undeclared entry.");
      }
      continue;
    }
    if (!expectedFilePaths.has(entry.path)) {
      throw lifecycleError(12, "LIFECYCLE_PAYLOAD_EXTRA_ENTRY", "The payload contains an undeclared file.");
    }
  }
  const observedFiles = new Map(observed.filter((entry) => entry.kind === "file").map((entry) => [entry.path, entry]));
  if (observedFiles.size !== expectedFilePaths.size) {
    throw lifecycleError(12, "LIFECYCLE_PAYLOAD_FILE_MISSING", "The payload is missing a declared file.");
  }
  const verifiedEntries = [];
  const purityEntries = [];
  for (const file of files) {
    const observedFile = observedFiles.get(file.path);
    if (!observedFile) {
      throw lifecycleError(12, "LIFECYCLE_PAYLOAD_FILE_MISSING", "The payload is missing a declared file.");
    }
    const bytes = await readStableFileBytes(observedFile.absolutePath, {
      exitCode: 12,
      code: "LIFECYCLE_PAYLOAD_FILE_DRIFT",
    });
    if (bytes.length !== file.size || sha256(bytes) !== file.sha256) {
      throw lifecycleError(12, "LIFECYCLE_PAYLOAD_FILE_DRIFT", "A payload file failed integrity verification.");
    }
    verifiedEntries.push(Object.freeze({ ...file, absolutePath: observedFile.absolutePath }));
    purityEntries.push(Object.freeze({
      path: file.path,
      bytes,
      role: file.role,
      sourceId: file.sourceId,
    }));
  }
  let purityReceipt;
  try {
    purityReceipt = verifyIntranetReleasePurity(purityEntries);
  } catch (error) {
    throw lifecycleError(
      12,
      "LIFECYCLE_PAYLOAD_PURITY_REJECTED",
      "The payload failed semantic purity verification.",
      error,
    );
  }
  if (sha256(canonicalJson(purityReceipt)) !== manifest.purityDigest) {
    throw lifecycleError(
      12,
      "LIFECYCLE_PAYLOAD_PURITY_RECEIPT_DRIFT",
      "The payload purity receipt failed integrity verification.",
    );
  }
  const observedManifest = observedFiles.get(manifestRelativePath);
  if (!observedManifest) {
    throw lifecycleError(12, "LIFECYCLE_PAYLOAD_MANIFEST_INVALID", "The payload manifest is missing.");
  }
  const payloadManifestSha256 = sha256(manifestBytes);
  verifiedEntries.push(Object.freeze({
    path: manifestRelativePath,
    sha256: payloadManifestSha256,
    size: manifestBytes.length,
    sourceId: "release-payload-manifest",
    absolutePath: observedManifest.absolutePath,
  }));
  verifiedEntries.sort((left, right) => compareUtf8(left.path, right.path));
  const releaseDigest = sha256(canonicalJson(verifiedEntries.map((entry) => ({
    path: entry.path,
    sha256: entry.sha256,
    size: entry.size,
  }))));
  return Object.freeze({
    root,
    manifest,
    entries: Object.freeze(verifiedEntries),
    payloadManifestSha256,
    releaseDigest,
  });
}

function validatePayloadManifest(value) {
  if (!isPlainObject(value)
    || !hasExactKeys(value, [
      "files",
      "inputDigest",
      "manifestSha256",
      "product",
      "purityDigest",
      "schemaVersion",
      "sourceIdentity",
    ])
    || value.schemaVersion !== PAYLOAD_SCHEMA
    || !isPlainObject(value.product)
    || !hasExactKeys(value.product, ["id", "version"])
    || !SAFE_ID_PATTERN.test(String(value.product.id || ""))
    || !SAFE_ID_PATTERN.test(String(value.product.version || ""))
    || !isValidPayloadSourceIdentity(value.sourceIdentity, value.product)
    || !SHA256_PATTERN.test(String(value.manifestSha256 || ""))
    || !SHA256_PATTERN.test(String(value.inputDigest || ""))
    || !SHA256_PATTERN.test(String(value.purityDigest || ""))
    || !Array.isArray(value.files)
    || value.files.length < 1) {
    throw lifecycleError(12, "LIFECYCLE_PAYLOAD_MANIFEST_INVALID", "The payload manifest contract is invalid.");
  }
  const seen = new Set();
  const windowsSeen = new Set();
  const files = value.files.map((entry) => {
    if (!isPlainObject(entry)
      || !hasExactKeys(entry, ["path", "role", "sha256", "size", "sourceId"])
      || typeof entry.sourceId !== "string"
      || !entry.sourceId
      || entry.sourceId.length > 512
      || /\p{Cc}/u.test(entry.sourceId)
      || !SAFE_ID_PATTERN.test(String(entry.role || ""))
      || !SHA256_PATTERN.test(String(entry.sha256 || ""))
      || !Number.isSafeInteger(entry.size)
      || entry.size < 0) {
      throw lifecycleError(12, "LIFECYCLE_PAYLOAD_MANIFEST_INVALID", "A payload manifest entry is invalid.");
    }
    const normalizedPath = normalizeRelativePath(entry.path);
    if (seen.has(normalizedPath)) {
      throw lifecycleError(12, "LIFECYCLE_PAYLOAD_MANIFEST_INVALID", "The payload manifest contains a duplicate path.");
    }
    seen.add(normalizedPath);
    const windowsKey = windowsPathKey(normalizedPath);
    if (windowsSeen.has(windowsKey)) {
      throw lifecycleError(12, "LIFECYCLE_WINDOWS_PATH_COLLISION", "Payload paths collide under Windows name semantics.");
    }
    windowsSeen.add(windowsKey);
    return Object.freeze({
      path: normalizedPath,
      sha256: entry.sha256,
      size: entry.size,
      sourceId: entry.sourceId,
      role: entry.role,
    });
  });
  const sorted = [...files].sort((left, right) => compareUtf8(left.path, right.path));
  if (canonicalJson(files) !== canonicalJson(sorted)
    || sha256(canonicalJson(files)) !== value.inputDigest) {
    throw lifecycleError(12, "LIFECYCLE_PAYLOAD_MANIFEST_INVALID", "The payload manifest input digest is invalid.");
  }
  return Object.freeze(files);
}

function isValidPayloadSourceIdentity(value, product) {
  if (!isPlainObject(value)
    || !hasExactKeys(value, [
      "closureAllowlistPath",
      "closureAllowlistSha256",
      "closureDigest",
      "commit",
      "releasePolicySha256",
      "tag",
    ])
    || !isPlainObject(value.tag)
    || !hasExactKeys(value.tag, ["name", "objectId", "targetCommit"])
    || !GIT_OBJECT_PATTERN.test(String(value.commit || ""))
    || value.tag.name !== `${product.id}-${product.version}`
    || !GIT_OBJECT_PATTERN.test(String(value.tag.objectId || ""))
    || value.tag.objectId.length !== value.commit.length
    || value.tag.targetCommit !== value.commit
    || !SHA256_PATTERN.test(String(value.closureDigest || ""))
    || !SHA256_PATTERN.test(String(value.closureAllowlistSha256 || ""))
    || !SHA256_PATTERN.test(String(value.releasePolicySha256 || ""))) {
    return false;
  }
  try {
    normalizeRelativePath(value.closureAllowlistPath);
    return true;
  } catch {
    return false;
  }
}

async function collectRootEntries(root, relativeDirectory, output) {
  const directory = relativeDirectory
    ? path.join(root, ...relativeDirectory.split("/"))
    : root;
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name, "en"));
  for (const entry of entries) {
    const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
    normalizeRelativePath(relativePath);
    const absolutePath = path.join(directory, entry.name);
    const stats = await lstat(absolutePath);
    if (entry.isSymbolicLink() || stats.isSymbolicLink()) {
      throw lifecycleError(12, "LIFECYCLE_REPARSE_PATH_REJECTED", "The payload contains a link or reparse path.");
    }
    if (entry.isFile() && stats.isFile() && stats.nlink !== 1) {
      throw lifecycleError(12, "LIFECYCLE_PAYLOAD_HARDLINK_REJECTED", "The payload contains a hardlinked file.");
    }
    const canonical = await realpath(absolutePath);
    if (!pathsEqual(canonical, absolutePath) || !isInside(root, canonical)) {
      throw lifecycleError(12, "LIFECYCLE_REPARSE_PATH_REJECTED", "The payload traverses a link or reparse path.");
    }
    if (entry.isDirectory() && stats.isDirectory()) {
      output.push(Object.freeze({ kind: "directory", path: relativePath, absolutePath }));
      await collectRootEntries(root, relativePath, output);
      continue;
    }
    if (!entry.isFile() || !stats.isFile()) {
      throw lifecycleError(12, "LIFECYCLE_PAYLOAD_ENTRY_UNSAFE", "The payload contains a non-regular entry.");
    }
    output.push(Object.freeze({ kind: "file", path: relativePath, absolutePath }));
  }
}

function expectedDirectories(filePaths) {
  const directories = new Set();
  for (const filePath of filePaths) {
    const segments = filePath.split("/");
    for (let index = 1; index < segments.length; index += 1) {
      directories.add(segments.slice(0, index).join("/"));
    }
  }
  return directories;
}

async function inspectExistingRoot(value, name) {
  const root = requireAbsoluteRootPath(value, name);
  let stats;
  try {
    stats = await lstat(root);
  } catch (error) {
    throw lifecycleError(2, `LIFECYCLE_${name}_INVALID`, `${name.toLowerCase()} is unavailable.`, error);
  }
  if (!stats.isDirectory()) {
    throw lifecycleError(2, `LIFECYCLE_${name}_INVALID`, `${name.toLowerCase()} must be a directory.`);
  }
  if (stats.isSymbolicLink() || !pathsEqual(await realpath(root), root)) {
    throw lifecycleError(12, "LIFECYCLE_REPARSE_ROOT_REJECTED", "Lifecycle roots must not traverse links or reparse points.");
  }
  return root;
}

async function inspectInstalledRoot(value) {
  const root = requireAbsoluteRootPath(value, "INSTALL_ROOT");
  try {
    return await inspectExistingRoot(root, "INSTALL_ROOT");
  } catch (error) {
    if (error?.exitCode === 2) {
      throw lifecycleError(10, "LIFECYCLE_INSTALL_NOT_READY", "The install root is not ready.", error);
    }
    throw error;
  }
}

function requireAbsoluteRootPath(value, name) {
  if (typeof value !== "string" || !value.trim() || !path.isAbsolute(value) || value.includes("\0")) {
    throw lifecycleError(2, `LIFECYCLE_${name}_INVALID`, `${name.toLowerCase()} must be an absolute path.`);
  }
  validateAbsoluteWindowsPathSegments(value);
  const resolved = path.resolve(value);
  if (resolved === path.parse(resolved).root || /^(?:\\\\[?.]\\|\\\\)/u.test(value)) {
    throw lifecycleError(12, "LIFECYCLE_ROOT_PATH_UNSAFE", "Lifecycle roots must be local non-device subdirectories.");
  }
  return resolved;
}

function requireAbsoluteFilePath(value, name) {
  if (typeof value !== "string" || !value.trim() || !path.isAbsolute(value) || value.includes("\0")) {
    throw lifecycleError(2, `LIFECYCLE_${name}_INVALID`, `${name.toLowerCase()} must be an absolute path.`);
  }
  validateAbsoluteWindowsPathSegments(value);
  const resolved = path.resolve(value);
  if (/^(?:\\\\[?.]\\|\\\\)/u.test(value)) {
    throw lifecycleError(12, "LIFECYCLE_FILE_PATH_UNSAFE", "Lifecycle files must use local non-device paths.");
  }
  return resolved;
}

function validateAbsoluteWindowsPathSegments(value) {
  const root = path.parse(value).root;
  const relative = value.slice(root.length);
  const segments = relative.split(/[\\/]/u).filter((entry) => entry.length > 0);
  if (segments.some((entry) => entry === "." || entry === "..")) {
    throw lifecycleError(12, "LIFECYCLE_WINDOWS_PATH_UNSAFE", "A lifecycle path contains a non-canonical segment.");
  }
  for (const segment of segments) validateWindowsPathSegment(segment);
}

async function ensureInstallRoot(root) {
  let stats;
  try {
    stats = await lstat(root);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    const parent = path.dirname(root);
    await ensureRealDirectory(parent, { create: false });
    await mkdir(root, { recursive: false });
    return;
  }
  if (!stats.isDirectory()) {
    throw lifecycleError(2, "LIFECYCLE_INSTALL_ROOT_INVALID", "install_root must be a directory.");
  }
  if (stats.isSymbolicLink() || !pathsEqual(await realpath(root), root)) {
    throw lifecycleError(12, "LIFECYCLE_REPARSE_ROOT_REJECTED", "Lifecycle roots must not traverse links or reparse points.");
  }
}

async function ensureLifecycleOutputRoot(root, name) {
  let stats;
  try {
    stats = await lstat(root);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    const parent = path.dirname(root);
    await ensureRealDirectory(parent, { create: false });
    await mkdir(root, { recursive: false });
    return;
  }
  if (!stats.isDirectory()) {
    throw lifecycleError(2, `LIFECYCLE_${name}_INVALID`, `${name.toLowerCase()} must be a directory.`);
  }
  if (stats.isSymbolicLink() || !pathsEqual(await realpath(root), root)) {
    throw lifecycleError(12, "LIFECYCLE_REPARSE_ROOT_REJECTED", "Lifecycle roots must not traverse links or reparse points.");
  }
}

async function requireStoppedLifecycle(root) {
  const statePath = path.join(root, "lifecycle-state.json");
  const state = await readLifecycleState(statePath);
  if (!state) return;
  if (state.status !== "running") {
    throw lifecycleError(14, "LIFECYCLE_STATE_RECOVERY_REQUIRED", "The lifecycle state requires recovery.");
  }
  if (isProcessAlive(state.pid)) {
    throw lifecycleError(11, "LIFECYCLE_RUNNING_OPERATION_CONFLICT", "The lifecycle operation requires a stopped instance.");
  }
  await rm(statePath, { force: true });
}

async function ensureRealDirectory(directory, { create, parentRoot } = {}) {
  if (create) {
    const parent = path.dirname(directory);
    if (parentRoot && !pathsEqual(parent, parentRoot) && !isInside(parentRoot, parent)) {
      throw lifecycleError(12, "LIFECYCLE_ROOT_PATH_UNSAFE", "A lifecycle directory escaped its root.");
    }
    await mkdir(directory, { recursive: false }).catch((error) => {
      if (error?.code !== "EEXIST") throw error;
    });
  }
  const stats = await lstat(directory);
  if (!stats.isDirectory() || stats.isSymbolicLink() || !pathsEqual(await realpath(directory), directory)) {
    throw lifecycleError(12, "LIFECYCLE_REPARSE_PATH_REJECTED", "A lifecycle directory is not a real directory.");
  }
}

async function createBoundDirectory(directory) {
  try {
    await mkdir(directory, { recursive: false });
  } catch (error) {
    throw directoryRecoveryError(error);
  }
  return bindDirectoryIdentity(directory);
}

async function bindDirectoryIdentity(directory) {
  let stats;
  try {
    stats = await lstat(directory);
    if (!stats.isDirectory()
      || stats.isSymbolicLink()
      || !pathsEqual(await realpath(directory), directory)) {
      throw new Error("unsafe directory identity");
    }
  } catch (error) {
    throw directoryRecoveryError(error);
  }
  return Object.freeze({
    path: directory,
    parent: path.dirname(directory),
    dev: stats.dev,
    ino: stats.ino,
  });
}

async function assertBoundDirectory(binding, directory = binding?.path) {
  if (!binding
    || typeof binding.path !== "string"
    || typeof binding.parent !== "string"
    || binding.dev === undefined
    || binding.ino === undefined
    || typeof directory !== "string") {
    throw directoryRecoveryError();
  }
  let stats;
  try {
    stats = await lstat(directory);
    if (!stats.isDirectory()
      || stats.isSymbolicLink()
      || stats.dev !== binding.dev
      || stats.ino !== binding.ino
      || !pathsEqual(await realpath(directory), directory)) {
      throw new Error("directory identity changed");
    }
  } catch (error) {
    throw directoryRecoveryError(error);
  }
  return stats;
}

async function moveDirectoryBinding(binding, directory) {
  const moved = Object.freeze({
    ...binding,
    path: directory,
    parent: path.dirname(directory),
  });
  await assertBoundDirectory(moved);
  return moved;
}

async function removeBoundDirectory(binding, { faultPoint, quarantineFaultPoint } = {}) {
  if (faultPoint && process.env.INTRANET_LIFECYCLE_FAULT_POINT === faultPoint) {
    await injectDirectoryRebindFault(binding);
  }
  await assertBoundDirectory(binding);
  const quarantine = path.join(
    binding.parent,
    `.intranet-cleanup-quarantine-${process.pid}-${randomUUID()}`,
  );
  try {
    await rename(binding.path, quarantine);
  } catch (error) {
    throw directoryRecoveryError(error);
  }
  const quarantinedBinding = Object.freeze({
    ...binding,
    path: quarantine,
    parent: path.dirname(quarantine),
  });
  if (quarantineFaultPoint
    && process.env.INTRANET_LIFECYCLE_FAULT_POINT === quarantineFaultPoint) {
    await injectDirectoryRebindFault(quarantinedBinding);
  }
  await assertBoundDirectory(quarantinedBinding);
  try {
    await rm(quarantine, { recursive: true, force: false });
  } catch (error) {
    throw directoryRecoveryError(error);
  }
}

async function injectDirectoryRebindFault(binding) {
  await assertBoundDirectory(binding);
  const preserved = `${binding.path}.fault-original`;
  try {
    await rename(binding.path, preserved);
    await mkdir(binding.path, { recursive: false });
    await writeFile(
      path.join(binding.path, "replacement-sentinel.txt"),
      "preserve replacement\n",
      { encoding: "utf8", flag: "wx" },
    );
  } catch (error) {
    throw directoryRecoveryError(error);
  }
}

function directoryRecoveryError(cause) {
  return lifecycleError(
    14,
    DIRECTORY_RECOVERY_CODE,
    "A lifecycle directory requires manual recovery.",
    cause,
  );
}

async function pathExists(target) {
  try {
    await lstat(target);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function withLifecycleLock(root, command, operation) {
  const lockLease = await acquireLifecycleLock(root, command);
  let result;
  let failure = null;
  try {
    result = await operation();
  } catch (error) {
    failure = error;
  }
  try {
    await releaseLifecycleLock(root, lockLease);
  } catch (error) {
    failure = error;
  }
  if (failure) throw failure;
  return result;
}

async function acquireLifecycleLock(root, command) {
  const lockRoot = path.join(root, ".intranet-lifecycle.lock");
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const owner = Object.freeze({
      schemaVersion: LIFECYCLE_LOCK_SCHEMA,
      command,
      pid: process.pid,
      token: randomUUID(),
    });
    const stageRoot = path.join(root, `.intranet-lifecycle.lock-stage-${process.pid}-${owner.token}`);
    let stageBinding = null;
    try {
      stageBinding = await createBoundDirectory(stageRoot);
      await writeFile(
        path.join(stageRoot, "owner.json"),
        `${canonicalJson(owner)}\n`,
        { encoding: "utf8", flag: "wx" },
      );
      if (process.env.INTRANET_LIFECYCLE_FAULT_POINT === "lock-stage-rebind-before-cleanup") {
        throw lifecycleError(15, "LIFECYCLE_FAULT_INJECTED", "A lifecycle lock fault was injected.");
      }
      try {
        await rename(stageRoot, lockRoot);
        const lockBinding = await moveDirectoryBinding(stageBinding, lockRoot);
        stageBinding = null;
        return Object.freeze({ owner, binding: lockBinding });
      } catch (error) {
        if (!await pathExists(lockRoot)) throw error;
      }
    } finally {
      if (stageBinding) {
        await removeBoundDirectory(stageBinding, {
          faultPoint: "lock-stage-rebind-before-cleanup",
        });
      }
    }
    const existingBinding = await bindDirectoryIdentity(lockRoot);
    const existing = await readLifecycleLock(lockRoot);
    if (isProcessAlive(existing.pid)) {
      throw lifecycleError(11, "LIFECYCLE_OPERATION_LOCKED", "Another lifecycle operation is active.");
    }
    const staleRoot = path.join(root, `.intranet-lifecycle.lock-stale-${process.pid}-${randomUUID()}`);
    try {
      await rename(lockRoot, staleRoot);
    } catch (error) {
      if (!await pathExists(lockRoot)) continue;
      throw lifecycleError(11, "LIFECYCLE_OPERATION_LOCKED", "Another lifecycle operation changed the lock.", error);
    }
    const staleBinding = await moveDirectoryBinding(existingBinding, staleRoot);
    const moved = await readLifecycleLock(staleRoot);
    if (canonicalJson(moved) !== canonicalJson(existing)) {
      throw lifecycleError(12, "LIFECYCLE_LOCK_INTEGRITY_FAILURE", "The lifecycle lock changed during stale recovery.");
    }
    await removeBoundDirectory(staleBinding);
  }
  throw lifecycleError(11, "LIFECYCLE_OPERATION_LOCKED", "The lifecycle lock could not be acquired.");
}

async function releaseLifecycleLock(root, lockLease) {
  const { owner, binding } = lockLease;
  const lockRoot = path.join(root, ".intranet-lifecycle.lock");
  await assertBoundDirectory(binding, lockRoot);
  const observed = await readLifecycleLock(lockRoot);
  if (canonicalJson(observed) !== canonicalJson(owner)) {
    throw lifecycleError(14, "LIFECYCLE_LOCK_RECOVERY_REQUIRED", "The lifecycle operation lock ownership changed.");
  }
  const releaseRoot = path.join(root, `.intranet-lifecycle.lock-release-${process.pid}-${owner.token}`);
  try {
    await rename(lockRoot, releaseRoot);
  } catch (error) {
    throw lifecycleError(14, "LIFECYCLE_LOCK_RECOVERY_REQUIRED", "The lifecycle operation lock could not be released.", error);
  }
  const releaseBinding = await moveDirectoryBinding(binding, releaseRoot);
  const moved = await readLifecycleLock(releaseRoot);
  if (canonicalJson(moved) !== canonicalJson(owner)) {
    throw lifecycleError(14, "LIFECYCLE_LOCK_RECOVERY_REQUIRED", "The released lifecycle lock failed ownership verification.");
  }
  await removeBoundDirectory(releaseBinding, {
    faultPoint: "lock-release-rebind-before-cleanup",
  });
}

async function readLifecycleLock(lockRoot) {
  let stats;
  try {
    stats = await lstat(lockRoot);
  } catch (error) {
    throw lifecycleError(12, "LIFECYCLE_LOCK_INTEGRITY_FAILURE", "The lifecycle lock is unavailable.", error);
  }
  if (!stats.isDirectory()
    || stats.isSymbolicLink()
    || !pathsEqual(await realpath(lockRoot), lockRoot)) {
    throw lifecycleError(12, "LIFECYCLE_LOCK_INTEGRITY_FAILURE", "The lifecycle lock path is unsafe.");
  }
  const value = await readSafeJsonFile(path.join(lockRoot, "owner.json"), {
    exitCode: 12,
    code: "LIFECYCLE_LOCK_INTEGRITY_FAILURE",
  });
  if (!isPlainObject(value)
    || !hasExactKeys(value, ["schemaVersion", "command", "pid", "token"])
    || value.schemaVersion !== LIFECYCLE_LOCK_SCHEMA
    || typeof value.command !== "string"
    || !/^[a-z][a-z-]{0,31}$/u.test(value.command)
    || !Number.isInteger(value.pid)
    || value.pid < 1
    || !UUID_PATTERN.test(String(value.token || ""))) {
    throw lifecycleError(12, "LIFECYCLE_LOCK_INTEGRITY_FAILURE", "The lifecycle lock contract is invalid.");
  }
  return Object.freeze({
    schemaVersion: value.schemaVersion,
    command: value.command,
    pid: value.pid,
    token: value.token,
  });
}

async function verifyBackupRoot(backupRootValue, { expectedBackupId, allowStagingName = false } = {}) {
  const backupRoot = await inspectExistingRoot(backupRootValue, "BACKUP_PATH");
  const manifestDocument = await readStableJsonDocument(path.join(backupRoot, "backup.json"), {
    exitCode: 12,
    code: "LIFECYCLE_BACKUP_INTEGRITY_FAILURE",
  });
  const backupId = sha256(manifestDocument.bytes);
  if (!SHA256_PATTERN.test(backupId)
    || (expectedBackupId && backupId !== expectedBackupId)
    || (!allowStagingName && path.basename(backupRoot) !== backupId)) {
    throw lifecycleError(12, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "The backup identity is invalid.");
  }
  const manifest = validateBackupManifest(manifestDocument.value);
  const receipt = createBackupReceipt({ backupId, manifest });
  const receiptDigest = sha256(canonicalJson(receipt));
  const receiptRelativePath = `receipts/${receiptDigest}.json`;
  const receiptPath = path.join(backupRoot, ...receiptRelativePath.split("/"));
  const observedReceipt = await readSafeJsonFile(receiptPath, {
    exitCode: 12,
    code: "LIFECYCLE_BACKUP_INTEGRITY_FAILURE",
  });
  if (canonicalJson(observedReceipt) !== canonicalJson(receipt)) {
    throw lifecycleError(12, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "The backup receipt failed verification.");
  }
  const observed = [];
  await collectSecureTreeEntries(backupRoot, "", observed, {
    code: "LIFECYCLE_BACKUP_INTEGRITY_FAILURE",
  });
  const expectedFiles = new Set([
    "backup.json",
    receiptRelativePath,
    ...manifest.mutableFiles.map((entry) => `state/${entry.path}`),
  ]);
  const expectedDirectoriesSet = expectedDirectories(expectedFiles);
  expectedDirectoriesSet.add("state");
  expectedDirectoriesSet.add("receipts");
  for (const relativePath of manifest.mutableDirectories) {
    const statePath = `state/${relativePath}`;
    expectedDirectoriesSet.add(statePath);
    for (const parent of expectedDirectories([statePath])) expectedDirectoriesSet.add(parent);
  }
  const observedFiles = new Map();
  const observedDirectories = new Set();
  for (const entry of observed) {
    if (entry.kind === "directory") {
      observedDirectories.add(entry.path);
    } else {
      observedFiles.set(entry.path, entry.absolutePath);
    }
  }
  if (observedFiles.size !== expectedFiles.size
    || [...expectedFiles].some((entry) => !observedFiles.has(entry))
    || observedDirectories.size !== expectedDirectoriesSet.size
    || [...expectedDirectoriesSet].some((entry) => !observedDirectories.has(entry))) {
    throw lifecycleError(12, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "The backup contains missing or extra entries.");
  }
  for (const file of manifest.mutableFiles) {
    const bytes = await readStableFileBytes(observedFiles.get(`state/${file.path}`), {
      exitCode: 12,
      code: "LIFECYCLE_BACKUP_INTEGRITY_FAILURE",
    });
    if (bytes.length !== file.size || sha256(bytes) !== file.sha256) {
      throw lifecycleError(12, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "A backup state file failed verification.");
    }
  }
  return Object.freeze({
    backupRoot,
    backupId,
    manifest,
    receipt,
    receiptDigest,
    receiptPath,
  });
}

function validateBackupManifest(value) {
  if (!isPlainObject(value)
    || !hasExactKeys(value, [
      "schemaVersion",
      "product",
      "currentReleaseDigest",
      "mutableDirectories",
      "mutableFiles",
      "installedReleases",
    ])
    || value.schemaVersion !== BACKUP_SCHEMA
    || !isPlainObject(value.product)
    || !hasExactKeys(value.product, ["id", "version"])
    || !SAFE_ID_PATTERN.test(String(value.product.id || ""))
    || !SAFE_ID_PATTERN.test(String(value.product.version || ""))
    || !SHA256_PATTERN.test(String(value.currentReleaseDigest || ""))
    || !Array.isArray(value.mutableDirectories)
    || !Array.isArray(value.mutableFiles)
    || !Array.isArray(value.installedReleases)
    || value.mutableFiles.length < 2
    || value.installedReleases.length < 1) {
    throw lifecycleError(12, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "The backup manifest contract is invalid.");
  }
  const windowsKeys = new Set();
  const directories = value.mutableDirectories.map((entry) => {
    const normalized = normalizeRelativePath(entry);
    if (TRANSIENT_MANAGED_PATHS.has(normalized)
      || (normalized !== "instance" && !normalized.startsWith("instance/"))) {
      throw lifecycleError(12, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "A backup directory path is invalid.");
    }
    const key = windowsPathKey(normalized);
    if (windowsKeys.has(key)) {
      throw lifecycleError(12, "LIFECYCLE_WINDOWS_PATH_COLLISION", "Backup paths collide under Windows name semantics.");
    }
    windowsKeys.add(key);
    return normalized;
  });
  assertSortedUnique(directories, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE");
  const files = value.mutableFiles.map((entry) => {
    if (!isPlainObject(entry)
      || !hasExactKeys(entry, ["path", "sha256", "size"])
      || !SHA256_PATTERN.test(String(entry.sha256 || ""))
      || !Number.isSafeInteger(entry.size)
      || entry.size < 0) {
      throw lifecycleError(12, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "A backup file entry is invalid.");
    }
    const normalized = normalizeRelativePath(entry.path);
    if (TRANSIENT_MANAGED_PATHS.has(normalized)
      || (normalized !== "current-release.json" && !normalized.startsWith("instance/"))) {
      throw lifecycleError(12, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "A backup file path is invalid.");
    }
    const key = windowsPathKey(normalized);
    if (windowsKeys.has(key)) {
      throw lifecycleError(12, "LIFECYCLE_WINDOWS_PATH_COLLISION", "Backup paths collide under Windows name semantics.");
    }
    windowsKeys.add(key);
    return Object.freeze({ path: normalized, sha256: entry.sha256, size: entry.size });
  });
  assertSortedUnique(files.map((entry) => entry.path), "LIFECYCLE_BACKUP_INTEGRITY_FAILURE");
  if (!files.some((entry) => entry.path === "current-release.json")
    || !files.some((entry) => entry.path === "instance/config/intranet-runtime.json")) {
    throw lifecycleError(12, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "The backup omits required binding state.");
  }
  const directorySet = new Set(directories);
  if (!directorySet.has("instance")) {
    throw lifecycleError(12, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "The backup omits the managed instance root.");
  }
  for (const relativePath of [
    ...directories.filter((entry) => entry !== "instance"),
    ...files.map((entry) => entry.path).filter((entry) => entry.startsWith("instance/")),
  ]) {
    let parent = path.posix.dirname(relativePath);
    while (parent !== ".") {
      if (!directorySet.has(parent)) {
        throw lifecycleError(12, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "The backup directory closure is incomplete.");
      }
      if (parent === "instance") break;
      parent = path.posix.dirname(parent);
    }
  }
  const releases = value.installedReleases.map((entry) => {
    if (!isPlainObject(entry)
      || !hasExactKeys(entry, ["releaseDigest", "payloadManifestSha256", "purityDigest", "product"])
      || !SHA256_PATTERN.test(String(entry.releaseDigest || ""))
      || !SHA256_PATTERN.test(String(entry.payloadManifestSha256 || ""))
      || !SHA256_PATTERN.test(String(entry.purityDigest || ""))
      || !isPlainObject(entry.product)
      || !hasExactKeys(entry.product, ["id", "version"])
      || !SAFE_ID_PATTERN.test(String(entry.product.id || ""))
      || !SAFE_ID_PATTERN.test(String(entry.product.version || ""))) {
      throw lifecycleError(12, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "An installed release identity is invalid.");
    }
    return Object.freeze({
      releaseDigest: entry.releaseDigest,
      payloadManifestSha256: entry.payloadManifestSha256,
      purityDigest: entry.purityDigest,
      product: Object.freeze({ id: entry.product.id, version: entry.product.version }),
    });
  });
  assertSortedUnique(releases.map((entry) => entry.releaseDigest), "LIFECYCLE_BACKUP_INTEGRITY_FAILURE");
  const current = releases.find((entry) => entry.releaseDigest === value.currentReleaseDigest);
  if (!current || canonicalJson(current.product) !== canonicalJson(value.product)) {
    throw lifecycleError(12, "LIFECYCLE_BACKUP_INTEGRITY_FAILURE", "The backup current release identity is invalid.");
  }
  return Object.freeze({
    schemaVersion: BACKUP_SCHEMA,
    product: Object.freeze({ id: value.product.id, version: value.product.version }),
    currentReleaseDigest: value.currentReleaseDigest,
    mutableDirectories: Object.freeze(directories),
    mutableFiles: Object.freeze(files),
    installedReleases: Object.freeze(releases),
  });
}

function assertSortedUnique(values, code) {
  for (let index = 0; index < values.length; index += 1) {
    if (index > 0 && compareUtf8(values[index - 1], values[index]) >= 0) {
      throw lifecycleError(12, code, "A lifecycle manifest array must be sorted and unique.");
    }
  }
}

async function collectSecureTreeEntries(root, relativeDirectory, output, { code }) {
  const directory = relativeDirectory
    ? path.join(root, ...relativeDirectory.split("/"))
    : root;
  await inspectSecureDirectoryWithin(root, directory, code);
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name, "en"));
  const siblingWindowsKeys = new Set();
  for (const entry of entries) {
    validateWindowsPathSegment(entry.name);
    const siblingKey = entry.name.normalize("NFC").toLowerCase();
    if (siblingWindowsKeys.has(siblingKey)) {
      throw lifecycleError(12, "LIFECYCLE_WINDOWS_PATH_COLLISION", "Lifecycle paths collide under Windows name semantics.");
    }
    siblingWindowsKeys.add(siblingKey);
    const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
    const absolutePath = path.join(directory, entry.name);
    const stats = await lstat(absolutePath);
    if (entry.isSymbolicLink()
      || stats.isSymbolicLink()
      || !pathsEqual(await realpath(absolutePath), absolutePath)
      || (!pathsEqual(root, absolutePath) && !isInside(root, absolutePath))) {
      throw lifecycleError(12, code, "A lifecycle tree contains a link or reparse entry.");
    }
    if (entry.isDirectory() && stats.isDirectory()) {
      output.push(Object.freeze({ kind: "directory", path: relativePath, absolutePath }));
      await collectSecureTreeEntries(root, relativePath, output, { code });
      continue;
    }
    if (!entry.isFile() || !stats.isFile() || stats.nlink !== 1) {
      throw lifecycleError(12, code, "A lifecycle tree contains a non-regular or hardlinked file.");
    }
    output.push(Object.freeze({ kind: "file", path: relativePath, absolutePath }));
  }
}

async function readStableJsonDocument(filename, { exitCode, code }) {
  let initial;
  try {
    initial = await lstat(filename);
  } catch (error) {
    throw lifecycleError(exitCode, code, "A lifecycle JSON file is unavailable or invalid.", error);
  }
  if (!initial.isFile()
    || initial.isSymbolicLink()
    || initial.nlink !== 1
    || !pathsEqual(await realpath(filename), filename)) {
    throw lifecycleError(12, "LIFECYCLE_JSON_PATH_UNSAFE", "A lifecycle JSON path is unsafe.");
  }
  let handle;
  try {
    handle = await open(filename, "r");
    const opened = await handle.stat();
    if (!opened.isFile()
      || opened.nlink !== 1
      || !sameStableFileIdentity(initial, opened)
      || opened.size < 1
      || opened.size > 16 * 1024 * 1024) {
      throw lifecycleError(12, "LIFECYCLE_JSON_PATH_UNSAFE", "A lifecycle JSON file identity is unsafe.");
    }
    const first = await readFileHandleExactly(handle, opened.size);
    const middle = await handle.stat();
    const second = await readFileHandleExactly(handle, opened.size);
    const finalHandle = await handle.stat();
    const finalPath = await lstat(filename);
    if (!sameStableFileSnapshot(opened, middle)
      || !sameStableFileSnapshot(opened, finalHandle)
      || !sameStableFileIdentity(opened, finalPath)
      || finalPath.nlink !== 1
      || finalPath.isSymbolicLink()
      || !pathsEqual(await realpath(filename), filename)
      || !first.equals(second)) {
      throw lifecycleError(12, "LIFECYCLE_JSON_UNSTABLE", "A lifecycle JSON file changed while it was read.");
    }
    try {
      return Object.freeze({
        value: JSON.parse(first.toString("utf8")),
        bytes: first,
      });
    } catch (error) {
      throw lifecycleError(exitCode, code, "A lifecycle JSON file is unavailable or invalid.", error);
    }
  } catch (error) {
    if (Number.isInteger(error?.exitCode)) throw error;
    throw lifecycleError(exitCode, code, "A lifecycle JSON file is unavailable or invalid.", error);
  } finally {
    await handle?.close().catch(() => {});
  }
}

async function readStableFileBytes(filename, { exitCode, code }) {
  let initial;
  try {
    initial = await lstat(filename);
  } catch (error) {
    throw lifecycleError(exitCode, code, "A lifecycle file is unavailable.", error);
  }
  if (!initial.isFile()
    || initial.isSymbolicLink()
    || initial.nlink !== 1
    || initial.size > 1024 * 1024 * 1024
    || !pathsEqual(await realpath(filename), filename)) {
    throw lifecycleError(12, code, "A lifecycle file path is unsafe.");
  }
  let handle;
  try {
    handle = await open(filename, "r");
    const opened = await handle.stat();
    if (!opened.isFile()
      || opened.nlink !== 1
      || !sameStableFileIdentity(initial, opened)
      || opened.size > 1024 * 1024 * 1024) {
      throw lifecycleError(12, code, "A lifecycle file identity is unsafe.");
    }
    const first = await readFileHandleExactly(handle, opened.size);
    const middle = await handle.stat();
    const second = await readFileHandleExactly(handle, opened.size);
    const finalHandle = await handle.stat();
    const finalPath = await lstat(filename);
    if (!sameStableFileSnapshot(opened, middle)
      || !sameStableFileSnapshot(opened, finalHandle)
      || !sameStableFileIdentity(opened, finalPath)
      || finalPath.nlink !== 1
      || finalPath.isSymbolicLink()
      || !pathsEqual(await realpath(filename), filename)
      || !first.equals(second)) {
      throw lifecycleError(12, code, "A lifecycle file changed while it was read.");
    }
    return first;
  } catch (error) {
    if (Number.isInteger(error?.exitCode)) throw error;
    throw lifecycleError(exitCode, code, "A lifecycle file is unavailable or unstable.", error);
  } finally {
    await handle?.close().catch(() => {});
  }
}

async function readSafeJsonFile(filename, options) {
  return (await readStableJsonDocument(filename, options)).value;
}

async function readFileHandleExactly(handle, size) {
  const buffer = Buffer.alloc(size);
  let offset = 0;
  while (offset < size) {
    const { bytesRead } = await handle.read(buffer, offset, size - offset, offset);
    if (bytesRead < 1) {
      throw lifecycleError(12, "LIFECYCLE_JSON_UNSTABLE", "A lifecycle JSON file became shorter while it was read.");
    }
    offset += bytesRead;
  }
  return buffer;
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

async function writeJsonAtomic(root, filename, value) {
  const target = path.join(root, filename);
  const temporary = path.join(root, `.${filename}.${process.pid}.${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, `${canonicalJson(value)}\n`, { encoding: "utf8", flag: "wx" });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}

function assertDisjointRoots(left, right) {
  if (pathsEqual(left, right) || isInside(left, right) || isInside(right, left)) {
    throw lifecycleError(12, "LIFECYCLE_ROOTS_OVERLAP", "Payload and install roots must be disjoint.");
  }
}

function normalizeRelativePath(value) {
  if (typeof value !== "string" || !value || value.includes("\\") || path.posix.isAbsolute(value)) {
    throw lifecycleError(12, "LIFECYCLE_PAYLOAD_MANIFEST_INVALID", "Payload paths must be canonical POSIX relative paths.");
  }
  const segments = value.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
    throw lifecycleError(12, "LIFECYCLE_PAYLOAD_MANIFEST_INVALID", "A payload path contains an unsafe segment.");
  }
  for (const segment of segments) validateWindowsPathSegment(segment);
  return value;
}

function validateWindowsPathSegment(segment) {
  const baseName = segment.split(".", 1)[0];
  if (/[\x00-\x1f\x7f<>:"|?*]/u.test(segment)
    || /[ .]$/u.test(segment)
    || /^(?:con|prn|aux|nul|clock\$|com[1-9]|lpt[1-9])$/iu.test(baseName)) {
    throw lifecycleError(12, "LIFECYCLE_WINDOWS_PATH_UNSAFE", "A payload path is unsafe on Windows.");
  }
}

function windowsPathKey(relativePath) {
  return relativePath
    .split("/")
    .map((segment) => segment.normalize("NFC").toLowerCase())
    .join("/");
}

function compareUtf8(left, right) {
  return Buffer.compare(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));
}

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== ""
    && !path.isAbsolute(relative)
    && relative !== ".."
    && !relative.startsWith(`..${path.sep}`);
}

function pathsEqual(left, right) {
  const normalizedLeft = path.resolve(left);
  const normalizedRight = path.resolve(right);
  return process.platform === "win32"
    ? normalizedLeft.toLowerCase() === normalizedRight.toLowerCase()
    : normalizedLeft === normalizedRight;
}

function canonicalJson(value) {
  return JSON.stringify(sortValue(value));
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort((left, right) => left.localeCompare(right, "en"))
      .map((key) => [key, sortValue(value[key])]),
  );
}

function isPlainObject(value) {
  return Boolean(value)
    && typeof value === "object"
    && !Array.isArray(value)
    && Object.getPrototypeOf(value) === Object.prototype;
}

function hasExactKeys(value, expectedKeys) {
  return canonicalJson(Object.keys(value).sort((left, right) => left.localeCompare(right, "en")))
    === canonicalJson([...expectedKeys].sort((left, right) => left.localeCompare(right, "en")));
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function lifecycleError(exitCode, code, message, cause) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.exitCode = exitCode;
  error.code = code;
  return error;
}

function platformReadinessError(exitCode, code, message, cause) {
  const error = lifecycleError(exitCode, code, message, cause);
  error.scope = "Platform";
  error.ready = false;
  return error;
}

function parseArguments(argv) {
  const [command, ...rest] = argv;
  if (!new Set([
    "install",
    "setup",
    "configure",
    "doctor",
    "verify",
    "start",
    "stop",
    "backup",
    "restore",
    "rollback",
    "generation-init",
    "generation-plan",
    "generation-seal",
    "generation-verify",
  ]).has(command)) {
    throw lifecycleError(2, "LIFECYCLE_COMMAND_INVALID", "The lifecycle command is invalid.");
  }
  const values = {};
  for (let index = 0; index < rest.length; index += 2) {
    const option = rest[index];
    const value = rest[index + 1];
    if (!option?.startsWith("--") || value === undefined || value.startsWith("--")) {
      throw lifecycleError(2, "LIFECYCLE_ARGUMENT_INVALID", "Lifecycle arguments must be option/value pairs.");
    }
    const key = option.slice(2);
    if (!new Set([
      "payload-root",
      "install-root",
      "config-file",
      "scope",
      "port",
      "backup-root",
      "backup-path",
      "release-id",
      "input-file",
      "output-root",
      "plan-file",
      "confirm-review-digest",
      "profile-file",
      "provider",
      "model",
      "project-id",
      "target-class",
    ]).has(key) || Object.hasOwn(values, key)) {
      throw lifecycleError(2, "LIFECYCLE_ARGUMENT_INVALID", "A lifecycle option is unsupported or duplicated.");
    }
    values[key] = value;
  }
  const allowedOptions = {
    install: new Set(["payload-root", "install-root"]),
    setup: new Set(["install-root", "port"]),
    configure: new Set(["install-root", "config-file"]),
    doctor: new Set(["install-root", "scope"]),
    verify: new Set(["install-root"]),
    start: new Set(["install-root", "port"]),
    stop: new Set(["install-root"]),
    backup: new Set(["install-root", "backup-root"]),
    restore: new Set(["install-root", "backup-path"]),
    rollback: new Set(["install-root", "release-id"]),
    "generation-init": new Set([
      "install-root", "output-root", "provider", "model", "project-id", "target-class",
    ]),
    "generation-plan": new Set(["install-root", "input-file", "output-root"]),
    "generation-seal": new Set([
      "install-root", "plan-file", "confirm-review-digest", "output-root",
    ]),
    "generation-verify": new Set(["install-root", "profile-file"]),
  }[command];
  if (Object.keys(values).some((key) => !allowedOptions.has(key))) {
    throw lifecycleError(2, "LIFECYCLE_ARGUMENT_INVALID", "A lifecycle option does not belong to the selected command.");
  }
  const required = command === "install"
    ? ["payload-root", "install-root"]
    : command === "configure"
      ? ["install-root", "config-file"]
      : command === "doctor"
        ? ["install-root", "scope"]
        : command === "backup"
          ? ["install-root", "backup-root"]
          : command === "restore"
            ? ["install-root", "backup-path"]
            : command === "rollback"
              ? ["install-root", "release-id"]
              : command === "generation-init"
                ? ["install-root", "output-root", "provider", "model", "project-id"]
              : command === "generation-plan"
                ? ["install-root", "input-file", "output-root"]
                : command === "generation-seal"
                  ? [
                    "install-root", "plan-file", "confirm-review-digest", "output-root",
                  ]
                  : command === "generation-verify"
                    ? ["install-root", "profile-file"]
      : ["install-root"];
  for (const key of required) {
    if (!values[key]) {
      throw lifecycleError(2, "LIFECYCLE_ARGUMENT_INVALID", "A required lifecycle option is missing.");
    }
  }
  return Object.freeze({
    command,
    ...(command === "install" ? { payloadRoot: values["payload-root"] } : {}),
    ...(command === "configure" ? { configFile: values["config-file"] } : {}),
    ...(command === "doctor" ? { scope: values.scope } : {}),
    ...(command === "backup" ? { backupRoot: values["backup-root"] } : {}),
    ...(command === "restore" ? { backupPath: values["backup-path"] } : {}),
    ...(command === "rollback" ? { releaseId: values["release-id"] } : {}),
    ...(command === "generation-init" ? {
      outputRoot: values["output-root"],
      provider: values.provider,
      model: values.model,
      projectId: values["project-id"],
      targetClass: values["target-class"] || "runtime-configurable",
    } : {}),
    ...(command === "generation-plan" ? {
      inputFile: values["input-file"],
      outputRoot: values["output-root"],
    } : {}),
    ...(command === "generation-seal" ? {
      planFile: values["plan-file"],
      confirmReviewDigest: values["confirm-review-digest"],
      outputRoot: values["output-root"],
    } : {}),
    ...(command === "generation-verify" ? { profileFile: values["profile-file"] } : {}),
    installRoot: values["install-root"],
    ...(["setup", "start"].includes(command) && values.port !== undefined
      ? { port: parsePort(values.port) }
      : {}),
  });
}

async function main() {
  let command = process.argv[2] || "unknown";
  let input = null;
  let resultChannel = null;
  try {
    input = parseArguments(process.argv.slice(2));
    command = input.command;
    resultChannel = await openStartResultChannel(command);
    const result = input.command === "setup"
      ? await setupInstallation(input)
      : input.command === "install"
        ? await installRelease(input)
        : input.command === "configure"
          ? await configureInstallation(input)
          : input.command === "doctor"
            ? await doctorInstallation(input)
            : input.command === "verify"
              ? await verifyInstallation(input)
              : input.command === "start"
                ? await startInstallation(input)
                : input.command === "stop"
                  ? await stopInstallation(input)
                  : input.command === "backup"
                    ? await backupInstallation(input)
                    : input.command === "restore"
                      ? await restoreInstallation(input)
                      : input.command === "rollback"
                        ? await rollbackInstallation(input)
                        : input.command === "generation-init"
                          ? await initializeGenerationInstallation(input)
                          : input.command === "generation-plan"
                            ? await planGenerationInstallation(input)
                            : input.command === "generation-seal"
                              ? await sealGenerationInstallation(input)
                              : await verifyGenerationInstallation(input);
    const output = [
      `INTRANET_LIFECYCLE=${result.status}`,
      `COMMAND=${result.command}`,
      `RELEASE_DIGEST=${result.pointer.releaseDigest}`,
      ...(result.configDigest ? [`CONFIG_DIGEST=${result.configDigest}`] : []),
      ...(result.receiptDigest ? [`CONFIG_RECEIPT_DIGEST=${result.receiptDigest}`] : []),
      ...(result.backupId ? [`BACKUP_ID=${result.backupId}`] : []),
      ...(result.backupPath ? [`BACKUP_PATH=${result.backupPath}`] : []),
      ...(result.backupReceiptPath ? [`BACKUP_RECEIPT_PATH=${result.backupReceiptPath}`] : []),
      ...(result.restoreReceiptPath ? [`RESTORE_RECEIPT_PATH=${result.restoreReceiptPath}`] : []),
      ...(result.releasePath ? [`RELEASE_PATH=${result.releasePath}`] : []),
      ...(result.rollbackReceiptPath ? [`ROLLBACK_RECEIPT_PATH=${result.rollbackReceiptPath}`] : []),
      ...(result.reviewDigest ? [`REVIEW_DIGEST=${result.reviewDigest}`] : []),
      ...(result.onboardingInputPath ? [`ONBOARDING_INPUT_PATH=${result.onboardingInputPath}`] : []),
      ...(result.runtimeConfigPath ? [`RUNTIME_CONFIG_PATH=${result.runtimeConfigPath}`] : []),
      ...(result.modelEndpointPolicyPath
        ? [`MODEL_ENDPOINT_POLICY_PATH=${result.modelEndpointPolicyPath}`]
        : []),
      ...(result.modelEndpointPolicySha256
        ? [`MODEL_ENDPOINT_POLICY_SHA256=${result.modelEndpointPolicySha256}`]
        : []),
      ...(result.networkPolicyPath ? [`NETWORK_POLICY_PATH=${result.networkPolicyPath}`] : []),
      ...(result.networkPolicySha256 ? [`NETWORK_POLICY_SHA256=${result.networkPolicySha256}`] : []),
      ...(result.requiredEnvironmentReferences
        ? [`REQUIRED_ENVIRONMENT_REFERENCES=${result.requiredEnvironmentReferences.join(",")}`]
        : []),
      ...(result.planPath ? [`GENERATION_PLAN_PATH=${result.planPath}`] : []),
      ...(result.sealDigest ? [`GENERATION_SEAL_DIGEST=${result.sealDigest}`] : []),
      ...(result.profilePath ? [`GENERATION_PROFILE_PATH=${result.profilePath}`] : []),
      ...(result.sealManifestPath ? [`GENERATION_SEAL_MANIFEST_PATH=${result.sealManifestPath}`] : []),
      ...(result.verificationMode ? [`GENERATION_VERIFICATION_MODE=${result.verificationMode}`] : []),
      ...(typeof result.osVerificationExecuted === "boolean"
        ? [`OS_VERIFICATION_EXECUTED=${String(result.osVerificationExecuted)}`]
        : []),
      ...(result.scope ? [`SCOPE=${result.scope}`] : []),
      ...(typeof result.ready === "boolean" ? [`READY=${String(result.ready)}`] : []),
      ...(result.lifecycleStatus ? [`LIFECYCLE_STATE=${result.lifecycleStatus}`] : []),
      ...(result.command === "start" && result.state
        ? [`OPENCODE_MODEL_CONFIGURED=${typeof result.state.openCodeModelConfigured === "boolean"
          ? String(result.state.openCodeModelConfigured)
          : "unknown"}`]
        : []),
      ...(result.state ? [`PID=${result.state.pid}`, `PORT=${result.state.port}`] : []),
      "",
    ].join("\n");
    try {
      await writeLifecycleOutput(output, resultChannel);
    } catch (error) {
      if (command === "start") {
        error = await stopAfterResultChannelFailure(input, error);
      }
      throw error;
    }
    return Boolean(resultChannel?.published);
  } catch (error) {
    let reportedError = error;
    const failureOutput = () => [
      "INTRANET_LIFECYCLE=FAIL",
      `COMMAND=${command}`,
      ...(reportedError?.scope ? [`SCOPE=${reportedError.scope}`] : []),
      ...(typeof reportedError?.ready === "boolean"
        ? [`READY=${String(reportedError.ready)}`]
        : []),
      `CODE=${typeof reportedError?.code === "string" && reportedError.code.startsWith("LIFECYCLE_")
        ? reportedError.code
        : "LIFECYCLE_INTERNAL_ERROR"}`,
      ...(reportedError?.code === RUNTIME_ENVIRONMENT_NOT_READY_CODE
        && Array.isArray(reportedError.missingEnvironmentReferences)
        ? [`MISSING_ENVIRONMENT_REFERENCES=${reportedError.missingEnvironmentReferences.join(",")}`]
        : []),
      ...(reportedError?.code === RUNTIME_ENVIRONMENT_NOT_READY_CODE
        && reportedError.recoveryAction === RUNTIME_ENVIRONMENT_RECOVERY_ACTION
        ? [`RECOVERY_ACTION=${RUNTIME_ENVIRONMENT_RECOVERY_ACTION}`]
        : []),
      "",
    ].join("\n");
    try {
      await writeLifecycleOutput(failureOutput(), resultChannel);
    } catch (writeError) {
      if (command === "start" && input) {
        reportedError = await stopAfterResultChannelFailure(input, writeError);
      } else {
        reportedError = writeError;
      }
      await discardStartResultChannel(resultChannel);
      resultChannel = null;
      process.stdout.write(failureOutput());
    }
    const exitCode = Number.isInteger(reportedError?.exitCode) ? reportedError.exitCode : 15;
    process.exitCode = exitCode;
    return Boolean(resultChannel?.published);
  }
}

async function openStartResultChannel(command) {
  const resultPathValue = process.env.INTRANET_LIFECYCLE_START_RESULT_PATH;
  if (command !== "start" || !resultPathValue) return null;
  const resultPath = path.resolve(resultPathValue);
  const tempRoot = path.resolve(os.tmpdir());
  const expectedName = /^AIAutoTest-start-[a-f0-9]{32}\.out$/u;
  if (
    !path.isAbsolute(resultPathValue)
    || resultPathValue.startsWith("\\\\")
    || !pathsEqual(path.dirname(resultPath), tempRoot)
    || !expectedName.test(path.basename(resultPath))
    || !pathsEqual(await realpath(tempRoot), tempRoot)
  ) {
    throw lifecycleError(15, "LIFECYCLE_START_RESULT_CHANNEL_INVALID", "The start result channel is invalid.");
  }
  let handle = null;
  try {
    handle = await open(resultPath, "wx", 0o600);
    const stats = await handle.stat();
    if (!stats.isFile() || stats.nlink !== 1 || !pathsEqual(await realpath(resultPath), resultPath)) {
      throw new Error("unsafe result channel identity");
    }
    return { path: resultPath, handle, published: false, discarded: false };
  } catch (cause) {
    if (handle) await handle.close().catch(() => {});
    if (handle) await rm(resultPath, { force: true }).catch(() => {});
    throw lifecycleError(15, "LIFECYCLE_START_RESULT_CHANNEL_INVALID", "The start result channel is unavailable or unsafe.", cause);
  }
}

async function writeLifecycleOutput(source, resultChannel) {
  if (!resultChannel || resultChannel.discarded) {
    process.stdout.write(source);
    return;
  }
  try {
    await resultChannel.handle.writeFile(source, { encoding: "utf8" });
    await resultChannel.handle.sync();
    await resultChannel.handle.close();
    resultChannel.handle = null;
    resultChannel.published = true;
  } catch (cause) {
    await discardStartResultChannel(resultChannel);
    throw lifecycleError(15, "LIFECYCLE_START_RESULT_CHANNEL_WRITE_FAILED", "The start result channel could not be published.", cause);
  }
}

async function discardStartResultChannel(resultChannel) {
  if (!resultChannel || resultChannel.discarded || resultChannel.published) return;
  resultChannel.discarded = true;
  if (resultChannel.handle) {
    await resultChannel.handle.close().catch(() => {});
    resultChannel.handle = null;
  }
  await rm(resultChannel.path, { force: true }).catch(() => {});
}

async function stopAfterResultChannelFailure(input, error) {
  try {
    await stopInstallation({ installRoot: input.installRoot });
    return error;
  } catch (cause) {
    return lifecycleError(
      14,
      "LIFECYCLE_START_RESULT_CHANNEL_RECOVERY_REQUIRED",
      "The service started but the result channel requires recovery.",
      cause,
    );
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath && pathsEqual(invokedPath, fileURLToPath(import.meta.url))) {
  const internalResultPublished = await main();
  if (internalResultPublished) process.exit(process.exitCode ?? 0);
}
