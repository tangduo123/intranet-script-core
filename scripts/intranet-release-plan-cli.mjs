#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runSourceClosureCheck } from "./intranet-source-closure-check.mjs";

const PLAN_SCHEMA = "intranet-release-plan.v1";
const POLICY_SCHEMA = "intranet-release-policy.v1";
const POLICY_PATH = "config/intranet-release-policy.json";
const PRODUCT_ID = "intranet-script-core";
const SHA256_PATTERN = /^[a-f0-9]{64}$/u;
const GIT_OBJECT_PATTERN = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u;
const SAFE_ID_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{0,126}[a-z0-9])?$/u;
const WINDOWS_FORBIDDEN_PATH_CHARACTER_PATTERN = /[\p{Cc}<>:"|?*]/u;
const WINDOWS_DEVICE_SEGMENT_PATTERN = /^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])(?:\..*)?$/iu;
const MAX_PATH_SEGMENT_LENGTH = 255;
const MAX_LOGICAL_PATH_BYTES = 4096;
const TEST_BARRIER_SCHEMA = "intranet-release-plan-test-barrier.v1";
const PRODUCT_ASSET_CONTRACTS = Object.freeze([
  Object.freeze({
    id: "asset-supported-combinations",
    sourcePath: "config/intranet-opencode-supported-combinations.json",
  }),
  Object.freeze({
    id: "asset-playwright-mcp-launcher",
    sourcePath: "config/intranet-opencode/bin/playwright-mcp-launcher.mjs",
    digestField: "mcpLauncherDigest",
  }),
  Object.freeze({
    id: "asset-windows-job-runner-source",
    sourcePath: "config/intranet-opencode/bin/intranet-windows-job-runner.cs",
  }),
  Object.freeze({
    id: "asset-windows-job-runner-carrier",
    sourcePath: "config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex",
  }),
  Object.freeze({
    id: "asset-windows-job-runner-manifest",
    sourcePath: "config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json",
    digestField: "windowsJobRunnerManifestDigest",
  }),
  Object.freeze({
    id: "asset-test-data-loader",
    sourcePath: "src/data/testData.ts",
    digestField: "dataLoaderDigest",
  }),
]);

export async function createReleasePlan({
  sourceRoot,
  runtimeRoot,
  sourceAllowlist,
  productVersion,
  outputManifest,
  faultPoint,
  publicationBarrier,
}) {
  if (publicationBarrier !== undefined && typeof publicationBarrier !== "function") {
    throw planError("RELEASE_PLAN_ARGUMENT_INVALID");
  }
  const source = await inspectRoot(sourceRoot, "RELEASE_PLAN_SOURCE_ROOT_INVALID");
  const runtime = await inspectRoot(runtimeRoot, "RELEASE_PLAN_RUNTIME_ROOT_INVALID");
  const outputPath = requireAbsolutePath(outputManifest, "RELEASE_PLAN_OUTPUT_INVALID");
  const outputParent = await inspectRoot(
    path.dirname(outputPath),
    "RELEASE_PLAN_OUTPUT_INVALID",
  );
  const outputParentIdentity = await inspectDirectoryIdentity(
    outputParent,
    "RELEASE_PLAN_OUTPUT_INVALID",
  );
  const allowlistPath = await inspectRegularFile(
    requireAbsolutePath(sourceAllowlist, "RELEASE_PLAN_ALLOWLIST_INVALID"),
    "RELEASE_PLAN_ALLOWLIST_INVALID",
  );
  if (!SAFE_ID_PATTERN.test(String(productVersion || ""))) {
    throw planError("RELEASE_PLAN_PRODUCT_VERSION_INVALID");
  }
  const expectedTagName = `${PRODUCT_ID}-${productVersion}`;
  assertDisjointPaths({ source, runtime, allowlistPath, outputPath });
  const closureAllowlistPath = relativeManifestInputPath(outputParent, allowlistPath);
  await assertOutputMissing(outputPath);

  const initialRepository = inspectRepository(source, expectedTagName);
  const allowlistBytes = await readStableFile(
    allowlistPath,
    "RELEASE_PLAN_ALLOWLIST_INVALID",
  );
  const sourceClosure = await inspectSourceClosure({
    sourceRoot: source,
    allowlistPath,
    expectedCommit: initialRepository.commit,
  });

  const policyAbsolutePath = path.join(source, ...POLICY_PATH.split("/"));
  verifyTrackedSourceFile(source, POLICY_PATH);
  const policyBytes = await readStableFile(
    policyAbsolutePath,
    "RELEASE_PLAN_POLICY_INVALID",
  );
  verifyTrackedSourceFile(source, POLICY_PATH);
  const policy = validateReleasePolicy(parseJsonObject(
    policyBytes,
    "RELEASE_PLAN_POLICY_INVALID",
  ));
  if (policy.productId !== PRODUCT_ID) {
    throw planError("RELEASE_PLAN_POLICY_INVALID");
  }
  await verifyExactRuntimeClosure(
    runtime,
    policy.requiredInputs.filter((input) => input.root === "runtime"),
  );

  const firstSnapshot = await computePolicyInputs({ policy, source, runtime });
  await assertStableBinding({
    sourceRoot: source,
    expectedRepository: initialRepository,
    allowlistPath,
    allowlistBytes,
    policyAbsolutePath,
    policyBytes,
  });
  await verifyExactRuntimeClosure(
    runtime,
    policy.requiredInputs.filter((input) => input.root === "runtime"),
  );
  await assertPublicationParentBinding({
    outputParent,
    outputParentIdentity,
    bindingFilePath: allowlistPath,
    bindingFileBytes: allowlistBytes,
  });
  if (publicationBarrier) {
    await publicationBarrier("after-output-parent-bind");
  }
  const finalSnapshot = await computePolicyInputs({ policy, source, runtime });
  const inputs = finalSnapshot.inputs;
  if (canonicalJson(inputs) !== canonicalJson(firstSnapshot.inputs)) {
    throw planError("RELEASE_PLAN_INPUT_DRIFT");
  }
  await verifyProductAssetContract({ policy, sourceRoot: source });
  await assertStableBinding({
    sourceRoot: source,
    expectedRepository: initialRepository,
    allowlistPath,
    allowlistBytes,
    policyAbsolutePath,
    policyBytes,
  });
  await verifyDependencyManifestBinding({
    policy,
    sourceRoot: source,
    productVersion,
    runtimeObservations: finalSnapshot.runtimeObservations,
  });
  const plan = Object.freeze({
    schemaVersion: PLAN_SCHEMA,
    product: Object.freeze({ id: PRODUCT_ID, version: productVersion }),
    sourceIdentity: Object.freeze({
      commit: initialRepository.commit,
      closureDigest: sourceClosure.productionDependencyDigest,
      closureAllowlistPath,
      closureAllowlistSha256: sha256(allowlistBytes),
      releasePolicySha256: sha256(policyBytes),
      tag: initialRepository.tag,
    }),
    inputs: Object.freeze(inputs),
  });
  const manifestBytes = Buffer.from(`${canonicalJson(plan)}\n`, "utf8");
  const validateInputBinding = async () => {
    await assertStableBinding({
      sourceRoot: source,
      expectedRepository: initialRepository,
      allowlistPath,
      allowlistBytes,
      policyAbsolutePath,
      policyBytes,
    });
    await verifyExactRuntimeClosure(
      runtime,
      policy.requiredInputs.filter((input) => input.root === "runtime"),
    );
    const publicationSnapshot = await computePolicyInputs({ policy, source, runtime });
    if (canonicalJson(publicationSnapshot.inputs) !== canonicalJson(inputs)) {
      throw planError("RELEASE_PLAN_INPUT_DRIFT");
    }
    await verifyProductAssetContract({ policy, sourceRoot: source });
    await assertStableBinding({
      sourceRoot: source,
      expectedRepository: initialRepository,
      allowlistPath,
      allowlistBytes,
      policyAbsolutePath,
      policyBytes,
    });
    await verifyDependencyManifestBinding({
      policy,
      sourceRoot: source,
      productVersion,
      runtimeObservations: publicationSnapshot.runtimeObservations,
    });
  };
  await publishManifestAtomically({
    outputParent,
    outputParentIdentity,
    outputPath,
    manifestBytes,
    bindingFilePath: allowlistPath,
    bindingFileBytes: allowlistBytes,
    faultPoint,
    validateInputBinding,
    publicationBarrier,
  });
  return Object.freeze({
    manifestSha256: sha256(manifestBytes),
    sourceCommit: initialRepository.commit,
    sourceTag: initialRepository.tag.name,
    sourceTagObjectId: initialRepository.tag.objectId,
    inputCount: inputs.length,
  });
}

async function computePolicyInputs({ policy, source, runtime }) {
  const inputs = [];
  const runtimeObservations = new Map();
  for (const descriptor of policy.requiredInputs) {
    const root = descriptor.root === "source" ? source : runtime;
    if (descriptor.kind === "file") {
      if (descriptor.root === "source") {
        verifyTrackedSourceFile(source, descriptor.sourcePath);
      }
      const absolutePath = resolveInside(root, descriptor.sourcePath);
      const bytes = await readStableFile(
        absolutePath,
        "RELEASE_PLAN_INPUT_UNSAFE",
      );
      if (descriptor.root === "source") {
        verifyTrackedSourceFile(source, descriptor.sourcePath);
      }
      inputs.push(Object.freeze({
        ...descriptor,
        sha256: sha256(bytes),
      }));
      if (descriptor.root === "runtime") {
        runtimeObservations.set(descriptor.id, Object.freeze({
          kind: "file",
          fileCount: 1,
          sizeBytes: bytes.length,
          integrity: sha256(bytes),
        }));
      }
      continue;
    }
    const treeRoot = resolveInside(root, descriptor.sourcePath);
    const files = await collectTreeFiles(treeRoot);
    if (files.length < 1) {
      throw planError("RELEASE_PLAN_TREE_EMPTY");
    }
    if (descriptor.root === "source") {
      for (const file of files) {
        verifyTrackedSourceFile(
          source,
          `${descriptor.sourcePath}/${file.relativePath}`,
        );
      }
    }
    const observedTreeDigest = sha256(canonicalJson(files.map((file) => ({
      path: file.relativePath,
      sha256: file.sha256,
      size: file.size,
    }))));
    inputs.push(Object.freeze({
      ...descriptor,
      treeDigest: observedTreeDigest,
    }));
    if (descriptor.root === "runtime") {
      runtimeObservations.set(descriptor.id, Object.freeze({
        kind: "tree",
        fileCount: files.length,
        sizeBytes: files.reduce((total, file) => total + file.size, 0),
        integrity: observedTreeDigest,
      }));
    }
  }
  return Object.freeze({
    inputs: Object.freeze(inputs),
    runtimeObservations,
  });
}

async function verifyExactRuntimeClosure(runtimeRoot, runtimeInputs) {
  if (runtimeInputs.length < 1) {
    throw planError("RELEASE_PLAN_POLICY_INVALID");
  }
  const filePaths = new Set(
    runtimeInputs.filter((input) => input.kind === "file").map((input) => input.sourcePath),
  );
  const treePaths = runtimeInputs
    .filter((input) => input.kind === "tree")
    .map((input) => input.sourcePath);
  const declaredPaths = runtimeInputs.map((input) => input.sourcePath);
  const seenKeys = new Set();

  const visit = async (relativeDirectory = "") => {
    const directory = relativeDirectory
      ? path.join(runtimeRoot, ...relativeDirectory.split("/"))
      : runtimeRoot;
    await inspectDirectory(directory, "RELEASE_PLAN_INPUT_UNSAFE");
    const entries = await fs.readdir(directory, { withFileTypes: true });
    entries.sort((left, right) => comparePathBytes(left.name, right.name));
    for (const entry of entries) {
      const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
      normalizeRelativePath(relativePath, "RELEASE_PLAN_INPUT_UNSAFE");
      const key = windowsPathKey(relativePath);
      if (seenKeys.has(key)) throw planError("RELEASE_PLAN_INPUT_UNSAFE");
      seenKeys.add(key);
      const absolutePath = path.join(directory, entry.name);
      const stats = await fs.lstat(absolutePath).catch((error) => {
        throw planError("RELEASE_PLAN_INPUT_MISSING", error);
      });
      if (stats.isSymbolicLink() || entry.isSymbolicLink()
        || !pathsEqual(await fs.realpath(absolutePath), absolutePath)) {
        throw planError("RELEASE_PLAN_INPUT_UNSAFE");
      }
      if (stats.isDirectory() && entry.isDirectory()) {
        const isDeclaredDirectory = treePaths.some((treePath) => (
          relativePath === treePath || relativePath.startsWith(`${treePath}/`)
        ));
        const isDeclaredAncestor = declaredPaths.some((declaredPath) => (
          declaredPath.startsWith(`${relativePath}/`)
        ));
        if (!isDeclaredDirectory && !isDeclaredAncestor) {
          throw planError("RELEASE_PLAN_RUNTIME_EXTRA");
        }
        await visit(relativePath);
        continue;
      }
      if (!stats.isFile() || !entry.isFile() || stats.nlink !== 1) {
        throw planError("RELEASE_PLAN_INPUT_UNSAFE");
      }
      const belongsToTree = treePaths.some((treePath) => relativePath.startsWith(`${treePath}/`));
      if (!filePaths.has(relativePath) && !belongsToTree) {
        throw planError("RELEASE_PLAN_RUNTIME_EXTRA");
      }
    }
  };
  await visit();
}

async function verifyProductAssetContract({ policy, sourceRoot }) {
  const descriptors = new Map(policy.requiredInputs.map((input) => [input.id, input]));
  const declaredContracts = PRODUCT_ASSET_CONTRACTS.filter(({ id }) => descriptors.has(id));
  if (declaredContracts.length !== PRODUCT_ASSET_CONTRACTS.length) {
    throw planError("RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID");
  }

  const bytesById = new Map();
  for (const contract of PRODUCT_ASSET_CONTRACTS) {
    const descriptor = descriptors.get(contract.id);
    if (
      descriptor.role !== "product-asset"
      || descriptor.root !== "source"
      || descriptor.kind !== "file"
      || descriptor.sourcePath !== contract.sourcePath
      || descriptor.targetPath !== contract.sourcePath
    ) {
      throw planError("RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID");
    }
    verifyTrackedSourceFile(sourceRoot, contract.sourcePath);
    const bytes = await readStableFile(
      resolveInside(sourceRoot, contract.sourcePath),
      "RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID",
    );
    verifyTrackedSourceFile(sourceRoot, contract.sourcePath);
    bytesById.set(contract.id, bytes);
  }

  const manifest = parseJsonObject(
    bytesById.get("asset-supported-combinations"),
    "RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID",
  );
  if (
    manifest.schemaVersion !== "intranet-opencode-supported-combinations.v1"
    || !Array.isArray(manifest.combinations)
    || manifest.combinations.length !== 1
    || !isPlainObject(manifest.combinations[0])
  ) {
    throw planError("RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID");
  }
  const [combination] = manifest.combinations;
  for (const contract of PRODUCT_ASSET_CONTRACTS.filter(({ digestField }) => digestField)) {
    const bytes = bytesById.get(contract.id);
    const expectedDigest = combination[contract.digestField];
    if (
      bytes.includes(0x0d)
      || !SHA256_PATTERN.test(String(expectedDigest || ""))
      || sha256(bytes) !== expectedDigest
    ) {
      throw planError("RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID");
    }
  }
  verifyWindowsJobRunnerContract(bytesById, combination);
}

function verifyWindowsJobRunnerContract(bytesById, combination) {
  const launcherBytes = bytesById.get("asset-playwright-mcp-launcher");
  const sourceBytes = bytesById.get("asset-windows-job-runner-source");
  const carrierBytes = bytesById.get("asset-windows-job-runner-carrier");
  const manifestBytes = bytesById.get("asset-windows-job-runner-manifest");
  let launcherSource;
  let source;
  try {
    launcherSource = new TextDecoder("utf-8", { fatal: true }).decode(launcherBytes);
    source = new TextDecoder("utf-8", { fatal: true }).decode(sourceBytes);
  } catch (error) {
    throw planError("RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID", error);
  }
  if (!launcherSource || !source || sourceBytes.includes(0x0d)) {
    throw planError("RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID");
  }
  const manifest = parseJsonObject(
    manifestBytes,
    "RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID",
  );
  const launcherManifestPins = [...launcherSource.matchAll(
    /const WINDOWS_JOB_MANIFEST_SHA256 = "([a-f0-9]{64})";/gu,
  )];
  const executableBytes = decodeWindowsJobRunnerCarrier(carrierBytes);
  if (combination.windowsJobRunnerContractVersion !== manifest.protocolVersion
    || launcherManifestPins.length !== 1
    || launcherManifestPins[0][1] !== sha256(manifestBytes)
    || !manifestBytes.equals(Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8"))
    || !hasExactKeys(manifest, [
      "carrier",
      "compiler",
      "executable",
      "minimumWindows",
      "normalizer",
      "protocolVersion",
      "schemaVersion",
      "source",
    ])
    || manifest.schemaVersion !== "intranet-windows-job-runner-manifest.v2"
    || manifest.protocolVersion !== "intranet-windows-job-runner.v1"
    || !hasExactKeys(manifest.minimumWindows, ["build", "jobListAttribute"])
    || manifest.minimumWindows.build !== 14393
    || manifest.minimumWindows.jobListAttribute !== "PROC_THREAD_ATTRIBUTE_JOB_LIST"
    || !hasExactKeys(manifest.source, ["bytes", "path", "sha256"])
    || manifest.source.path !== "intranet-windows-job-runner.cs"
    || manifest.source.bytes !== sourceBytes.length
    || manifest.source.sha256 !== sha256(sourceBytes)
    || !hasExactKeys(manifest.carrier, ["bytes", "encoding", "path", "sha256"])
    || manifest.carrier.path !== "intranet-windows-job-runner.exe.hex"
    || manifest.carrier.bytes !== carrierBytes.length
    || manifest.carrier.sha256 !== sha256(carrierBytes)
    || manifest.carrier.encoding !== "lowercase-hex-lf-utf8.v1"
    || !hasExactKeys(manifest.executable, [
      "architecture",
      "bytes",
      "path",
      "peMachine",
      "runtime",
      "sha256",
    ])
    || manifest.executable.path !== "intranet-windows-job-runner.exe"
    || manifest.executable.bytes !== executableBytes.length
    || manifest.executable.sha256 !== sha256(executableBytes)
    || manifest.executable.peMachine !== "0x8664"
    || manifest.executable.architecture !== "x64"
    || manifest.executable.runtime !== "netfx4"
    || !isWindowsJobRunnerCompilerManifest(manifest.compiler)
    || !hasExactKeys(manifest.normalizer, ["bytes", "path", "policy", "sha256"])
    || manifest.normalizer.path !== "scripts/intranet-windows-job-runner-build.mjs"
    || !Number.isSafeInteger(manifest.normalizer.bytes)
    || manifest.normalizer.bytes < 1
    || !SHA256_PATTERN.test(String(manifest.normalizer.sha256 || ""))
    || manifest.normalizer.policy !== "pe-coff-timestamp-zero-and-module-mvid-zero.v1"
    || !isPe32PlusAmd64Executable(executableBytes)) {
    throw planError("RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID");
  }
}

function decodeWindowsJobRunnerCarrier(carrierBytes) {
  let encoded;
  try {
    encoded = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(carrierBytes);
  } catch (error) {
    throw planError("RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID", error);
  }
  if (!Buffer.from(encoded, "utf8").equals(carrierBytes)
    || !/^(?:[a-f0-9]{2})+\n$/u.test(encoded)) {
    throw planError("RELEASE_PLAN_PRODUCT_ASSET_CONTRACT_INVALID");
  }
  return Buffer.from(encoded.slice(0, -1), "hex");
}

function isWindowsJobRunnerCompilerManifest(value) {
  if (!hasExactKeys(value, ["arguments", "fileVersion", "path", "sha256"])
    || value.path !== "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    || typeof value.fileVersion !== "string"
    || value.fileVersion.length < 1
    || value.fileVersion.length > 256
    || /[\p{Cc}]/u.test(value.fileVersion)
    || !SHA256_PATTERN.test(String(value.sha256 || ""))
    || !Array.isArray(value.arguments)
    || value.arguments.length < 1
    || value.arguments.length > 32
    || value.arguments.some((argument) => (
      typeof argument !== "string"
      || argument.length < 1
      || Buffer.byteLength(argument, "utf8") > 1024
      || /[\p{Cc}]/u.test(argument)
      || /^(?:[a-zA-Z]:[\\/]|\\\\)/u.test(argument)
    ))) {
    return false;
  }
  const normalizedArguments = value.arguments.map((argument) => argument.toLowerCase());
  return normalizedArguments.includes("/target:exe")
    && normalizedArguments.includes("/platform:x64")
    && value.arguments.filter((argument) => argument.includes("<source>")).length === 1
    && value.arguments.filter((argument) => argument.includes("<build-root>")).length >= 1;
}

function isPe32PlusAmd64Executable(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 256
    || bytes[0] !== 0x4d || bytes[1] !== 0x5a) {
    return false;
  }
  const peOffset = bytes.readUInt32LE(0x3c);
  const optionalHeaderSize = peOffset <= bytes.length - 24
    ? bytes.readUInt16LE(peOffset + 20)
    : 0;
  const characteristics = peOffset <= bytes.length - 24
    ? bytes.readUInt16LE(peOffset + 22)
    : 0;
  if (peOffset < 0x40 || peOffset > bytes.length - 26
    || bytes[peOffset] !== 0x50
    || bytes[peOffset + 1] !== 0x45
    || bytes[peOffset + 2] !== 0
    || bytes[peOffset + 3] !== 0
    || bytes.readUInt16LE(peOffset + 4) !== 0x8664
    || bytes.readUInt16LE(peOffset + 6) < 1
    || bytes.readUInt32LE(peOffset + 8) !== 0
    || optionalHeaderSize < 0xf0
    || peOffset + 24 + optionalHeaderSize > bytes.length
    || (characteristics & 0x0002) === 0
    || (characteristics & 0x2000) !== 0
    || bytes.readUInt16LE(peOffset + 24) !== 0x20b) {
    return false;
  }
  return true;
}

async function verifyDependencyManifestBinding({
  policy,
  sourceRoot,
  productVersion,
  runtimeObservations,
}) {
  const descriptors = policy.requiredInputs.filter((input) => input.id === "dependency-manifest");
  if (descriptors.length === 0) return;
  if (descriptors.length !== 1
    || descriptors[0].role !== "dependency-manifest"
    || descriptors[0].root !== "source"
    || descriptors[0].kind !== "file") {
    throw planError("RELEASE_PLAN_DEPENDENCY_MANIFEST_INVALID");
  }
  const descriptor = descriptors[0];
  verifyTrackedSourceFile(sourceRoot, descriptor.sourcePath);
  const manifestBytes = await readStableFile(
    resolveInside(sourceRoot, descriptor.sourcePath),
    "RELEASE_PLAN_DEPENDENCY_MANIFEST_INVALID",
  );
  verifyTrackedSourceFile(sourceRoot, descriptor.sourcePath);
  const manifest = parseJsonObject(
    manifestBytes,
    "RELEASE_PLAN_DEPENDENCY_MANIFEST_INVALID",
  );
  if (manifest.schemaVersion !== "intranet-release-dependency-manifest.v1"
    || !isPlainObject(manifest.product)
    || manifest.product.id !== PRODUCT_ID
    || manifest.product.version !== productVersion
    || manifest.product.packaged !== true
    || manifest.product.closureIdentitySource !== "release/payload-manifest.json"
    || !Array.isArray(manifest.components)
    || !isPlainObject(manifest.packagedRuntimeTotals)
    || !Number.isSafeInteger(manifest.packagedRuntimeTotals.fileCount)
    || manifest.packagedRuntimeTotals.fileCount < 1
    || !Number.isSafeInteger(manifest.packagedRuntimeTotals.sizeBytes)
    || manifest.packagedRuntimeTotals.sizeBytes < 1) {
    throw planError("RELEASE_PLAN_DEPENDENCY_MANIFEST_INVALID");
  }
  const observedComponentIds = new Set();
  let externalOpenCodeCount = 0;
  for (const component of manifest.components) {
    if (!isPlainObject(component) || typeof component.packaged !== "boolean") {
      throw planError("RELEASE_PLAN_DEPENDENCY_MANIFEST_INVALID");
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
        throw planError("RELEASE_PLAN_DEPENDENCY_MANIFEST_INVALID");
      }
      externalOpenCodeCount += 1;
      continue;
    }
    const observation = runtimeObservations.get(component.releaseInputId);
    if (!observation
      || observedComponentIds.has(component.releaseInputId)
      || !isPlainObject(component.integrity)
      || component.integrity.algorithm !== "SHA-256"
      || component.integrity.scope !== (
        observation.kind === "file" ? "file-bytes" : "canonical-unpacked-tree-v1"
      )) {
      throw planError("RELEASE_PLAN_DEPENDENCY_MANIFEST_INVALID");
    }
    observedComponentIds.add(component.releaseInputId);
    if (component.fileCount !== observation.fileCount
      || component.sizeBytes !== observation.sizeBytes
      || component.integrity.value !== observation.integrity) {
      throw planError("RELEASE_PLAN_RUNTIME_DRIFT");
    }
  }
  if (externalOpenCodeCount !== 1
    || observedComponentIds.size !== runtimeObservations.size
    || [...runtimeObservations.keys()].some((id) => !observedComponentIds.has(id))) {
    throw planError("RELEASE_PLAN_DEPENDENCY_MANIFEST_INVALID");
  }
  const totalFileCount = [...runtimeObservations.values()]
    .reduce((total, observation) => total + observation.fileCount, 0);
  const totalSizeBytes = [...runtimeObservations.values()]
    .reduce((total, observation) => total + observation.sizeBytes, 0);
  if (manifest.packagedRuntimeTotals.fileCount !== totalFileCount
    || manifest.packagedRuntimeTotals.sizeBytes !== totalSizeBytes) {
    throw planError("RELEASE_PLAN_RUNTIME_DRIFT");
  }
}

function validateReleasePolicy(value) {
  if (!hasExactKeys(value, [
    "allowAdditionalInputs",
    "productId",
    "requiredInputs",
    "schemaVersion",
  ])
    || value.schemaVersion !== POLICY_SCHEMA
    || !SAFE_ID_PATTERN.test(String(value.productId || ""))
    || value.allowAdditionalInputs !== false
    || !Array.isArray(value.requiredInputs)
    || value.requiredInputs.length < 1) {
    throw planError("RELEASE_PLAN_POLICY_INVALID");
  }
  const seenIds = new Set();
  const seenTargets = new Set();
  const requiredInputs = value.requiredInputs.map((entry) => {
    if (!hasExactKeys(entry, ["id", "kind", "role", "root", "sourcePath", "targetPath"])
      || !SAFE_ID_PATTERN.test(String(entry.id || ""))
      || !SAFE_ID_PATTERN.test(String(entry.role || ""))
      || !new Set(["source", "runtime"]).has(entry.root)
      || !new Set(["file", "tree"]).has(entry.kind)
      || seenIds.has(entry.id)) {
      throw planError("RELEASE_PLAN_POLICY_INVALID");
    }
    const descriptor = Object.freeze({
      id: entry.id,
      role: entry.role,
      root: entry.root,
      kind: entry.kind,
      sourcePath: normalizeRelativePath(entry.sourcePath),
      targetPath: normalizeRelativePath(entry.targetPath),
    });
    const targetKey = windowsPathKey(descriptor.targetPath);
    if (seenTargets.has(targetKey)) {
      throw planError("RELEASE_PLAN_POLICY_INVALID");
    }
    seenIds.add(descriptor.id);
    seenTargets.add(targetKey);
    return descriptor;
  });
  for (let leftIndex = 0; leftIndex < requiredInputs.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < requiredInputs.length; rightIndex += 1) {
      const left = requiredInputs[leftIndex];
      const right = requiredInputs[rightIndex];
      if (logicalPathsOverlap(left.targetPath, right.targetPath)
        || (left.root === right.root
          && logicalPathsOverlap(left.sourcePath, right.sourcePath))) {
        throw planError("RELEASE_PLAN_POLICY_INVALID");
      }
    }
  }
  return Object.freeze({
    schemaVersion: POLICY_SCHEMA,
    productId: value.productId,
    allowAdditionalInputs: false,
    requiredInputs: Object.freeze(requiredInputs),
  });
}

async function inspectSourceClosure({ sourceRoot, allowlistPath, expectedCommit }) {
  let result;
  try {
    result = await runSourceClosureCheck({ repoRoot: sourceRoot, allowlistPath });
  } catch (error) {
    throw planError("RELEASE_PLAN_SOURCE_CLOSURE_FAILED", error);
  }
  if (result?.status !== "PASS" || typeof result.output !== "string") {
    throw planError("RELEASE_PLAN_SOURCE_CLOSURE_FAILED");
  }
  const metadata = parseClosureMetadata(result.output);
  if (metadata.INTRA_SOURCE_CLOSURE !== "PASS"
    || metadata.BASE_COMMIT !== expectedCommit
    || metadata.HEAD_COMMIT !== expectedCommit
    || metadata.CHANGED_COUNT !== "0"
    || metadata.VIOLATION_COUNT !== "0"
    || !SHA256_PATTERN.test(String(metadata.PRODUCTION_DEPENDENCY_DIGEST || ""))) {
    throw planError("RELEASE_PLAN_SOURCE_CLOSURE_FAILED");
  }
  return Object.freeze({
    productionDependencyDigest: metadata.PRODUCTION_DEPENDENCY_DIGEST,
  });
}

function parseClosureMetadata(output) {
  const metadata = Object.create(null);
  for (const line of output.trim().split(/\r?\n/u)) {
    const separator = line.indexOf("=");
    if (separator < 1) throw planError("RELEASE_PLAN_SOURCE_CLOSURE_FAILED");
    const key = line.slice(0, separator);
    if (Object.hasOwn(metadata, key)) {
      throw planError("RELEASE_PLAN_SOURCE_CLOSURE_FAILED");
    }
    metadata[key] = line.slice(separator + 1);
  }
  return metadata;
}

function inspectRepository(sourceRoot, expectedTagName) {
  const topLevel = runGit(sourceRoot, ["rev-parse", "--show-toplevel"]);
  if (!pathsEqual(topLevel, sourceRoot)) {
    throw planError("RELEASE_PLAN_SOURCE_ROOT_INVALID");
  }
  const commit = runGit(sourceRoot, ["rev-parse", "HEAD"]);
  if (!GIT_OBJECT_PATTERN.test(commit)) {
    throw planError("RELEASE_PLAN_SOURCE_ROOT_INVALID");
  }
  const status = runGitBuffer(sourceRoot, [
    "status",
    "--porcelain=v1",
    "-z",
    "--untracked-files=all",
  ]);
  if (status.length !== 0) {
    throw planError("RELEASE_PLAN_SOURCE_DIRTY");
  }
  const tag = inspectReleaseTag(sourceRoot, expectedTagName, commit);
  return Object.freeze({ commit, tag });
}

function inspectReleaseTag(sourceRoot, expectedTagName, commit) {
  if (!SAFE_ID_PATTERN.test(String(expectedTagName || ""))) {
    throw planError("RELEASE_PLAN_SOURCE_TAG_INVALID");
  }
  const reference = `refs/tags/${expectedTagName}`;
  const referenceResult = spawnSync(
    "git",
    ["show-ref", "--verify", "--hash", reference],
    { cwd: sourceRoot, encoding: "utf8", windowsHide: true },
  );
  const objectId = referenceResult.status === 0
    ? referenceResult.stdout.trim()
    : "";
  if (!GIT_OBJECT_PATTERN.test(objectId)) {
    throw planError("RELEASE_PLAN_SOURCE_TAG_INVALID");
  }
  const typeResult = spawnSync(
    "git",
    ["cat-file", "-t", objectId],
    { cwd: sourceRoot, encoding: "utf8", windowsHide: true },
  );
  if (typeResult.status !== 0 || typeResult.stdout.trim() !== "tag") {
    throw planError("RELEASE_PLAN_SOURCE_TAG_INVALID");
  }
  const tagResult = spawnSync(
    "git",
    ["cat-file", "-p", objectId],
    { cwd: sourceRoot, encoding: "utf8", windowsHide: true },
  );
  const header = tagResult.status === 0
    ? tagResult.stdout.split(/\r?\n/u).slice(0, 3)
    : [];
  if (header.length !== 3
    || header[0] !== `object ${commit}`
    || header[1] !== "type commit"
    || header[2] !== `tag ${expectedTagName}`) {
    throw planError("RELEASE_PLAN_SOURCE_TAG_INVALID");
  }
  const targetResult = spawnSync(
    "git",
    ["rev-parse", `${reference}^{}`],
    { cwd: sourceRoot, encoding: "utf8", windowsHide: true },
  );
  const targetCommit = targetResult.status === 0
    ? targetResult.stdout.trim()
    : "";
  if (targetCommit !== commit) {
    throw planError("RELEASE_PLAN_SOURCE_TAG_INVALID");
  }
  return Object.freeze({
    name: expectedTagName,
    objectId,
    targetCommit,
  });
}

function verifyTrackedSourceFile(sourceRoot, relativePath) {
  const listed = spawnSync(
    "git",
    ["ls-files", "--stage", "-z", "--", relativePath],
    { cwd: sourceRoot, encoding: "buffer", windowsHide: true },
  );
  if (listed.status !== 0 || !Buffer.isBuffer(listed.stdout) || listed.stdout.length === 0) {
    throw planError("RELEASE_PLAN_SOURCE_INPUT_UNTRACKED");
  }
  const records = listed.stdout.toString("utf8").split("\0").filter(Boolean);
  if (records.length !== 1) {
    throw planError("RELEASE_PLAN_SOURCE_INPUT_UNTRACKED");
  }
  const tab = records[0].indexOf("\t");
  const metadata = tab < 0 ? [] : records[0].slice(0, tab).split(" ");
  const trackedPath = tab < 0 ? "" : records[0].slice(tab + 1).replaceAll("\\", "/");
  const [mode, objectId, stage] = metadata;
  if (!new Set(["100644", "100755"]).has(mode)
    || !GIT_OBJECT_PATTERN.test(String(objectId || ""))
    || stage !== "0"
    || trackedPath !== relativePath) {
    throw planError("RELEASE_PLAN_SOURCE_INPUT_UNTRACKED");
  }
  const observed = spawnSync(
    "git",
    ["hash-object", `--path=${relativePath}`, "--", relativePath],
    { cwd: sourceRoot, encoding: "utf8", windowsHide: true },
  );
  if (observed.status !== 0 || observed.stdout.trim() !== objectId) {
    throw planError("RELEASE_PLAN_SOURCE_INPUT_DRIFT");
  }
}

async function assertStableBinding({
  sourceRoot,
  expectedRepository,
  allowlistPath,
  allowlistBytes,
  policyAbsolutePath,
  policyBytes,
}) {
  const finalRepository = inspectRepository(sourceRoot, expectedRepository.tag.name);
  if (canonicalJson(finalRepository) !== canonicalJson(expectedRepository)) {
    throw planError("RELEASE_PLAN_SOURCE_DRIFT");
  }
  const finalAllowlist = await readStableFile(
    allowlistPath,
    "RELEASE_PLAN_ALLOWLIST_INVALID",
  );
  const finalPolicy = await readStableFile(
    policyAbsolutePath,
    "RELEASE_PLAN_POLICY_INVALID",
  );
  verifyTrackedSourceFile(sourceRoot, POLICY_PATH);
  if (!finalAllowlist.equals(allowlistBytes) || !finalPolicy.equals(policyBytes)) {
    throw planError("RELEASE_PLAN_INPUT_DRIFT");
  }
}

async function collectTreeFiles(treeRoot, relativeDirectory = "", result = []) {
  const directory = relativeDirectory
    ? path.join(treeRoot, ...relativeDirectory.split("/"))
    : treeRoot;
  await inspectDirectory(directory, "RELEASE_PLAN_INPUT_UNSAFE");
  const entries = await fs.readdir(directory, { withFileTypes: true });
  entries.sort((left, right) => comparePathBytes(left.name, right.name));
  for (const entry of entries) {
    const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
    normalizeRelativePath(relativePath, "RELEASE_PLAN_INPUT_UNSAFE");
    const absolutePath = path.join(directory, entry.name);
    const stats = await fs.lstat(absolutePath).catch((error) => {
      throw planError("RELEASE_PLAN_INPUT_MISSING", error);
    });
    if (stats.isSymbolicLink() || entry.isSymbolicLink()
      || !pathsEqual(await fs.realpath(absolutePath), absolutePath)) {
      throw planError("RELEASE_PLAN_INPUT_UNSAFE");
    }
    if (stats.isDirectory() && entry.isDirectory()) {
      await collectTreeFiles(treeRoot, relativePath, result);
      continue;
    }
    if (!stats.isFile() || !entry.isFile() || stats.nlink !== 1) {
      throw planError("RELEASE_PLAN_INPUT_UNSAFE");
    }
    const bytes = await readStableFile(absolutePath, "RELEASE_PLAN_INPUT_UNSAFE");
    result.push(Object.freeze({
      relativePath,
      sha256: sha256(bytes),
      size: bytes.length,
    }));
  }
  result.sort((left, right) => comparePathBytes(left.relativePath, right.relativePath));
  return result;
}

async function readStableFile(
  filePath,
  code,
  {
    expectedIdentity,
    expectedLinkCounts = new Set([1]),
  } = {},
) {
  let handle;
  try {
    const before = await fs.lstat(filePath);
    if (!before.isFile()
      || before.isSymbolicLink()
      || !expectedLinkCounts.has(before.nlink)
      || (expectedIdentity && !sameFileObject(expectedIdentity, before))
      || !pathsEqual(await fs.realpath(filePath), filePath)) {
      throw planError(code);
    }
    handle = await fs.open(filePath, "r");
    const opened = await handle.stat();
    if (!sameFileIdentity(before, opened)) throw planError("RELEASE_PLAN_INPUT_DRIFT");
    const bytes = await handle.readFile();
    const after = await handle.stat();
    const pathAfter = await fs.lstat(filePath);
    if (bytes.length !== opened.size
      || !sameFileIdentity(opened, after)
      || !sameFileIdentity(after, pathAfter)) {
      throw planError("RELEASE_PLAN_INPUT_DRIFT");
    }
    return bytes;
  } catch (error) {
    if (error?.code?.startsWith?.("RELEASE_PLAN_")) throw error;
    if (error?.code === "ENOENT") throw planError("RELEASE_PLAN_INPUT_MISSING", error);
    throw planError(code, error);
  } finally {
    await handle?.close().catch(() => {});
  }
}

function sameFileIdentity(left, right) {
  return left.dev === right.dev
    && left.ino === right.ino
    && left.size === right.size
    && left.mtimeMs === right.mtimeMs
    && left.ctimeMs === right.ctimeMs
    && left.nlink === right.nlink;
}

async function publishManifestAtomically({
  outputParent,
  outputParentIdentity,
  outputPath,
  manifestBytes,
  bindingFilePath,
  bindingFileBytes,
  faultPoint,
  validateInputBinding,
  publicationBarrier,
}) {
  const supportedFaultPoints = new Set([
    "after-temp-write",
    "after-temp-open-before-identity",
  ]);
  if (faultPoint !== undefined && !supportedFaultPoints.has(faultPoint)) {
    throw planError("RELEASE_PLAN_ARGUMENT_INVALID");
  }
  const temporaryPath = path.join(
    outputParent,
    `.intranet-release-plan-${process.pid}-${randomUUID()}.tmp`,
  );
  let handle;
  let temporaryCreated = false;
  let temporaryIdentity;
  let temporaryRemoved = false;
  let outputCreated = false;
  try {
    await assertPublicationParentBinding({
      outputParent,
      outputParentIdentity,
      bindingFilePath,
      bindingFileBytes,
    });
    handle = await fs.open(temporaryPath, "wx", 0o600);
    temporaryCreated = true;
    if (faultPoint === "after-temp-open-before-identity") {
      throw planError("RELEASE_PLAN_FAULT_INJECTED");
    }
    const opened = await handle.stat();
    const openedPath = await inspectOwnedManifestPath({
      filePath: temporaryPath,
      expectedLinkCounts: new Set([1]),
    });
    if (!sameFileObject(opened, openedPath)) {
      throw planError("RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED");
    }
    temporaryIdentity = opened;
    await assertPublicationParentBinding({
      outputParent,
      outputParentIdentity,
      bindingFilePath,
      bindingFileBytes,
    });
    await handle.writeFile(manifestBytes);
    await handle.sync();
    await handle.close();
    handle = undefined;
    await inspectOwnedManifestPath({
      filePath: temporaryPath,
      expectedIdentity: temporaryIdentity,
      expectedLinkCounts: new Set([1]),
    });
    if (faultPoint === "after-temp-write") {
      throw planError("RELEASE_PLAN_FAULT_INJECTED");
    }
    const stagedBytes = await readStableFile(
      temporaryPath,
      "RELEASE_PLAN_OUTPUT_INVALID",
    );
    if (!stagedBytes.equals(manifestBytes)) {
      throw planError("RELEASE_PLAN_OUTPUT_DRIFT");
    }
    await assertPublicationParentBinding({
      outputParent,
      outputParentIdentity,
      bindingFilePath,
      bindingFileBytes,
    });
    if (publicationBarrier) {
      await publicationBarrier("before-final-input-validation");
    }
    await validateInputBinding();
    await assertPublicationParentBinding({
      outputParent,
      outputParentIdentity,
      bindingFilePath,
      bindingFileBytes,
    });
    try {
      await fs.link(temporaryPath, outputPath);
      outputCreated = true;
    } catch (error) {
      if (error?.code === "EEXIST") throw planError("RELEASE_PLAN_OUTPUT_EXISTS", error);
      throw error;
    }
    const linkedTemporary = await inspectOwnedManifestPath({
      filePath: temporaryPath,
      expectedIdentity: temporaryIdentity,
      expectedLinkCounts: new Set([2]),
    });
    const linkedOutput = await inspectOwnedManifestPath({
      filePath: outputPath,
      expectedIdentity: temporaryIdentity,
      expectedLinkCounts: new Set([2]),
    });
    if (!sameFileObject(linkedTemporary, linkedOutput)) {
      throw planError("RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED");
    }
    await assertPublicationParentBinding({
      outputParent,
      outputParentIdentity,
      bindingFilePath,
      bindingFileBytes,
    });
    const linkedBytes = await readStableFile(
      outputPath,
      "RELEASE_PLAN_OUTPUT_INVALID",
      {
        expectedIdentity: temporaryIdentity,
        expectedLinkCounts: new Set([2]),
      },
    );
    if (!linkedBytes.equals(manifestBytes)) {
      throw planError("RELEASE_PLAN_OUTPUT_DRIFT");
    }
    await fs.unlink(temporaryPath);
    temporaryRemoved = true;
    await assertPathMissing(temporaryPath);
    await inspectOwnedManifestPath({
      filePath: outputPath,
      expectedIdentity: temporaryIdentity,
      expectedLinkCounts: new Set([1]),
    });
    const publishedBytes = await readStableFile(
      outputPath,
      "RELEASE_PLAN_OUTPUT_INVALID",
    );
    const publishedIdentity = await inspectOwnedManifestPath({
      filePath: outputPath,
      expectedIdentity: temporaryIdentity,
      expectedLinkCounts: new Set([1]),
    });
    if (!publishedBytes.equals(manifestBytes)
      || !sameFileObject(temporaryIdentity, publishedIdentity)) {
      throw planError("RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED");
    }
    await assertPublicationParentBinding({
      outputParent,
      outputParentIdentity,
      bindingFilePath,
      bindingFileBytes,
    });
  } catch (error) {
    await handle?.close().catch(() => {});
    if (temporaryCreated && !temporaryIdentity) {
      throw planError("RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED", error);
    }
    if (outputCreated) {
      await removeOwnedManifestFile({
        parent: outputParent,
        filePath: outputPath,
        expectedIdentity: temporaryIdentity,
        expectedLinkCounts: new Set([temporaryRemoved ? 1 : 2]),
      });
    }
    if (temporaryIdentity && !temporaryRemoved) {
      await removeOwnedTemporary(outputParent, temporaryPath, temporaryIdentity);
    }
    if (error?.code?.startsWith?.("RELEASE_PLAN_")) throw error;
    throw planError("RELEASE_PLAN_OUTPUT_INVALID", error);
  }
}

async function removeOwnedTemporary(parent, temporaryPath, expectedIdentity) {
  if (path.dirname(temporaryPath) !== parent
    || !path.basename(temporaryPath).startsWith(".intranet-release-plan-")
    || !path.basename(temporaryPath).endsWith(".tmp")) {
    throw planError("RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED");
  }
  await removeOwnedManifestFile({
    parent,
    filePath: temporaryPath,
    expectedIdentity,
    expectedLinkCounts: new Set([1]),
  });
}

async function removeOwnedManifestFile({
  parent,
  filePath,
  expectedIdentity,
  expectedLinkCounts,
}) {
  if (!expectedIdentity || path.dirname(filePath) !== parent) {
    throw planError("RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED");
  }
  const quarantinePath = path.join(
    parent,
    `.intranet-release-plan-quarantine-${process.pid}-${randomUUID()}.tmp`,
  );
  let quarantined = false;
  try {
    await inspectOwnedManifestPath({
      filePath,
      expectedIdentity,
      expectedLinkCounts,
    });
    await fs.rename(filePath, quarantinePath);
    quarantined = true;
    await inspectOwnedManifestPath({
      filePath: quarantinePath,
      expectedIdentity,
      expectedLinkCounts,
    });
    await fs.unlink(quarantinePath);
    await assertPathMissing(quarantinePath);
  } catch (error) {
    if (error?.code === "ENOENT") return;
    if (quarantined && error?.code !== "RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED") {
      throw planError("RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED", error);
    }
    if (error?.code?.startsWith?.("RELEASE_PLAN_")) throw error;
    throw planError("RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED", error);
  }
}

async function inspectOwnedManifestPath({
  filePath,
  expectedIdentity,
  expectedLinkCounts,
}) {
  try {
    const stats = await fs.lstat(filePath);
    if (!stats.isFile()
      || stats.isSymbolicLink()
      || !pathsEqual(await fs.realpath(filePath), filePath)
      || (expectedIdentity && !sameFileObject(expectedIdentity, stats))
      || (expectedLinkCounts && !expectedLinkCounts.has(stats.nlink))) {
      throw planError("RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED");
    }
    return stats;
  } catch (error) {
    if (error?.code?.startsWith?.("RELEASE_PLAN_")) throw error;
    throw error;
  }
}

async function assertPathMissing(filePath) {
  try {
    await fs.lstat(filePath);
    throw planError("RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED");
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
}

function sameFileObject(left, right) {
  return left.dev === right.dev && left.ino === right.ino;
}

async function assertPublicationParentBinding({
  outputParent,
  outputParentIdentity,
  bindingFilePath,
  bindingFileBytes,
}) {
  try {
    const observedParent = await inspectDirectoryIdentity(
      outputParent,
      "RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED",
    );
    if (!sameFileObject(outputParentIdentity, observedParent)) {
      throw planError("RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED");
    }
    const observedBinding = await readStableFile(
      bindingFilePath,
      "RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED",
    );
    if (!observedBinding.equals(bindingFileBytes)) {
      throw planError("RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED");
    }
  } catch (error) {
    if (error?.code === "RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED") throw error;
    throw planError("RELEASE_PLAN_OUTPUT_RECOVERY_REQUIRED", error);
  }
}

async function inspectRoot(value, code) {
  const root = requireAbsolutePath(value, code);
  return inspectDirectory(root, code);
}

async function inspectDirectory(directoryPath, code) {
  await inspectDirectoryIdentity(directoryPath, code);
  return directoryPath;
}

async function inspectDirectoryIdentity(directoryPath, code) {
  try {
    const stats = await fs.lstat(directoryPath);
    if (!stats.isDirectory() || stats.isSymbolicLink()
      || !pathsEqual(await fs.realpath(directoryPath), directoryPath)) {
      throw planError(code);
    }
    return stats;
  } catch (error) {
    if (error?.code?.startsWith?.("RELEASE_PLAN_")) throw error;
    throw planError(code, error);
  }
}

async function inspectRegularFile(filePath, code) {
  await readStableFile(filePath, code);
  return filePath;
}

function requireAbsolutePath(value, code) {
  if (typeof value !== "string" || !value || !path.isAbsolute(value)) {
    throw planError(code);
  }
  if (process.platform === "win32"
    && (/^\\\\\?\\/u.test(value) || /^\\\\\.\\/u.test(value))) {
    throw planError(code);
  }
  const resolved = path.resolve(value);
  if (resolved !== value) throw planError(code);
  const relativeToVolume = path.relative(path.parse(resolved).root, resolved);
  const segments = relativeToVolume.split(path.sep).filter(Boolean);
  if (segments.some((segment) => (
    segment.normalize("NFC") !== segment
    || Buffer.byteLength(segment, "utf8") > MAX_PATH_SEGMENT_LENGTH
    || WINDOWS_FORBIDDEN_PATH_CHARACTER_PATTERN.test(segment)
    || /[ .]$/u.test(segment)
    || WINDOWS_DEVICE_SEGMENT_PATTERN.test(segment)
    || segment.toLowerCase() === "globalroot"
    || segment.toLowerCase().startsWith("globalroot.")
  ))) {
    throw planError(code);
  }
  return resolved;
}

function resolveInside(root, relativePath) {
  const resolved = path.resolve(root, ...relativePath.split("/"));
  if (!isStrictlyInside(root, resolved)) {
    throw planError("RELEASE_PLAN_INPUT_UNSAFE");
  }
  return resolved;
}

function relativeManifestInputPath(outputParent, allowlistPath) {
  if (!isStrictlyInside(outputParent, allowlistPath)) {
    throw planError("RELEASE_PLAN_ALLOWLIST_LOCATION_INVALID");
  }
  return normalizeRelativePath(
    path.relative(outputParent, allowlistPath).replaceAll("\\", "/"),
    "RELEASE_PLAN_ALLOWLIST_LOCATION_INVALID",
  );
}

function assertDisjointPaths({ source, runtime, allowlistPath, outputPath }) {
  const pairs = [
    [source, runtime],
    [source, allowlistPath],
    [runtime, allowlistPath],
    [source, outputPath],
    [runtime, outputPath],
    [allowlistPath, outputPath],
  ];
  if (pairs.some(([left, right]) => pathsOverlap(left, right))) {
    throw planError("RELEASE_PLAN_PATH_OVERLAP");
  }
}

async function assertOutputMissing(outputPath) {
  try {
    await fs.lstat(outputPath);
    throw planError("RELEASE_PLAN_OUTPUT_EXISTS");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}

function normalizeRelativePath(value, code = "RELEASE_PLAN_POLICY_INVALID") {
  if (typeof value !== "string" || !value || value.includes("\\")
    || path.posix.isAbsolute(value)
    || path.posix.normalize(value) !== value
    || value.normalize("NFC") !== value
    || Buffer.byteLength(value, "utf8") > MAX_LOGICAL_PATH_BYTES
    || WINDOWS_FORBIDDEN_PATH_CHARACTER_PATTERN.test(value)) {
    throw planError(code);
  }
  const segments = value.split("/");
  if (segments.some((segment) => (
    !segment
    || segment === "."
    || segment === ".."
    || Buffer.byteLength(segment, "utf8") > MAX_PATH_SEGMENT_LENGTH
    || /[ .]$/u.test(segment)
    || WINDOWS_DEVICE_SEGMENT_PATTERN.test(segment)
    || segment.toLowerCase() === "globalroot"
    || segment.toLowerCase().startsWith("globalroot.")
  ))) {
    throw planError(code);
  }
  return value;
}

function parseJsonObject(bytes, code) {
  try {
    const parsed = JSON.parse(bytes.toString("utf8"));
    if (!isPlainObject(parsed)) throw planError(code);
    return parsed;
  } catch (error) {
    if (error?.code?.startsWith?.("RELEASE_PLAN_")) throw error;
    throw planError(code, error);
  }
}

function runGit(sourceRoot, args) {
  const result = spawnSync("git", args, {
    cwd: sourceRoot,
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) throw planError("RELEASE_PLAN_SOURCE_ROOT_INVALID");
  return result.stdout.trim();
}

function runGitBuffer(sourceRoot, args) {
  const result = spawnSync("git", args, {
    cwd: sourceRoot,
    encoding: "buffer",
    windowsHide: true,
  });
  if (result.status !== 0 || !Buffer.isBuffer(result.stdout)) {
    throw planError("RELEASE_PLAN_SOURCE_ROOT_INVALID");
  }
  return result.stdout;
}

function pathsOverlap(left, right) {
  return isSameOrInside(left, right) || isSameOrInside(right, left);
}

function isSameOrInside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === ""
    || (!path.isAbsolute(relative)
      && relative !== ".."
      && !relative.startsWith(`..${path.sep}`));
}

function isStrictlyInside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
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

function windowsPathKey(value) {
  return value.normalize("NFC").toLowerCase();
}

function logicalPathsOverlap(left, right) {
  const leftKey = windowsPathKey(left);
  const rightKey = windowsPathKey(right);
  return leftKey === rightKey
    || leftKey.startsWith(`${rightKey}/`)
    || rightKey.startsWith(`${leftKey}/`);
}

function comparePathBytes(left, right) {
  return Buffer.compare(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (isPlainObject(value)) {
    return `{${Object.keys(value)
      .sort((left, right) => left.localeCompare(right, "en"))
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function hasExactKeys(value, keys) {
  return isPlainObject(value)
    && canonicalJson(Object.keys(value).sort()) === canonicalJson([...keys].sort());
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
    && Object.getPrototypeOf(value) === Object.prototype;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function planError(code, cause) {
  const error = new Error("Release plan creation failed.", cause ? { cause } : undefined);
  error.code = code;
  return error;
}

function parseArguments(argv) {
  const [command, ...rest] = argv;
  if (command !== "create") throw planError("RELEASE_PLAN_COMMAND_INVALID");
  const required = new Set([
    "source-root",
    "runtime-root",
    "source-allowlist",
    "product-version",
    "output-manifest",
  ]);
  const values = Object.create(null);
  for (let index = 0; index < rest.length; index += 2) {
    const option = rest[index];
    const value = rest[index + 1];
    if (!option?.startsWith("--") || value === undefined || value.startsWith("--")) {
      throw planError("RELEASE_PLAN_ARGUMENT_INVALID");
    }
    const key = option.slice(2);
    if (!required.has(key) || Object.hasOwn(values, key)) {
      throw planError("RELEASE_PLAN_ARGUMENT_INVALID");
    }
    values[key] = value;
  }
  if ([...required].some((key) => !values[key])) {
    throw planError("RELEASE_PLAN_ARGUMENT_INVALID");
  }
  return Object.freeze({
    sourceRoot: values["source-root"],
    runtimeRoot: values["runtime-root"],
    sourceAllowlist: values["source-allowlist"],
    productVersion: values["product-version"],
    outputManifest: values["output-manifest"],
  });
}

function createTestPublicationBarrier(point) {
  if (point === undefined) return undefined;
  const supportedPoints = new Set([
    "after-output-parent-bind",
    "before-final-input-validation",
  ]);
  if (!supportedPoints.has(point) || typeof process.send !== "function") {
    throw planError("RELEASE_PLAN_ARGUMENT_INVALID");
  }
  let used = false;
  return async (observedPoint) => {
    if (observedPoint !== point || used) return;
    used = true;
    await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        process.off("message", onMessage);
        process.off("disconnect", onDisconnect);
        callback(value);
      };
      const fail = () => finish(
        reject,
        planError("RELEASE_PLAN_FAULT_INJECTED"),
      );
      const onDisconnect = () => fail();
      const onMessage = (message) => {
        if (
          message?.schemaVersion !== TEST_BARRIER_SCHEMA
          || message?.action !== "continue"
          || message?.point !== point
        ) return;
        finish(resolve);
        if (process.connected) process.disconnect();
      };
      const timeout = setTimeout(fail, 15_000);
      process.on("message", onMessage);
      process.once("disconnect", onDisconnect);
      try {
        process.send({ schemaVersion: TEST_BARRIER_SCHEMA, point }, (error) => {
          if (error) fail();
        });
      } catch {
        fail();
      }
    });
  };
}

async function main() {
  try {
    const result = await createReleasePlan({
      ...parseArguments(process.argv.slice(2)),
      faultPoint: process.env.INTRANET_RELEASE_PLAN_FAULT_POINT,
      publicationBarrier: createTestPublicationBarrier(
        process.env.INTRANET_RELEASE_PLAN_TEST_BARRIER_POINT,
      ),
    });
    process.stdout.write([
      "INTRANET_RELEASE_PLAN=PASS",
      `MANIFEST_SHA256=${result.manifestSha256}`,
      `SOURCE_COMMIT=${result.sourceCommit}`,
      `SOURCE_TAG=${result.sourceTag}`,
      `SOURCE_TAG_OBJECT=${result.sourceTagObjectId}`,
      `INPUT_COUNT=${result.inputCount}`,
      "",
    ].join("\n"));
  } catch (error) {
    process.stdout.write([
      "INTRANET_RELEASE_PLAN=FAIL",
      `CODE=${error?.code || "RELEASE_PLAN_CREATE_FAILED"}`,
      "ERROR=Release plan creation failed.",
      "",
    ].join("\n"));
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
