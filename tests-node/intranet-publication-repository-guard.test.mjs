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
  PRODUCTION_FROZEN_RC8,
} from "../scripts/intranet-publication-repository-guard.mjs";

const expectedRc4Tag = "intranet-script-core-0.1.0-rc.4";
const expectedRc5Tag = "intranet-script-core-0.1.0-rc.5";
const expectedRc6Tag = "intranet-script-core-0.1.0-rc.6";
const expectedRc7Tag = "intranet-script-core-0.1.0-rc.7";
const expectedRc8Tag = "intranet-script-core-0.1.0-rc.8";
const expectedRc9Tag = "intranet-script-core-0.1.0-rc.9";
const gitIdentity = [
  "-c", "user.name=AIAutoTest Guard",
  "-c", "user.email=guard@example.invalid",
];
const frozenRc7ByFixtureRoot = new Map();
const frozenRc8ByFixtureRoot = new Map();

function guardRepository(root, options = {}) {
  return guardRepositoryImplementation(root, {
    ...options,
    frozenRc7: options.frozenRc7 || frozenRc7ByFixtureRoot.get(root),
    frozenRc8: options.frozenRc8 || frozenRc8ByFixtureRoot.get(root),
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
  const frozenRc8 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc8Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc8ByFixtureRoot.set(fixture.root, frozenRc8);
  return { ...fixture, frozenRc8 };
}

async function createRc8ParentDriftHistory() {
  const fixture = await createValidHistory();
  runGit(fixture.root, ["checkout", "--detach", fixture.frozenRc6.commit]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized sibling before rc.8.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized sibling"]);
  const alternateParent = runGit(fixture.root, ["rev-parse", "HEAD"]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.8 with wrong direct parent.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.8 with wrong direct parent"]);
  runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc8Tag, "-m", "rc.8 prerelease"]);
  const frozenRc8 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc8Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc8ByFixtureRoot.set(fixture.root, frozenRc8);
  return { ...fixture, frozenRc8, alternateParent };
}

async function createValidRc9CandidateHistory(rc9Entries = {}) {
  const fixture = await createValidCandidateHistory();
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.9 repository-guard remediation.\n",
  );
  for (const [relativePath, content] of Object.entries(rc9Entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.9 repository-guard remediation"]);
  runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc9Tag, "-m", "rc.9 prerelease"]);
  return fixture;
}

async function createRc8HeadDriftHistory() {
  const fixture = await createValidCandidateHistory();
  runGit(fixture.root, ["checkout", "--detach", fixture.frozenRc7.commit]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized fifth-commit sibling.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized fifth-commit sibling"]);
  return { ...fixture, alternateHead: runGit(fixture.root, ["rev-parse", "HEAD"]) };
}

async function withCandidateFixture(rc8Entries, action) {
  const fixture = await createValidCandidateHistory(rc8Entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc8ParentDriftFixture(action) {
  const fixture = await createRc8ParentDriftHistory();
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc9CandidateFixture(rc9Entries, action) {
  const fixture = await createValidRc9CandidateHistory(rc9Entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc8HeadDriftFixture(action) {
  const fixture = await createRc8HeadDriftHistory();
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

function violationCodes(report) {
  return report.violations.map(({ code }) => code);
}

test("the production policy freezes rc.4 through published rc.8 identities", () => {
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
  assert.deepEqual(PRODUCTION_FROZEN_RC8, {
    commit: "d9f0fecc5244d8738b773212f953f1a0992a6938",
    tagObject: "d77cc75cf51f6e479430df7ea0b9caebefa85736",
    tree: "08cf2a38b6b8480a4caeec8a74c423fdb4eeedbf",
  });
});

test("the repository guard preserves the exact rc.4 through rc.7 ancestry beneath frozen rc.8", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc7 }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, true);
    assert.equal(report.repository.root, root);
    assert.equal(report.repository.commitCount, 5);
    assert.equal(report.repository.rootCommit, frozenRc4.commit);
    assert.equal(report.repository.rootTree, frozenRc4.tree);
    assert.deepEqual(report.repository.frozenRc5Parents, [frozenRc4.commit]);
    assert.deepEqual(report.repository.frozenRc6Parents, [frozenRc5.commit]);
    assert.deepEqual(report.repository.frozenRc7Parents, [frozenRc6.commit]);
    assert.deepEqual(report.repository.headParents, [frozenRc7.commit]);
    assert.deepEqual(
      report.repository.tags.map(({ name }) => name),
      [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag],
    );
    assert.deepEqual(report.violations, []);
  });
});

test("the repository guard accepts the frozen five-commit rc.8 pre-candidate history", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc7, frozenRc8 }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6, frozenRc7 });
    assert.equal(report.ok, true, JSON.stringify(report.violations));
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.repository.commitCount, 5);
    assert.deepEqual(report.repository.headParents, [frozenRc7.commit]);
    assert.equal(report.repository.frozenRc8Exists, true);
    assert.deepEqual(report.repository.frozenRc8Parents, [frozenRc7.commit]);
    assert.equal(report.repository.frozenRc8Tree, report.policy.frozenRc8.tree);
    assert.deepEqual(report.policy.frozenRc8, frozenRc8);
    assert.deepEqual(
      report.repository.tags.map(({ name }) => name),
      [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag],
    );
    assert.deepEqual(report.violations, []);
  });
});

test("the repository guard accepts rc.9 as the sixth product-only commit directly after frozen rc.8", async () => {
  await withRc9CandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc7,
    frozenRc8,
  }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6, frozenRc7, frozenRc8 });
    assert.equal(report.ok, true, JSON.stringify(report.violations));
    assert.equal(report.repository.stage, "candidate");
    assert.equal(report.repository.commitCount, 6);
    assert.deepEqual(report.repository.headParents, [frozenRc8.commit]);
    const rc9Tag = report.repository.tags.find(({ name }) => name === expectedRc9Tag);
    assert.deepEqual(report.repository.currentRc9, {
      commit: report.repository.head,
      parents: [frozenRc8.commit],
      tag: rc9Tag,
    });
    assert.deepEqual(report.policy.currentRc9, {
      expectedParent: frozenRc8.commit,
      expectedTag: expectedRc9Tag,
    });
    assert.deepEqual(
      report.repository.tags.map(({ name }) => name),
      [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag, expectedRc9Tag],
    );
    assert.deepEqual(report.violations, []);
  });
});

test("the repository guard reports a five-commit rc.8 HEAD drift as pre-candidate", async () => {
  await withRc8HeadDriftFixture(async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc8,
    alternateHead,
  }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC8_PRE_CANDIDATE_HEAD_MISMATCH",
      expected: frozenRc8.commit,
      actual: alternateHead,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.8 commit identity", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc8 }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc8: { ...frozenRc8, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC8_COMMIT_MISSING",
      expected: missingCommit,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.8 tree identity", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc8 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc8: { ...frozenRc8, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC8_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc8.tree,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.8 direct parent", async () => {
  await withRc8ParentDriftFixture(async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc7,
    alternateParent,
  }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6, frozenRc7 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC8_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc7.commit],
      actual: [alternateParent],
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.8 annotated tag object", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc8 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc8Tag, "-m", "recreated frozen rc.8 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc8Tag}`]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC8_TAG_OBJECT_MISMATCH",
      tag: expectedRc8Tag,
      expected: frozenRc8.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.8 tag direct commit target", async () => {
  await withCandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc7,
    frozenRc8,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc8Tag, frozenRc7.commit, "-m", "moved frozen rc.8 tag",
    ]);
    const movedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc8Tag}`]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc7,
      frozenRc8: { ...frozenRc8, tagObject: movedTagObject },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC8_TAG_COMMIT_MISMATCH",
      tag: expectedRc8Tag,
      expected: frozenRc8.commit,
      actual: frozenRc7.commit,
    }]);
  });
});

test("the repository guard rejects a missing rc.4 tag", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc4Tag]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_SET_MISMATCH",
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag],
      actual: [expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag],
    }]);
  });
});

test("the repository guard rejects a moved or recreated rc.4 annotated tag", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-f", "-a", expectedRc4Tag, "-m", "moved rc.4"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(violationCodes(report), ["RC4_TAG_OBJECT_MISMATCH", "TAG_COMMIT_MISMATCH"]);
  });
});

test("the repository guard rejects a missing frozen rc.5 tag", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc5Tag]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_SET_MISMATCH",
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag],
      actual: [expectedRc4Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag],
    }]);
  });
});

test("the repository guard rejects a moved or recreated frozen rc.5 annotated tag", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-f", "-a", expectedRc5Tag, "-m", "moved rc.5"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(violationCodes(report), ["RC5_TAG_OBJECT_MISMATCH", "TAG_COMMIT_MISMATCH"]);
  });
});

test("the repository guard rejects a lightweight frozen rc.5 tag", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc5Tag]);
    runGit(root, ["tag", expectedRc5Tag, frozenRc5.commit]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "TAG_NOT_ANNOTATED", tag: expectedRc5Tag }]);
  });
});

test("the repository guard rejects a missing frozen rc.6 tag", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc6Tag]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_SET_MISMATCH",
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag],
      actual: [expectedRc4Tag, expectedRc5Tag, expectedRc7Tag, expectedRc8Tag],
    }]);
  });
});

test("the repository guard rejects a moved or recreated frozen rc.6 annotated tag", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-f", "-a", expectedRc6Tag, "-m", "moved rc.6"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(violationCodes(report), ["RC6_TAG_OBJECT_MISMATCH", "TAG_COMMIT_MISMATCH"]);
  });
});

test("the repository guard rejects drift in the frozen rc.6 tree identity", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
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
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc6Tag]);
    runGit(root, ["tag", expectedRc6Tag, frozenRc6.commit]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "TAG_NOT_ANNOTATED", tag: expectedRc6Tag }]);
  });
});

test("the repository guard rejects drift in the frozen rc.7 tree identity", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc7 }) => {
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
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc7 }) => {
    runGit(root, ["tag", "-d", expectedRc7Tag]);
    runGit(root, ["tag", expectedRc7Tag, frozenRc7.commit]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "TAG_NOT_ANNOTATED", tag: expectedRc7Tag }]);
  });
});

test("the repository guard rejects a recreated frozen rc.7 annotated tag object", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc7 }) => {
    const wrongTagName = "wrong-rc7-object-name";
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", wrongTagName, frozenRc7.commit, "-m", "wrong embedded tag name",
    ]);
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
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc7 }) => {
    const innerTagName = "rc7-inner-tag";
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", innerTagName, frozenRc7.commit, "-m", "inner tag",
    ]);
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
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc7 }) => {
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

test("the repository guard rejects an rc.9 commit without its exact annotated tag", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.9 without tag.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.9 without tag"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC9_TAG_MISSING",
      expected: expectedRc9Tag,
    }]);
  });
});

test("the repository guard rejects an rc.9 tag without its sixth commit", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc9Tag, "-m", "rc.9 without commit"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC8_PRE_CANDIDATE_TAG_SET_MISMATCH",
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag],
      actual: [
        expectedRc4Tag,
        expectedRc5Tag,
        expectedRc6Tag,
        expectedRc7Tag,
        expectedRc8Tag,
        expectedRc9Tag,
      ],
    }]);
  });
});

test("the repository guard rejects a lightweight rc.9 tag", async () => {
  await withRc9CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc9Tag]);
    runGit(root, ["tag", expectedRc9Tag, "HEAD"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC9_TAG_NOT_ANNOTATED", tag: expectedRc9Tag }]);
  });
});

test("the repository guard rejects an rc.9 ref whose annotated object embeds another name", async () => {
  await withRc9CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const wrongTagName = "wrong-rc9-object-name";
    runGit(root, [...gitIdentity, "tag", "-a", wrongTagName, "-m", "wrong rc.9 embedded name"]);
    const wrongTagObject = runGit(root, ["rev-parse", `refs/tags/${wrongTagName}`]);
    runGit(root, ["update-ref", `refs/tags/${expectedRc9Tag}`, wrongTagObject]);
    runGit(root, ["tag", "-d", wrongTagName]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC9_TAG_NAME_MISMATCH",
      tag: expectedRc9Tag,
      expected: expectedRc9Tag,
      actual: wrongTagName,
    }]);
  });
});

test("the repository guard rejects an rc.9 annotated tag that directly targets another tag", async () => {
  await withRc9CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const head = runGit(root, ["rev-parse", "HEAD"]);
    const innerTagName = "rc9-inner-tag";
    runGit(root, [...gitIdentity, "tag", "-a", innerTagName, "-m", "inner rc.9 target"]);
    const innerTagObject = runGit(root, ["rev-parse", `refs/tags/${innerTagName}`]);
    runGit(root, [...gitIdentity, "tag", "-f", "-a", expectedRc9Tag, innerTagName, "-m", "nested rc.9 tag"]);
    runGit(root, ["tag", "-d", innerTagName]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC9_TAG_TARGET_MISMATCH",
      tag: expectedRc9Tag,
      expectedType: "commit",
      actualType: "tag",
      expectedObject: head,
      actualObject: innerTagObject,
    }]);
  });
});

test("the repository guard rejects an rc.9 annotated tag moved away from HEAD", async () => {
  await withRc9CandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc8,
  }) => {
    const head = runGit(root, ["rev-parse", "HEAD"]);
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc9Tag, frozenRc8.commit, "-m", "moved rc.9 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC9_TAG_COMMIT_MISMATCH",
      tag: expectedRc9Tag,
      expected: head,
      actual: frozenRc8.commit,
    }]);
  });
});

test("the repository guard rejects an extra seventh commit after rc.9", async () => {
  await withRc9CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nunauthorized seventh commit.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "unauthorized seventh commit"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC9_EXTRA_COMMIT",
      expected: 6,
      actual: 7,
    }]);
  });
});

test("the repository guard rejects any tag outside the exact rc.4 through rc.9 candidate set", async () => {
  await withRc9CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-a", "unexpected-tag", "-m", "unexpected"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC9_TAG_SET_MISMATCH",
      expected: [
        expectedRc4Tag,
        expectedRc5Tag,
        expectedRc6Tag,
        expectedRc7Tag,
        expectedRc8Tag,
        expectedRc9Tag,
      ],
      actual: [
        expectedRc4Tag,
        expectedRc5Tag,
        expectedRc6Tag,
        expectedRc7Tag,
        expectedRc8Tag,
        expectedRc9Tag,
        "unexpected-tag",
      ],
    }]);
  });
});

test("the repository guard rejects an explicitly forbidden root entry", async () => {
  await withCandidateFixture({ ".codex/agents/host.md": "host-only\n" }, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "FORBIDDEN_ROOT_ENTRY", path: ".codex" }]);
  });
});

test("the repository guard rejects a forbidden host or withdrawn-repository name", async () => {
  await withCandidateFixture({ "release/JIRA-MOCK.md": "forbidden simulator\n" }, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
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
  await withCandidateFixture({ "platform/extra.mjs": "export const extra = true;\n" }, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "UNDECLARED_ROOT_ENTRY", path: "platform" }]);
  });
});
