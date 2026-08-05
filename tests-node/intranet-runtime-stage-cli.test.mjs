import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { link, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cliPath = fileURLToPath(
  new URL("../scripts/intranet-runtime-stage-cli.mjs", import.meta.url),
);

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalJson(value) {
  if (Array.isArray(value)) return JSON.stringify(value.map((entry) => JSON.parse(canonicalJson(entry))));
  if (!value || typeof value !== "object") return JSON.stringify(value);
  return JSON.stringify(Object.fromEntries(
    Object.keys(value).sort((left, right) => left.localeCompare(right, "en"))
      .map((key) => [key, JSON.parse(canonicalJson(value[key]))]),
  ));
}

function treeDigest(entries) {
  const sorted = [...entries].sort((left, right) => (
    Buffer.compare(Buffer.from(left.path, "utf8"), Buffer.from(right.path, "utf8"))
  ));
  return sha256(canonicalJson(sorted.map((entry) => ({
    path: entry.path,
    sha256: sha256(entry.bytes),
    size: entry.bytes.length,
  }))));
}

function runCli(args, cwd, extraEnv = {}) {
  return spawnSync(process.execPath, [cliPath, "stage", ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...extraEnv },
    windowsHide: true,
  });
}

async function inventory(root, relative = "") {
  const result = [];
  const entries = await readdir(path.join(root, relative), { withFileTypes: true });
  entries.sort((left, right) => Buffer.compare(Buffer.from(left.name), Buffer.from(right.name)));
  for (const entry of entries) {
    const entryPath = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) result.push(...await inventory(root, entryPath));
    else result.push({ path: entryPath, bytes: await readFile(path.join(root, ...entryPath.split("/"))) });
  }
  return result;
}

async function createFixture(fixtureRoot, { legacyVersionSource = false } = {}) {
  const nodePath = path.join(fixtureRoot, "acquired", "node.exe");
  const nodeModulesRoot = path.join(fixtureRoot, "acquired", "node_modules");
  const browserCacheRoot = path.join(fixtureRoot, "acquired", "ms-playwright");
  const metadataRoot = path.join(fixtureRoot, "metadata");
  const playwrightRoot = path.join(nodeModulesRoot, "playwright");
  const chromiumRoot = path.join(browserCacheRoot, "chromium_headless_shell-1228");
  await mkdir(playwrightRoot, { recursive: true });
  await mkdir(path.join(chromiumRoot, "chrome-headless-shell-win64"), { recursive: true });
  await mkdir(metadataRoot, { recursive: true });
  const nodeBytes = Buffer.from("fixed-node-runtime\n");
  const packageBytes = Buffer.from('{"name":"playwright","version":"1.61.0"}\n');
  const browserBytes = Buffer.from("fixed-browser-runtime\n");
  await writeFile(nodePath, nodeBytes);
  await writeFile(path.join(playwrightRoot, "package.json"), packageBytes);
  await writeFile(
    path.join(chromiumRoot, "chrome-headless-shell-win64", "headless_shell.exe"),
    browserBytes,
  );
  await writeFile(
    path.join(chromiumRoot, "chrome-headless-shell-win64", "debug.log"),
    "mutable runtime residue\n",
    "utf8",
  );
  const product = { id: "intranet-script-core", version: "0.1.0-stage.1" };
  const dependencyManifest = {
    schemaVersion: "intranet-release-dependency-manifest.v1",
    product: { ...product, packaged: true, closureIdentitySource: "release/payload-manifest.json" },
    components: [
      {
        id: "node-runtime",
        name: "Node.js",
        kind: "runtime",
        version: "fixture",
        releaseInputId: "runtime-node",
        packaged: true,
        fileCount: 1,
        sizeBytes: nodeBytes.length,
        integrity: { algorithm: "SHA-256", scope: "file-bytes", value: sha256(nodeBytes) },
      },
      {
        id: "npm-playwright",
        name: "playwright",
        kind: "npm-package-tree",
        version: "1.61.0",
        releaseInputId: "runtime-playwright",
        packaged: true,
        fileCount: 1,
        sizeBytes: packageBytes.length,
        integrity: {
          algorithm: "SHA-256",
          scope: "canonical-unpacked-tree-v1",
          value: treeDigest([{ path: "package.json", bytes: packageBytes }]),
        },
      },
      {
        id: "chromium-headless-shell",
        name: "Chromium Headless Shell",
        kind: "browser-tree",
        version: "fixture",
        revision: "1228",
        releaseInputId: "runtime-browser-chromium",
        packaged: true,
        fileCount: 1,
        sizeBytes: browserBytes.length,
        integrity: {
          algorithm: "SHA-256",
          scope: "canonical-unpacked-tree-v1",
          value: treeDigest([{
            path: "chrome-headless-shell-win64/headless_shell.exe",
            bytes: browserBytes,
          }]),
        },
      },
      {
        id: "opencode-external-prerequisite",
        name: "OpenCode",
        kind: "external-prerequisite",
        [legacyVersionSource ? "versionSource" : "capabilitySource"]:
          "config/intranet-opencode-supported-combinations.json",
        releaseInputId: null,
        packaged: false,
        fileCount: null,
        sizeBytes: null,
        integrity: null,
      },
    ],
    packagedRuntimeTotals: {
      fileCount: 3,
      sizeBytes: nodeBytes.length + packageBytes.length + browserBytes.length,
    },
    legalMaterialPolicy: { failClosed: true, requiredExternalInputs: [] },
  };
  const releasePolicy = {
    schemaVersion: "intranet-release-policy.v1",
    productId: product.id,
    allowAdditionalInputs: false,
    requiredInputs: [
      {
        id: "runtime-node",
        role: "runtime-node",
        root: "runtime",
        kind: "file",
        sourcePath: "node/node.exe",
        targetPath: "runtime/node/node.exe",
      },
      {
        id: "runtime-playwright",
        role: "runtime-npm-package",
        root: "runtime",
        kind: "tree",
        sourcePath: "node_modules/playwright",
        targetPath: "node_modules/playwright",
      },
      {
        id: "runtime-browser-chromium",
        role: "runtime-browser",
        root: "runtime",
        kind: "tree",
        sourcePath: "playwright-browsers/chromium_headless_shell-1228",
        targetPath: "runtime/playwright-browsers/chromium_headless_shell-1228",
      },
    ],
  };
  const dependencyBytes = Buffer.from(`${JSON.stringify(dependencyManifest, null, 2)}\n`);
  const policyBytes = Buffer.from(`${JSON.stringify(releasePolicy, null, 2)}\n`);
  const dependencyPath = path.join(metadataRoot, "dependencies.json");
  const policyPath = path.join(metadataRoot, "policy.json");
  await writeFile(dependencyPath, dependencyBytes);
  await writeFile(policyPath, policyBytes);
  return {
    nodePath,
    nodeModulesRoot,
    browserCacheRoot,
    dependencyPath,
    dependencySha256: sha256(dependencyBytes),
    policyPath,
    policySha256: sha256(policyBytes),
    chromiumRoot,
  };
}

function argsFor(fixture, outputRoot) {
  return [
    "--node-path", fixture.nodePath,
    "--node-modules-root", fixture.nodeModulesRoot,
    "--browser-cache-root", fixture.browserCacheRoot,
    "--dependency-manifest", fixture.dependencyPath,
    "--dependency-manifest-sha256", fixture.dependencySha256,
    "--release-policy", fixture.policyPath,
    "--release-policy-sha256", fixture.policySha256,
    "--output-root", outputRoot,
  ];
}

test("runtime staging excludes only the declared Chromium debug residue and publishes the exact deterministic closure", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-runtime-stage-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createFixture(fixtureRoot);
  const firstOutput = path.join(fixtureRoot, "runtime-a");
  const secondOutput = path.join(fixtureRoot, "runtime-b");

  const first = runCli(argsFor(fixture, firstOutput), fixtureRoot);
  const second = runCli(argsFor(fixture, secondOutput), fixtureRoot);

  assert.equal(first.status, 0, first.stderr || first.stdout);
  assert.equal(second.status, 0, second.stderr || second.stdout);
  assert.match(first.stdout, /^INTRANET_RUNTIME_STAGE=PASS$/m);
  assert.match(first.stdout, /^FILE_COUNT=3$/m);
  assert.equal(first.stderr, "");
  assert.deepEqual(await inventory(firstOutput), await inventory(secondOutput));
  const stagedPaths = (await inventory(firstOutput)).map((entry) => entry.path);
  assert.deepEqual(stagedPaths, [
    "node/node.exe",
    "node_modules/playwright/package.json",
    "playwright-browsers/chromium_headless_shell-1228/chrome-headless-shell-win64/headless_shell.exe",
  ]);
});

test("runtime staging rejects a legacy OpenCode versionSource dependency declaration", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-runtime-stage-legacy-source-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createFixture(fixtureRoot, { legacyVersionSource: true });
  const outputRoot = path.join(fixtureRoot, "runtime");

  const result = runCli(argsFor(fixture, outputRoot), fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RUNTIME_STAGE_DEPENDENCY_MANIFEST_INVALID$/m);
  await assert.rejects(stat(outputRoot), { code: "ENOENT" });
});

test("runtime staging rejects any undeclared residue and leaves no output root", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-runtime-stage-drift-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createFixture(fixtureRoot);
  await writeFile(path.join(fixture.chromiumRoot, "unexpected.tmp"), "not allowlisted\n", "utf8");
  const outputRoot = path.join(fixtureRoot, "runtime");

  const result = runCli(argsFor(fixture, outputRoot), fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^INTRANET_RUNTIME_STAGE=FAIL$/m);
  assert.match(result.stdout, /^CODE=RUNTIME_STAGE_COMPONENT_DRIFT$/m);
  assert.equal(result.stderr, "");
  await assert.rejects(stat(outputRoot), { code: "ENOENT" });
});

test("runtime staging rejects hard-linked acquisition files without publishing output", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-runtime-stage-hardlink-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createFixture(fixtureRoot);
  await link(
    path.join(fixture.nodeModulesRoot, "playwright", "package.json"),
    path.join(fixture.nodeModulesRoot, "playwright", "alias.json"),
  );
  const outputRoot = path.join(fixtureRoot, "runtime");

  const result = runCli(argsFor(fixture, outputRoot), fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^CODE=RUNTIME_STAGE_COMPONENT_UNSAFE$/m);
  assert.equal(result.stderr, "");
  await assert.rejects(stat(outputRoot), { code: "ENOENT" });
});

test("runtime staging fault injection cleans its private stage and never publishes a partial root", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-runtime-stage-fault-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createFixture(fixtureRoot);
  const outputRoot = path.join(fixtureRoot, "runtime");

  const result = runCli(
    argsFor(fixture, outputRoot),
    fixtureRoot,
    { INTRANET_RUNTIME_STAGE_FAULT_POINT: "after-copy" },
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^CODE=RUNTIME_STAGE_FAULT_INJECTED$/m);
  assert.equal(result.stderr, "");
  await assert.rejects(stat(outputRoot), { code: "ENOENT" });
  assert.deepEqual(
    (await readdir(fixtureRoot)).filter((name) => name.startsWith(".intranet-runtime-stage-")),
    [],
  );
});

test("runtime staging preserves an unbound stage when identity capture fails", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-runtime-stage-unbound-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createFixture(fixtureRoot);
  const outputRoot = path.join(fixtureRoot, "runtime");

  const result = runCli(
    argsFor(fixture, outputRoot),
    fixtureRoot,
    { INTRANET_RUNTIME_STAGE_FAULT_POINT: "after-stage-mkdir-before-identity" },
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^CODE=RUNTIME_STAGE_RECOVERY_REQUIRED$/m);
  assert.equal(result.stderr, "");
  await assert.rejects(stat(outputRoot), { code: "ENOENT" });
  const preservedStages = (await readdir(fixtureRoot))
    .filter((name) => name.startsWith(".intranet-runtime-stage-"));
  assert.equal(preservedStages.length, 1);
});

test("runtime staging maps native filesystem failures to content-free stable CLI errors", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-runtime-stage-safe-error-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createFixture(fixtureRoot);
  const missingParent = path.join(fixtureRoot, "SECRET-SENTINEL-PATH", "runtime");

  const result = runCli(argsFor(fixture, missingParent), fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^CODE=RUNTIME_STAGE_OUTPUT_INVALID$/m);
  assert.doesNotMatch(result.stdout, /SECRET-SENTINEL-PATH|intra-runtime-stage-safe-error/iu);
  assert.equal(result.stderr, "");
});

test("runtime staging rejects pairwise-overlapping acquisition roots before reading components", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-runtime-stage-overlap-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createFixture(fixtureRoot);
  const args = argsFor(fixture, path.join(fixtureRoot, "runtime"));
  const browserOption = args.indexOf("--browser-cache-root");
  args[browserOption + 1] = fixture.nodeModulesRoot;

  const result = runCli(args, fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^CODE=RUNTIME_STAGE_PATH_OVERLAP$/m);
  assert.equal(result.stderr, "");
});

test("runtime staging rejects Windows superscript device and GLOBALROOT absolute paths", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-runtime-stage-device-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createFixture(fixtureRoot);
  const deviceResult = runCli(argsFor(fixture, path.join(fixtureRoot, "COM¹")), fixtureRoot);
  assert.notEqual(deviceResult.status, 0);
  assert.match(deviceResult.stdout, /^CODE=RUNTIME_STAGE_PATH_UNSAFE$/m);
  assert.equal(deviceResult.stderr, "");

  const globalRootArgs = argsFor(fixture, path.join(fixtureRoot, "runtime"));
  const nodeOption = globalRootArgs.indexOf("--node-path");
  globalRootArgs[nodeOption + 1] = "\\\\?\\GLOBALROOT\\Device\\HarddiskVolumeShadowCopy1\\node.exe";
  const globalRootResult = runCli(globalRootArgs, fixtureRoot);
  assert.notEqual(globalRootResult.status, 0);
  assert.match(globalRootResult.stdout, /^CODE=RUNTIME_STAGE_PATH_UNSAFE$/m);
  assert.equal(globalRootResult.stderr, "");
});

test("runtime staging rejects ADS and non-NFC absolute arguments before filesystem access", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-runtime-stage-absolute-path-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createFixture(fixtureRoot);
  const adsArgs = argsFor(fixture, path.join(fixtureRoot, "runtime"));
  const nodeOption = adsArgs.indexOf("--node-path");
  adsArgs[nodeOption + 1] = `${fixture.nodePath}:hidden`;
  const adsResult = runCli(adsArgs, fixtureRoot);
  assert.notEqual(adsResult.status, 0);
  assert.match(adsResult.stdout, /^CODE=RUNTIME_STAGE_PATH_UNSAFE$/m);
  assert.equal(adsResult.stderr, "");

  const decomposedOutput = path.join(fixtureRoot, "runtime-e\u0301");
  assert.notEqual(decomposedOutput, decomposedOutput.normalize("NFC"));
  const nfcResult = runCli(argsFor(fixture, decomposedOutput), fixtureRoot);
  assert.notEqual(nfcResult.status, 0);
  assert.match(nfcResult.stdout, /^CODE=RUNTIME_STAGE_PATH_UNSAFE$/m);
  assert.equal(nfcResult.stderr, "");
});
