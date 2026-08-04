#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MAIN_BRANCH = "main";
const OBJECT_ID_PATTERN = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u;
const SAFE_TAG_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,198}[A-Za-z0-9])?$/u;

class CandidateError extends Error {
  constructor(code) {
    super(code);
    this.name = "CandidateError";
    this.code = code;
  }
}

function candidateError(code) {
  return new CandidateError(code);
}

function runGit(repositoryRoot, args, code, options = {}) {
  const result = spawnSync("git", args, {
    cwd: repositoryRoot,
    encoding: "utf8",
    input: options.input,
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    throw candidateError(code);
  }
  return result.stdout.trim();
}

function runGitStatus(repositoryRoot, args) {
  return spawnSync("git", args, {
    cwd: repositoryRoot,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
}

function samePath(left, right) {
  const normalize = (value) => {
    const resolved = path.resolve(value);
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(left) === normalize(right);
}

function pathsOverlap(left, right) {
  const relativeLeftToRight = path.relative(left, right);
  const relativeRightToLeft = path.relative(right, left);
  const isInside = (relative) => (
    relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))
  );
  return isInside(relativeLeftToRight) || isInside(relativeRightToLeft);
}

async function requireDirectory(input, code) {
  if (typeof input !== "string" || !path.isAbsolute(input)) {
    throw candidateError(code);
  }
  let stats;
  try {
    stats = await lstat(input);
  } catch {
    throw candidateError(code);
  }
  if (!stats.isDirectory() || stats.isSymbolicLink()) {
    throw candidateError(code);
  }
  try {
    return await realpath(input);
  } catch {
    throw candidateError(code);
  }
}

async function requireMissingCandidateRoot(input) {
  if (typeof input !== "string" || !path.isAbsolute(input)) {
    throw candidateError("CANDIDATE_ROOT_INVALID");
  }
  const resolved = path.resolve(input);
  try {
    await lstat(resolved);
    throw candidateError("CANDIDATE_ROOT_EXISTS");
  } catch (error) {
    if (error instanceof CandidateError) throw error;
    if (error?.code !== "ENOENT") {
      throw candidateError("CANDIDATE_ROOT_INVALID");
    }
  }
  const parent = await requireDirectory(
    path.dirname(resolved),
    "CANDIDATE_ROOT_INVALID",
  );
  return path.join(parent, path.basename(resolved));
}

function requireTag(tag) {
  if (typeof tag !== "string" || !SAFE_TAG_PATTERN.test(tag)) {
    throw candidateError("TAG_INVALID");
  }
  return tag;
}

function requireObjectId(value, code) {
  if (typeof value !== "string" || !OBJECT_ID_PATTERN.test(value)) {
    throw candidateError(code);
  }
  return value;
}

function requireTagMessage(message) {
  if (
    typeof message !== "string"
    || message.length < 1
    || message.length > 4096
    || message.includes("\0")
  ) {
    throw candidateError("TAG_MESSAGE_INVALID");
  }
  return message;
}

function refExists(repositoryRoot, ref, invalidRepositoryCode) {
  const result = runGitStatus(
    repositoryRoot,
    ["show-ref", "--verify", "--quiet", ref],
  );
  if (result.error || (result.status !== 0 && result.status !== 1)) {
    throw candidateError(invalidRepositoryCode);
  }
  return result.status === 0;
}

function assertRepositoryRoot(repositoryRoot, code) {
  const topLevel = runGit(repositoryRoot, ["rev-parse", "--show-toplevel"], code);
  if (!samePath(topLevel, repositoryRoot)) {
    throw candidateError(code);
  }
}

function inspectAuthoritative(repositoryRoot, tag, expected = undefined) {
  assertRepositoryRoot(repositoryRoot, "AUTHORITATIVE_REPOSITORY_INVALID");
  const branch = runGit(
    repositoryRoot,
    ["symbolic-ref", "--quiet", "--short", "HEAD"],
    "AUTHORITATIVE_BRANCH_INVALID",
  );
  if (branch !== MAIN_BRANCH) {
    throw candidateError("AUTHORITATIVE_BRANCH_INVALID");
  }
  const commit = runGit(
    repositoryRoot,
    ["rev-parse", "--verify", "HEAD^{commit}"],
    "AUTHORITATIVE_REPOSITORY_INVALID",
  );
  const mainCommit = runGit(
    repositoryRoot,
    ["rev-parse", "--verify", `refs/heads/${MAIN_BRANCH}^{commit}`],
    "AUTHORITATIVE_REPOSITORY_INVALID",
  );
  if (commit !== mainCommit) {
    throw candidateError("AUTHORITATIVE_HEAD_DRIFT");
  }
  const tree = runGit(
    repositoryRoot,
    ["rev-parse", "--verify", "HEAD^{tree}"],
    "AUTHORITATIVE_REPOSITORY_INVALID",
  );
  const status = runGit(
    repositoryRoot,
    ["status", "--porcelain=v1", "--untracked-files=all"],
    "AUTHORITATIVE_REPOSITORY_INVALID",
  );
  if (status !== "") {
    throw candidateError("AUTHORITATIVE_DIRTY");
  }
  if (expected && commit !== expected.commit) {
    throw candidateError("AUTHORITATIVE_HEAD_DRIFT");
  }
  if (expected && tree !== expected.tree) {
    throw candidateError("AUTHORITATIVE_TREE_DRIFT");
  }
  if (refExists(repositoryRoot, `refs/tags/${tag}`, "AUTHORITATIVE_REPOSITORY_INVALID")) {
    throw candidateError("AUTHORITATIVE_TAG_EXISTS");
  }
  return Object.freeze({ commit, tree });
}

function parseTagHeaders(bytes) {
  const headerText = bytes.split(/\r?\n\r?\n/u, 1)[0];
  const lines = headerText.split(/\r?\n/u);
  if (lines.length < 4) return undefined;
  if (!lines[0].startsWith("object ")) return undefined;
  if (!lines[1].startsWith("type ")) return undefined;
  if (!lines[2].startsWith("tag ")) return undefined;
  if (!lines[3].startsWith("tagger ")) return undefined;
  return Object.freeze({
    object: lines[0].slice("object ".length),
    type: lines[1].slice("type ".length),
    tag: lines[2].slice("tag ".length),
    tagger: lines[3].slice("tagger ".length),
  });
}

function inspectCandidate(repositoryRoot, tag, expected) {
  assertRepositoryRoot(repositoryRoot, "CANDIDATE_REPOSITORY_INVALID");
  const remotes = runGit(
    repositoryRoot,
    ["remote"],
    "CANDIDATE_REPOSITORY_INVALID",
  );
  if (remotes !== "") {
    throw candidateError("CANDIDATE_REMOTE_PRESENT");
  }
  const branch = runGit(
    repositoryRoot,
    ["symbolic-ref", "--quiet", "--short", "HEAD"],
    "CANDIDATE_BRANCH_INVALID",
  );
  if (branch !== MAIN_BRANCH) {
    throw candidateError("CANDIDATE_BRANCH_INVALID");
  }
  const status = runGit(
    repositoryRoot,
    ["status", "--porcelain=v1", "--untracked-files=all"],
    "CANDIDATE_REPOSITORY_INVALID",
  );
  if (status !== "") {
    throw candidateError("CANDIDATE_DIRTY");
  }
  const commit = runGit(
    repositoryRoot,
    ["rev-parse", "--verify", "HEAD^{commit}"],
    "CANDIDATE_REPOSITORY_INVALID",
  );
  if (commit !== expected.commit) {
    throw candidateError("CANDIDATE_HEAD_DRIFT");
  }
  const tree = runGit(
    repositoryRoot,
    ["rev-parse", "--verify", "HEAD^{tree}"],
    "CANDIDATE_REPOSITORY_INVALID",
  );
  if (tree !== expected.tree) {
    throw candidateError("CANDIDATE_TREE_DRIFT");
  }
  if (!refExists(repositoryRoot, `refs/tags/${tag}`, "CANDIDATE_REPOSITORY_INVALID")) {
    throw candidateError("CANDIDATE_TAG_INVALID");
  }
  const tagObject = runGit(
    repositoryRoot,
    ["rev-parse", "--verify", `refs/tags/${tag}^{tag}`],
    "CANDIDATE_TAG_INVALID",
  );
  if (tagObject !== expected.tagObject) {
    throw candidateError("CANDIDATE_TAG_OBJECT_DRIFT");
  }
  const objectType = runGit(
    repositoryRoot,
    ["cat-file", "-t", tagObject],
    "CANDIDATE_TAG_INVALID",
  );
  if (objectType !== "tag") {
    throw candidateError("CANDIDATE_TAG_INVALID");
  }
  const headers = parseTagHeaders(runGit(
    repositoryRoot,
    ["cat-file", "-p", tagObject],
    "CANDIDATE_TAG_INVALID",
  ));
  if (
    !headers
    || headers.object !== expected.commit
    || headers.type !== "commit"
    || headers.tag !== tag
    || headers.tagger.length < 1
  ) {
    throw candidateError("CANDIDATE_TAG_HEADER_MISMATCH");
  }
  const peeledCommit = runGit(
    repositoryRoot,
    ["rev-parse", "--verify", `refs/tags/${tag}^{commit}`],
    "CANDIDATE_TAG_INVALID",
  );
  if (peeledCommit !== expected.commit) {
    throw candidateError("CANDIDATE_TAG_HEADER_MISMATCH");
  }
  return Object.freeze({ commit, tree, tagObject });
}

export async function prepareCandidate({
  authoritativeRoot,
  candidateRoot,
  tag,
  message,
}) {
  const authoritative = await requireDirectory(
    authoritativeRoot,
    "AUTHORITATIVE_REPOSITORY_INVALID",
  );
  const candidate = await requireMissingCandidateRoot(candidateRoot);
  const safeTag = requireTag(tag);
  const safeMessage = requireTagMessage(message);
  if (pathsOverlap(authoritative, candidate)) {
    throw candidateError("REPOSITORY_PATHS_OVERLAP");
  }
  const source = inspectAuthoritative(authoritative, safeTag);

  runGit(path.dirname(candidate), [
    "clone",
    "--local",
    "--no-hardlinks",
    "--no-checkout",
    "--",
    authoritative,
    candidate,
  ], "CANDIDATE_CLONE_FAILED");
  runGit(candidate, ["remote", "remove", "origin"], "CANDIDATE_PREPARE_FAILED");
  runGit(
    candidate,
    ["checkout", "--quiet", MAIN_BRANCH],
    "CANDIDATE_PREPARE_FAILED",
  );
  runGit(candidate, [
    "-c", "user.name=Intranet Release Candidate",
    "-c", "user.email=release-candidate@intranet.invalid",
    "tag", "--annotate", safeTag, "--message", safeMessage, "--", source.commit,
  ], "CANDIDATE_PREPARE_FAILED");
  const tagObject = runGit(
    candidate,
    ["rev-parse", "--verify", `refs/tags/${safeTag}^{tag}`],
    "CANDIDATE_PREPARE_FAILED",
  );
  requireObjectId(tagObject, "CANDIDATE_TAG_INVALID");
  inspectCandidate(candidate, safeTag, {
    commit: source.commit,
    tree: source.tree,
    tagObject,
  });
  inspectAuthoritative(authoritative, safeTag, source);

  return Object.freeze({
    ok: true,
    command: "prepare",
    commit: source.commit,
    tree: source.tree,
    tag: safeTag,
    tagObject,
    candidateRoot: candidate,
  });
}

export async function promoteCandidate({
  authoritativeRoot,
  candidateRoot,
  tag,
  expectedCommit,
  expectedTree,
  expectedTagObject,
}) {
  const authoritative = await requireDirectory(
    authoritativeRoot,
    "AUTHORITATIVE_REPOSITORY_INVALID",
  );
  const candidate = await requireDirectory(
    candidateRoot,
    "CANDIDATE_REPOSITORY_INVALID",
  );
  const safeTag = requireTag(tag);
  const expected = Object.freeze({
    commit: requireObjectId(expectedCommit, "EXPECTED_COMMIT_INVALID"),
    tree: requireObjectId(expectedTree, "EXPECTED_TREE_INVALID"),
    tagObject: requireObjectId(expectedTagObject, "EXPECTED_TAG_OBJECT_INVALID"),
  });
  if (pathsOverlap(authoritative, candidate)) {
    throw candidateError("REPOSITORY_PATHS_OVERLAP");
  }

  inspectAuthoritative(authoritative, safeTag, expected);
  inspectCandidate(candidate, safeTag, expected);

  runGit(authoritative, [
    "-c", "protocol.file.allow=always",
    "fetch",
    "--no-tags",
    "--no-write-fetch-head",
    "--quiet",
    candidate,
    `refs/tags/${safeTag}`,
  ], "PROMOTION_FETCH_FAILED");

  inspectAuthoritative(authoritative, safeTag, expected);
  inspectCandidate(candidate, safeTag, expected);
  const importedType = runGit(
    authoritative,
    ["cat-file", "-t", expected.tagObject],
    "PROMOTION_OBJECT_MISSING",
  );
  if (importedType !== "tag") {
    throw candidateError("PROMOTION_OBJECT_MISSING");
  }
  const transaction = [
    `verify refs/heads/${MAIN_BRANCH} ${expected.commit}`,
    `create refs/tags/${safeTag} ${expected.tagObject}`,
    "",
  ].join("\n");
  runGit(
    authoritative,
    ["update-ref", "--stdin"],
    "PROMOTION_CAS_FAILED",
    { input: transaction },
  );

  return Object.freeze({
    ok: true,
    command: "promote",
    commit: expected.commit,
    tree: expected.tree,
    tag: safeTag,
    tagObject: expected.tagObject,
    candidateRoot: candidate,
    authoritativeRoot: authoritative,
  });
}

function parseArguments(argv) {
  const [command, ...tokens] = argv;
  if (command !== "prepare" && command !== "promote") {
    throw candidateError("COMMAND_INVALID");
  }
  if (tokens.length % 2 !== 0) {
    throw candidateError("ARGUMENT_INVALID");
  }
  const values = new Map();
  for (let index = 0; index < tokens.length; index += 2) {
    const option = tokens[index];
    const value = tokens[index + 1];
    if (!option.startsWith("--") || value === undefined || values.has(option)) {
      throw candidateError("ARGUMENT_INVALID");
    }
    values.set(option, value);
  }
  const allowed = command === "prepare"
    ? new Set(["--authoritative-root", "--candidate-root", "--tag", "--message"])
    : new Set([
      "--authoritative-root",
      "--candidate-root",
      "--tag",
      "--expected-commit",
      "--expected-tree",
      "--expected-tag-object",
    ]);
  if ([...values.keys()].some((key) => !allowed.has(key))) {
    throw candidateError("ARGUMENT_INVALID");
  }
  if ([...allowed].some((key) => !values.has(key))) {
    throw candidateError("ARGUMENT_INVALID");
  }
  if (command === "prepare") {
    return Object.freeze({
      command,
      options: Object.freeze({
        authoritativeRoot: values.get("--authoritative-root"),
        candidateRoot: values.get("--candidate-root"),
        tag: values.get("--tag"),
        message: values.get("--message"),
      }),
    });
  }
  return Object.freeze({
    command,
    options: Object.freeze({
      authoritativeRoot: values.get("--authoritative-root"),
      candidateRoot: values.get("--candidate-root"),
      tag: values.get("--tag"),
      expectedCommit: values.get("--expected-commit"),
      expectedTree: values.get("--expected-tree"),
      expectedTagObject: values.get("--expected-tag-object"),
    }),
  });
}

async function main(argv) {
  let command = argv[0] === "prepare" || argv[0] === "promote" ? argv[0] : "unknown";
  try {
    const parsed = parseArguments(argv);
    command = parsed.command;
    const output = command === "prepare"
      ? await prepareCandidate(parsed.options)
      : await promoteCandidate(parsed.options);
    process.stdout.write(`${JSON.stringify(output)}\n`);
  } catch (error) {
    const code = error instanceof CandidateError ? error.code : "INTERNAL_ERROR";
    process.stdout.write(`${JSON.stringify({ ok: false, command, code })}\n`);
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
