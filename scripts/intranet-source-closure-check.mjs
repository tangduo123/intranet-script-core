#!/usr/bin/env node

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

function parseArguments(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--repo-root" || argument === "--allowlist") {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) {
        throw new Error(`缺少参数值：${argument}`);
      }
      result[argument.slice(2)] = value;
      index += 1;
      continue;
    }
    throw new Error(`未知参数：${argument}`);
  }
  return result;
}

function runGit(repoRoot, args, { nulSeparated = false } = {}) {
  const result = spawnSync("git", args, {
    cwd: repoRoot,
    encoding: "utf8",
    windowsHide: true
  });
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "git 命令失败").trim();
    throw new Error(detail);
  }
  if (nulSeparated) {
    return result.stdout.split("\0").filter(Boolean);
  }
  return result.stdout.trim();
}

function normalizeRepoPath(value) {
  return String(value).replaceAll("\\", "/").replace(/^\.\//, "");
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function isSafeExactRepoPath(value) {
  const raw = String(value || "");
  const normalized = raw.replaceAll("\\", "/");
  const segments = normalized.split("/");
  return Boolean(raw)
    && normalized === raw
    && !normalized.startsWith("/")
    && !/^[a-zA-Z]:/.test(normalized)
    && segments.every((segment) => segment && segment !== "." && segment !== "..");
}

const withdrawnHostStateRoot = `.${["co", "dex"].join("")}-cli`;
const withdrawnTrackerName = ["ji", "ra"].join("");
const withdrawnQueryName = ["j", "ql"].join("");
const withdrawnVendorName = ["at", "lassian"].join("");
const withdrawnIssueRecordName = ["de", "fects?"].join("");

const protectedPathPrefixes = [
  "tests/generated/",
  "specs/",
  "test-data/"
];

const protectedExactPaths = new Set([
  ".mcp.json",
  "playwright.config.ts",
  "src/data/testdata.ts",
  "scripts/playwright-agent-guard.mjs",
  "scripts/spec-guard-check.mjs",
  "scripts/manifest-check.mjs",
  "config/test-manifest.json",
  "package.json",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "pnpm-lock.yaml",
  "yarn.lock"
]);

const mvp1ProductionEntrypoints = Object.freeze([
  "scripts/intranet-control-center.mjs"
]);

const mvp1ProductionModulePaths = Object.freeze([
  "scripts/intranet-control-center.mjs",
  "scripts/lib/intranet-managed-process.mjs",
  "scripts/lib/intranet-opencode-generation.mjs",
  "scripts/lib/intranet-opencode-runtime.mjs",
  "scripts/lib/intranet-production-workbench.mjs",
  "scripts/lib/intranet-workbench-http.mjs",
  "scripts/lib/intranet-workbench.mjs"
]);

const mvp1ProductionAssetPaths = Object.freeze([
  "config/intranet-generation-profile.example.json",
  "config/intranet-opencode-supported-combinations.json",
  "config/intranet-opencode/bin/intranet-windows-job-runner.cs",
  "config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex",
  "config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json",
  "config/intranet-opencode/bin/playwright-mcp-launcher.mjs",
  "config/intranet-opencode/opencode.json.template",
  "config/intranet-opencode/prompts/playwright-test-generator.md",
  "config/intranet-opencode/prompts/playwright-test-healer.md",
  "config/intranet-opencode/prompts/playwright-test-planner.md",
  "config/intranet-opencode/seed/manifest.json",
  "config/intranet-opencode/seed/tests/seed.spec.ts",
  "src/data/testData.ts",
  "web/assets/intranet-workbench.css",
  "web/assets/intranet-workbench.js",
  "web/intranet-workbench.html"
]);

const productionExternalModuleAllowlist = new Map([
  [
    "scripts/lib/intranet-opencode-generation.mjs",
    new Set(["playwright/lib/transform/babelBundle"]),
  ],
]);

function forbiddenPathRule(repoPath) {
  const segments = repoPath.toLowerCase().split("/");
  if (
    [".intranet-runtime", ".opencode", ".playwright-mcp", withdrawnHostStateRoot, ".browser-profiles"].includes(segments[0])
    || segments.some((segment) => segment === "runtime" || segment === "tool-state")
  ) {
    return "RUNTIME_OR_TOOL_STATE";
  }
  if (
    segments.some(
      (segment) =>
        segment.startsWith(".env") ||
        segment === "secret" ||
        segment === "secrets" ||
        segment === ".secrets"
    ) ||
    /\.(?:pem|key|pfx|p12)$/i.test(repoPath)
  ) {
    return "SECRET_OR_ENV";
  }
  if (
    segments[0] === "data" ||
    segments.some((segment) => segment === "user-data" || segment === "userdata")
  ) {
    return "USER_DATA";
  }
  if (
    segments.some(
      (segment) =>
        segment === "evidence" ||
        segment === "evidences" ||
        segment.startsWith("evidence-")
    )
  ) {
    return "EVIDENCE";
  }
  if (
    segments.some(
      (segment) =>
        segment === "trace" || segment === "traces" || segment.startsWith("trace-")
    )
  ) {
    return "TRACE";
  }
  if (
    segments.some(
      (segment) =>
        segment === "report" ||
        segment === "reports" ||
        segment.startsWith("report-") ||
        segment === "playwright-report" ||
        segment === "test-results"
    )
  ) {
    return "REPORT_OR_RESULT";
  }
  if (
    segments.some(
      (segment) =>
        segment === "screenshot" ||
        segment === "screenshots" ||
        segment.startsWith("screenshot-")
    )
  ) {
    return "SCREENSHOT";
  }
  if (
    /\.log$/i.test(repoPath) ||
    segments.some(
      (segment) => segment === "log" || segment === "logs" || segment.startsWith("log-")
    )
  ) {
    return "LOG";
  }
  if (
    segments.some(
      (segment) =>
        segment === "auth" ||
        segment === ".auth" ||
        segment.startsWith("auth-") ||
        segment === "storage-state"
    )
  ) {
    return "AUTH_STATE";
  }
  return null;
}

function protectedPathRule(repoPath) {
  const normalized = repoPath.toLowerCase();
  if (protectedExactPaths.has(normalized)) return "PROTECTED_EXACT";
  const prefix = protectedPathPrefixes.find((candidate) => normalized.startsWith(candidate));
  return prefix ? `PROTECTED_PREFIX:${prefix}` : null;
}

function isProductionImplementationPath(repoPath) {
  const normalized = repoPath.toLowerCase();
  return (
    normalized === "config/intranet-generation-profile.example.json" ||
    normalized === "config/intranet-opencode-supported-combinations.json" ||
    normalized.startsWith("config/intranet-opencode/") ||
    normalized === "scripts/control-center.mjs" ||
    normalized === "scripts/intranet-control-center.mjs" ||
    (normalized.startsWith("scripts/lib/") && normalized.endsWith(".mjs")) ||
    (normalized.startsWith("web/") && /\.(?:html|js|css)$/.test(normalized))
  );
}

const domainTextPatterns = [
  {
    rule: "DOMAIN_NAME",
    pattern:
      /\b(?:demo[-_ ]?bank|x[-_ ]?bank|academic[-_ ]?english[-_ ]?courseware|courseware|ielts)\b|学术英语|课件(?:平台|生成)?/iu
  },
  {
    rule: "DOMAIN_FIELD",
    pattern:
      /\b(?:account_?number|accountNumber|balance|beneficiary|deposit|withdrawal?|transfer_?amount|transferAmount|iban|swift|lesson_?plan|lessonPlan|ielts_?band|ieltsBand|vocabulary|course_?topic|courseTopic|worksheet|teacher_?notes|teacherNotes)\b/iu
  },
  {
    rule: "DOMAIN_INTEGRATION",
    pattern: new RegExp(
      `\\b(?:${withdrawnTrackerName}|${withdrawnQueryName}|${withdrawnVendorName}|mock[-_ ]?${withdrawnTrackerName}|${withdrawnIssueRecordName}|${["de", "fect"].join("")}[-_ ]?push)\\b`,
      "iu",
    )
  }
];

const reviewedLegalMaterialPaths = new Set([
  "release/legal/nodejs-24.14.1-LICENSE",
  "release/legal/product-LICENSE",
  "release/legal/winldd-1007-LICENSE",
  "release/legal/winldd-1007-NOTICE",
]);

function normalizeUrlEntities(text) {
  return text
    .replace(/&#(?:(\d+)|x([a-f0-9]+));?/giu, (entity, decimal, hexadecimal) => {
      const codePoint = Number.parseInt(decimal ?? hexadecimal, decimal ? 10 : 16);
      return codePoint >= 0x20 && codePoint <= 0x7e
        ? String.fromCodePoint(codePoint)
        : entity;
    })
    .replace(/&colon;?(?![a-z0-9])/giu, ":")
    .replace(/&sol;?(?![a-z0-9])/giu, "/");
}

function normalizeJsonUrlEscapes(text, repoPath) {
  const normalizedPath = normalizeRepoPath(repoPath).toLowerCase();
  if (!normalizedPath.endsWith(".json") && !normalizedPath.endsWith(".json.template")) {
    return text;
  }
  return text
    .replace(/\\u([a-f0-9]{4})/giu, (escape, hexadecimal) => {
      const codePoint = Number.parseInt(hexadecimal, 16);
      return codePoint >= 0x20 && codePoint <= 0x7e
        ? String.fromCodePoint(codePoint)
        : escape;
    })
    .replace(/\\\//gu, "/");
}

function urlReferencesForLine(text, repoPath = "") {
  const normalizedText = normalizeJsonUrlEscapes(normalizeUrlEntities(text), repoPath);
  const references = new Set(
    normalizedText.match(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'`<>]+/giu) || [],
  );
  for (const networkReference of (
    normalizedText.match(/\b(?:https?|ftps?|wss?):[^\s"'`<>]+/giu) || []
  )) {
    references.add(networkReference);
  }
  for (const fileReference of (
    normalizedText.match(/\bfile:(?:[\\/]+|[a-z]:[\\/])[^\s"'`<>]+/giu) || []
  )) {
    references.add(fileReference);
  }
  for (const protocolRelativeReference of (
    normalizedText.match(/(?<![:/\\])\/\/[^\s"'`<>]+/giu) || []
  )) {
    references.add(protocolRelativeReference);
  }
  for (const escapedNetworkReference of normalizedText.matchAll(
    /(?:\]\(\s*<?|\[[^\]]+\]:\s*|(?:href|src|srcset|action|formaction|poster|data|ping)\s*=\s*["']?|(?:url|fetch|new\s+URL)\(\s*["']?|@import\s+["']|url\s*=\s*)((?:[\\/]|\\+(?:x2f|u0*02f|u\{0*2f\}|0{0,4}2f\s?)){2,}[a-z0-9][^\s"'`<>]*)/giu,
  )) {
    references.add(escapedNetworkReference[1]);
  }
  for (const multiValueReference of normalizedText.matchAll(
    /\b(?:srcset|ping)\s*=\s*["'][^"']*?((?:[\\/]|\\+(?:x2f|u0*02f|u\{0*2f\}|0{0,4}2f\s?)){2,}[a-z0-9][^\s"'`<>]*)/giu,
  )) {
    references.add(multiValueReference[1]);
  }
  return [...references];
}

function stripMarkdownClosingParenthesis(text, url) {
  return url.endsWith(")") && text.includes(`](${url}`) ? url.slice(0, -1) : url;
}

function hasNestedUrlReference(candidate) {
  const authorityStart = candidate.indexOf("://") + 3;
  if (authorityStart < 3) return false;
  const boundaryOffset = candidate.slice(authorityStart).search(/[/?#]/u);
  if (boundaryOffset < 0) return false;
  const tail = candidate.slice(authorityStart + boundaryOffset);
  return tail.includes("%") || urlReferencesForLine(tail).length > 0;
}

function isFullyDynamicAuthorityReference({ text, url }) {
  const candidate = stripMarkdownClosingParenthesis(text, url);
  return (
    /^https?:\/\/\$\{[a-z_][a-z0-9_.]*\}(?::\$\{[a-z_][a-z0-9_.]*\})?(?:\/[^\s"'`<>]*)?$/iu.test(
      candidate,
    ) && !hasNestedUrlReference(candidate)
  );
}

function isExactLoopbackHttpReference({ text, url }) {
  const candidate = stripMarkdownClosingParenthesis(text, url);
  if (!/^https?:\/\/(?:127\.0\.0\.1|localhost)(?=[:/]|$)/iu.test(candidate)) {
    return false;
  }
  try {
    const parsed = new URL(candidate);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.username === "" &&
      parsed.password === "" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") &&
      !hasNestedUrlReference(candidate)
    );
  } catch {
    return false;
  }
}

function domainRulesForLine(text, repoPath) {
  if (reviewedLegalMaterialPaths.has(normalizeRepoPath(repoPath))) return [];
  const rules = new Set();
  for (const { rule, pattern } of domainTextPatterns) {
    if (pattern.test(text)) rules.add(rule);
  }

  const urls = urlReferencesForLine(text, repoPath);
  if (
    urls.some(
      (url) =>
        !isFullyDynamicAuthorityReference({ text, url }) &&
        !isExactLoopbackHttpReference({ text, url }) &&
        !isExactOpenCodeSchemaMetadata({ repoPath, text, url }) &&
        !isExactOpenCodeGoDocumentationReference({ repoPath, text, url })
    )
  ) {
    rules.add("EXTERNAL_URL");
  }

  if (
    /[\w.+-]+@[a-z0-9.-]+\.[a-z]{2,}/iu.test(text) ||
    /\b(?:username|userName|password|account(?:Id|Name)?|apiKey|token)\s*[:=]\s*["'`](?!\$\{)[^"'`\r\n]+/u.test(
      text
    )
  ) {
    rules.add("ACCOUNT_LITERAL");
  }
  if (
    /\b(?:sk-[a-z0-9_-]{20,}|gh[pousr]_[a-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/iu.test(text)
    || /-----BEGIN [A-Z ]*PRIVATE KEY-----/u.test(text)
  ) {
    rules.add("SECRET_LITERAL");
  }
  return [...rules].sort((left, right) => left.localeCompare(right, "en"));
}

function isExactOpenCodeSchemaMetadata({ repoPath, text, url }) {
  return (
    normalizeRepoPath(repoPath).toLowerCase() ===
      "config/intranet-opencode/opencode.json.template" &&
    url === "https://opencode.ai/config.json" &&
    /^\s*"\$schema"\s*:\s*"https:\/\/opencode\.ai\/config\.json"\s*,?\s*$/u.test(text)
  );
}

function isExactOpenCodeGoDocumentationReference({ repoPath, text, url }) {
  const exactUrl = "https://opencode.ai/docs/go/";
  const isExactMarkdownTarget =
    url === `${exactUrl})` && text.includes(`](${exactUrl})`);
  return (
    normalizeRepoPath(repoPath) === "release/docs/USER-GUIDE.zh-CN.md" &&
    isExactMarkdownTarget
  );
}

function collectChangedPaths(repoRoot, baseCommit, headCommit) {
  const sensitiveIgnoredPathspecs = [
    ":(glob).env*",
    ":(glob)**/.env*",
    ":(glob)secret/**",
    ":(glob)secrets/**",
    ":(glob)**/secrets/**",
    ":(glob)**/*.pem",
    ":(glob)**/*.key",
    ":(glob)**/*.pfx",
    ":(glob)**/*.p12",
    ":(glob)data/**",
    ":(glob)user-data/**",
    ":(glob)**/user-data/**",
    ":(glob)evidence/**",
    ":(glob)evidences/**",
    ":(glob)evidence-*/**",
    ":(glob)trace/**",
    ":(glob)traces/**",
    ":(glob)trace-*/**",
    ":(glob)report/**",
    ":(glob)reports/**",
    ":(glob)report-*/**",
    ":(glob)playwright-report/**",
    ":(glob)test-results/**",
    ":(glob)screenshot/**",
    ":(glob)screenshots/**",
    ":(glob)screenshot-*/**",
    ":(glob)logs/**",
    ":(glob)log/**",
    ":(glob)log-*/**",
    ":(glob)**/*.log",
    ":(glob)auth/**",
    ":(glob).auth/**",
    ":(glob)auth-*/**",
    ":(glob).intranet-runtime/**",
    ":(glob).opencode/**",
    ":(glob).playwright-mcp/**",
    `:(glob)${withdrawnHostStateRoot}/**`,
    ":(glob).browser-profiles/**"
  ];
  const groups = [
    runGit(repoRoot, ["diff", "--name-only", "-z", `${baseCommit}...${headCommit}`, "--"], {
      nulSeparated: true
    }),
    runGit(repoRoot, ["diff", "--name-only", "-z", "--"], { nulSeparated: true }),
    runGit(repoRoot, ["diff", "--cached", "--name-only", "-z", "--"], {
      nulSeparated: true
    }),
    runGit(repoRoot, ["ls-files", "--others", "--exclude-standard", "-z"], {
      nulSeparated: true
    }),
    runGit(
      repoRoot,
      [
        "ls-files",
        "--others",
        "--ignored",
        "--exclude-standard",
        "-z",
        "--",
        ...sensitiveIgnoredPathspecs
      ],
      {
        nulSeparated: true
      }
    )
  ];

  return [...new Set(groups.flat().map(normalizeRepoPath))].sort((left, right) =>
    left.localeCompare(right, "en")
  );
}

function addViolation(violations, code, detail) {
  violations.push({ code, detail });
}

function validateAllowlist(allowlist, violations) {
  if (allowlist?.schemaVersion !== 1) {
    addViolation(violations, "ALLOWLIST_SCHEMA_INVALID", "schemaVersion 必须为 1");
  }
  for (const field of [
    "milestone",
    "expectedBranch",
    "baseCommit",
    "allowedChangedPaths",
    "productionScanPaths",
    "productionEntrypoints",
    "productionModulePaths",
    "productionAssetPaths",
    "productionDependencyDigest"
  ]) {
    if (allowlist?.[field] === undefined) {
      addViolation(violations, "ALLOWLIST_FIELD_MISSING", `field=${field}`);
    }
  }
  for (const [field, values] of [
    ["allowedChangedPaths", allowlist?.allowedChangedPaths],
    ["productionScanPaths", allowlist?.productionScanPaths],
    ["productionEntrypoints", allowlist?.productionEntrypoints],
    ["productionModulePaths", allowlist?.productionModulePaths],
    ["productionAssetPaths", allowlist?.productionAssetPaths]
  ]) {
    if (!Array.isArray(values)) {
      addViolation(violations, "ALLOWLIST_FIELD_INVALID", `field=${field}`);
      continue;
    }
    for (const value of values) {
      if (typeof value !== "string" || value.length === 0 || /[*?{}[\]]/.test(value)) {
        addViolation(
          violations,
          "ALLOWLIST_PATH_NOT_EXACT",
          `field=${field};path=${String(value)}`
        );
      }
      if (typeof value === "string" && !isSafeExactRepoPath(value)) {
        addViolation(
          violations,
          "ALLOWLIST_PATH_OUTSIDE_REPO",
          `field=${field};path=${value}`
        );
      }
    }
    if (Array.isArray(values) && new Set(values).size !== values.length) {
      addViolation(violations, "ALLOWLIST_PATH_DUPLICATE", `field=${field}`);
    }
  }
  if (!/^[a-f0-9]{64}$/.test(String(allowlist?.productionDependencyDigest || ""))) {
    addViolation(
      violations,
      "ALLOWLIST_FIELD_INVALID",
      "field=productionDependencyDigest"
    );
  }
  if (allowlist?.milestone === "MVP1") {
    for (const [field, expected] of [
      ["productionEntrypoints", mvp1ProductionEntrypoints],
      ["productionModulePaths", mvp1ProductionModulePaths],
      ["productionAssetPaths", mvp1ProductionAssetPaths]
    ]) {
      const actual = Array.isArray(allowlist[field])
        ? [...allowlist[field]].sort((left, right) => left.localeCompare(right, "en"))
        : [];
      const normalizedExpected = [...expected].sort((left, right) => left.localeCompare(right, "en"));
      if (canonicalJson(actual) !== canonicalJson(normalizedExpected)) {
        addViolation(violations, "MVP1_PRODUCTION_CLOSURE_DRIFT", `field=${field}`);
      }
    }
  }
}

function scriptKindFor(repoPath) {
  if (/\.tsx$/i.test(repoPath)) return ts.ScriptKind.TSX;
  if (/\.ts$/i.test(repoPath)) return ts.ScriptKind.TS;
  if (/\.jsx$/i.test(repoPath)) return ts.ScriptKind.JSX;
  return ts.ScriptKind.JS;
}

function maskReviewedDomainDetectorRegexLiterals(source, repoPath) {
  if (normalizeRepoPath(repoPath) !== "scripts/intranet-release-purity.mjs") return source;
  const sourceFile = ts.createSourceFile(
    repoPath,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(repoPath)
  );
  const reviewedFunctions = new Map([
    ["hasDomainPath", {
      parameterName: "entry",
      testArgumentName: "identity",
      identityProperties: ["path", "sourceId"]
    }],
    ["hasDomainContent", {
      parameterName: "content",
      testArgumentName: "content",
      identityProperties: []
    }]
  ]);
  const spans = [];

  for (const [functionName, contract] of reviewedFunctions) {
    const declarations = sourceFile.statements.filter(
      (statement) =>
        ts.isFunctionDeclaration(statement) &&
        statement.name?.text === functionName
    );
    if (declarations.length !== 1) continue;
    const declaration = declarations[0];
    if (
      !declaration.body ||
      declaration.parameters.length !== 1 ||
      !ts.isIdentifier(declaration.parameters[0].name) ||
      declaration.parameters[0].name.text !== contract.parameterName
    ) {
      continue;
    }
    if (contract.identityProperties.length > 0) {
      const identityDeclarations = declaration.body.statements
        .filter(ts.isVariableStatement)
        .flatMap((statement) => [...statement.declarationList.declarations])
        .filter((item) => ts.isIdentifier(item.name) && item.name.text === contract.testArgumentName);
      if (identityDeclarations.length !== 1 || !identityDeclarations[0].initializer) continue;
      const referencedProperties = new Set();
      const collectReferences = (node) => {
        if (
          ts.isPropertyAccessExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === contract.parameterName
        ) {
          referencedProperties.add(node.name.text);
        }
        ts.forEachChild(node, collectReferences);
      };
      collectReferences(identityDeclarations[0].initializer);
      if (!contract.identityProperties.every((name) => referencedProperties.has(name))) continue;
    }
    for (const statement of declaration.body.statements) {
      if (!ts.isReturnStatement(statement) || !statement.expression) continue;
      const visit = (node) => {
        if (
          ts.isCallExpression(node) &&
          node.arguments.length === 1 &&
          ts.isIdentifier(node.arguments[0]) &&
          node.arguments[0].text === contract.testArgumentName &&
          ts.isPropertyAccessExpression(node.expression) &&
          node.expression.name.text === "test" &&
          node.expression.expression.kind === ts.SyntaxKind.RegularExpressionLiteral
        ) {
          spans.push([
            node.expression.expression.getStart(sourceFile),
            node.expression.expression.end
          ]);
        }
        ts.forEachChild(node, visit);
      };
      visit(statement.expression);
    }
  }

  if (spans.length === 0) return source;
  const masked = source.split("");
  for (const [start, end] of spans) {
    for (let index = start; index < end; index += 1) {
      if (masked[index] !== "\r" && masked[index] !== "\n") masked[index] = " ";
    }
  }
  return masked.join("");
}

function moduleSpecifiers(source, repoPath) {
  const file = ts.createSourceFile(
    repoPath,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(repoPath)
  );
  const result = [];
  const add = (node) => {
    if (node && ts.isStringLiteralLike(node)) result.push(node.text);
  };
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      add(node.moduleSpecifier);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1
    ) {
      add(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return [...new Set(result)].sort((left, right) => left.localeCompare(right, "en"));
}

function resolveProductionModule(importer, specifier) {
  if (specifier.startsWith("node:")) return { kind: "builtin" };
  if (!specifier.startsWith(".")) return { kind: "external", specifier };
  if (/[?#]/.test(specifier) || specifier.includes("\\")) {
    return { kind: "invalid", specifier };
  }
  const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier));
  if (!isSafeExactRepoPath(resolved)) return { kind: "invalid", specifier };
  return { kind: "local", path: resolved };
}

async function verifyProductionDependencies({ repoRoot, allowlist, productionScanPaths, violations }) {
  const entrypoints = [...new Set(allowlist.productionEntrypoints || [])].sort((left, right) =>
    left.localeCompare(right, "en")
  );
  const modulePaths = new Set((allowlist.productionModulePaths || []).map(normalizeRepoPath));
  const assetPaths = new Set((allowlist.productionAssetPaths || []).map(normalizeRepoPath));
  const dependencyPaths = [...new Set([...modulePaths, ...assetPaths])].sort((left, right) =>
    left.localeCompare(right, "en")
  );

  if (entrypoints.length === 0) {
    addViolation(violations, "PRODUCTION_ENTRYPOINT_MISSING", "entrypoints=0");
  }
  for (const entrypoint of entrypoints) {
    if (!modulePaths.has(entrypoint)) {
      addViolation(violations, "PRODUCTION_ENTRYPOINT_NOT_MODULE", `path=${entrypoint}`);
    }
  }
  for (const modulePath of modulePaths) {
    if (assetPaths.has(modulePath)) {
      addViolation(violations, "PRODUCTION_DEPENDENCY_KIND_CONFLICT", `path=${modulePath}`);
    }
  }
  for (const dependencyPath of dependencyPaths) {
    if (!productionScanPaths.has(dependencyPath)) {
      addViolation(violations, "PRODUCTION_DEPENDENCY_NOT_SCANNED", `path=${dependencyPath}`);
    }
    const forbiddenRule = forbiddenPathRule(dependencyPath);
    if (forbiddenRule) {
      addViolation(
        violations,
        "PRODUCTION_DEPENDENCY_FORBIDDEN",
        `rule=${forbiddenRule};path=${dependencyPath}`
      );
    }
    const protectionRule = protectedPathRule(dependencyPath);
    const immutableLoaderException = dependencyPath === "src/data/testData.ts"
      && assetPaths.has(dependencyPath)
      && !modulePaths.has(dependencyPath);
    if (protectionRule && !immutableLoaderException) {
      addViolation(
        violations,
        "PRODUCTION_DEPENDENCY_PROTECTED",
        `rule=${protectionRule};path=${dependencyPath}`
      );
    }
  }

  const visited = new Set();
  const queue = [...entrypoints];
  while (queue.length > 0) {
    const importer = queue.shift();
    if (visited.has(importer) || !modulePaths.has(importer)) continue;
    visited.add(importer);
    let source;
    try {
      source = await readFile(path.join(repoRoot, ...importer.split("/")), "utf8");
    } catch (error) {
      addViolation(
        violations,
        "PRODUCTION_MODULE_UNREADABLE",
        `path=${importer};reason=${error?.code || "READ_FAILED"}`
      );
      continue;
    }
    for (const specifier of moduleSpecifiers(source, importer)) {
      const resolved = resolveProductionModule(importer, specifier);
      if (resolved.kind === "builtin") continue;
      if (resolved.kind === "external") {
        if (productionExternalModuleAllowlist.get(importer)?.has(resolved.specifier)) continue;
        addViolation(
          violations,
          "PRODUCTION_EXTERNAL_MODULE_FORBIDDEN",
          `importer=${importer};specifier=${resolved.specifier}`
        );
        continue;
      }
      if (resolved.kind === "invalid") {
        addViolation(
          violations,
          "PRODUCTION_MODULE_SPECIFIER_INVALID",
          `importer=${importer};specifier=${resolved.specifier}`
        );
        continue;
      }
      if (!modulePaths.has(resolved.path)) {
        addViolation(
          violations,
          "PRODUCTION_MODULE_UNDECLARED",
          `importer=${importer};path=${resolved.path}`
        );
        continue;
      }
      if (!visited.has(resolved.path)) queue.push(resolved.path);
    }
  }
  for (const modulePath of [...modulePaths].sort((left, right) => left.localeCompare(right, "en"))) {
    if (!visited.has(modulePath)) {
      addViolation(violations, "PRODUCTION_MODULE_UNREACHABLE", `path=${modulePath}`);
    }
  }

  const digestEntries = [];
  for (const dependencyPath of dependencyPaths) {
    try {
      const bytes = await readFile(path.join(repoRoot, ...dependencyPath.split("/")));
      digestEntries.push({ path: dependencyPath, sha256: sha256(bytes) });
    } catch (error) {
      addViolation(
        violations,
        "PRODUCTION_DEPENDENCY_UNREADABLE",
        `path=${dependencyPath};reason=${error?.code || "READ_FAILED"}`
      );
    }
  }
  const actualDigest = sha256(canonicalJson(digestEntries));
  if (actualDigest !== allowlist.productionDependencyDigest) {
    addViolation(
      violations,
      "PRODUCTION_DEPENDENCY_DIGEST_MISMATCH",
      `expected=${allowlist.productionDependencyDigest || "MISSING"};actual=${actualDigest}`
    );
  }
  return actualDigest;
}

function formatResult({
  allowlist,
  branch,
  headCommit,
  changedPaths,
  scannedLineCount,
  productionDependencyDigest,
  violations
}) {
  const sortedViolations = [...violations].sort((left, right) => {
    const codeOrder = left.code.localeCompare(right.code, "en");
    return codeOrder || left.detail.localeCompare(right.detail, "en");
  });
  const status = sortedViolations.length === 0 ? "PASS" : "FAIL";
  const lines = [
    `INTRA_SOURCE_CLOSURE=${status}`,
    `MILESTONE=${allowlist?.milestone || "UNKNOWN"}`,
    `BASE_COMMIT=${allowlist?.baseCommit || "UNKNOWN"}`,
    `HEAD_COMMIT=${headCommit || "UNKNOWN"}`,
    `BRANCH=${branch || "UNKNOWN"}`,
    `CHANGED_COUNT=${changedPaths.length}`,
    `SCANNED_PRODUCTION_LINE_COUNT=${scannedLineCount}`,
    `PRODUCTION_DEPENDENCY_DIGEST=${productionDependencyDigest || "UNKNOWN"}`,
    `VIOLATION_COUNT=${sortedViolations.length}`
  ];
  sortedViolations.forEach((violation, index) => {
    lines.push(
      `VIOLATION[${String(index + 1).padStart(3, "0")}]=${violation.code}|${violation.detail}`
    );
  });
  return { status, output: `${lines.join("\n")}\n` };
}

export async function runSourceClosureCheck({ repoRoot, allowlistPath }) {
  const violations = [];
  const allowlist = JSON.parse(await readFile(allowlistPath, "utf8"));
  validateAllowlist(allowlist, violations);

  const branch = runGit(repoRoot, ["branch", "--show-current"]);
  const headCommit = runGit(repoRoot, ["rev-parse", "HEAD"]);
  const changedPaths = collectChangedPaths(repoRoot, allowlist.baseCommit, headCommit);

  if (branch !== allowlist.expectedBranch) {
    addViolation(
      violations,
      "BRANCH_MISMATCH",
      `expected=${allowlist.expectedBranch};actual=${branch || "DETACHED"}`
    );
  }
  if (headCommit !== allowlist.baseCommit) {
    addViolation(
      violations,
      "BASE_COMMIT_MISMATCH",
      `expected=${allowlist.baseCommit};actual=${headCommit}`
    );
  }

  const allowedPaths = new Set(
    (allowlist.allowedChangedPaths || []).map((value) => normalizeRepoPath(value))
  );
  const productionScanPaths = new Set(
    (allowlist.productionScanPaths || []).map((value) => normalizeRepoPath(value))
  );
  for (const allowedPath of allowedPaths) {
    if (isProductionImplementationPath(allowedPath) && !productionScanPaths.has(allowedPath)) {
      addViolation(
        violations,
        "PRODUCTION_SCAN_PATH_MISSING",
        `path=${allowedPath}`
      );
    }
  }
  for (const changedPath of changedPaths) {
    if (!allowedPaths.has(changedPath)) {
      addViolation(violations, "CHANGED_PATH_NOT_ALLOWED", `path=${changedPath}`);
    }
    const forbiddenRule = forbiddenPathRule(changedPath);
    if (forbiddenRule) {
      addViolation(
        violations,
        "FORBIDDEN_PATH",
        `rule=${forbiddenRule};path=${changedPath}`
      );
    }
    const protectionRule = protectedPathRule(changedPath);
    if (protectionRule) {
      addViolation(
        violations,
        "PROTECTED_PATH",
        `rule=${protectionRule};path=${changedPath}`
      );
    }
  }

  const productionDependencyDigest = await verifyProductionDependencies({
    repoRoot,
    allowlist,
    productionScanPaths,
    violations
  });

  let scannedLineCount = 0;
  for (const productionPath of [...productionScanPaths].sort((left, right) =>
    left.localeCompare(right, "en")
  )) {
    try {
      const content = await readFile(path.join(repoRoot, ...productionPath.split("/")), "utf8");
      const lines = maskReviewedDomainDetectorRegexLiterals(content, productionPath)
        .split(/\r?\n/)
        .map((text, index) => ({ line: index + 1, text }));
      scannedLineCount += lines.length;
      for (const sourceLine of lines) {
        for (const rule of domainRulesForLine(sourceLine.text, productionPath)) {
          addViolation(
            violations,
            "DOMAIN_BINDING",
            `rule=${rule};path=${productionPath};line=${sourceLine.line}`
          );
        }
      }
    } catch (error) {
      addViolation(
        violations,
        "PRODUCTION_FILE_UNREADABLE",
        `path=${productionPath};reason=${error?.code || "READ_FAILED"}`
      );
    }
  }

  return formatResult({
    allowlist,
    branch,
    headCommit,
    changedPaths,
    scannedLineCount,
    productionDependencyDigest,
    violations
  });
}

async function main() {
  let parsed;
  try {
    parsed = parseArguments(process.argv.slice(2));
    const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(parsed["repo-root"] || path.join(scriptDirectory, ".."));
    const allowlistPath = path.resolve(
      parsed.allowlist || path.join(repoRoot, "config", "intranet-source-allowlist.json")
    );
    const result = await runSourceClosureCheck({ repoRoot, allowlistPath });
    process.stdout.write(result.output);
    if (result.status !== "PASS") process.exitCode = 1;
  } catch (error) {
    process.stdout.write(
      `INTRA_SOURCE_CLOSURE=FAIL\nMILESTONE=UNKNOWN\nCHANGED_COUNT=0\nVIOLATION_COUNT=1\nVIOLATION[001]=CHECK_FAILED|${String(error?.message || error).replaceAll("\n", " ")}\n`
    );
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
