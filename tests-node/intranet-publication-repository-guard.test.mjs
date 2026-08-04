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
  PRODUCTION_FROZEN_RC9,
  PRODUCTION_FROZEN_RC10,
} from "../scripts/intranet-publication-repository-guard.mjs";

const expectedRc4Tag = "intranet-script-core-0.1.0-rc.4";
const expectedRc5Tag = "intranet-script-core-0.1.0-rc.5";
const expectedRc6Tag = "intranet-script-core-0.1.0-rc.6";
const expectedRc7Tag = "intranet-script-core-0.1.0-rc.7";
const expectedRc8Tag = "intranet-script-core-0.1.0-rc.8";
const expectedRc9Tag = "intranet-script-core-0.1.0-rc.9";
const expectedRc10Tag = "intranet-script-core-0.1.0-rc.10";
const expectedRc11Tag = "intranet-script-core-0.1.0-rc.11";
const gitIdentity = [
  "-c", "user.name=AIAutoTest Guard",
  "-c", "user.email=guard@example.invalid",
];
const frozenRc7ByFixtureRoot = new Map();
const frozenRc8ByFixtureRoot = new Map();
const frozenRc9ByFixtureRoot = new Map();
const frozenRc10ByFixtureRoot = new Map();

function guardRepository(root, options = {}) {
  return guardRepositoryImplementation(root, {
    ...options,
    frozenRc7: options.frozenRc7 || frozenRc7ByFixtureRoot.get(root),
    frozenRc8: options.frozenRc8 || frozenRc8ByFixtureRoot.get(root),
    frozenRc9: options.frozenRc9 || frozenRc9ByFixtureRoot.get(root),
    frozenRc10: options.frozenRc10 || frozenRc10ByFixtureRoot.get(root),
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
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.9 after wrong rc.8 parent.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.9 after wrong rc.8 parent"]);
  runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc9Tag, "-m", "rc.9 prerelease"]);
  const frozenRc9 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc9Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc9ByFixtureRoot.set(fixture.root, frozenRc9);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.10 after wrong rc.8 parent.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.10 after wrong rc.8 parent"]);
  runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc10Tag, "-m", "rc.10 prerelease"]);
  const frozenRc10 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc10Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc10ByFixtureRoot.set(fixture.root, frozenRc10);
  return { ...fixture, frozenRc8, frozenRc9, frozenRc10, alternateParent };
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
  const frozenRc9 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc9Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc9ByFixtureRoot.set(fixture.root, frozenRc9);
  return { ...fixture, frozenRc9 };
}

async function createValidRc10CandidateHistory(rc10Entries = {}) {
  const fixture = await createValidRc9CandidateHistory();
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.10 source-closure remediation.\n",
  );
  for (const [relativePath, content] of Object.entries(rc10Entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.10 source-closure remediation"]);
  runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc10Tag, "-m", "rc.10 prerelease"]);
  const frozenRc10 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc10Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc10ByFixtureRoot.set(fixture.root, frozenRc10);
  return { ...fixture, frozenRc10 };
}

async function createValidRc11CandidateHistory(rc11Entries = {}) {
  const fixture = await createValidRc10CandidateHistory();
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.11 Windows long-path lifecycle remediation.\n",
  );
  for (const [relativePath, content] of Object.entries(rc11Entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.11 Windows long-path lifecycle remediation"]);
  runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc11Tag, "-m", "rc.11 prerelease"]);
  return fixture;
}

async function createRc10HeadDriftHistory() {
  const fixture = await createValidRc10CandidateHistory();
  runGit(fixture.root, ["checkout", "--detach", fixture.frozenRc9.commit]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized seventh-commit sibling.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized seventh-commit sibling"]);
  return { ...fixture, alternateHead: runGit(fixture.root, ["rev-parse", "HEAD"]) };
}

async function withCandidateFixture(entries, action) {
  const fixture = await createValidRc10CandidateHistory(entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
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
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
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
    frozenRc9ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc10CandidateFixture(rc10Entries, action) {
  const fixture = await createValidRc10CandidateHistory(rc10Entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc11CandidateFixture(rc11Entries, action) {
  const fixture = await createValidRc11CandidateHistory(rc11Entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc10HeadDriftFixture(action) {
  const fixture = await createRc10HeadDriftHistory();
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

function violationCodes(report) {
  return report.violations.map(({ code }) => code);
}

test("the production policy freezes rc.4 through failed rc.10 identities", () => {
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
  assert.deepEqual(PRODUCTION_FROZEN_RC9, {
    commit: "526ed145314c3261e7876567c06b3c90de5afead",
    tagObject: "311d214bd65ed194880630bfff39a458ae7f095f",
    tree: "134d83408fd263d8e0adf2d129ce173cfb42cb12",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC10, {
    commit: "2c1965768958b2f8b4a78656f8096e49e1259c01",
    tagObject: "b7db19306174ecd41f4907f680acbacfb2ed89c0",
    tree: "882b7e4e5a4f06d1a0cce9cc0bab6807d88cba03",
  });
});

test("the repository guard preserves the exact rc.4 through rc.10 ancestry", async () => {
  await withCandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc7,
    frozenRc8,
    frozenRc9,
  }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, true);
    assert.equal(report.repository.root, root);
    assert.equal(report.repository.commitCount, 7);
    assert.equal(report.repository.rootCommit, frozenRc4.commit);
    assert.equal(report.repository.rootTree, frozenRc4.tree);
    assert.deepEqual(report.repository.frozenRc5Parents, [frozenRc4.commit]);
    assert.deepEqual(report.repository.frozenRc6Parents, [frozenRc5.commit]);
    assert.deepEqual(report.repository.frozenRc7Parents, [frozenRc6.commit]);
    assert.deepEqual(report.repository.frozenRc8Parents, [frozenRc7.commit]);
    assert.deepEqual(report.repository.frozenRc9Parents, [frozenRc8.commit]);
    assert.deepEqual(report.repository.headParents, [frozenRc9.commit]);
    assert.deepEqual(
      report.repository.tags.map(({ name }) => name),
      [
        expectedRc4Tag,
        expectedRc5Tag,
        expectedRc6Tag,
        expectedRc7Tag,
        expectedRc8Tag,
        expectedRc9Tag,
        expectedRc10Tag,
      ],
    );
    assert.deepEqual(report.violations, []);
  });
});

test("the repository guard preserves frozen rc.8 beneath the seven-commit rc.10 pre-candidate history", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc7, frozenRc8, frozenRc9 }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6, frozenRc7 });
    assert.equal(report.ok, true, JSON.stringify(report.violations));
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.repository.commitCount, 7);
    assert.deepEqual(report.repository.headParents, [frozenRc9.commit]);
    assert.equal(report.repository.frozenRc8Exists, true);
    assert.deepEqual(report.repository.frozenRc8Parents, [frozenRc7.commit]);
    assert.equal(report.repository.frozenRc8Tree, report.policy.frozenRc8.tree);
    assert.deepEqual(report.policy.frozenRc8, frozenRc8);
    assert.deepEqual(
      report.repository.tags.map(({ name }) => name),
      [
        expectedRc4Tag,
        expectedRc5Tag,
        expectedRc6Tag,
        expectedRc7Tag,
        expectedRc8Tag,
        expectedRc9Tag,
        expectedRc10Tag,
      ],
    );
    assert.deepEqual(report.violations, []);
  });
});

test("the repository guard preserves frozen failed rc.9 beneath frozen failed rc.10", async () => {
  await withRc10CandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc7,
    frozenRc8,
    frozenRc9,
  }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6, frozenRc7, frozenRc8 });
    assert.equal(report.ok, true, JSON.stringify(report.violations));
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.repository.commitCount, 7);
    assert.deepEqual(report.repository.headParents, [frozenRc9.commit]);
    assert.equal(report.repository.frozenRc9Exists, true);
    assert.deepEqual(report.repository.frozenRc9Parents, [frozenRc8.commit]);
    assert.equal(report.repository.frozenRc9Tree, frozenRc9.tree);
    assert.deepEqual(report.policy.frozenRc9, frozenRc9);
    assert.equal(report.repository.currentRc11, null);
    assert.deepEqual(
      report.repository.tags.map(({ name }) => name),
      [
        expectedRc4Tag,
        expectedRc5Tag,
        expectedRc6Tag,
        expectedRc7Tag,
        expectedRc8Tag,
        expectedRc9Tag,
        expectedRc10Tag,
      ],
    );
    assert.deepEqual(report.violations, []);
  });
});

test("the repository guard accepts frozen failed rc.10 as the seventh product-only pre-candidate commit", async () => {
  await withRc10CandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc7,
    frozenRc8,
    frozenRc9,
    frozenRc10,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc7,
      frozenRc8,
      frozenRc9,
      frozenRc10,
    });
    assert.equal(report.ok, true, JSON.stringify(report.violations));
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.repository.commitCount, 7);
    assert.deepEqual(report.repository.headParents, [frozenRc9.commit]);
    assert.equal(report.repository.frozenRc10Exists, true);
    assert.deepEqual(report.repository.frozenRc10Parents, [frozenRc9.commit]);
    assert.equal(report.repository.frozenRc10Tree, frozenRc10.tree);
    assert.deepEqual(report.policy.frozenRc10, frozenRc10);
    assert.equal(report.repository.currentRc11, null);
    assert.deepEqual(
      report.repository.tags.map(({ name }) => name),
      [
        expectedRc4Tag,
        expectedRc5Tag,
        expectedRc6Tag,
        expectedRc7Tag,
        expectedRc8Tag,
        expectedRc9Tag,
        expectedRc10Tag,
      ],
    );
    assert.deepEqual(report.violations, []);
  });
});

test("the repository guard accepts rc.11 as the eighth product-only commit directly after frozen rc.10", async () => {
  await withRc11CandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc7,
    frozenRc8,
    frozenRc9,
    frozenRc10,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc7,
      frozenRc8,
      frozenRc9,
      frozenRc10,
    });
    assert.equal(report.ok, true, JSON.stringify(report.violations));
    assert.equal(report.repository.stage, "candidate");
    assert.equal(report.repository.commitCount, 8);
    assert.deepEqual(report.repository.headParents, [frozenRc10.commit]);
    const rc11Tag = report.repository.tags.find(({ name }) => name === expectedRc11Tag);
    assert.deepEqual(report.repository.currentRc11, {
      commit: report.repository.head,
      parents: [frozenRc10.commit],
      tag: rc11Tag,
    });
    assert.deepEqual(report.policy.currentRc11, {
      expectedParent: frozenRc10.commit,
      expectedTag: expectedRc11Tag,
    });
    assert.deepEqual(report.violations, []);
  });
});

test("the repository guard rejects rc.11 unless frozen rc.10 is its direct parent", async () => {
  await withRc10CandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc9,
    frozenRc10,
  }) => {
    runGit(root, ["checkout", "--detach", frozenRc9.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate rc.10 sibling.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate rc.10 sibling"]);
    const alternateParent = runGit(root, ["rev-parse", "HEAD"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.11 with wrong direct parent.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.11 with wrong direct parent"]);
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc11Tag, "-m", "rc.11 prerelease"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC11_PARENT_COMMIT_MISMATCH",
      expected: frozenRc10.commit,
      actual: alternateParent,
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.9 annotated tag object", async () => {
  await withRc10CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc9 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc9Tag, frozenRc9.commit, "-m", "recreated frozen rc.9 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc9Tag}`]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC9_TAG_OBJECT_MISMATCH",
      tag: expectedRc9Tag,
      expected: frozenRc9.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.9 tag direct commit target", async () => {
  await withRc10CandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc8,
    frozenRc9,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc9Tag, frozenRc8.commit, "-m", "moved frozen rc.9 tag",
    ]);
    const movedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc9Tag}`]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc9: { ...frozenRc9, tagObject: movedTagObject },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC9_TAG_COMMIT_MISMATCH",
      tag: expectedRc9Tag,
      expected: frozenRc9.commit,
      actual: frozenRc8.commit,
    }]);
  });
});

test("the repository guard rejects an rc.11 commit without its exact annotated tag", async () => {
  await withRc10CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.11 without tag.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.11 without tag"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC11_TAG_MISSING",
      expected: expectedRc11Tag,
    }]);
  });
});

test("the repository guard reports a seven-commit rc.10 HEAD drift as pre-candidate", async () => {
  await withRc10HeadDriftFixture(async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc10,
    alternateHead,
  }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC10_PRE_CANDIDATE_HEAD_MISMATCH",
      expected: frozenRc10.commit,
      actual: alternateHead,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.10 commit identity", async () => {
  await withRc10CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc10 }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc10: { ...frozenRc10, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC10_COMMIT_MISSING",
      expected: missingCommit,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.10 tree identity", async () => {
  await withRc10CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc10 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc10: { ...frozenRc10, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC10_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc10.tree,
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.10 annotated tag object", async () => {
  await withRc10CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc10 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc10Tag, frozenRc10.commit, "-m", "recreated frozen rc.10 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc10Tag}`]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC10_TAG_OBJECT_MISMATCH",
      tag: expectedRc10Tag,
      expected: frozenRc10.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.10 tag direct commit target", async () => {
  await withRc10CandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc9,
    frozenRc10,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc10Tag, frozenRc9.commit, "-m", "moved frozen rc.10 tag",
    ]);
    const movedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc10Tag}`]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc10: { ...frozenRc10, tagObject: movedTagObject },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC10_TAG_COMMIT_MISMATCH",
      tag: expectedRc10Tag,
      expected: frozenRc10.commit,
      actual: frozenRc9.commit,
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
    assert.deepEqual(report.violations, [
      {
        code: "RC8_COMMIT_MISSING",
        expected: missingCommit,
      },
      {
        code: "RC9_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc8.commit],
      },
    ]);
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
      "tag", "-f", "-a", expectedRc8Tag, frozenRc8.commit, "-m", "recreated frozen rc.8 tag",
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
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag, expectedRc9Tag, expectedRc10Tag],
      actual: [expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag, expectedRc9Tag, expectedRc10Tag],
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
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag, expectedRc9Tag, expectedRc10Tag],
      actual: [expectedRc4Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag, expectedRc9Tag, expectedRc10Tag],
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
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag, expectedRc9Tag, expectedRc10Tag],
      actual: [expectedRc4Tag, expectedRc5Tag, expectedRc7Tag, expectedRc8Tag, expectedRc9Tag, expectedRc10Tag],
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

test("the repository guard rejects an rc.11 tag without its eighth commit", async () => {
  await withCandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc11Tag, "-m", "rc.11 without commit"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC10_PRE_CANDIDATE_TAG_SET_MISMATCH",
      expected: [
        expectedRc4Tag,
        expectedRc5Tag,
        expectedRc6Tag,
        expectedRc7Tag,
        expectedRc8Tag,
        expectedRc9Tag,
        expectedRc10Tag,
      ],
      actual: [
        expectedRc4Tag,
        expectedRc5Tag,
        expectedRc6Tag,
        expectedRc7Tag,
        expectedRc8Tag,
        expectedRc9Tag,
        expectedRc10Tag,
        expectedRc11Tag,
      ],
    }]);
  });
});

test("the repository guard rejects a lightweight rc.11 tag", async () => {
  await withRc11CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc11Tag]);
    runGit(root, ["tag", expectedRc11Tag, "HEAD"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC11_TAG_NOT_ANNOTATED", tag: expectedRc11Tag }]);
  });
});

test("the repository guard rejects an rc.11 ref whose annotated object embeds another name", async () => {
  await withRc11CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const wrongTagName = "wrong-rc11-object-name";
    runGit(root, [...gitIdentity, "tag", "-a", wrongTagName, "-m", "wrong rc.11 embedded name"]);
    const wrongTagObject = runGit(root, ["rev-parse", `refs/tags/${wrongTagName}`]);
    runGit(root, ["update-ref", `refs/tags/${expectedRc11Tag}`, wrongTagObject]);
    runGit(root, ["tag", "-d", wrongTagName]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC11_TAG_NAME_MISMATCH",
      tag: expectedRc11Tag,
      expected: expectedRc11Tag,
      actual: wrongTagName,
    }]);
  });
});

test("the repository guard rejects an rc.11 annotated tag that directly targets another tag", async () => {
  await withRc11CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const head = runGit(root, ["rev-parse", "HEAD"]);
    const innerTagName = "rc11-inner-tag";
    runGit(root, [...gitIdentity, "tag", "-a", innerTagName, "-m", "inner rc.11 target"]);
    const innerTagObject = runGit(root, ["rev-parse", `refs/tags/${innerTagName}`]);
    runGit(root, [...gitIdentity, "tag", "-f", "-a", expectedRc11Tag, innerTagName, "-m", "nested rc.11 tag"]);
    runGit(root, ["tag", "-d", innerTagName]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC11_TAG_TARGET_MISMATCH",
      tag: expectedRc11Tag,
      expectedType: "commit",
      actualType: "tag",
      expectedObject: head,
      actualObject: innerTagObject,
    }]);
  });
});

test("the repository guard rejects an rc.11 annotated tag moved away from HEAD", async () => {
  await withRc11CandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc10,
  }) => {
    const head = runGit(root, ["rev-parse", "HEAD"]);
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc11Tag, frozenRc10.commit, "-m", "moved rc.11 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC11_TAG_COMMIT_MISMATCH",
      tag: expectedRc11Tag,
      expected: head,
      actual: frozenRc10.commit,
    }]);
  });
});

test("the repository guard rejects an extra ninth commit after rc.11", async () => {
  await withRc11CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nunauthorized ninth commit.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "unauthorized ninth commit"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC11_EXTRA_COMMIT",
      expected: 8,
      actual: 9,
    }]);
  });
});

test("the repository guard rejects any tag outside the exact rc.4 through rc.11 candidate set", async () => {
  await withRc11CandidateFixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-a", "unexpected-tag", "-m", "unexpected"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC11_TAG_SET_MISMATCH",
      expected: [
        expectedRc4Tag,
        expectedRc5Tag,
        expectedRc6Tag,
        expectedRc7Tag,
        expectedRc8Tag,
        expectedRc9Tag,
        expectedRc10Tag,
        expectedRc11Tag,
      ],
      actual: [
        expectedRc4Tag,
        expectedRc5Tag,
        expectedRc6Tag,
        expectedRc7Tag,
        expectedRc8Tag,
        expectedRc9Tag,
        expectedRc10Tag,
        expectedRc11Tag,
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
