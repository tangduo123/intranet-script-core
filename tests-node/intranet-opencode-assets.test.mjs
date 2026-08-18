import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { existsSync } from "node:fs";
import { promises as fs } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { createServer as createNetServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assetRoot = path.join(root, "config", "intranet-opencode");
const templatePath = path.join(assetRoot, "opencode.json.template");
const officialAgentRoot = path.join(root, "node_modules", "playwright", "lib", "agents");
const require = createRequire(import.meta.url);
const { parseAgentSpec } = require(path.join(officialAgentRoot, "agentParser.js"));
const { Client, StdioClientTransport } = require("playwright-core/lib/utilsBundle");
const seedManifestPath = path.join(assetRoot, "seed", "manifest.json");
const sourceMcpLauncherPath = path.join(assetRoot, "bin", "playwright-mcp-launcher.mjs");
const sourceJobRunnerManifestPath = path.join(
  assetRoot,
  "bin",
  "intranet-windows-job-runner.manifest.json",
);
const sourceJobRunnerCarrierPath = path.join(
  assetRoot,
  "bin",
  "intranet-windows-job-runner.exe.hex",
);
const stagedWindowsJobRunnerDirectory = await fs.mkdtemp(
  path.join(os.tmpdir(), "intranet-job-runner-assets-test-"),
);
const stagedMcpLauncherPath = path.join(
  stagedWindowsJobRunnerDirectory,
  "playwright-mcp-launcher.mjs",
);
const stagedWindowsJobRunnerPath = path.join(
  stagedWindowsJobRunnerDirectory,
  "intranet-windows-job-runner.exe",
);
await Promise.all([
  fs.copyFile(sourceMcpLauncherPath, stagedMcpLauncherPath),
  fs.copyFile(
    sourceJobRunnerManifestPath,
    path.join(stagedWindowsJobRunnerDirectory, "intranet-windows-job-runner.manifest.json"),
  ),
  fs.writeFile(
    stagedWindowsJobRunnerPath,
    await decodeJobRunnerCarrierForTest(sourceJobRunnerCarrierPath, sourceJobRunnerManifestPath),
    { flag: "wx" },
  ),
]);
after(() => removeFixtureDirectory(stagedWindowsJobRunnerDirectory));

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
    const officialTools = await readGovernedOpenCodeTools(expected.officialSpec);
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
  assert.equal("playwright-test*test_list" in healer, false);
  assert.equal("playwright-test*test_list" in config.agent["playwright-test-healer"].permission, false);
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
  assert.equal(combination.promptPolicyVersion, "target-independent-official-v8");
  assert.doesNotMatch(combination.promptPolicyVersion, /loopback|no-secret/);
  assert.equal(
    combination.agentToolContractVersion,
    "playwright-1.61.0-opencode-governed-v2",
  );
  const officialTools = [];
  for (const role of ROLE_CONTRACTS) {
    officialTools.push({
      role: role.name,
      tools: await readGovernedOpenCodeTools(role.officialSpec),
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
      path: sourceMcpLauncherPath,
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
  const stagedTemplate = structuredClone(JSON.parse(await fs.readFile(templatePath, "utf8")));
  stagedTemplate.default_agent = "intranet-script-core-orchestrator";
  assert.equal(
    rawDigest(`${JSON.stringify(stagedTemplate, null, 2)}\n`),
    combination.configDigest,
    "staged OpenCode config support-matrix digest",
  );
});

test("the Windows Job Runner is stored only as one canonical lowercase-hex LF carrier", async () => {
  const carrierPath = path.join(assetRoot, "bin", "intranet-windows-job-runner.exe.hex");
  const rawExecutablePath = path.join(assetRoot, "bin", "intranet-windows-job-runner.exe");
  const carrierBytes = await fs.readFile(carrierPath);
  const carrierSource = carrierBytes.toString("utf8");

  assert.equal(carrierBytes.equals(Buffer.from(carrierSource, "utf8")), true);
  assert.match(carrierSource, /^(?:[a-f0-9]{2})+\n$/u);
  assert.equal(carrierSource.slice(0, -1).includes("\n"), false);
  assert.equal(await fileExists(rawExecutablePath), false, "the repository must not track a raw PE");
  assert.match(await fs.readFile(path.join(root, ".gitattributes"), "utf8"), /^\*\.hex text eol=lf$/mu);
});

test("the Windows Job Runner source, normalized executable, and manifest reproduce exactly", {
  skip: process.platform !== "win32",
}, async () => {
  const sourcePath = path.join(assetRoot, "bin", "intranet-windows-job-runner.cs");
  const carrierPath = path.join(assetRoot, "bin", "intranet-windows-job-runner.exe.hex");
  const manifestPath = path.join(assetRoot, "bin", "intranet-windows-job-runner.manifest.json");
  const normalizerPath = path.join(root, "scripts", "intranet-windows-job-runner-build.mjs");
  const [sourceBytes, carrierBytes, manifestBytes, normalizerBytes, launcherSource] = await Promise.all([
    fs.readFile(sourcePath),
    fs.readFile(carrierPath),
    fs.readFile(manifestPath),
    fs.readFile(normalizerPath),
    fs.readFile(sourceMcpLauncherPath, "utf8"),
  ]);
  const carrierSource = carrierBytes.toString("utf8");
  assert.match(carrierSource, /^(?:[a-f0-9]{2})+\n$/u);
  const executableBytes = Buffer.from(carrierSource.slice(0, -1), "hex");
  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  assert.deepEqual(Object.keys(manifest), [
    "schemaVersion",
    "protocolVersion",
    "minimumWindows",
    "source",
    "carrier",
    "executable",
    "compiler",
    "normalizer",
  ]);
  assert.equal(manifest.schemaVersion, "intranet-windows-job-runner-manifest.v2");
  assert.equal(manifest.protocolVersion, "intranet-windows-job-runner.v1");
  assert.deepEqual(manifest.minimumWindows, {
    build: 14393,
    jobListAttribute: "PROC_THREAD_ATTRIBUTE_JOB_LIST",
  });
  assert.deepEqual(manifest.source, {
    path: "intranet-windows-job-runner.cs",
    bytes: sourceBytes.length,
    sha256: rawDigest(sourceBytes),
  });
  assert.deepEqual(manifest.carrier, {
    path: "intranet-windows-job-runner.exe.hex",
    bytes: carrierBytes.length,
    sha256: rawDigest(carrierBytes),
    encoding: "lowercase-hex-lf-utf8.v1",
  });
  assert.deepEqual(manifest.executable, {
    path: "intranet-windows-job-runner.exe",
    bytes: executableBytes.length,
    sha256: rawDigest(executableBytes),
    peMachine: "0x8664",
    architecture: "x64",
    runtime: "netfx4",
  });
  assert.equal(manifest.normalizer.path, "scripts/intranet-windows-job-runner-build.mjs");
  assert.equal(manifest.normalizer.bytes, normalizerBytes.length);
  assert.equal(manifest.normalizer.sha256, rawDigest(normalizerBytes));
  assert.equal(manifest.normalizer.policy, "pe-coff-timestamp-zero-and-module-mvid-zero.v1");
  assert.match(launcherSource, new RegExp(rawDigest(manifestBytes), "u"));
  assert.match(sourceBytes.toString("utf8"), /ProcThreadAttributeJobList[\s\S]*ProcThreadAttributeHandleList/u);
  assert.doesNotMatch(sourceBytes.toString("utf8"), /taskkill|Get-CimInstance|Stop-Process/iu);

  const before = new Set((await fs.readdir(os.tmpdir())).filter((name) => name.startsWith("intranet-job-runner-build-")));
  const result = await runProcess(process.execPath, [normalizerPath], {
    cwd: root,
    env: process.env,
    timeout: 30_000,
  });
  const after = (await fs.readdir(os.tmpdir())).filter(
    (name) => name.startsWith("intranet-job-runner-build-") && !before.has(name),
  );
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    carrierBytes: carrierBytes.length,
    carrierSha256: rawDigest(carrierBytes),
    executableBytes: executableBytes.length,
    executableSha256: rawDigest(executableBytes),
    manifestBytes: manifestBytes.length,
    manifestSha256: rawDigest(manifestBytes),
    sourceSha256: rawDigest(sourceBytes),
  });
  assert.deepEqual(after, [], "reproducibility build must remove both temporary roots");
});

test("the Windows Job Runner build rejects malformed carriers and a source-tree raw PE", {
  skip: process.platform !== "win32",
}, async (t) => {
  const canonicalCarrier = await fs.readFile(sourceJobRunnerCarrierPath, "utf8");
  const nonzeroTimestampExecutable = Buffer.from(canonicalCarrier.slice(0, -1), "hex");
  const nonzeroTimestampPeOffset = nonzeroTimestampExecutable.readUInt32LE(0x3c);
  nonzeroTimestampExecutable.writeUInt32LE(1, nonzeroTimestampPeOffset + 8);
  const scenarios = [
    {
      name: "uppercase hex",
      expected: /JOB_RUNNER_BUILD_CARRIER_INVALID/u,
      carrier: canonicalCarrier.replace(/[a-f]/u, (value) => value.toUpperCase()),
    },
    {
      name: "missing terminal LF",
      expected: /JOB_RUNNER_BUILD_CARRIER_INVALID/u,
      carrier: canonicalCarrier.slice(0, -1),
    },
    {
      name: "extra terminal LF",
      expected: /JOB_RUNNER_BUILD_CARRIER_INVALID/u,
      carrier: `${canonicalCarrier}\n`,
    },
    {
      name: "raw executable sibling",
      expected: /JOB_RUNNER_BUILD_TRACKED_RAW_EXE_FORBIDDEN/u,
      carrier: canonicalCarrier,
      rawExecutable: true,
    },
    {
      name: "decoded PE with nonzero COFF timestamp",
      expected: /JOB_RUNNER_BUILD_PE_SHAPE_INVALID/u,
      carrier: `${nonzeroTimestampExecutable.toString("hex")}\n`,
    },
  ];
  for (const scenario of scenarios) {
    await t.test(scenario.name, async (t) => {
      const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-job-build-negative-"));
      t.after(() => removeFixtureDirectory(fixtureRoot));
      const fixtureScriptDirectory = path.join(fixtureRoot, "scripts");
      const fixtureAssetDirectory = path.join(fixtureRoot, "config", "intranet-opencode", "bin");
      await Promise.all([
        fs.mkdir(fixtureScriptDirectory, { recursive: true }),
        fs.mkdir(fixtureAssetDirectory, { recursive: true }),
      ]);
      await Promise.all([
        fs.copyFile(
          path.join(root, "scripts", "intranet-windows-job-runner-build.mjs"),
          path.join(fixtureScriptDirectory, "intranet-windows-job-runner-build.mjs"),
        ),
        fs.copyFile(
          path.join(assetRoot, "bin", "intranet-windows-job-runner.cs"),
          path.join(fixtureAssetDirectory, "intranet-windows-job-runner.cs"),
        ),
        fs.copyFile(
          sourceJobRunnerManifestPath,
          path.join(fixtureAssetDirectory, "intranet-windows-job-runner.manifest.json"),
        ),
        fs.writeFile(
          path.join(fixtureAssetDirectory, "intranet-windows-job-runner.exe.hex"),
          scenario.carrier,
          "utf8",
        ),
      ]);
      if (scenario.rawExecutable) {
        await fs.copyFile(
          stagedWindowsJobRunnerPath,
          path.join(fixtureAssetDirectory, "intranet-windows-job-runner.exe"),
        );
      }

      const result = await runProcess(process.execPath, [
        path.join(fixtureScriptDirectory, "intranet-windows-job-runner-build.mjs"),
      ], {
        cwd: fixtureRoot,
        env: process.env,
        timeout: 30_000,
      });
      assert.equal(result.status, 1, result.stdout);
      assert.match(result.stderr, scenario.expected);
    });
  }
});

test("the Windows Job Runner accepts one-byte prelude writes and exposes only target stdio and environment", {
  skip: process.platform !== "win32",
  timeout: 30_000,
}, async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-job-runner-wire-"));
  t.after(() => removeFixtureDirectory(stage));
  const fakeTarget = path.join(stage, "fake-target.mjs");
  await fs.writeFile(fakeTarget, [
    "const chunks = [];",
    "process.stdin.on(\"data\", (chunk) => chunks.push(Buffer.from(chunk)));",
    "process.stdin.once(\"end\", () => {",
    "  process.stdout.write(JSON.stringify({",
    "    arguments: process.argv.slice(2),",
    "    input: Buffer.concat(chunks).toString(\"base64\"),",
    "    marker: process.env.JOB_TARGET_MARKER || null,",
    "    runnerOnly: process.env.RUNNER_ONLY_MARKER || null,",
    "  }));",
    "});",
    "",
  ].join("\n"), "utf8");
  const targetEnvironment = {
    JOB_TARGET_MARKER: "explicit-target-environment",
    SystemRoot: process.env.SystemRoot,
    WINDIR: process.env.WINDIR,
  };
  const targetArguments = [fakeTarget, "space value", 'quote"value', "trailing\\"];
  const prelude = encodeJobRunnerPreludeForTest({
    arguments: targetArguments,
    command: process.execPath,
    environment: targetEnvironment,
    workingDirectory: stage,
  });
  const runner = spawn(stagedWindowsJobRunnerPath, [], {
    cwd: stage,
    env: definedEnvironment({
      SystemRoot: process.env.SystemRoot,
      WINDIR: process.env.WINDIR,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      RUNNER_ONLY_MARKER: "must-not-reach-target",
    }),
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const stdoutChunks = [];
  const stderrChunks = [];
  runner.stdout.on("data", (chunk) => { stdoutChunks.push(Buffer.from(chunk)); });
  runner.stderr.on("data", (chunk) => { stderrChunks.push(Buffer.from(chunk)); });
  const expectedReady = Buffer.from(`INTRAJOBREADY1 ${prelude.digest}\n`, "ascii");
  for (const byte of prelude.bytes) {
    await writeStreamChunk(runner.stdin, Buffer.from([byte]));
  }
  await waitForCapturedBytes(stderrChunks, expectedReady.length, 10_000);
  assert.deepEqual(Buffer.concat(stderrChunks), expectedReady);
  const commit = Buffer.from(`INTRAJOBCOMMIT1 ${prelude.digest}\n`, "ascii");
  const targetInput = Buffer.from("target-only-普通\r\n", "utf8");
  runner.stdin.end(Buffer.concat([commit, targetInput]));
  const status = await waitForClose(runner, 15_000);
  const observed = JSON.parse(Buffer.concat(stdoutChunks).toString("utf8"));

  assert.equal(status, 0);
  assert.deepEqual(Buffer.concat(stderrChunks), expectedReady);
  assert.deepEqual(observed.arguments, targetArguments.slice(1));
  assert.equal(observed.input, targetInput.toString("base64"));
  assert.equal(observed.marker, "explicit-target-environment");
  assert.equal(observed.runnerOnly, null);
});

test("the Windows Job Runner fails closed without stdout or stderr on an invalid prelude", {
  skip: process.platform !== "win32",
}, async () => {
  const result = await runProcessWithInput(
    stagedWindowsJobRunnerPath,
    [],
    {
      cwd: root,
      env: definedEnvironment({
        SystemRoot: process.env.SystemRoot,
        WINDIR: process.env.WINDIR,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
      }),
      input: Buffer.from([0x49]),
    },
  );

  assert.equal(result.status, 241);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "");
});

test("the Windows Job Runner owns no target outside its locked parent lifetime", {
  skip: process.platform !== "win32",
  timeout: 60_000,
}, async (t) => {
  for (const phase of ["partial-prelude", "ready", "commit", "target"]) {
    await t.test(phase, async (t) => {
      const stage = await fs.mkdtemp(path.join(os.tmpdir(), `intranet-job-parent-${phase}-`));
      const recordedPids = [];
      let controller;
      t.after(async () => {
        try {
          controller?.kill("SIGTERM");
        } catch {}
        for (const pid of recordedPids) {
          try {
            process.kill(pid, "SIGTERM");
          } catch {}
        }
        await removeFixtureDirectory(stage);
      });
      const fakeTarget = path.join(stage, "parent-bound-target.mjs");
      const controllerPath = path.join(stage, "controller.mjs");
      const runnerPath = stagedWindowsJobRunnerPath;
      await fs.writeFile(fakeTarget, [
        'import { spawn } from "node:child_process";',
        'import { writeFileSync } from "node:fs";',
        'import path from "node:path";',
        'writeFileSync(path.join(process.cwd(), "target.pid"), String(process.pid));',
        'const leaf = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { detached: true, stdio: "ignore", windowsHide: true });',
        "leaf.unref();",
        'writeFileSync(path.join(process.cwd(), "leaf.pid"), String(leaf.pid));',
        "process.stdin.resume();",
        "setInterval(() => {}, 1000);",
        "",
      ].join("\n"), "utf8");
      const prelude = encodeJobRunnerPreludeForTest({
        arguments: [fakeTarget],
        command: process.execPath,
        environment: {
          SystemRoot: process.env.SystemRoot,
          WINDIR: process.env.WINDIR,
        },
        workingDirectory: stage,
      });
      await fs.writeFile(controllerPath, [
        'import { spawn } from "node:child_process";',
        'import { existsSync, writeFileSync } from "node:fs";',
        'import path from "node:path";',
        `const phase = ${JSON.stringify(phase)};`,
        `const runner = spawn(${JSON.stringify(runnerPath)}, [], {`,
        `  cwd: ${JSON.stringify(stage)},`,
        `  env: ${JSON.stringify(definedEnvironment({
          SystemRoot: process.env.SystemRoot,
          WINDIR: process.env.WINDIR,
          TEMP: process.env.TEMP,
          TMP: process.env.TMP,
        }))},`,
        '  stdio: ["pipe", "pipe", "pipe"],',
        "  windowsHide: true,",
        "});",
        `writeFileSync(path.join(${JSON.stringify(stage)}, "helper.pid"), String(runner.pid));`,
        "runner.stdout.resume();",
        "const stderr = [];",
        "runner.stderr.on(\"data\", (chunk) => stderr.push(Buffer.from(chunk)));",
        `const prelude = Buffer.from(${JSON.stringify(prelude.bytes.toString("base64"))}, "base64");`,
        `const ready = Buffer.from(${JSON.stringify(`INTRAJOBREADY1 ${prelude.digest}\n`)}, "ascii");`,
        `const commit = Buffer.from(${JSON.stringify(`INTRAJOBCOMMIT1 ${prelude.digest}\n`)}, "ascii");`,
        "const write = (bytes) => new Promise((resolve, reject) => runner.stdin.write(bytes, (error) => error ? reject(error) : resolve()));",
        "const waitFor = async (predicate) => {",
        "  const deadline = Date.now() + 10000;",
        "  while (Date.now() < deadline) { if (predicate()) return; await new Promise((resolve) => setTimeout(resolve, 10)); }",
        "  throw new Error(\"controller timeout\");",
        "};",
        "if (phase === \"partial-prelude\") {",
        "  await write(prelude.subarray(0, 1));",
        "} else {",
        "  await write(prelude);",
        "  await waitFor(() => Buffer.concat(stderr).equals(ready));",
        "  if (phase === \"commit\" || phase === \"target\") await write(commit);",
        `  if (phase === "target") await waitFor(() => existsSync(path.join(${JSON.stringify(stage)}, "target.pid")));`,
        "}",
        `writeFileSync(path.join(${JSON.stringify(stage)}, "phase.ready"), "ready");`,
        "setInterval(() => {}, 1000);",
        "",
      ].join("\n"), "utf8");
      controller = spawn(process.execPath, [controllerPath], {
        cwd: stage,
        env: process.env,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
      const controllerDiagnostics = [];
      controller.stdout.resume();
      controller.stderr.on("data", (chunk) => { controllerDiagnostics.push(Buffer.from(chunk)); });
      await waitForFile(path.join(stage, "phase.ready"), 15_000);
      const helperPid = Number(await fs.readFile(path.join(stage, "helper.pid"), "utf8"));
      recordedPids.push(helperPid);
      controller.kill("SIGTERM");
      await waitForClose(controller, 10_000);
      assert.equal(
        await waitForProcessExit(helperPid, 5_000),
        true,
        Buffer.concat(controllerDiagnostics).toString("utf8"),
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      const targetPid = await readOptionalPid(path.join(stage, "target.pid"));
      const leafPid = await readOptionalPid(path.join(stage, "leaf.pid"));
      for (const pid of [targetPid, leafPid]) {
        if (pid === null) continue;
        recordedPids.push(pid);
        assert.equal(await waitForProcessExit(pid, 5_000), true, `${phase} leaked PID ${pid}`);
      }
      if (phase === "partial-prelude" || phase === "ready") {
        assert.equal(targetPid, null, `${phase} must not create the target`);
      }
    });
  }
});

test("the Windows Job Runner rejects wrong, partial, missing, and body-substituted COMMIT bytes before target spawn", {
  skip: process.platform !== "win32",
}, async (t) => {
  const scenarios = [
    { name: "wrong COMMIT", value: Buffer.from("INTRAJOBCOMMIT1 " + "0".repeat(64) + "\n", "ascii") },
    { name: "partial COMMIT", value: Buffer.from("INTRAJOBCOMMIT1 ", "ascii") },
    { name: "missing COMMIT", value: Buffer.alloc(0) },
    { name: "body substituted for COMMIT", value: Buffer.from("target-body-must-not-run\n", "utf8") },
  ];
  for (const scenario of scenarios) {
    await t.test(scenario.name, async (t) => {
      const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-job-commit-negative-"));
      t.after(() => removeFixtureDirectory(stage));
      const targetMarker = path.join(stage, "target.started");
      const fakeTarget = path.join(stage, "must-not-start.mjs");
      await fs.writeFile(fakeTarget, [
        'import { writeFileSync } from "node:fs";',
        'writeFileSync("target.started", "started");',
        "",
      ].join("\n"), "utf8");
      const prelude = encodeJobRunnerPreludeForTest({
        arguments: [fakeTarget],
        command: process.execPath,
        environment: { SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR },
        workingDirectory: stage,
      });
      const runner = spawn(stagedWindowsJobRunnerPath, [], {
        cwd: stage,
        env: definedEnvironment({
          SystemRoot: process.env.SystemRoot,
          WINDIR: process.env.WINDIR,
          TEMP: process.env.TEMP,
          TMP: process.env.TMP,
        }),
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
      const stdoutChunks = [];
      const stderrChunks = [];
      runner.stdout.on("data", (chunk) => { stdoutChunks.push(Buffer.from(chunk)); });
      runner.stderr.on("data", (chunk) => { stderrChunks.push(Buffer.from(chunk)); });
      await writeStreamChunk(runner.stdin, prelude.bytes);
      const expectedReady = Buffer.from(`INTRAJOBREADY1 ${prelude.digest}\n`, "ascii");
      await waitForCapturedBytes(stderrChunks, expectedReady.length, 10_000);
      assert.deepEqual(Buffer.concat(stderrChunks), expectedReady);
      runner.stdin.end(scenario.value);
      const status = await waitForClose(runner, 10_000);

      assert.equal(status, 244, scenario.name);
      assert.equal(Buffer.concat(stdoutChunks).length, 0, scenario.name);
      assert.deepEqual(Buffer.concat(stderrChunks), expectedReady, scenario.name);
      await assert.rejects(fs.access(targetMarker), scenario.name);
    });
  }
});

test("the governed MCP launcher replaces model-supplied Generator setup arguments with stage-controlled bindings", async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-policy-"));
  t.after(() => fs.rm(stage, { recursive: true, force: true }));
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const planPath = "plans/AUT-000001.plan.md";
  const seedPath = "tests/seed.spec.ts";
  const plan = "# 受控计划\r\n\r\n1. Open the governed target.\r\n";
  const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
  await Promise.all([
    fs.mkdir(outputDirectory, { recursive: true }),
    fs.mkdir(path.join(stage, "plans"), { recursive: true }),
    fs.mkdir(path.join(stage, "tests"), { recursive: true }),
  ]);
  await Promise.all([
    fs.writeFile(path.join(stage, ...planPath.split("/")), plan, "utf8"),
    fs.writeFile(path.join(stage, ...seedPath.split("/")), "// governed seed\n", "utf8"),
    fs.writeFile(fakeCli, "process.stdin.pipe(process.stdout);\n", "utf8"),
  ]);
  const request = {
    jsonrpc: "2.0",
    id: 7,
    method: "tools/call",
    params: {
      name: "generator_setup_page",
      arguments: { value: "unterminated..." },
    },
  };
  const result = await runProcessWithInput(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_PLAN_SHA256: rawDigest(plan),
      AIAUTOTEST_MCP_PLAN_PATH: planPath,
      AIAUTOTEST_MCP_PROJECT: "chromium",
      AIAUTOTEST_MCP_ROLE: "generator",
      AIAUTOTEST_MCP_SEED_SHA256: rawDigest("// governed seed\n"),
      AIAUTOTEST_MCP_SEED_PATH: seedPath,
    },
    input: `${JSON.stringify(request)}\n`,
  });

  assert.equal(result.status, 0, result.stderr);
  const observed = JSON.parse(result.stdout);
  assert.deepEqual(observed.params.arguments, {
    plan,
    project: "chromium",
    seedFile: seedPath,
  });
  assert.equal("value" in observed.params.arguments, false);
});

test("the governed MCP launcher preserves ordinary MCP traffic byte for byte without a role binding", async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-transparent-"));
  t.after(() => fs.rm(stage, { recursive: true, force: true }));
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
  const childOutput = Buffer.from(
    ' { "jsonrpc" : "2.0", "id" : 1, "result" : { "tools" : [] } }\r\n',
    "utf8",
  );
  const clientInput = Buffer.from([
    ' { "jsonrpc" : "2.0", "id" : 1, "method" : "tools/list", "params" : {} }\r\n',
    '{"jsonrpc":"2.0","method":"notifications/initialized","params":{"label":"普通消息"}}\n',
    '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"browser_snapshot","arguments":{"intent":"observe"}}}\n',
  ].join(""), "utf8");
  await fs.mkdir(outputDirectory);
  await fs.writeFile(fakeCli, [
    `process.stdout.write(Buffer.from(${JSON.stringify(childOutput.toString("base64"))}, "base64"));`,
    "process.stdin.pipe(process.stdout);",
    "",
  ].join("\n"), "utf8");

  const result = await runProcessWithInput(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
    },
    input: clientInput,
  });

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdoutBytes, Buffer.concat([childOutput, clientInput]));
});

test("the governed MCP launcher preserves split multibyte UTF-8 and CRLF frames byte for byte", async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-split-utf8-"));
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
  let launcher;
  t.after(async () => {
    try {
      launcher?.kill("SIGTERM");
    } catch {}
    await removeFixtureDirectory(stage);
  });
  await fs.mkdir(outputDirectory);
  await fs.writeFile(fakeCli, "process.stdin.pipe(process.stdout);\n", "utf8");
  const input = Buffer.from(
    '{"jsonrpc":"2.0","id":3,"method":"tools/list","params":{"label":"跨块普通消息"}}\r\n',
    "utf8",
  );
  const splitStart = input.indexOf(Buffer.from("跨", "utf8"));
  assert.notEqual(splitStart, -1);
  launcher = spawn(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
    },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const stdoutChunks = [];
  const stderrChunks = [];
  launcher.stdout.on("data", (chunk) => { stdoutChunks.push(Buffer.from(chunk)); });
  launcher.stderr.on("data", (chunk) => { stderrChunks.push(Buffer.from(chunk)); });
  const chunks = [
    input.subarray(0, splitStart + 1),
    input.subarray(splitStart + 1, splitStart + 2),
    input.subarray(splitStart + 2),
  ];
  for (const chunk of chunks) {
    assert.equal(launcher.stdin.write(chunk), true);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  launcher.stdin.end();
  const status = await waitForClose(launcher, 15_000);
  const stderr = Buffer.concat(stderrChunks).toString("utf8");

  assert.equal(status, 0, stderr);
  assert.equal(stderr, "");
  assert.deepEqual(Buffer.concat(stdoutChunks), input);
});

test("the governed MCP launcher rejects every incomplete Generator binding before spawning the child", async (t) => {
  const missingKeys = [
    "AIAUTOTEST_MCP_PLAN_PATH",
    "AIAUTOTEST_MCP_PLAN_SHA256",
    "AIAUTOTEST_MCP_PROJECT",
    "AIAUTOTEST_MCP_SEED_PATH",
    "AIAUTOTEST_MCP_SEED_SHA256",
  ];

  for (const missingKey of missingKeys) {
    await t.test(missingKey, async (t) => {
      const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-binding-required-"));
      t.after(() => fs.rm(stage, { recursive: true, force: true }));
      const outputDirectory = path.join(stage, ".playwright-mcp");
      const planPath = "plans/AUT-000001.plan.md";
      const seedPath = "tests/seed.spec.ts";
      const plan = "# controlled plan\n";
      const seed = "// controlled seed\n";
      const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
      const childStartedPath = path.join(stage, "child-started.txt");
      await Promise.all([
        fs.mkdir(outputDirectory, { recursive: true }),
        fs.mkdir(path.join(stage, "plans"), { recursive: true }),
        fs.mkdir(path.join(stage, "tests"), { recursive: true }),
      ]);
      await Promise.all([
        fs.writeFile(path.join(stage, ...planPath.split("/")), plan, "utf8"),
        fs.writeFile(path.join(stage, ...seedPath.split("/")), seed, "utf8"),
        fs.writeFile(fakeCli, [
          'import { writeFileSync } from "node:fs";',
          'writeFileSync("child-started.txt", "started");',
          "process.exit(0);",
          "",
        ].join("\n"), "utf8"),
      ]);
      const environment = {
        ...process.env,
        AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
        AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
        AIAUTOTEST_MCP_PLAN_PATH: planPath,
        AIAUTOTEST_MCP_PLAN_SHA256: rawDigest(plan),
        AIAUTOTEST_MCP_PROJECT: "chromium",
        AIAUTOTEST_MCP_ROLE: "generator",
        AIAUTOTEST_MCP_SEED_PATH: seedPath,
        AIAUTOTEST_MCP_SEED_SHA256: rawDigest(seed),
      };
      delete environment[missingKey];
      const result = await runProcessWithInput(process.execPath, [
        stagedMcpLauncherPath,
        process.execPath,
        fakeCli,
        "run-test-mcp-server",
      ], {
        cwd: stage,
        env: environment,
        input: "",
      });

      assert.equal(result.status, 70, missingKey);
      assert.equal(result.stdout, "", missingKey);
      assert.equal(result.stderr, "MCP_LAUNCHER_GENERATOR_BINDING_REQUIRED\n", missingKey);
      await assert.rejects(fs.access(childStartedPath), missingKey);
    });
  }
});

test("the governed MCP launcher requires a complete Healer pretest binding before spawning the child", async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-binding-required-"));
  t.after(() => fs.rm(stage, { recursive: true, force: true }));
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
  const childStartedPath = path.join(stage, "child-started.txt");
  await fs.mkdir(outputDirectory, { recursive: true });
  await fs.writeFile(fakeCli, [
    'import { writeFileSync } from "node:fs";',
    'writeFileSync("child-started.txt", "started");',
    "process.exit(0);",
    "",
  ].join("\n"), "utf8");

  const result = await runProcessWithInput(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_ROLE: "healer",
    },
    input: "",
  });

  assert.equal(result.status, 70);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "MCP_LAUNCHER_HEALER_PRETEST_REQUIRED\n");
  await assert.rejects(fs.access(childStartedPath));
});

test("the governed MCP launcher rejects a non-canonical Healer broker token before connecting", async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-token-invalid-"));
  t.after(() => fs.rm(stage, { recursive: true, force: true }));
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
  const childStartedPath = path.join(stage, "child-started.txt");
  await fs.mkdir(outputDirectory, { recursive: true });
  await fs.writeFile(fakeCli, [
    'import { writeFileSync } from "node:fs";',
    'writeFileSync("child-started.txt", "started");',
    "process.exit(0);",
    "",
  ].join("\n"), "utf8");

  const result = await runProcessWithInput(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_HEALER_PRETEST_ENDPOINT: process.platform === "win32"
        ? "\\\\.\\pipe\\intranet-healer-pretest-unused"
        : path.join(stage, "unused.sock"),
      AIAUTOTEST_HEALER_PRETEST_TOKEN: "AB".repeat(32),
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_ROLE: "healer",
    },
    input: "",
  });

  assert.equal(result.status, 70);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "MCP_LAUNCHER_HEALER_PRETEST_INVALID\n");
  await assert.rejects(fs.access(childStartedPath));
});

test("the governed MCP launcher withholds unauthenticated or malformed Healer broker responses", async (t) => {
  const scenarios = [
    {
      name: "wrong response MAC",
      mutate({ response }) {
        return `${canonicalJson({ ...response, mac: "00".repeat(32) })}\n`;
      },
    },
    {
      name: "signed wrong nonce",
      mutate({ response }) {
        const unsigned = { ...response, nonce: "11".repeat(32) };
        delete unsigned.mac;
        return `${canonicalJson({ ...unsigned, mac: brokerMac("fe".repeat(32), unsigned) })}\n`;
      },
    },
    {
      name: "signed application rejection",
      mutate({ response }) {
        const unsigned = { ...response, accepted: false, result: {} };
        delete unsigned.mac;
        return `${canonicalJson({ ...unsigned, mac: brokerMac("fe".repeat(32), unsigned) })}\n`;
      },
    },
    {
      name: "noncanonical JSON",
      mutate({ response }) {
        return `${JSON.stringify(response)}\n`;
      },
    },
    {
      name: "multiple response frames",
      mutate({ response }) {
        const frame = `${canonicalJson(response)}\n`;
        return `${frame}${frame}`;
      },
    },
    {
      name: "oversized response",
      mutate() {
        return Buffer.alloc((16 * 1024) + 1, 0x20);
      },
    },
    {
      name: "response EOF without a frame",
      mutate() {
        return Buffer.alloc(0);
      },
    },
    {
      name: "response timeout",
      mutate() {
        return null;
      },
      minimumDurationMs: 4_500,
    },
  ];
  for (const scenario of scenarios) {
    await t.test(scenario.name, async (t) => {
      const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-broker-reject-"));
      t.after(() => fs.rm(fixtureRoot, { recursive: true, force: true }));
      const stagingRoot = path.join(fixtureRoot, "staging");
      const stage = path.join(stagingRoot, "generation-fixture");
      const workingDirectory = path.join(stagingRoot, "healer-execution-fixture");
      const configPath = path.join(workingDirectory, "playwright.config.ts");
      const outputDirectory = path.join(stage, ".playwright-mcp");
      const fakeCli = path.join(fixtureRoot, "fake-playwright-cli.mjs");
      const childStartedPath = path.join(fixtureRoot, "child-started.txt");
      await Promise.all([
        fs.mkdir(outputDirectory, { recursive: true }),
        fs.mkdir(workingDirectory, { recursive: true }),
      ]);
      await Promise.all([
        fs.writeFile(configPath, "export default {};\n", "utf8"),
        fs.writeFile(fakeCli, [
          'import { writeFileSync } from "node:fs";',
          `writeFileSync(${JSON.stringify(childStartedPath)}, "started");`,
          "process.exit(0);",
          "",
        ].join("\n"), "utf8"),
      ]);
      const token = "fe".repeat(32);
      const broker = await createFakeHealerPretestBroker(t, {
        fixtureRoot,
        token,
        mutateResponse: scenario.mutate,
        respond() {
          return { configPath, workingDirectory };
        },
      });

      const startedAt = Date.now();
      const result = await runProcessWithInput(process.execPath, [
        stagedMcpLauncherPath,
        process.execPath,
        fakeCli,
        "run-test-mcp-server",
      ], {
        cwd: stage,
        env: {
          ...process.env,
          AIAUTOTEST_HEALER_PRETEST_ENDPOINT: broker.endpoint,
          AIAUTOTEST_HEALER_PRETEST_TOKEN: token,
          AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
          AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
          AIAUTOTEST_MCP_ROLE: "healer",
        },
        input: "",
      });

      assert.equal(result.status, 70, scenario.name);
      assert.equal(result.stdout, "", scenario.name);
      assert.equal(result.stderr, "MCP_LAUNCHER_HEALER_PRETEST_REJECTED\n", scenario.name);
      assert.ok(Date.now() - startedAt >= (scenario.minimumDurationMs || 0), scenario.name);
      assert.equal(broker.errors.length, 0, broker.errors[0]?.stack || scenario.name);
      assert.deepEqual(broker.requests.map(({ operation }) => operation), ["prepare"], scenario.name);
      await assert.rejects(fs.access(childStartedPath), scenario.name);
    });
  }
});

test("the governed MCP launcher rejects unsafe Healer execution mirror identities before spawning", async (t) => {
  const scenarios = [
    {
      name: "stage reused as mirror",
      resolve({ stage }) {
        return { configPath: path.join(stage, "playwright.config.ts"), workingDirectory: stage };
      },
    },
    {
      name: "mirror outside staging root",
      resolve({ fixtureRoot }) {
        const workingDirectory = path.join(fixtureRoot, "outside-mirror");
        return { configPath: path.join(workingDirectory, "playwright.config.ts"), workingDirectory };
      },
    },
    {
      name: "unexpected config basename",
      resolve({ workingDirectory }) {
        return { configPath: path.join(workingDirectory, "other.config.ts"), workingDirectory };
      },
    },
    {
      name: "multiply linked config",
      resolve({ workingDirectory }) {
        return { configPath: path.join(workingDirectory, "playwright.config.ts"), workingDirectory };
      },
      async mutate({ configPath, fixtureRoot }) {
        await fs.link(configPath, path.join(fixtureRoot, "config-hardlink.ts"));
      },
    },
  ];
  for (const scenario of scenarios) {
    await t.test(scenario.name, async (t) => {
      const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-mirror-invalid-"));
      t.after(() => fs.rm(fixtureRoot, { recursive: true, force: true }));
      const stagingRoot = path.join(fixtureRoot, "staging");
      const stage = path.join(stagingRoot, "generation-fixture");
      const defaultWorkingDirectory = path.join(stagingRoot, "healer-execution-fixture");
      const outputDirectory = path.join(stage, ".playwright-mcp");
      const fakeCli = path.join(fixtureRoot, "fake-playwright-cli.mjs");
      const childStartedPath = path.join(fixtureRoot, "child-started.txt");
      const resolved = scenario.resolve({
        fixtureRoot,
        stage,
        workingDirectory: defaultWorkingDirectory,
      });
      await Promise.all([
        fs.mkdir(outputDirectory, { recursive: true }),
        fs.mkdir(resolved.workingDirectory, { recursive: true }),
      ]);
      await Promise.all([
        fs.writeFile(resolved.configPath, "export default {};\n", "utf8"),
        fs.writeFile(fakeCli, [
          'import { writeFileSync } from "node:fs";',
          `writeFileSync(${JSON.stringify(childStartedPath)}, "started");`,
          "process.exit(0);",
          "",
        ].join("\n"), "utf8"),
      ]);
      await scenario.mutate?.({ ...resolved, fixtureRoot });
      const token = "fd".repeat(32);
      const broker = await createFakeHealerPretestBroker(t, {
        fixtureRoot,
        token,
        respond() {
          return resolved;
        },
      });
      const result = await runProcessWithInput(process.execPath, [
        stagedMcpLauncherPath,
        process.execPath,
        fakeCli,
        "run-test-mcp-server",
      ], {
        cwd: stage,
        env: {
          ...process.env,
          AIAUTOTEST_HEALER_PRETEST_ENDPOINT: broker.endpoint,
          AIAUTOTEST_HEALER_PRETEST_TOKEN: token,
          AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
          AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
          AIAUTOTEST_MCP_ROLE: "healer",
        },
        input: "",
      });

      assert.equal(result.status, 70, scenario.name);
      assert.equal(result.stdout, "", scenario.name);
      assert.equal(result.stderr, "MCP_LAUNCHER_HEALER_PRETEST_REJECTED\n", scenario.name);
      assert.equal(broker.errors.length, 0, broker.errors[0]?.stack || scenario.name);
      await assert.rejects(fs.access(childStartedPath), scenario.name);
    });
  }
});

test("the governed MCP launcher authenticates Healer prepare before spawning in a broker-provided private mirror", async (t) => {
  const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-broker-prepare-"));
  t.after(() => fs.rm(fixtureRoot, { recursive: true, force: true }));
  const stagingRoot = path.join(fixtureRoot, "staging");
  const stage = path.join(stagingRoot, "generation-fixture");
  const workingDirectory = path.join(stagingRoot, "healer-execution-fixture");
  const configPath = path.join(workingDirectory, "playwright.config.ts");
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(fixtureRoot, "fake-playwright-cli.mjs");
  const childObservationPath = path.join(fixtureRoot, "child-observation.json");
  await Promise.all([
    fs.mkdir(outputDirectory, { recursive: true }),
    fs.mkdir(workingDirectory, { recursive: true }),
  ]);
  await Promise.all([
    fs.writeFile(configPath, "export default {};\n", "utf8"),
    fs.writeFile(fakeCli, [
      'import { writeFileSync } from "node:fs";',
      `writeFileSync(${JSON.stringify(childObservationPath)}, JSON.stringify({`,
      "  argv: process.argv.slice(2),",
      "  controlKeys: Object.keys(process.env).filter((key) => key.startsWith('AIAUTOTEST_HEALER_PRETEST_')).sort(),",
      "  cwd: process.cwd(),",
      "}));",
      "process.stdin.pipe(process.stdout);",
      "",
    ].join("\n"), "utf8"),
  ]);
  const token = "ab".repeat(32);
  const broker = await createFakeHealerPretestBroker(t, {
    fixtureRoot,
    token,
    respond(request) {
      assert.equal(existsSync(childObservationPath), false, "child spawned before prepare completed");
      assert.deepEqual(request.arguments, {});
      assert.equal(request.operation, "prepare");
      return { configPath, workingDirectory };
    },
  });

  const result = await runProcessWithInput(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_HEALER_PRETEST_ENDPOINT: broker.endpoint,
      AIAUTOTEST_HEALER_PRETEST_TOKEN: token,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_ROLE: "healer",
    },
    input: "",
  });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.equal(broker.errors.length, 0, broker.errors[0]?.stack);
  assert.equal(broker.requests.length, 1);
  const observation = JSON.parse(await fs.readFile(childObservationPath, "utf8"));
  assert.equal(path.resolve(observation.cwd), path.resolve(workingDirectory));
  assert.deepEqual(observation.argv, [
    "run-test-mcp-server", "--headless", "--config", configPath,
  ]);
  assert.deepEqual(observation.controlKeys, []);
});

test("the governed MCP launcher replaces a governed Healer test_run with broker snapshot arguments", async (t) => {
  const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-broker-run-"));
  t.after(() => fs.rm(fixtureRoot, { recursive: true, force: true }));
  const stagingRoot = path.join(fixtureRoot, "staging");
  const stage = path.join(stagingRoot, "generation-fixture");
  const workingDirectory = path.join(stagingRoot, "healer-execution-fixture");
  const configPath = path.join(workingDirectory, "playwright.config.ts");
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(fixtureRoot, "fake-playwright-cli.mjs");
  const childObservationPath = path.join(fixtureRoot, "child-run-frame.json");
  await Promise.all([
    fs.mkdir(outputDirectory, { recursive: true }),
    fs.mkdir(workingDirectory, { recursive: true }),
  ]);
  await Promise.all([
    fs.writeFile(configPath, "export default {};\n", "utf8"),
    fs.writeFile(fakeCli, [
      'import { writeFileSync } from "node:fs";',
      "const chunks = [];",
      "process.stdin.on('data', (chunk) => chunks.push(Buffer.from(chunk)));",
      "process.stdin.once('end', () => {",
      "  const bytes = Buffer.concat(chunks);",
      `  writeFileSync(${JSON.stringify(childObservationPath)}, bytes);`,
      '  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: 21, result: {} }) + "\\n");',
      "});",
      "",
    ].join("\n"), "utf8"),
  ]);
  const token = "cd".repeat(32);
  const originalArguments = {
    locations: ["tests/generated/AUT-000001.spec.ts"],
    projects: ["chromium"],
  };
  const snapshotDigest = "ef".repeat(32);
  const snapshotArguments = {
    locations: [`tests/generated/${snapshotDigest}.spec.ts`],
    projects: ["chromium"],
  };
  const broker = await createFakeHealerPretestBroker(t, {
    fixtureRoot,
    token,
    respond(request) {
      if (request.operation === "prepare") return { configPath, workingDirectory };
      assert.equal(request.operation, "test_run");
      assert.deepEqual(request.arguments, originalArguments);
      return { arguments: snapshotArguments, snapshotDigest };
    },
  });
  const inputMessage = {
    jsonrpc: "2.0",
    id: 21,
    method: "tools/call",
    params: { name: "test_run", arguments: originalArguments },
  };

  const result = await runProcessWithInput(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_HEALER_PRETEST_ENDPOINT: broker.endpoint,
      AIAUTOTEST_HEALER_PRETEST_TOKEN: token,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_ROLE: "healer",
    },
    input: `${JSON.stringify(inputMessage)}\n`,
  });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.equal(broker.errors.length, 0, broker.errors[0]?.stack);
  assert.deepEqual(broker.requests.map(({ operation }) => operation), ["prepare", "test_run"]);
  const forwarded = JSON.parse(await fs.readFile(childObservationPath, "utf8"));
  assert.deepEqual(forwarded, {
    ...inputMessage,
    params: { ...inputMessage.params, arguments: snapshotArguments },
  });
  assert.deepEqual(JSON.parse(result.stdout), { jsonrpc: "2.0", id: 21, result: {} });
});

test("the governed MCP launcher withholds a concurrent Healer test-loading request until the matching response", async (t) => {
  const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-inflight-"));
  t.after(() => fs.rm(fixtureRoot, { recursive: true, force: true }));
  const stagingRoot = path.join(fixtureRoot, "staging");
  const stage = path.join(stagingRoot, "generation-fixture");
  const workingDirectory = path.join(stagingRoot, "healer-execution-fixture");
  const configPath = path.join(workingDirectory, "playwright.config.ts");
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(fixtureRoot, "fake-playwright-cli.mjs");
  const childObservationPath = path.join(fixtureRoot, "child-inflight-frames.txt");
  await Promise.all([
    fs.mkdir(outputDirectory, { recursive: true }),
    fs.mkdir(workingDirectory, { recursive: true }),
  ]);
  await Promise.all([
    fs.writeFile(configPath, "export default {};\n", "utf8"),
    fs.writeFile(fakeCli, [
      'import { appendFileSync } from "node:fs";',
      "let newlineCount = 0;",
      "process.stdin.on('data', (chunk) => {",
      `  appendFileSync(${JSON.stringify(childObservationPath)}, chunk);`,
      "  newlineCount += Buffer.from(chunk).filter((byte) => byte === 0x0a).length;",
      "  if (newlineCount >= 2) process.exit(0);",
      "});",
      "process.stdin.resume();",
      "setInterval(() => {}, 1000);",
      "",
    ].join("\n"), "utf8"),
  ]);
  const token = "12".repeat(32);
  const snapshotDigest = "34".repeat(32);
  const runArguments = {
    locations: ["tests/generated/AUT-000001.spec.ts"],
    projects: ["chromium"],
  };
  const debugArguments = { test: { id: "fixture-id", title: "fixture title" } };
  const broker = await createFakeHealerPretestBroker(t, {
    fixtureRoot,
    token,
    respond(request) {
      if (request.operation === "prepare") return { configPath, workingDirectory };
      if (request.operation === "test_run") {
        return {
          arguments: {
            locations: [`tests/generated/${snapshotDigest}.spec.ts`],
            projects: ["chromium"],
          },
          snapshotDigest,
        };
      }
      return { arguments: debugArguments, snapshotDigest };
    },
  });
  const input = [
    {
      jsonrpc: "2.0",
      id: 31,
      method: "tools/call",
      params: { name: "test_run", arguments: runArguments },
    },
    {
      jsonrpc: "2.0",
      id: 32,
      method: "tools/call",
      params: { name: "test_debug", arguments: debugArguments },
    },
  ].map((message) => `${JSON.stringify(message)}\n`).join("");

  const result = await runProcessWithInput(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_HEALER_PRETEST_ENDPOINT: broker.endpoint,
      AIAUTOTEST_HEALER_PRETEST_TOKEN: token,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_ROLE: "healer",
    },
    input,
  });

  assert.equal(result.status, 70);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "MCP_LAUNCHER_HEALER_PRETEST_REJECTED\n");
  assert.equal(broker.errors.length, 0, broker.errors[0]?.stack);
  assert.deepEqual(broker.requests.map(({ operation }) => operation), ["prepare", "test_run"]);
  const observed = await fs.readFile(childObservationPath, "utf8").catch(() => "");
  assert.equal(observed.includes('"id":32'), false);
});

test("the governed MCP launcher preserves different-id ordinary traffic and releases only on the matching Healer response", async (t) => {
  const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-response-release-"));
  const stagingRoot = path.join(fixtureRoot, "staging");
  const stage = path.join(stagingRoot, "generation-fixture");
  const workingDirectory = path.join(stagingRoot, "healer-execution-fixture");
  const configPath = path.join(workingDirectory, "playwright.config.ts");
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(fixtureRoot, "fake-playwright-cli.mjs");
  const childObservationPath = path.join(fixtureRoot, "child-release-frames.txt");
  let launcher;
  t.after(async () => {
    try {
      launcher?.kill("SIGTERM");
    } catch {}
    await removeFixtureDirectory(fixtureRoot);
  });
  await Promise.all([
    fs.mkdir(outputDirectory, { recursive: true }),
    fs.mkdir(workingDirectory, { recursive: true }),
  ]);
  const ordinaryResponse = '{"jsonrpc":"2.0","id":40,"result":{"tools":[]}}\n';
  const firstResponse = ' { "jsonrpc" : "2.0", "id" : 41, "error" : { "code" : -32000 } }\r\n';
  const secondResponse = '{"jsonrpc":"2.0","id":42,"result":{"ok":true}}\n';
  await Promise.all([
    fs.writeFile(configPath, "export default {};\n", "utf8"),
    fs.writeFile(fakeCli, [
      'import { appendFileSync } from "node:fs";',
      "let source = '';",
      "let handled = 0;",
      "process.stdin.setEncoding('utf8');",
      "process.stdin.on('data', (chunk) => {",
      "  source += chunk;",
      "  for (;;) {",
      "    const newline = source.indexOf('\\n');",
      "    if (newline < 0) break;",
      "    const line = source.slice(0, newline + 1);",
      "    source = source.slice(newline + 1);",
      `    appendFileSync(${JSON.stringify(childObservationPath)}, line);`,
      "    handled += 1;",
      `    if (handled === 2) process.stdout.write(${JSON.stringify(`${ordinaryResponse}${firstResponse}`)});`,
      `    if (handled === 3) { process.stdout.write(${JSON.stringify(secondResponse)}); process.exit(0); }`,
      "  }",
      "});",
      "process.stdin.resume();",
      "setInterval(() => {}, 1000);",
      "",
    ].join("\n"), "utf8"),
  ]);
  const token = "56".repeat(32);
  const snapshotDigest = "78".repeat(32);
  const runArguments = {
    locations: ["tests/generated/AUT-000001.spec.ts"],
    projects: ["chromium"],
  };
  const debugArguments = { test: { id: "fixture-id", title: "fixture title" } };
  const broker = await createFakeHealerPretestBroker(t, {
    fixtureRoot,
    token,
    respond(request) {
      if (request.operation === "prepare") return { configPath, workingDirectory };
      if (request.operation === "test_run") {
        return {
          arguments: {
            locations: [`tests/generated/${snapshotDigest}.spec.ts`],
            projects: ["chromium"],
          },
          snapshotDigest,
        };
      }
      assert.equal(request.operation, "test_debug");
      assert.deepEqual(request.arguments, debugArguments);
      return { arguments: debugArguments, snapshotDigest };
    },
  });
  launcher = spawn(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_HEALER_PRETEST_ENDPOINT: broker.endpoint,
      AIAUTOTEST_HEALER_PRETEST_TOKEN: token,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_ROLE: "healer",
    },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const stdoutChunks = [];
  const stderrChunks = [];
  launcher.stdout.on("data", (chunk) => stdoutChunks.push(Buffer.from(chunk)));
  launcher.stderr.on("data", (chunk) => stderrChunks.push(Buffer.from(chunk)));
  await writeStreamChunk(launcher.stdin, Buffer.from(`${JSON.stringify({
    jsonrpc: "2.0",
    id: 41,
    method: "tools/call",
    params: { name: "test_run", arguments: runArguments },
  })}\n`));
  await writeStreamChunk(launcher.stdin, Buffer.from(`${JSON.stringify({
    jsonrpc: "2.0",
    id: 40,
    method: "tools/list",
    params: {},
  })}\n`));
  await waitForCapturedBytes(
    stdoutChunks,
    Buffer.byteLength(`${ordinaryResponse}${firstResponse}`),
    10_000,
  );
  launcher.stdin.end(`${JSON.stringify({
    jsonrpc: "2.0",
    id: 42,
    method: "tools/call",
    params: { name: "test_debug", arguments: debugArguments },
  })}\n`);
  const status = await waitForClose(launcher, 15_000);

  assert.equal(status, 0, Buffer.concat(stderrChunks).toString("utf8"));
  assert.equal(Buffer.concat(stderrChunks).toString("utf8"), "");
  assert.equal(
    Buffer.concat(stdoutChunks).toString("utf8"),
    `${ordinaryResponse}${firstResponse}${secondResponse}`,
  );
  assert.equal(broker.errors.length, 0, broker.errors[0]?.stack);
  assert.deepEqual(broker.requests.map(({ operation }) => operation), [
    "prepare", "test_run", "test_debug",
  ]);
  const forwarded = (await fs.readFile(childObservationPath, "utf8")).trim().split(/\r?\n/u).map(JSON.parse);
  assert.deepEqual(forwarded.map(({ id }) => id), [41, 40, 42]);
  assert.deepEqual(forwarded[2].params.arguments, debugArguments);
});

test("the governed MCP launcher rejects reuse of a completed Healer request id", async (t) => {
  const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-request-id-reuse-"));
  const stagingRoot = path.join(fixtureRoot, "staging");
  const stage = path.join(stagingRoot, "generation-fixture");
  const workingDirectory = path.join(stagingRoot, "healer-execution-fixture");
  const configPath = path.join(workingDirectory, "playwright.config.ts");
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(fixtureRoot, "fake-playwright-cli.mjs");
  const childObservationPath = path.join(fixtureRoot, "child-id-frames.txt");
  let launcher;
  t.after(async () => {
    try {
      launcher?.kill("SIGTERM");
    } catch {}
    await removeFixtureDirectory(fixtureRoot);
  });
  await Promise.all([
    fs.mkdir(outputDirectory, { recursive: true }),
    fs.mkdir(workingDirectory, { recursive: true }),
  ]);
  const response = '{"jsonrpc":"2.0","id":"governed-1","result":{}}\n';
  await Promise.all([
    fs.writeFile(configPath, "export default {};\n", "utf8"),
    fs.writeFile(fakeCli, [
      'import { appendFileSync } from "node:fs";',
      "process.stdin.once('data', (chunk) => {",
      `  appendFileSync(${JSON.stringify(childObservationPath)}, chunk);`,
      `  process.stdout.write(${JSON.stringify(response)});`,
      "});",
      "process.stdin.resume();",
      "setInterval(() => {}, 1000);",
      "",
    ].join("\n"), "utf8"),
  ]);
  const token = "57".repeat(32);
  const snapshotDigest = "79".repeat(32);
  const broker = await createFakeHealerPretestBroker(t, {
    fixtureRoot,
    token,
    respond(request) {
      if (request.operation === "prepare") return { configPath, workingDirectory };
      return {
        arguments: {
          locations: [`tests/generated/${snapshotDigest}.spec.ts`],
          projects: ["chromium"],
        },
        snapshotDigest,
      };
    },
  });
  const request = {
    jsonrpc: "2.0",
    id: "governed-1",
    method: "tools/call",
    params: {
      name: "test_run",
      arguments: {
        locations: ["tests/generated/AUT-000001.spec.ts"],
        projects: ["chromium"],
      },
    },
  };
  launcher = spawn(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_HEALER_PRETEST_ENDPOINT: broker.endpoint,
      AIAUTOTEST_HEALER_PRETEST_TOKEN: token,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_ROLE: "healer",
    },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const stdoutChunks = [];
  const stderrChunks = [];
  launcher.stdout.on("data", (chunk) => stdoutChunks.push(Buffer.from(chunk)));
  launcher.stderr.on("data", (chunk) => stderrChunks.push(Buffer.from(chunk)));
  await writeStreamChunk(launcher.stdin, Buffer.from(`${JSON.stringify(request)}\n`));
  await waitForCapturedBytes(stdoutChunks, Buffer.byteLength(response), 10_000);
  launcher.stdin.end(`${JSON.stringify(request)}\n`);
  const status = await waitForClose(launcher, 15_000);

  assert.equal(status, 70, Buffer.concat(stderrChunks).toString("utf8"));
  assert.equal(Buffer.concat(stdoutChunks).toString("utf8"), response);
  assert.equal(Buffer.concat(stderrChunks).toString("utf8"), "MCP_LAUNCHER_HEALER_PRETEST_REJECTED\n");
  assert.deepEqual(broker.requests.map(({ operation }) => operation), ["prepare", "test_run"]);
  const forwarded = (await fs.readFile(childObservationPath, "utf8")).trim().split(/\r?\n/u);
  assert.equal(forwarded.length, 1);
});

test("the governed MCP launcher does not let a same-id ordinary request release a pending Healer test", async (t) => {
  const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-pending-id-alias-"));
  const stagingRoot = path.join(fixtureRoot, "staging");
  const stage = path.join(stagingRoot, "generation-fixture");
  const workingDirectory = path.join(stagingRoot, "healer-execution-fixture");
  const configPath = path.join(workingDirectory, "playwright.config.ts");
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(fixtureRoot, "fake-playwright-cli.mjs");
  const childObservationPath = path.join(fixtureRoot, "child-pending-id-frames.txt");
  let launcher;
  t.after(async () => {
    try {
      launcher?.kill("SIGTERM");
    } catch {}
    await removeFixtureDirectory(fixtureRoot);
  });
  await Promise.all([
    fs.mkdir(outputDirectory, { recursive: true }),
    fs.mkdir(workingDirectory, { recursive: true }),
  ]);
  const aliasedResponse = '{"jsonrpc":"2.0","id":81,"result":{}}\n';
  const finalResponse = '{"jsonrpc":"2.0","id":82,"result":{}}\n';
  await Promise.all([
    fs.writeFile(configPath, "export default {};\n", "utf8"),
    fs.writeFile(fakeCli, [
      'import { appendFileSync } from "node:fs";',
      "let source = '';",
      "let handled = 0;",
      "process.stdin.setEncoding('utf8');",
      "process.stdin.on('data', (chunk) => {",
      "  source += chunk;",
      "  for (;;) {",
      "    const newline = source.indexOf('\\n');",
      "    if (newline < 0) break;",
      "    const line = source.slice(0, newline + 1);",
      "    source = source.slice(newline + 1);",
      `    appendFileSync(${JSON.stringify(childObservationPath)}, line);`,
      "    handled += 1;",
      `    if (handled === 2) process.stdout.write(${JSON.stringify(aliasedResponse)});`,
      `    if (handled === 3) { process.stdout.write(${JSON.stringify(finalResponse)}); process.exit(0); }`,
      "  }",
      "});",
      "process.stdin.resume();",
      "setInterval(() => {}, 1000);",
      "",
    ].join("\n"), "utf8"),
  ]);
  const token = "58".repeat(32);
  const snapshotDigest = "7a".repeat(32);
  const broker = await createFakeHealerPretestBroker(t, {
    fixtureRoot,
    token,
    respond(request) {
      if (request.operation === "prepare") return { configPath, workingDirectory };
      return {
        arguments: {
          locations: [`tests/generated/${snapshotDigest}.spec.ts`],
          projects: ["chromium"],
        },
        snapshotDigest,
      };
    },
  });
  const firstRun = {
    jsonrpc: "2.0",
    id: 81,
    method: "tools/call",
    params: {
      name: "test_run",
      arguments: {
        locations: ["tests/generated/AUT-000001.spec.ts"],
        projects: ["chromium"],
      },
    },
  };
  const sameIdOrdinaryRequest = {
    jsonrpc: "2.0",
    id: 81,
    method: "tools/list",
    params: {},
  };
  const secondRun = {
    ...firstRun,
    id: 82,
  };
  launcher = spawn(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_HEALER_PRETEST_ENDPOINT: broker.endpoint,
      AIAUTOTEST_HEALER_PRETEST_TOKEN: token,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_ROLE: "healer",
    },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const stdoutChunks = [];
  const stderrChunks = [];
  launcher.stdout.on("data", (chunk) => stdoutChunks.push(Buffer.from(chunk)));
  launcher.stderr.on("data", (chunk) => stderrChunks.push(Buffer.from(chunk)));
  const closePromise = waitForClose(launcher, 15_000);
  await writeStreamChunk(launcher.stdin, Buffer.from(`${JSON.stringify(firstRun)}\n`));
  await waitForFile(childObservationPath, 10_000);
  await writeStreamChunk(launcher.stdin, Buffer.from(`${JSON.stringify(sameIdOrdinaryRequest)}\n`));
  const aliasOutcome = await waitForCapturedBytesOrClose(
    stdoutChunks,
    Buffer.byteLength(aliasedResponse),
    closePromise,
    10_000,
  );
  if (!aliasOutcome.closed) launcher.stdin.end(`${JSON.stringify(secondRun)}\n`);
  const status = aliasOutcome.closed ? aliasOutcome.status : await closePromise;

  assert.equal(status, 70, Buffer.concat(stderrChunks).toString("utf8"));
  assert.equal(Buffer.concat(stdoutChunks).length, 0);
  assert.equal(Buffer.concat(stderrChunks).toString("utf8"), "MCP_LAUNCHER_HEALER_PRETEST_REJECTED\n");
  assert.deepEqual(broker.requests.map(({ operation }) => operation), ["prepare", "test_run"]);
  const forwarded = (await fs.readFile(childObservationPath, "utf8")).trim().split(/\r?\n/u).map(JSON.parse);
  assert.deepEqual(forwarded.map(({ id }) => id), [81]);
});

test("the governed MCP launcher fails closed when a Healer child exits without the matching response", async (t) => {
  const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-unresolved-"));
  t.after(() => fs.rm(fixtureRoot, { recursive: true, force: true }));
  const stagingRoot = path.join(fixtureRoot, "staging");
  const stage = path.join(stagingRoot, "generation-fixture");
  const workingDirectory = path.join(stagingRoot, "healer-execution-fixture");
  const configPath = path.join(workingDirectory, "playwright.config.ts");
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(fixtureRoot, "fake-playwright-cli.mjs");
  await Promise.all([
    fs.mkdir(outputDirectory, { recursive: true }),
    fs.mkdir(workingDirectory, { recursive: true }),
  ]);
  const wrongResponse = ' { "jsonrpc" : "2.0", "id" : 99, "result" : {} }\r\n';
  await Promise.all([
    fs.writeFile(configPath, "export default {};\n", "utf8"),
    fs.writeFile(fakeCli, [
      "process.stdin.once('data', () => {",
      `  process.stdout.write(${JSON.stringify(wrongResponse)});`,
      "  process.exit(0);",
      "});",
      "process.stdin.resume();",
      "",
    ].join("\n"), "utf8"),
  ]);
  const token = "9a".repeat(32);
  const snapshotDigest = "bc".repeat(32);
  const broker = await createFakeHealerPretestBroker(t, {
    fixtureRoot,
    token,
    respond(request) {
      if (request.operation === "prepare") return { configPath, workingDirectory };
      return {
        arguments: {
          locations: [`tests/generated/${snapshotDigest}.spec.ts`],
          projects: ["chromium"],
        },
        snapshotDigest,
      };
    },
  });
  const input = `${JSON.stringify({
    jsonrpc: "2.0",
    id: 51,
    method: "tools/call",
    params: {
      name: "test_run",
      arguments: {
        locations: ["tests/generated/AUT-000001.spec.ts"],
        projects: ["chromium"],
      },
    },
  })}\n`;

  const result = await runProcessWithInput(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_HEALER_PRETEST_ENDPOINT: broker.endpoint,
      AIAUTOTEST_HEALER_PRETEST_TOKEN: token,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_ROLE: "healer",
    },
    input,
  });

  assert.equal(result.status, 70);
  assert.equal(result.stdout, wrongResponse);
  assert.equal(result.stderr, "MCP_LAUNCHER_HEALER_PRETEST_REJECTED\n");
  assert.equal(broker.errors.length, 0, broker.errors[0]?.stack);
});

test("the governed MCP launcher withholds malformed or duplicate Healer child responses", async (t) => {
  const validResponse = '{"jsonrpc":"2.0","id":51,"result":{}}\n';
  const scenarios = [
    {
      name: "malformed JSON",
      output: "{not-json}\n",
      expectedCode: "MCP_LAUNCHER_PROTOCOL_INVALID",
      expectedStdout: "",
    },
    {
      name: "response batch",
      output: `[${validResponse.trim()}]\n`,
      expectedCode: "MCP_LAUNCHER_PROTOCOL_INVALID",
      expectedStdout: "",
    },
    {
      name: "response with an extra field",
      output: '{"extra":true,"id":51,"jsonrpc":"2.0","result":{}}\n',
      expectedCode: "MCP_LAUNCHER_PROTOCOL_INVALID",
      expectedStdout: "",
    },
    {
      name: "duplicate terminal response",
      output: `${validResponse}${validResponse}`,
      expectedCode: "MCP_LAUNCHER_HEALER_PRETEST_REJECTED",
      expectedStdout: "",
    },
  ];
  for (const scenario of scenarios) {
    await t.test(scenario.name, async (t) => {
      const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-child-response-"));
      t.after(() => fs.rm(fixtureRoot, { recursive: true, force: true }));
      const stagingRoot = path.join(fixtureRoot, "staging");
      const stage = path.join(stagingRoot, "generation-fixture");
      const workingDirectory = path.join(stagingRoot, "healer-execution-fixture");
      const configPath = path.join(workingDirectory, "playwright.config.ts");
      const outputDirectory = path.join(stage, ".playwright-mcp");
      const fakeCli = path.join(fixtureRoot, "fake-playwright-cli.mjs");
      await Promise.all([
        fs.mkdir(outputDirectory, { recursive: true }),
        fs.mkdir(workingDirectory, { recursive: true }),
      ]);
      await Promise.all([
        fs.writeFile(configPath, "export default {};\n", "utf8"),
        fs.writeFile(fakeCli, [
          "process.stdin.once('data', () => {",
          `  process.stdout.write(${JSON.stringify(scenario.output)});`,
          "  setTimeout(() => process.exit(0), 25);",
          "});",
          "process.stdin.resume();",
          "",
        ].join("\n"), "utf8"),
      ]);
      const token = "9b".repeat(32);
      const snapshotDigest = "bd".repeat(32);
      const broker = await createFakeHealerPretestBroker(t, {
        fixtureRoot,
        token,
        respond(request) {
          if (request.operation === "prepare") return { configPath, workingDirectory };
          return {
            arguments: {
              locations: [`tests/generated/${snapshotDigest}.spec.ts`],
              projects: ["chromium"],
            },
            snapshotDigest,
          };
        },
      });
      const result = await runProcessWithInput(process.execPath, [
        stagedMcpLauncherPath,
        process.execPath,
        fakeCli,
        "run-test-mcp-server",
      ], {
        cwd: stage,
        env: {
          ...process.env,
          AIAUTOTEST_HEALER_PRETEST_ENDPOINT: broker.endpoint,
          AIAUTOTEST_HEALER_PRETEST_TOKEN: token,
          AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
          AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
          AIAUTOTEST_MCP_ROLE: "healer",
        },
        input: `${JSON.stringify({
          jsonrpc: "2.0",
          id: 51,
          method: "tools/call",
          params: {
            name: "test_run",
            arguments: {
              locations: ["tests/generated/AUT-000001.spec.ts"],
              projects: ["chromium"],
            },
          },
        })}\n`,
      });

      assert.equal(result.status, 70, scenario.name);
      assert.equal(result.stdout, scenario.expectedStdout, scenario.name);
      assert.equal(result.stderr, `${scenario.expectedCode}\n`, scenario.name);
      assert.equal(broker.errors.length, 0, broker.errors[0]?.stack || scenario.name);
    });
  }
});

test("the governed MCP launcher rejects every Healer JSON-RPC batch before child forwarding", async (t) => {
  const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-batch-"));
  t.after(() => fs.rm(fixtureRoot, { recursive: true, force: true }));
  const stagingRoot = path.join(fixtureRoot, "staging");
  const stage = path.join(stagingRoot, "generation-fixture");
  const workingDirectory = path.join(stagingRoot, "healer-execution-fixture");
  const configPath = path.join(workingDirectory, "playwright.config.ts");
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(fixtureRoot, "fake-playwright-cli.mjs");
  const childObservationPath = path.join(fixtureRoot, "child-batch-received.txt");
  await Promise.all([
    fs.mkdir(outputDirectory, { recursive: true }),
    fs.mkdir(workingDirectory, { recursive: true }),
  ]);
  await Promise.all([
    fs.writeFile(configPath, "export default {};\n", "utf8"),
    fs.writeFile(fakeCli, [
      'import { writeFileSync } from "node:fs";',
      "process.stdin.once('data', (chunk) => {",
      `  writeFileSync(${JSON.stringify(childObservationPath)}, chunk);`,
      "  process.exit(0);",
      "});",
      "process.stdin.resume();",
      "setInterval(() => {}, 1000);",
      "",
    ].join("\n"), "utf8"),
  ]);
  const token = "de".repeat(32);
  const broker = await createFakeHealerPretestBroker(t, {
    fixtureRoot,
    token,
    respond(request) {
      assert.equal(request.operation, "prepare");
      return { configPath, workingDirectory };
    },
  });
  const input = `${JSON.stringify([
    { jsonrpc: "2.0", id: 61, method: "tools/list", params: {} },
    { jsonrpc: "2.0", id: 62, method: "tools/call", params: { name: "browser_snapshot", arguments: {} } },
  ])}\n`;

  const result = await runProcessWithInput(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_HEALER_PRETEST_ENDPOINT: broker.endpoint,
      AIAUTOTEST_HEALER_PRETEST_TOKEN: token,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_ROLE: "healer",
    },
    input,
  });

  assert.equal(result.status, 70);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "MCP_LAUNCHER_HEALER_PRETEST_REJECTED\n");
  assert.deepEqual(broker.requests.map(({ operation }) => operation), ["prepare"]);
  await assert.rejects(fs.access(childObservationPath));
});

test("the governed MCP launcher rejects removed or malformed Healer test tools before broker forwarding", async (t) => {
  const scenarios = [
    { name: "removed test_list", toolName: "test_list", arguments: {} },
    { name: "unknown test tool", toolName: "test_watch", arguments: {} },
    {
      name: "test_run extra argument",
      toolName: "test_run",
      arguments: {
        locations: ["tests/generated/AUT-000001.spec.ts"],
        projects: ["chromium"],
        repeatEach: 2,
      },
    },
    {
      name: "test_debug empty identity",
      toolName: "test_debug",
      arguments: { test: { id: "", title: "fixture title" } },
    },
  ];
  for (const scenario of scenarios) {
    await t.test(scenario.name, async (t) => {
      const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-tool-invalid-"));
      t.after(() => fs.rm(fixtureRoot, { recursive: true, force: true }));
      const stagingRoot = path.join(fixtureRoot, "staging");
      const stage = path.join(stagingRoot, "generation-fixture");
      const workingDirectory = path.join(stagingRoot, "healer-execution-fixture");
      const configPath = path.join(workingDirectory, "playwright.config.ts");
      const outputDirectory = path.join(stage, ".playwright-mcp");
      const fakeCli = path.join(fixtureRoot, "fake-playwright-cli.mjs");
      const childReceivedPath = path.join(fixtureRoot, "child-received.txt");
      await Promise.all([
        fs.mkdir(outputDirectory, { recursive: true }),
        fs.mkdir(workingDirectory, { recursive: true }),
      ]);
      await Promise.all([
        fs.writeFile(configPath, "export default {};\n", "utf8"),
        fs.writeFile(fakeCli, [
          'import { writeFileSync } from "node:fs";',
          "process.stdin.once('data', () => {",
          `  writeFileSync(${JSON.stringify(childReceivedPath)}, "received");`,
          "  process.exit(0);",
          "});",
          "process.stdin.resume();",
          "setInterval(() => {}, 1000);",
          "",
        ].join("\n"), "utf8"),
      ]);
      const token = "de".repeat(32);
      const broker = await createFakeHealerPretestBroker(t, {
        fixtureRoot,
        token,
        respond(request) {
          assert.equal(request.operation, "prepare");
          return { configPath, workingDirectory };
        },
      });
      const result = await runProcessWithInput(process.execPath, [
        stagedMcpLauncherPath,
        process.execPath,
        fakeCli,
        "run-test-mcp-server",
      ], {
        cwd: stage,
        env: {
          ...process.env,
          AIAUTOTEST_HEALER_PRETEST_ENDPOINT: broker.endpoint,
          AIAUTOTEST_HEALER_PRETEST_TOKEN: token,
          AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
          AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
          AIAUTOTEST_MCP_ROLE: "healer",
        },
        input: `${JSON.stringify({
          jsonrpc: "2.0",
          id: 61,
          method: "tools/call",
          params: { name: scenario.toolName, arguments: scenario.arguments },
        })}\n`,
      });

      assert.equal(result.status, 70, scenario.name);
      assert.equal(result.stdout, "", scenario.name);
      assert.equal(result.stderr, "MCP_LAUNCHER_HEALER_PRETEST_REJECTED\n", scenario.name);
      assert.equal(broker.errors.length, 0, broker.errors[0]?.stack || scenario.name);
      assert.deepEqual(broker.requests.map(({ operation }) => operation), ["prepare"], scenario.name);
      await assert.rejects(fs.access(childReceivedPath), scenario.name);
    });
  }
});

test("a broker-rejected Healer request terminates the complete Windows Playwright child tree", {
  skip: process.platform !== "win32",
}, async (t) => {
  const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-healer-tree-reject-"));
  const stagingRoot = path.join(fixtureRoot, "staging");
  const stage = path.join(stagingRoot, "generation-fixture");
  const workingDirectory = path.join(stagingRoot, "healer-execution-fixture");
  const configPath = path.join(workingDirectory, "playwright.config.ts");
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(fixtureRoot, "fake-playwright-cli.mjs");
  const readyPath = path.join(fixtureRoot, "child.ready");
  const descendantPidPath = path.join(fixtureRoot, "descendant.pid");
  let descendantPid = null;
  let launcher;
  t.after(async () => {
    try {
      launcher?.kill("SIGTERM");
    } catch {}
    if (descendantPid) {
      try {
        process.kill(descendantPid, "SIGTERM");
      } catch {}
    }
    await removeFixtureDirectory(fixtureRoot);
  });
  await Promise.all([
    fs.mkdir(outputDirectory, { recursive: true }),
    fs.mkdir(workingDirectory, { recursive: true }),
  ]);
  await Promise.all([
    fs.writeFile(configPath, "export default {};\n", "utf8"),
    fs.writeFile(fakeCli, [
      'import { spawn } from "node:child_process";',
      'import { writeFileSync } from "node:fs";',
      'const descendant = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", windowsHide: true });',
      `writeFileSync(${JSON.stringify(descendantPidPath)}, String(descendant.pid));`,
      `writeFileSync(${JSON.stringify(readyPath)}, "ready");`,
      "process.stdin.resume();",
      "setInterval(() => {}, 1000);",
      "",
    ].join("\n"), "utf8"),
  ]);
  const token = "fa".repeat(32);
  const broker = await createFakeHealerPretestBroker(t, {
    fixtureRoot,
    token,
    respond(request) {
      if (request.operation === "prepare") return { configPath, workingDirectory };
      return {};
    },
    mutateResponse({ request, response }) {
      if (request.operation === "prepare") return `${canonicalJson(response)}\n`;
      const unsigned = { ...response, accepted: false, result: {} };
      delete unsigned.mac;
      return `${canonicalJson({ ...unsigned, mac: brokerMac(token, unsigned) })}\n`;
    },
  });
  launcher = spawn(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_HEALER_PRETEST_ENDPOINT: broker.endpoint,
      AIAUTOTEST_HEALER_PRETEST_TOKEN: token,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_ROLE: "healer",
    },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const stdoutChunks = [];
  const stderrChunks = [];
  launcher.stdout.on("data", (chunk) => stdoutChunks.push(Buffer.from(chunk)));
  launcher.stderr.on("data", (chunk) => stderrChunks.push(Buffer.from(chunk)));
  await waitForFile(readyPath, 10_000);
  descendantPid = Number(await fs.readFile(descendantPidPath, "utf8"));
  launcher.stdin.end(`${JSON.stringify({
    jsonrpc: "2.0",
    id: 71,
    method: "tools/call",
    params: {
      name: "test_run",
      arguments: {
        locations: ["tests/generated/AUT-000001.spec.ts"],
        projects: ["chromium"],
      },
    },
  })}\n`);
  const status = await waitForClose(launcher, 15_000);

  assert.equal(status, 70, Buffer.concat(stderrChunks).toString("utf8"));
  assert.equal(Buffer.concat(stdoutChunks).length, 0);
  assert.equal(Buffer.concat(stderrChunks).toString("utf8"), "MCP_LAUNCHER_HEALER_PRETEST_REJECTED\n");
  assert.equal(broker.errors.length, 0, broker.errors[0]?.stack);
  assert.equal(await waitForProcessExit(descendantPid, 5_000), true);
});

test("the governed MCP launcher pins the v2 raw stage and rejects every side-loaded sibling", {
  skip: process.platform !== "win32",
}, async (t) => {
  const scenarios = [
    "missing executable",
    "changed executable",
    "multiply linked executable",
    "side-loaded carrier",
    "side-loaded source",
    "side-loaded configuration",
    "changed v2 carrier binding",
  ];
  for (const scenario of scenarios) {
    await t.test(scenario, async (t) => {
      const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-job-asset-identity-"));
      t.after(() => removeFixtureDirectory(fixtureRoot));
      const binDirectory = path.join(fixtureRoot, "bin");
      const stage = path.join(fixtureRoot, "stage");
      const outputDirectory = path.join(stage, ".playwright-mcp");
      await Promise.all([
        fs.mkdir(binDirectory, { recursive: true }),
        fs.mkdir(outputDirectory, { recursive: true }),
      ]);
      const copiedLauncher = path.join(binDirectory, "playwright-mcp-launcher.mjs");
      const copiedManifest = path.join(binDirectory, "intranet-windows-job-runner.manifest.json");
      const copiedExecutable = path.join(binDirectory, "intranet-windows-job-runner.exe");
      await Promise.all([
        fs.copyFile(sourceMcpLauncherPath, copiedLauncher),
        fs.copyFile(path.join(assetRoot, "bin", "intranet-windows-job-runner.manifest.json"), copiedManifest),
        fs.copyFile(stagedWindowsJobRunnerPath, copiedExecutable),
      ]);
      if (scenario === "missing executable") {
        await fs.rm(copiedExecutable);
      } else if (scenario === "changed executable") {
        const bytes = await fs.readFile(copiedExecutable);
        bytes[bytes.length - 1] ^= 0xff;
        await fs.writeFile(copiedExecutable, bytes);
      } else if (scenario === "multiply linked executable") {
        await fs.link(copiedExecutable, path.join(binDirectory, "runner-second-link.exe"));
      } else if (scenario === "side-loaded carrier") {
        await fs.copyFile(
          sourceJobRunnerCarrierPath,
          path.join(binDirectory, "intranet-windows-job-runner.exe.hex"),
        );
      } else if (scenario === "side-loaded source") {
        await fs.copyFile(
          path.join(assetRoot, "bin", "intranet-windows-job-runner.cs"),
          path.join(binDirectory, "intranet-windows-job-runner.cs"),
        );
      } else if (scenario === "side-loaded configuration") {
        await fs.writeFile(
          path.join(binDirectory, "intranet-windows-job-runner.exe.config"),
          "<configuration/>\n",
          "utf8",
        );
      } else {
        const manifest = JSON.parse(await fs.readFile(copiedManifest, "utf8"));
        manifest.carrier.sha256 = "f".repeat(64);
        await fs.writeFile(copiedManifest, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
      }
      const childMarker = path.join(stage, "child-started.txt");
      const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
      await fs.writeFile(fakeCli, [
        'import { writeFileSync } from "node:fs";',
        'writeFileSync("child-started.txt", "started");',
        "",
      ].join("\n"), "utf8");
      const result = await runProcessWithInput(process.execPath, [
        copiedLauncher,
        process.execPath,
        fakeCli,
        "run-test-mcp-server",
      ], {
        cwd: stage,
        env: {
          ...process.env,
          AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
          AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
        },
        input: "",
      });

      assert.equal(result.status, 70, scenario);
      assert.equal(result.stdout, "", scenario);
      assert.equal(result.stderr, "MCP_LAUNCHER_JOB_RUNNER_INVALID\n", scenario);
      await assert.rejects(fs.access(childMarker), scenario);
    });
  }
});

test("the governed MCP launcher independently rejects every malformed rebound raw PE identity", {
  skip: process.platform !== "win32",
}, async (t) => {
  const canonicalExecutable = await fs.readFile(stagedWindowsJobRunnerPath);
  const canonicalManifest = JSON.parse(await fs.readFile(sourceJobRunnerManifestPath, "utf8"));
  const launcherSource = await fs.readFile(sourceMcpLauncherPath, "utf8");
  const scenarios = [
    { name: "DOS magic", mutate(bytes) { bytes.writeUInt16LE(0, 0); } },
    { name: "PE signature", mutate(bytes, peOffset) { bytes.writeUInt32LE(0, peOffset); } },
    { name: "AMD64 machine", mutate(bytes, peOffset) { bytes.writeUInt16LE(0x014c, peOffset + 4); } },
    { name: "PE32+ magic", mutate(bytes, peOffset) { bytes.writeUInt16LE(0x010b, peOffset + 24); } },
    {
      name: "executable characteristic",
      mutate(bytes, peOffset) {
        bytes.writeUInt16LE(bytes.readUInt16LE(peOffset + 22) & ~0x0002, peOffset + 22);
      },
    },
    { name: "COFF timestamp", mutate(bytes, peOffset) { bytes.writeUInt32LE(1, peOffset + 8); } },
  ];
  for (const scenario of scenarios) {
    await t.test(scenario.name, async (t) => {
      const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-job-pe-shape-"));
      t.after(() => removeFixtureDirectory(fixtureRoot));
      const binDirectory = path.join(fixtureRoot, "bin");
      const stage = path.join(fixtureRoot, "stage");
      const outputDirectory = path.join(stage, ".playwright-mcp");
      await Promise.all([
        fs.mkdir(binDirectory, { recursive: true }),
        fs.mkdir(outputDirectory, { recursive: true }),
      ]);
      const copiedLauncher = path.join(binDirectory, "playwright-mcp-launcher.mjs");
      const copiedManifest = path.join(binDirectory, "intranet-windows-job-runner.manifest.json");
      const copiedExecutable = path.join(binDirectory, "intranet-windows-job-runner.exe");
      const executableBytes = Buffer.from(canonicalExecutable);
      const peOffset = executableBytes.readUInt32LE(0x3c);
      scenario.mutate(executableBytes, peOffset);
      const manifest = structuredClone(canonicalManifest);
      manifest.executable.sha256 = rawDigest(executableBytes);
      const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
      const reboundLauncher = launcherSource.replace(
        /(?<=WINDOWS_JOB_MANIFEST_SHA256 = ")[a-f0-9]{64}(?=";)/u,
        rawDigest(manifestBytes),
      );
      assert.notEqual(reboundLauncher, launcherSource);
      await Promise.all([
        fs.writeFile(copiedLauncher, reboundLauncher, "utf8"),
        fs.writeFile(copiedManifest, manifestBytes),
        fs.writeFile(copiedExecutable, executableBytes),
      ]);
      const childMarker = path.join(stage, "child-started.txt");
      const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
      await fs.writeFile(fakeCli, [
        'import { writeFileSync } from "node:fs";',
        'writeFileSync("child-started.txt", "started");',
        "process.stdin.resume();",
        "",
      ].join("\n"), "utf8");

      const result = await runProcessWithInput(process.execPath, [
        copiedLauncher,
        process.execPath,
        fakeCli,
        "run-test-mcp-server",
      ], {
        cwd: stage,
        env: {
          ...process.env,
          AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
          AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
        },
        input: "",
      });

      assert.equal(result.status, 70, scenario.name);
      assert.equal(result.stdout, "", scenario.name);
      assert.equal(result.stderr, "MCP_LAUNCHER_JOB_RUNNER_INVALID\n", scenario.name);
      await assert.rejects(fs.access(childMarker), scenario.name);
    });
  }
});

test("the governed MCP launcher rejects unsafe or unverified Generator stage bindings", async (t) => {
  const cases = [
    {
      name: "outside-stage plan",
      configure({ fixtureRoot }) {
        return { planPath: "../outside.plan.md", planTarget: path.join(fixtureRoot, "outside.plan.md") };
      },
      expectedCode: "MCP_LAUNCHER_GENERATOR_BINDING_INVALID",
    },
    {
      name: "redirected plan ancestor",
      async configure({ fixtureRoot, stage }) {
        const outsideDirectory = path.join(fixtureRoot, "outside-plans");
        await fs.mkdir(outsideDirectory);
        await fs.symlink(
          outsideDirectory,
          path.join(stage, "plans-link"),
          process.platform === "win32" ? "junction" : "dir",
        );
        return {
          planPath: "plans-link/AUT-000001.plan.md",
          planTarget: path.join(outsideDirectory, "AUT-000001.plan.md"),
        };
      },
      expectedCode: "MCP_LAUNCHER_GENERATOR_BINDING_INVALID",
    },
    {
      name: "multiply linked plan",
      async configure({ fixtureRoot, stage }) {
        const source = path.join(fixtureRoot, "linked-source.plan.md");
        const target = path.join(stage, "plans", "linked.plan.md");
        await fs.writeFile(source, "", "utf8");
        await fs.link(source, target);
        return { planPath: "plans/linked.plan.md", planTarget: target };
      },
      expectedCode: "MCP_LAUNCHER_GENERATOR_BINDING_INVALID",
    },
    {
      name: "empty plan",
      plan: "",
      expectedCode: "MCP_LAUNCHER_GENERATOR_BINDING_INVALID",
    },
    {
      name: "oversized plan",
      plan: Buffer.alloc((1024 * 1024) + 1, 0x61),
      expectedCode: "MCP_LAUNCHER_GENERATOR_BINDING_INVALID",
    },
    {
      name: "plan digest mismatch",
      planDigest: "0".repeat(64),
      expectedCode: "MCP_LAUNCHER_GENERATOR_BINDING_INVALID",
    },
    {
      name: "seed digest mismatch",
      seedDigest: "0".repeat(64),
      expectedCode: "MCP_LAUNCHER_GENERATOR_BINDING_INVALID",
    },
    {
      name: "invalid project token",
      project: "chromium\nsecret-marker",
      expectedCode: "MCP_LAUNCHER_POLICY_INVALID",
    },
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, async (t) => {
      const fixtureRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-binding-"));
      t.after(() => fs.rm(fixtureRoot, { recursive: true, force: true }));
      const stage = path.join(fixtureRoot, "stage");
      const outputDirectory = path.join(stage, ".playwright-mcp");
      const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
      const seedPath = "tests/seed.spec.ts";
      const seed = "// governed seed\n";
      const plan = scenario.plan ?? "# governed plan\n";
      await Promise.all([
        fs.mkdir(outputDirectory, { recursive: true }),
        fs.mkdir(path.join(stage, "plans"), { recursive: true }),
        fs.mkdir(path.join(stage, "tests"), { recursive: true }),
      ]);
      const configured = await scenario.configure?.({ fixtureRoot, stage }) || {};
      const planPath = configured.planPath || "plans/AUT-000001.plan.md";
      const planTarget = configured.planTarget || path.join(stage, ...planPath.split("/"));
      await Promise.all([
        fs.writeFile(planTarget, plan),
        fs.writeFile(path.join(stage, ...seedPath.split("/")), seed, "utf8"),
        fs.writeFile(fakeCli, "process.stdin.resume();\n", "utf8"),
      ]);
      const result = await runProcessWithInput(process.execPath, [
        stagedMcpLauncherPath,
        process.execPath,
        fakeCli,
        "run-test-mcp-server",
      ], {
        cwd: stage,
        env: {
          ...process.env,
          AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
          AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
          AIAUTOTEST_MCP_PLAN_PATH: planPath,
          AIAUTOTEST_MCP_PLAN_SHA256: scenario.planDigest || rawDigest(plan),
          AIAUTOTEST_MCP_PROJECT: scenario.project || "chromium",
          AIAUTOTEST_MCP_ROLE: "generator",
          AIAUTOTEST_MCP_SEED_PATH: seedPath,
          AIAUTOTEST_MCP_SEED_SHA256: scenario.seedDigest || rawDigest(seed),
        },
        input: '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"generator_setup_page","arguments":{}}}\n',
      });

      assert.equal(result.status, 70, scenario.name);
      assert.equal(result.stdout, "", scenario.name);
      assert.equal(result.stderr, `${scenario.expectedCode}\n`, scenario.name);
      assert.doesNotMatch(result.stderr, /governed plan|secret-marker/u, scenario.name);
    });
  }
});

test("the governed MCP launcher rejects malformed, residual, invalid UTF-8, and oversized JSONL without disclosure", async (t) => {
  const secretMarker = "protocol-secret-marker-must-not-be-logged";
  const cases = [
    {
      name: "malformed JSON",
      input: Buffer.from(`{"jsonrpc":"2.0","marker":"${secretMarker}"\n`, "utf8"),
    },
    {
      name: "EOF residual",
      input: Buffer.from(JSON.stringify({ jsonrpc: "2.0", marker: secretMarker }), "utf8"),
    },
    {
      name: "invalid UTF-8",
      input: Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x7d, 0x0a]),
    },
    {
      name: "oversized line",
      input: Buffer.concat([
        Buffer.alloc((8 * 1024 * 1024) + 1, 0x20),
        Buffer.from("\n"),
      ]),
    },
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, async (t) => {
      const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-jsonl-"));
      t.after(() => fs.rm(stage, { recursive: true, force: true }));
      const outputDirectory = path.join(stage, ".playwright-mcp");
      const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
      await fs.mkdir(outputDirectory);
      await fs.writeFile(fakeCli, "process.stdin.resume();\nsetInterval(() => {}, 1000);\n", "utf8");
      const result = await runProcessWithInput(process.execPath, [
        stagedMcpLauncherPath,
        process.execPath,
        fakeCli,
        "run-test-mcp-server",
      ], {
        cwd: stage,
        env: {
          ...process.env,
          AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
          AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
        },
        input: scenario.input,
      });

      assert.equal(result.status, 70, scenario.name);
      assert.equal(result.stdout, "", scenario.name);
      assert.equal(result.stderr, "MCP_LAUNCHER_PROTOCOL_INVALID\n", scenario.name);
      assert.doesNotMatch(result.stderr, new RegExp(secretMarker, "u"), scenario.name);
    });
  }
});

test("the governed MCP launcher rejects a Generator rewrite that would exceed the outbound frame limit", async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-rewrite-limit-"));
  t.after(() => fs.rm(stage, { recursive: true, force: true }));
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const planPath = "plans/AUT-000001.plan.md";
  const seedPath = "tests/seed.spec.ts";
  const plan = "p".repeat(1024 * 1024);
  const seed = "// controlled seed\n";
  const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
  const childReceivedPath = path.join(stage, "child-received.txt");
  await Promise.all([
    fs.mkdir(outputDirectory, { recursive: true }),
    fs.mkdir(path.join(stage, "plans"), { recursive: true }),
    fs.mkdir(path.join(stage, "tests"), { recursive: true }),
  ]);
  await Promise.all([
    fs.writeFile(path.join(stage, ...planPath.split("/")), plan, "utf8"),
    fs.writeFile(path.join(stage, ...seedPath.split("/")), seed, "utf8"),
    fs.writeFile(fakeCli, [
      'import { writeFileSync } from "node:fs";',
      'process.stdin.once("data", () => writeFileSync("child-received.txt", "received"));',
      "process.stdin.resume();",
      "setInterval(() => {}, 1000);",
      "",
    ].join("\n"), "utf8"),
  ]);
  const request = JSON.stringify({
    jsonrpc: "2.0",
    id: 8,
    method: "tools/call",
    padding: "x".repeat((7 * 1024 * 1024) + (512 * 1024)),
    params: {
      name: "generator_setup_page",
      arguments: { value: "placeholder" },
    },
  });
  assert.ok(Buffer.byteLength(request, "utf8") < 8 * 1024 * 1024);
  const result = await runProcessWithInput(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_PLAN_PATH: planPath,
      AIAUTOTEST_MCP_PLAN_SHA256: rawDigest(plan),
      AIAUTOTEST_MCP_PROJECT: "chromium",
      AIAUTOTEST_MCP_ROLE: "generator",
      AIAUTOTEST_MCP_SEED_PATH: seedPath,
      AIAUTOTEST_MCP_SEED_SHA256: rawDigest(seed),
    },
    input: `${request}\n`,
  });

  assert.equal(result.status, 70);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "MCP_LAUNCHER_PROTOCOL_INVALID\n");
  await assert.rejects(fs.access(childReceivedPath));
});

test("the governed MCP launcher consumes policy bindings internally and discards bounded child diagnostics", async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-private-policy-"));
  t.after(() => fs.rm(stage, { recursive: true, force: true }));
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const planPath = "plans/AUT-000001.plan.md";
  const seedPath = "tests/seed.spec.ts";
  const plan = "# private controlled plan\n";
  const seed = "// private controlled seed\n";
  const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
  await Promise.all([
    fs.mkdir(outputDirectory, { recursive: true }),
    fs.mkdir(path.join(stage, "plans"), { recursive: true }),
    fs.mkdir(path.join(stage, "tests"), { recursive: true }),
  ]);
  await Promise.all([
    fs.writeFile(path.join(stage, ...planPath.split("/")), plan, "utf8"),
    fs.writeFile(path.join(stage, ...seedPath.split("/")), seed, "utf8"),
    fs.writeFile(fakeCli, [
      'const policyKeys = Object.keys(process.env).filter((key) => /^(?:AIAUTOTEST_MCP_|COMPLUS_|DOTNET_)/u.test(key)).sort();',
      'process.stderr.write("child-diagnostic-with-private-target:" + String(process.env.AIAUTOTEST_TARGET_BASE_URL || ""));',
      "process.stdin.resume();",
      "process.stdin.once(\"end\", () => process.stdout.write(JSON.stringify(policyKeys)));",
      "",
    ].join("\n"), "utf8"),
  ]);
  const result = await runProcessWithInput(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_PLAN_PATH: planPath,
      AIAUTOTEST_MCP_PLAN_SHA256: rawDigest(plan),
      AIAUTOTEST_MCP_PROJECT: "chromium",
      AIAUTOTEST_MCP_ROLE: "generator",
      AIAUTOTEST_MCP_SEED_PATH: seedPath,
      AIAUTOTEST_MCP_SEED_SHA256: rawDigest(seed),
      AIAUTOTEST_TARGET_BASE_URL: "https://private-target.invalid",
      COMPLUS_ReadyToRun: "0",
      DOTNET_ROOT: "C:\\must-not-reach-runner-or-target",
    },
    input: '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"generator_setup_page","arguments":{"value":"placeholder"}}}\n',
  });

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), []);
  assert.equal(result.stderr, "");
  assert.doesNotMatch(result.stderr, /private controlled|private-target|child-diagnostic/u);
});

test("the governed MCP launcher injects its verified in-memory plan snapshot after stage files change", async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-snapshot-"));
  t.after(() => fs.rm(stage, { recursive: true, force: true }));
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const planPath = "plans/AUT-000001.plan.md";
  const seedPath = "tests/seed.spec.ts";
  const plan = "# immutable controlled plan\n";
  const seed = "// immutable controlled seed\n";
  const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
  const readyPath = path.join(stage, "child.ready");
  await Promise.all([
    fs.mkdir(outputDirectory, { recursive: true }),
    fs.mkdir(path.join(stage, "plans"), { recursive: true }),
    fs.mkdir(path.join(stage, "tests"), { recursive: true }),
  ]);
  await Promise.all([
    fs.writeFile(path.join(stage, ...planPath.split("/")), plan, "utf8"),
    fs.writeFile(path.join(stage, ...seedPath.split("/")), seed, "utf8"),
    fs.writeFile(fakeCli, [
      'import { writeFileSync } from "node:fs";',
      'import path from "node:path";',
      'writeFileSync(path.join(process.cwd(), "child.ready"), "ready");',
      "process.stdin.pipe(process.stdout);",
      "",
    ].join("\n"), "utf8"),
  ]);
  const launcher = spawn(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_MCP_PLAN_PATH: planPath,
      AIAUTOTEST_MCP_PLAN_SHA256: rawDigest(plan),
      AIAUTOTEST_MCP_PROJECT: "chromium",
      AIAUTOTEST_MCP_ROLE: "generator",
      AIAUTOTEST_MCP_SEED_PATH: seedPath,
      AIAUTOTEST_MCP_SEED_SHA256: rawDigest(seed),
    },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const stdoutChunks = [];
  const stderrChunks = [];
  launcher.stdout.on("data", (chunk) => { stdoutChunks.push(Buffer.from(chunk)); });
  launcher.stderr.on("data", (chunk) => { stderrChunks.push(Buffer.from(chunk)); });
  await waitForFile(readyPath, 10_000);
  await fs.writeFile(path.join(stage, ...planPath.split("/")), "# changed after launch\n", "utf8");
  launcher.stdin.end('{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"generator_setup_page","arguments":{"value":"placeholder"}}}\n');
  const status = await waitForClose(launcher, 15_000);
  const stdout = Buffer.concat(stdoutChunks).toString("utf8");
  const stderr = Buffer.concat(stderrChunks).toString("utf8");

  assert.equal(status, 0, stderr);
  assert.equal(stderr, "");
  assert.deepEqual(JSON.parse(stdout).params.arguments, {
    plan,
    project: "chromium",
    seedFile: seedPath,
  });
  assert.doesNotMatch(stdout, /changed after launch/u);
});

test("the governed MCP launcher preserves child exit status and enforces diagnostic and output limits", async (t) => {
  const cases = [
    {
      name: "child exit status",
      source: 'process.stdin.resume();\nprocess.stdin.once("end", () => process.exit(23));\n',
      status: 23,
      stderr: "",
    },
    {
      name: "reserved Job Runner exit is fail closed",
      source: 'process.stdin.resume();\nprocess.stdin.once("end", () => process.exit(240));\n',
      status: 70,
      stderr: "MCP_LAUNCHER_JOB_RUNNER_FAILED\n",
    },
    {
      name: "bounded child stderr",
      source: 'process.stderr.write(Buffer.alloc((1024 * 1024) + 1, 0x61));\nsetInterval(() => {}, 1000);\n',
      status: 70,
      stderr: "MCP_LAUNCHER_CHILD_STDERR_LIMIT_EXCEEDED\n",
    },
    {
      name: "bounded MCP output directory",
      source: [
        'import { writeFileSync } from "node:fs";',
        'import path from "node:path";',
        'writeFileSync(path.join(process.env.PLAYWRIGHT_MCP_OUTPUT_DIR, "oversized.bin"), Buffer.alloc((8 * 1024 * 1024) + 1));',
        "process.exit(0);",
        "",
      ].join("\n"),
      status: 70,
      stderr: "MCP_LAUNCHER_OUTPUT_LIMIT_EXCEEDED\n",
    },
  ];

  for (const scenario of cases) {
    await t.test(scenario.name, async (t) => {
      const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-limits-"));
      t.after(() => fs.rm(stage, { recursive: true, force: true }));
      const outputDirectory = path.join(stage, ".playwright-mcp");
      const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
      await fs.mkdir(outputDirectory);
      await fs.writeFile(fakeCli, scenario.source, "utf8");
      const result = await runProcessWithInput(process.execPath, [
        stagedMcpLauncherPath,
        process.execPath,
        fakeCli,
        "run-test-mcp-server",
      ], {
        cwd: stage,
        env: {
          ...process.env,
          AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
          AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
        },
        input: "",
      });

      assert.equal(result.status, scenario.status, scenario.name);
      assert.equal(result.stderr, scenario.stderr, scenario.name);
      assert.doesNotMatch(result.stderr, /a{32}/u, scenario.name);
    });
  }
});

test("the governed MCP launcher confirms the complete Windows child tree exits on protocol failure", {
  skip: process.platform !== "win32",
}, async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-tree-"));
  let descendantPid = null;
  t.after(async () => {
    if (descendantPid) {
      try {
        process.kill(descendantPid, "SIGTERM");
      } catch {}
    }
    await removeFixtureDirectory(stage);
  });
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const descendantPidPath = path.join(stage, "descendant.pid");
  const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
  await fs.mkdir(outputDirectory);
  await fs.writeFile(fakeCli, [
    'import { spawn } from "node:child_process";',
    'import { writeFileSync } from "node:fs";',
    'import path from "node:path";',
    'const descendant = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", windowsHide: true });',
    'writeFileSync(path.join(process.cwd(), "descendant.pid"), String(descendant.pid));',
    'process.stdout.write("{\\"jsonrpc\\":\\"2.0\\",\\"method\\":\\"fixture/ready\\"}\\n");',
    "process.stdin.resume();",
    "setInterval(() => {}, 1000);",
    "",
  ].join("\n"), "utf8");
  const launcher = spawn(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
    },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const stdoutChunks = [];
  const stderrChunks = [];
  launcher.stdout.on("data", (chunk) => { stdoutChunks.push(Buffer.from(chunk)); });
  launcher.stderr.on("data", (chunk) => { stderrChunks.push(Buffer.from(chunk)); });
  await waitForFile(descendantPidPath, 10_000);
  descendantPid = Number(await fs.readFile(descendantPidPath, "utf8"));
  assert.equal(Number.isInteger(descendantPid) && descendantPid > 0, true);
  launcher.stdin.end('{"jsonrpc":"2.0","secret":"tree-cleanup-marker"\n');
  const status = await waitForClose(launcher, 15_000);
  const stderr = Buffer.concat(stderrChunks).toString("utf8");

  assert.equal(status, 70);
  assert.equal(stderr, "MCP_LAUNCHER_PROTOCOL_INVALID\n");
  assert.doesNotMatch(stderr, /tree-cleanup-marker/u);
  assert.equal(await waitForProcessExit(descendantPid, 5_000), true);
});

test("the governed MCP launcher confirms orphaned Windows descendants exit after a successful root exit", {
  skip: process.platform !== "win32",
}, async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-success-tree-"));
  let descendantPid = null;
  t.after(async () => {
    if (descendantPid) {
      try {
        process.kill(descendantPid, "SIGTERM");
      } catch {}
    }
    await removeFixtureDirectory(stage);
  });
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const descendantPidPath = path.join(stage, "descendant.pid");
  const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
  await fs.mkdir(outputDirectory);
  await fs.writeFile(fakeCli, [
    'import { spawn } from "node:child_process";',
    'import { writeFileSync } from "node:fs";',
    'import path from "node:path";',
    'const descendant = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { detached: true, stdio: "ignore", windowsHide: true });',
    'descendant.unref();',
    'writeFileSync(path.join(process.cwd(), "descendant.pid"), String(descendant.pid));',
    "process.exit(0);",
    "",
  ].join("\n"), "utf8");
  const result = await runProcessWithInput(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
    },
    input: "",
  });
  descendantPid = Number(await fs.readFile(descendantPidPath, "utf8"));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(Number.isInteger(descendantPid) && descendantPid > 0, true);
  assert.equal(await waitForProcessExit(descendantPid, 5_000), true);
});

test("the governed MCP launcher contains a detached Windows grandchild after its root and middle parent exit", {
  skip: process.platform !== "win32",
}, async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-grandchild-tree-"));
  let leafPid = null;
  const unrelated = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  unrelated.unref();
  t.after(async () => {
    for (const pid of [leafPid, unrelated.pid]) {
      if (!Number.isInteger(pid) || pid <= 0) continue;
      try {
        process.kill(pid, "SIGTERM");
      } catch {}
    }
    await removeFixtureDirectory(stage);
  });
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const leafPidPath = path.join(stage, "leaf.pid");
  const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
  const leafSource = "setInterval(() => {}, 1000);";
  const middleSource = [
    'const { spawn } = require("node:child_process");',
    'const { writeFileSync } = require("node:fs");',
    'const path = require("node:path");',
    `const leaf = spawn(process.execPath, ["-e", ${JSON.stringify(leafSource)}], { detached: true, stdio: "ignore", windowsHide: true });`,
    "leaf.unref();",
    'writeFileSync(path.join(process.cwd(), "leaf.pid"), String(leaf.pid));',
  ].join("\n");
  await fs.mkdir(outputDirectory);
  await fs.writeFile(fakeCli, [
    'import { spawn } from "node:child_process";',
    `const middle = spawn(process.execPath, ["-e", ${JSON.stringify(middleSource)}], { stdio: "ignore", windowsHide: true });`,
    "middle.once(\"exit\", () => process.exit(0));",
    "",
  ].join("\n"), "utf8");
  const result = await runProcessWithInput(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
    },
    input: "",
  });
  leafPid = Number(await fs.readFile(leafPidPath, "utf8"));

  assert.equal(result.status, 0, result.stderr);
  assert.equal(Number.isInteger(leafPid) && leafPid > 0, true);
  assert.equal(await waitForProcessExit(leafPid, 5_000), true, "detached grandchild must be contained");
  assert.equal(
    await waitForProcessExit(unrelated.pid, 250),
    false,
    "an unrelated process must remain alive",
  );
});

test("the governed MCP launcher contains a detached Windows grandchild on a protocol failure", {
  skip: process.platform !== "win32",
}, async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-grandchild-protocol-"));
  let leafPid = null;
  t.after(async () => {
    if (Number.isInteger(leafPid) && leafPid > 0) {
      try {
        process.kill(leafPid, "SIGTERM");
      } catch {}
    }
    await removeFixtureDirectory(stage);
  });
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const leafPidPath = path.join(stage, "leaf.pid");
  const chainReadyPath = path.join(stage, "chain.ready");
  const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
  await fs.mkdir(outputDirectory);
  await fs.writeFile(fakeCli, windowsVanishedMiddleFixtureSource(), "utf8");
  const launcher = spawn(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
    },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const stdoutChunks = [];
  const stderrChunks = [];
  launcher.stdout.on("data", (chunk) => { stdoutChunks.push(Buffer.from(chunk)); });
  launcher.stderr.on("data", (chunk) => { stderrChunks.push(Buffer.from(chunk)); });
  await waitForFile(chainReadyPath, 10_000);
  leafPid = Number(await fs.readFile(leafPidPath, "utf8"));
  launcher.stdin.end('{"jsonrpc":"2.0","marker":"must-not-leak"\n');
  const status = await waitForClose(launcher, 15_000);
  const stderr = Buffer.concat(stderrChunks).toString("utf8");

  assert.equal(status, 70);
  assert.equal(Buffer.concat(stdoutChunks).length, 0);
  assert.equal(stderr, "MCP_LAUNCHER_PROTOCOL_INVALID\n");
  assert.doesNotMatch(stderr, /must-not-leak/u);
  assert.equal(await waitForProcessExit(leafPid, 5_000), true, "protocol failure must close the job");
});

test("the governed MCP launcher contains its Windows job when the launcher is terminated", {
  skip: process.platform !== "win32",
}, async (t) => {
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-grandchild-signal-"));
  let rootPid = null;
  let leafPid = null;
  t.after(async () => {
    for (const pid of [rootPid, leafPid]) {
      if (!Number.isInteger(pid) || pid <= 0) continue;
      try {
        process.kill(pid, "SIGTERM");
      } catch {}
    }
    await removeFixtureDirectory(stage);
  });
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const fakeCli = path.join(stage, "fake-playwright-cli.mjs");
  await fs.mkdir(outputDirectory);
  await fs.writeFile(fakeCli, windowsVanishedMiddleFixtureSource({ writeRootPid: true }), "utf8");
  const launcher = spawn(process.execPath, [
    stagedMcpLauncherPath,
    process.execPath,
    fakeCli,
    "run-test-mcp-server",
  ], {
    cwd: stage,
    env: {
      ...process.env,
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
    },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  launcher.stdout.resume();
  launcher.stderr.resume();
  await waitForFile(path.join(stage, "chain.ready"), 10_000);
  rootPid = Number(await fs.readFile(path.join(stage, "root.pid"), "utf8"));
  leafPid = Number(await fs.readFile(path.join(stage, "leaf.pid"), "utf8"));
  launcher.kill("SIGTERM");
  await waitForClose(launcher, 15_000);

  assert.equal(await waitForProcessExit(rootPid, 5_000), true, "official root must exit");
  assert.equal(await waitForProcessExit(leafPid, 5_000), true, "detached grandchild must exit");
});

test("the pinned Playwright 1.61 MCP catalog stays official and Generator setup consumes the controlled wire binding", {
  timeout: 60_000,
}, async (t) => {
  const playwrightPackage = JSON.parse(await fs.readFile(
    path.join(root, "node_modules", "playwright", "package.json"),
    "utf8",
  ));
  assert.equal(playwrightPackage.version, "1.61.0");
  const playwrightCli = path.join(root, "node_modules", "@playwright", "test", "cli.js");
  const launcher = stagedMcpLauncherPath;

  await t.test("no-role doctor/list traffic exposes the unchanged official catalog", async (t) => {
    const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-official-list-"));
    const outputDirectory = path.join(stage, ".playwright-mcp");
    await fs.mkdir(outputDirectory);
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [launcher, process.execPath, playwrightCli, "run-test-mcp-server"],
      cwd: stage,
      env: definedEnvironment({
        ...process.env,
        AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(playwrightCli)),
        AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
        NODE_PATH: path.join(root, "node_modules"),
      }),
      stderr: "pipe",
    });
    transport.stderr?.resume();
    const client = new Client(
      { name: "intranet-mcp-policy-test", version: "1.0.0" },
      { capabilities: {} },
    );
    t.after(async () => {
      await client.close().catch(() => {});
      await removeFixtureDirectory(stage);
    });
    await client.connect(transport);
    const catalog = await client.listTools();
    const setup = catalog.tools.find(({ name }) => name === "generator_setup_page");

    assert.ok(setup);
    assert.equal(setup.inputSchema.type, "object");
    assert.deepEqual(Object.keys(setup.inputSchema.properties).sort(), ["plan", "project", "seedFile"]);
    assert.deepEqual(setup.inputSchema.required, ["plan"]);
  });

  await t.test("short invalid model arguments are replaced before the official Generator schema", async (t) => {
    const stage = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-mcp-official-generator-"));
    const outputDirectory = path.join(stage, ".playwright-mcp");
    const planPath = "plans/AUT-000001.plan.md";
    const seedPath = "tests/seed.spec.ts";
    const plan = "# Governed local plan\n\n1. Observe the fixture heading.\n";
    const seed = [
      'import { test } from "@playwright/test";',
      "",
      'test("seed", async ({ page }) => {',
      '  await page.setContent("<main><h1>Governed fixture</h1></main>");',
      "});",
      "",
    ].join("\n");
    await Promise.all([
      fs.mkdir(outputDirectory, { recursive: true }),
      fs.mkdir(path.join(stage, "plans"), { recursive: true }),
      fs.mkdir(path.join(stage, "tests"), { recursive: true }),
    ]);
    await Promise.all([
      fs.writeFile(path.join(stage, ...planPath.split("/")), plan, "utf8"),
      fs.writeFile(path.join(stage, ...seedPath.split("/")), seed, "utf8"),
      fs.writeFile(path.join(stage, "playwright.config.ts"), [
        "export default {",
        '  testDir: "./tests",',
        '  testMatch: ["**/*.spec.ts"],',
        '  projects: [{ name: "chromium", use: { browserName: "chromium" } }],',
        "};",
        "",
      ].join("\n"), "utf8"),
    ]);
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [launcher, process.execPath, playwrightCli, "run-test-mcp-server"],
      cwd: stage,
      env: definedEnvironment({
        ...process.env,
        AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await fs.readFile(playwrightCli)),
        AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
        AIAUTOTEST_MCP_PLAN_PATH: planPath,
        AIAUTOTEST_MCP_PLAN_SHA256: rawDigest(plan),
        AIAUTOTEST_MCP_PROJECT: "chromium",
        AIAUTOTEST_MCP_ROLE: "generator",
        AIAUTOTEST_MCP_SEED_PATH: seedPath,
        AIAUTOTEST_MCP_SEED_SHA256: rawDigest(seed),
        NODE_PATH: path.join(root, "node_modules"),
      }),
      stderr: "pipe",
    });
    transport.stderr?.resume();
    const client = new Client(
      { name: "intranet-mcp-policy-test", version: "1.0.0" },
      { capabilities: {} },
    );
    t.after(async () => {
      await client.close().catch(() => {});
      await removeFixtureDirectory(stage);
    });
    await client.connect(transport);
    const result = await client.callTool({
      name: "generator_setup_page",
      arguments: { value: "unterminated..." },
    });

    assert.notEqual(result.isError, true, "the official tool must accept only the rewritten binding");
  });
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

async function readGovernedOpenCodeTools(fileName) {
  const tools = await readOfficialOpenCodeTools(fileName);
  return fileName === "playwright-test-healer.agent.md"
    ? tools.filter((tool) => tool !== "playwright-test*test_list")
    : tools;
}

function digest(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function rawDigest(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function decodeJobRunnerCarrierForTest(carrierPath, manifestPath) {
  const [carrierBytes, manifestSource] = await Promise.all([
    fs.readFile(carrierPath),
    fs.readFile(manifestPath, "utf8"),
  ]);
  const carrierSource = carrierBytes.toString("utf8");
  const manifest = JSON.parse(manifestSource);
  assert.equal(Buffer.from(carrierSource, "utf8").equals(carrierBytes), true);
  assert.match(carrierSource, /^(?:[a-f0-9]{2})+\n$/u);
  assert.equal(carrierBytes.length, manifest.carrier.bytes);
  assert.equal(rawDigest(carrierBytes), manifest.carrier.sha256);
  assert.equal(manifest.carrier.encoding, "lowercase-hex-lf-utf8.v1");
  const executableBytes = Buffer.from(carrierSource.slice(0, -1), "hex");
  assert.equal(executableBytes.length, manifest.executable.bytes);
  assert.equal(rawDigest(executableBytes), manifest.executable.sha256);
  return executableBytes;
}

function encodeJobRunnerPreludeForTest({ arguments: targetArguments, command, environment, workingDirectory }) {
  const encodeString = (value) => {
    const valueBytes = Buffer.from(value, "utf8");
    const length = Buffer.alloc(4);
    length.writeUInt32LE(valueBytes.length);
    return Buffer.concat([length, valueBytes]);
  };
  const encodeCount = (value) => {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32LE(value);
    return bytes;
  };
  const entries = Object.entries(environment).sort(([left], [right]) => (
    Buffer.compare(Buffer.from(left.toUpperCase(), "ascii"), Buffer.from(right.toUpperCase(), "ascii"))
  ));
  const payload = Buffer.concat([
    encodeString(command),
    encodeString(workingDirectory),
    encodeCount(targetArguments.length),
    ...targetArguments.map(encodeString),
    encodeCount(entries.length),
    ...entries.flatMap(([key, value]) => [encodeString(key), encodeString(value)]),
  ]);
  const header = Buffer.alloc(56);
  Buffer.from("INTRAJOBPRELUDE1", "ascii").copy(header);
  header.writeUInt32LE(1, 16);
  header.writeUInt32LE(payload.length, 20);
  createHash("sha256").update(payload).digest().copy(header, 24);
  const bytes = Buffer.concat([header, payload]);
  return { bytes, digest: rawDigest(bytes) };
}

function writeStreamChunk(stream, bytes) {
  return new Promise((resolve, reject) => {
    stream.write(bytes, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

async function waitForCapturedBytes(chunks, expectedLength, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (chunks.reduce((total, chunk) => total + chunk.length, 0) >= expectedLength) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("timed out waiting for captured fixture bytes");
}

function waitForCapturedBytesOrClose(chunks, expectedLength, closePromise, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearInterval(interval);
      clearTimeout(timeout);
      if (error) reject(error);
      else resolve(value);
    };
    const inspect = () => {
      if (chunks.reduce((total, chunk) => total + chunk.length, 0) >= expectedLength) {
        finish(null, { closed: false });
      }
    };
    const interval = setInterval(inspect, 10);
    const timeout = setTimeout(() => finish(new Error("timed out waiting for fixture bytes or exit")), timeoutMs);
    closePromise.then(
      (status) => finish(null, { closed: true, status }),
      (error) => finish(error),
    );
    inspect();
  });
}

async function readOptionalPid(filePath) {
  try {
    const value = Number(await fs.readFile(filePath, "utf8"));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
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

async function createFakeHealerPretestBroker(t, {
  fixtureRoot,
  mutateResponse,
  respond,
  token,
}) {
  const endpoint = process.platform === "win32"
    ? `\\\\.\\pipe\\intranet-healer-pretest-${rawDigest(fixtureRoot).slice(0, 40)}`
    : path.join(fixtureRoot, "healer-pretest.sock");
  const errors = [];
  const requests = [];
  const sockets = new Set();
  const server = createNetServer({ allowHalfOpen: true }, (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    const chunks = [];
    let bytes = 0;
    let handled = false;
    const handleRequest = async () => {
      if (handled) return;
      handled = true;
      try {
        const source = Buffer.concat(chunks).toString("utf8");
        assert.equal(source.includes("\r"), false);
        assert.equal(source.endsWith("\n"), true);
        assert.equal(source.slice(0, -1).includes("\n"), false);
        const request = JSON.parse(source.slice(0, -1));
        assert.equal(source, `${canonicalJson(request)}\n`);
        assert.deepEqual(Object.keys(request).sort(), [
          "arguments", "mac", "nonce", "operation", "schemaVersion",
        ]);
        assert.equal(request.schemaVersion, "intranet-opencode-healer-pretest-request.v1");
        assert.match(request.nonce, /^[a-f0-9]{64}$/u);
        const unsignedRequest = {
          arguments: request.arguments,
          nonce: request.nonce,
          operation: request.operation,
          schemaVersion: request.schemaVersion,
        };
        assert.equal(request.mac, brokerMac(token, unsignedRequest));
        requests.push(request);
        const result = await respond(request);
        const unsignedResponse = {
          accepted: true,
          nonce: request.nonce,
          result,
          schemaVersion: "intranet-opencode-healer-pretest-response.v1",
        };
        const response = {
          ...unsignedResponse,
          mac: brokerMac(token, unsignedResponse),
        };
        const responseBytes = mutateResponse
          ? await mutateResponse({ request, response, unsignedResponse })
          : `${canonicalJson(response)}\n`;
        if (responseBytes !== null) socket.end(responseBytes);
      } catch (error) {
        errors.push(error);
        socket.destroy();
      }
    };
    socket.on("data", (chunk) => {
      if (handled) {
        errors.push(new Error("broker client sent bytes after its complete request frame"));
        socket.destroy();
        return;
      }
      bytes += chunk.length;
      if (bytes > 16 * 1024) {
        errors.push(new Error("broker request exceeded 16 KiB"));
        socket.destroy();
        return;
      }
      chunks.push(Buffer.from(chunk));
      const framed = Buffer.concat(chunks, bytes);
      const newline = framed.indexOf(0x0a);
      if (newline >= 0) {
        if (newline !== framed.length - 1) {
          errors.push(new Error("broker client sent residue after its request frame"));
          socket.destroy();
          return;
        }
        void handleRequest();
      }
    });
    socket.once("end", () => {
      if (!handled) errors.push(new Error("broker client ended before one complete frame"));
    });
    socket.once("error", (error) => errors.push(error));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(endpoint, resolve);
  });
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
    if (process.platform !== "win32") await fs.rm(endpoint, { force: true }).catch(() => {});
  });
  return { endpoint, errors, requests };
}

function brokerMac(token, unsignedMessage) {
  return createHmac("sha256", Buffer.from(token, "hex"))
    .update(canonicalJson(unsignedMessage), "utf8")
    .digest("hex");
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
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

function windowsVanishedMiddleFixtureSource({ writeRootPid = false } = {}) {
  const leafSource = "setInterval(() => {}, 1000);";
  const middleSource = [
    'const { spawn } = require("node:child_process");',
    'const { writeFileSync } = require("node:fs");',
    'const path = require("node:path");',
    `const leaf = spawn(process.execPath, ["-e", ${JSON.stringify(leafSource)}], { detached: true, stdio: "ignore", windowsHide: true });`,
    "leaf.unref();",
    'writeFileSync(path.join(process.cwd(), "leaf.pid"), String(leaf.pid));',
  ].join("\n");
  return [
    'import { spawn } from "node:child_process";',
    'import { writeFileSync } from "node:fs";',
    'import path from "node:path";',
    ...(writeRootPid
      ? ['writeFileSync(path.join(process.cwd(), "root.pid"), String(process.pid));']
      : []),
    `const middle = spawn(process.execPath, ["-e", ${JSON.stringify(middleSource)}], { stdio: "ignore", windowsHide: true });`,
    "process.stdin.resume();",
    "middle.once(\"exit\", () => {",
    '  writeFileSync(path.join(process.cwd(), "chain.ready"), "ready");',
    "  setInterval(() => {}, 1000);",
    "});",
    "",
  ].join("\n");
}

function runProcessWithInput(command, args, { cwd, env, input, timeout = 20_000 }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    const stdoutChunks = [];
    const stderrChunks = [];
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeout);
    child.stdout.on("data", (chunk) => { stdoutChunks.push(Buffer.from(chunk)); });
    child.stderr.on("data", (chunk) => { stderrChunks.push(Buffer.from(chunk)); });
    child.once("error", (error) => {
      clearTimeout(timer);
      const stdoutBytes = Buffer.concat(stdoutChunks);
      const stderrBytes = Buffer.concat(stderrChunks);
      resolve({
        status: null,
        stdout: stdoutBytes.toString("utf8"),
        stdoutBytes,
        stderr: `${stderrBytes.toString("utf8")}${error.stack || error.message}`,
        stderrBytes,
      });
    });
    child.once("close", (status) => {
      clearTimeout(timer);
      const stdoutBytes = Buffer.concat(stdoutChunks);
      const stderrBytes = Buffer.concat(stderrChunks);
      resolve({
        status: timedOut ? null : status,
        stdout: stdoutBytes.toString("utf8"),
        stdoutBytes,
        stderr: timedOut
          ? `${stderrBytes.toString("utf8")}MCP launcher timed out after ${timeout}ms.`
          : stderrBytes.toString("utf8"),
        stderrBytes,
      });
    });
    child.stdin.end(input);
  });
}

async function waitForFile(filePath, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fs.access(filePath);
      return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("timed out waiting for fixture file");
}

function waitForClose(child, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      try {
        child.kill("SIGTERM");
      } catch {}
      reject(new Error("timed out waiting for fixture process exit"));
    }, timeoutMs);
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

async function waitForProcessExit(pid, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      process.kill(pid, 0);
    } catch {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return false;
}

function definedEnvironment(environment) {
  return Object.fromEntries(
    Object.entries(environment).filter(([, value]) => typeof value === "string"),
  );
}

async function removeFixtureDirectory(directory) {
  let lastError;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      await fs.rm(directory, { recursive: true, force: true });
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  throw lastError;
}
