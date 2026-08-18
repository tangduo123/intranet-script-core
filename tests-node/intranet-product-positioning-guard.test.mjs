import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(repositoryRoot, "scripts", "intranet-product-positioning-guard.mjs");

const requiredPositioningFiles = [
  "README.md",
  "RELEASE-NOTES.md",
  "release/README.md",
  "release/docs/INSTALLATION.zh-CN.md",
  "web/intranet-workbench.html",
  "web/assets/intranet-workbench.js",
];

const canonicalPositioning = [
  "OpenCode drives Playwright to generate an automation script from a test case.",
  "输入用例，生成 Playwright 自动化脚本。",
].join("\n");
const frozenRc37Marker = Buffer.from("# intranet-script-core 0.1.0-rc.37\n", "utf8");
const frozenRc37SuffixBytes = 105_477;
const frozenRc37SuffixSha256 = "a9a40d2b47e0b8ced197b8502006bca0ad35a5dd6fb33993483c9412c4b4203a";
const frozenRc37PrivateSnippet = "The final direct Playwright child resolves approved Windows bootstrap";

function runGuard(root) {
  return spawnSync(process.execPath, [cli, "--root", root], {
    cwd: repositoryRoot,
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
    windowsHide: true,
  });
}

async function createPositionedFixture(overrides = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-positioning-"));
  for (const relativePath of requiredPositioningFiles) {
    const absolutePath = path.join(root, relativePath);
    await fs.mkdir(path.dirname(absolutePath), { recursive: true });
    const defaultContent = relativePath === "RELEASE-NOTES.md"
      ? releaseNotesWithPrefix(`${canonicalPositioning}\n`, await readFrozenRc37Suffix())
      : canonicalPositioning;
    await fs.writeFile(absolutePath, overrides[relativePath] ?? defaultContent, "utf8");
  }
  return root;
}

async function readFrozenRc37Suffix() {
  const releaseNotes = await fs.readFile(path.join(repositoryRoot, "RELEASE-NOTES.md"));
  const boundary = releaseNotes.length - frozenRc37SuffixBytes;
  assert.ok(boundary >= 0);
  const suffix = releaseNotes.subarray(boundary);
  assert.equal(suffix.length, frozenRc37SuffixBytes);
  assert.equal(suffix.subarray(0, frozenRc37Marker.length).equals(frozenRc37Marker), true);
  assert.equal(createHash("sha256").update(suffix).digest("hex"), frozenRc37SuffixSha256);
  return Buffer.from(suffix);
}

function releaseNotesWithPrefix(prefix, suffix) {
  return Buffer.concat([Buffer.from(prefix, "utf8"), suffix]);
}

function replaceAllSameLength(source, from, to) {
  const fromBytes = Buffer.from(from, "utf8");
  const toBytes = Buffer.from(to, "utf8");
  assert.equal(fromBytes.length, toBytes.length);
  const result = Buffer.from(source);
  let count = 0;
  let offset = 0;
  while ((offset = result.indexOf(fromBytes, offset)) >= 0) {
    toBytes.copy(result, offset);
    count += 1;
    offset += toBytes.length;
  }
  return { count, result };
}

function withCrlf(source) {
  const bytes = [];
  for (const byte of source) {
    if (byte === 0x0a) bytes.push(0x0d);
    bytes.push(byte);
  }
  return Buffer.from(bytes);
}

test("the positioning guard accepts the current repository with its exact frozen rc37 history", () => {
  const execution = runGuard(repositoryRoot);
  assert.equal(execution.error, undefined);
  assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
  assert.equal(execution.stderr, "", execution.stderr);
  assert.equal(JSON.parse(execution.stdout).ok, true);
});

test("the positioning guard rejects a safe byte drift in the newly frozen rc37 history", async () => {
  const frozenSuffix = await readFrozenRc37Suffix();
  const frozenPhrase = Buffer.from("case-insensitive canonical allowlist", "utf8");
  const phraseOffset = frozenSuffix.indexOf(frozenPhrase);
  assert.ok(phraseOffset > frozenRc37Marker.length);
  const driftedSuffix = Buffer.from(frozenSuffix);
  driftedSuffix[phraseOffset] = "C".charCodeAt(0);
  assert.equal(driftedSuffix.length, frozenSuffix.length);

  const root = await createPositionedFixture({
    "RELEASE-NOTES.md": releaseNotesWithPrefix(`${canonicalPositioning}\n`, driftedSuffix),
  });
  try {
    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    const { violations } = JSON.parse(execution.stdout);
    assert.ok(violations.some((violation) => (
      violation.code === "FROZEN_RELEASE_NOTES_SUFFIX_MISMATCH"
      && violation.path === "RELEASE-NOTES.md"
    )));
    assert.ok(violations.some((violation) => (
      violation.code === "FORBIDDEN_FIRST_PARTY_TERM"
      && violation.path === "RELEASE-NOTES.md"
      && violation.rule === "UNRELATED_ISSUE_RECORD"
    )));
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the frozen rc37 suffix is exempt only behind a safe current release-notes prefix", async () => {
  const root = await createPositionedFixture({
    "RELEASE-NOTES.md": releaseNotesWithPrefix(`${canonicalPositioning}\n`, await readFrozenRc37Suffix()),
  });
  try {
    const execution = runGuard(root);
    assert.equal(execution.status, 0, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, []);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the frozen rc37 history does not exempt a forbidden term in the current release-notes prefix", async () => {
  const root = await createPositionedFixture({
    "RELEASE-NOTES.md": releaseNotesWithPrefix(
      `${canonicalPositioning}\nTrack this defect.\n`,
      await readFrozenRc37Suffix(),
    ),
  });
  try {
    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "FORBIDDEN_FIRST_PARTY_TERM",
      path: "RELEASE-NOTES.md",
      rule: "UNRELATED_ISSUE_RECORD",
      lines: [3],
    }]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the positioning guard rejects equal-length frozen suffix drift even after both forbidden tokens are removed", async () => {
  const frozenSuffix = await readFrozenRc37Suffix();
  const replacement = replaceAllSameLength(frozenSuffix, "defect", "detail");
  assert.equal(replacement.count, 2);
  assert.equal(replacement.result.length, frozenSuffix.length);
  assert.equal(replacement.result.includes(Buffer.from("defect", "utf8")), false);
  const root = await createPositionedFixture({
    "RELEASE-NOTES.md": releaseNotesWithPrefix(`${canonicalPositioning}\n`, replacement.result),
  });
  try {
    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "FROZEN_RELEASE_NOTES_SUFFIX_MISMATCH",
      path: "RELEASE-NOTES.md",
    }]);
    assert.equal(execution.stdout.includes(frozenRc37PrivateSnippet), false);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the frozen rc37 suffix identity fails closed for every raw-byte boundary drift", async (t) => {
  const frozenSuffix = await readFrozenRc37Suffix();
  const byteFlip = Buffer.from(frozenSuffix);
  byteFlip[frozenRc37Marker.length + 8] ^= 0x01;
  const markerDrift = Buffer.from(frozenSuffix);
  markerDrift[0] = 0x21;
  const scenarios = [
    { name: "one byte flip", suffix: byteFlip },
    { name: "one byte append", suffix: Buffer.concat([frozenSuffix, Buffer.from("x")]) },
    { name: "one byte truncate", suffix: frozenSuffix.subarray(0, -1) },
    { name: "CRLF rewrite", suffix: withCrlf(frozenSuffix) },
    { name: "boundary marker drift", suffix: markerDrift },
  ];
  for (const scenario of scenarios) {
    await t.test(scenario.name, async () => {
      const root = await createPositionedFixture({
        "RELEASE-NOTES.md": releaseNotesWithPrefix(`${canonicalPositioning}\n`, scenario.suffix),
      });
      try {
        const execution = runGuard(root);
        assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
        const { violations } = JSON.parse(execution.stdout);
        assert.ok(violations.some((violation) => (
          violation.code === "FROZEN_RELEASE_NOTES_SUFFIX_MISMATCH"
          && violation.path === "RELEASE-NOTES.md"
        )));
        assert.ok(violations.some((violation) => (
          violation.code === "FORBIDDEN_FIRST_PARTY_TERM"
          && violation.path === "RELEASE-NOTES.md"
          && violation.rule === "UNRELATED_ISSUE_RECORD"
        )));
        assert.equal(execution.stdout.includes(frozenRc37PrivateSnippet), false);
      } finally {
        await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      }
    });
  }
});

test("a duplicate rc37 heading in the prefix receives no historical exemption", async () => {
  const root = await createPositionedFixture({
    "RELEASE-NOTES.md": releaseNotesWithPrefix(
      `${canonicalPositioning}\n${frozenRc37Marker.toString("utf8")}Track this defect.\n`,
      await readFrozenRc37Suffix(),
    ),
  });
  try {
    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "FORBIDDEN_FIRST_PARTY_TERM",
      path: "RELEASE-NOTES.md",
      rule: "UNRELATED_ISSUE_RECORD",
      lines: [4],
    }]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("copying the frozen rc37 suffix to another first-party file grants no exemption", async () => {
  const root = await createPositionedFixture();
  try {
    await fs.mkdir(path.join(root, "source"), { recursive: true });
    await fs.writeFile(path.join(root, "source", "copied-release-history.md"), await readFrozenRc37Suffix());
    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.ok(JSON.parse(execution.stdout).violations.some((violation) => (
      violation.code === "FORBIDDEN_FIRST_PARTY_TERM"
      && violation.path === "source/copied-release-history.md"
      && violation.rule === "UNRELATED_ISSUE_RECORD"
    )));
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the positioning guard requires the simple test-case to Playwright-script journey", async () => {
  const root = await createPositionedFixture({ "README.md": "# Intranet Script Core\n" });
  try {
    const execution = runGuard(root);
    assert.equal(execution.error, undefined);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);

    const report = JSON.parse(execution.stdout);
    assert.equal(report.schemaVersion, 1);
    assert.equal(report.guard, "intranet-product-positioning");
    assert.equal(report.ok, false);
    assert.equal(report.root, root);
    assert.deepEqual(report.policy.requiredPositioningFiles, requiredPositioningFiles);
    assert.deepEqual(report.violations, [
      {
        code: "POSITIONING_REQUIREMENT_MISSING",
        path: "README.md",
        requirements: ["OPENCODE", "PLAYWRIGHT", "TEST_CASE_TO_SCRIPT"],
      },
    ]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the positioning guard rejects any public OpenCode version coupling", async () => {
  const root = await createPositionedFixture({
    "release/docs/INSTALLATION.zh-CN.md": `${canonicalPositioning}\n已验证参考 OpenCode 版本：1.18.9。\n`,
  });
  try {
    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "FORBIDDEN_FIRST_PARTY_TERM",
      path: "release/docs/INSTALLATION.zh-CN.md",
      rule: "PUBLIC_OPENCODE_VERSION",
      lines: [3],
    }]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the positioning guard removes OpenCode version fields without mistaking Playwright versions for them", async () => {
  const root = await createPositionedFixture();
  try {
    await fs.mkdir(path.join(root, "config"), { recursive: true });
    await fs.writeFile(
      path.join(root, "config", "intranet-opencode-supported-combinations.json"),
      '{"id":"opencode-playwright-1.61.0"}\n{"openCodeVersion":"9.8.7"}\n',
      "utf8",
    );

    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [{
      code: "FORBIDDEN_FIRST_PARTY_TERM",
      path: "config/intranet-opencode-supported-combinations.json",
      rule: "OPENCODE_VERSION_FIELD",
      lines: [2],
    }]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the positioning guard rejects internal lifecycle jargon on a public product surface", async () => {
  const root = await createPositionedFixture({
    "web/intranet-workbench.html": `${canonicalPositioning}\nOpenCode 能力合同、provenance 与确定性生命周期\n`,
  });
  try {
    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [
      {
        code: "FORBIDDEN_PUBLIC_JARGON",
        path: "web/intranet-workbench.html",
        rule: "CAPABILITY_CONTRACT",
        lines: [3],
      },
      {
        code: "FORBIDDEN_PUBLIC_JARGON",
        path: "web/intranet-workbench.html",
        rule: "PROVENANCE",
        lines: [3],
      },
      {
        code: "FORBIDDEN_PUBLIC_JARGON",
        path: "web/intranet-workbench.html",
        rule: "DETERMINISTIC_LIFECYCLE",
        lines: [3],
      },
    ]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the positioning guard rejects a legacy Codex host claim on a first-party product surface", async () => {
  const root = await createPositionedFixture({
    "web/assets/intranet-workbench.js": `${canonicalPositioning}\nUse the Codex desktop host to generate the script.\n`,
  });
  try {
    const execution = runGuard(root);
    assert.equal(execution.error, undefined);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);

    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.deepEqual(report.violations, [
      {
        code: "FORBIDDEN_FIRST_PARTY_TERM",
        path: "web/assets/intranet-workbench.js",
        rule: "WITHDRAWN_HOST",
        lines: [3],
      },
    ]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the Jira purity-rule exception is scoped to the exact release-purity guard file", async () => {
  const root = await createPositionedFixture();
  try {
    await fs.mkdir(path.join(root, "scripts"), { recursive: true });
    await Promise.all([
      fs.writeFile(
        path.join(root, "scripts", "intranet-release-purity.mjs"),
        "const forbiddenDomainRules = /jira|atlassian/giu;\n",
        "utf8",
      ),
      fs.writeFile(
        path.join(root, "scripts", "intranet-feature.mjs"),
        'export const importSource = "Jira simulator";\n',
        "utf8",
      ),
    ]);

    const execution = runGuard(root);
    assert.equal(execution.error, undefined);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.equal(execution.stderr, "", execution.stderr);

    const report = JSON.parse(execution.stdout);
    assert.equal(report.ok, false);
    assert.ok(report.policy.excludedFiles.includes("scripts/intranet-release-purity.mjs"));
    assert.deepEqual(report.violations, [
      {
        code: "FORBIDDEN_FIRST_PARTY_TERM",
        path: "scripts/intranet-feature.mjs",
        rule: "WITHDRAWN_TRACKER",
        lines: [1],
      },
    ]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the upstream host text exception is scoped to the exact reviewed vendor manifest", async () => {
  const exactRoot = await createPositionedFixture();
  const copiedRoot = await createPositionedFixture();
  try {
    for (const root of [exactRoot, copiedRoot]) {
      await fs.mkdir(path.join(root, "release"), { recursive: true });
    }
    const declaration = '{"term":"Codex","declaration":"upstream vendor text, not a product host capability"}\n';
    await fs.writeFile(path.join(exactRoot, "release", "vendor-exceptions.json"), declaration, "utf8");
    await fs.writeFile(path.join(copiedRoot, "release", "vendor-exceptions-copy.json"), declaration, "utf8");

    const exact = runGuard(exactRoot);
    assert.equal(exact.status, 0, `${exact.stdout}\n${exact.stderr}`);
    assert.ok(JSON.parse(exact.stdout).policy.excludedFiles.includes("release/vendor-exceptions.json"));

    const copied = runGuard(copiedRoot);
    assert.equal(copied.status, 1, `${copied.stdout}\n${copied.stderr}`);
    assert.deepEqual(JSON.parse(copied.stdout).violations, [{
      code: "FORBIDDEN_FIRST_PARTY_TERM",
      path: "release/vendor-exceptions-copy.json",
      rule: "WITHDRAWN_HOST",
      lines: [1],
    }]);
  } finally {
    await Promise.all([exactRoot, copiedRoot].map((root) => (
      fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    )));
  }
});

test("the positioning guard rejects a ChatGPT host claim in first-party configuration", async () => {
  const root = await createPositionedFixture();
  try {
    await fs.mkdir(path.join(root, "config"), { recursive: true });
    await fs.writeFile(
      path.join(root, "config", "generation.md"),
      "The ChatGPT host supplies generation credentials.\n",
      "utf8",
    );

    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [
      {
        code: "FORBIDDEN_FIRST_PARTY_TERM",
        path: "config/generation.md",
        rule: "WITHDRAWN_CHAT_HOST",
        lines: [1],
      },
    ]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the positioning guard rejects JQL as a first-party product capability", async () => {
  const root = await createPositionedFixture();
  try {
    await fs.mkdir(path.join(root, "src"), { recursive: true });
    await fs.writeFile(path.join(root, "src", "query.ts"), 'export const queryLanguage = "JQL";\n', "utf8");

    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [
      {
        code: "FORBIDDEN_FIRST_PARTY_TERM",
        path: "src/query.ts",
        rule: "WITHDRAWN_QUERY",
        lines: [1],
      },
    ]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the positioning guard rejects Atlassian as a first-party integration", async () => {
  const root = await createPositionedFixture();
  try {
    await fs.mkdir(path.join(root, "release", "docs"), { recursive: true });
    await fs.writeFile(
      path.join(root, "release", "docs", "integrations.md"),
      "Connect an Atlassian account.\n",
      "utf8",
    );

    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [
      {
        code: "FORBIDDEN_FIRST_PARTY_TERM",
        path: "release/docs/integrations.md",
        rule: "WITHDRAWN_VENDOR",
        lines: [1],
      },
    ]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the positioning guard rejects defect-management capability text in either product language", async () => {
  const root = await createPositionedFixture();
  try {
    await fs.mkdir(path.join(root, "source"), { recursive: true });
    await fs.writeFile(
      path.join(root, "source", "capabilities.md"),
      "Track each defect.\n提供缺陷管理工作台。\n",
      "utf8",
    );

    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [
      {
        code: "FORBIDDEN_FIRST_PARTY_TERM",
        path: "source/capabilities.md",
        rule: "UNRELATED_ISSUE_RECORD",
        lines: [1],
      },
      {
        code: "FORBIDDEN_FIRST_PARTY_TERM",
        path: "source/capabilities.md",
        rule: "UNRELATED_ISSUE_MANAGEMENT_ZH",
        lines: [2],
      },
    ]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the positioning guard rejects mother-repository functionality from product source", async () => {
  const root = await createPositionedFixture();
  try {
    await fs.mkdir(path.join(root, "scripts"), { recursive: true });
    await fs.writeFile(
      path.join(root, "scripts", "capabilities.mjs"),
      'export const inheritedFeature = "母仓功能";\nexport const layout = "monorepo";\n',
      "utf8",
    );

    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [
      {
        code: "FORBIDDEN_FIRST_PARTY_TERM",
        path: "scripts/capabilities.mjs",
        rule: "UNRELATED_REPOSITORY",
        lines: [1, 2],
      },
    ]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("the positioning guard rejects withdrawn INTRA-2 milestone identities from first-party product files", async () => {
  const root = await createPositionedFixture();
  try {
    await fs.mkdir(path.join(root, "config"), { recursive: true });
    await fs.writeFile(
      path.join(root, "config", "policy.json"),
      '{"promptPolicyVersion":"INTRA-2"}\n{"blockerCode":"INTRA2_POLICY_DRIFT"}\n',
      "utf8",
    );

    const execution = runGuard(root);
    assert.equal(execution.status, 1, `${execution.stdout}\n${execution.stderr}`);
    assert.deepEqual(JSON.parse(execution.stdout).violations, [
      {
        code: "FORBIDDEN_FIRST_PARTY_TERM",
        path: "config/policy.json",
        rule: "WITHDRAWN_MILESTONE",
        lines: [1, 2],
      },
    ]);
  } finally {
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
