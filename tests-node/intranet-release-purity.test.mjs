import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  IntranetReleasePurityError,
  verifyIntranetReleasePurity,
} from "../scripts/intranet-release-purity.mjs";

const verifierPath = fileURLToPath(
  new URL("../scripts/intranet-release-purity.mjs", import.meta.url),
);
const vendorExceptionManifestPath = fileURLToPath(
  new URL("../release/vendor-exceptions.json", import.meta.url),
);
const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));
const windowsJobRunnerCarrierPath = fileURLToPath(
  new URL("../config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex", import.meta.url),
);
const IMMUTABLE_RC32_COMMIT = "205a085568c511e3d127b84a3e9ed110d4bc925e";

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function expectedPayloadDigest(entries) {
  const closure = entries
    .map((entry) => ({
      path: entry.path,
      sha256: sha256(entry.bytes),
      size: entry.bytes.length,
      role: entry.role,
      sourceId: entry.sourceId,
    }))
    .sort((left, right) => Buffer.compare(Buffer.from(left.path), Buffer.from(right.path)));
  return sha256(Buffer.from(JSON.stringify(closure), "utf8"));
}

async function collectRuntimePlaywrightEntries(
  directory = fileURLToPath(new URL("../node_modules/playwright/", import.meta.url)),
  relativeDirectory = "",
  result = [],
) {
  const currentDirectory = relativeDirectory
    ? path.join(directory, ...relativeDirectory.split("/"))
    : directory;
  const children = await readdir(currentDirectory, { withFileTypes: true });
  children.sort((left, right) => Buffer.compare(Buffer.from(left.name), Buffer.from(right.name)));
  for (const child of children) {
    const relativePath = relativeDirectory ? `${relativeDirectory}/${child.name}` : child.name;
    if (child.isDirectory()) {
      await collectRuntimePlaywrightEntries(directory, relativePath, result);
      continue;
    }
    result.push({
      path: `node_modules/playwright/${relativePath}`,
      bytes: await readFile(path.join(currentDirectory, child.name)),
      role: "runtime-npm-package",
      sourceId: `runtime-playwright:${relativePath}`,
    });
  }
  return result;
}

async function vendorExceptionManifestEntry() {
  return {
    path: "release/vendor-exceptions.json",
    bytes: await readFile(vendorExceptionManifestPath),
    role: "dependency-manifest",
    sourceId: "release-vendor-exceptions",
  };
}

function readImmutableRc32File(relativePath) {
  const result = spawnSync("git", ["show", `${IMMUTABLE_RC32_COMMIT}:${relativePath}`], {
    cwd: repositoryRoot,
    encoding: null,
    windowsHide: true,
  });
  assert.equal(result.status, 0, String(result.stderr || ""));
  return result.stdout;
}

async function importImmutableRc32Verifier(t) {
  const isolatedRoot = await mkdtemp(path.join(os.tmpdir(), "intra-purity-rc32-"));
  t.after(() => rm(isolatedRoot, { recursive: true, force: true }));
  const scriptsRoot = path.join(isolatedRoot, "scripts");
  const releaseRoot = path.join(isolatedRoot, "release");
  await Promise.all([
    mkdir(scriptsRoot, { recursive: true }),
    mkdir(releaseRoot, { recursive: true }),
  ]);
  const immutableVerifierPath = path.join(scriptsRoot, "intranet-release-purity.mjs");
  await Promise.all([
    writeFile(
      immutableVerifierPath,
      readImmutableRc32File("scripts/intranet-release-purity.mjs"),
    ),
    writeFile(
      path.join(releaseRoot, "vendor-exceptions.json"),
      readImmutableRc32File("release/vendor-exceptions.json"),
    ),
  ]);
  return import(`${pathToFileURL(immutableVerifierPath).href}?rc32=${Date.now()}`);
}

test("the deployable verifier and manifest run from an isolated directory without node_modules", async (t) => {
  const isolatedRoot = await mkdtemp(path.join(os.tmpdir(), "intra-purity-isolated-"));
  t.after(() => rm(isolatedRoot, { recursive: true, force: true }));
  const isolatedScripts = path.join(isolatedRoot, "scripts");
  const isolatedRelease = path.join(isolatedRoot, "release");
  await mkdir(isolatedScripts, { recursive: true });
  await mkdir(isolatedRelease, { recursive: true });
  const isolatedVerifierPath = path.join(isolatedScripts, "intranet-release-purity.mjs");
  await copyFile(verifierPath, isolatedVerifierPath);
  await copyFile(
    vendorExceptionManifestPath,
    path.join(isolatedRelease, "vendor-exceptions.json"),
  );
  const isolated = await import(`${pathToFileURL(isolatedVerifierPath).href}?isolated=${Date.now()}`);
  const receipt = isolated.verifyIntranetReleasePurity([{
    path: "docs/README.md",
    bytes: Buffer.from("Neutral operator guidance.\n", "utf8"),
    role: "operator-doc",
    sourceId: "doc-readme",
  }]);
  assert.equal(receipt.status, "PASS");
  assert.equal(receipt.exceptionCount, 2);
});

test("verification is rejected when the vendor exception manifest is absent", async (t) => {
  const isolatedRoot = await mkdtemp(path.join(os.tmpdir(), "intra-purity-no-vendor-manifest-"));
  t.after(() => rm(isolatedRoot, { recursive: true, force: true }));
  const isolatedScripts = path.join(isolatedRoot, "scripts");
  await mkdir(isolatedScripts, { recursive: true });
  const isolatedVerifierPath = path.join(isolatedScripts, "intranet-release-purity.mjs");
  await copyFile(verifierPath, isolatedVerifierPath);
  const isolated = await import(`${pathToFileURL(isolatedVerifierPath).href}?missing=${Date.now()}`);

  assert.throws(
    () => isolated.verifyIntranetReleasePurity([{
      path: "docs/README.md",
      bytes: Buffer.from("Neutral operator guidance.\n", "utf8"),
      role: "operator-doc",
      sourceId: "doc-readme",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "VENDOR_EXCEPTION_MANIFEST_INVALID",
      ]);
      return true;
    },
  );
});

test("runtime Codex exceptions require the exact manifest payload entry", async () => {
  const entries = await collectRuntimePlaywrightEntries();
  const exactManifestEntry = await vendorExceptionManifestEntry();
  for (const payloadEntries of [
    entries,
    [...entries, { ...exactManifestEntry, path: "release/vendor-exceptions-copy.json" }],
    [...entries, { ...exactManifestEntry, role: "product-asset" }],
    [...entries, { ...exactManifestEntry, sourceId: "release-vendor-exceptions-copy" }],
  ]) {
    assert.throws(
      () => verifyIntranetReleasePurity(payloadEntries),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [
          "VENDOR_EXCEPTION_PAYLOAD_ENTRY_MISSING",
        ]);
        return true;
      },
    );
  }
});

test("the two exact Playwright 1.61.0 Codex vendor texts produce a bound receipt", async () => {
  const runtimeEntries = await collectRuntimePlaywrightEntries();
  const treeClosure = runtimeEntries.map((entry) => ({
    path: entry.path.slice("node_modules/playwright/".length),
    sha256: sha256(entry.bytes),
    size: entry.bytes.length,
  }));
  assert.equal(
    sha256(Buffer.from(JSON.stringify(treeClosure), "utf8")),
    "a9a2509d8c9a3e2dd3d1ded24ac8804456794cdd748e14f0188aecc40f6b942d",
  );

  const entries = [...runtimeEntries, await vendorExceptionManifestEntry()];
  const receipt = verifyIntranetReleasePurity(entries);
  assert.equal(receipt.status, "PASS");
  assert.equal(receipt.exceptionCount, 2);
  assert.equal(
    receipt.vendorExceptionDigest,
    "2baa505e079f7078ca201d68b7f2a595a962d2dccc11814543491dcbca4003a8",
  );
});

test("any vendor exception binding drift or additional exception is rejected", async (t) => {
  const entries = await collectRuntimePlaywrightEntries();
  const baseline = JSON.parse(await readFile(vendorExceptionManifestPath, "utf8"));
  const driftCases = [
    ["path", (manifest) => { manifest.exceptions[0].path += ".drift"; }],
    ["sha256", (manifest) => { manifest.exceptions[0].sha256 = "0".repeat(64); }],
    ["size", (manifest) => { manifest.exceptions[0].size += 1; }],
    ["count", (manifest) => { manifest.exceptions[0].count += 1; }],
    ["version", (manifest) => { manifest.package.version = "1.61.1"; }],
    ["treeDigest", (manifest) => { manifest.package.treeDigest.value = "0".repeat(64); }],
    ["sourceId", (manifest) => { manifest.exceptions[0].sourceId += "-drift"; }],
    ["role", (manifest) => { manifest.exceptions[0].role = "product-module"; }],
    ["additional exception", (manifest) => { manifest.exceptions.push({ ...manifest.exceptions[0] }); }],
    ["additional field", (manifest) => { manifest.unreviewed = true; }],
  ];

  for (const [label, mutate] of driftCases) {
    const manifest = structuredClone(baseline);
    mutate(manifest);
    const isolatedRoot = await mkdtemp(path.join(os.tmpdir(), "intra-purity-vendor-drift-"));
    t.after(() => rm(isolatedRoot, { recursive: true, force: true }));
    const scriptsDirectory = path.join(isolatedRoot, "scripts");
    const releaseDirectory = path.join(isolatedRoot, "release");
    await mkdir(scriptsDirectory, { recursive: true });
    await mkdir(releaseDirectory, { recursive: true });
    const isolatedVerifierPath = path.join(scriptsDirectory, "intranet-release-purity.mjs");
    await copyFile(verifierPath, isolatedVerifierPath);
    await writeFile(
      path.join(releaseDirectory, "vendor-exceptions.json"),
      `${JSON.stringify(manifest, null, 2)}\n`,
      "utf8",
    );
    const isolated = await import(
      `${pathToFileURL(isolatedVerifierPath).href}?drift=${encodeURIComponent(label)}-${Date.now()}`,
    );

    assert.throws(
      () => isolated.verifyIntranetReleasePurity(entries),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [
          "VENDOR_EXCEPTION_MANIFEST_INVALID",
        ]);
        assert.equal(JSON.stringify(error.violations).includes("drift"), false);
        return true;
      },
      label,
    );
  }
});

test("a vendor exception requires the exact Playwright 1.61.0 package tree", async () => {
  const baseline = await collectRuntimePlaywrightEntries();
  const manifestEntry = await vendorExceptionManifestEntry();
  const versionDrift = [...baseline.map((entry) => ({ ...entry })), manifestEntry];
  const packageIndex = versionDrift.findIndex((entry) => (
    entry.path === "node_modules/playwright/package.json"
  ));
  const packageManifest = JSON.parse(versionDrift[packageIndex].bytes.toString("utf8"));
  packageManifest.version = "1.61.1";
  versionDrift[packageIndex].bytes = Buffer.from(`${JSON.stringify(packageManifest, null, 2)}\n`, "utf8");

  const treeDrift = [...baseline.map((entry) => ({ ...entry })), manifestEntry];
  const readmeIndex = treeDrift.findIndex((entry) => (
    entry.path === "node_modules/playwright/README.md"
  ));
  treeDrift[readmeIndex].bytes = Buffer.concat([
    treeDrift[readmeIndex].bytes,
    Buffer.from("\nupstream drift\n", "utf8"),
  ]);

  for (const entries of [versionDrift, treeDrift]) {
    assert.throws(
      () => verifyIntranetReleasePurity(entries),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [
          "VENDOR_EXCEPTION_RUNTIME_BINDING_INVALID",
        ]);
        return true;
      },
    );
  }
});

test("runtime packages cannot borrow the Codex exception for Jira, JQL, Atlassian, or ChatGPT", () => {
  for (const forbiddenTerm of ["Jira", "JQL", "Atlassian", "ChatGPT"]) {
    assert.throws(
      () => verifyIntranetReleasePurity([{
        path: "node_modules/playwright/lib/vendor-note.js",
        bytes: Buffer.from(`const vendor = ${JSON.stringify(forbiddenTerm)};\n`, "utf8"),
        role: "runtime-npm-package",
        sourceId: "runtime-playwright:lib/vendor-note.js",
      }]),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [
          "RUNTIME_DOMAIN_CONTENT_FORBIDDEN",
        ]);
        assert.equal(JSON.stringify(error.violations).includes(forbiddenTerm), false);
        return true;
      },
    );
  }
});

test("the exact packaged verifier self-entry is scanned structurally and included in its own receipt", async () => {
  const bytes = await readFile(verifierPath);
  const exactEntry = {
    path: "scripts/intranet-release-purity.mjs",
    bytes,
    role: "lifecycle-bootstrap",
    sourceId: "release-purity-verifier",
  };
  const receipt = verifyIntranetReleasePurity([exactEntry]);
  assert.equal(receipt.status, "PASS");
  assert.equal(receipt.entryCount, 1);
  assert.equal(receipt.payloadDigest, expectedPayloadDigest([exactEntry]));

  for (const driftedEntry of [
    { ...exactEntry, path: "scripts/intranet-release-purity-copy.mjs" },
    { ...exactEntry, role: "product-module" },
    { ...exactEntry, sourceId: "release-purity-verifier-copy" },
  ]) {
    assert.throws(
      () => verifyIntranetReleasePurity([driftedEntry]),
      (error) => error.code === "RELEASE_PURITY_REJECTED",
    );
  }
});

test("reviewed OpenCode assets and third-party legal text produce one deterministic purity receipt", () => {
  const entries = [
    {
      path: "config/intranet-opencode/opencode.json.template",
      bytes: Buffer.from('{"provider":"${OPENCODE_PROVIDER}"}\n', "utf8"),
      role: "configuration-template",
      sourceId: "asset-opencode-template",
    },
    {
      path: "config/intranet-opencode/prompts/playwright-test-planner.md",
      bytes: Buffer.from("# Reviewed OpenCode planner prompt\n", "utf8"),
      role: "product-asset",
      sourceId: "asset-planner-prompt",
    },
    {
      path: "LICENSES/nodejs-24.14.1/LICENSE",
      bytes: Buffer.from(
        "Third-party legal history may mention Jira, JQL, Atlassian, mock, defect, demo, DemoBank, courseware, or academic-English.\n",
        "utf8",
      ),
      role: "third-party-license-supplement",
      sourceId: "node-license",
    },
  ];

  const receipt = verifyIntranetReleasePurity(entries);
  const reorderedReceipt = verifyIntranetReleasePurity([...entries].reverse());

  assert.deepEqual(receipt, reorderedReceipt);
  assert.deepEqual(receipt, {
    schemaVersion: "intranet-release-purity-receipt.v1",
    status: "PASS",
    entryCount: 3,
    totalBytes: entries.reduce((total, entry) => total + entry.bytes.length, 0),
    roleCounts: {
      "configuration-template": 1,
      "product-asset": 1,
      "third-party-license-supplement": 1,
    },
    payloadDigest: expectedPayloadDigest(entries),
    exceptionCount: 2,
    vendorExceptionDigest: "2baa505e079f7078ca201d68b7f2a595a962d2dccc11814543491dcbca4003a8",
  });
  assert.equal(Object.isFrozen(receipt), true);
  assert.equal(Object.isFrozen(receipt.roleCounts), true);
});

test("an OpenCode executable is rejected with a stable content-free error", () => {
  const sentinel = "SECRET-SENTINEL-MUST-NOT-ECHO";

  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "runtime/opencode/opencode.exe",
      bytes: Buffer.from(sentinel, "utf8"),
      role: "runtime-node",
      sourceId: "runtime-opencode-binary",
    }]),
    (error) => {
      assert.equal(error instanceof IntranetReleasePurityError, true);
      assert.equal(error.code, "RELEASE_PURITY_REJECTED");
      assert.equal(error.message, "Release payload failed the purity contract.");
      assert.equal(Object.isFrozen(error.violations), true);
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "OPENCODE_PAYLOAD_FORBIDDEN",
      ]);
      assert.match(error.violations[0].entryId, /^[a-f0-9]{16}$/u);
      assert.doesNotMatch(
        JSON.stringify({ message: error.message, violations: error.violations }),
        new RegExp(`${sentinel}|opencode\\.exe`, "iu"),
      );
      return true;
    },
  );
});

test("an OpenCode package cannot hide behind a third-party runtime role", () => {
  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "node_modules/@opencode-ai/sdk/package.json",
      bytes: Buffer.from('{"name":"@opencode-ai/sdk"}\n', "utf8"),
      role: "runtime-npm-package",
      sourceId: "runtime-opencode-sdk:package.json",
    }]),
    (error) => {
      assert.equal(error.code, "RELEASE_PURITY_REJECTED");
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "OPENCODE_PAYLOAD_FORBIDDEN",
      ]);
      return true;
    },
  );
});

test("OpenCode authentication and state files remain excluded from reviewed configuration", () => {
  assert.throws(
    () => verifyIntranetReleasePurity([
      {
        path: "config/intranet-opencode/auth.json",
        bytes: Buffer.from("{}\n", "utf8"),
        role: "configuration-template",
        sourceId: "asset-opencode-auth",
      },
      {
        path: ".opencode/state.db",
        bytes: Buffer.from("state\n", "utf8"),
        role: "product-asset",
        sourceId: "asset-opencode-state",
      },
    ]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "OPENCODE_PAYLOAD_FORBIDDEN",
        "OPENCODE_PAYLOAD_FORBIDDEN",
      ]);
      return true;
    },
  );
});

test("user and report residue is rejected before it can enter a release", () => {
  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "var/users/alice/playwright-report/index.html",
      bytes: Buffer.from("private run output\n", "utf8"),
      role: "product-asset",
      sourceId: "copied-run-report",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "RESIDUE_PATH_FORBIDDEN",
      ]);
      return true;
    },
  );
});

test("product-authored state cannot be hidden under the reserved runtime root", () => {
  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "runtime/state.json",
      bytes: Buffer.from('{"clean":true}\n', "utf8"),
      role: "product-asset",
      sourceId: "copied-state",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "RESIDUE_PATH_FORBIDDEN",
      ]);
      return true;
    },
  );
});

test("the first-party Windows job runner carrier passes the normal product text scan", () => {
  const exactEntry = {
    path: "config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex",
    bytes: Buffer.from("4d5a00ff\n", "utf8"),
    role: "product-asset",
    sourceId: "asset-windows-job-runner-carrier",
  };

  const receipt = verifyIntranetReleasePurity([exactEntry]);

  assert.equal(receipt.status, "PASS");
  assert.equal(receipt.entryCount, 1);
});

test("a first-party Windows job runner PE is rejected by the normal product text scan", () => {
  const exactEntry = {
    path: "config/intranet-opencode/bin/intranet-windows-job-runner.exe",
    bytes: Buffer.from([0x4d, 0x5a, 0xff, 0x00]),
    role: "product-asset",
    sourceId: "asset-windows-job-runner-binary",
  };
  assert.throws(
    () => verifyIntranetReleasePurity([exactEntry]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "PRODUCT_TEXT_ENCODING_INVALID",
      ]);
      return true;
    },
  );
});

test("the current verifier preserves the immutable published rc32 carrier receipt contract", async (t) => {
  const immutable = await importImmutableRc32Verifier(t);
  const carrierBytes = await readFile(windowsJobRunnerCarrierPath);
  const carrierEntry = {
    path: "config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex",
    bytes: carrierBytes,
    role: "product-asset",
    sourceId: "asset-windows-job-runner-carrier",
  };

  assert.deepEqual(
    verifyIntranetReleasePurity([carrierEntry]),
    immutable.verifyIntranetReleasePurity([carrierEntry]),
  );

  const encoded = carrierBytes.toString("utf8");
  assert.match(encoded, /^(?:[a-f0-9]{2})+\n$/u);
  const rawEntry = {
    path: "config/intranet-opencode/bin/intranet-windows-job-runner.exe",
    bytes: Buffer.from(encoded.slice(0, -1), "hex"),
    role: "product-asset",
    sourceId: "asset-windows-job-runner-binary",
  };
  assert.equal(rawEntry.bytes.length, 18_944);
  for (const verifier of [verifyIntranetReleasePurity, immutable.verifyIntranetReleasePurity]) {
    assert.throws(
      () => verifier([rawEntry]),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [
          "PRODUCT_TEXT_ENCODING_INVALID",
        ]);
        return true;
      },
    );
  }
});

test("domain assets are rejected even when labeled as product assets", () => {
  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "web/demos/demobank-courseware.html",
      bytes: Buffer.from("neutral bytes\n", "utf8"),
      role: "product-asset",
      sourceId: "demo-courseware-screen",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "DOMAIN_PATH_FORBIDDEN",
      ]);
      return true;
    },
  );
});

test("invalid entry paths fail closed without reflecting attacker-controlled identity", () => {
  const sentinel = "SECRET-SENTINEL-IN-PATH";

  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: `../${sentinel}.env`,
      bytes: Buffer.from("private\n", "utf8"),
      role: "product-asset",
      sourceId: sentinel,
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "ENTRY_PATH_INVALID",
      ]);
      assert.doesNotMatch(JSON.stringify(error.violations), new RegExp(sentinel, "u"));
      return true;
    },
  );
});

test("a third-party runtime role cannot exempt a product-authored path", () => {
  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "web/assets/hidden-runtime.js",
      bytes: Buffer.from("export const value = 1;\n", "utf8"),
      role: "runtime-npm-package",
      sourceId: "runtime-playwright:hidden-runtime.js",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "RUNTIME_ROLE_SCOPE_INVALID",
      ]);
      return true;
    },
  );
});

test("fixed Playwright runtime files are not mistaken for generated trace or storage residue", () => {
  const receipt = verifyIntranetReleasePurity([
    {
      path: "node_modules/playwright-core/lib/tools/trace/SKILL.md",
      bytes: Buffer.from("Pinned third-party runtime documentation.\n", "utf8"),
      role: "runtime-npm-package",
      sourceId: "runtime-playwright-core:lib/tools/trace/SKILL.md",
    },
    {
      path: "node_modules/playwright-core/lib/tools/cli-client/skill/references/storage-state.md",
      bytes: Buffer.from("Pinned third-party runtime documentation.\n", "utf8"),
      role: "runtime-npm-package",
      sourceId: "runtime-playwright-core:lib/tools/cli-client/skill/references/storage-state.md",
    },
  ]);

  assert.equal(receipt.status, "PASS");
});

test("runtime roles cannot exempt environment, auth, or secret-state residue paths", () => {
  const sentinel = "SECRET-SENTINEL-RUNTIME-RESIDUE-MUST-NOT-ECHO";
  for (const entry of [
    {
      path: "node_modules/playwright/.env",
      role: "runtime-npm-package",
      sourceId: "runtime-playwright:.env",
    },
    {
      path: "runtime/playwright-browsers/chromium_headless_shell-1228/auth/session.json",
      role: "runtime-browser",
      sourceId: "runtime-browser:auth/session.json",
    },
    {
      path: "runtime/node/secret-state.json",
      role: "runtime-node",
      sourceId: "runtime-node",
    },
  ]) {
    assert.throws(
      () => verifyIntranetReleasePurity([{
        ...entry,
        bytes: Buffer.from(sentinel, "utf8"),
      }]),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [
          "RESIDUE_PATH_FORBIDDEN",
        ]);
        assert.doesNotMatch(
          JSON.stringify({ message: error.message, violations: error.violations }),
          new RegExp(sentinel, "u"),
        );
        assert.equal(JSON.stringify(error.violations).includes(entry.path), false);
        return true;
      },
    );
  }
});

test("runtime package content cannot exempt a secret sentinel on an otherwise valid path", () => {
  const sentinel = "SECRET-SENTINEL-RUNTIME-MUST-NOT-ECHO";
  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "node_modules/playwright/lib/leak.txt",
      bytes: Buffer.from(sentinel, "utf8"),
      role: "runtime-npm-package",
      sourceId: "runtime-playwright:lib/leak.txt",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "SECRET_CONTENT_FORBIDDEN",
      ]);
      assert.equal(JSON.stringify(error.violations).includes(sentinel), false);
      return true;
    },
  );
});

test("binary third-party runtime ignores credential-shaped URL literals without weakening secret scans", () => {
  const binaryPrefix = Buffer.from([0x4d, 0x5a, 0x00, 0x90]);
  const browserEntry = {
    path: "runtime/playwright-browsers/chromium_headless_shell-1228/chrome-headless-shell-win64/chrome-headless-shell.exe",
    role: "runtime-browser",
    sourceId: "runtime-browser-chromium:chrome-headless-shell-win64/chrome-headless-shell.exe",
  };
  const receipt = verifyIntranetReleasePurity([{
    ...browserEntry,
    bytes: Buffer.concat([
      binaryPrefix,
      Buffer.from("http://example:example@example.invalid", "ascii"),
    ]),
  }]);

  assert.equal(receipt.status, "PASS");

  assert.throws(
    () => verifyIntranetReleasePurity([{
      ...browserEntry,
      bytes: Buffer.concat([
        binaryPrefix,
        Buffer.from("SECRET-SENTINEL-BINARY-RUNTIME-MUST-NOT-ECHO", "ascii"),
      ]),
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "SECRET_CONTENT_FORBIDDEN",
      ]);
      return true;
    },
  );

  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "node_modules/playwright/lib/runtime.js",
      bytes: Buffer.from("const endpoint = 'http://example:example@example.invalid';\n", "utf8"),
      role: "runtime-npm-package",
      sourceId: "runtime-playwright:lib/runtime.js",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "SECRET_CONTENT_FORBIDDEN",
      ]);
      return true;
    },
  );
});

test("product-authored full text cannot carry excluded domain material", () => {
  const forbiddenText = "Install the Jira JQL demo with a DemoBank defect courseware fixture.";

  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "docs/INSTALLATION.zh-CN.md",
      bytes: Buffer.from(`${forbiddenText}\n`, "utf8"),
      role: "operator-doc",
      sourceId: "doc-installation",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "DOMAIN_CONTENT_FORBIDDEN",
      ]);
      assert.doesNotMatch(JSON.stringify(error.violations), new RegExp(forbiddenText, "u"));
      return true;
    },
  );
});

test("product-authored text cannot present Codex or ChatGPT as a product host", () => {
  for (const forbiddenHost of ["Codex", "ChatGPT"]) {
    assert.throws(
      () => verifyIntranetReleasePurity([{
        path: "docs/INSTALLATION.zh-CN.md",
        bytes: Buffer.from(`Run this product through ${forbiddenHost}.\n`, "utf8"),
        role: "operator-doc",
        sourceId: "doc-installation",
      }]),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [
          "PRODUCT_HOST_CONTENT_FORBIDDEN",
        ]);
        assert.equal(JSON.stringify(error.violations).includes(forbiddenHost), false);
        return true;
      },
    );
  }
});

test("operator guidance cannot carry a build-machine absolute path", () => {
  for (const hostPath of [
    "C:\\Users\\SpecificBuilder\\AppData\\Roaming\\npm",
    "/home/specific-builder/.config/opencode",
    "/Users/specific-builder/Library/Application Support/opencode",
  ]) {
    assert.throws(
      () => verifyIntranetReleasePurity([{
        path: "docs/INSTALLATION.zh-CN.md",
        bytes: Buffer.from(`Use ${hostPath} to start the product.\n`, "utf8"),
        role: "operator-doc",
        sourceId: "doc-installation",
      }]),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [
          "HOST_PATH_CONTENT_FORBIDDEN",
        ]);
        assert.equal(JSON.stringify(error.violations).includes(hostPath), false);
        return true;
      },
    );
  }
});

test("operator guidance uses placeholders instead of binding an OpenCode model or variant", () => {
  for (const concreteSelection of [
    "OPENCODE_MODEL=vendor/concrete-model",
    "$env:OPENCODE_VARIANT = \"maximum\"",
    "opencode run --model vendor/concrete-model --variant high",
  ]) {
    assert.throws(
      () => verifyIntranetReleasePurity([{
        path: "docs/CONFIGURATION.zh-CN.md",
        bytes: Buffer.from(`${concreteSelection}\n`, "utf8"),
        role: "operator-doc",
        sourceId: "doc-configuration",
      }]),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [
          "OPENCODE_SELECTION_LITERAL_FORBIDDEN",
        ]);
        assert.equal(JSON.stringify(error.violations).includes(concreteSelection), false);
        return true;
      },
    );
  }

  const receipt = verifyIntranetReleasePurity([{
    path: "docs/CONFIGURATION.zh-CN.md",
    bytes: Buffer.from([
      "OPENCODE_MODEL=<provider/model>",
      "$env:OPENCODE_VARIANT = \"<optional-variant>\"",
      "opencode run --model <provider/model> --variant <optional-variant>",
      "",
    ].join("\n"), "utf8"),
    role: "operator-doc",
    sourceId: "doc-configuration",
  }]);
  assert.equal(receipt.status, "PASS");
});

test("secret material is rejected while errors remain content-free", () => {
  const secret = "sk-live-0123456789abcdef0123456789abcdef";

  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "config/intranet-runtime.example.json",
      bytes: Buffer.from(`{"apiKey":"${secret}"}\n`, "utf8"),
      role: "configuration-template",
      sourceId: "runtime-config-template",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "SECRET_CONTENT_FORBIDDEN",
      ]);
      assert.doesNotMatch(JSON.stringify(error.violations), new RegExp(secret, "u"));
      return true;
    },
  );
});

test("configuration roles reject endpoint, provider, model, credential, CA, and proxy literals without echo", () => {
  const sentinel = "literal-value-must-not-echo";
  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "config/intranet-runtime.example.json",
      bytes: Buffer.from(JSON.stringify({
        endpoint: `https://${sentinel}.invalid`,
        provider: `provider-${sentinel}`,
        model: `model-${sentinel}`,
        credentialRef: `credential-${sentinel}`,
        caFileRef: `C:/certs/${sentinel}.pem`,
        httpsProxyRef: `http://${sentinel}.invalid:8080`,
      }), "utf8"),
      role: "configuration-template",
      sourceId: "runtime-config-template",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "CONFIG_LITERAL_FORBIDDEN",
      ]);
      assert.doesNotMatch(JSON.stringify(error.violations), new RegExp(sentinel, "u"));
      return true;
    },
  );
});

test("configuration roles admit the explicit proxy-inheritance authorization boolean without admitting a proxy literal", () => {
  for (const inheritProxyEnvironment of [false, true]) {
    const receipt = verifyIntranetReleasePurity([{
      path: "config/intranet-runtime.example.json",
      bytes: Buffer.from(JSON.stringify({
        network: { inheritProxyEnvironment },
      }), "utf8"),
      role: "configuration-template",
      sourceId: "runtime-config-template",
    }]);
    assert.equal(receipt.status, "PASS");
  }

  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "config/intranet-runtime.example.json",
      bytes: Buffer.from(JSON.stringify({
        network: { inheritProxyEnvironment: "http://proxy-literal.invalid:8080" },
      }), "utf8"),
      role: "configuration-template",
      sourceId: "runtime-config-template",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "CONFIG_LITERAL_FORBIDDEN",
      ]);
      assert.doesNotMatch(JSON.stringify(error.violations), /proxy-literal/u);
      return true;
    },
  );
});

test("proxy-inheritance authorization rejects non-booleans and normalized key aliases", () => {
  for (const network of [
    { inheritProxyEnvironment: null },
    { inheritProxyEnvironment: "{env:HTTP_PROXY}" },
    { inheritProxyEnvironment: "<proxy>" },
    { inheritProxyEnvironment: [] },
    { "inherit-proxy-environment": false },
    { inherit_proxy_environment: true },
    { InheritProxyEnvironment: false },
  ]) {
    assert.throws(
      () => verifyIntranetReleasePurity([{
        path: "config/intranet-runtime.example.json",
        bytes: Buffer.from(JSON.stringify({ network }), "utf8"),
        role: "configuration-template",
        sourceId: "runtime-config-template",
      }]),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [
          "CONFIG_LITERAL_FORBIDDEN",
        ]);
        return true;
      },
    );
  }
});

test("configuration roles reject endpoint-like URL literals while accepting symbolic references", () => {
  for (const key of [
    "targetBaseUrl",
    "gatewayUrlRef",
    "service_base_url_ref",
    "modelEndpointUrl",
  ]) {
    assert.throws(
      () => verifyIntranetReleasePurity([{
        path: "config/intranet-runtime.example.json",
        bytes: Buffer.from(JSON.stringify({ [key]: "https://literal.invalid" }), "utf8"),
        role: "configuration-template",
        sourceId: "runtime-config-template",
      }]),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [
          "CONFIG_LITERAL_FORBIDDEN",
        ]);
        assert.doesNotMatch(JSON.stringify(error.violations), /literal\.invalid/u);
        return true;
      },
    );
  }

  for (const configuration of [
    { targetBaseUrl: "AIAUTOTEST_TARGET_BASE_URL" },
    { gatewayUrlRef: "${INTRANET_GATEWAY_URL}" },
    { service_base_url_ref: "{env:INTRANET_SERVICE_BASE_URL}" },
    { modelEndpointUrl: "TODO-MODEL-ENDPOINT-URL" },
  ]) {
    const receipt = verifyIntranetReleasePurity([{
      path: "config/intranet-runtime.example.json",
      bytes: Buffer.from(JSON.stringify(configuration), "utf8"),
      role: "configuration-template",
      sourceId: "runtime-config-template",
    }]);
    assert.equal(receipt.status, "PASS");
  }
});

test("configuration roles accept null, empty refs, environment references, and schema placeholders", () => {
  const receipt = verifyIntranetReleasePurity([{
    path: "config/intranet-runtime.example.json",
    bytes: Buffer.from(JSON.stringify({
      provider: "placeholder",
      model: "{env:OPENCODE_MODEL}",
      endpointHostRef: "${INTRANET_MODEL_ENDPOINT_HOST}",
      credentialRefs: [],
      credentialRef: { kind: "opencode-auth", id: "TODO-CREDENTIAL-REF" },
      caFileRef: null,
      httpsProxyRef: "INTRANET_HTTPS_PROXY",
      noProxyRef: "__NO_PROXY_REF__",
      modelEndpointPolicyRef: { id: "TODO-ENDPOINT-POLICY", digest: "0".repeat(64) },
    }), "utf8"),
    role: "configuration-template",
    sourceId: "runtime-config-template",
  }]);

  assert.equal(receipt.status, "PASS");
});

test("configuration roles accept a composed reviewed provider and model placeholder", () => {
  const receipt = verifyIntranetReleasePurity([{
    path: "config/intranet-generation-onboarding.example.json",
    bytes: Buffer.from(JSON.stringify({
      provider: "<REVIEWED_PROVIDER>",
      model: "<REVIEWED_PROVIDER>/<REVIEWED_MODEL>",
    }), "utf8"),
    role: "configuration-template",
    sourceId: "asset-generation-onboarding-template",
  }]);

  assert.equal(receipt.status, "PASS");
});

test("operator guidance may describe the secret-sentinel policy without carrying a secret", () => {
  const receipt = verifyIntranetReleasePurity([{
    path: "docs/SECURITY-AND-OFFLINE.zh-CN.md",
    bytes: Buffer.from(
      "The verifier rejects secret sentinel, credential reference, and runtime residue.\n",
      "utf8",
    ),
    role: "operator-doc",
    sourceId: "doc-security-offline",
  }]);

  assert.equal(receipt.status, "PASS");
});

test("a product-authored local import must close inside the payload", () => {
  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "scripts/intranet-control-center.mjs",
      bytes: Buffer.from('import "./lib/missing.mjs";\n', "utf8"),
      role: "product-entry",
      sourceId: "product-entry",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "PRODUCT_LOCAL_IMPORT_MISSING",
      ]);
      return true;
    },
  );
});

test("dynamic import and require specifiers fail closed while pure string folding remains allowed", () => {
  for (const source of [
    'const modulePath = "./lib/closed.mjs"; await import(modulePath);\n',
    'const modulePath = "./lib/closed.json"; await import(modulePath, { with: { type: "json" } });\n',
    'const modulePath = "./lib/closed.mjs"; require(modulePath);\n',
    'const suffix = "closed"; await import(`./lib/${suffix}.mjs`);\n',
  ]) {
    assert.throws(
      () => verifyIntranetReleasePurity([{
        path: "scripts/intranet-control-center.mjs",
        bytes: Buffer.from(source, "utf8"),
        role: "product-entry",
        sourceId: "product-entry",
      }]),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [
          "PRODUCT_IMPORT_SPECIFIER_INVALID",
        ]);
        return true;
      },
    );
  }

  const receipt = verifyIntranetReleasePurity([
    {
      path: "scripts/intranet-control-center.mjs",
      bytes: Buffer.from([
        'await import("./lib/" + "closed.mjs");',
        'await import(`./${"lib"}/${"closed.mjs"}`);',
        "",
      ].join("\n"), "utf8"),
      role: "product-entry",
      sourceId: "product-entry",
    },
    {
      path: "scripts/lib/closed.mjs",
      bytes: Buffer.from("export {};\n", "utf8"),
      role: "product-module",
      sourceId: "module-closed",
    },
  ]);
  assert.equal(receipt.status, "PASS");
});

test("module.require rejects dynamic specifiers while accepting provable static local paths", () => {
  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "scripts/intranet-control-center.cjs",
      bytes: Buffer.from(
        'const modulePath = process.env.MODULE_PATH; module.require(modulePath);\n',
        "utf8",
      ),
      role: "product-entry",
      sourceId: "product-entry",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "PRODUCT_IMPORT_SPECIFIER_INVALID",
      ]);
      return true;
    },
  );

  const receipt = verifyIntranetReleasePurity([
    {
      path: "scripts/intranet-control-center.cjs",
      bytes: Buffer.from('module.require("./lib/" + "closed.cjs");\n', "utf8"),
      role: "product-entry",
      sourceId: "product-entry",
    },
    {
      path: "scripts/lib/closed.cjs",
      bytes: Buffer.from("module.exports = {};\n", "utf8"),
      role: "product-module",
      sourceId: "module-closed",
    },
  ]);
  assert.equal(receipt.status, "PASS");
});

test("require aliases cannot bypass import closure while static local paths remain provable", () => {
  for (const [source, expectedCode, forbiddenEcho] of [
    [
      'const load = require; load("playwright");\n',
      "PRODUCT_EXTERNAL_IMPORT_FORBIDDEN",
      "playwright",
    ],
    [
      "const load = require; const modulePath = process.env.MODULE_PATH; load(modulePath);\n",
      "PRODUCT_IMPORT_SPECIFIER_INVALID",
      "MODULE_PATH",
    ],
    [
      'const load = require.bind(null); load("playwright");\n',
      "PRODUCT_IMPORT_SPECIFIER_INVALID",
      "playwright",
    ],
    [
      '(0, require)("playwright");\n',
      "PRODUCT_IMPORT_SPECIFIER_INVALID",
      "playwright",
    ],
    ...[
      '((require))("playwright");\n',
      '(require.bind(null))("playwright");\n',
      'require.call(null, "playwright");\n',
      'require.apply(null, ["playwright"]);\n',
      'require["call"](null, "playwright");\n',
      'module["require"]("playwright");\n',
      'Reflect.apply(require, null, ["playwright"]);\n',
      'const {["require"]: load} = module; load.call(module, "playwright");\n',
      'const key = ["re", "quire"].join(""); const {[key]: load} = module; load.call(module, "playwright");\n',
      'module?.["require"]?.("playwright");\n',
      'Reflect.apply(Reflect.get(module, "require"), module, ["playwright"]);\n',
      'const key = ["re", "quire"].join(""); module[key]("playwright");\n',
    ].map((source) => [source, "PRODUCT_IMPORT_SPECIFIER_INVALID", "playwright"]),
  ]) {
    assert.throws(
      () => verifyIntranetReleasePurity([{
        path: "scripts/intranet-control-center.cjs",
        bytes: Buffer.from(source, "utf8"),
        role: "product-entry",
        sourceId: "product-entry",
      }]),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [expectedCode]);
        assert.equal(JSON.stringify(error.violations).includes(forbiddenEcho), false);
        return true;
      },
    );
  }

  const receipt = verifyIntranetReleasePurity([
    {
      path: "scripts/intranet-control-center.cjs",
      bytes: Buffer.from(
        'const load = require; load("./lib/" + "closed.cjs");\n',
        "utf8",
      ),
      role: "product-entry",
      sourceId: "product-entry",
    },
    {
      path: "scripts/lib/closed.cjs",
      bytes: Buffer.from("module.exports = {};\n", "utf8"),
      role: "product-module",
      sourceId: "module-closed",
    },
  ]);
  assert.equal(receipt.status, "PASS");
});

test("generated source text is not mistaken for an executable bare import", () => {
  const receipt = verifyIntranetReleasePurity([{
    path: "scripts/lib/intranet-opencode-runtime.mjs",
    bytes: Buffer.from(
      'const generated = \'import { test } from "@playwright/test";\';\nexport { generated };\n',
      "utf8",
    ),
    role: "product-module",
    sourceId: "module-opencode-runtime",
  }]);

  assert.equal(receipt.status, "PASS");
});

test("the single reviewed Playwright parser import is accepted when its runtime file is present", () => {
  const receipt = verifyIntranetReleasePurity([
    {
      path: "scripts/lib/intranet-opencode-generation.mjs",
      bytes: Buffer.from(
        'import bundle from "playwright/lib/transform/babelBundle";\nexport default bundle;\n',
        "utf8",
      ),
      role: "product-module",
      sourceId: "module-opencode-generation",
    },
    {
      path: "node_modules/playwright/lib/transform/babelBundle.js",
      bytes: Buffer.from("module.exports = {};\n", "utf8"),
      role: "runtime-npm-package",
      sourceId: "runtime-playwright:lib/transform/babelBundle.js",
    },
  ]);

  assert.equal(receipt.status, "PASS");
});

test("the reviewed Playwright parser import still requires its exact runtime dependency", () => {
  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "scripts/lib/intranet-opencode-generation.mjs",
      bytes: Buffer.from(
        'import bundle from "playwright/lib/transform/babelBundle";\nexport default bundle;\n',
        "utf8",
      ),
      role: "product-module",
      sourceId: "module-opencode-generation",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "PRODUCT_EXTERNAL_DEPENDENCY_MISSING",
      ]);
      return true;
    },
  );
});

test("route scanning ignores delimiter-shaped string literals in non-route product modules", () => {
  const receipt = verifyIntranetReleasePurity([{
    path: "scripts/lib/intranet-opencode-generation.mjs",
    bytes: Buffer.from([
      'const api = { segments: [] };',
      'const closing = { ")": "(", "]": "[", "}": "{" };',
      'if (["(", "[", "{"].includes(api.segments[0])) throw new Error("invalid");',
      "export { closing };",
      "",
    ].join("\n"), "utf8"),
    role: "product-module",
    sourceId: "module-opencode-generation",
  }]);

  assert.equal(receipt.status, "PASS");
});

test("a product route outside the dedicated intranet surface is rejected", () => {
  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "scripts/intranet-control-center.mjs",
      bytes: Buffer.from('if (url.pathname === "/api/legacy") return;\n', "utf8"),
      role: "product-entry",
      sourceId: "product-entry",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "PRODUCT_ROUTE_LITERAL_FORBIDDEN",
      ]);
      return true;
    },
  );
});

test("route registrations fold safe constants but reject forbidden or unprovable dynamic paths", () => {
  for (const [source, expectedCode] of [
    ["server.get('/' + 'api/admin', handler);\n", "PRODUCT_ROUTE_LITERAL_FORBIDDEN"],
    ["server.get(routePath, handler);\n", "PRODUCT_ROUTE_EXPRESSION_UNPROVEN"],
    ["server.get(`/api/intranet/${taskId}`, handler);\n", "PRODUCT_ROUTE_EXPRESSION_UNPROVEN"],
  ]) {
    assert.throws(
      () => verifyIntranetReleasePurity([{
        path: "scripts/intranet-control-center.mjs",
        bytes: Buffer.from(source, "utf8"),
        role: "product-entry",
        sourceId: "product-entry",
      }]),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [expectedCode]);
        return true;
      },
    );
  }

  const receipt = verifyIntranetReleasePurity([{
    path: "scripts/intranet-control-center.mjs",
    bytes: Buffer.from([
      "server.get('/api/' + 'intranet', handler);",
      'server.get(`/api/${"intranet"}`, handler);',
      "",
    ].join("\n"), "utf8"),
    role: "product-entry",
    sourceId: "product-entry",
  }]);
  assert.equal(receipt.status, "PASS");
});

test("route receiver aliases preserve fail-closed registration checks", () => {
  assert.throws(
    () => verifyIntranetReleasePurity([{
      path: "scripts/intranet-control-center.mjs",
      bytes: Buffer.from(
        "const service = server; service.get(routePath, handler);\n",
        "utf8",
      ),
      role: "product-entry",
      sourceId: "product-entry",
    }]),
    (error) => {
      assert.deepEqual(error.violations.map(({ code }) => code), [
        "PRODUCT_ROUTE_EXPRESSION_UNPROVEN",
      ]);
      return true;
    },
  );

  const receipt = verifyIntranetReleasePurity([{
    path: "scripts/intranet-control-center.mjs",
    bytes: Buffer.from(
      "const service = server; service.get('/api/' + 'intranet', handler);\n",
      "utf8",
    ),
    role: "product-entry",
    sourceId: "product-entry",
  }]);
  assert.equal(receipt.status, "PASS");
});

test("bound route registrar aliases preserve fail-closed route closure", () => {
  for (const [source, expectedCode, forbiddenEcho] of [
    [
      "const register = server.get.bind(server); register(dynamicRoute, handler);\n",
      "PRODUCT_ROUTE_EXPRESSION_UNPROVEN",
      "dynamicRoute",
    ],
    [
      'const register = server["get"].bind(server); const route = ["/", "api", "/admin"].join(""); register(route, handler);\n',
      "PRODUCT_ROUTE_EXPRESSION_UNPROVEN",
      "/api/admin",
    ],
    [
      'const register = server.get.bind(server); const route = ["/", "api", "/admin"].join(""); register.call(server, route, handler);\n',
      "PRODUCT_ROUTE_EXPRESSION_UNPROVEN",
      "/api/admin",
    ],
    ...[
      'const route = ["/", "api", "/admin"].join(""); server.get.bind(server)(route, handler);\n',
      'const route = ["/", "api", "/admin"].join(""); server["get"].bind(server)(route, handler);\n',
      'const register = server["get"]["bind"](server); const route = ["/", "api", "/admin"].join(""); register(route, handler);\n',
      'const route = ["/", "api", "/admin"].join(""); server.get["call"](server, route, handler);\n',
      'const route = ["/", "api", "/admin"].join(""); server.get["apply"](server, [route, handler]);\n',
      'const route = ["/", "api", "/admin"].join(""); Reflect.apply(server.get, server, [route, handler]);\n',
      'const route = ["/", "api", "/admin"].join(""); (server.get)(route, handler);\n',
      'const { get: register } = server; const route = ["/", "api", "/admin"].join(""); register(route, handler);\n',
      'const method = ["g", "et"].join(""); const {[method]: register} = server; const route = ["/", "api", "/admin"].join(""); register(route, handler);\n',
      'const method = ["g", "et"].join(""); const route = ["/", "api", "/admin"].join(""); server[method](route, handler);\n',
      'const route = ["/", "api", "/admin"].join(""); server?.["get"](route, handler);\n',
      'const method = ["g", "et"].join(""); const register = server[method]; const route = ["/", "api", "/admin"].join(""); register.call(server, route, handler);\n',
      'const method = ["g", "et"].join(""); const route = ["/", "api", "/admin"].join(""); Reflect.apply(server[method], server, [route, handler]);\n',
      'const method = ["g", "et"].join(""); const route = ["/", "api", "/admin"].join(""); server[method].bind(server)(route, handler);\n',
    ].map((source) => [source, "PRODUCT_ROUTE_EXPRESSION_UNPROVEN", "/api/admin"]),
  ]) {
    assert.throws(
      () => verifyIntranetReleasePurity([{
        path: "scripts/intranet-control-center.mjs",
        bytes: Buffer.from(source, "utf8"),
        role: "product-entry",
        sourceId: "product-entry",
      }]),
      (error) => {
        assert.deepEqual(error.violations.map(({ code }) => code), [expectedCode]);
        assert.equal(JSON.stringify(error.violations).includes(forbiddenEcho), false);
        return true;
      },
    );
  }

  const receipt = verifyIntranetReleasePurity([{
    path: "scripts/intranet-control-center.mjs",
    bytes: Buffer.from(
      "const register = server.get; register('/api/' + 'intranet', handler);\n",
      "utf8",
    ),
    role: "product-entry",
    sourceId: "product-entry",
  }]);
  assert.equal(receipt.status, "PASS");
});

test("the dedicated intranet UI, asset, lifecycle, and API routes are accepted", () => {
  const receipt = verifyIntranetReleasePurity([{
    path: "scripts/intranet-control-center.mjs",
    bytes: Buffer.from([
      'const routes = ["/intranet", "/assets/intranet-workbench.css", "/assets/intranet-workbench.js"];',
      'const lifecycle = ["/api/server/health", "/api/server/stop"];',
      'const api = ["/api/intranet", `/api/intranet/tasks/${taskId}`];',
      "export { routes, lifecycle, api };",
      "",
    ].join("\n"), "utf8"),
    role: "product-entry",
    sourceId: "product-entry",
  }]);

  assert.equal(receipt.status, "PASS");
});

test("Windows process switches and artifact suffixes are not classified as routes", () => {
  const receipt = verifyIntranetReleasePurity([
    {
      path: "scripts/lib/intranet-managed-process.mjs",
      bytes: Buffer.from('const taskkill = ["/PID", "/T", "/F"];\nexport { taskkill };\n', "utf8"),
      role: "product-module",
      sourceId: "module-managed-process",
    },
    {
      path: "scripts/lib/intranet-workbench-http.mjs",
      bytes: Buffer.from(
        'const reportSuffix = "/html/index.html";\nconst unsafe = (value) => value.startsWith("//");\nexport { reportSuffix, unsafe };\n',
        "utf8",
      ),
      role: "product-module",
      sourceId: "module-workbench-http",
    },
  ]);

  assert.equal(receipt.status, "PASS");
});
