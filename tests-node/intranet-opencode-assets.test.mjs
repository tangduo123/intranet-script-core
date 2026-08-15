import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { createServer } from "node:http";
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

test("the OpenCode product template is target-independent and routes governed commands without model binding", async () => {
  const source = await fs.readFile(templatePath, "utf8");
  const config = JSON.parse(source);

  assert.equal(config.autoupdate, false);
  assert.equal(config.share, "disabled");
  assert.equal(config.snapshot, false);
  assert.equal(Object.hasOwn(config, "model"), false);
  assert.doesNotMatch(source, /OPENCODE_MODEL|MVP1/i);
  assert.equal("plugin" in config, false);
  assert.equal("instructions" in config, false);
  assert.equal("provider" in config, false);
  assert.equal("enabled_providers" in config, false);
  assert.deepEqual(config.tools, { "*": false, task: false });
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

  const expectedCommands = {
    "intranet-opencode-capability-probe": "intranet-opencode-capability-probe",
    "intranet-playwright-plan": "playwright-test-planner",
    "intranet-playwright-generate": "playwright-test-generator",
    "intranet-playwright-heal": "playwright-test-healer",
  };
  assert.deepEqual(Object.keys(config.command), Object.keys(expectedCommands));
  for (const [name, expectedAgent] of Object.entries(expectedCommands)) {
    const command = config.command[name];
    assert.equal(command.template, "$ARGUMENTS", name);
    assert.equal(command.agent, expectedAgent, name);
    assert.equal(command.subtask, true, name);
    assert.equal(Object.hasOwn(command, "model"), false, `${name} must inherit the selected model`);
    assert.equal(Object.hasOwn(command, "variant"), false, `${name} must inherit the selected variant`);
  }

  const agentNames = Object.keys(config.agent);
  assert.deepEqual(agentNames, [
    "intranet-script-core-orchestrator",
    "intranet-opencode-capability-probe",
    "playwright-test-planner",
    "playwright-test-generator",
    "playwright-test-healer",
  ]);
  const orchestrator = config.agent["intranet-script-core-orchestrator"];
  assert.equal(orchestrator.mode, "primary");
  assert.match(orchestrator.description, /Planner, Generator, and Healer/i);
  assert.deepEqual(orchestrator.tools, { "*": false, task: false });
  assert.equal(orchestrator.permission["*"], "deny");
  assert.equal(orchestrator.permission.task, "deny");
  assert.equal(Object.hasOwn(orchestrator, "model"), false);
  assert.equal(Object.hasOwn(orchestrator, "variant"), false);
  for (const denied of ORCHESTRATOR_DENIES) {
    assert.equal(orchestrator.permission[denied], "deny", `${denied} must be denied`);
  }

  const capabilityProbe = config.agent["intranet-opencode-capability-probe"];
  assert.equal(capabilityProbe.mode, "subagent");
  assert.deepEqual(capabilityProbe.tools, { "*": false });
  assert.deepEqual(capabilityProbe.permission, { "*": "deny" });
  assert.equal(Object.hasOwn(capabilityProbe, "model"), false);
  assert.equal(Object.hasOwn(capabilityProbe, "variant"), false);

  for (const expected of ROLE_CONTRACTS) {
    const officialTools = await readOfficialOpenCodeTools(expected.officialSpec);
    const role = config.agent[expected.name];
    assert.equal(role.mode, "subagent", expected.name);
    assert.equal(role.prompt, expected.prompt, expected.name);
    assert.equal(Object.hasOwn(role, "model"), false, `${expected.name} must inherit the selected model`);
    assert.equal(Object.hasOwn(role, "variant"), false, `${expected.name} must inherit the selected variant`);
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
  assert.equal(combination.promptPolicyVersion, "target-independent-official-v6");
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

test("the frozen seed bootstraps the complete governed target path with real Playwright and no model", async (t) => {
  const requestedPaths = [];
  const governedPath = "/governed/seed/bootstrap?mode=model-off";
  const server = createServer((request, response) => {
    requestedPaths.push(request.url);
    response.writeHead(request.url === governedPath ? 200 : 404, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    });
    response.end("<!doctype html><title>Governed seed target</title>");
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));

  const address = server.address();
  const targetUrl = `http://127.0.0.1:${address.port}${governedPath}`;
  const result = await runProcess(process.execPath, [
    path.join(root, "node_modules", "@playwright", "test", "cli.js"),
    "test",
    "config/intranet-opencode/seed/tests/seed.spec.ts",
    "--workers=1",
    "--reporter=line",
  ], {
    cwd: root,
    env: {
      ...process.env,
      AIAUTOTEST_TARGET_BASE_URL: targetUrl,
    },
  });

  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.ok(
    requestedPaths.includes(governedPath),
    `expected Playwright to request ${governedPath}; observed ${JSON.stringify(requestedPaths)}`,
  );
});

test("the example deployment profile v3 binds the exact official neutral seed bundle and local attestation by reference", async () => {
  const profile = JSON.parse(await fs.readFile(
    path.join(root, "config", "intranet-generation-profile.example.json"),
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
  assert.equal(profile.targetBinding.baseUrlRef, "INTRANET_TARGET_BASE_URL");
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
    "    const targetBaseUrl = process.env.AIAUTOTEST_TARGET_BASE_URL;",
    "    if (!targetBaseUrl) {",
    "      throw new Error('AIAUTOTEST_TARGET_BASE_URL is required.');",
    "    }",
    "    await page.goto(targetBaseUrl, { waitUntil: 'domcontentloaded' });",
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
  assert.equal(input.targetBinding.baseUrlRef, "INTRANET_TARGET_BASE_URL");
  assert.doesNotMatch(source, /canary|publicKey|privateKey/iu);
  assert.doesNotMatch(source, /https?:\/\//iu);
  assert.doesNotMatch(source, /(?:password|apiKey|token)\s*:/iu);
});

test("the packaged runtime example remains v3-compatible for frozen lifecycle rollback", async () => {
  const source = await fs.readFile(
    path.join(root, "config", "intranet-runtime.example.json"),
    "utf8",
  );
  const runtimeConfiguration = JSON.parse(source);

  assert.deepEqual(runtimeConfiguration, {
    schemaVersion: "intranet-runtime-config.v3",
    mode: "simple",
    control: { port: 4318 },
  });
  assert.doesNotMatch(source, /proxy/iu);
  assert.doesNotMatch(
    source,
    /OPENCODE_|GENERATION_PROFILE|TARGET_BASE_URL|AUTH_CONTENT|credential|environmentReferences/iu,
  );
});

test("public docs give people and OpenCode one short use-case to Playwright-script quick start", async () => {
  const [rootReadme, packagedReadme, guide, installation] = await Promise.all([
    fs.readFile(path.join(root, "README.md"), "utf8"),
    fs.readFile(path.join(root, "release", "README.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "USER-GUIDE.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "INSTALLATION.zh-CN.md"), "utf8"),
  ]);
  const landingPages = `${rootReadme}\n${packagedReadme}`;
  const firstUseDocs = `${landingPages}\n${guide}`;

  assert.match(rootReadme, /release\/docs\/USER-GUIDE\.zh-CN\.md/u);
  assert.match(packagedReadme, /docs\/USER-GUIDE\.zh-CN\.md/u);
  assert.ok(guide.split(/\r?\n/u).length <= 180, "the first-use guide must stay under 180 lines");
  assert.ok(installation.split(/\r?\n/u).length <= 180, "the install reference must stay under 180 lines");

  const orderedJourney = [
    /\.zip/u,
    /\.zip\.sha256/u,
    /\.build-receipt\.json/u,
    /SHA-256|checksum|摘要/iu,
    /receipt|回执/iu,
    /解包/u,
    /\binstall\b/u,
    /\bsetup\b/u,
    /\bstart\b/u,
    /http:\/\/127\.0\.0\.1:4318\/intranet/u,
    /被测系统 URL/u,
    /用例/u,
    /生成 Playwright 脚本/u,
    /复制/u,
    /下载/u,
  ];
  let cursor = 0;
  for (const expected of orderedJourney) {
    const match = expected.exec(guide.slice(cursor));
    assert.ok(match, `missing or out-of-order quick-start step: ${expected}`);
    cursor += match.index + match[0].length;
  }

  assert.match(
    guide,
    /AIAutoTest\.ps1["']?\s+setup\s+-InstallRoot\s+(?:\$InstallRoot|["']?<[^>]+>["']?)(?:\s+-Port\s+4318)?/u,
  );
  const setupCommand = guide.match(/[^\r\n]*AIAutoTest\.ps1["']?\s+setup[^\r\n]*/u)?.[0] || "";
  assert.doesNotMatch(
    setupCommand,
    /-(?:Provider|Model|HMAC|Profile|Seal|Target\w*|\w*URL|Auth\w*)\b/iu,
    "setup must not bind OpenCode, credentials, a profile, or a SUT",
  );

  assert.match(firstUseDocs, /opencode auth login/u);
  assert.match(firstUseDocs, /opencode auth list/u);
  assert.match(firstUseDocs, /(?:PATH|路径)[^。\r\n]*(?:OpenCode|opencode)|(?:OpenCode|opencode)[^。\r\n]*(?:PATH|路径)/iu);
  assert.doesNotMatch(firstUseDocs, /OpenCode\s+v?\d+\.\d+(?:\.\d+)?/iu);
  assert.match(firstUseDocs, /(?:不使用|不以)\s*`opencode --version`/u);
  assert.doesNotMatch(
    firstUseDocs,
    /能力合同|capability contract|provenance|已验证参考版本|Generation profile|profile digest|generation-seal|generation-plan|generation-verify|REVIEW_DIGEST|INTRANET_BINDING_MAC_KEY|OPENCODE_AUTH_CONTENT/iu,
  );
  assert.doesNotMatch(
    firstUseDocs,
    /Get-Content[^\r\n]{0,120}auth\.json|auth\.json[^\r\n]{0,120}(?:Write-Output|Write-Host)/iu,
  );
  assert.match(firstUseDocs, /不得[^。\r\n]*(?:读取|打印)[^。\r\n]*auth\.json/u);
  assert.match(
    guide,
    /(?:install|setup|start|打开|加载)[^。\r\n]*(?:不调用|不会调用)[^。\r\n]*(?:OpenCode|模型)|(?:安装|初始化|启动|打开|加载)[^。\r\n]*(?:不调用|不会调用)[^。\r\n]*(?:OpenCode|模型)/iu,
  );
  assert.match(
    guide,
    /只有[^。\r\n]*点击[^。\r\n]*生成 Playwright 脚本[^。\r\n]*(?:才会|才可能)[^。\r\n]*(?:OpenCode|模型)/u,
  );
  assert.match(
    guide,
    /被测系统 URL[^。\r\n]*(?:随时|之后|页面)[^。\r\n]*(?:修改|设置)[^。\r\n]*(?:不绑定|不再绑定|无需重新安装)/u,
  );
});

test("public generation docs describe the audited provisional assertion exception and redacted failure diagnostics", async () => {
  const [rootReadme, configuration, operations] = await Promise.all([
    fs.readFile(path.join(root, "README.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "CONFIGURATION.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "OPERATIONS.zh-CN.md"), "utf8"),
  ]);
  const documentation = `${rootReadme}\n${configuration}\n${operations}`;

  assert.match(rootReadme, /唯一例外[\s\S]{0,160}Generator[\s\S]{0,160}browser-assertion[\s\S]{0,160}assertion-not-satisfied[\s\S]{0,200}完整[\s\S]{0,80}checkpoint[\s\S]{0,160}provisional/iu);
  assert.match(rootReadme, /provisional[\s\S]{0,240}Healer[\s\S]{0,120}(?:不得|不能)[\s\S]{0,80}debug[\s\S]{0,80}edit[\s\S]{0,80}change/iu);
  assert.match(rootReadme, /最终[\s\S]{0,120}独立[\s\S]{0,120}Playwright[\s\S]{0,80}JSON[\s\S]{0,160}原[\s\S]{0,80}checkpoint[\s\S]{0,120}通过[\s\S]{0,80}交付/iu);
  assert.match(rootReadme, /其他[\s\S]{0,80}error[\s\S]{0,160}全新[\s\S]{0,80}隔离 stage[\s\S]{0,160}恢复[\s\S]{0,160}失败关闭/iu);
  assert.doesNotMatch(rootReadme, /每个角色完成后[\s\S]{0,160}只有审计通过才会启动下游角色/iu);
  assert.match(documentation, /全新[\s\S]{0,160}隔离 stage[\s\S]{0,200}每个\s*失败角色[\s\S]{0,160}最多[\s\S]{0,80}一次[\s\S]{0,200}原始[\s\S]{0,80}截止时间/iu);
  assert.match(documentation, /role[\s\S]{0,80}eventIndex[\s\S]{0,80}toolClass[\s\S]{0,80}errorClass[\s\S]{0,80}roleAttempt[\s\S]{0,80}recoveryAttempted/iu);
  assert.match(documentation, /不(?:包含|记录)[\s\S]{0,160}工具名[\s\S]{0,80}输入[\s\S]{0,80}输出[\s\S]{0,80}URL[\s\S]{0,80}错误原文/iu);
});

test("upgrade and security references keep advanced work out of first use", async () => {
  const [guide, installation, configuration, security, operatorRules] = await Promise.all([
    fs.readFile(path.join(root, "release", "docs", "USER-GUIDE.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "INSTALLATION.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "CONFIGURATION.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "SECURITY-AND-OFFLINE.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "AGENTS.md"), "utf8"),
  ]);

  assert.doesNotMatch(guide, /\bgeneration-(?:init|plan|seal|verify)\b|REVIEW_DIGEST|INTRANET_BINDING_MAC_KEY/u);
  assert.doesNotMatch([guide, installation].join("\n"), /\brc\.\d+\b/iu);
  const upgrade = installation.match(/## 升级[\s\S]*?(?=\r?\n## |$)/u)?.[0] || "";
  const orderedUpgrade = [/\bstop\b/u, /\bbackup\b/u, /\binstall\b/u, /\bsetup\b/u, /\bverify\b/u, /\bstart\b/u];
  let cursor = 0;
  for (const command of orderedUpgrade) {
    const match = command.exec(upgrade.slice(cursor));
    assert.ok(match, "missing or out-of-order upgrade command: " + command);
    cursor += match.index + match[0].length;
  }

  const configurationAndSecurity = [configuration, security, operatorRules].join("\n");
  assert.match(configurationAndSecurity, /URL 是当前项目\/服务会话设置，可随时修改/u);
  assert.match(configurationAndSecurity, /opencode auth login/u);
  assert.match(configurationAndSecurity, /opencode auth list/u);
  assert.match(configurationAndSecurity, /不得[^。]{0,120}(?:读取|打印)[^。]{0,80}auth\.json/u);
  assert.doesNotMatch(configurationAndSecurity, /Get-Content[^\r\n]*auth\.json|OPENCODE_AUTH_CONTENT/u);
  assert.match(
    configurationAndSecurity,
    /只有用户[^。]{0,120}点击[^。]{0,120}生成 Playwright 脚本[^。]{0,120}(?:才|调用)/u,
  );
});

test("upgrade recovery requires the new dispatcher to restore the retained pre-upgrade backup before start", async () => {
  const [installation, recovery] = await Promise.all([
    fs.readFile(path.join(root, "release", "docs", "INSTALLATION.zh-CN.md"), "utf8"),
    fs.readFile(path.join(root, "release", "docs", "RECOVERY.zh-CN.md"), "utf8"),
  ]);
  const installationRecovery = installation.match(
    /### 升级失败后的回滚恢复[\s\S]*?(?=\r?\n## |$)/u,
  )?.[0] || "";
  const recoveryProcedure = recovery.match(
    /## 升级后的回滚恢复[\s\S]*?(?=\r?\n## |$)/u,
  )?.[0] || "";

  for (const [name, procedure] of [
    ["installation", installationRecovery],
    ["recovery", recoveryProcedure],
  ]) {
    assert.match(procedure, /BACKUP_ID[\s\S]*BACKUP_PATH[\s\S]*BACKUP_RECEIPT_PATH/u, `${name} retained backup evidence`);
    assert.match(
      procedure,
      /(?:只切换|仅切换)[^。\r\n]*(?:release )?pointer[^。\r\n]*(?:不是|不构成)[^。\r\n]*(?:可启动|启动)[^。\r\n]*恢复/iu,
      `${name} pointer-only warning`,
    );
    assert.match(procedure, /(?:rc\.15|新)[^。\r\n]*(?:payload|解包目录)[^。\r\n]*dispatcher/iu, `${name} new dispatcher`);
    const orderedRecovery = [
      /\bstop\b/u,
      /\brollback\b/u,
      /\brestore\b/u,
      /\bverify\b/u,
      /\bdoctor\b/u,
      /\bstart\b/u,
    ];
    let cursor = 0;
    for (const command of orderedRecovery) {
      const match = command.exec(procedure.slice(cursor));
      assert.ok(match, `${name} missing or out-of-order recovery command: ${command}`);
      cursor += match.index + match[0].length;
    }
    assert.doesNotMatch(
      procedure,
      /AIAutoTest\.ps1["']?\s+setup\b/u,
      `${name} recovery must restore the old instance rather than write a new setup`,
    );
  }

  assert.match(
    `${installationRecovery}\n${recoveryProcedure}`,
    /不(?:承诺|执行)[^。\r\n]*自动回滚|不会[^。\r\n]*自动回滚/u,
  );
});

test("operator rules distinguish forbidden manual OpenCode mutation from the request-private execution copy", async () => {
  const source = await fs.readFile(path.join(root, "release", "AGENTS.md"), "utf8");
  const openCodeRules = source.match(/## OpenCode and authentication[\s\S]*?(?=\r?\n## |$)/u)?.[0] || "";

  assert.match(
    openCodeRules,
    /operators?[^.]*must not manually[^.]*bundle[^.]*install[^.]*upgrade[^.]*pin[^.]*copy[^.]*replace\s+OpenCode/iu,
  );
  assert.match(
    openCodeRules,
    /product[^.]*explicit[^.]*single\s+request[^.]*hash-verified[^.]*temporary\s+private\s+execution\s+copy/iu,
  );
  assert.match(
    openCodeRules,
    /private\s+staging[^.]*(?:remove|delete|clean)[^.]*(?:request\s+(?:ends|finishes)|completion)/iu,
  );
  assert.match(
    openCodeRules,
    /private\s+execution\s+copy[^.]*does not[^.]*(?:install|pin)[^.]*replace[^.]*external\s+OpenCode/iu,
  );
  assert.match(openCodeRules, /Never[^.]*copy[^.]*auth\.json/u);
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

function runProcess(command, args, { cwd, env, timeout = 20_000 }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeout);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.once("error", (error) => {
      clearTimeout(timer);
      resolve({ status: null, stdout, stderr: `${stderr}${error.stack || error.message}` });
    });
    child.once("close", (status) => {
      clearTimeout(timer);
      resolve({
        status: timedOut ? null : status,
        stdout,
        stderr: timedOut ? `${stderr}Playwright seed timed out after ${timeout}ms.` : stderr,
      });
    });
  });
}
