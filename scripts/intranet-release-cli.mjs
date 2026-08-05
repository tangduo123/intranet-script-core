import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runSourceClosureCheck } from "./intranet-source-closure-check.mjs";
import {
  createStoredZip,
  verifyStoredZipBuffer,
  verifyStoredZipFile,
} from "./lib/intranet-release-archive.mjs";
import { verifyIntranetReleasePurity } from "./intranet-release-purity.mjs";

const PLAN_SCHEMA = "intranet-release-plan.v1";
const POLICY_SCHEMA = "intranet-release-policy.v1";
const POLICY_PATH = "config/intranet-release-policy.json";
const PAYLOAD_SCHEMA = "intranet-release-payload-manifest.v1";
const RECEIPT_SCHEMA = "intranet-release-build-receipt.v1";
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const GIT_OBJECT_PATTERN = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const SAFE_ID_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{0,126}[a-z0-9])?$/;
const SPDX_UTC_SECOND_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u;
const WINDOWS_FORBIDDEN_PATH_CHARACTER_PATTERN = /[\p{Cc}<>:"|?*]/u;
const WINDOWS_DEVICE_SEGMENT_PATTERN = /^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|com(?:[1-9]|¹|²|³)|lpt(?:[1-9]|¹|²|³))(?:\..*)?$/iu;
const MAX_PATH_SEGMENT_LENGTH = 255;
const MAX_LOGICAL_PATH_BYTES = 4096;
const TEST_IPC_BARRIER_ENV = "INTRANET_RELEASE_TEST_IPC_BARRIER";
const RUNTIME_COMPONENT_ROLES = new Set([
  "runtime-browser",
  "runtime-node",
  "runtime-npm-package",
]);
const REQUIRED_LEGAL_MATERIALS = Object.freeze([
  Object.freeze({
    id: "node-runtime-license",
    payloadRole: "third-party-license-supplement",
    payloadLocation: "LICENSES/nodejs-24.14.1/LICENSE",
  }),
  Object.freeze({
    id: "product-license",
    payloadRole: "product-license",
    payloadLocation: "LICENSE",
  }),
  Object.freeze({
    id: "winldd-license",
    payloadRole: "third-party-license-supplement",
    payloadLocation: "LICENSES/winldd-1007/LICENSE",
  }),
  Object.freeze({
    id: "winldd-notice",
    payloadRole: "third-party-license-supplement",
    payloadLocation: "LICENSES/winldd-1007/NOTICE",
  }),
]);
const PRODUCT_LICENSE_DECISION_ID = "INTRA-4-PRODUCT-LICENSE-APACHE-2.0-20260801";
const APPROVED_PRODUCT_LICENSE_SHA256 =
  "c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4";
const NODE_LICENSE_REVIEW_DECISION_ID = "INTRA-4-NODEJS-24.14.1-LICENSE-REVIEW-20260801";
const NODE_LICENSE_CONTAINER = Object.freeze({
  artifact: "msi:Node.js@24.14.1:{1B257839-6CC3-4882-B2C2-E4C0E70B97EF}",
  productCode: "{1B257839-6CC3-4882-B2C2-E4C0E70B97EF}",
  sha256: "fd8ba3e8262738959cad50e6f6e71d689eab7dd09fc7231b51d78abe7852d4ec",
});
const NODE_LICENSE_MEMBER = Object.freeze({
  selector: "Control[Dialog_=LicenseAgreementDlg,Control=LicenseText].Text",
  format: "RTF",
  encoding: "UTF-8",
  sha256: "cf9daffc2f47ec83c5216ef505d2942a19149b10a69dcfa0919b512ef383d362",
});
const NODE_LICENSE_TRANSFORMATION = Object.freeze({
  id: "dotnet-system-windows-forms-richtextbox-rtf-to-utf8-lf.v1",
  outputSha256: "b77fe41e384a263ff9be655f8aa63f3705b90af3b3a226a8683a10c916a6af9d",
});
const WINLDD_LEGAL_REVIEW_DECISION_ID =
  "INTRA-4-PLAYWRIGHT-WINLDD-1007-LEGAL-REVIEW-20260801";
const WINLDD_RUNTIME_TREE_SHA256 =
  "c9d2b50cf739a15b22c46769b85b42d79b7cce4011b328cdd2804e44abc7b729";
const WINLDD_COMMON_SOURCE_EVIDENCE = Object.freeze({
  kind: "reviewed-official-source-artifact-evidence",
  subject: "Playwright winldd@revision.1007",
  reviewDecisionId: WINLDD_LEGAL_REVIEW_DECISION_ID,
  runtimeTreeSha256: WINLDD_RUNTIME_TREE_SHA256,
  mapping: {
    repository: "github:microsoft/playwright",
    releaseTag: "v1.61.0",
    releaseCommit: "1cc5a90cfa3eaa430b1a991963100f95126caa47",
    revisionIntroductionCommit: "6a99f3a39a63589b178725188e0275c55c99aedc",
    browserPatchesRollReference: "9ad8c4d334",
    buildNumber: {
      path: "browser_patches/winldd/BUILD_NUMBER",
      value: "1007",
      sha256: "7e3b7c72086e2735a656c73b95093d5803cd16d195079a6315b5ad89102c4388",
    },
    browserManifest: {
      path: "packages/playwright-core/browsers.json",
      sha256: "ee39bc924bc3d1bd895626c2910f1292d109bbfeeb5abd113acb45e1951cc942",
    },
    registry: {
      path: "packages/playwright-core/src/server/registry/index.ts",
      artifactTemplate: "builds/winldd/%s/winldd-win64.zip",
      sha256: "86f11fec707993e2093a1e213298f6198b4957b471fe22d7209cce3b9741b489",
    },
    buildScript: {
      path: "browser_patches/winldd/buildwin.bat",
      sha256: "b6db3fdc538edfe84861ed61d669348c619848f04c1e3e5daa6459835213c09e",
    },
    archiveScript: {
      path: "browser_patches/winldd/archive.sh",
      sha256: "49c513abae8630488504f03a73c78f79ce6335156a1af537f7018d5fc6bd5f5d",
    },
    expectedBuilds: {
      path: "browser_patches/winldd/EXPECTED_BUILDS",
      sha256: "9b3d64c822cc0e0975fb4f0a27489f811749be9fa8201e0f6ca5061be5b61b3e",
    },
    repositoryLicense: {
      path: "LICENSE",
      sha256: "45873d00a0dd243596deb4aa23b2493b3d1f0671921bf2538ea431d7380220eb",
    },
  },
  artifact: {
    requestedCoordinate:
      "playwright-cdn:dbazure/download/playwright/builds/winldd/1007/winldd-win64.zip",
    resolvedCoordinate:
      "microsoft-esrp:dbazure/download/playwright/builds/winldd/1007/winldd-win64.zip",
    contentType: "application/octet-stream",
    sizeBytes: 128684,
    sha256: "0069f0d11d4ad6df068a068c003d22fe7dbec192a47bba64b2e115e9c8ce41d8",
    observedEtag: "0x7F0690FC613A82463DCDA07E56E449AB6C3E2252AAA34CE538B3A04E0B50D4BC",
    observedLastModified: "Wed, 18 Dec 2024 23:34:42 GMT",
    member: {
      path: "PrintDeps.exe",
      sizeBytes: 258560,
      sha256: "020bac54c953c65a0940b314c8afadd2854de2d83125e7b1393054fafd21f330",
    },
  },
  limitations: {
    artifactContainsLegalFiles: false,
    publishedSourceArtifactChecksumBinding: false,
  },
});
const WINLDD_LEGAL_MATERIALS = Object.freeze({
  "winldd-license": {
    document: "LICENSE",
    licenseExpression: "MIT AND Apache-2.0",
    sources: [{
      path: "browser_patches/winldd/PrintDeps.cpp",
      selection: "leading-license-comments",
      sha256: "c1521493a6ef81c53dcd19dc5a9e845ec07d9c395acc49678a512c50f0586260",
    }],
    transformation: {
      id: "extract-leading-license-comments-to-utf8-lf.v1",
      outputSizeBytes: 1652,
      outputSha256: "c1ce3f3a3d8e448c92670ac23764695cfe9b5bbeab791c819b7f0a669ea5f213",
    },
  },
  "winldd-notice": {
    document: "NOTICE",
    licenseExpression: "MIT AND Apache-2.0",
    sources: [{
      path: "NOTICE",
      selection: "entire-file",
      sha256: "6d602191187b35b9b01d2cffa01c8469c2c8d9de8a96f1bf868e0f264f51c81d",
    }],
    transformation: {
      id: "identity-authoritative-bytes.v1",
      outputSizeBytes: 254,
      outputSha256: "6d602191187b35b9b01d2cffa01c8469c2c8d9de8a96f1bf868e0f264f51c81d",
    },
  },
});

export async function buildRelease({
  sourceRoot,
  runtimeRoot,
  manifestPath,
  manifestSha256,
  outputRoot,
  faultPoint,
}) {
  const requestedPaths = {
    source: requireAbsolutePath(sourceRoot, "SOURCE_ROOT"),
    runtime: requireAbsolutePath(runtimeRoot, "RUNTIME_ROOT"),
    manifest: requireAbsolutePath(manifestPath, "MANIFEST"),
    output: requireAbsolutePath(outputRoot, "OUTPUT_ROOT"),
  };
  const roots = {
    source: await inspectRoot(requestedPaths.source, "SOURCE"),
    runtime: await inspectRoot(requestedPaths.runtime, "RUNTIME"),
  };
  const resolvedOutputRoot = requestedPaths.output;
  const resolvedManifestPath = requestedPaths.manifest;
  assertDisjointReleasePaths({
    sourceRoot: roots.source,
    runtimeRoot: roots.runtime,
    manifestPath: resolvedManifestPath,
    outputRoot: resolvedOutputRoot,
  });
  const outputPublicationRoot = await assertNewOutputRoot(resolvedOutputRoot);
  if (!SHA256_PATTERN.test(String(manifestSha256 || ""))) {
    throw releaseError("RELEASE_MANIFEST_BINDING_INVALID", "The expected manifest digest is invalid.");
  }
  const manifestStats = await fs.lstat(resolvedManifestPath).catch((error) => {
    throw releaseError("RELEASE_MANIFEST_INVALID", "The release manifest is unavailable.", error);
  });
  if (!manifestStats.isFile() || manifestStats.isSymbolicLink() || manifestStats.nlink !== 1) {
    throw releaseError("RELEASE_MANIFEST_INVALID", "The release manifest must be a regular file.");
  }
  const canonicalManifestPath = await fs.realpath(resolvedManifestPath);
  if (!pathsEqual(canonicalManifestPath, resolvedManifestPath)) {
    throw releaseError("RELEASE_MANIFEST_INVALID", "The release manifest must not traverse a link.");
  }
  const releasePlanBytes = await fs.readFile(canonicalManifestPath);
  if (sha256(releasePlanBytes) !== manifestSha256) {
    throw releaseError("RELEASE_MANIFEST_DRIFT", "The release manifest digest drifted.");
  }
  let parsedPlan;
  try {
    parsedPlan = JSON.parse(releasePlanBytes.toString("utf8"));
  } catch (error) {
    throw releaseError("RELEASE_PLAN_INVALID", "Release plan JSON is invalid.", error);
  }
  const plan = validatePlan(parsedPlan);
  await verifySourceClosure(roots.source, plan.sourceIdentity, canonicalManifestPath);
  verifySourceTagBinding(roots.source, plan.sourceIdentity);
  await verifyReleasePolicy(roots.source, plan);
  const payloadEntries = [];
  const seenTargets = new Set();
  for (const input of plan.inputs) {
    const expanded = input.kind === "file"
      ? [await readFileInput(roots[input.root], input, input.root === "source")]
      : await readTreeInput(roots[input.root], input, input.root === "source");
    for (const entry of expanded) {
      const targetKey = windowsPathKey(entry.path);
      if (seenTargets.has(targetKey)) {
        throw releaseError("RELEASE_TARGET_DUPLICATE", `Duplicate target path: ${entry.path}`);
      }
      seenTargets.add(targetKey);
      payloadEntries.push(entry);
    }
  }
  payloadEntries.sort(compareEntryPaths);
  verifyReleaseMetadataBinding({ plan, payloadEntries });
  const purityReceipt = verifyIntranetReleasePurity(payloadEntries);
  const purityDigest = sha256(canonicalJson(purityReceipt));
  const payloadInputFiles = payloadEntries.map(({ path: entryPath, sha256: digest, size, sourceId, role }) => ({
    path: entryPath,
    sha256: digest,
    size,
    sourceId,
    role,
  }));
  const inputDigest = sha256(canonicalJson(payloadInputFiles));
  const payloadManifest = {
    schemaVersion: PAYLOAD_SCHEMA,
    product: plan.product,
    sourceIdentity: plan.sourceIdentity,
    manifestSha256,
    inputDigest,
    purityDigest,
    files: payloadInputFiles,
  };
  const manifestBytes = Buffer.from(`${canonicalJson(payloadManifest)}\n`, "utf8");
  payloadEntries.push(Object.freeze({
    path: "release/payload-manifest.json",
    bytes: manifestBytes,
    sha256: sha256(manifestBytes),
    size: manifestBytes.length,
    sourceId: "release-payload-manifest",
  }));
  payloadEntries.sort(compareEntryPaths);
  const releaseDigest = sha256(canonicalJson(payloadEntries.map(({ path: entryPath, sha256: digest, size }) => ({
    path: entryPath,
    sha256: digest,
    size,
  }))));
  const archiveBytes = createStoredZip(payloadEntries);
  const verifiedArchive = verifyStoredZipBuffer(archiveBytes);
  const expectedArchiveEntries = payloadEntries.map((entry) => ({
    path: entry.path,
    sha256: entry.sha256,
    size: entry.size,
  }));
  const observedArchiveEntries = verifiedArchive.entries.map((entry) => ({
    path: entry.path,
    sha256: sha256(entry.bytes),
    size: entry.size,
  }));
  if (canonicalJson(observedArchiveEntries) !== canonicalJson(expectedArchiveEntries)) {
    throw releaseError("RELEASE_ARCHIVE_VERIFICATION_FAILED", "The release archive did not verify.");
  }
  const archiveSha256 = sha256(archiveBytes);
  const basename = `${plan.product.id}-${plan.product.version}`;
  const archivePath = path.join(resolvedOutputRoot, `${basename}.zip`);
  const receipt = {
    schemaVersion: RECEIPT_SCHEMA,
    product: plan.product,
    sourceIdentity: plan.sourceIdentity,
    manifestSha256,
    releaseDigest,
    archiveSha256,
    archiveName: `${basename}.zip`,
    payloadFileCount: payloadEntries.length,
    inputDigest,
    purityDigest,
  };
  await publishReleaseOutputs({
    outputParent: outputPublicationRoot.path,
    outputParentIdentity: outputPublicationRoot.identity,
    outputRoot: resolvedOutputRoot,
    basename,
    archiveBytes,
    archiveSha256,
    receipt,
    faultPoint,
    validateSourceTagBinding: () => verifySourceTagBinding(roots.source, plan.sourceIdentity),
  });
  return Object.freeze({ ...receipt, archivePath });
}

function verifyReleaseMetadataBinding({ plan, payloadEntries }) {
  verifyDependencyManifestBinding({ plan, payloadEntries });
  const dependencyManifest = parseSingleRoleJson(
    payloadEntries,
    "dependency-manifest",
    "RELEASE_DEPENDENCY_MANIFEST_INVALID",
    "The release dependency manifest contract is invalid.",
    1024 * 1024,
    "release/dependency-manifest.json",
  );
  verifyRuntimePackageManifestBinding({ plan, payloadEntries, dependencyManifest });
  verifySbomBinding({ plan, payloadEntries, dependencyManifest });
}

function verifyDependencyManifestBinding({ plan, payloadEntries }) {
  const manifestEntries = payloadEntries.filter((entry) => (
    entry.role === "dependency-manifest"
    && entry.path === "release/dependency-manifest.json"
  ));
  if (manifestEntries.length === 0) return;
  if (manifestEntries.length !== 1 || manifestEntries[0].size > 1024 * 1024) {
    throw releaseError(
      "RELEASE_DEPENDENCY_MANIFEST_INVALID",
      "The release dependency manifest contract is invalid.",
    );
  }
  let manifest;
  try {
    manifest = JSON.parse(manifestEntries[0].bytes.toString("utf8"));
  } catch (error) {
    throw releaseError(
      "RELEASE_DEPENDENCY_MANIFEST_INVALID",
      "The release dependency manifest JSON is invalid.",
      error,
    );
  }
  if (!isPlainObject(manifest)
    || manifest.schemaVersion !== "intranet-release-dependency-manifest.v1"
    || !isPlainObject(manifest.product)
    || manifest.product.id !== plan.product.id
    || manifest.product.version !== plan.product.version
    || manifest.product.packaged !== true
    || manifest.product.closureIdentitySource !== "release/payload-manifest.json"
    || !Array.isArray(manifest.components)
    || !isPlainObject(manifest.packagedRuntimeTotals)
    || !isPlainObject(manifest.legalMaterialPolicy)
    || manifest.legalMaterialPolicy.failClosed !== true
    || !Array.isArray(manifest.legalMaterialPolicy.requiredExternalInputs)) {
    throw releaseError(
      "RELEASE_DEPENDENCY_MANIFEST_INVALID",
      "The release dependency manifest contract is invalid.",
    );
  }

  const runtimeInputs = new Map(
    plan.inputs
      .filter((input) => RUNTIME_COMPONENT_ROLES.has(input.role))
      .map((input) => [input.id, input]),
  );
  const observedRuntimeEntries = new Map([...runtimeInputs.keys()].map((id) => [id, []]));
  for (const entry of payloadEntries) {
    const inputId = entry.sourceId.split(":", 1)[0];
    observedRuntimeEntries.get(inputId)?.push(entry);
  }
  const representedInputs = new Set();
  const componentIds = new Set();
  let externalOpenCodeCount = 0;
  let packagedFileCount = 0;
  let packagedSizeBytes = 0;
  for (const component of manifest.components) {
    if (!isPlainObject(component)
      || !SAFE_ID_PATTERN.test(String(component.id || ""))
      || componentIds.has(component.id)
      || typeof component.packaged !== "boolean") {
      throw releaseError(
        "RELEASE_DEPENDENCY_MANIFEST_INVALID",
        "The release dependency manifest contains an invalid component.",
      );
    }
    componentIds.add(component.id);
    if (!component.packaged) {
      if (!hasExactKeys(component, [
        "fileCount",
        "id",
        "integrity",
        "kind",
        "name",
        "packaged",
        "releaseInputId",
        "sizeBytes",
        "capabilitySource",
      ])
        || component.id !== "opencode-external-prerequisite"
        || component.name !== "OpenCode"
        || component.releaseInputId !== null
        || component.kind !== "external-prerequisite"
        || component.capabilitySource !== "config/intranet-opencode-supported-combinations.json"
        || component.fileCount !== null
        || component.sizeBytes !== null
        || component.integrity !== null) {
        throw releaseError(
          "RELEASE_DEPENDENCY_MANIFEST_INVALID",
          "The external prerequisite declaration is invalid.",
        );
      }
      externalOpenCodeCount += 1;
      continue;
    }
    if (!SAFE_ID_PATTERN.test(String(component.releaseInputId || ""))
      || representedInputs.has(component.releaseInputId)
      || !runtimeInputs.has(component.releaseInputId)
      || !Number.isSafeInteger(component.fileCount)
      || component.fileCount < 1
      || !Number.isSafeInteger(component.sizeBytes)
      || component.sizeBytes < 1
      || !isPlainObject(component.integrity)
      || component.integrity.algorithm !== "SHA-256"
      || !SHA256_PATTERN.test(String(component.integrity.value || ""))) {
      throw releaseError(
        "RELEASE_DEPENDENCY_MANIFEST_INVALID",
        "A packaged dependency declaration is invalid.",
      );
    }
    const input = runtimeInputs.get(component.releaseInputId);
    const entries = observedRuntimeEntries.get(component.releaseInputId) || [];
    const expectedScope = input.kind === "file" ? "file-bytes" : "canonical-unpacked-tree-v1";
    const observedIntegrity = input.kind === "file"
      ? entries.length === 1 ? entries[0].sha256 : ""
      : sha256(canonicalJson(entries.map((entry) => ({
        path: relativePayloadPath(input.targetPath, entry.path),
        sha256: entry.sha256,
        size: entry.size,
      }))));
    const observedSize = entries.reduce((sum, entry) => sum + entry.size, 0);
    if (entries.length !== component.fileCount
      || observedSize !== component.sizeBytes
      || component.integrity.scope !== expectedScope
      || component.integrity.value !== observedIntegrity) {
      throw releaseError(
        "RELEASE_DEPENDENCY_MANIFEST_DRIFT",
        "A packaged dependency identity drifted.",
      );
    }
    representedInputs.add(component.releaseInputId);
    packagedFileCount += entries.length;
    packagedSizeBytes += observedSize;
  }
  if (externalOpenCodeCount !== 1
    || representedInputs.size !== runtimeInputs.size
    || [...runtimeInputs.keys()].some((id) => !representedInputs.has(id))
    || manifest.components.length !== runtimeInputs.size + 1
    || manifest.packagedRuntimeTotals.fileCount !== packagedFileCount
    || manifest.packagedRuntimeTotals.sizeBytes !== packagedSizeBytes) {
    throw releaseError(
      "RELEASE_DEPENDENCY_MANIFEST_DRIFT",
      "The packaged dependency closure drifted.",
    );
  }
  verifyLegalMaterialBinding({
    plan,
    payloadEntries,
    components: manifest.components,
    requiredExternalInputs: manifest.legalMaterialPolicy.requiredExternalInputs,
  });
}

function verifyLegalMaterialBinding({ plan, payloadEntries, components, requiredExternalInputs }) {
  const requiredLegalMaterials = deriveRequiredLegalMaterials(components, plan);
  if (requiredExternalInputs.length !== requiredLegalMaterials.length) {
    throw releaseError(
      "RELEASE_LEGAL_MATERIAL_INVALID",
      "The legal-material closure is invalid.",
    );
  }
  const expectedById = new Map(requiredLegalMaterials.map((entry) => [entry.id, entry]));
  const observedIds = new Set();
  const pendingIds = [];
  for (const declaration of requiredExternalInputs) {
    if (!isPlainObject(declaration)
      || !hasExactKeys(declaration, [
        "id",
        "payloadLocation",
        "payloadRole",
        "reviewStatus",
        "sha256",
        "sourceIdentity",
      ])
      || observedIds.has(declaration.id)) {
      throw releaseError(
        "RELEASE_LEGAL_MATERIAL_INVALID",
        "The legal-material declaration is invalid.",
      );
    }
    observedIds.add(declaration.id);
    const expected = expectedById.get(declaration.id);
    if (!expected
      || declaration.payloadRole !== expected.payloadRole
      || declaration.payloadLocation !== expected.payloadLocation) {
      throw releaseError(
        "RELEASE_LEGAL_MATERIAL_INVALID",
        "The legal-material declaration is invalid.",
      );
    }
    if (declaration.reviewStatus === "pending-authoritative-source") {
      if (declaration.sha256 !== null || declaration.sourceIdentity !== null) {
        throw releaseError(
          "RELEASE_LEGAL_MATERIAL_INVALID",
          "A pending legal-material declaration must not claim provenance or a digest.",
        );
      }
      pendingIds.push(declaration.id);
      continue;
    }
    if (declaration.reviewStatus !== "reviewed"
      || !SHA256_PATTERN.test(String(declaration.sha256 || ""))) {
      throw releaseError(
        "RELEASE_LEGAL_MATERIAL_INVALID",
        "The legal-material declaration is invalid.",
      );
    }
    const payloadEntry = payloadEntries.find((entry) => entry.path === expected.payloadLocation);
    if (!payloadEntry || payloadEntry.role !== expected.payloadRole) {
      throw releaseError(
        "RELEASE_LEGAL_MATERIAL_MISSING",
        "Required reviewed legal material is missing from the payload.",
      );
    }
    if (payloadEntry.sha256 !== declaration.sha256) {
      throw releaseError(
        "RELEASE_LEGAL_MATERIAL_DRIFT",
        "Reviewed legal material drifted from its declared digest.",
      );
    }
    if (!isReviewedLegalSourceIdentity({ declaration, plan, components })) {
      throw releaseError(
        "RELEASE_LEGAL_MATERIAL_INVALID",
        "The reviewed legal-material provenance is invalid.",
      );
    }
  }
  if ([...expectedById.keys()].some((id) => !observedIds.has(id))) {
    throw releaseError(
      "RELEASE_LEGAL_MATERIAL_INVALID",
      "The legal-material closure is invalid.",
    );
  }
  if (pendingIds.length > 0) {
    throw releaseError(
      "RELEASE_LEGAL_MATERIAL_PENDING",
      `Required legal material awaits authoritative provenance: ${pendingIds.sort().join(", ")}.`,
    );
  }
}

function isReviewedLegalSourceIdentity({ declaration, plan, components }) {
  if (declaration.id === "product-license") {
    return isProductLicenseDecision(declaration.sourceIdentity, plan, declaration.sha256);
  }
  if (declaration.id === "node-runtime-license") {
    return isReviewedNodeLicenseLineage(
      declaration.sourceIdentity,
      components,
      declaration.sha256,
    );
  }
  if (declaration.id === "winldd-license" || declaration.id === "winldd-notice") {
    return isReviewedWinlddLegalSourceIdentity({
      declarationId: declaration.id,
      sourceIdentity: declaration.sourceIdentity,
      components,
      payloadSha256: declaration.sha256,
    });
  }
  return false;
}

function deriveRequiredLegalMaterials(components, plan) {
  const requiredIds = new Set(["product-license"]);
  const releaseInputById = new Map(plan.inputs.map((input) => [input.id, input]));
  const hasNodeRuntime = components.some((component) => (
    isPlainObject(component)
    && component.packaged === true
    && (component.id === "node-runtime"
      || component.name === "Node.js"
      || releaseInputById.get(component.releaseInputId)?.role === "runtime-node")
  ));
  if (hasNodeRuntime) requiredIds.add("node-runtime-license");
  const hasWinlddRuntime = components.some((component) => (
    isPlainObject(component)
    && component.packaged === true
    && (component.id === "playwright-winldd"
      || component.name === "Playwright winldd"
      || component.releaseInputId === "runtime-browser-winldd"
      || releaseInputById.get(component.releaseInputId)?.targetPath
        === "runtime/playwright-browsers/winldd-1007")
  ));
  if (hasWinlddRuntime) {
    requiredIds.add("winldd-license");
    requiredIds.add("winldd-notice");
  }
  return REQUIRED_LEGAL_MATERIALS.filter(({ id }) => requiredIds.has(id));
}

function isProductLicenseDecision(value, plan, payloadSha256) {
  return isPlainObject(value)
    && hasExactKeys(value, [
      "canonicalTextSha256",
      "decisionId",
      "kind",
      "licenseExpression",
      "subject",
    ])
    && value.kind === "product-license-decision"
    && value.subject === `${plan.product.id}@${plan.product.version}`
    && value.decisionId === PRODUCT_LICENSE_DECISION_ID
    && value.licenseExpression === "Apache-2.0"
    && value.canonicalTextSha256 === APPROVED_PRODUCT_LICENSE_SHA256
    && payloadSha256 === APPROVED_PRODUCT_LICENSE_SHA256;
}

function isReviewedNodeLicenseLineage(value, components, payloadSha256) {
  const nodeComponents = components.filter((component) => (
    isPlainObject(component)
    && component.packaged === true
    && component.name === "Node.js"
  ));
  if (nodeComponents.length !== 1 || nodeComponents[0].version !== "24.14.1") return false;
  return isPlainObject(value)
    && hasExactKeys(value, [
      "container",
      "kind",
      "member",
      "reviewDecisionId",
      "subject",
      "transformation",
    ])
    && value.kind === "reviewed-container-member-transformation"
    && value.subject === `Node.js@${nodeComponents[0].version}`
    && value.reviewDecisionId === NODE_LICENSE_REVIEW_DECISION_ID
    && hasExactKeys(value.container, ["artifact", "productCode", "sha256"])
    && canonicalJson(value.container) === canonicalJson(NODE_LICENSE_CONTAINER)
    && hasExactKeys(value.member, ["encoding", "format", "selector", "sha256"])
    && canonicalJson(value.member) === canonicalJson(NODE_LICENSE_MEMBER)
    && hasExactKeys(value.transformation, ["id", "outputSha256"])
    && canonicalJson(value.transformation) === canonicalJson(NODE_LICENSE_TRANSFORMATION)
    && value.transformation.outputSha256 === payloadSha256;
}

export function isReviewedWinlddLegalSourceIdentity({
  declarationId,
  sourceIdentity,
  components,
  payloadSha256,
}) {
  const legalMaterial = WINLDD_LEGAL_MATERIALS[declarationId];
  if (!legalMaterial || !Array.isArray(components)) return false;
  const winlddComponents = components.filter((component) => (
    isPlainObject(component)
    && component.id === "playwright-winldd"
    && component.name === "Playwright winldd"
    && component.kind === "browser-support-tree"
    && component.version === "1007"
    && component.revision === "1007"
    && component.releaseInputId === "runtime-browser-winldd"
    && component.packaged === true
    && component.fileCount === 3
    && component.sizeBytes === 258560
    && isPlainObject(component.integrity)
    && component.integrity.algorithm === "SHA-256"
    && component.integrity.scope === "canonical-unpacked-tree-v1"
    && component.integrity.value === WINLDD_RUNTIME_TREE_SHA256
  ));
  if (winlddComponents.length !== 1 || !isPlainObject(sourceIdentity)) return false;
  const expected = {
    ...WINLDD_COMMON_SOURCE_EVIDENCE,
    legalMaterial,
  };
  return canonicalJson(sourceIdentity) === canonicalJson(expected)
    && sourceIdentity.runtimeTreeSha256 === winlddComponents[0].integrity.value
    && sourceIdentity.legalMaterial.transformation.outputSha256 === payloadSha256;
}

function verifyRuntimePackageManifestBinding({ plan, payloadEntries, dependencyManifest }) {
  const packageManifest = parseSingleRoleJson(
    payloadEntries,
    "runtime-package-manifest",
    "RELEASE_PACKAGE_MANIFEST_INVALID",
    "The runtime package manifest contract is invalid.",
  );
  const expectedDependencies = dependencyManifest === null
    ? null
    : Object.fromEntries(
      dependencyManifest.components
        .filter((component) => component.packaged === true && component.kind === "npm-package-tree")
        .map((component) => [component.name, component.version])
        .sort(([left], [right]) => left.localeCompare(right, "en")),
    );
  if (packageManifest === null) {
    if (expectedDependencies !== null && Object.keys(expectedDependencies).length > 0) {
      throw releaseError(
        "RELEASE_PACKAGE_MANIFEST_INVALID",
        "The packaged npm runtime requires a private package manifest.",
      );
    }
    return;
  }
  if (expectedDependencies === null
    || !hasExactKeys(packageManifest, ["dependencies", "license", "name", "private", "type", "version"])
    || packageManifest.name !== plan.product.id
    || packageManifest.version !== plan.product.version
    || packageManifest.private !== true
    || packageManifest.license !== "Apache-2.0"
    || packageManifest.type !== "module"
    || !isPlainObject(packageManifest.dependencies)) {
    throw releaseError(
      "RELEASE_PACKAGE_MANIFEST_INVALID",
      "The runtime package manifest contract is invalid.",
    );
  }
  if (canonicalJson(packageManifest.dependencies) !== canonicalJson(expectedDependencies)) {
    throw releaseError(
      "RELEASE_PACKAGE_MANIFEST_DRIFT",
      "The runtime package manifest drifted from the packaged dependency closure.",
    );
  }
}

function verifySbomBinding({ plan, payloadEntries, dependencyManifest }) {
  const sbom = parseSingleRoleJson(
    payloadEntries,
    "sbom",
    "RELEASE_SBOM_INVALID",
    "The release SBOM contract is invalid.",
    4 * 1024 * 1024,
  );
  if (sbom === null) return;
  if (dependencyManifest === null
    || sbom.spdxVersion !== "SPDX-2.3"
    || sbom.dataLicense !== "CC0-1.0"
    || sbom.SPDXID !== "SPDXRef-DOCUMENT"
    || sbom.name !== `${plan.product.id}-${plan.product.version}`
    || sbom.documentNamespace
      !== `urn:aiautotest:sbom:${plan.product.id}:${plan.product.version}`
    || !isPlainObject(sbom.creationInfo)
    || !isCanonicalSpdxUtcSecond(sbom.creationInfo.created)
    || !Array.isArray(sbom.creationInfo.creators)
    || sbom.creationInfo.creators.length < 1
    || !Array.isArray(sbom.packages)
    || !Array.isArray(sbom.relationships)) {
    throw releaseError("RELEASE_SBOM_INVALID", "The release SBOM contract is invalid.");
  }
  const packageBySpdxId = new Map();
  for (const packageEntry of sbom.packages) {
    if (!isPlainObject(packageEntry)
      || typeof packageEntry.SPDXID !== "string"
      || !/^SPDXRef-[A-Za-z0-9.-]+$/u.test(packageEntry.SPDXID)
      || packageBySpdxId.has(packageEntry.SPDXID)
      || typeof packageEntry.name !== "string"
      || !packageEntry.name) {
      throw releaseError("RELEASE_SBOM_INVALID", "The release SBOM contains an invalid package.");
    }
    packageBySpdxId.set(packageEntry.SPDXID, packageEntry);
  }
  if (packageBySpdxId.size !== dependencyManifest.components.length + 1) {
    throw releaseError("RELEASE_SBOM_DRIFT", "The release SBOM package closure drifted.");
  }
  const productPackage = packageBySpdxId.get("SPDXRef-Package-Product");
  if (!isPlainObject(productPackage)
    || productPackage.name !== plan.product.id
    || productPackage.versionInfo !== plan.product.version
    || productPackage.licenseDeclared !== "Apache-2.0"
    || productPackage.licenseConcluded !== "Apache-2.0") {
    throw releaseError("RELEASE_SBOM_DRIFT", "The release SBOM product identity drifted.");
  }
  const expectedRelationships = [{
    spdxElementId: "SPDXRef-DOCUMENT",
    relationshipType: "DESCRIBES",
    relatedSpdxElement: productPackage.SPDXID,
  }];
  const representedComponents = new Set();
  for (const packageEntry of sbom.packages) {
    if (packageEntry === productPackage) continue;
    const releaseInputId = extractSbomReleaseInputId(packageEntry.comment);
    const component = dependencyManifest.components.find((candidate) => (
      candidate.packaged === true
        ? candidate.releaseInputId === releaseInputId
        : releaseInputId === null && candidate.id === "opencode-external-prerequisite"
    ));
    if (!component || representedComponents.has(component.id) || packageEntry.name !== component.name) {
      throw releaseError("RELEASE_SBOM_DRIFT", "The release SBOM component identity drifted.");
    }
    representedComponents.add(component.id);
    if (!component.packaged) {
      if (releaseInputId !== null
        || typeof packageEntry.comment !== "string"
        || !/(?:^|;\s*)packaged=false(?:;|\.|$)/u.test(packageEntry.comment)) {
        throw releaseError("RELEASE_SBOM_DRIFT", "The release SBOM external prerequisite drifted.");
      }
      expectedRelationships.push({
        spdxElementId: productPackage.SPDXID,
        relationshipType: "OTHER",
        relatedSpdxElement: packageEntry.SPDXID,
      });
      continue;
    }
    const identityTokens = [component.version, component.revision]
      .filter((value) => typeof value === "string" && value.length > 0);
    const checksums = Array.isArray(packageEntry.checksums) ? packageEntry.checksums : [];
    if (typeof packageEntry.versionInfo !== "string"
      || identityTokens.length < 1
      || !identityTokens.some((token) => packageEntry.versionInfo.includes(token))
      || checksums.length !== 1
      || !isPlainObject(checksums[0])
      || checksums[0].algorithm !== "SHA256"
      || checksums[0].checksumValue !== component.integrity.value) {
      throw releaseError("RELEASE_SBOM_DRIFT", "The release SBOM component integrity drifted.");
    }
    expectedRelationships.push({
      spdxElementId: productPackage.SPDXID,
      relationshipType: "DEPENDS_ON",
      relatedSpdxElement: packageEntry.SPDXID,
    });
  }
  if (representedComponents.size !== dependencyManifest.components.length) {
    throw releaseError("RELEASE_SBOM_DRIFT", "The release SBOM component closure drifted.");
  }
  const observedRelationships = sbom.relationships.map((relationship) => {
    if (!isPlainObject(relationship)
      || typeof relationship.spdxElementId !== "string"
      || typeof relationship.relationshipType !== "string"
      || typeof relationship.relatedSpdxElement !== "string") {
      throw releaseError("RELEASE_SBOM_INVALID", "The release SBOM contains an invalid relationship.");
    }
    return {
      spdxElementId: relationship.spdxElementId,
      relationshipType: relationship.relationshipType,
      relatedSpdxElement: relationship.relatedSpdxElement,
    };
  });
  const compareRelationship = (left, right) => canonicalJson(left).localeCompare(canonicalJson(right), "en");
  if (canonicalJson(observedRelationships.sort(compareRelationship))
    !== canonicalJson(expectedRelationships.sort(compareRelationship))) {
    throw releaseError("RELEASE_SBOM_DRIFT", "The release SBOM relationships drifted.");
  }
}

function isCanonicalSpdxUtcSecond(value) {
  if (typeof value !== "string" || !SPDX_UTC_SECOND_PATTERN.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp)
    && new Date(timestamp).toISOString() === `${value.slice(0, -1)}.000Z`;
}

function extractSbomReleaseInputId(comment) {
  if (typeof comment !== "string") return undefined;
  const match = /(?:^|;\s*)releaseInputId=([^;]+)(?:;|$)/u.exec(comment);
  if (!match) return undefined;
  return match[1].trim() === "null" ? null : match[1].trim();
}

function parseSingleRoleJson(
  payloadEntries,
  role,
  code,
  message,
  maxBytes = 1024 * 1024,
  exactPath = null,
) {
  const entries = payloadEntries.filter((entry) => (
    entry.role === role && (exactPath === null || entry.path === exactPath)
  ));
  if (entries.length === 0) return null;
  if (entries.length !== 1 || entries[0].size > maxBytes) {
    throw releaseError(code, message);
  }
  try {
    const parsed = JSON.parse(entries[0].bytes.toString("utf8"));
    if (!isPlainObject(parsed)) throw new TypeError("JSON root must be an object");
    return parsed;
  } catch (error) {
    throw releaseError(code, message, error);
  }
}

function relativePayloadPath(rootPath, entryPath) {
  if (entryPath === rootPath) return "";
  const prefix = `${rootPath}/`;
  if (!entryPath.startsWith(prefix)) {
    throw releaseError(
      "RELEASE_DEPENDENCY_MANIFEST_DRIFT",
      "A packaged dependency path drifted.",
    );
  }
  return entryPath.slice(prefix.length);
}

export async function verifyReleaseArtifacts({ archivePath, checksumPath, receiptPath }) {
  const resolvedArchivePath = requireAbsolutePath(archivePath, "ARCHIVE");
  const resolvedChecksumPath = requireAbsolutePath(checksumPath, "CHECKSUM");
  const resolvedReceiptPath = requireAbsolutePath(receiptPath, "RECEIPT");
  if (new Set([
    pathKey(resolvedArchivePath),
    pathKey(resolvedChecksumPath),
    pathKey(resolvedReceiptPath),
  ]).size !== 3) {
    throw releaseError("RELEASE_ARTIFACT_PATH_INVALID", "Release artifact paths must be distinct.");
  }
  const verifiedArchive = await verifyStoredZipFile(resolvedArchivePath);
  const checksumBytes = await readStableArtifact(resolvedChecksumPath, 4_096);
  const receiptBytes = await readStableArtifact(resolvedReceiptPath, 1024 * 1024);
  const archiveSha256 = verifiedArchive.archiveSha256;
  const archiveName = path.basename(resolvedArchivePath);
  const expectedChecksum = Buffer.from(`${archiveSha256}  ${archiveName}\n`, "utf8");
  if (!checksumBytes.equals(expectedChecksum)) {
    throw releaseError("RELEASE_CHECKSUM_DRIFT", "The release checksum does not match the archive.");
  }
  let receipt;
  try {
    receipt = JSON.parse(receiptBytes.toString("utf8"));
  } catch (error) {
    throw releaseError("RELEASE_RECEIPT_INVALID", "The release receipt JSON is invalid.", error);
  }
  validateBuildReceipt(receipt);

  const archiveEntries = verifiedArchive.entries.map((entry) => ({
    path: entry.path,
    sha256: sha256(entry.bytes),
    size: entry.size,
    bytes: entry.bytes,
  }));
  const payloadManifestEntries = archiveEntries.filter(
    (entry) => entry.path === "release/payload-manifest.json",
  );
  if (payloadManifestEntries.length !== 1) {
    throw releaseError(
      "RELEASE_PAYLOAD_MANIFEST_INVALID",
      "The archive must contain one payload manifest.",
    );
  }
  let payloadManifest;
  try {
    payloadManifest = JSON.parse(payloadManifestEntries[0].bytes.toString("utf8"));
  } catch (error) {
    throw releaseError(
      "RELEASE_PAYLOAD_MANIFEST_INVALID",
      "The payload manifest JSON is invalid.",
      error,
    );
  }
  const payloadFiles = validatePayloadManifest(payloadManifest);
  const observedPayloadFiles = archiveEntries
    .filter((entry) => entry.path !== "release/payload-manifest.json")
    .map(({ path: entryPath, sha256: digest, size }) => ({
      path: entryPath,
      sha256: digest,
      size,
    }));
  const declaredPayloadFiles = payloadFiles.map(({ path: entryPath, sha256: digest, size }) => ({
    path: entryPath,
    sha256: digest,
    size,
  }));
  if (canonicalJson(observedPayloadFiles) !== canonicalJson(declaredPayloadFiles)) {
    throw releaseError("RELEASE_PAYLOAD_DRIFT", "The archive payload does not match its manifest.");
  }
  const payloadIdentityByPath = new Map(payloadFiles.map((entry) => [entry.path, entry]));
  const verifiedPayloadEntries = archiveEntries
    .filter((entry) => entry.path !== "release/payload-manifest.json")
    .map((entry) => {
      const identity = payloadIdentityByPath.get(entry.path);
      return Object.freeze({
        ...entry,
        sourceId: identity.sourceId,
        role: identity.role,
      });
    });
  verifyReleaseMetadataBinding({
    plan: reconstructReleasePlanFromPayload(payloadManifest.product, payloadFiles),
    payloadEntries: verifiedPayloadEntries,
  });
  const purityReceipt = verifyIntranetReleasePurity(verifiedPayloadEntries);
  const purityDigest = sha256(canonicalJson(purityReceipt));
  if (purityDigest !== payloadManifest.purityDigest) {
    throw releaseError("RELEASE_PURITY_RECEIPT_DRIFT", "The release purity receipt drifted.");
  }
  const releaseDigest = sha256(canonicalJson(archiveEntries.map((entry) => ({
    path: entry.path,
    sha256: entry.sha256,
    size: entry.size,
  }))));
  if (receipt.archiveName !== archiveName
    || receipt.archiveSha256 !== archiveSha256
    || receipt.releaseDigest !== releaseDigest
    || receipt.payloadFileCount !== archiveEntries.length
    || receipt.inputDigest !== payloadManifest.inputDigest
    || receipt.purityDigest !== purityDigest
    || receipt.manifestSha256 !== payloadManifest.manifestSha256
    || canonicalJson(receipt.product) !== canonicalJson(payloadManifest.product)
    || canonicalJson(receipt.sourceIdentity) !== canonicalJson(payloadManifest.sourceIdentity)) {
    throw releaseError("RELEASE_RECEIPT_DRIFT", "The release receipt does not match the archive.");
  }
  return Object.freeze({
    product: Object.freeze({ ...receipt.product }),
    releaseDigest,
    archiveSha256,
    archiveName,
    payloadFileCount: archiveEntries.length,
  });
}

function reconstructReleasePlanFromPayload(product, payloadFiles) {
  const runtimeGroups = new Map();
  for (const entry of payloadFiles) {
    if (!RUNTIME_COMPONENT_ROLES.has(entry.role)) continue;
    const separator = entry.sourceId.indexOf(":");
    const inputId = separator < 0 ? entry.sourceId : entry.sourceId.slice(0, separator);
    if (!SAFE_ID_PATTERN.test(inputId)) {
      throw releaseError(
        "RELEASE_PAYLOAD_MANIFEST_INVALID",
        "A payload source identity is invalid.",
      );
    }
    const group = runtimeGroups.get(inputId) || [];
    group.push(entry);
    runtimeGroups.set(inputId, group);
  }
  const inputs = [];
  for (const [id, entries] of runtimeGroups) {
    const roles = new Set(entries.map((entry) => entry.role));
    if (roles.size !== 1) {
      throw releaseError(
        "RELEASE_PAYLOAD_MANIFEST_INVALID",
        "A payload source identity has conflicting roles.",
      );
    }
    if (entries.length === 1 && entries[0].sourceId === id) {
      inputs.push(Object.freeze({
        id,
        role: entries[0].role,
        kind: "file",
        targetPath: entries[0].path,
      }));
      continue;
    }
    let targetPath = null;
    for (const entry of entries) {
      const prefix = `${id}:`;
      if (!entry.sourceId.startsWith(prefix)) {
        throw releaseError(
          "RELEASE_PAYLOAD_MANIFEST_INVALID",
          "A payload tree source identity is invalid.",
        );
      }
      const relativePath = entry.sourceId.slice(prefix.length);
      try {
        normalizeRelativePath(relativePath, "payload tree source path");
      } catch {
        throw releaseError(
          "RELEASE_PAYLOAD_MANIFEST_INVALID",
          "A payload tree source identity is invalid.",
        );
      }
      const suffix = `/${relativePath}`;
      if (!entry.path.endsWith(suffix)) {
        throw releaseError(
          "RELEASE_PAYLOAD_MANIFEST_INVALID",
          "A payload tree binding is invalid.",
        );
      }
      const observedTargetPath = entry.path.slice(0, -suffix.length);
      if (!observedTargetPath || (targetPath !== null && targetPath !== observedTargetPath)) {
        throw releaseError(
          "RELEASE_PAYLOAD_MANIFEST_INVALID",
          "A payload tree binding is invalid.",
        );
      }
      targetPath = observedTargetPath;
    }
    inputs.push(Object.freeze({
      id,
      role: entries[0].role,
      kind: "tree",
      targetPath,
    }));
  }
  return Object.freeze({ product, inputs: Object.freeze(inputs) });
}

function validateBuildReceipt(value) {
  const expectedKeys = [
    "archiveName",
    "archiveSha256",
    "inputDigest",
    "manifestSha256",
    "payloadFileCount",
    "product",
    "purityDigest",
    "releaseDigest",
    "schemaVersion",
    "sourceIdentity",
  ];
  if (!hasExactKeys(value, expectedKeys)
    || value.schemaVersion !== RECEIPT_SCHEMA
    || !isValidProduct(value.product)
    || !isValidSourceIdentity(value.sourceIdentity, value.product)
    || !SHA256_PATTERN.test(String(value.manifestSha256 || ""))
    || !SHA256_PATTERN.test(String(value.releaseDigest || ""))
    || !SHA256_PATTERN.test(String(value.archiveSha256 || ""))
    || !SHA256_PATTERN.test(String(value.inputDigest || ""))
    || !SHA256_PATTERN.test(String(value.purityDigest || ""))
    || typeof value.archiveName !== "string"
    || path.basename(value.archiveName) !== value.archiveName
    || !Number.isSafeInteger(value.payloadFileCount)
    || value.payloadFileCount < 2) {
    throw releaseError("RELEASE_RECEIPT_INVALID", "The release receipt contract is invalid.");
  }
}

function validatePayloadManifest(value) {
  const expectedKeys = [
    "files",
    "inputDigest",
    "manifestSha256",
    "product",
    "purityDigest",
    "schemaVersion",
    "sourceIdentity",
  ];
  if (!hasExactKeys(value, expectedKeys)
    || value.schemaVersion !== PAYLOAD_SCHEMA
    || !isValidProduct(value.product)
    || !isValidSourceIdentity(value.sourceIdentity, value.product)
    || !SHA256_PATTERN.test(String(value.manifestSha256 || ""))
    || !SHA256_PATTERN.test(String(value.inputDigest || ""))
    || !SHA256_PATTERN.test(String(value.purityDigest || ""))
    || !Array.isArray(value.files)
    || value.files.length < 1) {
    throw releaseError("RELEASE_PAYLOAD_MANIFEST_INVALID", "The payload manifest contract is invalid.");
  }
  const seen = new Set();
  const files = value.files.map((entry) => {
    if (!hasExactKeys(entry, ["path", "role", "sha256", "size", "sourceId"])
      || typeof entry.path !== "string"
      || typeof entry.sourceId !== "string"
      || !entry.sourceId
      || entry.sourceId.length > 512
      || /\p{Cc}/u.test(entry.sourceId)
      || !SAFE_ID_PATTERN.test(String(entry.role || ""))
      || !SHA256_PATTERN.test(String(entry.sha256 || ""))
      || !Number.isSafeInteger(entry.size)
      || entry.size < 0) {
      throw releaseError("RELEASE_PAYLOAD_MANIFEST_INVALID", "A payload manifest entry is invalid.");
    }
    const key = windowsPathKey(entry.path);
    if (seen.has(key) || entry.path === "release/payload-manifest.json") {
      throw releaseError("RELEASE_PAYLOAD_MANIFEST_INVALID", "Payload manifest paths are invalid.");
    }
    seen.add(key);
    return Object.freeze({
      path: entry.path,
      sha256: entry.sha256,
      size: entry.size,
      sourceId: entry.sourceId,
      role: entry.role,
    });
  });
  const sorted = [...files].sort(compareEntryPaths);
  if (canonicalJson(files) !== canonicalJson(sorted)
    || sha256(canonicalJson(files)) !== value.inputDigest) {
    throw releaseError("RELEASE_PAYLOAD_MANIFEST_INVALID", "The payload manifest digest is invalid.");
  }
  return Object.freeze(files);
}

function isValidProduct(value) {
  return hasExactKeys(value, ["id", "version"])
    && SAFE_ID_PATTERN.test(String(value.id || ""))
    && SAFE_ID_PATTERN.test(String(value.version || ""));
}

function isValidSourceIdentity(value, product) {
  if (!hasExactKeys(value, [
    "closureAllowlistPath",
    "closureAllowlistSha256",
    "closureDigest",
    "commit",
    "releasePolicySha256",
    "tag",
  ])
    || !isValidProduct(product)
    || !hasExactKeys(value.tag, ["name", "objectId", "targetCommit"])) return false;
  try {
    normalizeRelativePath(value.closureAllowlistPath, "closureAllowlistPath");
  } catch {
    return false;
  }
  return GIT_OBJECT_PATTERN.test(String(value.commit || ""))
    && value.tag.name === `${product.id}-${product.version}`
    && GIT_OBJECT_PATTERN.test(String(value.tag.objectId || ""))
    && value.tag.objectId.length === value.commit.length
    && value.tag.targetCommit === value.commit
    && SHA256_PATTERN.test(String(value.closureDigest || ""))
    && SHA256_PATTERN.test(String(value.closureAllowlistSha256 || ""))
    && SHA256_PATTERN.test(String(value.releasePolicySha256 || ""));
}

async function readStableArtifact(value, maxBytes) {
  const resolved = requireAbsolutePath(value, "ARTIFACT");
  let handle;
  try {
    const before = await fs.lstat(resolved);
    if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1 || before.size > maxBytes) {
      throw releaseError("RELEASE_ARTIFACT_INVALID", "A release artifact is invalid.");
    }
    if (!pathsEqual(await fs.realpath(resolved), resolved)) {
      throw releaseError("RELEASE_ARTIFACT_INVALID", "A release artifact traversed a link.");
    }
    handle = await fs.open(resolved, "r");
    const opened = await handle.stat();
    if (!sameFileIdentity(before, opened)) {
      throw releaseError("RELEASE_ARTIFACT_INVALID", "A release artifact changed during verification.");
    }
    const bytes = await handle.readFile();
    const after = await handle.stat();
    if (bytes.length !== opened.size || !sameFileIdentity(opened, after)) {
      throw releaseError("RELEASE_ARTIFACT_INVALID", "A release artifact changed during verification.");
    }
    const pathAfter = await fs.lstat(resolved);
    if (!sameFileIdentity(opened, pathAfter)) {
      throw releaseError("RELEASE_ARTIFACT_INVALID", "A release artifact changed during verification.");
    }
    return bytes;
  } catch (error) {
    if (error?.code?.startsWith?.("RELEASE_")) throw error;
    throw releaseError("RELEASE_ARTIFACT_INVALID", "A release artifact is unavailable.", error);
  } finally {
    await handle?.close().catch(() => {});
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

function hasExactKeys(value, keys) {
  return isPlainObject(value)
    && canonicalJson(Object.keys(value).sort()) === canonicalJson([...keys].sort());
}

function pathKey(value) {
  const resolved = path.resolve(value);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

async function publishReleaseOutputs({
  outputParent,
  outputParentIdentity,
  outputRoot,
  basename,
  archiveBytes,
  archiveSha256,
  receipt,
  faultPoint,
  validateSourceTagBinding,
}) {
  const supportedFaultPoints = new Set([
    "after-stage-mkdir-before-identity",
    "after-archive-write",
    "after-checksum-write",
    "after-receipt-write",
    "replace-stage-before-publish",
  ]);
  if (faultPoint !== undefined && !supportedFaultPoints.has(faultPoint)) {
    throw releaseError("RELEASE_ARGUMENT_INVALID", "Unsupported release fault point.");
  }
  const stagingRoot = path.join(
    outputParent,
    `.intranet-release-stage-${basename}-${process.pid}-${randomUUID()}`,
  );
  let published = false;
  let stageCreated = false;
  let stageIdentity;
  let renamed = false;
  const parentIdentity = await inspectPublicationDirectory(outputParent, outputParentIdentity);
  try {
    await fs.mkdir(stagingRoot, { recursive: false });
    stageCreated = true;
    injectReleaseFault(faultPoint, "after-stage-mkdir-before-identity");
    stageIdentity = await inspectPublicationDirectory(stagingRoot);
    const archiveName = `${basename}.zip`;
    const checksumName = `${archiveName}.sha256`;
    const receiptName = `${basename}.build-receipt.json`;
    const checksumBytes = Buffer.from(`${archiveSha256}  ${archiveName}\n`, "utf8");
    const receiptBytes = Buffer.from(`${canonicalJson(receipt)}\n`, "utf8");
    await fs.writeFile(path.join(stagingRoot, archiveName), archiveBytes, { flag: "wx" });
    injectReleaseFault(faultPoint, "after-archive-write");
    await fs.writeFile(path.join(stagingRoot, checksumName), checksumBytes, { flag: "wx" });
    injectReleaseFault(faultPoint, "after-checksum-write");
    await fs.writeFile(path.join(stagingRoot, receiptName), receiptBytes, { flag: "wx" });
    injectReleaseFault(faultPoint, "after-receipt-write");

    if (faultPoint === "replace-stage-before-publish") {
      await fs.rename(stagingRoot, `${stagingRoot}.detached-${randomUUID()}`);
      await fs.mkdir(stagingRoot, { recursive: false });
    }

    await inspectPublicationDirectory(outputParent, parentIdentity);
    await inspectPublicationDirectory(stagingRoot, stageIdentity);
    const stagedNames = (await fs.readdir(stagingRoot)).sort((left, right) => left.localeCompare(right, "en"));
    const expectedNames = [archiveName, checksumName, receiptName]
      .sort((left, right) => left.localeCompare(right, "en"));
    if (canonicalJson(stagedNames) !== canonicalJson(expectedNames)
      || sha256(await fs.readFile(path.join(stagingRoot, archiveName))) !== archiveSha256
      || !checksumBytes.equals(await fs.readFile(path.join(stagingRoot, checksumName)))
      || !receiptBytes.equals(await fs.readFile(path.join(stagingRoot, receiptName)))) {
      throw releaseError("RELEASE_OUTPUT_VERIFICATION_FAILED", "Staged release outputs did not verify.");
    }
    await waitAtReleaseTestIpcBarrier("before-output-publish");
    validateSourceTagBinding();
    await inspectPublicationDirectory(outputParent, parentIdentity);
    await inspectPublicationDirectory(stagingRoot, stageIdentity);
    await fs.rename(stagingRoot, outputRoot);
    renamed = true;
    await inspectPublicationDirectory(outputParent, parentIdentity);
    await inspectPublicationDirectory(outputRoot, stageIdentity);
    published = true;
  } catch (error) {
    if (!published) {
      if (renamed || (stageCreated && !stageIdentity)) {
        throw releaseError(
          "RELEASE_OUTPUT_RECOVERY_REQUIRED",
          "Release publication ownership could not be verified; recovery artifacts were preserved.",
          error,
        );
      }
      if (!stageCreated) throw error;
      try {
        await removeOwnedStagingRoot(outputParent, stagingRoot, parentIdentity, stageIdentity);
      } catch (cleanupError) {
        throw releaseError(
          "RELEASE_OUTPUT_RECOVERY_REQUIRED",
          "Release staging cleanup could not be verified.",
          cleanupError,
        );
      }
    }
    throw error;
  }
}

async function waitAtReleaseTestIpcBarrier(point) {
  if (process.env.NODE_ENV !== "test"
    || process.env[TEST_IPC_BARRIER_ENV] !== point) {
    return;
  }
  if (typeof process.send !== "function" || !process.connected) {
    throw releaseError(
      "RELEASE_TEST_BARRIER_UNAVAILABLE",
      "The release test barrier requires an IPC parent.",
    );
  }
  await new Promise((resolve, reject) => {
    let settled = false;
    let timeout;
    const settle = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      process.off("message", onMessage);
      process.off("disconnect", onDisconnect);
      if (error) reject(error);
      else resolve();
    };
    const fail = () => settle(releaseError(
      "RELEASE_TEST_BARRIER_UNAVAILABLE",
      "The release test barrier was interrupted.",
    ));
    const onMessage = (message) => {
      if (message?.type === "INTRANET_RELEASE_TEST_BARRIER_RELEASE"
        && message.point === point) {
        settle();
      }
    };
    const onDisconnect = () => fail();
    process.on("message", onMessage);
    process.once("disconnect", onDisconnect);
    timeout = setTimeout(fail, 10_000);
    process.send({
      type: "INTRANET_RELEASE_TEST_BARRIER_WAITING",
      point,
    }, (error) => {
      if (error) fail();
    });
  });
}

function injectReleaseFault(actual, expected) {
  if (actual === expected) {
    throw releaseError("RELEASE_FAULT_INJECTED", "A release publication fault was injected.");
  }
}

async function removeOwnedStagingRoot(parent, stagingRoot, parentIdentity, stageIdentity) {
  if (!isStrictlyInside(parent, stagingRoot)
    || !path.basename(stagingRoot).startsWith(".intranet-release-stage-")) {
    throw releaseError("RELEASE_OUTPUT_RECOVERY_REQUIRED", "Release staging ownership is invalid.");
  }
  await inspectPublicationDirectory(parent, parentIdentity);
  await inspectPublicationDirectory(stagingRoot, stageIdentity);
  const quarantineRoot = path.join(
    parent,
    `.intranet-release-quarantine-${process.pid}-${randomUUID()}`,
  );
  await fs.rename(stagingRoot, quarantineRoot);
  await inspectPublicationDirectory(parent, parentIdentity);
  await inspectPublicationDirectory(quarantineRoot, stageIdentity);
  try {
    await fs.lstat(stagingRoot);
    throw releaseError("RELEASE_OUTPUT_RECOVERY_REQUIRED", "Release staging name remained bound.");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  await fs.rm(quarantineRoot, { recursive: true, force: false });
  await inspectPublicationDirectory(parent, parentIdentity);
  try {
    await fs.lstat(quarantineRoot);
    throw releaseError("RELEASE_OUTPUT_RECOVERY_REQUIRED", "Release quarantine cleanup was incomplete.");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}

async function inspectPublicationDirectory(directory, expectedIdentity) {
  let stats;
  try {
    stats = await fs.lstat(directory);
  } catch (error) {
    throw releaseError("RELEASE_OUTPUT_RECOVERY_REQUIRED", "Release publication directory is unavailable.", error);
  }
  if (!stats.isDirectory() || stats.isSymbolicLink()
    || (expectedIdentity && !sameDirectoryIdentity(stats, expectedIdentity))) {
    throw releaseError("RELEASE_OUTPUT_RECOVERY_REQUIRED", "Release publication directory identity drifted.");
  }
  const canonical = await fs.realpath(directory);
  if (!pathsEqual(canonical, directory)) {
    throw releaseError("RELEASE_OUTPUT_RECOVERY_REQUIRED", "Release publication directory traversed a link.");
  }
  return Object.freeze({ dev: stats.dev, ino: stats.ino });
}

function sameDirectoryIdentity(stats, identity) {
  return stats.dev === identity.dev && stats.ino === identity.ino;
}

function validatePlan(value) {
  if (!isPlainObject(value) || value.schemaVersion !== PLAN_SCHEMA) {
    throw releaseError("RELEASE_PLAN_INVALID", "Release plan schema is invalid.");
  }
  if (!isValidProduct(value.product)) {
    throw releaseError("RELEASE_PLAN_INVALID", "Release product identity is invalid.");
  }
  if (!isValidSourceIdentity(value.sourceIdentity, value.product)) {
    throw releaseError("RELEASE_PLAN_INVALID", "Release source identity is invalid.");
  }
  const closureAllowlistPath = normalizeRelativePath(
    value.sourceIdentity.closureAllowlistPath,
    "closureAllowlistPath",
  );
  if (!Array.isArray(value.inputs) || value.inputs.length < 1) {
    throw releaseError("RELEASE_PLAN_INVALID", "Release inputs are required.");
  }
  const seenIds = new Set();
  const inputs = value.inputs.map((input) => {
    if (!isPlainObject(input)
      || !SAFE_ID_PATTERN.test(String(input.id || ""))
      || !SAFE_ID_PATTERN.test(String(input.role || ""))
      || seenIds.has(input.id)
      || !new Set(["source", "runtime"]).has(input.root)
      || !new Set(["file", "tree"]).has(input.kind)
      || (input.kind === "file" && !SHA256_PATTERN.test(String(input.sha256 || "")))
      || (input.kind === "tree" && !SHA256_PATTERN.test(String(input.treeDigest || "")))) {
      throw releaseError("RELEASE_PLAN_INVALID", "A release input is invalid.");
    }
    seenIds.add(input.id);
    return Object.freeze({
      id: input.id,
      role: input.role,
      root: input.root,
      kind: input.kind,
      sourcePath: normalizeRelativePath(input.sourcePath, "sourcePath"),
      targetPath: normalizeRelativePath(input.targetPath, "targetPath"),
      ...(input.kind === "file" ? { sha256: input.sha256 } : { treeDigest: input.treeDigest }),
    });
  });
  return Object.freeze({
    schemaVersion: PLAN_SCHEMA,
    product: Object.freeze({ id: value.product.id, version: value.product.version }),
    sourceIdentity: Object.freeze({
      commit: value.sourceIdentity.commit,
      closureDigest: value.sourceIdentity.closureDigest,
      closureAllowlistPath,
      closureAllowlistSha256: value.sourceIdentity.closureAllowlistSha256,
      releasePolicySha256: value.sourceIdentity.releasePolicySha256,
      tag: Object.freeze({ ...value.sourceIdentity.tag }),
    }),
    inputs: Object.freeze(inputs),
  });
}

async function verifyReleasePolicy(sourceRoot, plan) {
  verifyTrackedSourceFile(sourceRoot, POLICY_PATH);
  const policyPath = await resolveRegularInput(sourceRoot, POLICY_PATH);
  const policyBytes = await fs.readFile(policyPath);
  if (sha256(policyBytes) !== plan.sourceIdentity.releasePolicySha256) {
    throw releaseError(
      "RELEASE_POLICY_BINDING_INVALID",
      "The release policy digest does not match the fixed source.",
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(policyBytes.toString("utf8"));
  } catch (error) {
    throw releaseError("RELEASE_POLICY_INVALID", "The release policy JSON is invalid.", error);
  }
  const policy = validateReleasePolicy(parsed);
  if (policy.productId !== plan.product.id) {
    throw releaseError("RELEASE_POLICY_MISMATCH", "The release product does not match its policy.");
  }
  const planInputs = new Map(plan.inputs.map((input) => [input.id, inputDescriptor(input)]));
  for (const required of policy.requiredInputs) {
    if (canonicalJson(planInputs.get(required.id)) !== canonicalJson(required)) {
      throw releaseError("RELEASE_POLICY_MISMATCH", "The release plan omits a required policy input.");
    }
  }
  if (!policy.allowAdditionalInputs) {
    const observed = [...planInputs.values()].sort(compareInputDescriptors);
    const expected = [...policy.requiredInputs].sort(compareInputDescriptors);
    if (canonicalJson(observed) !== canonicalJson(expected)) {
      throw releaseError("RELEASE_POLICY_MISMATCH", "The release plan differs from its exact policy.");
    }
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
    || typeof value.allowAdditionalInputs !== "boolean"
    || !Array.isArray(value.requiredInputs)
    || value.requiredInputs.length < 1) {
    throw releaseError("RELEASE_POLICY_INVALID", "The release policy contract is invalid.");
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
      throw releaseError("RELEASE_POLICY_INVALID", "A release policy input is invalid.");
    }
    const descriptor = Object.freeze({
      id: entry.id,
      role: entry.role,
      root: entry.root,
      kind: entry.kind,
      sourcePath: normalizeRelativePath(entry.sourcePath, "policy sourcePath"),
      targetPath: normalizeRelativePath(entry.targetPath, "policy targetPath"),
    });
    const targetKey = windowsPathKey(descriptor.targetPath);
    if (seenTargets.has(targetKey)) {
      throw releaseError("RELEASE_POLICY_INVALID", "Release policy target paths collide.");
    }
    seenIds.add(descriptor.id);
    seenTargets.add(targetKey);
    return descriptor;
  });
  return Object.freeze({
    schemaVersion: POLICY_SCHEMA,
    productId: value.productId,
    allowAdditionalInputs: value.allowAdditionalInputs,
    requiredInputs: Object.freeze(requiredInputs),
  });
}

function inputDescriptor(input) {
  return Object.freeze({
    id: input.id,
    role: input.role,
    root: input.root,
    kind: input.kind,
    sourcePath: input.sourcePath,
    targetPath: input.targetPath,
  });
}

function compareInputDescriptors(left, right) {
  return left.id.localeCompare(right.id, "en");
}

async function verifySourceClosure(sourceRoot, sourceIdentity, manifestPath) {
  let allowlistPath;
  try {
    const manifestRoot = await inspectRoot(path.dirname(manifestPath), "MANIFEST_INPUT");
    allowlistPath = await resolveRegularInput(manifestRoot, sourceIdentity.closureAllowlistPath);
    const allowlistBytes = await fs.readFile(allowlistPath);
    if (sha256(allowlistBytes) !== sourceIdentity.closureAllowlistSha256) {
      throw releaseError(
        "RELEASE_SOURCE_CLOSURE_BINDING_INVALID",
        "The source-closure allowlist digest is invalid.",
      );
    }
    const result = await runSourceClosureCheck({ repoRoot: sourceRoot, allowlistPath });
    if (result.status !== "PASS") {
      throw releaseError("RELEASE_SOURCE_CLOSURE_FAILED", "The bound source closure did not pass.");
    }
    const metadata = Object.fromEntries(
      result.output.trim().split(/\r?\n/u).map((line) => {
        const separator = line.indexOf("=");
        return separator < 1 ? [line, ""] : [line.slice(0, separator), line.slice(separator + 1)];
      }),
    );
    if (metadata.BASE_COMMIT !== sourceIdentity.commit
      || metadata.HEAD_COMMIT !== sourceIdentity.commit
      || metadata.CHANGED_COUNT !== "0"
      || metadata.PRODUCTION_DEPENDENCY_DIGEST !== sourceIdentity.closureDigest) {
      throw releaseError(
        "RELEASE_SOURCE_CLOSURE_BINDING_INVALID",
        "The source-closure identity does not match the release plan.",
      );
    }
  } catch (error) {
    if (error?.code?.startsWith?.("RELEASE_SOURCE_CLOSURE_")) throw error;
    throw releaseError(
      "RELEASE_SOURCE_CLOSURE_FAILED",
      "The bound source closure could not be verified.",
      error,
    );
  }
}

function verifySourceTagBinding(sourceRoot, sourceIdentity) {
  const { tag, commit } = sourceIdentity;
  const reference = `refs/tags/${tag.name}`;
  const referenceResult = spawnSync(
    "git",
    ["show-ref", "--verify", "--hash", reference],
    { cwd: sourceRoot, encoding: "utf8", windowsHide: true },
  );
  if (referenceResult.status !== 0
    || String(referenceResult.stdout || "").trim() !== tag.objectId) {
    throw releaseError(
      "RELEASE_SOURCE_TAG_BINDING_INVALID",
      "The release source tag reference does not match the release plan.",
    );
  }
  const typeResult = spawnSync(
    "git",
    ["cat-file", "-t", tag.objectId],
    { cwd: sourceRoot, encoding: "utf8", windowsHide: true },
  );
  if (typeResult.status !== 0 || String(typeResult.stdout || "").trim() !== "tag") {
    throw releaseError(
      "RELEASE_SOURCE_TAG_BINDING_INVALID",
      "The release source tag must be an annotated tag object.",
    );
  }
  const tagResult = spawnSync(
    "git",
    ["cat-file", "-p", tag.objectId],
    { cwd: sourceRoot, encoding: "utf8", windowsHide: true },
  );
  const header = tagResult.status === 0
    ? String(tagResult.stdout || "").split(/\r?\n/u).slice(0, 3)
    : [];
  if (header.length !== 3
    || header[0] !== `object ${commit}`
    || header[1] !== "type commit"
    || header[2] !== `tag ${tag.name}`) {
    throw releaseError(
      "RELEASE_SOURCE_TAG_BINDING_INVALID",
      "The annotated release tag object does not bind the fixed commit.",
    );
  }
  const targetResult = spawnSync(
    "git",
    ["rev-parse", `${reference}^{}`],
    { cwd: sourceRoot, encoding: "utf8", windowsHide: true },
  );
  if (targetResult.status !== 0
    || String(targetResult.stdout || "").trim() !== commit
    || tag.targetCommit !== commit) {
    throw releaseError(
      "RELEASE_SOURCE_TAG_BINDING_INVALID",
      "The annotated release tag target does not match the fixed commit.",
    );
  }
}

async function readFileInput(root, input, requireTrackedSource) {
  if (requireTrackedSource) verifyTrackedSourceFile(root, input.sourcePath);
  const sourcePath = await resolveRegularInput(root, input.sourcePath);
  const bytes = await fs.readFile(sourcePath);
  const observedDigest = sha256(bytes);
  if (observedDigest !== input.sha256) {
    throw releaseError(
      "RELEASE_INPUT_DIGEST_DRIFT",
      `Input digest drifted: ${input.id}`,
    );
  }
  return Object.freeze({
    path: input.targetPath,
    bytes,
    sha256: observedDigest,
    size: bytes.length,
    sourceId: input.id,
    role: input.role,
  });
}

async function readTreeInput(root, input, requireTrackedSource) {
  const treeRoot = await resolveRealDirectory(root, input.sourcePath);
  const files = [];
  await collectTreeFiles(treeRoot, "", files);
  if (files.length < 1) {
    throw releaseError("RELEASE_TREE_EMPTY", `Release tree is empty: ${input.id}`);
  }
  if (requireTrackedSource) {
    for (const file of files) {
      verifyTrackedSourceFile(root, `${input.sourcePath}/${file.relativePath}`);
    }
  }
  files.sort((left, right) => comparePathBytes(left.relativePath, right.relativePath));
  const observedTreeDigest = sha256(canonicalJson(files.map(({ relativePath, sha256: digest, size }) => ({
    path: relativePath,
    sha256: digest,
    size,
  }))));
  if (observedTreeDigest !== input.treeDigest) {
    throw releaseError("RELEASE_TREE_DIGEST_DRIFT", `Release tree drifted: ${input.id}`);
  }
  return files.map(({ relativePath, bytes, sha256: digest, size }) => Object.freeze({
    path: `${input.targetPath}/${relativePath}`,
    bytes,
    sha256: digest,
    size,
    sourceId: `${input.id}:${relativePath}`,
    role: input.role,
  }));
}

function verifyTrackedSourceFile(sourceRoot, relativePath) {
  const listed = spawnSync(
    "git",
    ["ls-files", "--stage", "-z", "--", relativePath],
    { cwd: sourceRoot, encoding: "buffer", windowsHide: true },
  );
  if (listed.status !== 0 || !Buffer.isBuffer(listed.stdout) || listed.stdout.length === 0) {
    throw releaseError(
      "RELEASE_SOURCE_INPUT_UNTRACKED",
      "A release source input is not tracked by the fixed commit.",
    );
  }
  const records = listed.stdout.toString("utf8").split("\0").filter(Boolean);
  if (records.length !== 1) {
    throw releaseError(
      "RELEASE_SOURCE_INPUT_UNTRACKED",
      "A release source input is not uniquely tracked by the fixed commit.",
    );
  }
  const tab = records[0].indexOf("\t");
  const metadata = tab < 0 ? [] : records[0].slice(0, tab).split(" ");
  const trackedPath = tab < 0 ? "" : records[0].slice(tab + 1).replaceAll("\\", "/");
  const [, objectId, stage] = metadata;
  if (trackedPath !== relativePath || stage !== "0" || !GIT_OBJECT_PATTERN.test(objectId || "")) {
    throw releaseError(
      "RELEASE_SOURCE_INPUT_UNTRACKED",
      "A release source input is not uniquely tracked by the fixed commit.",
    );
  }
  const observed = spawnSync(
    "git",
    ["hash-object", `--path=${relativePath}`, "--", relativePath],
    { cwd: sourceRoot, encoding: "utf8", windowsHide: true },
  );
  if (observed.status !== 0 || observed.stdout.trim() !== objectId) {
    throw releaseError(
      "RELEASE_SOURCE_INPUT_DRIFT",
      "A release source input differs from the fixed commit.",
    );
  }
}

async function resolveRealDirectory(root, relativePath) {
  const resolved = path.resolve(root, ...relativePath.split("/"));
  if (!isStrictlyInside(root, resolved)) {
    throw releaseError("RELEASE_INPUT_PATH_UNSAFE", "Release tree escaped its root.");
  }
  let stats;
  try {
    stats = await fs.lstat(resolved);
  } catch (error) {
    throw releaseError("RELEASE_INPUT_MISSING", `Release tree is unavailable: ${relativePath}`, error);
  }
  if (!stats.isDirectory() || stats.isSymbolicLink()) {
    throw releaseError("RELEASE_INPUT_PATH_UNSAFE", `Release tree is not a real directory: ${relativePath}`);
  }
  const canonical = await fs.realpath(resolved);
  if (!pathsEqual(canonical, resolved) || !isStrictlyInside(root, canonical)) {
    throw releaseError("RELEASE_INPUT_PATH_UNSAFE", `Release tree traversed a link: ${relativePath}`);
  }
  return canonical;
}

async function collectTreeFiles(directory, relativeDirectory, files) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  entries.sort((left, right) => left.name.localeCompare(right.name, "en"));
  for (const entry of entries) {
    const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
    normalizeRelativePath(relativePath, "tree path");
    const absolutePath = path.join(directory, entry.name);
    const stats = await fs.lstat(absolutePath);
    if (stats.isSymbolicLink() || entry.isSymbolicLink()) {
      throw releaseError("RELEASE_INPUT_PATH_UNSAFE", `Release tree contains a link: ${relativePath}`);
    }
    const canonical = await fs.realpath(absolutePath);
    if (!pathsEqual(canonical, absolutePath)) {
      throw releaseError("RELEASE_INPUT_PATH_UNSAFE", `Release tree traversed a link: ${relativePath}`);
    }
    if (stats.isDirectory() && entry.isDirectory()) {
      await collectTreeFiles(absolutePath, relativePath, files);
      continue;
    }
    if (!stats.isFile() || !entry.isFile()) {
      throw releaseError("RELEASE_INPUT_PATH_UNSAFE", `Release tree contains a non-file entry: ${relativePath}`);
    }
    if (stats.nlink !== 1) {
      throw releaseError("RELEASE_INPUT_PATH_UNSAFE", "Release tree contains a hard link.");
    }
    const bytes = await fs.readFile(absolutePath);
    files.push(Object.freeze({
      relativePath,
      bytes,
      sha256: sha256(bytes),
      size: bytes.length,
    }));
  }
}

async function inspectRoot(value, kind) {
  const root = requireAbsolutePath(value, `${kind}_ROOT`);
  let stats;
  try {
    stats = await fs.lstat(root);
  } catch (error) {
    throw releaseError(`RELEASE_${kind}_ROOT_INVALID`, `${kind.toLowerCase()} root is unavailable.`, error);
  }
  if (!stats.isDirectory() || stats.isSymbolicLink()) {
    throw releaseError(`RELEASE_${kind}_ROOT_INVALID`, `${kind.toLowerCase()} root must be a real directory.`);
  }
  const canonical = await fs.realpath(root);
  if (!pathsEqual(canonical, root)) {
    throw releaseError(`RELEASE_${kind}_ROOT_INVALID`, `${kind.toLowerCase()} root must not traverse a link.`);
  }
  return canonical;
}

async function resolveRegularInput(root, relativePath) {
  const resolved = path.resolve(root, ...relativePath.split("/"));
  if (!isStrictlyInside(root, resolved)) {
    throw releaseError("RELEASE_INPUT_PATH_UNSAFE", "Release input escaped its root.");
  }
  let stats;
  try {
    stats = await fs.lstat(resolved);
  } catch (error) {
    throw releaseError("RELEASE_INPUT_MISSING", `Release input is unavailable: ${relativePath}`, error);
  }
  if (!stats.isFile() || stats.isSymbolicLink() || stats.nlink !== 1) {
    throw releaseError("RELEASE_INPUT_PATH_UNSAFE", `Release input is not a regular file: ${relativePath}`);
  }
  const canonical = await fs.realpath(resolved);
  if (!pathsEqual(canonical, resolved) || !isStrictlyInside(root, canonical)) {
    throw releaseError("RELEASE_INPUT_PATH_UNSAFE", `Release input traversed a link: ${relativePath}`);
  }
  return canonical;
}

async function assertNewOutputRoot(root) {
  try {
    await fs.lstat(root);
    throw releaseError("RELEASE_OUTPUT_ROOT_EXISTS", "Output root must not already exist.");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  const parent = path.dirname(root);
  const parentStats = await fs.lstat(parent);
  if (!parentStats.isDirectory() || parentStats.isSymbolicLink()) {
    throw releaseError("RELEASE_OUTPUT_ROOT_INVALID", "Output parent must be a real directory.");
  }
  const canonicalParent = await fs.realpath(parent);
  if (!pathsEqual(canonicalParent, parent)) {
    throw releaseError("RELEASE_OUTPUT_ROOT_INVALID", "Output parent must not traverse a link.");
  }
  const verifiedParentStats = await fs.lstat(parent);
  if (!verifiedParentStats.isDirectory()
    || verifiedParentStats.isSymbolicLink()
    || !sameDirectoryIdentity(verifiedParentStats, parentStats)) {
    throw releaseError("RELEASE_OUTPUT_ROOT_INVALID", "Output parent identity drifted.");
  }
  return Object.freeze({
    path: canonicalParent,
    identity: Object.freeze({ dev: verifiedParentStats.dev, ino: verifiedParentStats.ino }),
  });
}

function normalizeRelativePath(value, name) {
  if (typeof value !== "string" || !value || value.includes("\\") || path.posix.isAbsolute(value)) {
    throw releaseError("RELEASE_PLAN_INVALID", `${name} must be a canonical POSIX relative path.`);
  }
  if (Buffer.byteLength(value, "utf8") > MAX_LOGICAL_PATH_BYTES
    || WINDOWS_FORBIDDEN_PATH_CHARACTER_PATTERN.test(value)) {
    throw releaseError("RELEASE_PLAN_INVALID", `${name} contains an unsafe Windows path value.`);
  }
  const segments = value.split("/");
  if (segments.some((segment) => {
    const folded = segment.toLowerCase();
    return !segment
      || segment === "."
      || segment === ".."
      || segment.length > MAX_PATH_SEGMENT_LENGTH
      || /[ .]$/u.test(segment)
      || WINDOWS_DEVICE_SEGMENT_PATTERN.test(segment)
      || folded === "globalroot"
      || folded.startsWith("globalroot.");
  })) {
    throw releaseError("RELEASE_PLAN_INVALID", `${name} contains an unsafe segment.`);
  }
  if (segments.join("/") !== value) {
    throw releaseError("RELEASE_PLAN_INVALID", `${name} is not canonical.`);
  }
  return value;
}

function windowsPathKey(value) {
  return value.normalize("NFC").toLowerCase();
}

function compareEntryPaths(left, right) {
  return comparePathBytes(left.path, right.path);
}

function comparePathBytes(left, right) {
  return Buffer.compare(Buffer.from(left, "utf8"), Buffer.from(right, "utf8"));
}

function requireAbsolutePath(value, name) {
  if (typeof value !== "string" || !value.trim() || !path.isAbsolute(value)) {
    throw releaseError(`RELEASE_${name}_INVALID`, `${name.toLowerCase()} must be absolute.`);
  }
  if (isUnsafeAbsolutePath(value)) {
    throw releaseError(
      `RELEASE_${name}_INVALID`,
      `${name.toLowerCase()} contains an unsafe Windows path value.`,
    );
  }
  return path.resolve(value);
}

function isUnsafeAbsolutePath(value) {
  if (value !== value.normalize("NFC") || /[\p{Cc}<>"|?*]/u.test(value)) return true;
  const windowsPath = value.replaceAll("/", "\\");
  if (/^\\\\[?.]\\/u.test(windowsPath)) return true;
  const drivePrefixLength = /^[A-Za-z]:\\/u.test(windowsPath) ? 2 : 0;
  if (windowsPath.slice(drivePrefixLength).includes(":")) return true;
  return windowsPath.split("\\").some((segment, index) => {
    if (!segment || (index === 0 && /^[A-Za-z]:$/u.test(segment))) return false;
    const folded = segment.toLowerCase();
    return /[ .]$/u.test(segment)
      || WINDOWS_DEVICE_SEGMENT_PATTERN.test(segment)
      || folded === "globalroot"
      || folded.startsWith("globalroot.");
  });
}

function isStrictlyInside(root, candidate) {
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

function assertDisjointReleasePaths({ sourceRoot, runtimeRoot, manifestPath, outputRoot }) {
  const pairs = [
    [sourceRoot, runtimeRoot],
    [sourceRoot, manifestPath],
    [sourceRoot, outputRoot],
    [runtimeRoot, manifestPath],
    [runtimeRoot, outputRoot],
    [manifestPath, outputRoot],
  ];
  if (pairs.some(([left, right]) => pathsOverlap(left, right))) {
    throw releaseError(
      "RELEASE_PATH_OVERLAP",
      "Release source, runtime, manifest, and output paths must be disjoint.",
    );
  }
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

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function releaseError(code, message, cause) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.code = code;
  return error;
}

function parseArguments(argv) {
  const [command, ...rest] = argv;
  const commandOptions = {
    build: ["source-root", "runtime-root", "manifest", "manifest-sha256", "output-root"],
    verify: ["archive", "checksum", "receipt"],
  };
  if (!Object.hasOwn(commandOptions, command)) {
    throw releaseError("RELEASE_COMMAND_INVALID", "The release command is invalid.");
  }
  const values = {};
  for (let index = 0; index < rest.length; index += 2) {
    const option = rest[index];
    const value = rest[index + 1];
    if (!option?.startsWith("--") || value === undefined || value.startsWith("--")) {
      throw releaseError("RELEASE_ARGUMENT_INVALID", "Release arguments must be option/value pairs.");
    }
    const key = option.slice(2);
    if (!new Set(commandOptions[command]).has(key)
      || Object.hasOwn(values, key)) {
      throw releaseError("RELEASE_ARGUMENT_INVALID", `Unsupported or duplicate option: ${option}`);
    }
    values[key] = value;
  }
  for (const key of commandOptions[command]) {
    if (!values[key]) throw releaseError("RELEASE_ARGUMENT_INVALID", `Missing option: --${key}`);
  }
  if (command === "verify") {
    return {
      command,
      archivePath: values.archive,
      checksumPath: values.checksum,
      receiptPath: values.receipt,
    };
  }
  return {
    command,
    sourceRoot: values["source-root"],
    runtimeRoot: values["runtime-root"],
    manifestPath: values.manifest,
    manifestSha256: values["manifest-sha256"],
    outputRoot: values["output-root"],
  };
}

async function main() {
  const requestedCommand = process.argv[2];
  const outputPrefix = requestedCommand === "verify"
    ? "INTRANET_RELEASE_VERIFY"
    : "INTRANET_RELEASE_BUILD";
  try {
    const parsed = parseArguments(process.argv.slice(2));
    if (parsed.command === "build") {
      const result = await buildRelease(parsed);
      process.stdout.write([
        "INTRANET_RELEASE_BUILD=PASS",
        `RELEASE_DIGEST=${result.releaseDigest}`,
        `ARCHIVE_SHA256=${result.archiveSha256}`,
        `ARCHIVE_PATH=${result.archivePath}`,
        "",
      ].join("\n"));
      return;
    }
    const result = await verifyReleaseArtifacts(parsed);
    process.stdout.write([
      "INTRANET_RELEASE_VERIFY=PASS",
      `RELEASE_DIGEST=${result.releaseDigest}`,
      `ARCHIVE_SHA256=${result.archiveSha256}`,
      "",
    ].join("\n"));
  } catch (error) {
    process.stdout.write([
      `${outputPrefix}=FAIL`,
      `CODE=${error?.code || "RELEASE_BUILD_FAILED"}`,
      `ERROR=${String(error?.message || "Release build failed.").replace(/[\r\n]+/g, " ")}`,
      "",
    ].join("\n"));
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
