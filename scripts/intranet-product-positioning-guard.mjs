#!/usr/bin/env node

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
  Object.freeze({
    code: "EXACT_OPENCODE_VERSION_ADMISSION",
    pattern: /(?:only\s+(?:supports?|accepts?|allows?)\s+OpenCode\s+1\.18\.9|(?:只支持|仅支持|必须精确(?:使用|等于)?)\s*OpenCode\s*1\.18\.9)/giu,
  }),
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
  Object.freeze({ code: "MVP1", pattern: /\bMVP1\b/iu }),
  Object.freeze({
    code: "OPENCODE_CAPABILITY_CONTRACT",
    pattern: /OpenCode[^\r\n]{0,120}(?:capability\s+contract|能力合同)/iu,
  }),
  Object.freeze({
    code: "AUTOMATION_GENERATION_ONLY",
    pattern: /(?:核心仅限于?自动化脚本生成及其确定性生命周期|core\s+is\s+limited\s+to\s+automation\s+script\s+generation\s+and\s+its\s+deterministic\s+lifecycle)/iu,
  }),
]);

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

const root = path.resolve(optionValue("--root") || process.cwd());
const violations = [];

for (const relativePath of REQUIRED_POSITIONING_FILES) {
  let content = "";
  try {
    content = await fs.readFile(path.join(root, relativePath), "utf8");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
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

for (const relativePath of await discoverFirstPartyTextFiles(root)) {
  let content;
  try {
    content = await fs.readFile(path.join(root, relativePath), "utf8");
  } catch (error) {
    if (error?.code === "ENOENT") continue;
    throw error;
  }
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
