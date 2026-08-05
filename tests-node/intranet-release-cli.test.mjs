import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { link, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { verifyStoredZipBuffer } from "../scripts/lib/intranet-release-archive.mjs";
import { buildRelease } from "../scripts/intranet-release-cli.mjs";

const cliPath = fileURLToPath(
  new URL("../scripts/intranet-release-cli.mjs", import.meta.url),
);
const reviewedProductLicensePath = fileURLToPath(
  new URL("../release/legal/product-LICENSE", import.meta.url),
);
const reviewedNodeLicensePath = fileURLToPath(
  new URL("../release/legal/nodejs-24.14.1-LICENSE", import.meta.url),
);
const reviewedVendorExceptionManifestPath = fileURLToPath(
  new URL("../release/vendor-exceptions.json", import.meta.url),
);
const releasePolicyDigests = new Map();
const sourceRootsByReleaseInputRoot = new Map();

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function runCli(args, cwd, extraEnv = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...extraEnv },
    windowsHide: true,
  });
}

async function runCliAtIpcBarrier(args, cwd, barrierPoint, onBarrier) {
  const child = spawn(process.execPath, [cliPath, ...args], {
    cwd,
    env: {
      ...process.env,
      NODE_ENV: "test",
      INTRANET_RELEASE_TEST_IPC_BARRIER: barrierPoint,
    },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    windowsHide: true,
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => { stdout += chunk; });
  child.stderr.on("data", (chunk) => { stderr += chunk; });

  const completion = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (status, signal) => resolve({ status, signal, stdout, stderr }));
  });
  const reachedBarrier = new Promise((resolve, reject) => {
    let reached = false;
    const timeout = setTimeout(() => {
      reject(new Error(`release CLI did not reach IPC barrier: ${barrierPoint}`));
    }, 10_000);
    child.on("message", (message) => {
      if (message?.type === "INTRANET_RELEASE_TEST_BARRIER_WAITING"
        && message.point === barrierPoint) {
        reached = true;
        clearTimeout(timeout);
        resolve();
      }
    });
    child.once("close", (status) => {
      if (!reached) {
        clearTimeout(timeout);
        reject(new Error(`release CLI exited with ${status} before IPC barrier: ${barrierPoint}`));
      }
    });
  });

  try {
    await reachedBarrier;
    await onBarrier();
    child.send({
      type: "INTRANET_RELEASE_TEST_BARRIER_RELEASE",
      point: barrierPoint,
    });
    return await completion;
  } catch (error) {
    child.kill();
    await completion.catch(() => {});
    throw error;
  }
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed\n${result.stdout}\n${result.stderr}`);
  }
  return result.stdout.trim();
}

function treeDigest(entries) {
  return sha256(JSON.stringify(entries.map(({ relativePath, bytes }) => ({
    path: relativePath,
    sha256: sha256(bytes),
    size: bytes.length,
  }))));
}

async function createCleanSourceFixture(fixtureRoot, {
  appBytes = Buffer.from('console.log("intranet");\n', "utf8"),
  allowedChangedPaths = [],
  gitignore = "",
} = {}) {
  const sourceRoot = path.join(fixtureRoot, "source");
  const releaseInputRoot = path.join(fixtureRoot, "release-input");
  await mkdir(path.join(sourceRoot, "app"), { recursive: true });
  await mkdir(path.join(sourceRoot, "config"), { recursive: true });
  await mkdir(releaseInputRoot, { recursive: true });
  run("git", ["init", "-b", "main"], sourceRoot);
  run("git", ["config", "user.email", "release@example.invalid"], sourceRoot);
  run("git", ["config", "user.name", "Release Fixture"], sourceRoot);
  await writeFile(path.join(sourceRoot, "README.md"), "fixed source\n", "utf8");
  await writeFile(path.join(sourceRoot, "app", "server.mjs"), appBytes);
  const releasePolicyBytes = Buffer.from(`${JSON.stringify({
    schemaVersion: "intranet-release-policy.v1",
    productId: "intranet-script-core",
    allowAdditionalInputs: true,
    requiredInputs: [{
      id: "product-entry",
      role: "product-entry",
      root: "source",
      kind: "file",
      sourcePath: "app/server.mjs",
      targetPath: "app/server.mjs",
    }],
  }, null, 2)}\n`, "utf8");
  await writeFile(
    path.join(sourceRoot, "config", "intranet-release-policy.json"),
    releasePolicyBytes,
  );
  if (gitignore) await writeFile(path.join(sourceRoot, ".gitignore"), gitignore, "utf8");
  run("git", ["add", "."], sourceRoot);
  run("git", ["commit", "-m", "fixed source"], sourceRoot);
  const sourceCommit = run("git", ["rev-parse", "HEAD"], sourceRoot);
  const productionDependencyDigest = sha256(JSON.stringify([{
    path: "app/server.mjs",
    sha256: sha256(appBytes),
  }]));
  const allowlistBytes = Buffer.from(`${JSON.stringify({
    schemaVersion: 1,
    milestone: "INTRA-4",
    expectedBranch: "main",
    baseCommit: sourceCommit,
    allowedChangedPaths,
    productionScanPaths: ["app/server.mjs"],
    productionEntrypoints: ["app/server.mjs"],
    productionModulePaths: ["app/server.mjs"],
    productionAssetPaths: [],
    productionDependencyDigest,
  }, null, 2)}\n`, "utf8");
  await writeFile(path.join(releaseInputRoot, "source-allowlist.json"), allowlistBytes);
  releasePolicyDigests.set(releaseInputRoot, sha256(releasePolicyBytes));
  sourceRootsByReleaseInputRoot.set(releaseInputRoot, sourceRoot);
  return {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  };
}

async function writeReleasePlan(releaseInputRoot, plan) {
  const manifestPath = path.join(releaseInputRoot, "release-plan.json");
  const enriched = structuredClone(plan);
  if (enriched.sourceIdentity) {
    enriched.sourceIdentity.releasePolicySha256 = releasePolicyDigests.get(releaseInputRoot);
    if (!Object.hasOwn(enriched.sourceIdentity, "tag") && enriched.product) {
      const tagName = `${enriched.product.id}-${enriched.product.version}`;
      const sourceRoot = sourceRootsByReleaseInputRoot.get(releaseInputRoot);
      assert.ok(sourceRoot, "release input root must be bound to its fixture source root");
      const existingTag = spawnSync(
        "git",
        ["rev-parse", "--verify", `refs/tags/${tagName}^{tag}`],
        { cwd: sourceRoot, encoding: "utf8", windowsHide: true },
      );
      if (existingTag.status !== 0) {
        run("git", ["tag", "-a", tagName, "-m", `release ${tagName}`], sourceRoot);
      }
      enriched.sourceIdentity.tag = {
        name: tagName,
        objectId: run("git", ["rev-parse", `refs/tags/${tagName}^{tag}`], sourceRoot),
        targetCommit: enriched.sourceIdentity.commit,
      };
    }
  }
  if (Array.isArray(enriched.inputs)) {
    enriched.inputs = enriched.inputs.map((input) => ({
      ...input,
      role: input.role || input.id,
    }));
  }
  const manifestBytes = Buffer.from(`${JSON.stringify(enriched, null, 2)}\n`, "utf8");
  await writeFile(manifestPath, manifestBytes);
  return { manifestPath, manifestSha256: sha256(manifestBytes), plan: enriched };
}

async function createReviewedLegalFixture(runtimeRoot, { product }) {
  const productLicenseBytes = await readFile(reviewedProductLicensePath);
  const nodeLicenseBytes = await readFile(reviewedNodeLicensePath);
  const definitions = [
    {
      id: "product-license",
      payloadRole: "product-license",
      payloadLocation: "LICENSE",
      releaseInputId: "product-license",
      sourcePath: "legal/product-LICENSE",
      bytes: productLicenseBytes,
      sourceIdentity: {
        kind: "product-license-decision",
        subject: `${product.id}@${product.version}`,
        decisionId: "INTRA-4-PRODUCT-LICENSE-APACHE-2.0-20260801",
        licenseExpression: "Apache-2.0",
        canonicalTextSha256: sha256(productLicenseBytes),
      },
    },
    {
      id: "node-runtime-license",
      payloadRole: "third-party-license-supplement",
      payloadLocation: "LICENSES/nodejs-24.14.1/LICENSE",
      releaseInputId: "node-license",
      sourcePath: "legal/nodejs-24.14.1-LICENSE",
      bytes: nodeLicenseBytes,
      sourceIdentity: {
        kind: "reviewed-container-member-transformation",
        subject: "Node.js@24.14.1",
        reviewDecisionId: "INTRA-4-NODEJS-24.14.1-LICENSE-REVIEW-20260801",
        container: {
          artifact: "msi:Node.js@24.14.1:{1B257839-6CC3-4882-B2C2-E4C0E70B97EF}",
          productCode: "{1B257839-6CC3-4882-B2C2-E4C0E70B97EF}",
          sha256: "fd8ba3e8262738959cad50e6f6e71d689eab7dd09fc7231b51d78abe7852d4ec",
        },
        member: {
          selector: "Control[Dialog_=LicenseAgreementDlg,Control=LicenseText].Text",
          format: "RTF",
          encoding: "UTF-8",
          sha256: "cf9daffc2f47ec83c5216ef505d2942a19149b10a69dcfa0919b512ef383d362",
        },
        transformation: {
          id: "dotnet-system-windows-forms-richtextbox-rtf-to-utf8-lf.v1",
          outputSha256: sha256(nodeLicenseBytes),
        },
      },
    },
  ];
  await mkdir(path.join(runtimeRoot, "legal"), { recursive: true });
  for (const definition of definitions) {
    await writeFile(path.join(runtimeRoot, definition.sourcePath), definition.bytes);
  }
  return {
    inputs: definitions.map((definition) => ({
      id: definition.releaseInputId,
      role: definition.payloadRole,
      root: "runtime",
      kind: "file",
      sourcePath: definition.sourcePath,
      targetPath: definition.payloadLocation,
      sha256: sha256(definition.bytes),
    })),
    requiredExternalInputs: definitions.map((definition) => ({
      id: definition.id,
      payloadRole: definition.payloadRole,
      payloadLocation: definition.payloadLocation,
      reviewStatus: "reviewed",
      sha256: sha256(definition.bytes),
      sourceIdentity: structuredClone(definition.sourceIdentity),
    })),
  };
}

test("相同的精确 manifest 输入生成字节一致且内容寻址的 Release candidate", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-build-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  const firstOutput = path.join(fixtureRoot, "out-a");
  const secondOutput = path.join(fixtureRoot, "out-b");
  await mkdir(path.join(runtimeRoot, "node"), { recursive: true });
  const nodeBytes = Buffer.from("fixture-node-runtime\n", "utf8");
  await writeFile(path.join(runtimeRoot, "node", "node.exe"), nodeBytes);
  const { manifestPath, manifestSha256, plan: sealedPlan } = await writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product: {
      id: "intranet-script-core",
      version: "0.1.0-fixture.1",
    },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [
      {
        id: "product-entry",
        root: "source",
        kind: "file",
        sourcePath: "app/server.mjs",
        targetPath: "app/server.mjs",
        sha256: sha256(appBytes),
      },
      {
        id: "runtime-node",
        role: "runtime-node",
        root: "runtime",
        kind: "file",
        sourcePath: "node/node.exe",
        targetPath: "runtime/node/node.exe",
        sha256: sha256(nodeBytes),
      },
    ],
  });

  const args = (outputRoot) => [
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", manifestSha256,
    "--output-root", outputRoot,
  ];
  const first = runCli(args(firstOutput), fixtureRoot);
  const second = runCli(args(secondOutput), fixtureRoot);

  assert.equal(first.status, 0, first.stderr || first.stdout);
  assert.equal(second.status, 0, second.stderr || second.stdout);
  assert.match(first.stdout, /^INTRANET_RELEASE_BUILD=PASS$/m);
  const firstReceipt = JSON.parse(await readFile(
    path.join(firstOutput, "intranet-script-core-0.1.0-fixture.1.build-receipt.json"),
    "utf8",
  ));
  const secondReceipt = JSON.parse(await readFile(
    path.join(secondOutput, "intranet-script-core-0.1.0-fixture.1.build-receipt.json"),
    "utf8",
  ));
  assert.equal(firstReceipt.schemaVersion, "intranet-release-build-receipt.v1");
  assert.equal(firstReceipt.manifestSha256, manifestSha256);
  assert.deepEqual(firstReceipt.sourceIdentity, sealedPlan.sourceIdentity);
  assert.deepEqual(firstReceipt.sourceIdentity.tag, {
    name: "intranet-script-core-0.1.0-fixture.1",
    objectId: sealedPlan.sourceIdentity.tag.objectId,
    targetCommit: sourceCommit,
  });
  assert.match(firstReceipt.purityDigest, /^[a-f0-9]{64}$/u);
  assert.equal(firstReceipt.releaseDigest, secondReceipt.releaseDigest);
  assert.equal(firstReceipt.archiveSha256, secondReceipt.archiveSha256);
  assert.equal(firstReceipt.payloadFileCount, 3);
  const firstArchive = await readFile(path.join(
    firstOutput,
    "intranet-script-core-0.1.0-fixture.1.zip",
  ));
  const secondArchive = await readFile(path.join(
    secondOutput,
    "intranet-script-core-0.1.0-fixture.1.zip",
  ));
  assert.equal(sha256(firstArchive), firstReceipt.archiveSha256);
  assert.deepEqual(firstArchive, secondArchive);
  const verifiedArchive = verifyStoredZipBuffer(firstArchive);
  const payloadManifestEntry = verifiedArchive.entries.find(
    (entry) => entry.path === "release/payload-manifest.json",
  );
  const payloadManifest = JSON.parse(payloadManifestEntry.bytes.toString("utf8"));
  assert.deepEqual(payloadManifest.sourceIdentity, sealedPlan.sourceIdentity);
  assert.deepEqual(
    payloadManifest.files.map(({ path: entryPath, role }) => ({ path: entryPath, role })),
    [
      { path: "app/server.mjs", role: "product-entry" },
      { path: "runtime/node/node.exe", role: "runtime-node" },
    ],
    "the signed payload contract must preserve each entry's review role",
  );
  assert.equal(first.stderr, "");
  assert.equal(second.stderr, "");
});

test("tree input 绑定完整文件集并在增加未声明文件时拒绝构建", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-tree-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  const packageRoot = path.join(runtimeRoot, "node_modules", "playwright");
  await mkdir(path.join(packageRoot, "lib"), { recursive: true });
  const packageBytes = Buffer.from('{"name":"playwright","version":"1.61.0"}\n');
  const moduleBytes = Buffer.from("export const version = '1.61.0';\n");
  await writeFile(path.join(packageRoot, "package.json"), packageBytes);
  await writeFile(path.join(packageRoot, "lib", "index.js"), moduleBytes);
  const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "0.1.0-fixture.1" },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [
      {
        id: "product-entry",
        root: "source",
        kind: "file",
        sourcePath: "app/server.mjs",
        targetPath: "app/server.mjs",
        sha256: sha256(appBytes),
      },
      {
        id: "runtime-playwright",
        role: "runtime-npm-package",
        root: "runtime",
        kind: "tree",
        sourcePath: "node_modules/playwright",
        targetPath: "node_modules/playwright",
        treeDigest: treeDigest([
          { relativePath: "lib/index.js", bytes: moduleBytes },
          { relativePath: "package.json", bytes: packageBytes },
        ]),
      },
    ],
  });
  const buildArgs = (outputRoot) => [
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", manifestSha256,
    "--output-root", outputRoot,
  ];

  const acceptedOutput = path.join(fixtureRoot, "accepted");
  const accepted = runCli(buildArgs(acceptedOutput), fixtureRoot);
  assert.equal(accepted.status, 0, accepted.stderr || accepted.stdout);
  const receipt = JSON.parse(await readFile(
    path.join(acceptedOutput, "intranet-script-core-0.1.0-fixture.1.build-receipt.json"),
    "utf8",
  ));
  assert.equal(receipt.payloadFileCount, 4);

  await writeFile(path.join(packageRoot, "undeclared.js"), "export {};\n", "utf8");
  const rejectedOutput = path.join(fixtureRoot, "rejected");
  const rejected = runCli(buildArgs(rejectedOutput), fixtureRoot);
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stdout, /^INTRANET_RELEASE_BUILD=FAIL$/m);
  assert.match(rejected.stdout, /^CODE=RELEASE_TREE_DIGEST_DRIFT$/m);
  await assert.rejects(readFile(
    path.join(rejectedOutput, "intranet-script-core-0.1.0-fixture.1.zip"),
  ), { code: "ENOENT" });
  assert.equal(rejected.stderr, "");
});

test("构建前执行绑定摘要的 Git/source closure 并拒绝任意 dirty source", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-source-gate-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const appBytes = Buffer.from("export const product = true;\n", "utf8");
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
  } = await createCleanSourceFixture(fixtureRoot, { appBytes });
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  await mkdir(runtimeRoot, { recursive: true });
  await mkdir(path.join(sourceRoot, "notes"), { recursive: true });
  await writeFile(path.join(sourceRoot, "notes", "unapproved.txt"), "dirty\n", "utf8");
  const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "0.1.0-fixture.1" },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [{
      id: "product-entry",
      root: "source",
      kind: "file",
      sourcePath: "app/server.mjs",
      targetPath: "app/server.mjs",
      sha256: sha256(appBytes),
    }],
  });

  const result = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", manifestSha256,
    "--output-root", path.join(fixtureRoot, "out"),
  ], fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^INTRANET_RELEASE_BUILD=FAIL$/m);
  assert.match(result.stdout, /^CODE=RELEASE_SOURCE_CLOSURE_FAILED$/m);
  assert.doesNotMatch(result.stdout, /unapproved\.txt|dirty/);
  assert.equal(result.stderr, "");
});

test("即使路径获 allowlist，tracked、staged 与 untracked dirty source 仍全部阻止 RC", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-clean-source-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const cases = [
    {
      name: "tracked",
      allowedChangedPaths: ["README.md"],
      mutate: async (sourceRoot) => writeFile(path.join(sourceRoot, "README.md"), "dirty tracked sentinel\n"),
    },
    {
      name: "staged",
      allowedChangedPaths: ["README.md"],
      mutate: async (sourceRoot) => {
        await writeFile(path.join(sourceRoot, "README.md"), "dirty staged sentinel\n");
        run("git", ["add", "README.md"], sourceRoot);
      },
    },
    {
      name: "untracked",
      allowedChangedPaths: ["notes/allowed.txt"],
      mutate: async (sourceRoot) => {
        await mkdir(path.join(sourceRoot, "notes"), { recursive: true });
        await writeFile(path.join(sourceRoot, "notes", "allowed.txt"), "dirty untracked sentinel\n");
      },
    },
  ];

  for (const item of cases) {
    const caseRoot = path.join(fixtureRoot, item.name);
    await mkdir(caseRoot, { recursive: true });
    const {
      sourceRoot,
      releaseInputRoot,
      sourceCommit,
      productionDependencyDigest,
      allowlistBytes,
      appBytes,
    } = await createCleanSourceFixture(caseRoot, {
      allowedChangedPaths: item.allowedChangedPaths,
    });
    const runtimeRoot = path.join(caseRoot, "runtime");
    await mkdir(runtimeRoot, { recursive: true });
    await item.mutate(sourceRoot);
    const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
      schemaVersion: "intranet-release-plan.v1",
      product: { id: "intranet-script-core", version: `0.1.0-dirty.${item.name}` },
      sourceIdentity: {
        commit: sourceCommit,
        closureDigest: productionDependencyDigest,
        closureAllowlistPath: "source-allowlist.json",
        closureAllowlistSha256: sha256(allowlistBytes),
      },
      inputs: [{
        id: "product-entry",
        root: "source",
        kind: "file",
        sourcePath: "app/server.mjs",
        targetPath: "app/server.mjs",
        sha256: sha256(appBytes),
      }],
    });
    const result = runCli([
      "build",
      "--source-root", sourceRoot,
      "--runtime-root", runtimeRoot,
      "--manifest", manifestPath,
      "--manifest-sha256", manifestSha256,
      "--output-root", path.join(caseRoot, "out"),
    ], caseRoot);
    assert.notEqual(result.status, 0, `${item.name} dirty source was accepted`);
    assert.match(result.stdout, /^CODE=RELEASE_SOURCE_CLOSURE_BINDING_INVALID$/m);
    assert.doesNotMatch(result.stdout, /dirty|sentinel|README|allowed\.txt/iu);
    assert.equal(result.stderr, "");
  }
});

test("Release plan 拒绝 Windows 不安全目标路径及大小写或 Unicode 碰撞", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-windows-paths-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  await mkdir(runtimeRoot, { recursive: true });
  const sourceIdentity = {
    commit: sourceCommit,
    closureDigest: productionDependencyDigest,
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: sha256(allowlistBytes),
  };
  const unsafeTargets = [
    "NUL.txt",
    "folder/COM1.log",
    "folder/COM¹.log",
    "folder/COM².log",
    "folder/COM³.log",
    "folder/LPT¹.log",
    "folder/LPT².log",
    "folder/LPT³.log",
    "folder/trailing.",
    "folder/trailing ",
    "folder/control\u0001.js",
    "folder/question?.js",
    "GLOBALROOT/device.js",
  ];
  for (const [index, targetPath] of unsafeTargets.entries()) {
    const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
      schemaVersion: "intranet-release-plan.v1",
      product: { id: "intranet-script-core", version: `0.1.0-unsafe.${index}` },
      sourceIdentity,
      inputs: [{
        id: "product-entry",
        root: "source",
        kind: "file",
        sourcePath: "app/server.mjs",
        targetPath,
        sha256: sha256(appBytes),
      }],
    });
    const result = runCli([
      "build",
      "--source-root", sourceRoot,
      "--runtime-root", runtimeRoot,
      "--manifest", manifestPath,
      "--manifest-sha256", manifestSha256,
      "--output-root", path.join(fixtureRoot, `unsafe-out-${index}`),
    ], fixtureRoot);
    assert.notEqual(result.status, 0, `unsafe target was accepted: ${JSON.stringify(targetPath)}`);
    assert.match(result.stdout, /^CODE=RELEASE_PLAN_INVALID$/m);
    assert.equal(result.stderr, "");
  }

  const collisions = [
    ["App/server.mjs", "app/SERVER.mjs"],
    ["docs/caf\u00e9.txt", "docs/cafe\u0301.txt"],
  ];
  for (const [index, [leftTarget, rightTarget]] of collisions.entries()) {
    const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
      schemaVersion: "intranet-release-plan.v1",
      product: { id: "intranet-script-core", version: `0.1.0-collision.${index}` },
      sourceIdentity,
      inputs: [
        {
          id: "product-entry",
          root: "source",
          kind: "file",
          sourcePath: "app/server.mjs",
          targetPath: "app/server.mjs",
          sha256: sha256(appBytes),
        },
        {
          id: "collision-a",
          root: "source",
          kind: "file",
          sourcePath: "app/server.mjs",
          targetPath: leftTarget,
          sha256: sha256(appBytes),
        },
        {
          id: "collision-b",
          root: "source",
          kind: "file",
          sourcePath: "app/server.mjs",
          targetPath: rightTarget,
          sha256: sha256(appBytes),
        },
      ],
    });
    const result = runCli([
      "build",
      "--source-root", sourceRoot,
      "--runtime-root", runtimeRoot,
      "--manifest", manifestPath,
      "--manifest-sha256", manifestSha256,
      "--output-root", path.join(fixtureRoot, `collision-out-${index}`),
    ], fixtureRoot);
    assert.notEqual(result.status, 0, `colliding targets were accepted: ${leftTarget}, ${rightTarget}`);
    assert.match(result.stdout, /^CODE=RELEASE_TARGET_DUPLICATE$/m);
    assert.equal(result.stderr, "");
  }
});

test("CLI 在任何 filesystem 访问前拒绝 Windows 危险绝对参数", async (t) => {
  if (process.platform !== "win32") {
    t.skip("Windows path contract");
    return;
  }
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-absolute-paths-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const valid = {
    "source-root": path.join(fixtureRoot, "source-does-not-need-to-exist"),
    "runtime-root": path.join(fixtureRoot, "runtime-does-not-need-to-exist"),
    manifest: path.join(fixtureRoot, "manifest-does-not-need-to-exist.json"),
    "output-root": path.join(fixtureRoot, "output-does-not-need-to-exist"),
  };
  const unsafePaths = [
    `\\\\?\\${fixtureRoot}`,
    `\\\\.\\${fixtureRoot}`,
    "\\\\?\\GLOBALROOT\\Device\\HarddiskVolumeShadowCopy1\\payload",
    `${fixtureRoot}:alternate-stream`,
    path.join(fixtureRoot, "cafe\u0301"),
    path.join(fixtureRoot, "COM¹"),
    path.join(fixtureRoot, "COM².bin"),
    path.join(fixtureRoot, "LPT³"),
  ];
  const expectedCodes = {
    "source-root": "RELEASE_SOURCE_ROOT_INVALID",
    "runtime-root": "RELEASE_RUNTIME_ROOT_INVALID",
    manifest: "RELEASE_MANIFEST_INVALID",
    "output-root": "RELEASE_OUTPUT_ROOT_INVALID",
  };

  for (const option of Object.keys(valid)) {
    for (const unsafePath of unsafePaths) {
      const args = ["build"];
      for (const [name, value] of Object.entries({ ...valid, [option]: unsafePath })) {
        args.push(`--${name}`, value);
      }
      args.push("--manifest-sha256", "0".repeat(64));
      const result = runCli(args, fixtureRoot);
      assert.notEqual(result.status, 0, `${option} accepted ${JSON.stringify(unsafePath)}`);
      assert.match(result.stdout, new RegExp(`^CODE=${expectedCodes[option]}$`, "m"));
      assert.match(result.stdout, /^ERROR=.*unsafe Windows path value\.$/m);
      assert.equal(result.stderr, "");
    }
  }

  const verifyPaths = {
    archive: path.join(fixtureRoot, "archive-does-not-need-to-exist.zip"),
    checksum: path.join(fixtureRoot, "checksum-does-not-need-to-exist.txt"),
    receipt: path.join(fixtureRoot, "receipt-does-not-need-to-exist.json"),
  };
  for (const [option, expectedCode] of Object.entries({
    archive: "RELEASE_ARCHIVE_INVALID",
    checksum: "RELEASE_CHECKSUM_INVALID",
    receipt: "RELEASE_RECEIPT_INVALID",
  })) {
    const args = ["verify"];
    for (const [name, value] of Object.entries({
      ...verifyPaths,
      [option]: `\\\\?\\${fixtureRoot}`,
    })) {
      args.push(`--${name}`, value);
    }
    const result = runCli(args, fixtureRoot);
    assert.notEqual(result.status, 0);
    assert.match(result.stdout, new RegExp(`^CODE=${expectedCode}$`, "m"));
    assert.match(result.stdout, /^ERROR=.*unsafe Windows path value\.$/m);
    assert.equal(result.stderr, "");
  }
});

test("构建在任何读取或写入前拒绝 source、runtime、manifest 与 output 路径重叠", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-overlap-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  await mkdir(runtimeRoot, { recursive: true });
  const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "0.1.0-overlap.1" },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [{
      id: "product-entry",
      root: "source",
      kind: "file",
      sourcePath: "app/server.mjs",
      targetPath: "app/server.mjs",
      sha256: sha256(appBytes),
    }],
  });
  const nestedOutput = path.join(sourceRoot, "release-output");

  const result = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", manifestSha256,
    "--output-root", nestedOutput,
  ], fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^CODE=RELEASE_PATH_OVERLAP$/m);
  assert.equal(result.stderr, "");
  await assert.rejects(readFile(path.join(nestedOutput, "intranet-script-core-0.1.0-overlap.1.zip")), {
    code: "ENOENT",
  });
  assert.equal(run("git", ["status", "--porcelain=v1", "--untracked-files=all"], sourceRoot), "");
});

test("构建拒绝既有空 output root 且失败时不删除调用方目录", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-output-owned-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  const outputRoot = path.join(fixtureRoot, "caller-owned-output");
  await mkdir(runtimeRoot, { recursive: true });
  await mkdir(outputRoot, { recursive: true });
  const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "0.1.0-output.1" },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [{
      id: "product-entry",
      root: "source",
      kind: "file",
      sourcePath: "app/server.mjs",
      targetPath: "app/server.mjs",
      sha256: sha256(appBytes),
    }],
  });

  const result = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", manifestSha256,
    "--output-root", outputRoot,
  ], fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^CODE=RELEASE_OUTPUT_ROOT_EXISTS$/m);
  assert.equal((await stat(outputRoot)).isDirectory(), true);
  assert.equal(result.stderr, "");
});

test("Release 三件套在故障点前只写私有 staging 并以目录原子发布", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-atomic-output-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  await mkdir(runtimeRoot, { recursive: true });
  const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "0.1.0-atomic.1" },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [{
      id: "product-entry",
      root: "source",
      kind: "file",
      sourcePath: "app/server.mjs",
      targetPath: "app/server.mjs",
      sha256: sha256(appBytes),
    }],
  });
  const args = (outputRoot) => [
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", manifestSha256,
    "--output-root", outputRoot,
  ];
  const buildOptions = (outputRoot) => ({
    sourceRoot,
    runtimeRoot,
    manifestPath,
    manifestSha256,
    outputRoot,
  });

  for (const [index, faultPoint] of [
    "after-archive-write",
    "after-checksum-write",
    "after-receipt-write",
  ].entries()) {
    const outputRoot = path.join(fixtureRoot, `fault-output-${index}`);
    await assert.rejects(
      buildRelease({ ...buildOptions(outputRoot), faultPoint }),
      { code: "RELEASE_FAULT_INJECTED" },
      `fault point did not fail: ${faultPoint}`,
    );
    await assert.rejects(stat(outputRoot), { code: "ENOENT" });
    assert.deepEqual(
      (await readdir(fixtureRoot)).filter((name) => name.startsWith(".intranet-release-stage-")),
      [],
    );
  }

  const successfulOutput = path.join(fixtureRoot, "published-output");
  const success = runCli(args(successfulOutput), fixtureRoot);
  assert.equal(success.status, 0, success.stderr || success.stdout);
  assert.deepEqual((await readdir(successfulOutput)).sort(), [
    "intranet-script-core-0.1.0-atomic.1.build-receipt.json",
    "intranet-script-core-0.1.0-atomic.1.zip",
    "intranet-script-core-0.1.0-atomic.1.zip.sha256",
  ]);
});

test("staging 与 caller-owned output parent 换绑均 fail closed，生产环境变量不能注入 fault", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-stage-identity-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  await mkdir(runtimeRoot, { recursive: true });
  const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "0.1.0-stage-identity.1" },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [{
      id: "product-entry",
      root: "source",
      kind: "file",
      sourcePath: "app/server.mjs",
      targetPath: "app/server.mjs",
      sha256: sha256(appBytes),
    }],
  });
  const args = (outputRoot) => [
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", manifestSha256,
    "--output-root", outputRoot,
  ];
  const buildOptions = (outputRoot) => ({
    sourceRoot,
    runtimeRoot,
    manifestPath,
    manifestSha256,
    outputRoot,
  });

  const unboundParent = path.join(fixtureRoot, "unbound-publication");
  await mkdir(unboundParent);
  const unboundOutput = path.join(unboundParent, "release");
  await assert.rejects(
    buildRelease({
      ...buildOptions(unboundOutput),
      faultPoint: "after-stage-mkdir-before-identity",
    }),
    { code: "RELEASE_OUTPUT_RECOVERY_REQUIRED" },
  );
  await assert.rejects(stat(unboundOutput), { code: "ENOENT" });
  assert.equal(
    (await readdir(unboundParent)).filter((name) => name.startsWith(".intranet-release-stage-")).length,
    1,
  );

  const reboundParent = path.join(fixtureRoot, "rebound-publication");
  await mkdir(reboundParent);
  const reboundOutput = path.join(reboundParent, "release");
  await assert.rejects(
    buildRelease({
      ...buildOptions(reboundOutput),
      faultPoint: "replace-stage-before-publish",
    }),
    { code: "RELEASE_OUTPUT_RECOVERY_REQUIRED" },
  );
  await assert.rejects(stat(reboundOutput), { code: "ENOENT" });
  assert.equal(
    (await readdir(reboundParent)).filter((name) => name.startsWith(".intranet-release-stage-")).length,
    2,
  );

  for (const [suffix, faultPoint] of [
    ["supported", "after-archive-write"],
    ["parent", "replace-output-parent-before-publish"],
  ]) {
    const ignoredFaultParent = path.join(fixtureRoot, `ignored-${suffix}-fault-publication`);
    await mkdir(ignoredFaultParent);
    await writeFile(
      path.join(ignoredFaultParent, "caller-owned.txt"),
      "preserve caller content\n",
      "utf8",
    );
    const ignoredFaultEnvironment = runCli(
      args(path.join(ignoredFaultParent, "release")),
      fixtureRoot,
      { INTRANET_RELEASE_FAULT_POINT: faultPoint },
    );
    assert.equal(
      ignoredFaultEnvironment.status,
      0,
      ignoredFaultEnvironment.stderr || ignoredFaultEnvironment.stdout,
    );
    assert.match(ignoredFaultEnvironment.stdout, /^INTRANET_RELEASE_BUILD=PASS$/m);
    assert.equal(
      await readFile(path.join(ignoredFaultParent, "caller-owned.txt"), "utf8"),
      "preserve caller content\n",
    );
    assert.equal((await stat(path.join(ignoredFaultParent, "release"))).isDirectory(), true);
    assert.deepEqual(
      (await readdir(fixtureRoot)).filter(
        (name) => name.startsWith(`ignored-${suffix}-fault-publication.detached-`),
      ),
      [],
    );
    assert.equal(ignoredFaultEnvironment.stderr, "");
  }

  const parentRebound = path.join(fixtureRoot, "parent-rebound-publication");
  const displacedParent = path.join(fixtureRoot, "parent-rebound-publication.displaced-by-test");
  const callerContent = path.join(parentRebound, "caller-owned.txt");
  await mkdir(parentRebound);
  await writeFile(callerContent, "preserve caller content\n", "utf8");
  const parentReboundOutput = path.join(parentRebound, "release");
  const parentRace = await runCliAtIpcBarrier(
    args(parentReboundOutput),
    fixtureRoot,
    "before-output-publish",
    async () => {
      await rename(parentRebound, displacedParent);
      await mkdir(parentRebound);
      await writeFile(
        path.join(parentRebound, "replacement-caller-owned.txt"),
        "preserve replacement content\n",
        "utf8",
      );
    },
  );
  assert.notEqual(parentRace.status, 0);
  assert.match(parentRace.stdout, /^CODE=RELEASE_OUTPUT_RECOVERY_REQUIRED$/m);
  await assert.rejects(stat(parentReboundOutput), { code: "ENOENT" });
  assert.equal(
    await readFile(path.join(displacedParent, "caller-owned.txt"), "utf8"),
    "preserve caller content\n",
  );
  assert.equal(
    await readFile(path.join(parentRebound, "replacement-caller-owned.txt"), "utf8"),
    "preserve replacement content\n",
  );
  assert.equal(
    (await readdir(displacedParent)).filter((name) => name.startsWith(".intranet-release-stage-")).length,
    1,
  );
  assert.deepEqual(
    (await readdir(fixtureRoot)).filter((name) => name.startsWith("parent-rebound-publication.detached-")),
    [],
  );
  assert.equal(parentRace.stderr, "");
});

test("Release 输入拒绝 hard link，避免同一文件身份绕过精确 payload", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-hardlink-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  const packageRoot = path.join(runtimeRoot, "package");
  await mkdir(packageRoot, { recursive: true });
  const runtimeBytes = Buffer.from("runtime hard-link sentinel\n", "utf8");
  await writeFile(path.join(packageRoot, "original.bin"), runtimeBytes);
  await link(
    path.join(packageRoot, "original.bin"),
    path.join(packageRoot, "alias.bin"),
  );
  const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "0.1.0-hardlink.1" },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [
      {
        id: "product-entry",
        root: "source",
        kind: "file",
        sourcePath: "app/server.mjs",
        targetPath: "app/server.mjs",
        sha256: sha256(appBytes),
      },
      {
        id: "runtime-tree",
        root: "runtime",
        kind: "tree",
        sourcePath: "package",
        targetPath: "runtime/package",
        treeDigest: treeDigest([
          { relativePath: "alias.bin", bytes: runtimeBytes },
          { relativePath: "original.bin", bytes: runtimeBytes },
        ]),
      },
    ],
  });

  const result = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", manifestSha256,
    "--output-root", path.join(fixtureRoot, "out"),
  ], fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^CODE=RELEASE_INPUT_PATH_UNSAFE$/m);
  assert.doesNotMatch(result.stdout, /sentinel|original\.bin|alias\.bin/iu);
  assert.equal(result.stderr, "");
});

test("source payload 只能来自 clean commit 中的 tracked 文件，ignored 文件不能由 manifest 自证", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-tracked-source-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot, { gitignore: "generated/\n" });
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  await mkdir(runtimeRoot, { recursive: true });
  await mkdir(path.join(sourceRoot, "generated"), { recursive: true });
  const ignoredBytes = Buffer.from("ignored payload sentinel\n", "utf8");
  await writeFile(path.join(sourceRoot, "generated", "payload.mjs"), ignoredBytes);
  assert.equal(run("git", ["status", "--porcelain=v1", "--untracked-files=all"], sourceRoot), "");
  const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "0.1.0-untracked.1" },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [
      {
        id: "product-entry",
        root: "source",
        kind: "file",
        sourcePath: "app/server.mjs",
        targetPath: "app/server.mjs",
        sha256: sha256(appBytes),
      },
      {
        id: "ignored-source",
        root: "source",
        kind: "file",
        sourcePath: "generated/payload.mjs",
        targetPath: "scripts/generated/payload.mjs",
        sha256: sha256(ignoredBytes),
      },
    ],
  });

  const result = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", manifestSha256,
    "--output-root", path.join(fixtureRoot, "out"),
  ], fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^CODE=RELEASE_SOURCE_INPUT_UNTRACKED$/m);
  assert.doesNotMatch(result.stdout, /ignored|payload\.mjs|sentinel/iu);
  assert.equal(result.stderr, "");
});

test("外部信任摘要固定 release manifest，任何字节漂移都在读取输入前失败", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-manifest-drift-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  await mkdir(runtimeRoot, { recursive: true });
  const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "0.1.0-manifest.1" },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [{
      id: "product-entry",
      root: "source",
      kind: "file",
      sourcePath: "app/server.mjs",
      targetPath: "app/server.mjs",
      sha256: sha256(appBytes),
    }],
  });
  await writeFile(manifestPath, Buffer.concat([
    await readFile(manifestPath),
    Buffer.from(" \n", "utf8"),
  ]));

  const outputRoot = path.join(fixtureRoot, "out");
  const result = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", manifestSha256,
    "--output-root", outputRoot,
  ], fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^CODE=RELEASE_MANIFEST_DRIFT$/m);
  await assert.rejects(stat(outputRoot), { code: "ENOENT" });
  assert.equal(result.stderr, "");
});

test("Release CLI 对损坏 manifest 使用稳定错误且不回显 secret sentinel", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-sanitized-error-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const { sourceRoot, releaseInputRoot } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  await mkdir(runtimeRoot, { recursive: true });
  const sentinel = "SECRET-SENTINEL-DO-NOT-ECHO";
  const manifestBytes = Buffer.from(`{"schemaVersion":"${sentinel}"`, "utf8");
  const manifestPath = path.join(releaseInputRoot, "release-plan.json");
  await writeFile(manifestPath, manifestBytes);

  const result = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", sha256(manifestBytes),
    "--output-root", path.join(fixtureRoot, "out"),
  ], fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^CODE=RELEASE_PLAN_INVALID$/m);
  assert.doesNotMatch(`${result.stdout}\n${result.stderr}`, new RegExp(sentinel, "u"));
  assert.equal(result.stderr, "");
});

test("Release CLI rejects any plan without an exact immutable annotated-tag identity", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-tag-identity-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  await mkdir(runtimeRoot, { recursive: true });
  const product = { id: "intranet-script-core", version: "0.1.0-tag.1" };
  const tagName = `${product.id}-${product.version}`;
  const validTag = {
    name: tagName,
    objectId: "4".repeat(sourceCommit.length),
    targetCommit: sourceCommit,
  };
  const invalidTags = [
    null,
    { ...validTag, name: `${tagName}-moved` },
    { ...validTag, objectId: "not-a-git-object" },
    { ...validTag, targetCommit: "f".repeat(sourceCommit.length) },
    { ...validTag, unexpected: "field" },
  ];
  for (const [index, tag] of invalidTags.entries()) {
    const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
      schemaVersion: "intranet-release-plan.v1",
      product,
      sourceIdentity: {
        commit: sourceCommit,
        closureDigest: productionDependencyDigest,
        closureAllowlistPath: "source-allowlist.json",
        closureAllowlistSha256: sha256(allowlistBytes),
        tag,
      },
      inputs: [{
        id: "product-entry",
        root: "source",
        kind: "file",
        sourcePath: "app/server.mjs",
        targetPath: "app/server.mjs",
        sha256: sha256(appBytes),
      }],
    });
    const result = runCli([
      "build",
      "--source-root", sourceRoot,
      "--runtime-root", runtimeRoot,
      "--manifest", manifestPath,
      "--manifest-sha256", manifestSha256,
      "--output-root", path.join(fixtureRoot, `out-${index}`),
    ], fixtureRoot);
    assert.notEqual(result.status, 0, `invalid tag case ${index} was accepted`);
    assert.equal(result.stderr, "");
    assert.match(result.stdout, /^CODE=RELEASE_PLAN_INVALID$/m);
  }
});

test("builder binds the declared annotated tag object and rechecks its ref before publication", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-source-tag-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const mutations = [
    {
      name: "missing",
      apply: ({ sourceRoot, tagName }) => {
        run("git", ["tag", "-d", tagName], sourceRoot);
      },
    },
    {
      name: "lightweight",
      apply: ({ sourceRoot, tagName }) => {
        run("git", ["tag", "-d", tagName], sourceRoot);
        run("git", ["tag", tagName], sourceRoot);
      },
    },
    {
      name: "moved",
      apply: ({ sourceRoot, tagName }) => {
        const alternateCommit = run(
          "git",
          ["commit-tree", "HEAD^{tree}", "-m", "alternate release target"],
          sourceRoot,
        );
        run(
          "git",
          ["tag", "-f", "-a", tagName, "-m", "moved release tag", alternateCommit],
          sourceRoot,
        );
      },
    },
    {
      name: "forged-object",
      apply: async ({ releaseInputRoot, plan }) => {
        const forged = structuredClone(plan);
        forged.sourceIdentity.tag.objectId = "f".repeat(forged.sourceIdentity.commit.length);
        return writeReleasePlan(releaseInputRoot, forged);
      },
    },
  ];

  for (const [index, mutation] of mutations.entries()) {
    const caseRoot = path.join(fixtureRoot, `case-${index}-${mutation.name}`);
    await mkdir(caseRoot, { recursive: true });
    const fixture = await createCleanSourceFixture(caseRoot);
    const runtimeRoot = path.join(caseRoot, "runtime");
    await mkdir(runtimeRoot, { recursive: true });
    const product = {
      id: "intranet-script-core",
      version: `0.1.0-tag-binding.${index}`,
    };
    let sealed = await writeReleasePlan(fixture.releaseInputRoot, {
      schemaVersion: "intranet-release-plan.v1",
      product,
      sourceIdentity: {
        commit: fixture.sourceCommit,
        closureDigest: fixture.productionDependencyDigest,
        closureAllowlistPath: "source-allowlist.json",
        closureAllowlistSha256: sha256(fixture.allowlistBytes),
      },
      inputs: [{
        id: "product-entry",
        root: "source",
        kind: "file",
        sourcePath: "app/server.mjs",
        targetPath: "app/server.mjs",
        sha256: sha256(fixture.appBytes),
      }],
    });
    const replacement = await mutation.apply({
      ...fixture,
      product,
      tagName: `${product.id}-${product.version}`,
      plan: sealed.plan,
    });
    if (replacement) sealed = replacement;
    const result = runCli([
      "build",
      "--source-root", fixture.sourceRoot,
      "--runtime-root", runtimeRoot,
      "--manifest", sealed.manifestPath,
      "--manifest-sha256", sealed.manifestSha256,
      "--output-root", path.join(caseRoot, "out"),
    ], caseRoot);
    assert.notEqual(result.status, 0, `${mutation.name} tag binding was accepted`);
    assert.equal(result.stderr, "");
    assert.match(result.stdout, /^CODE=RELEASE_SOURCE_TAG_BINDING_INVALID$/m);
  }

  const raceRoot = path.join(fixtureRoot, "publication-race");
  await mkdir(raceRoot, { recursive: true });
  const raceFixture = await createCleanSourceFixture(raceRoot);
  const runtimeRoot = path.join(raceRoot, "runtime");
  await mkdir(runtimeRoot, { recursive: true });
  const product = { id: "intranet-script-core", version: "0.1.0-tag-race.1" };
  const sealed = await writeReleasePlan(raceFixture.releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product,
    sourceIdentity: {
      commit: raceFixture.sourceCommit,
      closureDigest: raceFixture.productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(raceFixture.allowlistBytes),
    },
    inputs: [{
      id: "product-entry",
      root: "source",
      kind: "file",
      sourcePath: "app/server.mjs",
      targetPath: "app/server.mjs",
      sha256: sha256(raceFixture.appBytes),
    }],
  });
  const tagName = `${product.id}-${product.version}`;
  const outputRoot = path.join(raceRoot, "out");
  const raced = await runCliAtIpcBarrier([
    "build",
    "--source-root", raceFixture.sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", sealed.manifestPath,
    "--manifest-sha256", sealed.manifestSha256,
    "--output-root", outputRoot,
  ], raceRoot, "before-output-publish", async () => {
    run("git", ["tag", "-d", tagName], raceFixture.sourceRoot);
    run("git", ["tag", "-a", tagName, "-m", "replacement tag object"], raceFixture.sourceRoot);
  });
  assert.notEqual(raced.status, 0);
  assert.equal(raced.stderr, "");
  assert.match(raced.stdout, /^CODE=RELEASE_SOURCE_TAG_BINDING_INVALID$/m);
  await assert.rejects(stat(outputRoot), { code: "ENOENT" });
});

test("verify 通过公开 CLI 严格绑定 ZIP、checksum、payload manifest 与 build receipt", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-verify-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  const outputRoot = path.join(fixtureRoot, "out");
  await mkdir(runtimeRoot, { recursive: true });
  const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "0.1.0-verify.1" },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [{
      id: "product-entry",
      root: "source",
      kind: "file",
      sourcePath: "app/server.mjs",
      targetPath: "app/server.mjs",
      sha256: sha256(appBytes),
    }],
  });
  const build = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", manifestSha256,
    "--output-root", outputRoot,
  ], fixtureRoot);
  assert.equal(build.status, 0, build.stderr || build.stdout);
  const basename = "intranet-script-core-0.1.0-verify.1";
  const archivePath = path.join(outputRoot, `${basename}.zip`);
  const checksumPath = path.join(outputRoot, `${basename}.zip.sha256`);
  const receiptPath = path.join(outputRoot, `${basename}.build-receipt.json`);

  const verifyArgs = (archive = archivePath, receipt = receiptPath) => [
    "verify",
    "--archive", archive,
    "--checksum", checksumPath,
    "--receipt", receipt,
  ];
  const accepted = runCli(verifyArgs(), fixtureRoot);
  assert.equal(accepted.status, 0, accepted.stderr || accepted.stdout);
  assert.match(accepted.stdout, /^INTRANET_RELEASE_VERIFY=PASS$/m);
  assert.match(accepted.stdout, /^RELEASE_DIGEST=[a-f0-9]{64}$/m);
  assert.equal(accepted.stderr, "");

  const tamperedArchivePath = path.join(fixtureRoot, "tampered.zip");
  const tamperedArchive = Buffer.from(await readFile(archivePath));
  const firstEntryDataOffset = 30 + tamperedArchive.readUInt16LE(26);
  tamperedArchive[firstEntryDataOffset] ^= 0xff;
  await writeFile(tamperedArchivePath, tamperedArchive);
  const rejectedArchive = runCli(verifyArgs(tamperedArchivePath), fixtureRoot);
  assert.notEqual(rejectedArchive.status, 0);
  assert.match(rejectedArchive.stdout, /^INTRANET_RELEASE_VERIFY=FAIL$/m);
  assert.match(rejectedArchive.stdout, /^CODE=ARCHIVE_INTEGRITY_FAILED$/m);
  assert.equal(rejectedArchive.stderr, "");

  const tamperedReceiptPath = path.join(fixtureRoot, "tampered-receipt.json");
  const tamperedReceipt = JSON.parse(await readFile(receiptPath, "utf8"));
  tamperedReceipt.archiveSha256 = "f".repeat(64);
  await writeFile(tamperedReceiptPath, `${JSON.stringify(tamperedReceipt)}\n`, "utf8");
  const rejectedReceipt = runCli(verifyArgs(archivePath, tamperedReceiptPath), fixtureRoot);
  assert.notEqual(rejectedReceipt.status, 0);
  assert.match(rejectedReceipt.stdout, /^CODE=RELEASE_RECEIPT_DRIFT$/m);
  assert.equal(rejectedReceipt.stderr, "");

  const tamperedTagReceiptPath = path.join(fixtureRoot, "tampered-tag-receipt.json");
  const tamperedTagReceipt = JSON.parse(await readFile(receiptPath, "utf8"));
  tamperedTagReceipt.sourceIdentity.tag.name = `${basename}-moved`;
  await writeFile(
    tamperedTagReceiptPath,
    `${JSON.stringify(tamperedTagReceipt)}\n`,
    "utf8",
  );
  const rejectedTagReceipt = runCli(
    verifyArgs(archivePath, tamperedTagReceiptPath),
    fixtureRoot,
  );
  assert.notEqual(rejectedTagReceipt.status, 0);
  assert.match(rejectedTagReceipt.stdout, /^CODE=RELEASE_RECEIPT_INVALID$/m);
  assert.equal(rejectedTagReceipt.stderr, "");

  const tamperedPurityReceiptPath = path.join(fixtureRoot, "tampered-purity-receipt.json");
  const tamperedPurityReceipt = JSON.parse(await readFile(receiptPath, "utf8"));
  tamperedPurityReceipt.purityDigest = "e".repeat(64);
  await writeFile(
    tamperedPurityReceiptPath,
    `${JSON.stringify(tamperedPurityReceipt)}\n`,
    "utf8",
  );
  const rejectedPurityReceipt = runCli(
    verifyArgs(archivePath, tamperedPurityReceiptPath),
    fixtureRoot,
  );
  assert.notEqual(rejectedPurityReceipt.status, 0);
  assert.match(rejectedPurityReceipt.stdout, /^CODE=RELEASE_RECEIPT_DRIFT$/m);
  assert.equal(rejectedPurityReceipt.stderr, "");
});

test("clean commit 内的 canonical payload policy 阻止 manifest 省略必需角色", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-policy-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  await mkdir(runtimeRoot, { recursive: true });
  const arbitraryBytes = Buffer.from("neutral but incomplete payload\n", "utf8");
  await writeFile(path.join(runtimeRoot, "arbitrary.bin"), arbitraryBytes);
  const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "0.1.0-policy.1" },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [{
      id: "arbitrary-runtime",
      role: "arbitrary-runtime",
      root: "runtime",
      kind: "file",
      sourcePath: "arbitrary.bin",
      targetPath: "runtime/arbitrary.bin",
      sha256: sha256(arbitraryBytes),
    }],
  });

  const result = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", manifestSha256,
    "--output-root", path.join(fixtureRoot, "out"),
  ], fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^CODE=RELEASE_POLICY_MISMATCH$/m);
  assert.equal(result.stderr, "");
});

test("dependency manifest 必须逐项绑定实际打包 runtime identity 与 totals", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-dependencies-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  await mkdir(path.join(runtimeRoot, "node"), { recursive: true });
  await mkdir(path.join(runtimeRoot, "metadata"), { recursive: true });
  const nodeBytes = Buffer.from("fixture-node-runtime\n", "utf8");
  await writeFile(path.join(runtimeRoot, "node", "node.exe"), nodeBytes);
  const product = { id: "intranet-script-core", version: "0.1.0-deps.1" };
  const legalFixture = await createReviewedLegalFixture(runtimeRoot, { product });
  const vendorExceptionBytes = await readFile(reviewedVendorExceptionManifestPath);
  await writeFile(
    path.join(runtimeRoot, "metadata", "vendor-exceptions.json"),
    vendorExceptionBytes,
  );

  const dependencyManifest = (runtimeDigest) => ({
    schemaVersion: "intranet-release-dependency-manifest.v1",
    product: {
      ...product,
      packaged: true,
      closureIdentitySource: "release/payload-manifest.json",
    },
    components: [
      {
        id: "node-runtime",
        releaseInputId: "runtime-node-fixture",
        name: "Node.js",
        kind: "runtime",
        version: "24.14.1",
        packaged: true,
        fileCount: 1,
        sizeBytes: nodeBytes.length,
        integrity: {
          algorithm: "SHA-256",
          scope: "file-bytes",
          value: runtimeDigest,
        },
      },
      {
        id: "opencode-external-prerequisite",
        releaseInputId: null,
        name: "OpenCode",
        kind: "external-prerequisite",
        capabilitySource: "config/intranet-opencode-supported-combinations.json",
        packaged: false,
        fileCount: null,
        sizeBytes: null,
        integrity: null,
      },
    ],
    packagedRuntimeTotals: { fileCount: 1, sizeBytes: nodeBytes.length },
    legalMaterialPolicy: {
      failClosed: true,
      requiredExternalInputs: structuredClone(legalFixture.requiredExternalInputs),
    },
  });
  const writeDependencyManifest = async (runtimeDigest) => {
    const bytes = Buffer.from(`${JSON.stringify(dependencyManifest(runtimeDigest), null, 2)}\n`);
    await writeFile(path.join(runtimeRoot, "metadata", "dependencies.json"), bytes);
    return bytes;
  };
  const writePlan = async (
    dependencyBytes,
    legalInputs = legalFixture.inputs,
    additionalRuntimeInputs = [],
  ) => writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product,
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [
      {
        id: "product-entry",
        role: "product-entry",
        root: "source",
        kind: "file",
        sourcePath: "app/server.mjs",
        targetPath: "app/server.mjs",
        sha256: sha256(appBytes),
      },
      {
        id: "runtime-node-fixture",
        role: "runtime-node",
        root: "runtime",
        kind: "file",
        sourcePath: "node/node.exe",
        targetPath: "runtime/node/node.exe",
        sha256: sha256(nodeBytes),
      },
      {
        id: "dependency-manifest-fixture",
        role: "dependency-manifest",
        root: "runtime",
        kind: "file",
        sourcePath: "metadata/dependencies.json",
        targetPath: "release/dependency-manifest.json",
        sha256: sha256(dependencyBytes),
      },
      ...additionalRuntimeInputs,
      ...legalInputs,
    ],
  });

  const badDependencyBytes = await writeDependencyManifest("f".repeat(64));
  const badPlan = await writePlan(badDependencyBytes);
  const bad = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", badPlan.manifestPath,
    "--manifest-sha256", badPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-bad"),
  ], fixtureRoot);
  assert.notEqual(bad.status, 0);
  assert.match(bad.stdout, /^CODE=RELEASE_DEPENDENCY_MANIFEST_DRIFT$/m);
  assert.equal(bad.stderr, "");

  const invalidExternalManifest = dependencyManifest(sha256(nodeBytes));
  invalidExternalManifest.components[1].capabilitySource = "config/unreviewed-combinations.json";
  const invalidExternalBytes = Buffer.from(
    `${JSON.stringify(invalidExternalManifest, null, 2)}\n`,
  );
  await writeFile(
    path.join(runtimeRoot, "metadata", "dependencies.json"),
    invalidExternalBytes,
  );
  const invalidExternalPlan = await writePlan(invalidExternalBytes);
  const invalidExternal = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", invalidExternalPlan.manifestPath,
    "--manifest-sha256", invalidExternalPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-invalid-external"),
  ], fixtureRoot);
  assert.notEqual(invalidExternal.status, 0);
  assert.match(invalidExternal.stdout, /^CODE=RELEASE_DEPENDENCY_MANIFEST_INVALID$/m);
  assert.equal(invalidExternal.stderr, "");

  const legacyExternalManifest = dependencyManifest(sha256(nodeBytes));
  legacyExternalManifest.components[1].versionSource =
    legacyExternalManifest.components[1].capabilitySource;
  delete legacyExternalManifest.components[1].capabilitySource;
  const legacyExternalBytes = Buffer.from(
    `${JSON.stringify(legacyExternalManifest, null, 2)}\n`,
  );
  await writeFile(
    path.join(runtimeRoot, "metadata", "dependencies.json"),
    legacyExternalBytes,
  );
  const legacyExternalPlan = await writePlan(legacyExternalBytes);
  const legacyExternal = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", legacyExternalPlan.manifestPath,
    "--manifest-sha256", legacyExternalPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-legacy-external"),
  ], fixtureRoot);
  assert.notEqual(legacyExternal.status, 0);
  assert.match(legacyExternal.stdout, /^CODE=RELEASE_DEPENDENCY_MANIFEST_INVALID$/m);
  assert.equal(legacyExternal.stderr, "");

  const pendingLegalManifest = dependencyManifest(sha256(nodeBytes));
  const pendingLegalEntry = pendingLegalManifest.legalMaterialPolicy.requiredExternalInputs
    .find(({ id }) => id === "node-runtime-license");
  pendingLegalEntry.reviewStatus = "pending-authoritative-source";
  pendingLegalEntry.sha256 = null;
  pendingLegalEntry.sourceIdentity = null;
  const pendingLegalBytes = Buffer.from(
    `${JSON.stringify(pendingLegalManifest, null, 2)}\n`,
  );
  await writeFile(
    path.join(runtimeRoot, "metadata", "dependencies.json"),
    pendingLegalBytes,
  );
  const pendingLegalPlan = await writePlan(pendingLegalBytes);
  const pendingLegal = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", pendingLegalPlan.manifestPath,
    "--manifest-sha256", pendingLegalPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-pending-legal"),
  ], fixtureRoot);
  assert.notEqual(pendingLegal.status, 0);
  assert.match(pendingLegal.stdout, /^CODE=RELEASE_LEGAL_MATERIAL_PENDING$/m);
  assert.equal(pendingLegal.stderr, "");

  const placeholderSourceManifest = dependencyManifest(sha256(nodeBytes));
  placeholderSourceManifest.legalMaterialPolicy.requiredExternalInputs[0]
    .sourceIdentity.kind = "placeholder";
  const placeholderSourceBytes = Buffer.from(
    `${JSON.stringify(placeholderSourceManifest, null, 2)}\n`,
  );
  await writeFile(
    path.join(runtimeRoot, "metadata", "dependencies.json"),
    placeholderSourceBytes,
  );
  const placeholderSourcePlan = await writePlan(placeholderSourceBytes);
  const placeholderSource = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", placeholderSourcePlan.manifestPath,
    "--manifest-sha256", placeholderSourcePlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-placeholder-source"),
  ], fixtureRoot);
  assert.notEqual(placeholderSource.status, 0);
  assert.match(placeholderSource.stdout, /^CODE=RELEASE_LEGAL_MATERIAL_INVALID$/m);
  assert.equal(placeholderSource.stderr, "");

  const assertInvalidLegalProvenance = async (label, mutate) => {
    const candidate = dependencyManifest(sha256(nodeBytes));
    mutate(candidate);
    const bytes = Buffer.from(`${JSON.stringify(candidate, null, 2)}\n`);
    await writeFile(path.join(runtimeRoot, "metadata", "dependencies.json"), bytes);
    const candidatePlan = await writePlan(bytes);
    const result = runCli([
      "build",
      "--source-root", sourceRoot,
      "--runtime-root", runtimeRoot,
      "--manifest", candidatePlan.manifestPath,
      "--manifest-sha256", candidatePlan.manifestSha256,
      "--output-root", path.join(fixtureRoot, `out-invalid-${label}`),
    ], fixtureRoot);
    assert.notEqual(result.status, 0, label);
    assert.match(result.stdout, /^CODE=RELEASE_LEGAL_MATERIAL_INVALID$/m, label);
    assert.equal(result.stderr, "", label);
  };
  await assertInvalidLegalProvenance("product-subject", (candidate) => {
    candidate.legalMaterialPolicy.requiredExternalInputs[0]
      .sourceIdentity.subject = "another-product@0.1.0-deps.1";
  });

  const substitutedProductLicenseBytes = Buffer.from("coordinated substitute license\n", "utf8");
  const substitutedProductLicenseSha256 = sha256(substitutedProductLicenseBytes);
  const substitutedProductManifest = dependencyManifest(sha256(nodeBytes));
  const substitutedProductDeclaration = substitutedProductManifest
    .legalMaterialPolicy.requiredExternalInputs.find(({ id }) => id === "product-license");
  substitutedProductDeclaration.sha256 = substitutedProductLicenseSha256;
  substitutedProductDeclaration.sourceIdentity.canonicalTextSha256 =
    substitutedProductLicenseSha256;
  const substitutedProductManifestBytes = Buffer.from(
    `${JSON.stringify(substitutedProductManifest, null, 2)}\n`,
  );
  await writeFile(
    path.join(runtimeRoot, "metadata", "dependencies.json"),
    substitutedProductManifestBytes,
  );
  await writeFile(
    path.join(runtimeRoot, "legal", "product-LICENSE"),
    substitutedProductLicenseBytes,
  );
  const substitutedLegalInputs = legalFixture.inputs.map((input) => (
    input.id === "product-license"
      ? { ...input, sha256: substitutedProductLicenseSha256 }
      : input
  ));
  const substitutedProductPlan = await writePlan(
    substitutedProductManifestBytes,
    substitutedLegalInputs,
  );
  const substitutedProduct = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", substitutedProductPlan.manifestPath,
    "--manifest-sha256", substitutedProductPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-substituted-product-license"),
  ], fixtureRoot);
  await writeFile(
    path.join(runtimeRoot, "legal", "product-LICENSE"),
    await readFile(reviewedProductLicensePath),
  );
  assert.notEqual(substitutedProduct.status, 0);
  assert.match(substitutedProduct.stdout, /^CODE=RELEASE_LEGAL_MATERIAL_INVALID$/m);
  assert.equal(substitutedProduct.stderr, "");

  const fakeWinlddRuntimeBytes = Buffer.from("fixture winldd runtime\n", "utf8");
  const fakeWinlddLicenseBytes = Buffer.from("fixture winldd license\n", "utf8");
  const fakeWinlddNoticeBytes = Buffer.from("fixture winldd notice\n", "utf8");
  await mkdir(
    path.join(runtimeRoot, "playwright-browsers", "winldd-1007"),
    { recursive: true },
  );
  await writeFile(
    path.join(runtimeRoot, "playwright-browsers", "winldd-1007", "PrintDeps.exe"),
    fakeWinlddRuntimeBytes,
  );
  await writeFile(
    path.join(runtimeRoot, "legal", "winldd-1007-LICENSE"),
    fakeWinlddLicenseBytes,
  );
  await writeFile(
    path.join(runtimeRoot, "legal", "winldd-1007-NOTICE"),
    fakeWinlddNoticeBytes,
  );
  const fakeReviewedWinlddManifest = dependencyManifest(sha256(nodeBytes));
  fakeReviewedWinlddManifest.components.splice(1, 0, {
    id: "playwright-winldd",
    releaseInputId: "runtime-browser-winldd-fixture",
    name: "Playwright winldd",
    kind: "browser-support-tree",
    version: "1007",
    revision: "1007",
    packaged: true,
    fileCount: 1,
    sizeBytes: fakeWinlddRuntimeBytes.length,
    integrity: {
      algorithm: "SHA-256",
      scope: "canonical-unpacked-tree-v1",
      value: treeDigest([{
        relativePath: "PrintDeps.exe",
        bytes: fakeWinlddRuntimeBytes,
      }]),
    },
  });
  fakeReviewedWinlddManifest.packagedRuntimeTotals.fileCount += 1;
  fakeReviewedWinlddManifest.packagedRuntimeTotals.sizeBytes +=
    fakeWinlddRuntimeBytes.length;
  const fakeWinlddLegalDefinitions = [
    {
      id: "winldd-license",
      releaseInputId: "winldd-license",
      payloadLocation: "LICENSES/winldd-1007/LICENSE",
      sourcePath: "legal/winldd-1007-LICENSE",
      bytes: fakeWinlddLicenseBytes,
    },
    {
      id: "winldd-notice",
      releaseInputId: "winldd-notice",
      payloadLocation: "LICENSES/winldd-1007/NOTICE",
      sourcePath: "legal/winldd-1007-NOTICE",
      bytes: fakeWinlddNoticeBytes,
    },
  ];
  for (const definition of fakeWinlddLegalDefinitions) {
    fakeReviewedWinlddManifest.legalMaterialPolicy.requiredExternalInputs.push({
      id: definition.id,
      payloadRole: "third-party-license-supplement",
      payloadLocation: definition.payloadLocation,
      reviewStatus: "reviewed",
      sha256: sha256(definition.bytes),
      sourceIdentity: {
        kind: "fixture-authoritative-source",
        artifact: `fixture/${definition.id}`,
        version: "1007",
        sha256: sha256(definition.bytes),
      },
    });
  }
  const fakeReviewedWinlddManifestBytes = Buffer.from(
    `${JSON.stringify(fakeReviewedWinlddManifest, null, 2)}\n`,
  );
  await writeFile(
    path.join(runtimeRoot, "metadata", "dependencies.json"),
    fakeReviewedWinlddManifestBytes,
  );
  const fakeWinlddLegalInputs = fakeWinlddLegalDefinitions.map((definition) => ({
    id: definition.releaseInputId,
    role: "third-party-license-supplement",
    root: "runtime",
    kind: "file",
    sourcePath: definition.sourcePath,
    targetPath: definition.payloadLocation,
    sha256: sha256(definition.bytes),
  }));
  const fakeReviewedWinlddPlan = await writePlan(
    fakeReviewedWinlddManifestBytes,
    [...legalFixture.inputs, ...fakeWinlddLegalInputs],
    [{
      id: "runtime-browser-winldd-fixture",
      role: "runtime-browser",
      root: "runtime",
      kind: "tree",
      sourcePath: "playwright-browsers/winldd-1007",
      targetPath: "runtime/playwright-browsers/winldd-1007",
      treeDigest: treeDigest([{
        relativePath: "PrintDeps.exe",
        bytes: fakeWinlddRuntimeBytes,
      }]),
    }],
  );
  const fakeReviewedWinldd = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", fakeReviewedWinlddPlan.manifestPath,
    "--manifest-sha256", fakeReviewedWinlddPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-fake-reviewed-winldd"),
  ], fixtureRoot);
  assert.notEqual(fakeReviewedWinldd.status, 0);
  assert.match(fakeReviewedWinldd.stdout, /^CODE=RELEASE_LEGAL_MATERIAL_INVALID$/m);
  assert.match(
    fakeReviewedWinldd.stdout,
    /^ERROR=The reviewed legal-material provenance is invalid\.$/m,
  );
  assert.equal(fakeReviewedWinldd.stderr, "");

  await assertInvalidLegalProvenance("node-kind", (candidate) => {
    candidate.legalMaterialPolicy.requiredExternalInputs[1]
      .sourceIdentity.kind = "reviewed-container-member-transformation-v2";
  });
  await assertInvalidLegalProvenance("node-version", (candidate) => {
    candidate.components[0].version = "24.14.2";
  });
  await assertInvalidLegalProvenance("node-container", (candidate) => {
    candidate.legalMaterialPolicy.requiredExternalInputs[1]
      .sourceIdentity.container.sha256 = "d".repeat(64);
  });
  await assertInvalidLegalProvenance("node-member", (candidate) => {
    candidate.legalMaterialPolicy.requiredExternalInputs[1]
      .sourceIdentity.member.selector = "Control[Dialog_=Other,Control=LicenseText].Text";
  });
  await assertInvalidLegalProvenance("node-transform", (candidate) => {
    candidate.legalMaterialPolicy.requiredExternalInputs[1]
      .sourceIdentity.transformation.id = "dotnet-system-windows-forms-richtextbox-rtf-to-utf8-lf.v2";
  });

  const missingLegalBytes = await writeDependencyManifest(sha256(nodeBytes));
  const missingLegalPlan = await writePlan(
    missingLegalBytes,
    legalFixture.inputs.filter(({ id }) => id !== "node-license"),
  );
  const missingLegal = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", missingLegalPlan.manifestPath,
    "--manifest-sha256", missingLegalPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-missing-legal"),
  ], fixtureRoot);
  assert.notEqual(missingLegal.status, 0);
  assert.match(missingLegal.stdout, /^CODE=RELEASE_LEGAL_MATERIAL_MISSING$/m);
  assert.equal(missingLegal.stderr, "");

  const driftedLegalManifest = dependencyManifest(sha256(nodeBytes));
  driftedLegalManifest.legalMaterialPolicy.requiredExternalInputs[0].sha256 = "e".repeat(64);
  const driftedLegalBytes = Buffer.from(
    `${JSON.stringify(driftedLegalManifest, null, 2)}\n`,
  );
  await writeFile(
    path.join(runtimeRoot, "metadata", "dependencies.json"),
    driftedLegalBytes,
  );
  const driftedLegalPlan = await writePlan(driftedLegalBytes);
  const driftedLegal = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", driftedLegalPlan.manifestPath,
    "--manifest-sha256", driftedLegalPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-drifted-legal"),
  ], fixtureRoot);
  assert.notEqual(driftedLegal.status, 0);
  assert.match(driftedLegal.stdout, /^CODE=RELEASE_LEGAL_MATERIAL_DRIFT$/m);
  assert.equal(driftedLegal.stderr, "");

  const goodDependencyBytes = await writeDependencyManifest(sha256(nodeBytes));
  const goodPlan = await writePlan(goodDependencyBytes, legalFixture.inputs, [{
    id: "release-vendor-exceptions",
    role: "dependency-manifest",
    root: "runtime",
    kind: "file",
    sourcePath: "metadata/vendor-exceptions.json",
    targetPath: "release/vendor-exceptions.json",
    sha256: sha256(vendorExceptionBytes),
  }]);
  const good = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", goodPlan.manifestPath,
    "--manifest-sha256", goodPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-good"),
  ], fixtureRoot);
  assert.equal(good.status, 0, good.stderr || good.stdout);
  assert.match(good.stdout, /^INTRANET_RELEASE_BUILD=PASS$/m);
});

test("SBOM 必须绑定产品、实际打包 runtime identity 与 external-only OpenCode", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-sbom-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  await mkdir(path.join(runtimeRoot, "node"), { recursive: true });
  await mkdir(path.join(runtimeRoot, "metadata"), { recursive: true });
  const nodeBytes = Buffer.from("fixture-node-runtime\n", "utf8");
  await writeFile(path.join(runtimeRoot, "node", "node.exe"), nodeBytes);
  const product = { id: "intranet-script-core", version: "0.1.0-sbom.1" };
  const legalFixture = await createReviewedLegalFixture(runtimeRoot, { product });
  const dependencyManifest = {
    schemaVersion: "intranet-release-dependency-manifest.v1",
    product: {
      ...product,
      packaged: true,
      closureIdentitySource: "release/payload-manifest.json",
    },
    components: [
      {
        id: "node-runtime",
        releaseInputId: "runtime-node-fixture",
        name: "Node.js",
        kind: "runtime",
        version: "24.14.1",
        packaged: true,
        fileCount: 1,
        sizeBytes: nodeBytes.length,
        integrity: {
          algorithm: "SHA-256",
          scope: "file-bytes",
          value: sha256(nodeBytes),
        },
      },
      {
        id: "opencode-external-prerequisite",
        releaseInputId: null,
        name: "OpenCode",
        kind: "external-prerequisite",
        capabilitySource: "config/intranet-opencode-supported-combinations.json",
        packaged: false,
        fileCount: null,
        sizeBytes: null,
        integrity: null,
      },
    ],
    packagedRuntimeTotals: { fileCount: 1, sizeBytes: nodeBytes.length },
    legalMaterialPolicy: {
      failClosed: true,
      requiredExternalInputs: structuredClone(legalFixture.requiredExternalInputs),
    },
  };
  const dependencyBytes = Buffer.from(`${JSON.stringify(dependencyManifest, null, 2)}\n`);
  await writeFile(path.join(runtimeRoot, "metadata", "dependencies.json"), dependencyBytes);

  const writeSbom = async (
    runtimeDigest,
    {
      created = "2026-01-01T00:00:00Z",
      documentNamespace = `urn:aiautotest:sbom:${product.id}:${product.version}`,
      includeCreated = true,
    } = {},
  ) => {
    const sbom = {
      spdxVersion: "SPDX-2.3",
      dataLicense: "CC0-1.0",
      SPDXID: "SPDXRef-DOCUMENT",
      name: `${product.id}-${product.version}`,
      documentNamespace,
      creationInfo: {
        ...(includeCreated ? { created } : {}),
        creators: ["Tool: deterministic fixture"],
      },
      packages: [
        {
          name: product.id,
          SPDXID: "SPDXRef-Package-Product",
          versionInfo: product.version,
          licenseDeclared: "Apache-2.0",
          licenseConcluded: "Apache-2.0",
          comment: "Product closure is bound by the release payload manifest.",
        },
        {
          name: "Node.js",
          SPDXID: "SPDXRef-Package-Node",
          versionInfo: "24.14.1",
          checksums: [{ algorithm: "SHA256", checksumValue: runtimeDigest }],
          comment: "releaseInputId=runtime-node-fixture; packaged runtime.",
        },
        {
          name: "OpenCode",
          SPDXID: "SPDXRef-Package-OpenCode-External",
          comment: "releaseInputId=null; external prerequisite; packaged=false.",
        },
      ],
      relationships: [
        {
          spdxElementId: "SPDXRef-DOCUMENT",
          relationshipType: "DESCRIBES",
          relatedSpdxElement: "SPDXRef-Package-Product",
        },
        {
          spdxElementId: "SPDXRef-Package-Product",
          relationshipType: "DEPENDS_ON",
          relatedSpdxElement: "SPDXRef-Package-Node",
        },
        {
          spdxElementId: "SPDXRef-Package-Product",
          relationshipType: "OTHER",
          relatedSpdxElement: "SPDXRef-Package-OpenCode-External",
        },
      ],
    };
    const bytes = Buffer.from(`${JSON.stringify(sbom, null, 2)}\n`);
    await writeFile(path.join(runtimeRoot, "metadata", "sbom.json"), bytes);
    return bytes;
  };
  const writePlan = async (sbomBytes) => writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product,
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [
      {
        id: "product-entry",
        role: "product-entry",
        root: "source",
        kind: "file",
        sourcePath: "app/server.mjs",
        targetPath: "app/server.mjs",
        sha256: sha256(appBytes),
      },
      {
        id: "runtime-node-fixture",
        role: "runtime-node",
        root: "runtime",
        kind: "file",
        sourcePath: "node/node.exe",
        targetPath: "runtime/node/node.exe",
        sha256: sha256(nodeBytes),
      },
      {
        id: "dependency-manifest-fixture",
        role: "dependency-manifest",
        root: "runtime",
        kind: "file",
        sourcePath: "metadata/dependencies.json",
        targetPath: "release/dependency-manifest.json",
        sha256: sha256(dependencyBytes),
      },
      {
        id: "sbom-fixture",
        role: "sbom",
        root: "runtime",
        kind: "file",
        sourcePath: "metadata/sbom.json",
        targetPath: "release/sbom.spdx.json",
        sha256: sha256(sbomBytes),
      },
      ...legalFixture.inputs,
    ],
  });

  const missingCreatedBytes = await writeSbom(sha256(nodeBytes), { includeCreated: false });
  const missingCreatedPlan = await writePlan(missingCreatedBytes);
  const missingCreated = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", missingCreatedPlan.manifestPath,
    "--manifest-sha256", missingCreatedPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-missing-created"),
  ], fixtureRoot);
  assert.notEqual(missingCreated.status, 0);
  assert.match(missingCreated.stdout, /^CODE=RELEASE_SBOM_INVALID$/m);
  assert.equal(missingCreated.stderr, "");

  const nonUtcCreatedBytes = await writeSbom(sha256(nodeBytes), {
    created: "2026-07-31T22:02:21+08:00",
  });
  const nonUtcCreatedPlan = await writePlan(nonUtcCreatedBytes);
  const nonUtcCreated = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", nonUtcCreatedPlan.manifestPath,
    "--manifest-sha256", nonUtcCreatedPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-non-utc-created"),
  ], fixtureRoot);
  assert.notEqual(nonUtcCreated.status, 0);
  assert.match(nonUtcCreated.stdout, /^CODE=RELEASE_SBOM_INVALID$/m);
  assert.equal(nonUtcCreated.stderr, "");

  const fractionalCreatedBytes = await writeSbom(sha256(nodeBytes), {
    created: "2026-07-31T14:02:21.123Z",
  });
  const fractionalCreatedPlan = await writePlan(fractionalCreatedBytes);
  const fractionalCreated = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", fractionalCreatedPlan.manifestPath,
    "--manifest-sha256", fractionalCreatedPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-fractional-created"),
  ], fixtureRoot);
  assert.notEqual(fractionalCreated.status, 0);
  assert.match(fractionalCreated.stdout, /^CODE=RELEASE_SBOM_INVALID$/m);
  assert.equal(fractionalCreated.stderr, "");

  const impossibleCreatedBytes = await writeSbom(sha256(nodeBytes), {
    created: "2026-02-30T14:02:21Z",
  });
  const impossibleCreatedPlan = await writePlan(impossibleCreatedBytes);
  const impossibleCreated = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", impossibleCreatedPlan.manifestPath,
    "--manifest-sha256", impossibleCreatedPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-impossible-created"),
  ], fixtureRoot);
  assert.notEqual(impossibleCreated.status, 0);
  assert.match(impossibleCreated.stdout, /^CODE=RELEASE_SBOM_INVALID$/m);
  assert.equal(impossibleCreated.stderr, "");

  const staleNamespaceBytes = await writeSbom(sha256(nodeBytes), {
    documentNamespace: "urn:aiautotest:sbom:intranet-script-core:0.1.0-rc.2",
  });
  const staleNamespacePlan = await writePlan(staleNamespaceBytes);
  const staleNamespace = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", staleNamespacePlan.manifestPath,
    "--manifest-sha256", staleNamespacePlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-stale-namespace"),
  ], fixtureRoot);
  assert.notEqual(staleNamespace.status, 0);
  assert.match(staleNamespace.stdout, /^CODE=RELEASE_SBOM_INVALID$/m);
  assert.equal(staleNamespace.stderr, "");

  const driftedSbomBytes = await writeSbom("e".repeat(64));
  const driftedPlan = await writePlan(driftedSbomBytes);
  const drifted = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", driftedPlan.manifestPath,
    "--manifest-sha256", driftedPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-drifted"),
  ], fixtureRoot);
  assert.notEqual(drifted.status, 0);
  assert.match(drifted.stdout, /^CODE=RELEASE_SBOM_DRIFT$/m);
  assert.equal(drifted.stderr, "");

  const boundSbomBytes = await writeSbom(sha256(nodeBytes));
  const boundPlan = await writePlan(boundSbomBytes);
  const bound = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", boundPlan.manifestPath,
    "--manifest-sha256", boundPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-bound"),
  ], fixtureRoot);
  assert.equal(bound.status, 0, bound.stderr || bound.stdout);
});

test("打包 npm runtime 时必须有与 dependency closure 精确一致的 private package manifest", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-package-manifest-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  const packageTreeRoot = path.join(runtimeRoot, "node_modules", "playwright");
  await mkdir(packageTreeRoot, { recursive: true });
  await mkdir(path.join(runtimeRoot, "node"), { recursive: true });
  await mkdir(path.join(runtimeRoot, "metadata"), { recursive: true });
  const runtimePackageBytes = Buffer.from('{"name":"playwright","version":"1.61.0"}\n');
  const nodeBytes = Buffer.from("fixture-node-runtime\n", "utf8");
  await writeFile(path.join(packageTreeRoot, "package.json"), runtimePackageBytes);
  await writeFile(path.join(runtimeRoot, "node", "node.exe"), nodeBytes);
  const product = { id: "intranet-script-core", version: "0.1.0-package.1" };
  const legalFixture = await createReviewedLegalFixture(runtimeRoot, { product });
  const dependencyManifest = {
    schemaVersion: "intranet-release-dependency-manifest.v1",
    product: {
      ...product,
      packaged: true,
      closureIdentitySource: "release/payload-manifest.json",
    },
    components: [
      {
        id: "node-runtime",
        releaseInputId: "runtime-node-fixture",
        name: "Node.js",
        kind: "runtime",
        version: "24.14.1",
        packaged: true,
        fileCount: 1,
        sizeBytes: nodeBytes.length,
        integrity: {
          algorithm: "SHA-256",
          scope: "file-bytes",
          value: sha256(nodeBytes),
        },
      },
      {
        id: "npm-playwright",
        releaseInputId: "runtime-playwright-fixture",
        name: "playwright",
        kind: "npm-package-tree",
        version: "1.61.0",
        packaged: true,
        fileCount: 1,
        sizeBytes: runtimePackageBytes.length,
        integrity: {
          algorithm: "SHA-256",
          scope: "canonical-unpacked-tree-v1",
          value: treeDigest([{ relativePath: "package.json", bytes: runtimePackageBytes }]),
        },
      },
      {
        id: "opencode-external-prerequisite",
        releaseInputId: null,
        name: "OpenCode",
        kind: "external-prerequisite",
        capabilitySource: "config/intranet-opencode-supported-combinations.json",
        packaged: false,
        fileCount: null,
        sizeBytes: null,
        integrity: null,
      },
    ],
    packagedRuntimeTotals: {
      fileCount: 2,
      sizeBytes: nodeBytes.length + runtimePackageBytes.length,
    },
    legalMaterialPolicy: {
      failClosed: true,
      requiredExternalInputs: structuredClone(legalFixture.requiredExternalInputs),
    },
  };
  const dependencyBytes = Buffer.from(`${JSON.stringify(dependencyManifest, null, 2)}\n`);
  await writeFile(path.join(runtimeRoot, "metadata", "dependencies.json"), dependencyBytes);
  const productPackage = {
    name: product.id,
    version: product.version,
    private: true,
    license: "Apache-2.0",
    type: "module",
    dependencies: { playwright: "1.61.0" },
  };
  const productPackageBytes = Buffer.from(`${JSON.stringify(productPackage, null, 2)}\n`);
  await writeFile(path.join(runtimeRoot, "metadata", "package.json"), productPackageBytes);
  const baseInputs = [
    {
      id: "product-entry",
      role: "product-entry",
      root: "source",
      kind: "file",
      sourcePath: "app/server.mjs",
      targetPath: "app/server.mjs",
      sha256: sha256(appBytes),
    },
    {
      id: "runtime-node-fixture",
      role: "runtime-node",
      root: "runtime",
      kind: "file",
      sourcePath: "node/node.exe",
      targetPath: "runtime/node/node.exe",
      sha256: sha256(nodeBytes),
    },
    {
      id: "runtime-playwright-fixture",
      role: "runtime-npm-package",
      root: "runtime",
      kind: "tree",
      sourcePath: "node_modules/playwright",
      targetPath: "node_modules/playwright",
      treeDigest: treeDigest([{ relativePath: "package.json", bytes: runtimePackageBytes }]),
    },
    {
      id: "dependency-manifest-fixture",
      role: "dependency-manifest",
      root: "runtime",
      kind: "file",
      sourcePath: "metadata/dependencies.json",
      targetPath: "release/dependency-manifest.json",
      sha256: sha256(dependencyBytes),
    },
    ...legalFixture.inputs,
  ];
  const writePlan = async (inputs) => writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product,
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs,
  });
  const missingPlan = await writePlan(baseInputs);
  const missing = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", missingPlan.manifestPath,
    "--manifest-sha256", missingPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-missing"),
  ], fixtureRoot);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stdout, /^CODE=RELEASE_PACKAGE_MANIFEST_INVALID$/m);
  assert.equal(missing.stderr, "");

  const boundPlan = await writePlan([...baseInputs, {
    id: "runtime-package-manifest-fixture",
    role: "runtime-package-manifest",
    root: "runtime",
    kind: "file",
    sourcePath: "metadata/package.json",
    targetPath: "package.json",
    sha256: sha256(productPackageBytes),
  }]);
  const bound = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", boundPlan.manifestPath,
    "--manifest-sha256", boundPlan.manifestSha256,
    "--output-root", path.join(fixtureRoot, "out-bound"),
  ], fixtureRoot);
  assert.equal(bound.status, 0, bound.stderr || bound.stdout);
});

test("build 对全量 payload 执行角色感知 purity closure 且错误不回显内容或路径", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-release-purity-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const {
    sourceRoot,
    releaseInputRoot,
    sourceCommit,
    productionDependencyDigest,
    allowlistBytes,
    appBytes,
  } = await createCleanSourceFixture(fixtureRoot);
  const runtimeRoot = path.join(fixtureRoot, "runtime");
  await mkdir(path.join(runtimeRoot, "opencode"), { recursive: true });
  const sentinel = "SECRET-SENTINEL-PURITY-MUST-NOT-ECHO";
  const forbiddenBytes = Buffer.from(`${sentinel}\n`);
  await writeFile(path.join(runtimeRoot, "opencode", "opencode.exe"), forbiddenBytes);
  const { manifestPath, manifestSha256 } = await writeReleasePlan(releaseInputRoot, {
    schemaVersion: "intranet-release-plan.v1",
    product: { id: "intranet-script-core", version: "0.1.0-purity.1" },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: productionDependencyDigest,
      closureAllowlistPath: "source-allowlist.json",
      closureAllowlistSha256: sha256(allowlistBytes),
    },
    inputs: [
      {
        id: "product-entry",
        role: "product-entry",
        root: "source",
        kind: "file",
        sourcePath: "app/server.mjs",
        targetPath: "app/server.mjs",
        sha256: sha256(appBytes),
      },
      {
        id: "runtime-opencode-forbidden",
        role: "runtime-node",
        root: "runtime",
        kind: "file",
        sourcePath: "opencode/opencode.exe",
        targetPath: "runtime/opencode/opencode.exe",
        sha256: sha256(forbiddenBytes),
      },
    ],
  });

  const result = runCli([
    "build",
    "--source-root", sourceRoot,
    "--runtime-root", runtimeRoot,
    "--manifest", manifestPath,
    "--manifest-sha256", manifestSha256,
    "--output-root", path.join(fixtureRoot, "out"),
  ], fixtureRoot);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^CODE=RELEASE_PURITY_REJECTED$/m);
  assert.doesNotMatch(result.stdout, new RegExp(`${sentinel}|opencode(?:\\\\|/)opencode\\.exe`, "iu"));
  assert.equal(result.stderr, "");
});
