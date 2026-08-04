import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const cliPath = fileURLToPath(
  new URL("../scripts/intranet-release-candidate-cli.mjs", import.meta.url),
);
const TAG = "intranet-script-core-0.1.0-rc.12";
const FROZEN_TAG = "intranet-script-core-0.1.0-rc.11";

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw new Error(`${command} failed\n${result.stdout}\n${result.stderr}`);
  }
  return result.stdout.trim();
}

function git(cwd, ...args) {
  return run("git", args, cwd);
}

function runCli(args, cwd, options = {}) {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: "utf8",
    env: options.env,
    windowsHide: true,
  });
  let output;
  try {
    output = JSON.parse(result.stdout.trim());
  } catch (error) {
    throw new Error(
      `candidate CLI did not emit JSON (status=${result.status})\nstdout=${result.stdout}\nstderr=${result.stderr}`,
      { cause: error },
    );
  }
  return { ...result, output };
}

function refExists(repositoryRoot, ref) {
  const result = spawnSync("git", ["show-ref", "--verify", "--quiet", ref], {
    cwd: repositoryRoot,
    encoding: "utf8",
    windowsHide: true,
  });
  assert.ok(result.status === 0 || result.status === 1, result.stderr);
  return result.status === 0;
}

async function createFixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "intra-release-candidate-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const authoritativeRoot = path.join(root, "authoritative");
  const candidateRoot = path.join(root, "candidate");

  run("git", ["init", "-b", "main", authoritativeRoot], root);
  git(authoritativeRoot, "config", "user.email", "candidate-test@example.invalid");
  git(authoritativeRoot, "config", "user.name", "Candidate Test");
  await writeFile(path.join(authoritativeRoot, "product.txt"), "release source\n", "utf8");
  git(authoritativeRoot, "add", "product.txt");
  git(authoritativeRoot, "commit", "-m", "frozen release source");
  git(authoritativeRoot, "tag", "--annotate", FROZEN_TAG, "--message", `frozen ${FROZEN_TAG}`);
  await writeFile(path.join(authoritativeRoot, "product.txt"), "candidate release source\n", "utf8");
  git(authoritativeRoot, "add", "product.txt");
  git(authoritativeRoot, "commit", "-m", "candidate release source");

  return {
    root,
    authoritativeRoot,
    candidateRoot,
    commit: git(authoritativeRoot, "rev-parse", "HEAD"),
    tree: git(authoritativeRoot, "rev-parse", "HEAD^{tree}"),
  };
}

function prepare(fixture) {
  return runCli([
    "prepare",
    "--authoritative-root", fixture.authoritativeRoot,
    "--candidate-root", fixture.candidateRoot,
    "--tag", TAG,
    "--message", `release ${TAG}`,
  ], fixture.root);
}

function promote(fixture, receipt, overrides = {}) {
  const values = {
    authoritativeRoot: fixture.authoritativeRoot,
    candidateRoot: fixture.candidateRoot,
    tag: TAG,
    expectedCommit: receipt.commit,
    expectedTree: receipt.tree,
    expectedTagObject: receipt.tagObject,
    ...overrides,
  };
  return runCli([
    "promote",
    "--authoritative-root", values.authoritativeRoot,
    "--candidate-root", values.candidateRoot,
    "--tag", values.tag,
    "--expected-commit", values.expectedCommit,
    "--expected-tree", values.expectedTree,
    "--expected-tag-object", values.expectedTagObject,
  ], fixture.root);
}

async function installMainDriftReferenceTransactionHook(fixture, driftCommit) {
  const hooksPath = path.resolve(
    fixture.authoritativeRoot,
    git(fixture.authoritativeRoot, "rev-parse", "--git-path", "hooks"),
  );
  const hookPath = path.join(hooksPath, "reference-transaction");
  await writeFile(hookPath, `#!/bin/sh
updates=$(cat)
if [ "$1" = "prepared" ] && [ -z "$RC12_REFERENCE_TRANSACTION_NESTED" ]; then
  case "$updates" in
    *" refs/tags/${TAG}"*)
      RC12_REFERENCE_TRANSACTION_NESTED=1 git update-ref refs/heads/main "$RC12_DRIFT_COMMIT"
      exit $?
      ;;
  esac
fi
exit 0
`, "utf8");
  await chmod(hookPath, 0o755);
  return Object.freeze({
    ...process.env,
    RC12_DRIFT_COMMIT: driftCommit,
  });
}

test("prepare creates a clean remote-free candidate with an annotated tag while authoritative stays untagged", async (t) => {
  const fixture = await createFixture(t);

  const result = prepare(fixture);

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.output, {
    ok: true,
    command: "prepare",
    commit: fixture.commit,
    tree: fixture.tree,
    tag: TAG,
    tagObject: git(fixture.candidateRoot, "rev-parse", `refs/tags/${TAG}`),
    candidateRoot: path.resolve(fixture.candidateRoot),
  });
  assert.equal(refExists(fixture.authoritativeRoot, `refs/tags/${TAG}`), false);
  assert.equal(git(fixture.candidateRoot, "cat-file", "-t", result.output.tagObject), "tag");
  assert.equal(git(fixture.candidateRoot, "rev-parse", `refs/tags/${TAG}^{}`), fixture.commit);
  assert.equal(git(fixture.candidateRoot, "branch", "--show-current"), "main");
  assert.equal(
    git(fixture.candidateRoot, "rev-parse", `refs/tags/${FROZEN_TAG}`),
    git(fixture.authoritativeRoot, "rev-parse", `refs/tags/${FROZEN_TAG}`),
  );
  assert.equal(git(fixture.candidateRoot, "remote"), "");
  assert.equal(git(fixture.candidateRoot, "status", "--porcelain=v1", "--untracked-files=all"), "");
});

test("promote imports and CAS-creates the exact same annotated tag object", async (t) => {
  const fixture = await createFixture(t);
  const prepared = prepare(fixture);
  assert.equal(prepared.status, 0, prepared.stderr);

  const result = promote(fixture, prepared.output);

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.output, {
    ok: true,
    command: "promote",
    commit: fixture.commit,
    tree: fixture.tree,
    tag: TAG,
    tagObject: prepared.output.tagObject,
    candidateRoot: path.resolve(fixture.candidateRoot),
    authoritativeRoot: path.resolve(fixture.authoritativeRoot),
  });
  assert.equal(git(fixture.authoritativeRoot, "rev-parse", `refs/tags/${TAG}`), prepared.output.tagObject);
  assert.equal(git(fixture.authoritativeRoot, "cat-file", "-t", `refs/tags/${TAG}`), "tag");
  assert.equal(git(fixture.authoritativeRoot, "rev-parse", `refs/tags/${TAG}^{}`), fixture.commit);
});

test("a repeated promotion fails closed without replacing the existing tag", async (t) => {
  const fixture = await createFixture(t);
  const prepared = prepare(fixture);
  assert.equal(prepared.status, 0, prepared.stderr);
  assert.equal(promote(fixture, prepared.output).status, 0);
  const originalTagObject = git(fixture.authoritativeRoot, "rev-parse", `refs/tags/${TAG}`);

  const repeated = promote(fixture, prepared.output);

  assert.equal(repeated.status, 1);
  assert.deepEqual(repeated.output, {
    ok: false,
    command: "promote",
    code: "AUTHORITATIVE_TAG_EXISTS",
  });
  assert.equal(git(fixture.authoritativeRoot, "rev-parse", `refs/tags/${TAG}`), originalTagObject);
});

test("prepare rejects a dirty authoritative repository before creating a candidate", async (t) => {
  const fixture = await createFixture(t);
  await writeFile(path.join(fixture.authoritativeRoot, "untracked.txt"), "dirty\n", "utf8");

  const result = prepare(fixture);

  assert.equal(result.status, 1);
  assert.deepEqual(result.output, {
    ok: false,
    command: "prepare",
    code: "AUTHORITATIVE_DIRTY",
  });
  await assert.rejects(readFile(fixture.candidateRoot), /ENOENT/u);
  assert.equal(refExists(fixture.authoritativeRoot, `refs/tags/${TAG}`), false);
});

test("promote rejects authoritative HEAD drift and creates no tag ref", async (t) => {
  const fixture = await createFixture(t);
  const prepared = prepare(fixture);
  assert.equal(prepared.status, 0, prepared.stderr);
  await writeFile(path.join(fixture.authoritativeRoot, "next.txt"), "next\n", "utf8");
  git(fixture.authoritativeRoot, "add", "next.txt");
  git(fixture.authoritativeRoot, "commit", "-m", "unexpected next commit");

  const result = promote(fixture, prepared.output);

  assert.equal(result.status, 1);
  assert.deepEqual(result.output, {
    ok: false,
    command: "promote",
    code: "AUTHORITATIVE_HEAD_DRIFT",
  });
  assert.equal(refExists(fixture.authoritativeRoot, `refs/tags/${TAG}`), false);
});

test("promote atomically rejects main drift after the final inspection without consuming the tag", async (t) => {
  const fixture = await createFixture(t);
  const prepared = prepare(fixture);
  assert.equal(prepared.status, 0, prepared.stderr);
  const driftCommit = git(
    fixture.authoritativeRoot,
    "-c", "user.name=Candidate Test",
    "-c", "user.email=candidate-test@example.invalid",
    "commit-tree", fixture.tree,
    "-p", fixture.commit,
    "-m", "main drift inside promotion window",
  );
  const env = await installMainDriftReferenceTransactionHook(fixture, driftCommit);

  const result = runCli([
    "promote",
    "--authoritative-root", fixture.authoritativeRoot,
    "--candidate-root", fixture.candidateRoot,
    "--tag", TAG,
    "--expected-commit", prepared.output.commit,
    "--expected-tree", prepared.output.tree,
    "--expected-tag-object", prepared.output.tagObject,
  ], fixture.root, { env });

  assert.equal(result.status, 1);
  assert.deepEqual(result.output, {
    ok: false,
    command: "promote",
    code: "PROMOTION_CAS_FAILED",
  });
  assert.equal(git(fixture.authoritativeRoot, "rev-parse", "refs/heads/main"), fixture.commit);
  assert.equal(refExists(fixture.authoritativeRoot, `refs/tags/${TAG}`), false);
});

test("promote rejects a dirty candidate and creates no tag ref", async (t) => {
  const fixture = await createFixture(t);
  const prepared = prepare(fixture);
  assert.equal(prepared.status, 0, prepared.stderr);
  await writeFile(path.join(fixture.candidateRoot, "untracked.txt"), "dirty\n", "utf8");

  const result = promote(fixture, prepared.output);

  assert.equal(result.status, 1);
  assert.deepEqual(result.output, {
    ok: false,
    command: "promote",
    code: "CANDIDATE_DIRTY",
  });
  assert.equal(refExists(fixture.authoritativeRoot, `refs/tags/${TAG}`), false);
});

test("promote rejects candidate tag drift and creates no tag ref", async (t) => {
  const fixture = await createFixture(t);
  const prepared = prepare(fixture);
  assert.equal(prepared.status, 0, prepared.stderr);
  git(fixture.candidateRoot, "tag", "-d", TAG);
  git(fixture.candidateRoot, "tag", "-a", TAG, "-m", "replacement tag", fixture.commit);
  assert.notEqual(git(fixture.candidateRoot, "rev-parse", `refs/tags/${TAG}`), prepared.output.tagObject);

  const result = promote(fixture, prepared.output);

  assert.equal(result.status, 1);
  assert.deepEqual(result.output, {
    ok: false,
    command: "promote",
    code: "CANDIDATE_TAG_OBJECT_DRIFT",
  });
  assert.equal(refExists(fixture.authoritativeRoot, `refs/tags/${TAG}`), false);
});

test("promote rejects any candidate remote and creates no tag ref", async (t) => {
  const fixture = await createFixture(t);
  const prepared = prepare(fixture);
  assert.equal(prepared.status, 0, prepared.stderr);
  git(fixture.candidateRoot, "remote", "add", "unexpected", fixture.authoritativeRoot);

  const result = promote(fixture, prepared.output);

  assert.equal(result.status, 1);
  assert.deepEqual(result.output, {
    ok: false,
    command: "promote",
    code: "CANDIDATE_REMOTE_PRESENT",
  });
  assert.equal(refExists(fixture.authoritativeRoot, `refs/tags/${TAG}`), false);
});
