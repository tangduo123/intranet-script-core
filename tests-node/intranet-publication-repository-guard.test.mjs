import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  guardRepository,
  PRODUCTION_FROZEN_RC4,
  PRODUCTION_FROZEN_RC5,
  PRODUCTION_FROZEN_RC6,
} from "../scripts/intranet-publication-repository-guard.mjs";

const expectedRc4Tag = "intranet-script-core-0.1.0-rc.4";
const expectedRc5Tag = "intranet-script-core-0.1.0-rc.5";
const expectedRc6Tag = "intranet-script-core-0.1.0-rc.6";
const expectedRc7Tag = "intranet-script-core-0.1.0-rc.7";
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

async function createValidHistory(rc7Entries = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-rc7-history-"));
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
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.5 customer self-service remediation"]);
  runGit(root, [...gitIdentity, "tag", "-a", expectedRc5Tag, "-m", "rc.5 prerelease"]);
  const frozenRc5 = {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc5Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };

  await writeEntry(
    root,
    "README.md",
    "# Intranet Script Core\n\nrc.6 source-closure remediation.\n",
  );
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.6 source-closure remediation"]);
  runGit(root, [...gitIdentity, "tag", "-a", expectedRc6Tag, "-m", "rc.6 prerelease"]);
  const frozenRc6 = {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc6Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };

  await writeEntry(
    root,
    "README.md",
    "# Intranet Script Core\n\nrc.7 customer-guide remediation.\n",
  );
  for (const [relativePath, content] of Object.entries(rc7Entries)) {
    await writeEntry(root, relativePath, content);
  }
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.7 customer-guide remediation"]);
  runGit(root, [...gitIdentity, "tag", "-a", expectedRc7Tag, "-m", "rc.7 prerelease"]);

  return { root, frozenRc4: { commit, tagObject, tree }, frozenRc5, frozenRc6 };
}

async function withFixture(rc7Entries, action) {
  const fixture = await createValidHistory(rc7Entries);
  try {
    await action(fixture);
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

function violationCodes(report) {
  return report.violations.map(({ code }) => code);
}

test("the production policy freezes the rc.4, failed rc.5, and failed rc.6 audit identities", () => {
  assert.deepEqual(PRODUCTION_FROZEN_RC4, {
    commit: "eb7c9965947a789f1893c9cef39d34ace3256792",
    tagObject: "d26e41a66313ccaba65b011a650597fb1fcb9e38",
    tree: "e63a7c39e68c4fa42c1f7358873b0097c5eb299d",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC5, {
    commit: "ee16f4d379e439f75633f1f5f7b8c0205e60d025",
    tagObject: "87938284b08a122a989bf282a92e1c9412e4de6b",
    tree: "50d8f43e3a60cfe7d8fd7a4f24fa341c3ee12940",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC6, {
    commit: "00eb67d62263348ac825caa285067fac7922ace5",
    tagObject: "5a9dc2dab879a0f161bd60f45b63db4872c0a425",
    tree: "3b1285464205f56bfc1f98176c150aea131591a2",
  });
});

test("the repository guard accepts the exact rc.4 to rc.5 to rc.6 to rc.7 history", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, true);
    assert.equal(report.repository.root, root);
    assert.equal(report.repository.commitCount, 4);
    assert.equal(report.repository.rootCommit, frozenRc4.commit);
    assert.equal(report.repository.rootTree, frozenRc4.tree);
    assert.deepEqual(report.repository.headParents, [frozenRc6.commit]);
    assert.deepEqual(
      report.repository.tags.map(({ name }) => name),
      [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag],
    );
    assert.deepEqual(report.violations, []);
  });
});

test("the repository guard rejects a missing rc.4 tag", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc4Tag]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_SET_MISMATCH",
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag],
      actual: [expectedRc5Tag, expectedRc6Tag, expectedRc7Tag],
    }]);
  });
});

test("the repository guard rejects a moved or recreated rc.4 annotated tag", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-f", "-a", expectedRc4Tag, "-m", "moved rc.4"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(violationCodes(report), ["RC4_TAG_OBJECT_MISMATCH", "TAG_COMMIT_MISMATCH"]);
  });
});

test("the repository guard rejects a missing frozen rc.5 tag", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc5Tag]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_SET_MISMATCH",
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag],
      actual: [expectedRc4Tag, expectedRc6Tag, expectedRc7Tag],
    }]);
  });
});

test("the repository guard rejects a moved or recreated frozen rc.5 annotated tag", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-f", "-a", expectedRc5Tag, "-m", "moved rc.5"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(violationCodes(report), ["RC5_TAG_OBJECT_MISMATCH", "TAG_COMMIT_MISMATCH"]);
  });
});

test("the repository guard rejects a lightweight frozen rc.5 tag", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc5Tag]);
    runGit(root, ["tag", expectedRc5Tag, frozenRc5.commit]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "TAG_NOT_ANNOTATED", tag: expectedRc5Tag }]);
  });
});

test("the repository guard rejects a missing frozen rc.6 tag", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc6Tag]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_SET_MISMATCH",
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag],
      actual: [expectedRc4Tag, expectedRc5Tag, expectedRc7Tag],
    }]);
  });
});

test("the repository guard rejects a moved or recreated frozen rc.6 annotated tag", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-f", "-a", expectedRc6Tag, "-m", "moved rc.6"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(violationCodes(report), ["RC6_TAG_OBJECT_MISMATCH", "TAG_COMMIT_MISMATCH"]);
  });
});

test("the repository guard rejects drift in the frozen rc.6 tree identity", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6: { ...frozenRc6, tree: "0".repeat(40) },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC6_TREE_MISMATCH",
      expected: "0".repeat(40),
      actual: frozenRc6.tree,
    }]);
  });
});

test("the repository guard rejects a lightweight frozen rc.6 tag", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc6Tag]);
    runGit(root, ["tag", expectedRc6Tag, frozenRc6.commit]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "TAG_NOT_ANNOTATED", tag: expectedRc6Tag }]);
  });
});

test("the repository guard rejects a lightweight rc.7 tag", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc7Tag]);
    runGit(root, ["tag", expectedRc7Tag, "HEAD"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "TAG_NOT_ANNOTATED", tag: expectedRc7Tag }]);
  });
});

test("the repository guard rejects an rc.7 ref whose annotated tag object embeds another name", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const wrongTagName = "wrong-rc7-object-name";
    runGit(root, [...gitIdentity, "tag", "-a", wrongTagName, "-m", "wrong embedded tag name"]);
    const wrongTagObject = runGit(root, ["rev-parse", `refs/tags/${wrongTagName}`]);
    runGit(root, ["update-ref", `refs/tags/${expectedRc7Tag}`, wrongTagObject]);
    runGit(root, ["tag", "-d", wrongTagName]);

    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC7_TAG_NAME_MISMATCH",
      tag: expectedRc7Tag,
      expected: expectedRc7Tag,
      actual: wrongTagName,
    }]);
  });
});

test("the repository guard rejects an rc.7 annotated tag object that directly targets another tag", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const innerTagName = "rc7-inner-tag";
    const head = runGit(root, ["rev-parse", "HEAD"]);
    runGit(root, [...gitIdentity, "tag", "-a", innerTagName, "-m", "inner tag"]);
    const innerTagObject = runGit(root, ["rev-parse", `refs/tags/${innerTagName}`]);
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc7Tag, innerTagName, "-m", "nested rc.7 tag",
    ]);
    runGit(root, ["tag", "-d", innerTagName]);

    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC7_TAG_TARGET_MISMATCH",
      tag: expectedRc7Tag,
      expectedType: "commit",
      actualType: "tag",
      expectedObject: head,
      actualObject: innerTagObject,
    }]);
  });
});

test("the repository guard rejects an rc.7 annotated tag object that directly targets another commit", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const head = runGit(root, ["rev-parse", "HEAD"]);
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc7Tag, frozenRc6.commit, "-m", "moved rc.7 target",
    ]);

    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC7_TAG_TARGET_MISMATCH",
      tag: expectedRc7Tag,
      expectedType: "commit",
      actualType: "commit",
      expectedObject: head,
      actualObject: frozenRc6.commit,
    }]);
  });
});

test("the repository guard rejects a fifth commit", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nunauthorized fifth commit.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "unauthorized fifth commit"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "HISTORY_COMMIT_COUNT_MISMATCH",
      expected: 4,
      actual: 5,
    }]);
  });
});

test("the repository guard rejects any tag in addition to rc.4, rc.5, rc.6, and rc.7", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-a", "unexpected-tag", "-m", "unexpected"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_SET_MISMATCH",
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag],
      actual: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, "unexpected-tag"],
    }]);
  });
});

test("the repository guard rejects an explicitly forbidden root entry", async () => {
  await withFixture({ ".codex/agents/host.md": "host-only\n" }, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "FORBIDDEN_ROOT_ENTRY", path: ".codex" }]);
  });
});

test("the repository guard rejects a forbidden host or withdrawn-repository name", async () => {
  await withFixture({ "release/JIRA-MOCK.md": "forbidden simulator\n" }, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FORBIDDEN_NAMED_PATH",
      path: "release/JIRA-MOCK.md",
      rule: "host-or-mother-repository-name",
    }]);
  });
});

test("the repository guard rejects tree roots outside the product allowlist", async () => {
  await withFixture({ "platform/extra.mjs": "export const extra = true;\n" }, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "UNDECLARED_ROOT_ENTRY", path: "platform" }]);
  });
});
