import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  guardRepository,
  PRODUCTION_FROZEN_RC4,
} from "../scripts/intranet-publication-repository-guard.mjs";

const expectedRc4Tag = "intranet-script-core-0.1.0-rc.4";
const expectedRc5Tag = "intranet-script-core-0.1.0-rc.5";
const gitIdentity = [
  "-c", "user.name=AIAutoTest Guard",
  "-c", "user.email=guard@example.invalid",
];

function runGit(root, args) {
  const execution = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(execution.error, undefined);
  assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
  return execution.stdout.trim();
}

async function writeEntry(root, relativePath, content) {
  const target = path.join(root, relativePath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content, "utf8");
}

async function createValidHistory(rc5Entries = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-rc5-history-"));
  assert.equal(path.dirname(root), os.tmpdir());
  runGit(root, ["init", "--initial-branch=main"]);
  await writeEntry(root, "README.md", "# Intranet Script Core\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "product-only rc.4 root"]);

  const commit = runGit(root, ["rev-parse", "HEAD"]);
  const tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
  runGit(root, [...gitIdentity, "tag", "-a", expectedRc4Tag, "-m", "rc.4 prerelease"]);
  const tagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc4Tag}`]);

  await writeEntry(
    root,
    "README.md",
    "# Intranet Script Core\n\nrc.5 customer self-service remediation.\n",
  );
  for (const [relativePath, content] of Object.entries(rc5Entries)) {
    await writeEntry(root, relativePath, content);
  }
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.5 customer self-service remediation"]);
  runGit(root, [...gitIdentity, "tag", "-a", expectedRc5Tag, "-m", "rc.5 prerelease"]);

  return { root, frozenRc4: { commit, tagObject, tree } };
}

async function withFixture(rc5Entries, action) {
  const fixture = await createValidHistory(rc5Entries);
  try {
    await action(fixture);
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

function violationCodes(report) {
  return report.violations.map(({ code }) => code);
}

test("the production policy freezes the published rc.4 commit, tag object, and tree", () => {
  assert.deepEqual(PRODUCTION_FROZEN_RC4, {
    commit: "eb7c9965947a789f1893c9cef39d34ace3256792",
    tagObject: "d26e41a66313ccaba65b011a650597fb1fcb9e38",
    tree: "e63a7c39e68c4fa42c1f7358873b0097c5eb299d",
  });
});

test("the repository guard accepts the frozen rc.4 root plus one rc.5 remediation commit", async () => {
  await withFixture({}, async ({ root, frozenRc4 }) => {
    const report = guardRepository(root, { frozenRc4 });
    assert.equal(report.ok, true);
    assert.equal(report.repository.root, root);
    assert.equal(report.repository.commitCount, 2);
    assert.equal(report.repository.rootCommit, frozenRc4.commit);
    assert.equal(report.repository.rootTree, frozenRc4.tree);
    assert.deepEqual(report.repository.headParents, [frozenRc4.commit]);
    assert.deepEqual(report.repository.tags.map(({ name }) => name), [expectedRc4Tag, expectedRc5Tag]);
    assert.deepEqual(report.violations, []);
  });
});

test("the repository guard rejects a missing rc.4 tag", async () => {
  await withFixture({}, async ({ root, frozenRc4 }) => {
    runGit(root, ["tag", "-d", expectedRc4Tag]);
    const report = guardRepository(root, { frozenRc4 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_SET_MISMATCH",
      expected: [expectedRc4Tag, expectedRc5Tag],
      actual: [expectedRc5Tag],
    }]);
  });
});

test("the repository guard rejects a moved or recreated rc.4 annotated tag", async () => {
  await withFixture({}, async ({ root, frozenRc4 }) => {
    runGit(root, [...gitIdentity, "tag", "-f", "-a", expectedRc4Tag, "-m", "moved rc.4"]);
    const report = guardRepository(root, { frozenRc4 });
    assert.equal(report.ok, false);
    assert.deepEqual(violationCodes(report), ["RC4_TAG_OBJECT_MISMATCH", "TAG_COMMIT_MISMATCH"]);
  });
});

test("the repository guard rejects a lightweight rc.5 tag", async () => {
  await withFixture({}, async ({ root, frozenRc4 }) => {
    runGit(root, ["tag", "-d", expectedRc5Tag]);
    runGit(root, ["tag", expectedRc5Tag, "HEAD"]);
    const report = guardRepository(root, { frozenRc4 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "TAG_NOT_ANNOTATED", tag: expectedRc5Tag }]);
  });
});

test("the repository guard rejects a third commit", async () => {
  await withFixture({}, async ({ root, frozenRc4 }) => {
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nunauthorized third commit.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "unauthorized third commit"]);
    const report = guardRepository(root, { frozenRc4 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "HISTORY_COMMIT_COUNT_MISMATCH",
      expected: 2,
      actual: 3,
    }]);
  });
});

test("the repository guard rejects any tag in addition to rc.4 and rc.5", async () => {
  await withFixture({}, async ({ root, frozenRc4 }) => {
    runGit(root, [...gitIdentity, "tag", "-a", "unexpected-tag", "-m", "unexpected"]);
    const report = guardRepository(root, { frozenRc4 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_SET_MISMATCH",
      expected: [expectedRc4Tag, expectedRc5Tag],
      actual: [expectedRc4Tag, expectedRc5Tag, "unexpected-tag"],
    }]);
  });
});

test("the repository guard rejects an explicitly forbidden root entry", async () => {
  await withFixture({ ".codex/agents/host.md": "host-only\n" }, async ({ root, frozenRc4 }) => {
    const report = guardRepository(root, { frozenRc4 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "FORBIDDEN_ROOT_ENTRY", path: ".codex" }]);
  });
});

test("the repository guard rejects a forbidden host or withdrawn-repository name", async () => {
  await withFixture({ "release/JIRA-MOCK.md": "forbidden simulator\n" }, async ({ root, frozenRc4 }) => {
    const report = guardRepository(root, { frozenRc4 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FORBIDDEN_NAMED_PATH",
      path: "release/JIRA-MOCK.md",
      rule: "host-or-mother-repository-name",
    }]);
  });
});

test("the repository guard rejects tree roots outside the product allowlist", async () => {
  await withFixture({ "platform/extra.mjs": "export const extra = true;\n" }, async ({ root, frozenRc4 }) => {
    const report = guardRepository(root, { frozenRc4 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "UNDECLARED_ROOT_ENTRY", path: "platform" }]);
  });
});
