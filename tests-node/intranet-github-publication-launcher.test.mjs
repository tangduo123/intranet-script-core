import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const launcherSource = path.join(repositoryRoot, "scripts", "intranet-github-publication-launcher.mjs");
const githubAuthenticationEnvironmentNames = [
  "GH_TOKEN",
  "GITHUB_TOKEN",
  "GH_HOST",
  "GH_ENTERPRISE_TOKEN",
  "GITHUB_ENTERPRISE_TOKEN",
];

function controlledEnvironment(overrides = {}) {
  const environment = { ...process.env };
  for (const name of githubAuthenticationEnvironmentNames) delete environment[name];
  return { ...environment, ...overrides };
}

function runProcess(command, args, options) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      ...options,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    const stdout = [];
    const stderr = [];
    child.stdout.on("data", (chunk) => stdout.push(Buffer.from(chunk)));
    child.stderr.on("data", (chunk) => stderr.push(Buffer.from(chunk)));
    child.on("error", (error) => resolve({ error, status: null, stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr) }));
    child.on("close", (status) => resolve({ error: undefined, status, stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr) }));
  });
}

async function createLauncherFixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-publication-launcher-"));
  const binRoot = path.join(root, "bin");
  const scriptsRoot = path.join(root, "scripts");
  await Promise.all([
    fs.mkdir(binRoot, { recursive: true }),
    fs.mkdir(scriptsRoot, { recursive: true }),
  ]);
  const launcherPath = path.join(scriptsRoot, "intranet-github-publication-launcher.mjs");
  const verifierPath = path.join(scriptsRoot, "intranet-github-publication-verify.mjs");
  const ghPath = path.join(binRoot, "gh.exe");
  await Promise.all([
    fs.copyFile(launcherSource, launcherPath),
    fs.copyFile(process.execPath, ghPath),
    fs.writeFile(path.join(root, "auth"), [
      "const { writeFileSync } = require('node:fs');",
      "const mode = process.env.FAKE_GH_MODE ?? 'pass';",
      "const authEnvironmentNames = ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_HOST', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN'];",
      "const observedArguments = ['auth', ...process.argv.slice(2)];",
      "if (process.env.FAKE_GH_ARGV_PATH) writeFileSync(process.env.FAKE_GH_ARGV_PATH, JSON.stringify(observedArguments));",
      "if (process.env.FAKE_GH_OBSERVATION_PATH) writeFileSync(process.env.FAKE_GH_OBSERVATION_PATH, JSON.stringify({ arguments: observedArguments, authEnvironmentPresent: authEnvironmentNames.filter((name) => Object.hasOwn(process.env, name)) }));",
      "if (process.argv[2] !== 'token') process.exit(91);",
      "if (mode === 'fail') { process.stderr.write(process.env.FAKE_SENSITIVE ?? 'private'); process.exit(17); }",
      "if (mode === 'invalid') { process.stdout.write(process.env.FAKE_INVALID_TOKEN ?? 'bad token'); process.exit(0); }",
      "const hostnameIndex = process.argv.indexOf('--hostname');",
      "const requestedHostname = hostnameIndex === -1 ? process.env.GH_HOST : process.argv[hostnameIndex + 1];",
      "const hostTokens = mode === 'multi-host' ? JSON.parse(process.env.FAKE_GH_HOST_TOKENS) : {};",
      "const environmentToken = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;",
      "const enterpriseToken = requestedHostname !== 'github.com' ? process.env.GH_ENTERPRISE_TOKEN || process.env.GITHUB_ENTERPRISE_TOKEN : undefined;",
      "const storedToken = mode === 'multi-host' ? hostTokens[requestedHostname] : process.env.FAKE_GH_STORED_TOKEN ?? process.env.FAKE_GH_TOKEN;",
      "process.stdout.write(`${environmentToken ?? enterpriseToken ?? storedToken}\\n`);",
      "",
    ].join("\n"), "utf8"),
    fs.writeFile(verifierPath, [
      "import { writeFileSync } from 'node:fs';",
      "function emit(body, status = 0) {",
      "  const bytes = Buffer.from(body, 'utf8');",
      "  if (process.env.FAKE_EXPECTED_STDOUT_PATH) writeFileSync(process.env.FAKE_EXPECTED_STDOUT_PATH, bytes);",
      "  process.stdout.write(bytes);",
      "  process.exitCode = status;",
      "}",
      "if (process.env.FAKE_VERIFIER_CALLS_PATH) writeFileSync(process.env.FAKE_VERIFIER_CALLS_PATH, 'called');",
      "const expectedToken = process.env.FAKE_EXPECTED_TOKEN ?? process.env.FAKE_GH_STORED_TOKEN ?? process.env.FAKE_GH_TOKEN;",
      "const observation = {",
      "  arguments: process.argv.slice(2),",
      "  useEnvProxy: process.execArgv.includes('--use-env-proxy'),",
      "  tokenMatched: process.env.GH_TOKEN === expectedToken,",
      "  githubTokenPresent: Object.hasOwn(process.env, 'GITHUB_TOKEN'),",
      "  proxyPresent: typeof process.env.HTTPS_PROXY === 'string',",
      "};",
      "const passReport = {",
      "  schemaVersion: 1,",
      "  verifier: 'intranet-github-publication',",
      "  ok: true,",
      "  verificationMode: 'canonical-production',",
      "  publicationVerdict: 'PASS',",
      "  observation,",
      "};",
      "const failReport = {",
      "  schemaVersion: 1,",
      "  verifier: 'intranet-github-publication',",
      "  ok: false,",
      "  verificationMode: 'canonical-production',",
      "  publicationVerdict: 'FAIL',",
      "  observation,",
      "  violations: [{ code: 'FIXTURE_CANONICAL_FAILURE' }],",
      "};",
      "const mode = process.env.FAKE_VERIFIER_MODE ?? 'pass';",
      "if (mode === 'fail') emit(`${JSON.stringify(failReport, null, 2)}\\n`, 1);",
      "else if (mode === 'invalid') { process.stdout.write(`not-json ${process.env.FAKE_SENSITIVE}`); process.exitCode = 1; }",
      "else if (mode === 'stderr') { process.stdout.write(`${JSON.stringify(passReport)}\\n`); process.stderr.write(process.env.FAKE_SENSITIVE); }",
      "else if (mode === 'spawn-fail') { process.stdout.write(process.env.FAKE_SENSITIVE); process.stderr.write(process.env.FAKE_SENSITIVE); process.exitCode = 86; }",
      "else { process.stdout.write(`${JSON.stringify(passReport)}\\n`); }",
      "",
    ].join("\n"), "utf8"),
  ]);
  if (process.platform !== "win32") await fs.chmod(ghPath, 0o755);
  return {
    root,
    launcherPath,
    async close() {
      await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

test("the publisher launcher uses ambient GH_TOKEN before GITHUB_TOKEN without consulting gh", async () => {
  const fixture = await createLauncherFixture();
  const preferredToken = "ghp_ambient_preferred_token";
  const lowerPriorityToken = "ghp_ambient_lower_priority_token";
  const enterpriseToken = "ghp_enterprise_ignored_token";
  const lowerEnterpriseToken = "ghp_enterprise_lower_ignored_token";
  const storedToken = "ghp_stored_token_must_not_be_consulted";
  const storedEnterpriseToken = "ghp_stored_enterprise_token_must_not_be_consulted";
  const proxy = "http://proxy-user:proxy-pass@proxy.invalid:8080";
  const ghObservationPath = path.join(fixture.root, "unexpected-gh-for-gh-token.json");
  try {
    const execution = await runProcess(process.execPath, [fixture.launcherPath, "--ambient", "gh-token"], {
      cwd: fixture.root,
      env: controlledEnvironment({
        PATH: `${path.join(fixture.root, "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
        FAKE_EXPECTED_TOKEN: preferredToken,
        FAKE_GH_MODE: "multi-host",
        FAKE_GH_HOST_TOKENS: JSON.stringify({
          "github.com": storedToken,
          "enterprise.example.invalid": storedEnterpriseToken,
        }),
        FAKE_GH_OBSERVATION_PATH: ghObservationPath,
        GH_TOKEN: preferredToken,
        GITHUB_TOKEN: lowerPriorityToken,
        GH_HOST: "enterprise.example.invalid",
        GH_ENTERPRISE_TOKEN: enterpriseToken,
        GITHUB_ENTERPRISE_TOKEN: lowerEnterpriseToken,
        HTTPS_PROXY: proxy,
      }),
    });
    assert.equal(execution.status, 0, execution.stderr.toString("utf8"));
    assert.equal(execution.stderr.length, 0);
    const report = JSON.parse(execution.stdout.toString("utf8"));
    assert.equal(report.observation.tokenMatched, true);
    assert.equal(report.observation.githubTokenPresent, false);
    await assert.rejects(fs.access(ghObservationPath), { code: "ENOENT" });
    for (const sensitive of [
      preferredToken,
      lowerPriorityToken,
      enterpriseToken,
      lowerEnterpriseToken,
      storedToken,
      storedEnterpriseToken,
      proxy,
      "proxy-user",
      "proxy-pass",
    ]) {
      assert.equal(Buffer.concat([execution.stdout, execution.stderr]).includes(Buffer.from(sensitive, "utf8")), false);
    }
  } finally {
    await fixture.close();
  }
});

test("the publisher launcher fails closed on empty or non-visible-ASCII ambient github.com tokens without launching children", async () => {
  for (const [label, tokenName, invalidToken] of [
    ["gh-empty", "GH_TOKEN", ""],
    ["gh-non-visible-ASCII", "GH_TOKEN", "ghp_invalid_令牌"],
    ["github-empty", "GITHUB_TOKEN", ""],
    ["github-non-visible-ASCII", "GITHUB_TOKEN", "ghp_invalid_令牌"],
  ]) {
    const fixture = await createLauncherFixture();
    const ghCallsPath = path.join(fixture.root, `gh-calls-${label}.json`);
    const verifierCallsPath = path.join(fixture.root, `verifier-calls-${label}.txt`);
    try {
      const execution = await runProcess(process.execPath, [fixture.launcherPath], {
        cwd: fixture.root,
        env: controlledEnvironment({
          PATH: `${path.join(fixture.root, "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
          FAKE_GH_ARGV_PATH: ghCallsPath,
          FAKE_GH_TOKEN: invalidToken,
          FAKE_VERIFIER_CALLS_PATH: verifierCallsPath,
          [tokenName]: invalidToken,
          ...(tokenName === "GH_TOKEN" ? { GITHUB_TOKEN: "ghp_lower_priority_must_not_be_used" } : {}),
        }),
      });
      assert.equal(execution.status, 2, label);
      assert.equal(execution.stdout.length, 0, label);
      assert.equal(
        execution.stderr.toString("utf8"),
        '{"schemaVersion":1,"launcher":"intranet-github-publication-launcher","ok":false,"code":"GH_TOKEN_REJECTED"}\n',
        label,
      );
      await assert.rejects(fs.access(ghCallsPath), { code: "ENOENT" });
      await assert.rejects(fs.access(verifierCallsPath), { code: "ENOENT" });
      if (invalidToken.length > 0) {
        assert.equal(execution.stderr.includes(Buffer.from(invalidToken, "utf8")), false, label);
      }
    } finally {
      await fixture.close();
    }
  }
});

test("the publisher launcher uses ambient GITHUB_TOKEN when GH_TOKEN is absent without consulting gh", async () => {
  const fixture = await createLauncherFixture();
  const githubToken = "ghp_ambient_github_token";
  const enterpriseToken = "ghp_enterprise_must_not_override_github_token";
  const lowerEnterpriseToken = "ghp_lower_enterprise_token";
  const storedToken = "ghp_stored_token_must_not_be_consulted";
  const storedEnterpriseToken = "ghp_stored_enterprise_token_must_not_be_consulted";
  const proxy = "http://proxy-user:proxy-pass@proxy.invalid:8080";
  const ghObservationPath = path.join(fixture.root, "unexpected-gh-for-github-token.json");
  try {
    const execution = await runProcess(process.execPath, [fixture.launcherPath, "--ambient", "github-token"], {
      cwd: fixture.root,
      env: controlledEnvironment({
        PATH: `${path.join(fixture.root, "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
        FAKE_EXPECTED_TOKEN: githubToken,
        FAKE_GH_MODE: "multi-host",
        FAKE_GH_HOST_TOKENS: JSON.stringify({
          "github.com": storedToken,
          "enterprise.example.invalid": storedEnterpriseToken,
        }),
        FAKE_GH_OBSERVATION_PATH: ghObservationPath,
        GITHUB_TOKEN: githubToken,
        GH_HOST: "enterprise.example.invalid",
        GH_ENTERPRISE_TOKEN: enterpriseToken,
        GITHUB_ENTERPRISE_TOKEN: lowerEnterpriseToken,
        HTTPS_PROXY: proxy,
      }),
    });
    assert.equal(execution.status, 0, execution.stderr.toString("utf8"));
    assert.equal(execution.stderr.length, 0);
    const report = JSON.parse(execution.stdout.toString("utf8"));
    assert.equal(report.observation.tokenMatched, true);
    assert.equal(report.observation.githubTokenPresent, false);
    await assert.rejects(fs.access(ghObservationPath), { code: "ENOENT" });
    const output = Buffer.concat([execution.stdout, execution.stderr]);
    for (const sensitive of [
      githubToken,
      enterpriseToken,
      lowerEnterpriseToken,
      storedToken,
      storedEnterpriseToken,
      proxy,
      "proxy-user",
      "proxy-pass",
    ]) {
      assert.equal(output.includes(Buffer.from(sensitive, "utf8")), false, sensitive);
    }
  } finally {
    await fixture.close();
  }
});

test("the publisher launcher obtains the stored github.com token with a sanitized gh environment and invokes Node --use-env-proxy", async () => {
  const fixture = await createLauncherFixture();
  const token = "ghp_stored_github_com_token";
  const enterpriseToken = "ghp_stored_enterprise_token_must_not_be_used";
  const secondEnterpriseToken = "ghp_second_enterprise_token_must_not_be_used";
  const proxy = "http://proxy-user:proxy-pass@proxy.invalid:8080";
  const ghObservationPath = path.join(fixture.root, "observed-gh-environment.json");
  const originalArguments = ["--repository", "tangduo123/intranet-script-core", "--expected-tag", "fixture-tag"];
  try {
    const execution = await runProcess(process.execPath, [fixture.launcherPath, ...originalArguments], {
      cwd: fixture.root,
      env: controlledEnvironment({
        PATH: `${path.join(fixture.root, "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
        FAKE_EXPECTED_TOKEN: token,
        FAKE_GH_MODE: "multi-host",
        FAKE_GH_HOST_TOKENS: JSON.stringify({
          "github.com": token,
          "enterprise.example.invalid": enterpriseToken,
        }),
        FAKE_GH_OBSERVATION_PATH: ghObservationPath,
        GH_HOST: "enterprise.example.invalid",
        GH_ENTERPRISE_TOKEN: enterpriseToken,
        GITHUB_ENTERPRISE_TOKEN: secondEnterpriseToken,
        HTTPS_PROXY: proxy,
      }),
    });
    assert.equal(execution.error, undefined);
    assert.equal(execution.status, 0, execution.stderr.toString("utf8"));
    assert.equal(execution.stderr.length, 0);
    const report = JSON.parse(execution.stdout.toString("utf8"));
    assert.deepEqual(report.observation, {
      arguments: originalArguments,
      useEnvProxy: true,
      tokenMatched: true,
      githubTokenPresent: false,
      proxyPresent: true,
    });
    assert.deepEqual(JSON.parse(await fs.readFile(ghObservationPath, "utf8")), {
      arguments: ["auth", "token", "--hostname", "github.com"],
      authEnvironmentPresent: [],
    });
    const output = Buffer.concat([execution.stdout, execution.stderr]);
    for (const sensitive of [token, enterpriseToken, secondEnterpriseToken, proxy, "proxy-user", "proxy-pass"]) {
      assert.equal(output.includes(Buffer.from(sensitive, "utf8")), false, sensitive);
    }
  } finally {
    await fixture.close();
  }
});

test("the publisher launcher requests the token with exact github.com gh arguments", async () => {
  const fixture = await createLauncherFixture();
  const argvPath = path.join(fixture.root, "observed-gh-argv.json");
  try {
    const execution = await runProcess(process.execPath, [fixture.launcherPath], {
      cwd: fixture.root,
      env: controlledEnvironment({
        PATH: `${path.join(fixture.root, "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
        FAKE_GH_ARGV_PATH: argvPath,
        FAKE_GH_TOKEN: "ghp_exact_github_com_token",
      }),
    });
    assert.equal(execution.status, 0, execution.stderr.toString("utf8"));
    assert.deepEqual(JSON.parse(await fs.readFile(argvPath, "utf8")), [
      "auth",
      "token",
      "--hostname",
      "github.com",
    ]);
  } finally {
    await fixture.close();
  }
});

test("the publisher launcher replaces verifier process failure output with a fixed safe error", async () => {
  const fixture = await createLauncherFixture();
  const sensitive = "spawn stack https://signed.invalid/private?token=ghp_spawn_secret proxy-user:proxy-pass";
  try {
    const execution = await runProcess(process.execPath, [fixture.launcherPath], {
      cwd: fixture.root,
      env: controlledEnvironment({
        PATH: `${path.join(fixture.root, "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
        FAKE_GH_TOKEN: "ghp_spawn_secret",
        FAKE_SENSITIVE: sensitive,
        FAKE_VERIFIER_MODE: "spawn-fail",
      }),
    });
    assert.equal(execution.status, 2);
    assert.equal(execution.stdout.length, 0);
    assert.equal(
      execution.stderr.toString("utf8"),
      '{"schemaVersion":1,"launcher":"intranet-github-publication-launcher","ok":false,"code":"VERIFIER_LAUNCH_FAILED"}\n',
    );
    assert.equal(execution.stderr.includes(Buffer.from(sensitive, "utf8")), false);
  } finally {
    await fixture.close();
  }
});

test("the repository launcher uses file-based entrypoints and isolated child environments without reading proxy values", async () => {
  const source = await fs.readFile(launcherSource, "utf8");
  assert.match(
    source,
    /spawnSync\("gh\.exe", \["auth", "token", "--hostname", "github\.com"\]/u,
  );
  assert.match(source, /spawnSync\(process\.execPath, \["--use-env-proxy", verifierPath, \.\.\.argv\]/u);
  assert.match(source, /const verifierEnvironment = \{ \.\.\.process\.env, GH_TOKEN: token \};/u);
  assert.match(source, /delete verifierEnvironment\.GITHUB_TOKEN;/u);
  assert.doesNotMatch(source, /(?:process\.env\.GH_TOKEN\s*=|process\.env\.GITHUB_TOKEN\s*=|delete process\.env\.(?:GH_TOKEN|GITHUB_TOKEN))/u);
  assert.doesNotMatch(source, /(?:HTTP|HTTPS|ALL|NO)_PROXY/iu);
  assert.doesNotMatch(source, /["']-e["']/u);
  assert.doesNotMatch(source, /shell:\s*true/u);
});

test("the publisher launcher rejects any verifier stderr without echoing tokens, proxy credentials, signed URLs, or stacks", async () => {
  const fixture = await createLauncherFixture();
  const token = "ghp_stderr_secret_token";
  const proxy = "http://proxy-user:proxy-pass@proxy.invalid:8080";
  const signedUrl = "https://release-assets.githubusercontent.com/private?signed=secret";
  const stack = `Error: private transport\n    at ${signedUrl}\nproxy=${proxy}\ntoken=${token}`;
  try {
    const execution = await runProcess(process.execPath, [fixture.launcherPath], {
      cwd: fixture.root,
      env: controlledEnvironment({
        PATH: `${path.join(fixture.root, "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
        FAKE_GH_TOKEN: token,
        FAKE_SENSITIVE: stack,
        FAKE_VERIFIER_MODE: "stderr",
        HTTPS_PROXY: proxy,
      }),
    });
    assert.equal(execution.status, 2);
    assert.equal(execution.stdout.length, 0);
    assert.equal(
      execution.stderr.toString("utf8"),
      '{"schemaVersion":1,"launcher":"intranet-github-publication-launcher","ok":false,"code":"VERIFIER_STDERR_REJECTED"}\n',
    );
    for (const sensitive of [token, proxy, "proxy-user", "proxy-pass", signedUrl, stack]) {
      assert.equal(execution.stderr.includes(Buffer.from(sensitive, "utf8")), false, sensitive);
    }
  } finally {
    await fixture.close();
  }
});

test("the publisher launcher reports gh auth failure without echoing gh stderr", async () => {
  const fixture = await createLauncherFixture();
  const sensitive = "gh auth stack containing ghp_private_token and proxy-user:proxy-pass";
  try {
    const execution = await runProcess(process.execPath, [fixture.launcherPath], {
      cwd: fixture.root,
      env: controlledEnvironment({
        PATH: `${path.join(fixture.root, "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
        FAKE_GH_MODE: "fail",
        FAKE_SENSITIVE: sensitive,
      }),
    });
    assert.equal(execution.status, 2);
    assert.equal(execution.stdout.length, 0);
    assert.equal(
      execution.stderr.toString("utf8"),
      '{"schemaVersion":1,"launcher":"intranet-github-publication-launcher","ok":false,"code":"GH_AUTH_FAILED"}\n',
    );
    assert.equal(execution.stderr.includes(Buffer.from(sensitive, "utf8")), false);
  } finally {
    await fixture.close();
  }
});

test("the publisher launcher rejects a gh token containing anything outside visible ASCII", async () => {
  const fixture = await createLauncherFixture();
  const invalidToken = "ghp_private_令牌";
  try {
    const execution = await runProcess(process.execPath, [fixture.launcherPath], {
      cwd: fixture.root,
      env: controlledEnvironment({
        PATH: `${path.join(fixture.root, "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
        FAKE_GH_MODE: "invalid",
        FAKE_INVALID_TOKEN: invalidToken,
      }),
    });
    assert.equal(execution.status, 2);
    assert.equal(execution.stdout.length, 0);
    assert.equal(
      execution.stderr.toString("utf8"),
      '{"schemaVersion":1,"launcher":"intranet-github-publication-launcher","ok":false,"code":"GH_TOKEN_REJECTED"}\n',
    );
    assert.equal(execution.stderr.includes(Buffer.from(invalidToken, "utf8")), false);
  } finally {
    await fixture.close();
  }
});

test("the publisher launcher rejects invalid verifier stdout with a fixed safe error", async () => {
  const fixture = await createLauncherFixture();
  const sensitive = "https://signed.invalid/asset?secret=invalid-json-token";
  try {
    const execution = await runProcess(process.execPath, [fixture.launcherPath], {
      cwd: fixture.root,
      env: controlledEnvironment({
        PATH: `${path.join(fixture.root, "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
        FAKE_GH_TOKEN: "ghp_invalid_stdout_token",
        FAKE_SENSITIVE: sensitive,
        FAKE_VERIFIER_MODE: "invalid",
      }),
    });
    assert.equal(execution.status, 2);
    assert.equal(execution.stdout.length, 0);
    assert.equal(
      execution.stderr.toString("utf8"),
      '{"schemaVersion":1,"launcher":"intranet-github-publication-launcher","ok":false,"code":"VERIFIER_STDOUT_REJECTED"}\n',
    );
    assert.equal(execution.stderr.includes(Buffer.from(sensitive, "utf8")), false);
  } finally {
    await fixture.close();
  }
});

test("the publisher launcher returns a multiline canonical FAIL report byte-for-byte and propagates exit 1", async () => {
  const fixture = await createLauncherFixture();
  const expectedStdoutPath = path.join(fixture.root, "expected-verifier-stdout.json");
  try {
    const execution = await runProcess(process.execPath, [fixture.launcherPath, "--fixture", "failure"], {
      cwd: fixture.root,
      env: controlledEnvironment({
        PATH: `${path.join(fixture.root, "bin")}${path.delimiter}${process.env.PATH ?? ""}`,
        FAKE_GH_TOKEN: "ghp_multiline_failure_token",
        FAKE_EXPECTED_STDOUT_PATH: expectedStdoutPath,
        FAKE_VERIFIER_MODE: "fail",
      }),
    });
    assert.equal(execution.error, undefined);
    assert.equal(execution.status, 1);
    assert.equal(execution.stderr.length, 0);
    assert.deepEqual(execution.stdout, await fs.readFile(expectedStdoutPath));
    const report = JSON.parse(execution.stdout.toString("utf8"));
    assert.equal(report.publicationVerdict, "FAIL");
    assert.equal(report.ok, false);
    assert.match(execution.stdout.toString("utf8"), /\n  "verifier":/u);
    assert.equal(execution.stdout.at(-1), 0x0a);
  } finally {
    await fixture.close();
  }
});
