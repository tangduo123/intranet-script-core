import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEPENDENCY_SCHEMA = "intranet-release-dependency-manifest.v1";
const POLICY_SCHEMA = "intranet-release-policy.v1";
const SHA256_PATTERN = /^[a-f0-9]{64}$/u;
const RUNTIME_ROLES = new Set(["runtime-browser", "runtime-node", "runtime-npm-package"]);
const WINDOWS_FORBIDDEN_PATH_CHARACTER_PATTERN = /[\p{Cc}<>:"|?*]/u;
const WINDOWS_DEVICE_SEGMENT_PATTERN = /^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|globalroot|com[1-9¹²³]|lpt[1-9¹²³])(?:\..*)?$/iu;
const TREE_EXCLUSIONS = new Map([
  ["runtime-browser-chromium", new Set(["chrome-headless-shell-win64/debug.log"])],
]);

export async function stageRuntimeClosure({
  nodePath,
  nodeModulesRoot,
  browserCacheRoot,
  dependencyManifestPath,
  dependencyManifestSha256,
  releasePolicyPath,
  releasePolicySha256,
  outputRoot,
  faultPoint,
}) {
  const acquiredNodePath = await inspectRegularFile(nodePath, "RUNTIME_STAGE_NODE_INVALID");
  const acquiredNodeModulesRoot = await inspectDirectory(
    nodeModulesRoot,
    "RUNTIME_STAGE_NODE_MODULES_ROOT_INVALID",
  );
  const acquiredBrowserCacheRoot = await inspectDirectory(
    browserCacheRoot,
    "RUNTIME_STAGE_BROWSER_ROOT_INVALID",
  );
  const resolvedDependencyPath = requireAbsolutePath(dependencyManifestPath);
  const resolvedPolicyPath = requireAbsolutePath(releasePolicyPath);
  const resolvedOutputRoot = requireAbsolutePath(outputRoot);
  if (!SHA256_PATTERN.test(String(dependencyManifestSha256 || ""))
    || !SHA256_PATTERN.test(String(releasePolicySha256 || ""))) {
    throw stageError("RUNTIME_STAGE_MANIFEST_BINDING_INVALID", "A staging manifest digest is invalid.");
  }
  assertPairwiseDisjointPaths([
    acquiredNodePath,
    acquiredNodeModulesRoot,
    acquiredBrowserCacheRoot,
    resolvedDependencyPath,
    resolvedPolicyPath,
    resolvedOutputRoot,
  ], resolvedOutputRoot);
  const outputParent = await assertNewOutputRoot(resolvedOutputRoot);
  const dependencyBytes = await readStableFile(resolvedDependencyPath, 4 * 1024 * 1024);
  const policyBytes = await readStableFile(resolvedPolicyPath, 4 * 1024 * 1024);
  if (sha256(dependencyBytes) !== dependencyManifestSha256
    || sha256(policyBytes) !== releasePolicySha256) {
    throw stageError("RUNTIME_STAGE_MANIFEST_DRIFT", "A staging manifest digest drifted.");
  }
  const dependencyManifest = parseJsonObject(
    dependencyBytes,
    "RUNTIME_STAGE_DEPENDENCY_MANIFEST_INVALID",
  );
  const releasePolicy = parseJsonObject(policyBytes, "RUNTIME_STAGE_RELEASE_POLICY_INVALID");
  const runtimeInputs = validateReleasePolicy(releasePolicy);
  const components = validateDependencyManifest(dependencyManifest, releasePolicy.productId, runtimeInputs);

  const stagedFiles = [];
  for (const input of runtimeInputs) {
    const component = components.get(input.id);
    const sourcePath = resolveAcquiredSource({
      input,
      nodePath: acquiredNodePath,
      nodeModulesRoot: acquiredNodeModulesRoot,
      browserCacheRoot: acquiredBrowserCacheRoot,
    });
    const files = input.kind === "file"
      ? [{ relativePath: "", ...(await readStableFileIdentity(sourcePath)) }]
      : await collectTreeFiles(sourcePath, TREE_EXCLUSIONS.get(input.id) || new Set());
    if (files.length < 1) {
      throw stageError("RUNTIME_STAGE_COMPONENT_DRIFT", "A runtime component closure drifted.");
    }
    files.sort((left, right) => comparePathBytes(left.relativePath, right.relativePath));
    const observedSize = files.reduce((total, file) => total + file.size, 0);
    const observedIntegrity = input.kind === "file"
      ? files.length === 1 ? files[0].sha256 : ""
      : sha256(canonicalJson(files.map((file) => ({
        path: file.relativePath,
        sha256: file.sha256,
        size: file.size,
      }))));
    const expectedScope = input.kind === "file" ? "file-bytes" : "canonical-unpacked-tree-v1";
    if (component.fileCount !== files.length
      || component.sizeBytes !== observedSize
      || component.integrity.algorithm !== "SHA-256"
      || component.integrity.scope !== expectedScope
      || component.integrity.value !== observedIntegrity) {
      throw stageError("RUNTIME_STAGE_COMPONENT_DRIFT", "A runtime component closure drifted.");
    }
    for (const file of files) {
      const stagedPath = file.relativePath ? `${input.sourcePath}/${file.relativePath}` : input.sourcePath;
      stagedFiles.push(Object.freeze({
        path: normalizeRelativePath(stagedPath),
        bytes: file.bytes,
        sha256: file.sha256,
        size: file.size,
      }));
    }
  }
  stagedFiles.sort((left, right) => comparePathBytes(left.path, right.path));
  const seenPaths = new Set();
  for (const file of stagedFiles) {
    const key = windowsPathKey(file.path);
    if (seenPaths.has(key)) {
      throw stageError("RUNTIME_STAGE_PATH_COLLISION", "Runtime staging paths collide.");
    }
    seenPaths.add(key);
  }
  const totalBytes = stagedFiles.reduce((total, file) => total + file.size, 0);
  if (dependencyManifest.packagedRuntimeTotals.fileCount !== stagedFiles.length
    || dependencyManifest.packagedRuntimeTotals.sizeBytes !== totalBytes) {
    throw stageError("RUNTIME_STAGE_TOTALS_DRIFT", "The packaged runtime totals drifted.");
  }
  const closureDigest = sha256(canonicalJson(stagedFiles.map((file) => ({
    path: file.path,
    sha256: file.sha256,
    size: file.size,
  }))));
  await publishRuntimeStage({
    outputParent,
    outputRoot: resolvedOutputRoot,
    stagedFiles,
    faultPoint,
  });
  return Object.freeze({
    closureDigest,
    fileCount: stagedFiles.length,
    totalBytes,
  });
}

function validateReleasePolicy(value) {
  if (!isPlainObject(value)
    || value.schemaVersion !== POLICY_SCHEMA
    || typeof value.productId !== "string"
    || !value.productId
    || !Array.isArray(value.requiredInputs)) {
    throw stageError("RUNTIME_STAGE_RELEASE_POLICY_INVALID", "The release policy is invalid.");
  }
  const ids = new Set();
  const sourcePaths = new Set();
  const inputs = [];
  for (const entry of value.requiredInputs) {
    if (!isPlainObject(entry) || entry.root !== "runtime" || !RUNTIME_ROLES.has(entry.role)) continue;
    if (typeof entry.id !== "string"
      || !/^[a-z0-9](?:[a-z0-9._-]{0,126}[a-z0-9])?$/u.test(entry.id)
      || ids.has(entry.id)
      || !new Set(["file", "tree"]).has(entry.kind)) {
      throw stageError("RUNTIME_STAGE_RELEASE_POLICY_INVALID", "A runtime policy input is invalid.");
    }
    const sourcePath = normalizeRelativePath(entry.sourcePath);
    const targetPath = normalizeRelativePath(entry.targetPath);
    const sourceKey = windowsPathKey(sourcePath);
    if (sourcePaths.has(sourceKey)) {
      throw stageError("RUNTIME_STAGE_RELEASE_POLICY_INVALID", "Runtime policy paths collide.");
    }
    ids.add(entry.id);
    sourcePaths.add(sourceKey);
    inputs.push(Object.freeze({
      id: entry.id,
      role: entry.role,
      kind: entry.kind,
      sourcePath,
      targetPath,
    }));
  }
  if (inputs.length < 1) {
    throw stageError("RUNTIME_STAGE_RELEASE_POLICY_INVALID", "Runtime policy inputs are missing.");
  }
  return Object.freeze(inputs.sort((left, right) => left.id.localeCompare(right.id, "en")));
}

function validateDependencyManifest(value, productId, runtimeInputs) {
  if (!isPlainObject(value)
    || value.schemaVersion !== DEPENDENCY_SCHEMA
    || !isPlainObject(value.product)
    || value.product.id !== productId
    || value.product.packaged !== true
    || !Array.isArray(value.components)
    || !isPlainObject(value.packagedRuntimeTotals)
    || !Number.isSafeInteger(value.packagedRuntimeTotals.fileCount)
    || !Number.isSafeInteger(value.packagedRuntimeTotals.sizeBytes)) {
    throw stageError("RUNTIME_STAGE_DEPENDENCY_MANIFEST_INVALID", "The dependency manifest is invalid.");
  }
  const inputIds = new Set(runtimeInputs.map((input) => input.id));
  const components = new Map();
  let externalOpenCodeCount = 0;
  for (const component of value.components) {
    if (!isPlainObject(component) || typeof component.packaged !== "boolean") {
      throw stageError("RUNTIME_STAGE_DEPENDENCY_MANIFEST_INVALID", "A dependency component is invalid.");
    }
    if (!component.packaged) {
      if (!hasExactKeys(component, [
        "capabilitySource",
        "fileCount",
        "id",
        "integrity",
        "kind",
        "name",
        "packaged",
        "releaseInputId",
        "sizeBytes",
      ])
        || component.id !== "opencode-external-prerequisite"
        || component.name !== "OpenCode"
        || component.releaseInputId !== null
        || component.kind !== "external-prerequisite"
        || component.capabilitySource !== "config/intranet-opencode-supported-combinations.json"
        || component.fileCount !== null
        || component.sizeBytes !== null
        || component.integrity !== null) {
        throw stageError("RUNTIME_STAGE_DEPENDENCY_MANIFEST_INVALID", "The external prerequisite is invalid.");
      }
      externalOpenCodeCount += 1;
      continue;
    }
    if (!inputIds.has(component.releaseInputId)
      || components.has(component.releaseInputId)
      || !Number.isSafeInteger(component.fileCount)
      || component.fileCount < 1
      || !Number.isSafeInteger(component.sizeBytes)
      || component.sizeBytes < 1
      || !isPlainObject(component.integrity)
      || !SHA256_PATTERN.test(String(component.integrity.value || ""))) {
      throw stageError("RUNTIME_STAGE_DEPENDENCY_MANIFEST_INVALID", "A packaged component is invalid.");
    }
    components.set(component.releaseInputId, component);
  }
  if (externalOpenCodeCount !== 1
    || components.size !== runtimeInputs.length
    || runtimeInputs.some((input) => !components.has(input.id))) {
    throw stageError("RUNTIME_STAGE_DEPENDENCY_MANIFEST_INVALID", "The dependency closure is incomplete.");
  }
  return components;
}

function resolveAcquiredSource({ input, nodePath, nodeModulesRoot, browserCacheRoot }) {
  if (input.role === "runtime-node") {
    if (input.kind !== "file" || input.sourcePath !== "node/node.exe") {
      throw stageError("RUNTIME_STAGE_RELEASE_POLICY_INVALID", "The Node runtime policy is invalid.");
    }
    return nodePath;
  }
  if (input.role === "runtime-npm-package") {
    const prefix = "node_modules/";
    if (input.kind !== "tree" || !input.sourcePath.startsWith(prefix)) {
      throw stageError("RUNTIME_STAGE_RELEASE_POLICY_INVALID", "An npm runtime policy is invalid.");
    }
    return path.join(nodeModulesRoot, ...input.sourcePath.slice(prefix.length).split("/"));
  }
  const prefix = "playwright-browsers/";
  if (input.role !== "runtime-browser" || input.kind !== "tree" || !input.sourcePath.startsWith(prefix)) {
    throw stageError("RUNTIME_STAGE_RELEASE_POLICY_INVALID", "A browser runtime policy is invalid.");
  }
  return path.join(browserCacheRoot, ...input.sourcePath.slice(prefix.length).split("/"));
}

async function collectTreeFiles(root, exclusions, relativeDirectory = "", result = []) {
  const directory = await inspectDirectory(root, "RUNTIME_STAGE_COMPONENT_UNSAFE");
  const entries = await fs.readdir(directory, { withFileTypes: true });
  entries.sort((left, right) => comparePathBytes(left.name, right.name));
  for (const entry of entries) {
    const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
    normalizeRelativePath(relativePath);
    const absolutePath = path.join(directory, entry.name);
    const stats = await fs.lstat(absolutePath);
    if (stats.isSymbolicLink() || entry.isSymbolicLink() || !pathsEqual(await fs.realpath(absolutePath), absolutePath)) {
      throw stageError("RUNTIME_STAGE_COMPONENT_UNSAFE", "A runtime component contains a link or reparse path.");
    }
    if (exclusions.has(relativePath)) {
      if (!stats.isFile() || !entry.isFile()) {
        throw stageError("RUNTIME_STAGE_COMPONENT_UNSAFE", "A declared runtime residue path is not a file.");
      }
      continue;
    }
    if (stats.isDirectory() && entry.isDirectory()) {
      await collectTreeFiles(absolutePath, exclusions, relativePath, result);
      continue;
    }
    if (!stats.isFile() || !entry.isFile() || stats.nlink !== 1) {
      throw stageError("RUNTIME_STAGE_COMPONENT_UNSAFE", "A runtime component contains a non-regular file.");
    }
    result.push(Object.freeze({ relativePath, ...(await readStableFileIdentity(absolutePath)) }));
  }
  return result;
}

async function readStableFileIdentity(filePath) {
  const bytes = await readStableFile(filePath, Number.MAX_SAFE_INTEGER);
  return Object.freeze({ bytes, sha256: sha256(bytes), size: bytes.length });
}

async function readStableFile(value, maxBytes) {
  const resolved = requireAbsolutePath(value);
  let handle;
  try {
    const before = await fs.lstat(resolved);
    if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1 || before.size > maxBytes) {
      throw stageError("RUNTIME_STAGE_INPUT_UNSAFE", "A runtime staging input is unsafe.");
    }
    if (!pathsEqual(await fs.realpath(resolved), resolved)) {
      throw stageError("RUNTIME_STAGE_INPUT_UNSAFE", "A runtime staging input traverses a link.");
    }
    handle = await fs.open(resolved, "r");
    const opened = await handle.stat();
    if (!sameFileIdentity(before, opened)) {
      throw stageError("RUNTIME_STAGE_INPUT_UNSAFE", "A runtime staging input changed during reading.");
    }
    const bytes = await handle.readFile();
    const after = await handle.stat();
    const pathAfter = await fs.lstat(resolved);
    if (bytes.length !== opened.size
      || !sameFileIdentity(opened, after)
      || !sameFileIdentity(after, pathAfter)) {
      throw stageError("RUNTIME_STAGE_INPUT_UNSAFE", "A runtime staging input changed during reading.");
    }
    return bytes;
  } catch (error) {
    if (error?.code?.startsWith?.("RUNTIME_STAGE_")) throw error;
    throw stageError("RUNTIME_STAGE_INPUT_UNSAFE", "A runtime staging input is unavailable.", error);
  } finally {
    await handle?.close().catch(() => {});
  }
}

async function inspectRegularFile(value, code) {
  const resolved = requireAbsolutePath(value);
  const stats = await fs.lstat(resolved).catch((error) => {
    throw stageError(code, "A required runtime file is unavailable.", error);
  });
  if (!stats.isFile() || stats.isSymbolicLink() || stats.nlink !== 1
    || !pathsEqual(await fs.realpath(resolved), resolved)) {
    throw stageError(code, "A required runtime file is unsafe.");
  }
  return resolved;
}

async function inspectDirectory(value, code) {
  const resolved = requireAbsolutePath(value);
  const stats = await fs.lstat(resolved).catch((error) => {
    throw stageError(code, "A required runtime directory is unavailable.", error);
  });
  if (!stats.isDirectory() || stats.isSymbolicLink()
    || !pathsEqual(await fs.realpath(resolved), resolved)) {
    throw stageError(code, "A required runtime directory is unsafe.");
  }
  return resolved;
}

async function publishRuntimeStage({ outputParent, outputRoot, stagedFiles, faultPoint }) {
  const supportedFaultPoints = new Set([
    "after-copy",
    "after-stage-mkdir-before-identity",
  ]);
  if (faultPoint !== undefined && !supportedFaultPoints.has(faultPoint)) {
    throw stageError("RUNTIME_STAGE_ARGUMENT_INVALID", "The runtime staging fault point is invalid.");
  }
  const stagingRoot = path.join(
    outputParent,
    `.intranet-runtime-stage-${process.pid}-${randomUUID()}`,
  );
  let stagingIdentity;
  let renamed = false;
  try {
    await fs.mkdir(stagingRoot, { recursive: false });
    if (faultPoint === "after-stage-mkdir-before-identity") {
      throw stageError("RUNTIME_STAGE_FAULT_INJECTED", "A runtime staging fault was injected.");
    }
    stagingIdentity = await inspectPublishedDirectory(stagingRoot);
    for (const file of stagedFiles) {
      const destination = path.join(stagingRoot, ...file.path.split("/"));
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(destination, file.bytes, { flag: "wx" });
    }
    if (faultPoint === "after-copy") {
      throw stageError("RUNTIME_STAGE_FAULT_INJECTED", "A runtime staging fault was injected.");
    }
    const observed = await collectPublishedFiles(stagingRoot, stagingIdentity);
    const expected = stagedFiles.map((file) => ({ path: file.path, sha256: file.sha256, size: file.size }));
    if (canonicalJson(observed) !== canonicalJson(expected)) {
      throw stageError("RUNTIME_STAGE_OUTPUT_DRIFT", "The staged runtime output drifted.");
    }
    const beforeRename = await inspectPublishedDirectory(stagingRoot);
    if (!sameDirectoryIdentity(stagingIdentity, beforeRename)) {
      throw stageError("RUNTIME_STAGE_RECOVERY_REQUIRED", "Runtime staging ownership changed before publication.");
    }
    await fs.rename(stagingRoot, outputRoot);
    renamed = true;
    const publishedIdentity = await inspectPublishedDirectory(outputRoot);
    if (!sameDirectoryIdentity(stagingIdentity, publishedIdentity)) {
      throw stageError("RUNTIME_STAGE_RECOVERY_REQUIRED", "Published runtime staging ownership is invalid.");
    }
    const publishedFiles = await collectPublishedFiles(outputRoot, stagingIdentity);
    if (canonicalJson(publishedFiles) !== canonicalJson(expected)) {
      throw stageError("RUNTIME_STAGE_RECOVERY_REQUIRED", "Published runtime staging verification failed.");
    }
  } catch (error) {
    if (!renamed && stagingIdentity) {
      await removeOwnedStage(outputParent, stagingRoot, stagingIdentity);
    }
    if (!renamed && !stagingIdentity) {
      throw stageError(
        "RUNTIME_STAGE_RECOVERY_REQUIRED",
        "Runtime staging ownership was not established; the stage was preserved.",
        error,
      );
    }
    if (renamed && error?.code !== "RUNTIME_STAGE_RECOVERY_REQUIRED") {
      throw stageError(
        "RUNTIME_STAGE_RECOVERY_REQUIRED",
        "Published runtime staging requires recovery.",
        error,
      );
    }
    throw error;
  }
}

async function collectPublishedFiles(root, expectedRootIdentity) {
  const result = [];
  await collectPublishedDirectory(root, "", result);
  const rootAfter = await inspectPublishedDirectory(root);
  if (!sameDirectoryIdentity(expectedRootIdentity, rootAfter)) {
    throw stageError("RUNTIME_STAGE_OUTPUT_DRIFT", "The staged runtime root identity changed.");
  }
  return result.sort((left, right) => comparePathBytes(left.path, right.path));
}

async function collectPublishedDirectory(root, relativeDirectory, result) {
  const directory = path.join(root, ...relativeDirectory.split("/").filter(Boolean));
  const directoryBefore = await inspectPublishedDirectory(directory);
  const entries = await fs.readdir(directory, { withFileTypes: true });
  entries.sort((left, right) => comparePathBytes(left.name, right.name));
  for (const entry of entries) {
    const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      await collectPublishedDirectory(root, relativePath, result);
      continue;
    }
    if (!entry.isFile() || entry.isSymbolicLink()) {
      throw stageError("RUNTIME_STAGE_OUTPUT_DRIFT", "The staged runtime output is unsafe.");
    }
    const identity = await readStableFileIdentity(path.join(root, ...relativePath.split("/")));
    result.push({ path: relativePath, sha256: identity.sha256, size: identity.size });
  }
  const directoryAfter = await inspectPublishedDirectory(directory);
  if (!sameDirectoryIdentity(directoryBefore, directoryAfter)) {
    throw stageError("RUNTIME_STAGE_OUTPUT_DRIFT", "A staged runtime directory identity changed.");
  }
}

async function inspectPublishedDirectory(value) {
  try {
    const stats = await fs.lstat(value);
    if (!stats.isDirectory() || stats.isSymbolicLink() || !pathsEqual(await fs.realpath(value), value)) {
      throw stageError("RUNTIME_STAGE_OUTPUT_DRIFT", "A staged runtime directory is unsafe.");
    }
    return stats;
  } catch (error) {
    if (error?.code?.startsWith?.("RUNTIME_STAGE_")) throw error;
    throw stageError("RUNTIME_STAGE_OUTPUT_DRIFT", "A staged runtime directory is unavailable.", error);
  }
}

async function removeOwnedStage(parent, stagingRoot, expectedIdentity) {
  const quarantineRoot = path.join(
    parent,
    `.intranet-runtime-quarantine-${process.pid}-${randomUUID()}`,
  );
  let quarantined = false;
  try {
    const stats = await fs.lstat(stagingRoot);
    if (!stats.isDirectory()
      || stats.isSymbolicLink()
      || path.dirname(stagingRoot) !== parent
      || !path.basename(stagingRoot).startsWith(".intranet-runtime-stage-")
      || !pathsEqual(await fs.realpath(stagingRoot), stagingRoot)
      || (expectedIdentity && !sameDirectoryIdentity(expectedIdentity, stats))) {
      throw stageError("RUNTIME_STAGE_RECOVERY_REQUIRED", "Runtime staging cleanup ownership is invalid.");
    }
    await fs.rename(stagingRoot, quarantineRoot);
    quarantined = true;
    const quarantineIdentity = await inspectPublishedDirectory(quarantineRoot);
    if (!sameDirectoryIdentity(expectedIdentity, quarantineIdentity)) {
      throw stageError(
        "RUNTIME_STAGE_RECOVERY_REQUIRED",
        "Runtime staging quarantine ownership is invalid; it was preserved.",
      );
    }
    await fs.rm(quarantineRoot, { recursive: true, force: false });
    try {
      await fs.lstat(quarantineRoot);
      throw stageError("RUNTIME_STAGE_RECOVERY_REQUIRED", "Runtime staging cleanup could not be verified.");
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  } catch (error) {
    if (error?.code === "ENOENT") return;
    if (quarantined && error?.code !== "RUNTIME_STAGE_RECOVERY_REQUIRED") {
      throw stageError(
        "RUNTIME_STAGE_RECOVERY_REQUIRED",
        "Runtime staging quarantine requires recovery; it was preserved.",
        error,
      );
    }
    if (error?.code?.startsWith?.("RUNTIME_STAGE_")) throw error;
    throw stageError("RUNTIME_STAGE_RECOVERY_REQUIRED", "Runtime staging cleanup failed.", error);
  }
}

async function assertNewOutputRoot(root) {
  try {
    await fs.lstat(root);
    throw stageError("RUNTIME_STAGE_OUTPUT_EXISTS", "Runtime staging output must not exist.");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  const parent = path.dirname(root);
  let stats;
  let canonicalParent;
  try {
    stats = await fs.lstat(parent);
    canonicalParent = await fs.realpath(parent);
  } catch (error) {
    throw stageError("RUNTIME_STAGE_OUTPUT_INVALID", "Runtime staging output parent is unavailable.", error);
  }
  if (!stats.isDirectory() || stats.isSymbolicLink() || !pathsEqual(canonicalParent, parent)) {
    throw stageError("RUNTIME_STAGE_OUTPUT_INVALID", "Runtime staging output parent is unsafe.");
  }
  return parent;
}

function assertPairwiseDisjointPaths(paths) {
  for (let leftIndex = 0; leftIndex < paths.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < paths.length; rightIndex += 1) {
      const left = paths[leftIndex];
      const right = paths[rightIndex];
      if (isSameOrInside(left, right) || isSameOrInside(right, left)) {
        throw stageError("RUNTIME_STAGE_PATH_OVERLAP", "Runtime staging paths overlap.");
      }
    }
  }
}

function normalizeRelativePath(value) {
  if (typeof value !== "string"
    || !value
    || value.includes("\\")
    || path.posix.isAbsolute(value)
    || path.posix.normalize(value) !== value
    || value.split("/").some((segment) => (
      !segment
      || segment === "."
      || segment === ".."
      || segment.endsWith(" ")
      || segment.endsWith(".")
      || WINDOWS_DEVICE_SEGMENT_PATTERN.test(segment)
    ))
    || WINDOWS_FORBIDDEN_PATH_CHARACTER_PATTERN.test(value)
    || value.normalize("NFC") !== value) {
    throw stageError("RUNTIME_STAGE_PATH_UNSAFE", "A runtime staging path is unsafe.");
  }
  return value;
}

function parseJsonObject(bytes, code) {
  try {
    const value = JSON.parse(bytes.toString("utf8"));
    if (!isPlainObject(value)) throw new TypeError("JSON root must be an object");
    return value;
  } catch (error) {
    throw stageError(code, "A runtime staging manifest is invalid.", error);
  }
}

function sameFileIdentity(left, right) {
  return left.isFile()
    && right.isFile()
    && left.nlink === 1
    && right.nlink === 1
    && left.dev === right.dev
    && left.ino === right.ino
    && left.size === right.size
    && left.mtimeMs === right.mtimeMs
    && left.ctimeMs === right.ctimeMs;
}

function sameDirectoryIdentity(left, right) {
  return Boolean(left)
    && Boolean(right)
    && left.isDirectory()
    && right.isDirectory()
    && left.dev === right.dev
    && left.ino === right.ino;
}

function requireAbsolutePath(value) {
  if (typeof value !== "string" || !path.isAbsolute(value) || path.resolve(value) !== value) {
    throw stageError("RUNTIME_STAGE_ARGUMENT_INVALID", "Runtime staging paths must be absolute.");
  }
  if (value !== value.normalize("NFC") || /\p{Cc}/u.test(value)) {
    throw stageError("RUNTIME_STAGE_PATH_UNSAFE", "A runtime staging absolute path is unsafe.");
  }
  if (process.platform === "win32") {
    const parsed = path.parse(value);
    if (!/^[A-Za-z]:\\$/u.test(parsed.root)) {
      throw stageError("RUNTIME_STAGE_PATH_UNSAFE", "A runtime staging absolute path is unsafe.");
    }
    const relative = value.slice(parsed.root.length);
    if (relative.includes(":") || /[<>"|?*]/u.test(relative)
      || relative.split(/[\\/]/u).some((segment) => (
        !segment
        || segment.endsWith(" ")
        || segment.endsWith(".")
        || WINDOWS_DEVICE_SEGMENT_PATTERN.test(segment)
      ))) {
      throw stageError("RUNTIME_STAGE_PATH_UNSAFE", "A runtime staging absolute path is unsafe.");
    }
  }
  return path.resolve(value);
}

function pathsEqual(left, right) {
  return process.platform === "win32"
    ? path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase()
    : path.resolve(left) === path.resolve(right);
}

function isSameOrInside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === ""
    || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`));
}

function windowsPathKey(value) {
  return value.normalize("NFC").toLowerCase();
}

function comparePathBytes(left, right) {
  return Buffer.compare(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));
}

function canonicalJson(value) {
  return JSON.stringify(sortValue(value));
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.keys(value).sort((left, right) => left.localeCompare(right, "en"))
      .map((key) => [key, sortValue(value[key])]),
  );
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
    && Object.getPrototypeOf(value) === Object.prototype;
}

function hasExactKeys(value, keys) {
  if (!isPlainObject(value)) return false;
  const actual = Object.keys(value).sort((left, right) => left.localeCompare(right, "en"));
  const expected = [...keys].sort((left, right) => left.localeCompare(right, "en"));
  return actual.length === expected.length
    && actual.every((key, index) => key === expected[index]);
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function stageError(code, message, cause) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.code = code;
  return error;
}

function parseArguments(argv) {
  const [command, ...rest] = argv;
  const optionNames = [
    "browser-cache-root",
    "dependency-manifest",
    "dependency-manifest-sha256",
    "node-modules-root",
    "node-path",
    "output-root",
    "release-policy",
    "release-policy-sha256",
  ];
  if (command !== "stage") {
    throw stageError("RUNTIME_STAGE_COMMAND_INVALID", "The runtime staging command is invalid.");
  }
  const values = {};
  for (let index = 0; index < rest.length; index += 2) {
    const option = rest[index];
    const value = rest[index + 1];
    const name = option?.startsWith("--") ? option.slice(2) : "";
    if (!optionNames.includes(name) || value === undefined || value.startsWith("--")
      || Object.hasOwn(values, name)) {
      throw stageError("RUNTIME_STAGE_ARGUMENT_INVALID", "Runtime staging arguments are invalid.");
    }
    values[name] = value;
  }
  if (optionNames.some((name) => !values[name])) {
    throw stageError("RUNTIME_STAGE_ARGUMENT_INVALID", "Runtime staging arguments are incomplete.");
  }
  return {
    nodePath: values["node-path"],
    nodeModulesRoot: values["node-modules-root"],
    browserCacheRoot: values["browser-cache-root"],
    dependencyManifestPath: values["dependency-manifest"],
    dependencyManifestSha256: values["dependency-manifest-sha256"],
    releasePolicyPath: values["release-policy"],
    releasePolicySha256: values["release-policy-sha256"],
    outputRoot: values["output-root"],
  };
}

async function main() {
  try {
    const result = await stageRuntimeClosure({
      ...parseArguments(process.argv.slice(2)),
      faultPoint: process.env.INTRANET_RUNTIME_STAGE_FAULT_POINT,
    });
    process.stdout.write([
      "INTRANET_RUNTIME_STAGE=PASS",
      `CLOSURE_DIGEST=${result.closureDigest}`,
      `FILE_COUNT=${result.fileCount}`,
      `TOTAL_BYTES=${result.totalBytes}`,
      "",
    ].join("\n"));
  } catch (error) {
    const safeError = typeof error?.code === "string" && error.code.startsWith("RUNTIME_STAGE_");
    process.stdout.write([
      "INTRANET_RUNTIME_STAGE=FAIL",
      `CODE=${safeError ? error.code : "RUNTIME_STAGE_FAILED"}`,
      `ERROR=${safeError
        ? String(error.message).replace(/[\r\n]+/gu, " ")
        : "Runtime staging failed."}`,
      "",
    ].join("\n"));
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
