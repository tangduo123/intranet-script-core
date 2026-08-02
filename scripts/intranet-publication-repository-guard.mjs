#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import path from "node:path";

const withdrawnHostName = ["co", "dex"].join("");
const withdrawnTrackerName = ["ji", "ra"].join("");
const withdrawnQueryName = ["j", "ql"].join("");
const withdrawnVendorName = ["at", "lassian"].join("");

const POLICY = Object.freeze({
  expectedCommitCount: 1,
  expectedTag: "intranet-script-core-0.1.0-rc.4",
  forbiddenAncestors: Object.freeze(["83dd080d70fec5dc66fb12921a5c1ee40ba252ec"]),
  allowedRootEntries: Object.freeze([
    ".gitattributes",
    ".gitignore",
    "AGENTS.md",
    "LICENSE",
    "NOTICE",
    "README.md",
    "RELEASE-NOTES.md",
    "config",
    "package-lock.json",
    "package.json",
    "release",
    "scripts",
    "src",
    "tests-node",
    "web",
  ]),
  forbiddenRootEntries: Object.freeze([
    ".agents",
    ".claude",
    `.${withdrawnHostName}`,
    ".mcp.json",
    "CLAUDE.md",
    "data",
    "legacy",
    `mock-${withdrawnTrackerName}`,
    "specs",
    "test-data",
    "tests",
  ]),
  forbiddenNamedPathRule: Object.freeze({
    id: "host-or-mother-repository-name",
    fragments: Object.freeze([
      withdrawnVendorName,
      "claude",
      withdrawnHostName,
      withdrawnTrackerName,
      withdrawnQueryName,
    ]),
  }),
});

function optionValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : "";
}

function git(root, args, allowedStatuses = [0]) {
  const execution = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (execution.error) throw execution.error;
  if (!allowedStatuses.includes(execution.status)) {
    throw new Error(execution.stderr.trim() || `git ${args.join(" ")} exited ${execution.status}`);
  }
  return execution;
}

const root = path.resolve(optionValue("--root") || process.cwd());
const head = git(root, ["rev-parse", "--verify", "HEAD"]).stdout.trim();
const commitCount = Number(git(root, ["rev-list", "--count", "HEAD"]).stdout.trim());
const headAndParents = git(root, ["rev-list", "--parents", "--max-count=1", "HEAD"])
  .stdout.trim()
  .split(/\s+/u);
const headHasParent = headAndParents.length > 1;
const forbiddenAncestors = POLICY.forbiddenAncestors.filter((ancestor) => {
  const object = git(root, ["cat-file", "-e", `${ancestor}^{commit}`], [0, 128]);
  return object.status === 0 && git(root, ["merge-base", "--is-ancestor", ancestor, "HEAD"], [0, 1]).status === 0;
});
const rootEntries = git(root, ["ls-tree", "--name-only", "-z", "HEAD"])
  .stdout.split("\0")
  .filter(Boolean)
  .sort();
const trackedPaths = git(root, ["ls-tree", "-r", "--name-only", "-z", "HEAD"])
  .stdout.split("\0")
  .filter(Boolean)
  .sort();
const tags = git(root, [
  "for-each-ref",
  "--format=%(refname:short)%00%(objecttype)%00%(objectname)",
  "refs/tags",
]).stdout
  .split(/\r?\n/u)
  .filter(Boolean)
  .map((record) => {
    const [name, objectType, objectId] = record.split("\0");
    return { name, objectType, objectId };
  })
  .sort((left, right) => left.name.localeCompare(right.name, "en"));

const violations = [];
if (commitCount !== POLICY.expectedCommitCount) {
  violations.push({
    code: "HISTORY_COMMIT_COUNT_NOT_ONE",
    expected: POLICY.expectedCommitCount,
    actual: commitCount,
  });
}
if (headHasParent) {
  violations.push({ code: "HEAD_HAS_PARENT", head, parentCount: headAndParents.length - 1 });
}
for (const ancestor of forbiddenAncestors) {
  violations.push({ code: "FORBIDDEN_ANCESTOR", ancestor });
}
if (violations.length === 0) {
  for (const entry of rootEntries.filter((item) => POLICY.forbiddenRootEntries.includes(item))) {
    violations.push({ code: "FORBIDDEN_ROOT_ENTRY", path: entry });
  }
}
if (violations.length === 0) {
  if (tags.length !== 1 || tags[0]?.name !== POLICY.expectedTag) {
    violations.push({ code: "TAG_SET_MISMATCH", expected: POLICY.expectedTag });
  } else if (tags[0].objectType !== "tag") {
    violations.push({ code: "TAG_NOT_ANNOTATED", tag: POLICY.expectedTag });
  } else {
    const tagCommit = git(root, ["rev-parse", `${POLICY.expectedTag}^{commit}`]).stdout.trim();
    if (tagCommit !== head) {
      violations.push({
        code: "TAG_COMMIT_MISMATCH",
        tag: POLICY.expectedTag,
        expected: head,
        actual: tagCommit,
      });
    }
  }
}
if (violations.length === 0) {
  for (const entry of rootEntries.filter((item) => !POLICY.allowedRootEntries.includes(item))) {
    violations.push({ code: "UNDECLARED_ROOT_ENTRY", path: entry });
  }
}
if (violations.length === 0) {
  for (const trackedPath of trackedPaths) {
    const normalizedPath = trackedPath.normalize("NFKC").toLowerCase();
    if (POLICY.forbiddenNamedPathRule.fragments.some((fragment) => normalizedPath.includes(fragment))) {
      violations.push({
        code: "FORBIDDEN_NAMED_PATH",
        path: trackedPath,
        rule: POLICY.forbiddenNamedPathRule.id,
      });
    }
  }
}

const report = {
  schemaVersion: 1,
  guard: "intranet-publication-repository",
  ok: violations.length === 0,
  repository: {
    root,
    head,
    commitCount,
    headHasParent,
    forbiddenAncestors,
    rootEntries,
    trackedPathCount: trackedPaths.length,
    tags,
  },
  policy: {
    expectedTag: POLICY.expectedTag,
    allowedRootEntries: POLICY.allowedRootEntries,
    forbiddenRootEntries: POLICY.forbiddenRootEntries,
    forbiddenNamedPathRule: POLICY.forbiddenNamedPathRule,
  },
  violations,
};

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
process.exitCode = report.ok ? 0 : 1;
