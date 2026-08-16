import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";

const RECEIPT_SCHEMA = "intranet-release-purity-receipt.v1";
const VENDOR_EXCEPTION_MANIFEST_URL = new URL(
  "../release/vendor-exceptions.json",
  import.meta.url,
);
const EXPECTED_VENDOR_EXCEPTION_MANIFEST = Object.freeze({
  schemaVersion: "intranet-vendor-exceptions.v1",
  declaration:
    "Reviewed upstream vendor text only; this manifest does not declare or enable a product host capability.",
  package: {
    name: "playwright",
    version: "1.61.0",
    releaseInputId: "runtime-playwright",
    treeDigest: {
      algorithm: "SHA-256",
      scope: "canonical-unpacked-tree-v1",
      value: "a9a2509d8c9a3e2dd3d1ded24ac8804456794cdd748e14f0188aecc40f6b942d",
    },
  },
  exceptions: [
    {
      term: "Codex",
      match: "whole-word",
      path: "node_modules/playwright/lib/agents/generateAgents.js",
      role: "runtime-npm-package",
      sourceId: "runtime-playwright:lib/agents/generateAgents.js",
      size: 16958,
      sha256: "3bae7bde1d05c0fbaaa1a82ce7a39732ff52904de575fe88e69c391a6c41478e",
      count: 6,
    },
    {
      term: "Codex",
      match: "whole-word",
      path: "node_modules/playwright/lib/program.js",
      role: "runtime-npm-package",
      sourceId: "runtime-playwright:lib/program.js",
      size: 13581,
      sha256: "2fcbb3f041bd810ffe66fdb5f1253179c31311e2acbf716a0f254b6f683a5e0d",
      count: 2,
    },
  ],
});
const ALLOWED_ROLES = new Set([
  "aggregate-notice",
  "configuration-template",
  "dependency-manifest",
  "lifecycle-bootstrap",
  "operator-doc",
  "product-asset",
  "product-entry",
  "product-license",
  "product-module",
  "runtime-browser",
  "runtime-node",
  "runtime-npm-package",
  "runtime-package-manifest",
  "sbom",
  "third-party-license-supplement",
]);
const WINDOWS_FORBIDDEN_PATH_CHARACTER_PATTERN = /[\p{Cc}<>:"|?*\\]/u;
const WINDOWS_DEVICE_SEGMENT_PATTERN = /^(?:aux|clock\$|com[1-9]|con|conin\$|conout\$|lpt[1-9]|nul|prn)(?:\..*)?$/iu;
const THIRD_PARTY_RUNTIME_ROLES = new Set([
  "runtime-browser",
  "runtime-node",
  "runtime-npm-package",
]);
const LEGAL_TEXT_ROLES = new Set([
  "aggregate-notice",
  "product-license",
  "third-party-license-supplement",
]);
const IMPORT_SCANNED_ROLES = new Set([
  "lifecycle-bootstrap",
  "product-entry",
  "product-module",
]);
const NODE_BUILTINS = new Set(builtinModules.map((specifier) => specifier.replace(/^node:/u, "")));
const ROUTE_SCANNED_ROLES = new Set([
  "lifecycle-bootstrap",
  "product-asset",
  "product-entry",
  "product-module",
]);
const ROUTE_METHOD_NAMES = new Set(["delete", "get", "patch", "post", "put", "route", "use"]);
const ALLOWED_ROUTE_LITERALS = new Set([
  "/api/intranet",
  "/api/server/health",
  "/api/server/stop",
  "/assets/intranet-workbench.css",
  "/assets/intranet-workbench.js",
  "/intranet",
]);

export class IntranetReleasePurityError extends Error {
  constructor(violations) {
    super("Release payload failed the purity contract.");
    this.name = "IntranetReleasePurityError";
    this.code = "RELEASE_PURITY_REJECTED";
    this.violations = Object.freeze([...new Map(violations.map((violation) => [
      `${violation.code}\0${violation.entryId}`,
      Object.freeze({ ...violation }),
    ])).values()]
      .sort((left, right) => left.code.localeCompare(right.code, "en")
        || left.entryId.localeCompare(right.entryId, "en")));
  }
}

export function verifyIntranetReleasePurity(entries) {
  const normalizedEntries = validateEntries(entries);
  const vendorExceptionManifest = readVendorExceptionManifest();
  const violations = normalizedEntries.flatMap((entry) => {
    const code = structuralViolationCode(entry);
    return code ? [{ code, entryId: entryIdentity(entry) }] : [];
  });
  if (violations.length > 0) throw new IntranetReleasePurityError(violations);
  const runtimeDomainViolations = scanRuntimeDomainContent(normalizedEntries);
  if (runtimeDomainViolations.length > 0) {
    throw new IntranetReleasePurityError(runtimeDomainViolations);
  }
  const vendorExceptionRequired = requiresVendorExceptionManifest(normalizedEntries);
  if (!vendorExceptionManifest) {
    throw new IntranetReleasePurityError([{
      code: "VENDOR_EXCEPTION_MANIFEST_INVALID",
      entryId: "0000000000000000",
    }]);
  }
  if (vendorExceptionRequired
    && !hasExactVendorManifestPayloadEntry(normalizedEntries, vendorExceptionManifest)) {
    throw new IntranetReleasePurityError([{
      code: "VENDOR_EXCEPTION_PAYLOAD_ENTRY_MISSING",
      entryId: "0000000000000000",
    }]);
  }
  if (vendorExceptionRequired
    && !hasExactVendorRuntimeBinding(normalizedEntries, vendorExceptionManifest)) {
    throw new IntranetReleasePurityError([{
      code: "VENDOR_EXCEPTION_RUNTIME_BINDING_INVALID",
      entryId: "0000000000000000",
    }]);
  }
  const contentViolations = scanProductContent(normalizedEntries, vendorExceptionManifest);
  if (contentViolations.length > 0) throw new IntranetReleasePurityError(contentViolations);
  const configurationViolations = verifyConfigurationLiterals(normalizedEntries);
  if (configurationViolations.length > 0) {
    throw new IntranetReleasePurityError(configurationViolations);
  }
  const importViolations = verifyProductImports(normalizedEntries);
  if (importViolations.length > 0) throw new IntranetReleasePurityError(importViolations);
  const routeViolations = verifyProductRoutes(normalizedEntries);
  if (routeViolations.length > 0) throw new IntranetReleasePurityError(routeViolations);
  const closure = normalizedEntries
    .map((entry) => ({
      path: entry.path,
      sha256: sha256(entry.bytes),
      size: entry.bytes.length,
      role: entry.role,
      sourceId: entry.sourceId,
    }))
    .sort((left, right) => Buffer.compare(Buffer.from(left.path), Buffer.from(right.path)));
  const roleCounts = Object.freeze(Object.fromEntries(
    [...new Set(closure.map((entry) => entry.role))]
      .sort((left, right) => left.localeCompare(right, "en"))
      .map((role) => [role, closure.filter((entry) => entry.role === role).length]),
  ));
  return Object.freeze({
    schemaVersion: RECEIPT_SCHEMA,
    status: "PASS",
    entryCount: closure.length,
    totalBytes: closure.reduce((total, entry) => total + entry.size, 0),
    roleCounts,
    payloadDigest: sha256(Buffer.from(JSON.stringify(closure), "utf8")),
    exceptionCount: Array.isArray(vendorExceptionManifest?.exceptions)
      ? vendorExceptionManifest.exceptions.length
      : 0,
    vendorExceptionDigest: vendorExceptionManifest
      ? sha256(Buffer.from(canonicalJson(vendorExceptionManifest), "utf8"))
      : null,
  });
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort((left, right) => left.localeCompare(right, "en"))
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function entryIdentity(entry) {
  return sha256(Buffer.from(JSON.stringify([
    typeof entry?.path === "string" ? entry.path : "<invalid-path>",
    typeof entry?.role === "string" ? entry.role : "<invalid-role>",
    typeof entry?.sourceId === "string" ? entry.sourceId : "<invalid-source-id>",
  ]), "utf8")).slice(0, 16);
}

function validateEntries(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new IntranetReleasePurityError([{
      code: "ENTRY_SET_INVALID",
      entryId: "0000000000000000",
    }]);
  }
  const normalized = [];
  const violations = [];
  const seenPaths = new Set();
  for (const entry of entries) {
    const entryId = entryIdentity(entry);
    if (!entry || typeof entry !== "object" || !isSafePayloadPath(entry.path)) {
      violations.push({ code: "ENTRY_PATH_INVALID", entryId });
      continue;
    }
    if (!(entry.bytes instanceof Uint8Array)) {
      violations.push({ code: "ENTRY_BYTES_INVALID", entryId });
      continue;
    }
    if (!ALLOWED_ROLES.has(entry.role)) {
      violations.push({ code: "ENTRY_ROLE_INVALID", entryId });
      continue;
    }
    if (!isSafeSourceId(entry.sourceId)) {
      violations.push({ code: "ENTRY_SOURCE_ID_INVALID", entryId });
      continue;
    }
    const pathKey = entry.path.normalize("NFC").toLowerCase();
    if (seenPaths.has(pathKey)) {
      violations.push({ code: "ENTRY_PATH_DUPLICATE", entryId });
      continue;
    }
    seenPaths.add(pathKey);
    normalized.push(Object.freeze({
      path: entry.path,
      bytes: Buffer.from(entry.bytes.buffer, entry.bytes.byteOffset, entry.bytes.byteLength),
      role: entry.role,
      sourceId: entry.sourceId,
    }));
  }
  if (violations.length > 0) throw new IntranetReleasePurityError(violations);
  return normalized;
}

function isSafePayloadPath(value) {
  if (typeof value !== "string"
    || value.length === 0
    || value !== value.normalize("NFC")
    || Buffer.byteLength(value, "utf8") > 4096
    || value.startsWith("/")
    || value.endsWith("/")
    || WINDOWS_FORBIDDEN_PATH_CHARACTER_PATTERN.test(value)) {
    return false;
  }
  const segments = value.split("/");
  return segments.every((segment) => segment.length > 0
    && segment !== "."
    && segment !== ".."
    && Buffer.byteLength(segment, "utf8") <= 255
    && !/[. ]$/u.test(segment)
    && !WINDOWS_DEVICE_SEGMENT_PATTERN.test(segment));
}

function isSafeSourceId(value) {
  return typeof value === "string"
    && value.length > 0
    && value.length <= 4096
    && value === value.normalize("NFC")
    && !/[\p{Cc}\\]/u.test(value);
}

function isForbiddenOpenCodePayload(entry) {
  const path = String(entry.path || "").toLowerCase();
  const sourceId = String(entry.sourceId || "").toLowerCase();
  return /(?:^|\/)opencode(?:\.exe|\.com|\.cmd|\.bat|\.ps1|\.sh)?$/u.test(path)
    || /(?:^|\/)node_modules\/(?:@opencode[^/]*\/[^/]+|@[^/]+\/opencode[^/]*|opencode[^/]*)(?:\/|$)/u
      .test(path)
    || /(?:^|[-_/:.])opencode[-_/:.](?:auth|state|session|credentials?|package|binary|executable)(?:[-_/:.]|$)/u
      .test(`${path}\n${sourceId}`);
}

function structuralViolationCode(entry) {
  if (isForbiddenOpenCodePayload(entry)) return "OPENCODE_PAYLOAD_FORBIDDEN";
  if (hasRoleInvariantResiduePath(entry)) return "RESIDUE_PATH_FORBIDDEN";
  const scopeViolation = roleScopeViolation(entry);
  if (scopeViolation) return scopeViolation;
  if (THIRD_PARTY_RUNTIME_ROLES.has(entry.role)) return null;
  if (hasResiduePath(entry)) return "RESIDUE_PATH_FORBIDDEN";
  if (hasDomainPath(entry)) return "DOMAIN_PATH_FORBIDDEN";
  return null;
}

function isExactSelfVerifierEntry(entry) {
  return entry.path === "scripts/intranet-release-purity.mjs"
    && entry.role === "lifecycle-bootstrap"
    && entry.sourceId === "release-purity-verifier";
}

function isExactWindowsJobRunnerBinaryEntry(entry) {
  return entry.path === "config/intranet-opencode/bin/intranet-windows-job-runner.exe"
    && entry.role === "product-asset"
    && entry.sourceId === "asset-windows-job-runner-binary";
}

function hasResiduePath(entry) {
  const path = String(entry.path || "").toLowerCase();
  const sourceId = String(entry.sourceId || "").toLowerCase();
  const segments = path.split("/");
  if (hasRoleInvariantResiduePath(entry)) return true;
  if (new Set(["node_modules", "runtime"]).has(segments[0])) return true;
  if (new Set(["data", "tmp", "temp", "var"]).has(segments[0])) return true;
  if (segments.some((segment) => /^(?:backups?|logs?|playwright-report|reports?|screenshots?|test-results|traces?|videos?)$/u.test(segment))) {
    return true;
  }
  if (/(?:^|[-_/:.])(?:auth-state|runtime-state|secret-state|storage-state|user-data|playwright-report|test-results|run-report)(?:[-_/:.]|$)/u.test(`${path}\n${sourceId}`)) {
    return true;
  }
  return false;
}

function hasRoleInvariantResiduePath(entry) {
  const path = String(entry.path || "").toLowerCase();
  const segments = path.split("/");
  if (segments.some((segment) => /^(?:\.env(?:\..+)?|\.npmrc|\.yarnrc|\.intranet-runtime|auth|credentials?|secrets?|sessions?|user-data|users)$/u.test(segment))) {
    return true;
  }
  if (segments.some((segment) => /^(?:auth-state|runtime-state|secret-state|storage-state)(?:\.(?:db|json|sqlite))?$/u.test(segment))) {
    return true;
  }
  return /(?:\.har|\.log|\.trace\.zip|\.last-run\.json)$/u.test(path);
}

function hasDomainPath(entry) {
  const identity = `${String(entry.path || "")}\n${String(entry.sourceId || "")}`.toLowerCase();
  return /(?:^|[\s/_.:-])(?:academic[-_ ]english|atlassian|courseware|defects?|demobank|demos?|jira|jql|mock(?:[-_ ]?jira)?)(?:$|[\s/_.:-])/u
    .test(identity)
    || /(?:学术英语|课件)/u.test(identity);
}

function roleScopeViolation(entry) {
  if (entry.role === "runtime-node") {
    return entry.path === "runtime/node/node.exe" && /^[a-z0-9](?:[a-z0-9._-]{0,126}[a-z0-9])?$/u.test(entry.sourceId)
      ? null
      : "RUNTIME_ROLE_SCOPE_INVALID";
  }
  if (entry.role === "runtime-npm-package") {
    const pathPrefixes = [
      "node_modules/@playwright/test/",
      "node_modules/playwright-core/",
      "node_modules/playwright/",
    ];
    return pathPrefixes.some((pathPrefix) =>
      entry.path.startsWith(pathPrefix) && hasBoundTreeSourceId(entry, pathPrefix))
      ? null
      : "RUNTIME_ROLE_SCOPE_INVALID";
  }
  if (entry.role === "runtime-browser") {
    const pathPrefixes = [
      "runtime/playwright-browsers/chromium_headless_shell-1228/",
      "runtime/playwright-browsers/ffmpeg-1011/",
      "runtime/playwright-browsers/winldd-1007/",
    ];
    return pathPrefixes.some((pathPrefix) =>
      entry.path.startsWith(pathPrefix) && hasBoundTreeSourceId(entry, pathPrefix))
      ? null
      : "RUNTIME_ROLE_SCOPE_INVALID";
  }
  if (entry.role === "third-party-license-supplement") {
    const legalEntries = new Map([
      ["LICENSES/nodejs-24.14.1/LICENSE", "node-license"],
      ["LICENSES/winldd-1007/LICENSE", "winldd-license"],
      ["LICENSES/winldd-1007/NOTICE", "winldd-notice"],
    ]);
    return legalEntries.get(entry.path) === entry.sourceId
      ? null
      : "LEGAL_ROLE_SCOPE_INVALID";
  }
  if (entry.role === "aggregate-notice") {
    return entry.path === "NOTICE" && entry.sourceId === "aggregate-notice"
      ? null
      : "LEGAL_ROLE_SCOPE_INVALID";
  }
  if (entry.role === "product-license") {
    return entry.path === "LICENSE" && entry.sourceId === "product-license"
      ? null
      : "LEGAL_ROLE_SCOPE_INVALID";
  }
  return null;
}

function hasBoundTreeSourceId(entry, pathPrefix) {
  const separator = entry.sourceId.indexOf(":");
  if (separator < 1) return false;
  const inputId = entry.sourceId.slice(0, separator);
  const relativePath = entry.sourceId.slice(separator + 1);
  return /^[a-z0-9](?:[a-z0-9._-]{0,126}[a-z0-9])?$/u.test(inputId)
    && relativePath === entry.path.slice(pathPrefix.length);
}

function scanProductContent(entries, vendorExceptionManifest) {
  const violations = [];
  for (const entry of entries) {
    if (isExactSelfVerifierEntry(entry)
      || isExactWindowsJobRunnerBinaryEntry(entry)
      || hasExactVendorManifestPayloadEntry([entry], vendorExceptionManifest)) {
      continue;
    }
    if (THIRD_PARTY_RUNTIME_ROLES.has(entry.role)) {
      const runtimeContent = new TextDecoder("utf-8").decode(entry.bytes);
      if (hasHighConfidenceSecretContent(runtimeContent, {
        includeCredentialUrl: !isBinaryRuntimeEntry(entry),
      })) {
        violations.push({
          code: "SECRET_CONTENT_FORBIDDEN",
          entryId: entryIdentity(entry),
        });
      }
      if (entry.role === "runtime-npm-package" && hasProductHostContent(runtimeContent)) {
        const code = runtimeVendorTextViolationCode(
          entry,
          runtimeContent,
          vendorExceptionManifest,
        );
        if (code) violations.push({ code, entryId: entryIdentity(entry) });
      }
      continue;
    }
    let content;
    try {
      content = new TextDecoder("utf-8", { fatal: true }).decode(entry.bytes);
    } catch {
      violations.push({
        code: "PRODUCT_TEXT_ENCODING_INVALID",
        entryId: entryIdentity(entry),
      });
      continue;
    }
    if (hasSecretContent(content)) {
      violations.push({
        code: "SECRET_CONTENT_FORBIDDEN",
        entryId: entryIdentity(entry),
      });
    }
    if (!LEGAL_TEXT_ROLES.has(entry.role) && hasDomainContent(content)) {
      violations.push({
        code: "DOMAIN_CONTENT_FORBIDDEN",
        entryId: entryIdentity(entry),
      });
    }
    if (!LEGAL_TEXT_ROLES.has(entry.role) && hasProductHostContent(content)) {
      violations.push({
        code: "PRODUCT_HOST_CONTENT_FORBIDDEN",
        entryId: entryIdentity(entry),
      });
    }
    const portabilityCode = operatorPortabilityViolationCode(entry, content);
    if (portabilityCode) {
      violations.push({
        code: portabilityCode,
        entryId: entryIdentity(entry),
      });
    }
  }
  return violations;
}

function operatorPortabilityViolationCode(entry, content) {
  if (entry.role !== "operator-doc") return null;
  if (/(?:^|[\s"'`(])(?:[A-Za-z]:[\\/]|\\\\[^\\/\r\n]+[\\/]|\/(?:home|Users)\/[^/\s]+(?:\/|$))/mu.test(content)) {
    return "HOST_PATH_CONTENT_FORBIDDEN";
  }
  const selectionPatterns = [
    /\bOPENCODE_(?:MODEL|VARIANT)\b\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s;`]+))/giu,
    /--(?:model|variant)\s+(?:"([^"]*)"|'([^']*)'|([^\s;`]+))/giu,
  ];
  for (const pattern of selectionPatterns) {
    for (const match of content.matchAll(pattern)) {
      const value = match.slice(1).find((candidate) => candidate !== undefined)?.trim() || "";
      if (!isPortableOperatorPlaceholder(value)) {
        return "OPENCODE_SELECTION_LITERAL_FORBIDDEN";
      }
    }
  }
  return null;
}

function isPortableOperatorPlaceholder(value) {
  return /^(?:<[^>\r\n]+>|\$\{[A-Z][A-Z0-9_]*\}|\{env:[A-Z][A-Z0-9_]*\}|__[A-Z0-9_]+__|TODO(?:[-_./][A-Z0-9_.-]+)?)$/iu
    .test(value);
}

function hasSecretContent(content) {
  if (hasHighConfidenceSecretContent(content)) {
    return true;
  }
  const assignments = /["']?(?:access[-_]?token|api[-_]?key|password|secret|token)["']?\s*[:=]\s*["']([^"'\r\n]+)["']/giu;
  for (const match of content.matchAll(assignments)) {
    if (!isSecretPlaceholder(match[1])) return true;
  }
  return false;
}

function isBinaryRuntimeEntry(entry) {
  return /\.(?:dll|exe|node)$/iu.test(entry.path) && entry.bytes.includes(0);
}

function hasHighConfidenceSecretContent(content, { includeCredentialUrl = true } = {}) {
  return /SECRET[-_]SENTINEL/u.test(content)
    || /-----BEGIN(?: [A-Z0-9]+)* PRIVATE KEY-----/u.test(content)
    || /\bAKIA[A-Z0-9]{16}\b/u.test(content)
    || /\b(?:github_pat|ghp|sk)-[A-Za-z0-9_-]{16,}\b/u.test(content)
    || /\b(?:github_pat|ghp)_[A-Za-z0-9_]{16,}\b/u.test(content)
    || (includeCredentialUrl && /https?:\/\/[^\s/:@]+:[^\s/@]+@/iu.test(content));
}

function isSecretPlaceholder(value) {
  const normalized = value.trim();
  return /^(?:\$\{[^}\r\n]+\}|<[^>\r\n]+>|\{\{[^}\r\n]+\}\}|__[A-Z0-9_]+__|(?:change-?me|example|placeholder|redacted|unset))$/iu
    .test(normalized);
}

function hasDomainContent(content) {
  return /(?:^|[^\p{L}\p{N}])(?:academic[-_ ]english|atlassian|courseware|defects?|demobank|demos?|jira|jql|mock(?:[-_ ]?jira)?)(?=$|[^\p{L}\p{N}])/iu
    .test(content)
    || /(?:学术英语|课件)/u.test(content);
}

function hasProductHostContent(content) {
  return /(?:^|[^\p{L}\p{N}_])(?:codex|chatgpt)(?=$|[^\p{L}\p{N}_])/iu.test(content);
}

function readVendorExceptionManifest() {
  try {
    const manifest = JSON.parse(readFileSync(VENDOR_EXCEPTION_MANIFEST_URL, "utf8"));
    return manifest !== null
      && typeof manifest === "object"
      && canonicalJson(manifest) === canonicalJson(EXPECTED_VENDOR_EXCEPTION_MANIFEST)
      ? manifest
      : null;
  } catch {
    return null;
  }
}

function requiresVendorExceptionManifest(entries) {
  return entries.some((entry) => entry.role === "runtime-npm-package"
    && wholeWordCount(new TextDecoder("utf-8").decode(entry.bytes), "Codex") > 0);
}

function hasExactVendorManifestPayloadEntry(entries, manifest) {
  const candidates = entries.filter((entry) => (
    entry.path === "release/vendor-exceptions.json"
    && entry.role === "dependency-manifest"
    && entry.sourceId === "release-vendor-exceptions"
  ));
  if (candidates.length !== 1) return false;
  try {
    const payloadManifest = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(candidates[0].bytes),
    );
    return canonicalJson(payloadManifest) === canonicalJson(manifest);
  } catch {
    return false;
  }
}

function scanRuntimeDomainContent(entries) {
  const violations = [];
  const forbiddenTerms = [
    ["Ji", "ra"].join(""),
    ["J", "QL"].join(""),
    ["At", "lassian"].join(""),
    ["Chat", "GPT"].join(""),
  ];
  for (const entry of entries) {
    if (entry.role !== "runtime-npm-package") continue;
    const content = new TextDecoder("utf-8").decode(entry.bytes);
    if (forbiddenTerms.some((term) => (
      wholeWordCount(content, term) > 0
    ))) {
      violations.push({
        code: "RUNTIME_DOMAIN_CONTENT_FORBIDDEN",
        entryId: entryIdentity(entry),
      });
    }
  }
  return violations;
}

function hasExactVendorRuntimeBinding(entries, manifest) {
  const sourcePrefix = `${manifest.package.releaseInputId}:`;
  const pathPrefix = `node_modules/${manifest.package.name}/`;
  const packageEntries = entries
    .filter((entry) => entry.role === "runtime-npm-package"
      && entry.sourceId.startsWith(sourcePrefix))
    .map((entry) => ({
      entry,
      relativePath: entry.sourceId.slice(sourcePrefix.length),
    }));
  if (packageEntries.length === 0
    || packageEntries.some(({ entry, relativePath }) => (
      relativePath.length === 0 || entry.path !== `${pathPrefix}${relativePath}`
    ))) {
    return false;
  }
  packageEntries.sort((left, right) => Buffer.compare(
    Buffer.from(left.relativePath),
    Buffer.from(right.relativePath),
  ));
  const packageManifestEntry = packageEntries.find(({ relativePath }) => (
    relativePath === "package.json"
  ));
  let packageManifest;
  try {
    packageManifest = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(packageManifestEntry?.entry.bytes),
    );
  } catch {
    return false;
  }
  if (packageManifest?.name !== manifest.package.name
    || packageManifest.version !== manifest.package.version) {
    return false;
  }
  const treeClosure = packageEntries.map(({ entry, relativePath }) => ({
    path: relativePath,
    sha256: sha256(entry.bytes),
    size: entry.bytes.length,
  }));
  return sha256(Buffer.from(canonicalJson(treeClosure), "utf8"))
    === manifest.package.treeDigest.value;
}

function runtimeVendorTextViolationCode(entry, content, manifest) {
  if (!Array.isArray(manifest?.exceptions)) return "VENDOR_EXCEPTION_MANIFEST_INVALID";
  if (wholeWordCount(content, "ChatGPT") > 0) return "RUNTIME_VENDOR_TEXT_FORBIDDEN";
  const codexCount = wholeWordCount(content, "Codex");
  if (codexCount === 0) return null;
  const matched = manifest.exceptions.some((exception) => (
    exception?.term === "Codex"
    && exception.match === "whole-word"
    && exception.path === entry.path
    && exception.role === entry.role
    && exception.sourceId === entry.sourceId
    && exception.size === entry.bytes.length
    && exception.sha256 === sha256(entry.bytes)
    && exception.count === codexCount
  ));
  return matched ? null : "RUNTIME_VENDOR_TEXT_FORBIDDEN";
}

function wholeWordCount(content, term) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  return [...content.matchAll(new RegExp(
    `(?:^|[^\\p{L}\\p{N}_])${escaped}(?=$|[^\\p{L}\\p{N}_])`,
    "giu",
  ))].length;
}

function verifyConfigurationLiterals(entries) {
  const violations = [];
  for (const entry of entries) {
    if (entry.role !== "configuration-template") continue;
    let configuration;
    try {
      configuration = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(entry.bytes));
    } catch {
      violations.push({ code: "CONFIG_TEMPLATE_INVALID", entryId: entryIdentity(entry) });
      continue;
    }
    if (containsForbiddenConfigurationLiteral(configuration)) {
      violations.push({ code: "CONFIG_LITERAL_FORBIDDEN", entryId: entryIdentity(entry) });
    }
  }
  return violations;
}

function containsForbiddenConfigurationLiteral(value) {
  if (Array.isArray(value)) return value.some(containsForbiddenConfigurationLiteral);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(([key, child]) => {
    if (isProxyInheritancePolicyKey(key)) {
      return key !== "inheritProxyEnvironment" || typeof child !== "boolean";
    }
    if (isSensitiveConfigurationKey(key)) {
      return !isSymbolicConfigurationValue(child, key);
    }
    return containsForbiddenConfigurationLiteral(child);
  });
}

function isProxyInheritancePolicyKey(key) {
  const normalized = key.replace(/[^a-z0-9]/giu, "").toLowerCase();
  return normalized === "inheritproxyenvironment";
}

function isSensitiveConfigurationKey(key) {
  const normalized = key.replace(/[^a-z0-9]/giu, "").toLowerCase();
  return /endpoint|provider|credential|proxy/u.test(normalized)
    || /url(?:ref|refs)?$/u.test(normalized)
    || /^(?:model|modelref|modelid|modelname)$/u.test(normalized)
    || /^(?:ca|cafile|cacert|cabundle)(?:ref)?$/u.test(normalized)
    || normalized === "nodeextracacertref";
}

function isSymbolicConfigurationValue(value, key) {
  if (value === null) return true;
  if (typeof value === "string") return isSymbolicConfigurationString(value, key);
  if (Array.isArray(value)) {
    return value.every((item) => isSymbolicConfigurationValue(item, key));
  }
  if (!value || typeof value !== "object") return false;
  const entries = Object.entries(value);
  return entries.length > 0 && entries.every(([childKey, child]) => {
    const normalizedChildKey = childKey.replace(/[^a-z0-9]/giu, "").toLowerCase();
    if (new Set(["kind", "type"]).has(normalizedChildKey)) {
      return typeof child === "string" && /^[a-z][a-z0-9-]*$/u.test(child);
    }
    if (new Set(["digest", "hash", "sha256"]).has(normalizedChildKey)) {
      return typeof child === "string"
        && (/^0{64}$/u.test(child) || isSymbolicConfigurationString(child, childKey));
    }
    return isSymbolicConfigurationValue(child, childKey);
  });
}

function isSymbolicConfigurationString(value, key) {
  const normalized = value.trim();
  const normalizedKey = key.replace(/[^a-z0-9]/giu, "").toLowerCase();
  if (/^(?:\$\{[A-Z][A-Z0-9_]*\}|\{env:[A-Z][A-Z0-9_]*\})$/u.test(normalized)) {
    return true;
  }
  if (/^<[^>\r\n]+>(?:\/<[^>\r\n]+>)+$/u.test(normalized)) {
    return true;
  }
  if (/^(?:placeholder|TODO(?:[-_./][A-Z0-9_.-]+)?|<[^>]+>|\{\{[^}]+\}\}|__[A-Z0-9_]+__|change-?me|example|redacted|unset)$/iu
    .test(normalized)
    || /(?:^|[/_.-])TODO(?:[/_.-]|$)/u.test(normalized)
    || /^0{64}$/u.test(normalized)) {
    return true;
  }
  return /(?:ref|refs|url)$/u.test(normalizedKey)
    && /^[A-Z][A-Z0-9]*_[A-Z0-9_]+$/u.test(normalized);
}

function verifyProductImports(entries) {
  const entryByPath = new Map(entries.map((entry) => [entry.path, entry]));
  const violations = [];
  for (const entry of entries) {
    if (isExactSelfVerifierEntry(entry)
      || !IMPORT_SCANNED_ROLES.has(entry.role)
      || !/\.(?:cjs|js|jsx|mjs|ts|tsx)$/iu.test(entry.path)) {
      continue;
    }
    const source = new TextDecoder("utf-8", { fatal: true }).decode(entry.bytes);
    const extracted = extractModuleSpecifiers(source, entry.path);
    if (extracted.hasUnprovenSpecifier) {
      violations.push({
        code: "PRODUCT_IMPORT_SPECIFIER_INVALID",
        entryId: entryIdentity(entry),
      });
    }
    for (const specifier of extracted.specifiers) {
      const code = importViolationCode({ entry, specifier, entryByPath });
      if (code) violations.push({ code, entryId: entryIdentity(entry) });
    }
  }
  return violations;
}

function importViolationCode({ entry, specifier, entryByPath }) {
  if (specifier.startsWith("node:")) {
    return NODE_BUILTINS.has(specifier.slice("node:".length))
      ? null
      : "PRODUCT_EXTERNAL_IMPORT_FORBIDDEN";
  }
  if (!specifier.startsWith(".")) {
    if (entry.path !== "scripts/lib/intranet-opencode-generation.mjs"
      || specifier !== "playwright/lib/transform/babelBundle") {
      return "PRODUCT_EXTERNAL_IMPORT_FORBIDDEN";
    }
    const dependency = entryByPath.get("node_modules/playwright/lib/transform/babelBundle.js");
    return dependency?.role === "runtime-npm-package"
      && dependency.sourceId === "runtime-playwright:lib/transform/babelBundle.js"
      ? null
      : "PRODUCT_EXTERNAL_DEPENDENCY_MISSING";
  }
  if (specifier.includes("\\") || /[?#]/u.test(specifier)) {
    return "PRODUCT_IMPORT_SPECIFIER_INVALID";
  }
  const basePath = path.posix.normalize(path.posix.join(path.posix.dirname(entry.path), specifier));
  if (!isSafePayloadPath(basePath)) return "PRODUCT_IMPORT_SPECIFIER_INVALID";
  const candidates = path.posix.extname(basePath)
    ? [basePath]
    : [
        basePath,
        ...[".mjs", ".js", ".cjs", ".ts", ".tsx", ".jsx", ".json"].map((suffix) => `${basePath}${suffix}`),
        ...[".mjs", ".js", ".cjs", ".ts", ".tsx", ".jsx", ".json"].map((suffix) => `${basePath}/index${suffix}`),
      ];
  const imported = candidates.map((candidate) => entryByPath.get(candidate)).find(Boolean);
  if (!imported) return "PRODUCT_LOCAL_IMPORT_MISSING";
  return THIRD_PARTY_RUNTIME_ROLES.has(imported.role)
    ? "PRODUCT_LOCAL_IMPORT_ROLE_INVALID"
    : null;
}

function extractModuleSpecifiers(source) {
  const tokens = tokenizeJavaScript(source);
  const loaderNames = collectModuleLoaderNames(tokens);
  const loaderReceiverNames = collectModuleLoaderReceiverNames(tokens);
  const specifiers = [];
  let hasUnprovenSpecifier = hasUnprovenModuleLoaderAccess(tokens, loaderReceiverNames);
  const addExpression = (start, end) => {
    const value = foldStaticStringTokens(tokens, start, end);
    if (value === null) hasUnprovenSpecifier = true;
    else specifiers.push(value);
  };
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.type === "string"
      && token.value === "require"
      && tokens[index - 1]?.value === "["
      && tokens[index + 1]?.value === "]") {
      hasUnprovenSpecifier = true;
      continue;
    }
    const isLoader = token.type === "identifier" && loaderNames.has(token.value);
    if (token.type !== "identifier"
      || (!isLoader && !new Set(["import", "export"]).has(token.value))) {
      continue;
    }
    if (token.value === "import" && tokens[index + 1]?.value === ".") continue;
    const loaderCallOpen = isLoader && tokens[index + 1]?.value === "(" ? index + 1 : -1;
    if ((token.value === "import" && tokens[index + 1]?.value === "(")
      || loaderCallOpen >= 0) {
      const open = token.value === "import" ? index + 1 : loaderCallOpen;
      const close = findMatchingToken(tokens, open, "(", ")");
      if (close < 0) {
        hasUnprovenSpecifier = true;
        continue;
      }
      addExpression(open + 1, firstTopLevelComma(tokens, open + 1, close));
      index = close;
      continue;
    }
    if (isLoader) {
      if (!isDirectModuleLoaderAliasSource(tokens, index, loaderNames)
        && !isDirectModuleLoaderAliasDefinition(tokens, index, loaderNames)) {
        hasUnprovenSpecifier = true;
      }
      continue;
    }
    if (tokens[index + 1]?.type === "string") {
      specifiers.push(tokens[index + 1].value);
      continue;
    }
    for (let cursor = index + 1; cursor < tokens.length && tokens[cursor].value !== ";"; cursor += 1) {
      if (tokens[cursor].type === "identifier"
        && tokens[cursor].value === "from"
        && tokens[cursor + 1]?.type === "string") {
        specifiers.push(tokens[cursor + 1].value);
        break;
      }
    }
  }
  return Object.freeze({
    specifiers: Object.freeze(
      [...new Set(specifiers)].sort((left, right) => left.localeCompare(right, "en")),
    ),
    hasUnprovenSpecifier,
  });
}

function collectModuleLoaderNames(tokens) {
  const loaderNames = new Set(["require"]);
  let changed = true;
  while (changed) {
    changed = false;
    for (let index = 0; index < tokens.length - 2; index += 1) {
      const alias = tokens[index];
      const source = tokens[index + 2];
      if (alias.type !== "identifier"
        || tokens[index + 1]?.value !== "="
        || source?.type !== "identifier"
        || tokens[index - 1]?.value === "."
        || !loaderNames.has(source.value)
        || !new Set([undefined, ";", ",", ")"]).has(tokens[index + 3]?.value)
        || loaderNames.has(alias.value)) {
        continue;
      }
      loaderNames.add(alias.value);
      changed = true;
    }
  }
  return loaderNames;
}

function isDirectModuleLoaderAliasSource(tokens, sourceIndex, loaderNames) {
  return tokens[sourceIndex - 1]?.value === "="
    && tokens[sourceIndex - 2]?.type === "identifier"
    && loaderNames.has(tokens[sourceIndex - 2].value)
    && new Set([undefined, ";", ",", ")"]).has(tokens[sourceIndex + 1]?.value);
}

function isDirectModuleLoaderAliasDefinition(tokens, aliasIndex, loaderNames) {
  return tokens[aliasIndex + 1]?.value === "="
    && tokens[aliasIndex + 2]?.type === "identifier"
    && loaderNames.has(tokens[aliasIndex + 2].value)
    && new Set([undefined, ";", ",", ")"]).has(tokens[aliasIndex + 3]?.value);
}

function collectModuleLoaderReceiverNames(tokens) {
  const receiverNames = new Set(["global", "globalThis", "mainModule", "module"]);
  let changed = true;
  while (changed) {
    changed = false;
    for (let index = 0; index < tokens.length - 2; index += 1) {
      if (tokens[index]?.type !== "identifier"
        || tokens[index + 1]?.value !== "="
        || tokens[index + 2]?.type !== "identifier"
        || !receiverNames.has(tokens[index + 2].value)
        || !new Set([undefined, ";", ",", ")"]).has(tokens[index + 3]?.value)
        || receiverNames.has(tokens[index].value)) continue;
      receiverNames.add(tokens[index].value);
      changed = true;
    }
  }
  return receiverNames;
}

function hasUnprovenModuleLoaderAccess(tokens, receiverNames) {
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token?.type === "identifier" && receiverNames.has(token.value)) {
      if (tokens[index + 1]?.value === "["
        || (tokens[index + 1]?.value === "." && tokens[index + 2]?.value === "[")) {
        return true;
      }
      if (tokens[index - 1]?.value === "="
        && computedDestructuringBefore(tokens, index)) return true;
    }
    if (token?.type === "identifier"
      && token.value === "Reflect"
      && tokens[index + 1]?.value === "."
      && tokens[index + 2]?.type === "identifier"
      && tokens[index + 2].value === "get"
      && tokens[index + 3]?.value === "("
      && tokens[index + 4]?.type === "identifier"
      && receiverNames.has(tokens[index + 4].value)) {
      return true;
    }
  }
  return false;
}

function verifyProductRoutes(entries) {
  const violations = [];
  for (const entry of entries) {
    if (isExactSelfVerifierEntry(entry)
      || !ROUTE_SCANNED_ROLES.has(entry.role)
      || !/\.(?:cjs|js|jsx|mjs|ps1|ts|tsx)$/iu.test(entry.path)) {
      continue;
    }
    const source = new TextDecoder("utf-8", { fatal: true }).decode(entry.bytes);
    const extracted = extractRouteLiterals(source);
    if (extracted.hasUnprovenRegistration) {
      violations.push({
        code: "PRODUCT_ROUTE_EXPRESSION_UNPROVEN",
        entryId: entryIdentity(entry),
      });
    }
    for (const value of extracted.routes) {
      if (!isAllowedRoute(value)) {
        violations.push({
          code: "PRODUCT_ROUTE_LITERAL_FORBIDDEN",
          entryId: entryIdentity(entry),
        });
      }
    }
  }
  return violations;
}

function isAllowedRoute(value) {
  return ALLOWED_ROUTE_LITERALS.has(value) || value.startsWith("/api/intranet/");
}

function extractRouteLiterals(source) {
  const tokens = tokenizeJavaScript(source);
  const receiverNames = collectRouteReceiverNames(tokens);
  const registrarNames = collectRouteRegistrarNames(tokens, receiverNames);
  const routes = new Set();
  const registrationArgumentTokens = new Set();
  let hasUnprovenRegistration = hasUnprovenRouteRegistrarUsage(
    tokens,
    receiverNames,
    registrarNames,
  );
  for (let open = 0; open < tokens.length; open += 1) {
    if (tokens[open].type !== "punctuation" || tokens[open].value !== "(") continue;
    const close = findMatchingToken(tokens, open, "(", ")");
    if (close < 0) {
      hasUnprovenRegistration = true;
      continue;
    }
    const argument = routeRegistrationArgument(tokens, open, close, receiverNames, registrarNames);
    if (!argument) continue;
    if (argument.unproven) {
      hasUnprovenRegistration = true;
      continue;
    }
    for (let index = argument.start; index < argument.end; index += 1) {
      registrationArgumentTokens.add(index);
    }
    const value = foldStaticStringTokens(tokens, argument.start, argument.end);
    if (value === null) hasUnprovenRegistration = true;
    else if (value.startsWith("/")) routes.add(value);
  }
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (registrationArgumentTokens.has(index)
      || !new Set(["string", "template"]).has(token.type)) continue;
    if (/^\/(?:api|assets|demos?|intranet)(?:\/|$)/iu.test(token.value)) {
      routes.add(token.value);
    }
  }
  return Object.freeze({
    routes: Object.freeze([...routes].sort((left, right) => left.localeCompare(right, "en"))),
    hasUnprovenRegistration,
  });
}

function collectRouteReceiverNames(tokens) {
  const receiverNames = new Set(
    tokens
      .filter((token) => token.type === "identifier" && isCanonicalRouteReceiverName(token.value))
      .map((token) => token.value),
  );
  let changed = true;
  while (changed) {
    changed = false;
    for (let index = 0; index < tokens.length - 2; index += 1) {
      const alias = tokens[index];
      const source = tokens[index + 2];
      if (alias.type !== "identifier"
        || tokens[index + 1]?.value !== "="
        || source?.type !== "identifier"
        || tokens[index - 1]?.value === "."
        || !receiverNames.has(source.value)
        || !new Set([undefined, ";", ",", ")"]).has(tokens[index + 3]?.value)
        || receiverNames.has(alias.value)) {
        continue;
      }
      receiverNames.add(alias.value);
      changed = true;
    }
  }
  return receiverNames;
}

function isCanonicalRouteReceiverName(value) {
  return /(?:app|api|router|routes?|server)$/iu.test(value || "");
}

function collectRouteRegistrarNames(tokens, receiverNames) {
  const registrarNames = new Set();
  let changed = true;
  while (changed) {
    changed = false;
    for (let index = 0; index < tokens.length - 2; index += 1) {
      const alias = tokens[index];
      const source = tokens[index + 2];
      if (alias.type !== "identifier"
        || tokens[index + 1]?.value !== "="
        || source?.type !== "identifier"
        || tokens[index - 1]?.value === "."
        || registrarNames.has(alias.value)) {
        continue;
      }
      const expressionEnd = routeRegistrarExpressionEnd(
        tokens,
        index + 2,
        receiverNames,
        registrarNames,
      );
      if (expressionEnd < 0
        || !new Set([undefined, ";", ",", ")"]).has(tokens[expressionEnd]?.value)) {
        continue;
      }
      registrarNames.add(alias.value);
      changed = true;
    }
  }
  return registrarNames;
}

function routeRegistrarExpressionEnd(tokens, start, receiverNames, registrarNames) {
  const source = tokens[start];
  if (source?.type !== "identifier") return -1;
  let end;
  if (registrarNames.has(source.value)) {
    end = start + 1;
  } else if (receiverNames.has(source.value)
    && tokens[start + 1]?.value === "."
    && tokens[start + 2]?.type === "identifier"
    && ROUTE_METHOD_NAMES.has(tokens[start + 2].value)) {
    end = start + 3;
  } else if (receiverNames.has(source.value)
    && tokens[start + 1]?.value === "["
    && tokens[start + 2]?.type === "string"
    && ROUTE_METHOD_NAMES.has(tokens[start + 2].value)
    && tokens[start + 3]?.value === "]") {
    end = start + 4;
  } else {
    return -1;
  }
  return end;
}

function routeRegistrarReferenceStartingAt(tokens, start, receiverNames, registrarNames) {
  const token = tokens[start];
  if (token?.type === "identifier"
    && registrarNames.has(token.value)
    && tokens[start - 1]?.value !== "."
    && tokens[start - 1]?.value !== "[") {
    return start;
  }
  if (token?.type !== "identifier" || !receiverNames.has(token.value)) return -1;
  if (tokens[start + 1]?.value === "."
    && tokens[start + 2]?.type === "identifier"
    && ROUTE_METHOD_NAMES.has(tokens[start + 2].value)) {
    return start + 2;
  }
  if (tokens[start + 1]?.value === "["
    && tokens[start + 2]?.type === "string"
    && ROUTE_METHOD_NAMES.has(tokens[start + 2].value)
    && tokens[start + 3]?.value === "]") {
    return start + 3;
  }
  return -1;
}

function hasUnprovenRouteRegistrarUsage(tokens, receiverNames, registrarNames) {
  for (let start = 0; start < tokens.length; start += 1) {
    const end = routeRegistrarReferenceStartingAt(tokens, start, receiverNames, registrarNames);
    if (end >= 0) {
      if (tokens[end + 1]?.value === "(" || tokens[end + 1]?.value === "=") continue;
      const expressionEnd = routeRegistrarExpressionEnd(
        tokens,
        start,
        receiverNames,
        registrarNames,
      );
      if (tokens[start - 1]?.value === "="
        && expressionEnd === end + 1
        && new Set([undefined, ";", ",", ")"]).has(tokens[expressionEnd]?.value)) {
        continue;
      }
      return true;
    }
    const receiver = tokens[start];
    if (receiver?.type !== "identifier" || !receiverNames.has(receiver.value)) continue;
    const computedOpen = tokens[start + 1]?.value === "["
      ? start + 1
      : tokens[start + 1]?.value === "." && tokens[start + 2]?.value === "["
        ? start + 2
        : -1;
    if (computedOpen >= 0) return true;
    if (tokens[start - 1]?.value === "=" && destructuringRouteMethodBefore(tokens, start)) {
      return true;
    }
  }
  return false;
}

function destructuringRouteMethodBefore(tokens, receiverIndex) {
  const destructuringTokens = destructuringTokensBefore(tokens, receiverIndex);
  if (!destructuringTokens) return false;
  return destructuringTokens.some((token) => token.value === "["
    || ((token.type === "identifier" || token.type === "string")
      && ROUTE_METHOD_NAMES.has(token.value)));
}

function computedDestructuringBefore(tokens, receiverIndex) {
  return Boolean(destructuringTokensBefore(tokens, receiverIndex)?.some((token) => token.value === "["));
}

function destructuringTokensBefore(tokens, receiverIndex) {
  let open = receiverIndex - 2;
  while (open >= 0 && !new Set([";", "{"]).has(tokens[open].value)) open -= 1;
  return tokens[open]?.value === "{"
    ? tokens.slice(open + 1, receiverIndex - 1)
    : null;
}

function routeRegistrarReferenceEndsAt(tokens, end, receiverNames, registrarNames) {
  const token = tokens[end];
  if (token?.type === "identifier"
    && registrarNames.has(token.value)
    && tokens[end - 1]?.value !== ".") return true;
  if (token?.type === "identifier"
    && ROUTE_METHOD_NAMES.has(token.value)
    && tokens[end - 1]?.value === "."
    && receiverNames.has(tokens[end - 2]?.value)) return true;
  return token?.value === "]"
    && tokens[end - 1]?.type === "string"
    && ROUTE_METHOD_NAMES.has(tokens[end - 1].value)
    && tokens[end - 2]?.value === "["
    && receiverNames.has(tokens[end - 3]?.value);
}

function routeRegistrationArgument(tokens, open, close, receiverNames, registrarNames) {
  if (routeRegistrarReferenceEndsAt(tokens, open - 1, receiverNames, registrarNames)) {
    return {
      start: open + 1,
      end: firstTopLevelComma(tokens, open + 1, close),
    };
  }
  return null;
}

function foldStaticStringTokens(tokens, start, end) {
  while (tokens[start]?.type === "punctuation"
    && tokens[start].value === "("
    && findMatchingToken(tokens, start, "(", ")") === end - 1) {
    start += 1;
    end -= 1;
  }
  if (start >= end) return null;
  let value = "";
  let expectValue = true;
  for (let index = start; index < end; index += 1) {
    const token = tokens[index];
    if (expectValue) {
      if (token.type === "string" || (token.type === "template" && !token.dynamic)) {
        value += token.value;
        expectValue = false;
        continue;
      }
      return null;
    }
    if (token.value !== "+") return null;
    expectValue = true;
  }
  return expectValue ? null : value;
}

function firstTopLevelComma(tokens, start, end) {
  const pairs = new Map([["(", ")"], ["[", "]"], ["{", "}"]]);
  const stack = [];
  for (let index = start; index < end; index += 1) {
    if (tokens[index].type !== "punctuation") continue;
    const value = tokens[index].value;
    if (pairs.has(value)) stack.push(pairs.get(value));
    else if (stack.at(-1) === value) stack.pop();
    else if (value === "," && stack.length === 0) return index;
  }
  return end;
}

function findMatchingToken(tokens, openIndex, openValue, closeValue) {
  let depth = 0;
  for (let index = openIndex; index < tokens.length; index += 1) {
    if (tokens[index].type !== "punctuation") continue;
    if (tokens[index].value === openValue) depth += 1;
    else if (tokens[index].value === closeValue && --depth === 0) return index;
  }
  return -1;
}

function tokenizeJavaScript(source) {
  const tokens = [];
  let index = 0;
  while (index < source.length) {
    const character = source[index];
    if (/\s/u.test(character)) {
      index += 1;
      continue;
    }
    if (character === "/" && source[index + 1] === "/") {
      index = skipLineComment(source, index + 2);
      continue;
    }
    if (character === "/" && source[index + 1] === "*") {
      index = skipBlockComment(source, index + 2);
      continue;
    }
    if (character === "/" && canStartRegularExpression(tokens.at(-1))) {
      index = skipRegularExpression(source, index + 1);
      continue;
    }
    if (character === "'" || character === '"') {
      const read = readQuotedString(source, index, character);
      tokens.push({ type: "string", value: read.value });
      index = read.end;
      continue;
    }
    if (character === "`") {
      const read = readTemplateToken(source, index);
      tokens.push({ type: "template", value: read.value, dynamic: read.dynamic });
      tokens.push(...read.embeddedTokens);
      index = read.end;
      continue;
    }
    if (isIdentifierStart(character)) {
      let end = index + 1;
      while (end < source.length && isIdentifierPart(source[end])) end += 1;
      tokens.push({ type: "identifier", value: source.slice(index, end) });
      index = end;
      continue;
    }
    if (/\d/u.test(character)) {
      let end = index + 1;
      while (end < source.length && /[\w.]/u.test(source[end])) end += 1;
      tokens.push({ type: "number", value: source.slice(index, end) });
      index = end;
      continue;
    }
    if (source.startsWith("?.", index)) {
      tokens.push({ type: "punctuation", value: "." });
      index += 2;
      continue;
    }
    tokens.push({ type: "punctuation", value: character });
    index += 1;
  }
  return tokens;
}

function isIdentifierStart(character) {
  return /[A-Za-z_$]/u.test(character) || character.codePointAt(0) > 0x7f;
}

function isIdentifierPart(character) {
  return /[A-Za-z0-9_$]/u.test(character) || character.codePointAt(0) > 0x7f;
}

function readQuotedString(source, start, quote) {
  let value = "";
  let index = start + 1;
  while (index < source.length) {
    if (source[index] === quote) return { value, end: index + 1 };
    if (source[index] !== "\\") {
      value += source[index++];
      continue;
    }
    const escaped = decodeEscape(source, index);
    value += escaped.value;
    index = escaped.end;
  }
  return { value, end: source.length };
}

function decodeEscape(source, start) {
  const marker = source[start + 1];
  const simple = new Map([["n", "\n"], ["r", "\r"], ["t", "\t"], ["b", "\b"], ["f", "\f"], ["v", "\v"], ["0", "\0"]]);
  if (simple.has(marker)) return { value: simple.get(marker), end: start + 2 };
  if (marker === "\n") return { value: "", end: start + 2 };
  if (marker === "\r") return { value: "", end: source[start + 2] === "\n" ? start + 3 : start + 2 };
  if (marker === "x" && /^[a-f0-9]{2}$/iu.test(source.slice(start + 2, start + 4))) {
    return { value: String.fromCodePoint(Number.parseInt(source.slice(start + 2, start + 4), 16)), end: start + 4 };
  }
  if (marker === "u") {
    const braced = source.slice(start + 2).match(/^\{([a-f0-9]{1,6})\}/iu);
    if (braced) return { value: String.fromCodePoint(Number.parseInt(braced[1], 16)), end: start + 2 + braced[0].length };
    const digits = source.slice(start + 2, start + 6);
    if (/^[a-f0-9]{4}$/iu.test(digits)) {
      return { value: String.fromCodePoint(Number.parseInt(digits, 16)), end: start + 6 };
    }
  }
  return { value: marker || "", end: Math.min(source.length, start + 2) };
}

function readTemplateToken(source, start) {
  let value = "";
  let dynamic = false;
  const embeddedTokens = [];
  let index = start + 1;
  while (index < source.length) {
    if (source[index] === "`") return { value, dynamic, embeddedTokens, end: index + 1 };
    if (source[index] === "\\") {
      const escaped = decodeEscape(source, index);
      value += escaped.value;
      index = escaped.end;
      continue;
    }
    if (source[index] === "$" && source[index + 1] === "{") {
      const expressionStart = index + 2;
      const expressionEnd = findTemplateExpressionEnd(source, expressionStart);
      const expressionTokens = tokenizeJavaScript(source.slice(expressionStart, expressionEnd));
      const foldedExpression = foldStaticStringTokens(expressionTokens, 0, expressionTokens.length);
      if (foldedExpression === null) {
        dynamic = true;
        value += "${...}";
        embeddedTokens.push(...expressionTokens);
      } else {
        value += foldedExpression;
      }
      index = Math.min(source.length, expressionEnd + 1);
      continue;
    }
    value += source[index++];
  }
  return { value, dynamic, embeddedTokens, end: source.length };
}

function findTemplateExpressionEnd(source, start) {
  let depth = 1;
  let index = start;
  while (index < source.length) {
    if (source[index] === "'" || source[index] === '"') {
      index = readQuotedString(source, index, source[index]).end;
      continue;
    }
    if (source[index] === "`") {
      index = readTemplateToken(source, index).end;
      continue;
    }
    if (source[index] === "/" && source[index + 1] === "/") {
      index = skipLineComment(source, index + 2);
      continue;
    }
    if (source[index] === "/" && source[index + 1] === "*") {
      index = skipBlockComment(source, index + 2);
      continue;
    }
    if (source[index] === "{") depth += 1;
    else if (source[index] === "}" && --depth === 0) return index;
    index += 1;
  }
  return source.length;
}

function skipLineComment(source, start) {
  const end = source.indexOf("\n", start);
  return end < 0 ? source.length : end + 1;
}

function skipBlockComment(source, start) {
  const end = source.indexOf("*/", start);
  return end < 0 ? source.length : end + 2;
}

function canStartRegularExpression(previous) {
  if (!previous) return true;
  if (previous.type === "identifier") {
    return new Set(["await", "case", "delete", "do", "else", "in", "instanceof", "of", "return", "throw", "typeof", "void", "yield"])
      .has(previous.value);
  }
  return new Set(["(", "[", "{", "=", ",", ":", ";", "!", "&", "|", "?", "+", "-", "*", "%", "^", "~", "<", ">"])
    .has(previous.value);
}

function skipRegularExpression(source, start) {
  let inCharacterClass = false;
  let index = start;
  while (index < source.length) {
    if (source[index] === "\\") {
      index += 2;
      continue;
    }
    if (source[index] === "[") inCharacterClass = true;
    else if (source[index] === "]") inCharacterClass = false;
    else if (source[index] === "/" && !inCharacterClass) {
      index += 1;
      while (index < source.length && /[A-Za-z]/u.test(source[index])) index += 1;
      return index;
    }
    if (source[index] === "\n" || source[index] === "\r") return index;
    index += 1;
  }
  return source.length;
}
