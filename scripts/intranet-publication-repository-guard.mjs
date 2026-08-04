#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const withdrawnHostName = ["co", "dex"].join("");
const withdrawnTrackerName = ["ji", "ra"].join("");
const withdrawnQueryName = ["j", "ql"].join("");
const withdrawnVendorName = ["at", "lassian"].join("");

export const PRODUCTION_FROZEN_RC4 = Object.freeze({
  commit: "eb7c9965947a789f1893c9cef39d34ace3256792",
  tagObject: "d26e41a66313ccaba65b011a650597fb1fcb9e38",
  tree: "e63a7c39e68c4fa42c1f7358873b0097c5eb299d",
});

export const PRODUCTION_FROZEN_RC5 = Object.freeze({
  commit: "ee16f4d379e439f75633f1f5f7b8c0205e60d025",
  tagObject: "87938284b08a122a989bf282a92e1c9412e4de6b",
  tree: "50d8f43e3a60cfe7d8fd7a4f24fa341c3ee12940",
});

export const PRODUCTION_FROZEN_RC6 = Object.freeze({
  commit: "00eb67d62263348ac825caa285067fac7922ace5",
  tagObject: "5a9dc2dab879a0f161bd60f45b63db4872c0a425",
  tree: "3b1285464205f56bfc1f98176c150aea131591a2",
});

export const PRODUCTION_FROZEN_RC7 = Object.freeze({
  commit: "6492d7386e31e956b2ba031d80e911464d847e52",
  tagObject: "622f6a663d1e5d1ce08077810ce94cb2edc5f80b",
  tree: "244bf39d1effe13e34a5a3ef8aa3cc9dca36bcf7",
});

export const PRODUCTION_FROZEN_RC8 = Object.freeze({
  commit: "d9f0fecc5244d8738b773212f953f1a0992a6938",
  tagObject: "d77cc75cf51f6e479430df7ea0b9caebefa85736",
  tree: "08cf2a38b6b8480a4caeec8a74c423fdb4eeedbf",
});

const PRE_CANDIDATE_TAGS = Object.freeze([
  "intranet-script-core-0.1.0-rc.4",
  "intranet-script-core-0.1.0-rc.5",
  "intranet-script-core-0.1.0-rc.6",
  "intranet-script-core-0.1.0-rc.7",
  "intranet-script-core-0.1.0-rc.8",
]);
const CANDIDATE_TAGS = Object.freeze([
  ...PRE_CANDIDATE_TAGS,
  "intranet-script-core-0.1.0-rc.9",
]);

const BASE_POLICY = Object.freeze({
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

function inspectAnnotatedTagObject(root, objectId) {
  const lines = git(root, ["cat-file", "-p", objectId]).stdout.split(/\r?\n/u);
  const headerEnd = lines.indexOf("");
  const headers = headerEnd >= 0 ? lines.slice(0, headerEnd) : lines;
  const value = (name) => {
    const prefix = `${name} `;
    return headers.find((line) => line.startsWith(prefix))?.slice(prefix.length) ?? "";
  };
  return {
    embeddedTagName: value("tag"),
    targetObjectType: value("type"),
    targetObjectId: value("object").toLowerCase(),
  };
}

function inspectRepository(root, policy) {
  const head = git(root, ["rev-parse", "--verify", "HEAD"]).stdout.trim();
  const commitCount = Number(git(root, ["rev-list", "--count", "HEAD"]).stdout.trim());
  const headAndParents = git(root, ["rev-list", "--parents", "--max-count=1", "HEAD"])
    .stdout.trim()
    .split(/\s+/u);
  const headParents = headAndParents.slice(1);
  const rootCommits = git(root, ["rev-list", "--max-parents=0", "HEAD"])
    .stdout.split(/\r?\n/u)
    .filter(Boolean)
    .sort();
  const rootCommit = rootCommits.length === 1 ? rootCommits[0] : "";
  const rootTree = rootCommit
    ? git(root, ["rev-parse", `${rootCommit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc5Exists = git(root, ["cat-file", "-e", `${policy.frozenRc5.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc5AndParents = frozenRc5Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc5.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc5Parents = frozenRc5AndParents.slice(1);
  const frozenRc5Tree = frozenRc5Exists
    ? git(root, ["rev-parse", `${policy.frozenRc5.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc6Exists = git(root, ["cat-file", "-e", `${policy.frozenRc6.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc6AndParents = frozenRc6Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc6.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc6Parents = frozenRc6AndParents.slice(1);
  const frozenRc6Tree = frozenRc6Exists
    ? git(root, ["rev-parse", `${policy.frozenRc6.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc7Exists = git(root, ["cat-file", "-e", `${policy.frozenRc7.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc7AndParents = frozenRc7Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc7.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc7Parents = frozenRc7AndParents.slice(1);
  const frozenRc7Tree = frozenRc7Exists
    ? git(root, ["rev-parse", `${policy.frozenRc7.commit}^{tree}`]).stdout.trim()
    : "";
  const frozenRc8Exists = git(root, ["cat-file", "-e", `${policy.frozenRc8.commit}^{commit}`], [0, 128])
    .status === 0;
  const frozenRc8AndParents = frozenRc8Exists
    ? git(root, ["rev-list", "--parents", "--max-count=1", policy.frozenRc8.commit])
      .stdout.trim()
      .split(/\s+/u)
    : [];
  const frozenRc8Parents = frozenRc8AndParents.slice(1);
  const frozenRc8Tree = frozenRc8Exists
    ? git(root, ["rev-parse", `${policy.frozenRc8.commit}^{tree}`]).stdout.trim()
    : "";
  const forbiddenAncestors = policy.forbiddenAncestors.filter((ancestor) => {
    const object = git(root, ["cat-file", "-e", `${ancestor}^{commit}`], [0, 128]);
    return object.status === 0
      && git(root, ["merge-base", "--is-ancestor", ancestor, "HEAD"], [0, 1]).status === 0;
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
      const tagObject = objectType === "tag"
        ? inspectAnnotatedTagObject(root, objectId)
        : { embeddedTagName: "", targetObjectType: "", targetObjectId: "" };
      return { name, objectType, objectId, ...tagObject };
    })
    .sort((left, right) => left.name.localeCompare(right.name, "en"));

  return {
    root,
    head,
    commitCount,
    headHasParent: headParents.length > 0,
    headParents,
    rootCommits,
    rootCommit,
    rootTree,
    frozenRc5Exists,
    frozenRc5Parents,
    frozenRc5Tree,
    frozenRc6Exists,
    frozenRc6Parents,
    frozenRc6Tree,
    frozenRc7Exists,
    frozenRc7Parents,
    frozenRc7Tree,
    frozenRc8Exists,
    frozenRc8Parents,
    frozenRc8Tree,
    forbiddenAncestors,
    rootEntries,
    trackedPaths,
    tags,
  };
}

function validateRepository(repository, policy) {
  const violations = [];
  if (repository.commitCount !== policy.expectedCommitCount) {
    violations.push({
      code: policy.stage === "candidate" && repository.commitCount > policy.expectedCommitCount
        ? "RC9_EXTRA_COMMIT"
        : "HISTORY_COMMIT_COUNT_MISMATCH",
      expected: policy.expectedCommitCount,
      actual: repository.commitCount,
    });
  }
  if (repository.rootCommits.length !== 1) {
    violations.push({
      code: "ROOT_COMMIT_COUNT_MISMATCH",
      expected: 1,
      actual: repository.rootCommits.length,
    });
  }
  if (repository.headParents.length !== 1) {
    violations.push({
      code: "HEAD_PARENT_COUNT_MISMATCH",
      expected: 1,
      actual: repository.headParents.length,
    });
  }
  for (const ancestor of repository.forbiddenAncestors) {
    violations.push({ code: "FORBIDDEN_ANCESTOR", ancestor });
  }

  if (violations.length === 0) {
    if (repository.rootCommit !== policy.frozenRc4.commit) {
      violations.push({
        code: "RC4_COMMIT_MISMATCH",
        expected: policy.frozenRc4.commit,
        actual: repository.rootCommit,
      });
    }
    if (repository.rootTree !== policy.frozenRc4.tree) {
      violations.push({
        code: "RC4_TREE_MISMATCH",
        expected: policy.frozenRc4.tree,
        actual: repository.rootTree,
      });
    }
    if (!repository.frozenRc5Exists) {
      violations.push({ code: "RC5_COMMIT_MISSING", expected: policy.frozenRc5.commit });
    } else {
      if (repository.frozenRc5Tree !== policy.frozenRc5.tree) {
        violations.push({
          code: "RC5_TREE_MISMATCH",
          expected: policy.frozenRc5.tree,
          actual: repository.frozenRc5Tree,
        });
      }
      if (
        repository.frozenRc5Parents.length !== 1
        || repository.frozenRc5Parents[0] !== policy.frozenRc4.commit
      ) {
        violations.push({
          code: "RC5_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc4.commit],
          actual: repository.frozenRc5Parents,
        });
      }
    }
    if (!repository.frozenRc6Exists) {
      violations.push({ code: "RC6_COMMIT_MISSING", expected: policy.frozenRc6.commit });
    } else {
      if (repository.frozenRc6Tree !== policy.frozenRc6.tree) {
        violations.push({
          code: "RC6_TREE_MISMATCH",
          expected: policy.frozenRc6.tree,
          actual: repository.frozenRc6Tree,
        });
      }
      if (
        repository.frozenRc6Parents.length !== 1
        || repository.frozenRc6Parents[0] !== policy.frozenRc5.commit
      ) {
        violations.push({
          code: "RC6_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc5.commit],
          actual: repository.frozenRc6Parents,
        });
      }
    }
    if (!repository.frozenRc7Exists) {
      violations.push({ code: "RC7_COMMIT_MISSING", expected: policy.frozenRc7.commit });
    } else {
      if (repository.frozenRc7Tree !== policy.frozenRc7.tree) {
        violations.push({
          code: "RC7_TREE_MISMATCH",
          expected: policy.frozenRc7.tree,
          actual: repository.frozenRc7Tree,
        });
      }
      if (
        repository.frozenRc7Parents.length !== 1
        || repository.frozenRc7Parents[0] !== policy.frozenRc6.commit
      ) {
        violations.push({
          code: "RC7_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc6.commit],
          actual: repository.frozenRc7Parents,
        });
      }
    }
    if (!repository.frozenRc8Exists) {
      violations.push({ code: "RC8_COMMIT_MISSING", expected: policy.frozenRc8.commit });
    } else {
      if (repository.frozenRc8Tree !== policy.frozenRc8.tree) {
        violations.push({
          code: "RC8_TREE_MISMATCH",
          expected: policy.frozenRc8.tree,
          actual: repository.frozenRc8Tree,
        });
      }
      if (
        repository.frozenRc8Parents.length !== 1
        || repository.frozenRc8Parents[0] !== policy.frozenRc7.commit
      ) {
        violations.push({
          code: "RC8_PARENT_COMMIT_MISMATCH",
          expected: [policy.frozenRc7.commit],
          actual: repository.frozenRc8Parents,
        });
      }
    }
    if (policy.stage === "pre-candidate") {
      if (repository.frozenRc8Exists && repository.head !== policy.frozenRc8.commit) {
        violations.push({
          code: "RC8_PRE_CANDIDATE_HEAD_MISMATCH",
          expected: policy.frozenRc8.commit,
          actual: repository.head,
        });
      }
    } else if (repository.headParents[0] !== policy.frozenRc8.commit) {
      violations.push({
        code: "RC9_PARENT_COMMIT_MISMATCH",
        expected: policy.frozenRc8.commit,
        actual: repository.headParents[0],
      });
    }
  }

  if (violations.length === 0) {
    const actualTagNames = repository.tags.map(({ name }) => name);
    const missingTagNames = policy.expectedTags.filter((name) => !actualTagNames.includes(name));
    const unexpectedTagNames = actualTagNames.filter((name) => !policy.expectedTags.includes(name));
    const expectedRc9Tag = policy.stage === "candidate" ? policy.expectedTags.at(-1) : "";
    if (
      actualTagNames.length !== policy.expectedTags.length
      || actualTagNames.some((name, index) => name !== policy.expectedTags[index])
    ) {
      if (
        policy.stage === "candidate"
        && missingTagNames.length === 1
        && missingTagNames[0] === expectedRc9Tag
        && unexpectedTagNames.length === 0
      ) {
        violations.push({ code: "RC9_TAG_MISSING", expected: expectedRc9Tag });
      } else {
        const mismatchCode = policy.stage === "candidate"
          ? "RC9_TAG_SET_MISMATCH"
          : unexpectedTagNames.includes(CANDIDATE_TAGS.at(-1))
            ? "RC8_PRE_CANDIDATE_TAG_SET_MISMATCH"
            : "TAG_SET_MISMATCH";
        violations.push({
          code: mismatchCode,
          expected: policy.expectedTags,
          actual: actualTagNames,
        });
      }
    } else {
      for (const tag of repository.tags) {
        if (tag.objectType !== "tag") {
          violations.push({
            code: tag.name === expectedRc9Tag ? "RC9_TAG_NOT_ANNOTATED" : "TAG_NOT_ANNOTATED",
            tag: tag.name,
          });
        }
      }
      const rc4Tag = repository.tags.find(({ name }) => name === policy.expectedTags[0]);
      const rc5Tag = repository.tags.find(({ name }) => name === policy.expectedTags[1]);
      const rc6Tag = repository.tags.find(({ name }) => name === policy.expectedTags[2]);
      const rc7Tag = repository.tags.find(({ name }) => name === policy.expectedTags[3]);
      const rc8Tag = repository.tags.find(({ name }) => name === policy.expectedTags[4]);
      const rc9Tag = policy.stage === "candidate"
        ? repository.tags.find(({ name }) => name === expectedRc9Tag)
        : null;
      if (rc4Tag.objectType === "tag" && rc4Tag.objectId !== policy.frozenRc4.tagObject) {
        violations.push({
          code: "RC4_TAG_OBJECT_MISMATCH",
          tag: rc4Tag.name,
          expected: policy.frozenRc4.tagObject,
          actual: rc4Tag.objectId,
        });
      }
      const rc4Target = git(repository.root, ["rev-parse", `${rc4Tag.name}^{commit}`]).stdout.trim();
      if (rc4Target !== policy.frozenRc4.commit) {
        violations.push({
          code: "TAG_COMMIT_MISMATCH",
          tag: rc4Tag.name,
          expected: policy.frozenRc4.commit,
          actual: rc4Target,
        });
      }
      if (rc5Tag.objectType === "tag" && rc5Tag.objectId !== policy.frozenRc5.tagObject) {
        violations.push({
          code: "RC5_TAG_OBJECT_MISMATCH",
          tag: rc5Tag.name,
          expected: policy.frozenRc5.tagObject,
          actual: rc5Tag.objectId,
        });
      }
      const rc5Target = git(repository.root, ["rev-parse", `${rc5Tag.name}^{commit}`]).stdout.trim();
      if (rc5Target !== policy.frozenRc5.commit) {
        violations.push({
          code: "TAG_COMMIT_MISMATCH",
          tag: rc5Tag.name,
          expected: policy.frozenRc5.commit,
          actual: rc5Target,
        });
      }
      if (rc6Tag.objectType === "tag" && rc6Tag.objectId !== policy.frozenRc6.tagObject) {
        violations.push({
          code: "RC6_TAG_OBJECT_MISMATCH",
          tag: rc6Tag.name,
          expected: policy.frozenRc6.tagObject,
          actual: rc6Tag.objectId,
        });
      }
      const rc6Target = git(repository.root, ["rev-parse", `${rc6Tag.name}^{commit}`]).stdout.trim();
      if (rc6Target !== policy.frozenRc6.commit) {
        violations.push({
          code: "TAG_COMMIT_MISMATCH",
          tag: rc6Tag.name,
          expected: policy.frozenRc6.commit,
          actual: rc6Target,
        });
      }
      if (rc7Tag.objectType === "tag" && rc7Tag.objectId !== policy.frozenRc7.tagObject) {
        violations.push({
          code: "RC7_TAG_OBJECT_MISMATCH",
          tag: rc7Tag.name,
          expected: policy.frozenRc7.tagObject,
          actual: rc7Tag.objectId,
        });
      }
      const rc7Target = git(repository.root, ["rev-parse", `${rc7Tag.name}^{commit}`]).stdout.trim();
      if (rc7Target !== policy.frozenRc7.commit) {
        violations.push({
          code: "TAG_COMMIT_MISMATCH",
          tag: rc7Tag.name,
          expected: policy.frozenRc7.commit,
          actual: rc7Target,
        });
      }
      if (rc8Tag.objectType === "tag" && rc8Tag.objectId !== policy.frozenRc8.tagObject) {
        violations.push({
          code: "RC8_TAG_OBJECT_MISMATCH",
          tag: rc8Tag.name,
          expected: policy.frozenRc8.tagObject,
          actual: rc8Tag.objectId,
        });
      }
      if (rc8Tag?.objectType === "tag" && rc8Tag.embeddedTagName !== rc8Tag.name) {
        violations.push({
          code: "RC8_TAG_NAME_MISMATCH",
          tag: rc8Tag.name,
          expected: rc8Tag.name,
          actual: rc8Tag.embeddedTagName,
        });
      }
      if (rc8Tag?.objectType === "tag" && rc8Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC8_TAG_TARGET_MISMATCH",
          tag: rc8Tag.name,
          expectedType: "commit",
          actualType: rc8Tag.targetObjectType,
          expectedObject: policy.frozenRc8.commit,
          actualObject: rc8Tag.targetObjectId,
        });
      } else if (
        rc8Tag?.objectType === "tag"
        && rc8Tag.targetObjectId !== policy.frozenRc8.commit
      ) {
        violations.push({
          code: "RC8_TAG_COMMIT_MISMATCH",
          tag: rc8Tag.name,
          expected: policy.frozenRc8.commit,
          actual: rc8Tag.targetObjectId,
        });
      }
      if (rc9Tag?.objectType === "tag" && rc9Tag.embeddedTagName !== rc9Tag.name) {
        violations.push({
          code: "RC9_TAG_NAME_MISMATCH",
          tag: rc9Tag.name,
          expected: rc9Tag.name,
          actual: rc9Tag.embeddedTagName,
        });
      }
      if (rc9Tag?.objectType === "tag" && rc9Tag.targetObjectType !== "commit") {
        violations.push({
          code: "RC9_TAG_TARGET_MISMATCH",
          tag: rc9Tag.name,
          expectedType: "commit",
          actualType: rc9Tag.targetObjectType,
          expectedObject: repository.head,
          actualObject: rc9Tag.targetObjectId,
        });
      } else if (
        rc9Tag?.objectType === "tag"
        && rc9Tag.targetObjectId !== repository.head
      ) {
        violations.push({
          code: "RC9_TAG_COMMIT_MISMATCH",
          tag: rc9Tag.name,
          expected: repository.head,
          actual: rc9Tag.targetObjectId,
        });
      }
    }
  }

  if (violations.length === 0) {
    for (const entry of repository.rootEntries.filter((item) => policy.forbiddenRootEntries.includes(item))) {
      violations.push({ code: "FORBIDDEN_ROOT_ENTRY", path: entry });
    }
  }
  if (violations.length === 0) {
    for (const entry of repository.rootEntries.filter((item) => !policy.allowedRootEntries.includes(item))) {
      violations.push({ code: "UNDECLARED_ROOT_ENTRY", path: entry });
    }
  }
  if (violations.length === 0) {
    for (const trackedPath of repository.trackedPaths) {
      const normalizedPath = trackedPath.normalize("NFKC").toLowerCase();
      if (policy.forbiddenNamedPathRule.fragments.some((fragment) => normalizedPath.includes(fragment))) {
        violations.push({
          code: "FORBIDDEN_NAMED_PATH",
          path: trackedPath,
          rule: policy.forbiddenNamedPathRule.id,
        });
      }
    }
  }
  return violations;
}

export function guardRepository(
  repositoryRoot,
  {
    frozenRc4 = PRODUCTION_FROZEN_RC4,
    frozenRc5 = PRODUCTION_FROZEN_RC5,
    frozenRc6 = PRODUCTION_FROZEN_RC6,
    frozenRc7 = PRODUCTION_FROZEN_RC7,
    frozenRc8 = PRODUCTION_FROZEN_RC8,
  } = {},
) {
  const root = path.resolve(repositoryRoot);
  const basePolicy = { ...BASE_POLICY, frozenRc4, frozenRc5, frozenRc6, frozenRc7, frozenRc8 };
  const repository = inspectRepository(root, basePolicy);
  const stage = repository.commitCount <= 5 ? "pre-candidate" : "candidate";
  const policy = {
    ...basePolicy,
    stage,
    expectedCommitCount: stage === "pre-candidate" ? 5 : 6,
    expectedTags: stage === "pre-candidate" ? PRE_CANDIDATE_TAGS : CANDIDATE_TAGS,
  };
  const violations = validateRepository(repository, policy);
  const currentRc9Tag = stage === "candidate"
    ? repository.tags.find(({ name }) => name === CANDIDATE_TAGS.at(-1)) ?? null
    : null;
  return {
    schemaVersion: 1,
    guard: "intranet-publication-repository",
    ok: violations.length === 0,
    repository: {
      root: repository.root,
      stage,
      head: repository.head,
      commitCount: repository.commitCount,
      headHasParent: repository.headHasParent,
      headParents: repository.headParents,
      rootCommits: repository.rootCommits,
      rootCommit: repository.rootCommit,
      rootTree: repository.rootTree,
      frozenRc5Exists: repository.frozenRc5Exists,
      frozenRc5Parents: repository.frozenRc5Parents,
      frozenRc5Tree: repository.frozenRc5Tree,
      frozenRc6Exists: repository.frozenRc6Exists,
      frozenRc6Parents: repository.frozenRc6Parents,
      frozenRc6Tree: repository.frozenRc6Tree,
      frozenRc7Exists: repository.frozenRc7Exists,
      frozenRc7Parents: repository.frozenRc7Parents,
      frozenRc7Tree: repository.frozenRc7Tree,
      frozenRc8Exists: repository.frozenRc8Exists,
      frozenRc8Parents: repository.frozenRc8Parents,
      frozenRc8Tree: repository.frozenRc8Tree,
      forbiddenAncestors: repository.forbiddenAncestors,
      rootEntries: repository.rootEntries,
      trackedPathCount: repository.trackedPaths.length,
      tags: repository.tags,
      currentRc9: stage === "candidate"
        ? {
            commit: repository.head,
            parents: repository.headParents,
            tag: currentRc9Tag,
          }
        : null,
    },
    policy: {
      expectedCommitCount: policy.expectedCommitCount,
      expectedTags: policy.expectedTags,
      stage,
      frozenRc4: policy.frozenRc4,
      frozenRc5: policy.frozenRc5,
      frozenRc6: policy.frozenRc6,
      frozenRc7: policy.frozenRc7,
      frozenRc8: policy.frozenRc8,
      currentRc9: {
        expectedParent: policy.frozenRc8.commit,
        expectedTag: CANDIDATE_TAGS.at(-1),
      },
      allowedRootEntries: policy.allowedRootEntries,
      forbiddenRootEntries: policy.forbiddenRootEntries,
      forbiddenNamedPathRule: policy.forbiddenNamedPathRule,
    },
    violations,
  };
}

const isDirectExecution = process.argv[1]
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectExecution) {
  const report = guardRepository(optionValue("--root") || process.cwd());
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = report.ok ? 0 : 1;
}
