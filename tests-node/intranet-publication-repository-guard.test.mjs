import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(repositoryRoot, "scripts", "intranet-publication-repository-guard.mjs");
const expectedTag = "intranet-script-core-0.1.0-rc.4";

function runGuard(root) {
  return spawnSync(process.execPath, [cli, "--root", root], {
    cwd: repositoryRoot,
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
    windowsHide: true,
  });
}

function runGit(root, args) {
  const execution = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(execution.error, undefined);
  assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
}

test("the repository guard rejects inherited multi-commit development history", async () => {
  const inheritedRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-inherited-history-"));
  assert.equal(path.dirname(inheritedRoot), os.tmpdir());
  try {
    runGit(inheritedRoot, ["init", "--initial-branch=main"]);
    await fs.writeFile(path.join(inheritedRoot, "README.md"), "# Product root\n", "utf8");
    runGit(inheritedRoot, ["add", "README.md"]);
    runGit(inheritedRoot, [
      "-c", "user.name=AIAutoTest Guard", "-c", "user.email=guard@example.invalid",
      "commit", "-m", "development root",
    ]);
    await fs.writeFile(path.join(inheritedRoot, "README.md"), "# Product branch\n", "utf8");
    runGit(inheritedRoot, ["add", "README.md"]);
    runGit(inheritedRoot, [
      "-c", "user.name=AIAutoTest Guard", "-c", "user.email=guard@example.invalid",
      "commit", "-m", "copied product branch",
    ]);

    const execution = runGuard(inheritedRoot);
    assert.equal(execution.error, undefined);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.schemaVersion, 1);
    assert.equal(report.guard, "intranet-publication-repository");
    assert.equal(report.ok, false);
    assert.equal(report.repository.root, inheritedRoot);
    assert.equal(report.repository.commitCount, 2);
    assert.equal(report.repository.headHasParent, true);
    assert.deepEqual(report.repository.forbiddenAncestors, []);
    assert.deepEqual(
      report.violations.map(({ code }) => code),
      ["HISTORY_COMMIT_COUNT_NOT_ONE", "HEAD_HAS_PARENT"],
    );
  } finally {
    await fs.rm(inheritedRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the repository guard accepts an independent product repository with one root commit", async () => {
  const independentRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-product-root-"));
  assert.equal(path.dirname(independentRoot), os.tmpdir());
  try {
    runGit(independentRoot, ["init", "--initial-branch=main"]);
    await fs.writeFile(path.join(independentRoot, "README.md"), "# Intranet Script Core\n", "utf8");
    runGit(independentRoot, ["add", "README.md"]);
    runGit(independentRoot, [
      "-c",
      "user.name=AIAutoTest Guard",
      "-c",
      "user.email=guard@example.invalid",
      "commit",
      "-m",
      "product root",
    ]);
    runGit(independentRoot, [
      "-c",
      "user.name=AIAutoTest Guard",
      "-c",
      "user.email=guard@example.invalid",
      "tag",
      "-a",
      expectedTag,
      "-m",
      "rc.4 prerelease",
    ]);

    const execution = runGuard(independentRoot);
    assert.equal(execution.error, undefined);
    assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);

    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, true);
    assert.equal(report.repository.root, independentRoot);
    assert.equal(report.repository.commitCount, 1);
    assert.equal(report.repository.headHasParent, false);
    assert.deepEqual(report.repository.forbiddenAncestors, []);
    assert.deepEqual(report.violations, []);
  } finally {
    await fs.rm(independentRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the repository guard rejects a clean root commit without the exact annotated rc.4 tag", async () => {
  const independentRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-missing-tag-"));
  assert.equal(path.dirname(independentRoot), os.tmpdir());
  try {
    runGit(independentRoot, ["init", "--initial-branch=main"]);
    await fs.writeFile(path.join(independentRoot, "README.md"), "# Intranet Script Core\n", "utf8");
    runGit(independentRoot, ["add", "README.md"]);
    runGit(independentRoot, [
      "-c",
      "user.name=AIAutoTest Guard",
      "-c",
      "user.email=guard@example.invalid",
      "commit",
      "-m",
      "product root",
    ]);

    const execution = runGuard(independentRoot);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const report = JSON.parse(execution.stdout);
    assert.deepEqual(report.repository.tags, []);
    assert.deepEqual(report.violations, [{ code: "TAG_SET_MISMATCH", expected: expectedTag }]);
  } finally {
    await fs.rm(independentRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the repository guard rejects an explicitly forbidden root entry", async () => {
  const independentRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-forbidden-root-"));
  assert.equal(path.dirname(independentRoot), os.tmpdir());
  try {
    runGit(independentRoot, ["init", "--initial-branch=main"]);
    await fs.mkdir(path.join(independentRoot, ".codex", "agents"), { recursive: true });
    await Promise.all([
      fs.writeFile(path.join(independentRoot, "README.md"), "# Intranet Script Core\n", "utf8"),
      fs.writeFile(path.join(independentRoot, ".codex", "agents", "host.md"), "host-only\n", "utf8"),
    ]);
    runGit(independentRoot, ["add", "."]);
    runGit(independentRoot, [
      "-c",
      "user.name=AIAutoTest Guard",
      "-c",
      "user.email=guard@example.invalid",
      "commit",
      "-m",
      "product root with forbidden host metadata",
    ]);

    const execution = runGuard(independentRoot);
    assert.equal(execution.error, undefined);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);

    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.repository.rootEntries, [".codex", "README.md"]);
    assert.ok(report.policy.forbiddenRootEntries.includes(".codex"));
    assert.deepEqual(report.violations, [{ code: "FORBIDDEN_ROOT_ENTRY", path: ".codex" }]);
  } finally {
    await fs.rm(independentRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the repository guard rejects a forbidden host or mother-repository name below an allowed root", async () => {
  const independentRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-forbidden-name-"));
  assert.equal(path.dirname(independentRoot), os.tmpdir());
  try {
    runGit(independentRoot, ["init", "--initial-branch=main"]);
    await fs.mkdir(path.join(independentRoot, "release"), { recursive: true });
    await Promise.all([
      fs.writeFile(path.join(independentRoot, "README.md"), "# Intranet Script Core\n", "utf8"),
      fs.writeFile(path.join(independentRoot, "release", "JIRA-MOCK.md"), "forbidden simulator\n", "utf8"),
    ]);
    runGit(independentRoot, ["add", "."]);
    runGit(independentRoot, [
      "-c",
      "user.name=AIAutoTest Guard",
      "-c",
      "user.email=guard@example.invalid",
      "commit",
      "-m",
      "product root with forbidden named path",
    ]);
    runGit(independentRoot, [
      "-c",
      "user.name=AIAutoTest Guard",
      "-c",
      "user.email=guard@example.invalid",
      "tag",
      "-a",
      expectedTag,
      "-m",
      "rc.4 prerelease",
    ]);

    const execution = runGuard(independentRoot);
    assert.equal(execution.error, undefined);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);

    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      {
        code: "FORBIDDEN_NAMED_PATH",
        path: "release/JIRA-MOCK.md",
        rule: "host-or-mother-repository-name",
      },
    ]);
  } finally {
    await fs.rm(independentRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the repository guard rejects tracked tree roots not declared by the product allowlist", async () => {
  const independentRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-undeclared-root-"));
  assert.equal(path.dirname(independentRoot), os.tmpdir());
  try {
    runGit(independentRoot, ["init", "--initial-branch=main"]);
    await fs.mkdir(path.join(independentRoot, "platform"), { recursive: true });
    await Promise.all([
      fs.writeFile(path.join(independentRoot, "README.md"), "# Intranet Script Core\n", "utf8"),
      fs.writeFile(path.join(independentRoot, "platform", "extra.mjs"), "export const extra = true;\n", "utf8"),
    ]);
    runGit(independentRoot, ["add", "."]);
    runGit(independentRoot, [
      "-c",
      "user.name=AIAutoTest Guard",
      "-c",
      "user.email=guard@example.invalid",
      "commit",
      "-m",
      "product root with undeclared tree",
    ]);
    runGit(independentRoot, [
      "-c",
      "user.name=AIAutoTest Guard",
      "-c",
      "user.email=guard@example.invalid",
      "tag",
      "-a",
      expectedTag,
      "-m",
      "rc.4 prerelease",
    ]);

    const execution = runGuard(independentRoot);
    assert.equal(execution.error, undefined);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);

    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.ok(report.policy.allowedRootEntries.includes("README.md"));
    assert.equal(report.policy.allowedRootEntries.includes("platform"), false);
    assert.deepEqual(report.violations, [{ code: "UNDECLARED_ROOT_ENTRY", path: "platform" }]);
  } finally {
    await fs.rm(independentRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
