import { lstat, realpath } from "node:fs/promises";
import path from "node:path";

import { createIntranetPlaywrightRunner } from "./intranet-playwright-runner.mjs";
import { createIntranetWorkbench } from "./intranet-workbench.mjs";

export async function createIntranetProductionWorkbench({
  productRoot,
  instanceRoot,
  env = process.env,
  runtimeFactory,
  runnerFactory = createIntranetPlaywrightRunner,
} = {}) {
  if (typeof productRoot !== "string" || !productRoot.trim()) {
    throw new TypeError("productRoot is required");
  }
  if (!path.isAbsolute(productRoot)) {
    throw configurationError(
      "INTRANET_PRODUCT_ROOT_ABSOLUTE_REQUIRED",
      "productRoot must be an absolute path",
    );
  }
  if (typeof instanceRoot !== "string" || !instanceRoot.trim()) {
    throw new TypeError("instanceRoot is required");
  }
  if (!path.isAbsolute(instanceRoot)) {
    throw configurationError(
      "INTRANET_INSTANCE_ROOT_ABSOLUTE_REQUIRED",
      "instanceRoot must be an absolute path",
    );
  }
  const resolvedProductRoot = path.resolve(productRoot);
  const resolvedInstanceRoot = path.resolve(instanceRoot);
  if (
    isInsideOrSame(resolvedProductRoot, resolvedInstanceRoot)
    || isInsideOrSame(resolvedInstanceRoot, resolvedProductRoot)
  ) {
    throw configurationError(
      "INTRANET_INSTANCE_ROOT_OVERLAPS_PRODUCT",
      "instanceRoot and productRoot must not overlap",
    );
  }
  await assertRootDirectory(resolvedProductRoot, "PRODUCT");
  await assertRootDirectory(resolvedInstanceRoot, "INSTANCE");
  const createRuntime = runtimeFactory ?? await loadDefaultRuntimeFactory();
  if (typeof createRuntime !== "function") {
    throw new TypeError("runtimeFactory must be a function");
  }
  const runtime = await createRuntime({
    productRoot: resolvedProductRoot,
    workspaceRoot: resolvedProductRoot,
    env,
  });
  if (!runtime || typeof runtime !== "object") {
    throw new TypeError("runtimeFactory must return a runtime configuration");
  }
  const sessionSensitiveValues = [];
  appendRuntimeSensitiveValues(sessionSensitiveValues, runtime.resolvedSensitiveValues);
  const scriptDevelopment = bindRuntimeScriptDevelopment({
    runtime,
    sessionSensitiveValues,
  });
  if (typeof runnerFactory !== "function") {
    throw new TypeError("runnerFactory must be a function");
  }
  const playwrightRunner = await runnerFactory({
    productRoot: resolvedProductRoot,
    instanceRoot: resolvedInstanceRoot,
    env,
    resolveTarget: runtime.resolveExecutionTarget,
  });
  if (!playwrightRunner || typeof playwrightRunner !== "object") {
    throw new TypeError("runnerFactory must return a runner configuration");
  }
  const workbench = createIntranetWorkbench({
    workspaceRoot: resolvedInstanceRoot,
    env,
    scriptDevelopment,
    playwrightRunner,
    runAuthorization: runtime.runAuthorization,
    generationProfiles: runtime.generationProfiles ?? [],
    sensitiveValues: sessionSensitiveValues,
  });
  await workbench.reconcileInterruptedRuns();
  return workbench;
}

function bindRuntimeScriptDevelopment({ runtime, sessionSensitiveValues }) {
  const source = runtime.scriptDevelopment;
  if (!source || typeof source !== "object" || typeof source.configureTarget !== "function") {
    return source;
  }
  const bound = {};
  for (const name of ["doctor", "preflight", "getTargetConfiguration", "develop", "validate"]) {
    if (typeof source[name] === "function") bound[name] = source[name].bind(source);
  }
  return Object.freeze({
    ...bound,
    async configureTarget(input) {
      try {
        return await source.configureTarget.call(source, input);
      } finally {
        appendRuntimeSensitiveValues(sessionSensitiveValues, runtime.resolvedSensitiveValues);
      }
    },
  });
}

function appendRuntimeSensitiveValues(sessionValues, runtimeValues) {
  const known = new Set(sessionValues);
  for (const entry of Array.isArray(runtimeValues) ? runtimeValues : []) {
    const value = entry && typeof entry === "object" && !Array.isArray(entry)
      ? entry.value
      : entry;
    if (value === undefined || value === null) continue;
    const normalized = String(value);
    if (!normalized || known.has(normalized)) continue;
    known.add(normalized);
    sessionValues.push(normalized);
  }
}

function configurationError(code, message) {
  const error = new TypeError(message);
  error.code = code;
  return error;
}

function isInsideOrSame(parentPath, candidatePath) {
  const relative = path.relative(parentPath, candidatePath);
  return relative === ""
    || (!path.isAbsolute(relative) && !relative.startsWith(`..${path.sep}`) && relative !== "..");
}

async function assertRootDirectory(rootPath, kind) {
  let stats;
  try {
    stats = await lstat(rootPath);
  } catch (error) {
    if (error?.code === "ENOENT") {
      throw configurationError(
        `INTRANET_${kind}_ROOT_NOT_DIRECTORY`,
        `${kind.toLowerCase()}Root must be an existing directory`,
      );
    }
    throw error;
  }
  if (stats.isSymbolicLink()) {
    throw configurationError(
      `INTRANET_${kind}_ROOT_SYMLINK_FORBIDDEN`,
      `${kind.toLowerCase()}Root must not be a symlink or junction`,
    );
  }
  if (!stats.isDirectory()) {
    throw configurationError(
      `INTRANET_${kind}_ROOT_NOT_DIRECTORY`,
      `${kind.toLowerCase()}Root must be an existing directory`,
    );
  }
  const canonicalRoot = await realpath(rootPath);
  if (!pathsEqual(canonicalRoot, rootPath)) {
    throw configurationError(
      `INTRANET_${kind}_ROOT_SYMLINK_FORBIDDEN`,
      `${kind.toLowerCase()}Root must not be reached through a symlink or junction`,
    );
  }
}

function pathsEqual(left, right) {
  const normalizedLeft = path.resolve(left);
  const normalizedRight = path.resolve(right);
  return process.platform === "win32"
    ? normalizedLeft.toLowerCase() === normalizedRight.toLowerCase()
    : normalizedLeft === normalizedRight;
}

async function loadDefaultRuntimeFactory() {
  const runtime = await import("./intranet-opencode-runtime.mjs");
  if (typeof runtime.createInstalledOpenCodeRuntime !== "function") {
    throw new TypeError("createInstalledOpenCodeRuntime is required");
  }
  return runtime.createInstalledOpenCodeRuntime;
}
