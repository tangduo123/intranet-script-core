#!/usr/bin/env node

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

const REQUIRED_POSITIONING_FILES = Object.freeze([
  "README.md",
  "RELEASE-NOTES.md",
  "release/README.md",
  "release/docs/INSTALLATION.zh-CN.md",
  "web/intranet-workbench.html",
  "web/assets/intranet-workbench.js",
]);
const CLEAN_PUBLIC_SURFACE_FILES = Object.freeze([
  "README.md",
  "release/README.md",
  "release/docs/INSTALLATION.zh-CN.md",
  "web/intranet-workbench.html",
  "web/assets/intranet-workbench.js",
]);
const OPENCODE_VERSION_METADATA_FILES = Object.freeze([
  "config/intranet-opencode-supported-combinations.json",
]);
const FROZEN_RC41_RELEASE_NOTES_SUFFIX = Object.freeze({
  bytes: 117_753,
  path: "RELEASE-NOTES.md",
  sha256: "6e4327be2d31dc2d429f144193e924d73dd251debe9b7bd01e5f3652b740e87a",
});
const FROZEN_RC41_RELEASE_NOTES_MARKER_BYTES = Buffer.from(
  "# intranet-script-core 0.1.0-rc.41\n",
  "utf8",
);

const FIRST_PARTY_ROOTS = Object.freeze(["config", "scripts", "src", "source", "release", "web"]);
const TEXT_EXTENSIONS = new Set([
  ".cjs",
  ".cmd",
  ".css",
  ".html",
  ".js",
  ".json",
  ".jsonl",
  ".md",
  ".mjs",
  ".ps1",
  ".sh",
  ".ts",
  ".tsx",
  ".txt",
  ".xml",
  ".yaml",
  ".yml",
]);
const EXCLUDED_DIRECTORY_NAMES = new Set([
  ".git",
  "node_modules",
  "runtime",
  "test",
  "tests",
  "tests-node",
  "__tests__",
]);
const EXCLUDED_FILES = new Set([
  "release/vendor-exceptions.json",
  "scripts/intranet-product-positioning-guard.mjs",
  "scripts/intranet-release-purity.mjs",
]);
const wholeWordPattern = (...parts) => new RegExp(`\\b${parts.join("")}\\b`, "giu");
const withdrawnHostPattern = wholeWordPattern("co", "dex");
const withdrawnChatHostPattern = wholeWordPattern("chat", "gpt");
const withdrawnTrackerPattern = wholeWordPattern("ji", "ra");
const withdrawnQueryPattern = wholeWordPattern("j", "ql");
const withdrawnVendorPattern = wholeWordPattern("at", "lassian");
const FORBIDDEN_RULES = Object.freeze([
  Object.freeze({ code: "WITHDRAWN_HOST", pattern: withdrawnHostPattern }),
  Object.freeze({ code: "WITHDRAWN_CHAT_HOST", pattern: withdrawnChatHostPattern }),
  Object.freeze({ code: "WITHDRAWN_TRACKER", pattern: withdrawnTrackerPattern }),
  Object.freeze({ code: "WITHDRAWN_QUERY", pattern: withdrawnQueryPattern }),
  Object.freeze({ code: "WITHDRAWN_VENDOR", pattern: withdrawnVendorPattern }),
  Object.freeze({
    code: "WITHDRAWN_MILESTONE",
    pattern: /\bintra[-_ ]?2(?=$|[^a-z0-9])/giu,
  }),
  Object.freeze({ code: "UNRELATED_ISSUE_RECORD", pattern: wholeWordPattern("de", "fects?") }),
  Object.freeze({
    code: "UNRELATED_ISSUE_MANAGEMENT_ZH",
    pattern: new RegExp(["缺", "陷管理"].join(""), "gu"),
  }),
  Object.freeze({
    code: "UNRELATED_REPOSITORY",
    pattern: new RegExp(
      `(?:${["母", "仓"].join("")}|\\b${["mo", "ther"].join("")}\\s+repo(?:sitory)?\\b|\\b${["mono", "repo"].join("")}\\b)`,
      "giu",
    ),
  }),
]);

const POSITIONING_REQUIREMENTS = Object.freeze([
  Object.freeze({ code: "OPENCODE", pattern: /\bOpenCode\b/iu }),
  Object.freeze({ code: "PLAYWRIGHT", pattern: /\bPlaywright\b/iu }),
  Object.freeze({ code: "TEST_CASE_TO_SCRIPT", pattern: /(?:test\s+case|用例)[^\r\n]{0,160}(?:script|脚本)/iu }),
]);

const PUBLIC_JARGON_RULES = Object.freeze([
  Object.freeze({ code: "MVP1", pattern: /\bMVP1\b/giu }),
  Object.freeze({
    code: "CAPABILITY_CONTRACT",
    pattern: /(?:capability\s+contract|能力合同)/giu,
  }),
  Object.freeze({ code: "PROVENANCE", pattern: /\bprovenance\b/giu }),
  Object.freeze({
    code: "DETERMINISTIC_LIFECYCLE",
    pattern: /(?:deterministic\s+lifecycle|确定性生命周期)/giu,
  }),
]);
const PUBLIC_OPENCODE_VERSION_RULE = Object.freeze({
  code: "PUBLIC_OPENCODE_VERSION",
  pattern: /(?:OpenCode[^\r\n]{0,80}\b\d+\.\d+\.\d+\b|\b\d+\.\d+\.\d+\b[^\r\n]{0,80}OpenCode)/giu,
});
const OPENCODE_VERSION_FIELD_RULE = Object.freeze({
  code: "OPENCODE_VERSION_FIELD",
  pattern: /"(?:openCodeVersion|openCodeVersionPolicy)"\s*:/giu,
});

function optionValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : "";
}

function normalizedRelativePath(root, absolutePath) {
  return path.relative(root, absolutePath).split(path.sep).join("/");
}

async function collectTextFiles(root, absoluteDirectory, files) {
  let entries;
  try {
    entries = await fs.readdir(absoluteDirectory, { withFileTypes: true });
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
  entries.sort((left, right) => left.name.localeCompare(right.name, "en"));
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const absolutePath = path.join(absoluteDirectory, entry.name);
    if (entry.isDirectory()) {
      if (!EXCLUDED_DIRECTORY_NAMES.has(entry.name.toLowerCase())) {
        await collectTextFiles(root, absolutePath, files);
      }
      continue;
    }
    if (!entry.isFile() || !TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    const relativePath = normalizedRelativePath(root, absolutePath);
    if (!EXCLUDED_FILES.has(relativePath)) files.add(relativePath);
  }
}

async function discoverFirstPartyTextFiles(root) {
  const files = new Set(REQUIRED_POSITIONING_FILES);
  for (const directory of FIRST_PARTY_ROOTS) {
    await collectTextFiles(root, path.join(root, directory), files);
  }
  return [...files].sort((left, right) => left.localeCompare(right, "en"));
}

function matchingLines(content, pattern) {
  const lines = new Set();
  for (const match of content.matchAll(pattern)) {
    lines.add(content.slice(0, match.index).split(/\r?\n/u).length);
  }
  return [...lines];
}

function currentPositioningScope(relativePath, fileBytes) {
  const unchanged = { bytes: fileBytes, violation: null };
  if (relativePath !== FROZEN_RC41_RELEASE_NOTES_SUFFIX.path) return unchanged;
  const boundary = fileBytes.length - FROZEN_RC41_RELEASE_NOTES_SUFFIX.bytes;
  const invalid = {
    bytes: fileBytes,
    violation: {
      code: "FROZEN_RELEASE_NOTES_SUFFIX_MISMATCH",
      path: relativePath,
    },
  };
  if (
    boundary < 0
    || !fileBytes.subarray(
      boundary,
      boundary + FROZEN_RC41_RELEASE_NOTES_MARKER_BYTES.length,
    ).equals(FROZEN_RC41_RELEASE_NOTES_MARKER_BYTES)
  ) return invalid;
  const suffix = fileBytes.subarray(boundary);
  if (
    createHash("sha256").update(suffix).digest("hex") !== FROZEN_RC41_RELEASE_NOTES_SUFFIX.sha256
  ) return invalid;
  return {
    bytes: fileBytes.subarray(0, boundary),
    violation: null,
  };
}

const root = path.resolve(optionValue("--root") || process.cwd());
const violations = [];
let releaseNotesBytesPromise = null;

async function readTextFileBytes(relativePath) {
  const read = async () => {
    try {
      return await fs.readFile(path.join(root, relativePath));
    } catch (error) {
      if (error?.code === "ENOENT") return null;
      throw error;
    }
  };
  if (relativePath !== FROZEN_RC41_RELEASE_NOTES_SUFFIX.path) return read();
  releaseNotesBytesPromise ??= read();
  return releaseNotesBytesPromise;
}

for (const relativePath of REQUIRED_POSITIONING_FILES) {
  const fileBytes = await readTextFileBytes(relativePath);
  const content = fileBytes?.toString("utf8") || "";
  const missing = POSITIONING_REQUIREMENTS
    .filter(({ pattern }) => !pattern.test(content))
    .map(({ code }) => code);
  if (missing.length > 0) {
    violations.push({
      code: "POSITIONING_REQUIREMENT_MISSING",
      path: relativePath,
      requirements: missing,
    });
  }
}

for (const relativePath of CLEAN_PUBLIC_SURFACE_FILES) {
  const fileBytes = await readTextFileBytes(relativePath);
  if (fileBytes === null) continue;
  const content = fileBytes.toString("utf8");
  for (const rule of PUBLIC_JARGON_RULES) {
    const lines = matchingLines(content, rule.pattern);
    if (lines.length > 0) {
      violations.push({
        code: "FORBIDDEN_PUBLIC_JARGON",
        path: relativePath,
        rule: rule.code,
        lines,
      });
    }
  }
  const versionLines = matchingLines(content, PUBLIC_OPENCODE_VERSION_RULE.pattern);
  if (versionLines.length > 0) {
    violations.push({
      code: "FORBIDDEN_FIRST_PARTY_TERM",
      path: relativePath,
      rule: PUBLIC_OPENCODE_VERSION_RULE.code,
      lines: versionLines,
    });
  }
}

for (const relativePath of OPENCODE_VERSION_METADATA_FILES) {
  const fileBytes = await readTextFileBytes(relativePath);
  if (fileBytes === null) continue;
  const content = fileBytes.toString("utf8");
  const lines = matchingLines(content, OPENCODE_VERSION_FIELD_RULE.pattern);
  if (lines.length > 0) {
    violations.push({
      code: "FORBIDDEN_FIRST_PARTY_TERM",
      path: relativePath,
      rule: OPENCODE_VERSION_FIELD_RULE.code,
      lines,
    });
  }
}

for (const relativePath of await discoverFirstPartyTextFiles(root)) {
  const fileBytes = await readTextFileBytes(relativePath);
  if (fileBytes === null) {
    if (relativePath === FROZEN_RC41_RELEASE_NOTES_SUFFIX.path) {
      violations.push({
        code: "FROZEN_RELEASE_NOTES_SUFFIX_MISMATCH",
        path: relativePath,
      });
    }
    continue;
  }
  const scope = currentPositioningScope(relativePath, fileBytes);
  if (scope.violation) violations.push(scope.violation);
  const content = scope.bytes.toString("utf8");
  for (const rule of FORBIDDEN_RULES) {
    const lines = matchingLines(content, rule.pattern);
    if (lines.length > 0) {
      violations.push({
        code: "FORBIDDEN_FIRST_PARTY_TERM",
        path: relativePath,
        rule: rule.code,
        lines,
      });
    }
  }
}

const report = {
  schemaVersion: 1,
  guard: "intranet-product-positioning",
  ok: violations.length === 0,
  root,
  policy: {
    requiredPositioningFiles: REQUIRED_POSITIONING_FILES,
    firstPartyRoots: FIRST_PARTY_ROOTS,
    excludedFiles: [...EXCLUDED_FILES].sort(),
  },
  violations,
};

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
process.exitCode = report.ok ? 0 : 1;
