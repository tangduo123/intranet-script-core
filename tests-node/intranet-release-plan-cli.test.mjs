import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  link,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cliPath = fileURLToPath(
  new URL("../scripts/intranet-release-plan-cli.mjs", import.meta.url),
);
const releaseCliPath = fileURLToPath(
  new URL("../scripts/intranet-release-cli.mjs", import.meta.url),
);
const FIXTURE_VERSION = "1.2.3-rc.1";
const FIXTURE_TAG_NAME = `intranet-script-core-${FIXTURE_VERSION}`;

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort((left, right) => left.localeCompare(right, "en"))
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw new Error(`${command} failed\n${result.stdout}\n${result.stderr}`);
  }
  return result.stdout.trim();
}

function runCli(fixture, outputManifest = fixture.outputManifest, extraEnv = {}) {
  return spawnSync(process.execPath, [
    cliPath,
    "create",
    "--source-root", fixture.sourceRoot,
    "--runtime-root", fixture.runtimeRoot,
    "--source-allowlist", fixture.allowlistPath,
    "--product-version", FIXTURE_VERSION,
    "--output-manifest", outputManifest,
  ], {
    cwd: fixture.fixtureRoot,
    encoding: "utf8",
    env: { ...process.env, ...extraEnv },
    windowsHide: true,
  });
}

function startCliAtPublicationBarrier(
  fixture,
  barrierPoint = "after-output-parent-bind",
) {
  const child = spawn(process.execPath, [
    cliPath,
    "create",
    "--source-root", fixture.sourceRoot,
    "--runtime-root", fixture.runtimeRoot,
    "--source-allowlist", fixture.allowlistPath,
    "--product-version", FIXTURE_VERSION,
    "--output-manifest", fixture.outputManifest,
  ], {
    cwd: fixture.fixtureRoot,
    encoding: "utf8",
    env: {
      ...process.env,
      INTRANET_RELEASE_PLAN_TEST_BARRIER_POINT: barrierPoint,
    },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => { stdout += chunk; });
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  const completed = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (status) => resolve({ status, stdout, stderr }));
  });
  const barrierReached = new Promise((resolve, reject) => {
    const onMessage = (message) => {
      child.off("close", onClose);
      resolve(message);
    };
    const onClose = (status) => {
      child.off("message", onMessage);
      reject(new Error(`release-plan child closed before the publication barrier (${status})`));
    };
    child.once("message", onMessage);
    child.once("close", onClose);
  });
  return { barrierReached, child, completed };
}

async function continueCliFromPublicationBarrier(
  child,
  barrierPoint = "after-output-parent-bind",
) {
  await new Promise((resolve, reject) => {
    child.send({
      schemaVersion: "intranet-release-plan-test-barrier.v1",
      action: "continue",
      point: barrierPoint,
    }, (error) => (error ? reject(error) : resolve()));
  });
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

function createPe64Fixture() {
  const bytes = Buffer.alloc(512);
  bytes.write("MZ", 0, "ascii");
  bytes.writeUInt32LE(0x80, 0x3c);
  bytes.write("PE\0\0", 0x80, "binary");
  bytes.writeUInt16LE(0x8664, 0x84);
  bytes.writeUInt16LE(1, 0x86);
  bytes.writeUInt32LE(0, 0x88);
  bytes.writeUInt16LE(0xf0, 0x94);
  bytes.writeUInt16LE(0x22, 0x96);
  bytes.writeUInt16LE(0x20b, 0x98);
  return bytes;
}

function encodeWindowsJobRunnerCarrier(executableBytes) {
  return Buffer.from(`${executableBytes.toString("hex")}\n`, "utf8");
}

function createWindowsJobRunnerManifest({ sourceBytes, carrierBytes, executableBytes }) {
  return {
    schemaVersion: "intranet-windows-job-runner-manifest.v2",
    protocolVersion: "intranet-windows-job-runner.v1",
    minimumWindows: {
      build: 14393,
      jobListAttribute: "PROC_THREAD_ATTRIBUTE_JOB_LIST",
    },
    source: {
      path: "intranet-windows-job-runner.cs",
      bytes: sourceBytes.length,
      sha256: sha256(sourceBytes),
    },
    carrier: {
      path: "intranet-windows-job-runner.exe.hex",
      bytes: carrierBytes.length,
      sha256: sha256(carrierBytes),
      encoding: "lowercase-hex-lf-utf8.v1",
    },
    executable: {
      path: "intranet-windows-job-runner.exe",
      bytes: executableBytes.length,
      sha256: sha256(executableBytes),
      peMachine: "0x8664",
      architecture: "x64",
      runtime: "netfx4",
    },
    compiler: {
      path: "Microsoft.NET/Framework64/v4.0.30319/csc.exe",
      fileVersion: "4.8.9256.0",
      sha256: "1".repeat(64),
      arguments: [
        "/nologo",
        "/target:exe",
        "/platform:x64",
        "/out:<build-root>/intranet-windows-job-runner.exe",
        "<source>/intranet-windows-job-runner.cs",
      ],
    },
    normalizer: {
      path: "scripts/intranet-windows-job-runner-build.mjs",
      bytes: 1,
      sha256: "2".repeat(64),
      policy: "pe-coff-timestamp-zero-and-module-mvid-zero.v1",
    },
  };
}

async function createFixture(t) {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-plan-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const sourceRoot = path.join(fixtureRoot, "source");
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  const releaseInputRoot = path.join(fixtureRoot, "release-input");
  const outputManifest = path.join(releaseInputRoot, "release-plan.json");
  const appBytes = Buffer.from("export const ready = true;\n", "utf8");
  const nodeBytes = Buffer.from("fixed-node-runtime\n", "utf8");
  const jobRunnerSourceBytes = Buffer.from(
    "using System; namespace IntranetScriptCore { internal static class WindowsJobRunner {} }\n",
    "utf8",
  );
  const jobRunnerExecutableBytes = createPe64Fixture();
  const jobRunnerCarrierBytes = encodeWindowsJobRunnerCarrier(jobRunnerExecutableBytes);
  const jobRunnerManifest = createWindowsJobRunnerManifest({
    sourceBytes: jobRunnerSourceBytes,
    carrierBytes: jobRunnerCarrierBytes,
    executableBytes: jobRunnerExecutableBytes,
  });
  const jobRunnerManifestBytes = Buffer.from(
    `${JSON.stringify(jobRunnerManifest, null, 2)}\n`,
    "utf8",
  );
  const jobRunnerManifestDigest = sha256(jobRunnerManifestBytes);
  const launcherBytes = Buffer.from([
    "#!/usr/bin/env node",
    `const WINDOWS_JOB_MANIFEST_SHA256 = "${jobRunnerManifestDigest}";`,
    "",
  ].join("\n"), "utf8");
  const dataLoaderBytes = Buffer.from("export const fixture = true;\n", "utf8");
  const supportedCombinationsBytes = Buffer.from(`${JSON.stringify({
    schemaVersion: "intranet-opencode-supported-combinations.v1",
    combinations: [{
      dataLoaderDigest: sha256(dataLoaderBytes),
      mcpLauncherDigest: sha256(launcherBytes),
      windowsJobRunnerContractVersion: jobRunnerManifest.protocolVersion,
      windowsJobRunnerManifestDigest: jobRunnerManifestDigest,
    }],
  }, null, 2)}\n`, "utf8");
  const runtimeTreeEntries = [
    { path: "z.txt", bytes: Buffer.from("z\n", "utf8") },
    { path: "é.txt", bytes: Buffer.from("accent\n", "utf8") },
  ];
  const requiredInputs = [
    {
      id: "product-entry",
      role: "product-entry",
      root: "source",
      kind: "file",
      sourcePath: "app/server.mjs",
      targetPath: "app/server.mjs",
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
      id: "runtime-node",
      role: "runtime-node",
      root: "runtime",
      kind: "file",
      sourcePath: "node/node.exe",
      targetPath: "runtime/node/node.exe",
    },
    {
      id: "asset-supported-combinations",
      role: "product-asset",
      root: "source",
      kind: "file",
      sourcePath: "config/intranet-opencode-supported-combinations.json",
      targetPath: "config/intranet-opencode-supported-combinations.json",
    },
    {
      id: "asset-playwright-mcp-launcher",
      role: "product-asset",
      root: "source",
      kind: "file",
      sourcePath: "config/intranet-opencode/bin/playwright-mcp-launcher.mjs",
      targetPath: "config/intranet-opencode/bin/playwright-mcp-launcher.mjs",
    },
    {
      id: "asset-windows-job-runner-source",
      role: "product-asset",
      root: "source",
      kind: "file",
      sourcePath: "config/intranet-opencode/bin/intranet-windows-job-runner.cs",
      targetPath: "config/intranet-opencode/bin/intranet-windows-job-runner.cs",
    },
    {
      id: "asset-windows-job-runner-carrier",
      role: "product-asset",
      root: "source",
      kind: "file",
      sourcePath: "config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex",
      targetPath: "config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex",
    },
    {
      id: "asset-windows-job-runner-manifest",
      role: "product-asset",
      root: "source",
      kind: "file",
      sourcePath: "config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json",
      targetPath: "config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json",
    },
    {
      id: "asset-test-data-loader",
      role: "product-asset",
      root: "source",
      kind: "file",
      sourcePath: "src/data/testData.ts",
      targetPath: "src/data/testData.ts",
    },
  ];
  const policyBytes = Buffer.from(`${JSON.stringify({
    schemaVersion: "intranet-release-policy.v1",
    productId: "intranet-script-core",
    allowAdditionalInputs: false,
    requiredInputs,
  }, null, 2)}\n`, "utf8");

  await mkdir(path.join(sourceRoot, "app"), { recursive: true });
  await mkdir(path.join(sourceRoot, "config", "intranet-opencode", "bin"), { recursive: true });
  await mkdir(path.join(sourceRoot, "src", "data"), { recursive: true });
  await mkdir(path.join(runtimeRoot, "node"), { recursive: true });
  await mkdir(path.join(runtimeRoot, "node_modules", "playwright"), { recursive: true });
  await mkdir(releaseInputRoot, { recursive: true });
  await writeFile(path.join(sourceRoot, "app", "server.mjs"), appBytes);
  await writeFile(path.join(sourceRoot, "config", "intranet-release-policy.json"), policyBytes);
  await writeFile(
    path.join(sourceRoot, "config", "intranet-opencode-supported-combinations.json"),
    supportedCombinationsBytes,
  );
  await writeFile(
    path.join(sourceRoot, "config", "intranet-opencode", "bin", "playwright-mcp-launcher.mjs"),
    launcherBytes,
  );
  await writeFile(
    path.join(sourceRoot, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.cs"),
    jobRunnerSourceBytes,
  );
  await writeFile(
    path.join(sourceRoot, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.exe.hex"),
    jobRunnerCarrierBytes,
  );
  await writeFile(
    path.join(sourceRoot, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.manifest.json"),
    jobRunnerManifestBytes,
  );
  await writeFile(path.join(sourceRoot, "src", "data", "testData.ts"), dataLoaderBytes);
  await writeFile(path.join(runtimeRoot, "node", "node.exe"), nodeBytes);
  for (const entry of runtimeTreeEntries) {
    await writeFile(
      path.join(runtimeRoot, "node_modules", "playwright", entry.path),
      entry.bytes,
    );
  }

  run("git", ["init", "-b", "main"], sourceRoot);
  run("git", ["config", "user.email", "release-plan@example.invalid"], sourceRoot);
  run("git", ["config", "user.name", "Release Plan Fixture"], sourceRoot);
  run("git", ["add", "."], sourceRoot);
  run("git", ["commit", "-m", "fixed release source"], sourceRoot);
  const sourceCommit = run("git", ["rev-parse", "HEAD"], sourceRoot);
  run("git", ["tag", "-a", FIXTURE_TAG_NAME, "-m", `release ${FIXTURE_TAG_NAME}`], sourceRoot);
  const sourceTagObjectId = run(
    "git",
    ["rev-parse", `refs/tags/${FIXTURE_TAG_NAME}^{tag}`],
    sourceRoot,
  );
  const productionDependencyDigest = sha256(canonicalJson([{
    path: "app/server.mjs",
    sha256: sha256(appBytes),
  }]));
  const allowlistBytes = Buffer.from(`${JSON.stringify({
    schemaVersion: 1,
    milestone: "INTRA-4",
    expectedBranch: "main",
    baseCommit: sourceCommit,
    allowedChangedPaths: [],
    productionScanPaths: ["app/server.mjs"],
    productionEntrypoints: ["app/server.mjs"],
    productionModulePaths: ["app/server.mjs"],
    productionAssetPaths: [],
    productionDependencyDigest,
  }, null, 2)}\n`, "utf8");
  const allowlistPath = path.join(releaseInputRoot, "source-allowlist.json");
  await writeFile(allowlistPath, allowlistBytes);

  return {
    fixtureRoot,
    sourceRoot,
    runtimeRoot,
    releaseInputRoot,
    outputManifest,
    allowlistPath,
    allowlistBytes,
    policyBytes,
    requiredInputs,
    appBytes,
    nodeBytes,
    supportedCombinationsBytes,
    launcherBytes,
    jobRunnerSourceBytes,
    jobRunnerCarrierBytes,
    jobRunnerExecutableBytes,
    jobRunnerManifest,
    jobRunnerManifestBytes,
    jobRunnerManifestDigest,
    dataLoaderBytes,
    runtimeTreeEntries,
    sourceCommit,
    sourceTagObjectId,
    productionDependencyDigest,
  };
}

async function commitPolicyAndRebindAllowlist(fixture, policy) {
  const policyBytes = Buffer.from(`${JSON.stringify(policy, null, 2)}\n`, "utf8");
  await writeFile(
    path.join(fixture.sourceRoot, "config", "intranet-release-policy.json"),
    policyBytes,
  );
  run("git", ["add", "."], fixture.sourceRoot);
  run("git", ["commit", "-m", "update release policy"], fixture.sourceRoot);
  const sourceCommit = run("git", ["rev-parse", "HEAD"], fixture.sourceRoot);
  run("git", ["tag", "-d", FIXTURE_TAG_NAME], fixture.sourceRoot);
  run(
    "git",
    ["tag", "-a", FIXTURE_TAG_NAME, "-m", `release ${FIXTURE_TAG_NAME}`],
    fixture.sourceRoot,
  );
  const sourceTagObjectId = run(
    "git",
    ["rev-parse", `refs/tags/${FIXTURE_TAG_NAME}^{tag}`],
    fixture.sourceRoot,
  );
  const allowlist = JSON.parse(fixture.allowlistBytes.toString("utf8"));
  allowlist.baseCommit = sourceCommit;
  const allowlistBytes = Buffer.from(`${JSON.stringify(allowlist, null, 2)}\n`, "utf8");
  await writeFile(fixture.allowlistPath, allowlistBytes);
  Object.assign(fixture, {
    policyBytes,
    sourceCommit,
    sourceTagObjectId,
    allowlistBytes,
  });
}

async function bindDependencyManifest(
  fixture,
  { includeVendorManifest = false, legacyVersionSource = false } = {},
) {
  const runtimeTreeSize = fixture.runtimeTreeEntries
    .reduce((total, entry) => total + entry.bytes.length, 0);
  const dependencyManifest = {
    schemaVersion: "intranet-release-dependency-manifest.v1",
    product: {
      id: "intranet-script-core",
      version: "1.2.3-rc.1",
      packaged: true,
      closureIdentitySource: "release/payload-manifest.json",
    },
    components: [
      {
        id: "runtime-playwright-component",
        name: "playwright",
        kind: "npm-package-tree",
        version: "1.61.0",
        releaseInputId: "runtime-playwright",
        packaged: true,
        fileCount: fixture.runtimeTreeEntries.length,
        sizeBytes: runtimeTreeSize,
        integrity: {
          algorithm: "SHA-256",
          scope: "canonical-unpacked-tree-v1",
          value: treeDigest(fixture.runtimeTreeEntries),
        },
      },
      {
        id: "runtime-node-component",
        name: "Node.js",
        kind: "runtime",
        version: "24.14.1",
        releaseInputId: "runtime-node",
        packaged: true,
        fileCount: 1,
        sizeBytes: fixture.nodeBytes.length,
        integrity: {
          algorithm: "SHA-256",
          scope: "file-bytes",
          value: sha256(fixture.nodeBytes),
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
      fileCount: fixture.runtimeTreeEntries.length + 1,
      sizeBytes: runtimeTreeSize + fixture.nodeBytes.length,
    },
    legalMaterialPolicy: { failClosed: true, requiredExternalInputs: [] },
  };
  await mkdir(path.join(fixture.sourceRoot, "release"), { recursive: true });
  await writeFile(
    path.join(fixture.sourceRoot, "release", "dependency-manifest.json"),
    `${JSON.stringify(dependencyManifest, null, 2)}\n`,
    "utf8",
  );
  if (includeVendorManifest) {
    await writeFile(
      path.join(fixture.sourceRoot, "release", "vendor-exceptions.json"),
      '{"schemaVersion":"fixture-vendor-exceptions.v1"}\n',
      "utf8",
    );
  }
  await commitPolicyAndRebindAllowlist(fixture, {
    schemaVersion: "intranet-release-policy.v1",
    productId: "intranet-script-core",
    allowAdditionalInputs: false,
    requiredInputs: [
      ...fixture.requiredInputs,
      {
        id: "dependency-manifest",
        role: "dependency-manifest",
        root: "source",
        kind: "file",
        sourcePath: "release/dependency-manifest.json",
        targetPath: "release/dependency-manifest.json",
      },
      ...(includeVendorManifest ? [{
        id: "release-vendor-exceptions",
        role: "dependency-manifest",
        root: "source",
        kind: "file",
        sourcePath: "release/vendor-exceptions.json",
        targetPath: "release/vendor-exceptions.json",
      }] : []),
    ],
  });
}

async function bindProductAssetContracts(fixture, {
  dataLoaderBytes,
  dataLoaderDigest = sha256(dataLoaderBytes),
}) {
  const launcherBytes = Buffer.from([
    "#!/usr/bin/env node",
    `const WINDOWS_JOB_MANIFEST_SHA256 = "${fixture.jobRunnerManifestDigest}";`,
    "",
  ].join("\n"), "utf8");
  await mkdir(
    path.join(fixture.sourceRoot, "config", "intranet-opencode", "bin"),
    { recursive: true },
  );
  await mkdir(path.join(fixture.sourceRoot, "src", "data"), { recursive: true });
  await writeFile(
    path.join(fixture.sourceRoot, "config", "intranet-opencode-supported-combinations.json"),
    `${JSON.stringify({
      schemaVersion: "intranet-opencode-supported-combinations.v1",
      combinations: [{
        dataLoaderDigest,
        mcpLauncherDigest: sha256(launcherBytes),
        windowsJobRunnerContractVersion: fixture.jobRunnerManifest.protocolVersion,
        windowsJobRunnerManifestDigest: sha256(fixture.jobRunnerManifestBytes),
      }],
    }, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    path.join(fixture.sourceRoot, "config", "intranet-opencode", "bin", "playwright-mcp-launcher.mjs"),
    launcherBytes,
  );
  await writeFile(
    path.join(fixture.sourceRoot, "src", "data", "testData.ts"),
    dataLoaderBytes,
  );
  await commitPolicyAndRebindAllowlist(fixture, {
    schemaVersion: "intranet-release-policy.v1",
    productId: "intranet-script-core",
    allowAdditionalInputs: false,
    requiredInputs: fixture.requiredInputs,
  });
}

async function mutateWindowsJobRunnerManifest(fixture, mutate) {
  const manifest = structuredClone(fixture.jobRunnerManifest);
  mutate(manifest);
  await writeFile(
    path.join(
      fixture.sourceRoot,
      "config",
      "intranet-opencode",
      "bin",
      "intranet-windows-job-runner.manifest.json",
    ),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
  await commitPolicyAndRebindAllowlist(
    fixture,
    JSON.parse(fixture.policyBytes.toString("utf8")),
  );
}

async function rebindWindowsJobRunnerCarrier(fixture, carrierBytes) {
  const manifest = structuredClone(fixture.jobRunnerManifest);
  manifest.carrier.bytes = carrierBytes.length;
  manifest.carrier.sha256 = sha256(carrierBytes);
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  const manifestDigest = sha256(manifestBytes);
  const launcherBytes = Buffer.from([
    "#!/usr/bin/env node",
    `const WINDOWS_JOB_MANIFEST_SHA256 = "${manifestDigest}";`,
    "",
  ].join("\n"), "utf8");
  const supported = JSON.parse(fixture.supportedCombinationsBytes.toString("utf8"));
  supported.combinations[0].mcpLauncherDigest = sha256(launcherBytes);
  supported.combinations[0].windowsJobRunnerManifestDigest = manifestDigest;
  const binRoot = path.join(fixture.sourceRoot, "config", "intranet-opencode", "bin");
  await Promise.all([
    writeFile(path.join(binRoot, "intranet-windows-job-runner.exe.hex"), carrierBytes),
    writeFile(path.join(binRoot, "intranet-windows-job-runner.manifest.json"), manifestBytes),
    writeFile(path.join(binRoot, "playwright-mcp-launcher.mjs"), launcherBytes),
    writeFile(
      path.join(fixture.sourceRoot, "config", "intranet-opencode-supported-combinations.json"),
      `${JSON.stringify(supported, null, 2)}\n`,
      "utf8",
    ),
  ]);
  await commitPolicyAndRebindAllowlist(
    fixture,
    JSON.parse(fixture.policyBytes.toString("utf8")),
  );
}

async function rebindWindowsJobRunnerExecutable(fixture, executableBytes) {
  const carrierBytes = encodeWindowsJobRunnerCarrier(executableBytes);
  const manifest = structuredClone(fixture.jobRunnerManifest);
  manifest.carrier.bytes = carrierBytes.length;
  manifest.carrier.sha256 = sha256(carrierBytes);
  manifest.executable.bytes = executableBytes.length;
  manifest.executable.sha256 = sha256(executableBytes);
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  const manifestDigest = sha256(manifestBytes);
  const launcherBytes = Buffer.from(
    fixture.launcherBytes.toString("utf8").replace(
      fixture.jobRunnerManifestDigest,
      manifestDigest,
    ),
    "utf8",
  );
  const supported = JSON.parse(fixture.supportedCombinationsBytes.toString("utf8"));
  supported.combinations[0].mcpLauncherDigest = sha256(launcherBytes);
  supported.combinations[0].windowsJobRunnerManifestDigest = manifestDigest;
  const binRoot = path.join(fixture.sourceRoot, "config", "intranet-opencode", "bin");
  await Promise.all([
    writeFile(path.join(binRoot, "intranet-windows-job-runner.exe.hex"), carrierBytes),
    writeFile(path.join(binRoot, "intranet-windows-job-runner.manifest.json"), manifestBytes),
    writeFile(path.join(binRoot, "playwright-mcp-launcher.mjs"), launcherBytes),
    writeFile(
      path.join(fixture.sourceRoot, "config", "intranet-opencode-supported-combinations.json"),
      `${JSON.stringify(supported, null, 2)}\n`,
      "utf8",
    ),
  ]);
  await commitPolicyAndRebindAllowlist(
    fixture,
    JSON.parse(fixture.policyBytes.toString("utf8")),
  );
}

test("create emits a canonical plan bound to clean source and exact runtime identities", async (t) => {
  const fixture = await createFixture(t);

  const result = runCli(fixture);

  assert.equal(result.status, 0, result.stdout);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^INTRANET_RELEASE_PLAN=PASS$/m);
  assert.match(result.stdout, /^MANIFEST_SHA256=[a-f0-9]{64}$/m);
  assert.match(result.stdout, new RegExp(`^SOURCE_COMMIT=${fixture.sourceCommit}$`, "m"));
  assert.match(result.stdout, new RegExp(`^SOURCE_TAG=${FIXTURE_TAG_NAME}$`, "m"));
  assert.match(
    result.stdout,
    new RegExp(`^SOURCE_TAG_OBJECT=${fixture.sourceTagObjectId}$`, "m"),
  );
  assert.match(result.stdout, /^INPUT_COUNT=9$/m);
  const manifestBytes = await readFile(fixture.outputManifest);
  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  assert.deepEqual(manifest, {
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "1.2.3-rc.1" },
    sourceIdentity: {
      commit: fixture.sourceCommit,
      closureDigest: fixture.productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(fixture.allowlistBytes),
      releasePolicySha256: sha256(fixture.policyBytes),
      tag: {
        name: FIXTURE_TAG_NAME,
        objectId: fixture.sourceTagObjectId,
        targetCommit: fixture.sourceCommit,
      },
    },
    inputs: [
      {
        ...fixture.requiredInputs[0],
        sha256: sha256(fixture.appBytes),
      },
      {
        ...fixture.requiredInputs[1],
        treeDigest: treeDigest(fixture.runtimeTreeEntries),
      },
      {
        ...fixture.requiredInputs[2],
        sha256: sha256(fixture.nodeBytes),
      },
      {
        ...fixture.requiredInputs[3],
        sha256: sha256(fixture.supportedCombinationsBytes),
      },
      {
        ...fixture.requiredInputs[4],
        sha256: sha256(fixture.launcherBytes),
      },
      {
        ...fixture.requiredInputs[5],
        sha256: sha256(fixture.jobRunnerSourceBytes),
      },
      {
        ...fixture.requiredInputs[6],
        sha256: sha256(fixture.jobRunnerCarrierBytes),
      },
      {
        ...fixture.requiredInputs[7],
        sha256: sha256(fixture.jobRunnerManifestBytes),
      },
      {
        ...fixture.requiredInputs[8],
        sha256: sha256(fixture.dataLoaderBytes),
      },
    ],
  });
  assert.equal(
    manifestBytes.toString("utf8"),
    `${canonicalJson(manifest)}\n`,
  );
  assert.match(result.stdout, new RegExp(`^MANIFEST_SHA256=${sha256(manifestBytes)}$`, "m"));
  assert.deepEqual(
    (await readdir(fixture.releaseInputRoot)).sort(),
    ["release-plan.json", "source-allowlist.json"],
  );
});

test("create rejects non-LF or stale support-matrix product asset bindings", async (t) => {
  for (const scenario of [
    {
      name: "CRLF loader bytes",
      dataLoaderBytes: Buffer.from("export const fixture = true;\r\n", "utf8"),
    },
    {
      name: "stale loader digest",
      dataLoaderBytes: Buffer.from("export const fixture = true;\n", "utf8"),
      dataLoaderDigest: "0".repeat(64),
    },
  ]) {
    await t.test(scenario.name, async (subtest) => {
      const fixture = await createFixture(subtest);
      await bindProductAssetContracts(fixture, scenario);

      const result = runCli(fixture);

      assert.equal(result.status, 1, result.stdout || result.stderr);
      assert.equal(result.stderr, "");
      assert.match(result.stdout, /^INTRANET_RELEASE_PLAN=FAIL$/m);
      assert.match(result.stdout, /^CODE=RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID$/m);
      await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
    });
  }
});

test("create accepts canonical LF support-matrix product asset bindings", async (t) => {
  const fixture = await createFixture(t);
  await bindProductAssetContracts(fixture, {
    dataLoaderBytes: Buffer.from("export const fixture = 'canonical';\n", "utf8"),
  });

  const result = runCli(fixture);

  assert.equal(result.status, 0, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^INTRANET_RELEASE_PLAN=PASS$/m);
  assert.match(result.stdout, /^INPUT_COUNT=9$/m);
  assert.equal((await readFile(fixture.outputManifest)).length > 0, true);
});

test("create strictly decodes the canonical lowercase-LF Windows Job Runner carrier", async (t) => {
  const mutations = [
    ["UTF-8 BOM", (bytes) => Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes])],
    ["uppercase", (bytes) => Buffer.from(bytes.toString("utf8").toUpperCase(), "utf8")],
    ["missing LF", (bytes) => bytes.subarray(0, -1)],
    ["CRLF", (bytes) => Buffer.concat([bytes.subarray(0, -1), Buffer.from("\r\n")])],
    ["non-hex", (bytes) => Buffer.concat([Buffer.from("g"), bytes.subarray(1)])],
    ["odd hex body", (bytes) => Buffer.concat([bytes.subarray(0, -2), Buffer.from("\n")])],
    ["ASCII whitespace", (bytes) => Buffer.concat([Buffer.from(" "), bytes])],
  ];
  for (const [name, mutate] of mutations) {
    await t.test(name, async (subtest) => {
      const fixture = await createFixture(subtest);
      await rebindWindowsJobRunnerCarrier(fixture, mutate(fixture.jobRunnerCarrierBytes));

      const result = runCli(fixture);

      assert.equal(result.status, 1, result.stdout || result.stderr);
      assert.equal(result.stderr, "");
      assert.match(result.stdout, /^CODE=RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID$/m);
      await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
    });
  }
});

test("create binds the decoded carrier PE to the executable manifest identity", async (t) => {
  const fixture = await createFixture(t);
  const executableBytes = Buffer.from(fixture.jobRunnerExecutableBytes);
  executableBytes[executableBytes.length - 1] ^= 1;
  await rebindWindowsJobRunnerCarrier(
    fixture,
    encodeWindowsJobRunnerCarrier(executableBytes),
  );

  const result = runCli(fixture);

  assert.equal(result.status, 1, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("create rejects a Windows Job Runner manifest that does not bind its source digest", async (t) => {
  const fixture = await createFixture(t);
  await mutateWindowsJobRunnerManifest(fixture, (manifest) => {
    manifest.source.sha256 = "0".repeat(64);
  });

  const result = runCli(fixture);

  assert.equal(result.status, 1, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("create rejects a fully rebound Windows Job Runner when support still names the prior manifest", async (t) => {
  const fixture = await createFixture(t);
  const sourceBytes = Buffer.concat([
    fixture.jobRunnerSourceBytes,
    Buffer.from("// rebound fixture\n", "utf8"),
  ]);
  const executableBytes = Buffer.from(fixture.jobRunnerExecutableBytes);
  executableBytes[executableBytes.length - 1] ^= 1;
  const carrierBytes = encodeWindowsJobRunnerCarrier(executableBytes);
  const manifest = structuredClone(fixture.jobRunnerManifest);
  manifest.source.bytes = sourceBytes.length;
  manifest.source.sha256 = sha256(sourceBytes);
  manifest.executable.bytes = executableBytes.length;
  manifest.executable.sha256 = sha256(executableBytes);
  manifest.carrier.bytes = carrierBytes.length;
  manifest.carrier.sha256 = sha256(carrierBytes);
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  const binRoot = path.join(fixture.sourceRoot, "config", "intranet-opencode", "bin");
  await Promise.all([
    writeFile(path.join(binRoot, "intranet-windows-job-runner.cs"), sourceBytes),
    writeFile(path.join(binRoot, "intranet-windows-job-runner.exe.hex"), carrierBytes),
    writeFile(path.join(binRoot, "intranet-windows-job-runner.manifest.json"), manifestBytes),
  ]);
  await commitPolicyAndRebindAllowlist(
    fixture,
    JSON.parse(fixture.policyBytes.toString("utf8")),
  );

  const result = runCli(fixture);

  assert.equal(result.status, 1, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("create rejects Windows Job Runner support digest drift from unchanged manifest bytes", async (t) => {
  const fixture = await createFixture(t);
  const supported = JSON.parse(fixture.supportedCombinationsBytes.toString("utf8"));
  supported.combinations[0].windowsJobRunnerManifestDigest = "0".repeat(64);
  await writeFile(
    path.join(fixture.sourceRoot, "config", "intranet-opencode-supported-combinations.json"),
    `${JSON.stringify(supported, null, 2)}\n`,
    "utf8",
  );
  await commitPolicyAndRebindAllowlist(
    fixture,
    JSON.parse(fixture.policyBytes.toString("utf8")),
  );

  const result = runCli(fixture);

  assert.equal(result.status, 1, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("create rejects Windows Job Runner support contract drift from unchanged manifest bytes", async (t) => {
  const fixture = await createFixture(t);
  const supported = JSON.parse(fixture.supportedCombinationsBytes.toString("utf8"));
  supported.combinations[0].windowsJobRunnerContractVersion = "intranet-windows-job-runner.v2";
  await writeFile(
    path.join(fixture.sourceRoot, "config", "intranet-opencode-supported-combinations.json"),
    `${JSON.stringify(supported, null, 2)}\n`,
    "utf8",
  );
  await commitPolicyAndRebindAllowlist(
    fixture,
    JSON.parse(fixture.policyBytes.toString("utf8")),
  );

  const result = runCli(fixture);

  assert.equal(result.status, 1, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("create rejects a rebound Job manifest and support digest when the launcher pin stays stale", async (t) => {
  const fixture = await createFixture(t);
  const sourceBytes = Buffer.concat([
    fixture.jobRunnerSourceBytes,
    Buffer.from("// launcher pin rebound fixture\n", "utf8"),
  ]);
  const executableBytes = Buffer.from(fixture.jobRunnerExecutableBytes);
  executableBytes[executableBytes.length - 1] ^= 1;
  const carrierBytes = encodeWindowsJobRunnerCarrier(executableBytes);
  const manifest = structuredClone(fixture.jobRunnerManifest);
  manifest.source.bytes = sourceBytes.length;
  manifest.source.sha256 = sha256(sourceBytes);
  manifest.executable.bytes = executableBytes.length;
  manifest.executable.sha256 = sha256(executableBytes);
  manifest.carrier.bytes = carrierBytes.length;
  manifest.carrier.sha256 = sha256(carrierBytes);
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  const supported = JSON.parse(fixture.supportedCombinationsBytes.toString("utf8"));
  supported.combinations[0].windowsJobRunnerManifestDigest = sha256(manifestBytes);
  const binRoot = path.join(fixture.sourceRoot, "config", "intranet-opencode", "bin");
  await Promise.all([
    writeFile(path.join(binRoot, "intranet-windows-job-runner.cs"), sourceBytes),
    writeFile(path.join(binRoot, "intranet-windows-job-runner.exe.hex"), carrierBytes),
    writeFile(path.join(binRoot, "intranet-windows-job-runner.manifest.json"), manifestBytes),
    writeFile(
      path.join(fixture.sourceRoot, "config", "intranet-opencode-supported-combinations.json"),
      `${JSON.stringify(supported, null, 2)}\n`,
      "utf8",
    ),
  ]);
  await commitPolicyAndRebindAllowlist(
    fixture,
    JSON.parse(fixture.policyBytes.toString("utf8")),
  );

  const result = runCli(fixture);

  assert.equal(result.status, 1, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("create rejects a manifest-rebound Windows Job Runner that is not an x64 PE32+ image", async (t) => {
  const fixture = await createFixture(t);
  const executableBytes = Buffer.from(fixture.jobRunnerExecutableBytes);
  executableBytes.writeUInt16LE(0x014c, 0x84);
  const carrierBytes = encodeWindowsJobRunnerCarrier(executableBytes);
  await writeFile(
    path.join(
      fixture.sourceRoot,
      "config",
      "intranet-opencode",
      "bin",
      "intranet-windows-job-runner.exe.hex",
    ),
    carrierBytes,
  );
  await mutateWindowsJobRunnerManifest(fixture, (manifest) => {
    manifest.carrier.bytes = carrierBytes.length;
    manifest.carrier.sha256 = sha256(carrierBytes);
    manifest.executable.bytes = executableBytes.length;
    manifest.executable.sha256 = sha256(executableBytes);
  });

  const result = runCli(fixture);

  assert.equal(result.status, 1, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("create rejects fully rebound Windows Job Runner PE structural impersonators", async (t) => {
  for (const [name, mutate] of [
    ["DLL", (bytes, peOffset) => {
      bytes.writeUInt16LE(bytes.readUInt16LE(peOffset + 22) | 0x2000, peOffset + 22);
    }],
    ["truncated optional header", (bytes, peOffset) => {
      bytes.writeUInt16LE(bytes.length, peOffset + 20);
    }],
  ]) {
    await t.test(name, async (subtest) => {
      const fixture = await createFixture(subtest);
      const executableBytes = Buffer.from(fixture.jobRunnerExecutableBytes);
      mutate(executableBytes, executableBytes.readUInt32LE(0x3c));
      await rebindWindowsJobRunnerExecutable(fixture, executableBytes);

      const result = runCli(fixture);

      assert.equal(result.status, 1, result.stdout || result.stderr);
      assert.equal(result.stderr, "");
      assert.match(result.stdout, /^CODE=RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID$/m);
      await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
    });
  }
});

test("create rejects missing, renamed, or misclassified mandatory product asset contracts", async (t) => {
  const protectedIds = new Set([
    "asset-supported-combinations",
    "asset-playwright-mcp-launcher",
    "asset-windows-job-runner-source",
    "asset-windows-job-runner-carrier",
    "asset-windows-job-runner-manifest",
    "asset-test-data-loader",
  ]);
  const scenarios = [
    {
      name: "all descriptors missing",
      mutate: (inputs) => inputs.filter(({ id }) => !protectedIds.has(id)),
    },
    {
      name: "all descriptors renamed",
      mutate: (inputs) => inputs.map((input) => (
        protectedIds.has(input.id) ? { ...input, id: `renamed-${input.id}` } : input
      )),
    },
    {
      name: "one descriptor missing",
      mutate: (inputs) => inputs.filter(({ id }) => id !== "asset-test-data-loader"),
    },
    {
      name: "Windows Job Runner carrier descriptor missing",
      mutate: (inputs) => inputs.filter(({ id }) => id !== "asset-windows-job-runner-carrier"),
    },
    {
      name: "one descriptor has the wrong role",
      mutate: (inputs) => inputs.map((input) => (
        input.id === "asset-test-data-loader"
          ? { ...input, role: "configuration-template" }
          : input
      )),
    },
  ];

  for (const scenario of scenarios) {
    await t.test(scenario.name, async (subtest) => {
      const fixture = await createFixture(subtest);
      const policy = JSON.parse(fixture.policyBytes.toString("utf8"));
      await commitPolicyAndRebindAllowlist(fixture, {
        ...policy,
        requiredInputs: scenario.mutate(policy.requiredInputs),
      });

      const result = runCli(fixture);

      assert.equal(result.status, 1, result.stdout || result.stderr);
      assert.equal(result.stderr, "");
      assert.match(result.stdout, /^INTRANET_RELEASE_PLAN=FAIL$/m);
      assert.match(result.stdout, /^CODE=RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID$/m);
      await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
    });
  }
});

test("create rejects a missing immutable release tag", async (t) => {
  const fixture = await createFixture(t);
  run("git", ["tag", "-d", FIXTURE_TAG_NAME], fixture.sourceRoot);

  const result = runCli(fixture);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^INTRANET_RELEASE_PLAN=FAIL$/m);
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_SOURCE_TAG_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("create rejects a lightweight release tag", async (t) => {
  const fixture = await createFixture(t);
  run("git", ["tag", "-d", FIXTURE_TAG_NAME], fixture.sourceRoot);
  run("git", ["tag", FIXTURE_TAG_NAME], fixture.sourceRoot);

  const result = runCli(fixture);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_SOURCE_TAG_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("create rejects an annotated release tag that does not target HEAD", async (t) => {
  const fixture = await createFixture(t);
  run("git", ["commit", "--allow-empty", "-m", "advance source without moving tag"], fixture.sourceRoot);
  const sourceCommit = run("git", ["rev-parse", "HEAD"], fixture.sourceRoot);
  const allowlist = JSON.parse(fixture.allowlistBytes.toString("utf8"));
  allowlist.baseCommit = sourceCommit;
  const allowlistBytes = Buffer.from(`${JSON.stringify(allowlist, null, 2)}\n`, "utf8");
  await writeFile(fixture.allowlistPath, allowlistBytes);
  Object.assign(fixture, { sourceCommit, allowlistBytes });

  const result = runCli(fixture);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_SOURCE_TAG_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("create rejects every runtime file outside the exact policy closure without leaking its name", async (t) => {
  const fixture = await createFixture(t);
  await writeFile(
    path.join(fixture.runtimeRoot, "ATTACKER-SENTINEL-extra.txt"),
    "must not enter the plan\n",
    "utf8",
  );

  const result = runCli(fixture);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^INTRANET_RELEASE_PLAN=FAIL$/m);
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_RUNTIME_EXTRA$/m);
  assert.doesNotMatch(result.stdout, /ATTACKER-SENTINEL/u);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("create rejects absolute root spellings that contain parent traversal", async (t) => {
  const fixture = await createFixture(t);
  const traversingSourceRoot = [
    fixture.sourceRoot,
    "..",
    path.basename(fixture.sourceRoot),
  ].join(path.sep);
  const result = spawnSync(process.execPath, [
    cliPath,
    "create",
    "--source-root", traversingSourceRoot,
    "--runtime-root", fixture.runtimeRoot,
    "--source-allowlist", fixture.allowlistPath,
    "--product-version", "1.2.3-rc.1",
    "--output-manifest", fixture.outputManifest,
  ], {
    cwd: fixture.fixtureRoot,
    encoding: "utf8",
    windowsHide: true,
  });

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_SOURCE_ROOT_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("create rejects Windows superscript device segments in the public plan", async (t) => {
  const fixture = await createFixture(t);
  await commitPolicyAndRebindAllowlist(fixture, {
    schemaVersion: "intranet-release-policy.v1",
    productId: "intranet-script-core",
    allowAdditionalInputs: false,
    requiredInputs: fixture.requiredInputs.map((input, index) => (
      index === 0 ? { ...input, targetPath: "COM¹/payload.mjs" } : input
    )),
  });

  const result = runCli(fixture);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_POLICY_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("output-parent replacement is detected before manifest publication", async (t) => {
  const fixture = await createFixture(t);
  const displacedParent = `${fixture.releaseInputRoot}-displaced`;
  t.after(() => rm(displacedParent, { recursive: true, force: true }));
  const { barrierReached, child, completed } = startCliAtPublicationBarrier(fixture);

  assert.deepEqual(await barrierReached, {
    schemaVersion: "intranet-release-plan-test-barrier.v1",
    point: "after-output-parent-bind",
  });
  await rename(fixture.releaseInputRoot, displacedParent);
  await mkdir(fixture.releaseInputRoot);
  await writeFile(fixture.allowlistPath, fixture.allowlistBytes);
  await continueCliFromPublicationBarrier(child);
  const result = await completed;

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
  await assert.rejects(
    readFile(path.join(displacedParent, "release-plan.json")),
    { code: "ENOENT" },
  );
});

test("runtime drift at the publication barrier prevents a stale manifest", async (t) => {
  const fixture = await createFixture(t);
  const barrierPoint = "before-final-input-validation";
  const { barrierReached, child, completed } = startCliAtPublicationBarrier(
    fixture,
    barrierPoint,
  );
  assert.deepEqual(await barrierReached, {
    schemaVersion: "intranet-release-plan-test-barrier.v1",
    point: barrierPoint,
  });

  await writeFile(
    path.join(fixture.runtimeRoot, "node", "node.exe"),
    Buffer.from("attacker-runtime-drift\n", "utf8"),
  );
  await continueCliFromPublicationBarrier(child, barrierPoint);
  const result = await completed;

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_INPUT_DRIFT$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("identical source, allowlist, policy, runtime, and version produce identical manifest bytes", async (t) => {
  const fixture = await createFixture(t);
  const secondManifest = path.join(fixture.releaseInputRoot, "release-plan-second.json");

  const first = runCli(fixture);
  const second = runCli(fixture, secondManifest);

  assert.equal(first.status, 0, first.stdout);
  assert.equal(second.status, 0, second.stdout);
  assert.deepEqual(await readFile(fixture.outputManifest), await readFile(secondManifest));
  assert.equal(
    first.stdout.match(/^MANIFEST_SHA256=([a-f0-9]{64})$/m)?.[1],
    second.stdout.match(/^MANIFEST_SHA256=([a-f0-9]{64})$/m)?.[1],
  );
});

test("dirty source fails closed before publishing a manifest", async (t) => {
  const fixture = await createFixture(t);
  await writeFile(
    path.join(fixture.sourceRoot, "app", "server.mjs"),
    "export const ATTACKER_SENTINEL = true;\n",
    "utf8",
  );

  const result = runCli(fixture);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_SOURCE_DIRTY$/m);
  assert.doesNotMatch(result.stdout, /ATTACKER_SENTINEL/u);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("a missing required runtime input fails closed", async (t) => {
  const fixture = await createFixture(t);
  await rm(path.join(fixture.runtimeRoot, "node", "node.exe"));

  const result = runCli(fixture);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_INPUT_MISSING$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("a hard-linked required runtime file fails closed", async (t) => {
  const fixture = await createFixture(t);
  const nodePath = path.join(fixture.runtimeRoot, "node", "node.exe");
  const hardlinkSource = path.join(fixture.fixtureRoot, "hardlink-source.bin");
  await rm(nodePath);
  await writeFile(hardlinkSource, fixture.nodeBytes);
  await link(hardlinkSource, nodePath);

  const result = runCli(fixture);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_INPUT_UNSAFE$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("a linked or reparse runtime entry fails closed", async (t) => {
  const fixture = await createFixture(t);
  const externalDirectory = path.join(fixture.fixtureRoot, "external-runtime");
  const linkedDirectory = path.join(
    fixture.runtimeRoot,
    "node_modules",
    "playwright",
    "linked-runtime",
  );
  await mkdir(externalDirectory);
  await writeFile(path.join(externalDirectory, "payload.txt"), "outside\n", "utf8");
  await symlink(
    externalDirectory,
    linkedDirectory,
    process.platform === "win32" ? "junction" : "dir",
  );

  const result = runCli(fixture);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_INPUT_UNSAFE$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("an existing output manifest is never overwritten", async (t) => {
  const fixture = await createFixture(t);
  const existingBytes = Buffer.from("existing manifest must survive\n", "utf8");
  await writeFile(fixture.outputManifest, existingBytes);

  const result = runCli(fixture);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_OUTPUT_EXISTS$/m);
  assert.deepEqual(await readFile(fixture.outputManifest), existingBytes);
});

test("a publication fault leaves neither a manifest nor a temporary file", async (t) => {
  const fixture = await createFixture(t);

  const result = runCli(
    fixture,
    fixture.outputManifest,
    { INTRANET_RELEASE_PLAN_FAULT_POINT: "after-temp-write" },
  );

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_FAULT_INJECTED$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
  assert.deepEqual(await readdir(fixture.releaseInputRoot), ["source-allowlist.json"]);
});

test("an unbound manifest temporary is preserved for recovery instead of prefix-based deletion", async (t) => {
  const fixture = await createFixture(t);

  const result = runCli(
    fixture,
    fixture.outputManifest,
    { INTRANET_RELEASE_PLAN_FAULT_POINT: "after-temp-open-before-identity" },
  );

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
  const names = await readdir(fixture.releaseInputRoot);
  assert.equal(names.filter((name) => name.startsWith(".intranet-release-plan-")).length, 1);
  assert.equal(names.includes("source-allowlist.json"), true);
});

test("policy inputs may not bind one physical runtime file through overlapping file and tree roots", async (t) => {
  const fixture = await createFixture(t);
  await commitPolicyAndRebindAllowlist(fixture, {
    schemaVersion: "intranet-release-policy.v1",
    productId: "intranet-script-core",
    allowAdditionalInputs: false,
    requiredInputs: [
      ...fixture.requiredInputs,
      {
        id: "runtime-overlap",
        role: "runtime-node",
        root: "runtime",
        kind: "file",
        sourcePath: "node_modules/playwright/z.txt",
        targetPath: "duplicates/z.txt",
      },
    ],
  });

  const result = runCli(fixture);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_POLICY_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("the generated plan is accepted unchanged by the public release builder", async (t) => {
  const fixture = await createFixture(t);
  const generated = runCli(fixture);
  assert.equal(generated.status, 0, generated.stdout);
  const manifestBytes = await readFile(fixture.outputManifest);
  const outputRoot = path.join(fixture.fixtureRoot, "release-output");

  const built = spawnSync(process.execPath, [
    releaseCliPath,
    "build",
    "--source-root", fixture.sourceRoot,
    "--runtime-root", fixture.runtimeRoot,
    "--manifest", fixture.outputManifest,
    "--manifest-sha256", sha256(manifestBytes),
    "--output-root", outputRoot,
  ], {
    cwd: fixture.fixtureRoot,
    encoding: "utf8",
    windowsHide: true,
  });

  assert.equal(built.status, 0, built.stdout);
  assert.equal(built.stderr, "");
  assert.match(built.stdout, /^INTRANET_RELEASE_BUILD=PASS$/m);
});

test("runtime bytes that drift from the tracked dependency manifest fail closed", async (t) => {
  const fixture = await createFixture(t);
  await bindDependencyManifest(fixture);
  await writeFile(
    path.join(fixture.runtimeRoot, "node", "node.exe"),
    "drifted runtime bytes\n",
    "utf8",
  );

  const result = runCli(fixture);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_RUNTIME_DRIFT$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("a matching tracked dependency manifest preserves successful plan creation", async (t) => {
  const fixture = await createFixture(t);
  await bindDependencyManifest(fixture);

  const result = runCli(fixture);

  assert.equal(result.status, 0, result.stdout);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^INPUT_COUNT=10$/m);
  const manifest = JSON.parse(await readFile(fixture.outputManifest, "utf8"));
  assert.equal(manifest.inputs.at(-1).id, "dependency-manifest");
});

test("a legacy OpenCode versionSource dependency declaration fails closed", async (t) => {
  const fixture = await createFixture(t);
  await bindDependencyManifest(fixture, { legacyVersionSource: true });

  const result = runCli(fixture);

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_DEPENDENCY_MANIFEST_INVALID$/m);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});

test("a secondary reviewed dependency-manifest payload does not replace the component inventory", async (t) => {
  const fixture = await createFixture(t);
  await bindDependencyManifest(fixture, { includeVendorManifest: true });

  const result = runCli(fixture);

  assert.equal(result.status, 0, result.stdout);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^INPUT_COUNT=11$/m);
  const manifest = JSON.parse(await readFile(fixture.outputManifest, "utf8"));
  assert.deepEqual(
    manifest.inputs.slice(-2).map(({ id }) => id),
    ["dependency-manifest", "release-vendor-exceptions"],
  );
});

test("attacker-controlled argument text is never reflected in failure logs", async (t) => {
  const fixture = await createFixture(t);
  const result = spawnSync(process.execPath, [
    cliPath,
    "create",
    "--source-root", fixture.sourceRoot,
    "--runtime-root", fixture.runtimeRoot,
    "--source-allowlist", fixture.allowlistPath,
    "--product-version", "ATTACKER-SENTINEL",
    "--output-manifest", fixture.outputManifest,
  ], {
    cwd: fixture.fixtureRoot,
    encoding: "utf8",
    windowsHide: true,
  });

  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_PRODUCT_VERSION_INVALID$/m);
  assert.doesNotMatch(result.stdout, /ATTACKER-SENTINEL/u);
  await assert.rejects(readFile(fixture.outputManifest), { code: "ENOENT" });
});
