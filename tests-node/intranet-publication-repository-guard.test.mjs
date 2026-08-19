import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  guardRepository as guardRepositoryImplementation,
  PRODUCTION_FROZEN_RC4,
  PRODUCTION_FROZEN_RC5,
  PRODUCTION_FROZEN_RC6,
  PRODUCTION_FROZEN_RC7,
  PRODUCTION_FROZEN_RC8,
  PRODUCTION_FROZEN_RC9,
  PRODUCTION_FROZEN_RC10,
  PRODUCTION_FROZEN_RC11,
  PRODUCTION_FROZEN_RC12,
  PRODUCTION_FROZEN_RC13,
  PRODUCTION_FROZEN_RC14,
  PRODUCTION_FROZEN_RC15,
  PRODUCTION_FROZEN_RC16,
  PRODUCTION_FROZEN_RC17,
  PRODUCTION_FROZEN_RC18,
  PRODUCTION_FROZEN_RC20,
  PRODUCTION_FROZEN_RC21,
  PRODUCTION_FROZEN_RC22,
  PRODUCTION_FROZEN_RC23,
  PRODUCTION_FROZEN_RC24,
  PRODUCTION_FROZEN_RC25,
  PRODUCTION_FROZEN_RC26,
  PRODUCTION_FROZEN_RC27,
  PRODUCTION_FROZEN_RC28,
  PRODUCTION_FROZEN_RC29,
  PRODUCTION_FROZEN_RC30,
  PRODUCTION_FROZEN_RC31,
  PRODUCTION_FROZEN_RC32,
  PRODUCTION_FROZEN_RC33,
  PRODUCTION_FROZEN_RC34,
  PRODUCTION_FROZEN_RC35,
  PRODUCTION_FROZEN_RC36,
  PRODUCTION_FROZEN_RC37,
  PRODUCTION_FROZEN_RC38,
  PRODUCTION_FROZEN_RC39,
  PRODUCTION_FROZEN_RC40,
  PRODUCTION_FROZEN_RC41,
  PRODUCTION_FROZEN_RC42,
  PRODUCTION_SUPERSEDED_RC20_ATTEMPTS,
} from "../scripts/intranet-publication-repository-guard.mjs";

const expectedRc4Tag = "intranet-script-core-0.1.0-rc.4";
const expectedRc5Tag = "intranet-script-core-0.1.0-rc.5";
const expectedRc6Tag = "intranet-script-core-0.1.0-rc.6";
const expectedRc7Tag = "intranet-script-core-0.1.0-rc.7";
const expectedRc8Tag = "intranet-script-core-0.1.0-rc.8";
const expectedRc9Tag = "intranet-script-core-0.1.0-rc.9";
const expectedRc10Tag = "intranet-script-core-0.1.0-rc.10";
const expectedRc11Tag = "intranet-script-core-0.1.0-rc.11";
const expectedRc12Tag = "intranet-script-core-0.1.0-rc.12";
const expectedRc13Tag = "intranet-script-core-0.1.0-rc.13";
const expectedRc14Tag = "intranet-script-core-0.1.0-rc.14";
const expectedRc15Tag = "intranet-script-core-0.1.0-rc.15";
const expectedRc16Tag = "intranet-script-core-0.1.0-rc.16";
const expectedRc17Tag = "intranet-script-core-0.1.0-rc.17";
const expectedRc18Tag = "intranet-script-core-0.1.0-rc.18";
const expectedRc20Tag = "intranet-script-core-0.1.0-rc.20";
const expectedRc21Tag = "intranet-script-core-0.1.0-rc.21";
const expectedRc22Tag = "intranet-script-core-0.1.0-rc.22";
const expectedRc23Tag = "intranet-script-core-0.1.0-rc.23";
const expectedRc24Tag = "intranet-script-core-0.1.0-rc.24";
const expectedRc25Tag = "intranet-script-core-0.1.0-rc.25";
const expectedRc26Tag = "intranet-script-core-0.1.0-rc.26";
const expectedRc27Tag = "intranet-script-core-0.1.0-rc.27";
const expectedRc28Tag = "intranet-script-core-0.1.0-rc.28";
const expectedRc29Tag = "intranet-script-core-0.1.0-rc.29";
const expectedRc30Tag = "intranet-script-core-0.1.0-rc.30";
const expectedRc31Tag = "intranet-script-core-0.1.0-rc.31";
const expectedRc32Tag = "intranet-script-core-0.1.0-rc.32";
const expectedRc33Tag = "intranet-script-core-0.1.0-rc.33";
const expectedRc34Tag = "intranet-script-core-0.1.0-rc.34";
const expectedRc35Tag = "intranet-script-core-0.1.0-rc.35";
const expectedRc36Tag = "intranet-script-core-0.1.0-rc.36";
const expectedRc37Tag = "intranet-script-core-0.1.0-rc.37";
const expectedRc38Tag = "intranet-script-core-0.1.0-rc.38";
const expectedRc39Tag = "intranet-script-core-0.1.0-rc.39";
const expectedRc40Tag = "intranet-script-core-0.1.0-rc.40";
const expectedRc41Tag = "intranet-script-core-0.1.0-rc.41";
const expectedRc42Tag = "intranet-script-core-0.1.0-rc.42";
const expectedRc43Tag = "intranet-script-core-0.1.0-rc.43";
const gitIdentity = [
  "-c", "user.name=AIAutoTest Guard",
  "-c", "user.email=guard@example.invalid",
];
const productionRepositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const frozenRc7ByFixtureRoot = new Map();
const frozenRc8ByFixtureRoot = new Map();
const frozenRc9ByFixtureRoot = new Map();
const frozenRc10ByFixtureRoot = new Map();
const frozenRc11ByFixtureRoot = new Map();
const frozenRc12ByFixtureRoot = new Map();
const frozenRc13ByFixtureRoot = new Map();
const frozenRc14ByFixtureRoot = new Map();
const frozenRc15ByFixtureRoot = new Map();
const frozenRc16ByFixtureRoot = new Map();
const frozenRc17ByFixtureRoot = new Map();
const frozenRc18ByFixtureRoot = new Map();
const frozenRc20ByFixtureRoot = new Map();
const frozenRc21ByFixtureRoot = new Map();
const frozenRc22ByFixtureRoot = new Map();
const frozenRc23ByFixtureRoot = new Map();
const frozenRc24ByFixtureRoot = new Map();
const frozenRc25ByFixtureRoot = new Map();
const frozenRc26ByFixtureRoot = new Map();
const frozenRc27ByFixtureRoot = new Map();
const frozenRc28ByFixtureRoot = new Map();
const frozenRc29ByFixtureRoot = new Map();
const frozenRc30ByFixtureRoot = new Map();
const frozenRc31ByFixtureRoot = new Map();
const frozenRc32ByFixtureRoot = new Map();
const frozenRc33ByFixtureRoot = new Map();
const frozenRc34ByFixtureRoot = new Map();
const frozenRc35ByFixtureRoot = new Map();
const frozenRc36ByFixtureRoot = new Map();
const frozenRc37ByFixtureRoot = new Map();
const frozenRc38ByFixtureRoot = new Map();
const frozenRc39ByFixtureRoot = new Map();
const frozenRc40ByFixtureRoot = new Map();
const frozenRc41ByFixtureRoot = new Map();
const frozenRc42ByFixtureRoot = new Map();

function guardRepository(root, options = {}) {
  return guardRepositoryImplementation(root, {
    ...options,
    frozenRc7: options.frozenRc7 || frozenRc7ByFixtureRoot.get(root),
    frozenRc8: options.frozenRc8 || frozenRc8ByFixtureRoot.get(root),
    frozenRc9: options.frozenRc9 || frozenRc9ByFixtureRoot.get(root),
    frozenRc10: options.frozenRc10 || frozenRc10ByFixtureRoot.get(root),
    frozenRc11: options.frozenRc11 || frozenRc11ByFixtureRoot.get(root),
    frozenRc12: options.frozenRc12 || frozenRc12ByFixtureRoot.get(root),
    frozenRc13: options.frozenRc13 || frozenRc13ByFixtureRoot.get(root),
    frozenRc14: options.frozenRc14 || frozenRc14ByFixtureRoot.get(root),
    frozenRc15: options.frozenRc15 || frozenRc15ByFixtureRoot.get(root),
    frozenRc16: options.frozenRc16 || frozenRc16ByFixtureRoot.get(root),
    frozenRc17: options.frozenRc17 || frozenRc17ByFixtureRoot.get(root),
    frozenRc18: options.frozenRc18 || frozenRc18ByFixtureRoot.get(root),
    frozenRc20: options.frozenRc20 || frozenRc20ByFixtureRoot.get(root),
    frozenRc21: options.frozenRc21 || frozenRc21ByFixtureRoot.get(root),
    frozenRc22: options.frozenRc22 || frozenRc22ByFixtureRoot.get(root),
    frozenRc23: options.frozenRc23 || frozenRc23ByFixtureRoot.get(root),
    frozenRc24: options.frozenRc24 || frozenRc24ByFixtureRoot.get(root),
    frozenRc25: options.frozenRc25 || frozenRc25ByFixtureRoot.get(root),
    frozenRc26: options.frozenRc26 || frozenRc26ByFixtureRoot.get(root),
    frozenRc27: options.frozenRc27 || frozenRc27ByFixtureRoot.get(root),
    frozenRc28: options.frozenRc28 || frozenRc28ByFixtureRoot.get(root),
    frozenRc29: options.frozenRc29 || frozenRc29ByFixtureRoot.get(root),
    frozenRc30: options.frozenRc30 || frozenRc30ByFixtureRoot.get(root),
    frozenRc31: options.frozenRc31 || frozenRc31ByFixtureRoot.get(root),
    frozenRc32: options.frozenRc32 || frozenRc32ByFixtureRoot.get(root),
    frozenRc33: options.frozenRc33 || frozenRc33ByFixtureRoot.get(root),
    frozenRc34: options.frozenRc34 || frozenRc34ByFixtureRoot.get(root),
    frozenRc35: options.frozenRc35 || frozenRc35ByFixtureRoot.get(root),
    frozenRc36: options.frozenRc36 || frozenRc36ByFixtureRoot.get(root),
    frozenRc37: options.frozenRc37 || frozenRc37ByFixtureRoot.get(root),
    frozenRc38: options.frozenRc38 || frozenRc38ByFixtureRoot.get(root),
    frozenRc39: options.frozenRc39 || frozenRc39ByFixtureRoot.get(root),
    frozenRc40: options.frozenRc40 || frozenRc40ByFixtureRoot.get(root),
    frozenRc41: options.frozenRc41 || frozenRc41ByFixtureRoot.get(root),
    frozenRc42: options.frozenRc42 || frozenRc42ByFixtureRoot.get(root),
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
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.11 after wrong rc.8 parent.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.11 after wrong rc.8 parent"]);
  runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc11Tag, "-m", "rc.11 prerelease"]);
  const frozenRc11 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc11Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc11ByFixtureRoot.set(fixture.root, frozenRc11);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nfailed rc.12 after wrong rc.8 parent.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "failed rc.12 after wrong rc.8 parent"]);
  const frozenRc12 = {
    candidateMirrorTagObject: "a".repeat(40),
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: frozenRc11.commit,
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc12ByFixtureRoot.set(fixture.root, frozenRc12);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nfailed rc.13 after wrong rc.8 parent.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "failed rc.13 after wrong rc.8 parent"]);
  const frozenRc13 = {
    candidateMirrorTagObject: "b".repeat(40),
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: frozenRc12.commit,
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc13ByFixtureRoot.set(fixture.root, frozenRc13);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.14 after wrong rc.8 parent.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.14 after wrong rc.8 parent"]);
  runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc14Tag, "-m", "rc.14 prerelease"]);
  const frozenRc14 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: frozenRc13.commit,
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc14Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc14ByFixtureRoot.set(fixture.root, frozenRc14);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.15 after wrong rc.8 parent.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.15 after wrong rc.8 parent"]);
  runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc15Tag, "-m", "rc.15 prerelease"]);
  const frozenRc15 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: frozenRc14.commit,
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc15Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc15ByFixtureRoot.set(fixture.root, frozenRc15);
  const frozenRc16 = await appendFrozenRc16(fixture.root, frozenRc15.commit);
  frozenRc16ByFixtureRoot.set(fixture.root, frozenRc16);
  const frozenRc17 = await appendFrozenRc17(fixture.root, frozenRc16.commit);
  frozenRc17ByFixtureRoot.set(fixture.root, frozenRc17);
  const frozenRc18 = await appendFrozenRc18(fixture.root, frozenRc17.commit);
  frozenRc18ByFixtureRoot.set(fixture.root, frozenRc18);
  const frozenRc20 = await appendFrozenRc20(fixture.root, frozenRc18.commit);
  frozenRc20ByFixtureRoot.set(fixture.root, frozenRc20);
  const frozenRc21 = await appendFrozenRc21(fixture.root, frozenRc20.commit);
  frozenRc21ByFixtureRoot.set(fixture.root, frozenRc21);
  const frozenRc22 = await appendFrozenRc22(fixture.root, frozenRc21.commit);
  frozenRc22ByFixtureRoot.set(fixture.root, frozenRc22);
  const frozenRc23 = await appendFrozenRc23(fixture.root, frozenRc22.commit);
  frozenRc23ByFixtureRoot.set(fixture.root, frozenRc23);
  const frozenRc24 = await appendFrozenRc24(fixture.root, frozenRc23.commit);
  frozenRc24ByFixtureRoot.set(fixture.root, frozenRc24);
  const frozenRc25 = await appendFrozenRc25(fixture.root, frozenRc24.commit);
  frozenRc25ByFixtureRoot.set(fixture.root, frozenRc25);
  const frozenRc26 = await appendFrozenRc26(fixture.root, frozenRc25.commit);
  frozenRc26ByFixtureRoot.set(fixture.root, frozenRc26);
  const frozenRc27 = await appendFrozenRc27(fixture.root, frozenRc26.commit);
  frozenRc27ByFixtureRoot.set(fixture.root, frozenRc27);
  const frozenRc28 = await appendFrozenRc28(fixture.root, frozenRc27.commit);
  frozenRc28ByFixtureRoot.set(fixture.root, frozenRc28);
  const frozenRc29 = await appendFrozenRc29(fixture.root, frozenRc28.commit);
  frozenRc29ByFixtureRoot.set(fixture.root, frozenRc29);
  const frozenRc30 = await appendFrozenRc30(fixture.root, frozenRc29.commit);
  frozenRc30ByFixtureRoot.set(fixture.root, frozenRc30);
  const frozenRc31 = await appendFrozenRc31(fixture.root, frozenRc30.commit);
  frozenRc31ByFixtureRoot.set(fixture.root, frozenRc31);
  const frozenRc32 = await appendFrozenRc32(fixture.root, frozenRc31.commit);
  frozenRc32ByFixtureRoot.set(fixture.root, frozenRc32);
  const frozenRc33 = await appendFrozenRc33(fixture.root, frozenRc32.commit);
  frozenRc33ByFixtureRoot.set(fixture.root, frozenRc33);
  const frozenRc34 = await appendFrozenRc34(fixture.root, frozenRc33.commit);
  frozenRc34ByFixtureRoot.set(fixture.root, frozenRc34);
  const frozenRc35 = await appendFrozenRc35(fixture.root, frozenRc34.commit);
  frozenRc35ByFixtureRoot.set(fixture.root, frozenRc35);
  const frozenRc36 = await appendFrozenRc36(fixture.root, frozenRc35.commit);
  frozenRc36ByFixtureRoot.set(fixture.root, frozenRc36);
  const frozenRc37 = await appendFrozenRc37(fixture.root, frozenRc36.commit);
  frozenRc37ByFixtureRoot.set(fixture.root, frozenRc37);
  const frozenRc38 = await appendFrozenRc38(fixture.root, frozenRc37.commit);
  frozenRc38ByFixtureRoot.set(fixture.root, frozenRc38);
  const frozenRc39 = await appendFrozenRc39(fixture.root, frozenRc38.commit);
  frozenRc39ByFixtureRoot.set(fixture.root, frozenRc39);
  const frozenRc40 = await appendFrozenRc40(fixture.root, frozenRc39.commit);
  frozenRc40ByFixtureRoot.set(fixture.root, frozenRc40);
  const frozenRc41 = await appendFrozenRc41(fixture.root, frozenRc40.commit);
  frozenRc41ByFixtureRoot.set(fixture.root, frozenRc41);
  const frozenRc42 = await appendFrozenRc42(fixture.root, frozenRc41.commit);
  frozenRc42ByFixtureRoot.set(fixture.root, frozenRc42);
  return {
    ...fixture,
    frozenRc8,
    frozenRc9,
    frozenRc10,
    frozenRc11,
    frozenRc12,
    frozenRc13,
    frozenRc14,
    frozenRc15,
    frozenRc16,
    frozenRc17,
    frozenRc18,
    frozenRc20,
    frozenRc21,
    frozenRc22,
    frozenRc23,
    frozenRc24,
    frozenRc25,
    frozenRc26,
    frozenRc27,
    frozenRc28,
    frozenRc29,
    frozenRc30,
    frozenRc31,
    frozenRc32,
    frozenRc33,
    frozenRc34,
    frozenRc35,
    frozenRc36,
    frozenRc37,
    frozenRc38,
    frozenRc39,
    frozenRc40,
    frozenRc41,
    frozenRc42,
    alternateParent,
  };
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
  const frozenRc11 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc11Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc11ByFixtureRoot.set(fixture.root, frozenRc11);
  return { ...fixture, frozenRc11 };
}

async function createFrozenRc12History(rc12Entries = {}) {
  const fixture = await createValidRc11CandidateHistory();
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nfailed rc.12 sealed without authoritative tag promotion.\n",
  );
  for (const [relativePath, content] of Object.entries(rc12Entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "failed rc.12 sealed candidate"]);
  const frozenRc12 = {
    candidateMirrorTagObject: "a".repeat(40),
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: fixture.frozenRc11.commit,
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc12ByFixtureRoot.set(fixture.root, frozenRc12);
  return { ...fixture, frozenRc12 };
}

async function createValidRc13CandidateHistory({ sealed = false, entries = {} } = {}) {
  const fixture = await createFrozenRc12History();
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.13 candidate remediation.\n",
  );
  for (const [relativePath, content] of Object.entries(entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.13 candidate remediation"]);
  if (sealed) {
    runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc13Tag, "-m", "rc.13 prerelease"]);
  }
  return fixture;
}

async function createFrozenRc13History(rc13Entries = {}) {
  const fixture = await createValidRc13CandidateHistory({ sealed: false, entries: rc13Entries });
  const frozenRc13 = {
    candidateMirrorTagObject: "b".repeat(40),
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: fixture.frozenRc12.commit,
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc13ByFixtureRoot.set(fixture.root, frozenRc13);
  return { ...fixture, frozenRc13 };
}

async function createValidRc14CandidateHistory({ sealed = false, entries = {} } = {}) {
  const fixture = await createFrozenRc13History();
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.14 candidate remediation.\n",
  );
  for (const [relativePath, content] of Object.entries(entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.14 candidate remediation"]);
  if (sealed) {
    runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc14Tag, "-m", "rc.14 prerelease"]);
  }
  return fixture;
}

async function createFrozenRc14History(entries = {}) {
  const fixture = await createValidRc14CandidateHistory({ sealed: true, entries });
  const frozenRc14 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: fixture.frozenRc13.commit,
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc14Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc14ByFixtureRoot.set(fixture.root, frozenRc14);
  return { ...fixture, frozenRc14 };
}

async function createValidRc15CandidateHistory({ sealed = false, entries = {} } = {}) {
  const fixture = await createFrozenRc14History();
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.15 focused MVP candidate.\n",
  );
  for (const [relativePath, content] of Object.entries(entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.15 focused MVP candidate"]);
  if (sealed) {
    runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc15Tag, "-m", "rc.15 prerelease"]);
  }
  return fixture;
}

async function createFrozenRc15History(entries = {}) {
  const fixture = await createValidRc15CandidateHistory({ sealed: true, entries });
  const frozenRc15 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: fixture.frozenRc14.commit,
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc15Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc15ByFixtureRoot.set(fixture.root, frozenRc15);
  return { ...fixture, frozenRc15 };
}

async function appendFrozenRc15(root, parent, { forceTag = false } = {}) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.15 frozen history continuation.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.15 frozen history continuation"]);
  runGit(root, [
    ...gitIdentity,
    "tag",
    ...(forceTag ? ["-f"] : []),
    "-a",
    expectedRc15Tag,
    "-m",
    "rc.15 prerelease",
  ]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc15Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc16(root, parent, { forceTag = false } = {}) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.16 frozen history continuation.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.16 frozen history continuation"]);
  runGit(root, [
    ...gitIdentity,
    "tag",
    ...(forceTag ? ["-f"] : []),
    "-a",
    expectedRc16Tag,
    "-m",
    "rc.16 prerelease",
  ]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc16Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc17(root, parent, { forceTag = false } = {}) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.17 frozen history continuation.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.17 frozen history continuation"]);
  runGit(root, [
    ...gitIdentity,
    "tag",
    ...(forceTag ? ["-f"] : []),
    "-a",
    expectedRc17Tag,
    "-m",
    "rc.17 prerelease",
  ]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc17Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc18(root, parent, { forceTag = false } = {}) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.18 frozen history continuation.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.18 frozen history continuation"]);
  runGit(root, [
    ...gitIdentity,
    "tag",
    ...(forceTag ? ["-f"] : []),
    "-a",
    expectedRc18Tag,
    "-m",
    "rc.18 prerelease",
  ]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc18Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc20(root, parent, entries = {}) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.20 frozen history continuation.\n");
  for (const [relativePath, content] of Object.entries(entries)) {
    await writeEntry(root, relativePath, content);
  }
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.20 frozen history continuation"]);
  return {
    candidateMirrorTagObject: "c".repeat(40),
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc21(root, parent, { forceTag = false } = {}) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.21 frozen history continuation.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.21 frozen history continuation"]);
  runGit(root, [
    ...gitIdentity,
    "tag",
    ...(forceTag ? ["-f"] : []),
    "-a",
    expectedRc21Tag,
    "-m",
    "rc.21 prerelease",
  ]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc21Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc22(root, parent, { forceTag = false } = {}) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.22 frozen history continuation.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.22 frozen history continuation"]);
  runGit(root, [
    ...gitIdentity,
    "tag",
    ...(forceTag ? ["-f"] : []),
    "-a",
    expectedRc22Tag,
    "-m",
    "rc.22 prerelease",
  ]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc22Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc23(root, parent, { forceTag = false } = {}) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.23 frozen history continuation.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.23 frozen history continuation"]);
  runGit(root, [
    ...gitIdentity,
    "tag",
    ...(forceTag ? ["-f"] : []),
    "-a",
    expectedRc23Tag,
    "-m",
    "rc.23 prerelease",
  ]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc23Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc24(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.24 frozen history continuation.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.24 frozen history continuation"]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc25(root, parent, { forceTag = false } = {}) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.25 frozen history continuation.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.25 frozen history continuation"]);
  runGit(root, [
    ...gitIdentity,
    "tag",
    ...(forceTag ? ["-f"] : []),
    "-a",
    expectedRc25Tag,
    "-m",
    "rc.25 prerelease",
  ]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc25Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc26(root, parent, { forceTag = false } = {}) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.26 frozen history continuation.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.26 frozen history continuation"]);
  runGit(root, [
    ...gitIdentity,
    "tag",
    ...(forceTag ? ["-f"] : []),
    "-a",
    expectedRc26Tag,
    "-m",
    "rc.26 prerelease",
  ]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc26Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc27(root, parent, { forceTag = false } = {}) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.27 frozen history continuation.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.27 frozen history continuation"]);
  runGit(root, [
    ...gitIdentity,
    "tag",
    ...(forceTag ? ["-f"] : []),
    "-a",
    expectedRc27Tag,
    "-m",
    "rc.27 prerelease",
  ]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc27Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc28(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.28 prepublication candidate.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.28 prepublication candidate"]);
  runGit(root, [...gitIdentity, "tag", "-a", expectedRc28Tag, "-m", "rc.28 candidate mirror"]);
  const frozenRc28 = {
    candidateMirrorTagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc28Tag}`]),
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
  runGit(root, ["tag", "--delete", expectedRc28Tag]);
  return frozenRc28;
}

async function appendFrozenRc29(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.29 pre-candidate gate.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.29 pre-candidate gate"]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc30(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.30 candidate-mirror gate.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.30 candidate-mirror gate"]);
  runGit(root, [...gitIdentity, "tag", "-a", expectedRc30Tag, "-m", "rc.30 candidate mirror"]);
  const frozenRc30 = {
    candidateMirrorTagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc30Tag}`]),
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
  runGit(root, ["tag", "--delete", expectedRc30Tag]);
  return frozenRc30;
}

async function appendFrozenRc31(root, parent, { forceTag = false } = {}) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.31 frozen published history.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.31 frozen published history"]);
  runGit(root, [
    ...gitIdentity,
    "tag",
    ...(forceTag ? ["-f"] : []),
    "-a",
    expectedRc31Tag,
    "-m",
    "rc.31 prerelease",
  ]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc31Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc32(root, parent, { forceTag = false } = {}) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.32 frozen published history.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "rc.32 frozen published history"]);
  runGit(root, [
    ...gitIdentity,
    "tag",
    ...(forceTag ? ["-f"] : []),
    "-a",
    expectedRc32Tag,
    "-m",
    "rc.32 prerelease",
  ]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc32Tag}`]),
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc33(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.33 clean tagged gate.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.33 clean tagged gate"]);
  runGit(root, [...gitIdentity, "tag", "-a", expectedRc33Tag, "-m", "rc.33 isolated candidate"]);
  const frozenRc33 = {
    candidateMirrorTagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc33Tag}`]),
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
  runGit(root, ["tag", "--delete", expectedRc33Tag]);
  return frozenRc33;
}

async function appendFrozenRc34(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.34 real-generation canary.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.34 real-generation canary"]);
  runGit(root, [...gitIdentity, "tag", "-a", expectedRc34Tag, "-m", "rc.34 isolated candidate"]);
  const frozenRc34 = {
    candidateMirrorTagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc34Tag}`]),
    commit: runGit(root, ["rev-parse", "HEAD"]),
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
  runGit(root, ["tag", "--delete", expectedRc34Tag]);
  return frozenRc34;
}

async function appendFrozenRc35(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.35 real-generation canary.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.35 real-generation canary"]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    commitCount: 31,
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc36(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.36 source canary.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.36 source canary"]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    commitCount: 32,
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc37(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.37 release candidate.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.37 release candidate"]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    commitCount: 33,
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc38(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.38 source canary.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.38 source canary"]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    commitCount: 34,
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc39(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.39 source canary.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.39 source canary"]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    commitCount: 35,
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc40(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.40 artifact canary.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.40 artifact canary"]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    commitCount: 36,
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc41(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.41 source canary.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.41 source canary"]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    commitCount: 37,
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function appendFrozenRc42(root, parent) {
  await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.42 D-path generation.\n");
  runGit(root, ["add", "."]);
  runGit(root, [...gitIdentity, "commit", "-m", "failed rc.42 D-path generation"]);
  return {
    commit: runGit(root, ["rev-parse", "HEAD"]),
    commitCount: 38,
    parent,
    tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
  };
}

async function createValidRc16CandidateHistory({ sealed = false, entries = {} } = {}) {
  const fixture = await createFrozenRc15History();
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.16 global-config isolation fix-forward.\n",
  );
  for (const [relativePath, content] of Object.entries(entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.16 global-config isolation fix-forward"]);
  if (sealed) {
    runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc16Tag, "-m", "rc.16 prerelease"]);
  }
  return fixture;
}

async function createFrozenRc16History(entries = {}) {
  const fixture = await createValidRc16CandidateHistory({ sealed: true, entries });
  const frozenRc16 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: fixture.frozenRc15.commit,
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc16Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc16ByFixtureRoot.set(fixture.root, frozenRc16);
  return { ...fixture, frozenRc16 };
}

async function createValidRc17CandidateHistory({ sealed = false, entries = {} } = {}) {
  const fixture = await createFrozenRc16History();
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.17 Playwright flow fix-forward.\n",
  );
  for (const [relativePath, content] of Object.entries(entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.17 Playwright flow fix-forward"]);
  if (sealed) {
    runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc17Tag, "-m", "rc.17 prerelease"]);
  }
  return fixture;
}

async function createFrozenRc17History(entries = {}) {
  const fixture = await createValidRc17CandidateHistory({ sealed: true, entries });
  const frozenRc17 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: fixture.frozenRc16.commit,
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc17Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc17ByFixtureRoot.set(fixture.root, frozenRc17);
  return { ...fixture, frozenRc17 };
}

async function createValidRc18CandidateHistory({ sealed = false, entries = {} } = {}) {
  const fixture = await createFrozenRc17History();
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nrc.18 isolated OpenCode model selection fix-forward.\n",
  );
  for (const [relativePath, content] of Object.entries(entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.18 isolated OpenCode model selection fix-forward"]);
  if (sealed) {
    runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc18Tag, "-m", "rc.18 prerelease"]);
  }
  return fixture;
}

async function createFrozenRc18History(entries = {}) {
  const fixture = await createValidRc18CandidateHistory({ sealed: true, entries });
  const frozenRc18 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: fixture.frozenRc17.commit,
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc18Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc18ByFixtureRoot.set(fixture.root, frozenRc18);
  return { ...fixture, frozenRc18 };
}

async function createFrozenRc20History(entries = {}) {
  const fixture = await createFrozenRc18History();
  const frozenRc20 = await appendFrozenRc20(fixture.root, fixture.frozenRc18.commit, entries);
  frozenRc20ByFixtureRoot.set(fixture.root, frozenRc20);
  return { ...fixture, frozenRc20 };
}

async function createValidRc21CandidateHistory({ sealed = false, entries = {} } = {}) {
  const fixture = await createFrozenRc20History();
  await writeEntry(fixture.root, "README.md", "# Intranet Script Core\n\nrc.21 fix-forward candidate.\n");
  for (const [relativePath, content] of Object.entries(entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.21 fix-forward candidate"]);
  if (sealed) {
    runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc21Tag, "-m", "rc.21 prerelease"]);
  }
  return fixture;
}

async function createFrozenRc21History(entries = {}) {
  const fixture = await createValidRc21CandidateHistory({ sealed: true, entries });
  const frozenRc21 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: fixture.frozenRc20.commit,
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc21Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc21ByFixtureRoot.set(fixture.root, frozenRc21);
  return { ...fixture, frozenRc21 };
}

async function createValidRc22CandidateHistory({ sealed = false, entries = {} } = {}) {
  const fixture = await createFrozenRc21History();
  await writeEntry(fixture.root, "README.md", "# Intranet Script Core\n\nrc.22 fix-forward candidate.\n");
  for (const [relativePath, content] of Object.entries(entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.22 fix-forward candidate"]);
  if (sealed) {
    runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc22Tag, "-m", "rc.22 prerelease"]);
  }
  return fixture;
}

async function createFrozenRc22History(entries = {}) {
  const fixture = await createValidRc22CandidateHistory({ sealed: true, entries });
  const frozenRc22 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: fixture.frozenRc21.commit,
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc22Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc22ByFixtureRoot.set(fixture.root, frozenRc22);
  return { ...fixture, frozenRc22 };
}

async function createValidRc23CandidateHistory({ sealed = false, entries = {} } = {}) {
  const fixture = await createFrozenRc22History();
  await writeEntry(fixture.root, "README.md", "# Intranet Script Core\n\nrc.23 fix-forward candidate.\n");
  for (const [relativePath, content] of Object.entries(entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.23 fix-forward candidate"]);
  if (sealed) {
    runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc23Tag, "-m", "rc.23 prerelease"]);
  }
  return fixture;
}

async function createFrozenRc23History(entries = {}) {
  const fixture = await createValidRc23CandidateHistory({ sealed: true, entries });
  const frozenRc23 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: fixture.frozenRc22.commit,
    tagObject: runGit(fixture.root, ["rev-parse", `refs/tags/${expectedRc23Tag}`]),
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc23ByFixtureRoot.set(fixture.root, frozenRc23);
  return { ...fixture, frozenRc23 };
}

async function createFrozenRc24History(entries = {}) {
  const fixture = await createFrozenRc23History();
  await writeEntry(fixture.root, "README.md", "# Intranet Script Core\n\nfailed rc.24 prepublication.\n");
  for (const [relativePath, content] of Object.entries(entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "failed rc.24 prepublication"]);
  const frozenRc24 = {
    commit: runGit(fixture.root, ["rev-parse", "HEAD"]),
    parent: fixture.frozenRc23.commit,
    tree: runGit(fixture.root, ["rev-parse", "HEAD^{tree}"]),
  };
  frozenRc24ByFixtureRoot.set(fixture.root, frozenRc24);
  const frozenRc25 = await appendFrozenRc25(fixture.root, frozenRc24.commit);
  frozenRc25ByFixtureRoot.set(fixture.root, frozenRc25);
  const frozenRc26 = await appendFrozenRc26(fixture.root, frozenRc25.commit);
  frozenRc26ByFixtureRoot.set(fixture.root, frozenRc26);
  const frozenRc27 = await appendFrozenRc27(fixture.root, frozenRc26.commit);
  frozenRc27ByFixtureRoot.set(fixture.root, frozenRc27);
  const frozenRc28 = await appendFrozenRc28(fixture.root, frozenRc27.commit);
  frozenRc28ByFixtureRoot.set(fixture.root, frozenRc28);
  const frozenRc29 = await appendFrozenRc29(fixture.root, frozenRc28.commit);
  frozenRc29ByFixtureRoot.set(fixture.root, frozenRc29);
  const frozenRc30 = await appendFrozenRc30(fixture.root, frozenRc29.commit);
  frozenRc30ByFixtureRoot.set(fixture.root, frozenRc30);
  const frozenRc31 = await appendFrozenRc31(fixture.root, frozenRc30.commit);
  frozenRc31ByFixtureRoot.set(fixture.root, frozenRc31);
  const frozenRc32 = await appendFrozenRc32(fixture.root, frozenRc31.commit);
  frozenRc32ByFixtureRoot.set(fixture.root, frozenRc32);
  const frozenRc33 = await appendFrozenRc33(fixture.root, frozenRc32.commit);
  frozenRc33ByFixtureRoot.set(fixture.root, frozenRc33);
  const frozenRc34 = await appendFrozenRc34(fixture.root, frozenRc33.commit);
  frozenRc34ByFixtureRoot.set(fixture.root, frozenRc34);
  const frozenRc35 = await appendFrozenRc35(fixture.root, frozenRc34.commit);
  frozenRc35ByFixtureRoot.set(fixture.root, frozenRc35);
  const frozenRc36 = await appendFrozenRc36(fixture.root, frozenRc35.commit);
  frozenRc36ByFixtureRoot.set(fixture.root, frozenRc36);
  const frozenRc37 = await appendFrozenRc37(fixture.root, frozenRc36.commit);
  frozenRc37ByFixtureRoot.set(fixture.root, frozenRc37);
  const frozenRc38 = await appendFrozenRc38(fixture.root, frozenRc37.commit);
  frozenRc38ByFixtureRoot.set(fixture.root, frozenRc38);
  const frozenRc39 = await appendFrozenRc39(fixture.root, frozenRc38.commit);
  frozenRc39ByFixtureRoot.set(fixture.root, frozenRc39);
  const frozenRc40 = await appendFrozenRc40(fixture.root, frozenRc39.commit);
  frozenRc40ByFixtureRoot.set(fixture.root, frozenRc40);
  const frozenRc41 = await appendFrozenRc41(fixture.root, frozenRc40.commit);
  frozenRc41ByFixtureRoot.set(fixture.root, frozenRc41);
  const frozenRc42 = await appendFrozenRc42(fixture.root, frozenRc41.commit);
  frozenRc42ByFixtureRoot.set(fixture.root, frozenRc42);
  return {
    ...fixture,
    frozenRc24,
    frozenRc25,
    frozenRc26,
    frozenRc27,
    frozenRc28,
    frozenRc29,
    frozenRc30,
    frozenRc31,
    frozenRc32,
    frozenRc33,
    frozenRc34,
    frozenRc35,
    frozenRc36,
    frozenRc37,
    frozenRc38,
    frozenRc39,
    frozenRc40,
    frozenRc41,
    frozenRc42,
  };
}

async function createValidRc43CandidateHistory({ sealed = false, entries = {} } = {}) {
  const fixture = await createFrozenRc24History();
  await writeEntry(fixture.root, "README.md", "# Intranet Script Core\n\nrc.43 fix-forward candidate.\n");
  for (const [relativePath, content] of Object.entries(entries)) {
    await writeEntry(fixture.root, relativePath, content);
  }
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "rc.43 fix-forward candidate"]);
  if (sealed) {
    runGit(fixture.root, [...gitIdentity, "tag", "-a", expectedRc43Tag, "-m", "rc.43 prerelease"]);
  }
  return fixture;
}

async function createRc40HeadDriftHistory() {
  const fixture = await createFrozenRc24History();
  runGit(fixture.root, ["checkout", "--detach", fixture.frozenRc29.commit]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized twenty-sixth-commit rc.30 sibling.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized twenty-sixth-commit rc.30 sibling"]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized twenty-seventh-commit rc.31 child.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized twenty-seventh-commit rc.31 child"]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized twenty-eighth-commit rc.32 child.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized twenty-eighth-commit rc.32 child"]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized twenty-ninth-commit rc.33 child.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized twenty-ninth-commit rc.33 child"]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized thirtieth-commit rc.34 child.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized thirtieth-commit rc.34 child"]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized thirty-first-commit rc.35 child.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized thirty-first-commit rc.35 child"]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized thirty-second-commit rc.36 child.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized thirty-second-commit rc.36 child"]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized thirty-third-commit rc.37 child.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized thirty-third-commit rc.37 child"]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized thirty-fourth-commit rc.38 child.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized thirty-fourth-commit rc.38 child"]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized thirty-fifth-commit rc.39 child.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized thirty-fifth-commit rc.39 child"]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized thirty-sixth-commit rc.40 child.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized thirty-sixth-commit rc.40 child"]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized thirty-seventh-commit rc.41 child.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized thirty-seventh-commit rc.41 child"]);
  await writeEntry(
    fixture.root,
    "README.md",
    "# Intranet Script Core\n\nunauthorized thirty-eighth-commit rc.42 child.\n",
  );
  runGit(fixture.root, ["add", "."]);
  runGit(fixture.root, [...gitIdentity, "commit", "-m", "unauthorized thirty-eighth-commit rc.42 child"]);
  return { ...fixture, alternateHead: runGit(fixture.root, ["rev-parse", "HEAD"]) };
}

async function withCandidateFixture(entries, action) {
  const fixture = await createFrozenRc24History(entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    frozenRc22ByFixtureRoot.delete(fixture.root);
    frozenRc23ByFixtureRoot.delete(fixture.root);
    frozenRc24ByFixtureRoot.delete(fixture.root);
    frozenRc25ByFixtureRoot.delete(fixture.root);
    frozenRc26ByFixtureRoot.delete(fixture.root);
    frozenRc27ByFixtureRoot.delete(fixture.root);
    frozenRc28ByFixtureRoot.delete(fixture.root);
    frozenRc29ByFixtureRoot.delete(fixture.root);
    frozenRc30ByFixtureRoot.delete(fixture.root);
    frozenRc31ByFixtureRoot.delete(fixture.root);
    frozenRc32ByFixtureRoot.delete(fixture.root);
    frozenRc33ByFixtureRoot.delete(fixture.root);
    frozenRc34ByFixtureRoot.delete(fixture.root);
    frozenRc35ByFixtureRoot.delete(fixture.root);
    frozenRc36ByFixtureRoot.delete(fixture.root);
    frozenRc37ByFixtureRoot.delete(fixture.root);
    frozenRc38ByFixtureRoot.delete(fixture.root);
    frozenRc39ByFixtureRoot.delete(fixture.root);
    frozenRc40ByFixtureRoot.delete(fixture.root);
    frozenRc41ByFixtureRoot.delete(fixture.root);
    frozenRc42ByFixtureRoot.delete(fixture.root);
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
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    frozenRc22ByFixtureRoot.delete(fixture.root);
    frozenRc23ByFixtureRoot.delete(fixture.root);
    frozenRc24ByFixtureRoot.delete(fixture.root);
    frozenRc25ByFixtureRoot.delete(fixture.root);
    frozenRc26ByFixtureRoot.delete(fixture.root);
    frozenRc27ByFixtureRoot.delete(fixture.root);
    frozenRc28ByFixtureRoot.delete(fixture.root);
    frozenRc29ByFixtureRoot.delete(fixture.root);
    frozenRc30ByFixtureRoot.delete(fixture.root);
    frozenRc31ByFixtureRoot.delete(fixture.root);
    frozenRc32ByFixtureRoot.delete(fixture.root);
    frozenRc33ByFixtureRoot.delete(fixture.root);
    frozenRc34ByFixtureRoot.delete(fixture.root);
    frozenRc35ByFixtureRoot.delete(fixture.root);
    frozenRc36ByFixtureRoot.delete(fixture.root);
    frozenRc37ByFixtureRoot.delete(fixture.root);
    frozenRc38ByFixtureRoot.delete(fixture.root);
    frozenRc39ByFixtureRoot.delete(fixture.root);
    frozenRc40ByFixtureRoot.delete(fixture.root);
    frozenRc41ByFixtureRoot.delete(fixture.root);
    frozenRc42ByFixtureRoot.delete(fixture.root);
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
  const fixture = await createFrozenRc24History(rc10Entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    frozenRc22ByFixtureRoot.delete(fixture.root);
    frozenRc23ByFixtureRoot.delete(fixture.root);
    frozenRc24ByFixtureRoot.delete(fixture.root);
    frozenRc25ByFixtureRoot.delete(fixture.root);
    frozenRc26ByFixtureRoot.delete(fixture.root);
    frozenRc27ByFixtureRoot.delete(fixture.root);
    frozenRc28ByFixtureRoot.delete(fixture.root);
    frozenRc29ByFixtureRoot.delete(fixture.root);
    frozenRc30ByFixtureRoot.delete(fixture.root);
    frozenRc31ByFixtureRoot.delete(fixture.root);
    frozenRc32ByFixtureRoot.delete(fixture.root);
    frozenRc33ByFixtureRoot.delete(fixture.root);
    frozenRc34ByFixtureRoot.delete(fixture.root);
    frozenRc35ByFixtureRoot.delete(fixture.root);
    frozenRc36ByFixtureRoot.delete(fixture.root);
    frozenRc37ByFixtureRoot.delete(fixture.root);
    frozenRc38ByFixtureRoot.delete(fixture.root);
    frozenRc39ByFixtureRoot.delete(fixture.root);
    frozenRc40ByFixtureRoot.delete(fixture.root);
    frozenRc41ByFixtureRoot.delete(fixture.root);
    frozenRc42ByFixtureRoot.delete(fixture.root);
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
    frozenRc11ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withFrozenRc12Fixture(entries, action) {
  const fixture = await createFrozenRc12History(entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc13CandidateFixture(options, action) {
  const fixture = await createValidRc13CandidateHistory(options);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withFrozenRc13Fixture(entries, action) {
  const fixture = await createFrozenRc24History(entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    frozenRc22ByFixtureRoot.delete(fixture.root);
    frozenRc23ByFixtureRoot.delete(fixture.root);
    frozenRc24ByFixtureRoot.delete(fixture.root);
    frozenRc25ByFixtureRoot.delete(fixture.root);
    frozenRc26ByFixtureRoot.delete(fixture.root);
    frozenRc27ByFixtureRoot.delete(fixture.root);
    frozenRc28ByFixtureRoot.delete(fixture.root);
    frozenRc29ByFixtureRoot.delete(fixture.root);
    frozenRc30ByFixtureRoot.delete(fixture.root);
    frozenRc31ByFixtureRoot.delete(fixture.root);
    frozenRc32ByFixtureRoot.delete(fixture.root);
    frozenRc33ByFixtureRoot.delete(fixture.root);
    frozenRc34ByFixtureRoot.delete(fixture.root);
    frozenRc35ByFixtureRoot.delete(fixture.root);
    frozenRc36ByFixtureRoot.delete(fixture.root);
    frozenRc37ByFixtureRoot.delete(fixture.root);
    frozenRc38ByFixtureRoot.delete(fixture.root);
    frozenRc39ByFixtureRoot.delete(fixture.root);
    frozenRc40ByFixtureRoot.delete(fixture.root);
    frozenRc41ByFixtureRoot.delete(fixture.root);
    frozenRc42ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc14CandidateFixture(options, action) {
  const fixture = await createValidRc14CandidateHistory(options);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc15CandidateFixture(options, action) {
  const fixture = await createValidRc15CandidateHistory(options);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc16CandidateFixture(options, action) {
  const fixture = await createValidRc16CandidateHistory(options);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc17CandidateFixture(options, action) {
  const fixture = await createValidRc17CandidateHistory(options);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withFrozenRc15Fixture(entries, action) {
  const fixture = await createFrozenRc24History(entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    frozenRc22ByFixtureRoot.delete(fixture.root);
    frozenRc23ByFixtureRoot.delete(fixture.root);
    frozenRc24ByFixtureRoot.delete(fixture.root);
    frozenRc25ByFixtureRoot.delete(fixture.root);
    frozenRc26ByFixtureRoot.delete(fixture.root);
    frozenRc27ByFixtureRoot.delete(fixture.root);
    frozenRc28ByFixtureRoot.delete(fixture.root);
    frozenRc29ByFixtureRoot.delete(fixture.root);
    frozenRc30ByFixtureRoot.delete(fixture.root);
    frozenRc31ByFixtureRoot.delete(fixture.root);
    frozenRc32ByFixtureRoot.delete(fixture.root);
    frozenRc33ByFixtureRoot.delete(fixture.root);
    frozenRc34ByFixtureRoot.delete(fixture.root);
    frozenRc35ByFixtureRoot.delete(fixture.root);
    frozenRc36ByFixtureRoot.delete(fixture.root);
    frozenRc37ByFixtureRoot.delete(fixture.root);
    frozenRc38ByFixtureRoot.delete(fixture.root);
    frozenRc39ByFixtureRoot.delete(fixture.root);
    frozenRc40ByFixtureRoot.delete(fixture.root);
    frozenRc41ByFixtureRoot.delete(fixture.root);
    frozenRc42ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withFrozenRc18Fixture(entries, action) {
  const fixture = await createFrozenRc18History(entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withFrozenRc20Fixture(entries, action) {
  const fixture = await createFrozenRc20History(entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc21CandidateFixture(options, action) {
  const fixture = await createValidRc21CandidateHistory(options);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withFrozenRc21Fixture(entries, action) {
  const fixture = await createFrozenRc21History(entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc22CandidateFixture(options, action) {
  const fixture = await createValidRc22CandidateHistory(options);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withFrozenRc22Fixture(entries, action) {
  const fixture = await createFrozenRc24History(entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    frozenRc22ByFixtureRoot.delete(fixture.root);
    frozenRc23ByFixtureRoot.delete(fixture.root);
    frozenRc24ByFixtureRoot.delete(fixture.root);
    frozenRc25ByFixtureRoot.delete(fixture.root);
    frozenRc26ByFixtureRoot.delete(fixture.root);
    frozenRc27ByFixtureRoot.delete(fixture.root);
    frozenRc28ByFixtureRoot.delete(fixture.root);
    frozenRc29ByFixtureRoot.delete(fixture.root);
    frozenRc30ByFixtureRoot.delete(fixture.root);
    frozenRc31ByFixtureRoot.delete(fixture.root);
    frozenRc32ByFixtureRoot.delete(fixture.root);
    frozenRc33ByFixtureRoot.delete(fixture.root);
    frozenRc34ByFixtureRoot.delete(fixture.root);
    frozenRc35ByFixtureRoot.delete(fixture.root);
    frozenRc36ByFixtureRoot.delete(fixture.root);
    frozenRc37ByFixtureRoot.delete(fixture.root);
    frozenRc38ByFixtureRoot.delete(fixture.root);
    frozenRc39ByFixtureRoot.delete(fixture.root);
    frozenRc40ByFixtureRoot.delete(fixture.root);
    frozenRc41ByFixtureRoot.delete(fixture.root);
    frozenRc42ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withRc23CandidateFixture(options, action) {
  const fixture = await createValidRc23CandidateHistory(options);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    frozenRc22ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withFrozenRc23Fixture(entries, action) {
  const fixture = await createFrozenRc24History(entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    frozenRc22ByFixtureRoot.delete(fixture.root);
    frozenRc23ByFixtureRoot.delete(fixture.root);
    frozenRc24ByFixtureRoot.delete(fixture.root);
    frozenRc25ByFixtureRoot.delete(fixture.root);
    frozenRc26ByFixtureRoot.delete(fixture.root);
    frozenRc27ByFixtureRoot.delete(fixture.root);
    frozenRc28ByFixtureRoot.delete(fixture.root);
    frozenRc29ByFixtureRoot.delete(fixture.root);
    frozenRc30ByFixtureRoot.delete(fixture.root);
    frozenRc31ByFixtureRoot.delete(fixture.root);
    frozenRc32ByFixtureRoot.delete(fixture.root);
    frozenRc33ByFixtureRoot.delete(fixture.root);
    frozenRc34ByFixtureRoot.delete(fixture.root);
    frozenRc35ByFixtureRoot.delete(fixture.root);
    frozenRc36ByFixtureRoot.delete(fixture.root);
    frozenRc37ByFixtureRoot.delete(fixture.root);
    frozenRc38ByFixtureRoot.delete(fixture.root);
    frozenRc39ByFixtureRoot.delete(fixture.root);
    frozenRc40ByFixtureRoot.delete(fixture.root);
    frozenRc41ByFixtureRoot.delete(fixture.root);
    frozenRc42ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withFrozenRc25Fixture(entries, action) {
  const fixture = await createFrozenRc24History(entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    frozenRc22ByFixtureRoot.delete(fixture.root);
    frozenRc23ByFixtureRoot.delete(fixture.root);
    frozenRc24ByFixtureRoot.delete(fixture.root);
    frozenRc25ByFixtureRoot.delete(fixture.root);
    frozenRc26ByFixtureRoot.delete(fixture.root);
    frozenRc27ByFixtureRoot.delete(fixture.root);
    frozenRc28ByFixtureRoot.delete(fixture.root);
    frozenRc29ByFixtureRoot.delete(fixture.root);
    frozenRc30ByFixtureRoot.delete(fixture.root);
    frozenRc31ByFixtureRoot.delete(fixture.root);
    frozenRc32ByFixtureRoot.delete(fixture.root);
    frozenRc33ByFixtureRoot.delete(fixture.root);
    frozenRc34ByFixtureRoot.delete(fixture.root);
    frozenRc35ByFixtureRoot.delete(fixture.root);
    frozenRc36ByFixtureRoot.delete(fixture.root);
    frozenRc37ByFixtureRoot.delete(fixture.root);
    frozenRc38ByFixtureRoot.delete(fixture.root);
    frozenRc39ByFixtureRoot.delete(fixture.root);
    frozenRc40ByFixtureRoot.delete(fixture.root);
    frozenRc41ByFixtureRoot.delete(fixture.root);
    frozenRc42ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withFrozenRc26Fixture(entries, action) {
  const fixture = await createFrozenRc24History(entries);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    frozenRc22ByFixtureRoot.delete(fixture.root);
    frozenRc23ByFixtureRoot.delete(fixture.root);
    frozenRc24ByFixtureRoot.delete(fixture.root);
    frozenRc25ByFixtureRoot.delete(fixture.root);
    frozenRc26ByFixtureRoot.delete(fixture.root);
    frozenRc27ByFixtureRoot.delete(fixture.root);
    frozenRc28ByFixtureRoot.delete(fixture.root);
    frozenRc29ByFixtureRoot.delete(fixture.root);
    frozenRc30ByFixtureRoot.delete(fixture.root);
    frozenRc31ByFixtureRoot.delete(fixture.root);
    frozenRc32ByFixtureRoot.delete(fixture.root);
    frozenRc33ByFixtureRoot.delete(fixture.root);
    frozenRc34ByFixtureRoot.delete(fixture.root);
    frozenRc35ByFixtureRoot.delete(fixture.root);
    frozenRc36ByFixtureRoot.delete(fixture.root);
    frozenRc37ByFixtureRoot.delete(fixture.root);
    frozenRc38ByFixtureRoot.delete(fixture.root);
    frozenRc39ByFixtureRoot.delete(fixture.root);
    frozenRc40ByFixtureRoot.delete(fixture.root);
    frozenRc41ByFixtureRoot.delete(fixture.root);
    frozenRc42ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

async function withFrozenRc27Fixture(entries, action) {
  return withFrozenRc26Fixture(entries, action);
}

async function withRc43CandidateFixture(options, action) {
  const fixture = await createValidRc43CandidateHistory(options);
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    frozenRc22ByFixtureRoot.delete(fixture.root);
    frozenRc23ByFixtureRoot.delete(fixture.root);
    frozenRc24ByFixtureRoot.delete(fixture.root);
    frozenRc25ByFixtureRoot.delete(fixture.root);
    frozenRc26ByFixtureRoot.delete(fixture.root);
    frozenRc27ByFixtureRoot.delete(fixture.root);
    frozenRc28ByFixtureRoot.delete(fixture.root);
    frozenRc29ByFixtureRoot.delete(fixture.root);
    frozenRc30ByFixtureRoot.delete(fixture.root);
    frozenRc31ByFixtureRoot.delete(fixture.root);
    frozenRc32ByFixtureRoot.delete(fixture.root);
    frozenRc33ByFixtureRoot.delete(fixture.root);
    frozenRc34ByFixtureRoot.delete(fixture.root);
    frozenRc35ByFixtureRoot.delete(fixture.root);
    frozenRc36ByFixtureRoot.delete(fixture.root);
    frozenRc37ByFixtureRoot.delete(fixture.root);
    frozenRc38ByFixtureRoot.delete(fixture.root);
    frozenRc39ByFixtureRoot.delete(fixture.root);
    frozenRc40ByFixtureRoot.delete(fixture.root);
    frozenRc41ByFixtureRoot.delete(fixture.root);
    frozenRc42ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

const withRc40CandidateFixture = withRc43CandidateFixture;
const withRc36CandidateFixture = withRc43CandidateFixture;
const withRc35CandidateFixture = withRc43CandidateFixture;

async function withRc40HeadDriftFixture(action) {
  const fixture = await createRc40HeadDriftHistory();
  try {
    await action(fixture);
  } finally {
    frozenRc7ByFixtureRoot.delete(fixture.root);
    frozenRc8ByFixtureRoot.delete(fixture.root);
    frozenRc9ByFixtureRoot.delete(fixture.root);
    frozenRc10ByFixtureRoot.delete(fixture.root);
    frozenRc11ByFixtureRoot.delete(fixture.root);
    frozenRc12ByFixtureRoot.delete(fixture.root);
    frozenRc13ByFixtureRoot.delete(fixture.root);
    frozenRc14ByFixtureRoot.delete(fixture.root);
    frozenRc15ByFixtureRoot.delete(fixture.root);
    frozenRc16ByFixtureRoot.delete(fixture.root);
    frozenRc17ByFixtureRoot.delete(fixture.root);
    frozenRc18ByFixtureRoot.delete(fixture.root);
    frozenRc20ByFixtureRoot.delete(fixture.root);
    frozenRc21ByFixtureRoot.delete(fixture.root);
    frozenRc22ByFixtureRoot.delete(fixture.root);
    frozenRc23ByFixtureRoot.delete(fixture.root);
    frozenRc24ByFixtureRoot.delete(fixture.root);
    frozenRc25ByFixtureRoot.delete(fixture.root);
    frozenRc26ByFixtureRoot.delete(fixture.root);
    frozenRc27ByFixtureRoot.delete(fixture.root);
    frozenRc28ByFixtureRoot.delete(fixture.root);
    frozenRc29ByFixtureRoot.delete(fixture.root);
    frozenRc30ByFixtureRoot.delete(fixture.root);
    frozenRc31ByFixtureRoot.delete(fixture.root);
    frozenRc32ByFixtureRoot.delete(fixture.root);
    frozenRc33ByFixtureRoot.delete(fixture.root);
    frozenRc34ByFixtureRoot.delete(fixture.root);
    frozenRc35ByFixtureRoot.delete(fixture.root);
    frozenRc36ByFixtureRoot.delete(fixture.root);
    frozenRc37ByFixtureRoot.delete(fixture.root);
    frozenRc38ByFixtureRoot.delete(fixture.root);
    frozenRc39ByFixtureRoot.delete(fixture.root);
    frozenRc40ByFixtureRoot.delete(fixture.root);
    frozenRc41ByFixtureRoot.delete(fixture.root);
    frozenRc42ByFixtureRoot.delete(fixture.root);
    await fs.rm(fixture.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

function violationCodes(report) {
  return report.violations.map(({ code }) => code);
}

test("the production policy freezes published identities through rc.32 and failed identities through rc.33", () => {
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
  assert.deepEqual(PRODUCTION_FROZEN_RC11, {
    commit: "4e21ae65318d9e9695a68b9aa6efec3616cad8af",
    tagObject: "46dc6cd6f69e8e7f89be265526022e9adaea979e",
    tree: "09efe6ea3b5d7cc72592460a7e6eb41670ddc861",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC12, {
    candidateMirrorTagObject: "9d8711fb859e06e41f28f309516adfe60f674d50",
    commit: "cf3202aadc3226d9f6d09e807c541b9c6fbf1119",
    parent: "4e21ae65318d9e9695a68b9aa6efec3616cad8af",
    tree: "19eafc1bafe2130c2465f9731865109cf1d5d857",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC13, {
    candidateMirrorTagObject: "885d9c1e81f9517e68ed47efd48de8b8902af71a",
    commit: "f90958016e2e8c9da7b88843ba9ec2ea911aaa62",
    parent: "cf3202aadc3226d9f6d09e807c541b9c6fbf1119",
    tree: "6c54ae04f53377dd36dadbfa16e998ed463114aa",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC14, {
    commit: "969a6cf3d62d9d70d759511964099a607b788fc0",
    parent: "f90958016e2e8c9da7b88843ba9ec2ea911aaa62",
    tagObject: "57914213f0891869bc89b00d89638dc02bb84317",
    tree: "669621e38ba255fe13c29ec699c1f674432d05cc",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC15, {
    commit: "fb53468ece6419d9fca6aaac06a909b536800105",
    parent: "969a6cf3d62d9d70d759511964099a607b788fc0",
    tagObject: "5ebb95f9faf5bc42841795d6aa9451de09a47896",
    tree: "af7c57743e8323764f198899bed41666c47f33a5",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC16, {
    commit: "93517497e2964be85d3493c66235d2e64850b9a2",
    parent: "fb53468ece6419d9fca6aaac06a909b536800105",
    tagObject: "664fed989b66b782ceef741b44459848a320724b",
    tree: "b8153a4694ad8bc01380df9b96720ee78305857b",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC17, {
    commit: "823bb55b28c8dae455eb3738e91ecc139fd499d9",
    parent: "93517497e2964be85d3493c66235d2e64850b9a2",
    tagObject: "cd42fb4b3af79a0434ba37c7874be9daaf9f31cd",
    tree: "7936256ab41d38d7cb20e023ab4be118f9924873",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC18, {
    commit: "5cfcc53d218fcbf7d61a4af8c63cefed11012394",
    parent: "823bb55b28c8dae455eb3738e91ecc139fd499d9",
    tagObject: "c35f274cb64c2619c5ecb801e133d47f4330b25b",
    tree: "12e7b96052c563a32d45a004b51cb3350a84248d",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC20, {
    candidateMirrorTagObject: "cc2ff0db51e2337644dc19ddbfa0c3769dd0fdce",
    commit: "2cdf0206d29122b1eccf6b54d1f30d7b378b92b8",
    parent: "5cfcc53d218fcbf7d61a4af8c63cefed11012394",
    tree: "7ff80fd69df90d129e86b8042ba431d74ccb3a00",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC21, {
    commit: "25228c1375cb818a5c27a76306c5a0826bf4928d",
    parent: "2cdf0206d29122b1eccf6b54d1f30d7b378b92b8",
    tagObject: "3644ac34e934d6e7d34053e59d9bba5bb876aeb0",
    tree: "21dc4c58a568e2220a823e9a0f3597216e07d72e",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC22, {
    commit: "7609627ee01c675e66c479915a8aae4ff7a66dad",
    parent: "25228c1375cb818a5c27a76306c5a0826bf4928d",
    tagObject: "5f28ce8efe09a4958e7c4d54f33d1e82084004e5",
    tree: "8d0687c0683c11ba288410d1a12d4b6b3d4ff474",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC23, {
    commit: "4d8a5c52cf86347ced4bb402a6b81056f7939abb",
    parent: "7609627ee01c675e66c479915a8aae4ff7a66dad",
    tagObject: "2a79d5c79ba065ac605e36ee32bed688e8947f25",
    tree: "920a1a1122f5bb3997b4571f79b34933bad00fa4",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC24, {
    commit: "3ced4b16e6bd4c160b15491679ae0c934612b8b8",
    parent: "4d8a5c52cf86347ced4bb402a6b81056f7939abb",
    tree: "fa265f7a36ad88bc0626d46bae73b09b7160bf72",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC25, {
    commit: "04912110a77752bdcaf5a72e0f8da641e1a7481a",
    parent: "3ced4b16e6bd4c160b15491679ae0c934612b8b8",
    tagObject: "edced85a7ad467bb7d514e5a39f021da2fd6f489",
    tree: "6fda1e4c018ea9c0e06fce558043e31561569a05",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC26, {
    commit: "d00c5af0ae833975abe5c7f79951a95b4c2abcdd",
    parent: "04912110a77752bdcaf5a72e0f8da641e1a7481a",
    tagObject: "adb03a05a0c41532245ba04c16e26ae8ffa0c2c1",
    tree: "e52660f5b7b92fc7a4667fbb2b63a47c04964ae3",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC27, {
    commit: "ed0594b6a8b08abb75a2d9b851f87842d720365d",
    parent: "d00c5af0ae833975abe5c7f79951a95b4c2abcdd",
    tagObject: "6c7ee3ff4b6bf597dacc2e7586ef0dfbc0e11c3d",
    tree: "48bb135cc57b4874ce70109ed3a886ca4528ee3f",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC28, {
    candidateMirrorTagObject: "4b78795122c32e5620bdce30ce2f7bbc3edec611",
    commit: "90efccc28a5ade03fcda9691e625c81df29ca0c2",
    parent: "ed0594b6a8b08abb75a2d9b851f87842d720365d",
    tree: "078de194b8d9864da91a1b271a947cf3e0532b85",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC29, {
    commit: "705bd35e44fdb9a0a7d00c62249472fc91fe2535",
    parent: "90efccc28a5ade03fcda9691e625c81df29ca0c2",
    tree: "41f8516e02e1bad643d8b8fc2df74884369a1a13",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC30, {
    candidateMirrorTagObject: "6ff387d546b8131ae93be6ca79a5946b650b6068",
    commit: "69b16d9bb80c3291c48199d9d5c4359f6f4ee37d",
    parent: "705bd35e44fdb9a0a7d00c62249472fc91fe2535",
    tree: "f9b2b51b510738f3493d1754e78273316d1707e9",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC31, {
    commit: "dffc954474db4ec050760b83a2a990a93d5149a9",
    parent: "69b16d9bb80c3291c48199d9d5c4359f6f4ee37d",
    tagObject: "668018a6f80ee676f8580d6217a5dd45430474a4",
    tree: "feee2f57754fa2a6664c91b041d881fd0acd3f13",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC32, {
    commit: "205a085568c511e3d127b84a3e9ed110d4bc925e",
    parent: "dffc954474db4ec050760b83a2a990a93d5149a9",
    tagObject: "f2775946490380c5252cbd362d5350f56b2c70cb",
    tree: "0fd0a0fe8c7650d6a761472d429e8cd0b46a4b51",
  });
  assert.deepEqual(PRODUCTION_FROZEN_RC33, {
    candidateMirrorTagObject: "728362710b3b580e3ec80b6a67b1825cd3ce78bc",
    commit: "773b6c730a6a98f2eef5e9b41ad2947c6c9f17b6",
    parent: "205a085568c511e3d127b84a3e9ed110d4bc925e",
    tree: "e5763992f85a7399f82505fa3afaabdf88ce4ae2",
  });
  assert.deepEqual(PRODUCTION_SUPERSEDED_RC20_ATTEMPTS, [
    {
      attempt: "r1",
      candidateMirrorTagObject: "8be46a17c51c58a59b37c6ee11ac1d04f4bfa8c4",
      commit: "cb6948a1a525af853e9bf34057046e967668f72e",
      parent: "5cfcc53d218fcbf7d61a4af8c63cefed11012394",
      tree: "3ec523bcb1924f75f5f7f5a7685ce48f37c79d3c",
    },
    {
      attempt: "r2",
      candidateMirrorTagObject: "3ce58112bb1192ab4fd5029b3e7fad1f0cbc5a3d",
      commit: "dfd750e1927bdf2a7ed3da88bf4bb8c8a88a6028",
      parent: "5cfcc53d218fcbf7d61a4af8c63cefed11012394",
      tree: "44f52e9b915a1b02059ecd39bae0914c8743c107",
    },
    {
      attempt: "r3",
      candidateMirrorTagObject: "252ee54a5c3d74851aea455f26bc975d73b9fbeb",
      commit: "c90a902e3071db4058f5c2c0794ca895af96a564",
      parent: "5cfcc53d218fcbf7d61a4af8c63cefed11012394",
      tree: "6c7b87571b4695a65165c6e5b5e1d139edb25d34",
    },
  ]);
});

test("the current production repository remains valid through the rc.43 pre-candidate, draft, and sealed lifecycle", () => {
  const report = guardRepositoryImplementation(productionRepositoryRoot);

  assert.equal(report.ok, true, JSON.stringify(report.violations));
  assert.deepEqual(report.violations, []);
  assert.ok(
    ["pre-candidate", "candidate-draft", "candidate-sealed"].includes(report.repository.stage),
    report.repository.stage,
  );
  const candidateExists = report.repository.stage !== "pre-candidate";
  assert.equal(report.repository.commitCount, candidateExists ? 39 : 38);
  if (!candidateExists) {
    assert.equal(report.repository.head, PRODUCTION_FROZEN_RC42.commit);
  }
  assert.equal(report.repository.frozenRc40Exists, true);
  assert.deepEqual(report.repository.frozenRc40Parents, [PRODUCTION_FROZEN_RC39.commit]);
  assert.equal(report.repository.frozenRc40Tree, PRODUCTION_FROZEN_RC40.tree);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc40Tag), false);
  assert.equal(report.repository.frozenRc41Exists, true);
  assert.deepEqual(report.repository.frozenRc41Parents, [PRODUCTION_FROZEN_RC40.commit]);
  assert.equal(report.repository.frozenRc41Tree, PRODUCTION_FROZEN_RC41.tree);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc41Tag), false);
  assert.equal(report.repository.frozenRc42Exists, true);
  assert.deepEqual(report.repository.frozenRc42Parents, [PRODUCTION_FROZEN_RC41.commit]);
  assert.equal(report.repository.frozenRc42Tree, PRODUCTION_FROZEN_RC42.tree);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc42Tag), false);
  const rc43Tag = report.repository.tags.find(({ name }) => name === expectedRc43Tag) || null;
  assert.equal(rc43Tag !== null, report.repository.stage === "candidate-sealed");
  assert.equal(report.repository.frozenRc23Exists, true);
  assert.deepEqual(report.repository.frozenRc23Parents, [PRODUCTION_FROZEN_RC22.commit]);
  assert.equal(report.repository.frozenRc23Tree, PRODUCTION_FROZEN_RC23.tree);
  assert.equal(report.repository.frozenRc24Exists, true);
  assert.deepEqual(report.repository.frozenRc24Parents, [PRODUCTION_FROZEN_RC23.commit]);
  assert.equal(report.repository.frozenRc24Tree, PRODUCTION_FROZEN_RC24.tree);
  assert.equal(report.repository.frozenRc25Exists, true);
  assert.deepEqual(report.repository.frozenRc25Parents, [PRODUCTION_FROZEN_RC24.commit]);
  assert.equal(report.repository.frozenRc25Tree, PRODUCTION_FROZEN_RC25.tree);
  assert.equal(report.repository.frozenRc26Exists, true);
  assert.deepEqual(report.repository.frozenRc26Parents, [PRODUCTION_FROZEN_RC25.commit]);
  assert.equal(report.repository.frozenRc26Tree, PRODUCTION_FROZEN_RC26.tree);
  assert.equal(report.repository.frozenRc27Exists, true);
  assert.deepEqual(report.repository.frozenRc27Parents, [PRODUCTION_FROZEN_RC26.commit]);
  assert.equal(report.repository.frozenRc27Tree, PRODUCTION_FROZEN_RC27.tree);
  assert.equal(report.repository.frozenRc28Exists, true);
  assert.deepEqual(report.repository.frozenRc28Parents, [PRODUCTION_FROZEN_RC27.commit]);
  assert.equal(report.repository.frozenRc28Tree, PRODUCTION_FROZEN_RC28.tree);
  assert.equal(report.repository.frozenRc29Exists, true);
  assert.deepEqual(report.repository.frozenRc29Parents, [PRODUCTION_FROZEN_RC28.commit]);
  assert.equal(report.repository.frozenRc29Tree, PRODUCTION_FROZEN_RC29.tree);
  assert.equal(report.repository.frozenRc30Exists, true);
  assert.deepEqual(report.repository.frozenRc30Parents, [PRODUCTION_FROZEN_RC29.commit]);
  assert.equal(report.repository.frozenRc30Tree, PRODUCTION_FROZEN_RC30.tree);
  assert.equal(report.repository.frozenRc31Exists, true);
  assert.deepEqual(report.repository.frozenRc31Parents, [PRODUCTION_FROZEN_RC30.commit]);
  assert.equal(report.repository.frozenRc31Tree, PRODUCTION_FROZEN_RC31.tree);
  assert.equal(report.repository.frozenRc32Exists, true);
  assert.deepEqual(report.repository.frozenRc32Parents, [PRODUCTION_FROZEN_RC31.commit]);
  assert.equal(report.repository.frozenRc32Tree, PRODUCTION_FROZEN_RC32.tree);
  assert.equal(report.repository.frozenRc33Exists, true);
  assert.deepEqual(report.repository.frozenRc33Parents, [PRODUCTION_FROZEN_RC32.commit]);
  assert.equal(report.repository.frozenRc33Tree, PRODUCTION_FROZEN_RC33.tree);
  assert.equal(report.repository.frozenRc34Exists, true);
  assert.deepEqual(report.repository.frozenRc34Parents, [PRODUCTION_FROZEN_RC33.commit]);
  assert.equal(report.repository.frozenRc34Tree, PRODUCTION_FROZEN_RC34.tree);
  assert.equal(report.repository.frozenRc35Exists, true);
  assert.deepEqual(report.repository.frozenRc35Parents, [PRODUCTION_FROZEN_RC34.commit]);
  assert.equal(report.repository.frozenRc35Tree, PRODUCTION_FROZEN_RC35.tree);
  assert.equal(report.repository.frozenRc36Exists, true);
  assert.deepEqual(report.repository.frozenRc36Parents, [PRODUCTION_FROZEN_RC35.commit]);
  assert.equal(report.repository.frozenRc36Tree, PRODUCTION_FROZEN_RC36.tree);
  assert.equal(report.repository.frozenRc37Exists, true);
  assert.deepEqual(report.repository.frozenRc37Parents, [PRODUCTION_FROZEN_RC36.commit]);
  assert.equal(report.repository.frozenRc37Tree, PRODUCTION_FROZEN_RC37.tree);
  assert.equal(report.repository.frozenRc38Exists, true);
  assert.deepEqual(report.repository.frozenRc38Parents, [PRODUCTION_FROZEN_RC37.commit]);
  assert.equal(report.repository.frozenRc38Tree, PRODUCTION_FROZEN_RC38.tree);
  assert.equal(report.repository.frozenRc39Exists, true);
  assert.deepEqual(report.repository.frozenRc39Parents, [PRODUCTION_FROZEN_RC38.commit]);
  assert.equal(report.repository.frozenRc39Tree, PRODUCTION_FROZEN_RC39.tree);
  assert.deepEqual(report.policy.frozenRc23, PRODUCTION_FROZEN_RC23);
  assert.deepEqual(report.policy.frozenRc24, PRODUCTION_FROZEN_RC24);
  assert.deepEqual(report.policy.frozenRc25, PRODUCTION_FROZEN_RC25);
  assert.deepEqual(report.policy.frozenRc26, PRODUCTION_FROZEN_RC26);
  assert.deepEqual(report.policy.frozenRc27, PRODUCTION_FROZEN_RC27);
  assert.deepEqual(report.policy.frozenRc28, PRODUCTION_FROZEN_RC28);
  assert.deepEqual(report.policy.frozenRc29, PRODUCTION_FROZEN_RC29);
  assert.deepEqual(report.policy.frozenRc30, PRODUCTION_FROZEN_RC30);
  assert.deepEqual(report.policy.frozenRc31, PRODUCTION_FROZEN_RC31);
  assert.deepEqual(report.policy.frozenRc32, PRODUCTION_FROZEN_RC32);
  assert.deepEqual(report.policy.frozenRc33, PRODUCTION_FROZEN_RC33);
  assert.deepEqual(report.policy.frozenRc34, PRODUCTION_FROZEN_RC34);
  assert.deepEqual(report.policy.frozenRc35, PRODUCTION_FROZEN_RC35);
  assert.deepEqual(report.policy.frozenRc36, PRODUCTION_FROZEN_RC36);
  assert.deepEqual(report.policy.frozenRc37, PRODUCTION_FROZEN_RC37);
  assert.deepEqual(report.policy.frozenRc38, PRODUCTION_FROZEN_RC38);
  assert.deepEqual(report.policy.frozenRc39, PRODUCTION_FROZEN_RC39);
  assert.deepEqual(report.policy.frozenRc40, PRODUCTION_FROZEN_RC40);
  assert.deepEqual(report.policy.frozenRc41, PRODUCTION_FROZEN_RC41);
  assert.deepEqual(report.policy.frozenRc42, PRODUCTION_FROZEN_RC42);
  assert.deepEqual(report.policy.currentRc43, {
    expectedParent: PRODUCTION_FROZEN_RC42.commit,
    expectedTag: expectedRc43Tag,
  });
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc24Tag), false);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc25Tag), true);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc26Tag), true);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc27Tag), true);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc28Tag), false);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc29Tag), false);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc30Tag), false);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc31Tag), true);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc32Tag), true);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc33Tag), false);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc34Tag), false);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc35Tag), false);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc36Tag), false);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc37Tag), false);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc38Tag), false);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc39Tag), false);

  assert.deepEqual(
    report.repository.headParents,
    [candidateExists ? PRODUCTION_FROZEN_RC42.commit : PRODUCTION_FROZEN_RC41.commit],
  );
  assert.deepEqual(
    report.repository.currentRc43,
    candidateExists
      ? {
          commit: report.repository.head,
          parents: [PRODUCTION_FROZEN_RC42.commit],
          tag: rc43Tag,
        }
      : null,
  );
});

test("the committed rc.29 failure remains the untagged frozen parent for rc.30", () => {
  const report = guardRepositoryImplementation(productionRepositoryRoot);

  assert.equal(report.ok, true, JSON.stringify(report.violations));
  assert.equal(report.repository.frozenRc29Exists, true);
  assert.deepEqual(report.repository.frozenRc29Parents, [PRODUCTION_FROZEN_RC28.commit]);
  assert.equal(report.repository.frozenRc29Tree, PRODUCTION_FROZEN_RC29.tree);
  assert.deepEqual(report.policy.frozenRc29, PRODUCTION_FROZEN_RC29);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc29Tag), false);
});

test("the committed rc.30 failure remains the untagged frozen parent for rc.31", () => {
  const report = guardRepositoryImplementation(productionRepositoryRoot);

  assert.equal(report.ok, true, JSON.stringify(report.violations));
  assert.equal(report.repository.frozenRc30Exists, true);
  assert.deepEqual(report.repository.frozenRc30Parents, [PRODUCTION_FROZEN_RC29.commit]);
  assert.equal(report.repository.frozenRc30Tree, PRODUCTION_FROZEN_RC30.tree);
  assert.deepEqual(report.policy.frozenRc30, PRODUCTION_FROZEN_RC30);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc30Tag), false);
});

test("the committed rc.33 failure remains the untagged frozen parent for rc.34", () => {
  const report = guardRepositoryImplementation(productionRepositoryRoot);

  assert.equal(report.ok, true, JSON.stringify(report.violations));
  assert.equal(report.repository.frozenRc33Exists, true);
  assert.deepEqual(report.repository.frozenRc33Parents, [PRODUCTION_FROZEN_RC32.commit]);
  assert.equal(report.repository.frozenRc33Tree, PRODUCTION_FROZEN_RC33.tree);
  assert.deepEqual(report.policy.frozenRc33, PRODUCTION_FROZEN_RC33);
  assert.equal(report.repository.tags.some(({ name }) => name === expectedRc33Tag), false);
});

test("the rc.35 failed-canary identity is frozen for rc.36 governance", () => {
  assert.deepEqual(PRODUCTION_FROZEN_RC35, {
    commit: "08d4ca928d4eec5e96506cdaf726c64f14837924",
    commitCount: 31,
    parent: "c429bf69ea24a3a5325789701fca52faae9b0568",
    tree: "b2d7f3c2a5fe53bc69c56ed7d3eee1f17b85ef55",
  });
});

test("the rc.36 failed-canary identity is frozen for rc.37 governance", () => {
  assert.deepEqual(PRODUCTION_FROZEN_RC36, {
    commit: "d22ac9fdce1144f8b67bfee3b365559ee92f5b9b",
    commitCount: 32,
    parent: "08d4ca928d4eec5e96506cdaf726c64f14837924",
    tree: "748bd9a1df0c92e70a59c3bf2d898ac98121e578",
  });
});

test("the rc.37 identity remains frozen in rc.39 governance", () => {
  assert.deepEqual(PRODUCTION_FROZEN_RC37, {
    commit: "6e092da2ab2c27ffc0153e47c9f4d14bf7bf66ec",
    commitCount: 33,
    parent: "d22ac9fdce1144f8b67bfee3b365559ee92f5b9b",
    tree: "1fab8a7b5b6e355ee0bb72b6490e864b4fdc1267",
  });
});

test("the rc.38 failed-canary identity is frozen for rc.39 governance", () => {
  assert.deepEqual(PRODUCTION_FROZEN_RC38, {
    commit: "f9a79c6dfe4d914ad9bb849bb923f91d2caa800d",
    commitCount: 34,
    parent: "6e092da2ab2c27ffc0153e47c9f4d14bf7bf66ec",
    tree: "347164fd98766ba32fb229fb155e7881b2e9546c",
  });
});

test("the rc.39 failed-canary identity is frozen for rc.40 governance", () => {
  assert.deepEqual(PRODUCTION_FROZEN_RC39, {
    commit: "04082eb7ad7b0488fd814e13daaacfc66babe713",
    commitCount: 35,
    parent: "f9a79c6dfe4d914ad9bb849bb923f91d2caa800d",
    tree: "388a7e6e3e9fe467355e0fbef64290a6185fc20a",
  });
});

test("the rc.40 failed artifact-canary identity is frozen for rc.41 governance", () => {
  assert.deepEqual(PRODUCTION_FROZEN_RC40, {
    commit: "1a3a670ba0a2663116f933b1731e7a391d60c139",
    commitCount: 36,
    parent: "04082eb7ad7b0488fd814e13daaacfc66babe713",
    tree: "036367028847ab8a1819f0534898deaf276c1c4a",
  });
});

test("the rc.41 failed source-canary identity is frozen for rc.42 governance", () => {
  assert.deepEqual(PRODUCTION_FROZEN_RC41, {
    commit: "51e31037a997df6ff50cfca015234c384e4ba23f",
    commitCount: 37,
    parent: "1a3a670ba0a2663116f933b1731e7a391d60c139",
    tree: "ca19c37ae99dfd53d6a648bc161202d8a5a2708d",
  });
});

test("the rc.42 failed D-path identity is frozen for rc.43 governance", () => {
  assert.deepEqual(PRODUCTION_FROZEN_RC42, {
    commit: "e95fd44c8706a4a774986ddffe007ee600d85a44",
    commitCount: 38,
    parent: PRODUCTION_FROZEN_RC41.commit,
    tree: "b35baf0917bbcae065e48ef89e1b62aaee5e9228",
  });
});

test("an isolated exact frozen rc.42 fixture is the untagged rc.43 pre-candidate", async () => {
  await withFrozenRc22Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc36,
    frozenRc37,
    frozenRc38,
    frozenRc39,
    frozenRc40,
    frozenRc41,
    frozenRc42,
  }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });

    assert.equal(report.ok, true, JSON.stringify(report.violations));
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.repository.commitCount, 38);
    assert.equal(report.repository.head, frozenRc42.commit);
    assert.deepEqual(report.repository.headParents, [frozenRc41.commit]);
    assert.equal(report.repository.frozenRc37Exists, true);
    assert.deepEqual(report.repository.frozenRc37Parents, [frozenRc36.commit]);
    assert.equal(report.repository.frozenRc37Tree, frozenRc37.tree);
    assert.equal(report.repository.frozenRc38Exists, true);
    assert.deepEqual(report.repository.frozenRc38Parents, [frozenRc37.commit]);
    assert.equal(report.repository.frozenRc38Tree, frozenRc38.tree);
    assert.equal(report.repository.frozenRc39Exists, true);
    assert.deepEqual(report.repository.frozenRc39Parents, [frozenRc38.commit]);
    assert.equal(report.repository.frozenRc39Tree, frozenRc39.tree);
    assert.equal(report.repository.frozenRc40Exists, true);
    assert.deepEqual(report.repository.frozenRc40Parents, [frozenRc39.commit]);
    assert.equal(report.repository.frozenRc40Tree, frozenRc40.tree);
    assert.equal(report.repository.frozenRc41Exists, true);
    assert.deepEqual(report.repository.frozenRc41Parents, [frozenRc40.commit]);
    assert.equal(report.repository.frozenRc41Tree, frozenRc41.tree);
    assert.equal(report.repository.frozenRc42Exists, true);
    assert.deepEqual(report.repository.frozenRc42Parents, [frozenRc41.commit]);
    assert.equal(report.repository.frozenRc42Tree, frozenRc42.tree);
    assert.equal(report.repository.currentRc43, null);
    assert.deepEqual(report.policy.currentRc43, {
      expectedParent: frozenRc42.commit,
      expectedTag: expectedRc43Tag,
    });
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc37Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc38Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc39Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc40Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc41Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc42Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc43Tag), false);
  });
});

test("the rc.34 failed-canary identity remains frozen in rc.39 governance", () => {
  assert.deepEqual(PRODUCTION_FROZEN_RC34, {
    candidateMirrorTagObject: "9475247804a232d4f7e5867f8cd01a2d77ef8a25",
    commit: "c429bf69ea24a3a5325789701fca52faae9b0568",
    parent: PRODUCTION_FROZEN_RC33.commit,
    tree: "49f81200864566686f01abf9a209671483aeff51",
  });
});

test("the repository guard preserves published history and failed releases inside rc.43 pre-candidate", async () => {
  await withFrozenRc15Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc14,
    frozenRc15,
    frozenRc16,
    frozenRc17,
    frozenRc18,
    frozenRc20,
    frozenRc21,
    frozenRc22,
    frozenRc23,
    frozenRc24,
    frozenRc25,
    frozenRc26,
    frozenRc27,
    frozenRc28,
    frozenRc29,
    frozenRc30,
    frozenRc31,
    frozenRc32,
    frozenRc33,
    frozenRc34,
    frozenRc35,
    frozenRc36,
    frozenRc37,
    frozenRc38,
    frozenRc39,
    frozenRc40,
    frozenRc41,
    frozenRc42,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc14,
      frozenRc15,
      frozenRc16,
      frozenRc17,
      frozenRc18,
      frozenRc20,
      frozenRc21,
      frozenRc22,
      frozenRc23,
      frozenRc24,
      frozenRc25,
      frozenRc26,
      frozenRc27,
      frozenRc28,
      frozenRc29,
      frozenRc30,
      frozenRc31,
      frozenRc32,
      frozenRc33,
      frozenRc34,
      frozenRc35,
      frozenRc36,
      frozenRc37,
      frozenRc38,
      frozenRc39,
      frozenRc40,
      frozenRc41,
      frozenRc42,
    });
    assert.equal(report.ok, true, JSON.stringify(report.violations));
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.repository.head, frozenRc42.commit);
    assert.equal(report.repository.commitCount, 38);
    assert.deepEqual(report.repository.frozenRc14Parents, [frozenRc14.parent]);
    assert.equal(report.repository.frozenRc14Tree, frozenRc14.tree);
    assert.deepEqual(report.repository.frozenRc15Parents, [frozenRc15.parent]);
    assert.equal(report.repository.frozenRc15Tree, frozenRc15.tree);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc12Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc13Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc14Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc15Tag), true);
    assert.deepEqual(report.repository.frozenRc16Parents, [frozenRc16.parent]);
    assert.equal(report.repository.frozenRc16Tree, frozenRc16.tree);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc16Tag), true);
    assert.deepEqual(report.repository.frozenRc17Parents, [frozenRc17.parent]);
    assert.equal(report.repository.frozenRc17Tree, frozenRc17.tree);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc17Tag), true);
    assert.deepEqual(report.repository.frozenRc18Parents, [frozenRc18.parent]);
    assert.equal(report.repository.frozenRc18Tree, frozenRc18.tree);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc18Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === "intranet-script-core-0.1.0-rc.19"), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc20Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc21Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc22Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc23Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc24Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc25Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc26Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc27Tag), true);
    assert.deepEqual(report.policy.frozenRc14, frozenRc14);
    assert.deepEqual(report.policy.frozenRc15, frozenRc15);
    assert.deepEqual(report.policy.frozenRc16, frozenRc16);
    assert.deepEqual(report.policy.frozenRc17, frozenRc17);
    assert.deepEqual(report.policy.frozenRc18, frozenRc18);
    assert.deepEqual(report.policy.frozenRc20, frozenRc20);
    assert.deepEqual(report.policy.frozenRc21, frozenRc21);
    assert.deepEqual(report.policy.frozenRc22, frozenRc22);
    assert.deepEqual(report.policy.frozenRc23, frozenRc23);
    assert.deepEqual(report.policy.frozenRc24, frozenRc24);
    assert.deepEqual(report.policy.frozenRc25, frozenRc25);
    assert.deepEqual(report.policy.frozenRc26, frozenRc26);
    assert.deepEqual(report.policy.frozenRc27, frozenRc27);
    assert.deepEqual(report.repository.frozenRc28Parents, [frozenRc27.commit]);
    assert.equal(report.repository.frozenRc28Tree, frozenRc28.tree);
    assert.deepEqual(report.policy.frozenRc28, frozenRc28);
    assert.deepEqual(report.repository.frozenRc29Parents, [frozenRc28.commit]);
    assert.equal(report.repository.frozenRc29Tree, frozenRc29.tree);
    assert.deepEqual(report.policy.frozenRc29, frozenRc29);
    assert.deepEqual(report.repository.frozenRc30Parents, [frozenRc29.commit]);
    assert.equal(report.repository.frozenRc30Tree, frozenRc30.tree);
    assert.deepEqual(report.policy.frozenRc30, frozenRc30);
    assert.deepEqual(report.repository.frozenRc31Parents, [frozenRc30.commit]);
    assert.equal(report.repository.frozenRc31Tree, frozenRc31.tree);
    assert.deepEqual(report.policy.frozenRc31, frozenRc31);
    assert.deepEqual(report.repository.frozenRc32Parents, [frozenRc31.commit]);
    assert.equal(report.repository.frozenRc32Tree, frozenRc32.tree);
    assert.deepEqual(report.policy.frozenRc32, frozenRc32);
    assert.deepEqual(report.repository.frozenRc33Parents, [frozenRc32.commit]);
    assert.equal(report.repository.frozenRc33Tree, frozenRc33.tree);
    assert.deepEqual(report.policy.frozenRc33, frozenRc33);
    assert.deepEqual(report.repository.frozenRc34Parents, [frozenRc33.commit]);
    assert.equal(report.repository.frozenRc34Tree, frozenRc34.tree);
    assert.deepEqual(report.policy.frozenRc34, frozenRc34);
    assert.deepEqual(report.repository.frozenRc35Parents, [frozenRc34.commit]);
    assert.equal(report.repository.frozenRc35Tree, frozenRc35.tree);
    assert.deepEqual(report.policy.frozenRc35, frozenRc35);
    assert.deepEqual(report.repository.frozenRc36Parents, [frozenRc35.commit]);
    assert.equal(report.repository.frozenRc36Tree, frozenRc36.tree);
    assert.deepEqual(report.policy.frozenRc36, frozenRc36);
    assert.deepEqual(report.repository.frozenRc37Parents, [frozenRc36.commit]);
    assert.equal(report.repository.frozenRc37Tree, frozenRc37.tree);
    assert.deepEqual(report.policy.frozenRc37, frozenRc37);
    assert.deepEqual(report.repository.frozenRc40Parents, [frozenRc39.commit]);
    assert.equal(report.repository.frozenRc40Tree, frozenRc40.tree);
    assert.deepEqual(report.policy.frozenRc40, frozenRc40);
    assert.deepEqual(report.repository.frozenRc41Parents, [frozenRc40.commit]);
    assert.equal(report.repository.frozenRc41Tree, frozenRc41.tree);
    assert.deepEqual(report.policy.frozenRc41, frozenRc41);
    assert.deepEqual(report.repository.frozenRc42Parents, [frozenRc41.commit]);
    assert.equal(report.repository.frozenRc42Tree, frozenRc42.tree);
    assert.deepEqual(report.policy.frozenRc42, frozenRc42);
  });
});

test("the repository guard rejects frozen rc.18 as an incomplete pre-candidate history", async () => {
  await withFrozenRc18Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc18 }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6, frozenRc18 });
    assert.equal(report.ok, false);
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.repository.head, frozenRc18.commit);
    assert.deepEqual(report.violations, [{
      code: "HISTORY_COMMIT_COUNT_MISMATCH",
      expected: 38,
      actual: 15,
    }]);
  });
});

test("the repository guard rejects any authoritative rc.13 tag ref", async () => {
  await withFrozenRc13Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc13 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", expectedRc13Tag, frozenRc13.commit, "-m", "forbidden authoritative rc.13 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6, frozenRc13 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC13_TAG_REF_FORBIDDEN",
      tag: expectedRc13Tag,
      candidateMirrorTagObject: frozenRc13.candidateMirrorTagObject,
    }]);
  });
});

test("the repository guard rejects canonical failed rc.20 alone as an incomplete rc.43 pre-candidate", async () => {
  await withFrozenRc20Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc18,
    frozenRc20,
  }) => {
    for (const objectId of [
      PRODUCTION_FROZEN_RC20.candidateMirrorTagObject,
      ...PRODUCTION_SUPERSEDED_RC20_ATTEMPTS.map(({ candidateMirrorTagObject }) => (
        candidateMirrorTagObject
      )),
    ]) {
      const objectCheck = spawnSync("git", ["-C", root, "cat-file", "-e", objectId], {
        encoding: "utf8",
        windowsHide: true,
      });
      assert.equal(objectCheck.error, undefined);
      assert.equal(objectCheck.signal, null);
      assert.notEqual(objectCheck.status, 0);
    }
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc18,
      frozenRc20,
    });
    assert.equal(report.ok, false);
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.repository.commitCount, 16);
    assert.deepEqual(report.repository.headParents, [frozenRc18.commit]);
    assert.equal(report.repository.frozenRc20Exists, true);
    assert.deepEqual(report.repository.frozenRc20Parents, [frozenRc18.commit]);
    assert.equal(report.repository.frozenRc20Tree, frozenRc20.tree);
    assert.deepEqual(report.violations, [{
      code: "HISTORY_COMMIT_COUNT_MISMATCH",
      expected: 38,
      actual: 16,
    }]);
    assert.deepEqual(report.policy.frozenRc20, frozenRc20);
    assert.deepEqual(report.policy.supersededRc20Attempts, PRODUCTION_SUPERSEDED_RC20_ATTEMPTS);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc12Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc13Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc14Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc15Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc16Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc17Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc18Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc20Tag), false);
  });
});

test("the repository guard accepts an untagged rc.43 sole child of frozen rc.42 as candidate-draft", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc40,
    frozenRc42,
  }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, true, JSON.stringify(report.violations));
    assert.equal(report.repository.stage, "candidate-draft");
    assert.equal(report.repository.commitCount, 39);
    assert.deepEqual(report.repository.headParents, [frozenRc42.commit]);
    assert.deepEqual(report.repository.currentRc43, {
      commit: report.repository.head,
      parents: [frozenRc42.commit],
      tag: null,
    });
    assert.deepEqual(report.policy.currentRc43, {
      expectedParent: frozenRc42.commit,
      expectedTag: expectedRc43Tag,
    });
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc20Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc21Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc22Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc23Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc24Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc25Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc26Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc27Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc28Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc29Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc30Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc31Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc32Tag), true);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc33Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc34Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc35Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc36Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc37Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc38Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc39Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc40Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc41Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc42Tag), false);
    assert.equal(report.repository.tags.some(({ name }) => name === expectedRc43Tag), false);
  });
});

test("the repository guard accepts the same rc.43 commit with the exact annotated tag as candidate-sealed", async () => {
  await withRc40CandidateFixture({ sealed: true }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc40,
    frozenRc42,
  }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, true, JSON.stringify(report.violations));
    assert.equal(report.repository.stage, "candidate-sealed");
    assert.equal(report.repository.commitCount, 39);
    const rc43Tag = report.repository.tags.find(({ name }) => name === expectedRc43Tag);
    assert.deepEqual(report.repository.currentRc43, {
      commit: report.repository.head,
      parents: [frozenRc42.commit],
      tag: rc43Tag,
    });
    assert.equal(rc43Tag.objectType, "tag");
    assert.equal(rc43Tag.embeddedTagName, expectedRc43Tag);
    assert.equal(rc43Tag.targetObjectType, "commit");
    assert.equal(rc43Tag.targetObjectId, report.repository.head);
    assert.deepEqual(report.repository.tags.map(({ name }) => name), [
      expectedRc4Tag,
      expectedRc5Tag,
      expectedRc6Tag,
      expectedRc7Tag,
      expectedRc8Tag,
      expectedRc9Tag,
      expectedRc10Tag,
      expectedRc11Tag,
      expectedRc14Tag,
      expectedRc15Tag,
      expectedRc16Tag,
      expectedRc17Tag,
      expectedRc18Tag,
      expectedRc21Tag,
      expectedRc22Tag,
      expectedRc23Tag,
      expectedRc25Tag,
      expectedRc26Tag,
      expectedRc27Tag,
      expectedRc31Tag,
      expectedRc32Tag,
      expectedRc43Tag,
    ]);
  });
});

test("the repository guard rejects a lightweight rc.43 candidate tag", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", expectedRc43Tag, "HEAD"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC43_TAG_NOT_ANNOTATED", tag: expectedRc43Tag }]);
  });
});

test("the repository guard permanently rejects an rc.40 tag in rc.43 pre-candidate state", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc40,
    frozenRc41,
    frozenRc42,
  }) => {
    runGit(root, ["reset", "--hard", frozenRc42.commit]);
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc40Tag, frozenRc40.commit, "-m", "forbidden rc.40"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC40_TAG_REF_FORBIDDEN", tag: expectedRc40Tag }]);
  });
});

test("the repository guard permanently rejects an rc.40 tag in rc.43 draft state", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc40,
  }) => {
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc40Tag, frozenRc40.commit, "-m", "forbidden rc.40"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC40_TAG_REF_FORBIDDEN", tag: expectedRc40Tag }]);
  });
});

test("the repository guard permanently rejects an rc.40 tag in rc.43 sealed state", async () => {
  await withRc40CandidateFixture({ sealed: true }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc40,
  }) => {
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc40Tag, frozenRc40.commit, "-m", "forbidden rc.40"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.repository.stage, "candidate-sealed");
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC40_TAG_REF_FORBIDDEN", tag: expectedRc40Tag }]);
  });
});

test("the repository guard rejects every authoritative rc.28 tag ref", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc28 }) => {
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc28Tag, frozenRc28.commit, "-m", "forbidden rc.28"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC28_TAG_REF_FORBIDDEN",
      tag: expectedRc28Tag,
      candidateMirrorTagObject: frozenRc28.candidateMirrorTagObject,
    }]);
  });
});

test("the repository guard rejects every authoritative rc.34 tag ref", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc34,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", expectedRc34Tag, frozenRc34.commit, "-m", "forbidden authoritative rc.34 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC34_TAG_REF_FORBIDDEN",
      tag: expectedRc34Tag,
      candidateMirrorTagObject: frozenRc34.candidateMirrorTagObject,
    }]);
  });
});

test("the repository guard rejects every authoritative rc.35 tag ref", async () => {
  await withRc36CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc35,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", expectedRc35Tag, frozenRc35.commit, "-m", "forbidden authoritative rc.35 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC35_TAG_REF_FORBIDDEN",
      tag: expectedRc35Tag,
    }]);
  });
});

test("the repository guard rejects every authoritative rc.36 tag ref", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc36,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", expectedRc36Tag, frozenRc36.commit, "-m", "forbidden authoritative rc.36 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC36_TAG_REF_FORBIDDEN",
      tag: expectedRc36Tag,
    }]);
  });
});

test("the repository guard rejects every authoritative rc.37 tag ref", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc37,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", expectedRc37Tag, frozenRc37.commit, "-m", "forbidden authoritative rc.37 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC37_TAG_REF_FORBIDDEN",
      tag: expectedRc37Tag,
    }]);
  });
});

test("the repository guard rejects every authoritative rc.38 tag ref", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc38,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", expectedRc38Tag, frozenRc38.commit, "-m", "forbidden authoritative rc.38 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC38_TAG_REF_FORBIDDEN",
      tag: expectedRc38Tag,
    }]);
  });
});

test("the repository guard rejects every authoritative rc.39 tag ref", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc39,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", expectedRc39Tag, frozenRc39.commit, "-m", "forbidden authoritative rc.39 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC39_TAG_REF_FORBIDDEN",
      tag: expectedRc39Tag,
    }]);
  });
});

test("the repository guard rejects published rc.21 alone as an incomplete rc.43 pre-candidate", async () => {
  await withRc21CandidateFixture({ sealed: true }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc20,
  }) => {
    const frozenRc21 = {
      commit: runGit(root, ["rev-parse", "HEAD"]),
      parent: frozenRc20.commit,
      tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc21Tag}`]),
      tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
    };
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc20,
      frozenRc21,
    });
    assert.equal(report.ok, false);
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.repository.commitCount, 17);
    assert.equal(report.repository.head, frozenRc21.commit);
    assert.deepEqual(report.repository.frozenRc21Parents, [frozenRc20.commit]);
    assert.equal(report.repository.frozenRc21Tree, frozenRc21.tree);
    assert.deepEqual(report.policy.frozenRc21, frozenRc21);
    assert.equal(report.repository.currentRc43, null);
    assert.deepEqual(report.violations, [{
      code: "HISTORY_COMMIT_COUNT_MISMATCH",
      expected: 38,
      actual: 17,
    }]);
  });
});

test("the repository guard treats the exact frozen rc.42 identity as the rc.43 pre-candidate", async () => {
  await withFrozenRc22Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc21,
    frozenRc22,
    frozenRc23,
    frozenRc24,
    frozenRc25,
    frozenRc26,
    frozenRc27,
    frozenRc28,
    frozenRc29,
    frozenRc30,
    frozenRc31,
    frozenRc32,
    frozenRc33,
    frozenRc34,
    frozenRc35,
    frozenRc36,
    frozenRc37,
    frozenRc38,
    frozenRc39,
    frozenRc40,
    frozenRc41,
    frozenRc42,
  }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, true, JSON.stringify(report.violations));
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.repository.commitCount, 38);
    assert.equal(report.repository.head, frozenRc42.commit);
    assert.deepEqual(report.repository.frozenRc22Parents, [frozenRc21.commit]);
    assert.equal(report.repository.frozenRc22Tree, frozenRc22.tree);
    assert.deepEqual(report.policy.frozenRc22, frozenRc22);
    assert.deepEqual(report.repository.frozenRc23Parents, [frozenRc22.commit]);
    assert.equal(report.repository.frozenRc23Tree, frozenRc23.tree);
    assert.deepEqual(report.policy.frozenRc23, frozenRc23);
    assert.deepEqual(report.repository.frozenRc24Parents, [frozenRc23.commit]);
    assert.equal(report.repository.frozenRc24Tree, frozenRc24.tree);
    assert.deepEqual(report.policy.frozenRc24, frozenRc24);
    assert.deepEqual(report.repository.frozenRc25Parents, [frozenRc24.commit]);
    assert.equal(report.repository.frozenRc25Tree, frozenRc25.tree);
    assert.deepEqual(report.policy.frozenRc25, frozenRc25);
    assert.deepEqual(report.repository.frozenRc26Parents, [frozenRc25.commit]);
    assert.equal(report.repository.frozenRc26Tree, frozenRc26.tree);
    assert.deepEqual(report.policy.frozenRc26, frozenRc26);
    assert.deepEqual(report.repository.frozenRc27Parents, [frozenRc26.commit]);
    assert.equal(report.repository.frozenRc27Tree, frozenRc27.tree);
    assert.deepEqual(report.policy.frozenRc27, frozenRc27);
    assert.deepEqual(report.repository.frozenRc28Parents, [frozenRc27.commit]);
    assert.equal(report.repository.frozenRc28Tree, frozenRc28.tree);
    assert.deepEqual(report.policy.frozenRc28, frozenRc28);
    assert.deepEqual(report.repository.frozenRc29Parents, [frozenRc28.commit]);
    assert.equal(report.repository.frozenRc29Tree, frozenRc29.tree);
    assert.deepEqual(report.policy.frozenRc29, frozenRc29);
    assert.deepEqual(report.repository.frozenRc30Parents, [frozenRc29.commit]);
    assert.equal(report.repository.frozenRc30Tree, frozenRc30.tree);
    assert.deepEqual(report.policy.frozenRc30, frozenRc30);
    assert.deepEqual(report.repository.frozenRc31Parents, [frozenRc30.commit]);
    assert.equal(report.repository.frozenRc31Tree, frozenRc31.tree);
    assert.deepEqual(report.policy.frozenRc31, frozenRc31);
    assert.deepEqual(report.repository.frozenRc32Parents, [frozenRc31.commit]);
    assert.equal(report.repository.frozenRc32Tree, frozenRc32.tree);
    assert.deepEqual(report.policy.frozenRc32, frozenRc32);
    assert.deepEqual(report.repository.frozenRc33Parents, [frozenRc32.commit]);
    assert.equal(report.repository.frozenRc33Tree, frozenRc33.tree);
    assert.deepEqual(report.policy.frozenRc33, frozenRc33);
    assert.deepEqual(report.repository.frozenRc34Parents, [frozenRc33.commit]);
    assert.equal(report.repository.frozenRc34Tree, frozenRc34.tree);
    assert.deepEqual(report.policy.frozenRc34, frozenRc34);
    assert.deepEqual(report.repository.frozenRc35Parents, [frozenRc34.commit]);
    assert.equal(report.repository.frozenRc35Tree, frozenRc35.tree);
    assert.deepEqual(report.policy.frozenRc35, frozenRc35);
    assert.deepEqual(report.repository.frozenRc36Parents, [frozenRc35.commit]);
    assert.equal(report.repository.frozenRc36Tree, frozenRc36.tree);
    assert.deepEqual(report.policy.frozenRc36, frozenRc36);
    assert.deepEqual(report.repository.frozenRc37Parents, [frozenRc36.commit]);
    assert.equal(report.repository.frozenRc37Tree, frozenRc37.tree);
    assert.deepEqual(report.policy.frozenRc37, frozenRc37);
    assert.deepEqual(report.repository.frozenRc38Parents, [frozenRc37.commit]);
    assert.equal(report.repository.frozenRc38Tree, frozenRc38.tree);
    assert.deepEqual(report.policy.frozenRc38, frozenRc38);
    assert.deepEqual(report.repository.frozenRc39Parents, [frozenRc38.commit]);
    assert.equal(report.repository.frozenRc39Tree, frozenRc39.tree);
    assert.deepEqual(report.policy.frozenRc39, frozenRc39);
    assert.deepEqual(report.repository.frozenRc40Parents, [frozenRc39.commit]);
    assert.equal(report.repository.frozenRc40Tree, frozenRc40.tree);
    assert.deepEqual(report.policy.frozenRc40, frozenRc40);
    assert.deepEqual(report.repository.frozenRc41Parents, [frozenRc40.commit]);
    assert.equal(report.repository.frozenRc41Tree, frozenRc41.tree);
    assert.deepEqual(report.policy.frozenRc41, frozenRc41);
    assert.deepEqual(report.repository.frozenRc42Parents, [frozenRc41.commit]);
    assert.equal(report.repository.frozenRc42Tree, frozenRc42.tree);
    assert.deepEqual(report.policy.frozenRc42, frozenRc42);
    assert.equal(report.repository.currentRc43, null);
    assert.deepEqual(report.policy.currentRc43, {
      expectedParent: frozenRc42.commit,
      expectedTag: expectedRc43Tag,
    });
  });
});

test("the repository guard rejects drift in the frozen rc.22 commit identity", async () => {
  await withFrozenRc22Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc22 }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc22: { ...frozenRc22, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC22_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC23_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc22.commit],
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen rc.22 tree identity", async () => {
  await withFrozenRc22Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc22 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc22: { ...frozenRc22, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC22_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc22.tree,
    }]);
  });
});

test("the repository guard rejects frozen rc.22 unless frozen rc.21 is its direct parent", async () => {
  await withFrozenRc21Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc20,
    frozenRc21,
  }) => {
    runGit(root, ["checkout", "--detach", frozenRc20.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nunauthorized rc.21 sibling.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "unauthorized rc.21 sibling"]);
    const alternateParent = runGit(root, ["rev-parse", "HEAD"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.22 with wrong direct parent.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.22 with wrong direct parent"]);
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc22Tag, "-m", "rc.22 prerelease"]);
    const frozenRc22 = {
      commit: runGit(root, ["rev-parse", "HEAD"]),
      parent: frozenRc21.commit,
      tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc22Tag}`]),
      tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
    };
    const frozenRc23 = await appendFrozenRc23(root, frozenRc22.commit);
    const frozenRc24 = await appendFrozenRc24(root, frozenRc23.commit);
    const frozenRc25 = await appendFrozenRc25(root, frozenRc24.commit);
    const frozenRc26 = await appendFrozenRc26(root, frozenRc25.commit);
    const frozenRc27 = await appendFrozenRc27(root, frozenRc26.commit);
    const frozenRc28 = await appendFrozenRc28(root, frozenRc27.commit);
    const frozenRc29 = await appendFrozenRc29(root, frozenRc28.commit);
    const frozenRc30 = await appendFrozenRc30(root, frozenRc29.commit);
    frozenRc30ByFixtureRoot.set(root, frozenRc30);
    const frozenRc31 = await appendFrozenRc31(root, frozenRc30.commit, { forceTag: true });
    frozenRc31ByFixtureRoot.set(root, frozenRc31);
    const frozenRc32 = await appendFrozenRc32(root, frozenRc31.commit, { forceTag: true });
    frozenRc32ByFixtureRoot.set(root, frozenRc32);
    const frozenRc33 = await appendFrozenRc33(root, frozenRc32.commit);
    frozenRc33ByFixtureRoot.set(root, frozenRc33);
    const frozenRc34 = await appendFrozenRc34(root, frozenRc33.commit);
    frozenRc34ByFixtureRoot.set(root, frozenRc34);
    const frozenRc35 = await appendFrozenRc35(root, frozenRc34.commit);
    frozenRc35ByFixtureRoot.set(root, frozenRc35);
    const frozenRc36 = await appendFrozenRc36(root, frozenRc35.commit);
    frozenRc36ByFixtureRoot.set(root, frozenRc36);
    const frozenRc37 = await appendFrozenRc37(root, frozenRc36.commit);
    frozenRc37ByFixtureRoot.set(root, frozenRc37);
    const frozenRc38 = await appendFrozenRc38(root, frozenRc37.commit);
    frozenRc38ByFixtureRoot.set(root, frozenRc38);
    const frozenRc39 = await appendFrozenRc39(root, frozenRc38.commit);
    frozenRc39ByFixtureRoot.set(root, frozenRc39);
    const frozenRc40 = await appendFrozenRc40(root, frozenRc39.commit);
    frozenRc40ByFixtureRoot.set(root, frozenRc40);
    const frozenRc41 = await appendFrozenRc41(root, frozenRc40.commit);
    frozenRc41ByFixtureRoot.set(root, frozenRc41);
    const frozenRc42 = await appendFrozenRc42(root, frozenRc41.commit);
    frozenRc42ByFixtureRoot.set(root, frozenRc42);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc22,
      frozenRc23,
      frozenRc24,
      frozenRc25,
      frozenRc26,
      frozenRc27,
      frozenRc28,
      frozenRc29,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC22_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc21.commit],
      actual: [alternateParent],
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.22 annotated tag object", async () => {
  await withFrozenRc22Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc22 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc22Tag, frozenRc22.commit, "-m", "recreated frozen rc.22 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC22_TAG_OBJECT_MISMATCH",
      tag: expectedRc22Tag,
      expected: frozenRc22.tagObject,
      actual: runGit(root, ["rev-parse", `refs/tags/${expectedRc22Tag}`]),
    }]);
  });
});

test("the repository guard rejects a missing frozen rc.22 tag", async () => {
  await withFrozenRc22Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc22Tag]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC22_TAG_MISSING", expected: expectedRc22Tag }]);
  });
});

test("the repository guard rejects a lightweight frozen rc.22 tag", async () => {
  await withFrozenRc22Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc22 }) => {
    runGit(root, ["tag", "-d", expectedRc22Tag]);
    runGit(root, ["tag", expectedRc22Tag, frozenRc22.commit]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC22_TAG_NOT_ANNOTATED", tag: expectedRc22Tag }]);
  });
});

test("the repository guard rejects drift in the frozen rc.23 commit identity", async () => {
  await withFrozenRc23Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc23 }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc23: { ...frozenRc23, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC23_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC24_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc23.commit],
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen rc.23 tree identity", async () => {
  await withFrozenRc23Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc23 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc23: { ...frozenRc23, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC23_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc23.tree,
    }]);
  });
});

test("the repository guard binds frozen rc.23 directly to frozen rc.22", async () => {
  await withFrozenRc22Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc21,
    frozenRc22,
  }) => {
    runGit(root, ["checkout", "--detach", frozenRc21.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nunauthorized rc.22 sibling.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "unauthorized rc.22 sibling"]);
    const alternateParent = runGit(root, ["rev-parse", "HEAD"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.23 with wrong direct parent.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.23 with wrong direct parent"]);
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc23Tag, "-m", "rc.23 prerelease",
    ]);
    const frozenRc23 = {
      commit: runGit(root, ["rev-parse", "HEAD"]),
      parent: frozenRc22.commit,
      tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc23Tag}`]),
      tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
    };
    const frozenRc24 = await appendFrozenRc24(root, frozenRc23.commit);
    const frozenRc25 = await appendFrozenRc25(root, frozenRc24.commit, { forceTag: true });
    const frozenRc26 = await appendFrozenRc26(root, frozenRc25.commit, { forceTag: true });
    const frozenRc27 = await appendFrozenRc27(root, frozenRc26.commit, { forceTag: true });
    const frozenRc28 = await appendFrozenRc28(root, frozenRc27.commit);
    const frozenRc29 = await appendFrozenRc29(root, frozenRc28.commit);
    const frozenRc30 = await appendFrozenRc30(root, frozenRc29.commit);
    frozenRc30ByFixtureRoot.set(root, frozenRc30);
    const frozenRc31 = await appendFrozenRc31(root, frozenRc30.commit, { forceTag: true });
    frozenRc31ByFixtureRoot.set(root, frozenRc31);
    const frozenRc32 = await appendFrozenRc32(root, frozenRc31.commit, { forceTag: true });
    frozenRc32ByFixtureRoot.set(root, frozenRc32);
    const frozenRc33 = await appendFrozenRc33(root, frozenRc32.commit);
    frozenRc33ByFixtureRoot.set(root, frozenRc33);
    const frozenRc34 = await appendFrozenRc34(root, frozenRc33.commit);
    frozenRc34ByFixtureRoot.set(root, frozenRc34);
    const frozenRc35 = await appendFrozenRc35(root, frozenRc34.commit);
    frozenRc35ByFixtureRoot.set(root, frozenRc35);
    const frozenRc36 = await appendFrozenRc36(root, frozenRc35.commit);
    frozenRc36ByFixtureRoot.set(root, frozenRc36);
    const frozenRc37 = await appendFrozenRc37(root, frozenRc36.commit);
    frozenRc37ByFixtureRoot.set(root, frozenRc37);
    const frozenRc38 = await appendFrozenRc38(root, frozenRc37.commit);
    frozenRc38ByFixtureRoot.set(root, frozenRc38);
    const frozenRc39 = await appendFrozenRc39(root, frozenRc38.commit);
    frozenRc39ByFixtureRoot.set(root, frozenRc39);
    const frozenRc40 = await appendFrozenRc40(root, frozenRc39.commit);
    frozenRc40ByFixtureRoot.set(root, frozenRc40);
    const frozenRc41 = await appendFrozenRc41(root, frozenRc40.commit);
    frozenRc41ByFixtureRoot.set(root, frozenRc41);
    const frozenRc42 = await appendFrozenRc42(root, frozenRc41.commit);
    frozenRc42ByFixtureRoot.set(root, frozenRc42);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc23,
      frozenRc24,
      frozenRc25,
      frozenRc26,
      frozenRc27,
      frozenRc28,
      frozenRc29,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC23_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc22.commit],
      actual: [alternateParent],
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.23 annotated tag object", async () => {
  await withFrozenRc23Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc23 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc23Tag, frozenRc23.commit, "-m", "recreated frozen rc.23 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC23_TAG_OBJECT_MISMATCH",
      tag: expectedRc23Tag,
      expected: frozenRc23.tagObject,
      actual: runGit(root, ["rev-parse", `refs/tags/${expectedRc23Tag}`]),
    }]);
  });
});

test("the repository guard rejects a frozen rc.23 ref whose annotated object embeds another name", async () => {
  await withFrozenRc23Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc23 }) => {
    const wrongTagName = "wrong-frozen-rc23-object-name";
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", wrongTagName, frozenRc23.commit, "-m", "wrong frozen rc.23 embedded name",
    ]);
    const wrongTagObject = runGit(root, ["rev-parse", `refs/tags/${wrongTagName}`]);
    runGit(root, ["update-ref", `refs/tags/${expectedRc23Tag}`, wrongTagObject]);
    runGit(root, ["tag", "-d", wrongTagName]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc23: { ...frozenRc23, tagObject: wrongTagObject },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC23_TAG_NAME_MISMATCH",
      tag: expectedRc23Tag,
      expected: expectedRc23Tag,
      actual: wrongTagName,
    }]);
  });
});

test("the repository guard rejects a frozen rc.23 annotated tag that directly targets another tag", async () => {
  await withFrozenRc23Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc23 }) => {
    const innerTagName = "frozen-rc23-inner-tag";
    runGit(root, [...gitIdentity, "tag", "-a", innerTagName, frozenRc23.commit, "-m", "inner rc.23 target"]);
    const innerTagObject = runGit(root, ["rev-parse", `refs/tags/${innerTagName}`]);
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc23Tag, innerTagName, "-m", "nested frozen rc.23 tag",
    ]);
    const nestedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc23Tag}`]);
    runGit(root, ["tag", "-d", innerTagName]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc23: { ...frozenRc23, tagObject: nestedTagObject },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC23_TAG_TARGET_MISMATCH",
      tag: expectedRc23Tag,
      expectedType: "commit",
      actualType: "tag",
      expectedObject: frozenRc23.commit,
      actualObject: innerTagObject,
    }]);
  });
});

test("the repository guard rejects a frozen rc.23 tag moved to another commit", async () => {
  await withFrozenRc23Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc22,
    frozenRc23,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc23Tag, frozenRc22.commit, "-m", "moved frozen rc.23 tag",
    ]);
    const movedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc23Tag}`]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc23: { ...frozenRc23, tagObject: movedTagObject },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC23_TAG_COMMIT_MISMATCH",
      tag: expectedRc23Tag,
      expected: frozenRc23.commit,
      actual: frozenRc22.commit,
    }]);
  });
});

test("the repository guard rejects a missing frozen rc.23 tag", async () => {
  await withFrozenRc23Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc23Tag]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC23_TAG_MISSING", expected: expectedRc23Tag }]);
  });
});

test("the repository guard rejects a lightweight frozen rc.23 tag", async () => {
  await withFrozenRc23Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc23 }) => {
    runGit(root, ["tag", "-d", expectedRc23Tag]);
    runGit(root, ["tag", expectedRc23Tag, frozenRc23.commit]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC23_TAG_NOT_ANNOTATED", tag: expectedRc23Tag }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.24 commit identity", async () => {
  await withFrozenRc23Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc24,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc24: { ...frozenRc24, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC24_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC25_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc24.commit],
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.24 tree identity", async () => {
  await withFrozenRc23Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc24,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc24: { ...frozenRc24, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC24_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc24.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.24 directly to published rc.23", async () => {
  await withFrozenRc23Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc22,
    frozenRc23,
  }) => {
    runGit(root, ["checkout", "--detach", frozenRc22.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nunauthorized rc.23 sibling.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "unauthorized rc.23 sibling"]);
    const alternateParent = runGit(root, ["rev-parse", "HEAD"]);
    const frozenRc24 = await appendFrozenRc24(root, frozenRc23.commit);
    const frozenRc25 = await appendFrozenRc25(root, frozenRc24.commit, { forceTag: true });
    const frozenRc26 = await appendFrozenRc26(root, frozenRc25.commit, { forceTag: true });
    const frozenRc27 = await appendFrozenRc27(root, frozenRc26.commit, { forceTag: true });
    const frozenRc28 = await appendFrozenRc28(root, frozenRc27.commit);
    const frozenRc29 = await appendFrozenRc29(root, frozenRc28.commit);
    const frozenRc30 = await appendFrozenRc30(root, frozenRc29.commit);
    frozenRc30ByFixtureRoot.set(root, frozenRc30);
    const frozenRc31 = await appendFrozenRc31(root, frozenRc30.commit, { forceTag: true });
    frozenRc31ByFixtureRoot.set(root, frozenRc31);
    const frozenRc32 = await appendFrozenRc32(root, frozenRc31.commit, { forceTag: true });
    frozenRc32ByFixtureRoot.set(root, frozenRc32);
    const frozenRc33 = await appendFrozenRc33(root, frozenRc32.commit);
    frozenRc33ByFixtureRoot.set(root, frozenRc33);
    const frozenRc34 = await appendFrozenRc34(root, frozenRc33.commit);
    frozenRc34ByFixtureRoot.set(root, frozenRc34);
    const frozenRc35 = await appendFrozenRc35(root, frozenRc34.commit);
    frozenRc35ByFixtureRoot.set(root, frozenRc35);
    const frozenRc36 = await appendFrozenRc36(root, frozenRc35.commit);
    frozenRc36ByFixtureRoot.set(root, frozenRc36);
    const frozenRc37 = await appendFrozenRc37(root, frozenRc36.commit);
    frozenRc37ByFixtureRoot.set(root, frozenRc37);
    const frozenRc38 = await appendFrozenRc38(root, frozenRc37.commit);
    frozenRc38ByFixtureRoot.set(root, frozenRc38);
    const frozenRc39 = await appendFrozenRc39(root, frozenRc38.commit);
    frozenRc39ByFixtureRoot.set(root, frozenRc39);
    const frozenRc40 = await appendFrozenRc40(root, frozenRc39.commit);
    frozenRc40ByFixtureRoot.set(root, frozenRc40);
    const frozenRc41 = await appendFrozenRc41(root, frozenRc40.commit);
    frozenRc41ByFixtureRoot.set(root, frozenRc41);
    const frozenRc42 = await appendFrozenRc42(root, frozenRc41.commit);
    frozenRc42ByFixtureRoot.set(root, frozenRc42);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc24,
      frozenRc25,
      frozenRc26,
      frozenRc27,
      frozenRc28,
      frozenRc29,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC24_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc23.commit],
      actual: [alternateParent],
    }]);
  });
});

test("the repository guard rejects every authoritative rc.24 tag ref", async () => {
  await withFrozenRc23Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc24,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", expectedRc24Tag, frozenRc24.commit, "-m", "forbidden failed rc.24 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC24_TAG_REF_FORBIDDEN",
      tag: expectedRc24Tag,
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.21 annotated tag object", async () => {
  await withFrozenRc22Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc21 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc21Tag, frozenRc21.commit, "-m", "recreated frozen rc.21 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC21_TAG_OBJECT_MISMATCH",
      tag: expectedRc21Tag,
      expected: frozenRc21.tagObject,
      actual: runGit(root, ["rev-parse", `refs/tags/${expectedRc21Tag}`]),
    }]);
  });
});

test("the repository guard rejects a missing frozen rc.21 tag", async () => {
  await withFrozenRc22Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, ["tag", "-d", expectedRc21Tag]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC21_TAG_MISSING", expected: expectedRc21Tag }]);
  });
});

test("the repository guard rejects a frozen rc.21 ref whose annotated object embeds another name", async () => {
  await withFrozenRc22Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc21 }) => {
    const wrongTagName = "wrong-frozen-rc21-object-name";
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", wrongTagName, frozenRc21.commit, "-m", "wrong frozen rc.21 embedded name",
    ]);
    const wrongTagObject = runGit(root, ["rev-parse", `refs/tags/${wrongTagName}`]);
    runGit(root, ["update-ref", `refs/tags/${expectedRc21Tag}`, wrongTagObject]);
    runGit(root, ["tag", "-d", wrongTagName]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc21: { ...frozenRc21, tagObject: wrongTagObject },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC21_TAG_NAME_MISMATCH",
      tag: expectedRc21Tag,
      expected: expectedRc21Tag,
      actual: wrongTagName,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.21 tag direct commit target", async () => {
  await withFrozenRc22Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc20,
    frozenRc21,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc21Tag, frozenRc20.commit, "-m", "moved frozen rc.21 tag",
    ]);
    const movedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc21Tag}`]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc21: { ...frozenRc21, tagObject: movedTagObject },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC21_TAG_COMMIT_MISMATCH",
      tag: expectedRc21Tag,
      expected: frozenRc21.commit,
      actual: frozenRc20.commit,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.21 commit identity", async () => {
  await withFrozenRc22Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc21 }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc21: { ...frozenRc21, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC21_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC22_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc21.commit],
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen rc.21 tree identity", async () => {
  await withFrozenRc22Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc21 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc21: { ...frozenRc21, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC21_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc21.tree,
    }]);
  });
});

test("the repository guard rejects any authoritative rc.20 tag ref", async () => {
  await withFrozenRc22Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc18,
    frozenRc20,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", expectedRc20Tag, frozenRc20.commit, "-m", "forbidden authoritative rc.20 tag",
    ]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc18,
      frozenRc20,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC20_TAG_REF_FORBIDDEN",
      tag: expectedRc20Tag,
      candidateMirrorTagObject: frozenRc20.candidateMirrorTagObject,
    }]);
  });
});

test("the repository guard rejects a lightweight rc.21 tag", async () => {
  await withFrozenRc22Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
  }) => {
    runGit(root, ["tag", "-d", expectedRc21Tag]);
    runGit(root, ["tag", expectedRc21Tag, "HEAD"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC21_TAG_NOT_ANNOTATED", tag: expectedRc21Tag }]);
  });
});

test("the repository guard rejects drift in the frozen rc.20 commit identity", async () => {
  await withFrozenRc22Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc20,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc20: { ...frozenRc20, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC20_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC21_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc20.commit],
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen rc.20 tree identity", async () => {
  await withFrozenRc22Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc20 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc20: { ...frozenRc20, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC20_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc20.tree,
    }]);
  });
});

test("the repository guard binds frozen rc.20 directly to frozen rc.18", async () => {
  await withFrozenRc18Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc17,
    frozenRc18,
  }) => {
    runGit(root, ["checkout", "--detach", frozenRc17.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nunauthorized rc.18 sibling.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "unauthorized rc.18 sibling"]);
    const alternateParent = runGit(root, ["rev-parse", "HEAD"]);
    const frozenRc20 = await appendFrozenRc20(root, frozenRc18.commit);
    const frozenRc21 = await appendFrozenRc21(root, frozenRc20.commit);
    const frozenRc22 = await appendFrozenRc22(root, frozenRc21.commit);
    const frozenRc23 = await appendFrozenRc23(root, frozenRc22.commit);
    const frozenRc24 = await appendFrozenRc24(root, frozenRc23.commit);
    const frozenRc25 = await appendFrozenRc25(root, frozenRc24.commit);
    const frozenRc26 = await appendFrozenRc26(root, frozenRc25.commit);
    const frozenRc27 = await appendFrozenRc27(root, frozenRc26.commit);
    const frozenRc28 = await appendFrozenRc28(root, frozenRc27.commit);
    const frozenRc29 = await appendFrozenRc29(root, frozenRc28.commit);
    const frozenRc30 = await appendFrozenRc30(root, frozenRc29.commit);
    frozenRc30ByFixtureRoot.set(root, frozenRc30);
    const frozenRc31 = await appendFrozenRc31(root, frozenRc30.commit, { forceTag: true });
    frozenRc31ByFixtureRoot.set(root, frozenRc31);
    const frozenRc32 = await appendFrozenRc32(root, frozenRc31.commit, { forceTag: true });
    frozenRc32ByFixtureRoot.set(root, frozenRc32);
    const frozenRc33 = await appendFrozenRc33(root, frozenRc32.commit);
    frozenRc33ByFixtureRoot.set(root, frozenRc33);
    const frozenRc34 = await appendFrozenRc34(root, frozenRc33.commit);
    frozenRc34ByFixtureRoot.set(root, frozenRc34);
    const frozenRc35 = await appendFrozenRc35(root, frozenRc34.commit);
    frozenRc35ByFixtureRoot.set(root, frozenRc35);
    const frozenRc36 = await appendFrozenRc36(root, frozenRc35.commit);
    frozenRc36ByFixtureRoot.set(root, frozenRc36);
    const frozenRc37 = await appendFrozenRc37(root, frozenRc36.commit);
    frozenRc37ByFixtureRoot.set(root, frozenRc37);
    const frozenRc38 = await appendFrozenRc38(root, frozenRc37.commit);
    frozenRc38ByFixtureRoot.set(root, frozenRc38);
    const frozenRc39 = await appendFrozenRc39(root, frozenRc38.commit);
    frozenRc39ByFixtureRoot.set(root, frozenRc39);
    const frozenRc40 = await appendFrozenRc40(root, frozenRc39.commit);
    frozenRc40ByFixtureRoot.set(root, frozenRc40);
    const frozenRc41 = await appendFrozenRc41(root, frozenRc40.commit);
    frozenRc41ByFixtureRoot.set(root, frozenRc41);
    const frozenRc42 = await appendFrozenRc42(root, frozenRc41.commit);
    frozenRc42ByFixtureRoot.set(root, frozenRc42);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc18,
      frozenRc20,
      frozenRc21,
      frozenRc22,
      frozenRc23,
      frozenRc24,
      frozenRc25,
      frozenRc26,
      frozenRc27,
      frozenRc28,
      frozenRc29,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC20_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc18.commit],
      actual: [alternateParent],
    }]);
  });
});

test("the repository guard rejects frozen rc.21 unless canonical rc.20 is its direct parent", async () => {
  await withFrozenRc20Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc18,
    frozenRc20,
  }) => {
    runGit(root, ["checkout", "--detach", frozenRc18.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nunauthorized rc.20 sibling.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "unauthorized rc.20 sibling"]);
    const alternateParent = runGit(root, ["rev-parse", "HEAD"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.21 with wrong direct parent.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.21 with wrong direct parent"]);
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc21Tag, "-m", "rc.21 prerelease"]);
    const frozenRc21 = {
      commit: runGit(root, ["rev-parse", "HEAD"]),
      parent: frozenRc20.commit,
      tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc21Tag}`]),
      tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
    };
    const frozenRc22 = await appendFrozenRc22(root, frozenRc21.commit);
    const frozenRc23 = await appendFrozenRc23(root, frozenRc22.commit);
    const frozenRc24 = await appendFrozenRc24(root, frozenRc23.commit);
    const frozenRc25 = await appendFrozenRc25(root, frozenRc24.commit);
    const frozenRc26 = await appendFrozenRc26(root, frozenRc25.commit);
    const frozenRc27 = await appendFrozenRc27(root, frozenRc26.commit);
    const frozenRc28 = await appendFrozenRc28(root, frozenRc27.commit);
    const frozenRc29 = await appendFrozenRc29(root, frozenRc28.commit);
    const frozenRc30 = await appendFrozenRc30(root, frozenRc29.commit);
    frozenRc30ByFixtureRoot.set(root, frozenRc30);
    const frozenRc31 = await appendFrozenRc31(root, frozenRc30.commit, { forceTag: true });
    frozenRc31ByFixtureRoot.set(root, frozenRc31);
    const frozenRc32 = await appendFrozenRc32(root, frozenRc31.commit, { forceTag: true });
    frozenRc32ByFixtureRoot.set(root, frozenRc32);
    const frozenRc33 = await appendFrozenRc33(root, frozenRc32.commit);
    frozenRc33ByFixtureRoot.set(root, frozenRc33);
    const frozenRc34 = await appendFrozenRc34(root, frozenRc33.commit);
    frozenRc34ByFixtureRoot.set(root, frozenRc34);
    const frozenRc35 = await appendFrozenRc35(root, frozenRc34.commit);
    frozenRc35ByFixtureRoot.set(root, frozenRc35);
    const frozenRc36 = await appendFrozenRc36(root, frozenRc35.commit);
    frozenRc36ByFixtureRoot.set(root, frozenRc36);
    const frozenRc37 = await appendFrozenRc37(root, frozenRc36.commit);
    frozenRc37ByFixtureRoot.set(root, frozenRc37);
    const frozenRc38 = await appendFrozenRc38(root, frozenRc37.commit);
    frozenRc38ByFixtureRoot.set(root, frozenRc38);
    const frozenRc39 = await appendFrozenRc39(root, frozenRc38.commit);
    frozenRc39ByFixtureRoot.set(root, frozenRc39);
    const frozenRc40 = await appendFrozenRc40(root, frozenRc39.commit);
    frozenRc40ByFixtureRoot.set(root, frozenRc40);
    const frozenRc41 = await appendFrozenRc41(root, frozenRc40.commit);
    frozenRc41ByFixtureRoot.set(root, frozenRc41);
    const frozenRc42 = await appendFrozenRc42(root, frozenRc41.commit);
    frozenRc42ByFixtureRoot.set(root, frozenRc42);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc18,
      frozenRc20,
      frozenRc21,
      frozenRc22,
      frozenRc23,
      frozenRc24,
      frozenRc25,
      frozenRc26,
      frozenRc27,
      frozenRc28,
      frozenRc29,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC21_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc20.commit],
      actual: [alternateParent],
    }]);
  });
});

test("the repository guard rejects a multi-parent rc.43 commit", async () => {
  await withFrozenRc22Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc24,
    frozenRc25,
    frozenRc26,
    frozenRc27,
    frozenRc28,
    frozenRc29,
    frozenRc30,
    frozenRc31,
    frozenRc32,
    frozenRc33,
    frozenRc34,
    frozenRc35,
    frozenRc36,
    frozenRc37,
    frozenRc38,
    frozenRc39,
    frozenRc40,
    frozenRc41,
    frozenRc42,
  }) => {
    const mergeHead = runGit(root, [
      ...gitIdentity,
      "commit-tree", "HEAD^{tree}",
      "-p", frozenRc42.commit,
      "-p", frozenRc41.commit,
      "-m", "forbidden multi-parent rc.43",
    ]);
    runGit(root, ["reset", "--hard", mergeHead]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "HEAD_PARENT_COUNT_MISMATCH",
      expected: 1,
      actual: 2,
    }]);
  });
});

test("the repository guard rejects frozen rc.37 unless frozen failed rc.36 is its sole direct parent", async () => {
  await withFrozenRc22Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc22,
    frozenRc23,
    frozenRc24,
    frozenRc25,
    frozenRc26,
    frozenRc27,
    frozenRc28,
    frozenRc29,
    frozenRc30,
    frozenRc31,
    frozenRc32,
    frozenRc33,
    frozenRc34,
    frozenRc35,
    frozenRc36,
    frozenRc37,
    frozenRc38,
    frozenRc40,
    frozenRc41,
  }) => {
    runGit(root, ["checkout", "--detach", frozenRc35.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nunauthorized rc.36 sibling.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "unauthorized rc.36 sibling"]);
    const alternateParent = runGit(root, ["rev-parse", "HEAD"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.37 with wrong direct parent.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.37 with wrong direct parent"]);
    const alternateRc37 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc37Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.38 after wrong rc.37 parent.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "failed rc.38 after wrong rc.37 parent"]);
    const alternateRc38 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc38Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nfailed rc.39 after wrong rc.37 parent.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "failed rc.39 after wrong rc.37 parent"]);
    const alternateRc39 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc39Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    const alternateRc40 = await appendFrozenRc40(root, alternateRc39);
    const alternateRc41 = await appendFrozenRc41(root, alternateRc40.commit);
    const alternateRc42 = await appendFrozenRc42(root, alternateRc41.commit);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc37: {
        ...frozenRc37,
        commit: alternateRc37,
        tree: alternateRc37Tree,
      },
      frozenRc38: {
        ...frozenRc38,
        commit: alternateRc38,
        parent: alternateRc37,
        tree: alternateRc38Tree,
      },
      frozenRc39: {
        commit: alternateRc39,
        parent: alternateRc38,
        tree: alternateRc39Tree,
      },
      frozenRc40: { ...frozenRc40, ...alternateRc40 },
      frozenRc41: { ...frozenRc41, ...alternateRc41 },
      frozenRc42: alternateRc42,
    });
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC37_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc36.commit],
      actual: [alternateParent],
    }]);
  });
});

test("the repository guard rejects frozen rc.12 as an incomplete pre-candidate history", async () => {
  await withFrozenRc12Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc12 }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6, frozenRc12 });
    assert.equal(report.ok, false);
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.repository.head, frozenRc12.commit);
    assert.equal(report.repository.commitCount, 9);
    assert.deepEqual(report.violations, [{
      code: "HISTORY_COMMIT_COUNT_MISMATCH",
      expected: 38,
      actual: 9,
    }]);
  });
});

test("the repository guard rejects any authoritative rc.12 tag ref", async () => {
  await withFrozenRc13Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc12 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-a", expectedRc12Tag, frozenRc12.commit, "-m", "forbidden authoritative rc.12 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6, frozenRc12 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC12_TAG_REF_FORBIDDEN",
      tag: expectedRc12Tag,
      candidateMirrorTagObject: frozenRc12.candidateMirrorTagObject,
    }]);
  });
});

test("the repository guard rejects frozen rc.11 as an incomplete pre-candidate history", async () => {
  await withRc11CandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc11,
  }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6, frozenRc11 });
    assert.equal(report.ok, false);
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.repository.head, frozenRc11.commit);
    assert.equal(report.repository.commitCount, 8);
    assert.deepEqual(report.violations, [{
      code: "HISTORY_COMMIT_COUNT_MISMATCH",
      expected: 38,
      actual: 8,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.11 tree identity", async () => {
  await withFrozenRc13Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc11,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc11: { ...frozenRc11, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC11_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc11.tree,
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.11 annotated tag object", async () => {
  await withFrozenRc13Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc11,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc11Tag, frozenRc11.commit, "-m", "recreated frozen rc.11 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc11Tag}`]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6, frozenRc11 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC11_TAG_OBJECT_MISMATCH",
      tag: expectedRc11Tag,
      expected: frozenRc11.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard preserves the exact rc.4 through frozen rc.41 ancestry", async () => {
  await withCandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc7,
    frozenRc8,
    frozenRc9,
    frozenRc10,
    frozenRc11,
    frozenRc12,
    frozenRc13,
    frozenRc14,
    frozenRc15,
    frozenRc16,
    frozenRc17,
    frozenRc18,
    frozenRc20,
    frozenRc21,
    frozenRc22,
    frozenRc23,
    frozenRc24,
    frozenRc25,
    frozenRc26,
    frozenRc27,
    frozenRc28,
    frozenRc29,
    frozenRc30,
    frozenRc31,
    frozenRc32,
    frozenRc33,
    frozenRc34,
    frozenRc35,
    frozenRc36,
    frozenRc37,
    frozenRc38,
    frozenRc39,
    frozenRc40,
    frozenRc41,
    frozenRc42,
  }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, true, JSON.stringify(report.violations));
    assert.equal(report.repository.root, root);
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.repository.commitCount, 38);
    assert.equal(report.repository.rootCommit, frozenRc4.commit);
    assert.equal(report.repository.rootTree, frozenRc4.tree);
    assert.deepEqual(report.repository.frozenRc5Parents, [frozenRc4.commit]);
    assert.deepEqual(report.repository.frozenRc6Parents, [frozenRc5.commit]);
    assert.deepEqual(report.repository.frozenRc7Parents, [frozenRc6.commit]);
    assert.deepEqual(report.repository.frozenRc8Parents, [frozenRc7.commit]);
    assert.deepEqual(report.repository.frozenRc9Parents, [frozenRc8.commit]);
    assert.deepEqual(report.repository.frozenRc10Parents, [frozenRc9.commit]);
    assert.deepEqual(report.repository.frozenRc11Parents, [frozenRc10.commit]);
    assert.deepEqual(report.repository.frozenRc12Parents, [frozenRc11.commit]);
    assert.deepEqual(report.repository.frozenRc13Parents, [frozenRc12.commit]);
    assert.deepEqual(report.repository.frozenRc14Parents, [frozenRc13.commit]);
    assert.deepEqual(report.repository.frozenRc15Parents, [frozenRc14.commit]);
    assert.deepEqual(report.repository.frozenRc16Parents, [frozenRc15.commit]);
    assert.deepEqual(report.repository.frozenRc17Parents, [frozenRc16.commit]);
    assert.deepEqual(report.repository.frozenRc18Parents, [frozenRc17.commit]);
    assert.deepEqual(report.repository.frozenRc20Parents, [frozenRc18.commit]);
    assert.deepEqual(report.repository.frozenRc21Parents, [frozenRc20.commit]);
    assert.deepEqual(report.repository.frozenRc22Parents, [frozenRc21.commit]);
    assert.deepEqual(report.repository.frozenRc23Parents, [frozenRc22.commit]);
    assert.deepEqual(report.repository.frozenRc24Parents, [frozenRc23.commit]);
    assert.deepEqual(report.repository.frozenRc25Parents, [frozenRc24.commit]);
    assert.equal(report.repository.frozenRc25Tree, frozenRc25.tree);
    assert.deepEqual(report.repository.frozenRc26Parents, [frozenRc25.commit]);
    assert.equal(report.repository.frozenRc26Tree, frozenRc26.tree);
    assert.deepEqual(report.repository.frozenRc27Parents, [frozenRc26.commit]);
    assert.equal(report.repository.frozenRc27Tree, frozenRc27.tree);
    assert.deepEqual(report.repository.frozenRc28Parents, [frozenRc27.commit]);
    assert.equal(report.repository.frozenRc28Tree, frozenRc28.tree);
    assert.deepEqual(report.repository.frozenRc38Parents, [frozenRc37.commit]);
    assert.equal(report.repository.frozenRc38Tree, frozenRc38.tree);
    assert.deepEqual(report.repository.frozenRc39Parents, [frozenRc38.commit]);
    assert.equal(report.repository.frozenRc39Tree, frozenRc39.tree);
    assert.deepEqual(report.repository.frozenRc40Parents, [frozenRc39.commit]);
    assert.equal(report.repository.frozenRc40Tree, frozenRc40.tree);
    assert.deepEqual(report.repository.frozenRc41Parents, [frozenRc40.commit]);
    assert.equal(report.repository.frozenRc41Tree, frozenRc41.tree);
    assert.deepEqual(report.repository.frozenRc42Parents, [frozenRc41.commit]);
    assert.equal(report.repository.frozenRc42Tree, frozenRc42.tree);
    assert.deepEqual(report.repository.frozenRc29Parents, [frozenRc28.commit]);
    assert.equal(report.repository.frozenRc29Tree, frozenRc29.tree);
    assert.deepEqual(report.repository.frozenRc30Parents, [frozenRc29.commit]);
    assert.equal(report.repository.frozenRc30Tree, frozenRc30.tree);
    assert.deepEqual(report.repository.frozenRc31Parents, [frozenRc30.commit]);
    assert.equal(report.repository.frozenRc31Tree, frozenRc31.tree);
    assert.deepEqual(report.repository.frozenRc32Parents, [frozenRc31.commit]);
    assert.equal(report.repository.frozenRc32Tree, frozenRc32.tree);
    assert.deepEqual(report.repository.frozenRc33Parents, [frozenRc32.commit]);
    assert.equal(report.repository.frozenRc33Tree, frozenRc33.tree);
    assert.deepEqual(report.repository.frozenRc34Parents, [frozenRc33.commit]);
    assert.deepEqual(report.repository.frozenRc35Parents, [frozenRc34.commit]);
    assert.deepEqual(report.repository.frozenRc36Parents, [frozenRc35.commit]);
    assert.deepEqual(report.repository.frozenRc37Parents, [frozenRc36.commit]);
    assert.equal(report.repository.frozenRc34Tree, frozenRc34.tree);
    assert.equal(report.repository.frozenRc35Tree, frozenRc35.tree);
    assert.equal(report.repository.frozenRc36Tree, frozenRc36.tree);
    assert.equal(report.repository.frozenRc37Tree, frozenRc37.tree);
    assert.deepEqual(report.repository.headParents, [frozenRc41.commit]);
    assert.equal(report.repository.head, frozenRc42.commit);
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
        expectedRc11Tag,
        expectedRc14Tag,
        expectedRc15Tag,
        expectedRc16Tag,
        expectedRc17Tag,
        expectedRc18Tag,
        expectedRc21Tag,
        expectedRc22Tag,
        expectedRc23Tag,
        expectedRc25Tag,
        expectedRc26Tag,
        expectedRc27Tag,
        expectedRc31Tag,
        expectedRc32Tag,
      ],
    );
    assert.deepEqual(report.violations, []);
  });
});

test("the repository guard rejects rc.12 unless frozen rc.11 is its direct parent", async () => {
  await withRc11CandidateFixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc10,
    frozenRc11,
  }) => {
    runGit(root, ["checkout", "--detach", frozenRc10.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate rc.11 sibling.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate rc.11 sibling"]);
    const alternateParent = runGit(root, ["rev-parse", "HEAD"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.12 with wrong direct parent.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.12 with wrong direct parent"]);
    const frozenRc12 = {
      candidateMirrorTagObject: "a".repeat(40),
      commit: runGit(root, ["rev-parse", "HEAD"]),
      parent: frozenRc11.commit,
      tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
    };
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.13 child of wrong rc.12 parent.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.13 child of wrong rc.12 parent"]);
    const frozenRc13 = {
      candidateMirrorTagObject: "b".repeat(40),
      commit: runGit(root, ["rev-parse", "HEAD"]),
      parent: frozenRc12.commit,
      tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
    };
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.14 child of wrong rc.12 parent.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.14 child of wrong rc.12 parent"]);
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc14Tag, "-m", "rc.14 prerelease"]);
    const frozenRc14 = {
      commit: runGit(root, ["rev-parse", "HEAD"]),
      parent: frozenRc13.commit,
      tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc14Tag}`]),
      tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
    };
    const frozenRc15 = await appendFrozenRc15(root, frozenRc14.commit);
    const frozenRc16 = await appendFrozenRc16(root, frozenRc15.commit);
    const frozenRc17 = await appendFrozenRc17(root, frozenRc16.commit);
    const frozenRc18 = await appendFrozenRc18(root, frozenRc17.commit);
    const frozenRc20 = await appendFrozenRc20(root, frozenRc18.commit);
    const frozenRc21 = await appendFrozenRc21(root, frozenRc20.commit);
    const frozenRc22 = await appendFrozenRc22(root, frozenRc21.commit);
    const frozenRc23 = await appendFrozenRc23(root, frozenRc22.commit);
    const frozenRc24 = await appendFrozenRc24(root, frozenRc23.commit);
    const frozenRc25 = await appendFrozenRc25(root, frozenRc24.commit);
    const frozenRc26 = await appendFrozenRc26(root, frozenRc25.commit);
    const frozenRc27 = await appendFrozenRc27(root, frozenRc26.commit);
    const frozenRc28 = await appendFrozenRc28(root, frozenRc27.commit);
    const frozenRc29 = await appendFrozenRc29(root, frozenRc28.commit);
    const frozenRc30 = await appendFrozenRc30(root, frozenRc29.commit);
    frozenRc30ByFixtureRoot.set(root, frozenRc30);
    const frozenRc31 = await appendFrozenRc31(root, frozenRc30.commit, { forceTag: true });
    frozenRc31ByFixtureRoot.set(root, frozenRc31);
    const frozenRc32 = await appendFrozenRc32(root, frozenRc31.commit, { forceTag: true });
    frozenRc32ByFixtureRoot.set(root, frozenRc32);
    const frozenRc33 = await appendFrozenRc33(root, frozenRc32.commit);
    frozenRc33ByFixtureRoot.set(root, frozenRc33);
    const frozenRc34 = await appendFrozenRc34(root, frozenRc33.commit);
    frozenRc34ByFixtureRoot.set(root, frozenRc34);
    const frozenRc35 = await appendFrozenRc35(root, frozenRc34.commit);
    frozenRc35ByFixtureRoot.set(root, frozenRc35);
    const frozenRc36 = await appendFrozenRc36(root, frozenRc35.commit);
    frozenRc36ByFixtureRoot.set(root, frozenRc36);
    const frozenRc37 = await appendFrozenRc37(root, frozenRc36.commit);
    frozenRc37ByFixtureRoot.set(root, frozenRc37);
    const frozenRc38 = await appendFrozenRc38(root, frozenRc37.commit);
    frozenRc38ByFixtureRoot.set(root, frozenRc38);
    const frozenRc39 = await appendFrozenRc39(root, frozenRc38.commit);
    frozenRc39ByFixtureRoot.set(root, frozenRc39);
    const frozenRc40 = await appendFrozenRc40(root, frozenRc39.commit);
    frozenRc40ByFixtureRoot.set(root, frozenRc40);
    const frozenRc41 = await appendFrozenRc41(root, frozenRc40.commit);
    frozenRc41ByFixtureRoot.set(root, frozenRc41);
    const frozenRc42 = await appendFrozenRc42(root, frozenRc41.commit);
    frozenRc42ByFixtureRoot.set(root, frozenRc42);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc11,
      frozenRc12,
      frozenRc13,
      frozenRc14,
      frozenRc15,
      frozenRc16,
      frozenRc17,
      frozenRc18,
      frozenRc20,
      frozenRc21,
      frozenRc22,
      frozenRc23,
      frozenRc24,
      frozenRc25,
      frozenRc26,
      frozenRc27,
      frozenRc28,
      frozenRc29,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC12_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc11.commit],
      actual: [alternateParent],
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.12 commit identity", async () => {
  await withFrozenRc13Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc12,
    frozenRc13,
    frozenRc14,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc12: { ...frozenRc12, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC12_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC13_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc13.parent],
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen rc.12 tree identity", async () => {
  await withFrozenRc13Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc12 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc12: { ...frozenRc12, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC12_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc12.tree,
    }]);
  });
});

test("the repository guard rejects rc.13 unless frozen rc.12 is its sole direct parent", async () => {
  await withFrozenRc12Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc11,
    frozenRc12,
  }) => {
    runGit(root, ["checkout", "--detach", frozenRc11.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate rc.12 sibling.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate rc.12 sibling"]);
    const alternateParent = runGit(root, ["rev-parse", "HEAD"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.13 with wrong direct parent.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.13 with wrong direct parent"]);
    const frozenRc13 = {
      candidateMirrorTagObject: "b".repeat(40),
      commit: runGit(root, ["rev-parse", "HEAD"]),
      parent: frozenRc12.commit,
      tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
    };
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.14 child of wrong rc.13 parent.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.14 child of wrong rc.13 parent"]);
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc14Tag, "-m", "rc.14 prerelease"]);
    const frozenRc14 = {
      commit: runGit(root, ["rev-parse", "HEAD"]),
      parent: frozenRc13.commit,
      tagObject: runGit(root, ["rev-parse", `refs/tags/${expectedRc14Tag}`]),
      tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
    };
    const frozenRc15 = await appendFrozenRc15(root, frozenRc14.commit);
    const frozenRc16 = await appendFrozenRc16(root, frozenRc15.commit);
    const frozenRc17 = await appendFrozenRc17(root, frozenRc16.commit);
    const frozenRc18 = await appendFrozenRc18(root, frozenRc17.commit);
    const frozenRc20 = await appendFrozenRc20(root, frozenRc18.commit);
    const frozenRc21 = await appendFrozenRc21(root, frozenRc20.commit);
    const frozenRc22 = await appendFrozenRc22(root, frozenRc21.commit);
    const frozenRc23 = await appendFrozenRc23(root, frozenRc22.commit);
    const frozenRc24 = await appendFrozenRc24(root, frozenRc23.commit);
    const frozenRc25 = await appendFrozenRc25(root, frozenRc24.commit);
    const frozenRc26 = await appendFrozenRc26(root, frozenRc25.commit);
    const frozenRc27 = await appendFrozenRc27(root, frozenRc26.commit);
    const frozenRc28 = await appendFrozenRc28(root, frozenRc27.commit);
    const frozenRc29 = await appendFrozenRc29(root, frozenRc28.commit);
    const frozenRc30 = await appendFrozenRc30(root, frozenRc29.commit);
    frozenRc30ByFixtureRoot.set(root, frozenRc30);
    const frozenRc31 = await appendFrozenRc31(root, frozenRc30.commit, { forceTag: true });
    frozenRc31ByFixtureRoot.set(root, frozenRc31);
    const frozenRc32 = await appendFrozenRc32(root, frozenRc31.commit, { forceTag: true });
    frozenRc32ByFixtureRoot.set(root, frozenRc32);
    const frozenRc33 = await appendFrozenRc33(root, frozenRc32.commit);
    frozenRc33ByFixtureRoot.set(root, frozenRc33);
    const frozenRc34 = await appendFrozenRc34(root, frozenRc33.commit);
    frozenRc34ByFixtureRoot.set(root, frozenRc34);
    const frozenRc35 = await appendFrozenRc35(root, frozenRc34.commit);
    frozenRc35ByFixtureRoot.set(root, frozenRc35);
    const frozenRc36 = await appendFrozenRc36(root, frozenRc35.commit);
    frozenRc36ByFixtureRoot.set(root, frozenRc36);
    const frozenRc37 = await appendFrozenRc37(root, frozenRc36.commit);
    frozenRc37ByFixtureRoot.set(root, frozenRc37);
    const frozenRc38 = await appendFrozenRc38(root, frozenRc37.commit);
    frozenRc38ByFixtureRoot.set(root, frozenRc38);
    const frozenRc39 = await appendFrozenRc39(root, frozenRc38.commit);
    frozenRc39ByFixtureRoot.set(root, frozenRc39);
    const frozenRc40 = await appendFrozenRc40(root, frozenRc39.commit);
    frozenRc40ByFixtureRoot.set(root, frozenRc40);
    const frozenRc41 = await appendFrozenRc41(root, frozenRc40.commit);
    frozenRc41ByFixtureRoot.set(root, frozenRc41);
    const frozenRc42 = await appendFrozenRc42(root, frozenRc41.commit);
    frozenRc42ByFixtureRoot.set(root, frozenRc42);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc12,
      frozenRc13,
      frozenRc14,
      frozenRc15,
      frozenRc16,
      frozenRc17,
      frozenRc18,
      frozenRc20,
      frozenRc21,
      frozenRc22,
      frozenRc23,
      frozenRc24,
      frozenRc25,
      frozenRc26,
      frozenRc27,
      frozenRc28,
      frozenRc29,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC13_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc12.commit],
      actual: [alternateParent],
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.13 commit identity", async () => {
  await withFrozenRc13Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc13,
    frozenRc14,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc13: { ...frozenRc13, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC13_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC14_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc14.parent],
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen rc.13 tree identity", async () => {
  await withFrozenRc13Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc13 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc13: { ...frozenRc13, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC13_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc13.tree,
    }]);
  });
});

test("the repository guard rejects rc.14 unless frozen rc.13 is its sole direct parent", async () => {
  await withFrozenRc13Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc12,
    frozenRc13,
    frozenRc14,
  }) => {
    runGit(root, ["checkout", "--detach", frozenRc12.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate rc.13 sibling.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate rc.13 sibling"]);
    const alternateParent = runGit(root, ["rev-parse", "HEAD"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.14 with wrong direct parent.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.14 with wrong direct parent"]);
    const driftedRc14 = {
      ...frozenRc14,
      commit: runGit(root, ["rev-parse", "HEAD"]),
      parent: frozenRc13.commit,
      tree: runGit(root, ["rev-parse", "HEAD^{tree}"]),
    };
    const driftedRc15 = await appendFrozenRc15(root, driftedRc14.commit, { forceTag: true });
    const driftedRc16 = await appendFrozenRc16(root, driftedRc15.commit, { forceTag: true });
    const driftedRc17 = await appendFrozenRc17(root, driftedRc16.commit, { forceTag: true });
    const driftedRc18 = await appendFrozenRc18(root, driftedRc17.commit, { forceTag: true });
    const driftedRc20 = await appendFrozenRc20(root, driftedRc18.commit);
    const driftedRc21 = await appendFrozenRc21(root, driftedRc20.commit, { forceTag: true });
    const driftedRc22 = await appendFrozenRc22(root, driftedRc21.commit, { forceTag: true });
    const driftedRc23 = await appendFrozenRc23(root, driftedRc22.commit, { forceTag: true });
    const driftedRc24 = await appendFrozenRc24(root, driftedRc23.commit);
    const driftedRc25 = await appendFrozenRc25(root, driftedRc24.commit, { forceTag: true });
    const driftedRc26 = await appendFrozenRc26(root, driftedRc25.commit, { forceTag: true });
    const driftedRc27 = await appendFrozenRc27(root, driftedRc26.commit, { forceTag: true });
    const driftedRc28 = await appendFrozenRc28(root, driftedRc27.commit);
    const driftedRc29 = await appendFrozenRc29(root, driftedRc28.commit);
    const driftedRc30 = await appendFrozenRc30(root, driftedRc29.commit);
    frozenRc30ByFixtureRoot.set(root, driftedRc30);
    const driftedRc31 = await appendFrozenRc31(root, driftedRc30.commit, { forceTag: true });
    frozenRc31ByFixtureRoot.set(root, driftedRc31);
    const driftedRc32 = await appendFrozenRc32(root, driftedRc31.commit, { forceTag: true });
    frozenRc32ByFixtureRoot.set(root, driftedRc32);
    const driftedRc33 = await appendFrozenRc33(root, driftedRc32.commit);
    frozenRc33ByFixtureRoot.set(root, driftedRc33);
    const driftedRc34 = await appendFrozenRc34(root, driftedRc33.commit);
    frozenRc34ByFixtureRoot.set(root, driftedRc34);
    const driftedRc35 = await appendFrozenRc35(root, driftedRc34.commit);
    frozenRc35ByFixtureRoot.set(root, driftedRc35);
    const driftedRc36 = await appendFrozenRc36(root, driftedRc35.commit);
    frozenRc36ByFixtureRoot.set(root, driftedRc36);
    const driftedRc37 = await appendFrozenRc37(root, driftedRc36.commit);
    frozenRc37ByFixtureRoot.set(root, driftedRc37);
    const driftedRc38 = await appendFrozenRc38(root, driftedRc37.commit);
    frozenRc38ByFixtureRoot.set(root, driftedRc38);
    const driftedRc39 = await appendFrozenRc39(root, driftedRc38.commit);
    frozenRc39ByFixtureRoot.set(root, driftedRc39);
    const driftedRc40 = await appendFrozenRc40(root, driftedRc39.commit);
    frozenRc40ByFixtureRoot.set(root, driftedRc40);
    const driftedRc41 = await appendFrozenRc41(root, driftedRc40.commit);
    frozenRc41ByFixtureRoot.set(root, driftedRc41);
    const driftedRc42 = await appendFrozenRc42(root, driftedRc41.commit);
    frozenRc42ByFixtureRoot.set(root, driftedRc42);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc13,
      frozenRc14: driftedRc14,
      frozenRc15: driftedRc15,
      frozenRc16: driftedRc16,
      frozenRc17: driftedRc17,
      frozenRc18: driftedRc18,
      frozenRc20: driftedRc20,
      frozenRc21: driftedRc21,
      frozenRc22: driftedRc22,
      frozenRc23: driftedRc23,
      frozenRc24: driftedRc24,
      frozenRc25: driftedRc25,
      frozenRc26: driftedRc26,
      frozenRc27: driftedRc27,
      frozenRc28: driftedRc28,
      frozenRc29: driftedRc29,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC14_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc13.commit],
      actual: [alternateParent],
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

test("the repository guard reports a pre-rc.43 HEAD drift as pre-candidate", async () => {
  await withRc40HeadDriftFixture(async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc30,
    frozenRc31,
    frozenRc32,
    frozenRc33,
    frozenRc34,
    frozenRc35,
    frozenRc36,
    frozenRc37,
    frozenRc38,
    frozenRc39,
    frozenRc40,
    frozenRc41,
    frozenRc42,
    alternateHead,
  }) => {
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.repository.stage, "pre-candidate");
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC42_PRE_CANDIDATE_HEAD_MISMATCH",
      expected: frozenRc42.commit,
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
    assert.deepEqual(report.violations, [
      {
        code: "RC10_COMMIT_MISSING",
        expected: missingCommit,
      },
      {
        code: "RC11_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc10.commit],
      },
    ]);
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
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag, expectedRc9Tag, expectedRc10Tag, expectedRc11Tag, expectedRc14Tag, expectedRc15Tag, expectedRc16Tag, expectedRc17Tag, expectedRc18Tag, expectedRc21Tag, expectedRc22Tag, expectedRc23Tag, expectedRc25Tag, expectedRc26Tag, expectedRc27Tag, expectedRc31Tag, expectedRc32Tag],
      actual: [expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag, expectedRc9Tag, expectedRc10Tag, expectedRc11Tag, expectedRc14Tag, expectedRc15Tag, expectedRc16Tag, expectedRc17Tag, expectedRc18Tag, expectedRc21Tag, expectedRc22Tag, expectedRc23Tag, expectedRc25Tag, expectedRc26Tag, expectedRc27Tag, expectedRc31Tag, expectedRc32Tag],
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
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag, expectedRc9Tag, expectedRc10Tag, expectedRc11Tag, expectedRc14Tag, expectedRc15Tag, expectedRc16Tag, expectedRc17Tag, expectedRc18Tag, expectedRc21Tag, expectedRc22Tag, expectedRc23Tag, expectedRc25Tag, expectedRc26Tag, expectedRc27Tag, expectedRc31Tag, expectedRc32Tag],
      actual: [expectedRc4Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag, expectedRc9Tag, expectedRc10Tag, expectedRc11Tag, expectedRc14Tag, expectedRc15Tag, expectedRc16Tag, expectedRc17Tag, expectedRc18Tag, expectedRc21Tag, expectedRc22Tag, expectedRc23Tag, expectedRc25Tag, expectedRc26Tag, expectedRc27Tag, expectedRc31Tag, expectedRc32Tag],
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
      expected: [expectedRc4Tag, expectedRc5Tag, expectedRc6Tag, expectedRc7Tag, expectedRc8Tag, expectedRc9Tag, expectedRc10Tag, expectedRc11Tag, expectedRc14Tag, expectedRc15Tag, expectedRc16Tag, expectedRc17Tag, expectedRc18Tag, expectedRc21Tag, expectedRc22Tag, expectedRc23Tag, expectedRc25Tag, expectedRc26Tag, expectedRc27Tag, expectedRc31Tag, expectedRc32Tag],
      actual: [expectedRc4Tag, expectedRc5Tag, expectedRc7Tag, expectedRc8Tag, expectedRc9Tag, expectedRc10Tag, expectedRc11Tag, expectedRc14Tag, expectedRc15Tag, expectedRc16Tag, expectedRc17Tag, expectedRc18Tag, expectedRc21Tag, expectedRc22Tag, expectedRc23Tag, expectedRc25Tag, expectedRc26Tag, expectedRc27Tag, expectedRc31Tag, expectedRc32Tag],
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

test("the repository guard rejects an rc.43 tag without its thirty-ninth commit", async () => {
  await withFrozenRc23Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc43Tag, "-m", "rc.43 without commit"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC43_PRE_CANDIDATE_TAG_SET_MISMATCH",
      expected: [
        expectedRc4Tag,
        expectedRc5Tag,
        expectedRc6Tag,
        expectedRc7Tag,
        expectedRc8Tag,
        expectedRc9Tag,
        expectedRc10Tag,
        expectedRc11Tag,
        expectedRc14Tag,
        expectedRc15Tag,
        expectedRc16Tag,
        expectedRc17Tag,
        expectedRc18Tag,
        expectedRc21Tag,
        expectedRc22Tag,
        expectedRc23Tag,
        expectedRc25Tag,
        expectedRc26Tag,
        expectedRc27Tag,
        expectedRc31Tag,
        expectedRc32Tag,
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
        expectedRc14Tag,
        expectedRc15Tag,
        expectedRc16Tag,
        expectedRc17Tag,
        expectedRc18Tag,
        expectedRc21Tag,
        expectedRc22Tag,
        expectedRc23Tag,
        expectedRc25Tag,
        expectedRc26Tag,
        expectedRc27Tag,
        expectedRc31Tag,
        expectedRc32Tag,
        expectedRc43Tag,
      ],
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.15 annotated tag object", async () => {
  await withFrozenRc15Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc15 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc15Tag, frozenRc15.commit, "-m", "recreated frozen rc.15 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc15Tag}`]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC15_TAG_OBJECT_MISMATCH",
      tag: expectedRc15Tag,
      expected: frozenRc15.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.15 tree identity", async () => {
  await withFrozenRc15Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc15 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc15: { ...frozenRc15, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC15_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc15.tree,
    }]);
  });
});

test("the repository guard binds frozen rc.15 directly to frozen rc.14", async () => {
  await withFrozenRc15Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc13,
    frozenRc14,
    frozenRc15,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc15: { ...frozenRc15, parent: frozenRc13.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC15_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc14.commit],
      actual: [frozenRc14.commit],
    }]);
  });
});

test("the repository guard rejects a lightweight frozen rc.15 tag", async () => {
  await withFrozenRc15Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc15 }) => {
    runGit(root, ["tag", "-d", expectedRc15Tag]);
    runGit(root, ["tag", expectedRc15Tag, frozenRc15.commit]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC15_TAG_NOT_ANNOTATED", tag: expectedRc15Tag }]);
  });
});

test("the repository guard rejects drift in the frozen rc.15 tag direct commit target", async () => {
  await withFrozenRc15Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc14,
    frozenRc15,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc15Tag, frozenRc14.commit, "-m", "moved frozen rc.15 tag",
    ]);
    const movedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc15Tag}`]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc15: { ...frozenRc15, tagObject: movedTagObject },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC15_TAG_COMMIT_MISMATCH",
      tag: expectedRc15Tag,
      expected: frozenRc15.commit,
      actual: frozenRc14.commit,
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.16 annotated tag object", async () => {
  await withFrozenRc15Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc16 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc16Tag, frozenRc16.commit, "-m", "recreated frozen rc.16 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc16Tag}`]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC16_TAG_OBJECT_MISMATCH",
      tag: expectedRc16Tag,
      expected: frozenRc16.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.16 tree identity", async () => {
  await withFrozenRc15Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc16 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc16: { ...frozenRc16, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC16_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc16.tree,
    }]);
  });
});

test("the repository guard binds frozen rc.16 directly to frozen rc.15", async () => {
  await withFrozenRc15Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc14,
    frozenRc15,
    frozenRc16,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc16: { ...frozenRc16, parent: frozenRc14.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC16_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc15.commit],
      actual: [frozenRc15.commit],
    }]);
  });
});

test("the repository guard rejects a lightweight frozen rc.16 tag", async () => {
  await withFrozenRc15Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc16 }) => {
    runGit(root, ["tag", "-d", expectedRc16Tag]);
    runGit(root, ["tag", expectedRc16Tag, frozenRc16.commit]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC16_TAG_NOT_ANNOTATED", tag: expectedRc16Tag }]);
  });
});

test("the repository guard rejects drift in the frozen rc.16 tag direct commit target", async () => {
  await withFrozenRc15Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc15,
    frozenRc16,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc16Tag, frozenRc15.commit, "-m", "moved frozen rc.16 tag",
    ]);
    const movedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc16Tag}`]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc16: { ...frozenRc16, tagObject: movedTagObject },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC16_TAG_COMMIT_MISMATCH",
      tag: expectedRc16Tag,
      expected: frozenRc16.commit,
      actual: frozenRc15.commit,
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.17 annotated tag object", async () => {
  await withFrozenRc15Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc17 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc17Tag, frozenRc17.commit, "-m", "recreated frozen rc.17 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc17Tag}`]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC17_TAG_OBJECT_MISMATCH",
      tag: expectedRc17Tag,
      expected: frozenRc17.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.17 tree identity", async () => {
  await withFrozenRc15Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc17 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc17: { ...frozenRc17, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC17_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc17.tree,
    }]);
  });
});

test("the repository guard binds frozen rc.17 directly to frozen rc.16", async () => {
  await withFrozenRc15Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc15,
    frozenRc16,
    frozenRc17,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc17: { ...frozenRc17, parent: frozenRc15.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC17_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc16.commit],
      actual: [frozenRc16.commit],
    }]);
  });
});

test("the repository guard rejects a lightweight frozen rc.17 tag", async () => {
  await withFrozenRc15Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc17 }) => {
    runGit(root, ["tag", "-d", expectedRc17Tag]);
    runGit(root, ["tag", expectedRc17Tag, frozenRc17.commit]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC17_TAG_NOT_ANNOTATED", tag: expectedRc17Tag }]);
  });
});

test("the repository guard rejects drift in the frozen rc.17 tag direct commit target", async () => {
  await withFrozenRc15Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc16,
    frozenRc17,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc17Tag, frozenRc16.commit, "-m", "moved frozen rc.17 tag",
    ]);
    const movedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc17Tag}`]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc17: { ...frozenRc17, tagObject: movedTagObject },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC17_TAG_COMMIT_MISMATCH",
      tag: expectedRc17Tag,
      expected: frozenRc17.commit,
      actual: frozenRc16.commit,
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.18 annotated tag object", async () => {
  await withFrozenRc15Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc18 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc18Tag, frozenRc18.commit, "-m", "recreated frozen rc.18 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc18Tag}`]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC18_TAG_OBJECT_MISMATCH",
      tag: expectedRc18Tag,
      expected: frozenRc18.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.18 tree identity", async () => {
  await withFrozenRc15Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc18 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc18: { ...frozenRc18, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC18_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc18.tree,
    }]);
  });
});

test("the repository guard binds frozen rc.18 directly to frozen rc.17", async () => {
  await withFrozenRc15Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc16,
    frozenRc17,
    frozenRc18,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc18: { ...frozenRc18, parent: frozenRc16.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC18_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc17.commit],
      actual: [frozenRc17.commit],
    }]);
  });
});

test("the repository guard rejects a lightweight frozen rc.18 tag", async () => {
  await withFrozenRc15Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc18 }) => {
    runGit(root, ["tag", "-d", expectedRc18Tag]);
    runGit(root, ["tag", expectedRc18Tag, frozenRc18.commit]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{ code: "RC18_TAG_NOT_ANNOTATED", tag: expectedRc18Tag }]);
  });
});

test("the repository guard rejects drift in the frozen rc.18 tag direct commit target", async () => {
  await withFrozenRc15Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc17,
    frozenRc18,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc18Tag, frozenRc17.commit, "-m", "moved frozen rc.18 tag",
    ]);
    const movedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc18Tag}`]);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc18: { ...frozenRc18, tagObject: movedTagObject },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC18_TAG_COMMIT_MISMATCH",
      tag: expectedRc18Tag,
      expected: frozenRc18.commit,
      actual: frozenRc17.commit,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.25 tree identity", async () => {
  await withFrozenRc25Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc25 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc25: { ...frozenRc25, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC25_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc25.tree,
    }]);
  });
});

test("the repository guard binds frozen rc.25 directly to failed rc.24", async () => {
  await withFrozenRc25Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc23,
    frozenRc24,
    frozenRc25,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc25: { ...frozenRc25, parent: frozenRc23.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC25_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc24.commit],
      actual: [frozenRc24.commit],
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.25 annotated tag object", async () => {
  await withFrozenRc25Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc25 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc25Tag, frozenRc25.commit, "-m", "recreated frozen rc.25 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc25Tag}`]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC25_TAG_OBJECT_MISMATCH",
      tag: expectedRc25Tag,
      expected: frozenRc25.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.26 tree identity", async () => {
  await withFrozenRc26Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc26 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc26: { ...frozenRc26, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC26_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc26.tree,
    }]);
  });
});

test("the repository guard binds frozen rc.26 directly to frozen rc.25", async () => {
  await withFrozenRc26Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc24,
    frozenRc25,
    frozenRc26,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc26: { ...frozenRc26, parent: frozenRc24.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC26_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc25.commit],
      actual: [frozenRc25.commit],
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.26 annotated tag object", async () => {
  await withFrozenRc26Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc26 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc26Tag, frozenRc26.commit, "-m", "recreated frozen rc.26 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc26Tag}`]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC26_TAG_OBJECT_MISMATCH",
      tag: expectedRc26Tag,
      expected: frozenRc26.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard rejects drift in the frozen rc.27 tree identity", async () => {
  await withFrozenRc27Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc27 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc27: { ...frozenRc27, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC27_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc27.tree,
    }]);
  });
});

test("the repository guard binds frozen rc.27 directly to frozen rc.26", async () => {
  await withFrozenRc27Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc25,
    frozenRc26,
    frozenRc27,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc27: { ...frozenRc27, parent: frozenRc25.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC27_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc26.commit],
      actual: [frozenRc26.commit],
    }]);
  });
});

test("the repository guard rejects a recreated frozen rc.27 annotated tag object", async () => {
  await withFrozenRc27Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc27 }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc27Tag, frozenRc27.commit, "-m", "recreated frozen rc.27 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc27Tag}`]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC27_TAG_OBJECT_MISMATCH",
      tag: expectedRc27Tag,
      expected: frozenRc27.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.28 commit identity", async () => {
  await withFrozenRc27Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc28,
    frozenRc29,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc28: { ...frozenRc28, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC28_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC29_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc28.commit],
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.28 tree identity", async () => {
  await withFrozenRc27Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc28 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc28: { ...frozenRc28, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC28_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc28.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.28 directly to frozen rc.27", async () => {
  await withFrozenRc27Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc26,
    frozenRc27,
    frozenRc28,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc28: { ...frozenRc28, parent: frozenRc26.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC28_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc27.commit],
      actual: [frozenRc27.commit],
    }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.29 commit identity", async () => {
  await withFrozenRc27Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc29 }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc29: { ...frozenRc29, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC29_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC30_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc29.commit],
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.29 tree identity", async () => {
  await withFrozenRc27Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc29 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc29: { ...frozenRc29, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC29_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc29.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.29 directly to frozen failed rc.28", async () => {
  await withFrozenRc27Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc27,
    frozenRc28,
    frozenRc29,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc29: { ...frozenRc29, parent: frozenRc27.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC29_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc28.commit],
      actual: [frozenRc28.commit],
    }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.30 commit identity", async () => {
  await withFrozenRc27Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc30,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc30: { ...frozenRc30, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC30_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC31_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc30.commit],
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.30 tree identity", async () => {
  await withFrozenRc27Fixture({}, async ({ root, frozenRc4, frozenRc5, frozenRc6, frozenRc30 }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc30: { ...frozenRc30, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC30_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc30.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.30 directly to frozen failed rc.29", async () => {
  await withFrozenRc27Fixture({}, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc28,
    frozenRc29,
    frozenRc30,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc30: { ...frozenRc30, parent: frozenRc28.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC30_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc29.commit],
      actual: [frozenRc29.commit],
    }]);
  });
});

test("the repository guard rejects every authoritative rc.30 tag ref", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc30,
  }) => {
    runGit(root, [
      "update-ref",
      `refs/tags/${expectedRc30Tag}`,
      frozenRc30.candidateMirrorTagObject,
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC30_TAG_REF_FORBIDDEN",
      tag: expectedRc30Tag,
      candidateMirrorTagObject: frozenRc30.candidateMirrorTagObject,
    }]);
  });
});

test("the repository guard rejects every authoritative rc.33 tag ref", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc33,
  }) => {
    runGit(root, [
      "update-ref",
      `refs/tags/${expectedRc33Tag}`,
      frozenRc33.candidateMirrorTagObject,
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC33_TAG_REF_FORBIDDEN",
      tag: expectedRc33Tag,
      candidateMirrorTagObject: frozenRc33.candidateMirrorTagObject,
    }]);
  });
});

test("the repository guard rejects every authoritative rc.29 tag ref", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc29,
  }) => {
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc29Tag, frozenRc29.commit, "-m", "forbidden rc.29"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC29_TAG_REF_FORBIDDEN",
      tag: expectedRc29Tag,
    }]);
  });
});

test("the repository guard rejects drift in the frozen published rc.31 tree identity", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc31,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc31: { ...frozenRc31, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC31_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc31.tree,
    }]);
  });
});

test("the repository guard binds frozen published rc.31 directly to frozen failed rc.30", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc29,
    frozenRc30,
    frozenRc31,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc31: { ...frozenRc31, parent: frozenRc29.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC31_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc30.commit],
      actual: [frozenRc30.commit],
    }]);
  });
});

test("the repository guard rejects a recreated frozen published rc.31 annotated tag object", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc31,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc31Tag, frozenRc31.commit, "-m", "recreated frozen rc.31 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc31Tag}`]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC31_TAG_OBJECT_MISMATCH",
      tag: expectedRc31Tag,
      expected: frozenRc31.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard rejects drift in the frozen published rc.32 tree identity", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc32,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc32: { ...frozenRc32, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC32_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc32.tree,
    }]);
  });
});

test("the repository guard binds frozen published rc.32 directly to frozen published rc.31", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc30,
    frozenRc31,
    frozenRc32,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc32: { ...frozenRc32, parent: frozenRc30.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC32_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc31.commit],
      actual: [frozenRc31.commit],
    }]);
  });
});

test("the repository guard rejects a recreated frozen published rc.32 annotated tag object", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc32,
  }) => {
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc32Tag, frozenRc32.commit, "-m", "recreated frozen rc.32 tag",
    ]);
    const recreatedTagObject = runGit(root, ["rev-parse", `refs/tags/${expectedRc32Tag}`]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC32_TAG_OBJECT_MISMATCH",
      tag: expectedRc32Tag,
      expected: frozenRc32.tagObject,
      actual: recreatedTagObject,
    }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.33 commit identity", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc33,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc33: { ...frozenRc33, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC33_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC34_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc33.commit],
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.33 tree identity", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc33,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc33: { ...frozenRc33, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC33_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc33.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.33 directly to frozen published rc.32", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc31,
    frozenRc32,
    frozenRc33,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc33: { ...frozenRc33, parent: frozenRc31.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC33_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc32.commit],
      actual: [frozenRc32.commit],
    }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.34 commit identity", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc34,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc34: { ...frozenRc34, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC34_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC35_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc34.commit],
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.34 tree identity", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc34,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc34: { ...frozenRc34, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC34_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc34.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.34 directly to frozen failed rc.33", async () => {
  await withRc35CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc32,
    frozenRc33,
    frozenRc34,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc34: { ...frozenRc34, parent: frozenRc32.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC34_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc33.commit],
      actual: [frozenRc33.commit],
    }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.35 commit identity", async () => {
  await withRc36CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc35,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc35: { ...frozenRc35, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC35_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC36_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc35.commit],
      },
      {
        code: "RC36_PARENT_POLICY_MISMATCH",
        expected: missingCommit,
        actual: frozenRc35.commit,
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.35 tree identity", async () => {
  await withRc36CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc35,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc35: { ...frozenRc35, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC35_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc35.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.35 directly to frozen failed rc.34", async () => {
  await withRc36CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc33,
    frozenRc34,
    frozenRc35,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc35: { ...frozenRc35, parent: frozenRc33.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC35_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc34.commit],
      actual: [frozenRc34.commit],
    }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.36 commit identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc36,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc36: { ...frozenRc36, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC36_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC37_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc36.commit],
      },
      {
        code: "RC37_PARENT_POLICY_MISMATCH",
        expected: missingCommit,
        actual: frozenRc36.commit,
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.36 tree identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc36,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc36: { ...frozenRc36, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC36_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc36.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.36 directly to frozen failed rc.35", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc34,
    frozenRc35,
    frozenRc36,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc36: { ...frozenRc36, parent: frozenRc34.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC36_PARENT_POLICY_MISMATCH",
      expected: frozenRc35.commit,
      actual: frozenRc34.commit,
    }]);
  });
});

test("the repository guard reports actual parent drift in the frozen failed rc.36 commit", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc34,
    frozenRc35,
    frozenRc36,
    frozenRc37,
    frozenRc38,
    frozenRc39,
    frozenRc40,
  }) => {
    runGit(root, ["reset", "--hard", frozenRc34.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.35.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.35"]);
    const alternateRc35 = runGit(root, ["rev-parse", "HEAD"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.36.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.36"]);
    const alternateRc36 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc36Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.37.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.37"]);
    const alternateRc37 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc37Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.38.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.38"]);
    const alternateRc38 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc38Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.39.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.39"]);
    const alternateRc39 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc39Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    const alternateRc40 = await appendFrozenRc40(root, alternateRc39);
    const alternateRc41 = await appendFrozenRc41(root, alternateRc40.commit);
    const alternateRc42 = await appendFrozenRc42(root, alternateRc41.commit);
    const fixtureFrozenRc41 = frozenRc41ByFixtureRoot.get(root);

    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc36: {
        ...frozenRc36,
        commit: alternateRc36,
        tree: alternateRc36Tree,
      },
      frozenRc37: {
        ...frozenRc37,
        commit: alternateRc37,
        parent: alternateRc36,
        tree: alternateRc37Tree,
      },
      frozenRc38: {
        ...frozenRc38,
        commit: alternateRc38,
        parent: alternateRc37,
        tree: alternateRc38Tree,
      },
      frozenRc39: {
        ...frozenRc39,
        commit: alternateRc39,
        parent: alternateRc38,
        tree: alternateRc39Tree,
      },
      frozenRc40: { ...frozenRc40, ...alternateRc40 },
      frozenRc41: { ...fixtureFrozenRc41, ...alternateRc41 },
      frozenRc42: alternateRc42,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC36_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc35.commit],
      actual: [alternateRc35],
    }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.37 commit identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc37,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc37: { ...frozenRc37, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC37_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC38_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc37.commit],
      },
      {
        code: "RC38_PARENT_POLICY_MISMATCH",
        expected: missingCommit,
        actual: frozenRc37.commit,
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.37 tree identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc37,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc37: { ...frozenRc37, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC37_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc37.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.37 directly to frozen failed rc.36", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc35,
    frozenRc36,
    frozenRc37,
    frozenRc38,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc37: { ...frozenRc37, parent: frozenRc35.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC37_PARENT_POLICY_MISMATCH",
      expected: frozenRc36.commit,
      actual: frozenRc35.commit,
    }]);
  });
});

test("the repository guard reports actual parent drift in the frozen failed rc.37 commit", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc35,
    frozenRc36,
    frozenRc37,
    frozenRc38,
    frozenRc39,
    frozenRc40,
  }) => {
    runGit(root, ["reset", "--hard", frozenRc35.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.36.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.36"]);
    const alternateRc36 = runGit(root, ["rev-parse", "HEAD"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.37.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.37"]);
    const alternateRc37 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc37Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.38.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.38"]);
    const alternateRc38 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc38Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.39.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.39"]);
    const alternateRc39 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc39Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    const alternateRc40 = await appendFrozenRc40(root, alternateRc39);
    const alternateRc41 = await appendFrozenRc41(root, alternateRc40.commit);
    const alternateRc42 = await appendFrozenRc42(root, alternateRc41.commit);
    const fixtureFrozenRc41 = frozenRc41ByFixtureRoot.get(root);

    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc37: {
        ...frozenRc37,
        commit: alternateRc37,
        tree: alternateRc37Tree,
      },
      frozenRc38: {
        ...frozenRc38,
        commit: alternateRc38,
        parent: alternateRc37,
        tree: alternateRc38Tree,
      },
      frozenRc39: {
        ...frozenRc39,
        commit: alternateRc39,
        parent: alternateRc38,
        tree: alternateRc39Tree,
      },
      frozenRc40: { ...frozenRc40, ...alternateRc40 },
      frozenRc41: { ...fixtureFrozenRc41, ...alternateRc41 },
      frozenRc42: alternateRc42,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC37_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc36.commit],
      actual: [alternateRc36],
    }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.38 commit identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc38,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc38: { ...frozenRc38, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC38_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC39_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc38.commit],
      },
      {
        code: "RC39_PARENT_POLICY_MISMATCH",
        expected: missingCommit,
        actual: frozenRc38.commit,
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.38 tree identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc38,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc38: { ...frozenRc38, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC38_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc38.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.38 directly to frozen failed rc.37", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc36,
    frozenRc37,
    frozenRc38,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc38: { ...frozenRc38, parent: frozenRc36.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC38_PARENT_POLICY_MISMATCH",
      expected: frozenRc37.commit,
      actual: frozenRc36.commit,
    }]);
  });
});

test("the repository guard reports actual parent drift in the frozen failed rc.38 commit", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc36,
    frozenRc37,
    frozenRc38,
    frozenRc40,
  }) => {
    runGit(root, ["reset", "--hard", frozenRc36.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.37.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.37"]);
    const alternateRc37 = runGit(root, ["rev-parse", "HEAD"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.38.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.38"]);
    const alternateRc38 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc38Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.39.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.39"]);
    const alternateRc39 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc39Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    const alternateRc40 = await appendFrozenRc40(root, alternateRc39);
    const alternateRc41 = await appendFrozenRc41(root, alternateRc40.commit);
    const alternateRc42 = await appendFrozenRc42(root, alternateRc41.commit);
    const fixtureFrozenRc41 = frozenRc41ByFixtureRoot.get(root);

    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc38: {
        ...frozenRc38,
        commit: alternateRc38,
        tree: alternateRc38Tree,
      },
      frozenRc39: {
        commit: alternateRc39,
        parent: alternateRc38,
        tree: alternateRc39Tree,
      },
      frozenRc40: { ...frozenRc40, ...alternateRc40 },
      frozenRc41: { ...fixtureFrozenRc41, ...alternateRc41 },
      frozenRc42: alternateRc42,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC38_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc37.commit],
      actual: [alternateRc37],
    }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.39 commit identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc39,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc39: { ...frozenRc39, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC39_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC40_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc39.commit],
      },
      {
        code: "RC40_PARENT_POLICY_MISMATCH",
        expected: missingCommit,
        actual: frozenRc39.commit,
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.39 tree identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc39,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc39: { ...frozenRc39, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC39_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc39.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.39 directly to frozen failed rc.38", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc37,
    frozenRc38,
    frozenRc39,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc39: { ...frozenRc39, parent: frozenRc37.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC39_PARENT_POLICY_MISMATCH",
      expected: frozenRc38.commit,
      actual: frozenRc37.commit,
    }]);
  });
});

test("the repository guard reports actual parent drift in the frozen failed rc.39 commit", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc37,
    frozenRc38,
    frozenRc39,
    frozenRc40,
    frozenRc41,
  }) => {
    runGit(root, ["reset", "--hard", frozenRc37.commit]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.38.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.38"]);
    const alternateRc38 = runGit(root, ["rev-parse", "HEAD"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nalternate failed rc.39.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "alternate failed rc.39"]);
    const alternateRc39 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc39Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nrc.40 fix-forward candidate.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "rc.40 fix-forward candidate"]);
    const alternateRc40 = runGit(root, ["rev-parse", "HEAD"]);
    const alternateRc40Tree = runGit(root, ["rev-parse", "HEAD^{tree}"]);
    const alternateRc41 = await appendFrozenRc41(root, alternateRc40);
    const alternateRc42 = await appendFrozenRc42(root, alternateRc41.commit);

    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc39: {
        ...frozenRc39,
        commit: alternateRc39,
        tree: alternateRc39Tree,
      },
      frozenRc40: {
        ...frozenRc40,
        commit: alternateRc40,
        parent: alternateRc39,
        tree: alternateRc40Tree,
      },
      frozenRc41: { ...frozenRc41, ...alternateRc41 },
      frozenRc42: alternateRc42,
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC39_PARENT_COMMIT_MISMATCH",
      expected: [frozenRc38.commit],
      actual: [alternateRc38],
    }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.40 commit identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc40,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc40: { ...frozenRc40, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC40_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC41_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc40.commit],
      },
      {
        code: "RC41_PARENT_POLICY_MISMATCH",
        expected: missingCommit,
        actual: frozenRc40.commit,
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.40 tree identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc40,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc40: { ...frozenRc40, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC40_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc40.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.40 directly to frozen failed rc.39", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc38,
    frozenRc39,
    frozenRc40,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc40: { ...frozenRc40, parent: frozenRc38.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC40_PARENT_POLICY_MISMATCH",
      expected: frozenRc39.commit,
      actual: frozenRc38.commit,
    }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.41 commit identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc41,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc41: { ...frozenRc41, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC41_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC42_PARENT_COMMIT_MISMATCH",
        expected: [missingCommit],
        actual: [frozenRc41.commit],
      },
      {
        code: "RC42_PARENT_POLICY_MISMATCH",
        expected: missingCommit,
        actual: frozenRc41.commit,
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.41 tree identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc41,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc41: { ...frozenRc41, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC41_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc41.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.41 directly to frozen failed rc.40", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc39,
    frozenRc40,
    frozenRc41,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc41: { ...frozenRc41, parent: frozenRc39.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC41_PARENT_POLICY_MISMATCH",
      expected: frozenRc40.commit,
      actual: frozenRc39.commit,
    }]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.42 commit identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc42,
  }) => {
    const missingCommit = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc42: { ...frozenRc42, commit: missingCommit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      { code: "RC42_COMMIT_MISSING", expected: missingCommit },
      {
        code: "RC43_PARENT_COMMIT_MISMATCH",
        expected: missingCommit,
        actual: frozenRc42.commit,
      },
    ]);
  });
});

test("the repository guard rejects drift in the frozen failed rc.42 tree identity", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc42,
  }) => {
    const expectedTree = "0".repeat(40);
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc42: { ...frozenRc42, tree: expectedTree },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC42_TREE_MISMATCH",
      expected: expectedTree,
      actual: frozenRc42.tree,
    }]);
  });
});

test("the repository guard binds frozen failed rc.42 directly to frozen failed rc.41", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc40,
    frozenRc41,
    frozenRc42,
  }) => {
    const report = guardRepository(root, {
      frozenRc4,
      frozenRc5,
      frozenRc6,
      frozenRc42: { ...frozenRc42, parent: frozenRc40.commit },
    });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC42_PARENT_POLICY_MISMATCH",
      expected: frozenRc41.commit,
      actual: frozenRc40.commit,
    }]);
  });
});

test("the repository guard always rejects an rc.41 tag", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc41Tag, "-m", "forbidden rc.41 tag"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC41_TAG_REF_FORBIDDEN",
      tag: expectedRc41Tag,
    }]);
  });
});

test("the repository guard always rejects an rc.42 tag", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-a", expectedRc42Tag, "-m", "forbidden rc.42 tag"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC42_TAG_REF_FORBIDDEN",
      tag: expectedRc42Tag,
    }]);
  });
});

test("the repository guard rejects an rc.43 ref whose annotated object embeds another name", async () => {
  await withRc40CandidateFixture({ sealed: true }, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const wrongTagName = "wrong-rc43-object-name";
    runGit(root, [...gitIdentity, "tag", "-a", wrongTagName, "-m", "wrong rc.43 embedded name"]);
    const wrongTagObject = runGit(root, ["rev-parse", `refs/tags/${wrongTagName}`]);
    runGit(root, ["update-ref", `refs/tags/${expectedRc43Tag}`, wrongTagObject]);
    runGit(root, ["tag", "-d", wrongTagName]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC43_TAG_NAME_MISMATCH",
      tag: expectedRc43Tag,
      expected: expectedRc43Tag,
      actual: wrongTagName,
    }]);
  });
});

test("the repository guard rejects an rc.43 annotated tag that directly targets another tag", async () => {
  await withRc40CandidateFixture({ sealed: true }, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    const head = runGit(root, ["rev-parse", "HEAD"]);
    const innerTagName = "rc43-inner-tag";
    runGit(root, [...gitIdentity, "tag", "-a", innerTagName, "-m", "inner rc.43 target"]);
    const innerTagObject = runGit(root, ["rev-parse", `refs/tags/${innerTagName}`]);
    runGit(root, [...gitIdentity, "tag", "-f", "-a", expectedRc43Tag, innerTagName, "-m", "nested rc.43 tag"]);
    runGit(root, ["tag", "-d", innerTagName]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC43_TAG_TARGET_MISMATCH",
      tag: expectedRc43Tag,
      expectedType: "commit",
      actualType: "tag",
      expectedObject: head,
      actualObject: innerTagObject,
    }]);
  });
});

test("the repository guard rejects an rc.43 annotated tag moved away from HEAD", async () => {
  await withRc40CandidateFixture({ sealed: true }, async ({
    root,
    frozenRc4,
    frozenRc5,
    frozenRc6,
    frozenRc40,
  }) => {
    const head = runGit(root, ["rev-parse", "HEAD"]);
    runGit(root, [
      ...gitIdentity,
      "tag", "-f", "-a", expectedRc43Tag, frozenRc40.commit, "-m", "moved rc.43 tag",
    ]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC43_TAG_COMMIT_MISMATCH",
      tag: expectedRc43Tag,
      expected: head,
      actual: frozenRc40.commit,
    }]);
  });
});

test("the repository guard rejects an extra fortieth commit after rc.43", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    await writeEntry(root, "README.md", "# Intranet Script Core\n\nunauthorized fortieth commit.\n");
    runGit(root, ["add", "README.md"]);
    runGit(root, [...gitIdentity, "commit", "-m", "unauthorized fortieth commit"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC43_EXTRA_COMMIT",
      expected: 39,
      actual: 40,
    }]);
  });
});

test("the repository guard rejects any tag outside the exact rc.43 candidate-draft set", async () => {
  await withRc40CandidateFixture({ sealed: false }, async ({ root, frozenRc4, frozenRc5, frozenRc6 }) => {
    runGit(root, [...gitIdentity, "tag", "-a", "unexpected-tag", "-m", "unexpected"]);
    const report = guardRepository(root, { frozenRc4, frozenRc5, frozenRc6 });
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RC43_TAG_SET_MISMATCH",
      expected: [
        expectedRc4Tag,
        expectedRc5Tag,
        expectedRc6Tag,
        expectedRc7Tag,
        expectedRc8Tag,
        expectedRc9Tag,
        expectedRc10Tag,
        expectedRc11Tag,
        expectedRc14Tag,
        expectedRc15Tag,
        expectedRc16Tag,
        expectedRc17Tag,
        expectedRc18Tag,
        expectedRc21Tag,
        expectedRc22Tag,
        expectedRc23Tag,
        expectedRc25Tag,
        expectedRc26Tag,
        expectedRc27Tag,
        expectedRc31Tag,
        expectedRc32Tag,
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
        expectedRc14Tag,
        expectedRc15Tag,
        expectedRc16Tag,
        expectedRc17Tag,
        expectedRc18Tag,
        expectedRc21Tag,
        expectedRc22Tag,
        expectedRc23Tag,
        expectedRc25Tag,
        expectedRc26Tag,
        expectedRc27Tag,
        expectedRc31Tag,
        expectedRc32Tag,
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
