import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  guardRepository as guardRepositoryImplementation,
  PRODUCTION_FROZEN_RC4,
  PRODUCTION_FROZEN_RC5,
  PRODUCTION_FROZEN_RC6,
  PRODUCTION_FROZEN_RC7,
} from "../scripts/intranet-publication-repository-guard.mjs";

const expectedRc4Tag = "intranet-script-core-0.1.0-rc.4";
const expectedRc5Tag = "intranet-script-core-0.1.0-rc.5";
const expectedRc6Tag = "intranet-script-core-0.1.0-rc.6";
const expectedRc7Tag = "intranet-script-core-0.1.0-rc.7";
const expectedRc8Tag = "intranet-script-core-0.1.0-rc.8";
const gitIdentity = [
  "-c", "user.name=AIAutoTest Guard",
  "-c", "user.email=guard@example.invalid",
];
const frozenRc7ByFixtureRoot = new Map();

function guardRepository(root, options = {}) {
  return guardRepositoryImplementation(root, {
    ...options,
    frozenRc7: options.frozenRc7 || frozenRc7ByFixtureRoot.get(root),
  });
}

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
  const frozenRc7 = {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc7Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc7ByFixtureRoot.set(root, frozenRc7);

  return { root, frozenRc4: { commit, tagObject, tree }, frozenRc5, frozenRc6, frozenRc7 };
}

async function createValidCandidateHistory(rc8Entries = {}) {
  const fixture = await createValidHistory();
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.8 capability/profile remediation.\n",
  );
  for (const [relativePath, content] of Object.entries(rc8Entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.8 capability/profile remediation"]);
  runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc8Tag, "-m", "rc.8 prerelease"]);
  return fixture;
}

async function withFixture(rc7Entries, action) {
  const fixture = await createValidHistory(rc7Entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withCandidateFixture(rc8Entries, action) {
  const fixture = await createValidCandidateHistory(rc8Entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

function violationCodes(report) {
  return report.violations.map(({ code }) => code);
}

test("the production policy freezes rc.4, failed rc.5/rc.6, and published rc.7 identities", () => {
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
  assert.deepEqual(PRODUCTION_FROZEN_RC7, {
    commit: "6492d7386e31e956b2ba031d80e911464d847e52",
    tagObject: "622f6a663d1e5d1ce08077810ce94cb2edc5f80b",
    tree: "244bf39d1effe13e34a5a3ef8aa3cc9dca36bcf7",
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

test("the repository guard accepts the exact rc.4 through rc.8 candidate history", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc7 }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6, frozenRc7 });
    assert.equal(report.ok, true, JSON.stringify(report.violations));
    assert.equal(report.repository.stage, "candidate");
    assert.equal(report.repository.commitCount, 5);
    assert.deepEqual(report.repository.headParents, [frozenRc7.commit]);
    assert.deepEqual(
      report.repository.tags.map(({ name }) => name),
      [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag],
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

test("the repository guard rejects drift in the frozen rc.7 tree identity", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc7 }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc7: { ...frozenRc7, tree: "0".repeat(40) },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC7_TREE_MISMATCH",
      expected: "0".repeat(40),
      actual: frozenRc7.tree,
    }]);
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

test("the repository guard rejects a recreated frozen rc.7 annotated tag object", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc7 }) => {
    const wrongTagName = "wrong-rc7-object-name";
    runGit(root, [...gitIdentity, "tag", "-a", wrongTagName, "-m", "wrong embedded tag name"]);
    const wrongTagObject = runGit(root, ["rev-parse", `refs/tags/${wrongTagName}`]);
    runGit(root, ["update-ref", `refs/tags/${expectedRc7Tag}`, wrongTagObject]);
    runGit(root, ["tag", "-d", wrongTagName]);

    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC7_TAG_OBJECT_MISMATCH",
      tag: expectedRc7Tag,
      expected: frozenRc7.tagObject,
      actual: wrongTagObject,
    }]);
  });
});

test("the repository guard rejects a nested recreation of the frozen rc.7 tag", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc7 }) => {
    const innerTagName = "rc7-inner-tag";
    runGit(root, [...gitIdentity, "tag", "-a", innerTagName, "-m", "inner tag"]);
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc7Tag, innerTagName, "-m", "nested rc.7 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc7Tag}`]);
    runGit(root, ["tag", "-d", innerTagName]);

    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC7_TAG_OBJECT_MISMATCH",
      tag: expectedRc7Tag,
      expected: frozenRc7.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard rejects a moved recreation of the frozen rc.7 tag", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc7 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc7Tag, frozenRc6.commit, "-m", "moved rc.7 target",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc7Tag}`]);

    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      {
        code: "RC7_TAG_OBJECT_MISMATCH",
        tag: expectedRc7Tag,
        expected: frozenRc7.tagObject,
        actual: recreatedTagObject,
      },
      {
        code: "TAG_COMMIT_MISMATCH",
        tag: expectedRc7Tag,
        expected: frozenRc7.commit,
        actual: frozenRc6.commit,
      },
    ]);
  });
});

test("the repository guard rejects an rc.8 commit without its exact annotated tag", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.8 without tag.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.8 without tag"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_SET_MISMATCH",
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag],
      actual: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag],
    }]);
  });
});

test("the repository guard rejects an rc.8 tag without its fifth commit", async () => {
  await withFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc8Tag, "-m", "rc.8 without commit"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_SET_MISMATCH",
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag],
      actual: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag],
    }]);
  });
});

test("the repository guard rejects a lightweight rc.8 tag", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc8Tag]);
    runGit(root, ["tag", expectedRc8Tag, "HEAD"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "TAG_NOT_ANNOTATED", tag: expectedRc8Tag }]);
  });
});

test("the repository guard rejects an rc.8 ref whose annotated object embeds another name", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const wrongTagName = "wrong-rc8-object-name";
    runGit(root, [...gitIdentity, "tag", "-a", wrongTagName, "-m", "wrong rc.8 embedded name"]);
    const wrongTagObject = runGit(root, ["rev-parse", `refs/tags/${wrongTagName}`]);
    runGit(root, ["update-ref", `refs/tags/${expectedRc8Tag}`, wrongTagObject]);
    runGit(root, ["tag", "-d", wrongTagName]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC8_TAG_NAME_MISMATCH",
      tag: expectedRc8Tag,
      expected: expectedRc8Tag,
      actual: wrongTagName,
    }]);
  });
});

test("the repository guard rejects an rc.8 annotated tag that directly targets another tag", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const head = runGit(root, ["rev-parse", "HEAD"]);
    const innerTagName = "rc8-inner-tag";
    runGit(root, [...gitIdentity, "tag", "-a", innerTagName, "-m", "inner rc.8 target"]);
    const innerTagObject = runGit(root, ["rev-parse", `refs/tags/${innerTagName}`]);
    runGit(root, [...gitIdentity, "tag", "-f", "-a", expectedRc8Tag, innerTagName, "-m", "nested rc.8 tag"]);
    runGit(root, ["tag", "-d", innerTagName]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC8_TAG_TARGET_MISMATCH",
      tag: expectedRc8Tag,
      expectedType: "commit",
      actualType: "tag",
      expectedObject: head,
      actualObject: innerTagObject,
    }]);
  });
});

test("the repository guard rejects a sixth commit", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nunauthorized sixth commit.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "unauthorized sixth commit"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "HISTORY_COMMIT_COUNT_MISMATCH",
      expected: 5,
      actual: 6,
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
