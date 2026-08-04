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

test("the support matrix binds the canonical LF bytes shipped to clean release checkouts", async () => {
  const manifest = JSON.parse(await fs.readFile(
    path.join(root, "config", "intranet-opencode-supported-combinations.json"),
    "utf8",
  ));
  const [combination] = manifest.combinations;
  const contracts = [
    {
      name: "data loader",
      path: path.join(root, "src", "data", "testData.ts"),
      digest: combination.dataLoaderDigest,
    },
    {
      name: "MCP launcher",
      path: path.join(assetRoot, "bin", "playwright-mcp-launcher.mjs"),
      digest: combination.mcpLauncherDigest,
    },
  ];

  for (const contract of contracts) {
    const bytes = await fs.readFile(contract.path);
    assert.equal(bytes.includes(0x0d), false, `${contract.name} must use canonical LF bytes`);
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      contract.digest,
      `${contract.name} support-matrix digest`,
    );
  }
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

test("public collateral provides one link-to-first-Generation self-service journey without hidden prompt knowledge", async () => {
  const [rootReadme, packagedReadme, guide, configuration, installation, security] = await Promise.all([
    fs.readFile(path.join(root, "README.md"), "utf8"),
    fs.readFile(path.join(root, "release", "README.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "USER-GUIDE.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "CONFIGURATION.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "INSTALLATION.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "SECURITY-AND-OFFLINE.zh-CN.md"), "utf8"),
  ]);

  assert.match(
    rootReadme,
    /\[[^\]]*(?:客户|首次|用户)[^\]]*\]\(release\/docs\/USER-GUIDE\.zh-CN\.md\)/u,
    "the repository landing page must send customers to the complete journey",
  );
  assert.match(
    packagedReadme,
    /\[[^\]]*(?:客户|首次|用户)[^\]]*\]\(docs\/USER-GUIDE\.zh-CN\.md\)/u,
    "the extracted package landing page must send customers to the complete journey",
  );
  assert.ok(
    rootReadme.indexOf("release/docs/USER-GUIDE.zh-CN.md")
      < rootReadme.indexOf("release/docs/INSTALLATION.zh-CN.md"),
    "the complete journey must precede the installation reference in the repository landing page",
  );
  assert.ok(
    packagedReadme.indexOf("docs/USER-GUIDE.zh-CN.md")
      < packagedReadme.indexOf("docs/INSTALLATION.zh-CN.md"),
    "the complete journey must precede the installation reference in the package landing page",
  );

  const orderedCustomerJourney = [
    /\.zip[\s\S]*\.zip\.sha256[\s\S]*\.build-receipt\.json/u,
    /checksum|SHA-256|摘要/iu,
    /receipt/iu,
    /解包/u,
    /\binstall\b/u,
    /opencode --version/u,
    /opencode auth list/u,
    /\$Provider\s*=/u,
    /opencode models (?:<provider>|\$Provider)/u,
    /\$Model\s*=/u,
    /\$ProjectId\s*=/u,
    /\$TargetClass\s*=/u,
    /1\.18\.9[^。\r\n]*(?:已验证参考版本|verified reference)|(?:已验证参考版本|verified reference)[^。\r\n]*1\.18\.9/iu,
    /\bgeneration-init\b/u,
    /-InstallRoot/u,
    /-OutputRoot/u,
    /-Provider/u,
    /-Model/u,
    /-ProjectId/u,
    /-TargetClass/u,
    /ONBOARDING_INPUT_PATH/u,
    /RUNTIME_CONFIG_PATH/u,
    /MODEL_ENDPOINT_POLICY_PATH/u,
    /MODEL_ENDPOINT_POLICY_SHA256/u,
    /GENERATION_PLAN_PATH/u,
    /REVIEW_DIGEST/u,
    /REQUIRED_ENVIRONMENT_REFERENCES/u,
    /OS_VERIFICATION_EXECUTED=false/u,
    /RandomNumberGenerator/u,
    /32/u,
    /不(?:打印|回显)/u,
    /\$OpenCodeAuthFile\s*=/u,
    /OPENCODE_AUTH_CONTENT/u,
    /INTRANET_TARGET_BASE_URL/u,
    /INTRANET_MODEL_ENDPOINT_HOST/u,
    /OPENCODE_CLI_PATH/u,
    /opencode\.exe/u,
    /INTRANET_GENERATION_PROFILE_PATH/u,
    /MODEL_ENDPOINT_POLICY_PATH[\s\S]*?(?:审阅|检查)/u,
    /GENERATION_PLAN_PATH[\s\S]*?(?:审阅|检查)/u,
    /ConfirmReviewDigest[\s\S]*?REVIEW_DIGEST/u,
    /\bgeneration-seal\b/u,
    /\bgeneration-verify\b/u,
    /\bconfigure\b/u,
    /doctor[\s\S]*-Scope Platform/u,
    /\bverify\b/u,
    /\bstart\b/u,
    /Generation 预检/u,
    /第一次[\s\S]*?(?:调用|访问)[\s\S]*?(?:OpenCode|模型)/u,
    /用户接力/u,
  ];
  let cursor = 0;
  for (const expected of orderedCustomerJourney) {
    const match = expected.exec(guide.slice(cursor));
    assert.ok(match, `missing or out-of-order customer journey step: ${expected}`);
    cursor += match.index + match[0].length;
  }

  assert.doesNotMatch(
    guide,
    /复制[^\n]*intranet-generation-onboarding\.example|(?:手工|自行)[^\n]*(?:发明|填写|构造)[^\n]*(?:ID|digest|摘要)/iu,
    "the ordinary customer journey must not require internal identifiers or the unusable template",
  );
  assert.match(
    guide,
    /\$GenerationSealRoot\s*=\s*Join-Path\s+\$CustomerConfigRoot\s+["'](?:sealed-profile|generation-seal)["']/u,
    "the sealed profile must have a dedicated output root beside the initialization root",
  );
  assert.match(
    guide,
    /\bgeneration-seal\b[^\r\n]*-OutputRoot\s+\$GenerationSealRoot/u,
    "generation-seal must use its dedicated output root",
  );
  assert.doesNotMatch(
    guide,
    /\bgeneration-seal\b[^\r\n]*-OutputRoot\s+\$GenerationRoot/u,
    "generation-seal must not overlap the generation-init output root",
  );
  assert.match(
    guide,
    /\$TargetBaseUrl\s*=\s*Read-Host/u,
    "the customer must see the SUT URL before choosing a target class",
  );
  assert.match(
    guide,
    /\$AllowedTargetClasses\s*=\s*@\(\s*["']neutral-loopback["']\s*,\s*["']reviewed-intranet["']\s*\)/u,
    "the customer must explicitly choose one of the two supported target classes",
  );
  assert.match(
    guide,
    /\$AllowedTargetClasses\s+-notcontains\s+\$TargetClass/u,
    "the copyable PowerShell path must reject every other target class",
  );
  assert.ok(
    guide.indexOf("$TargetBaseUrl = Read-Host") < guide.indexOf("$TargetClass = Read-Host"),
    "the target-class decision must be based on the SUT URL",
  );
  assert.match(
    guide,
    /\$TargetClass\s+-eq\s+["']reviewed-intranet["'][\s\S]*?["']NETWORK_POLICY_PATH["'][\s\S]*?["']NETWORK_POLICY_SHA256["']/u,
    "reviewed-intranet initialization must require the generated network-policy evidence",
  );
  assert.match(
    guide,
    /\$NetworkPolicyPath\s*=\s*\$Init\[["']NETWORK_POLICY_PATH["']\][\s\S]*?Get-FileHash[\s\S]*?NETWORK_POLICY_SHA256[\s\S]*?Get-Content/u,
    "the customer must hash-check and review the generated network policy",
  );
  assert.match(
    guide,
    /neutral-loopback[^。\r\n]*(?:不生成|无需)[^。\r\n]*network policy/iu,
    "neutral-loopback must remain free of a network-policy prerequisite",
  );
  assert.match(
    guide,
    /真实[^。\r\n]*URL[^。\r\n]*(?:只|仅)[^。\r\n]*INTRANET_TARGET_BASE_URL[^。\r\n]*(?:不|不得)[^。\r\n]*(?:artifact|制品|policy|plan)/iu,
    "the real SUT URL must stay environment-only",
  );
  assert.match(
    `${guide}\n${security}`,
    /控制服务[^。\r\n]*loopback[^。\r\n]*；[^。\r\n]*(?:target|SUT)[^。\r\n]*reviewed-intranet/iu,
    "loopback service binding must not be confused with the reviewed target boundary",
  );
  assert.doesNotMatch(
    `${guide}\n${configuration}\n${installation}\n${security}`,
    /(?:target|SUT)[^。\r\n]*(?:只能|仅限|只接受)[^。\r\n]*loopback|(?:普通客户|客户自助)[^。\r\n]*(?:只能|仅限|只接受)[^。\r\n]*neutral-loopback/iu,
    "public collateral must not claim that the SUT is limited to loopback",
  );
});

test("the customer guide extracts the verified archive into a fresh payload root before install", async () => {
  const guide = await fs.readFile(
    path.join(root, "release", "docs", "USER-GUIDE.zh-CN.md"),
    "utf8",
  );

  assert.match(
    guide,
    /if\s*\(Test-Path\s+-LiteralPath\s+\$PayloadRoot\)[\s\S]*?throw[\s\S]*?New-Item\s+-ItemType\s+Directory\s+-Path\s+\$PayloadRoot/u,
    "the copyable PowerShell flow must reject a pre-existing payload root before creating it",
  );
  assert.doesNotMatch(guide, /\bExpand-Archive\b/u);

  const tarCommand = guide.search(/\btar\.exe\s+-xf\s+\$ZipPath\s+-C\s+\$PayloadRoot\b/u);
  assert.notEqual(tarCommand, -1, "the guide must use Windows tar.exe to extract the verified ZIP");
  const tarExitCheck = guide.indexOf("$LASTEXITCODE", tarCommand);
  assert.ok(tarExitCheck > tarCommand, "the guide must check the tar.exe exit code");
  const dispatcherCheck = guide.search(
    /Test-Path\s+-LiteralPath\s+["']\$PayloadRoot\\release\\AIAutoTest\.ps1["']\s+-PathType\s+Leaf/u,
  );
  assert.ok(dispatcherCheck > tarExitCheck, "the guide must verify the extracted dispatcher after tar.exe succeeds");
  const installCommand = guide.indexOf(" install -PayloadRoot", dispatcherCheck);
  assert.ok(installCommand > dispatcherCheck, "the dispatcher file check must precede install");
});

test("public collateral gives rc.8 customers one exact-digest rc.14 upgrade path and rejects unpublished rc.9 through rc.13", async () => {
  const [rootReadme, packagedReadme, guide, installation, releaseNotes] = await Promise.all([
    fs.readFile(path.join(root, "README.md"), "utf8"),
    fs.readFile(path.join(root, "release", "README.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "USER-GUIDE.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "INSTALLATION.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "RELEASE-NOTES.md"), "utf8"),
  ]);

  assert.match(rootReadme, /\[[^\]]*rc\.8[^\]]*rc\.14[^\]]*\]\(release\/docs\/INSTALLATION\.zh-CN\.md#rc8-到-rc14-升级\)/u);
  assert.match(packagedReadme, /\[[^\]]*rc\.8[^\]]*rc\.14[^\]]*\]\(docs\/INSTALLATION\.zh-CN\.md#rc8-到-rc14-升级\)/u);
  assert.match(guide, /\[[^\]]*rc\.8[^\]]*rc\.14[^\]]*\]\(INSTALLATION\.zh-CN\.md#rc8-到-rc14-升级\)/u);
  assert.match(releaseNotes, /\[[^\]]*rc\.8[^\]]*rc\.14[^\]]*\]\(release\/docs\/INSTALLATION\.zh-CN\.md#rc8-到-rc14-升级\)/u);

  const upgrade = installation.match(/## rc\.8 到 rc\.14 升级[\s\S]*?(?=\r?\n## (?!#)|$)/u)?.[0];
  assert.ok(upgrade, "the packaged installation reference must contain the rc.8 to rc.14 procedure");
  const orderedUpgrade = [
    /三个[^。\r\n]*(?:资产|文件)[^。\r\n]*(?:SHA-256|receipt|核验)/iu,
    /\bverify\b/u,
    /\bstop\b/u,
    /\bbackup\b/u,
    /同一[^。\r\n]*InstallRoot/iu,
    /\binstall\b/u,
    /全新[^。\r\n]*(?:generation-init|init)[^。\r\n]*(?:OutputRoot|输出根)/iu,
    /全新[^。\r\n]*(?:generation-seal|seal)[^。\r\n]*(?:OutputRoot|输出根)/iu,
    /不得[^。\r\n]*(?:复用|沿用)[^。\r\n]*rc\.8[^。\r\n]*(?:profile|Generation profile)/iu,
    /\bgeneration-verify\b/u,
    /\bconfigure\b/u,
    /doctor[^\r\n]*-Scope Platform/u,
    /\bverify\b/u,
    /\bstart\b/u,
    /Generation 预检/u,
  ];
  let cursor = 0;
  for (const expected of orderedUpgrade) {
    const match = expected.exec(upgrade.slice(cursor));
    assert.ok(match, `missing or out-of-order rc.14 upgrade step: ${expected}`);
    cursor += match.index + match[0].length;
  }

  assert.match(upgrade, /\$Rc8ReleaseDigest[^\r\n]*\^\[a-f0-9\]\{64\}/u);
  assert.match(upgrade, /\$Rc14ReleaseDigest[^\r\n]*\^\[a-f0-9\]\{64\}/u);
  assert.match(upgrade, /\$Rc14ReleaseDigest[^\r\n]*-eq\s+\$Rc8ReleaseDigest/u);
  assert.match(upgrade, /\$Rc8RollbackOutput\s*=\s*powershell\.exe[^\r\n]*\brollback\b[^\r\n]*-ReleaseId\s+\$Rc8ReleaseDigest/u);
  assert.match(upgrade, /\$Rc8RollbackStatus\s*=\s*\(\(\$Rc8RollbackOutput[^\r\n]*INTRANET_LIFECYCLE/u);
  assert.match(upgrade, /\$Rc8RollbackStatus\s+-cne\s+"PASS"[^\r\n]*首次[^\r\n]*rc\.8[^\r\n]*PASS/u);
  assert.match(upgrade, /\brestore\b[^\r\n]*-BackupPath\s+\$Rc8BackupPath/u);
  assert.match(upgrade, /\$Rc14BackupOutput\s*=\s*powershell\.exe[^\r\n]*\bbackup\b/u);
  assert.match(upgrade, /\$Rc14BackupPath\s*=\s*\(\(\$Rc14BackupOutput[^\r\n]*BACKUP_PATH/u);
  assert.match(upgrade, /IsNullOrWhiteSpace\(\$Rc14BackupPath\)[^\r\n]*Test-Path[^\r\n]*\$Rc14BackupPath/u);

  const rc14ReturnRollback = upgrade.indexOf(" rollback -InstallRoot $InstallRoot -ReleaseId $Rc14ReleaseDigest");
  const rc14ReturnRestore = upgrade.indexOf(" restore -InstallRoot $InstallRoot -BackupPath $Rc14BackupPath", rc14ReturnRollback);
  const rc14ReturnProfile = upgrade.indexOf("$env:INTRANET_GENERATION_PROFILE_PATH = $Rc14GenerationProfilePath", rc14ReturnRestore);
  const rc14ReturnGenerationVerify = upgrade.indexOf(" generation-verify -InstallRoot $InstallRoot -ProfileFile $Rc14GenerationProfilePath", rc14ReturnProfile);
  const rc14ReturnVerify = upgrade.indexOf(" verify -InstallRoot $InstallRoot", rc14ReturnGenerationVerify);
  const rc14ReturnDoctor = upgrade.indexOf(" doctor -InstallRoot $InstallRoot -Scope Platform", rc14ReturnVerify);
  const rc14ReturnStart = upgrade.indexOf(" start -InstallRoot $InstallRoot", rc14ReturnDoctor);
  assert.ok(
    rc14ReturnRollback !== -1
      && rc14ReturnRollback < rc14ReturnRestore
      && rc14ReturnRestore < rc14ReturnProfile
      && rc14ReturnProfile < rc14ReturnGenerationVerify
      && rc14ReturnGenerationVerify < rc14ReturnVerify
      && rc14ReturnVerify < rc14ReturnDoctor
      && rc14ReturnDoctor < rc14ReturnStart,
    "returning to rc.14 must use the exact digest and backup before restoring its profile and verification boundary",
  );

  const rc8ProfileCapture = upgrade.indexOf("$Rc8GenerationProfilePath = $env:INTRANET_GENERATION_PROFILE_PATH");
  const rc14ProfileInjection = upgrade.indexOf("$env:INTRANET_GENERATION_PROFILE_PATH = $Rc14GenerationProfilePath");
  const rc8Restore = upgrade.indexOf(" restore -InstallRoot $InstallRoot -BackupPath $Rc8BackupPath");
  const rc8ProfileReinjection = upgrade.indexOf("$env:INTRANET_GENERATION_PROFILE_PATH = $Rc8GenerationProfilePath", rc8Restore);
  const rc8GenerationVerify = upgrade.indexOf(" generation-verify -InstallRoot $InstallRoot -ProfileFile $Rc8GenerationProfilePath", rc8ProfileReinjection);
  const rc8Verify = upgrade.indexOf(" verify -InstallRoot $InstallRoot", rc8GenerationVerify);
  const rc8Doctor = upgrade.indexOf(" doctor -InstallRoot $InstallRoot -Scope Platform", rc8Verify);
  const rc8Restart = upgrade.indexOf(" start -InstallRoot $InstallRoot", rc8Doctor);
  assert.ok(
    rc8ProfileCapture !== -1 && rc8ProfileCapture < rc14ProfileInjection,
    "the original rc.8 profile path must be captured before rc.14 replaces the process reference",
  );
  assert.ok(
    rc8Restore !== -1
      && rc8Restore < rc8ProfileReinjection
      && rc8ProfileReinjection < rc8GenerationVerify
      && rc8GenerationVerify < rc8Verify
      && rc8Verify < rc8Doctor
      && rc8Doctor < rc8Restart,
    "rollback must restore the rc.8 instance, references, profile, verification and doctor state before restart",
  );
  assert.match(
    upgrade,
    /secret manager[\s\S]{0,320}(?:原始|原)[^。\r\n]*rc\.8[\s\S]{0,320}(?:HMAC|INTRANET_BINDING_MAC_KEY)[\s\S]{0,500}(?:全部|每个|所有)[^。\r\n]*(?:环境引用|reference)/iu,
    "rollback must require the original rc.8 secret-backed environment values",
  );
  assert.match(installation, /## rc\.7 到 rc\.8 升级/u, "the historical rc.7 to rc.8 path must remain available");
  assert.match(
    upgrade,
    /rc\.9[^。\r\n]*(?:从未公开|未公开)[^。\r\n]*不得[^。\r\n]*(?:下载|取得)[^。\r\n]*安装/iu,
    "the current upgrade path must reject the unpublished rc.9 candidate",
  );
  assert.match(
    upgrade,
    /rc\.10[^。\r\n]*(?:从未公开|未公开)[^。\r\n]*不得[^。\r\n]*(?:下载|取得)[^。\r\n]*安装/iu,
    "the current upgrade path must reject the unpublished rc.10 candidate",
  );
  assert.match(
    upgrade,
    /rc\.11[^。\r\n]*(?:从未公开|未公开)[^。\r\n]*不得[^。\r\n]*(?:下载|取得)[^。\r\n]*安装/iu,
    "the current upgrade path must reject the unpublished rc.11 candidate",
  );
  assert.match(
    upgrade,
    /rc\.12[^。\r\n]*(?:从未公开|未公开)[^。\r\n]*不得[^。\r\n]*(?:下载|取得)[^。\r\n]*安装/iu,
    "the current upgrade path must reject the unpublished rc.12 candidate",
  );
  assert.match(
    upgrade,
    /rc\.13[^。\r\n]*(?:从未公开|未公开)[^。\r\n]*不得[^。\r\n]*(?:下载|取得)[^。\r\n]*安装/iu,
    "the current upgrade path must reject the unpublished rc.13 candidate",
  );
  for (const collateral of [upgrade, guide]) {
    assert.match(
      collateral,
      /rc\.9、rc\.10、rc\.11、rc\.12 与 rc\.13 从未公开，也没有已发布资产或可供安装核验的公开 release digest/u,
      "failed candidates may retain local audit digests but have no published install identity",
    );
  }
  assert.doesNotMatch(upgrade, /post-rc\.8 local remediation candidate/iu);
});

test("public collateral preserves the historical exact-digest rc.7 to rc.8 upgrade path", async () => {
  const [packagedReadme, guide, installation] = await Promise.all([
    fs.readFile(path.join(root, "release", "README.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "USER-GUIDE.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "INSTALLATION.zh-CN.md"), "utf8"),
  ]);

  assert.match(packagedReadme, /\[[^\]]*rc\.7[^\]]*rc\.8[^\]]*\]\(docs\/INSTALLATION\.zh-CN\.md#rc7-到-rc8-升级\)/u);
  assert.match(guide, /\[[^\]]*rc\.7[^\]]*rc\.8[^\]]*\]\(INSTALLATION\.zh-CN\.md#rc7-到-rc8-升级\)/u);

  const upgrade = installation.match(/## rc\.7 到 rc\.8 升级[\s\S]*?(?=\r?\n## (?!#)|$)/u)?.[0];
  assert.ok(upgrade, "the packaged installation reference must contain the upgrade procedure");
  const orderedUpgrade = [
    /三个[^。\r\n]*(?:资产|文件)[^。\r\n]*(?:SHA-256|receipt|核验)/iu,
    /\bverify\b/u,
    /\bstop\b/u,
    /\bbackup\b/u,
    /同一[^。\r\n]*InstallRoot/iu,
    /\binstall\b/u,
    /全新[^。\r\n]*(?:generation-init|init)[^。\r\n]*(?:OutputRoot|输出根)/iu,
    /全新[^。\r\n]*(?:generation-seal|seal)[^。\r\n]*(?:OutputRoot|输出根)/iu,
    /不得[^。\r\n]*(?:复用|沿用)[^。\r\n]*rc\.7[^。\r\n]*(?:profile|Generation profile)/iu,
    /\bgeneration-verify\b/u,
    /\bconfigure\b/u,
    /doctor[^\r\n]*-Scope Platform/u,
    /\bverify\b/u,
    /\bstart\b/u,
    /Generation 预检/u,
  ];
  let cursor = 0;
  for (const expected of orderedUpgrade) {
    const match = expected.exec(upgrade.slice(cursor));
    assert.ok(match, `missing or out-of-order upgrade step: ${expected}`);
    cursor += match.index + match[0].length;
  }
  assert.match(upgrade, /\$Rc7ReleaseDigest[^\r\n]*\^\[a-f0-9\]\{64\}/u);
  assert.match(upgrade, /\brollback\b[^\r\n]*-ReleaseId\s+\$Rc7ReleaseDigest/u);
  assert.match(upgrade, /rollback[^。\r\n]*(?:不|不会)[^。\r\n]*(?:配置|instance)[^。\r\n]*(?:回退|恢复)/iu);
  assert.match(upgrade, /\brestore\b[^\r\n]*-BackupPath\s+\$Rc7BackupPath/u);
  const rc7ProfileCapture = upgrade.indexOf("$Rc7GenerationProfilePath = $env:INTRANET_GENERATION_PROFILE_PATH");
  const rc8ProfileInjection = upgrade.indexOf("$env:INTRANET_GENERATION_PROFILE_PATH = $Rc8GenerationProfilePath");
  const rc7Restore = upgrade.indexOf(" restore -InstallRoot $InstallRoot -BackupPath $Rc7BackupPath");
  const rc7ProfileReinjection = upgrade.indexOf("$env:INTRANET_GENERATION_PROFILE_PATH = $Rc7GenerationProfilePath", rc7Restore);
  const rc7GenerationVerify = upgrade.indexOf(" generation-verify -InstallRoot $InstallRoot -ProfileFile $Rc7GenerationProfilePath", rc7ProfileReinjection);
  const rc7Restart = upgrade.indexOf(" start -InstallRoot $InstallRoot", rc7GenerationVerify);
  assert.ok(
    rc7ProfileCapture !== -1 && rc7ProfileCapture < rc8ProfileInjection,
    "the original rc.7 profile path must be captured before rc.8 replaces the process reference",
  );
  assert.ok(
    rc7Restore !== -1
      && rc7Restore < rc7ProfileReinjection
      && rc7ProfileReinjection < rc7GenerationVerify
      && rc7GenerationVerify < rc7Restart,
    "rollback must restore, re-inject, generation-verify, and only then start rc.7",
  );
  assert.match(
    upgrade,
    /secret manager[\s\S]{0,320}(?:原始|原)[^。\r\n]*rc\.7[\s\S]{0,320}(?:HMAC|INTRANET_BINDING_MAC_KEY)[\s\S]{0,500}(?:全部|每个|所有)[^。\r\n]*(?:环境引用|reference)/iu,
    "rollback must require the original rc.7 secret-backed environment values",
  );
  assert.match(
    upgrade.slice(rc7GenerationVerify, rc7Restart),
    /generation-verify[^\r\n]*\r?\nif \(\$LASTEXITCODE -ne 0\) \{ throw/iu,
    "rc.7 generation verification must be checked before restart",
  );
  for (const command of ["configure", "doctor", "verify", "start"]) {
    assert.match(
      upgrade,
      new RegExp(`rc\\.8[^\\r\\n]*${command}|${command}[^\\r\\n]*rc\\.8`, "iu"),
      `rc.8 ${command} must have an explicit failure message`,
    );
  }
  assert.match(upgrade, /已发布的 rc\.8 是不可变制品/u);
});

test("rc.14 release notes distinguish payload identity from purity and explain upgrade impact", async () => {
  const notes = await fs.readFile(path.join(root, "RELEASE-NOTES.md"), "utf8");
  const identity = notes.match(/## Artifact identity and upgrade impact[\s\S]*?(?=\r?\n# |$)/u)?.[0];
  assert.ok(identity, "release notes must expose the artifact identity contract");

  assert.match(
    identity,
    /releaseDigest[^。\r\n]*(?:path|路径)[^。\r\n]*SHA-256[^。\r\n]*(?:size|字节|大小)/iu,
  );
  assert.match(identity, /releaseDigest[^。\r\n]*(?:安装|current pointer|rollback|回滚)/iu);
  assert.match(
    identity,
    /purityDigest[^。\r\n]*(?:purity receipt|纯度回执)[^。\r\n]*(?:通过|PASS|策略)/iu,
  );
  assert.match(
    identity,
    /(?:source|源码)[^。\r\n]*(?:config|配置)[^。\r\n]*(?:docs|文档)[^。\r\n]*(?:closure|闭包)[^。\r\n]*(?:改变|变化)[^。\r\n]*purityDigest/iu,
  );
  assert.match(identity, /rc\.8[^。\r\n]*rc\.14[^。\r\n]*purityDigest[^。\r\n]*(?:不同|变化)/iu);
  assert.match(identity, /\.build-receipt\.json[^。\r\n]*(?:releaseDigest|purityDigest)/u);
  assert.match(identity, /(?:install|verify)[^。\r\n]*RELEASE_DIGEST/u);
  assert.match(identity, /release\/payload-manifest\.json[^。\r\n]*purityDigest/u);
  assert.doesNotMatch(
    identity,
    /purityDigest\s*(?:=|:|为)\s*`?[a-f0-9]{64}`?/iu,
    "untracked exact purity values must not be invented in source release notes",
  );
  assert.doesNotMatch(
    identity,
    /(?:post-rc\.8 local remediation candidate|remediation candidate 候选文档|尚未(?:提交|构建|发布))/iu,
  );
});

test("the customer guide keeps the guided endpoint contract independent of release candidates", async () => {
  const guide = await fs.readFile(
    path.join(root, "release", "docs", "USER-GUIDE.zh-CN.md"),
    "utf8",
  );

  assert.doesNotMatch(
    guide,
    /\brc\.(?:4|5|6)\b/iu,
    "the customer journey must not couple the guided contract to an obsolete release candidate",
  );
});

test("the customer guide obtains the model endpoint hostname from an authoritative source", async () => {
  const guide = await fs.readFile(
    path.join(root, "release", "docs", "USER-GUIDE.zh-CN.md"),
    "utf8",
  );
  const endpointSection = guide.match(/### 5\.3[^\r\n]*[\s\S]*?(?=\r?\n## 6\.)/u)?.[0];
  assert.ok(endpointSection, "the endpoint configuration section must exist");

  assert.match(
    endpointSection,
    /(?:不能|不得)[^。\r\n]*(?:model ID|\$Model)[^。\r\n]*(?:猜|推断)/iu,
    "the endpoint hostname must not be guessed from the selected model ID",
  );
  assert.match(
    endpointSection,
    /gatewayUrlRef[^。\r\n]*null[\s\S]*?(?:私有|private)[^。\r\n]*OPENCODE_CONFIG[\s\S]*?(?:project config|项目配置)[^。\r\n]*(?:禁用|禁止|不读取)/iu,
    "the guide must expose the fixed guided-runtime boundary",
  );
  assert.match(
    endpointSection,
    /(?:custom baseURL|custom gateway)[^。\r\n]*(?:依赖|需要)[^。\r\n]*(?:必须停止|停止)[^。\r\n]*(?:READY|ready)/iu,
    "a provider that depends on a custom endpoint must fail closed instead of claiming readiness",
  );
  assert.match(
    endpointSection,
    /(?:provider 官方 API base URL|组织[^。\r\n]*默认 endpoint[^。\r\n]*egress 登记)/u,
    "the supported default endpoint must use an authoritative API or egress record",
  );
  assert.match(endpointSection, /\$AuthoritativeEndpointBaseUrl\s*=\s*Read-Host/u);
  assert.doesNotMatch(
    endpointSection,
    /\$UsesCustomBaseUrl|\$OpenCodeConfigFile|provider\.<id>\.options\.baseURL|Get-Content[^\r\n]*OpenCodeConfig/u,
    "the guided path must not read or infer a customer OpenCode config",
  );
  assert.match(endpointSection, /\$ModelEndpointHost\s*=\s*\$EndpointUri\.Host/u);
  assert.match(
    endpointSection,
    /\$ModelEndpointHost\s+-match\s+["'][^"']*[\\\/:?#@\[\]][^"']*["'][\s\S]*?throw/u,
    "the final environment value must reject scheme, path, port, and URI punctuation",
  );
  assert.match(
    endpointSection,
    /\$env:INTRANET_MODEL_ENDPOINT_HOST\s*=\s*\$ModelEndpointHost/u,
  );
  assert.match(
    endpointSection,
    /无法[^。\r\n]*(?:权威来源|确认)[^。\r\n]*(?:停止|throw)/iu,
    "the guide must fail closed when the authoritative source is unavailable",
  );
  assert.doesNotMatch(guide, /opencode\s+debug\s+config/iu);
  assert.doesNotMatch(
    endpointSection,
    /OPENCODE_AUTH_CONTENT|OpenCodeAuthFile|auth\.json|Write-(?:Output|Host)[^\r\n]*(?:Config|baseURL|Endpoint)/iu,
    "endpoint discovery must neither read nor print authentication or resolved configuration",
  );
});

test("Generation onboarding freezes explicit model and environment choices across process boundaries", async () => {
  const [guide, configuration, security] = await Promise.all([
    fs.readFile(path.join(root, "release", "docs", "USER-GUIDE.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "CONFIGURATION.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "SECURITY-AND-OFFLINE.zh-CN.md"), "utf8"),
  ]);
  const collateral = `${guide}\n${configuration}\n${security}`;

  assert.match(
    collateral,
    /OpenCode[^。\r\n]*(?:命令|工具调用)[^。\r\n]*(?:独立|不同)[^。\r\n]*(?:进程|process)/iu,
    "the docs must make separate OpenCode tool processes explicit",
  );
  assert.match(
    collateral,
    /\$env:[^。]{0,200}(?:只|仅)[^。]{0,120}当前[^。]{0,120}(?:PowerShell|进程)[^。]{0,120}(?:不会|不能|不自动)[^。]{0,120}(?:持久|继承)/iu,
  );
  assert.match(
    guide,
    /(?:生成|注入)[^。\r\n]*INTRANET_BINDING_MAC_KEY[\s\S]*?generation-seal[\s\S]*?generation-verify[\s\S]*?configure[\s\S]*?start[^。\r\n]*(?:同一|一个)[^。\r\n]*PowerShell[^。\r\n]*(?:进程|会话)/iu,
    "the manual path must stay in one process through start",
  );
  assert.match(
    collateral,
    /自动化[^。]{0,200}(?:同一个|单一)[^。]{0,120}(?:wrapper|包装)[^。]{0,120}进程[^。]{0,120}或者[^。]{0,120}secret manager/iu,
  );
  for (const reference of [
    "INTRANET_BINDING_MAC_KEY",
    "OPENCODE_AUTH_CONTENT",
    "INTRANET_TARGET_BASE_URL",
    "INTRANET_MODEL_ENDPOINT_HOST",
  ]) assert.match(collateral, new RegExp(`重新注入[^。]{0,300}${reference}`, "iu"), reference);
  assert.match(collateral, /不得[^。]{0,200}(?:明文|plaintext)[^。]{0,120}(?:临时文件|temp)/iu);
  assert.match(
    collateral,
    /当前产品[^。]{0,160}(?:不提供|没有)[^。]{0,120}DPAPI[^。]{0,120}Credential Manager/iu,
    "the docs must not claim product-managed Windows secret persistence",
  );

  assert.match(
    guide,
    /复用当前 OpenCode 模型[^。]{0,160}(?:onboarding|首次配置)[^。]{0,120}(?:发现|读取)[^。]{0,120}(?:确认|选择)[^。]{0,120}(?:冻结|封存)/iu,
  );
  assert.match(guide, /当前(?:发布|release)[^。]{0,160}(?:仍|继续)[^。]{0,120}(?:显式|明确)[^。]{0,120}provider[^。]{0,120}model/iu);
  assert.match(guide, /不(?:支持|允许)[^。]{0,160}(?:运行时|runtime)[^。]{0,120}(?:动态继承|自动继承)/iu);
  assert.match(
    guide,
    /私有[^。]{0,160}OPENCODE_CONFIG[^。]{0,160}--model[^。]{0,200}(?:漂移|变更|改变)/iu,
    "private configuration and exact --model must have an operator-facing rationale",
  );

  assert.match(
    guide,
    /opencode-go\/<model-id>[^。]{0,160}(?:不能|不等于)[^。]{0,120}(?:endpoint|hostname)/iu,
  );
  assert.match(
    guide,
    /2026-08-04[^。]{0,160}OpenCode[^。]{0,120}Go[^。]{0,120}opencode\.ai[^。]{0,160}(?:时效|变化|复核)/iu,
    "the known OpenCode Go hostname must be framed as time-sensitive documentation evidence",
  );
  assert.match(guide, /OpenCode 官方[^。]{0,160}(?:Docs|文档)[^。]{0,120}Go/u);
  assert.match(guide, /opencode\.ai[^。]{0,160}(?:不是|不得作为)[^。]{0,160}(?:硬编码|runtime truth|运行时真值)/iu);
});

test("the customer guide binds reviewed-intranet to an explicit target hostname approval", async () => {
  const guide = await fs.readFile(
    path.join(root, "release", "docs", "USER-GUIDE.zh-CN.md"),
    "utf8",
  );

  assert.match(
    guide,
    /\$RequiredEnvironmentReferences[\s\S]*?\$TargetClass\s+-eq\s+["']reviewed-intranet["'][\s\S]*?INTRANET_TARGET_HOST_APPROVAL/u,
    "reviewed-intranet must require the target-host approval environment reference",
  );
  assert.match(
    guide,
    /\$TargetHostApproval\s*=\s*["']exact:\$\(\$TargetUri\.Host\.ToLowerInvariant\(\)\)["']/u,
    "ordinary reviewed-intranet onboarding must default to the exact SUT hostname",
  );
  assert.match(
    guide,
    /(?:组织|管理员)[^。\r\n]*(?:明确批准|批准)[^。\r\n]*(?:整个命名域|整个 DNS|dns suffix)[^。\r\n]*suffix:/iu,
    "suffix approval must require an explicit organization-wide naming-domain decision",
  );
  assert.match(
    guide,
    /@\(\s*["']exact["']\s*,\s*["']suffix["']\s*\)\s+-notcontains\s+\$ApprovalMode/u,
    "the copyable PowerShell path must reject every other approval form",
  );
  assert.match(
    guide,
    /\$env:INTRANET_TARGET_HOST_APPROVAL\s*=\s*\$TargetHostApproval/u,
  );
  assert.match(
    guide,
    /\$TargetClass\s+-eq\s+["']neutral-loopback["'][\s\S]*?Remove-Item\s+Env:INTRANET_TARGET_HOST_APPROVAL/u,
    "neutral-loopback must not carry a target-host approval value",
  );
  assert.match(guide, /hostnameApproval/u);
  assert.match(guide, /operator-approved-host-rule-at-seal-and-runtime/u);
  assert.match(
    guide,
    /INTRANET_TARGET_HOST_APPROVAL[^。\r\n]*(?:只|仅)[^。\r\n]*(?:环境|env)[^。\r\n]*(?:不|不得)[^。\r\n]*(?:policy|plan|profile|receipt)/iu,
    "the approval rule value must remain environment-only",
  );
  assert.match(
    guide,
    /receipt[^。\r\n]*(?:只|仅)[^。\r\n]*(?:mode|模式)[^。\r\n]*(?:HMAC|MAC)/iu,
    "the receipt must disclose only the approval mode and HMAC binding",
  );
  assert.match(
    guide,
    /(?:不|不会|不得)[^。\r\n]*(?:DNS|dns)[^。\r\n]*(?:解析|探测)|(?:不|不会|不得)[^。\r\n]*(?:network|网络)[^。\r\n]*(?:探测|访问)/u,
    "hostname approval must not perform DNS or network probing",
  );
  assert.match(
    guide,
    /公网[^。\r\n]*(?:不能|不得)[^。\r\n]*(?:格式合法|语法合法)[^。\r\n]*(?:批准|获批)/u,
    "a syntactically valid public hostname must never authorize itself",
  );
});

test("the customer guide keeps endpoint and network review outside the UI", async () => {
  const guide = await fs.readFile(
    path.join(root, "release", "docs", "USER-GUIDE.zh-CN.md"),
    "utf8",
  );
  const uiSection = guide.match(/## 8\.[^\r\n]*[\s\S]*?(?=\r?\n## 9\.)/u)?.[0];
  assert.ok(uiSection, "the first Generation UI section must exist");

  assert.doesNotMatch(
    uiSection,
    /页面[^。\r\n]*(?:显示|展示|核对)[^。\r\n]*(?:endpoint|网络|network)/iu,
    "the guide must not claim that sensitive endpoint or network details appear in the UI",
  );
  assert.match(
    uiSection,
    /当前受控 PowerShell 会话/u,
    "endpoint and network review must remain in the operator-controlled session",
  );
  for (const requiredEvidence of [
    "INTRANET_MODEL_ENDPOINT_HOST",
    "INTRANET_TARGET_HOST_APPROVAL",
    "MODEL_ENDPOINT_POLICY_SHA256",
    "NETWORK_POLICY_SHA256",
    "REVIEW_DIGEST",
  ]) assert.match(uiSection, new RegExp(requiredEvidence, "u"), requiredEvidence);
  assert.match(
    uiSection,
    /\$env:INTRANET_MODEL_ENDPOINT_HOST\s+-cne\s+\$ExpectedModelEndpointHost/u,
    "the preflight handoff must detect endpoint-host drift without printing it",
  );
  assert.match(
    uiSection,
    /\$env:INTRANET_TARGET_HOST_APPROVAL\s+-cne\s+\$ExpectedTargetHostApproval/u,
    "reviewed-intranet must detect target-approval drift without printing it",
  );
  assert.match(
    uiSection,
    /页面[^。\r\n]*(?:只|仅)[^。\r\n]*(?:provider|model)[^。\r\n]*toolchain/iu,
    "the UI review promise must be limited to fields the page actually displays",
  );
  const controlledReview = uiSection.indexOf("当前受控 PowerShell 会话");
  const generationPreflight = uiSection.indexOf("运行 Generation 预检");
  assert.ok(controlledReview !== -1 && controlledReview < generationPreflight);
});

test("the customer guide explains the local SUT URL and dataset editors without weakening sealed boundaries", async () => {
  const guide = await fs.readFile(
    path.join(root, "release", "docs", "USER-GUIDE.zh-CN.md"),
    "utf8",
  );
  const uiSection = guide.match(/## 8\.[^\r\n]*[\s\S]*?(?=\r?\n## 9\.)/u)?.[0];
  assert.ok(uiSection, "the first Generation UI section must exist");

  assert.match(uiSection, /被测系统 URL/u);
  assert.match(
    uiSection,
    /neutral-loopback[\s\S]{0,180}(?:页面|UI)[\s\S]{0,120}(?:修改|更新)[\s\S]{0,180}(?:当前服务会话|service session)/iu,
    "loopback target edits must be documented as session-local",
  );
  assert.match(
    uiSection,
    /(?:修改|更新)[\s\S]{0,240}(?:不调用|不会调用)[^。\r\n]*(?:OpenCode|模型)/iu,
    "target editing must be documented as model-off",
  );
  assert.match(
    uiSection,
    /(?:修改|更新)[\s\S]{0,240}(?:失效|重新运行|重跑)[\s\S]{0,120}Generation 预检/iu,
    "changing the target must require a fresh Generation preflight",
  );
  assert.match(
    uiSection,
    /reviewed-intranet[\s\S]{0,180}(?:不能|不可|禁用)[\s\S]{0,120}(?:页面|UI)[\s\S]{0,120}(?:修改|更新)[\s\S]{0,240}(?:重新封存|重封|reseal)/iu,
    "reviewed intranet targets must remain outside the UI mutation boundary",
  );

  assert.match(uiSection, /数据集[^。\r\n]*表单模式/iu);
  assert.match(uiSection, /高级 JSON/iu);
  assert.match(uiSection, /string[\s\S]{0,80}number[\s\S]{0,80}boolean[\s\S]{0,80}null[\s\S]{0,80}object[\s\S]{0,80}array/iu);
  assert.match(
    uiSection,
    /(?:保存|更新)[\s\S]{0,120}(?:不会|不)[\s\S]{0,80}自动[\s\S]{0,80}(?:绑定|改绑)[\s\S]{0,80}任务/iu,
    "dataset saves must not silently rebind a task",
  );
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
