#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

const EXPECTED_DESCRIPTION = "MVP1 standalone automation-script generation core for the external OpenCode 1.18.9 host.";
const EXPECTED_TAG = "intranet-script-core-0.1.0-rc.7";
const FROZEN_RC4 = Object.freeze({
  commit: "eb7c9965947a789f1893c9cef39d34ace3256792",
  tag: "intranet-script-core-0.1.0-rc.4",
  tagObject: "d26e41a66313ccaba65b011a650597fb1fcb9e38",
  tree: "e63a7c39e68c4fa42c1f7358873b0097c5eb299d",
});
const FROZEN_RC5 = Object.freeze({
  commit: "ee16f4d379e439f75633f1f5f7b8c0205e60d025",
  tag: "intranet-script-core-0.1.0-rc.5",
  tree: "50d8f43e3a60cfe7d8fd7a4f24fa341c3ee12940",
});
const FROZEN_RC6 = Object.freeze({
  commit: "00eb67d62263348ac825caa285067fac7922ace5",
  tag: "intranet-script-core-0.1.0-rc.6",
  tree: "3b1285464205f56bfc1f98176c150aea131591a2",
});
const REQUIRED_ARGUMENTS = [
  "--repository",
  "--expected-commit",
  "--expected-tag",
  "--release-notes",
  "--assets-directory",
  "--local-root",
];
const KNOWN_ARGUMENTS = new Set([...REQUIRED_ARGUMENTS, "--api-base"]);
const withdrawnHostName = ["co", "dex"].join("");
const withdrawnTrackerName = ["ji", "ra"].join("");
const FORBIDDEN_ROOTS = new Set([
  ".agents",
  ".claude",
  `.${withdrawnHostName}`,
  ".mcp.json",
  "claude.md",
  "data",
  "legacy",
  `mock-${withdrawnTrackerName}`,
  "specs",
  "test-data",
  "tests",
]);
const FORBIDDEN_PATH_FRAGMENTS = ["at" + "lassian", "claude", withdrawnHostName, withdrawnTrackerName, "j" + "ql"];

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function normalizeLf(value) {
  return value.replace(/\r\n?/gu, "\n");
}

class PolicyRejection extends Error {
  constructor(violations) {
    super("publication verification argument policy rejected");
    this.violations = violations;
  }
}

function parseOptions(argv) {
  const options = new Map();
  const violations = [];
  for (let index = 0; index < argv.length; index += 2) {
    const argument = argv[index];
    if (!KNOWN_ARGUMENTS.has(argument)) {
      violations.push({ code: "UNKNOWN_ARGUMENT", argument: String(argument) });
      continue;
    }
    if (options.has(argument)) {
      violations.push({ code: "DUPLICATE_ARGUMENT", argument });
      continue;
    }
    const value = argv[index + 1];
    if (typeof value !== "string" || value.length === 0) {
      violations.push({ code: "ARGUMENT_VALUE_MISSING", argument });
      continue;
    }
    options.set(argument, value);
  }
  for (const argument of REQUIRED_ARGUMENTS) {
    if (!options.has(argument) && !violations.some((violation) => violation.argument === argument)) {
      violations.push({ code: "REQUIRED_ARGUMENT_MISSING", argument });
    }
  }
  const repositoryName = options.get("--repository") ?? "";
  if (repositoryName && !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\/[a-z0-9_.-]+$/iu.test(repositoryName)) {
    violations.push({ code: "REPOSITORY_ARGUMENT_INVALID", argument: "--repository" });
  }
  const expectedCommit = options.get("--expected-commit") ?? "";
  if (expectedCommit && !/^[0-9a-f]{40}$/iu.test(expectedCommit)) {
    violations.push({ code: "COMMIT_ARGUMENT_INVALID", argument: "--expected-commit" });
  }
  const expectedTag = options.get("--expected-tag") ?? "";
  if (expectedTag && expectedTag !== EXPECTED_TAG) {
    violations.push({ code: "TAG_ARGUMENT_INVALID", argument: "--expected-tag", expected: EXPECTED_TAG });
  }
  const apiBaseValue = options.get("--api-base");
  if (apiBaseValue) {
    let parsed;
    try {
      parsed = new URL(apiBaseValue);
    } catch {
      parsed = null;
    }
    const loopbackNames = new Set(["127.0.0.1", "localhost", "[::1]"]);
    if (
      !parsed
      || parsed.username
      || parsed.password
      || parsed.search
      || parsed.hash
      || (parsed.pathname !== "/" && parsed.pathname !== "")
      || !(
        parsed.protocol === "https:"
        || (parsed.protocol === "http:" && loopbackNames.has(parsed.hostname.toLowerCase()))
      )
    ) {
      violations.push({ code: "API_BASE_ARGUMENT_INVALID", argument: "--api-base" });
    }
  }
  if (violations.length > 0) throw new PolicyRejection(violations);
  return options;
}

function git(root, args) {
  const execution = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (execution.error) throw execution.error;
  if (execution.status !== 0) {
    throw new Error(execution.stderr.trim() || `git ${args.join(" ")} exited ${execution.status}`);
  }
  return execution.stdout;
}

function localBlobs(root) {
  return git(root, ["ls-tree", "-r", "-z", "HEAD"])
    .split("\0")
    .filter(Boolean)
    .map((record) => {
      const tab = record.indexOf("\t");
      const [mode, type, objectSha] = record.slice(0, tab).split(" ");
      return { mode, type, sha: objectSha, path: record.slice(tab + 1) };
    })
    .filter(({ type }) => type === "blob")
    .sort((left, right) => left.path.localeCompare(right.path, "en"));
}

function forbiddenPathReason(treePath) {
  const normalized = treePath.normalize("NFKC").toLowerCase();
  const segments = normalized.split("/");
  if (
    normalized.startsWith("/")
    || normalized.includes("\\")
    || segments.some((segment) => segment === "" || segment === "." || segment === "..")
  ) return "invalid-path";
  if (FORBIDDEN_ROOTS.has(segments[0])) return "forbidden-root";
  if (FORBIDDEN_PATH_FRAGMENTS.some((fragment) => normalized.includes(fragment))) {
    return "host-or-mother-repository-name";
  }
  return "";
}

function apiUrl(apiBase, pathname, search = "") {
  const url = new URL(pathname, `${apiBase.replace(/\/+$/u, "")}/`);
  url.search = search;
  return url;
}

async function getJson(url) {
  const response = await fetch(url, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "intranet-script-core-publication-verifier",
      "x-github-api-version": "2022-11-28",
    },
  });
  if (!response.ok) throw new Error(`GET ${url.pathname} returned HTTP ${response.status}`);
  return response.json();
}

async function getOptionalJson(url) {
  const response = await fetch(url, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "intranet-script-core-publication-verifier",
      "x-github-api-version": "2022-11-28",
    },
  });
  if (response.status === 404) return { exists: false, value: null };
  if (!response.ok) throw new Error(`GET ${url.pathname} returned HTTP ${response.status}`);
  return { exists: true, value: await response.json() };
}

async function download(url) {
  const response = await fetch(url, {
    headers: { "user-agent": "intranet-script-core-publication-verifier" },
  });
  if (!response.ok) throw new Error(`asset download returned HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function verify() {
  const options = parseOptions(process.argv.slice(2));
  const repositoryName = options.get("--repository") ?? "";
  const expectedCommit = (options.get("--expected-commit") ?? "").toLowerCase();
  const expectedTag = options.get("--expected-tag") ?? "";
  const releaseNotesPath = path.resolve(options.get("--release-notes") ?? "");
  const assetsRoot = path.resolve(options.get("--assets-directory") ?? "");
  const localRoot = path.resolve(options.get("--local-root") ?? "");
  const apiBase = options.get("--api-base") || "https://api.github.com";
  const repositoryPath = `/repos/${repositoryName}`;

  const [
    repository,
    mainRef,
    commitObject,
    frozenRc6CommitObject,
    frozenRc5CommitObject,
    frozenRc4CommitObject,
    tagRefs,
    release,
    failedRc5Release,
    failedRc6Release,
    notes,
  ] = await Promise.all([
    getJson(apiUrl(apiBase, repositoryPath)),
    getJson(apiUrl(apiBase, `${repositoryPath}/git/ref/heads/main`)),
    getJson(apiUrl(apiBase, `${repositoryPath}/git/commits/${expectedCommit}`)),
    getJson(apiUrl(apiBase, `${repositoryPath}/git/commits/${FROZEN_RC6.commit}`)),
    getJson(apiUrl(apiBase, `${repositoryPath}/git/commits/${FROZEN_RC5.commit}`)),
    getJson(apiUrl(apiBase, `${repositoryPath}/git/commits/${FROZEN_RC4.commit}`)),
    getJson(apiUrl(apiBase, `${repositoryPath}/git/matching-refs/tags/`, "per_page=100")),
    getJson(apiUrl(apiBase, `${repositoryPath}/releases/tags/${encodeURIComponent(expectedTag)}`)),
    getOptionalJson(apiUrl(apiBase, `${repositoryPath}/releases/tags/${encodeURIComponent(FROZEN_RC5.tag)}`)),
    getOptionalJson(apiUrl(apiBase, `${repositoryPath}/releases/tags/${encodeURIComponent(FROZEN_RC6.tag)}`)),
    fs.readFile(releaseNotesPath, "utf8"),
  ]);
  const commitTreeSha = String(commitObject.tree?.sha ?? "").toLowerCase();
  const remoteTree = await getJson(apiUrl(apiBase, `${repositoryPath}/git/trees/${commitTreeSha}`, "recursive=1"));
  const expectedTagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${expectedTag}`);
  const frozenRc4TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC4.tag}`);
  const failedRc5TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC5.tag}`);
  const failedRc6TagRef = tagRefs.find(({ ref }) => ref === `refs/tags/${FROZEN_RC6.tag}`);
  const tagObject = expectedTagRef?.object?.type === "tag"
    ? await getJson(apiUrl(apiBase, `${repositoryPath}/git/tags/${expectedTagRef.object.sha}`))
    : null;
  const frozenRc4TagObject = (
    frozenRc4TagRef?.object?.type === "tag"
    && frozenRc4TagRef.object.sha === FROZEN_RC4.tagObject
  )
    ? await getJson(apiUrl(apiBase, `${repositoryPath}/git/tags/${FROZEN_RC4.tagObject}`))
    : null;
  const localCommit = git(localRoot, ["rev-parse", "HEAD"]).trim().toLowerCase();
  const localTree = localBlobs(localRoot);
  const remoteBlobs = remoteTree.tree
    .filter(({ type }) => type === "blob")
    .map(({ mode, path: treePath, sha }) => ({ mode, path: treePath, sha }))
    .sort((left, right) => left.path.localeCompare(right.path, "en"));
  const localPathBlobs = localTree.map(({ path: treePath, sha }) => ({ path: treePath, sha }));
  const remotePathBlobs = remoteBlobs.map(({ path: treePath, sha }) => ({ path: treePath, sha }));
  const localTreeDigest = sha256(Buffer.from(`${JSON.stringify(localPathBlobs)}\n`, "utf8"));
  const remoteTreeDigest = sha256(Buffer.from(`${JSON.stringify(remotePathBlobs)}\n`, "utf8"));
  const violations = [];
  if (String(repository.full_name ?? "").toLowerCase() !== repositoryName.toLowerCase()) {
    violations.push({
      code: "REPOSITORY_IDENTITY_MISMATCH",
      expected: repositoryName,
      actual: repository.full_name ?? null,
    });
  }
  if (repository.private !== false || repository.visibility !== "public") {
    violations.push({
      code: "REPOSITORY_NOT_PUBLIC",
      private: repository.private ?? null,
      visibility: repository.visibility ?? null,
    });
  }
  if (repository.default_branch !== "main") {
    violations.push({ code: "DEFAULT_BRANCH_MISMATCH", expected: "main", actual: repository.default_branch ?? null });
  }
  if (repository.description !== EXPECTED_DESCRIPTION) {
    violations.push({
      code: "REPOSITORY_DESCRIPTION_MISMATCH",
      expected: EXPECTED_DESCRIPTION,
      actual: repository.description ?? null,
    });
  }
  if (
    mainRef.ref !== "refs/heads/main"
    || mainRef.object?.type !== "commit"
    || String(mainRef.object?.sha ?? "").toLowerCase() !== expectedCommit
  ) {
    violations.push({
      code: "REMOTE_MAIN_COMMIT_MISMATCH",
      expected: expectedCommit,
      actual: String(mainRef.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (localCommit !== expectedCommit) {
    violations.push({ code: "LOCAL_HEAD_COMMIT_MISMATCH", expected: expectedCommit, actual: localCommit });
  }
  if (String(commitObject.sha ?? "").toLowerCase() !== expectedCommit || !/^[0-9a-f]{40}$/u.test(commitTreeSha)) {
    violations.push({
      code: "REMOTE_COMMIT_OBJECT_MISMATCH",
      expected: expectedCommit,
      actual: String(commitObject.sha ?? "").toLowerCase() || null,
    });
  }
  const currentParents = Array.isArray(commitObject.parents)
    ? commitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (currentParents.length !== 1 || currentParents[0] !== FROZEN_RC6.commit) {
    violations.push({
      code: "REMOTE_RC7_PARENT_MISMATCH",
      expected: [FROZEN_RC6.commit],
      actual: currentParents,
    });
  }
  const frozenRc6Parents = Array.isArray(frozenRc6CommitObject.parents)
    ? frozenRc6CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc6CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC6.commit
    || String(frozenRc6CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC6.tree
    || frozenRc6Parents.length !== 1
    || frozenRc6Parents[0] !== FROZEN_RC5.commit
  ) {
    violations.push({
      code: "FROZEN_RC6_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC6.commit, tree: FROZEN_RC6.tree, parents: [FROZEN_RC5.commit] },
      actual: {
        commit: String(frozenRc6CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc6CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc6Parents,
      },
    });
  }
  const frozenRc5Parents = Array.isArray(frozenRc5CommitObject.parents)
    ? frozenRc5CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc5CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC5.commit
    || String(frozenRc5CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC5.tree
    || frozenRc5Parents.length !== 1
    || frozenRc5Parents[0] !== FROZEN_RC4.commit
  ) {
    violations.push({
      code: "FROZEN_RC5_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC5.commit, tree: FROZEN_RC5.tree, parents: [FROZEN_RC4.commit] },
      actual: {
        commit: String(frozenRc5CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc5CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc5Parents,
      },
    });
  }
  const frozenRc4Parents = Array.isArray(frozenRc4CommitObject.parents)
    ? frozenRc4CommitObject.parents.map(({ sha }) => String(sha ?? "").toLowerCase())
    : [];
  if (
    String(frozenRc4CommitObject.sha ?? "").toLowerCase() !== FROZEN_RC4.commit
    || String(frozenRc4CommitObject.tree?.sha ?? "").toLowerCase() !== FROZEN_RC4.tree
    || frozenRc4Parents.length !== 0
  ) {
    violations.push({
      code: "FROZEN_RC4_COMMIT_MISMATCH",
      expected: { commit: FROZEN_RC4.commit, tree: FROZEN_RC4.tree, parents: [] },
      actual: {
        commit: String(frozenRc4CommitObject.sha ?? "").toLowerCase() || null,
        tree: String(frozenRc4CommitObject.tree?.sha ?? "").toLowerCase() || null,
        parents: frozenRc4Parents,
      },
    });
  }
  const tagNames = tagRefs
    .map(({ ref }) => String(ref ?? "").replace(/^refs\/tags\//u, ""))
    .sort((left, right) => left.localeCompare(right, "en"));
  const expectedTagNames = [FROZEN_RC4.tag, expectedTag].sort((left, right) => left.localeCompare(right, "en"));
  if (
    tagNames.length !== expectedTagNames.length
    || tagNames.some((name, index) => name !== expectedTagNames[index])
  ) {
    violations.push({ code: "TAG_SET_MISMATCH", expected: expectedTagNames, actual: tagNames });
  }
  if (failedRc5TagRef) {
    violations.push({
      code: "FAILED_RC5_TAG_PUBLISHED",
      tag: FROZEN_RC5.tag,
      objectType: failedRc5TagRef.object?.type ?? null,
      objectSha: failedRc5TagRef.object?.sha ?? null,
    });
  }
  if (failedRc6TagRef) {
    violations.push({
      code: "FAILED_RC6_TAG_PUBLISHED",
      tag: FROZEN_RC6.tag,
      objectType: failedRc6TagRef.object?.type ?? null,
      objectSha: failedRc6TagRef.object?.sha ?? null,
    });
  }
  if (!expectedTagRef) {
    violations.push({ code: "EXPECTED_TAG_MISSING", tag: expectedTag });
  } else if (expectedTagRef.object?.type !== "tag") {
    violations.push({
      code: "TAG_NOT_ANNOTATED",
      tag: expectedTag,
      actualType: expectedTagRef.object?.type ?? null,
    });
  } else if (
    tagObject?.sha !== expectedTagRef.object.sha
    || tagObject?.tag !== expectedTag
    || tagObject?.object?.type !== "commit"
    || String(tagObject?.object?.sha ?? "").toLowerCase() !== expectedCommit
  ) {
    violations.push({
      code: "TAG_OBJECT_MISMATCH",
      tag: expectedTag,
      expectedCommit,
      actualCommit: String(tagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (!frozenRc4TagRef) {
    violations.push({ code: "FROZEN_RC4_TAG_MISSING", tag: FROZEN_RC4.tag });
  } else if (frozenRc4TagRef.object?.type !== "tag") {
    violations.push({
      code: "FROZEN_RC4_TAG_NOT_ANNOTATED",
      tag: FROZEN_RC4.tag,
      actualType: frozenRc4TagRef.object?.type ?? null,
    });
  } else if (frozenRc4TagRef.object.sha !== FROZEN_RC4.tagObject) {
    violations.push({
      code: "FROZEN_RC4_TAG_OBJECT_MISMATCH",
      tag: FROZEN_RC4.tag,
      expected: FROZEN_RC4.tagObject,
      actual: frozenRc4TagRef.object.sha ?? null,
    });
  } else if (
    frozenRc4TagObject?.sha !== FROZEN_RC4.tagObject
    || frozenRc4TagObject?.tag !== FROZEN_RC4.tag
    || frozenRc4TagObject?.object?.type !== "commit"
    || String(frozenRc4TagObject?.object?.sha ?? "").toLowerCase() !== FROZEN_RC4.commit
  ) {
    violations.push({
      code: "FROZEN_RC4_TAG_TARGET_MISMATCH",
      tag: FROZEN_RC4.tag,
      expectedCommit: FROZEN_RC4.commit,
      actualCommit: String(frozenRc4TagObject?.object?.sha ?? "").toLowerCase() || null,
    });
  }
  if (remoteTree.truncated !== false) {
    violations.push({ code: "REMOTE_TREE_TRUNCATED", actual: remoteTree.truncated });
  }
  if (String(remoteTree.sha ?? "").toLowerCase() !== commitTreeSha) {
    violations.push({
      code: "REMOTE_TREE_OBJECT_MISMATCH",
      expected: commitTreeSha,
      actual: String(remoteTree.sha ?? "").toLowerCase() || null,
    });
  }
  const seenRemotePaths = new Set();
  for (const entry of [...remoteTree.tree].sort((left, right) => left.path.localeCompare(right.path, "en"))) {
    if (seenRemotePaths.has(entry.path)) {
      violations.push({ code: "DUPLICATE_REMOTE_PATH", path: entry.path });
    }
    seenRemotePaths.add(entry.path);
    const reason = forbiddenPathReason(entry.path);
    if (reason) violations.push({ code: "FORBIDDEN_REMOTE_PATH", path: entry.path, reason });
  }
  if (remoteTreeDigest !== localTreeDigest) {
    violations.push({
      code: "REMOTE_LOCAL_TREE_MISMATCH",
      remoteBlobCount: remotePathBlobs.length,
      localBlobCount: localPathBlobs.length,
      remotePathBlobSha256: remoteTreeDigest,
      localPathBlobSha256: localTreeDigest,
    });
  }
  const expectedAssetNames = [
    `${expectedTag}.build-receipt.json`,
    `${expectedTag}.zip`,
    `${expectedTag}.zip.sha256`,
  ].sort((left, right) => left.localeCompare(right, "en"));
  const releaseAssets = Array.isArray(release.assets)
    ? [...release.assets].sort((left, right) => String(left.name).localeCompare(String(right.name), "en"))
    : [];
  const remoteAssetNames = releaseAssets.map(({ name }) => String(name));
  if (JSON.stringify(remoteAssetNames) !== JSON.stringify(expectedAssetNames)) {
    violations.push({
      code: "REMOTE_ASSET_SET_MISMATCH",
      expected: expectedAssetNames,
      actual: remoteAssetNames,
    });
  }
  const localAssetEntries = await fs.readdir(assetsRoot, { withFileTypes: true });
  const localAssetNames = localAssetEntries
    .map(({ name }) => name)
    .sort((left, right) => left.localeCompare(right, "en"));
  if (
    JSON.stringify(localAssetNames) !== JSON.stringify(expectedAssetNames)
    || localAssetEntries.some((entry) => !entry.isFile() || entry.isSymbolicLink())
  ) {
    violations.push({ code: "LOCAL_ASSET_SET_MISMATCH", expected: expectedAssetNames, actual: localAssetNames });
  }
  const assets = [];
  for (const name of expectedAssetNames) {
    const asset = releaseAssets.find((candidate) => candidate.name === name);
    if (!asset) continue;
    const localBody = await fs.readFile(path.join(assetsRoot, asset.name));
    const downloadedBody = await download(asset.browser_download_url);
    const verifiedAsset = {
      name: asset.name,
      apiSize: asset.size,
      localSize: localBody.length,
      downloadedSize: downloadedBody.length,
      localSha256: sha256(localBody),
      downloadedSha256: sha256(downloadedBody),
    };
    assets.push(verifiedAsset);
    if (
      !Number.isSafeInteger(verifiedAsset.apiSize)
      || verifiedAsset.apiSize < 0
      || verifiedAsset.apiSize !== verifiedAsset.localSize
      || verifiedAsset.apiSize !== verifiedAsset.downloadedSize
    ) {
      violations.push({
        code: "ASSET_SIZE_MISMATCH",
        name: asset.name,
        apiSize: verifiedAsset.apiSize,
        localSize: verifiedAsset.localSize,
        downloadedSize: verifiedAsset.downloadedSize,
      });
    }
    if (verifiedAsset.localSha256 !== verifiedAsset.downloadedSha256) {
      violations.push({
        code: "ASSET_DIGEST_MISMATCH",
        name: asset.name,
        localSha256: verifiedAsset.localSha256,
        downloadedSha256: verifiedAsset.downloadedSha256,
      });
    }
  }
  const normalizedNotes = normalizeLf(notes);
  const normalizedBody = normalizeLf(release.body ?? "");
  const notesDigest = sha256(Buffer.from(normalizedNotes, "utf8"));
  const bodyDigest = sha256(Buffer.from(normalizedBody, "utf8"));
  if (release.tag_name !== expectedTag) {
    violations.push({ code: "RELEASE_TAG_MISMATCH", expected: expectedTag, actual: release.tag_name ?? null });
  }
  if (release.prerelease !== true || release.draft !== false) {
    violations.push({
      code: "RELEASE_STATE_MISMATCH",
      expected: { prerelease: true, draft: false },
      actual: { prerelease: release.prerelease ?? null, draft: release.draft ?? null },
    });
  }
  if (bodyDigest !== notesDigest) {
    violations.push({ code: "RELEASE_BODY_MISMATCH", notesSha256: notesDigest, bodySha256: bodyDigest });
  }
  if (failedRc5Release.exists) {
    violations.push({
      code: "FAILED_RC5_RELEASE_PUBLISHED",
      tag: FROZEN_RC5.tag,
      releaseId: failedRc5Release.value?.id ?? null,
    });
  }
  if (failedRc6Release.exists) {
    violations.push({
      code: "FAILED_RC6_RELEASE_PUBLISHED",
      tag: FROZEN_RC6.tag,
      releaseId: failedRc6Release.value?.id ?? null,
    });
  }

  return {
    schemaVersion: 1,
    verifier: "intranet-github-publication",
    ok: violations.length === 0,
    repository: {
      name: repositoryName,
      public: repository.private === false && repository.visibility === "public",
      defaultBranch: repository.default_branch,
      description: { expected: EXPECTED_DESCRIPTION, actual: repository.description },
    },
    main: {
      expectedCommit,
      remoteCommit: mainRef.object.sha.toLowerCase(),
      localCommit,
      expectedParent: FROZEN_RC6.commit,
      remoteParents: currentParents,
    },
    tree: {
      commitTreeSha,
      remoteTreeSha: String(remoteTree.sha ?? "").toLowerCase() || null,
      truncated: remoteTree.truncated,
      remoteBlobCount: remoteBlobs.length,
      localBlobCount: localTree.length,
      remotePathBlobSha256: remoteTreeDigest,
      localPathBlobSha256: localTreeDigest,
    },
    tag: {
      expected: expectedTag,
      refCount: tagRefs.length,
      annotated: expectedTagRef?.object?.type === "tag",
      objectSha: expectedTagRef?.object?.sha ?? null,
      commit: String(tagObject?.object?.sha ?? "").toLowerCase() || null,
    },
    frozenRc4: {
      commit: FROZEN_RC4.commit,
      remoteCommit: String(frozenRc4CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC4.tree,
      remoteTree: String(frozenRc4CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc4Parents,
      tag: FROZEN_RC4.tag,
      tagObject: frozenRc4TagRef?.object?.sha ?? null,
      annotated: frozenRc4TagRef?.object?.type === "tag",
      tagCommit: String(frozenRc4TagObject?.object?.sha ?? "").toLowerCase() || null,
    },
    frozenRc5: {
      commit: FROZEN_RC5.commit,
      remoteCommit: String(frozenRc5CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC5.tree,
      remoteTree: String(frozenRc5CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc5Parents,
      tag: FROZEN_RC5.tag,
      tagPublished: Boolean(failedRc5TagRef),
      releasePublished: failedRc5Release.exists,
      releaseId: failedRc5Release.value?.id ?? null,
    },
    frozenRc6: {
      commit: FROZEN_RC6.commit,
      remoteCommit: String(frozenRc6CommitObject.sha ?? "").toLowerCase() || null,
      tree: FROZEN_RC6.tree,
      remoteTree: String(frozenRc6CommitObject.tree?.sha ?? "").toLowerCase() || null,
      parents: frozenRc6Parents,
      tag: FROZEN_RC6.tag,
      tagPublished: Boolean(failedRc6TagRef),
      releasePublished: failedRc6Release.exists,
      releaseId: failedRc6Release.value?.id ?? null,
    },
    release: {
      id: release.id,
      tagName: release.tag_name,
      prerelease: release.prerelease,
      draft: release.draft,
      notesSha256: notesDigest,
      bodySha256: bodyDigest,
    },
    assets,
    sourceArchives: {
      verified: false,
      reason: "GitHub API commits, annotated tags, and the current recursive tree are bound; automatic source archives are not downloaded or treated as release assets.",
    },
    violations,
  };
}

let report;
try {
  report = await verify();
} catch (error) {
  report = {
    schemaVersion: 1,
    verifier: "intranet-github-publication",
    ok: false,
    violations: error instanceof PolicyRejection
      ? error.violations
      : [{ code: "VERIFICATION_ERROR", message: error instanceof Error ? error.message : String(error) }],
  };
}

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
process.exitCode = report.ok ? 0 : 1;
