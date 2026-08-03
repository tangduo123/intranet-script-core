import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(repositoryRoot, "scripts", "intranet-github-publication-verify.mjs");
const repository = "tangduo123/intranet-script-core";
const expectedTag = "intranet-script-core-0.1.0-rc.8";
const frozenRc4 = Object.freeze({
  commit: "eb7c9965947a789f1893c9cef39d34ace3256792",
  tag: "intranet-script-core-0.1.0-rc.4",
  tagObject: "d26e41a66313ccaba65b011a650597fb1fcb9e38",
  tree: "e63a7c39e68c4fa42c1f7358873b0097c5eb299d",
});
const frozenRc5 = Object.freeze({
  commit: "ee16f4d379e439f75633f1f5f7b8c0205e60d025",
  tag: "intranet-script-core-0.1.0-rc.5",
  tree: "50d8f43e3a60cfe7d8fd7a4f24fa341c3ee12940",
});
const frozenRc6 = Object.freeze({
  commit: "00eb67d62263348ac825caa285067fac7922ace5",
  tag: "intranet-script-core-0.1.0-rc.6",
  tree: "3b1285464205f56bfc1f98176c150aea131591a2",
});
const frozenRc7 = Object.freeze({
  commit: "6492d7386e31e956b2ba031d80e911464d847e52",
  tag: "intranet-script-core-0.1.0-rc.7",
  tagObject: "622f6a663d1e5d1ce08077810ce94cb2edc5f80b",
  tree: "244bf39d1effe13e34a5a3ef8aa3cc9dca36bcf7",
});
const frozenRc7Publication = Object.freeze({
  id: 363963877,
  bodySha256: "3ed87a22356e5117e99ab6fc4a2ed209f2f77231d65dbe1d63bd0ead04ca525f",
  createdAt: "2026-08-02T19:04:02Z",
  name: "intranet-script-core 0.1.0-rc.7",
  publishedAt: "2026-08-03T04:30:57Z",
  releaseDigest: "b4c226481705f1fd7a4342ca4fa856b3db1ee212846f0d6513b72bb3b5761507",
  targetCommitish: "main",
  assets: Object.freeze([
    Object.freeze({
      id: 499527199,
      name: "intranet-script-core-0.1.0-rc.7.build-receipt.json",
      size: 1148,
      sha256: "f01f09ac8090695a157fa5ec9cd19fd17cd48caaa2eda0d7dc6ea7e5af36d8b5",
      createdAt: "2026-08-03T02:52:13Z",
      updatedAt: "2026-08-03T02:52:13Z",
    }),
    Object.freeze({
      id: 499527198,
      name: "intranet-script-core-0.1.0-rc.7.zip",
      size: 397096630,
      sha256: "148aa4a3830e68ff14d0b0ed613a60e8bdf85f41c701b02aa0223b5e9c23fac0",
      createdAt: "2026-08-03T02:52:13Z",
      updatedAt: "2026-08-03T04:30:56Z",
    }),
    Object.freeze({
      id: 499527204,
      name: "intranet-script-core-0.1.0-rc.7.zip.sha256",
      size: 102,
      sha256: "3ba3d2a0b95835811189a259097d323b0074719a5371762e927f0237b16c57a3",
      createdAt: "2026-08-03T02:52:13Z",
      updatedAt: "2026-08-03T02:52:14Z",
    }),
  ]),
});
const expectedDescription = "MVP1 standalone automation-script generation core for the external OpenCode 1.18.9 host.";
const expectedAssetNames = [
  "intranet-script-core-0.1.0-rc.8.build-receipt.json",
  "intranet-script-core-0.1.0-rc.8.zip",
  "intranet-script-core-0.1.0-rc.8.zip.sha256",
];

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

const frozenRc7ReceiptBody = Buffer.from(`${JSON.stringify({
  archiveName: "intranet-script-core-0.1.0-rc.7.zip",
  archiveSha256: "148aa4a3830e68ff14d0b0ed613a60e8bdf85f41c701b02aa0223b5e9c23fac0",
  inputDigest: "355fdadb0f3f5c0d1ae1db2a1cbd0cfd626d644f964e956e7509b5f59cb366bc",
  manifestSha256: "711a62588e5d623ecd9500baffd1bf04803759563ec16e3ad2632c606978c17a",
  payloadFileCount: 524,
  product: { id: "intranet-script-core", version: "0.1.0-rc.7" },
  purityDigest: "f25d99ec301eff9f052ddb91bcef9eac5ee9b0e32ae74c8b5edcbffb9cfe0f57",
  releaseDigest: frozenRc7Publication.releaseDigest,
  schemaVersion: "intranet-release-build-receipt.v1",
  sourceIdentity: {
    closureAllowlistPath: "source-allowlist.json",
    closureAllowlistSha256: "ed0b49a291e222de2c6fecd3e9b6b610aa2330de022b391697dfcbfe0c1030d1",
    closureDigest: "91816f5be67f5310899616eaca85d8b836e7eec0c101ce447aeddbd70c7417b9",
    commit: frozenRc7.commit,
    releasePolicySha256: "30324a39676c039da8b3cbdc7a828c7e2fc2a01f22a42277a89ed25668659f61",
    tag: { name: frozenRc7.tag, objectId: frozenRc7.tagObject, targetCommit: frozenRc7.commit },
  },
})}\n`, "utf8");
const frozenRc7SidecarBody = Buffer.from(
  "148aa4a3830e68ff14d0b0ed613a60e8bdf85f41c701b02aa0223b5e9c23fac0  intranet-script-core-0.1.0-rc.7.zip\n",
  "utf8",
);

function runGit(root, args) {
  const execution = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(execution.error, undefined);
  assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
  return execution.stdout.trim();
}

function runGitRaw(root, args) {
  const execution = spawnSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(execution.error, undefined);
  assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
  return execution.stdout;
}

function localTree(root) {
  return runGit(root, ["ls-tree", "-r", "HEAD"])
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line) => {
      const [metadata, treePath] = line.split("\t");
      const [mode, type, sha] = metadata.split(" ");
      return { path: treePath, mode, type, sha, size: 1 };
    });
}

function runVerifier(fixture, extraArguments = []) {
  const args = [
    cli,
    "--repository", repository,
    "--expected-commit", fixture.commit,
    "--expected-tag", expectedTag,
    "--release-notes", fixture.notesPath,
    "--assets-directory", fixture.assetsRoot,
    "--local-root", fixture.localRoot,
    "--api-base", fixture.apiBase,
    ...extraArguments,
  ];
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd: repositoryRoot,
      env: { ...process.env, NO_COLOR: "1" },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => resolve({ error, status: null, stdout, stderr }));
    child.on("close", (status) => resolve({ error: undefined, status, stdout, stderr }));
  });
}

async function createPublicationFixture(mutate = () => {}) {
  const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-github-publication-"));
  const localRoot = path.join(fixtureRoot, "repository");
  const assetsRoot = path.join(fixtureRoot, "assets");
  const notesPath = path.join(fixtureRoot, "RELEASE-NOTES.md");
  await Promise.all([
    fs.mkdir(path.join(localRoot, "scripts"), { recursive: true }),
    fs.mkdir(assetsRoot, { recursive: true }),
  ]);
  runGit(localRoot, ["init", "--initial-branch=main"]);
  await Promise.all([
    fs.writeFile(path.join(localRoot, "README.md"), "# Intranet Script Core\n", "utf8"),
    fs.writeFile(path.join(localRoot, "scripts", "product.mjs"), "export const mvp = 1;\n", "utf8"),
  ]);
  runGit(localRoot, ["add", "."]);
  runGit(localRoot, [
    "-c", "user.name=Publication Fixture",
    "-c", "user.email=publication@example.invalid",
    "commit", "-m", "standalone product root",
  ]);
  const commit = runGit(localRoot, ["rev-parse", "HEAD"]);
  const commitTreeSha = runGit(localRoot, ["rev-parse", "HEAD^{tree}"]);
  const tree = localTree(localRoot);
  const notes = "# intranet-script-core 0.1.0-rc.8\r\n\r\nOpenCode capability-contract automation script generation MVP1.\r\n";
  await fs.writeFile(notesPath, notes, "utf8");

  const frozenRc7Notes = runGitRaw(repositoryRoot, ["show", `${frozenRc7.commit}:RELEASE-NOTES.md`])
    .replace(/\r\n?/gu, "\n");
  assert.equal(sha256(Buffer.from(frozenRc7Notes, "utf8")), frozenRc7Publication.bodySha256);
  assert.equal(frozenRc7ReceiptBody.length, frozenRc7Publication.assets[0].size);
  assert.equal(sha256(frozenRc7ReceiptBody), frozenRc7Publication.assets[0].sha256);
  assert.equal(frozenRc7SidecarBody.length, frozenRc7Publication.assets[2].size);
  assert.equal(sha256(frozenRc7SidecarBody), frozenRc7Publication.assets[2].sha256);

  const assetBodies = new Map();
  const zipName = "intranet-script-core-0.1.0-rc.8.zip";
  const zipBody = Buffer.from("deterministic rc.8 ZIP fixture\n", "utf8");
  assetBodies.set(zipName, zipBody);
  assetBodies.set(`${zipName}.sha256`, Buffer.from(`${sha256(zipBody)}  ${zipName}\n`, "utf8"));
  assetBodies.set(
    "intranet-script-core-0.1.0-rc.8.build-receipt.json",
    Buffer.from(`${JSON.stringify({ schemaVersion: 1, version: "0.1.0-rc.8" }, null, 2)}\n`, "utf8"),
  );
  await Promise.all([...assetBodies].map(([name, body]) => fs.writeFile(path.join(assetsRoot, name), body)));

  const tagObjectSha = "a".repeat(40);
  const state = {
    repository: {
      full_name: repository,
      private: false,
      visibility: "public",
      default_branch: "main",
      description: expectedDescription,
    },
    mainRef: { ref: "refs/heads/main", object: { type: "commit", sha: commit } },
    commitObject: {
      sha: commit,
      tree: { sha: commitTreeSha },
      parents: [{ sha: frozenRc7.commit }],
    },
    frozenRc7CommitObject: {
      sha: frozenRc7.commit,
      tree: { sha: frozenRc7.tree },
      parents: [{ sha: frozenRc6.commit }],
    },
    frozenRc6CommitObject: {
      sha: frozenRc6.commit,
      tree: { sha: frozenRc6.tree },
      parents: [{ sha: frozenRc5.commit }],
    },
    frozenRc5CommitObject: {
      sha: frozenRc5.commit,
      tree: { sha: frozenRc5.tree },
      parents: [{ sha: frozenRc4.commit }],
    },
    frozenRc4CommitObject: {
      sha: frozenRc4.commit,
      tree: { sha: frozenRc4.tree },
      parents: [],
    },
    tree: { sha: commitTreeSha, truncated: false, tree },
    tagRefs: [
      { ref: `refs/tags/${frozenRc4.tag}`, object: { type: "tag", sha: frozenRc4.tagObject } },
      { ref: `refs/tags/${frozenRc7.tag}`, object: { type: "tag", sha: frozenRc7.tagObject } },
      { ref: `refs/tags/${expectedTag}`, object: { type: "tag", sha: tagObjectSha } },
    ],
    frozenRc4TagObject: {
      sha: frozenRc4.tagObject,
      tag: frozenRc4.tag,
      object: { type: "commit", sha: frozenRc4.commit },
    },
    frozenRc7TagObject: {
      sha: frozenRc7.tagObject,
      tag: frozenRc7.tag,
      object: { type: "commit", sha: frozenRc7.commit },
    },
    tagObject: {
      sha: tagObjectSha,
      tag: expectedTag,
      object: { type: "commit", sha: commit },
    },
    release: {
      id: 404,
      name: "intranet-script-core 0.1.0-rc.8",
      tag_name: expectedTag,
      target_commitish: "main",
      draft: false,
      prerelease: true,
      body: notes.replaceAll("\r\n", "\n"),
      assets: [],
    },
    frozenRc7Release: {
      id: frozenRc7Publication.id,
      name: frozenRc7Publication.name,
      tag_name: frozenRc7.tag,
      target_commitish: frozenRc7Publication.targetCommitish,
      draft: false,
      prerelease: true,
      body: frozenRc7Notes,
      created_at: frozenRc7Publication.createdAt,
      published_at: frozenRc7Publication.publishedAt,
      assets: frozenRc7Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        size: asset.size,
        digest: `sha256:${asset.sha256}`,
        created_at: asset.createdAt,
        updated_at: asset.updatedAt,
      })),
    },
    failedRc5Release: null,
    failedRc6Release: null,
    assetBodies,
    frozenRc7AssetBodies: new Map([
      [frozenRc7Publication.assets[0].name, frozenRc7ReceiptBody],
      [frozenRc7Publication.assets[2].name, frozenRc7SidecarBody],
    ]),
  };
  mutate(state);

  const requests = [];
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    requests.push(`${request.method} ${url.pathname}${url.search}`);
    const prefix = `/repos/${repository}`;
    const jsonRoutes = new Map([
      [prefix, state.repository],
      [`${prefix}/git/ref/heads/main`, state.mainRef],
      [`${prefix}/git/commits/${commit}`, state.commitObject],
      [`${prefix}/git/commits/${frozenRc7.commit}`, state.frozenRc7CommitObject],
      [`${prefix}/git/commits/${frozenRc6.commit}`, state.frozenRc6CommitObject],
      [`${prefix}/git/commits/${frozenRc5.commit}`, state.frozenRc5CommitObject],
      [`${prefix}/git/commits/${frozenRc4.commit}`, state.frozenRc4CommitObject],
      [`${prefix}/git/trees/${commit}`, state.tree],
      [`${prefix}/git/trees/${commitTreeSha}`, state.tree],
      [`${prefix}/git/matching-refs/tags/`, state.tagRefs],
      [`${prefix}/git/tags/${tagObjectSha}`, state.tagObject],
      [`${prefix}/git/tags/${frozenRc7.tagObject}`, state.frozenRc7TagObject],
      [`${prefix}/git/tags/${frozenRc4.tagObject}`, state.frozenRc4TagObject],
      [`${prefix}/releases/tags/${expectedTag}`, state.release],
      [`${prefix}/releases/tags/${frozenRc7.tag}`, state.frozenRc7Release],
    ]);
    if (state.failedRc5Release !== null) {
      jsonRoutes.set(`${prefix}/releases/tags/${frozenRc5.tag}`, state.failedRc5Release);
    }
    if (state.failedRc6Release !== null) {
      jsonRoutes.set(`${prefix}/releases/tags/${frozenRc6.tag}`, state.failedRc6Release);
    }
    if (jsonRoutes.has(url.pathname)) {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(`${JSON.stringify(jsonRoutes.get(url.pathname))}\n`);
      return;
    }
    const downloadPrefix = "/downloads/";
    if (url.pathname.startsWith(downloadPrefix)) {
      const name = decodeURIComponent(url.pathname.slice(downloadPrefix.length));
      const body = state.assetBodies.has(name)
        ? state.assetBodies.get(name)
        : state.frozenRc7AssetBodies.get(name);
      if (body !== undefined) {
        response.writeHead(200, { "content-type": "application/octet-stream", "content-length": body.length });
        response.end(body);
        return;
      }
    }
    response.writeHead(404, { "content-type": "application/json" });
    response.end('{"message":"not found"}\n');
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.equal(typeof address, "object");
  const apiBase = `http://127.0.0.1:${address.port}`;
  state.release.assets = [...state.assetBodies].map(([name, body], index) => ({
    id: 500 + index,
    name,
    size: body.length,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(name)}`,
  }));
  state.frozenRc7Release.assets = state.frozenRc7Release.assets.map((asset) => ({
    ...asset,
    browser_download_url: `${apiBase}/downloads/${encodeURIComponent(asset.name)}`,
  }));

  return {
    apiBase,
    assetsRoot,
    commit,
    expectedAssetNames,
    fixtureRoot,
    localRoot,
    notesPath,
    requests,
    state,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(fixtureRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

test("the publication verifier accepts public rc.8 as the sole child of frozen rc.7", async () => {
  const fixture = await createPublicationFixture();
  try {
    const first = await runVerifier(fixture);
    const second = await runVerifier(fixture);
    for (const execution of [first, second]) {
      assert.equal(execution.error, undefined);
      assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
      assert.equal(execution.stderr, "", execution.stderr);
    }
    assert.equal(second.stdout, first.stdout);

    const report = JSON.parse(first.stdout);
    assert.equal(report.schemaVersion, 1);
    assert.equal(report.verifier, "intranet-github-publication");
    assert.equal(report.ok, true);
    assert.equal(report.repository.name, repository);
    assert.equal(report.repository.public, true);
    assert.equal(report.repository.defaultBranch, "main");
    assert.equal(report.repository.description.actual, expectedDescription);
    assert.equal(report.main.expectedCommit, fixture.commit);
    assert.equal(report.main.remoteCommit, fixture.commit);
    assert.equal(report.main.localCommit, fixture.commit);
    assert.equal(report.main.expectedParent, frozenRc7.commit);
    assert.deepEqual(report.main.remoteParents, [frozenRc7.commit]);
    assert.equal(report.tree.truncated, false);
    assert.equal(report.tree.remoteBlobCount, 2);
    assert.equal(report.tree.localBlobCount, 2);
    assert.equal(report.tag.annotated, true);
    assert.equal(report.tag.commit, fixture.commit);
    assert.deepEqual(report.frozenRc4, {
      commit: frozenRc4.commit,
      remoteCommit: frozenRc4.commit,
      tree: frozenRc4.tree,
      remoteTree: frozenRc4.tree,
      parents: [],
      tag: frozenRc4.tag,
      tagObject: frozenRc4.tagObject,
      annotated: true,
      tagCommit: frozenRc4.commit,
    });
    assert.deepEqual(report.frozenRc5, {
      commit: frozenRc5.commit,
      remoteCommit: frozenRc5.commit,
      tree: frozenRc5.tree,
      remoteTree: frozenRc5.tree,
      parents: [frozenRc4.commit],
      tag: frozenRc5.tag,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.frozenRc6, {
      commit: frozenRc6.commit,
      remoteCommit: frozenRc6.commit,
      tree: frozenRc6.tree,
      remoteTree: frozenRc6.tree,
      parents: [frozenRc5.commit],
      tag: frozenRc6.tag,
      tagPublished: false,
      releasePublished: false,
      releaseId: null,
    });
    assert.deepEqual(report.frozenRc7, {
      commit: frozenRc7.commit,
      remoteCommit: frozenRc7.commit,
      tree: frozenRc7.tree,
      remoteTree: frozenRc7.tree,
      parents: [frozenRc6.commit],
      tag: frozenRc7.tag,
      tagObject: frozenRc7.tagObject,
      annotated: true,
      tagCommit: frozenRc7.commit,
      release: {
        id: frozenRc7Publication.id,
        name: frozenRc7Publication.name,
        tagName: frozenRc7.tag,
        targetCommitish: frozenRc7Publication.targetCommitish,
        prerelease: true,
        draft: false,
        createdAt: frozenRc7Publication.createdAt,
        publishedAt: frozenRc7Publication.publishedAt,
        expectedBodySha256: frozenRc7Publication.bodySha256,
        bodySha256: frozenRc7Publication.bodySha256,
      },
      releaseDigest: frozenRc7Publication.releaseDigest,
      assets: frozenRc7Publication.assets.map((asset) => ({
        id: asset.id,
        name: asset.name,
        apiSize: asset.size,
        expectedSize: asset.size,
        apiSha256: asset.sha256,
        expectedSha256: asset.sha256,
        createdAt: asset.createdAt,
        updatedAt: asset.updatedAt,
        downloaded: asset.name !== "intranet-script-core-0.1.0-rc.7.zip",
        downloadedSize: asset.name === "intranet-script-core-0.1.0-rc.7.zip" ? null : asset.size,
        downloadedSha256: asset.name === "intranet-script-core-0.1.0-rc.7.zip" ? null : asset.sha256,
      })),
    });
    assert.equal(report.release.prerelease, true);
    assert.equal(report.release.draft, false);
    assert.equal(report.release.notesSha256, report.release.bodySha256);
    assert.deepEqual(report.assets.map(({ name }) => name), expectedAssetNames);
    assert.ok(report.assets.every(({ localSha256, downloadedSha256 }) => localSha256 === downloadedSha256));
    assert.equal(report.sourceArchives.verified, false);
    assert.match(report.sourceArchives.reason, /API.*tag.*tree.*bound/iu);
    assert.deepEqual(report.violations, []);
    assert.equal(
      fixture.requests.includes(`GET /downloads/${frozenRc7.tag}.zip`),
      false,
      "the frozen 397 MB rc.7 ZIP must be verified from immutable GitHub metadata, not downloaded",
    );
    assert.ok(fixture.requests.every((request) => request.includes("127.0.0.1") === false));
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects pollution in the recursive remote tree", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tree.tree.push({
      path: ".agents/host-only.md",
      mode: "100644",
      type: "blob",
      sha: "c".repeat(40),
      size: 1,
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.error, undefined);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.ok(report.violations.some((violation) => (
      violation.code === "FORBIDDEN_REMOTE_PATH" && violation.path === ".agents/host-only.md"
    )));
    assert.ok(report.violations.some(({ code }) => code === "REMOTE_LOCAL_TREE_MISMATCH"));
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the public repository description", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.repository.description = "General purpose automation toolkit.";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "REPOSITORY_DESCRIPTION_MISMATCH",
      expected: expectedDescription,
      actual: "General purpose automation toolkit.",
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects release body drift after LF normalization", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.release.body = "# intranet-script-core 0.1.0-rc.8\n\nDrifted release notes.\n";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RELEASE_BODY_MISMATCH",
      notesSha256: report.release.notesSha256,
      bodySha256: report.release.bodySha256,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects current rc.8 Release title or target drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.release.name = "recreated rc.8";
    state.release.target_commitish = frozenRc7.commit;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "RELEASE_IDENTITY_MISMATCH",
      expected: {
        name: "intranet-script-core 0.1.0-rc.8",
        targetCommitish: "main",
      },
      actual: {
        name: "recreated rc.8",
        targetCommitish: frozenRc7.commit,
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a missing frozen rc.4 tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs = state.tagRefs.filter(({ ref }) => ref !== `refs/tags/${frozenRc4.tag}`);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: [frozenRc4.tag, frozenRc7.tag, expectedTag],
        actual: [frozenRc7.tag, expectedTag],
      },
      { code: "FROZEN_RC4_TAG_MISSING", tag: frozenRc4.tag },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.4 tag", async () => {
  const movedTagObject = "b".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc4.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC4_TAG_OBJECT_MISMATCH",
      tag: frozenRc4.tag,
      expected: frozenRc4.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the frozen rc.7 commit or tree", async () => {
  const driftedTree = "7".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc7CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC7_COMMIT_MISMATCH",
      expected: {
        commit: frozenRc7.commit,
        tree: frozenRc7.tree,
        parents: [frozenRc6.commit],
      },
      actual: {
        commit: frozenRc7.commit,
        tree: driftedTree,
        parents: [frozenRc6.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a moved or recreated frozen rc.7 tag", async () => {
  const movedTagObject = "7".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${frozenRc7.tag}`);
    ref.object.sha = movedTagObject;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC7_TAG_OBJECT_MISMATCH",
      tag: frozenRc7.tag,
      expected: frozenRc7.tagObject,
      actual: movedTagObject,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.7 Release title drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc7Release.name = "recreated rc.7";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC7_RELEASE_IDENTITY_MISMATCH"]);
    assert.equal(report.violations[0].expected.name, frozenRc7Publication.name);
    assert.equal(report.violations[0].actual.name, "recreated rc.7");
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.7 Release body drift", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc7Release.body = state.frozenRc7Release.body.replace(
      "complete customer journey",
      "modified customer journey",
    );
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC7_RELEASE_BODY_MISMATCH",
      expectedSha256: frozenRc7Publication.bodySha256,
      actualSha256: report.frozenRc7.release.bodySha256,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects re-uploaded frozen rc.7 asset identity even when bytes match", async () => {
  const receiptName = frozenRc7Publication.assets[0].name;
  const fixture = await createPublicationFixture((state) => {
    const asset = state.frozenRc7Release.assets.find(({ name }) => name === receiptName);
    asset.id += 1;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations.map(({ code }) => code), ["FROZEN_RC7_ASSET_METADATA_MISMATCH"]);
    assert.equal(report.violations[0].expected.id, frozenRc7Publication.assets[0].id);
    assert.equal(report.violations[0].actual.id, frozenRc7Publication.assets[0].id + 1);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects frozen rc.7 receipt release-digest drift", async () => {
  const receiptName = frozenRc7Publication.assets[0].name;
  const driftedReleaseDigest = "c".repeat(64);
  const fixture = await createPublicationFixture((state) => {
    const receipt = state.frozenRc7AssetBodies.get(receiptName).toString("utf8");
    state.frozenRc7AssetBodies.set(
      receiptName,
      Buffer.from(receipt.replace(frozenRc7Publication.releaseDigest, driftedReleaseDigest), "utf8"),
    );
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations.map(({ code }) => code), [
      "FROZEN_RC7_ASSET_CONTENT_MISMATCH",
      "FROZEN_RC7_RECEIPT_IDENTITY_MISMATCH",
    ]);
    assert.equal(report.frozenRc7.releaseDigest, driftedReleaseDigest);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a current rc.8 commit that is not the sole child of frozen rc.7", async () => {
  const unexpectedParent = "f".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.commitObject.parents = [{ sha: unexpectedParent }];
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "REMOTE_RC8_PARENT_MISMATCH",
      expected: [frozenRc7.commit],
      actual: [unexpectedParent],
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the frozen rc.5 commit or tree", async () => {
  const driftedTree = "9".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc5CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC5_COMMIT_MISMATCH",
      expected: {
        commit: frozenRc5.commit,
        tree: frozenRc5.tree,
        parents: [frozenRc4.commit],
      },
      actual: {
        commit: frozenRc5.commit,
        tree: driftedTree,
        parents: [frozenRc4.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects drift in the frozen rc.6 commit or tree", async () => {
  const driftedTree = "8".repeat(40);
  const fixture = await createPublicationFixture((state) => {
    state.frozenRc6CommitObject.tree.sha = driftedTree;
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FROZEN_RC6_COMMIT_MISMATCH",
      expected: {
        commit: frozenRc6.commit,
        tree: frozenRc6.tree,
        parents: [frozenRc5.commit],
      },
      actual: {
        commit: frozenRc6.commit,
        tree: driftedTree,
        parents: [frozenRc5.commit],
      },
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the failed local rc.5 tag", async () => {
  const localAuditTagObject = "87938284b08a122a989bf282a92e1c9412e4de6b";
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${frozenRc5.tag}`,
      object: { type: "tag", sha: localAuditTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: [frozenRc4.tag, frozenRc7.tag, expectedTag],
        actual: [frozenRc4.tag, frozenRc5.tag, frozenRc7.tag, expectedTag],
      },
      {
        code: "FAILED_RC5_TAG_PUBLISHED",
        tag: frozenRc5.tag,
        objectType: "tag",
        objectSha: localAuditTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of a failed rc.5 release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.failedRc5Release = { id: 405, tag_name: frozenRc5.tag };
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FAILED_RC5_RELEASE_PUBLISHED",
      tag: frozenRc5.tag,
      releaseId: 405,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of the failed local rc.6 tag", async () => {
  const localAuditTagObject = "5a9dc2dab879a0f161bd60f45b63db4872c0a425";
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({
      ref: `refs/tags/${frozenRc6.tag}`,
      object: { type: "tag", sha: localAuditTagObject },
    });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      {
        code: "TAG_SET_MISMATCH",
        expected: [frozenRc4.tag, frozenRc7.tag, expectedTag],
        actual: [frozenRc4.tag, frozenRc6.tag, frozenRc7.tag, expectedTag],
      },
      {
        code: "FAILED_RC6_TAG_PUBLISHED",
        tag: frozenRc6.tag,
        objectType: "tag",
        objectSha: localAuditTagObject,
      },
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects publication of a failed rc.6 release", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.failedRc6Release = { id: 406, tag_name: frozenRc6.tag };
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "FAILED_RC6_RELEASE_PUBLISHED",
      tag: frozenRc6.tag,
      releaseId: 406,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a lightweight rc.8 tag", async () => {
  const fixture = await createPublicationFixture((state) => {
    const ref = state.tagRefs.find(({ ref: name }) => name === `refs/tags/${expectedTag}`);
    ref.object.type = "commit";
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_NOT_ANNOTATED",
      tag: expectedTag,
      actualType: "commit",
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects any tag in addition to frozen rc.4, frozen rc.7, and current rc.8", async () => {
  const extraTag = "intranet-script-core-0.1.0-rc.3";
  const fixture = await createPublicationFixture((state) => {
    state.tagRefs.push({ ref: `refs/tags/${extraTag}`, object: { type: "tag", sha: "d".repeat(40) } });
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "TAG_SET_MISMATCH",
      expected: [frozenRc4.tag, frozenRc7.tag, expectedTag],
      actual: [extraTag, frozenRc4.tag, frozenRc7.tag, expectedTag],
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a release that is missing one of the three rc.8 assets", async () => {
  const missingAsset = "intranet-script-core-0.1.0-rc.8.build-receipt.json";
  const fixture = await createPublicationFixture((state) => {
    state.assetBodies.delete(missingAsset);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "REMOTE_ASSET_SET_MISMATCH",
      expected: expectedAssetNames,
      actual: expectedAssetNames.filter((name) => name !== missingAsset),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a same-size asset whose downloaded digest drifted", async () => {
  const assetName = "intranet-script-core-0.1.0-rc.8.zip";
  const fixture = await createPublicationFixture((state) => {
    const drifted = Buffer.from(state.assetBodies.get(assetName));
    drifted[0] ^= 1;
    state.assetBodies.set(assetName, drifted);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    const asset = report.assets.find(({ name }) => name === assetName);
    assert.equal(asset.localSize, asset.downloadedSize);
    assert.notEqual(asset.localSha256, asset.downloadedSha256);
    assert.deepEqual(report.violations, [{
      code: "ASSET_DIGEST_MISMATCH",
      name: assetName,
      localSha256: asset.localSha256,
      downloadedSha256: asset.downloadedSha256,
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects a recursive tree not bound to the exact commit object", async () => {
  const fixture = await createPublicationFixture((state) => {
    state.tree.sha = "e".repeat(40);
  });
  try {
    const execution = await runVerifier(fixture);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [{
      code: "REMOTE_TREE_OBJECT_MISMATCH",
      expected: report.tree.commitTreeSha,
      actual: "e".repeat(40),
    }]);
  } finally {
    await fixture.close();
  }
});

test("the publication verifier rejects unknown CLI arguments before making an HTTP request", async () => {
  const fixture = await createPublicationFixture();
  try {
    const execution = await runVerifier(fixture, ["--unexpected", "value"]);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);
    assert.deepEqual(JSON.parse(execution.stdout), {
      schemaVersion: 1,
      verifier: "intranet-github-publication",
      ok: false,
      violations: [{ code: "UNKNOWN_ARGUMENT", argument: "--unexpected" }],
    });
    assert.deepEqual(fixture.requests, []);
  } finally {
    await fixture.close();
  }
});
