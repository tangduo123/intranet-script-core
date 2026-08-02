import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assetRoot = path.join(root, "config", "intranet-opencode");
const templatePath = path.join(assetRoot, "opencode.json.template");
const officialAgentRoot = path.join(root, "node_modules", "playwright", "lib", "agents");
const require = createRequire(import.meta.url);
const { parseAgentSpec } = require(path.join(officialAgentRoot, "agentParser.js"));
const seedManifestPath = path.join(assetRoot, "seed", "manifest.json");

const PROMPT_CONTRACTS = [
  {
    name: "playwright-test-planner.md",
    canonicalDigest: "dea1bda9ead380caf9513ffed0d4bfdb85ea804b553ef61fb8edf38c171f1b18",
    referenceByteDigest: "482853e4ebeb3c5df3c839738902b7879bc5689663d27055966cd1c1115c01cf",
  },
  {
    name: "playwright-test-generator.md",
    canonicalDigest: "b41c0dd3d00d9efa8643f09d09efc04de89ac842c27000a04accd0463e0e66d9",
    referenceByteDigest: "b41c0dd3d00d9efa8643f09d09efc04de89ac842c27000a04accd0463e0e66d9",
  },
  {
    name: "playwright-test-healer.md",
    canonicalDigest: "50bd99deb032a48c1432a862000479d0105d7c3677157577bc81272abe363596",
    referenceByteDigest: "a564d2d4c5a55ec8cc7cd8f7135a1d67f198ee0bd0226ea3800b61c7a44a60ae",
  },
];

const ORCHESTRATOR_DENIES = [
  "read",
  "edit",
  "glob",
  "grep",
  "list",
  "bash",
  "external_directory",
  "todowrite",
  "webfetch",
  "websearch",
  "lsp",
  "skill",
  "question",
];

const ROLE_CONTRACTS = [
  {
    name: "playwright-test-planner",
    prompt: "{file:config/intranet-opencode/prompts/playwright-test-planner.md}",
    officialSpec: "playwright-test-planner.agent.md",
  },
  {
    name: "playwright-test-generator",
    prompt: "{file:config/intranet-opencode/prompts/playwright-test-generator.md}",
    officialSpec: "playwright-test-generator.agent.md",
  },
  {
    name: "playwright-test-healer",
    prompt: "{file:config/intranet-opencode/prompts/playwright-test-healer.md}",
    officialSpec: "playwright-test-healer.agent.md",
  },
];

test("the OpenCode product template is target-independent and denies every root tool except task", async () => {
  const source = await fs.readFile(templatePath, "utf8");
  const config = JSON.parse(source);

  assert.equal(config.autoupdate, false);
  assert.equal(config.share, "disabled");
  assert.equal(config.snapshot, false);
  assert.equal(config.model, "{env:OPENCODE_MODEL}");
  assert.equal("plugin" in config, false);
  assert.equal("instructions" in config, false);
  assert.equal("provider" in config, false);
  assert.equal("enabled_providers" in config, false);
  assert.deepEqual(config.tools, { "*": false, task: true });
  assert.deepEqual(config.mcp["playwright-test"].command, [
    "{env:AIAUTOTEST_NODE_PATH}",
    "{env:AIAUTOTEST_MCP_LAUNCHER_PATH}",
    "{env:AIAUTOTEST_NODE_PATH}",
    "{env:AIAUTOTEST_PLAYWRIGHT_CLI_PATH}",
    "run-test-mcp-server",
  ]);
  assert.equal(config.mcp["playwright-test"].type, "local");
  assert.equal(config.mcp["playwright-test"].enabled, true);
  assert.equal(config.$schema, "https://opencode.ai/config.json");
  const productValues = source.replace(config.$schema, "");
  assert.doesNotMatch(productValues, /(?:[A-Za-z]:[\\/]|\\\\|\bnpx\b|\bnpm\b|api[_-]?key|token|secret)/i);
  assert.deepEqual(
    Object.values(config.mcp).map((entry) => entry.type),
    ["local"],
  );

  const agentNames = Object.keys(config.agent);
  assert.deepEqual(agentNames, [
    "intranet-script-core-orchestrator",
    "playwright-test-planner",
    "playwright-test-generator",
    "playwright-test-healer",
  ]);
  const orchestrator = config.agent["intranet-script-core-orchestrator"];
  assert.equal(orchestrator.mode, "primary");
  assert.match(orchestrator.description, /Planner, Generator, and Healer/i);
  assert.deepEqual(orchestrator.tools, { "*": false, task: true });
  assert.equal(orchestrator.permission["*"], "deny");
  assert.equal(orchestrator.permission.task, "allow");
  for (const denied of ORCHESTRATOR_DENIES) {
    assert.equal(orchestrator.permission[denied], "deny", `${denied} must be denied`);
  }

  for (const expected of ROLE_CONTRACTS) {
    const officialTools = await readOfficialOpenCodeTools(expected.officialSpec);
    const role = config.agent[expected.name];
    assert.equal(role.mode, "subagent", expected.name);
    assert.equal(role.prompt, expected.prompt, expected.name);
    assert.equal(role.permission["*"], "deny", expected.name);
    for (const denied of ["bash", "webfetch", "websearch", "skill", "question", "external_directory", "task"]) {
      assert.equal(role.permission[denied], "deny", `${expected.name} must deny ${denied}`);
    }
    const allowedTools = Object.entries(role.tools)
      .filter(([, allowed]) => allowed === true)
      .map(([name]) => name);
    assert.deepEqual(allowedTools, officialTools, expected.name);
    assert.equal(role.tools["*"], false, expected.name);
    for (const tool of officialTools) {
      assert.equal(role.permission[tool], "allow", `${expected.name} must explicitly allow ${tool}`);
    }
  }

  const planner = config.agent["playwright-test-planner"].tools;
  assert.equal(planner["playwright-test*browser_file_upload"], true);
  assert.equal(planner["playwright-test*browser_network_request"], true);
  assert.equal(planner["playwright-test*browser_network_requests"], true);
  assert.equal(planner["playwright-test*browser_run_code_unsafe"], true);
  assert.equal(config.agent["playwright-test-generator"].tools["playwright-test*browser_file_upload"], true);
  const healer = config.agent["playwright-test-healer"].tools;
  assert.equal(healer.edit, true);
  assert.equal(healer.write, true);
  assert.equal("playwright-test*browser_file_upload" in healer, false);
  assert.equal("playwright-test*browser_run_code_unsafe" in healer, false);
});

test("the packaged role prompts are the LF-normalized Playwright 1.61 official assets", async () => {
  const observedNames = (await fs.readdir(path.join(assetRoot, "prompts"))).sort();
  assert.deepEqual(observedNames, PROMPT_CONTRACTS.map(({ name }) => name).sort());

  for (const { name, canonicalDigest, referenceByteDigest } of PROMPT_CONTRACTS) {
    const bytes = await fs.readFile(path.join(assetRoot, "prompts", name));
    const source = bytes.toString("utf8");
    assert.doesNotMatch(source, /\r/, `${name} must use LF line endings`);
    const canonicalSource = source.endsWith("\n") ? source.slice(0, -1) : source;
    assert.equal(createHash("sha256").update(canonicalSource).digest("hex"), canonicalDigest, name);
    assert.match(referenceByteDigest, /^[a-f0-9]{64}$/, `${name} reference digest metadata`);

    const role = ROLE_CONTRACTS.find((entry) => entry.prompt.includes(name));
    const official = await parseAgentSpec(path.join(officialAgentRoot, role.officialSpec));
    const generated = [
      official.instructions,
      "",
      ...official.examples.map((example) => `<example>${example}</example>`),
    ].join("\n");
    assert.equal(singleTrailingLf(source), singleTrailingLf(generated), `${name} generated prompt`);
  }
});

test("the support matrix identifies the exact Playwright 1.61 official OpenCode agent tool contract", async () => {
  const manifest = JSON.parse(await fs.readFile(
    path.join(root, "config", "intranet-opencode-supported-combinations.json"),
    "utf8",
  ));
  assert.equal(manifest.combinations.length, 1);
  const combination = manifest.combinations[0];
  assert.match(combination.id, /target-independent-pgh/);
  assert.doesNotMatch(combination.id, /loopback|(?:^|-)pg(?:-|$)/);
  assert.match(combination.roleContractVersion, /official-pgh/);
  assert.doesNotMatch(combination.roleContractVersion, /loopback/);
  assert.match(combination.promptPolicyVersion, /target-independent/);
  assert.doesNotMatch(combination.promptPolicyVersion, /loopback|no-secret/);
  assert.equal(
    combination.agentToolContractVersion,
    "playwright-1.61.0-opencode-exact-official-v1",
  );
  const officialTools = [];
  for (const role of ROLE_CONTRACTS) {
    officialTools.push({
      role: role.name,
      tools: await readOfficialOpenCodeTools(role.officialSpec),
    });
  }
  assert.equal(combination.agentToolContractDigest, digest(officialTools));
});

test("the example deployment profile v3 binds the exact official neutral seed bundle and local attestation by reference", async () => {
  const profile = JSON.parse(await fs.readFile(
    path.join(root, "config", "intranet-generation-profile.example.json"),
    "utf8",
  ));
  const runtimeConfiguration = JSON.parse(await fs.readFile(
    path.join(root, "config", "intranet-runtime.example.json"),
    "utf8",
  ));
  const manifestSource = await fs.readFile(seedManifestPath, "utf8");
  const manifest = JSON.parse(manifestSource);
  const manifestPayload = Object.fromEntries(
    Object.entries(manifest).filter(([key]) => key !== "digest"),
  );
  const [seedFile] = manifest.files;
  const seedSource = await fs.readFile(path.join(path.dirname(seedManifestPath), seedFile.path), "utf8");

  assert.equal(profile.schemaVersion, "intranet-generation-profile.v3");
  assert.equal(profile.generationProfile.version, 2);
  assert.equal(profile.targetBinding.version, 2);
  assert.deepEqual(profile.generationProfile.secretRefs, []);
  assert.equal(profile.generationProfile.targetRef.kind, "neutral-target");
  assert.equal(profile.targetBinding.targetClass, "neutral-loopback");
  assert.equal(profile.targetBinding.targetRef.kind, "neutral-target");
  assert.equal(
    profile.targetBinding.baseUrlRef,
    runtimeConfiguration.environmentReferences.targetBaseUrl,
  );
  assert.equal(profile.targetBinding.bindingMacKeyRef, "INTRANET_BINDING_MAC_KEY");
  assert.deepEqual(profile.targetBinding.credentialRef, {
    kind: "opencode-auth",
    id: "TODO-CREDENTIAL-REF",
  });
  assert.deepEqual(profile.targetBinding.modelTransport, {
    endpointHostRef: "INTRANET_MODEL_ENDPOINT_HOST",
    gatewayUrlRef: null,
    httpProxyRef: null,
    httpsProxyRef: null,
    noProxyRef: null,
    nodeExtraCaCertRef: null,
  });
  assert.deepEqual(profile.targetBinding.browserTransport, {
    strategy: "direct",
    proxyRef: null,
  });
  assert.equal(profile.targetBinding.networkPolicyRef, null);
  assert.equal(profile.targetBinding.networkReceipt, null);
  assert.deepEqual(profile.targetBinding.modelEndpointPolicyRef, {
    id: "TODO-ENDPOINT-POLICY",
    digest: "0".repeat(64),
  });
  assert.deepEqual(profile.targetBinding.modelEndpointReceipt, {
    path: "receipts/TODO.model-endpoint.json",
    sha256: "0".repeat(64),
  });
  assert.deepEqual(profile.targetBinding.isolationContractAttestation, {
    path: "receipts/isolation-contract-attestation.json",
    sha256: "0".repeat(64),
  });
  assert.equal("executionIsolationReceipt" in profile.targetBinding, false);
  assert.equal(profile.targetBinding.secretIsolationReceipt, null);
  const forwardedEnvironmentReferences = new Set([
    runtimeConfiguration.environmentReferences.openCodeCliPath,
    runtimeConfiguration.environmentReferences.generationProfilePath,
    runtimeConfiguration.environmentReferences.targetBaseUrl,
    ...runtimeConfiguration.environmentReferences.credentialRefs,
    runtimeConfiguration.environmentReferences.caFileRef,
    runtimeConfiguration.environmentReferences.httpsProxyRef,
    runtimeConfiguration.environmentReferences.noProxyRef,
  ].filter(Boolean));
  for (const requiredReference of [
    profile.targetBinding.baseUrlRef,
    profile.targetBinding.bindingMacKeyRef,
    profile.targetBinding.modelTransport.endpointHostRef,
    ...profile.generationProfile.secretRefs,
  ]) assert.equal(forwardedEnvironmentReferences.has(requiredReference), true, requiredReference);
  assert.deepEqual(profile.targetBinding.seedBundle, {
    id: manifest.id,
    entry: manifest.entry,
    manifest: {
      path: "config/intranet-opencode/seed/manifest.json",
      sha256: rawDigest(manifestSource),
    },
    files: manifest.files,
    digest: manifest.digest,
  });
  assert.equal(manifest.schemaVersion, "intranet-playwright-seed-bundle.v1");
  assert.equal(manifest.entry, "tests/seed.spec.ts");
  assert.equal(manifest.digest, digest(manifestPayload));
  assert.equal(seedFile.sha256, rawDigest(seedSource));
  assert.equal(singleTrailingLf(seedSource), [
    "import { test, expect } from '@playwright/test';",
    "",
    "test.describe('Test group', () => {",
    "  test('seed', async ({ page }) => {",
    "    // generate code here.",
    "  });",
    "});",
    "",
  ].join("\n"));
  assert.doesNotMatch(
    `${manifestSource}\n${seedSource}`,
    /jira|demo\s*bank|demobank|courseware|academic[- ]english|login|src\/data\/testData/i,
  );
});

test("the Generation onboarding example exposes the exact safe schema but remains deliberately unusable", async () => {
  const source = await fs.readFile(
    path.join(root, "config", "intranet-generation-onboarding.example.json"),
    "utf8",
  );
  const input = JSON.parse(source);
  assert.deepEqual(Object.keys(input).sort(), [
    "generationProfile", "model", "provider", "schemaVersion", "targetBinding",
  ]);
  assert.equal(input.schemaVersion, "intranet-generation-onboarding-input.v2");
  assert.match(input.provider, /^<[^>]+>$/u);
  assert.match(input.model, /^<[^>]+>\/<[^>]+>$/u);
  assert.match(input.generationProfile.id, /^<[^>]+>$/u);
  assert.match(input.targetBinding.modelEndpointPolicyRef.id, /^<[^>]+>$/u);
  assert.equal(input.targetBinding.modelEndpointPolicyRef.digest, "0".repeat(64));
  const runtimeConfiguration = JSON.parse(await fs.readFile(
    path.join(root, "config", "intranet-runtime.example.json"),
    "utf8",
  ));
  assert.equal(input.targetBinding.baseUrlRef, "INTRANET_TARGET_BASE_URL");
  assert.equal(
    runtimeConfiguration.environmentReferences.targetBaseUrl,
    input.targetBinding.baseUrlRef,
  );
  const forwardedCredentialRefs = new Set(runtimeConfiguration.environmentReferences.credentialRefs);
  assert.deepEqual(runtimeConfiguration.environmentReferences.credentialRefs, [
    "INTRANET_BINDING_MAC_KEY",
    "INTRANET_MODEL_ENDPOINT_HOST",
    "OPENCODE_AUTH_CONTENT",
  ]);
  for (const requiredRef of [
    input.targetBinding.bindingMacKeyRef,
    input.targetBinding.modelTransport.endpointHostRef,
    "OPENCODE_AUTH_CONTENT",
  ]) assert.equal(forwardedCredentialRefs.has(requiredRef), true, requiredRef);
  assert.doesNotMatch(source, /canary|publicKey|privateKey/iu);
  assert.doesNotMatch(source, /https?:\/\//iu);
  assert.doesNotMatch(source, /(?:password|apiKey|token)\s*:/iu);
});

test("the ordinary Generation collateral documents local reviewed contract attestation without an OS-canary prerequisite", async () => {
  const documentPaths = [
    "release/AGENTS.md",
    "release/README.md",
    "release/docs/CONFIGURATION.zh-CN.md",
    "release/docs/USER-GUIDE.zh-CN.md",
    "release/docs/SECURITY-AND-OFFLINE.zh-CN.md",
    "README.md",
  ];
  const source = (await Promise.all(documentPaths.map(async (relativePath) => (
    fs.readFile(path.join(root, relativePath), "utf8")
  )))).join("\n");

  assert.match(source, /intranet-execution-isolation-contract-attestation\.v1/u);
  assert.match(source, /operator-reviewed-contract/u);
  assert.match(source, /local-schema-digest-hmac-binding-anti-drift/u);
  assert.match(source, /OS_VERIFICATION_EXECUTED=false/u);
  assert.match(source, /INTRANET_TARGET_BASE_URL[\s\S]*AIAUTOTEST_TARGET_BASE_URL/u);
  for (const declaration of [
    "runtime-stage-contract-reviewed",
    "deployment-policy-contract-reviewed",
    "allowlist-contract-reviewed",
    "out-of-band-contract-reviewed",
  ]) assert.match(source, new RegExp(declaration, "u"));
  assert.doesNotMatch(source, /-CanaryReceiptFile|Ed25519|private signing key|expiresAt|24\s*(?:h|小时)/iu);
});

async function readOfficialOpenCodeTools(fileName) {
  const source = await fs.readFile(path.join(officialAgentRoot, fileName), "utf8");
  const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
  assert.ok(frontmatter, `${fileName} official frontmatter`);
  const toolsBlock = frontmatter.match(/(?:^|\r?\n)tools:\r?\n((?:  - .+(?:\r?\n|$))+)/)?.[1];
  assert.ok(toolsBlock, `${fileName} official tools`);
  return toolsBlock
    .split(/\r?\n/)
    .map((line) => line.match(/^  - (.+)$/)?.[1])
    .filter(Boolean)
    .flatMap((tool) => {
      if (tool === "search") return ["ls", "glob", "grep", "read"];
      if (tool === "edit") return ["edit", "write"];
      const [server, name] = tool.split("/");
      return name ? [`${server}*${name}`] : [server];
    });
}

function digest(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function rawDigest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function singleTrailingLf(value) {
  return `${String(value).replace(/\r\n?/g, "\n").replace(/\n+$/, "")}\n`;
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
