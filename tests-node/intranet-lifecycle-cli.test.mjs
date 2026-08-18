import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  copyFile,
  cp,
  link,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm as removePath,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createServer as createNetServer } from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createOfflineLifecycleTransitionPlan } from "../scripts/lib/intranet-offline-lifecycle-transition-plan.mjs";
import { verifyIntranetReleasePurity } from "../scripts/intranet-release-purity.mjs";

const cliPath = fileURLToPath(
  new URL("../scripts/intranet-lifecycle-cli.mjs", import.meta.url),
);
const offlineTransitionCliPath = fileURLToPath(
  new URL("../scripts/intranet-offline-lifecycle-transition-cli.mjs", import.meta.url),
);
const dispatcherPath = fileURLToPath(
  new URL("../release/AIAutoTest.ps1", import.meta.url),
);
const purityVerifierPath = fileURLToPath(
  new URL("../scripts/intranet-release-purity.mjs", import.meta.url),
);
const vendorExceptionManifestPath = fileURLToPath(
  new URL("../release/vendor-exceptions.json", import.meta.url),
);
const generationOnboardingPath = fileURLToPath(
  new URL("../scripts/lib/intranet-generation-onboarding.mjs", import.meta.url),
);
const supportedCombinationsPath = fileURLToPath(
  new URL("../config/intranet-opencode-supported-combinations.json", import.meta.url),
);
const seedManifestPath = fileURLToPath(
  new URL("../config/intranet-opencode/seed/manifest.json", import.meta.url),
);
const seedSpecPath = fileURLToPath(
  new URL("../config/intranet-opencode/seed/tests/seed.spec.ts", import.meta.url),
);
const productRoot = fileURLToPath(new URL("../", import.meta.url));
const fixtureRuntimeEnvironment = Object.freeze({
  OPENCODE_CLI_PATH: "C:\\fixture-runtime\\opencode.exe",
  INTRANET_GENERATION_PROFILE_PATH: "C:\\fixture-runtime\\generation-profile.json",
  INTRANET_TARGET_BASE_URL: "https://fixture-target.invalid",
  INTRANET_BINDING_MAC_KEY: "fixture-binding-mac-key-with-at-least-32-bytes",
  INTRANET_PROVIDER_TOKEN: "fixture-provider-token",
  INTRANET_SECONDARY_TOKEN: "fixture-secondary-token",
  INTRANET_CA_FILE: "C:\\fixture-runtime\\enterprise-ca.pem",
  HTTPS_PROXY: "http://fixture-proxy.invalid:9443",
  NO_PROXY: "127.0.0.1,localhost",
});

async function rm(targetPath, options) {
  if (!options?.recursive) return removePath(targetPath, options);
  return removePath(targetPath, {
    ...options,
    maxRetries: options.maxRetries ?? 20,
    retryDelay: options.retryDelay ?? 50,
  });
}

function canonicalJson(value) {
  return JSON.stringify(sortValue(value));
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort((left, right) => left.localeCompare(right, "en"))
      .map((key) => [key, sortValue(value[key])]),
  );
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function runCli(args, cwd, options = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: "utf8",
    env: args[0] === "start" && !options.omitRuntimeEnvironmentDefaults
      ? { ...process.env, ...fixtureRuntimeEnvironment, ...(options.env || {}) }
      : (options.env || process.env),
    windowsHide: true,
  });
}

function runOfflineTransitionCli(args, cwd, options = {}) {
  return spawnSync(process.execPath, [offlineTransitionCliPath, ...args], {
    cwd,
    encoding: "utf8",
    env: options.env || process.env,
    windowsHide: true,
  });
}

function runDispatcher(scriptPath, args, cwd, options = {}) {
  return spawnSync("powershell.exe", [
    "-NoLogo",
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy", "Bypass",
    "-File", scriptPath,
    ...args,
  ], {
    cwd,
    encoding: "utf8",
    env: args[0] === "start" && !options.omitRuntimeEnvironmentDefaults
      ? { ...process.env, ...fixtureRuntimeEnvironment, ...(options.env || {}) }
      : (options.env || process.env),
    windowsHide: true,
  });
}

function outputValue(stdout, name) {
  const match = new RegExp(`^${name}=(.+)$`, "m").exec(stdout);
  assert.ok(match, `Missing ${name} in output:\n${stdout}`);
  return match[1];
}

async function createPayload(root, options = {}) {
  const payloadRoot = path.join(root, "payload");
  const files = [
    {
      path: "runtime/node/node.exe",
      bytes: Buffer.from("fixture bundled node\n", "utf8"),
      sourceId: "runtime-node",
    },
    {
      path: "scripts/intranet-control-center.mjs",
      bytes: Buffer.from("export const fixtureServer = true;\n", "utf8"),
      sourceId: "product-entry",
    },
    ...await createReleaseGovernanceFixtureFiles(),
  ];
  if (!options.omitLifecycleBootstrap) {
    files.push(
      {
        path: "scripts/intranet-lifecycle-cli.mjs",
        bytes: Buffer.from("export const fixtureLifecycle = true;\n", "utf8"),
        sourceId: "lifecycle-cli",
      },
      {
        path: "scripts/lib/intranet-generation-onboarding.mjs",
        bytes: Buffer.from("export const fixtureGenerationOnboarding = true;\n", "utf8"),
        sourceId: "module-generation-onboarding",
        role: "product-module",
      },
      {
        path: "release/AIAutoTest.ps1",
        bytes: Buffer.from("exit 0\n", "utf8"),
        sourceId: "lifecycle-powershell",
      },
    );
  }
  if (Array.isArray(options.additionalFiles)) {
    files.push(...options.additionalFiles);
  }
  for (const file of files) {
    const absolutePath = path.join(payloadRoot, ...file.path.split("/"));
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, file.bytes);
  }
  return writePayloadManifest(payloadRoot, files, options);
}

async function createPlatformPayload(root, options = {}) {
  const marker = Buffer.from("fixture platform runtime\n", "utf8");
  return createPayload(root, {
    ...options,
    additionalFiles: [
      {
        path: "node_modules/@playwright/test/cli.js",
        bytes: Buffer.from("export const fixturePlaywrightCli = true;\n", "utf8"),
        sourceId: "runtime-playwright-test:cli.js",
      },
      ...[
        "chromium_headless_shell-1228",
        "ffmpeg-1011",
        "winldd-1007",
      ].map((browserRoot) => ({
        path: `runtime/playwright-browsers/${browserRoot}/INSTALLATION_COMPLETE`,
        bytes: marker,
        sourceId: fixtureBrowserSourceId(browserRoot),
    })),
    ],
  });
}

function createLifecycleControlCenterBytes() {
  return Buffer.from(`
import { createServer } from "node:http";

const host = process.env.INTRANET_CONTROL_HOST;
const port = Number(process.env.INTRANET_CONTROL_PORT);
const releaseId = process.env.INTRANET_RELEASE_ID;
const releaseDigest = process.env.INTRANET_RELEASE_DIGEST;
const instanceId = process.env.INTRANET_INSTANCE_ID;
let stopping = false;
const server = createServer((request, response) => {
  if (request.method === "GET" && request.url === "/api/server/health") {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({
      schemaVersion: "intranet-server-health.v1",
      ok: true,
      releaseId,
      releaseDigest,
      instanceId,
      pid: process.pid,
      stopping,
    }));
    return;
  }
  if (request.method === "POST" && request.url === "/api/server/stop") {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        body = null;
      }
      const matches = body
        && body.schemaVersion === "intranet-server-stop.v1"
        && body.releaseId === releaseId
        && body.releaseDigest === releaseDigest
        && body.instanceId === instanceId
        && body.pid === process.pid;
      if (!matches) {
        response.writeHead(409, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ ok: false }));
        return;
      }
      stopping = true;
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ ok: true }));
      response.once("finish", () => server.close(() => process.exit(0)));
    });
    return;
  }
  response.writeHead(404).end();
});
server.listen(port, host);
`, "utf8");
}

function createStartResultConsumerFaultCliBytes(pidMarkerPath, {
  recoveryMode = "delegate",
  resultMode = "invalid-utf8",
} = {}) {
  return Buffer.from(`
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const command = process.argv[2] || "unknown";
const resultMode = ${JSON.stringify(resultMode)} === "environment"
  ? process.env.AIAUTOTEST_START_RESULT_FIXTURE_MODE
  : ${JSON.stringify(resultMode)};
if (command === "stop" && ${JSON.stringify(recoveryMode)} === "false-success") {
  process.stdout.write("INTRANET_LIFECYCLE=PASS\\nCOMMAND=stop\\nRECOVERY_FIXTURE_OUTPUT=must-not-leak\\n");
  process.exit(0);
}
const delegated = spawnSync(process.execPath, [
  ${JSON.stringify(cliPath)},
  ...process.argv.slice(2),
], {
  env: process.env,
  stdio: "inherit",
  windowsHide: true,
});
let delegatedExitCode = Number.isInteger(delegated.status) ? delegated.status : 15;
if (command === "start" && delegated.status === 0) {
  const resultPath = process.env.INTRANET_LIFECYCLE_START_RESULT_PATH;
  const published = readFileSync(resultPath, "utf8");
  const pid = /^PID=(\\d+)$/mu.exec(published)?.[1];
  if (!pid) throw new Error("The delegated start did not publish a PID.");
  writeFileSync(${JSON.stringify(pidMarkerPath)}, pid, "utf8");
  if (resultMode === "invalid-utf8") {
    writeFileSync(resultPath, Buffer.from([0xc3, 0x28]));
  } else if (resultMode === "truncated-pass") {
    writeFileSync(resultPath, "INTRANET_LIFECYCLE=PASS\\nCOMMAND=start\\n", "utf8");
  } else if (resultMode === "fail-exit-zero") {
    writeFileSync(
      resultPath,
      "INTRANET_LIFECYCLE=FAIL\\nCOMMAND=start\\nCODE=LIFECYCLE_START_NOT_READY\\n",
      "utf8",
    );
  } else if (resultMode === "duplicate-key") {
    writeFileSync(resultPath, published.replace("COMMAND=start\\n", "COMMAND=start\\nCOMMAND=start\\n"), "utf8");
  } else if (resultMode === "unknown-key") {
    writeFileSync(resultPath, published.replace("COMMAND=start\\n", "COMMAND=start\\nUNKNOWN_KEY=value\\n"), "utf8");
  } else if (resultMode === "wrong-order") {
    writeFileSync(resultPath, published.replace(/PID=(\\d+)\\nPORT=(\\d+)\\n/u, "PORT=$2\\nPID=$1\\n"), "utf8");
  } else if (resultMode === "invalid-model-status") {
    writeFileSync(
      resultPath,
      published.replace(/OPENCODE_MODEL_CONFIGURED=(?:true|false|unknown)\\n/u, "OPENCODE_MODEL_CONFIGURED=TRUE\\n"),
      "utf8",
    );
  } else if (resultMode === "extra-blank") {
    writeFileSync(resultPath, published.replace("COMMAND=start\\n", "COMMAND=start\\n\\n"), "utf8");
  } else if (resultMode === "pass-with-code") {
    writeFileSync(
      resultPath,
      published.replace("COMMAND=start\\n", "COMMAND=start\\nCODE=LIFECYCLE_START_NOT_READY\\n"),
      "utf8",
    );
  } else if (resultMode === "no-final-newline") {
    writeFileSync(resultPath, published.slice(0, -1), "utf8");
  } else if (resultMode === "environment-secret-value") {
    writeFileSync(
      resultPath,
      "INTRANET_LIFECYCLE=FAIL\\nCOMMAND=start\\n"
        + "CODE=LIFECYCLE_RUNTIME_ENVIRONMENT_NOT_READY\\n"
        + "MISSING_ENVIRONMENT_REFERENCES=synthetic-auth-secret\\n"
        + "RECOVERY_ACTION=Set each listed environment variable in this PowerShell process, then rerun the same start command.\\n",
      "utf8",
    );
    delegatedExitCode = 10;
  } else if (resultMode === "environment-omitted-details") {
    writeFileSync(
      resultPath,
      "INTRANET_LIFECYCLE=FAIL\\nCOMMAND=start\\n"
        + "CODE=LIFECYCLE_RUNTIME_ENVIRONMENT_NOT_READY\\n",
      "utf8",
    );
    delegatedExitCode = 10;
  } else if (resultMode === "environment-path-value") {
    writeFileSync(
      resultPath,
      "INTRANET_LIFECYCLE=FAIL\\nCOMMAND=start\\n"
        + "CODE=LIFECYCLE_RUNTIME_ENVIRONMENT_NOT_READY\\n"
        + "MISSING_ENVIRONMENT_REFERENCES=C:\\\\fixture-runtime\\\\profile.json\\n"
        + "RECOVERY_ACTION=Set each listed environment variable in this PowerShell process, then rerun the same start command.\\n",
      "utf8",
    );
    delegatedExitCode = 10;
  } else if (resultMode === "environment-unsorted") {
    writeFileSync(
      resultPath,
      "INTRANET_LIFECYCLE=FAIL\\nCOMMAND=start\\n"
        + "CODE=LIFECYCLE_RUNTIME_ENVIRONMENT_NOT_READY\\n"
        + "MISSING_ENVIRONMENT_REFERENCES=INTRANET_PROVIDER_TOKEN,INTRANET_GENERATION_PROFILE_PATH\\n"
        + "RECOVERY_ACTION=Set each listed environment variable in this PowerShell process, then rerun the same start command.\\n",
      "utf8",
    );
    delegatedExitCode = 10;
  } else if (resultMode === "environment-duplicate") {
    writeFileSync(
      resultPath,
      "INTRANET_LIFECYCLE=FAIL\\nCOMMAND=start\\n"
        + "CODE=LIFECYCLE_RUNTIME_ENVIRONMENT_NOT_READY\\n"
        + "MISSING_ENVIRONMENT_REFERENCES=INTRANET_PROVIDER_TOKEN,INTRANET_PROVIDER_TOKEN\\n"
        + "RECOVERY_ACTION=Set each listed environment variable in this PowerShell process, then rerun the same start command.\\n",
      "utf8",
    );
    delegatedExitCode = 10;
  } else if (resultMode === "environment-extra-field") {
    writeFileSync(
      resultPath,
      "INTRANET_LIFECYCLE=FAIL\\nCOMMAND=start\\n"
        + "CODE=LIFECYCLE_RUNTIME_ENVIRONMENT_NOT_READY\\n"
        + "MISSING_ENVIRONMENT_REFERENCES=INTRANET_GENERATION_PROFILE_PATH\\n"
        + "RECOVERY_ACTION=Set each listed environment variable in this PowerShell process, then rerun the same start command.\\n"
        + "PROFILE_PATH=C:\\\\fixture-runtime\\\\profile.json\\n",
      "utf8",
    );
    delegatedExitCode = 10;
  } else if (resultMode === "environment-recovery-injection") {
    writeFileSync(
      resultPath,
      "INTRANET_LIFECYCLE=FAIL\\nCOMMAND=start\\n"
        + "CODE=LIFECYCLE_RUNTIME_ENVIRONMENT_NOT_READY\\n"
        + "MISSING_ENVIRONMENT_REFERENCES=INTRANET_GENERATION_PROFILE_PATH\\n"
        + "RECOVERY_ACTION=Set secret-value then rerun C:\\\\fixture-runtime\\\\AIAutoTest.ps1 start.\\n",
      "utf8",
    );
    delegatedExitCode = 10;
  }
}
process.exit(delegatedExitCode);
`, "utf8");
}

async function createRunnablePayload(root, options = {}) {
  const payloadRoot = path.join(root, "payload");
  const runtimeNodePath = path.join(payloadRoot, "runtime", "node", "node.exe");
  await mkdir(path.dirname(runtimeNodePath), { recursive: true });
  await copyFile(process.execPath, runtimeNodePath);
  const environmentProbeKeys = Array.isArray(options.environmentProbeKeys)
    ? options.environmentProbeKeys
    : [];
  const serverBytes = Buffer.from(`
import { createServer } from "node:http";
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const host = process.env.INTRANET_CONTROL_HOST;
const port = Number(process.env.INTRANET_CONTROL_PORT);
const releaseId = process.env.INTRANET_RELEASE_ID;
const releaseDigest = process.env.INTRANET_RELEASE_DIGEST;
const instanceId = process.env.INTRANET_INSTANCE_ID;
const environmentProbeKeys = ${JSON.stringify(environmentProbeKeys)};
const managedPidPath = ${JSON.stringify(options.managedPidFile === true)}
  ? path.join(process.env.INTRANET_INSTANCE_ROOT, ".intranet-control-center.pid")
  : null;
const forbiddenEnvironment = Object.keys(process.env)
  .filter((key) => /(?:OPENCODE|OPENAI|MODEL|HTTP_PROXY|HTTPS_PROXY|ALL_PROXY)/iu.test(key))
  .sort();
let stopping = false;
if (managedPidPath) {
  writeFileSync(managedPidPath, String(process.pid), { encoding: "utf8", flag: "wx" });
  process.on("exit", () => rmSync(managedPidPath, { force: true }));
}
const server = createServer((request, response) => {
  if (request.method === "GET" && request.url === "/api/server/health") {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({
      schemaVersion: "intranet-server-health.v1",
      ok: true,
      releaseId,
      releaseDigest,
      instanceId,
      pid: process.pid,
      stopping,
    }));
    return;
  }
  if (request.method === "GET" && request.url === "/__fixture/runtime") {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({
       runtimeNodePath: process.execPath,
       forbiddenEnvironment,
       environmentKeys: Object.keys(process.env).sort(),
       probedEnvironment: Object.fromEntries(
         environmentProbeKeys.map((key) => [key, process.env[key] ?? null]),
       ),
       playwrightBrowsersPath: process.env.PLAYWRIGHT_BROWSERS_PATH,
      configuredNodePath: process.env.AIAUTOTEST_NODE_PATH,
      configuredPlaywrightCliPath: process.env.AIAUTOTEST_PLAYWRIGHT_CLI_PATH,
    }));
    return;
  }
  if (request.method === "POST" && request.url === "/api/server/stop") {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        body = null;
      }
      const matches = body
        && body.schemaVersion === "intranet-server-stop.v1"
        && body.releaseId === releaseId
        && body.releaseDigest === releaseDigest
        && body.instanceId === instanceId
        && body.pid === process.pid;
      if (!matches) {
        response.writeHead(409, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ ok: false }));
        return;
      }
      stopping = true;
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ ok: true }));
      response.once("finish", () => server.close(() => process.exit(0)));
    });
    return;
  }
  response.writeHead(404).end();
});
server.listen(port, host);
`, "utf8");
  const serverPath = path.join(payloadRoot, "scripts", "intranet-control-center.mjs");
  await mkdir(path.dirname(serverPath), { recursive: true });
  await writeFile(serverPath, serverBytes);
  const lifecycleBytes = Buffer.from("export const fixtureLifecycle = true;\n", "utf8");
  const generationOnboardingBytes = Buffer.from("export const fixtureGenerationOnboarding = true;\n", "utf8");
  const dispatcherBytes = Buffer.from("exit 0\n", "utf8");
  await writeFile(path.join(payloadRoot, "scripts", "intranet-lifecycle-cli.mjs"), lifecycleBytes);
  await mkdir(path.join(payloadRoot, "scripts", "lib"), { recursive: true });
  await writeFile(
    path.join(payloadRoot, "scripts", "lib", "intranet-generation-onboarding.mjs"),
    generationOnboardingBytes,
  );
  await mkdir(path.join(payloadRoot, "release"), { recursive: true });
  await writeFile(path.join(payloadRoot, "release", "AIAutoTest.ps1"), dispatcherBytes);
  const platformFiles = [
    ...await createReleaseGovernanceFixtureFiles(),
    {
      path: "node_modules/@playwright/test/cli.js",
      bytes: Buffer.from("export const fixturePlaywrightCli = true;\n", "utf8"),
      sourceId: "runtime-playwright-test:cli.js",
    },
    ...[
      "chromium_headless_shell-1228",
      "ffmpeg-1011",
      "winldd-1007",
    ].map((browserRoot) => ({
      path: `runtime/playwright-browsers/${browserRoot}/INSTALLATION_COMPLETE`,
      bytes: Buffer.from("fixture platform runtime\n", "utf8"),
      sourceId: fixtureBrowserSourceId(browserRoot),
    })),
  ];
  for (const file of platformFiles) {
    const absolutePath = path.join(payloadRoot, ...file.path.split("/"));
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, file.bytes);
  }
  return writePayloadManifest(payloadRoot, [
    {
      path: "runtime/node/node.exe",
      bytes: await readFile(runtimeNodePath),
      sourceId: "runtime-node",
    },
    {
      path: "scripts/intranet-control-center.mjs",
      bytes: serverBytes,
      sourceId: "product-entry",
    },
    {
      path: "scripts/intranet-lifecycle-cli.mjs",
      bytes: lifecycleBytes,
      sourceId: "lifecycle-cli",
    },
    {
      path: "scripts/lib/intranet-generation-onboarding.mjs",
      bytes: generationOnboardingBytes,
      sourceId: "module-generation-onboarding",
      role: "product-module",
    },
    {
      path: "release/AIAutoTest.ps1",
      bytes: dispatcherBytes,
      sourceId: "lifecycle-powershell",
    },
    ...platformFiles,
  ], options);
}

async function createDispatcherPayload(root, options = {}) {
  const payloadRoot = path.join(root, "payload");
  const controlCenterBytes = options.controlCenterBytes
    || Buffer.from("export const fixtureServer = true;\n", "utf8");
  const lifecycleCliBytes = options.lifecycleCliBytes || await readFile(cliPath);
  const files = [
    {
      path: "runtime/node/node.exe",
      bytes: await readFile(process.execPath),
      sourceId: "runtime-node",
    },
    {
      path: "scripts/intranet-control-center.mjs",
      bytes: controlCenterBytes,
      sourceId: "product-entry",
    },
    {
      path: "scripts/intranet-lifecycle-cli.mjs",
      bytes: lifecycleCliBytes,
      sourceId: "lifecycle-cli",
    },
    {
      path: "scripts/lib/intranet-generation-onboarding.mjs",
      bytes: await readFile(generationOnboardingPath),
      sourceId: "module-generation-onboarding",
      role: "product-module",
    },
    {
      path: "release/AIAutoTest.ps1",
      bytes: options.dispatcherBytes || await readFile(dispatcherPath),
      sourceId: "lifecycle-powershell",
    },
    ...await createReleaseGovernanceFixtureFiles(),
    {
      path: "config/intranet-opencode-supported-combinations.json",
      bytes: await readFile(supportedCombinationsPath),
      sourceId: "asset-supported-combinations",
      role: "configuration-template",
    },
    {
      path: "config/intranet-opencode/seed/manifest.json",
      bytes: await readFile(seedManifestPath),
      sourceId: "asset-seed-manifest",
      role: "configuration-template",
    },
    {
      path: "config/intranet-opencode/seed/tests/seed.spec.ts",
      bytes: await readFile(seedSpecPath),
      sourceId: "asset-seed-spec",
      role: "product-asset",
    },
    {
      path: "node_modules/@playwright/test/cli.js",
      bytes: Buffer.from("export const fixturePlaywrightCli = true;\n", "utf8"),
      sourceId: "runtime-playwright-test:cli.js",
    },
    ...[
      "chromium_headless_shell-1228",
      "ffmpeg-1011",
      "winldd-1007",
    ].map((browserRoot) => ({
      path: `runtime/playwright-browsers/${browserRoot}/INSTALLATION_COMPLETE`,
      bytes: Buffer.from("fixture platform runtime\n", "utf8"),
      sourceId: fixtureBrowserSourceId(browserRoot),
      })),
    ...(Array.isArray(options.additionalFiles) ? options.additionalFiles : []),
  ];
  for (const file of files) {
    const absolutePath = path.join(payloadRoot, ...file.path.split("/"));
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, file.bytes);
  }
  return writePayloadManifest(payloadRoot, files, options);
}

async function createDispatcherIdentityBytes(identity, beforeExitScript = "") {
  const source = await readFile(dispatcherPath, "utf8");
  const exitStatement = "exit ([int]$childExitCode)";
  assert.equal(source.endsWith(`${exitStatement}\r\n`) || source.endsWith(`${exitStatement}\n`), true);
  return Buffer.from(source.replace(
    exitStatement,
    `${beforeExitScript}\r\n[System.IO.File]::AppendAllText(`
      + `[string]$env:INTRANET_TRANSITION_DISPATCHER_TRACE, `
      + `"${identity}|" + [string]$selectedCommand + [Environment]::NewLine, `
      + `(New-Object Text.UTF8Encoding($false)))\r\n${exitStatement}`,
  ), "utf8");
}

async function createProductionControlCenterFixtureFiles() {
  const sourceFiles = [
    ["scripts/lib/intranet-managed-process.mjs", "module-managed-process", "product-module"],
    ["scripts/lib/intranet-opencode-generation.mjs", "module-opencode-generation", "product-module"],
    ["scripts/lib/intranet-opencode-runtime.mjs", "module-opencode-runtime", "product-module"],
    ["scripts/lib/intranet-playwright-runner.mjs", "module-playwright-runner", "product-module"],
    ["scripts/lib/intranet-production-workbench.mjs", "module-production-workbench", "product-module"],
    ["scripts/lib/intranet-workbench-http.mjs", "module-workbench-http", "product-module"],
    ["scripts/lib/intranet-workbench.mjs", "module-workbench", "product-module"],
    ["config/intranet-generation-profile.example.json", "asset-generation-profile-template", "configuration-template"],
    ["config/intranet-generation-onboarding.example.json", "asset-generation-onboarding-template", "configuration-template"],
    ["config/intranet-opencode/bin/intranet-windows-job-runner.cs", "asset-windows-job-runner-source", "product-asset"],
    ["config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex", "asset-windows-job-runner-carrier", "product-asset"],
    ["config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json", "asset-windows-job-runner-manifest", "product-asset"],
    ["config/intranet-opencode/bin/playwright-mcp-launcher.mjs", "asset-playwright-mcp-launcher", "product-asset"],
    ["config/intranet-opencode/opencode.json.template", "asset-opencode-template", "configuration-template"],
    ["config/intranet-opencode/prompts/playwright-test-generator.md", "asset-generator-prompt", "product-asset"],
    ["config/intranet-opencode/prompts/playwright-test-healer.md", "asset-healer-prompt", "product-asset"],
    ["config/intranet-opencode/prompts/playwright-test-planner.md", "asset-planner-prompt", "product-asset"],
    ["src/data/testData.ts", "asset-test-data-loader", "product-asset"],
    ["web/assets/intranet-workbench.css", "asset-workbench-css", "product-asset"],
    ["web/assets/intranet-workbench.js", "asset-workbench-js", "product-asset"],
    ["web/intranet-workbench.html", "asset-workbench-html", "product-asset"],
  ];
  const files = await Promise.all(sourceFiles.map(async ([relativePath, sourceId, role]) => ({
    path: relativePath,
    bytes: await readFile(path.join(productRoot, ...relativePath.split("/"))),
    sourceId,
    role,
  })));
  for (const [relativeRoot, sourceId] of [
    ["node_modules/@playwright/test", "runtime-playwright-test"],
    ["node_modules/playwright", "runtime-playwright"],
    ["node_modules/playwright-core", "runtime-playwright-core"],
  ]) {
    files.push(...await collectProductionTree(relativeRoot, sourceId, {
      exclude: new Set(["node_modules/@playwright/test/cli.js"]),
    }));
  }
  return files;
}

async function collectProductionTree(relativeRoot, sourceId, { exclude = new Set() } = {}) {
  const files = [];
  const visit = async (relativeDirectory) => {
    const directory = path.join(productRoot, ...relativeDirectory.split("/"));
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name, "en"));
    for (const entry of entries) {
      const relativePath = `${relativeDirectory}/${entry.name}`;
      if (entry.isDirectory()) {
        await visit(relativePath);
      } else if (entry.isFile() && !exclude.has(relativePath)) {
        files.push({
          path: relativePath,
          bytes: await readFile(path.join(productRoot, ...relativePath.split("/"))),
          sourceId: `${sourceId}:${relativePath.slice(relativeRoot.length + 1)}`,
          role: "runtime-npm-package",
        });
      }
    }
  };
  await visit(relativeRoot);
  return files;
}

async function createReleaseGovernanceFixtureFiles() {
  return [
    {
      path: "scripts/intranet-release-purity.mjs",
      bytes: await readFile(purityVerifierPath),
      sourceId: "release-purity-verifier",
      role: "lifecycle-bootstrap",
    },
    {
      path: "release/vendor-exceptions.json",
      bytes: await readFile(vendorExceptionManifestPath),
      sourceId: "release-vendor-exceptions",
      role: "dependency-manifest",
    },
    {
      path: "release/dependency-manifest.json",
      bytes: Buffer.from("{\"schemaVersion\":\"fixture-dependency-manifest.v1\"}\n", "utf8"),
      sourceId: "dependency-manifest",
      role: "dependency-manifest",
    },
    {
      path: "release/sbom.spdx.json",
      bytes: Buffer.from("{\"spdxVersion\":\"SPDX-2.3\"}\n", "utf8"),
      sourceId: "sbom",
      role: "sbom",
    },
    {
      path: "LICENSE",
      bytes: Buffer.from("fixture product license\n", "utf8"),
      sourceId: "product-license",
      role: "product-license",
    },
    {
      path: "NOTICE",
      bytes: Buffer.from("fixture aggregate notice\n", "utf8"),
      sourceId: "aggregate-notice",
      role: "aggregate-notice",
    },
    {
      path: "LICENSES/nodejs-24.14.1/LICENSE",
      bytes: Buffer.from("fixture node license\n", "utf8"),
      sourceId: "node-license",
      role: "third-party-license-supplement",
    },
    {
      path: "LICENSES/winldd-1007/LICENSE",
      bytes: Buffer.from("fixture winldd license\n", "utf8"),
      sourceId: "winldd-license",
      role: "third-party-license-supplement",
    },
    {
      path: "LICENSES/winldd-1007/NOTICE",
      bytes: Buffer.from("fixture winldd notice\n", "utf8"),
      sourceId: "winldd-notice",
      role: "third-party-license-supplement",
    },
  ];
}

async function writePayloadManifest(payloadRoot, files, options = {}) {
  const purityEntries = files.map((file) => ({
    path: file.path,
    bytes: file.bytes,
    sourceId: file.sourceId,
    role: file.role || fixturePayloadRole(file.path, file.sourceId),
  }));
  const manifestFiles = purityEntries.map((file) => ({
    path: file.path,
    sha256: sha256(file.bytes),
    size: file.bytes.length,
    sourceId: file.sourceId,
    role: file.role,
  })).sort((left, right) => Buffer.compare(Buffer.from(left.path, "utf8"), Buffer.from(right.path, "utf8")));
  const purityReceipt = verifyIntranetReleasePurity(purityEntries);
  const productVersion = options.version || "0.1.0-fixture.2";
  const sourceCommit = "a".repeat(40);
  const payloadManifest = {
    schemaVersion: "intranet-release-payload-manifest.v1",
    product: {
      id: "intranet-script-core",
      version: productVersion,
    },
    sourceIdentity: {
      commit: sourceCommit,
      closureDigest: "1478ae423febc1a4d9153ef7dbeb0ee99888c4a055acb8f038160bb07f6e0794",
      closureAllowlistPath: "release/source-allowlist.json",
      closureAllowlistSha256: "1".repeat(64),
      releasePolicySha256: "2".repeat(64),
      tag: {
        name: `intranet-script-core-${productVersion}`,
        objectId: "4".repeat(40),
        targetCommit: sourceCommit,
      },
    },
    manifestSha256: "3".repeat(64),
    inputDigest: sha256(canonicalJson(manifestFiles)),
    purityDigest: options.purityDigest || sha256(canonicalJson(purityReceipt)),
    files: manifestFiles,
  };
  const manifestBytes = Buffer.from(`${canonicalJson(payloadManifest)}\n`, "utf8");
  const manifestPath = path.join(payloadRoot, "release", "payload-manifest.json");
  await mkdir(path.dirname(manifestPath), { recursive: true });
  await writeFile(manifestPath, manifestBytes);
  const releaseEntries = [
    ...manifestFiles.map(({ path: filePath, sha256: digest, size }) => ({
      path: filePath,
      sha256: digest,
      size,
    })),
    {
      path: "release/payload-manifest.json",
      sha256: sha256(manifestBytes),
      size: manifestBytes.length,
    },
  ].sort((left, right) => Buffer.compare(Buffer.from(left.path, "utf8"), Buffer.from(right.path, "utf8")));
  return {
    payloadRoot,
    payloadManifest,
    releaseDigest: sha256(canonicalJson(releaseEntries)),
  };
}

function fixturePayloadRole(filePath, sourceId) {
  if (filePath === "runtime/node/node.exe") return "runtime-node";
  if (filePath === "release/AIAutoTest.ps1"
    || filePath === "scripts/intranet-lifecycle-cli.mjs") return "lifecycle-bootstrap";
  if (filePath === "scripts/lib/intranet-generation-onboarding.mjs") return "product-module";
  if (filePath === "scripts/intranet-control-center.mjs") return "product-entry";
  if (filePath.startsWith("node_modules/")) return "runtime-npm-package";
  if (filePath.startsWith("runtime/playwright-browsers/")) return "runtime-browser";
  return sourceId;
}

function fixtureBrowserSourceId(browserRoot) {
  const inputId = {
    "chromium_headless_shell-1228": "runtime-browser-chromium",
    "ffmpeg-1011": "runtime-browser-ffmpeg",
    "winldd-1007": "runtime-browser-winldd",
  }[browserRoot];
  assert.ok(inputId, `Unknown fixture browser root: ${browserRoot}`);
  return `${inputId}:INSTALLATION_COMPLETE`;
}

async function rewritePayloadManifest(payloadRoot, transform) {
  const manifestPath = path.join(payloadRoot, "release", "payload-manifest.json");
  const manifest = await readJson(manifestPath);
  const transformed = transform(structuredClone(manifest));
  transformed.inputDigest = sha256(canonicalJson(transformed.files));
  await writeFile(manifestPath, `${canonicalJson(transformed)}\n`, "utf8");
}

async function getFreeLoopbackPort() {
  const server = createNetServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  return port;
}

async function readJson(filename) {
  return JSON.parse(await readFile(filename, "utf8"));
}

async function terminateFixtureProcess(pid) {
  if (!Number.isInteger(pid) || pid < 1) return;
  try {
    process.kill(pid);
  } catch (error) {
    if (error?.code === "ESRCH") return;
    throw error;
  }
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    try {
      process.kill(pid, 0);
    } catch (error) {
      if (error?.code === "ESRCH") return;
      throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Fixture process ${pid} did not exit within the cleanup budget.`);
}

function createRuntimeConfiguration(overrides = {}) {
  return {
    schemaVersion: "intranet-runtime-config.v1",
    control: {
      port: 4318,
    },
    environmentReferences: {
      openCodeCliPath: "OPENCODE_CLI_PATH",
      generationProfilePath: "INTRANET_GENERATION_PROFILE_PATH",
      targetBaseUrl: "INTRANET_TARGET_BASE_URL",
      credentialRefs: ["INTRANET_BINDING_MAC_KEY", "INTRANET_PROVIDER_TOKEN", "INTRANET_SECONDARY_TOKEN"],
      caFileRef: "INTRANET_CA_FILE",
      httpsProxyRef: "HTTPS_PROXY",
      noProxyRef: "NO_PROXY",
    },
    ...overrides,
  };
}

function runtimeConfigurationReceiptIdentity(configuration, releaseDigest) {
  const configDigest = sha256(canonicalJson(configuration));
  const receipt = {
    schemaVersion: "intranet-runtime-config-receipt.v1",
    configSchemaVersion: configuration.schemaVersion,
    configDigest,
    releaseDigest,
  };
  return {
    configDigest,
    receipt,
    receiptDigest: sha256(canonicalJson(receipt)),
  };
}

async function writeRuntimeConfigurationInput(root, configuration = createRuntimeConfiguration()) {
  const filename = path.join(root, "runtime-config-input.json");
  await writeFile(filename, `${canonicalJson(configuration)}\n`, "utf8");
  return filename;
}

test("fresh-root install accepts a release-CLI-shaped manifest and binds its purity digest", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-install-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");

  const result = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);

  assert.equal(result.status, 0, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(result.stdout, /^COMMAND=install$/m);
  const pointer = JSON.parse(await readFile(
    path.join(installRoot, "current-release.json"),
    "utf8",
  ));
  assert.deepEqual(pointer, {
    schemaVersion: "intranet-current-release.v1",
    product: fixture.payloadManifest.product,
    releaseDigest: fixture.releaseDigest,
    releasePath: `releases/${fixture.releaseDigest}`,
    payloadManifestSha256: sha256(await readFile(
      path.join(fixture.payloadRoot, "release", "payload-manifest.json"),
    )),
    purityDigest: fixture.payloadManifest.purityDigest,
  });
  assert.equal(
    await readFile(
      path.join(
        installRoot,
        "releases",
        fixture.releaseDigest,
        "scripts",
        "intranet-control-center.mjs",
      ),
      "utf8",
    ),
    "export const fixtureServer = true;\n",
  );
});

test("install preserves a rebound staging directory and requires recovery instead of deleting it", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-install-rebind-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");

  const result = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot, {
    env: {
      ...process.env,
      INTRANET_LIFECYCLE_FAULT_POINT: "install-stage-rebind-before-cleanup",
    },
  });

  assert.equal(result.status, 14, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_DIRECTORY_RECOVERY_REQUIRED$/m);
  const stageNames = (await readdir(installRoot))
    .filter((entry) => entry.startsWith(".install-"));
  const replacementName = stageNames.find((entry) => !entry.endsWith(".fault-original"));
  const originalName = stageNames.find((entry) => entry.endsWith(".fault-original"));
  assert.ok(replacementName, "the rebound directory must be preserved at the original path");
  assert.ok(originalName, "the originally bound directory must be preserved for recovery");
  assert.equal(
    await readFile(path.join(installRoot, replacementName, "replacement-sentinel.txt"), "utf8"),
    "preserve replacement\n",
  );
  assert.ok((await readdir(path.join(installRoot, originalName))).length > 0);
});

test("install never recursively deletes an unbound staging directory", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-install-unbound-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");

  const result = runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot, {
    env: {
      ...process.env,
      INTRANET_LIFECYCLE_FAULT_POINT: "install-stage-unbound-before-cleanup",
    },
  });

  assert.equal(result.status, 14, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_DIRECTORY_RECOVERY_REQUIRED$/m);
  const stageNames = (await readdir(installRoot))
    .filter((entry) => entry.startsWith(".install-"));
  assert.equal(stageNames.length, 1);
  assert.equal(
    await readFile(path.join(installRoot, stageNames[0], "unbound-sentinel.txt"), "utf8"),
    "preserve unbound\n",
  );
});

test("backup preserves a rebound staging directory and requires recovery instead of deleting it", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-backup-rebind-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const backupRoot = path.join(fixtureRoot, "backups");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  assert.equal(runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot).status, 0);

  const result = runCli([
    "backup", "--install-root", installRoot, "--backup-root", backupRoot,
  ], fixtureRoot, {
    env: {
      ...process.env,
      INTRANET_LIFECYCLE_FAULT_POINT: "backup-stage-rebind-before-cleanup",
    },
  });

  assert.equal(result.status, 14, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_DIRECTORY_RECOVERY_REQUIRED$/m);
  const stageNames = (await readdir(backupRoot))
    .filter((entry) => entry.startsWith(".intranet-backup-stage-"));
  const replacementName = stageNames.find((entry) => !entry.endsWith(".fault-original"));
  const originalName = stageNames.find((entry) => entry.endsWith(".fault-original"));
  assert.ok(replacementName);
  assert.ok(originalName);
  assert.equal(
    await readFile(path.join(backupRoot, replacementName, "replacement-sentinel.txt"), "utf8"),
    "preserve replacement\n",
  );
  assert.ok((await readdir(path.join(backupRoot, originalName))).includes("backup.json"));
});

test("restore preserves a rebound staging directory and requires recovery instead of deleting it", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-restore-rebind-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const backupRoot = path.join(fixtureRoot, "backups");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  assert.equal(runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot).status, 0);
  const backup = runCli([
    "backup", "--install-root", installRoot, "--backup-root", backupRoot,
  ], fixtureRoot);
  assert.equal(backup.status, 0, backup.stdout || backup.stderr);

  const result = runCli([
    "restore",
    "--install-root", installRoot,
    "--backup-path", outputValue(backup.stdout, "BACKUP_PATH"),
  ], fixtureRoot, {
    env: {
      ...process.env,
      INTRANET_LIFECYCLE_FAULT_POINT: "restore-stage-rebind-before-cleanup",
    },
  });

  assert.equal(result.status, 14, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_DIRECTORY_RECOVERY_REQUIRED$/m);
  const stageNames = (await readdir(installRoot))
    .filter((entry) => entry.startsWith(".intranet-restore-stage-"));
  const replacementName = stageNames.find((entry) => !entry.endsWith(".fault-original"));
  const originalName = stageNames.find((entry) => entry.endsWith(".fault-original"));
  assert.ok(replacementName);
  assert.ok(originalName);
  assert.equal(
    await readFile(path.join(installRoot, replacementName, "replacement-sentinel.txt"), "utf8"),
    "preserve replacement\n",
  );
  assert.ok((await readdir(path.join(installRoot, originalName))).includes("current-release.json"));
});

test("state comparison preserves a rebound scratch directory and requires recovery", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-comparison-rebind-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const backupRoot = path.join(fixtureRoot, "backups");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  assert.equal(runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot).status, 0);

  const result = runCli([
    "backup", "--install-root", installRoot, "--backup-root", backupRoot,
  ], fixtureRoot, {
    env: {
      ...process.env,
      INTRANET_LIFECYCLE_FAULT_POINT: "comparison-rebind-before-cleanup",
    },
  });

  assert.equal(result.status, 14, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_DIRECTORY_RECOVERY_REQUIRED$/m);
  const scratchNames = (await readdir(installRoot))
    .filter((entry) => entry.startsWith(".intranet-state-check-"));
  const replacementName = scratchNames.find((entry) => !entry.endsWith(".fault-original"));
  const originalName = scratchNames.find((entry) => entry.endsWith(".fault-original"));
  assert.ok(replacementName);
  assert.ok(originalName);
  assert.equal(
    await readFile(path.join(installRoot, replacementName, "replacement-sentinel.txt"), "utf8"),
    "preserve replacement\n",
  );
  assert.ok((await readdir(path.join(installRoot, originalName))).includes("state"));
});

test("recursive cleanup revalidates directory identity after same-parent quarantine", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-quarantine-rebind-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  assert.equal(runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot).status, 0);

  const result = runCli([
    "backup",
    "--install-root", installRoot,
    "--backup-root", path.join(fixtureRoot, "backups"),
  ], fixtureRoot, {
    env: {
      ...process.env,
      INTRANET_LIFECYCLE_FAULT_POINT: "comparison-quarantine-rebind-before-delete",
    },
  });

  assert.equal(result.status, 14, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_DIRECTORY_RECOVERY_REQUIRED$/m);
  const quarantineNames = (await readdir(installRoot))
    .filter((entry) => entry.startsWith(".intranet-cleanup-quarantine-"));
  const replacementName = quarantineNames.find((entry) => !entry.endsWith(".fault-original"));
  const originalName = quarantineNames.find((entry) => entry.endsWith(".fault-original"));
  assert.ok(replacementName);
  assert.ok(originalName);
  assert.equal(
    await readFile(path.join(installRoot, replacementName, "replacement-sentinel.txt"), "utf8"),
    "preserve replacement\n",
  );
  assert.ok((await readdir(path.join(installRoot, originalName))).includes("state"));
});

test("lock acquisition preserves a rebound staging directory and requires recovery", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-lock-rebind-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");

  const result = runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot, {
    env: {
      ...process.env,
      INTRANET_LIFECYCLE_FAULT_POINT: "lock-stage-rebind-before-cleanup",
    },
  });

  assert.equal(result.status, 14, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_DIRECTORY_RECOVERY_REQUIRED$/m);
  const stageNames = (await readdir(installRoot))
    .filter((entry) => entry.startsWith(".intranet-lifecycle.lock-stage-"));
  const replacementName = stageNames.find((entry) => !entry.endsWith(".fault-original"));
  const originalName = stageNames.find((entry) => entry.endsWith(".fault-original"));
  assert.ok(replacementName);
  assert.ok(originalName);
  assert.equal(
    await readFile(path.join(installRoot, replacementName, "replacement-sentinel.txt"), "utf8"),
    "preserve replacement\n",
  );
  assert.ok((await readdir(path.join(installRoot, originalName))).includes("owner.json"));
});

test("lock release quarantines by bound identity and preserves a rebound release directory", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-lock-release-rebind-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");

  const result = runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot, {
    env: {
      ...process.env,
      INTRANET_LIFECYCLE_FAULT_POINT: "lock-release-rebind-before-cleanup",
    },
  });

  assert.equal(result.status, 14, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_DIRECTORY_RECOVERY_REQUIRED$/m);
  assert.ok(await readFile(path.join(installRoot, "current-release.json"), "utf8"));
  const releaseNames = (await readdir(installRoot))
    .filter((entry) => entry.startsWith(".intranet-lifecycle.lock-release-"));
  const replacementName = releaseNames.find((entry) => !entry.endsWith(".fault-original"));
  const originalName = releaseNames.find((entry) => entry.endsWith(".fault-original"));
  assert.ok(replacementName);
  assert.ok(originalName);
  assert.equal(
    await readFile(path.join(installRoot, replacementName, "replacement-sentinel.txt"), "utf8"),
    "preserve replacement\n",
  );
  assert.ok((await readdir(path.join(installRoot, originalName))).includes("owner.json"));
});

test("lock release recovery takes precedence when the lifecycle operation also fails", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-lock-release-double-failure-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");

  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);

  const result = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", path.join(fixtureRoot, "missing-config.json"),
  ], fixtureRoot, {
    env: {
      ...process.env,
      INTRANET_LIFECYCLE_FAULT_POINT: "lock-release-rebind-before-cleanup",
    },
  });

  assert.equal(result.status, 14, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_DIRECTORY_RECOVERY_REQUIRED$/m);
  const releaseNames = (await readdir(installRoot))
    .filter((entry) => entry.startsWith(".intranet-lifecycle.lock-release-"));
  assert.ok(releaseNames.some((entry) => entry.endsWith(".fault-original")));
  assert.ok(releaseNames.some((entry) => !entry.endsWith(".fault-original")));
});

test("install rejects release manifests with missing role or invalid purity/source bindings", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-release-shape-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const transforms = [
    (manifest) => {
      delete manifest.files[0].role;
      return manifest;
    },
    (manifest) => ({ ...manifest, purityDigest: "not-a-digest" }),
    (manifest) => ({
      ...manifest,
      sourceIdentity: { ...manifest.sourceIdentity, tag: null },
    }),
    (manifest) => ({
      ...manifest,
      sourceIdentity: {
        ...manifest.sourceIdentity,
        tag: { ...manifest.sourceIdentity.tag, name: "intranet-script-core-wrong" },
      },
    }),
    (manifest) => ({
      ...manifest,
      sourceIdentity: {
        ...manifest.sourceIdentity,
        tag: { ...manifest.sourceIdentity.tag, targetCommit: "5".repeat(40) },
      },
    }),
    (manifest) => ({
      ...manifest,
      sourceIdentity: {
        ...manifest.sourceIdentity,
        tag: { ...manifest.sourceIdentity.tag, unexpected: "rejected" },
      },
    }),
    (manifest) => ({
      ...manifest,
      sourceIdentity: { ...manifest.sourceIdentity, unboundField: "rejected" },
    }),
  ];
  for (const [index, transform] of transforms.entries()) {
    const caseRoot = path.join(fixtureRoot, `case-${index}`);
    const fixture = await createPayload(caseRoot);
    await rewritePayloadManifest(fixture.payloadRoot, transform);
    const installRoot = path.join(caseRoot, "install");
    const result = runCli([
      "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
    ], caseRoot);
    assert.equal(result.status, 12, result.stdout || result.stderr);
    assert.match(result.stdout, /^CODE=LIFECYCLE_PAYLOAD_MANIFEST_INVALID$/m);
    await assert.rejects(readFile(path.join(installRoot, "current-release.json")), { code: "ENOENT" });
  }
});

test("install reruns the shared purity verifier over actual payload bytes after a self-sealed semantic rewrite", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-purity-semantic-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const productPath = path.join(
    fixture.payloadRoot,
    "scripts",
    "intranet-control-center.mjs",
  );
  const rewrittenBytes = Buffer.from("export const productDomain = \"DemoBank\";\n", "utf8");
  await writeFile(productPath, rewrittenBytes);
  await rewritePayloadManifest(fixture.payloadRoot, (manifest) => {
    const entry = manifest.files.find((candidate) =>
      candidate.path === "scripts/intranet-control-center.mjs");
    entry.sha256 = sha256(rewrittenBytes);
    entry.size = rewrittenBytes.length;
    return manifest;
  });
  const installRoot = path.join(fixtureRoot, "install");

  const result = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);

  assert.equal(result.status, 12, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_PAYLOAD_PURITY_REJECTED$/m);
  await assert.rejects(readFile(path.join(installRoot, "current-release.json")), { code: "ENOENT" });
});

test("install binds the manifest purity digest to the shared verifier receipt", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-purity-receipt-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot, {
    purityDigest: "f".repeat(64),
  });
  const installRoot = path.join(fixtureRoot, "install");

  const result = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);

  assert.equal(result.status, 12, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_PAYLOAD_PURITY_RECEIPT_DRIFT$/m);
  await assert.rejects(readFile(path.join(installRoot, "current-release.json")), { code: "ENOENT" });
});

test("install requires exact dependency SBOM and legal role bindings even after inputDigest resealing", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-required-roles-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));

  for (const [index, targetPath] of [
    "release/dependency-manifest.json",
    "release/sbom.spdx.json",
    "LICENSE",
  ].entries()) {
    const caseRoot = path.join(fixtureRoot, `case-${index}`);
    const fixture = await createPayload(caseRoot);
    await rewritePayloadManifest(fixture.payloadRoot, (manifest) => {
      const entry = manifest.files.find((candidate) => candidate.path === targetPath);
      entry.role = "operator-doc";
      manifest.purityDigest = "a".repeat(64);
      return manifest;
    });

    const result = runCli([
      "install",
      "--payload-root", fixture.payloadRoot,
      "--install-root", path.join(caseRoot, "install"),
    ], caseRoot);

    assert.equal(result.status, 12, `${targetPath}: ${result.stdout || result.stderr}`);
    assert.match(result.stdout, /^CODE=LIFECYCLE_PAYLOAD_REQUIRED_IDENTITY_INVALID$/m);
  }
});

test("configure writes a canonical runtime config and content-addressed receipt without echoing references", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-configure-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const configuration = createRuntimeConfiguration();
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot, configuration);
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);

  const result = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);

  const { configDigest, receipt, receiptDigest } = runtimeConfigurationReceiptIdentity(
    configuration,
    fixture.releaseDigest,
  );
  assert.equal(result.status, 0, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(result.stdout, /^COMMAND=configure$/m);
  assert.match(result.stdout, new RegExp(`^CONFIG_DIGEST=${configDigest}$`, "m"));
  assert.doesNotMatch(result.stdout, /OPENCODE_CLI_PATH|INTRANET_PROVIDER_TOKEN|HTTPS_PROXY/u);
  assert.equal(
    await readFile(path.join(installRoot, "instance", "config", "intranet-runtime.json"), "utf8"),
    `${canonicalJson(configuration)}\n`,
  );
  assert.deepEqual(
    await readJson(path.join(
      installRoot,
      "instance",
      "config",
      "receipts",
      `${receiptDigest}.json`,
    )),
    receipt,
  );
});

test("setup creates the minimal target-independent runtime configuration and is idempotent", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-setup-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const invocationMarker = path.join(fixtureRoot, "opencode-invoked.txt");
  const fakeOpenCode = path.join(fixtureRoot, "opencode.cmd");
  await writeFile(fakeOpenCode, `@echo invoked>"${invocationMarker}"\r\n`, "utf8");
  const environment = {
    ...process.env,
    OPENCODE_CLI_PATH: fakeOpenCode,
    OPENCODE_AUTH_CONTENT: '{"fixture":{"type":"api","key":"must-not-be-read"}}',
    INTRANET_TARGET_BASE_URL: "https://must-not-be-bound.invalid",
  };
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot, { env: environment });
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);

  const setupArguments = ["setup", "--install-root", installRoot];
  const first = runCli(setupArguments, fixtureRoot, { env: environment });
  const repeated = runCli(setupArguments, fixtureRoot, { env: environment });

  const configuration = {
    schemaVersion: "intranet-runtime-config.v4",
    mode: "simple",
    control: { port: 4318 },
    network: { inheritProxyEnvironment: false },
  };
  const { configDigest, receipt, receiptDigest } = runtimeConfigurationReceiptIdentity(
    configuration,
    fixture.releaseDigest,
  );
  assert.equal(first.status, 0, first.stdout || first.stderr);
  assert.equal(first.stderr, "");
  assert.match(first.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(first.stdout, /^COMMAND=setup$/m);
  assert.match(first.stdout, new RegExp(`^CONFIG_DIGEST=${configDigest}$`, "m"));
  assert.equal(repeated.status, 0, repeated.stdout || repeated.stderr);
  assert.equal(repeated.stderr, "");
  assert.match(repeated.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
  assert.match(repeated.stdout, /^COMMAND=setup$/m);
  assert.deepEqual(await readJson(path.join(
    installRoot,
    "instance",
    "config",
    "intranet-runtime.json",
  )), configuration);
  assert.deepEqual(await readJson(path.join(
    installRoot,
    "instance",
    "config",
    "receipts",
    `${receiptDigest}.json`,
  )), receipt);
  await assert.rejects(readFile(invocationMarker), { code: "ENOENT" });
  assert.doesNotMatch(`${first.stdout}${repeated.stdout}`, /must-not-be-read|must-not-be-bound/u);
});

test("Platform doctor reports ready false with exit 10 when runtime configuration is absent", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-doctor-unconfigured-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPlatformPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);

  const result = runCli([
    "doctor",
    "--install-root", installRoot,
    "--scope", "Platform",
  ], fixtureRoot);

  assert.equal(result.status, 10, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^INTRANET_LIFECYCLE=FAIL$/m);
  assert.match(result.stdout, /^COMMAND=doctor$/m);
  assert.match(result.stdout, /^SCOPE=Platform$/m);
  assert.match(result.stdout, /^READY=false$/m);
  assert.match(result.stdout, /^CODE=LIFECYCLE_PLATFORM_NOT_CONFIGURED$/m);
});

test("Platform doctor validates the configured release and reports ready without model or network access", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-doctor-ready-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPlatformPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const configuration = createRuntimeConfiguration();
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot, configuration);
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const { configDigest, receipt, receiptDigest } = runtimeConfigurationReceiptIdentity(
    configuration,
    fixture.releaseDigest,
  );
  assert.deepEqual(await readJson(path.join(
    installRoot,
    "instance",
    "config",
    "receipts",
    `${receiptDigest}.json`,
  )), receipt);

  const result = runCli([
    "doctor",
    "--install-root", installRoot,
    "--scope", "Platform",
  ], fixtureRoot, {
    env: {
      ...process.env,
      OPENCODE_CLI_PATH: "must-not-be-read",
      INTRANET_PROVIDER_TOKEN: "must-not-be-read",
      HTTPS_PROXY: "http://192.0.2.1:9",
    },
  });

  assert.equal(result.status, 0, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(result.stdout, /^COMMAND=doctor$/m);
  assert.match(result.stdout, /^SCOPE=Platform$/m);
  assert.match(result.stdout, /^READY=true$/m);
  assert.match(result.stdout, /^LIFECYCLE_STATE=stopped$/m);
  assert.match(result.stdout, new RegExp(`^CONFIG_DIGEST=${configDigest}$`, "m"));
  assert.match(result.stdout, new RegExp(`^CONFIG_RECEIPT_DIGEST=${receiptDigest}$`, "m"));
  assert.doesNotMatch(result.stdout, /must-not-be-read|OPENCODE_CLI_PATH|INTRANET_PROVIDER_TOKEN|192\.0\.2\.1/u);
});

test("configure rejects inline secret sentinels and extra keys without echo or partial config", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-config-secret-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const secretSentinel = "secret-sentinel-must-never-echo";
  const valid = createRuntimeConfiguration();
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot, {
    ...valid,
    environmentReferences: {
      ...valid.environmentReferences,
      inlineSecret: secretSentinel,
    },
  });
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);

  const result = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);

  assert.equal(result.status, 2, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=LIFECYCLE_RUNTIME_CONFIG_INVALID$/m);
  assert.doesNotMatch(result.stdout, new RegExp(secretSentinel, "u"));
  await assert.rejects(
    readFile(path.join(installRoot, "instance", "config", "intranet-runtime.json")),
    { code: "ENOENT" },
  );
});

test("configure enforces the exact simple v4 mode control and network contract", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-config-v4-exact-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  const valid = {
    schemaVersion: "intranet-runtime-config.v4",
    mode: "simple",
    control: { port: 4318 },
    network: { inheritProxyEnvironment: false },
  };
  const invalidConfigurations = [
    { ...valid, mode: "reviewed" },
    { schemaVersion: valid.schemaVersion, mode: valid.mode, control: valid.control },
    { ...valid, network: { inheritProxyEnvironment: "false" } },
    { ...valid, network: { ...valid.network, extra: false } },
    { ...valid, control: { ...valid.control, extra: false } },
    { ...valid, extra: false },
  ];
  for (const [index, configuration] of invalidConfigurations.entries()) {
    const configFile = path.join(fixtureRoot, `invalid-v4-${index}.json`);
    await writeFile(configFile, `${canonicalJson(configuration)}\n`, "utf8");
    const rejected = runCli([
      "configure", "--install-root", installRoot, "--config-file", configFile,
    ], fixtureRoot);
    assert.equal(rejected.status, 2, `${index}: ${rejected.stdout || rejected.stderr}`);
    assert.match(rejected.stdout, /^CODE=LIFECYCLE_RUNTIME_CONFIG_INVALID$/m);
  }
  await assert.rejects(readFile(path.join(
    installRoot, "instance", "config", "intranet-runtime.json",
  )), { code: "ENOENT" });
});

test("configure rejects duplicate or unsorted credential references", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-config-refs-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const base = createRuntimeConfiguration();
  for (const credentialRefs of [
    ["INTRANET_PROVIDER_TOKEN", "INTRANET_PROVIDER_TOKEN"],
    ["Z_PROVIDER_TOKEN", "A_PROVIDER_TOKEN"],
  ]) {
    const configFile = await writeRuntimeConfigurationInput(fixtureRoot, {
      ...base,
      environmentReferences: {
        ...base.environmentReferences,
        credentialRefs,
      },
    });
    const result = runCli([
      "configure",
      "--install-root", installRoot,
      "--config-file", configFile,
    ], fixtureRoot);
    assert.equal(result.status, 2, result.stdout || result.stderr);
    assert.equal(result.stderr, "");
    assert.match(result.stdout, /^CODE=LIFECYCLE_RUNTIME_CONFIG_INVALID$/m);
  }
});

test("configure rejects reserved, loader, product-internal, and mixed-case environment references", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-config-reserved-refs-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const base = createRuntimeConfiguration();
  for (const forbiddenRef of [
    "NODE_OPTIONS",
    "NODE_PATH",
    "BUN_OPTIONS",
    "AIAUTOTEST_TARGET_BASE_URL",
    "OPENCODE_MODEL",
    "INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT",
    "INTRANET_RELEASE_DIGEST",
    "INTRANET_LIFECYCLE_START_RESULT_PATH",
    "Intranet_Mixed_Case",
  ]) {
    const configFile = await writeRuntimeConfigurationInput(fixtureRoot, {
      ...base,
      environmentReferences: {
        ...base.environmentReferences,
        credentialRefs: ["INTRANET_BINDING_MAC_KEY", forbiddenRef].sort(),
      },
    });
    const result = runCli([
      "configure",
      "--install-root", installRoot,
      "--config-file", configFile,
    ], fixtureRoot);
    assert.equal(result.status, 2, `${forbiddenRef}\n${result.stdout || result.stderr}`);
    assert.match(result.stdout, /^CODE=LIFECYCLE_RUNTIME_CONFIG_INVALID$/m);
  }
});

test("configure is digest-idempotent and preserves content-addressed receipts across changes", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-config-history-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const initialConfiguration = createRuntimeConfiguration();
  const initialIdentity = runtimeConfigurationReceiptIdentity(initialConfiguration, fixture.releaseDigest);
  const initialDigest = initialIdentity.configDigest;
  let configFile = await writeRuntimeConfigurationInput(fixtureRoot, initialConfiguration);
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const configureArgs = () => [
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ];
  const first = runCli(configureArgs(), fixtureRoot);
  assert.equal(first.status, 0, first.stdout || first.stderr);
  const receiptsRoot = path.join(installRoot, "instance", "config", "receipts");
  const initialReceiptPath = path.join(receiptsRoot, `${initialIdentity.receiptDigest}.json`);
  const initialReceipt = await readFile(initialReceiptPath, "utf8");

  const repeated = runCli(configureArgs(), fixtureRoot);
  assert.equal(repeated.status, 0, repeated.stdout || repeated.stderr);
  assert.match(repeated.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
  assert.equal(await readFile(initialReceiptPath, "utf8"), initialReceipt);

  const changedConfiguration = createRuntimeConfiguration({ control: { port: 4320 } });
  const changedIdentity = runtimeConfigurationReceiptIdentity(changedConfiguration, fixture.releaseDigest);
  const changedDigest = changedIdentity.configDigest;
  configFile = await writeRuntimeConfigurationInput(fixtureRoot, changedConfiguration);
  const changed = runCli(configureArgs(), fixtureRoot);
  assert.equal(changed.status, 0, changed.stdout || changed.stderr);
  assert.match(changed.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.deepEqual((await readdir(receiptsRoot)).sort(), [
    `${initialIdentity.receiptDigest}.json`,
    `${changedIdentity.receiptDigest}.json`,
  ].sort());
  assert.equal(
    await readFile(path.join(installRoot, "instance", "config", "intranet-runtime.json"), "utf8"),
    `${canonicalJson(changedConfiguration)}\n`,
  );
  assert.equal(await readFile(initialReceiptPath, "utf8"), initialReceipt);
});

test("configure records a new release-bound receipt when identical config follows an upgrade", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-config-upgrade-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const initial = await createPayload(path.join(fixtureRoot, "initial"), {
    version: "0.1.0-fixture.1",
  });
  const replacement = await createPayload(path.join(fixtureRoot, "replacement"), {
    version: "0.1.0-fixture.2",
  });
  assert.notEqual(initial.releaseDigest, replacement.releaseDigest);
  const installRoot = path.join(fixtureRoot, "install");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  const firstInstall = runCli([
    "install",
    "--payload-root", initial.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(firstInstall.status, 0, firstInstall.stdout || firstInstall.stderr);
  const firstConfigure = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(firstConfigure.status, 0, firstConfigure.stdout || firstConfigure.stderr);
  const upgraded = runCli([
    "install",
    "--payload-root", replacement.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(upgraded.status, 0, upgraded.stdout || upgraded.stderr);

  const reconfigured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);

  assert.equal(reconfigured.status, 0, reconfigured.stdout || reconfigured.stderr);
  assert.match(reconfigured.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(reconfigured.stdout, new RegExp(`^RELEASE_DIGEST=${replacement.releaseDigest}$`, "m"));
  assert.equal((await readdir(path.join(
    installRoot,
    "instance",
    "config",
    "receipts",
  ))).length, 2);
});

test("Platform doctor fails closed on runtime configuration receipt drift", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-doctor-receipt-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPlatformPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const configuration = createRuntimeConfiguration();
  const { receiptDigest } = runtimeConfigurationReceiptIdentity(configuration, fixture.releaseDigest);
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot, configuration);
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const receiptPath = path.join(
    installRoot,
    "instance",
    "config",
    "receipts",
    `${receiptDigest}.json`,
  );
  const receipt = await readJson(receiptPath);
  await writeFile(receiptPath, `${canonicalJson({ ...receipt, configDigest: "f".repeat(64) })}\n`, "utf8");

  const result = runCli([
    "doctor",
    "--install-root", installRoot,
    "--scope", "Platform",
  ], fixtureRoot);

  assert.equal(result.status, 12, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^SCOPE=Platform$/m);
  assert.match(result.stdout, /^READY=false$/m);
  assert.match(result.stdout, /^CODE=LIFECYCLE_RUNTIME_CONFIG_RECEIPT_DRIFT$/m);
});

test("Platform doctor rejects hardlinked runtime configuration and receipt JSON", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-config-links-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  for (const targetKind of ["config", "receipt"]) {
    const caseRoot = path.join(fixtureRoot, targetKind);
    const fixture = await createPlatformPayload(caseRoot);
    const installRoot = path.join(caseRoot, "install");
    const configuration = createRuntimeConfiguration();
    const configFile = await writeRuntimeConfigurationInput(caseRoot, configuration);
    assert.equal(runCli([
      "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
    ], caseRoot).status, 0);
    assert.equal(runCli([
      "configure", "--install-root", installRoot, "--config-file", configFile,
    ], caseRoot).status, 0);
    const { receiptDigest } = runtimeConfigurationReceiptIdentity(configuration, fixture.releaseDigest);
    const targetPath = targetKind === "config"
      ? path.join(installRoot, "instance", "config", "intranet-runtime.json")
      : path.join(installRoot, "instance", "config", "receipts", `${receiptDigest}.json`);
    const hardlinkSource = path.join(caseRoot, `${targetKind}-hardlink-source.json`);
    await copyFile(targetPath, hardlinkSource);
    await rm(targetPath);
    await link(hardlinkSource, targetPath);

    const result = runCli([
      "doctor", "--install-root", installRoot, "--scope", "Platform",
    ], caseRoot);
    assert.equal(result.status, 12, `${targetKind}: ${result.stdout || result.stderr}`);
    assert.match(result.stdout, /^CODE=LIFECYCLE_JSON_PATH_UNSAFE$/m);
  }
});

test("backup publishes content-addressed mutable metadata without duplicating installed release bytes", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-backup-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPlatformPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const backupRoot = path.join(fixtureRoot, "backups");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const dataSentinelPath = path.join(installRoot, "instance", "data", "nested", "state-sentinel.json");
  const artifactSentinelPath = path.join(
    installRoot,
    "instance",
    ".intranet-runtime",
    "playwright-runs",
    "PROJ-1",
    "RUN-1",
    "artifacts",
    "evidence.bin",
  );
  await mkdir(path.dirname(dataSentinelPath), { recursive: true });
  await mkdir(path.dirname(artifactSentinelPath), { recursive: true });
  await writeFile(dataSentinelPath, "persistent-data-sentinel\n", "utf8");
  await writeFile(artifactSentinelPath, Buffer.from([0, 1, 2, 3, 255]));
  await writeFile(path.join(installRoot, "instance", ".intranet-control-center.pid"), "999999\n", "utf8");
  await writeFile(path.join(installRoot, "instance", "data", ".intranet-workbench-mutation.lock"), "transient-lock\n", "utf8");
  const args = [
    "backup",
    "--install-root", installRoot,
    "--backup-root", backupRoot,
  ];

  const first = runCli(args, fixtureRoot);

  assert.equal(first.status, 0, first.stdout || first.stderr);
  assert.equal(first.stderr, "");
  assert.match(first.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(first.stdout, /^COMMAND=backup$/m);
  const backupId = outputValue(first.stdout, "BACKUP_ID");
  assert.match(backupId, /^[a-f0-9]{64}$/u);
  const backupPath = outputValue(first.stdout, "BACKUP_PATH");
  const receiptPath = outputValue(first.stdout, "BACKUP_RECEIPT_PATH");
  assert.equal(path.resolve(backupPath), path.resolve(backupRoot, backupId));
  assert.ok(path.resolve(receiptPath).startsWith(`${path.resolve(backupPath)}${path.sep}`));
  const manifest = await readJson(path.join(backupPath, "backup.json"));
  assert.equal(manifest.schemaVersion, "intranet-lifecycle-backup.v1");
  assert.equal(manifest.currentReleaseDigest, fixture.releaseDigest);
  assert.deepEqual(manifest.installedReleases.map((entry) => entry.releaseDigest), [fixture.releaseDigest]);
  assert.equal(manifest.installedReleases[0].purityDigest, fixture.payloadManifest.purityDigest);
  const mutablePaths = manifest.mutableFiles.map((entry) => entry.path);
  assert.ok(mutablePaths.includes("current-release.json"));
  assert.ok(mutablePaths.includes("instance/config/intranet-runtime.json"));
  assert.ok(mutablePaths.some((entry) => entry.startsWith("instance/config/receipts/")));
  assert.ok(mutablePaths.includes("instance/data/nested/state-sentinel.json"));
  assert.ok(mutablePaths.includes("instance/.intranet-runtime/playwright-runs/PROJ-1/RUN-1/artifacts/evidence.bin"));
  assert.ok(!mutablePaths.includes("instance/.intranet-control-center.pid"));
  assert.ok(!mutablePaths.includes("instance/data/.intranet-workbench-mutation.lock"));
  assert.equal(
    await readFile(path.join(backupPath, "state", "instance", "data", "nested", "state-sentinel.json"), "utf8"),
    "persistent-data-sentinel\n",
  );
  assert.deepEqual(
    await readFile(path.join(
      backupPath,
      "state",
      "instance",
      ".intranet-runtime",
      "playwright-runs",
      "PROJ-1",
      "RUN-1",
      "artifacts",
      "evidence.bin",
    )),
    Buffer.from([0, 1, 2, 3, 255]),
  );
  assert.equal(sha256(await readFile(path.join(backupPath, "backup.json"))), backupId);
  const receipt = await readJson(receiptPath);
  assert.equal(receipt.backupId, backupId);
  assert.equal(receipt.currentPurityDigest, fixture.payloadManifest.purityDigest);
  assert.equal(path.basename(receiptPath), `${sha256(canonicalJson(receipt))}.json`);
  await assert.rejects(readFile(path.join(backupPath, "state", "releases", fixture.releaseDigest, "runtime", "node", "node.exe")), { code: "ENOENT" });

  const repeated = runCli(args, fixtureRoot);
  assert.equal(repeated.status, 0, repeated.stdout || repeated.stderr);
  assert.match(repeated.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
  assert.equal(outputValue(repeated.stdout, "BACKUP_ID"), backupId);
  assert.equal(path.resolve(outputValue(repeated.stdout, "BACKUP_PATH")), path.resolve(backupPath));
  await writeFile(path.join(backupPath, "unexpected-after-publish.txt"), "drift\n", "utf8");
  const drifted = runCli(args, fixtureRoot);
  assert.equal(drifted.status, 13, drifted.stdout || drifted.stderr);
  assert.match(drifted.stdout, /^CODE=LIFECYCLE_BACKUP_INTEGRITY_FAILURE$/m);
  assert.equal(await readFile(path.join(backupPath, "unexpected-after-publish.txt"), "utf8"), "drift\n");
});

test("backup cleans private staging and publishes nothing on an injected pre-publish fault", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-backup-fault-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPlatformPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const backupRoot = path.join(fixtureRoot, "backups");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  assert.equal(runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot).status, 0);
  const pointerBefore = await readFile(path.join(installRoot, "current-release.json"));

  const failed = runCli([
    "backup", "--install-root", installRoot, "--backup-root", backupRoot,
  ], fixtureRoot, {
    env: { ...process.env, INTRANET_LIFECYCLE_FAULT_POINT: "backup-before-publish" },
  });

  assert.equal(failed.status, 15, failed.stdout || failed.stderr);
  assert.match(failed.stdout, /^CODE=LIFECYCLE_FAULT_INJECTED$/m);
  assert.deepEqual(await readFile(path.join(installRoot, "current-release.json")), pointerBefore);
  assert.deepEqual(await readdir(backupRoot), []);
  const recovered = runCli([
    "backup", "--install-root", installRoot, "--backup-root", backupRoot,
  ], fixtureRoot);
  assert.equal(recovered.status, 0, recovered.stdout || recovered.stderr);
  assert.match(recovered.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
});

test("restore atomically replaces the complete managed instance and is idempotent", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-restore-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPlatformPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const backupRoot = path.join(fixtureRoot, "backups");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  assert.equal(runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot).status, 0);
  const dataPath = path.join(installRoot, "instance", "data", "nested", "state.json");
  const artifactPath = path.join(
    installRoot,
    "instance",
    ".intranet-runtime",
    "playwright-runs",
    "PROJ-1",
    "RUN-1",
    "artifacts",
    "evidence.bin",
  );
  await mkdir(path.dirname(dataPath), { recursive: true });
  await mkdir(path.dirname(artifactPath), { recursive: true });
  await writeFile(dataPath, "backup-state\n", "utf8");
  await writeFile(artifactPath, Buffer.from([4, 3, 2, 1]));
  const backup = runCli([
    "backup", "--install-root", installRoot, "--backup-root", backupRoot,
  ], fixtureRoot);
  assert.equal(backup.status, 0, backup.stdout || backup.stderr);
  const backupId = outputValue(backup.stdout, "BACKUP_ID");
  const backupPath = outputValue(backup.stdout, "BACKUP_PATH");
  await writeFile(dataPath, "mutated-state\n", "utf8");
  await rm(artifactPath);
  const extraPath = path.join(installRoot, "instance", "data", "post-backup-extra.txt");
  await writeFile(extraPath, "must disappear\n", "utf8");

  const restored = runCli([
    "restore", "--install-root", installRoot, "--backup-path", backupPath,
  ], fixtureRoot);

  assert.equal(restored.status, 0, restored.stdout || restored.stderr);
  assert.equal(restored.stderr, "");
  assert.match(restored.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(restored.stdout, /^COMMAND=restore$/m);
  assert.equal(outputValue(restored.stdout, "BACKUP_ID"), backupId);
  assert.equal(path.resolve(outputValue(restored.stdout, "BACKUP_PATH")), path.resolve(backupPath));
  const restoreReceiptPath = outputValue(restored.stdout, "RESTORE_RECEIPT_PATH");
  assert.ok(path.resolve(restoreReceiptPath).startsWith(`${path.resolve(installRoot)}${path.sep}`));
  const restoreReceipt = await readJson(restoreReceiptPath);
  assert.equal(restoreReceipt.backupId, backupId);
  assert.equal(restoreReceipt.purityDigest, fixture.payloadManifest.purityDigest);
  assert.equal(await readFile(dataPath, "utf8"), "backup-state\n");
  assert.deepEqual(await readFile(artifactPath), Buffer.from([4, 3, 2, 1]));
  await assert.rejects(readFile(extraPath), { code: "ENOENT" });
  const verified = runCli(["verify", "--install-root", installRoot], fixtureRoot);
  assert.equal(verified.status, 0, verified.stdout || verified.stderr);
  const doctor = runCli([
    "doctor", "--install-root", installRoot, "--scope", "Platform",
  ], fixtureRoot);
  assert.equal(doctor.status, 0, doctor.stdout || doctor.stderr);

  const repeated = runCli([
    "restore", "--install-root", installRoot, "--backup-path", backupPath,
  ], fixtureRoot);
  assert.equal(repeated.status, 0, repeated.stdout || repeated.stderr);
  assert.match(repeated.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
  assert.equal(outputValue(repeated.stdout, "RESTORE_RECEIPT_PATH"), restoreReceiptPath);
});

test("restore can reconstruct a missing managed instance from a verified backup", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-restore-missing-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPlatformPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const backupRoot = path.join(fixtureRoot, "backups");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  assert.equal(runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot).status, 0);
  const sentinelPath = path.join(installRoot, "instance", "data", "sentinel.txt");
  await mkdir(path.dirname(sentinelPath), { recursive: true });
  await writeFile(sentinelPath, "recover-me\n", "utf8");
  const backup = runCli([
    "backup", "--install-root", installRoot, "--backup-root", backupRoot,
  ], fixtureRoot);
  assert.equal(backup.status, 0, backup.stdout || backup.stderr);
  await rm(path.join(installRoot, "instance"), { recursive: true, force: false });

  const restored = runCli([
    "restore",
    "--install-root", installRoot,
    "--backup-path", outputValue(backup.stdout, "BACKUP_PATH"),
  ], fixtureRoot);

  assert.equal(restored.status, 0, restored.stdout || restored.stderr);
  assert.match(restored.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.equal(await readFile(sentinelPath, "utf8"), "recover-me\n");
});

test("restore rejects corrupt, extra, and hardlinked backup content before mutation", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-restore-integrity-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPlatformPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const sourceBackupRoot = path.join(fixtureRoot, "source-backups");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  assert.equal(runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot).status, 0);
  const sentinelPath = path.join(installRoot, "instance", "data", "sentinel.txt");
  await mkdir(path.dirname(sentinelPath), { recursive: true });
  await writeFile(sentinelPath, "backed-up\n", "utf8");
  const backup = runCli([
    "backup", "--install-root", installRoot, "--backup-root", sourceBackupRoot,
  ], fixtureRoot);
  assert.equal(backup.status, 0, backup.stdout || backup.stderr);
  const backupId = outputValue(backup.stdout, "BACKUP_ID");
  const sourceBackupPath = outputValue(backup.stdout, "BACKUP_PATH");
  await writeFile(sentinelPath, "current-must-survive\n", "utf8");
  const cases = ["corrupt", "extra", "hardlink"];
  for (const mode of cases) {
    const copyRoot = path.join(fixtureRoot, `copy-${mode}`);
    const backupPath = path.join(copyRoot, backupId);
    await mkdir(copyRoot);
    await cp(sourceBackupPath, backupPath, { recursive: true, force: false, errorOnExist: true });
    const copiedSentinel = path.join(backupPath, "state", "instance", "data", "sentinel.txt");
    if (mode === "corrupt") {
      await writeFile(copiedSentinel, "corrupt\n", "utf8");
    } else if (mode === "extra") {
      await writeFile(path.join(backupPath, "unexpected.txt"), "extra\n", "utf8");
    } else {
      const hardlinkSource = path.join(fixtureRoot, "backup-hardlink-source.txt");
      await copyFile(copiedSentinel, hardlinkSource);
      await rm(copiedSentinel);
      await link(hardlinkSource, copiedSentinel);
    }
    const result = runCli([
      "restore", "--install-root", installRoot, "--backup-path", backupPath,
    ], fixtureRoot);
    assert.equal(result.status, 13, `${mode}: ${result.stdout || result.stderr}`);
    assert.match(result.stdout, /^CODE=LIFECYCLE_BACKUP_INTEGRITY_FAILURE$/m);
    assert.equal(await readFile(sentinelPath, "utf8"), "current-must-survive\n");
  }
});

test("restore rolls back an injected mid-switch failure without publishing partial state", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-restore-fault-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPlatformPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const backupRoot = path.join(fixtureRoot, "backups");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  assert.equal(runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot).status, 0);
  const sentinelPath = path.join(installRoot, "instance", "data", "sentinel.txt");
  await mkdir(path.dirname(sentinelPath), { recursive: true });
  await writeFile(sentinelPath, "backup-state\n", "utf8");
  const backup = runCli([
    "backup", "--install-root", installRoot, "--backup-root", backupRoot,
  ], fixtureRoot);
  assert.equal(backup.status, 0, backup.stdout || backup.stderr);
  await writeFile(sentinelPath, "pre-restore-state\n", "utf8");
  const pointerBefore = await readFile(path.join(installRoot, "current-release.json"));
  const result = runCli([
    "restore",
    "--install-root", installRoot,
    "--backup-path", outputValue(backup.stdout, "BACKUP_PATH"),
  ], fixtureRoot, {
    env: { ...process.env, INTRANET_LIFECYCLE_FAULT_POINT: "restore-after-instance-switch" },
  });
  assert.equal(result.status, 15, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_FAULT_INJECTED$/m);
  assert.equal(await readFile(sentinelPath, "utf8"), "pre-restore-state\n");
  assert.deepEqual(await readFile(path.join(installRoot, "current-release.json")), pointerBefore);
  const rootEntries = await readdir(installRoot);
  assert.ok(!rootEntries.some((entry) => entry.startsWith(".intranet-restore-")));
});

test("rollback selects only an exact installed release digest and is idempotent", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-rollback-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const first = await createPayload(path.join(fixtureRoot, "first"), {
    version: "0.1.0-same",
    additionalFiles: [{
      path: "release/build-identity.txt",
      bytes: Buffer.from("first\n", "utf8"),
      sourceId: "build-identity",
      role: "operator-doc",
    }],
  });
  const second = await createPayload(path.join(fixtureRoot, "second"), {
    version: "0.1.0-same",
    additionalFiles: [{
      path: "release/build-identity.txt",
      bytes: Buffer.from("second\n", "utf8"),
      sourceId: "build-identity",
      role: "operator-doc",
    }],
  });
  assert.notEqual(first.releaseDigest, second.releaseDigest);
  const installRoot = path.join(fixtureRoot, "install");
  assert.equal(runCli([
    "install", "--payload-root", first.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  assert.equal(runCli([
    "install", "--payload-root", second.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  const rejected = runCli([
    "rollback",
    "--install-root", installRoot,
    "--release-id", "intranet-script-core@0.1.0-same",
  ], fixtureRoot);
  assert.equal(rejected.status, 2, rejected.stdout || rejected.stderr);
  assert.match(rejected.stdout, /^CODE=LIFECYCLE_RELEASE_ID_INVALID$/m);
  assert.equal((await readJson(path.join(installRoot, "current-release.json"))).releaseDigest, second.releaseDigest);

  const rolledBack = runCli([
    "rollback", "--install-root", installRoot, "--release-id", first.releaseDigest,
  ], fixtureRoot);
  assert.equal(rolledBack.status, 0, rolledBack.stdout || rolledBack.stderr);
  assert.match(rolledBack.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.equal(outputValue(rolledBack.stdout, "RELEASE_DIGEST"), first.releaseDigest);
  assert.equal(
    path.resolve(outputValue(rolledBack.stdout, "RELEASE_PATH")),
    path.resolve(installRoot, "releases", first.releaseDigest),
  );
  const receiptPath = outputValue(rolledBack.stdout, "ROLLBACK_RECEIPT_PATH");
  assert.equal((await readJson(receiptPath)).releaseDigest, first.releaseDigest);
  assert.equal((await readJson(receiptPath)).purityDigest, first.payloadManifest.purityDigest);
  assert.equal((await readJson(path.join(installRoot, "current-release.json"))).releaseDigest, first.releaseDigest);

  const repeated = runCli([
    "rollback", "--install-root", installRoot, "--release-id", first.releaseDigest,
  ], fixtureRoot);
  assert.equal(repeated.status, 0, repeated.stdout || repeated.stderr);
  assert.match(repeated.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
  assert.equal(outputValue(repeated.stdout, "ROLLBACK_RECEIPT_PATH"), receiptPath);
});

test("offline lifecycle transitions keep the newly installed release current and prove both rollback directions", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-transition-plan-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const baseline = await createPayload(path.join(fixtureRoot, "baseline"), {
    version: "0.1.0-baseline",
    additionalFiles: [{
      path: "release/build-identity.txt",
      bytes: Buffer.from("baseline\n", "utf8"),
      sourceId: "build-identity",
      role: "operator-doc",
    }],
  });
  const candidate = await createPayload(path.join(fixtureRoot, "candidate"), {
    version: "0.1.0-candidate",
    additionalFiles: [{
      path: "release/build-identity.txt",
      bytes: Buffer.from("candidate\n", "utf8"),
      sourceId: "build-identity",
      role: "operator-doc",
    }],
  });
  const releases = { baseline, candidate };
  const installRoot = path.join(fixtureRoot, "install");
  const plan = createOfflineLifecycleTransitionPlan({
    baselineReleaseDigest: baseline.releaseDigest,
    candidateReleaseDigest: candidate.releaseDigest,
  });

  assert.deepEqual(plan.map(({ id }) => id), [
    "install-baseline-pass",
    "install-baseline-noop",
    "install-candidate-pass",
    "rollback-candidate-to-baseline-pass",
    "rollback-baseline-noop",
    "rollback-baseline-to-candidate-pass",
    "rollback-candidate-noop",
  ]);
  assert.deepEqual(plan.map(({ executor }) => executor), [
    "baseline",
    "baseline",
    "candidate",
    "candidate",
    "baseline",
    "baseline",
    "candidate",
  ]);

  for (const step of plan) {
    const target = releases[step.target];
    const args = step.command === "install"
      ? ["install", "--payload-root", target.payloadRoot, "--install-root", installRoot]
      : ["rollback", "--install-root", installRoot, "--release-id", target.releaseDigest];
    const result = runCli(args, fixtureRoot);
    assert.equal(result.status, 0, `${step.id}: ${result.stdout || result.stderr}`);
    assert.match(
      result.stdout,
      new RegExp(`^INTRANET_LIFECYCLE=${step.expectedOutcome}$`, "m"),
      step.id,
    );
    assert.equal(
      (await readJson(path.join(installRoot, "current-release.json"))).releaseDigest,
      step.expectedCurrentReleaseDigest,
      step.id,
    );
  }
});

test("rollback restores the previous pointer after an injected publication failure", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-rollback-fault-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const first = await createPayload(path.join(fixtureRoot, "first"), {
    additionalFiles: [{
      path: "release/a.txt", bytes: Buffer.from("a"), sourceId: "a", role: "operator-doc",
    }],
  });
  const second = await createPayload(path.join(fixtureRoot, "second"), {
    additionalFiles: [{
      path: "release/a.txt", bytes: Buffer.from("b"), sourceId: "a", role: "operator-doc",
    }],
  });
  const installRoot = path.join(fixtureRoot, "install");
  assert.equal(runCli([
    "install", "--payload-root", first.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  assert.equal(runCli([
    "install", "--payload-root", second.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  const pointerBefore = await readFile(path.join(installRoot, "current-release.json"));
  const result = runCli([
    "rollback", "--install-root", installRoot, "--release-id", first.releaseDigest,
  ], fixtureRoot, {
    env: { ...process.env, INTRANET_LIFECYCLE_FAULT_POINT: "rollback-after-pointer-publish" },
  });
  assert.equal(result.status, 15, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_FAULT_INJECTED$/m);
  assert.deepEqual(await readFile(path.join(installRoot, "current-release.json")), pointerBefore);
});

test("backup restore and rollback require the controlled instance to be stopped", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-recovery-running-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const backupRoot = path.join(fixtureRoot, "backups");
  let startedPid = null;
  t.after(async () => {
    await terminateFixtureProcess(startedPid).catch(() => {});
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  assert.equal(runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot).status, 0);
  const backup = runCli([
    "backup", "--install-root", installRoot, "--backup-root", backupRoot,
  ], fixtureRoot);
  assert.equal(backup.status, 0, backup.stdout || backup.stderr);
  const started = runCli(["start", "--install-root", installRoot], fixtureRoot);
  assert.equal(started.status, 0, started.stdout || started.stderr);
  startedPid = (await readJson(path.join(installRoot, "lifecycle-state.json"))).pid;
  for (const args of [
    ["backup", "--install-root", installRoot, "--backup-root", path.join(fixtureRoot, "blocked-backups")],
    ["restore", "--install-root", installRoot, "--backup-path", outputValue(backup.stdout, "BACKUP_PATH")],
    ["rollback", "--install-root", installRoot, "--release-id", fixture.releaseDigest],
  ]) {
    const result = runCli(args, fixtureRoot);
    assert.equal(result.status, 11, `${args[0]}: ${result.stdout || result.stderr}`);
    assert.match(result.stdout, /^CODE=LIFECYCLE_RUNNING_OPERATION_CONFLICT$/m);
  }
});

test("configure requires a stopped instance and preserves current configuration on conflict", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-config-running-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  let startedPid = null;
  t.after(async () => {
    await terminateFixtureProcess(startedPid).catch(() => {});
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const port = await getFreeLoopbackPort();
  const initialConfiguration = createRuntimeConfiguration({ control: { port } });
  let configFile = await writeRuntimeConfigurationInput(fixtureRoot, initialConfiguration);
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const started = runCli([
    "start",
    "--install-root", installRoot,
    "--port", String(port),
  ], fixtureRoot);
  assert.equal(started.status, 0, started.stdout || started.stderr);
  startedPid = (await readJson(statePath)).pid;
  const changedConfiguration = createRuntimeConfiguration({ control: { port: await getFreeLoopbackPort() } });
  configFile = await writeRuntimeConfigurationInput(fixtureRoot, changedConfiguration);

  const rejected = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);

  assert.equal(rejected.status, 11, rejected.stdout || rejected.stderr);
  assert.equal(rejected.stderr, "");
  assert.match(rejected.stdout, /^CODE=LIFECYCLE_RUNNING_CONFIGURATION_CONFLICT$/m);
  assert.equal(
    await readFile(path.join(installRoot, "instance", "config", "intranet-runtime.json"), "utf8"),
    `${canonicalJson(initialConfiguration)}\n`,
  );
});

test("configure rejects a live cross-process lifecycle lock before mutation", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-config-lock-"));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const holder = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
    windowsHide: true,
  });
  t.after(async () => {
    await terminateFixtureProcess(holder.pid).catch(() => {});
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const lockRoot = path.join(installRoot, ".intranet-lifecycle.lock");
  await mkdir(lockRoot);
  await writeFile(path.join(lockRoot, "owner.json"), `${canonicalJson({
    schemaVersion: "intranet-lifecycle-lock.v1",
    command: "fixture-holder",
    pid: holder.pid,
    token: "00000000-0000-4000-8000-000000000000",
  })}\n`, "utf8");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);

  const result = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);

  assert.equal(result.status, 11, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=LIFECYCLE_OPERATION_LOCKED$/m);
  await assert.rejects(
    readFile(path.join(installRoot, "instance", "config", "intranet-runtime.json")),
    { code: "ENOENT" },
  );
});

test("install start and stop share the same live cross-process lifecycle lock", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-command-lock-"));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const holder = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
    windowsHide: true,
  });
  t.after(async () => {
    await terminateFixtureProcess(holder.pid).catch(() => {});
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const lockRoot = path.join(installRoot, ".intranet-lifecycle.lock");
  await mkdir(lockRoot);
  await writeFile(path.join(lockRoot, "owner.json"), `${canonicalJson({
    schemaVersion: "intranet-lifecycle-lock.v1",
    command: "fixture-holder",
    pid: holder.pid,
    token: "00000000-0000-4000-8000-000000000000",
  })}\n`, "utf8");

  for (const args of [
    ["install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot],
    ["start", "--install-root", installRoot],
    ["stop", "--install-root", installRoot],
  ]) {
    const result = runCli(args, fixtureRoot);
    assert.equal(result.status, 11, `${args[0]}: ${result.stdout || result.stderr}`);
    assert.equal(result.stderr, "");
    assert.match(result.stdout, /^CODE=LIFECYCLE_OPERATION_LOCKED$/m);
  }
});

test("backup restore and rollback share the lifecycle lock before mutation", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-recovery-lock-"));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const initialBackupRoot = path.join(fixtureRoot, "initial-backups");
  const blockedBackupRoot = path.join(fixtureRoot, "blocked-backups");
  const holder = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
    windowsHide: true,
  });
  t.after(async () => {
    await terminateFixtureProcess(holder.pid).catch(() => {});
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  assert.equal(runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot).status, 0);
  const backup = runCli([
    "backup", "--install-root", installRoot, "--backup-root", initialBackupRoot,
  ], fixtureRoot);
  assert.equal(backup.status, 0, backup.stdout || backup.stderr);
  const lockRoot = path.join(installRoot, ".intranet-lifecycle.lock");
  await mkdir(lockRoot);
  await writeFile(path.join(lockRoot, "owner.json"), `${canonicalJson({
    schemaVersion: "intranet-lifecycle-lock.v1",
    command: "fixture-holder",
    pid: holder.pid,
    token: "00000000-0000-4000-8000-000000000000",
  })}\n`, "utf8");
  for (const args of [
    ["backup", "--install-root", installRoot, "--backup-root", blockedBackupRoot],
    ["restore", "--install-root", installRoot, "--backup-path", outputValue(backup.stdout, "BACKUP_PATH")],
    ["rollback", "--install-root", installRoot, "--release-id", fixture.releaseDigest],
  ]) {
    const result = runCli(args, fixtureRoot);
    assert.equal(result.status, 11, `${args[0]}: ${result.stdout || result.stderr}`);
    assert.match(result.stdout, /^CODE=LIFECYCLE_OPERATION_LOCKED$/m);
  }
  await assert.rejects(readdir(blockedBackupRoot), { code: "ENOENT" });
});

test("a dead lifecycle-lock owner is recovered before the next mutation", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-stale-lock-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  const lockRoot = path.join(installRoot, ".intranet-lifecycle.lock");
  await mkdir(lockRoot);
  await writeFile(path.join(lockRoot, "owner.json"), `${canonicalJson({
    schemaVersion: "intranet-lifecycle-lock.v1",
    command: "dead-fixture",
    pid: 2_147_483_647,
    token: "00000000-0000-4000-8000-000000000000",
  })}\n`, "utf8");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);

  const result = runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot);

  assert.equal(result.status, 0, result.stdout || result.stderr);
  assert.match(result.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  await assert.rejects(readdir(lockRoot), { code: "ENOENT" });
});

test("Platform doctor reports running only for lifecycle PID and health consistent with configuration", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-doctor-running-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  let startedPid = null;
  t.after(async () => {
    await terminateFixtureProcess(startedPid).catch(() => {});
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const started = runCli([
    "start",
    "--install-root", installRoot,
    "--port", String(port),
  ], fixtureRoot);
  assert.equal(started.status, 0, started.stdout || started.stderr);
  const state = await readJson(statePath);
  startedPid = state.pid;

  const accepted = runCli([
    "doctor",
    "--install-root", installRoot,
    "--scope", "Platform",
  ], fixtureRoot);
  assert.equal(accepted.status, 0, accepted.stdout || accepted.stderr);
  assert.match(accepted.stdout, /^READY=true$/m);
  assert.match(accepted.stdout, /^LIFECYCLE_STATE=running$/m);

  await writeFile(statePath, `${canonicalJson({ ...state, pid: 2_147_483_647 })}\n`, "utf8");
  const rejected = runCli([
    "doctor",
    "--install-root", installRoot,
    "--scope", "Platform",
  ], fixtureRoot);
  assert.equal(rejected.status, 14, rejected.stdout || rejected.stderr);
  assert.match(rejected.stdout, /^READY=false$/m);
  assert.match(rejected.stdout, /^CODE=LIFECYCLE_PLATFORM_STATE_INCONSISTENT$/m);
});

test("installing the exact current payload again is an idempotent no-op", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-reinstall-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const args = [
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ];
  const first = runCli(args, fixtureRoot);
  assert.equal(first.status, 0, first.stdout || first.stderr);
  const originalPointer = await readFile(path.join(installRoot, "current-release.json"), "utf8");

  const second = runCli(args, fixtureRoot);

  assert.equal(second.status, 0, second.stdout || second.stderr);
  assert.equal(second.stderr, "");
  assert.match(second.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
  assert.equal(await readFile(path.join(installRoot, "current-release.json"), "utf8"), originalPointer);
});

test("install recovers a verified orphan release after pointer publication failure", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-install-orphan-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const pointerPath = path.join(installRoot, "current-release.json");
  await mkdir(pointerPath, { recursive: true });
  const args = [
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ];

  const failed = runCli(args, fixtureRoot);

  assert.equal(failed.status, 14, failed.stdout || failed.stderr);
  assert.equal(failed.stderr, "");
  assert.match(failed.stdout, /^CODE=LIFECYCLE_INSTALL_POINTER_RECOVERY_REQUIRED$/m);
  assert.equal(
    await readFile(path.join(
      installRoot,
      "releases",
      fixture.releaseDigest,
      "scripts",
      "intranet-control-center.mjs",
    ), "utf8"),
    "export const fixtureServer = true;\n",
  );
  await rm(pointerPath, { recursive: true });

  const recovered = runCli(args, fixtureRoot);
  assert.equal(recovered.status, 0, recovered.stdout || recovered.stderr);
  assert.match(recovered.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.equal((await readJson(pointerPath)).releaseDigest, fixture.releaseDigest);

  const repeated = runCli(args, fixtureRoot);
  assert.equal(repeated.status, 0, repeated.stdout || repeated.stderr);
  assert.match(repeated.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
});

test("verify accepts the current release and reports installed-file drift as integrity failure", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-verify-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);

  const accepted = runCli(["verify", "--install-root", installRoot], fixtureRoot);
  assert.equal(accepted.status, 0, accepted.stdout || accepted.stderr);
  assert.match(accepted.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(accepted.stdout, /^COMMAND=verify$/m);
  await writeFile(
    path.join(
      installRoot,
      "releases",
      fixture.releaseDigest,
      "scripts",
      "intranet-control-center.mjs",
    ),
    "export const fixtureServer = false;\n",
    "utf8",
  );

  const rejected = runCli(["verify", "--install-root", installRoot], fixtureRoot);
  assert.equal(rejected.status, 12, rejected.stdout || rejected.stderr);
  assert.equal(rejected.stderr, "");
  assert.match(rejected.stdout, /^INTRANET_LIFECYCLE=FAIL$/m);
  assert.match(rejected.stdout, /^CODE=LIFECYCLE_PAYLOAD_FILE_DRIFT$/m);
});

test("verify rejects a hardlinked current-release JSON pointer", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-pointer-link-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointerPath = path.join(installRoot, "current-release.json");
  const hardlinkSource = path.join(fixtureRoot, "pointer-hardlink-source.json");
  await copyFile(pointerPath, hardlinkSource);
  await rm(pointerPath);
  await link(hardlinkSource, pointerPath);

  const result = runCli(["verify", "--install-root", installRoot], fixtureRoot);

  assert.equal(result.status, 12, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=LIFECYCLE_JSON_PATH_UNSAFE$/m);
});

test("Platform doctor rejects a hardlinked lifecycle-state JSON file", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-state-link-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  let startedPid = null;
  t.after(async () => {
    await terminateFixtureProcess(startedPid).catch(() => {});
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const started = runCli([
    "start",
    "--install-root", installRoot,
    "--port", String(port),
  ], fixtureRoot);
  assert.equal(started.status, 0, started.stdout || started.stderr);
  startedPid = (await readJson(statePath)).pid;
  const hardlinkSource = path.join(fixtureRoot, "state-hardlink-source.json");
  await copyFile(statePath, hardlinkSource);
  await rm(statePath);
  await link(hardlinkSource, statePath);

  const result = runCli([
    "doctor",
    "--install-root", installRoot,
    "--scope", "Platform",
  ], fixtureRoot);

  assert.equal(result.status, 12, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^READY=false$/m);
  assert.match(result.stdout, /^CODE=LIFECYCLE_JSON_PATH_UNSAFE$/m);
});

test("install configure start forwards only explicitly declared runtime environment references without leaking values", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-env-bridge-"));
  const declaredKeys = [
    "OPENCODE_CLI_PATH",
    "INTRANET_GENERATION_PROFILE_PATH",
    "INTRANET_TARGET_BASE_URL",
    "INTRANET_BINDING_MAC_KEY",
    "INTRANET_PROVIDER_TOKEN",
    "OPENCODE_AUTH_CONTENT",
    "INTRANET_CA_FILE",
    "HTTPS_PROXY",
  ];
  const undeclaredKeys = ["OPENAI_API_KEY", "OPENCODE_MODEL", "ALL_PROXY", "AIAUTOTEST_TARGET_BASE_URL"];
  const fixture = await createRunnablePayload(fixtureRoot, {
    environmentProbeKeys: [...declaredKeys, ...undeclaredKeys],
  });
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  t.after(async () => {
    try {
      const state = await readJson(statePath);
      await terminateFixtureProcess(state.pid);
    } catch {
      // The lifecycle may already be stopped or may have failed before spawning.
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const values = {
    OPENCODE_CLI_PATH: path.join(fixtureRoot, "declared-opencode.cmd"),
    INTRANET_GENERATION_PROFILE_PATH: path.join(fixtureRoot, "declared-generation-profile.json"),
    INTRANET_TARGET_BASE_URL: "https://declared-target.invalid/runtime-bridge",
    INTRANET_BINDING_MAC_KEY: "declared-binding-key-runtime-bridge-with-32-bytes",
    INTRANET_PROVIDER_TOKEN: "declared-provider-token-runtime-bridge",
    OPENCODE_AUTH_CONTENT: '{"fixture-provider":{"type":"api","key":"declared-opencode-auth-runtime-bridge"}}',
    INTRANET_CA_FILE: path.join(fixtureRoot, "declared-enterprise-ca.pem"),
    HTTPS_PROXY: "http://declared-proxy.invalid:9443",
    OPENAI_API_KEY: "undeclared-openai-key-must-not-cross",
    OPENCODE_MODEL: "undeclared-model-must-not-cross",
    ALL_PROXY: "http://undeclared-proxy.invalid:9555",
    AIAUTOTEST_TARGET_BASE_URL: "http://internal-runtime-key-must-not-cross.invalid",
  };
  const port = await getFreeLoopbackPort();
  const configuration = createRuntimeConfiguration({
    control: { port },
    environmentReferences: {
      openCodeCliPath: "OPENCODE_CLI_PATH",
      generationProfilePath: "INTRANET_GENERATION_PROFILE_PATH",
      targetBaseUrl: "INTRANET_TARGET_BASE_URL",
      credentialRefs: ["INTRANET_BINDING_MAC_KEY", "INTRANET_PROVIDER_TOKEN", "OPENCODE_AUTH_CONTENT"],
      caFileRef: "INTRANET_CA_FILE",
      httpsProxyRef: "HTTPS_PROXY",
      noProxyRef: null,
    },
  });
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot, configuration);

  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot, { env: { ...process.env, ...values } });
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot, { env: { ...process.env, ...values } });
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const started = runCli([
    "start",
    "--install-root", installRoot,
  ], fixtureRoot, { env: { ...process.env, ...values } });
  assert.equal(started.status, 0, started.stdout || started.stderr);

  const runtime = await (await fetch(`http://127.0.0.1:${port}/__fixture/runtime`)).json();
  assert.deepEqual(runtime.probedEnvironment, {
    OPENCODE_CLI_PATH: values.OPENCODE_CLI_PATH,
    INTRANET_GENERATION_PROFILE_PATH: values.INTRANET_GENERATION_PROFILE_PATH,
    INTRANET_TARGET_BASE_URL: values.INTRANET_TARGET_BASE_URL,
    INTRANET_BINDING_MAC_KEY: values.INTRANET_BINDING_MAC_KEY,
    INTRANET_PROVIDER_TOKEN: values.INTRANET_PROVIDER_TOKEN,
    OPENCODE_AUTH_CONTENT: values.OPENCODE_AUTH_CONTENT,
    INTRANET_CA_FILE: values.INTRANET_CA_FILE,
    HTTPS_PROXY: values.HTTPS_PROXY,
    OPENAI_API_KEY: null,
    OPENCODE_MODEL: null,
    ALL_PROXY: null,
    AIAUTOTEST_TARGET_BASE_URL: null,
  });
  for (const key of undeclaredKeys) assert.equal(runtime.environmentKeys.includes(key), false);

  const { receiptDigest } = runtimeConfigurationReceiptIdentity(configuration, fixture.releaseDigest);
  const receiptText = await readFile(path.join(
    installRoot,
    "instance",
    "config",
    "receipts",
    `${receiptDigest}.json`,
  ), "utf8");
  const observableOutput = `${installed.stdout}\n${configured.stdout}\n${started.stdout}\n${receiptText}`;
  for (const value of Object.values(values)) {
    assert.equal(observableOutput.includes(value), false);
  }
});

test("start uses simple setup without sealed environment and forwards only safe OpenCode discovery paths", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-simple-start-"));
  const safeKeys = [
    "PATH",
    "PATHEXT",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "HOME",
    "XDG_CONFIG_HOME",
    "XDG_DATA_HOME",
    "XDG_CACHE_HOME",
    "XDG_STATE_HOME",
    "OPENCODE_MODEL",
    "OPENCODE_VARIANT",
  ];
  const forbiddenKeys = [
    "OPENCODE_CLI_PATH",
    "OPENCODE_AUTH_CONTENT",
    "OPENAI_API_KEY",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "ALL_PROXY",
    "INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT",
  ];
  const fixture = await createRunnablePayload(fixtureRoot, {
    environmentProbeKeys: [...safeKeys, ...forbiddenKeys],
  });
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  t.after(async () => {
    try {
      await terminateFixtureProcess((await readJson(statePath)).pid);
    } catch {
      // The lifecycle may already be stopped or may have failed before spawning.
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const port = await getFreeLoopbackPort();
  const safeValues = {
    PATH: [path.join(fixtureRoot, "opencode-bin"), process.env.PATH || ""].join(path.delimiter),
    PATHEXT: ".COM;.EXE;.BAT;.CMD",
    USERPROFILE: path.join(fixtureRoot, "profile"),
    APPDATA: path.join(fixtureRoot, "profile", "AppData", "Roaming"),
    LOCALAPPDATA: path.join(fixtureRoot, "profile", "AppData", "Local"),
    HOME: path.join(fixtureRoot, "home"),
    XDG_CONFIG_HOME: path.join(fixtureRoot, "xdg", "config"),
    XDG_DATA_HOME: path.join(fixtureRoot, "xdg", "data"),
    XDG_CACHE_HOME: path.join(fixtureRoot, "xdg", "cache"),
    XDG_STATE_HOME: path.join(fixtureRoot, "xdg", "state"),
    OPENCODE_MODEL: "fixture-provider/fixture-model",
    OPENCODE_VARIANT: "max",
  };
  const startEnvironment = {
    ...process.env,
    ...safeValues,
    OPENCODE_CLI_PATH: path.join(fixtureRoot, "must-not-be-pinned.exe"),
    OPENCODE_AUTH_CONTENT: '{"fixture":{"type":"api","key":"must-not-cross"}}',
    OPENAI_API_KEY: "must-not-cross-openai",
    HTTP_PROXY: "http://must-not-cross-http.invalid:9080",
    HTTPS_PROXY: "http://must-not-cross.invalid:9443",
    NO_PROXY: "must-not-cross.invalid",
    ALL_PROXY: "socks5://must-not-cross-all.invalid:1080",
    INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT: "must-not-cross-marker",
  };
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot, { env: startEnvironment }).status, 0);
  const setup = runCli([
    "setup", "--install-root", installRoot, "--port", String(port),
  ], fixtureRoot, { env: startEnvironment });
  assert.equal(setup.status, 0, setup.stdout || setup.stderr);

  const started = runCli([
    "start", "--install-root", installRoot,
  ], fixtureRoot, { env: startEnvironment, omitRuntimeEnvironmentDefaults: true });

  assert.equal(started.status, 0, started.stdout || started.stderr);
  assert.equal(started.stderr, "");
  const runtime = await (await fetch(`http://127.0.0.1:${port}/__fixture/runtime`)).json();
  for (const [key, value] of Object.entries(safeValues)) {
    assert.equal(runtime.probedEnvironment[key], value, key);
  }
  for (const key of forbiddenKeys) {
    assert.equal(runtime.probedEnvironment[key], null, key);
    assert.equal(runtime.environmentKeys.includes(key), false, key);
  }
});

test("simple v4 explicitly inherits only canonical proxy environment without persisting proxy values", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-simple-proxy-"));
  const proxyKeys = ["HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY"];
  const fixture = await createRunnablePayload(fixtureRoot, {
    environmentProbeKeys: [...proxyKeys, "INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT"],
  });
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  t.after(async () => {
    try {
      await terminateFixtureProcess((await readJson(statePath)).pid);
    } catch {
      // The lifecycle may already be stopped or may have failed before spawning.
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const port = await getFreeLoopbackPort();
  const configuration = {
    schemaVersion: "intranet-runtime-config.v4",
    mode: "simple",
    control: { port },
    network: { inheritProxyEnvironment: true },
  };
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot, configuration);
  const proxyValues = {
    HTTP_PROXY: "http://fixture-user:fixture-password@proxy-http.invalid:8080",
    HTTPS_PROXY: "http://fixture-user:fixture-password@proxy-https.invalid:8443",
    NO_PROXY: "127.0.0.1,localhost,.fixture.invalid",
    ALL_PROXY: "socks5://fixture-user:fixture-password@proxy-all.invalid:1080",
  };
  const hostEnvironmentWithoutProxy = Object.fromEntries(
    Object.entries(process.env)
      .filter(([key]) => !proxyKeys.includes(key.toUpperCase())),
  );
  const suppliedProxyValues = process.platform === "win32"
    ? Object.fromEntries(Object.entries(proxyValues).map(([key, value]) => [key.toLowerCase(), value]))
    : proxyValues;
  const environment = { ...hostEnvironmentWithoutProxy, ...suppliedProxyValues };

  const installed = runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot, { env: environment });
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const configured = runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot, { env: environment });
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);

  const started = runCli([
    "start", "--install-root", installRoot,
  ], fixtureRoot, { env: environment, omitRuntimeEnvironmentDefaults: true });

  assert.equal(started.status, 0, started.stdout || started.stderr);
  const runtime = await (await fetch(`http://127.0.0.1:${port}/__fixture/runtime`)).json();
  assert.deepEqual(runtime.probedEnvironment, {
    ...proxyValues,
    INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT: "1",
  });
  const configRoot = path.join(installRoot, "instance", "config");
  const persistedText = [
    installed.stdout,
    installed.stderr,
    configured.stdout,
    configured.stderr,
    started.stdout,
    started.stderr,
    await readFile(statePath, "utf8"),
    await readFile(path.join(configRoot, "intranet-runtime.json"), "utf8"),
    ...await Promise.all((await readdir(path.join(configRoot, "receipts")))
      .map((name) => readFile(path.join(configRoot, "receipts", name), "utf8"))),
  ].join("\n");
  for (const value of Object.values(proxyValues)) assert.doesNotMatch(persistedText, new RegExp(value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"), "u"));
});

test("simple v3 remains startable and interprets proxy inheritance as disabled", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-simple-v3-proxy-"));
  const proxyKeys = ["HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY"];
  const markerKey = "INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT";
  const fixture = await createRunnablePayload(fixtureRoot, {
    environmentProbeKeys: [...proxyKeys, markerKey],
  });
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  t.after(async () => {
    try {
      await terminateFixtureProcess((await readJson(statePath)).pid);
    } catch {
      // The lifecycle may already be stopped or may have failed before spawning.
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot, {
    schemaVersion: "intranet-runtime-config.v3",
    mode: "simple",
    control: { port },
  });
  const proxyValues = {
    HTTP_PROXY: "http://v3-http.invalid:8080",
    HTTPS_PROXY: "http://v3-https.invalid:8443",
    NO_PROXY: "127.0.0.1,localhost",
    ALL_PROXY: "socks5://v3-all.invalid:1080",
    [markerKey]: "1",
  };
  const environment = { ...process.env, ...proxyValues };
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot, { env: environment }).status, 0);
  const configured = runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot, { env: environment });
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);

  const started = runCli(["start", "--install-root", installRoot], fixtureRoot, {
    env: environment,
    omitRuntimeEnvironmentDefaults: true,
  });

  assert.equal(started.status, 0, started.stdout || started.stderr);
  const runtime = await (await fetch(`http://127.0.0.1:${port}/__fixture/runtime`)).json();
  assert.deepEqual(runtime.probedEnvironment, Object.fromEntries(
    [...proxyKeys, markerKey].map((key) => [key, null]),
  ));
});

test("start reports every non-empty declared environment reference that is absent without spawning or leaking values", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-env-not-ready-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  t.after(async () => {
    try {
      await terminateFixtureProcess((await readJson(statePath)).pid);
    } catch {
      // A correct implementation rejects before creating lifecycle state.
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const port = await getFreeLoopbackPort();
  const configuration = createRuntimeConfiguration({
    control: { port },
    environmentReferences: {
      openCodeCliPath: "OPENCODE_CLI_PATH",
      generationProfilePath: "INTRANET_GENERATION_PROFILE_PATH",
      targetBaseUrl: "INTRANET_TARGET_BASE_URL",
      credentialRefs: ["INTRANET_BINDING_MAC_KEY", "INTRANET_PROVIDER_TOKEN"],
      caFileRef: "INTRANET_CA_FILE",
      httpsProxyRef: "HTTPS_PROXY",
      noProxyRef: null,
    },
  });
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot, configuration);
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  assert.equal(runCli([
    "configure", "--install-root", installRoot, "--config-file", configFile,
  ], fixtureRoot).status, 0);
  const startEnvironment = {
    ...process.env,
    ...fixtureRuntimeEnvironment,
    INTRANET_PROVIDER_TOKEN: "   ",
    INTRANET_CA_FILE: "",
  };
  delete startEnvironment.INTRANET_GENERATION_PROFILE_PATH;
  delete startEnvironment.HTTPS_PROXY;

  const rejected = runCli([
    "start", "--install-root", installRoot,
  ], fixtureRoot, { env: startEnvironment, omitRuntimeEnvironmentDefaults: true });

  assert.equal(rejected.status, 10, rejected.stdout || rejected.stderr);
  assert.equal(rejected.stderr, "");
  assert.equal(
    rejected.stdout,
    "INTRANET_LIFECYCLE=FAIL\n"
      + "COMMAND=start\n"
      + "CODE=LIFECYCLE_RUNTIME_ENVIRONMENT_NOT_READY\n"
      + "MISSING_ENVIRONMENT_REFERENCES=HTTPS_PROXY,INTRANET_CA_FILE,INTRANET_GENERATION_PROFILE_PATH,INTRANET_PROVIDER_TOKEN\n"
      + "RECOVERY_ACTION=Set each listed environment variable in this PowerShell process, then rerun the same start command.\n",
  );
  await assert.rejects(readFile(statePath), { code: "ENOENT" });
  await assert.rejects(fetch(`http://127.0.0.1:${port}/api/server/health`));
  for (const value of [
    fixtureRuntimeEnvironment.OPENCODE_CLI_PATH,
    fixtureRuntimeEnvironment.INTRANET_TARGET_BASE_URL,
    fixtureRuntimeEnvironment.INTRANET_BINDING_MAC_KEY,
  ]) {
    assert.equal(rejected.stdout.includes(value), false);
    assert.equal(rejected.stderr.includes(value), false);
  }
});

test("start removes a safe orphan PID file with no lifecycle state and starts normally", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-orphan-pid-"));
  const fixture = await createRunnablePayload(fixtureRoot, { managedPidFile: true });
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const pidPath = path.join(installRoot, "instance", ".intranet-control-center.pid");
  let startedPid = null;
  t.after(async () => {
    if (startedPid !== null) {
      const stopped = runCli(["stop", "--install-root", installRoot], fixtureRoot);
      if (stopped.status !== 0) await terminateFixtureProcess(startedPid).catch(() => {});
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const installed = runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const port = await getFreeLoopbackPort();
  const setup = runCli([
    "setup", "--install-root", installRoot, "--port", String(port),
  ], fixtureRoot);
  assert.equal(setup.status, 0, setup.stdout || setup.stderr);
  const departed = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
    windowsHide: true,
  });
  assert.equal(Number.isInteger(departed.pid) && departed.pid > 0, true);
  await terminateFixtureProcess(departed.pid);
  await writeFile(pidPath, String(departed.pid), "utf8");

  const modelFreeEnvironment = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key.toUpperCase() !== "OPENCODE_MODEL"),
  );
  const started = runCli(["start", "--install-root", installRoot], fixtureRoot, {
    env: modelFreeEnvironment,
    omitRuntimeEnvironmentDefaults: true,
  });

  assert.equal(started.status, 0, started.stdout || started.stderr);
  assert.match(started.stdout, /^OPENCODE_MODEL_CONFIGURED=false$/m);
  const state = await readJson(statePath);
  startedPid = state.pid;
  assert.equal(state.openCodeModelConfigured, false);
  assert.notEqual(startedPid, departed.pid);
  assert.equal(await readFile(pidPath, "utf8"), String(startedPid));
});

test("start recovers both stale lifecycle state and its safe PID file after forced termination", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-forced-stop-pid-"));
  const fixture = await createRunnablePayload(fixtureRoot, { managedPidFile: true });
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const pidPath = path.join(installRoot, "instance", ".intranet-control-center.pid");
  let startedPid = null;
  t.after(async () => {
    if (startedPid !== null) {
      const stopped = runCli(["stop", "--install-root", installRoot], fixtureRoot);
      if (stopped.status !== 0) await terminateFixtureProcess(startedPid).catch(() => {});
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  const port = await getFreeLoopbackPort();
  assert.equal(runCli([
    "setup", "--install-root", installRoot, "--port", String(port),
  ], fixtureRoot).status, 0);
  const first = runCli(["start", "--install-root", installRoot], fixtureRoot);
  assert.equal(first.status, 0, first.stdout || first.stderr);
  const staleState = await readJson(statePath);
  await terminateFixtureProcess(staleState.pid);
  assert.equal(await readFile(pidPath, "utf8"), String(staleState.pid));

  const restarted = runCli(["start", "--install-root", installRoot], fixtureRoot);

  assert.equal(restarted.status, 0, restarted.stdout || restarted.stderr);
  const recoveredState = await readJson(statePath);
  startedPid = recoveredState.pid;
  assert.notEqual(recoveredState.pid, staleState.pid);
  assert.equal(await readFile(pidPath, "utf8"), String(recoveredState.pid));
});

test("start fails closed without deleting or killing a PID file owned by a live unrelated process", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-live-orphan-pid-"));
  const fixture = await createRunnablePayload(fixtureRoot, { managedPidFile: true });
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const pidPath = path.join(installRoot, "instance", ".intranet-control-center.pid");
  const unrelated = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
    windowsHide: true,
  });
  t.after(async () => {
    try {
      const state = await readJson(statePath);
      await terminateFixtureProcess(state.pid);
    } catch {
      // A correct rejection does not spawn the managed service.
    }
    await terminateFixtureProcess(unrelated.pid).catch(() => {});
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  assert.equal(Number.isInteger(unrelated.pid) && unrelated.pid > 0, true);
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  const port = await getFreeLoopbackPort();
  assert.equal(runCli([
    "setup", "--install-root", installRoot, "--port", String(port),
  ], fixtureRoot).status, 0);
  await writeFile(pidPath, String(unrelated.pid), "utf8");

  const rejected = runCli(["start", "--install-root", installRoot], fixtureRoot);

  assert.equal(rejected.status, 14, rejected.stdout || rejected.stderr);
  assert.match(rejected.stdout, /^CODE=LIFECYCLE_PID_FILE_RECOVERY_REQUIRED$/m);
  assert.doesNotThrow(() => process.kill(unrelated.pid, 0));
  assert.equal(await readFile(pidPath, "utf8"), String(unrelated.pid));
  await assert.rejects(readFile(statePath), { code: "ENOENT" });
});

test("start preserves a stale PID file when the configured port already serves the same instance identity", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-hidden-owned-service-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const pidPath = path.join(installRoot, "instance", ".intranet-control-center.pid");
  let ownedPid = null;
  t.after(async () => {
    if (ownedPid !== null) await terminateFixtureProcess(ownedPid).catch(() => {});
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  const port = await getFreeLoopbackPort();
  assert.equal(runCli([
    "setup", "--install-root", installRoot, "--port", String(port),
  ], fixtureRoot).status, 0);
  const first = runCli(["start", "--install-root", installRoot], fixtureRoot);
  assert.equal(first.status, 0, first.stdout || first.stderr);
  ownedPid = (await readJson(statePath)).pid;
  await rm(statePath);
  const departed = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
    windowsHide: true,
  });
  await terminateFixtureProcess(departed.pid);
  await writeFile(pidPath, String(departed.pid), "utf8");

  const rejected = runCli(["start", "--install-root", installRoot], fixtureRoot);

  assert.equal(rejected.status, 14, rejected.stdout || rejected.stderr);
  assert.match(rejected.stdout, /^CODE=LIFECYCLE_PID_FILE_RECOVERY_REQUIRED$/m);
  assert.equal(await readFile(pidPath, "utf8"), String(departed.pid));
  assert.doesNotThrow(() => process.kill(ownedPid, 0));
  const health = await (await fetch(`http://127.0.0.1:${port}/api/server/health`)).json();
  assert.equal(health.pid, ownedPid);
});

test("start fails closed and preserves stale state when the PID file is absent but the configured port serves the same identity", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-hidden-owned-service-no-pid-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const pidPath = path.join(installRoot, "instance", ".intranet-control-center.pid");
  let ownedPid = null;
  t.after(async () => {
    if (ownedPid !== null) await terminateFixtureProcess(ownedPid).catch(() => {});
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  const port = await getFreeLoopbackPort();
  assert.equal(runCli([
    "setup", "--install-root", installRoot, "--port", String(port),
  ], fixtureRoot).status, 0);
  const first = runCli(["start", "--install-root", installRoot], fixtureRoot);
  assert.equal(first.status, 0, first.stdout || first.stderr);
  const runningState = await readJson(statePath);
  ownedPid = runningState.pid;
  const departed = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
    windowsHide: true,
  });
  await terminateFixtureProcess(departed.pid);
  const staleState = { ...runningState, pid: departed.pid };
  await writeFile(statePath, `${canonicalJson(staleState)}\n`, "utf8");
  await assert.rejects(readFile(pidPath), { code: "ENOENT" });

  const rejected = runCli(["start", "--install-root", installRoot], fixtureRoot);

  assert.equal(rejected.status, 14, rejected.stdout || rejected.stderr);
  assert.match(rejected.stdout, /^CODE=LIFECYCLE_PID_FILE_RECOVERY_REQUIRED$/m);
  assert.deepEqual(await readJson(statePath), staleState);
  assert.doesNotThrow(() => process.kill(ownedPid, 0));
  const health = await (await fetch(`http://127.0.0.1:${port}/api/server/health`)).json();
  assert.equal(health.pid, ownedPid);
});

test("start fails closed without deleting a PID path replacement introduced after validation", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-pid-rebind-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const pidPath = path.join(installRoot, "instance", ".intranet-control-center.pid");
  t.after(async () => {
    try {
      await terminateFixtureProcess((await readJson(statePath)).pid);
    } catch {
      // A correct rejection does not spawn the managed service.
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  const port = await getFreeLoopbackPort();
  assert.equal(runCli([
    "setup", "--install-root", installRoot, "--port", String(port),
  ], fixtureRoot).status, 0);
  const departed = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
    windowsHide: true,
  });
  await terminateFixtureProcess(departed.pid);
  await writeFile(pidPath, String(departed.pid), "utf8");

  const rejected = runCli(["start", "--install-root", installRoot], fixtureRoot, {
    env: {
      ...process.env,
      INTRANET_LIFECYCLE_FAULT_POINT: "managed-pid-rebind-before-quarantine",
    },
  });

  assert.equal(rejected.status, 14, rejected.stdout || rejected.stderr);
  assert.match(rejected.stdout, /^CODE=LIFECYCLE_PID_FILE_RECOVERY_REQUIRED$/m);
  assert.equal(await readFile(pidPath, "utf8"), String(process.pid));
  assert.doesNotThrow(() => process.kill(process.pid, 0));
  await assert.rejects(readFile(statePath), { code: "ENOENT" });
});

test("start fails closed without deleting an unsafe hardlinked PID file", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-unsafe-pid-"));
  const fixture = await createRunnablePayload(fixtureRoot, { managedPidFile: true });
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const instanceRoot = path.join(installRoot, "instance");
  const pidPath = path.join(instanceRoot, ".intranet-control-center.pid");
  const sourcePath = path.join(instanceRoot, "pid-source.txt");
  t.after(async () => {
    try {
      await terminateFixtureProcess((await readJson(statePath)).pid);
    } catch {
      // A correct rejection does not spawn the managed service.
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  const port = await getFreeLoopbackPort();
  assert.equal(runCli([
    "setup", "--install-root", installRoot, "--port", String(port),
  ], fixtureRoot).status, 0);
  await writeFile(sourcePath, "2147483647", "utf8");
  await link(sourcePath, pidPath);

  const rejected = runCli(["start", "--install-root", installRoot], fixtureRoot);

  assert.equal(rejected.status, 14, rejected.stdout || rejected.stderr);
  assert.match(rejected.stdout, /^CODE=LIFECYCLE_PID_FILE_RECOVERY_REQUIRED$/m);
  assert.equal((await lstat(pidPath)).nlink, 2);
  assert.equal(await readFile(pidPath, "utf8"), "2147483647");
  await assert.rejects(readFile(statePath), { code: "ENOENT" });
});

test("start uses the installed bundled Node, exact loopback identity, and is idempotent", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-start-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  t.after(async () => {
    try {
      const state = await readJson(statePath);
      await terminateFixtureProcess(state.pid);
    } catch {
      // The lifecycle may already be stopped or may have failed before spawning.
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({
      control: { port },
      environmentReferences: {
        ...createRuntimeConfiguration().environmentReferences,
        credentialRefs: ["INTRANET_BINDING_MAC_KEY"],
        caFileRef: null,
        httpsProxyRef: null,
        noProxyRef: null,
      },
    }),
  );
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const args = ["start", "--install-root", installRoot];
  const hostileEnvironment = {
    ...process.env,
    OPENCODE_MODEL: "must-not-reach-server",
    OPENAI_API_KEY: "must-not-reach-server",
    HTTP_PROXY: "http://192.0.2.1:9",
    HTTPS_PROXY: "http://192.0.2.1:9",
  };

  const first = runCli(args, fixtureRoot, { env: hostileEnvironment });

  assert.equal(first.status, 0, first.stdout || first.stderr);
  assert.equal(first.stderr, "");
  assert.match(first.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(first.stdout, /^COMMAND=start$/m);
  assert.match(first.stdout, /^OPENCODE_MODEL_CONFIGURED=true$/m);
  assert.doesNotMatch(first.stdout, /must-not-reach-server/u);
  const firstState = await readJson(statePath);
  assert.equal(firstState.schemaVersion, "intranet-lifecycle-state.v1");
  assert.equal(firstState.status, "running");
  assert.equal(firstState.releaseDigest, fixture.releaseDigest);
  assert.equal(firstState.releaseId, `${fixture.payloadManifest.product.id}@${fixture.payloadManifest.product.version}`);
  assert.match(firstState.instanceId, /^[a-f0-9]{64}$/u);
  assert.equal(firstState.host, "127.0.0.1");
  assert.equal(firstState.port, port);
  assert.equal(firstState.openCodeModelConfigured, true);
  assert.doesNotMatch(await readFile(statePath, "utf8"), /must-not-reach-server/u);
  const health = await (await fetch(`http://127.0.0.1:${port}/api/server/health`)).json();
  assert.deepEqual(Object.keys(health).sort(), [
    "instanceId",
    "ok",
    "pid",
    "releaseDigest",
    "releaseId",
    "schemaVersion",
    "stopping",
  ]);
  assert.equal(health.schemaVersion, "intranet-server-health.v1");
  assert.equal(health.ok, true);
  assert.equal(health.releaseId, firstState.releaseId);
  assert.equal(health.releaseDigest, fixture.releaseDigest);
  assert.equal(health.instanceId, firstState.instanceId);
  assert.equal(health.pid, firstState.pid);
  assert.equal(health.stopping, false);
  const runtime = await (await fetch(`http://127.0.0.1:${port}/__fixture/runtime`)).json();
  assert.equal(
    path.toNamespacedPath(path.resolve(runtime.runtimeNodePath)),
    path.toNamespacedPath(path.resolve(
      installRoot,
      "releases",
      fixture.releaseDigest,
      "runtime",
      "node",
      "node.exe",
    )),
  );
  assert.deepEqual(runtime.forbiddenEnvironment, ["OPENCODE_CLI_PATH"]);
  assert.equal(path.resolve(runtime.playwrightBrowsersPath), path.resolve(
    installRoot,
    "releases",
    fixture.releaseDigest,
    "runtime",
    "playwright-browsers",
  ));
  assert.equal(path.resolve(runtime.configuredNodePath), path.resolve(
    installRoot,
    "releases",
    fixture.releaseDigest,
    "runtime",
    "node",
    "node.exe",
  ));
  assert.equal(path.resolve(runtime.configuredPlaywrightCliPath), path.resolve(
    installRoot,
    "releases",
    fixture.releaseDigest,
    "node_modules",
    "@playwright",
    "test",
    "cli.js",
  ));

  const second = runCli(args, fixtureRoot, { env: hostileEnvironment });

  assert.equal(second.status, 0, second.stdout || second.stderr);
  assert.equal(second.stderr, "");
  assert.match(second.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
  assert.match(second.stdout, /^OPENCODE_MODEL_CONFIGURED=true$/m);
  assert.equal((await readJson(statePath)).pid, firstState.pid);
});

test("start reports unknown for a running legacy lifecycle state that lacks model configuration status", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-legacy-model-state-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  let startedPid = null;
  t.after(async () => {
    if (startedPid !== null) {
      const stopped = runCli(["stop", "--install-root", installRoot], fixtureRoot);
      if (stopped.status !== 0) await terminateFixtureProcess(startedPid).catch(() => {});
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  const port = await getFreeLoopbackPort();
  assert.equal(runCli([
    "setup", "--install-root", installRoot, "--port", String(port),
  ], fixtureRoot).status, 0);
  const first = runCli(["start", "--install-root", installRoot], fixtureRoot, {
    env: { ...process.env, OPENCODE_MODEL: "fixture-provider/private-model-value" },
  });
  assert.equal(first.status, 0, first.stdout || first.stderr);
  const legacyState = await readJson(statePath);
  startedPid = legacyState.pid;
  delete legacyState.openCodeModelConfigured;
  await writeFile(statePath, `${canonicalJson(legacyState)}\n`, "utf8");

  const repeated = runCli(["start", "--install-root", installRoot], fixtureRoot, {
    env: { ...process.env, OPENCODE_MODEL: "different-private-model-value" },
  });

  assert.equal(repeated.status, 0, repeated.stdout || repeated.stderr);
  assert.match(repeated.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
  assert.match(repeated.stdout, /^OPENCODE_MODEL_CONFIGURED=unknown$/m);
  assert.doesNotMatch(repeated.stdout, /private-model-value/u);
  assert.equal(Number(outputValue(repeated.stdout, "PID")), startedPid);
});

test("start launches the installed bundled Node when its Windows path exceeds MAX_PATH", {
  skip: process.platform !== "win32",
}, async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-start-long-path-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  let installLeaf = "install";
  while (path.join(
    fixtureRoot,
    installLeaf,
    "releases",
    fixture.releaseDigest,
    "runtime",
    "node",
    "node.exe",
  ).length <= 280) {
    installLeaf += "x";
  }
  const installRoot = path.join(fixtureRoot, installLeaf);
  const statePath = path.join(installRoot, "lifecycle-state.json");
  let startedPid = null;
  t.after(async () => {
    if (startedPid !== null) {
      const stopped = runCli(["stop", "--install-root", installRoot], fixtureRoot);
      if (stopped.status !== 0) {
        try {
          await terminateFixtureProcess(startedPid);
        } catch {
          // A successful stop or failed start may already have closed the process.
        }
      }
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });

  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const runtimeNodePath = path.join(
    installRoot,
    "releases",
    fixture.releaseDigest,
    "runtime",
    "node",
    "node.exe",
  );
  assert.ok(runtimeNodePath.length > 260);
  assert.equal((await lstat(path.toNamespacedPath(runtimeNodePath))).isFile(), true);

  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);

  const started = runCli([
    "start",
    "--install-root", installRoot,
  ], fixtureRoot);

  assert.equal(started.status, 0, started.stdout || started.stderr);
  assert.equal(started.stderr, "");
  assert.match(started.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  const state = await readJson(statePath);
  startedPid = state.pid;
  const health = await (await fetch(`http://127.0.0.1:${port}/api/server/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.releaseDigest, fixture.releaseDigest);
  assert.equal(health.pid, startedPid);

  const stopped = runCli(["stop", "--install-root", installRoot], fixtureRoot);
  assert.equal(stopped.status, 0, stopped.stdout || stopped.stderr);
  assert.match(stopped.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  startedPid = null;
});

test("start rejects an explicit port that differs from the bound runtime configuration", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-start-port-conflict-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  t.after(async () => {
    try {
      await terminateFixtureProcess((await readJson(statePath)).pid);
    } catch {
      // A correct implementation rejects before spawning.
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const configuredPort = await getFreeLoopbackPort();
  const conflictingPort = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port: configuredPort } }),
  );
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);

  const result = runCli([
    "start",
    "--install-root", installRoot,
    "--port", String(conflictingPort),
  ], fixtureRoot);

  assert.equal(result.status, 2, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=LIFECYCLE_START_PORT_CONFLICT$/m);
  await assert.rejects(readFile(statePath), { code: "ENOENT" });
});

test("stop terminates only the identity-verified service and repeated stop is a no-op", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-stop-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  let startedPid = null;
  t.after(async () => {
    if (startedPid) {
      try {
        await terminateFixtureProcess(startedPid);
      } catch {
        // The stop behavior should already have terminated the fixture.
      }
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const started = runCli([
    "start",
    "--install-root", installRoot,
    "--port", String(port),
  ], fixtureRoot);
  assert.equal(started.status, 0, started.stdout || started.stderr);
  startedPid = (await readJson(statePath)).pid;

  const first = runCli(["stop", "--install-root", installRoot], fixtureRoot);

  assert.equal(first.status, 0, first.stdout || first.stderr);
  assert.equal(first.stderr, "");
  assert.match(first.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(first.stdout, /^COMMAND=stop$/m);
  assert.throws(() => process.kill(startedPid, 0), { code: "ESRCH" });
  await assert.rejects(readFile(statePath), { code: "ENOENT" });

  const second = runCli(["stop", "--install-root", installRoot], fixtureRoot);

  assert.equal(second.status, 0, second.stdout || second.stderr);
  assert.equal(second.stderr, "");
  assert.match(second.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
});

test("install refuses to switch the current release while an owned service is running", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-running-install-"));
  const initial = await createRunnablePayload(path.join(fixtureRoot, "initial"), {
    version: "0.1.0-fixture.1",
  });
  const replacement = await createPayload(path.join(fixtureRoot, "replacement"), {
    version: "0.1.0-fixture.2",
  });
  assert.notEqual(initial.releaseDigest, replacement.releaseDigest);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  let startedPid = null;
  t.after(async () => {
    if (startedPid) {
      try {
        await terminateFixtureProcess(startedPid);
      } catch {
        // The fixture process may already have exited.
      }
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const installed = runCli([
    "install",
    "--payload-root", initial.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const started = runCli([
    "start",
    "--install-root", installRoot,
    "--port", String(port),
  ], fixtureRoot);
  assert.equal(started.status, 0, started.stdout || started.stderr);
  startedPid = (await readJson(statePath)).pid;
  const originalPointer = await readFile(path.join(installRoot, "current-release.json"), "utf8");

  const rejected = runCli([
    "install",
    "--payload-root", replacement.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);

  assert.equal(rejected.status, 11, rejected.stdout || rejected.stderr);
  assert.equal(rejected.stderr, "");
  assert.match(rejected.stdout, /^CODE=LIFECYCLE_RUNNING_RELEASE_CONFLICT$/m);
  assert.equal(await readFile(path.join(installRoot, "current-release.json"), "utf8"), originalPointer);

  const stopped = runCli(["stop", "--install-root", installRoot], fixtureRoot);
  assert.equal(stopped.status, 0, stopped.stdout || stopped.stderr);
  startedPid = null;
});

test("the model-off lifecycle fixture preserves the rc32-to-carrier seven-step compatibility plan", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-dispatcher-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const dispatcherTracePath = path.join(fixtureRoot, "dispatcher-trace.txt");
  const baseline = await createDispatcherPayload(path.join(fixtureRoot, "baseline"), {
    version: "0.1.0-rc.32",
    dispatcherBytes: await createDispatcherIdentityBytes("baseline"),
  });
  const candidate = await createDispatcherPayload(path.join(fixtureRoot, "candidate"), {
    version: "0.1.0-rc.39",
    dispatcherBytes: await createDispatcherIdentityBytes("candidate"),
    additionalFiles: [
      {
        path: "release/build-identity.txt",
        bytes: Buffer.from("candidate\n", "utf8"),
        sourceId: "build-identity",
        role: "operator-doc",
      },
      {
        path: "config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex",
        bytes: await readFile(path.join(
          productRoot,
          "config",
          "intranet-opencode",
          "bin",
          "intranet-windows-job-runner.exe.hex",
        )),
        sourceId: "asset-windows-job-runner-carrier",
        role: "product-asset",
      },
    ],
  });
  const longInstallParent = path.join(
    fixtureRoot,
    `long-install-parent-${"a".repeat(120)}`,
  );
  await mkdir(longInstallParent);
  const installRoot = path.join(longInstallParent, "install-fresh");
  const receiptPath = path.join(fixtureRoot, "offline-transition-receipt.json");
  const result = runOfflineTransitionCli([
    "run",
    "--baseline-payload-root", baseline.payloadRoot,
    "--baseline-release-digest", baseline.releaseDigest,
    "--candidate-payload-root", candidate.payloadRoot,
    "--candidate-release-digest", candidate.releaseDigest,
    "--install-root", installRoot,
    "--minimum-installed-dispatcher-path-length", "261",
    "--receipt", receiptPath,
  ], fixtureRoot, {
    env: {
      ...process.env,
      INTRANET_TRANSITION_DISPATCHER_TRACE: dispatcherTracePath,
    },
  });

  assert.equal(result.status, 0, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  const summary = JSON.parse(result.stdout);
  assert.deepEqual(JSON.parse(await readFile(receiptPath, "utf8")), summary);
  assert.equal(summary.schemaVersion, "intranet-offline-lifecycle-transitions.v1");
  assert.equal(summary.result, "PASS");
  assert.equal(summary.runnerSha256, sha256(await readFile(offlineTransitionCliPath)));
  assert.equal(summary.dispatcherExecutionMode, "payload-dispatcher-only");
  assert.deepEqual(summary.steps.map(({ id, outcome }) => ({ id, outcome })), [
    { id: "install-baseline-pass", outcome: "PASS" },
    { id: "install-baseline-noop", outcome: "NOOP" },
    { id: "install-candidate-pass", outcome: "PASS" },
    { id: "rollback-candidate-to-baseline-pass", outcome: "PASS" },
    { id: "rollback-baseline-noop", outcome: "NOOP" },
    { id: "rollback-baseline-to-candidate-pass", outcome: "PASS" },
    { id: "rollback-candidate-noop", outcome: "NOOP" },
  ]);
  assert.deepEqual(summary.steps.map(({ id, executor }) => ({ id, executor })), [
    { id: "install-baseline-pass", executor: "baseline" },
    { id: "install-baseline-noop", executor: "baseline" },
    { id: "install-candidate-pass", executor: "candidate" },
    { id: "rollback-candidate-to-baseline-pass", executor: "candidate" },
    { id: "rollback-baseline-noop", executor: "baseline" },
    { id: "rollback-baseline-to-candidate-pass", executor: "baseline" },
    { id: "rollback-candidate-noop", executor: "candidate" },
  ]);
  assert.deepEqual(
    summary.installedReleaseDigests,
    [baseline.releaseDigest, candidate.releaseDigest].sort(),
  );
  await assert.rejects(
    readFile(path.join(
      baseline.payloadRoot,
      "config",
      "intranet-opencode",
      "bin",
      "intranet-windows-job-runner.exe.hex",
    )),
    { code: "ENOENT" },
  );
  const candidateManifest = await readJson(path.join(
    candidate.payloadRoot,
    "release",
    "payload-manifest.json",
  ));
  assert.deepEqual(
    candidateManifest.files.filter(({ sourceId }) => (
      sourceId === "asset-windows-job-runner-carrier"
    )).map(({ path, role }) => ({ path, role })),
    [{
      path: "config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex",
      role: "product-asset",
    }],
  );
  assert.deepEqual(
    (await readFile(dispatcherTracePath, "utf8")).trim().split(/\r?\n/u),
    [
      "baseline|install",
      "baseline|verify",
      "baseline|install",
      "baseline|verify",
      "candidate|install",
      "candidate|verify",
      "candidate|rollback",
      "baseline|verify",
      "baseline|rollback",
      "baseline|verify",
      "baseline|rollback",
      "candidate|verify",
      "candidate|rollback",
      "candidate|verify",
    ],
  );
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  assert.equal(pointer.releaseDigest, candidate.releaseDigest);
  for (const [name, release] of Object.entries({ baseline, candidate })) {
    const evidence = summary[name].installedDispatcher;
    assert.equal(
      summary[name].payloadManifestSha256,
      sha256(await readFile(path.join(release.payloadRoot, "release", "payload-manifest.json"))),
      name,
    );
    assert.equal(
      summary[name].payloadDispatcherSha256,
      sha256(await readFile(path.join(release.payloadRoot, "release", "AIAutoTest.ps1"))),
      name,
    );
    assert.ok(evidence.pathLength > 260, `${name}: ${evidence.pathLength}`);
    const namespacedDispatcher = path.toNamespacedPath(evidence.path);
    const stats = await lstat(namespacedDispatcher);
    assert.equal(stats.isFile(), true, name);
    assert.equal(stats.isSymbolicLink(), false, name);
    assert.equal(
      sha256(await readFile(namespacedDispatcher)),
      sha256(await readFile(path.join(release.payloadRoot, "release", "AIAutoTest.ps1"))),
      name,
    );
  }
});

test("the canonical offline runner atomically records a safe failure before lifecycle mutation", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-transition-failure-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const baseline = await createDispatcherPayload(path.join(fixtureRoot, "baseline"), {
    version: "0.1.0-rc.8",
  });
  const candidate = await createDispatcherPayload(path.join(fixtureRoot, "candidate"), {
    version: "0.1.0-rc.13",
  });
  const installRoot = path.join(fixtureRoot, "install-must-not-exist");
  const receiptPath = path.join(fixtureRoot, "offline-transition-failure.json");

  const result = runOfflineTransitionCli([
    "run",
    "--baseline-payload-root", baseline.payloadRoot,
    "--baseline-release-digest", baseline.releaseDigest,
    "--candidate-payload-root", candidate.payloadRoot,
    "--candidate-release-digest", "not-a-release-digest",
    "--install-root", installRoot,
    "--minimum-installed-dispatcher-path-length", "261",
    "--receipt", receiptPath,
  ], fixtureRoot);

  assert.equal(result.status, 1, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  const failure = JSON.parse(result.stdout);
  assert.deepEqual(failure, {
    schemaVersion: "intranet-offline-lifecycle-transitions.v1",
    result: "FAIL",
    code: "OFFLINE_TRANSITION_RELEASE_DIGEST_INVALID",
    detail: "candidate",
    childCode: null,
    receiptPath,
  });
  assert.deepEqual(JSON.parse(await readFile(receiptPath, "utf8")), failure);
  await assert.rejects(readFile(path.join(installRoot, "current-release.json")), { code: "ENOENT" });
});

test("the canonical offline runner rejects every unsafe receipt destination before lifecycle mutation", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-transition-receipt-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const baseline = await createDispatcherPayload(path.join(fixtureRoot, "baseline"), {
    version: "0.1.0-rc.8",
  });
  const candidate = await createDispatcherPayload(path.join(fixtureRoot, "candidate"), {
    version: "0.1.0-rc.13",
  });
  const longInstallParent = path.join(fixtureRoot, `long-install-parent-${"r".repeat(120)}`);
  await mkdir(longInstallParent);
  const existingReceiptPath = path.join(fixtureRoot, "existing-receipt.json");
  await writeFile(existingReceiptPath, "existing receipt must be preserved\n", "utf8");
  const cases = [
    {
      name: "inside-baseline-input",
      receiptPath: path.join(baseline.payloadRoot, "unsafe-receipt.json"),
      expectedCode: "OFFLINE_TRANSITION_RECEIPT_OVERLAP",
      expectedReceipt: null,
    },
    {
      name: "inside-candidate-input",
      receiptPath: path.join(candidate.payloadRoot, "unsafe-receipt.json"),
      expectedCode: "OFFLINE_TRANSITION_RECEIPT_OVERLAP",
      expectedReceipt: null,
    },
    {
      name: "equal-to-install-root",
      receiptPath: null,
      expectedCode: "OFFLINE_TRANSITION_RECEIPT_OVERLAP",
      expectedReceipt: null,
    },
    {
      name: "relative",
      receiptPath: "relative-receipt.json",
      expectedCode: "OFFLINE_TRANSITION_RECEIPT_INVALID",
      expectedReceipt: null,
    },
    {
      name: "missing-parent",
      receiptPath: path.join(fixtureRoot, "missing-parent", "receipt.json"),
      expectedCode: "OFFLINE_TRANSITION_RECEIPT_INVALID",
      expectedReceipt: null,
    },
    {
      name: "already-exists",
      receiptPath: existingReceiptPath,
      expectedCode: "OFFLINE_TRANSITION_RECEIPT_NOT_FRESH",
      expectedReceipt: "existing receipt must be preserved\n",
    },
  ];

  for (const receiptCase of cases) {
    const installRoot = path.join(longInstallParent, `install-${receiptCase.name}`);
    const receiptPath = receiptCase.receiptPath ?? installRoot;
    const result = runOfflineTransitionCli([
      "run",
      "--baseline-payload-root", baseline.payloadRoot,
      "--baseline-release-digest", baseline.releaseDigest,
      "--candidate-payload-root", candidate.payloadRoot,
      "--candidate-release-digest", candidate.releaseDigest,
      "--install-root", installRoot,
      "--minimum-installed-dispatcher-path-length", "261",
      "--receipt", receiptPath,
    ], fixtureRoot);

    assert.equal(result.status, 1, `${receiptCase.name}: ${result.stdout || result.stderr}`);
    assert.equal(result.stderr, "", receiptCase.name);
    assert.equal(JSON.parse(result.stdout).code, receiptCase.expectedCode, receiptCase.name);
    await assert.rejects(
      readFile(path.join(installRoot, "current-release.json")),
      { code: "ENOENT" },
      receiptCase.name,
    );
    if (receiptCase.expectedReceipt === null) {
      const absoluteReceiptPath = path.isAbsolute(receiptPath)
        ? receiptPath
        : path.join(fixtureRoot, receiptPath);
      await assert.rejects(readFile(absoluteReceiptPath), { code: "ENOENT" }, receiptCase.name);
    } else {
      assert.equal(
        await readFile(receiptPath, "utf8"),
        receiptCase.expectedReceipt,
        receiptCase.name,
      );
    }
  }
});

test("the canonical offline runner rejects non-disjoint physical root topology before lifecycle mutation", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-transition-topology-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const baseline = await createDispatcherPayload(path.join(fixtureRoot, "baseline"), {
    version: "0.1.0-rc.8",
    dispatcherBytes: await createDispatcherIdentityBytes("baseline"),
  });
  const candidate = await createDispatcherPayload(path.join(fixtureRoot, "candidate"), {
    version: "0.1.0-rc.13",
    dispatcherBytes: await createDispatcherIdentityBytes("candidate"),
  });
  const nestedBaseline = await createDispatcherPayload(path.join(fixtureRoot, "nested-baseline"), {
    version: "0.1.0-rc.8-nested",
    dispatcherBytes: await createDispatcherIdentityBytes("nested-baseline"),
  });
  const nestedCandidate = await createDispatcherPayload(
    path.join(nestedBaseline.payloadRoot, "candidate-child"),
    {
      version: "0.1.0-rc.13-nested",
      dispatcherBytes: await createDispatcherIdentityBytes("nested-candidate"),
    },
  );
  const installJunction = path.join(fixtureRoot, "install-junction-into-baseline");
  await symlink(baseline.payloadRoot, installJunction, "junction");
  const cases = [
    {
      name: "same-payload-root",
      baseline,
      candidate: { ...baseline, releaseDigest: "f".repeat(64) },
      installRoot: path.join(fixtureRoot, "same-root-install"),
      expectedDetail: "baseline:candidate",
    },
    {
      name: "candidate-nested-in-baseline",
      baseline: nestedBaseline,
      candidate: nestedCandidate,
      installRoot: path.join(fixtureRoot, "nested-root-install"),
      expectedDetail: "baseline:candidate",
    },
    {
      name: "install-nested-in-baseline",
      baseline,
      candidate,
      installRoot: path.join(baseline.payloadRoot, "install-must-not-be-created"),
      expectedDetail: "baseline:install",
    },
    {
      name: "install-junction-into-baseline",
      baseline,
      candidate,
      installRoot: path.join(installJunction, "install-must-not-be-created"),
      expectedDetail: "baseline:install",
    },
  ];

  for (const topologyCase of cases) {
    const receiptPath = path.join(fixtureRoot, `${topologyCase.name}-receipt.json`);
    const dispatcherTracePath = path.join(fixtureRoot, `${topologyCase.name}-trace.txt`);
    const result = runOfflineTransitionCli([
      "run",
      "--baseline-payload-root", topologyCase.baseline.payloadRoot,
      "--baseline-release-digest", topologyCase.baseline.releaseDigest,
      "--candidate-payload-root", topologyCase.candidate.payloadRoot,
      "--candidate-release-digest", topologyCase.candidate.releaseDigest,
      "--install-root", topologyCase.installRoot,
      "--minimum-installed-dispatcher-path-length", "261",
      "--receipt", receiptPath,
    ], fixtureRoot, {
      env: {
        ...process.env,
        INTRANET_TRANSITION_DISPATCHER_TRACE: dispatcherTracePath,
      },
    });

    assert.equal(result.status, 1, `${topologyCase.name}: ${result.stdout || result.stderr}`);
    assert.equal(result.stderr, "", topologyCase.name);
    const failure = JSON.parse(result.stdout);
    assert.equal(failure.code, "OFFLINE_TRANSITION_TOPOLOGY_OVERLAP", topologyCase.name);
    assert.equal(failure.detail, topologyCase.expectedDetail, topologyCase.name);
    assert.deepEqual(JSON.parse(await readFile(receiptPath, "utf8")), failure, topologyCase.name);
    await assert.rejects(readFile(dispatcherTracePath), { code: "ENOENT" }, topologyCase.name);
    await assert.rejects(
      readFile(path.join(topologyCase.installRoot, "current-release.json")),
      { code: "ENOENT" },
      topologyCase.name,
    );
  }
});

test("the canonical offline runner rejects an extra installed release from its final inventory", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-transition-inventory-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const dispatcherTracePath = path.join(fixtureRoot, "dispatcher-trace.txt");
  const extraReleaseDigest = "e".repeat(64);
  const baseline = await createDispatcherPayload(path.join(fixtureRoot, "baseline"), {
    version: "0.1.0-rc.8",
    dispatcherBytes: await createDispatcherIdentityBytes("baseline"),
  });
  const candidate = await createDispatcherPayload(path.join(fixtureRoot, "candidate"), {
    version: "0.1.0-rc.13",
    dispatcherBytes: await createDispatcherIdentityBytes(
      "candidate",
      `if ($selectedCommand -ceq "rollback") {\r\n`
        + `    $extraReleasePath = [System.IO.Path]::Combine(`
        + `$InstallRoot, "releases", "${extraReleaseDigest}")\r\n`
        + `    & $runtimeNode "-e" `
        + `"require('node:fs').mkdirSync(process.argv[1], { recursive: true });" `
        + `$extraReleasePath\r\n`
        + `}`,
    ),
  });
  assert.notEqual(extraReleaseDigest, baseline.releaseDigest);
  assert.notEqual(extraReleaseDigest, candidate.releaseDigest);
  const longInstallParent = path.join(
    fixtureRoot,
    `long-install-parent-${"i".repeat(120)}`,
  );
  await mkdir(longInstallParent);
  const installRoot = path.join(longInstallParent, "install-fresh");
  const receiptPath = path.join(fixtureRoot, "inventory-failure-receipt.json");

  const result = runOfflineTransitionCli([
    "run",
    "--baseline-payload-root", baseline.payloadRoot,
    "--baseline-release-digest", baseline.releaseDigest,
    "--candidate-payload-root", candidate.payloadRoot,
    "--candidate-release-digest", candidate.releaseDigest,
    "--install-root", installRoot,
    "--minimum-installed-dispatcher-path-length", "261",
    "--receipt", receiptPath,
  ], fixtureRoot, {
    env: {
      ...process.env,
      INTRANET_TRANSITION_DISPATCHER_TRACE: dispatcherTracePath,
    },
  });

  assert.equal(result.status, 1, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  const failure = JSON.parse(result.stdout);
  assert.equal(failure.result, "FAIL");
  assert.equal(
    failure.code,
    "OFFLINE_TRANSITION_INSTALLED_INVENTORY_MISMATCH",
    JSON.stringify(failure),
  );
  assert.equal(failure.detail, extraReleaseDigest);
  assert.deepEqual(JSON.parse(await readFile(receiptPath, "utf8")), failure);
  assert.equal(
    (await readJson(path.join(installRoot, "current-release.json"))).releaseDigest,
    candidate.releaseDigest,
  );
  assert.equal(
    (await lstat(path.toNamespacedPath(path.join(installRoot, "releases", extraReleaseDigest))))
      .isDirectory(),
    true,
  );
});

test("generation-init leaves the SUT target unbound when TargetClass is omitted", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-dispatch-generation-init-unbound-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createDispatcherPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const outputRoot = path.join(fixtureRoot, "customer-onboarding");
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  const installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );

  const initialized = runDispatcher(installedDispatcher, [
    "generation-init",
    "-InstallRoot", installRoot,
    "-OutputRoot", outputRoot,
    "-Provider", "fixture-provider",
    "-Model", "fixture-provider/fixture-model",
    "-ProjectId", "customer-project",
  ], fixtureRoot);

  assert.equal(initialized.status, 0, initialized.stdout || initialized.stderr);
  const onboarding = await readJson(outputValue(initialized.stdout, "ONBOARDING_INPUT_PATH"));
  const runtimeConfig = await readJson(outputValue(initialized.stdout, "RUNTIME_CONFIG_PATH"));
  assert.equal(onboarding.targetBinding.targetClass, "runtime-configurable");
  assert.equal(onboarding.targetBinding.targetRef.kind, "runtime-configurable-target");
  assert.equal(runtimeConfig.schemaVersion, "intranet-runtime-config.v2");
  assert.equal(runtimeConfig.environmentReferences.targetBaseUrl, null);
  assert.equal(
    outputValue(initialized.stdout, "REQUIRED_ENVIRONMENT_REFERENCES")
      .split(",")
      .includes("INTRANET_TARGET_BASE_URL"),
    false,
  );
});

test("the installed PowerShell dispatcher initializes a model-off Generation plan from non-secret choices", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-dispatch-generation-init-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createDispatcherPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const outputRoot = path.join(fixtureRoot, "customer-onboarding");
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  const installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );
  const invocationMarker = path.join(fixtureRoot, "opencode-was-invoked.txt");
  const opencodeTracer = path.join(fixtureRoot, "opencode-tracer.cmd");
  await writeFile(opencodeTracer, `@echo invoked>"${invocationMarker}"\r\n`, "utf8");
  const secretMarkers = {
    OPENCODE_AUTH_CONTENT: '{"fixture-provider":{"key":"must-not-persist-auth"}}',
    INTRANET_BINDING_MAC_KEY: "must-not-persist-binding-mac-key-1234567890",
    INTRANET_TARGET_BASE_URL: "http://127.0.0.1:48991",
    INTRANET_MODEL_ENDPOINT_HOST: "must-not-persist.model.fixture.internal",
  };

  const initialized = runDispatcher(installedDispatcher, [
    "generation-init",
    "-InstallRoot", installRoot,
    "-OutputRoot", outputRoot,
    "-Provider", "fixture-provider",
    "-Model", "fixture-provider/fixture-model",
    "-ProjectId", "customer-project",
    "-TargetClass", "neutral-loopback",
  ], fixtureRoot, {
    env: {
      ...process.env,
      ...secretMarkers,
      OPENCODE_CLI_PATH: opencodeTracer,
    },
  });

  assert.equal(initialized.status, 0, initialized.stdout || initialized.stderr);
  assert.equal(initialized.stderr, "");
  assert.match(initialized.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(initialized.stdout, /^COMMAND=generation-init$/m);
  assert.match(initialized.stdout, /^REVIEW_DIGEST=[a-f0-9]{64}$/m);
  assert.match(initialized.stdout, /^MODEL_ENDPOINT_POLICY_SHA256=[a-f0-9]{64}$/m);
  assert.match(initialized.stdout, /^OS_VERIFICATION_EXECUTED=false$/m);
  assert.equal(
    outputValue(initialized.stdout, "REQUIRED_ENVIRONMENT_REFERENCES"),
    [
      "INTRANET_BINDING_MAC_KEY",
      "INTRANET_GENERATION_PROFILE_PATH",
      "INTRANET_MODEL_ENDPOINT_HOST",
      "INTRANET_TARGET_BASE_URL",
      "OPENCODE_AUTH_CONTENT",
      "OPENCODE_CLI_PATH",
    ].join(","),
  );

  const onboardingInputPath = outputValue(initialized.stdout, "ONBOARDING_INPUT_PATH");
  const runtimeConfigPath = outputValue(initialized.stdout, "RUNTIME_CONFIG_PATH");
  const endpointPolicyPath = outputValue(initialized.stdout, "MODEL_ENDPOINT_POLICY_PATH");
  const generationPlanPath = outputValue(initialized.stdout, "GENERATION_PLAN_PATH");
  const onboardingInput = await readJson(onboardingInputPath);
  const runtimeConfig = await readJson(runtimeConfigPath);
  const endpointPolicy = await readJson(endpointPolicyPath);
  const generationPlan = await readJson(generationPlanPath);
  const selectionDigest = sha256(canonicalJson({
    schemaVersion: "intranet-generation-init-selection.v1",
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    projectId: "customer-project",
    targetClass: "neutral-loopback",
  }));
  const expectedId = (prefix) => `${prefix}-${sha256(`${prefix}:${selectionDigest}`).slice(0, 16)}`;

  assert.equal(onboardingInput.provider, "fixture-provider");
  assert.equal(onboardingInput.model, "fixture-provider/fixture-model");
  assert.equal(onboardingInput.generationProfile.id, expectedId("profile"));
  assert.equal(onboardingInput.generationProfile.projectId, "customer-project");
  assert.equal(onboardingInput.generationProfile.targetRef.id, expectedId("target"));
  assert.equal(onboardingInput.targetBinding.id, expectedId("binding"));
  assert.equal(onboardingInput.targetBinding.credentialRef.id, expectedId("opencode-auth"));
  assert.equal(onboardingInput.targetBinding.modelEndpointPolicyRef.id, expectedId("model-endpoint-policy"));
  assert.equal(endpointPolicy.id, expectedId("model-endpoint-policy"));
  assert.equal(generationPlan.provider, "fixture-provider");
  assert.equal(generationPlan.model, "fixture-provider/fixture-model");
  assert.equal(generationPlan.reviewDigest, outputValue(initialized.stdout, "REVIEW_DIGEST"));

  const endpointPolicyBytes = await readFile(endpointPolicyPath);
  const endpointPolicySha256 = sha256(endpointPolicyBytes);
  assert.equal(endpointPolicySha256, outputValue(initialized.stdout, "MODEL_ENDPOINT_POLICY_SHA256"));
  assert.equal(onboardingInput.targetBinding.modelEndpointPolicyRef.digest, endpointPolicySha256);
  assert.notEqual(endpointPolicySha256, "0".repeat(64));
  assert.deepEqual(runtimeConfig, {
    schemaVersion: "intranet-runtime-config.v1",
    control: { port: 4318 },
    environmentReferences: {
      openCodeCliPath: "OPENCODE_CLI_PATH",
      generationProfilePath: "INTRANET_GENERATION_PROFILE_PATH",
      targetBaseUrl: "INTRANET_TARGET_BASE_URL",
      credentialRefs: [
        "INTRANET_BINDING_MAC_KEY",
        "INTRANET_MODEL_ENDPOINT_HOST",
        "OPENCODE_AUTH_CONTENT",
      ],
      caFileRef: null,
      httpsProxyRef: null,
      noProxyRef: null,
    },
  });

  const persistedSources = [
    endpointPolicyBytes.toString("utf8"),
    await readFile(onboardingInputPath, "utf8"),
    await readFile(runtimeConfigPath, "utf8"),
    await readFile(generationPlanPath, "utf8"),
  ];
  for (const source of persistedSources) {
    assert.doesNotMatch(source, /[<>]/u);
    for (const secretValue of Object.values(secretMarkers)) assert.equal(source.includes(secretValue), false);
  }
  assert.equal(await readFile(opencodeTracer, "utf8"), `@echo invoked>"${invocationMarker}"\r\n`);
  await assert.rejects(readFile(invocationMarker), { code: "ENOENT" });
  assert.doesNotMatch(initialized.stdout, /GENERATION_(?:PROFILE_PATH|SEAL_DIGEST|SEAL_MANIFEST_PATH)=/u);
});

test("the installed PowerShell dispatcher authors a reviewed-intranet network policy without deployment values", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-dispatch-generation-init-intranet-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createDispatcherPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const outputRoot = path.join(fixtureRoot, "customer-onboarding");
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  const installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );
  const invocationMarker = path.join(fixtureRoot, "opencode-was-invoked.txt");
  const opencodeTracer = path.join(fixtureRoot, "opencode-tracer.cmd");
  await writeFile(opencodeTracer, `@echo invoked>"${invocationMarker}"\r\n`, "utf8");
  const deploymentValues = {
    OPENCODE_AUTH_CONTENT: '{"fixture-provider":{"key":"must-not-persist-reviewed-auth"}}',
    INTRANET_BINDING_MAC_KEY: "must-not-persist-reviewed-binding-key-123456",
    INTRANET_TARGET_BASE_URL: "https://reviewed-target.corp.internal",
    INTRANET_TARGET_HOST_APPROVAL: "exact:reviewed-target.corp.internal",
    INTRANET_MODEL_ENDPOINT_HOST: "must-not-persist-reviewed.model.internal",
  };

  const initialized = runDispatcher(installedDispatcher, [
    "generation-init",
    "-InstallRoot", installRoot,
    "-OutputRoot", outputRoot,
    "-Provider", "fixture-provider",
    "-Model", "fixture-provider/fixture-model",
    "-ProjectId", "customer-project",
    "-TargetClass", "reviewed-intranet",
  ], fixtureRoot, {
    env: {
      ...process.env,
      ...deploymentValues,
      OPENCODE_CLI_PATH: opencodeTracer,
    },
  });

  assert.equal(initialized.status, 0, initialized.stdout || initialized.stderr);
  assert.equal(initialized.stderr, "");
  assert.match(initialized.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(initialized.stdout, /^COMMAND=generation-init$/m);
  assert.match(initialized.stdout, /^NETWORK_POLICY_SHA256=[a-f0-9]{64}$/m);
  assert.match(initialized.stdout, /^REVIEW_DIGEST=[a-f0-9]{64}$/m);
  assert.match(initialized.stdout, /^OS_VERIFICATION_EXECUTED=false$/m);
  assert.equal(
    outputValue(initialized.stdout, "REQUIRED_ENVIRONMENT_REFERENCES"),
    [
      "INTRANET_BINDING_MAC_KEY",
      "INTRANET_GENERATION_PROFILE_PATH",
      "INTRANET_MODEL_ENDPOINT_HOST",
      "INTRANET_TARGET_BASE_URL",
      "INTRANET_TARGET_HOST_APPROVAL",
      "OPENCODE_AUTH_CONTENT",
      "OPENCODE_CLI_PATH",
    ].join(","),
  );
  const networkPolicyPath = outputValue(initialized.stdout, "NETWORK_POLICY_PATH");
  const networkPolicyBytes = await readFile(networkPolicyPath);
  const networkPolicySha256 = sha256(networkPolicyBytes);
  assert.equal(networkPolicySha256, outputValue(initialized.stdout, "NETWORK_POLICY_SHA256"));
  const onboardingInput = await readJson(outputValue(initialized.stdout, "ONBOARDING_INPUT_PATH"));
  const plan = await readJson(outputValue(initialized.stdout, "GENERATION_PLAN_PATH"));
  const policy = JSON.parse(networkPolicyBytes.toString("utf8"));
  const selectionDigest = sha256(canonicalJson({
    schemaVersion: "intranet-generation-init-selection.v1",
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    projectId: "customer-project",
    targetClass: "reviewed-intranet",
  }));
  const expectedId = (prefix) => `${prefix}-${sha256(`${prefix}:${selectionDigest}`).slice(0, 16)}`;
  assert.deepEqual(policy, {
    schemaVersion: "intranet-target-network-policy.v1",
    id: expectedId("network-policy"),
    version: 1,
    targetClass: "reviewed-intranet",
    targetRef: {
      kind: "reviewed-intranet-target",
      id: expectedId("target"),
    },
    baseUrlRef: "INTRANET_TARGET_BASE_URL",
    hostnameApproval: {
      reference: "INTRANET_TARGET_HOST_APPROVAL",
      acceptedForms: ["exact:<hostname>", "suffix:<dns-suffix>"],
      comparison: "lowercase-ascii-exact-or-label-boundary-suffix",
      dnsResolution: "not-performed",
      valueBinding: "hmac-sha256-at-seal",
    },
    urlConstraints: {
      allowedSchemes: ["http", "https"],
      userinfo: "forbidden",
      query: "forbidden",
      fragment: "forbidden",
      hostValidation: "operator-approved-host-rule-at-seal-and-runtime",
      valueBinding: "hmac-sha256-at-seal",
    },
  });
  assert.deepEqual(onboardingInput.generationProfile.targetRef, policy.targetRef);
  assert.deepEqual(onboardingInput.targetBinding.targetRef, policy.targetRef);
  assert.deepEqual(onboardingInput.targetBinding.networkPolicyRef, {
    id: policy.id,
    digest: networkPolicySha256,
  });
  assert.deepEqual(plan.targetBinding.networkPolicyRef, onboardingInput.targetBinding.networkPolicyRef);
  assert.equal(plan.reviewDigest, outputValue(initialized.stdout, "REVIEW_DIGEST"));
  for (const source of [
    initialized.stdout,
    networkPolicyBytes.toString("utf8"),
    await readFile(outputValue(initialized.stdout, "ONBOARDING_INPUT_PATH"), "utf8"),
    await readFile(outputValue(initialized.stdout, "RUNTIME_CONFIG_PATH"), "utf8"),
    await readFile(outputValue(initialized.stdout, "GENERATION_PLAN_PATH"), "utf8"),
  ]) {
    for (const value of Object.values(deploymentValues)) assert.equal(source.includes(value), false);
  }
  await assert.rejects(readFile(invocationMarker), { code: "ENOENT" });
  assert.doesNotMatch(initialized.stdout, /GENERATION_(?:PROFILE_PATH|SEAL_DIGEST|SEAL_MANIFEST_PATH)=/u);
});

test("a customer can install initialize seal configure and run the reviewed-intranet Platform lifecycle offline", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-customer-reviewed-journey-"));
  let startedPid = null;
  let cleanupDispatcher = null;
  t.after(async () => {
    if (cleanupDispatcher !== null) {
      const cleanupStop = runDispatcher(cleanupDispatcher, [
        "stop",
        "-InstallRoot", path.join(fixtureRoot, "install"),
      ], fixtureRoot);
      if (cleanupStop.status === 0) startedPid = null;
    }
    if (startedPid !== null) await terminateFixtureProcess(startedPid);
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const controlCenterBytes = createLifecycleControlCenterBytes();
  const fixture = await createDispatcherPayload(fixtureRoot, { controlCenterBytes });
  const installRoot = path.join(fixtureRoot, "install");
  const initializationRoot = path.join(fixtureRoot, "customer-onboarding");
  const sealRoot = path.join(fixtureRoot, "customer-sealed-profile");
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const observableResults = [];
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  observableResults.push(installed);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  const installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );
  cleanupDispatcher = installedDispatcher;
  const invocationMarker = path.join(fixtureRoot, "fake-opencode-was-invoked.txt");
  const fakeOpenCode = path.join(fixtureRoot, "fake-opencode.cmd");
  await writeFile(fakeOpenCode, `@echo invoked>"${invocationMarker}"\r\n`, "utf8");
  const deploymentValues = {
    OPENCODE_AUTH_CONTENT: '{"synthetic-provider":{"type":"api","key":"synthetic-auth-secret"}}',
    INTRANET_BINDING_MAC_KEY: "Synthetic-Strong-MAC-Key-0123456789-abcdef",
    INTRANET_TARGET_BASE_URL: "https://synthetic-target.corp.internal",
    INTRANET_TARGET_HOST_APPROVAL: "exact:synthetic-target.corp.internal",
    INTRANET_MODEL_ENDPOINT_HOST: "synthetic-model-gateway.corp.internal",
  };
  const baseEnvironment = {
    ...process.env,
    ...deploymentValues,
    OPENCODE_CLI_PATH: fakeOpenCode,
  };
  const invoke = (args, env = baseEnvironment) => {
    const result = runDispatcher(installedDispatcher, args, fixtureRoot, { env });
    observableResults.push(result);
    assert.equal(result.status, 0, result.stdout || result.stderr);
    assert.equal(result.stderr, "");
    return result;
  };

  const initialized = invoke([
    "generation-init",
    "-InstallRoot", installRoot,
    "-OutputRoot", initializationRoot,
    "-Provider", "synthetic-provider",
    "-Model", "synthetic-provider/synthetic-model",
    "-ProjectId", "customer-project",
    "-TargetClass", "reviewed-intranet",
  ]);
  const planPath = outputValue(initialized.stdout, "GENERATION_PLAN_PATH");
  const reviewDigest = outputValue(initialized.stdout, "REVIEW_DIGEST");
  const sealed = invoke([
    "generation-seal",
    "-InstallRoot", installRoot,
    "-PlanFile", planPath,
    "-ConfirmReviewDigest", reviewDigest,
    "-OutputRoot", sealRoot,
  ]);
  const profilePath = outputValue(sealed.stdout, "GENERATION_PROFILE_PATH");
  assert.equal(path.resolve(profilePath).startsWith(`${path.resolve(sealRoot)}${path.sep}`), true);
  assert.equal(path.resolve(profilePath).startsWith(`${path.resolve(initializationRoot)}${path.sep}`), false);
  const generationVerified = invoke([
    "generation-verify",
    "-InstallRoot", installRoot,
    "-ProfileFile", profilePath,
  ]);
  assert.match(generationVerified.stdout, /^GENERATION_VERIFICATION_MODE=local-schema-digest-hmac-binding-anti-drift$/m);
  const runtimeEnvironment = {
    ...baseEnvironment,
    INTRANET_GENERATION_PROFILE_PATH: profilePath,
  };
  const runtimeConfiguration = await readJson(outputValue(initialized.stdout, "RUNTIME_CONFIG_PATH"));
  runtimeConfiguration.control.port = await getFreeLoopbackPort();
  const runtimeConfigPath = path.join(fixtureRoot, "runtime-config-customer-journey.json");
  await writeFile(runtimeConfigPath, `${canonicalJson(runtimeConfiguration)}\n`, "utf8");
  const configured = invoke([
    "configure",
    "-InstallRoot", installRoot,
    "-ConfigFile", runtimeConfigPath,
  ], runtimeEnvironment);
  assert.match(configured.stdout, /^COMMAND=configure$/m);
  const doctor = invoke([
    "doctor",
    "-InstallRoot", installRoot,
    "-Scope", "Platform",
  ], runtimeEnvironment);
  assert.match(doctor.stdout, /^SCOPE=Platform$/m);
  assert.match(doctor.stdout, /^READY=true$/m);
  const verified = invoke([
    "verify",
    "-InstallRoot", installRoot,
  ], runtimeEnvironment);
  assert.match(verified.stdout, /^COMMAND=verify$/m);
  const started = invoke([
    "start",
    "-InstallRoot", installRoot,
  ], runtimeEnvironment);
  assert.match(started.stdout, /^COMMAND=start$/m);
  startedPid = Number(outputValue(started.stdout, "PID"));
  assert.equal(Number.isInteger(startedPid) && startedPid > 0, true);
  const stopped = invoke([
    "stop",
    "-InstallRoot", installRoot,
  ], runtimeEnvironment);
  assert.match(stopped.stdout, /^COMMAND=stop$/m);
  startedPid = null;

  const observableOutput = observableResults.map(({ stdout, stderr }) => `${stdout}${stderr}`).join("\n");
  for (const value of Object.values(deploymentValues)) assert.equal(observableOutput.includes(value), false);
  assert.equal(observableOutput.includes(fakeOpenCode), false);
  await assert.rejects(readFile(invocationMarker), { code: "ENOENT" });
});

test("the Platform lifecycle starts a runtime-configurable profile without a SUT URL", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-runtime-configurable-"));
  let installedDispatcher = null;
  let startedPid = null;
  t.after(async () => {
    if (installedDispatcher !== null && startedPid !== null) {
      const stopped = runDispatcher(installedDispatcher, [
        "stop",
        "-InstallRoot", path.join(fixtureRoot, "install"),
      ], fixtureRoot);
      if (stopped.status === 0) startedPid = null;
    }
    if (startedPid !== null) await terminateFixtureProcess(startedPid);
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const fixture = await createDispatcherPayload(fixtureRoot, {
    controlCenterBytes: createLifecycleControlCenterBytes(),
  });
  const installRoot = path.join(fixtureRoot, "install");
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );
  const fakeOpenCode = path.join(fixtureRoot, "fake-opencode.cmd");
  const invocationMarker = path.join(fixtureRoot, "fake-opencode-was-invoked.txt");
  await writeFile(fakeOpenCode, `@echo invoked>"${invocationMarker}"\r\n`, "utf8");
  const baseEnvironment = {
    ...process.env,
    OPENCODE_CLI_PATH: fakeOpenCode,
    OPENCODE_AUTH_CONTENT: '{"synthetic-provider":{"type":"api","key":"synthetic-auth-secret"}}',
    INTRANET_BINDING_MAC_KEY: "Synthetic-Strong-MAC-Key-0123456789-abcdef",
    INTRANET_MODEL_ENDPOINT_HOST: "synthetic-model-gateway.corp.internal",
  };
  const invoke = (args, env = baseEnvironment) => {
    const result = runDispatcher(installedDispatcher, args, fixtureRoot, { env });
    assert.equal(result.status, 0, result.stdout || result.stderr);
    return result;
  };
  const initialized = invoke([
    "generation-init",
    "-InstallRoot", installRoot,
    "-OutputRoot", path.join(fixtureRoot, "initialized"),
    "-Provider", "synthetic-provider",
    "-Model", "synthetic-provider/synthetic-model",
    "-ProjectId", "customer-project",
  ]);
  const sealed = invoke([
    "generation-seal",
    "-InstallRoot", installRoot,
    "-PlanFile", outputValue(initialized.stdout, "GENERATION_PLAN_PATH"),
    "-ConfirmReviewDigest", outputValue(initialized.stdout, "REVIEW_DIGEST"),
    "-OutputRoot", path.join(fixtureRoot, "sealed"),
  ]);
  const runtimeEnvironment = {
    ...baseEnvironment,
    INTRANET_GENERATION_PROFILE_PATH: outputValue(sealed.stdout, "GENERATION_PROFILE_PATH"),
  };
  const runtimeConfig = await readJson(outputValue(initialized.stdout, "RUNTIME_CONFIG_PATH"));
  runtimeConfig.control.port = await getFreeLoopbackPort();
  const runtimeConfigPath = path.join(fixtureRoot, "runtime-config.json");
  await writeFile(runtimeConfigPath, `${canonicalJson(runtimeConfig)}\n`, "utf8");
  invoke([
    "configure",
    "-InstallRoot", installRoot,
    "-ConfigFile", runtimeConfigPath,
  ], runtimeEnvironment);
  const started = invoke(["start", "-InstallRoot", installRoot], runtimeEnvironment);
  startedPid = Number(outputValue(started.stdout, "PID"));

  assert.equal(Number.isInteger(startedPid), true);
  assert.equal(runtimeConfig.environmentReferences.targetBaseUrl, null);
  await assert.rejects(readFile(invocationMarker), { code: "ENOENT" });
});

test("the public dispatcher validates and forwards the sealed Generation profile to the production service", { timeout: 75_000 }, async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-production-generation-"));
  let installRoot = path.join(fixtureRoot, "install");
  const onboardingRoot = path.join(fixtureRoot, "customer-onboarding");
  const sealRoot = path.join(fixtureRoot, "customer-sealed-profile");
  let installedDispatcher = null;
  let commandDispatcher = null;
  let startedPid = null;
  t.after(async () => {
    if (commandDispatcher !== null) {
      const cleanupStop = runDispatcher(commandDispatcher, ["stop", "-InstallRoot", installRoot], fixtureRoot);
      if (cleanupStop.status === 0) startedPid = null;
    }
    if (startedPid !== null) await terminateFixtureProcess(startedPid);
    await rm(fixtureRoot, { recursive: true, force: true });
  });

  const productionFiles = await createProductionControlCenterFixtureFiles();
  const fixture = await createDispatcherPayload(fixtureRoot, {
    controlCenterBytes: await readFile(
      path.join(productRoot, "scripts", "intranet-control-center.mjs"),
    ),
    additionalFiles: productionFiles,
  });
  if (process.platform === "win32") {
    let installLeaf = "install";
    while (path.join(
      fixtureRoot,
      installLeaf,
      "releases",
      fixture.releaseDigest,
      "runtime",
      "node",
      "node.exe",
    ).length <= 280) {
      installLeaf += "x";
    }
    installRoot = path.join(fixtureRoot, installLeaf);
  }
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, ["install", "-InstallRoot", installRoot], fixtureRoot);
  assert.equal(installed.status, 0, "public dispatcher install failed");
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );
  commandDispatcher = process.platform === "win32" ? packagedDispatcher : installedDispatcher;

  const nativeOpenCode = path.join(fixtureRoot, "opencode.exe");
  await copyFile(process.execPath, nativeOpenCode);
  const deploymentValues = {
    OPENCODE_AUTH_CONTENT: '{"synthetic-provider":{"type":"api","key":"synthetic-auth-secret"}}',
    INTRANET_BINDING_MAC_KEY: "Synthetic-Strong-MAC-Key-0123456789-abcdef",
    INTRANET_TARGET_BASE_URL: "https://synthetic-target.corp.internal",
    INTRANET_TARGET_HOST_APPROVAL: "exact:synthetic-target.corp.internal",
    INTRANET_MODEL_ENDPOINT_HOST: "synthetic-model-gateway.corp.internal",
  };
  const baseEnvironment = {
    ...process.env,
    ...deploymentValues,
    OPENCODE_CLI_PATH: nativeOpenCode,
  };
  const invoke = (args, env = baseEnvironment) => {
    const result = runDispatcher(commandDispatcher, args, fixtureRoot, { env });
    assert.equal(result.status, 0, result.stdout || result.stderr);
    assert.equal(result.stderr, "", "public dispatcher wrote unexpected stderr");
    return result;
  };

  const initialized = invoke([
    "generation-init",
    "-InstallRoot", installRoot,
    "-OutputRoot", onboardingRoot,
    "-Provider", "synthetic-provider",
    "-Model", "synthetic-provider/synthetic-model",
    "-ProjectId", "customer-project",
    "-TargetClass", "reviewed-intranet",
  ]);
  const sealed = invoke([
    "generation-seal",
    "-InstallRoot", installRoot,
    "-PlanFile", outputValue(initialized.stdout, "GENERATION_PLAN_PATH"),
    "-ConfirmReviewDigest", outputValue(initialized.stdout, "REVIEW_DIGEST"),
    "-OutputRoot", sealRoot,
  ]);
  const profilePath = outputValue(sealed.stdout, "GENERATION_PROFILE_PATH");
  invoke(["generation-verify", "-InstallRoot", installRoot, "-ProfileFile", profilePath]);
  const runtimeEnvironment = {
    ...baseEnvironment,
    INTRANET_GENERATION_PROFILE_PATH: profilePath,
  };
  const generatedRuntimeConfigPath = outputValue(initialized.stdout, "RUNTIME_CONFIG_PATH");
  const runtimeConfiguration = await readJson(generatedRuntimeConfigPath);
  runtimeConfiguration.control.port = await getFreeLoopbackPort();
  const runtimeConfigPath = path.join(fixtureRoot, "runtime-config-production-service.json");
  await writeFile(runtimeConfigPath, `${canonicalJson(runtimeConfiguration)}\n`, "utf8");
  invoke(["configure", "-InstallRoot", installRoot, "-ConfigFile", runtimeConfigPath], runtimeEnvironment);
  const platformDoctor = invoke(["doctor", "-InstallRoot", installRoot, "-Scope", "Platform"], runtimeEnvironment);
  assert.match(platformDoctor.stdout, /^READY=true$/m);
  invoke(["verify", "-InstallRoot", installRoot], runtimeEnvironment);
  invoke(["stop", "-InstallRoot", installRoot], runtimeEnvironment);

  await t.test("start fails closed before spawn when its PowerShell snapshot lacks the declared profile reference", async () => {
    const missingProfileEnvironment = { ...runtimeEnvironment };
    delete missingProfileEnvironment.INTRANET_GENERATION_PROFILE_PATH;
    const rejected = runDispatcher(
      commandDispatcher,
      ["start", "-InstallRoot", installRoot],
      fixtureRoot,
      { env: missingProfileEnvironment, omitRuntimeEnvironmentDefaults: true },
    );
    let currentBlockers = [];
    if (rejected.status === 0) {
      startedPid = Number(outputValue(rejected.stdout, "PID"));
      const currentPort = Number(outputValue(rejected.stdout, "PORT"));
      const currentResponse = await fetch(
        `http://127.0.0.1:${currentPort}/api/intranet/generation/doctor`,
        {
          headers: {
            "X-AIAUTOTEST-ACTOR": "local-operator",
            "X-AIAUTOTEST-PROJECT": "customer-project",
          },
        },
      );
      assert.equal(currentResponse.status, 200);
      const currentReadiness = await currentResponse.json();
      currentBlockers = currentReadiness.blockers;
      assert.equal(currentBlockers.includes("GENERATION_PROFILE_PATH_MISSING"), true);
      assert.equal(currentBlockers.includes("EXECUTION_PROFILE_NOT_READY"), true);
      invoke(["stop", "-InstallRoot", installRoot], runtimeEnvironment);
      startedPid = null;
    }
    assert.equal(
      rejected.status,
      10,
      `start must reject before spawn; current HTTP blockers=${currentBlockers.join(",")}`,
    );
    assert.equal(rejected.stderr, "");
    assert.match(rejected.stdout, /^INTRANET_LIFECYCLE=FAIL$/m);
    assert.match(rejected.stdout, /^COMMAND=start$/m);
    assert.match(rejected.stdout, /^CODE=LIFECYCLE_RUNTIME_ENVIRONMENT_NOT_READY$/m);
    assert.match(
      rejected.stdout,
      /^MISSING_ENVIRONMENT_REFERENCES=INTRANET_GENERATION_PROFILE_PATH$/m,
    );
    assert.match(
      rejected.stdout,
      /^RECOVERY_ACTION=Set each listed environment variable in this PowerShell process, then rerun the same start command\.$/m,
    );
    await assert.rejects(readFile(path.join(installRoot, "lifecycle-state.json")), { code: "ENOENT" });
    for (const value of [nativeOpenCode, profilePath, ...Object.values(deploymentValues)]) {
      assert.equal(rejected.stdout.includes(value), false);
      assert.equal(rejected.stderr.includes(value), false);
    }
  });

  const started = invoke(["start", "-InstallRoot", installRoot], runtimeEnvironment);
  startedPid = Number(outputValue(started.stdout, "PID"));
  const port = Number(outputValue(started.stdout, "PORT"));

  const response = await fetch(`http://127.0.0.1:${port}/api/intranet/generation/doctor`, {
    headers: {
      "X-AIAUTOTEST-ACTOR": "local-operator",
      "X-AIAUTOTEST-PROJECT": "customer-project",
    },
  });
  assert.equal(response.status, 200);
  const readiness = await response.json();
  const sealedProfile = await readJson(profilePath);
  const receivedProfile = readiness.profiles?.find(({ id }) => id === sealedProfile.generationProfile.id);
  assert.deepEqual(readiness.blockers, ["GENERATION_DOCTOR_NOT_RUN"]);
  assert.equal(readiness.blockers.includes("GENERATION_PROFILE_PATH_MISSING"), false);
  assert.equal(readiness.blockers.includes("EXECUTION_PROFILE_NOT_READY"), false);
  assert.equal(receivedProfile?.digest, sealedProfile.generationProfile.digest);
  assert.equal(receivedProfile?.version, sealedProfile.generationProfile.version);
  assert.equal(readiness.combination?.provider, "synthetic-provider");
  assert.equal(readiness.combination?.model, "synthetic-provider/synthetic-model");
  if (process.platform === "win32") {
    assert.ok(path.join(
      installRoot,
      "releases",
      fixture.releaseDigest,
      "runtime",
      "node",
      "node.exe",
    ).length > 280);
  }

  const configuration = await readJson(runtimeConfigPath);
  const { receiptDigest } = runtimeConfigurationReceiptIdentity(configuration, fixture.releaseDigest);
  const receiptText = await readFile(path.join(
    installRoot,
    "instance",
    "config",
    "receipts",
    `${receiptDigest}.json`,
  ), "utf8");
  const httpText = JSON.stringify(readiness);
  assert.equal(readiness.compatibility?.executablePath, nativeOpenCode);
  for (const value of [profilePath, ...Object.values(deploymentValues)]) {
    assert.equal(httpText.includes(value), false);
  }
  for (const value of [nativeOpenCode, profilePath, ...Object.values(deploymentValues)]) {
    assert.equal(receiptText.includes(value), false);
  }
});

test("the PowerShell dispatcher starts and stops when bundle and install paths contain spaces", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra lifecycle dispatcher spaces "));
  const fixture = await createDispatcherPayload(fixtureRoot, {
    controlCenterBytes: createLifecycleControlCenterBytes(),
  });
  const installRoot = path.join(fixtureRoot, "installed product root");
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  let installedDispatcher = null;
  let startedPid = null;
  t.after(async () => {
    if (installedDispatcher !== null) {
      const cleanupStop = runDispatcher(installedDispatcher, [
        "stop",
        "-InstallRoot", installRoot,
      ], fixtureRoot);
      if (cleanupStop.status === 0) startedPid = null;
    }
    if (startedPid !== null) await terminateFixtureProcess(startedPid);
    await rm(fixtureRoot, { recursive: true, force: true });
  });

  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const configured = runDispatcher(installedDispatcher, [
    "configure",
    "-InstallRoot", installRoot,
    "-ConfigFile", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const resultFilesBefore = (await readdir(os.tmpdir()))
    .filter((name) => /^AIAutoTest-start-[a-f0-9]{32}\.out$/u.test(name))
    .sort();

  const validFailure = runDispatcher(installedDispatcher, [
    "start",
    "-InstallRoot", installRoot,
    "-Port", String(port === 65_535 ? 65_534 : port + 1),
  ], fixtureRoot);
  assert.equal(validFailure.status, 2, validFailure.stdout || validFailure.stderr);
  assert.equal(validFailure.stderr, "");
  assert.match(validFailure.stdout, /^INTRANET_LIFECYCLE=FAIL$/m);
  assert.match(validFailure.stdout, /^COMMAND=start$/m);
  assert.match(validFailure.stdout, /^CODE=LIFECYCLE_START_PORT_CONFLICT$/m);

  const started = runDispatcher(installedDispatcher, [
    "start",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(started.status, 0, started.stdout || started.stderr);
  assert.equal(started.stderr, "");
  assert.match(started.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(started.stdout, /^COMMAND=start$/m);
  assert.match(started.stdout, /^OPENCODE_MODEL_CONFIGURED=(?:true|false)$/m);
  startedPid = Number(outputValue(started.stdout, "PID"));
  assert.equal(Number.isInteger(startedPid) && startedPid > 0, true);
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const legacyState = await readJson(statePath);
  delete legacyState.openCodeModelConfigured;
  await writeFile(statePath, `${canonicalJson(legacyState)}\n`, "utf8");
  const startedAgain = runDispatcher(installedDispatcher, [
    "start",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(startedAgain.status, 0, startedAgain.stdout || startedAgain.stderr);
  assert.equal(startedAgain.stderr, "");
  assert.match(startedAgain.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
  assert.match(startedAgain.stdout, /^OPENCODE_MODEL_CONFIGURED=unknown$/m);
  assert.equal(Number(outputValue(startedAgain.stdout, "PID")), startedPid);
  assert.equal(Number(outputValue(startedAgain.stdout, "PORT")), port);
  const stopped = runDispatcher(installedDispatcher, [
    "stop",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(stopped.status, 0, stopped.stdout || stopped.stderr);
  assert.equal(stopped.stderr, "");
  assert.match(stopped.stdout, /^COMMAND=stop$/m);
  startedPid = null;
  const resultFilesAfter = (await readdir(os.tmpdir()))
    .filter((name) => /^AIAutoTest-start-[a-f0-9]{32}\.out$/u.test(name))
    .sort();
  assert.deepEqual(resultFilesAfter, resultFilesBefore);
});

test("the PowerShell dispatcher rejects a truncated successful start result before exposing it", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-start-result-protocol-"));
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const pidMarkerPath = path.join(fixtureRoot, "started-pid.txt");
  let startedPid = null;
  t.after(async () => {
    if (startedPid === null) {
      try {
        startedPid = Number(await readFile(pidMarkerPath, "utf8"));
      } catch {
        // The delegated start may have failed before publishing a PID.
      }
    }
    if (startedPid !== null) {
      const stopped = runCli(["stop", "--install-root", installRoot], fixtureRoot);
      if (stopped.status !== 0) {
        try {
          await terminateFixtureProcess(startedPid);
        } catch {
          // The dispatcher recovery may already have stopped the fixture process.
        }
      }
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const fixture = await createDispatcherPayload(fixtureRoot, {
    controlCenterBytes: createLifecycleControlCenterBytes(),
    lifecycleCliBytes: createStartResultConsumerFaultCliBytes(pidMarkerPath, {
      resultMode: "truncated-pass",
    }),
  });
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  const installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const configured = runDispatcher(installedDispatcher, [
    "configure",
    "-InstallRoot", installRoot,
    "-ConfigFile", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);

  const rejected = runDispatcher(installedDispatcher, [
    "start",
    "-InstallRoot", installRoot,
  ], fixtureRoot);

  assert.equal(rejected.status, 15, rejected.stdout || rejected.stderr);
  assert.equal(rejected.stderr, "");
  assert.equal(
    rejected.stdout,
    "INTRANET_LIFECYCLE=FAIL\r\nCOMMAND=start\r\nCODE=LIFECYCLE_INTERNAL_ERROR\r\n",
  );
  assert.doesNotMatch(rejected.stdout, /INTRANET_LIFECYCLE=PASS/u);
  startedPid = Number(await readFile(pidMarkerPath, "utf8"));
  assert.equal(Number.isInteger(startedPid) && startedPid > 0, true);
  assert.throws(() => process.kill(startedPid, 0), { code: "ESRCH" });
  startedPid = null;
  await assert.rejects(readFile(statePath), { code: "ENOENT" });
  await assert.rejects(fetch(`http://127.0.0.1:${port}/api/server/health`));
});

test("the PowerShell dispatcher rejects a failed start result paired with exit zero", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-start-result-exit-mismatch-"));
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const pidMarkerPath = path.join(fixtureRoot, "started-pid.txt");
  let startedPid = null;
  t.after(async () => {
    if (startedPid === null) {
      try {
        startedPid = Number(await readFile(pidMarkerPath, "utf8"));
      } catch {
        // The delegated start may have failed before publishing a PID.
      }
    }
    if (startedPid !== null) {
      const stopped = runCli(["stop", "--install-root", installRoot], fixtureRoot);
      if (stopped.status !== 0) {
        try {
          await terminateFixtureProcess(startedPid);
        } catch {
          // The dispatcher recovery may already have stopped the fixture process.
        }
      }
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const fixture = await createDispatcherPayload(fixtureRoot, {
    controlCenterBytes: createLifecycleControlCenterBytes(),
    lifecycleCliBytes: createStartResultConsumerFaultCliBytes(pidMarkerPath, {
      resultMode: "fail-exit-zero",
    }),
  });
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  const installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const configured = runDispatcher(installedDispatcher, [
    "configure",
    "-InstallRoot", installRoot,
    "-ConfigFile", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);

  const rejected = runDispatcher(installedDispatcher, [
    "start",
    "-InstallRoot", installRoot,
  ], fixtureRoot);

  assert.equal(rejected.status, 15, rejected.stdout || rejected.stderr);
  assert.equal(rejected.stderr, "");
  assert.equal(
    rejected.stdout,
    "INTRANET_LIFECYCLE=FAIL\r\nCOMMAND=start\r\nCODE=LIFECYCLE_INTERNAL_ERROR\r\n",
  );
  assert.doesNotMatch(rejected.stdout, /LIFECYCLE_START_NOT_READY/u);
  startedPid = Number(await readFile(pidMarkerPath, "utf8"));
  assert.equal(Number.isInteger(startedPid) && startedPid > 0, true);
  assert.throws(() => process.kill(startedPid, 0), { code: "ESRCH" });
  startedPid = null;
  await assert.rejects(readFile(statePath), { code: "ENOENT" });
  await assert.rejects(fetch(`http://127.0.0.1:${port}/api/server/health`));
});

test("the PowerShell dispatcher rejects structurally malformed start results without exposing extra fields", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-start-result-structure-"));
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const pidMarkerPath = path.join(fixtureRoot, "started-pid.txt");
  t.after(async () => {
    let cleanupPid = null;
    try {
      cleanupPid = Number(await readFile(pidMarkerPath, "utf8"));
    } catch {
      // No delegated start reached result publication.
    }
    if (cleanupPid !== null) {
      const stopped = runCli(["stop", "--install-root", installRoot], fixtureRoot);
      if (stopped.status !== 0) {
        try {
          await terminateFixtureProcess(cleanupPid);
        } catch {
          // The dispatcher recovery may already have stopped the fixture process.
        }
      }
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const fixture = await createDispatcherPayload(fixtureRoot, {
    controlCenterBytes: createLifecycleControlCenterBytes(),
    lifecycleCliBytes: createStartResultConsumerFaultCliBytes(pidMarkerPath, {
      resultMode: "environment",
    }),
  });
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  const installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const configured = runDispatcher(installedDispatcher, [
    "configure",
    "-InstallRoot", installRoot,
    "-ConfigFile", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);

  for (const resultMode of [
    "duplicate-key",
    "unknown-key",
    "wrong-order",
    "invalid-model-status",
    "extra-blank",
    "pass-with-code",
    "no-final-newline",
    "environment-omitted-details",
    "environment-secret-value",
    "environment-path-value",
    "environment-unsorted",
    "environment-duplicate",
    "environment-extra-field",
    "environment-recovery-injection",
  ]) {
    const rejected = runDispatcher(installedDispatcher, [
      "start",
      "-InstallRoot", installRoot,
    ], fixtureRoot, {
      env: {
        ...process.env,
        AIAUTOTEST_START_RESULT_FIXTURE_MODE: resultMode,
      },
    });
    assert.equal(rejected.status, 15, `${resultMode}\n${rejected.stdout || rejected.stderr}`);
    assert.equal(rejected.stderr, "", resultMode);
    assert.equal(
      rejected.stdout,
      "INTRANET_LIFECYCLE=FAIL\r\nCOMMAND=start\r\nCODE=LIFECYCLE_INTERNAL_ERROR\r\n",
      resultMode,
    );
    assert.doesNotMatch(
      rejected.stdout,
      /synthetic-auth-secret|fixture-runtime|PROFILE_PATH|RECOVERY_ACTION/u,
      resultMode,
    );
    const startedPid = Number(await readFile(pidMarkerPath, "utf8"));
    assert.equal(Number.isInteger(startedPid) && startedPid > 0, true, resultMode);
    assert.throws(() => process.kill(startedPid, 0), { code: "ESRCH" });
    await assert.rejects(readFile(statePath), { code: "ENOENT" });
    await assert.rejects(fetch(`http://127.0.0.1:${port}/api/server/health`));
  }
});

test("the PowerShell dispatcher stops a service when its published start result is invalid UTF-8", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-start-result-consumer-"));
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const pidMarkerPath = path.join(fixtureRoot, "started-pid.txt");
  let startedPid = null;
  t.after(async () => {
    if (startedPid !== null) {
      const stopped = runCli(["stop", "--install-root", installRoot], fixtureRoot);
      if (stopped.status !== 0) {
        try {
          await terminateFixtureProcess(startedPid);
        } catch {
          // The dispatcher recovery may already have stopped the fixture process.
        }
      }
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const fixture = await createDispatcherPayload(fixtureRoot, {
    controlCenterBytes: createLifecycleControlCenterBytes(),
    lifecycleCliBytes: createStartResultConsumerFaultCliBytes(pidMarkerPath),
  });
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  const installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const configured = runDispatcher(installedDispatcher, [
    "configure",
    "-InstallRoot", installRoot,
    "-ConfigFile", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);

  const rejected = runDispatcher(installedDispatcher, [
    "start",
    "-InstallRoot", installRoot,
  ], fixtureRoot);

  assert.equal(rejected.status, 15, rejected.stdout || rejected.stderr);
  assert.equal(rejected.stderr, "");
  assert.equal(
    rejected.stdout,
    "INTRANET_LIFECYCLE=FAIL\r\nCOMMAND=start\r\nCODE=LIFECYCLE_INTERNAL_ERROR\r\n",
  );
  startedPid = Number(await readFile(pidMarkerPath, "utf8"));
  assert.equal(Number.isInteger(startedPid) && startedPid > 0, true);
  assert.throws(() => process.kill(startedPid, 0), { code: "ESRCH" });
  startedPid = null;
  await assert.rejects(readFile(statePath), { code: "ENOENT" });
  await assert.rejects(fetch(`http://127.0.0.1:${port}/api/server/health`));
});

test("the PowerShell dispatcher requires recovery when post-start stop cannot prove closure", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-start-result-recovery-required-"));
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const pidMarkerPath = path.join(fixtureRoot, "started-pid.txt");
  let startedPid = null;
  t.after(async () => {
    if (startedPid !== null) {
      const stopped = runCli(["stop", "--install-root", installRoot], fixtureRoot);
      if (stopped.status !== 0) await terminateFixtureProcess(startedPid);
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const fixture = await createDispatcherPayload(fixtureRoot, {
    controlCenterBytes: createLifecycleControlCenterBytes(),
    lifecycleCliBytes: createStartResultConsumerFaultCliBytes(pidMarkerPath, {
      recoveryMode: "false-success",
    }),
  });
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  const installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const configured = runDispatcher(installedDispatcher, [
    "configure",
    "-InstallRoot", installRoot,
    "-ConfigFile", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);

  const rejected = runDispatcher(installedDispatcher, [
    "start",
    "-InstallRoot", installRoot,
  ], fixtureRoot);

  assert.equal(rejected.status, 14, rejected.stdout || rejected.stderr);
  assert.equal(rejected.stderr, "");
  assert.equal(
    rejected.stdout,
    "INTRANET_LIFECYCLE=FAIL\r\nCOMMAND=start\r\n"
      + "CODE=LIFECYCLE_START_RESULT_CHANNEL_RECOVERY_REQUIRED\r\n",
  );
  assert.doesNotMatch(rejected.stdout, /RECOVERY_FIXTURE_OUTPUT|INTRANET_LIFECYCLE=PASS/u);
  startedPid = Number(await readFile(pidMarkerPath, "utf8"));
  assert.equal(Number.isInteger(startedPid) && startedPid > 0, true);
  assert.doesNotThrow(() => process.kill(startedPid, 0));
  assert.equal((await readJson(statePath)).pid, startedPid);
});

test("a pre-existing internal start result channel fails closed before service spawn", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-start-result-conflict-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  const resultPath = path.join(
    os.tmpdir(),
    `AIAutoTest-start-${randomUUID().replaceAll("-", "")}.out`,
  );
  const sentinel = Buffer.from("pre-existing result sentinel\n", "utf8");
  await writeFile(resultPath, sentinel, { flag: "wx" });
  t.after(async () => {
    try {
      const state = await readJson(statePath);
      const stopped = runCli(["stop", "--install-root", installRoot], fixtureRoot);
      if (stopped.status !== 0) await terminateFixtureProcess(state.pid);
    } catch {
      // The fail-closed path must not spawn; cleanup remains defensive.
    }
    await rm(resultPath, { force: true });
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const resultFilesBefore = (await readdir(os.tmpdir()))
    .filter((name) => /^AIAutoTest-start-[a-f0-9]{32}\.out$/u.test(name))
    .sort();

  const rejected = runCli([
    "start",
    "--install-root", installRoot,
  ], fixtureRoot, {
    env: {
      ...process.env,
      INTRANET_LIFECYCLE_START_RESULT_PATH: resultPath,
    },
  });

  assert.equal(rejected.status, 15, rejected.stdout || rejected.stderr);
  assert.equal(rejected.stderr, "");
  assert.match(rejected.stdout, /^INTRANET_LIFECYCLE=FAIL$/m);
  assert.match(rejected.stdout, /^COMMAND=start$/m);
  assert.match(rejected.stdout, /^CODE=LIFECYCLE_START_RESULT_CHANNEL_INVALID$/m);
  assert.deepEqual(await readFile(resultPath), sentinel);
  await assert.rejects(readFile(statePath), { code: "ENOENT" });
  const resultFilesAfter = (await readdir(os.tmpdir()))
    .filter((name) => /^AIAutoTest-start-[a-f0-9]{32}\.out$/u.test(name))
    .sort();
  assert.deepEqual(resultFilesAfter, resultFilesBefore);
});

test("the installed PowerShell dispatcher returns an exact Generation initialization NOOP", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-dispatch-generation-init-noop-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createDispatcherPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const outputRoot = path.join(fixtureRoot, "customer-onboarding");
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  const installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );
  const invocationMarker = path.join(fixtureRoot, "opencode-was-invoked.txt");
  const opencodeTracer = path.join(fixtureRoot, "opencode-tracer.cmd");
  await writeFile(opencodeTracer, `@echo invoked>"${invocationMarker}"\r\n`, "utf8");
  const argumentsList = [
    "generation-init",
    "-InstallRoot", installRoot,
    "-OutputRoot", outputRoot,
    "-Provider", "fixture-provider",
    "-Model", "fixture-provider/fixture-model",
    "-ProjectId", "customer-project",
    "-TargetClass", "neutral-loopback",
  ];
  const firstSecretMarkers = {
    OPENCODE_AUTH_CONTENT: '{"fixture-provider":{"key":"first-must-not-persist-auth"}}',
    INTRANET_BINDING_MAC_KEY: "first-must-not-persist-binding-mac-key-123456",
    INTRANET_TARGET_BASE_URL: "http://127.0.0.1:48991",
    INTRANET_MODEL_ENDPOINT_HOST: "first-must-not-persist.model.fixture.internal",
  };
  const secondSecretMarkers = {
    OPENCODE_AUTH_CONTENT: '{"fixture-provider":{"key":"second-must-not-persist-auth"}}',
    INTRANET_BINDING_MAC_KEY: "second-must-not-persist-binding-mac-key-12345",
    INTRANET_TARGET_BASE_URL: "http://127.0.0.1:48992",
    INTRANET_MODEL_ENDPOINT_HOST: "second-must-not-persist.model.fixture.internal",
  };
  const snapshotTree = async (directory, relativeRoot = "") => {
    const inventory = [];
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name, "en"));
    for (const entry of entries) {
      const relativePath = relativeRoot ? `${relativeRoot}/${entry.name}` : entry.name;
      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory() && !entry.isSymbolicLink()) {
        inventory.push({ path: relativePath, type: "directory" });
        inventory.push(...await snapshotTree(absolutePath, relativePath));
        continue;
      }
      assert.equal(entry.isFile() && !entry.isSymbolicLink(), true, relativePath);
      const [bytes, stats] = await Promise.all([
        readFile(absolutePath),
        lstat(absolutePath, { bigint: true }),
      ]);
      inventory.push({
        path: relativePath,
        type: "file",
        sha256: sha256(bytes),
        size: stats.size,
        ino: stats.ino,
        mtimeNs: stats.mtimeNs,
        ctimeNs: stats.ctimeNs,
      });
    }
    return inventory;
  };

  const first = runDispatcher(installedDispatcher, argumentsList, fixtureRoot, {
    env: {
      ...process.env,
      ...firstSecretMarkers,
      OPENCODE_CLI_PATH: opencodeTracer,
    },
  });
  assert.equal(first.status, 0, first.stdout || first.stderr);
  assert.match(first.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  const before = await snapshotTree(outputRoot);

  const second = runDispatcher(installedDispatcher, argumentsList, fixtureRoot, {
    env: {
      ...process.env,
      ...secondSecretMarkers,
      OPENCODE_CLI_PATH: opencodeTracer,
    },
  });

  assert.equal(second.status, 0, `${second.stdout}\n${second.stderr}`);
  assert.equal(second.stderr, "");
  assert.match(second.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
  assert.match(second.stdout, /^COMMAND=generation-init$/m);
  for (const key of [
    "ONBOARDING_INPUT_PATH",
    "RUNTIME_CONFIG_PATH",
    "MODEL_ENDPOINT_POLICY_PATH",
    "MODEL_ENDPOINT_POLICY_SHA256",
    "GENERATION_PLAN_PATH",
    "REVIEW_DIGEST",
    "REQUIRED_ENVIRONMENT_REFERENCES",
    "OS_VERIFICATION_EXECUTED",
  ]) assert.equal(outputValue(second.stdout, key), outputValue(first.stdout, key), key);
  assert.deepEqual(await snapshotTree(outputRoot), before);
  for (const secretValue of [
    ...Object.values(firstSecretMarkers),
    ...Object.values(secondSecretMarkers),
  ]) {
    assert.equal(first.stdout.includes(secretValue), false);
    assert.equal(second.stdout.includes(secretValue), false);
  }
  await assert.rejects(readFile(invocationMarker), { code: "ENOENT" });
});

test("the PowerShell dispatcher plans seals and locally verifies Generation onboarding", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-dispatch-generation-plan-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createDispatcherPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const pointer = await readJson(path.join(installRoot, "current-release.json"));
  const installedDispatcher = path.join(
    installRoot,
    ...pointer.releasePath.split("/"),
    "release",
    "AIAutoTest.ps1",
  );
  const inputFile = path.join(fixtureRoot, "generation-input.json");
  await writeFile(inputFile, `${JSON.stringify({
    schemaVersion: "intranet-generation-onboarding-input.v2",
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    generationProfile: {
      id: "PROFILE-000001",
      projectId: "project-local",
      version: 2,
      targetRef: { kind: "neutral-target", id: "TARGET-000001" },
      secretRefs: [],
    },
    targetBinding: {
      id: "TARGET-BINDING-000001",
      version: 2,
      targetClass: "neutral-loopback",
      targetRef: { kind: "neutral-target", id: "TARGET-000001" },
      baseUrlRef: "INTRANET_TARGET_BASE_URL",
      hostnameApprovalRef: null,
      bindingMacKeyRef: "INTRANET_BINDING_MAC_KEY",
      credentialRef: { kind: "opencode-auth", id: "enterprise-profile" },
      modelTransport: {
        endpointHostRef: "INTRANET_MODEL_ENDPOINT_HOST",
        gatewayUrlRef: null,
        httpProxyRef: null,
        httpsProxyRef: null,
        noProxyRef: null,
        nodeExtraCaCertRef: null,
      },
      browserTransport: { strategy: "direct", proxyRef: null },
      networkPolicyRef: null,
      modelEndpointPolicyRef: { id: "ENDPOINT-POLICY-000001", digest: "9".repeat(64) },
    },
  }, null, 2)}\n`, "utf8");
  const outputRoot = path.join(fixtureRoot, "plans");

  const planned = runDispatcher(installedDispatcher, [
    "generation-plan",
    "-InstallRoot", installRoot,
    "-InputFile", inputFile,
    "-OutputRoot", outputRoot,
  ], fixtureRoot);

  assert.equal(planned.status, 0, planned.stdout || planned.stderr);
  assert.equal(planned.stderr, "");
  assert.match(planned.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(planned.stdout, /^COMMAND=generation-plan$/m);
  assert.match(planned.stdout, /^REVIEW_DIGEST=[a-f0-9]{64}$/m);
  const planPath = outputValue(planned.stdout, "GENERATION_PLAN_PATH");
  const plan = await readJson(planPath);
  assert.equal(plan.schemaVersion, "intranet-generation-onboarding-plan.v2");
  assert.equal(plan.releaseDigest, pointer.releaseDigest);
  const generationEnvironment = {
    ...process.env,
    INTRANET_TARGET_BASE_URL: "http://127.0.0.1:4173",
    INTRANET_MODEL_ENDPOINT_HOST: "model-gateway.internal",
    INTRANET_BINDING_MAC_KEY: "fixture-binding-mac-key-with-at-least-32-bytes",
    OPENCODE_AUTH_CONTENT: '{"fixture-provider":{"type":"api","key":"provider-secret"}}',
  };
  const sealed = runDispatcher(installedDispatcher, [
    "generation-seal",
    "-InstallRoot", installRoot,
    "-PlanFile", planPath,
    "-ConfirmReviewDigest", plan.reviewDigest,
    "-OutputRoot", path.join(fixtureRoot, "sealed"),
  ], fixtureRoot, { env: generationEnvironment });
  assert.equal(sealed.status, 0, sealed.stdout || sealed.stderr);
  assert.equal(sealed.stderr, "");
  assert.match(sealed.stdout, /^COMMAND=generation-seal$/m);
  const profilePath = outputValue(sealed.stdout, "GENERATION_PROFILE_PATH");
  const verified = runDispatcher(installedDispatcher, [
    "generation-verify",
    "-InstallRoot", installRoot,
    "-ProfileFile", profilePath,
  ], fixtureRoot, { env: generationEnvironment });
  assert.equal(verified.status, 0, verified.stdout || verified.stderr);
  assert.equal(verified.stderr, "");
  assert.match(verified.stdout, /^COMMAND=generation-verify$/m);
  assert.match(verified.stdout, /^GENERATION_VERIFICATION_MODE=local-schema-digest-hmac-binding-anti-drift$/m);
  assert.match(verified.stdout, /^OS_VERIFICATION_EXECUTED=false$/m);
});

test("generation output roots fail closed when they overlap the install, release, or source graph", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-generation-overlap-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const inputFile = path.join(fixtureRoot, "generation-input.json");
  await writeFile(inputFile, "{}\n", "utf8");
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const releaseRoot = path.join(installRoot, "releases", fixture.releaseDigest);

  for (const outputRoot of [installRoot, releaseRoot, path.dirname(inputFile)]) {
    const result = runCli([
      "generation-plan",
      "--install-root", installRoot,
      "--input-file", inputFile,
      "--output-root", outputRoot,
    ], fixtureRoot);
    assert.equal(result.status, 12, `${outputRoot}\n${result.stdout || result.stderr}`);
    assert.match(result.stdout, /^CODE=LIFECYCLE_GENERATION_OUTPUT_OVERLAP$/m);
  }
});

test("the PowerShell dispatcher rejects bundled Node and verifier drift before lifecycle execution", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-dispatcher-node-integrity-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));

  for (const caseName of ["byte-drift", "hardlink", "reparse", "verifier-byte-drift"]) {
    const caseRoot = path.join(fixtureRoot, caseName);
    await mkdir(caseRoot);
    const fixture = await createDispatcherPayload(caseRoot);
    const runtimeNodePath = path.join(fixture.payloadRoot, "runtime", "node", "node.exe");
    if (caseName === "byte-drift") {
      await writeFile(runtimeNodePath, Buffer.from("appended drift\n", "utf8"), { flag: "a" });
    } else if (caseName === "hardlink") {
      const externalNodePath = path.join(caseRoot, "external-node.exe");
      await copyFile(process.execPath, externalNodePath);
      await rm(runtimeNodePath);
      await link(externalNodePath, runtimeNodePath);
    } else if (caseName === "reparse") {
      const externalNodeRoot = path.join(caseRoot, "external-node-root");
      await mkdir(externalNodeRoot);
      await copyFile(process.execPath, path.join(externalNodeRoot, "node.exe"));
      await rm(path.dirname(runtimeNodePath), { recursive: true, force: false });
      await symlink(externalNodeRoot, path.dirname(runtimeNodePath), "junction");
    } else {
      await writeFile(
        path.join(fixture.payloadRoot, "scripts", "intranet-release-purity.mjs"),
        Buffer.from("\n// appended verifier drift\n", "utf8"),
        { flag: "a" },
      );
    }
    const installRoot = path.join(caseRoot, "install");
    const result = runDispatcher(path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1"), [
      "install",
      "-PayloadRoot", fixture.payloadRoot,
      "-InstallRoot", installRoot,
    ], caseRoot);

    assert.equal(result.status, 12, `${caseName}: ${result.stdout || result.stderr}`);
    assert.match(
      result.stdout,
      /^CODE=LIFECYCLE_BUNDLE_RUNTIME_INTEGRITY_FAILURE$/m,
      caseName,
    );
    await assert.rejects(readFile(path.join(installRoot, "current-release.json")), { code: "ENOENT" });
  }
});

test("the PowerShell 5.1 dispatcher configures and runs model-free Platform doctor", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-dispatch-doctor-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createDispatcherPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const installedDispatcher = path.join(
    installRoot,
    "releases",
    fixture.releaseDigest,
    "release",
    "AIAutoTest.ps1",
  );

  const configured = runDispatcher(installedDispatcher, [
    "configure",
    "-InstallRoot", installRoot,
    "-ConfigFile", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  assert.match(configured.stdout, /^COMMAND=configure$/m);

  const diagnosed = runDispatcher(installedDispatcher, [
    "doctor",
    "-InstallRoot", installRoot,
    "-Scope", "Platform",
  ], fixtureRoot);
  assert.equal(diagnosed.status, 0, diagnosed.stdout || diagnosed.stderr);
  assert.equal(diagnosed.stderr, "");
  assert.match(diagnosed.stdout, /^COMMAND=doctor$/m);
  assert.match(diagnosed.stdout, /^SCOPE=Platform$/m);
  assert.match(diagnosed.stdout, /^READY=true$/m);
});

test("the PowerShell 5.1 dispatcher performs target-independent setup with an optional port", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-dispatch-setup-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createDispatcherPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install",
    "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const installedDispatcher = path.join(
    installRoot,
    "releases",
    fixture.releaseDigest,
    "release",
    "AIAutoTest.ps1",
  );
  const port = await getFreeLoopbackPort();
  const setupArguments = [
    "setup",
    "-InstallRoot", installRoot,
    "-Port", String(port),
  ];

  const first = runDispatcher(installedDispatcher, setupArguments, fixtureRoot, {
    env: {
      ...process.env,
      OPENCODE_AUTH_CONTENT: '{"fixture":{"type":"api","key":"must-not-be-read"}}',
      INTRANET_TARGET_BASE_URL: "https://must-not-be-bound.invalid",
    },
  });
  const repeated = runDispatcher(installedDispatcher, setupArguments, fixtureRoot);

  assert.equal(first.status, 0, first.stdout || first.stderr);
  assert.equal(first.stderr, "");
  assert.match(first.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(first.stdout, /^COMMAND=setup$/m);
  assert.equal(repeated.status, 0, repeated.stdout || repeated.stderr);
  assert.equal(repeated.stderr, "");
  assert.match(repeated.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
  assert.match(repeated.stdout, /^COMMAND=setup$/m);
  assert.deepEqual(await readJson(path.join(
    installRoot,
    "instance",
    "config",
    "intranet-runtime.json",
  )), {
    schemaVersion: "intranet-runtime-config.v4",
    mode: "simple",
    control: { port },
    network: { inheritProxyEnvironment: false },
  });
  assert.doesNotMatch(`${first.stdout}${repeated.stdout}`, /must-not-be-read|must-not-be-bound/u);
});

test("the PowerShell 5.1 dispatcher forwards backup restore and exact-digest rollback", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-dispatcher-recovery-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createDispatcherPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const backupRoot = path.join(fixtureRoot, "backups");
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");
  const installed = runDispatcher(packagedDispatcher, [
    "install", "-PayloadRoot", fixture.payloadRoot, "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const installedDispatcher = path.join(
    installRoot,
    "releases",
    fixture.releaseDigest,
    "release",
    "AIAutoTest.ps1",
  );
  const configFile = await writeRuntimeConfigurationInput(fixtureRoot);
  const configured = runDispatcher(installedDispatcher, [
    "configure", "-InstallRoot", installRoot, "-ConfigFile", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const sentinelPath = path.join(installRoot, "instance", "data", "dispatcher-sentinel.txt");
  await mkdir(path.dirname(sentinelPath), { recursive: true });
  await writeFile(sentinelPath, "backup\n", "utf8");
  const backup = runDispatcher(installedDispatcher, [
    "backup", "-InstallRoot", installRoot, "-BackupRoot", backupRoot,
  ], fixtureRoot);
  assert.equal(backup.status, 0, backup.stdout || backup.stderr);
  await writeFile(sentinelPath, "mutated\n", "utf8");
  const restored = runDispatcher(installedDispatcher, [
    "restore",
    "-InstallRoot", installRoot,
    "-BackupPath", outputValue(backup.stdout, "BACKUP_PATH"),
  ], fixtureRoot);
  assert.equal(restored.status, 0, restored.stdout || restored.stderr);
  assert.equal(await readFile(sentinelPath, "utf8"), "backup\n");
  assert.match(restored.stdout, /^RESTORE_RECEIPT_PATH=.+$/m);
  const rolledBack = runDispatcher(installedDispatcher, [
    "rollback", "-InstallRoot", installRoot, "-ReleaseId", fixture.releaseDigest,
  ], fixtureRoot);
  assert.equal(rolledBack.status, 0, rolledBack.stdout || rolledBack.stderr);
  assert.match(rolledBack.stdout, /^INTRANET_LIFECYCLE=NOOP$/m);
  assert.match(rolledBack.stdout, /^ROLLBACK_RECEIPT_PATH=.+$/m);
});

test("a v1 backup makes a pointer-only v4 rollback startable only after restore by the new dispatcher", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-upgrade-rollback-restore-"));
  const installRoot = path.join(fixtureRoot, "install");
  let recoveryDispatcher = null;
  let startedPid = null;
  t.after(async () => {
    if (recoveryDispatcher !== null && startedPid !== null) {
      const stopped = runDispatcher(recoveryDispatcher, [
        "stop", "-InstallRoot", installRoot,
      ], fixtureRoot);
      if (stopped.status === 0) startedPid = null;
    }
    if (startedPid !== null) await terminateFixtureProcess(startedPid);
    await rm(fixtureRoot, { recursive: true, force: true });
  });

  const controlCenterBytes = createLifecycleControlCenterBytes();
  const baseline = await createDispatcherPayload(path.join(fixtureRoot, "baseline"), {
    version: "0.1.0-rc.14-fixture",
    controlCenterBytes,
  });
  const candidate = await createDispatcherPayload(path.join(fixtureRoot, "candidate"), {
    version: "0.1.0-rc.15-fixture",
    controlCenterBytes,
  });
  assert.notEqual(baseline.releaseDigest, candidate.releaseDigest);

  const baselinePayloadDispatcher = path.join(baseline.payloadRoot, "release", "AIAutoTest.ps1");
  const installedBaseline = runDispatcher(baselinePayloadDispatcher, [
    "install", "-PayloadRoot", baseline.payloadRoot, "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(installedBaseline.status, 0, installedBaseline.stdout || installedBaseline.stderr);
  const baselineDispatcher = path.join(
    installRoot,
    "releases",
    baseline.releaseDigest,
    "release",
    "AIAutoTest.ps1",
  );
  const port = await getFreeLoopbackPort();
  const baselineConfigPath = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const configured = runDispatcher(baselineDispatcher, [
    "configure", "-InstallRoot", installRoot, "-ConfigFile", baselineConfigPath,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const sentinelPath = path.join(installRoot, "instance", "data", "pre-upgrade-sentinel.txt");
  await mkdir(path.dirname(sentinelPath), { recursive: true });
  await writeFile(sentinelPath, "rc14-v1-state\n", "utf8");

  const backupRoot = path.join(fixtureRoot, "backups");
  const backup = runDispatcher(baselineDispatcher, [
    "backup", "-InstallRoot", installRoot, "-BackupRoot", backupRoot,
  ], fixtureRoot);
  assert.equal(backup.status, 0, backup.stdout || backup.stderr);
  const backupId = outputValue(backup.stdout, "BACKUP_ID");
  const backupPath = outputValue(backup.stdout, "BACKUP_PATH");
  assert.match(outputValue(backup.stdout, "BACKUP_RECEIPT_PATH"), /.+/u);

  const candidatePayloadDispatcher = path.join(candidate.payloadRoot, "release", "AIAutoTest.ps1");
  const upgraded = runDispatcher(candidatePayloadDispatcher, [
    "install", "-PayloadRoot", candidate.payloadRoot, "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(upgraded.status, 0, upgraded.stdout || upgraded.stderr);
  recoveryDispatcher = path.join(
    installRoot,
    "releases",
    candidate.releaseDigest,
    "release",
    "AIAutoTest.ps1",
  );
  const setup = runDispatcher(recoveryDispatcher, [
    "setup", "-InstallRoot", installRoot, "-Port", String(port),
  ], fixtureRoot);
  assert.equal(setup.status, 0, setup.stdout || setup.stderr);
  assert.equal((await readJson(path.join(
    installRoot,
    "instance",
    "config",
    "intranet-runtime.json",
  ))).schemaVersion, "intranet-runtime-config.v4");
  await writeFile(sentinelPath, "rc20-v4-state\n", "utf8");

  const rolledBack = runDispatcher(recoveryDispatcher, [
    "rollback", "-InstallRoot", installRoot, "-ReleaseId", baseline.releaseDigest,
  ], fixtureRoot);
  assert.equal(rolledBack.status, 0, rolledBack.stdout || rolledBack.stderr);
  assert.match(rolledBack.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.match(outputValue(rolledBack.stdout, "ROLLBACK_RECEIPT_PATH"), /.+/u);
  assert.equal(
    (await readJson(path.join(installRoot, "current-release.json"))).releaseDigest,
    baseline.releaseDigest,
  );
  assert.equal((await readJson(path.join(
    installRoot,
    "instance",
    "config",
    "intranet-runtime.json",
  ))).schemaVersion, "intranet-runtime-config.v4");

  const bareStart = runDispatcher(recoveryDispatcher, [
    "start", "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(bareStart.status, 12, bareStart.stdout || bareStart.stderr);
  assert.match(bareStart.stdout, /^CODE=LIFECYCLE_RUNTIME_CONFIG_RECEIPT_DRIFT$/m);

  const restored = runDispatcher(recoveryDispatcher, [
    "restore", "-InstallRoot", installRoot, "-BackupPath", backupPath,
  ], fixtureRoot);
  assert.equal(restored.status, 0, restored.stdout || restored.stderr);
  assert.match(restored.stdout, /^INTRANET_LIFECYCLE=PASS$/m);
  assert.equal(outputValue(restored.stdout, "BACKUP_ID"), backupId);
  assert.equal(path.resolve(outputValue(restored.stdout, "BACKUP_PATH")), path.resolve(backupPath));
  assert.match(outputValue(restored.stdout, "RESTORE_RECEIPT_PATH"), /.+/u);
  assert.equal(await readFile(sentinelPath, "utf8"), "rc14-v1-state\n");
  assert.equal((await readJson(path.join(
    installRoot,
    "instance",
    "config",
    "intranet-runtime.json",
  ))).schemaVersion, "intranet-runtime-config.v1");

  const verified = runDispatcher(recoveryDispatcher, [
    "verify", "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(verified.status, 0, verified.stdout || verified.stderr);
  assert.equal(outputValue(verified.stdout, "RELEASE_DIGEST"), baseline.releaseDigest);
  const diagnosed = runDispatcher(recoveryDispatcher, [
    "doctor", "-InstallRoot", installRoot, "-Scope", "Platform",
  ], fixtureRoot);
  assert.equal(diagnosed.status, 0, diagnosed.stdout || diagnosed.stderr);
  assert.match(diagnosed.stdout, /^READY=true$/m);
  const started = runDispatcher(recoveryDispatcher, [
    "start", "-InstallRoot", installRoot,
  ], fixtureRoot);
  assert.equal(started.status, 0, started.stdout || started.stderr);
  assert.equal(outputValue(started.stdout, "RELEASE_DIGEST"), baseline.releaseDigest);
  startedPid = Number(outputValue(started.stdout, "PID"));
  assert.equal(Number.isInteger(startedPid), true);
});

test("the lifecycle CLI rejects options that do not belong to the selected command", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-arguments-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));

  const result = runCli([
    "verify",
    "--install-root", path.join(fixtureRoot, "missing-install"),
    "--payload-root", path.join(fixtureRoot, "irrelevant-payload"),
  ], fixtureRoot);

  assert.equal(result.status, 2, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^INTRANET_LIFECYCLE=FAIL$/m);
  assert.match(result.stdout, /^CODE=LIFECYCLE_ARGUMENT_INVALID$/m);
});

test("install rejects an undeclared payload file before creating the install root", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-extra-file-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  await writeFile(path.join(fixture.payloadRoot, "undeclared.txt"), "must be rejected\n", "utf8");

  const result = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);

  assert.equal(result.status, 12, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=LIFECYCLE_PAYLOAD_EXTRA_ENTRY$/m);
  await assert.rejects(readFile(path.join(installRoot, "current-release.json")), { code: "ENOENT" });
});

test("install rejects Windows device ADS control and trailing-dot-space payload names", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-windows-paths-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const invalidPaths = [
    "runtime/node/CON.txt",
    "runtime/node/node.exe:secret-stream",
    "runtime/node/control-\u0001.exe",
    "runtime/node/trailing-dot.",
    "runtime/node/trailing-space ",
  ];
  for (const [index, invalidPath] of invalidPaths.entries()) {
    const caseRoot = path.join(fixtureRoot, `case-${index}`);
    const fixture = await createPayload(caseRoot);
    await rewritePayloadManifest(fixture.payloadRoot, (manifest) => {
      manifest.files[0].path = invalidPath;
      return manifest;
    });
    const installRoot = path.join(caseRoot, "install");

    const result = runCli([
      "install",
      "--payload-root", fixture.payloadRoot,
      "--install-root", installRoot,
    ], caseRoot);

    assert.equal(result.status, 12, `${JSON.stringify(invalidPath)}: ${result.stdout || result.stderr}`);
    assert.equal(result.stderr, "");
    assert.match(result.stdout, /^CODE=LIFECYCLE_WINDOWS_PATH_UNSAFE$/m);
    await assert.rejects(readFile(path.join(installRoot, "current-release.json")), { code: "ENOENT" });
  }
});

test("lifecycle root and file arguments reject Windows device ADS control and trailing names", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-windows-arguments-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  for (const unsafeRoot of [
    path.join(fixtureRoot, "CON"),
    `${path.join(fixtureRoot, "install")}:alternate`,
    path.join(fixtureRoot, "trailing-dot."),
    path.join(fixtureRoot, "control-\u0001"),
  ]) {
    const result = runCli(["verify", "--install-root", unsafeRoot], fixtureRoot);
    assert.equal(result.status, 12, `${JSON.stringify(unsafeRoot)}: ${result.stdout || result.stderr}`);
    assert.match(result.stdout, /^CODE=LIFECYCLE_WINDOWS_PATH_UNSAFE$/m);
  }
  const fixture = await createPayload(path.join(fixtureRoot, "valid"));
  const installRoot = path.join(fixtureRoot, "valid-install");
  assert.equal(runCli([
    "install", "--payload-root", fixture.payloadRoot, "--install-root", installRoot,
  ], fixtureRoot).status, 0);
  const result = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", path.join(fixtureRoot, "NUL.json"),
  ], fixtureRoot);
  assert.equal(result.status, 12, result.stdout || result.stderr);
  assert.match(result.stdout, /^CODE=LIFECYCLE_WINDOWS_PATH_UNSAFE$/m);
});

test("install rejects case-folded and NFC-equivalent Windows payload collisions", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-windows-collisions-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const transforms = [
    (manifest) => {
      const source = manifest.files.find((entry) =>
        entry.path === "scripts/intranet-control-center.mjs");
      manifest.files.push({
        ...source,
        path: source.path.toUpperCase(),
        sourceId: "case-collision",
      });
      return manifest;
    },
    (manifest) => {
      const emptyDigest = sha256(Buffer.alloc(0));
      manifest.files.push(
        {
          path: "assets/caf\u00e9.txt",
          sha256: emptyDigest,
          size: 0,
          sourceId: "nfc-composed",
          role: "nfc-composed",
        },
        {
          path: "assets/cafe\u0301.txt",
          sha256: emptyDigest,
          size: 0,
          sourceId: "nfc-decomposed",
          role: "nfc-decomposed",
        },
      );
      return manifest;
    },
  ];
  for (const [index, transform] of transforms.entries()) {
    const caseRoot = path.join(fixtureRoot, `case-${index}`);
    const fixture = await createPayload(caseRoot);
    await rewritePayloadManifest(fixture.payloadRoot, transform);
    const result = runCli([
      "install",
      "--payload-root", fixture.payloadRoot,
      "--install-root", path.join(caseRoot, "install"),
    ], caseRoot);
    assert.equal(result.status, 12, result.stdout || result.stderr);
    assert.equal(result.stderr, "");
    assert.match(result.stdout, /^CODE=LIFECYCLE_WINDOWS_PATH_COLLISION$/m);
  }
});

test("install rejects a declared payload file that is a hardlink", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-hardlink-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const declaredPath = path.join(fixture.payloadRoot, "scripts", "intranet-control-center.mjs");
  const sourcePath = path.join(fixtureRoot, "hardlink-source.mjs");
  await copyFile(declaredPath, sourcePath);
  await rm(declaredPath);
  await link(sourcePath, declaredPath);

  const result = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", path.join(fixtureRoot, "install"),
  ], fixtureRoot);

  assert.equal(result.status, 12, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=LIFECYCLE_PAYLOAD_HARDLINK_REJECTED$/m);
});

test("install rejects a payload junction or symbolic reparse directory", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-reparse-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot);
  const externalRoot = path.join(fixtureRoot, "external");
  await mkdir(externalRoot);
  await writeFile(path.join(externalRoot, "outside.txt"), "outside\n", "utf8");
  await symlink(externalRoot, path.join(fixture.payloadRoot, "linked-runtime"), "junction");

  const result = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", path.join(fixtureRoot, "install"),
  ], fixtureRoot);

  assert.equal(result.status, 12, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=LIFECYCLE_REPARSE_PATH_REJECTED$/m);
});

test("stop never terminates a live PID whose loopback health identity does not match", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-stop-mismatch-"));
  const fixture = await createRunnablePayload(fixtureRoot);
  const installRoot = path.join(fixtureRoot, "install");
  const statePath = path.join(installRoot, "lifecycle-state.json");
  let servicePid = null;
  const unrelated = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
    windowsHide: true,
  });
  t.after(async () => {
    for (const pid of [servicePid, unrelated.pid]) {
      if (!pid) continue;
      try {
        await terminateFixtureProcess(pid);
      } catch {
        // Each fixture process may already have exited.
      }
    }
    await rm(fixtureRoot, { recursive: true, force: true });
  });
  const installed = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", installRoot,
  ], fixtureRoot);
  assert.equal(installed.status, 0, installed.stdout || installed.stderr);
  const port = await getFreeLoopbackPort();
  const configFile = await writeRuntimeConfigurationInput(
    fixtureRoot,
    createRuntimeConfiguration({ control: { port } }),
  );
  const configured = runCli([
    "configure",
    "--install-root", installRoot,
    "--config-file", configFile,
  ], fixtureRoot);
  assert.equal(configured.status, 0, configured.stdout || configured.stderr);
  const started = runCli([
    "start",
    "--install-root", installRoot,
    "--port", String(port),
  ], fixtureRoot);
  assert.equal(started.status, 0, started.stdout || started.stderr);
  const state = await readJson(statePath);
  servicePid = state.pid;
  await writeFile(statePath, `${canonicalJson({ ...state, pid: unrelated.pid })}\n`, "utf8");

  const rejected = runCli(["stop", "--install-root", installRoot], fixtureRoot);

  assert.equal(rejected.status, 14, rejected.stdout || rejected.stderr);
  assert.equal(rejected.stderr, "");
  assert.match(rejected.stdout, /^CODE=LIFECYCLE_RUNNING_IDENTITY_UNVERIFIED$/m);
  assert.doesNotThrow(() => process.kill(unrelated.pid, 0));
  assert.doesNotThrow(() => process.kill(servicePid, 0));
});

test("the PowerShell dispatcher maps an unsupported command to stable exit code 2", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-dispatch-invalid-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createDispatcherPayload(fixtureRoot);
  const packagedDispatcher = path.join(fixture.payloadRoot, "release", "AIAutoTest.ps1");

  const result = runDispatcher(packagedDispatcher, [
    "launch",
    "-InstallRoot", path.join(fixtureRoot, "install"),
  ], fixtureRoot);

  assert.equal(result.status, 2, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^INTRANET_LIFECYCLE=FAIL$/m);
  assert.match(result.stdout, /^COMMAND=launch$/m);
  assert.match(result.stdout, /^CODE=LIFECYCLE_COMMAND_INVALID$/m);
});

test("install rejects a payload that omits the lifecycle CLI and PowerShell bootstrap", async (t) => {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-lifecycle-bootstrap-missing-"));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const fixture = await createPayload(fixtureRoot, { omitLifecycleBootstrap: true });

  const result = runCli([
    "install",
    "--payload-root", fixture.payloadRoot,
    "--install-root", path.join(fixtureRoot, "install"),
  ], fixtureRoot);

  assert.equal(result.status, 12, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /^CODE=LIFECYCLE_PAYLOAD_REQUIRED_FILE_MISSING$/m);
});
