import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

const policyPath = fileURLToPath(
  new URL("../config/intranet-release-policy.json", import.meta.url),
);

test("the canonical release policy freezes the exact product, runtime, legal, and operator closure", async () => {
  const policy = JSON.parse(await readFile(policyPath, "utf8"));
  assert.equal(policy.schemaVersion, "intranet-release-policy.v1");
  assert.equal(policy.productId, "intranet-script-core");
  assert.equal(policy.allowAdditionalInputs, false);
  assert.equal(policy.requiredInputs.length, 54);

  const roleCounts = Object.fromEntries(
    Object.entries(Object.groupBy(policy.requiredInputs, (entry) => entry.role))
      .map(([role, entries]) => [role, entries.length]),
  );
  assert.deepEqual(roleCounts, {
    "aggregate-notice": 1,
    "configuration-template": 4,
    "dependency-manifest": 2,
    "lifecycle-bootstrap": 3,
    "operator-doc": 8,
    "product-asset": 14,
    "product-entry": 1,
    "product-license": 1,
    "product-module": 8,
    "runtime-browser": 3,
    "runtime-node": 1,
    "runtime-npm-package": 3,
    "runtime-package-manifest": 1,
    "sbom": 1,
    "third-party-license-supplement": 3,
  });

  const ids = new Set();
  const windowsTargets = new Set();
  for (const input of policy.requiredInputs) {
    assert.match(input.id, /^[a-z0-9][a-z0-9._-]*$/u);
    assert.equal(ids.has(input.id), false, input.id);
    ids.add(input.id);
    const targetKey = input.targetPath.normalize("NFC").toLowerCase();
    assert.equal(windowsTargets.has(targetKey), false, input.targetPath);
    windowsTargets.add(targetKey);
  }

  const targets = new Set(policy.requiredInputs.map((entry) => entry.targetPath));
  assert.deepEqual(
    policy.requiredInputs.find((entry) => (
      entry.targetPath === "scripts/lib/intranet-generation-onboarding.mjs"
    )),
    {
      id: "module-generation-onboarding",
      role: "product-module",
      root: "source",
      kind: "file",
      sourcePath: "scripts/lib/intranet-generation-onboarding.mjs",
      targetPath: "scripts/lib/intranet-generation-onboarding.mjs",
    },
  );
  for (const requiredTarget of [
    "scripts/intranet-control-center.mjs",
    "scripts/lib/intranet-generation-onboarding.mjs",
    "release/AIAutoTest.ps1",
    "scripts/intranet-lifecycle-cli.mjs",
    "scripts/intranet-release-purity.mjs",
    "config/intranet-opencode/bin/intranet-windows-job-runner.cs",
    "config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex",
    "config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json",
    "runtime/node/node.exe",
    "node_modules/@playwright/test",
    "node_modules/playwright",
    "node_modules/playwright-core",
    "runtime/playwright-browsers/chromium_headless_shell-1228",
    "runtime/playwright-browsers/ffmpeg-1011",
    "runtime/playwright-browsers/winldd-1007",
    "release/dependency-manifest.json",
    "release/vendor-exceptions.json",
    "release/sbom.spdx.json",
    "config/intranet-generation-onboarding.example.json",
    "LICENSE",
    "NOTICE",
    "docs/USER-GUIDE.zh-CN.md",
  ]) assert.equal(targets.has(requiredTarget), true, requiredTarget);

  assert.deepEqual(
    policy.requiredInputs.find((entry) => entry.id === "release-vendor-exceptions"),
    {
      id: "release-vendor-exceptions",
      role: "dependency-manifest",
      root: "source",
      kind: "file",
      sourcePath: "release/vendor-exceptions.json",
      targetPath: "release/vendor-exceptions.json",
    },
  );
  for (const [id, fileName] of [
    ["asset-windows-job-runner-source", "intranet-windows-job-runner.cs"],
    ["asset-windows-job-runner-carrier", "intranet-windows-job-runner.exe.hex"],
    ["asset-windows-job-runner-manifest", "intranet-windows-job-runner.manifest.json"],
  ]) {
    const productPath = `config/intranet-opencode/bin/${fileName}`;
    assert.deepEqual(
      policy.requiredInputs.find((entry) => entry.id === id),
      {
        id,
        role: "product-asset",
        root: "source",
        kind: "file",
        sourcePath: productPath,
        targetPath: productPath,
      },
    );
  }

  for (const forbiddenSource of [
    "scripts/intranet-release-cli.mjs",
    "scripts/lib/intranet-release-archive.mjs",
    "scripts/intranet-source-closure-check.mjs",
    "scripts/lib/intranet-opencode-role-harness.mjs",
  ]) {
    assert.equal(
      policy.requiredInputs.some((entry) => entry.sourcePath === forbiddenSource),
      false,
      forbiddenSource,
    );
  }
});
