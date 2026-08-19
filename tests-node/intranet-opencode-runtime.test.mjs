import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  createHash,
  createHmac,
} from "node:crypto";
import fs from "node:fs";
import {
  copyFile,
  cp,
  link,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { connect } from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  createInstalledOpenCodeRuntime,
  validateOfficialPlaywrightJsonReport,
} from "../scripts/lib/intranet-opencode-runtime.mjs";
import {
  MANAGED_PROCESS_COMPLETE,
  runManagedProcess,
} from "../scripts/lib/intranet-managed-process.mjs";
import {
  planGenerationOnboarding,
  sealGenerationOnboarding,
} from "../scripts/lib/intranet-generation-onboarding.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fakeCli = path.join(root, "tests-node", "fixtures", "intranet-opencode-runtime-fake-cli.mjs");
const mcpLauncher = path.join(root, "config", "intranet-opencode", "bin", "playwright-mcp-launcher.mjs");
const windowsJobRunnerManifest = path.join(
  root, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.manifest.json",
);
const windowsJobRunnerCarrier = path.join(
  root, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.exe.hex",
);
const windowsJobRunnerManifestSource = await readFile(windowsJobRunnerManifest, "utf8");
const windowsJobRunnerManifestContract = JSON.parse(windowsJobRunnerManifestSource);
const windowsJobRunnerManifestDigest = rawDigest(windowsJobRunnerManifestSource);
const windowsJobRunnerExecutableDigest = windowsJobRunnerManifestContract.executable.sha256;
const windowsJobRunnerCarrierSource = await readFile(windowsJobRunnerCarrier, "utf8");
assert.match(windowsJobRunnerCarrierSource, /^(?:[a-f0-9]{2})+\n$/u);
const windowsJobRunnerExecutableBytes = Buffer.from(
  windowsJobRunnerCarrierSource.slice(0, -1),
  "hex",
);
const playwrightSpecParserSourcePath = path.join(
  root, "node_modules", "playwright", "lib", "transform", "babelBundle.js",
);
const seedPath = path.join(
  root, "config", "intranet-opencode", "seed", "tests", "seed.spec.ts",
);
const seedSha256 = rawDigest(await readFile(seedPath));
const neutralSeedManifestPath = path.join(root, "config", "intranet-opencode", "seed", "manifest.json");
const neutralSeedManifestSource = await readFile(neutralSeedManifestPath, "utf8");
const neutralSeedManifest = JSON.parse(neutralSeedManifestSource);
const neutralSeedBundle = Object.freeze({
  id: neutralSeedManifest.id,
  entry: neutralSeedManifest.entry,
  manifest: Object.freeze({
    path: "config/intranet-opencode/seed/manifest.json",
    sha256: rawDigest(neutralSeedManifestSource),
  }),
  files: Object.freeze(neutralSeedManifest.files.map((file) => Object.freeze({ ...file }))),
  digest: neutralSeedManifest.digest,
});
const supportedManifest = JSON.parse(await readFile(
  path.join(root, "config", "intranet-opencode-supported-combinations.json"),
  "utf8",
));
const supportedCombination = supportedManifest.combinations[0];
const fixtureRuntimeByGenerationProfile = new WeakMap();

test("the default runtime explicitly selects the configured OpenCode model and variant at preflight", async (t) => {
  const hostHome = path.join(os.tmpdir(), "fixture-opencode-user-home");
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    envOverrides: {
      HOME: hostHome,
      USERPROFILE: hostHome,
      APPDATA: path.join(hostHome, "AppData", "Roaming"),
      LOCALAPPDATA: path.join(hostHome, "AppData", "Local"),
      OPENCODE_MODEL: "fixture-provider/fixture-model",
      OPENCODE_VARIANT: "max",
    },
    mutate({ kind, options, result }) {
      if (
        kind !== "preflight"
        || options.args[options.args.indexOf("--model") + 1] === "fixture-provider/fixture-model"
        && options.args[options.args.indexOf("--variant") + 1] === "max"
      ) return result;
      return outputResult("not-json\n");
    },
  });

  assert.equal(prepared.harness.calls.length, 0);
  assert.equal(prepared.runtime.diagnosis.combination.provider, "fixture-provider");
  assert.equal(prepared.runtime.diagnosis.combination.model, "fixture-provider/fixture-model");
  assert.equal(
    typeof prepared.runtime.scriptDevelopment.getTargetConfiguration,
    "function",
    JSON.stringify(prepared.runtime.diagnosis),
  );
  assert.deepEqual(await prepared.runtime.scriptDevelopment.getTargetConfiguration(), {
    targetClass: "runtime-configurable",
    editable: true,
    persistence: "service-session",
    baseUrl: null,
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });
  assert.equal(prepared.harness.calls.length, 0);

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();
  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis));
  assert.equal(diagnosis.combination.provider, "fixture-provider");
  assert.equal(diagnosis.combination.model, "fixture-provider/fixture-model");
  assert.equal(diagnosis.doctorReceipt.schemaVersion, "intranet-opencode-runtime-doctor.v4");
  const expectedCapabilities = [
    "cli.direct-spawn",
    "cli.required-command-arguments",
    "cli.debug-config-json",
    "cli.session-list-json",
    "cli.session-delete",
    "cli.export-session-json",
    "config.pure-isolation",
    "config.permission-agent-options",
    "events.generation-jsonl",
    "generation.command-subtask-v1",
    "transcript.export-envelope",
  ];
  assert.deepEqual(diagnosis.compatibility.verifiedCapabilities, expectedCapabilities);
  assert.deepEqual(diagnosis.doctorReceipt.openCodeVerifiedCapabilities, expectedCapabilities);
  const debugConfigCall = prepared.harness.calls.find(({ kind }) => kind === "debug-config");
  const preflightCalls = prepared.harness.calls.filter(({ kind }) => kind === "preflight");
  const [preflightCall, resumedPreflightCall] = preflightCalls;
  assert.ok(debugConfigCall);
  assert.ok(preflightCall);
  assert.ok(resumedPreflightCall);
  assert.equal(preflightCalls.length, 2);
  assert.deepEqual(debugConfigCall.options.args, ["--pure", "debug", "config"]);
  assert.equal(debugConfigCall.options.env.OPENCODE_AUTH_CONTENT, undefined);
  assert.ok(
    prepared.harness.calls.indexOf(debugConfigCall) < prepared.harness.calls.indexOf(preflightCall),
  );
  assert.equal(
    preflightCall.options.args[preflightCall.options.args.indexOf("--model") + 1],
    "fixture-provider/fixture-model",
  );
  assert.equal(preflightCall.options.args[preflightCall.options.args.indexOf("--variant") + 1], "max");
  assert.equal(
    preflightCall.options.args[preflightCall.options.args.indexOf("--command") + 1],
    "intranet-opencode-capability-probe",
  );
  assert.match(preflightCall.options.stdin, /FRESH_CAPABILITY_NONCE:/);
  assert.equal(preflightCall.options.args.includes("--session"), false);
  assert.equal(preflightCall.options.args.includes("--title"), true);
  assert.equal(resumedPreflightCall.options.args.includes("--title"), false);
  assert.equal(
    resumedPreflightCall.options.args[resumedPreflightCall.options.args.indexOf("--session") + 1],
    "ses_fixture_preflight",
  );
  assert.equal(
    resumedPreflightCall.options.args[resumedPreflightCall.options.args.indexOf("--command") + 1],
    "intranet-opencode-capability-probe",
  );
  assert.notEqual(
    preflightCall.options.stdin.match(/FRESH_CAPABILITY_NONCE:([^\s]+)/)?.[1],
    resumedPreflightCall.options.stdin.match(/FRESH_CAPABILITY_NONCE:([^\s]+)/)?.[1],
  );
  assert.doesNotMatch(preflightCall.options.stdin, /completionProtocol|outputProtocol/);
  assert.equal(preflightCall.options.env.OPENCODE_MODEL, "fixture-provider/fixture-model");
  assert.equal(preflightCall.options.env.OPENCODE_AUTH_CONTENT, undefined);
  assert.equal(preflightCall.options.env.HOME, hostHome);
  assert.equal(preflightCall.options.env.USERPROFILE, hostHome);
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("simple runtime inherits proxy variables only for authorized OpenCode hosts and isolates Playwright", async (t) => {
  const proxyEnvironment = {
    HTTP_PROXY: "http://proxy-user:proxy-password@127.0.0.1:9100",
    https_proxy: "http://127.0.0.1:9101",
    No_Proxy: "localhost,127.0.0.1",
    all_proxy: "socks5://127.0.0.1:9102",
  };
  const authorized = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    envOverrides: {
      ...proxyEnvironment,
      INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT: "1",
    },
  });
  await authorized.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });
  const diagnosis = await authorized.runtime.scriptDevelopment.preflight();
  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis));
  await authorized.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(authorized.profile.generationProfile),
  );

  const openCodeKinds = new Set([
    "debug-config", "preflight", "export", "session-list", "delete", "generation",
  ]);
  const openCodeCalls = authorized.harness.calls.filter(({ kind }) => openCodeKinds.has(kind));
  assert.ok(openCodeCalls.some(({ kind }) => kind === "preflight"));
  assert.ok(openCodeCalls.some(({ kind }) => kind === "generation"));
  assert.ok(openCodeCalls.some(({ kind }) => kind === "export"));
  assert.ok(openCodeCalls.some(({ kind }) => kind === "delete"));
  for (const { kind, options } of openCodeCalls) {
    assert.equal(options.env.HTTP_PROXY, proxyEnvironment.HTTP_PROXY, `${kind} HTTP_PROXY`);
    assert.equal(options.env.https_proxy, proxyEnvironment.https_proxy, `${kind} https_proxy`);
    assert.equal(options.env.No_Proxy, proxyEnvironment.No_Proxy, `${kind} No_Proxy`);
    assert.equal(options.env.all_proxy, proxyEnvironment.all_proxy, `${kind} all_proxy`);
    assert.equal(
      options.env.INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT,
      undefined,
      `${kind} authorization marker`,
    );
  }
  const playwrightCall = authorized.harness.calls.find(({ kind }) => kind === "playwright-json-validation");
  assert.ok(playwrightCall);
  for (const key of Object.keys(playwrightCall.options.env)) {
    assert.equal(
      ["HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY"].includes(key.toUpperCase()),
      false,
      `${key} must not reach Playwright`,
    );
  }

  const unauthorized = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    envOverrides: {
      ...proxyEnvironment,
      INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT: "0",
    },
  });
  await unauthorized.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });
  const unauthorizedDiagnosis = await unauthorized.runtime.scriptDevelopment.preflight();
  assert.equal(unauthorizedDiagnosis.ready, true, JSON.stringify(unauthorizedDiagnosis));
  for (const { options } of unauthorized.harness.calls) {
    for (const key of Object.keys(options.env)) {
      assert.equal(
        ["HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY"].includes(key.toUpperCase()),
        false,
        `${key} must require lifecycle authorization`,
      );
    }
    assert.equal(options.env.INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT, undefined);
  }
});

test("authorized simple proxy values are runtime secrets but never public diagnosis or receipt data", async (t) => {
  const proxyEnvironment = {
    HTTP_PROXY: "http://proxy%20user:p%40ss%2Fword@127.0.0.1:9200",
    HTTPS_PROXY: "http://127.0.0.1:9201",
    NO_PROXY: "localhost,127.0.0.1",
    ALL_PROXY: "socks5://127.0.0.1:9202",
  };
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    envOverrides: {
      ...proxyEnvironment,
      INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT: "1",
    },
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });
  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();
  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis));

  const sensitiveValues = new Set(prepared.runtime.resolvedSensitiveValues);
  for (const value of Object.values(proxyEnvironment)) assert.equal(sensitiveValues.has(value), true, value);
  assert.equal(sensitiveValues.has("proxy user"), true);
  assert.equal(sensitiveValues.has("p@ss/word"), true);
  assert.equal(Object.keys(prepared.runtime).includes("resolvedSensitiveValues"), false);
  for (const publicValue of [
    JSON.stringify(prepared.runtime),
    JSON.stringify(diagnosis),
    JSON.stringify(diagnosis.doctorReceipt),
  ]) {
    assert.doesNotMatch(publicValue, /proxy(?:%20| )user|p(?:%40|@)ss|127\.0\.0\.1:920[0-2]/i);
  }
});

test("simple preflight classifies safe model-host failures without exposing stderr", async (t) => {
  const cases = [
    {
      name: "region restriction outranks authentication wording in a 403",
      blocker: "GENERATION_OPENCODE_REGION_UNAVAILABLE",
      stderr: [
        "403 Forbidden: authentication failed.",
        "This model is not available in your region.",
        "proxy=http://leaked-user:leaked-password@127.0.0.1:9300",
      ].join(" "),
    },
    {
      name: "authentication failure",
      blocker: "GENERATION_OPENCODE_AUTH_FAILED",
      stderr: "401 Unauthorized: invalid API key; run opencode auth login",
    },
    {
      name: "proxy connection failure outranks proxy authentication wording",
      blocker: "GENERATION_OPENCODE_PROXY_FAILED",
      stderr: [
        "Proxy authentication required (407).",
        "Tunneling socket could not be established via http://leaked-user:leaked-password@127.0.0.1:9300",
      ].join(" "),
    },
    {
      name: "selected model unavailable",
      blocker: "GENERATION_OPENCODE_MODEL_UNAVAILABLE",
      stderr: "404 model fixture-provider/fixture-model not found",
    },
    {
      name: "managed process timeout metadata",
      blocker: "GENERATION_OPENCODE_NETWORK_TIMEOUT",
      errorCode: "PROCESS_TIMEOUT",
      stderr: "",
    },
    {
      name: "network timeout metadata",
      blocker: "GENERATION_OPENCODE_NETWORK_TIMEOUT",
      errorCode: "ETIMEDOUT",
      stderr: "model gateway request timed out",
    },
    {
      name: "connection refusal with an authorized proxy",
      blocker: "GENERATION_OPENCODE_PROXY_FAILED",
      errorCode: "ECONNREFUSED",
      stderr: "connect ECONNREFUSED 127.0.0.1:9400",
      envOverrides: {
        HTTP_PROXY: "http://proxy-user:proxy-password@127.0.0.1:9400",
        INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT: "1",
      },
    },
    {
      name: "child-process stderr connection refusal with an authorized proxy",
      blocker: "GENERATION_OPENCODE_PROXY_FAILED",
      stderr: "connect ECONNREFUSED 127.0.0.1:9400",
      envOverrides: {
        HTTP_PROXY: "http://proxy-user:proxy-password@127.0.0.1:9400",
        INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT: "1",
      },
    },
    {
      name: "NO_PROXY alone does not turn a direct connection refusal into a proxy failure",
      blocker: "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED",
      stderr: "connect ECONNREFUSED 127.0.0.1:9400",
      envOverrides: {
        HTTP_PROXY: "",
        HTTPS_PROXY: "",
        NO_PROXY: "localhost,127.0.0.1",
        ALL_PROXY: "",
        INTRANET_OPENCODE_INHERIT_PROXY_ENVIRONMENT: "1",
      },
    },
    {
      name: "network timeout stderr",
      blocker: "GENERATION_OPENCODE_NETWORK_TIMEOUT",
      stderr: "model gateway request timed out after 120000ms",
    },
    {
      name: "ambiguous upstream failure preserves the compatibility blocker",
      blocker: "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED",
      stderr: "403 upstream request failed without classified evidence",
    },
    {
      name: "exit-zero JSONL error event",
      blocker: "GENERATION_OPENCODE_REGION_UNAVAILABLE",
      eventError: {
        name: "ProviderAuthError",
        code: "403",
      },
      stderr: "This model is not available in your region",
    },
    {
      name: "nonzero exit with a JSONL error event and empty stderr",
      blocker: "GENERATION_OPENCODE_REGION_UNAVAILABLE",
      eventError: {
        name: "ProviderAuthError",
        code: "403",
      },
      eventExitCode: 1,
      stderr: "This model is not available in your region",
    },
    {
      name: "ambiguous exit-zero JSONL error event preserves the compatibility blocker",
      blocker: "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED",
      eventError: {
        name: "UnknownError",
        code: "403",
      },
      stderr: "upstream request failed without classified evidence",
    },
  ];

  for (const fixture of cases) {
    await t.test(fixture.name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        simpleRuntime: true,
        runPreflight: false,
        envOverrides: fixture.envOverrides,
        mutate({ kind, result }) {
          if (kind !== "preflight") return result;
          if (fixture.eventError) {
            const [sourceEvent] = parseEvents(result.stdout);
            const eventResult = outputResult(`${JSON.stringify({
              type: "error",
              sessionID: sourceEvent.sessionID,
              error: {
                name: fixture.eventError.name,
                data: {
                  code: fixture.eventError.code,
                  message: fixture.stderr,
                },
              },
            })}\n`);
            return {
              ...eventResult,
              exitCode: fixture.eventExitCode ?? eventResult.exitCode,
            };
          }
          if (fixture.errorCode) {
            const error = new Error("fixture model-host failure");
            error.code = fixture.errorCode;
            error.stdout = result.stdout;
            error.stderr = fixture.stderr;
            throw error;
          }
          return {
            ...result,
            exitCode: 1,
            stderr: fixture.stderr,
            stderrBytes: Buffer.byteLength(fixture.stderr),
          };
        },
      });
      await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });

      const diagnosis = await prepared.runtime.scriptDevelopment.preflight();

      assert.equal(diagnosis.ready, false);
      assert.deepEqual(diagnosis.blockers, [fixture.blocker]);
      const diagnosisJson = JSON.stringify(diagnosis);
      assert.doesNotMatch(
        diagnosisJson,
        /Forbidden|authentication failed|not available in your region|leaked-user|leaked-password|9300/i,
      );
      if (fixture.stderr) assert.equal(diagnosisJson.includes(fixture.stderr), false);
      if (fixture.envOverrides?.HTTP_PROXY) {
        assert.equal(diagnosisJson.includes(fixture.envOverrides.HTTP_PROXY), false);
      }
      let publicError = null;
      try {
        await prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        );
      } catch (error) {
        publicError = error;
      }
      assert.equal(publicError?.code, "GENERATION_CONFIGURATION_BLOCKED");
      const publicErrorJson = JSON.stringify({
          message: publicError?.message,
          status: publicError?.status,
          code: publicError?.code,
          details: publicError?.details,
        });
      assert.doesNotMatch(
        publicErrorJson,
        /stderr|Forbidden|authentication failed|not available in your region|leaked-user|leaked-password|9300/i,
      );
      if (fixture.stderr) assert.equal(publicErrorJson.includes(fixture.stderr), false);
      if (fixture.envOverrides?.HTTP_PROXY) {
        assert.equal(publicErrorJson.includes(fixture.envOverrides.HTTP_PROXY), false);
      }
      assert.equal(prepared.harness.sessions.size, 0);
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("the default runtime requires an operator-selected model and never chooses one for the user", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    envOverrides: {
      OPENCODE_MODEL: undefined,
      OPENCODE_VARIANT: undefined,
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(
    prepared.runtime.diagnosis.blockers,
    ["GENERATION_OPENCODE_MODEL_SELECTION_REQUIRED"],
  );
  assert.equal(prepared.harness.calls.length, 0);
});

test("the default runtime rejects an orphan variant instead of pairing it with a hidden model", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    envOverrides: {
      OPENCODE_MODEL: undefined,
      OPENCODE_VARIANT: "fixture-variant",
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(
    prepared.runtime.diagnosis.blockers,
    ["GENERATION_OPENCODE_VARIANT_SELECTION_INVALID"],
  );
  assert.equal(prepared.harness.calls.length, 0);
});

test("the default runtime leaves the provider-specific variant optional", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    envOverrides: {
      OPENCODE_MODEL: "another-provider/another-model",
      OPENCODE_VARIANT: undefined,
    },
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();

  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis));
  assert.equal(diagnosis.combination.provider, "another-provider");
  assert.equal(diagnosis.combination.model, "another-provider/another-model");
  assert.equal(diagnosis.doctorReceipt.capabilityBinding.variant, null);
  const preflightCall = prepared.harness.calls.find(({ kind }) => kind === "preflight");
  assert.equal(preflightCall.options.args.includes("--variant"), false);
  prepared.harness.reset();

  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  const generationCall = prepared.harness.calls.find(({ kind }) => kind === "generation");
  assert.equal(
    generationCall.options.args[generationCall.options.args.indexOf("--model") + 1],
    "another-provider/another-model",
  );
  assert.equal(generationCall.options.args.includes("--variant"), false);
});

test("the simple doctor binds an exact content-free seed bundle inventory", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();
  const binding = diagnosis.doctorReceipt.capabilityBinding;
  assert.equal(binding.schemaVersion, "intranet-opencode-capability-binding.simple.v3");
  assert.deepEqual(binding.windowsJobRunner, {
    contractVersion: "intranet-windows-job-runner.v1",
    executableDigest: windowsJobRunnerExecutableDigest,
    manifestDigest: windowsJobRunnerManifestDigest,
  });
  assert.deepEqual(binding.seedBundle, {
    id: neutralSeedBundle.id,
    entry: neutralSeedBundle.entry,
    manifestDigest: neutralSeedBundle.manifest.sha256,
    bundleDigest: neutralSeedBundle.digest,
    files: neutralSeedBundle.files.map(({ path: filePath, sha256 }) => ({
      path: filePath,
      sha256,
    })),
  });
  assert.equal(diagnosis.doctorReceipt.capabilityBindingDigest, digest(binding));
  assert.deepEqual(Object.keys(binding.seedBundle).sort(), [
    "bundleDigest", "entry", "files", "id", "manifestDigest",
  ]);
  for (const file of binding.seedBundle.files) {
    assert.deepEqual(Object.keys(file).sort(), ["path", "sha256"]);
  }
  assert.doesNotMatch(JSON.stringify(binding), /example\.com|generate code here/u);

  const request = fixtureGenerationRequest(prepared.profile.generationProfile);
  request.frozenInput.doctorReceipt.capabilityBinding.seedBundle.entry = "tests/unreviewed.spec.ts";
  request.frozenInput.doctorReceipt.capabilityBindingDigest = digest(
    request.frozenInput.doctorReceipt.capabilityBinding,
  );
  request.frozenInput.doctorReceipt.digest = digest(withoutDigest(request.frozenInput.doctorReceipt));
  request.inputDigest = digest(request.frozenInput);
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(request),
    (error) => error?.code === "GENERATION_TARGET_SNAPSHOT_CHANGED",
  );
  assert.deepEqual(prepared.harness.calls, []);
});

test("the default runtime passes unfamiliar safe model and variant identifiers without a product whitelist", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    envOverrides: {
      OPENCODE_MODEL: "custom+provider/model~preview",
      OPENCODE_VARIANT: "reasoning=maximum",
    },
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();

  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis));
  assert.equal(diagnosis.combination.model, "custom+provider/model~preview");
  const preflightCall = prepared.harness.calls.find(({ kind }) => kind === "preflight");
  assert.equal(
    preflightCall.options.args[preflightCall.options.args.indexOf("--model") + 1],
    "custom+provider/model~preview",
  );
  assert.equal(
    preflightCall.options.args[preflightCall.options.args.indexOf("--variant") + 1],
    "reasoning=maximum",
  );
});

test("the default runtime rejects an invalid model selection before invoking OpenCode", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    envOverrides: {
      OPENCODE_MODEL: "fixture-provider/model with spaces",
      OPENCODE_VARIANT: "max",
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, ["GENERATION_OPENCODE_MODEL_SELECTION_INVALID"]);
  assert.equal(prepared.harness.calls.length, 0);
});

test("the default runtime rejects an invalid variant selection before invoking OpenCode", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    envOverrides: {
      OPENCODE_MODEL: "fixture-provider/fixture-model",
      OPENCODE_VARIANT: "max --verbose",
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, ["GENERATION_OPENCODE_VARIANT_SELECTION_INVALID"]);
  assert.equal(prepared.harness.calls.length, 0);
});

test("simple runtime isolates ambient OpenCode config while preserving user authentication storage", async (t) => {
  let hostHome;
  let hostConfig;
  let hostData;
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    envOverrides: ({ temporaryRoot }) => {
      hostHome = path.join(temporaryRoot, "user-home");
      hostConfig = path.join(temporaryRoot, "user-config");
      hostData = path.join(temporaryRoot, "user-data");
      return {
        HOME: hostHome,
        USERPROFILE: hostHome,
        APPDATA: path.join(hostHome, "AppData", "Roaming"),
        LOCALAPPDATA: path.join(hostHome, "AppData", "Local"),
        XDG_CONFIG_HOME: hostConfig,
        XDG_DATA_HOME: hostData,
      };
    },
    mutate({ kind, options, result }) {
      if (kind !== "debug-config" || options.env.XDG_CONFIG_HOME !== hostConfig) return result;
      const config = JSON.parse(result.stdout);
      config.mcp["ambient-user-mcp"] = {
        type: "local",
        command: ["ambient-user-command"],
        enabled: true,
      };
      return outputResult(`${JSON.stringify(config)}\n`);
    },
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();

  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis));
  const debugCall = prepared.harness.calls.find(({ kind }) => kind === "debug-config");
  assert.ok(debugCall);
  assert.equal(debugCall.options.env.HOME, hostHome);
  assert.equal(debugCall.options.env.USERPROFILE, hostHome);
  assert.equal(debugCall.options.env.XDG_DATA_HOME, hostData);
  assert.notEqual(debugCall.options.env.XDG_CONFIG_HOME, hostConfig);
  assert.equal(isStrictlyInside(debugCall.options.cwd, debugCall.options.env.XDG_CONFIG_HOME), true);
});

test("simple runtime keeps built-in OAuth providers available under pure mode", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    mutate({ kind, options, result }) {
      if (kind !== "preflight" || options.env.OPENCODE_DISABLE_DEFAULT_PLUGINS !== "1") return result;
      return outputResult("", { exitCode: 1, stderr: "built-in OAuth provider is disabled\n" });
    },
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();

  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis));
  const preflightCall = prepared.harness.calls.find(({ kind }) => kind === "preflight");
  assert.ok(preflightCall);
  assert.equal(preflightCall.options.args[0], "--pure");
  assert.equal(preflightCall.options.env.OPENCODE_DISABLE_DEFAULT_PLUGINS, undefined);
});

test("simple generation pins the model observed by the first user-triggered preflight", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    envOverrides: {
      OPENCODE_MODEL: "fixture-provider/fixture-model",
      OPENCODE_VARIANT: "max",
    },
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });
  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();
  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis));
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  const generationCall = prepared.harness.calls.find(({ kind }) => kind === "generation");
  assert.ok(generationCall);
  assert.equal(
    generationCall.options.args[generationCall.options.args.indexOf("--model") + 1],
    "fixture-provider/fixture-model",
  );
  assert.equal(generationCall.options.args[generationCall.options.args.indexOf("--variant") + 1], "max");
});

test("simple preflight rejects a CLI that ignores the explicitly selected model", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_probe") return result;
      const exported = JSON.parse(result.stdout);
      for (const message of exported.messages) {
        if (message.info?.role !== "assistant") continue;
        message.info.providerID = "opencode";
        message.info.modelID = "big-pickle";
      }
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();

  assert.equal(diagnosis.ready, false);
  assert.deepEqual(diagnosis.blockers, ["GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED"]);
  assert.equal(diagnosis.combination.model, "fixture-provider/fixture-model");
});

test("simple preflight accepts additive metadata in the OpenCode export envelope", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_probe") return result;
      const exported = JSON.parse(result.stdout);
      exported.metadata = { upstream: "additive" };
      exported.messages[0].metadata = { upstream: "additive" };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();

  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis));
});

test("simple local doctor reports OpenCode availability without calling a model", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
  });

  const diagnosis = await prepared.runtime.scriptDevelopment.doctor();

  assert.equal(prepared.harness.calls.length, 0);
  assert.equal(diagnosis.toolAvailable, true);
  assert.equal(diagnosis.toolStatus, "available");
  assert.equal(Object.hasOwn(diagnosis.compatibility, "observedVersion"), false);
  assert.equal(Object.hasOwn(diagnosis.compatibility, "verifiedReferenceVersion"), false);
});

test("simple explicit preflight fails closed when an effective-config capability is missing", async (t) => {
  const cases = [
    {
      name: "debug config is not JSON",
      missing: "cli.debug-config-json",
      mutate({ kind, result }) {
        return kind === "debug-config" ? outputResult("not-json\n") : result;
      },
    },
    {
      name: "pure configuration isolation is absent",
      missing: "config.pure-isolation",
      mutate({ kind, result }) {
        if (kind !== "debug-config") return result;
        const config = JSON.parse(result.stdout);
        config.plugin = ["ambient-plugin"];
        return outputResult(`${JSON.stringify(config)}\n`);
      },
    },
    {
      name: "permission and agent option shape is absent",
      missing: "config.permission-agent-options",
      mutate({ kind, result }) {
        if (kind !== "debug-config") return result;
        const config = JSON.parse(result.stdout);
        delete config.agent["playwright-test-planner"].options;
        return outputResult(`${JSON.stringify(config)}\n`);
      },
    },
  ];

  for (const fixture of cases) {
    await t.test(fixture.name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        simpleRuntime: true,
        runPreflight: false,
        mutate: fixture.mutate,
      });
      await prepared.runtime.scriptDevelopment.configureTarget({
        baseUrl: "https://example.com/app",
      });

      const diagnosis = await prepared.runtime.scriptDevelopment.preflight();

      assert.equal(diagnosis.ready, false);
      assert.deepEqual(diagnosis.blockers, ["GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED"]);
      assert.equal(diagnosis.compatibility.status, "unsupported");
      assert.deepEqual(
        diagnosis.compatibility.missingCapabilities.map(({ id }) => id),
        [fixture.missing],
      );
      assert.equal(
        diagnosis.compatibility.verifiedCapabilities.includes(fixture.missing),
        false,
      );
      assert.equal(prepared.harness.calls.some(({ kind }) => kind === "preflight"), false);
      const debugCall = prepared.harness.calls.find(({ kind }) => kind === "debug-config");
      assert.ok(debugCall);
      for (const key of [
        "AIAUTOTEST_NODE_PATH",
        "AIAUTOTEST_MCP_LAUNCHER_PATH",
        "AIAUTOTEST_PLAYWRIGHT_CLI_PATH",
      ]) {
        assert.equal(debugCall.options.env[key].includes("\\"), false);
      }
      assert.equal(prepared.harness.sessions.size, 0);
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
      assert.doesNotMatch(JSON.stringify(diagnosis), /auth\.json|provider-secret|stdout|stderr/i);
    });
  }
});

test("simple preflight retries one transient command-subtask contract miss in a fresh session", async (t) => {
  let preflightCalls = 0;
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    mutate({ kind, result }) {
      if (kind !== "preflight" || preflightCalls++ > 0) return result;
      const events = parseEvents(result.stdout);
      const task = events.find((event) => event.type === "tool_use");
      task.part.state.input.command = "incompatible-command";
      return outputResult(`${events.map(JSON.stringify).join("\n")}\n`);
    },
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();

  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis));
  assert.equal(preflightCalls, 3);
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("simple preflight rejects a command capability that cannot resume the same root session", async (t) => {
  let preflightCalls = 0;
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    mutate({ kind, result }) {
      if (kind !== "preflight" || ++preflightCalls !== 2) return result;
      return {
        ...result,
        exitCode: 1,
        stderr: "fixture resume command failed",
      };
    },
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();

  assert.equal(preflightCalls, 2);
  assert.equal(diagnosis.ready, false);
  assert.deepEqual(diagnosis.blockers, ["GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED"]);
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("doctor does not delete a foreign resumed root absent from the isolated stage inventory", async (t) => {
  let preflightCalls = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      if (kind !== "preflight" || ++preflightCalls !== 2) return result;
      const events = parseEvents(result.stdout);
      for (const event of events) event.sessionID = "ses_fixture_other_root";
      return outputResult(`${events.map(JSON.stringify).join("\n")}\n`);
    },
  });

  assert.equal(preflightCalls, 2);
  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, [
    "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED",
  ]);
  assert.deepEqual(
    prepared.runtime.diagnosis.compatibility.missingCapabilities.map(({ id }) => id),
    ["cli.session-delete", "generation.command-subtask-v1"],
  );
  assert.equal(prepared.harness.calls.some(({ kind, sessionId }) => (
    kind === "delete" && sessionId === "ses_fixture_other_root"
  )), false);
  assert.deepEqual([...prepared.harness.sessions], ["ses_fixture_other_root"]);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("doctor deletes a resumed root only after the isolated stage inventory binds it", async (t) => {
  let preflightCalls = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, options, result }) {
      if (kind === "preflight" && ++preflightCalls === 2) {
        const events = parseEvents(result.stdout);
        for (const event of events) event.sessionID = "ses_fixture_other_root";
        return outputResult(`${events.map(JSON.stringify).join("\n")}\n`);
      }
      if (kind !== "session-list" || preflightCalls !== 2) return result;
      const sessions = JSON.parse(result.stdout);
      sessions.push({
        id: "ses_fixture_other_root",
        title: "unexpected-resume-root",
        updated: 3,
        created: 2,
        projectId: "fixture-project",
        directory: options.cwd,
      });
      return outputResult(`${JSON.stringify(sessions)}\n`);
    },
  });

  assert.equal(preflightCalls, 2);
  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, [
    "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED",
  ]);
  assert.deepEqual(
    prepared.runtime.diagnosis.compatibility.missingCapabilities.map(({ id }) => id),
    ["generation.command-subtask-v1"],
  );
  assert.ok(prepared.harness.calls.some(({ kind, sessionId }) => (
    kind === "delete" && sessionId === "ses_fixture_other_root"
  )));
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("doctor never directly deletes an unverified child from a malformed resumed event", async (t) => {
  let preflightCalls = 0;
  const foreignChildSessionId = "ses_fixture_foreign_child";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      if (kind !== "preflight" || ++preflightCalls !== 2) return result;
      const events = parseEvents(result.stdout);
      const task = events.find((event) => event.type === "tool_use");
      task.part.state.input.command = "incompatible-command";
      task.part.state.metadata.sessionId = foreignChildSessionId;
      return outputResult(`${events.map(JSON.stringify).join("\n")}\n`);
    },
  });

  assert.equal(preflightCalls, 2);
  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, [
    "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED",
  ]);
  assert.deepEqual(
    prepared.runtime.diagnosis.compatibility.missingCapabilities.map(({ id }) => id),
    ["generation.command-subtask-v1"],
  );
  assert.equal(prepared.harness.calls.some(({ kind, sessionId }) => (
    kind === "delete" && sessionId === foreignChildSessionId
  )), false);
  assert.ok(prepared.harness.calls.some(({ kind, sessionId }) => (
    kind === "delete" && sessionId === "ses_fixture_preflight"
  )));
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("doctor never deletes an observed child when cleanup session inventory fails", async (t) => {
  let preflightCalls = 0;
  const foreignChildSessionId = "ses_fixture_foreign_child";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      if (kind === "preflight" && ++preflightCalls === 2) {
        const events = parseEvents(result.stdout);
        const task = events.find((event) => event.type === "tool_use");
        task.part.state.input.command = "incompatible-command";
        task.part.state.metadata.sessionId = foreignChildSessionId;
        return outputResult(`${events.map(JSON.stringify).join("\n")}\n`);
      }
      return kind === "session-list" && preflightCalls === 2
        ? outputResult("not-json\n")
        : result;
    },
  });

  assert.equal(preflightCalls, 2);
  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, [
    "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED",
  ]);
  assert.deepEqual(
    prepared.runtime.diagnosis.compatibility.missingCapabilities.map(({ id }) => id),
    ["cli.session-delete", "generation.command-subtask-v1"],
  );
  assert.equal(prepared.harness.calls.some(({ kind, sessionId }) => (
    kind === "delete" && sessionId === foreignChildSessionId
  )), false);
  assert.equal(prepared.harness.calls.some(({ kind, sessionId }) => (
    kind === "delete" && sessionId === "ses_fixture_preflight"
  )), false);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("doctor rejects a resumed command that reuses the first child session", async (t) => {
  let firstChildSessionId = null;
  let preflightCalls = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      if (kind !== "preflight") return result;
      preflightCalls += 1;
      const events = parseEvents(result.stdout);
      const task = events.find((event) => event.type === "tool_use");
      if (preflightCalls === 1) firstChildSessionId = task.part.state.metadata.sessionId;
      else task.part.state.metadata.sessionId = firstChildSessionId;
      return outputResult(`${events.map(JSON.stringify).join("\n")}\n`);
    },
  });

  assert.equal(preflightCalls, 2);
  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, [
    "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED",
  ]);
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("doctor rejects model drift in the resumed command task carrier", async (t) => {
  let preflightCalls = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      if (kind !== "preflight" || ++preflightCalls !== 2) return result;
      const events = parseEvents(result.stdout);
      const task = events.find((event) => event.type === "tool_use");
      task.part.state.metadata.model = { providerID: "opencode", modelID: "big-pickle" };
      return outputResult(`${events.map(JSON.stringify).join("\n")}\n`);
    },
  });

  assert.equal(preflightCalls, 2);
  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, [
    "GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED",
  ]);
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("simple preflight treats unsupported model selection arguments as a capability miss", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    mutate({ kind, result }) {
      return kind === "preflight"
        ? {
            ...result,
            exitCode: 1,
            stderr: "unknown option --variant\n",
            stderrBytes: Buffer.byteLength("unknown option --variant\n"),
          }
        : result;
    },
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();

  assert.equal(diagnosis.ready, false);
  assert.deepEqual(diagnosis.blockers, ["GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED"]);
  assert.deepEqual(
    diagnosis.compatibility.missingCapabilities.map(({ id }) => id),
    ["cli.required-command-arguments"],
  );
  assert.equal(prepared.harness.calls.some(({ kind }) => kind === "cli-version"), false);
});

test("simple preflight preserves an unsupported variant failure when no session was created", async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    mutate({ kind, result }) {
      if (kind === "preflight") {
        return {
          ...result,
          exitCode: 1,
          stdout: "",
          stdoutBytes: 0,
          stderr: "unknown option --variant\n",
          stderrBytes: Buffer.byteLength("unknown option --variant\n"),
        };
      }
      return kind === "session-list" ? outputResult("[]\n") : result;
    },
  });
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();

  assert.equal(diagnosis.ready, false);
  assert.deepEqual(diagnosis.blockers, ["GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED"]);
  assert.deepEqual(
    diagnosis.compatibility.missingCapabilities.map(({ id }) => id),
    ["cli.required-command-arguments", "cli.session-delete"],
  );
});

test("simple PATH discovery accepts an updated Windows npm wrapper without pinning its text", {
  skip: process.platform !== "win32",
}, async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    useDefaultCliProbe: true,
    envOverrides: ({ temporaryRoot }) => ({
      OPENCODE_CLI_PATH: path.join(temporaryRoot, "npm", "opencode.cmd"),
    }),
    async beforeRuntime({ temporaryRoot }) {
      await createWindowsNpmOpenCodeFixture(temporaryRoot, {
        shimSource: "@echo off\r\nREM wrapper layout changed upstream\r\n\"%~dp0\\node_modules\\opencode-ai\\bin\\opencode.exe\" %*\r\n",
      });
    },
  });

  assert.equal(
    typeof prepared.runtime.scriptDevelopment.getTargetConfiguration,
    "function",
    JSON.stringify(prepared.runtime.diagnosis),
  );
  assert.equal(prepared.runtime.diagnosis.toolAvailable, true);
  assert.equal(prepared.harness.calls.length, 0);
});

test("simple discovery accepts a stable native OpenCode executable outside npm topology", {
  skip: process.platform !== "win32",
}, async (t) => {
  const prepared = await prepareRuntime(t, {
    simpleRuntime: true,
    runPreflight: false,
    useDefaultCliProbe: true,
    envOverrides: ({ temporaryRoot }) => ({
      OPENCODE_CLI_PATH: path.join(temporaryRoot, "tools", "opencode.exe"),
    }),
    async beforeRuntime({ temporaryRoot }) {
      const executablePath = path.join(temporaryRoot, "tools", "opencode.exe");
      await mkdir(path.dirname(executablePath), { recursive: true });
      await writeFile(executablePath, "fixture standalone OpenCode executable", "utf8");
    },
  });

  assert.equal(prepared.runtime.diagnosis.toolAvailable, true);
  assert.equal(prepared.runtime.diagnosis.toolStatus, "available");
  assert.equal(prepared.harness.calls.length, 0);
});

test("runtime startup and local doctor are model-off until explicit preflight", async (t) => {
  const prepared = await prepareRuntime(t, { runPreflight: false });
  assert.equal(prepared.harness.calls.length, 0);
  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, ["GENERATION_DOCTOR_NOT_RUN"]);

  const local = await prepared.runtime.scriptDevelopment.doctor();
  assert.equal(local.ready, false);
  assert.equal(prepared.harness.calls.length, 0);
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_CONFIGURATION_BLOCKED",
  );
  assert.equal(prepared.harness.calls.length, 0);

  const [preflight, concurrent] = await Promise.all([
    prepared.runtime.scriptDevelopment.preflight(),
    prepared.runtime.scriptDevelopment.preflight(),
  ]);
  assert.equal(preflight.ready, true, JSON.stringify(preflight));
  assert.deepEqual(concurrent, preflight);
  assert.ok(prepared.harness.calls.length > 0);
  const callCount = prepared.harness.calls.length;
  assert.deepEqual(await prepared.runtime.scriptDevelopment.preflight(), preflight);
  assert.equal(prepared.harness.calls.length, callCount);
});

test("Windows doctor rejects an unsupported Job Object host before any model-backed process", {
  skip: process.platform !== "win32",
}, async (t) => {
  const prepared = await prepareRuntime(t, {
    getWindowsBuild: () => 14_392,
    runPreflight: false,
  });

  assert.equal(prepared.harness.calls.length, 0);
  const local = await prepared.runtime.scriptDevelopment.doctor();
  assert.equal(local.ready, false);
  assert.deepEqual(local.blockers, ["GENERATION_WINDOWS_JOB_RUNNER_UNSUPPORTED"]);
  assert.equal(prepared.harness.calls.length, 0);

  const preflight = await prepared.runtime.scriptDevelopment.preflight();
  assert.equal(preflight.ready, false);
  assert.deepEqual(preflight.blockers, ["GENERATION_WINDOWS_JOB_RUNNER_UNSUPPORTED"]);
  assert.equal(prepared.harness.calls.length, 0);
});

test("doctor revalidates the frozen Windows Job Runner identity before any model-backed process", async (t) => {
  const prepared = await prepareRuntime(t, {
    isolateWorkspace: true,
    runPreflight: false,
    simpleRuntime: true,
  });
  const carrierPath = path.join(
    prepared.workspaceRoot,
    "config",
    "intranet-opencode",
    "bin",
    "intranet-windows-job-runner.exe.hex",
  );
  await prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com/app" });
  await writeFile(carrierPath, "identity drift", "utf8");

  const local = await prepared.runtime.scriptDevelopment.doctor();
  assert.equal(local.ready, false);
  assert.deepEqual(local.blockers, ["GENERATION_WINDOWS_JOB_RUNNER_IDENTITY_CHANGED"]);
  assert.equal(prepared.harness.calls.length, 0);

  const preflight = await prepared.runtime.scriptDevelopment.preflight();
  assert.equal(preflight.ready, false);
  assert.deepEqual(preflight.blockers, ["GENERATION_WINDOWS_JOB_RUNNER_IDENTITY_CHANGED"]);
  assert.equal(prepared.harness.calls.length, 0);
});

test("runtime readiness payloads do not expose or pin an OpenCode version", async (t) => {
  const prepared = await prepareRuntime(t, { useCoreOnboarding: true });
  const diagnosis = prepared.runtime.diagnosis;

  for (const value of [
    diagnosis.combination,
    diagnosis.supportedCombination,
    diagnosis.compatibility,
    diagnosis.doctorReceipt,
  ]) {
    assert.equal(Object.hasOwn(value, "openCodeVersion"), false);
    assert.equal(Object.hasOwn(value, "openCodeVersionPolicy"), false);
    assert.equal(Object.hasOwn(value, "openCodeVerifiedReferenceVersion"), false);
    assert.equal(Object.hasOwn(value, "observedVersion"), false);
    assert.equal(Object.hasOwn(value, "verifiedReferenceVersion"), false);
  }
});

test("runtime-configurable profiles start with an empty service-session target", async (t) => {
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({
      temporaryRoot,
      targetClass: "runtime-configurable",
      targetRef: { kind: "runtime-configurable-target", id: "TARGET-000001" },
    }),
    envOverrides: { FIXTURE_BASE_URL: undefined },
    runPreflight: false,
    useCoreOnboarding: true,
  });

  assert.deepEqual(await prepared.runtime.scriptDevelopment.getTargetConfiguration(), {
    targetClass: "runtime-configurable",
    editable: true,
    persistence: "service-session",
    baseUrl: null,
  });
  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, ["GENERATION_DOCTOR_NOT_RUN"]);
  assert.equal(prepared.harness.calls.length, 0);
});

test("an empty runtime target blocks only preflight, generation, and execution with TARGET_REQUIRED", async (t) => {
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({
      temporaryRoot,
      targetClass: "runtime-configurable",
      targetRef: { kind: "runtime-configurable-target", id: "TARGET-000001" },
    }),
    envOverrides: { FIXTURE_BASE_URL: undefined },
    runPreflight: false,
    useCoreOnboarding: true,
  });

  const preflight = await prepared.runtime.scriptDevelopment.preflight();
  assert.deepEqual(preflight.blockers, ["TARGET_REQUIRED"]);
  assert.equal(prepared.harness.calls.length, 0);
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "TARGET_REQUIRED",
  );
  await assert.rejects(
    prepared.runtime.resolveExecutionTarget({
      projectId: prepared.profile.generationProfile.projectId,
      profileSnapshot: structuredClone(prepared.profile.generationProfile),
      targetRef: structuredClone(prepared.profile.generationProfile.targetRef),
    }),
    (error) => error?.code === "TARGET_REQUIRED",
  );
});

test("a runtime-configurable target accepts any normalized HTTP or HTTPS URL for the service session", async (t) => {
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({
      temporaryRoot,
      targetClass: "runtime-configurable",
      targetRef: { kind: "runtime-configurable-target", id: "TARGET-000001" },
    }),
    envOverrides: { FIXTURE_BASE_URL: undefined },
    runPreflight: false,
    useCoreOnboarding: true,
  });
  prepared.harness.reset();

  const configured = await prepared.runtime.scriptDevelopment.configureTarget({
    baseUrl: "  HTTPS://Example.COM:443/app/../login  ",
  });

  assert.deepEqual(configured, {
    targetClass: "runtime-configurable",
    editable: true,
    persistence: "service-session",
    baseUrl: "https://example.com/login",
  });
  assert.equal(prepared.harness.calls.length, 0);
  assert.deepEqual((await prepared.runtime.scriptDevelopment.doctor()).blockers, ["GENERATION_DOCTOR_NOT_RUN"]);
  const executionTarget = await prepared.runtime.resolveExecutionTarget({
    projectId: prepared.profile.generationProfile.projectId,
    profileSnapshot: structuredClone(prepared.profile.generationProfile),
    targetRef: structuredClone(prepared.profile.generationProfile.targetRef),
  });
  assert.equal(executionTarget.baseURL, "https://example.com/login");
  await assert.rejects(
    prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "ftp://example.com/tests" }),
    (error) => error?.code === "GENERATION_BASE_URL_INVALID",
  );
});

test("a neutral-loopback SUT URL can be changed for the service session without invoking OpenCode", async (t) => {
  const prepared = await prepareRuntime(t);
  const originalReceiptDigest = prepared.runtime.diagnosis.doctorReceipt.digest;
  prepared.harness.reset();

  assert.deepEqual(await prepared.runtime.scriptDevelopment.getTargetConfiguration(), {
    targetClass: "neutral-loopback",
    editable: true,
    persistence: "service-session",
    baseUrl: "http://127.0.0.1:4173",
  });
  const configured = await prepared.runtime.scriptDevelopment.configureTarget({
    baseUrl: "http://127.0.0.1:4319/app",
  });
  assert.deepEqual(configured, {
    targetClass: "neutral-loopback",
    editable: true,
    persistence: "service-session",
    baseUrl: "http://127.0.0.1:4319/app",
  });
  assert.equal(prepared.harness.calls.length, 0);
  assert.deepEqual((await prepared.runtime.scriptDevelopment.doctor()).blockers, ["GENERATION_DOCTOR_NOT_RUN"]);
  assert.notEqual(prepared.runtime.diagnosis.doctorReceipt?.digest, originalReceiptDigest);

  const executionTarget = await prepared.runtime.resolveExecutionTarget({
    projectId: prepared.profile.generationProfile.projectId,
    profileSnapshot: structuredClone(prepared.profile.generationProfile),
    targetRef: structuredClone(prepared.profile.generationProfile.targetRef),
  });
  assert.equal(executionTarget.baseURL, "http://127.0.0.1:4319/app");
  await assert.rejects(
    prepared.runtime.scriptDevelopment.configureTarget({ baseUrl: "https://example.com" }),
    (error) => error?.code === "GENERATION_BASE_URL_NOT_LOOPBACK",
  );
  await assert.rejects(
    prepared.runtime.scriptDevelopment.configureTarget({
      baseUrl: new String("http://127.0.0.1:4320/object-coercion"),
    }),
    (error) => error?.code === "GENERATION_BASE_URL_INVALID",
  );
});

test("target reconfiguration waits for an active preflight and invalidates its completed receipt", async (t) => {
  const enteredPreflight = createDeferred();
  const releasePreflight = createDeferred();
  let held = false;
  t.after(() => releasePreflight.resolve());
  const prepared = await prepareRuntime(t, {
    runPreflight: false,
    async beforeInvoke({ kind }) {
      if (kind === "preflight" && !held) {
        held = true;
        enteredPreflight.resolve();
        await releasePreflight.promise;
      }
    },
  });

  const preflightPromise = prepared.runtime.scriptDevelopment.preflight();
  await enteredPreflight.promise;
  let configurationSettled = false;
  const configurationPromise = prepared.runtime.scriptDevelopment.configureTarget({
    baseUrl: "http://127.0.0.1:4321/concurrent-preflight",
  }).finally(() => {
    configurationSettled = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(configurationSettled, false, "configuration must not mutate a target under preflight");

  releasePreflight.resolve();
  const [preflight, configuration] = await Promise.all([preflightPromise, configurationPromise]);
  assert.equal(preflight.ready, true);
  assert.equal(configuration.baseUrl, "http://127.0.0.1:4321/concurrent-preflight");
  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, ["GENERATION_DOCTOR_NOT_RUN"]);
});

test("target reconfiguration cannot mix target stages or clear a lease during generation", async (t) => {
  const enteredGeneration = createDeferred();
  const releaseGeneration = createDeferred();
  let held = false;
  t.after(() => releaseGeneration.resolve());
  const prepared = await prepareRuntime(t, {
    async beforeInvoke({ kind }) {
      if (kind === "generation" && !held) {
        held = true;
        enteredGeneration.resolve();
        await releaseGeneration.promise;
      }
    },
  });
  prepared.harness.reset();

  const generationPromise = prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  await enteredGeneration.promise;
  let configurationSettled = false;
  const configurationPromise = prepared.runtime.scriptDevelopment.configureTarget({
    baseUrl: "http://127.0.0.1:4322/after-generation",
  }).finally(() => {
    configurationSettled = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(configurationSettled, false, "configuration must wait for the complete generation stage");

  releaseGeneration.resolve();
  const [output, configuration] = await Promise.all([generationPromise, configurationPromise]);
  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(configuration.baseUrl, "http://127.0.0.1:4322/after-generation");
  const targetBoundCalls = prepared.harness.calls.filter(({ kind }) => (
    ["generation", "playwright-json-validation"].includes(kind)
  ));
  assert.deepEqual(targetBoundCalls.map(({ kind }) => kind), [
    "generation",
    "generation",
    "generation",
    "playwright-json-validation",
  ]);
  assert.deepEqual(
    [...new Set(targetBoundCalls.map(({ options }) => options.env.AIAUTOTEST_TARGET_BASE_URL))],
    ["http://127.0.0.1:4173"],
  );
  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, ["GENERATION_DOCTOR_NOT_RUN"]);
});

test("develop rejects a doctor receipt from an earlier atomic target generation before spawn", async (t) => {
  const prepared = await prepareRuntime(t);
  const request = fixtureGenerationRequest(prepared.profile.generationProfile);
  request.frozenInput.doctorReceipt = structuredClone(prepared.runtime.diagnosis.doctorReceipt);
  request.inputDigest = digest(request.frozenInput);

  await prepared.runtime.scriptDevelopment.configureTarget({
    baseUrl: "http://127.0.0.1:4323/new-generation",
  });
  const nextDiagnosis = await prepared.runtime.scriptDevelopment.preflight();
  assert.equal(nextDiagnosis.ready, true, JSON.stringify(nextDiagnosis));
  assert.notEqual(nextDiagnosis.doctorReceipt.digest, request.frozenInput.doctorReceipt.digest);
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(request),
    (error) => error?.code === "GENERATION_TARGET_SNAPSHOT_CHANGED",
  );
  assert.equal(prepared.harness.calls.length, 0);
});

test("develop rejects an empty doctor receipt instead of bypassing the active target snapshot", async (t) => {
  const prepared = await prepareRuntime(t);
  const request = fixtureGenerationRequest(prepared.profile.generationProfile);
  request.frozenInput.doctorReceipt = {};
  request.inputDigest = digest(request.frozenInput);
  assert.deepEqual(request.frozenInput.doctorReceipt, {});
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(request),
    (error) => error?.code === "GENERATION_TARGET_SNAPSHOT_CHANGED",
  );
  assert.equal(prepared.harness.calls.length, 0);
});

test("an A to B to A target cycle receives a new monotonic snapshot identity", async (t) => {
  const fixedNow = "2026-08-04T00:00:00.000Z";
  const prepared = await prepareRuntime(t, { now: () => fixedNow });
  const originalDiagnosis = structuredClone(prepared.runtime.diagnosis);
  const originalRequest = fixtureGenerationRequest(prepared.profile.generationProfile);
  originalRequest.frozenInput.doctorReceipt = structuredClone(originalDiagnosis.doctorReceipt);
  originalRequest.inputDigest = digest(originalRequest.frozenInput);

  await prepared.runtime.scriptDevelopment.configureTarget({
    baseUrl: "http://127.0.0.1:4325/intermediate",
  });
  const intermediate = await prepared.runtime.scriptDevelopment.preflight();
  await prepared.runtime.scriptDevelopment.configureTarget({
    baseUrl: "http://127.0.0.1:4173",
  });
  const returned = await prepared.runtime.scriptDevelopment.preflight();

  assert.equal(originalDiagnosis.doctorReceipt.targetGeneration, 1);
  assert.equal(intermediate.doctorReceipt.targetGeneration, 2);
  assert.equal(returned.doctorReceipt.targetGeneration, 3);
  assert.equal(
    returned.doctorReceipt.capabilityBindingDigest,
    originalDiagnosis.doctorReceipt.capabilityBindingDigest,
  );
  assert.notEqual(
    returned.doctorReceipt.targetSnapshotDigest,
    originalDiagnosis.doctorReceipt.targetSnapshotDigest,
  );
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(originalRequest),
    (error) => error?.code === "GENERATION_TARGET_SNAPSHOT_CHANGED",
  );
  assert.equal(prepared.harness.calls.length, 0);
});

test("the execution target lease shares the configure barrier for the complete deterministic Run", async (t) => {
  const prepared = await prepareRuntime(t);
  const targetInput = {
    projectId: prepared.profile.generationProfile.projectId,
    runId: "RUN-TARGET-LEASE",
    profileSnapshot: structuredClone(prepared.profile.generationProfile),
    targetRef: structuredClone(prepared.profile.generationProfile.targetRef),
  };
  assert.equal(typeof prepared.runtime.resolveExecutionTarget.acquireLease, "function");
  const lease = await prepared.runtime.resolveExecutionTarget.acquireLease({
    projectId: targetInput.projectId,
    runId: targetInput.runId,
  });
  t.after(() => lease.release());
  const leasedTarget = await lease.resolve(targetInput);
  assert.equal(leasedTarget.baseURL, "http://127.0.0.1:4173");

  let configurationSettled = false;
  const configurationPromise = prepared.runtime.scriptDevelopment.configureTarget({
    baseUrl: "http://127.0.0.1:4324/after-run",
  }).finally(() => {
    configurationSettled = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(configurationSettled, false, "configure must share the active Run target lease");
  assert.equal((await lease.resolve(targetInput)).baseURL, leasedTarget.baseURL);

  await lease.release();
  const configuration = await configurationPromise;
  assert.equal(configurationSettled, true);
  assert.equal(configuration.baseUrl, "http://127.0.0.1:4324/after-run");
});

test("a different OpenCode version with the same complete protocol contract is admitted", async (t) => {
  const prepared = await prepareRuntime(t, { fakeOpenCodeVersion: "1.19.4" });

  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  assert.deepEqual(prepared.runtime.diagnosis.blockers, []);
  assert.equal(Object.hasOwn(prepared.runtime.diagnosis.doctorReceipt, "openCodeVersion"), false);
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(output.transcriptReceipt.protocols.export, "opencode-export-role-transcript-v2");
});

test("OpenCode capability admission does not invoke or parse a version command", async (t) => {
  const prepared = await prepareRuntime(t, { fakeOpenCodeVersion: "nightly-unparseable" });

  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  assert.equal(prepared.harness.calls.some(({ kind }) => kind === "cli-version"), false);
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.protocolVersion, "playwright-role-output.v2");
});

test("reviewed preflight accepts additive metadata in the OpenCode export envelope", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_preflight") return result;
      const exported = JSON.parse(result.stdout);
      exported.metadata = { upstream: "additive" };
      exported.messages[0].metadata = { upstream: "additive" };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
});

test("generation accepts additive metadata in OpenCode role export envelopes", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (
        kind !== "export"
        || ["ses_fixture_preflight", "ses_fixture_probe", "ses_fixture_probe_resume"].includes(sessionId)
      ) return result;
      const exported = JSON.parse(result.stdout);
      exported.metadata = { upstream: "additive" };
      exported.messages[0].metadata = { upstream: "additive" };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
});

test("generation re-exports a role session that is temporarily pending", async (t) => {
  let plannerExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const input = exported.messages[0].parts[0].state.input;
      exported.messages[0].parts[0].state = {
        status: "pending",
        input,
        raw: "fixture pending input",
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(plannerExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
});

test("generation re-exports a role session that is temporarily running", async (t) => {
  let generatorExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      generatorExportCount += 1;
      if (generatorExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const input = exported.messages[0].parts[0].state.input;
      exported.messages[0].parts[0].state = {
        status: "running",
        input,
        time: { start: 1 },
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(generatorExportCount, 2);
});

test("generation rejects a role tool that disappears between unsettled export snapshots", async (t) => {
  let plannerExportCount = 0;
  const secretPartId = "prt_TOP_SECRET_DISAPPEARING_PENDING_TOOL";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const message = exported.messages[0];
      message.parts.push({
        id: secretPartId,
        sessionID: sessionId,
        messageID: message.info.id,
        type: "tool",
        callID: "call_fixture_disappearing_pending_tool",
        tool: "read",
        state: {
          status: "pending",
          input: { filePath: "plans/fixture.plan.md" },
          raw: "fixture pending input",
        },
      });
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_SNAPSHOT_MISMATCH");
      assert.equal(JSON.stringify(error).includes(secretPartId), false);
      return true;
    },
  );
  assert.equal(plannerExportCount, 2);
});

test("generation rejects reordered role tools between unsettled export snapshots", async (t) => {
  let plannerExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const parts = exported.messages[0].parts;
      const savePlan = parts.find(({ tool }) => tool === "playwright-test_planner_save_plan");
      savePlan.state = {
        status: "pending",
        input: savePlan.state.input,
        raw: "fixture pending input",
      };
      parts.reverse();
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_EXPORT_TOOL_SNAPSHOT_MISMATCH",
  );
  assert.equal(plannerExportCount, 2);
});

test("generation rejects role tools backfilled before an unsettled export snapshot", async (t) => {
  let plannerExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const parts = exported.messages[0].parts;
      const savePlan = parts.find(({ tool }) => tool === "playwright-test_planner_save_plan");
      savePlan.state = {
        status: "pending",
        input: savePlan.state.input,
        raw: "fixture pending input",
      };
      exported.messages[0].parts = parts.filter(
        ({ tool }) => tool !== "playwright-test_planner_setup_page",
      );
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_EXPORT_TOOL_SNAPSHOT_MISMATCH",
  );
  assert.equal(plannerExportCount, 2);
});

test("generation rejects an unauthorized pending role tool before any re-export", async (t) => {
  let plannerExportCount = 0;
  const secretToolName = "TOP-SECRET-UNAUTHORIZED-PENDING-TOOL";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const part = exported.messages[0].parts[0];
      part.tool = secretToolName;
      part.state = {
        status: "pending",
        input: part.state.input,
        raw: "fixture pending input",
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED");
      assert.equal(JSON.stringify(error).includes(secretToolName), false);
      return true;
    },
  );
  assert.equal(plannerExportCount, 1);
});

test("generation audits later unauthorized role tools before retrying an earlier pending tool", async (t) => {
  let plannerExportCount = 0;
  const secretToolName = "TOP-SECRET-LATER-UNAUTHORIZED-TOOL";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const part = exported.messages[0].parts[0];
      const unauthorizedPart = JSON.parse(JSON.stringify(part));
      unauthorizedPart.id = "prt_fixture_later_unauthorized";
      unauthorizedPart.callID = "call_fixture_later_unauthorized";
      unauthorizedPart.tool = secretToolName;
      part.state = {
        status: "pending",
        input: part.state.input,
        raw: "fixture pending input",
      };
      exported.messages[0].parts.push(unauthorizedPart);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED");
      assert.equal(JSON.stringify(error).includes(secretToolName), false);
      return true;
    },
  );
  assert.equal(plannerExportCount, 1);
});

test("generation retries a later terminal role tool error before settling an earlier pending tool", async (t) => {
  let plannerExportCount = 0;
  const secret = "TOP-SECRET-LATER-ROLE-TOOL-ERROR";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const part = exported.messages[0].parts[0];
      const failedPart = JSON.parse(JSON.stringify(part));
      failedPart.id = "prt_fixture_later_error";
      failedPart.callID = "call_fixture_later_error";
      failedPart.state = {
        status: "error",
        input: failedPart.state.input,
        error: secret,
        time: { start: 1, end: 2 },
      };
      part.state = {
        status: "pending",
        input: part.state.input,
        raw: "fixture pending input",
      };
      exported.messages[0].parts.push(failedPart);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(JSON.stringify(output).includes(secret), false);
  assert.equal(plannerExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner", "generator", "healer"],
  );
});

test("generation role exports remain inside the original three-hour request deadline", async (t) => {
  let currentTime = Date.now();
  const prepared = await prepareRuntime(t, {
    mutate({ generationRole, kind, result }) {
      if (kind === "generation" && generationRole === "healer") {
        currentTime += (180 * 60 * 1_000) + 1;
      }
      return result;
    },
  });
  prepared.harness.reset();
  t.mock.method(Date, "now", () => currentTime);

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PROCESS_TIMEOUT");
      assert.deepEqual(error?.details, {
        role: "healer",
        stage: "role-transcript-export",
      });
      return true;
    },
  );
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "export").map(({ sessionId }) => sessionId),
    ["ses_fixture_planner", "ses_fixture_generator"],
  );
});

test("each generation role keeps an independent thirty-minute run budget after a slow Planner", async (t) => {
  const originalDateNow = Date.now;
  let currentTimeMs = 1_000;
  Date.now = () => currentTimeMs;
  t.after(() => { Date.now = originalDateNow; });
  const prepared = await prepareRuntime(t, {
    mutate({ generationRole, kind, result }) {
      if (kind === "generation" && generationRole === "planner") {
        currentTimeMs += 16 * 60 * 1_000;
      }
      return result;
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole, options }) => [generationRole, options.timeoutMs]),
    [
      ["planner", 30 * 60 * 1_000],
      ["generator", 30 * 60 * 1_000],
      ["healer", 30 * 60 * 1_000],
    ],
  );
});

test("a Generator managed-process timeout reports only its safe role-run boundary", async (t) => {
  const secret = "TOP-SECRET-GENERATOR-TIMEOUT";
  const prepared = await prepareRuntime(t, {
    mutate({ generationRole, kind, result }) {
      if (kind !== "generation" || generationRole !== "generator") return result;
      const error = new Error(secret);
      error.code = "PROCESS_TIMEOUT";
      error.stdout = secret;
      error.stderr = secret;
      error.stdoutBytes = 321;
      error.stderrBytes = 123;
      error.details = {
        role: "planner",
        stage: "role-transcript-settle",
        transcript: secret,
      };
      throw error;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PROCESS_TIMEOUT");
      assert.deepEqual(error?.details, {
        role: "generator",
        stage: "role-run",
        stderrBytes: 123,
        stdoutBytes: 321,
      });
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator"],
  );
});

test("request budget exhaustion before the sentinel parent export names that boundary", async (t) => {
  const originalDateNow = Date.now;
  let currentTimeMs = 1_000;
  Date.now = () => currentTimeMs;
  t.after(() => { Date.now = originalDateNow; });
  const prepared = await prepareRuntime(t, {
    mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "planner") return result;
      const completed = governedInspectorExitResult(options, result);
      currentTimeMs += (180 * 60 * 1_000) + 1;
      return completed;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PROCESS_TIMEOUT");
      assert.deepEqual(error?.details, {
        role: "planner",
        stage: "parent-continuity-export",
      });
      return true;
    },
  );
});

test("request budget exhaustion while a role transcript settles names the settle boundary", async (t) => {
  const originalDateNow = Date.now;
  let currentTimeMs = 1_000;
  Date.now = () => currentTimeMs;
  t.after(() => { Date.now = originalDateNow; });
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      const exported = JSON.parse(result.stdout);
      const [part] = exported.messages[0].parts;
      part.state = {
        status: "pending",
        input: part.state.input,
        raw: "fixture pending input",
      };
      currentTimeMs += (180 * 60 * 1_000) + 1;
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PROCESS_TIMEOUT");
      assert.deepEqual(error?.details, {
        role: "planner",
        stage: "role-transcript-settle",
      });
      return true;
    },
  );
});

test("generation stops after bounded role export attempts when a tool remains pending", async (t) => {
  let plannerExportCount = 0;
  const secret = "TOP-SECRET-PENDING-TOOL-INPUT";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      const exported = JSON.parse(result.stdout);
      const input = { ...exported.messages[0].parts[0].state.input, secret };
      exported.messages[0].parts[0].state = {
        status: "pending",
        input,
        raw: "fixture pending input",
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_NOT_SETTLED");
      assert.deepEqual(error?.details, {
        attemptCount: 5,
        eventIndex: 0,
        predicate: "TOOL_STATE_NOT_SETTLED",
        role: "planner",
        statusCategory: "pending",
      });
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
  assert.equal(plannerExportCount, 5);
});

test("generation rejects a pending role tool state without the public raw field", async (t) => {
  let plannerExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      const exported = JSON.parse(result.stdout);
      exported.messages[0].parts[0].state.status = "pending";
      delete exported.messages[0].parts[0].state.raw;
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => (
      error?.code === "GENERATION_OPENCODE_EXPORT_TOOL_INVALID"
      && error?.details?.predicate === "TOOL_STATE_INVALID"
      && error?.details?.statusCategory === "pending"
    ),
  );
  assert.equal(plannerExportCount, 1);
});

test("generation rejects role tool states missing status-specific public fields", async (t) => {
  const cases = [
    {
      name: "running time",
      mutate(state) {
        return { status: "running", input: state.input };
      },
      statusCategory: "running",
    },
    {
      name: "completed output",
      mutate(state) {
        const mutated = structuredClone(state);
        delete mutated.output;
        return mutated;
      },
      statusCategory: "completed",
    },
    {
      name: "error time",
      mutate(state) {
        return { status: "error", input: state.input, error: "fixture error" };
      },
      statusCategory: "error",
    },
  ];
  for (const fixture of cases) {
    await t.test(fixture.name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, result, sessionId }) {
          if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
          const exported = JSON.parse(result.stdout);
          exported.messages[0].parts[0].state = fixture.mutate(exported.messages[0].parts[0].state);
          return outputResult(`${JSON.stringify(exported)}\n`);
        },
      });
      prepared.harness.reset();

      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => (
          error?.code === "GENERATION_OPENCODE_EXPORT_TOOL_INVALID"
          && error?.details?.predicate === "TOOL_STATE_INVALID"
          && error?.details?.statusCategory === fixture.statusCategory
        ),
      );
    });
  }
});

test("generation retries one role-tool failure in a fresh private stage", async (t) => {
  let plannerExportCount = 0;
  const generationStages = [];
  const prepared = await prepareRuntime(t, {
    beforeInvoke({ generationRole, kind, options }) {
      if (kind === "generation" && generationRole === "planner") {
        generationStages.push(options.cwd);
      }
    },
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const part = exported.messages[0].parts.find(
        (candidate) => candidate.tool === "playwright-test_planner_setup_page",
      );
      part.state = {
        status: "error",
        input: part.state.input,
        error: "TOP-SECRET-FIRST-ATTEMPT-ERROR",
        time: { start: 1, end: 2 },
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(plannerExportCount, 2);
  assert.equal(new Set(generationStages).size, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner", "generator", "healer"],
  );
});

test("generation gives each failed role one fresh-stage recovery attempt", async (t) => {
  let plannerExportCount = 0;
  let generatorExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export") return result;
      const exported = JSON.parse(result.stdout);
      if (sessionId === "ses_fixture_planner") {
        plannerExportCount += 1;
        if (plannerExportCount !== 1) return result;
        const part = exported.messages[0].parts.find(
          (candidate) => candidate.tool === "playwright-test_planner_setup_page",
        );
        part.state = {
          status: "error",
          input: part.state.input,
          error: "TOP-SECRET-FIRST-PLANNER-ERROR",
          time: { start: 1, end: 2 },
        };
        return outputResult(`${JSON.stringify(exported)}\n`);
      }
      if (sessionId === "ses_fixture_generator") {
        generatorExportCount += 1;
        if (generatorExportCount !== 1) return result;
        const part = exported.messages[0].parts.find(
          (candidate) => candidate.tool === "playwright-test_generator_setup_page",
        );
        part.state = {
          status: "error",
          input: part.state.input,
          error: "TOP-SECRET-FIRST-GENERATOR-ERROR",
          time: { start: 1, end: 2 },
        };
        return outputResult(`${JSON.stringify(exported)}\n`);
      }
      return result;
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner", "generator", "planner", "generator", "healer"],
  );
  assert.equal(JSON.stringify(output).includes("TOP-SECRET"), false);
});

test("generation accepts a corrected allowed tool after its exact official invalid wrapper in the same stage", async (t) => {
  let plannerExportCount = 0;
  const generationStages = [];
  const secret = "TOP-SECRET-CORRECTED-OFFICIAL-INVALID";
  const tool = "playwright-test_planner_setup_page";
  const prepared = await prepareRuntime(t, {
    fakeOpenCodeVersion: "1.18.18",
    beforeInvoke({ generationRole, kind, options }) {
      if (kind === "generation" && generationRole === "planner") {
        generationStages.push(options.cwd);
      }
    },
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      const exported = JSON.parse(appendOfficialInvalidToolPart(result, {
        error: secret,
        tool,
      }).stdout);
      const message = exported.messages[0];
      const marker = message.parts.pop();
      const setupIndex = message.parts.findIndex((part) => part.tool === tool);
      const corrected = structuredClone(message.parts[setupIndex]);
      corrected.id = "prt_fixture_corrected_after_invalid";
      corrected.callID = "call_fixture_corrected_after_invalid";
      message.parts.splice(setupIndex, 1, marker, corrected);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(plannerExportCount, 1);
  assert.equal(new Set(generationStages).size, 1);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
  assert.equal(output.transcriptReceipt.roles[0].observedErrorToolPartCount, 0);
  assert.equal(JSON.stringify(output).includes(secret), false);
});

test("generation re-exports the same role session until a corrected pending tool after an invalid wrapper completes", async (t) => {
  let plannerExportCount = 0;
  const generationStages = [];
  const secret = "TOP-SECRET-PENDING-CORRECTED-INVALID";
  const tool = "playwright-test_planner_setup_page";
  const prepared = await prepareRuntime(t, {
    beforeInvoke({ generationRole, kind, options }) {
      if (kind === "generation" && generationRole === "planner") {
        generationStages.push(options.cwd);
      }
    },
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      const exported = JSON.parse(appendOfficialInvalidToolPart(result, {
        error: secret,
        tool,
      }).stdout);
      const message = exported.messages[0];
      const marker = message.parts.pop();
      const setupIndex = message.parts.findIndex((part) => part.tool === tool);
      const corrected = structuredClone(message.parts[setupIndex]);
      corrected.id = "prt_fixture_pending_corrected_after_invalid";
      corrected.callID = "call_fixture_pending_corrected_after_invalid";
      if (plannerExportCount < 5) {
        corrected.state = {
          status: "pending",
          input: corrected.state.input,
          raw: "TOP-SECRET-PENDING-CORRECTED-RAW",
        };
      }
      message.parts.splice(setupIndex, 1, marker, corrected);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(plannerExportCount, 5);
  assert.equal(new Set(generationStages).size, 1);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
  assert.equal(output.transcriptReceipt.roles[0].observedErrorToolPartCount, 0);
  assert.equal(JSON.stringify(output).includes("TOP-SECRET"), false);
});

test("generation re-exports the same role session until a corrected running tool after an invalid wrapper completes", async (t) => {
  let plannerExportCount = 0;
  const generationStages = [];
  const secret = "TOP-SECRET-RUNNING-CORRECTED-INVALID";
  const tool = "playwright-test_planner_setup_page";
  const prepared = await prepareRuntime(t, {
    beforeInvoke({ generationRole, kind, options }) {
      if (kind === "generation" && generationRole === "planner") {
        generationStages.push(options.cwd);
      }
    },
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      const exported = JSON.parse(appendOfficialInvalidToolPart(result, {
        error: secret,
        tool,
      }).stdout);
      const message = exported.messages[0];
      const marker = message.parts.pop();
      const setupIndex = message.parts.findIndex((part) => part.tool === tool);
      const corrected = structuredClone(message.parts[setupIndex]);
      corrected.id = "prt_fixture_running_corrected_after_invalid";
      corrected.callID = "call_fixture_running_corrected_after_invalid";
      if (plannerExportCount === 1) {
        corrected.state = {
          status: "running",
          input: corrected.state.input,
          title: corrected.state.title,
          metadata: {},
          time: { start: 3 },
        };
      } else {
        corrected.state.time = { start: 3, end: 4 };
      }
      message.parts.splice(setupIndex, 1, marker, corrected);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(plannerExportCount, 2);
  assert.equal(new Set(generationStages).size, 1);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
  assert.equal(output.transcriptReceipt.roles[0].observedErrorToolPartCount, 0);
  assert.equal(JSON.stringify(output).includes("TOP-SECRET"), false);
});

test("a real setup ToolStateError after an invalid wrapper wins and keeps its fresh-stage recovery", async (t) => {
  let plannerExportCount = 0;
  const markerSecret = "TOP-SECRET-MARKER-BEFORE-REAL-ERROR";
  const errorSecret = "TOP-SECRET-REAL-SETUP-ERROR-AFTER-MARKER";
  const tool = "playwright-test_planner_setup_page";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      const exported = JSON.parse(appendOfficialInvalidToolPart(result, {
        error: markerSecret,
        tool,
      }).stdout);
      const message = exported.messages[0];
      const marker = message.parts.pop();
      const setupIndex = message.parts.findIndex((part) => part.tool === tool);
      const failed = structuredClone(message.parts[setupIndex]);
      failed.id = "prt_fixture_real_setup_error_after_invalid";
      failed.callID = "call_fixture_real_setup_error_after_invalid";
      failed.state = {
        status: "error",
        input: failed.state.input,
        error: errorSecret,
        time: { start: 3, end: 4 },
      };
      message.parts.splice(setupIndex, 1, marker, failed);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_TARGET_BOOTSTRAP_FAILED");
      assert.equal(error?.details?.predicate, "TOOL_STATE_ERROR");
      assert.equal(error?.details?.statusCategory, "error");
      assert.equal(error?.details?.errorClass, "target-bootstrap");
      assert.equal(error?.details?.toolClass, "setup");
      assert.equal(error?.details?.errorToolPartCount, 1);
      assert.equal(error?.details?.recoveryAttempted, true);
      assert.deepEqual(error?.details?.attempts, [
        { attempt: 1, errorClass: "target-bootstrap", role: "planner", toolClass: "setup" },
        { attempt: 2, errorClass: "target-bootstrap", role: "planner", toolClass: "setup" },
      ]);
      const publicError = JSON.stringify(error);
      assert.equal(publicError.includes(markerSecret), false);
      assert.equal(publicError.includes(errorSecret), false);
      assert.equal(publicError.includes(tool), false);
      return true;
    },
  );

  assert.equal(plannerExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner"],
  );
});

test("a real ToolStateError followed by a completed call still uses one fresh private stage", async (t) => {
  let plannerExportCount = 0;
  const generationStages = [];
  const secret = "TOP-SECRET-REAL-ERROR-BEFORE-COMPLETION";
  const tool = "playwright-test_planner_setup_page";
  const prepared = await prepareRuntime(t, {
    beforeInvoke({ generationRole, kind, options }) {
      if (kind === "generation" && generationRole === "planner") {
        generationStages.push(options.cwd);
      }
    },
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const message = exported.messages[0];
      const setupIndex = message.parts.findIndex((part) => part.tool === tool);
      const completed = structuredClone(message.parts[setupIndex]);
      completed.id = "prt_fixture_completed_after_real_error";
      completed.callID = "call_fixture_completed_after_real_error";
      const failed = message.parts[setupIndex];
      failed.state = {
        status: "error",
        input: failed.state.input,
        error: secret,
        time: { start: 1, end: 2 },
      };
      message.parts.splice(setupIndex + 1, 0, completed);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(plannerExportCount, 2);
  assert.equal(new Set(generationStages).size, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner", "generator", "healer"],
  );
  assert.equal(output.transcriptReceipt.roles[0].observedErrorToolPartCount, 1);
  assert.equal(JSON.stringify(output).includes(secret), false);
  assert.equal(JSON.stringify(output).includes(tool), false);
});

test("a completed tool before its exact invalid wrapper does not repair it and uses one fresh stage", async (t) => {
  let plannerExportCount = 0;
  const generationStages = [];
  const secret = "TOP-SECRET-OFFICIAL-INVALID-ARGUMENT";
  const prepared = await prepareRuntime(t, {
    beforeInvoke({ generationRole, kind, options }) {
      if (kind === "generation" && generationRole === "planner") {
        generationStages.push(options.cwd);
      }
    },
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      return appendOfficialInvalidToolPart(result, {
        error: secret,
        tool: "playwright-test_planner_setup_page",
      });
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(plannerExportCount, 2);
  assert.equal(new Set(generationStages).size, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner", "generator", "healer"],
  );
  assert.equal(output.transcriptReceipt.roles[0].observedErrorToolPartCount, 0);
  assert.equal(JSON.stringify(output).includes(secret), false);
  assert.equal(
    prepared.harness.calls.some(({ options }) => String(options.stdin || "").includes(secret)),
    false,
  );
});

test("one completed call cannot ambiguously repair multiple exact invalid wrappers", async (t) => {
  let plannerExportCount = 0;
  const secret = "TOP-SECRET-AMBIGUOUS-INVALID-WRAPPERS";
  const tool = "playwright-test_planner_setup_page";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      const exported = JSON.parse(appendOfficialInvalidToolPart(result, {
        error: `${secret}-${plannerExportCount}`,
        tool,
      }).stdout);
      const message = exported.messages[0];
      const firstMarker = message.parts.pop();
      const secondMarker = structuredClone(firstMarker);
      secondMarker.id = "prt_fixture_second_ambiguous_invalid";
      secondMarker.callID = "call_fixture_second_ambiguous_invalid";
      const setupIndex = message.parts.findIndex((part) => part.tool === tool);
      const corrected = structuredClone(message.parts[setupIndex]);
      corrected.id = "prt_fixture_single_completion_after_two_invalid";
      corrected.callID = "call_fixture_single_completion_after_two_invalid";
      message.parts.splice(setupIndex, 1, firstMarker, secondMarker, corrected);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_ROLE_TOOL_FAILED");
      assert.equal(error?.details?.predicate, "TOOL_INPUT_INVALID");
      assert.equal(error?.details?.errorToolPartCount, 0);
      assert.equal(error?.details?.recoveryAttempted, true);
      assert.equal(error?.details?.roleAttempt, 2);
      assert.deepEqual(error?.details?.attempts, [
        { attempt: 1, errorClass: "tool-execution", role: "planner", toolClass: "setup" },
        { attempt: 2, errorClass: "tool-execution", role: "planner", toolClass: "setup" },
      ]);
      const publicError = JSON.stringify(error);
      assert.equal(publicError.includes(secret), false);
      assert.equal(publicError.includes(tool), false);
      return true;
    },
  );

  assert.equal(plannerExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner"],
  );
});

test("a different later allowed tool cannot repair an exact invalid wrapper", async (t) => {
  let plannerExportCount = 0;
  const secret = "TOP-SECRET-DIFFERENT-TOOL-AFTER-INVALID";
  const tool = "playwright-test_planner_setup_page";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      const exported = JSON.parse(appendOfficialInvalidToolPart(result, {
        error: secret,
        tool,
      }).stdout);
      const message = exported.messages[0];
      const marker = message.parts.pop();
      const setupIndex = message.parts.findIndex((part) => part.tool === tool);
      const different = structuredClone(message.parts[setupIndex]);
      different.id = "prt_fixture_different_after_invalid";
      different.callID = "call_fixture_different_after_invalid";
      different.tool = "read";
      different.state.input = { filePath: "plans/AUT-000001.plan.md" };
      message.parts.splice(setupIndex, 1, marker, different);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(plannerExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner", "generator", "healer"],
  );
  assert.equal(output.transcriptReceipt.roles[0].observedErrorToolPartCount, 0);
  assert.equal(JSON.stringify(output).includes(secret), false);
  assert.equal(JSON.stringify(output).includes(tool), false);
});

test("a cross-session completion after an exact invalid wrapper remains structurally invalid", async (t) => {
  let plannerExportCount = 0;
  const secret = "TOP-SECRET-CROSS-SESSION-AFTER-INVALID";
  const secretSession = "ses_TOP_SECRET_CROSS_SESSION_COMPLETION";
  const tool = "playwright-test_planner_setup_page";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      const exported = JSON.parse(appendOfficialInvalidToolPart(result, {
        error: secret,
        tool,
      }).stdout);
      const message = exported.messages[0];
      const marker = message.parts.pop();
      const setupIndex = message.parts.findIndex((part) => part.tool === tool);
      const crossSession = structuredClone(message.parts[setupIndex]);
      crossSession.id = "prt_fixture_cross_session_after_invalid";
      crossSession.callID = "call_fixture_cross_session_after_invalid";
      crossSession.sessionID = secretSession;
      message.parts.splice(setupIndex, 1, marker, crossSession);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_INVALID");
      assert.deepEqual(error?.details, {
        eventIndex: 1,
        predicate: "TOOL_SESSION_MISMATCH",
        role: "planner",
        statusCategory: "completed",
      });
      const publicError = JSON.stringify(error);
      assert.equal(publicError.includes(secret), false);
      assert.equal(publicError.includes(secretSession), false);
      assert.equal(publicError.includes(tool), false);
      return true;
    },
  );

  assert.equal(plannerExportCount, 1);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner"],
  );
});

test("ambiguous completions and multiple unresolved invalid wrappers remain bounded and fail closed", async (t) => {
  const cases = [
    {
      name: "one marker with two later matching completions",
      replacementParts({ marker, setup }) {
        const first = structuredClone(setup);
        first.id = "prt_fixture_first_ambiguous_completion";
        first.callID = "call_fixture_first_ambiguous_completion";
        const second = structuredClone(setup);
        second.id = "prt_fixture_second_ambiguous_completion";
        second.callID = "call_fixture_second_ambiguous_completion";
        return [marker, first, second];
      },
    },
    {
      name: "two unresolved markers",
      replacementParts({ marker }) {
        const second = structuredClone(marker);
        second.id = "prt_fixture_second_unresolved_invalid";
        second.callID = "call_fixture_second_unresolved_invalid";
        return [marker, second];
      },
    },
  ];

  for (const fixture of cases) {
    await t.test(fixture.name, async (subtest) => {
      let plannerExportCount = 0;
      const secret = `TOP-SECRET-${fixture.name}`;
      const tool = "playwright-test_planner_setup_page";
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, result, sessionId }) {
          if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
          plannerExportCount += 1;
          const exported = JSON.parse(appendOfficialInvalidToolPart(result, {
            error: `${secret}-${plannerExportCount}`,
            tool,
          }).stdout);
          const message = exported.messages[0];
          const marker = message.parts.pop();
          const setupIndex = message.parts.findIndex((part) => part.tool === tool);
          const setup = structuredClone(message.parts[setupIndex]);
          message.parts.splice(
            setupIndex,
            1,
            ...fixture.replacementParts({ marker, setup }),
          );
          return outputResult(`${JSON.stringify(exported)}\n`);
        },
      });
      prepared.harness.reset();

      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => {
          assert.equal(error?.code, "GENERATION_OPENCODE_ROLE_TOOL_FAILED");
          assert.equal(error?.details?.predicate, "TOOL_INPUT_INVALID");
          assert.equal(error?.details?.errorToolPartCount, 0);
          assert.equal(error?.details?.recoveryAttempted, true);
          assert.equal(error?.details?.roleAttempt, 2);
          const publicError = JSON.stringify(error);
          assert.equal(publicError.includes(secret), false);
          assert.equal(publicError.includes(tool), false);
          return true;
        },
      );

      assert.equal(plannerExportCount, 2);
      assert.deepEqual(
        prepared.harness.calls
          .filter(({ kind }) => kind === "generation")
          .map(({ generationRole }) => generationRole),
        ["planner", "planner"],
      );
    });
  }
});

test("generation accepts an exact official invalid-wrapper error at the 64 KiB UTF-8 boundary", async (t) => {
  let plannerExportCount = 0;
  const boundaryError = "x".repeat(64 * 1024);
  assert.equal(Buffer.byteLength(boundaryError, "utf8"), 64 * 1024);
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      return appendOfficialInvalidToolPart(result, {
        error: boundaryError,
        tool: "playwright-test_planner_setup_page",
      });
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(plannerExportCount, 2);
  assert.equal(output.transcriptReceipt.roles[0].observedErrorToolPartCount, 0);
  assert.equal(JSON.stringify(output).includes(boundaryError), false);
});

test("generation rejects a multibyte invalid-wrapper error beyond the 64 KiB UTF-8 boundary", async (t) => {
  let plannerExportCount = 0;
  const oversizedError = "界".repeat(Math.floor((64 * 1024) / 3) + 1);
  assert.equal(oversizedError.length < 64 * 1024, true);
  assert.equal(Buffer.byteLength(oversizedError, "utf8") > 64 * 1024, true);
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      return appendOfficialInvalidToolPart(result, {
        error: oversizedError,
        tool: "playwright-test_planner_setup_page",
      });
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED");
      assert.equal(error?.details?.predicate, "TOOL_NAME_UNAUTHORIZED");
      assert.equal(JSON.stringify(error).includes("界"), false);
      return true;
    },
  );
  assert.equal(plannerExportCount, 1);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner"],
  );
});

test("generation bounds a repeated exact OpenCode invalid-wrapper recovery to two role attempts", async (t) => {
  let plannerExportCount = 0;
  const secret = "TOP-SECRET-REPEATED-OFFICIAL-INVALID";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      return appendOfficialInvalidToolPart(result, {
        error: `${secret}-${plannerExportCount}`,
        tool: "playwright-test_planner_setup_page",
      });
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_ROLE_TOOL_FAILED");
      assert.deepEqual(error?.details?.attempts, [
        { attempt: 1, errorClass: "tool-execution", role: "planner", toolClass: "setup" },
        { attempt: 2, errorClass: "tool-execution", role: "planner", toolClass: "setup" },
      ]);
      assert.equal(error?.details?.recoveryAttempted, true);
      assert.equal(error?.details?.roleAttempt, 2);
      assert.equal(error?.details?.errorToolPartCount, 0);
      assert.equal(error?.details?.predicate, "TOOL_INPUT_INVALID");
      assert.equal(error?.details?.statusCategory, "completed");
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
  assert.equal(plannerExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner"],
  );
});

test("generation rejects a later real unauthorized tool instead of recovering an earlier invalid wrapper", async (t) => {
  let plannerExportCount = 0;
  const repairSecret = "TOP-SECRET-EARLIER-INVALID";
  const unauthorizedTool = "TOP-SECRET-LATER-UNAUTHORIZED";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      const withRepair = appendOfficialInvalidToolPart(result, {
        error: repairSecret,
        tool: "playwright-test_planner_setup_page",
      });
      const exported = JSON.parse(withRepair.stdout);
      const message = exported.messages[0];
      const unauthorizedPart = structuredClone(message.parts[0]);
      unauthorizedPart.id = "prt_fixture_later_real_unauthorized";
      unauthorizedPart.callID = "call_fixture_later_real_unauthorized";
      unauthorizedPart.tool = unauthorizedTool;
      message.parts.push(unauthorizedPart);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED");
      assert.deepEqual(error?.details, {
        eventIndex: 3,
        predicate: "TOOL_NAME_UNAUTHORIZED",
        role: "planner",
        statusCategory: "completed",
      });
      assert.equal(JSON.stringify(error).includes(repairSecret), false);
      assert.equal(JSON.stringify(error).includes(unauthorizedTool), false);
      return true;
    },
  );
  assert.equal(plannerExportCount, 1);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner"],
  );
});

test("generation rejects a later structural tool error instead of recovering an earlier invalid wrapper", async (t) => {
  let plannerExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      const exported = JSON.parse(appendOfficialInvalidToolPart(result, {
        error: "TOP-SECRET-EARLIER-STRUCTURAL-INVALID",
        tool: "playwright-test_planner_setup_page",
      }).stdout);
      const message = exported.messages[0];
      const malformedPart = structuredClone(message.parts[0]);
      malformedPart.id = "prt_fixture_later_structural_invalid";
      malformedPart.callID = "call_fixture_later_structural_invalid";
      malformedPart.messageID = "msg_fixture_wrong_container";
      message.parts.push(malformedPart);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_INVALID");
      assert.equal(error?.details?.predicate, "TOOL_MESSAGE_MISMATCH");
      assert.equal(JSON.stringify(error).includes("TOP-SECRET"), false);
      return true;
    },
  );
  assert.equal(plannerExportCount, 1);
});

test("generation checks unsettled snapshot continuity before treating a replacement invalid wrapper as repairable", async (t) => {
  let plannerExportCount = 0;
  const secret = "TOP-SECRET-SNAPSHOT-REPAIR-ERROR";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount === 2) {
        return appendOfficialInvalidToolPart(result, {
          error: secret,
          tool: "playwright-test_planner_setup_page",
        });
      }
      const exported = JSON.parse(result.stdout);
      const message = exported.messages[0];
      const template = message.parts[0];
      message.parts.push({
        ...template,
        id: "prt_fixture_official_invalid_tool",
        callID: "call_fixture_official_invalid_tool",
        tool: "playwright-test_planner_setup_page",
        state: {
          status: "pending",
          input: template.state.input,
          raw: "TOP-SECRET-PENDING-RAW",
        },
      });
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_SNAPSHOT_MISMATCH");
      assert.equal(JSON.stringify(error).includes(secret), false);
      assert.equal(JSON.stringify(error).includes("TOP-SECRET"), false);
      return true;
    },
  );
  assert.equal(plannerExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner"],
  );
});

test("generation recovers a later invalid wrapper before settling an earlier pending role tool", async (t) => {
  let plannerExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      if (plannerExportCount !== 1) return result;
      const exported = JSON.parse(appendOfficialInvalidToolPart(result, {
        error: "TOP-SECRET-LATER-INVALID-WRAPPER",
        tool: "playwright-test_planner_setup_page",
      }).stdout);
      const firstTool = exported.messages[0].parts[0];
      firstTool.state = {
        status: "pending",
        input: firstTool.state.input,
        raw: "TOP-SECRET-EARLIER-PENDING",
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(plannerExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner", "generator", "healer"],
  );
  assert.equal(JSON.stringify(output).includes("TOP-SECRET"), false);
});

test("Generator invalid wrappers never become provisional browser-assertion evidence", async (t) => {
  let generatorExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      generatorExportCount += 1;
      if (generatorExportCount !== 1) return result;
      return appendOfficialInvalidToolPart(result, {
        error: "TOP-SECRET-GENERATOR-INVALID-BROWSER-ARGUMENT",
        tool: "playwright-test_browser_verify_text_visible",
      });
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(generatorExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "planner", "generator", "healer"],
  );
  assert.deepEqual(output.transcriptReceipt.roles[1], {
    role: "playwright-test-generator",
    status: "passed",
    observedErrorToolPartCount: 0,
    provisionalErrorToolPartCount: 0,
  });
  assert.equal(JSON.stringify(output).includes("TOP-SECRET"), false);
});

test("invalid-wrapper recovery binds the underlying tool to the current role allowlist", async (t) => {
  await t.test("Healer accepts its allowed edit tool on one clean recovery stage", async (subtest) => {
    let healerExportCount = 0;
    const generationStages = [];
    const prepared = await prepareRuntime(subtest, {
      beforeInvoke({ kind, options }) {
        if (kind === "generation") generationStages.push(options.cwd);
      },
      mutate({ kind, result, sessionId }) {
        if (kind !== "export" || sessionId !== "ses_fixture_healer") return result;
        healerExportCount += 1;
        if (healerExportCount !== 1) return result;
        return appendOfficialInvalidToolPart(result, {
          error: "TOP-SECRET-HEALER-EDIT-INVALID",
          tool: "edit",
        });
      },
    });
    prepared.harness.reset();

    const output = await prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    );

    assert.equal(healerExportCount, 2);
    assert.equal(new Set(generationStages).size, 2);
    assert.deepEqual(
      prepared.harness.calls
        .filter(({ kind }) => kind === "generation")
        .map(({ generationRole }) => generationRole),
      ["planner", "generator", "healer", "planner", "generator", "healer"],
    );
    assert.equal(output.transcriptReceipt.roles[2].observedErrorToolPartCount, 0);
    assert.equal(JSON.stringify(output).includes("TOP-SECRET"), false);
  });

  await t.test("Planner rejects the same edit tool without recovery", async (subtest) => {
    let plannerExportCount = 0;
    const secret = "TOP-SECRET-PLANNER-EDIT-INVALID";
    const prepared = await prepareRuntime(subtest, {
      mutate({ kind, result, sessionId }) {
        if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
        plannerExportCount += 1;
        return appendOfficialInvalidToolPart(result, { error: secret, tool: "edit" });
      },
    });
    prepared.harness.reset();

    await assert.rejects(
      prepared.runtime.scriptDevelopment.develop(
        fixtureGenerationRequest(prepared.profile.generationProfile),
      ),
      (error) => {
        assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED");
        assert.equal(error?.details?.predicate, "TOOL_NAME_UNAUTHORIZED");
        assert.equal(error?.details?.role, "planner");
        assert.equal(error?.details?.statusCategory, "completed");
        assert.equal(JSON.stringify(error).includes(secret), false);
        assert.equal(JSON.stringify(error).includes("edit"), false);
        return true;
      },
    );
    assert.equal(plannerExportCount, 1);
  });
});

test("malformed or unbound invalid-tool lookalikes remain fail-closed and never recover", async (t) => {
  const cases = [
    ["extra state field", (part) => { part.state.extra = true; }],
    ["extra input field", (part) => { part.state.input.extra = true; }],
    ["missing input field", (part) => { delete part.state.input.error; }],
    ["empty error", (part) => {
      part.state.input.error = "";
      part.state.output = "The arguments provided to the tool are invalid: ";
    }],
    ["oversized error", (part) => {
      part.state.input.error = "x".repeat((64 * 1024) + 1);
      part.state.output = `The arguments provided to the tool are invalid: ${part.state.input.error}`;
    }],
    ["unauthorized underlying tool", (part) => { part.state.input.tool = "edit"; }],
    ["wrong title", (part) => { part.state.title = "invalid"; }],
    ["nonempty metadata", (part) => { part.state.metadata = { leaked: true }; }],
    ["wrong output", (part) => { part.state.output = "TOP-SECRET-WRONG-OUTPUT"; }],
    ["extra time field", (part) => { part.state.time.compacted = 0; }],
    ["reversed time", (part) => { part.state.time = { start: 2, end: 1 }; }],
    ["attachments field", (part) => { part.state.attachments = []; }],
    ["non-completed state", (part) => {
      part.state = {
        status: "error",
        input: part.state.input,
        error: "TOP-SECRET-DIRECT-INVALID-ERROR",
        time: { start: 1, end: 2 },
      };
    }],
  ];

  for (const [name, mutatePart] of cases) {
    await t.test(name, async (subtest) => {
      let plannerExportCount = 0;
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, result, sessionId }) {
          if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
          plannerExportCount += 1;
          const exported = JSON.parse(appendOfficialInvalidToolPart(result, {
            error: "TOP-SECRET-MALFORMED-INVALID",
            tool: "playwright-test_planner_setup_page",
          }).stdout);
          mutatePart(exported.messages[0].parts.at(-1));
          return outputResult(`${JSON.stringify(exported)}\n`);
        },
      });
      prepared.harness.reset();

      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => {
          assert.equal([
            "GENERATION_OPENCODE_EXPORT_TOOL_INVALID",
            "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED",
          ].includes(error?.code), true, error?.code);
          assert.equal(error?.code === "GENERATION_OPENCODE_ROLE_TOOL_FAILED", false);
          assert.equal(JSON.stringify(error).includes("TOP-SECRET"), false);
          return true;
        },
      );
      assert.equal(plannerExportCount, 1);
      assert.deepEqual(
        prepared.harness.calls
          .filter(({ kind }) => kind === "generation")
          .map(({ generationRole }) => generationRole),
        ["planner"],
      );
    });
  }
});

test("generation reports the real role execution count across another role recovery", async (t) => {
  let plannerExportCount = 0;
  let generatorExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export") return result;
      const exported = JSON.parse(result.stdout);
      if (sessionId === "ses_fixture_planner") {
        plannerExportCount += 1;
        if (![1, 3].includes(plannerExportCount)) return result;
        const part = exported.messages[0].parts.find(
          (candidate) => candidate.tool === "playwright-test_planner_setup_page",
        );
        part.state = {
          status: "error",
          input: part.state.input,
          error: "TOP-SECRET-PLANNER-ERROR",
          time: { start: 1, end: 2 },
        };
        return outputResult(`${JSON.stringify(exported)}\n`);
      }
      if (sessionId === "ses_fixture_generator") {
        generatorExportCount += 1;
        if (generatorExportCount !== 1) return result;
        const part = exported.messages[0].parts.find(
          (candidate) => candidate.tool === "playwright-test_generator_setup_page",
        );
        part.state = {
          status: "error",
          input: part.state.input,
          error: "TOP-SECRET-GENERATOR-ERROR",
          time: { start: 1, end: 2 },
        };
        return outputResult(`${JSON.stringify(exported)}\n`);
      }
      return result;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => (
      error?.code === "GENERATION_TARGET_BOOTSTRAP_FAILED"
      && error?.details?.role === "planner"
      && error?.details?.roleAttempt === 3
      && error?.details?.recoveryAttempted === true
      && JSON.stringify(error).includes("TOP-SECRET") === false
    ),
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner", "generator", "planner"],
  );
});

test("an invalid Generator checkpoint is recovered on a clean stage before Healer starts", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const originalLine = '    await expect(page.getByRole("status")).toHaveText(rec.data.label);';
  const invalidLine = `    test.fixme();\n${originalLine}`;
  let generatorRunCount = 0;
  let generatorExportCount = 0;
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "generator") {
        generatorRunCount += 1;
        if (generatorRunCount === 1) {
          const stagedSpecPath = path.join(options.cwd, specPath);
          await writeFile(
            stagedSpecPath,
            (await readFile(stagedSpecPath, "utf8")).replace(originalLine, invalidLine),
            "utf8",
          );
        }
        return result;
      }
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      generatorExportCount += 1;
      if (generatorExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const write = exported.messages[0].parts.find(
        (candidate) => candidate.tool === "playwright-test_generator_write_test",
      );
      write.state.input.code = write.state.input.code.replace(originalLine, invalidLine);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "planner", "generator", "healer"],
  );
  assert.equal(output.spec.content.includes("fixme"), false);
  assert.deepEqual(
    output.transcriptReceipt.roles.map((role) => ({
      role: role.role,
      observed: role.observedErrorToolPartCount,
      provisional: role.provisionalErrorToolPartCount,
    })),
    [
      { role: "playwright-test-planner", observed: 0, provisional: 0 },
      { role: "playwright-test-generator", observed: 0, provisional: 0 },
      { role: "playwright-test-healer", observed: 0, provisional: 0 },
    ],
  );
  const officialValidation = output.transcriptReceipt.generationEvidence.healer.officialValidation;
  assert.equal(officialValidation.status, "passed");
  assert.equal(officialValidation.disposition, "executable");
  assert.equal(officialValidation.reason, null);
  assert.equal(officialValidation.statusAnnotationTestCounts.fixme, 0);
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Generator checkpoint recovery supplies an executable dataset contract to OpenCode", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const canonicalRecordBlock = [
    "for (const rec of records) {",
    '  test("frozen neutral behavior " + rec.name, async ({ page }) => {',
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    "  });",
    "}",
  ].join("\n");
  const invalidRecordBlock = [
    'test("frozen neutral behavior", async ({ page }) => {',
    '  await expect(page.getByRole("status")).toHaveText("sample");',
    "});",
  ].join("\n");
  const makeInvalidRecordShape = (source) => {
    const rejected = source.replace(canonicalRecordBlock, invalidRecordBlock);
    assert.notEqual(rejected, source);
    return rejected;
  };
  const hasExecutableDatasetContract = (prompt) => {
    const source = String(prompt || "");
    return source.includes('loadTestRecords("DATA-000001")')
      && source.includes("records.forEach((record) => {")
      && source.includes("for (const record of records) {")
      && /exactly one test\(\.\.\.\) declaration inside/u.test(source)
      && /test title[^.]*record\.name/u.test(source)
      && /dataset-derived[^.]*record\.data/u.test(source)
      && /Generator journal or live MCP[^.]*real-time browser operations only/u.test(source)
      && /before writing the spec[^.]*record\.data binding/u.test(source)
      && source.includes("Recovery action for HARDCODED_DATA_VALUE:")
      && source.includes("Recovery action for RECORD_DATA_REFERENCE_MISSING:")
      && source.includes("Recovery action for RECORD_TEST_SHAPE_INVALID:");
  };
  const corruptGeneratorAttempts = new Map();
  const generatorPrompts = [];
  let generatorRunCount = 0;
  let generatorExportCount = 0;
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "generator") {
        generatorRunCount += 1;
        generatorPrompts.push(options.stdin);
        const shouldCorrupt = generatorRunCount === 1
          || !hasExecutableDatasetContract(options.stdin);
        corruptGeneratorAttempts.set(generatorRunCount, shouldCorrupt);
        if (shouldCorrupt) {
          const stagedSpecPath = path.join(options.cwd, specPath);
          await writeFile(
            stagedSpecPath,
            makeInvalidRecordShape(await readFile(stagedSpecPath, "utf8")),
            "utf8",
          );
        }
        return result;
      }
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      generatorExportCount += 1;
      if (!corruptGeneratorAttempts.get(generatorExportCount)) return result;
      const exported = JSON.parse(result.stdout);
      const write = exported.messages[0].parts.find(
        (candidate) => candidate.tool === "playwright-test_generator_write_test",
      );
      write.state.input.code = makeInvalidRecordShape(write.state.input.code);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "planner", "generator", "healer"],
  );
  assert.equal(generatorPrompts.length, 2);
  assert.match(
    generatorPrompts[1],
    /RECOVERY_STATIC_BLOCKER_CODES_JSON:\["HARDCODED_DATA_VALUE","RECORD_DATA_REFERENCE_MISSING","RECORD_TEST_SHAPE_INVALID"\]/u,
  );
  assert.equal(hasExecutableDatasetContract(generatorPrompts[1]), true);
  assert.match(output.spec.content, /for \(const rec of records\)/u);
  assert.match(output.spec.content, /rec\.name/u);
  assert.match(output.spec.content, /rec\.data\.label/u);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("checkpoint recovery preserves ToolPart errors observed on the rejected Generator stage", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const originalLine = '    await expect(page.getByRole("status")).toHaveText(rec.data.label);';
  const invalidLine = `    test.fixme();\n${originalLine}`;
  const secret = "TOP-SECRET-PROVISIONAL-ASSERTION";
  let generatorRunCount = 0;
  let generatorExportCount = 0;
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "generator") {
        generatorRunCount += 1;
        if (generatorRunCount === 1) {
          const stagedSpecPath = path.join(options.cwd, specPath);
          await writeFile(
            stagedSpecPath,
            (await readFile(stagedSpecPath, "utf8")).replace(originalLine, invalidLine),
            "utf8",
          );
        }
        return result;
      }
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      generatorExportCount += 1;
      if (generatorExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const [message] = exported.messages;
      const write = message.parts.find(
        (candidate) => candidate.tool === "playwright-test_generator_write_test",
      );
      write.state.input.code = write.state.input.code.replace(originalLine, invalidLine);
      const readLogIndex = message.parts.findIndex(
        (candidate) => candidate.tool === "playwright-test_generator_read_log",
      );
      message.parts.splice(readLogIndex, 0, {
        id: "prt_fixture_rejected_checkpoint_assertion",
        sessionID: sessionId,
        messageID: message.info.id,
        type: "tool",
        callID: "call_fixture_rejected_checkpoint_assertion",
        tool: "playwright-test_browser_verify_text_visible",
        state: {
          status: "error",
          input: { text: secret },
          error: secret,
          time: { start: 1, end: 2 },
        },
      });
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  const generatorReceipt = output.transcriptReceipt.roles.find(
    ({ role }) => role === "playwright-test-generator",
  );
  assert.equal(generatorReceipt.observedErrorToolPartCount, 1);
  assert.equal(generatorReceipt.provisionalErrorToolPartCount, 0);
  assert.equal(JSON.stringify(output).includes(secret), false);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "planner", "generator", "healer"],
  );
});

test("a repeated invalid Generator checkpoint fails closed with bounded recovery evidence", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const originalLine = '    await expect(page.getByRole("status")).toHaveText(rec.data.label);';
  const secret = "TOP-SECRET-CHECKPOINT-SOURCE";
  const invalidLine = `    test.fixme(); // ${secret}\n${originalLine}`;
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "generator") {
        const stagedSpecPath = path.join(options.cwd, specPath);
        await writeFile(
          stagedSpecPath,
          (await readFile(stagedSpecPath, "utf8")).replace(originalLine, invalidLine),
          "utf8",
        );
        return result;
      }
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const write = exported.messages[0].parts.find(
        (candidate) => candidate.tool === "playwright-test_generator_write_test",
      );
      write.state.input.code = write.state.input.code.replace(originalLine, invalidLine);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_SPEC_STATIC_VALIDATION_FAILED");
      assert.deepEqual(error?.details, {
        attempts: [
          {
            attempt: 1,
            errorClass: "static-validation",
            role: "generator",
            toolClass: "generator-write",
          },
          {
            attempt: 2,
            errorClass: "static-validation",
            role: "generator",
            toolClass: "generator-write",
          },
        ],
        blockers: ["HEALER_FIXME_PROVENANCE_MISSING"],
        downstreamRolesStarted: 0,
        errorClass: "static-validation",
        predicate: "GENERATOR_CHECKPOINT_STATIC_INVALID",
        recoveryAttempted: true,
        role: "generator",
        roleAttempt: 2,
        toolClass: "generator-write",
      });
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );

  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "planner", "generator"],
  );
  assert.equal(
    prepared.harness.calls.some(({ kind }) => kind === "playwright-json-validation"),
    false,
  );
  const recoveryPrompt = prepared.harness.calls
    .filter(({ kind, generationRole }) => kind === "generation" && generationRole === "generator")
    .at(-1).options.stdin;
  assert.match(
    recoveryPrompt,
    /RECOVERY_STATIC_BLOCKER_CODES_JSON:\["HEALER_FIXME_PROVENANCE_MISSING"\]/u,
  );
  assert.equal(recoveryPrompt.includes(secret), false);
});

test("Generator checkpoint validation never retries when clean-stage isolation cannot be confirmed", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const originalLine = '    await expect(page.getByRole("status")).toHaveText(rec.data.label);';
  const invalidLine = `    test.fixme();\n${originalLine}`;
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "generator") {
        const stagedSpecPath = path.join(options.cwd, specPath);
        await writeFile(
          stagedSpecPath,
          (await readFile(stagedSpecPath, "utf8")).replace(originalLine, invalidLine),
          "utf8",
        );
        return result;
      }
      if (kind === "export" && sessionId === "ses_fixture_generator") {
        const exported = JSON.parse(result.stdout);
        const write = exported.messages[0].parts.find(
          (candidate) => candidate.tool === "playwright-test_generator_write_test",
        );
        write.state.input.code = write.state.input.code.replace(originalLine, invalidLine);
        return outputResult(`${JSON.stringify(exported)}\n`);
      }
      if (kind === "delete" && sessionId === "ses_fixture_generator") {
        return outputResult("ambiguous cleanup output\n");
      }
      return result;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_SPEC_STATIC_VALIDATION_FAILED");
      assert.equal(error?.details?.predicate, "GENERATOR_CHECKPOINT_STATIC_INVALID");
      assert.equal(error?.details?.recoveryAttempted, false);
      assert.equal(error?.details?.roleAttempt, 1);
      assert.deepEqual(error?.details?.secondaryFailureCodes, [
        "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
      ]);
      return true;
    },
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator"],
  );
});

test("Generator checkpoint recovery reuses the original absolute generation deadline", async (t) => {
  const originalDateNow = Date.now;
  let currentTimeMs = 1_000;
  Date.now = () => currentTimeMs;
  t.after(() => { Date.now = originalDateNow; });
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const originalLine = '    await expect(page.getByRole("status")).toHaveText(rec.data.label);';
  const invalidLine = `    test.fixme();\n${originalLine}`;
  let generatorExportCount = 0;
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "generator") {
        const stagedSpecPath = path.join(options.cwd, specPath);
        await writeFile(
          stagedSpecPath,
          (await readFile(stagedSpecPath, "utf8")).replace(originalLine, invalidLine),
          "utf8",
        );
        return result;
      }
      if (kind === "export" && sessionId === "ses_fixture_generator") {
        generatorExportCount += 1;
        if (generatorExportCount !== 1) return result;
        const exported = JSON.parse(result.stdout);
        const write = exported.messages[0].parts.find(
          (candidate) => candidate.tool === "playwright-test_generator_write_test",
        );
        write.state.input.code = write.state.input.code.replace(originalLine, invalidLine);
        return outputResult(`${JSON.stringify(exported)}\n`);
      }
      if (kind === "delete" && sessionId === "ses_fixture_generator") {
        currentTimeMs = 10_801_001;
      }
      return result;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PROCESS_TIMEOUT");
      assert.deepEqual(error?.details, {
        attempts: [{
          attempt: 1,
          errorClass: "static-validation",
          role: "generator",
          toolClass: "generator-write",
        }],
        role: "planner",
        stage: "next-role-budget",
      });
      return true;
    },
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator"],
  );
});

test("Generator policy prompts forbid non-executable code and a repeated import blocker never reaches Healer", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const canonicalImport = 'import { test, expect } from "@playwright/test";';
  const secret = "TOP-SECRET-IMPORT-SOURCE";
  const invalidImport = `import forbidden from "node:fs"; // ${secret}\n${canonicalImport}`;
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "generator") {
        const stagedSpecPath = path.join(options.cwd, specPath);
        await writeFile(
          stagedSpecPath,
          (await readFile(stagedSpecPath, "utf8")).replace(canonicalImport, invalidImport),
          "utf8",
        );
        return result;
      }
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const write = exported.messages[0].parts.find(
        (candidate) => candidate.tool === "playwright-test_generator_write_test",
      );
      write.state.input.code = write.state.input.code.replace(canonicalImport, invalidImport);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_SPEC_STATIC_VALIDATION_FAILED");
      assert.deepEqual(error?.details?.blockers, ["CANDIDATE_IMPORT_INVALID"]);
      assert.equal(error?.details?.recoveryAttempted, true);
      assert.equal(error?.details?.downstreamRolesStarted, 0);
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );

  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "planner", "generator"],
  );
  assert.equal(
    prepared.harness.calls.some(({ kind }) => kind === "playwright-json-validation"),
    false,
  );
  const generatorPrompts = prepared.harness.calls
    .filter(({ kind, generationRole }) => kind === "generation" && generationRole === "generator")
    .map(({ options }) => options.stdin);
  assert.equal(generatorPrompts.length, 2);
  for (const prompt of generatorPrompts) {
    assert.match(prompt, /executable deterministic-policy-clean Playwright spec/u);
    assert.match(prompt, /test\.fixme, test\.skip, test\.fail, test\.only/u);
    assert.match(prompt, /dynamic code generation or imports/u);
    assert.match(prompt, /Never inline a target URL or frozen dataset value/u);
    assert.equal(prompt.includes(secret), false);
  }
});

test("generation keeps the original three-hour deadline across a fresh-stage recovery", async (t) => {
  const originalDateNow = Date.now;
  let currentTimeMs = 1_000;
  let plannerExportCount = 0;
  Date.now = () => currentTimeMs;
  t.after(() => { Date.now = originalDateNow; });
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind === "export" && sessionId === "ses_fixture_planner") {
        plannerExportCount += 1;
        if (plannerExportCount !== 1) return result;
        const exported = JSON.parse(result.stdout);
        const part = exported.messages[0].parts.find(
          (candidate) => candidate.tool === "playwright-test_planner_setup_page",
        );
        part.state = {
          status: "error",
          input: part.state.input,
          error: "TOP-SECRET-FIRST-ATTEMPT-ERROR",
          time: { start: 1, end: 2 },
        };
        return outputResult(`${JSON.stringify(exported)}\n`);
      }
      if (kind === "delete" && sessionId === "ses_fixture_planner") {
        currentTimeMs = 10_801_001;
      }
      return result;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PROCESS_TIMEOUT");
      assert.deepEqual(error?.details, {
        attempts: [{
          attempt: 1,
          errorClass: "target-bootstrap",
          role: "planner",
          toolClass: "setup",
        }],
        role: "planner",
        stage: "next-role-budget",
      });
      return true;
    },
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner"],
  );
});

test("a recovery-stage timeout retains the safe Generator failure that triggered recovery", async (t) => {
  let plannerRunCount = 0;
  let generatorExportCount = 0;
  const secret = "TOP-SECRET-RECOVERY-SENTINEL";
  const prepared = await prepareRuntime(t, {
    mutate({ generationRole, kind, result, sessionId }) {
      if (kind === "generation" && generationRole === "planner") {
        plannerRunCount += 1;
        if (plannerRunCount === 2) {
          const error = new Error(secret);
          error.code = "PROCESS_TIMEOUT";
          error.stdout = secret;
          error.stderr = secret;
          throw error;
        }
      }
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      generatorExportCount += 1;
      if (generatorExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const part = exported.messages[0].parts.find(
        (candidate) => candidate.tool === "playwright-test_generator_setup_page",
      );
      part.state = {
        status: "error",
        input: part.state.input,
        error: secret,
        time: { start: 1, end: 2 },
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PROCESS_TIMEOUT");
      assert.deepEqual(error?.details, {
        attempts: [{
          attempt: 1,
          errorClass: "target-bootstrap",
          role: "generator",
          toolClass: "setup",
        }],
        role: "planner",
        stage: "role-run",
      });
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "planner"],
  );
});

test("generation never retries a role failure when isolated-stage cleanup fails", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind === "export" && sessionId === "ses_fixture_planner") {
        const exported = JSON.parse(result.stdout);
        const part = exported.messages[0].parts.find(
          (candidate) => candidate.tool === "playwright-test_planner_setup_page",
        );
        part.state = {
          status: "error",
          input: part.state.input,
          error: "TOP-SECRET-ROLE-TOOL-ERROR",
          time: { start: 1, end: 2 },
        };
        return outputResult(`${JSON.stringify(exported)}\n`);
      }
      if (kind === "delete" && sessionId === "ses_fixture_planner") {
        return outputResult("ambiguous cleanup output\n");
      }
      return result;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => (
      error?.code === "GENERATION_TARGET_BOOTSTRAP_FAILED"
      && error.details?.secondaryFailureCodes?.includes(
        "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
      )
    ),
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner"],
  );
});

test("generation recovers from one expected-failure-style negative assertion without running healer early", async (t) => {
  let generatorExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      generatorExportCount += 1;
      if (generatorExportCount !== 1) return result;
      const exported = JSON.parse(result.stdout);
      const message = exported.messages[0];
      message.parts.push({
        id: "prt_fixture_negative_assertion_error",
        sessionID: sessionId,
        messageID: message.info.id,
        type: "tool",
        callID: "call_fixture_negative_assertion_error",
        tool: "playwright-test_browser_verify_text_visible",
        state: {
          status: "error",
          input: { text: "TOP-SECRET-EXPECTED-ABSENCE" },
          error: "TOP-SECRET-TEXT-NOT-FOUND",
          time: { start: 1, end: 2 },
        },
      });
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(generatorExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "planner", "generator", "healer"],
  );
  const generatorPrompts = prepared.harness.calls
    .filter(({ kind, generationRole }) => kind === "generation" && generationRole === "generator")
    .map(({ options }) => options.stdin);
  assert.match(generatorPrompts[0], /never use a positive visibility verifier/u);
  assert.match(generatorPrompts[0], /browser_wait_for with textGone/u);
  assert.match(generatorPrompts[0], /toBeHidden\(\)/u);
  assert.match(generatorPrompts[0], /toHaveCount\(0\)/u);
  assert.match(generatorPrompts[0], /not\.toHaveText\(\)/u);
  assert.match(generatorPrompts[0], /final Playwright run.*pass\/fail authority/u);
  assert.match(generatorPrompts[0], /Do not use browser_evaluate/u);
  assert.match(generatorPrompts[1], /single fresh recovery attempt/u);
  assert.match(generatorPrompts[1], /browser-assertion/u);
  assert.match(generatorPrompts[1], /assertion-not-satisfied/u);
  assert.match(generatorPrompts[1], /do not call any browser_verify_/u);
  assert.match(generatorPrompts[1], /Do not use browser_evaluate/u);
  assert.deepEqual(output.transcriptReceipt.roles, [
    {
      role: "playwright-test-planner",
      status: "passed",
      observedErrorToolPartCount: 0,
      provisionalErrorToolPartCount: 0,
    },
    {
      role: "playwright-test-generator",
      status: "passed",
      observedErrorToolPartCount: 1,
      provisionalErrorToolPartCount: 0,
    },
    {
      role: "playwright-test-healer",
      status: "passed",
      observedErrorToolPartCount: 0,
      provisionalErrorToolPartCount: 0,
    },
  ]);
  assert.equal(JSON.stringify(output).includes("TOP-SECRET"), false);
});

test("generation lets a recovered browser assertion reach Healer and final Playwright validation", async (t) => {
  let generatorExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      generatorExportCount += 1;
      const exported = JSON.parse(result.stdout);
      const message = exported.messages[0];
      const readLogIndex = message.parts.findIndex(
        (candidate) => candidate.tool === "playwright-test_generator_read_log",
      );
      message.parts.splice(readLogIndex, 0, {
        id: "prt_fixture_recovered_negative_assertion_error_1",
        sessionID: sessionId,
        messageID: message.info.id,
        type: "tool",
        callID: "call_fixture_recovered_negative_assertion_error_1",
        tool: "playwright-test_browser_verify_text_visible",
        state: {
          status: "error",
          input: { text: "TOP-SECRET-EXPECTED-ABSENCE-1" },
          error: "TOP-SECRET-TEXT-NOT-FOUND-1",
          time: { start: 1, end: 2 },
        },
      }, {
        id: "prt_fixture_recovered_negative_assertion_error_2",
        sessionID: sessionId,
        messageID: message.info.id,
        type: "tool",
        callID: "call_fixture_recovered_negative_assertion_error_2",
        tool: "playwright-test_browser_verify_text_visible",
        state: {
          status: "error",
          input: { text: "TOP-SECRET-EXPECTED-ABSENCE-2" },
          error: "TOP-SECRET-TEXT-NOT-FOUND-2",
          time: { start: 3, end: 4 },
        },
      });
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(generatorExportCount, 1);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
  assert.equal(
    prepared.harness.calls.some(({ kind }) => kind === "playwright-json-validation"),
    true,
  );
  assert.deepEqual(output.transcriptReceipt.roles, [
    {
      role: "playwright-test-planner",
      status: "passed",
      observedErrorToolPartCount: 0,
      provisionalErrorToolPartCount: 0,
    },
    {
      role: "playwright-test-generator",
      status: "passed",
      observedErrorToolPartCount: 2,
      provisionalErrorToolPartCount: 2,
    },
    {
      role: "playwright-test-healer",
      status: "passed",
      observedErrorToolPartCount: 0,
      provisionalErrorToolPartCount: 0,
    },
  ]);
  assert.equal(
    output.transcriptReceipt.generationEvidence.generator.checkpoint.sha256,
    output.transcriptReceipt.generationEvidence.healer.finalSpecDigest,
  );
  assert.equal(
    output.transcriptReceipt.generationEvidence.healer.finalSpecDigest,
    output.transcriptReceipt.generationEvidence.healer.officialValidation.specDigest,
  );
  assert.equal(JSON.stringify(output).includes("TOP-SECRET"), false);
});

test("generation retains prior-stage provisional errors as observed after a Healer fresh-stage recovery", async (t) => {
  let generatorExportCount = 0;
  let healerExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export") return result;
      if (sessionId === "ses_fixture_generator") {
        generatorExportCount += 1;
        if (generatorExportCount !== 1) return result;
        const exported = JSON.parse(result.stdout);
        const message = exported.messages[0];
        const readLogIndex = message.parts.findIndex(
          (candidate) => candidate.tool === "playwright-test_generator_read_log",
        );
        message.parts.splice(readLogIndex, 0, {
          id: "prt_fixture_prior_stage_provisional_error",
          sessionID: sessionId,
          messageID: message.info.id,
          type: "tool",
          callID: "call_fixture_prior_stage_provisional_error",
          tool: "playwright-test_browser_verify_text_visible",
          state: {
            status: "error",
            input: { text: "TOP-SECRET-EXPECTED-ABSENCE" },
            error: "TOP-SECRET-TEXT-NOT-FOUND",
            time: { start: 1, end: 2 },
          },
        });
        return outputResult(`${JSON.stringify(exported)}\n`);
      }
      if (sessionId === "ses_fixture_healer") {
        healerExportCount += 1;
        if (healerExportCount !== 1) return result;
        const exported = JSON.parse(result.stdout);
        const message = exported.messages[0];
        message.parts.push({
          id: "prt_fixture_first_stage_healer_error",
          sessionID: sessionId,
          messageID: message.info.id,
          type: "tool",
          callID: "call_fixture_first_stage_healer_error",
          tool: "playwright-test_browser_snapshot",
          state: {
            status: "error",
            input: {},
            error: "TOP-SECRET-HEALER-OBSERVATION-FAILED",
            time: { start: 1, end: 2 },
          },
        });
        return outputResult(`${JSON.stringify(exported)}\n`);
      }
      return result;
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(generatorExportCount, 2);
  assert.equal(healerExportCount, 2);
  assert.deepEqual(output.transcriptReceipt.roles, [
    {
      role: "playwright-test-planner",
      status: "passed",
      observedErrorToolPartCount: 0,
      provisionalErrorToolPartCount: 0,
    },
    {
      role: "playwright-test-generator",
      status: "passed",
      observedErrorToolPartCount: 1,
      provisionalErrorToolPartCount: 0,
    },
    {
      role: "playwright-test-healer",
      status: "passed",
      observedErrorToolPartCount: 1,
      provisionalErrorToolPartCount: 0,
    },
  ]);
  assert.equal(JSON.stringify(output).includes("TOP-SECRET"), false);
});

test("generation fails closed when Healer rewrites a checkpoint after a provisional browser assertion", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const run = ["playwright-test_test_run", { locations: [specPath], projects: ["chromium"] }];
  const before = 'test("frozen neutral behavior " + rec.name';
  const after = 'test("healed neutral behavior " + rec.name';
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "healer") {
        const stagedSpecPath = path.join(options.cwd, specPath);
        const source = await readFile(stagedSpecPath, "utf8");
        await writeFile(stagedSpecPath, source.replace(before, after), "utf8");
        return result;
      }
      if (kind !== "export") return result;
      if (sessionId === "ses_fixture_generator") {
        const exported = JSON.parse(result.stdout);
        const message = exported.messages[0];
        const readLogIndex = message.parts.findIndex(
          (candidate) => candidate.tool === "playwright-test_generator_read_log",
        );
        message.parts.splice(readLogIndex, 0, {
          id: "prt_fixture_provisional_assertion_error",
          sessionID: sessionId,
          messageID: message.info.id,
          type: "tool",
          callID: "call_fixture_provisional_assertion_error",
          tool: "playwright-test_browser_verify_text_visible",
          state: {
            status: "error",
            input: { text: "TOP-SECRET-EXPECTED-ABSENCE" },
            error: "TOP-SECRET-TEXT-NOT-FOUND",
            time: { start: 1, end: 2 },
          },
        });
        return outputResult(`${JSON.stringify(exported)}\n`);
      }
      if (sessionId === "ses_fixture_healer") {
        return replaceExportedTools(result, [
          run,
          ["playwright-test_test_debug", { test: { id: "fixture", title: "fixture" } }],
          ["playwright-test_browser_snapshot", {}],
          ["edit", { filePath: specPath, oldString: before, newString: after }],
          run,
        ]);
      }
      return result;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => (
      error?.code === "GENERATION_OPENCODE_PROVISIONAL_ASSERTION_NOT_PROVEN"
      && JSON.stringify(error).includes("TOP-SECRET") === false
    ),
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
  assert.equal(
    prepared.harness.calls.some(({ kind }) => kind === "playwright-json-validation"),
    false,
  );
});

test("generation reports both safe browser assertion attempts after recovery is exhausted", async (t) => {
  let generatorExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      generatorExportCount += 1;
      const exported = JSON.parse(result.stdout);
      const message = exported.messages[0];
      message.parts.push({
        id: `prt_fixture_negative_assertion_error_${generatorExportCount}`,
        sessionID: sessionId,
        messageID: message.info.id,
        type: "tool",
        callID: `call_fixture_negative_assertion_error_${generatorExportCount}`,
        tool: "playwright-test_browser_verify_text_visible",
        state: {
          status: "error",
          input: { text: "TOP-SECRET-EXPECTED-ABSENCE" },
          error: "TOP-SECRET-TEXT-NOT-FOUND",
          time: { start: 1, end: 2 },
        },
      });
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_ROLE_TOOL_FAILED");
      assert.deepEqual(error?.details?.attempts, [
        {
          attempt: 1,
          errorClass: "assertion-not-satisfied",
          role: "generator",
          toolClass: "browser-assertion",
        },
        {
          attempt: 2,
          errorClass: "assertion-not-satisfied",
          role: "generator",
          toolClass: "browser-assertion",
        },
      ]);
      assert.equal(JSON.stringify(error).includes("TOP-SECRET"), false);
      return true;
    },
  );
  assert.equal(generatorExportCount, 2);
});

test("generation reports repeated target bootstrap failures with safe classified diagnostics", async (t) => {
  let plannerExportCount = 0;
  const secret = "TOP-SECRET-ROLE-TOOL-ERROR";
  const toolName = "playwright-test_planner_setup_page";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      const exported = JSON.parse(result.stdout);
      const part = exported.messages[0].parts.find((candidate) => candidate.tool === toolName);
      part.state = {
        status: "error",
        input: part.state.input,
        error: secret,
        time: { start: 1, end: 2 },
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_TARGET_BOOTSTRAP_FAILED");
      assert.deepEqual(error?.details, {
        attempts: [
          {
            attempt: 1,
            errorClass: "target-bootstrap",
            role: "planner",
            toolClass: "setup",
          },
          {
            attempt: 2,
            errorClass: "target-bootstrap",
            role: "planner",
            toolClass: "setup",
          },
        ],
        downstreamRolesStarted: 0,
        errorClass: "target-bootstrap",
        errorToolPartCount: 1,
        eventIndex: 0,
        predicate: "TOOL_STATE_ERROR",
        recoveryAttempted: true,
        role: "planner",
        roleAttempt: 2,
        statusCategory: "error",
        toolClass: "setup",
      });
      const safeError = JSON.stringify(error);
      assert.equal(safeError.includes(secret), false);
      assert.equal(safeError.includes(toolName), false);
      return true;
    },
  );
  assert.equal(plannerExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner"],
  );
  assert.equal(
    prepared.harness.calls.some(({ kind }) => kind === "playwright-json-validation"),
    false,
  );
});

test("generation classifies repeated Generator setup failures as target bootstrap before Healer", async (t) => {
  let generatorExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      generatorExportCount += 1;
      const exported = JSON.parse(result.stdout);
      const part = exported.messages[0].parts.find(
        (candidate) => candidate.tool === "playwright-test_generator_setup_page",
      );
      part.state = {
        status: "error",
        input: part.state.input,
        error: "TOP-SECRET-GENERATOR-BOOTSTRAP-ERROR",
        time: { start: 1, end: 2 },
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => (
      error?.code === "GENERATION_TARGET_BOOTSTRAP_FAILED"
      && error?.details?.role === "generator"
      && error?.details?.toolClass === "setup"
      && error?.details?.errorClass === "target-bootstrap"
      && error?.details?.roleAttempt === 2
      && error?.details?.recoveryAttempted === true
      && JSON.stringify(error).includes("TOP-SECRET") === false
    ),
  );
  assert.equal(generatorExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "planner", "generator"],
  );
});

test("generation identifies a structurally invalid role tool session without exposing its value", async (t) => {
  const secretSessionId = "ses_TOP_SECRET_WRONG_SESSION";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      const exported = JSON.parse(result.stdout);
      exported.messages[0].parts[0].sessionID = secretSessionId;
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_INVALID");
      assert.deepEqual(error?.details, {
        eventIndex: 0,
        predicate: "TOOL_SESSION_MISMATCH",
        role: "planner",
        statusCategory: "completed",
      });
      assert.equal(JSON.stringify(error).includes(secretSessionId), false);
      return true;
    },
  );
});

test("generation rejects duplicate exported role tool part ids even when call ids differ", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_healer") return result;
      const exported = JSON.parse(result.stdout);
      const duplicate = JSON.parse(JSON.stringify(exported.messages[0].parts[0]));
      duplicate.callID = "call_fixture_duplicate_part_id";
      exported.messages[0].parts.push(duplicate);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => (
      error?.code === "GENERATION_OPENCODE_EXPORT_TOOL_INVALID"
      && error?.details?.predicate === "TOOL_ID_DUPLICATE"
    ),
  );
});

test("generation rejects a role tool whose message id differs from its containing message", async (t) => {
  const secretMessageId = "msg_TOP_SECRET_WRONG_CONTAINER";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      const exported = JSON.parse(result.stdout);
      exported.messages[0].parts[0].messageID = secretMessageId;
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_INVALID");
      assert.equal(error?.details?.predicate, "TOOL_MESSAGE_MISMATCH");
      assert.equal(JSON.stringify(error).includes(secretMessageId), false);
      return true;
    },
  );
});

test("generation identifies a structurally invalid role tool name without exposing its value", async (t) => {
  const secretToolName = { secret: "TOP-SECRET-INVALID-TOOL-NAME" };
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      const exported = JSON.parse(result.stdout);
      exported.messages[0].parts[0].tool = secretToolName;
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_INVALID");
      assert.deepEqual(error?.details, {
        eventIndex: 0,
        predicate: "TOOL_NAME_INVALID",
        role: "planner",
        statusCategory: "completed",
      });
      assert.equal(JSON.stringify(error).includes(secretToolName.secret), false);
      return true;
    },
  );
});

test("generation identifies a structurally invalid role tool state without exposing its value", async (t) => {
  const secretState = "TOP-SECRET-INVALID-TOOL-STATE";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      const exported = JSON.parse(result.stdout);
      exported.messages[0].parts[0].state = secretState;
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_INVALID");
      assert.deepEqual(error?.details, {
        eventIndex: 0,
        predicate: "TOOL_STATE_INVALID",
        role: "planner",
        statusCategory: "invalid",
      });
      assert.equal(JSON.stringify(error).includes(secretState), false);
      return true;
    },
  );
});

test("generation identifies a structurally invalid role tool input without exposing its value", async (t) => {
  const secretInput = "TOP-SECRET-INVALID-TOOL-INPUT";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      const exported = JSON.parse(result.stdout);
      exported.messages[0].parts[0].state.input = secretInput;
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_INVALID");
      assert.deepEqual(error?.details, {
        eventIndex: 0,
        predicate: "TOOL_INPUT_INVALID",
        role: "planner",
        statusCategory: "completed",
      });
      assert.equal(JSON.stringify(error).includes(secretInput), false);
      return true;
    },
  );
});

test("generation identifies a structurally invalid role tool status without exposing its value", async (t) => {
  const secretStatus = "TOP-SECRET-INVALID-TOOL-STATUS";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      const exported = JSON.parse(result.stdout);
      exported.messages[0].parts[0].state.status = secretStatus;
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_INVALID");
      assert.deepEqual(error?.details, {
        eventIndex: 0,
        predicate: "TOOL_STATUS_INVALID",
        role: "planner",
        statusCategory: "invalid",
      });
      assert.equal(JSON.stringify(error).includes(secretStatus), false);
      return true;
    },
  );
});

test("generation identifies a structurally invalid role tool error without exposing its value", async (t) => {
  const secretError = { secret: "TOP-SECRET-INVALID-TOOL-ERROR" };
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      const exported = JSON.parse(result.stdout);
      const input = exported.messages[0].parts[0].state.input;
      exported.messages[0].parts[0].state = {
        status: "error",
        input,
        error: secretError,
        time: { start: 1, end: 2 },
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_INVALID");
      assert.deepEqual(error?.details, {
        eventIndex: 0,
        predicate: "TOOL_ERROR_INVALID",
        role: "planner",
        statusCategory: "error",
      });
      assert.equal(JSON.stringify(error).includes(secretError.secret), false);
      return true;
    },
  );
});

test("doctor accepts additive metadata in OpenCode session listings", async (t) => {
  const prepared = await prepareRuntime(t, {
    runPreflight: false,
    mutate({ kind, result }) {
      if (kind !== "session-list") return result;
      const sessions = JSON.parse(result.stdout).map((session) => ({
        ...session,
        metadata: { upstream: "additive" },
      }));
      return outputResult(`${JSON.stringify(sessions)}\n`);
    },
  });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();

  assert.equal(diagnosis.ready, true, JSON.stringify(diagnosis));
});

test("doctor exposes a sanitized capability contract and binds its evidence into the receipt", async (t) => {
  const prepared = await prepareRuntime(t);
  const { compatibility, doctorReceipt } = prepared.runtime.diagnosis;

  assert.equal(
    Object.hasOwn(prepared.runtime.diagnosis.combination, "openCodeVersionPolicy"),
    false,
  );
  assert.equal(
    prepared.runtime.diagnosis.combination.openCodeCapabilityContractId,
    compatibility.contractId,
  );
  assert.equal(
    prepared.runtime.diagnosis.combination.openCodeCapabilityContractDigest,
    compatibility.contractDigest,
  );

  assert.deepEqual(compatibility, {
    status: "compatible",
    toolAvailable: true,
    toolStatus: "available",
    executablePath: prepared.cliPath,
    contractId: "intranet-opencode-capability-contract.v2",
    contractDigest: compatibility.contractDigest,
    verifiedCapabilities: [
      "cli.direct-spawn",
      "cli.required-command-arguments",
      "cli.debug-config-json",
      "cli.session-list-json",
      "cli.session-delete",
      "cli.export-session-json",
      "config.pure-isolation",
      "config.permission-agent-options",
      "events.generation-jsonl",
      "generation.command-subtask-v1",
      "transcript.export-envelope",
    ],
    deferredCapabilities: [
      "generation.role-output-v2",
      "transcript.role-tool-contract",
    ],
    missingCapabilities: [],
  });
  assert.match(compatibility.contractDigest, /^[a-f0-9]{64}$/);
  assert.equal(Object.hasOwn(doctorReceipt, "openCodeVersion"), false);
  assert.equal(Object.hasOwn(doctorReceipt, "openCodeVerifiedReferenceVersion"), false);
  assert.equal(Object.hasOwn(doctorReceipt, "openCodeVersionPolicy"), false);
  assert.equal(doctorReceipt.openCodeCapabilityContractId, compatibility.contractId);
  assert.equal(doctorReceipt.openCodeCapabilityContractDigest, compatibility.contractDigest);
  assert.deepEqual(doctorReceipt.openCodeVerifiedCapabilities, compatibility.verifiedCapabilities);
  assert.deepEqual(doctorReceipt.openCodeDeferredCapabilities, compatibility.deferredCapabilities);
  assert.match(doctorReceipt.openCodeCapabilityEvidenceDigest, /^[a-f0-9]{64}$/);
  assert.doesNotMatch(
    JSON.stringify(doctorReceipt),
    new RegExp([
      escapeRegExp(prepared.profilePath),
      escapeRegExp(prepared.stagingRoot),
      "provider-secret",
      "TOP-SECRET",
      "stdout",
      "stderr",
    ].join("|"), "i"),
  );
});

test("capability contract failures use one stable blocker and sanitized missing capabilities", async (t) => {
  const cases = [
    {
      name: "required command argument missing",
      missing: "cli.required-command-arguments",
      mutate({ kind, result }) {
        if (kind !== "preflight") return result;
        const error = new Error("fixture rejects a required option");
        error.code = "PROCESS_EXIT_NONZERO";
        error.stderr = "Unknown option: --agent";
        throw error;
      },
    },
    {
      name: "debug config is not JSON",
      missing: "cli.debug-config-json",
      mutate({ kind, result }) {
        return kind === "debug-config" ? outputResult("not-json\n") : result;
      },
    },
    {
      name: "pure configuration isolation is absent",
      missing: "config.pure-isolation",
      mutate({ kind, result }) {
        if (kind !== "debug-config") return result;
        const config = JSON.parse(result.stdout);
        config.plugin = ["ambient-plugin"];
        return outputResult(`${JSON.stringify(config)}\n`);
      },
    },
    {
      name: "permission and agent option shape is absent",
      missing: "config.permission-agent-options",
      mutate({ kind, result }) {
        if (kind !== "debug-config") return result;
        const config = JSON.parse(result.stdout);
        delete config.agent["playwright-test-planner"].options;
        return outputResult(`${JSON.stringify(config)}\n`);
      },
    },
    {
      name: "session list is not JSON",
      missing: "cli.session-list-json",
      mutate: (() => {
        let first = true;
        return ({ kind, result }) => {
          if (kind !== "session-list" || !first) return result;
          first = false;
          return outputResult("not-json\n");
        };
      })(),
    },
    {
      name: "generation event stream is not JSONL",
      missing: "events.generation-jsonl",
      mutate({ kind, result }) {
        return kind === "preflight" ? outputResult(`not-json\n${result.stdout}`) : result;
      },
    },
    {
      name: "command subtask routing protocol is absent",
      missing: "generation.command-subtask-v1",
      mutate({ kind, result }) {
        if (kind !== "preflight") return result;
        const events = parseEvents(result.stdout);
        const task = events.find((event) => event.type === "tool_use");
        delete task.part.state.input.command;
        return outputResult(`${events.map(JSON.stringify).join("\n")}\n`);
      },
    },
    {
      name: "session export is not JSON",
      missing: "cli.export-session-json",
      mutate({ kind, result, sessionId }) {
        return kind === "export" && sessionId === "ses_fixture_preflight"
          ? outputResult("not-json\n")
          : result;
      },
    },
    {
      name: "session export JSON has an incompatible transcript envelope",
      missing: "transcript.export-envelope",
      verified: ["cli.export-session-json"],
      mutate({ kind, result, sessionId }) {
        return kind === "export" && sessionId === "ses_fixture_preflight"
          ? outputResult(`${JSON.stringify({ info: {}, messages: [] })}\n`)
          : result;
      },
    },
    {
      name: "session deletion cannot be confirmed",
      missing: "cli.session-delete",
      mutate({ kind, result, sessionId }) {
        return kind === "delete" && sessionId === "ses_fixture_preflight"
          ? outputResult("ambiguous cleanup output\n")
          : result;
      },
    },
  ];

  for (const fixture of cases) {
    await t.test(fixture.name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, { mutate: fixture.mutate });
      assert.equal(prepared.runtime.diagnosis.ready, false);
      assert.deepEqual(prepared.runtime.diagnosis.blockers, [
        "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED",
      ]);
      assert.equal(prepared.runtime.diagnosis.compatibility.status, "unsupported");
      assert.deepEqual(
        prepared.runtime.diagnosis.compatibility.missingCapabilities.map(({ id }) => id),
        [fixture.missing],
      );
      const verifiedCapabilities = prepared.runtime.diagnosis.compatibility.verifiedCapabilities;
      assert.equal(verifiedCapabilities.includes(fixture.missing), false);
      for (const capability of fixture.verified || []) {
        assert.equal(verifiedCapabilities.includes(capability), true);
      }
      const publicFailure = JSON.stringify(prepared.runtime.diagnosis);
      assert.doesNotMatch(publicFailure, /provider-secret|TOP-SECRET|stdout|stderr|not-json/i);
      assert.doesNotMatch(publicFailure, new RegExp(escapeRegExp(prepared.profilePath), "i"));
    });
  }
});

test("explicit preflight revalidates every pinned local identity after external doctor work", async (t) => {
  let playwrightCliPath = "";
  let mutated = false;
  const prepared = await prepareRuntime(t, {
    runPreflight: false,
    envOverrides: ({ temporaryRoot }) => {
      playwrightCliPath = path.join(
        temporaryRoot,
        "dependencies",
        "node_modules",
        "@playwright",
        "test",
        "cli.js",
      );
      return {};
    },
    async beforeInvoke({ kind }) {
      if (kind !== "delete" || mutated) return;
      mutated = true;
      await writeFile(playwrightCliPath, "drifted during preflight", "utf8");
    },
  });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();
  assert.equal(diagnosis.ready, false);
  assert.deepEqual(diagnosis.blockers, ["GENERATION_TOOL_IDENTITY_CHANGED"]);
  assert.equal(diagnosis.doctorReceipt, null);
  assert.ok(prepared.harness.calls.length > 0);
});

test("doctor proves exact config, model, MCP, auth and tool identities in an isolated stage", async (t) => {
  const prepared = await prepareRuntime(t);
  const { runtime, harness, stagingRoot } = prepared;
  assert.equal(runtime.diagnosis.ready, true, JSON.stringify({ diagnosis: runtime.diagnosis, calls: harness.calls.map(({ kind, options }) => ({ kind, args: options.args, stdin: options.stdin })) }));
  assert.deepEqual(runtime.diagnosis.blockers, []);
  assert.equal(harness.sessions.size, 0);
  assert.deepEqual(await readdir(stagingRoot), []);

  const invocations = harness.calls.map(({ options }) => options.args);
  const preflightCalls = harness.calls.filter(({ kind }) => kind === "preflight");
  const [preflightCall, resumedPreflightCall] = preflightCalls;
  assert.equal(preflightCalls.length, 2);
  assert.deepEqual(invocations, [
    ["--version"],
    [prepared.playwrightCliPath, "--version"],
    ["--pure", "debug", "config"],
    ["--pure", "session", "list", "--format", "json"],
    ["--pure", "models", "fixture-provider"],
    ["--pure", "mcp", "list"],
    [
      "--pure", "run", "--agent", "intranet-script-core-orchestrator", "--format", "json",
      "--model", "fixture-provider/fixture-model", "--command", "intranet-opencode-capability-probe",
      "--title", preflightCall.options.args[11],
      "--dir", preflightCall.options.cwd,
    ],
    [
      "--pure", "run", "--agent", "intranet-script-core-orchestrator", "--format", "json",
      "--model", "fixture-provider/fixture-model", "--command", "intranet-opencode-capability-probe",
      "--session", "ses_fixture_preflight",
      "--dir", resumedPreflightCall.options.cwd,
    ],
    ["--pure", "export", "ses_fixture_preflight"],
    ["--pure", "export", "ses_fixture_probe"],
    ["--pure", "export", "ses_fixture_probe_resume"],
    ["--pure", "session", "list", "--format", "json"],
    ["--pure", "session", "delete", "ses_fixture_probe_resume"],
    ["--pure", "session", "delete", "ses_fixture_probe"],
    ["--pure", "session", "delete", "ses_fixture_preflight"],
  ]);
  assert.equal(preflightCall.options.args.includes(preflightCall.options.stdin), false);
  assert.match(preflightCall.options.stdin, /FRESH_CAPABILITY_NONCE:/);
  assert.match(resumedPreflightCall.options.stdin, /FRESH_CAPABILITY_NONCE:/);
  assert.notEqual(preflightCall.options.stdin, resumedPreflightCall.options.stdin);
  assert.equal(preflightCall.options.maxStdinBytes, 16 * 1024);
  const receiptText = JSON.stringify(runtime.diagnosis.doctorReceipt);
  assert.doesNotMatch(receiptText, /fixture\.internal|TOP-SECRET|OPENCODE_CONFIG|[A-Z]:\\/i);
  assert.match(runtime.diagnosis.doctorReceipt.cliIdentityDigest, /^[a-f0-9]{64}$/);
  assert.match(runtime.diagnosis.doctorReceipt.playwrightSpecParserIdentityDigest, /^[a-f0-9]{64}$/);
  assert.equal(
    supportedCombination.playwrightSpecParserDigest,
    "9201df11ae9c9ee1febd587c5013c4f862aa7e9981b92b86ccbbbd37e71f9124",
  );
  assert.match(runtime.diagnosis.doctorReceipt.targetBindingDigest, /^[a-f0-9]{64}$/);
});

test("actual onboarding plan and seal output is accepted by runtime and develop", async (t) => {
  const prepared = await prepareRuntime(t, { useCoreOnboarding: true });
  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.protocolVersion, "playwright-role-output.v2");
});

test("doctor rejects a Playwright spec parser whose bytes drift from the pinned 1.61 identity", async (t) => {
  const prepared = await prepareRuntime(t, {
    async beforeRuntime({ temporaryRoot }) {
      await writeFile(
        path.join(temporaryRoot, "dependencies", "node_modules", "playwright", "lib", "transform", "babelBundle.js"),
        "module.exports = {};\n",
        "utf8",
      );
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(
    prepared.runtime.diagnosis.blockers,
    ["GENERATION_PLAYWRIGHT_SPEC_PARSER_UNSUPPORTED"],
  );
  assert.equal(prepared.harness.calls.length, 0);
});

test("doctor identifies the exact official Playwright 1.61 Planner Generator Healer tool contract", async (t) => {
  const { runtime } = await prepareRuntime(t);
  assert.equal(runtime.diagnosis.ready, true, JSON.stringify(runtime.diagnosis));
  assert.equal(
    runtime.diagnosis.doctorReceipt.agentToolContractVersion,
    "playwright-1.61.0-opencode-governed-v2",
  );
  assert.equal(
    runtime.diagnosis.doctorReceipt.protocols.agentTools,
    "playwright-1.61.0-opencode-governed-v2",
  );
  assert.match(runtime.diagnosis.doctorReceipt.agentToolContractDigest, /^[a-f0-9]{64}$/);
  assert.deepEqual(runtime.diagnosis.doctorReceipt.roleConclusions, [
    { role: "playwright-test-planner", status: "configured" },
    { role: "playwright-test-generator", status: "configured" },
    { role: "playwright-test-healer", status: "configured" },
  ]);
});

test("doctor accepts the capability-contract permission and agent option shape", async (t) => {
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({ temporaryRoot }),
    mutate({ kind, result }) {
      if (kind !== "debug-config") return result;
      return outputResult(`${JSON.stringify(normalizeOpenCodePermissionConfig(JSON.parse(result.stdout)))}\n`);
    },
  });
  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  assert.deepEqual(prepared.runtime.diagnosis.blockers, []);
});

test("doctor accepts OpenCode-resolved official role prompts without their terminal LF", async (t) => {
  const prepared = await prepareRuntime(t, {
    async mutate({ kind, options, result }) {
      if (kind !== "debug-config") return result;
      const config = JSON.parse(result.stdout);
      for (const role of [
        "playwright-test-planner",
        "playwright-test-generator",
        "playwright-test-healer",
      ]) {
        const promptPath = String(config.agent[role].prompt).match(/^\{file:(.+)\}$/)?.[1];
        assert.ok(promptPath, `missing official file prompt for ${role}`);
        const prompt = await readFile(path.join(options.cwd, ...promptPath.split("/")), "utf8");
        assert.equal(prompt.endsWith("\n"), true);
        config.agent[role].prompt = prompt.slice(0, -1);
      }
      return outputResult(`${JSON.stringify(config)}\n`);
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  assert.deepEqual(prepared.runtime.diagnosis.blockers, []);
});

test("doctor accepts OpenCode's empty successful root-session inventory", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      return kind === "session-list" && result.stdout === "[]\n"
        ? outputResult("")
        : result;
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  assert.deepEqual(prepared.runtime.diagnosis.blockers, []);
});

test("doctor accepts OpenCode's exact session deletion confirmation on stderr", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      if (kind !== "delete") return result;
      return {
        ...outputResult(""),
        stderr: result.stdout,
        stderrBytes: Buffer.byteLength(result.stdout),
      };
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  assert.deepEqual(prepared.runtime.diagnosis.blockers, []);
});

test("Windows native tool paths survive OpenCode configuration expansion", {
  skip: process.platform !== "win32",
}, async (t) => {
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({ temporaryRoot }),
  });

  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  assert.deepEqual(prepared.runtime.diagnosis.blockers, []);
});

test("profile v2 proves a value-free neutral capability and a resolvable official seed stage", async (t) => {
  let observedPlaywrightConfig = "";
  let stagedLauncherSource = "";
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({ temporaryRoot }),
    envOverrides: {
      NODE_PATH: path.join(os.tmpdir(), "ambient-node-path-must-not-pass"),
    },
    async mutate({ kind, options, result }) {
      if (kind === "debug-config") {
        observedPlaywrightConfig = await readFile(path.join(options.cwd, "playwright.config.ts"), "utf8");
        stagedLauncherSource = await readFile(options.env.AIAUTOTEST_MCP_LAUNCHER_PATH, "utf8");
      }
      return result;
    },
  });
  const receipt = prepared.runtime.diagnosis.doctorReceipt;
  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  assert.equal(receipt.schemaVersion, "intranet-opencode-runtime-doctor.v3");
  assert.equal(receipt.seedBundleDigest, neutralSeedBundle.digest);
  assert.equal(receipt.capabilityBinding.targetClass, "neutral-loopback");
  assert.equal(receipt.capabilityBinding.seedBundle.entry, "tests/seed.spec.ts");
  assert.equal(receipt.capabilityBindingDigest, digest(receipt.capabilityBinding));
  assert.equal(receipt.digest, digest(withoutDigest(receipt)));
  assert.match(receipt.capabilityBinding.baseUrl.valueMac, /^[a-f0-9]{64}$/);
  assert.deepEqual(receipt.capabilityBinding.secretRefs, []);
  assert.doesNotMatch(
    JSON.stringify(receipt),
    /127\.0\.0\.1|4173|fixture\.internal|fixture binding mac key|node_modules|[A-Z]:\\/i,
  );
  assert.match(observedPlaywrightConfig, /testDir: "\.\/tests"/);
  assert.match(observedPlaywrightConfig, /testMatch: \["\*\*\/\*\.spec\.ts"\]/);
  const childCalls = prepared.harness.calls.filter(({ kind }) => (
    !["node-version", "playwright-version"].includes(kind)
  ));
  assert.ok(childCalls.length > 0);
  for (const { options } of childCalls) {
    assert.equal(options.env.NODE_PATH, prepared.nodeModulesRoot);
    assert.notEqual(options.env.NODE_PATH, path.join(os.tmpdir(), "ambient-node-path-must-not-pass"));
    assert.equal("INTRANET_BINDING_MAC_KEY" in options.env, false);
    assert.equal("OPENCODE_CONFIG_DIR" in options.env, false);
    assert.equal(options.env.OPENCODE_DISABLE_DEFAULT_PLUGINS, "1");
    assert.equal(options.env.OPENCODE_DISABLE_PROJECT_CONFIG, "1");
    assert.equal(options.env.OPENCODE_AUTH_CONTENT, '{"fixture-provider":{"type":"api","key":"provider-secret"}}');
    assert.equal(options.env.AIAUTOTEST_MCP_COMMAND_SHA256, rawDigest(await readFile(prepared.playwrightCliPath)));
    for (const privatePathKey of [
      "HOME", "APPDATA", "LOCALAPPDATA", "USERPROFILE",
      "XDG_CACHE_HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME",
      "OPENCODE_DB", "AIAUTOTEST_MCP_LAUNCHER_PATH", "AIAUTOTEST_MCP_OUTPUT_DIR",
    ]) {
      assert.equal(
        isStrictlyInside(options.cwd, options.env[privatePathKey]),
        true,
        `${privatePathKey} must be stage-private`,
      );
    }
  }
  assert.equal(stagedLauncherSource, await readFile(mcpLauncher, "utf8"));
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("doctor stages the exact Windows Job Runner manifest and executable beside the MCP launcher", async (t) => {
  let observed = null;
  const prepared = await prepareRuntime(t, {
    async mutate({ kind, options, result }) {
      if (kind !== "debug-config") return result;
      const assetDirectory = path.dirname(options.env.AIAUTOTEST_MCP_LAUNCHER_PATH);
      const directDirectory = options.windowsJobRunnerDirectory;
      const manifestPath = path.join(assetDirectory, "intranet-windows-job-runner.manifest.json");
      const executablePath = path.join(assetDirectory, "intranet-windows-job-runner.exe");
      observed = {
        assetDirectory,
        assetEntries: await readdir(assetDirectory),
        directDirectory,
        directEntries: await readdir(directDirectory),
        directManifest: await readFile(path.join(directDirectory, "intranet-windows-job-runner.manifest.json")),
        directExecutable: await readFile(path.join(directDirectory, "intranet-windows-job-runner.exe")),
        manifest: await readFile(manifestPath).catch(() => null),
        executable: await readFile(executablePath).catch(() => null),
        manifestInfo: await lstat(manifestPath).catch(() => null),
        executableInfo: await lstat(executablePath).catch(() => null),
        environmentKeys: Object.keys(options.env),
      };
      return result;
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  assert.ok(observed);
  assert.equal(path.isAbsolute(observed.directDirectory), true);
  assert.equal(isStrictlyInside(path.dirname(observed.directDirectory), observed.directDirectory), true);
  assert.notEqual(observed.directDirectory, observed.assetDirectory);
  assert.deepEqual(observed.assetEntries.sort(), [
    "intranet-windows-job-runner.exe",
    "intranet-windows-job-runner.manifest.json",
    "playwright-mcp-launcher.mjs",
  ]);
  assert.deepEqual(observed.directEntries.sort(), [
    "intranet-windows-job-runner.exe",
    "intranet-windows-job-runner.manifest.json",
  ]);
  assert.deepEqual(observed.directManifest, await readFile(windowsJobRunnerManifest));
  assert.deepEqual(observed.directExecutable, windowsJobRunnerExecutableBytes);
  assert.deepEqual(observed.manifest, await readFile(windowsJobRunnerManifest));
  assert.deepEqual(observed.executable, windowsJobRunnerExecutableBytes);
  assert.equal(observed.manifestInfo?.isFile(), true);
  assert.equal(observed.manifestInfo?.isSymbolicLink(), false);
  assert.equal(observed.manifestInfo?.nlink, 1);
  assert.equal(observed.executableInfo?.isFile(), true);
  assert.equal(observed.executableInfo?.isSymbolicLink(), false);
  assert.equal(observed.executableInfo?.nlink, 1);
  assert.equal(
    observed.environmentKeys.some((key) => /JOB_RUNNER_(?:EXE|MANIFEST|PATH)/u.test(key)),
    false,
  );
  const stageCalls = prepared.harness.calls.filter(({ kind }) => !["node-version", "playwright-version"].includes(kind));
  assert.ok(stageCalls.length > 0);
  assert.deepEqual(new Set(stageCalls.map(({ options }) => options.windowsJobRunnerDirectory)), new Set([observed.directDirectory]));
  for (const { options } of stageCalls) {
    assert.equal(isStrictlyInside(options.cwd, options.windowsJobRunnerDirectory), true);
  }
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("runtime captures environment once and tracks nested provider secret leaves for exfiltration", async (t) => {
  const authContent = JSON.stringify({
    fixtureProvider: {
      endpoint: "https://innocuous.fixture.internal",
      credentials: {
        values: [{ token: { value: "nested-provider-token-secret" } }],
      },
      type: "api",
    },
  });
  const prepared = await prepareRuntime(t, {
    envOverrides: { OPENCODE_AUTH_CONTENT: authContent },
  });
  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  assert.equal(prepared.runtime.resolvedSensitiveValues.includes(authContent), true);
  assert.equal(prepared.runtime.resolvedSensitiveValues.includes("nested-provider-token-secret"), true);
  assert.equal(prepared.runtime.resolvedSensitiveValues.includes("fixtureProvider"), false);
  assert.equal(prepared.runtime.resolvedSensitiveValues.includes("https://innocuous.fixture.internal"), false);

  prepared.env.OPENCODE_AUTH_CONTENT = '{"fixture-provider":{"key":"mutated-secret"}}';
  prepared.env.FIXTURE_BASE_URL = "http://127.0.0.1:4999";
  assert.equal((await prepared.runtime.scriptDevelopment.doctor()).ready, true);
  prepared.harness.reset();
  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  const generation = prepared.harness.calls.find(({ kind }) => kind === "generation");
  assert.equal(generation.options.env.OPENCODE_AUTH_CONTENT, authContent);
  assert.equal(generation.options.env.AIAUTOTEST_TARGET_BASE_URL, "http://127.0.0.1:4173");
});

test("profile rejects reserved loader refs and requires the dedicated binding MAC key", async (t) => {
  for (const [field, reference] of [
    ["baseUrlRef", "NODE_OPTIONS"],
    ["baseUrlRef", "AIAUTOTEST_TARGET_BASE_URL"],
    ["baseUrlRef", "OPENCODE_AUTH_CONTENT"],
    ["bindingMacKeyRef", "INTRANET_RELEASE_DIGEST"],
  ]) {
    await t.test(`${field}:${reference}`, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        profile: async ({ temporaryRoot }) => {
          const value = await createFixtureProfileConfigurationV2({ temporaryRoot });
          value.targetBinding[field] = reference;
          value.targetBinding.digest = digest(withoutDigest(value.targetBinding));
          return value;
        },
      });
      assert.deepEqual(prepared.runtime.diagnosis.blockers, ["GENERATION_PROFILE_INVALID"]);
      assert.deepEqual(prepared.runtime.generationProfiles, []);
      assert.deepEqual(prepared.harness.calls, []);
    });
  }
});

test("reviewed intranet profile binds explicit model and browser transport without raw values", async (t) => {
  let observedPlaywrightConfig = "";
  const networkPolicyRef = { id: "NETWORK-POLICY-000001", digest: "8".repeat(64) };
  const modelTransport = {
    endpointHostRef: "FIXTURE_MODEL_ENDPOINT_HOST",
    gatewayUrlRef: "FIXTURE_MODEL_GATEWAY_URL",
    httpProxyRef: "FIXTURE_HTTP_PROXY",
    httpsProxyRef: "FIXTURE_HTTPS_PROXY",
    noProxyRef: "FIXTURE_NO_PROXY",
    nodeExtraCaCertRef: "FIXTURE_CA_PATH",
  };
  const prepared = await prepareRuntime(t, {
    profile: async ({ temporaryRoot }) => {
      const caPath = path.join(temporaryRoot, "enterprise-ca.pem");
      await writeFile(caPath, [
        "-----BEGIN CERTIFICATE-----",
        "RklYVFVSRV9FTlRFUlBSSVNFX0NB",
        "-----END CERTIFICATE-----",
        "",
      ].join("\n"), "utf8");
      return createFixtureProfileConfigurationV2({
        temporaryRoot,
        targetClass: "reviewed-intranet",
        targetRef: { kind: "reviewed-target", id: "TARGET-000002" },
        networkPolicyRef,
        modelTransport,
        browserTransport: { strategy: "playwright-proxy", proxyRef: "FIXTURE_BROWSER_PROXY" },
        gatewayUrl: "https://model-gateway.fixture.internal/v1",
      });
    },
    envOverrides: ({ temporaryRoot }) => ({
      FIXTURE_BASE_URL: "https://fixture.internal",
      FIXTURE_MODEL_GATEWAY_URL: "https://model-gateway.fixture.internal/v1",
      FIXTURE_HTTP_PROXY: "http://model-proxy.fixture.internal:8080",
      FIXTURE_HTTPS_PROXY: "https://model-proxy.fixture.internal:8443",
      FIXTURE_NO_PROXY: "fixture.internal,127.0.0.1",
      FIXTURE_CA_PATH: path.join(temporaryRoot, "enterprise-ca.pem"),
      FIXTURE_BROWSER_PROXY: "http://browser-proxy.fixture.internal:9090",
    }),
    async mutate({ kind, options, result }) {
      if (kind === "debug-config") {
        observedPlaywrightConfig = await readFile(path.join(options.cwd, "playwright.config.ts"), "utf8");
      }
      return result;
    },
  });
  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  const receipt = prepared.runtime.diagnosis.doctorReceipt;
  const binding = receipt.capabilityBinding;
  assert.equal(binding.targetClass, "reviewed-intranet");
  assert.deepEqual(binding.networkPolicy.ref, networkPolicyRef);
  assert.match(binding.networkPolicy.receipt.receiptDigest, /^[a-f0-9]{64}$/);
  assert.match(binding.modelTransport.httpProxy.valueMac, /^[a-f0-9]{64}$/);
  assert.match(binding.modelTransport.httpsProxy.valueMac, /^[a-f0-9]{64}$/);
  assert.match(binding.modelTransport.noProxy.valueMac, /^[a-f0-9]{64}$/);
  assert.match(binding.modelTransport.nodeExtraCaCert.identityMac, /^[a-f0-9]{64}$/);
  assert.equal(binding.browserTransport.strategy, "playwright-proxy");
  assert.match(binding.browserTransport.proxy.valueMac, /^[a-f0-9]{64}$/);
  assert.equal(receipt.capabilityBindingDigest, digest(binding));
  assert.match(observedPlaywrightConfig, /proxy: \{ server: process\.env\.AIAUTOTEST_BROWSER_PROXY \}/);
  const child = prepared.harness.calls.find(({ kind }) => kind === "debug-config").options.env;
  assert.equal(child.HTTP_PROXY, "http://model-proxy.fixture.internal:8080");
  assert.equal(child.HTTPS_PROXY, "https://model-proxy.fixture.internal:8443");
  assert.equal(child.NO_PROXY, "fixture.internal,127.0.0.1");
  assert.equal(child.NODE_EXTRA_CA_CERTS, path.join(prepared.temporaryRoot, "enterprise-ca.pem"));
  assert.equal(child.AIAUTOTEST_BROWSER_PROXY, "http://browser-proxy.fixture.internal:9090");
  assert.equal(Object.keys(prepared.runtime).includes("resolvedSensitiveValues"), false);
  assert.equal(Object.keys(prepared.runtime).includes("resolveExecutionTarget"), false);
  assert.deepEqual(new Set(prepared.runtime.resolvedSensitiveValues), new Set([
    "https://fixture.internal",
    "exact:fixture.internal",
    "fixture.internal",
    "model-gateway.fixture.internal",
    "https://model-gateway.fixture.internal/v1",
    "http://model-proxy.fixture.internal:8080",
    "https://model-proxy.fixture.internal:8443",
    "fixture.internal,127.0.0.1",
    path.join(prepared.temporaryRoot, "enterprise-ca.pem"),
    "http://browser-proxy.fixture.internal:9090",
    '{"fixture-provider":{"type":"api","key":"provider-secret"}}',
    "provider-secret",
  ]));
  const executionTarget = await prepared.runtime.resolveExecutionTarget({
    projectId: prepared.profile.generationProfile.projectId,
    profileSnapshot: structuredClone(prepared.profile.generationProfile),
    targetRef: structuredClone(prepared.profile.generationProfile.targetRef),
  });
  assert.deepEqual(executionTarget, {
    baseURL: "https://fixture.internal",
    environment: {
      AIAUTOTEST_BROWSER_PROXY: "http://browser-proxy.fixture.internal:9090",
    },
    capabilityBindingDigest: receipt.capabilityBindingDigest,
  });
  await assert.rejects(
    prepared.runtime.resolveExecutionTarget({
      projectId: prepared.profile.generationProfile.projectId,
      profileSnapshot: {
        ...structuredClone(prepared.profile.generationProfile),
        digest: "0".repeat(64),
      },
      targetRef: structuredClone(prepared.profile.generationProfile.targetRef),
    }),
    (error) => error?.code === "RUN_EXECUTION_PROFILE_DRIFT",
  );
  const runtimeJson = JSON.stringify(prepared.runtime);
  const receiptJson = JSON.stringify(receipt);
  for (const rawValue of [
    "https://fixture.internal",
    "http://model-proxy.fixture.internal:8080",
    "https://model-proxy.fixture.internal:8443",
    "http://browser-proxy.fixture.internal:9090",
    "https://model-gateway.fixture.internal/v1",
    path.join(prepared.temporaryRoot, "enterprise-ca.pem"),
  ]) {
    assert.equal(runtimeJson.includes(rawValue), false, `runtime leaked ${rawValue}`);
    assert.equal(receiptJson.includes(rawValue), false, `receipt leaked ${rawValue}`);
  }
  prepared.harness.reset();
  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  const playwrightCalls = prepared.harness.calls.filter(({ kind }) => (
    kind === "playwright-json-validation"
  ));
  assert.equal(playwrightCalls.length, 1);
  for (const { options } of playwrightCalls) {
    assert.equal(options.env.AIAUTOTEST_BROWSER_PROXY, "http://browser-proxy.fixture.internal:9090");
    assert.equal(options.env.NODE_EXTRA_CA_CERTS, path.join(prepared.temporaryRoot, "enterprise-ca.pem"));
    assert.equal(options.env.AIAUTOTEST_TARGET_BASE_URL, "https://fixture.internal");
    for (const forbidden of [
      "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "OPENCODE_AUTH_CONTENT", "OPENCODE_CONFIG",
      "OPENCODE_DB", "OPENCODE_MODEL",
    ]) assert.equal(options.env[forbidden], undefined, `${forbidden} must not reach Playwright`);
    assert.doesNotMatch(JSON.stringify(options.env), /provider-secret|model-proxy|model-gateway/i);
  }
});

test("reviewed network evidence accepts a canonical split-horizon enterprise FQDN", async (t) => {
  const networkPolicyRef = { id: "NETWORK-POLICY-000001", digest: "8".repeat(64) };
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({
      temporaryRoot,
      targetClass: "reviewed-intranet",
      targetRef: { kind: "reviewed-target", id: "TARGET-000002" },
      networkPolicyRef,
      baseUrl: "https://test.qa.company.com",
      hostnameApproval: "suffix:qa.company.com",
    }),
    envOverrides: {
      FIXTURE_BASE_URL: "https://test.qa.company.com",
      FIXTURE_TARGET_HOST_APPROVAL: "suffix:qa.company.com",
    },
  });
  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  assert.deepEqual(prepared.runtime.diagnosis.doctorReceipt.capabilityBinding.networkPolicy.ref, networkPolicyRef);
});

test("a public URL without reviewed network evidence is rejected", async (t) => {
  const prepared = await prepareRuntime(t, {
    profile: async ({ temporaryRoot }) => {
      const value = await createFixtureProfileConfigurationV2({
        temporaryRoot,
        targetClass: "reviewed-intranet",
        targetRef: { kind: "reviewed-target", id: "TARGET-000002" },
        networkPolicyRef: { id: "NETWORK-POLICY-000001", digest: "8".repeat(64) },
        baseUrl: "https://example.com",
      });
      value.targetBinding.networkReceipt = null;
      value.targetBinding.digest = digest(withoutDigest(value.targetBinding));
      return value;
    },
    envOverrides: {
      FIXTURE_BASE_URL: "https://example.com",
      FIXTURE_TARGET_HOST_APPROVAL: "exact:example.com",
    },
  });
  assert.deepEqual(prepared.runtime.diagnosis.blockers, ["GENERATION_PROFILE_INVALID"]);
});

test("a reviewed public FQDN with valid signed evidence still requires explicit operator hostname approval", async (t) => {
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({
      temporaryRoot,
      targetClass: "reviewed-intranet",
      targetRef: { kind: "reviewed-target", id: "TARGET-000002" },
      networkPolicyRef: { id: "NETWORK-POLICY-000001", digest: "8".repeat(64) },
      baseUrl: "https://example.com",
    }),
    envOverrides: {
      FIXTURE_BASE_URL: "https://example.com",
      FIXTURE_TARGET_HOST_APPROVAL: "exact:example.com",
    },
    beforeRuntime({ env }) {
      delete env.FIXTURE_TARGET_HOST_APPROVAL;
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, [
    "GENERATION_TARGET_HOST_APPROVAL_MISSING",
  ]);
  assert.deepEqual(prepared.harness.calls, []);
});

test("generation rehashes the reviewed enterprise CA before starting OpenCode", async (t) => {
  let caPath = "";
  const networkPolicyRef = { id: "NETWORK-POLICY-000001", digest: "8".repeat(64) };
  const prepared = await prepareRuntime(t, {
    profile: async ({ temporaryRoot }) => {
      caPath = path.join(temporaryRoot, "enterprise-ca.pem");
      await writeFile(caPath, [
        "-----BEGIN CERTIFICATE-----",
        "RklYVFVSRV9DQV9CRUZPUkU=",
        "-----END CERTIFICATE-----",
        "",
      ].join("\n"), "utf8");
      return createFixtureProfileConfigurationV2({
        temporaryRoot,
        targetClass: "reviewed-intranet",
        targetRef: { kind: "reviewed-target", id: "TARGET-000002" },
        networkPolicyRef,
        modelTransport: {
          endpointHostRef: "FIXTURE_MODEL_ENDPOINT_HOST",
          gatewayUrlRef: null,
          httpProxyRef: null,
          httpsProxyRef: null,
          noProxyRef: null,
          nodeExtraCaCertRef: "FIXTURE_CA_PATH",
        },
      });
    },
    envOverrides: () => ({
      FIXTURE_BASE_URL: "https://fixture.internal",
      FIXTURE_CA_PATH: caPath,
    }),
  });
  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  await writeFile(caPath, [
    "-----BEGIN CERTIFICATE-----",
    "RklYVFVSRV9DQV9BRlRFUg==",
    "-----END CERTIFICATE-----",
    "",
  ].join("\n"), "utf8");
  prepared.harness.reset();
  const doctor = await prepared.runtime.scriptDevelopment.doctor();
  assert.equal(doctor.ready, false);
  assert.deepEqual(doctor.blockers, ["GENERATION_SEAL_IDENTITY_CHANGED"]);
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_SEAL_IDENTITY_CHANGED",
  );
  assert.deepEqual(prepared.harness.calls, []);
});

test("generation stages only the pinned generic loader and the frozen request dataset", async (t) => {
  let stagedLoader = "";
  let stagedDataset = null;
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({ temporaryRoot }),
    async mutate({ kind, options, result }) {
      if (kind === "generation") {
        stagedLoader = await readFile(path.join(options.cwd, "src", "data", "testData.ts"), "utf8");
        stagedDataset = JSON.parse(await readFile(
          path.join(options.cwd, "test-data", "DATA-000001.json"),
          "utf8",
        ));
      }
      return result;
    },
  });
  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  prepared.harness.reset();
  const request = fixtureGenerationRequest(prepared.profile.generationProfile);
  const output = await prepared.runtime.scriptDevelopment.develop(request);
  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(stagedLoader, await readFile(path.join(root, "src", "data", "testData.ts"), "utf8"));
  assert.deepEqual(stagedDataset, { records: request.frozenInput.dataset.records });
  assert.doesNotMatch(`${stagedLoader}\n${JSON.stringify(stagedDataset)}`, /jira|demobank|courseware|login/i);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("OpenCode generation accepts multiple balanced JSON steps around the official role sequence", async (t) => {
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({ temporaryRoot }),
    mutate({ kind, result }) {
      return kind === "generation" ? expandIntoBalancedSteps(result) : result;
    },
  });
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.deepEqual(output.roles.map(({ role }) => role), ["planner", "generator", "healer"]);
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("parent summary text is non-authoritative while runtime builds output from governed staged files", async (t) => {
  const observedSummaries = [];
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({ temporaryRoot }),
    mutate({ generationRole, kind, result }) {
      if (kind !== "generation") return result;
      const events = parseEvents(result.stdout);
      const text = events.find(({ type }) => type === "text");
      text.part.text = {
        planner: "Planner finished in ordinary prose.",
        generator: "```text\nGenerator finished with markdown.\n```",
        healer: JSON.stringify({
          schemaVersion: "untrusted-parent-summary.v1",
          planFile: "plans/UNREVIEWED.plan.md",
          specFile: "tests/generated/UNREVIEWED.spec.ts",
          note: "additive metadata is not a file binding",
        }),
      }[generationRole];
      text.part.upstreamAdditiveMetadata = { shape: "provider-independent" };
      observedSummaries.push(text.part.text);
      return outputResult(`${events.map(JSON.stringify).join("\n")}\n`);
    },
  });
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(observedSummaries.length, 3);
  assert.match(observedSummaries[0], /ordinary prose/);
  assert.match(observedSummaries[1], /```text/);
  assert.match(observedSummaries[2], /UNREVIEWED/);
  assert.equal(output.plan.content, officialFixturePlanContent());
  assert.match(output.spec.content, /loadTestRecords\("DATA-000001"\)/);
  assert.equal(output.files[0].content, output.spec.content);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("real Playwright 1.61 --list resolves the isolated seed, generated spec, loader, and dataset", async (t) => {
  const stage = await mkdtemp(path.join(os.tmpdir(), "intranet-playwright-list-"));
  t.after(() => rm(stage, { recursive: true, force: true }));
  await mkdir(path.join(stage, "tests", "generated"), { recursive: true });
  await mkdir(path.join(stage, "src", "data"), { recursive: true });
  await mkdir(path.join(stage, "test-data"), { recursive: true });
  await copyFile(
    path.join(root, "config", "intranet-opencode", "seed", "tests", "seed.spec.ts"),
    path.join(stage, "tests", "seed.spec.ts"),
  );
  await copyFile(
    path.join(root, "src", "data", "testData.ts"),
    path.join(stage, "src", "data", "testData.ts"),
  );
  await writeFile(
    path.join(stage, "test-data", "DATA-000001.json"),
    `${JSON.stringify({ records: [{ name: "neutral", enabled: true, data: { label: "ready" } }] })}\n`,
    "utf8",
  );
  await writeFile(
    path.join(stage, "tests", "generated", "AUT-000001.spec.ts"),
    [
      'import { test, expect } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      'const records = loadTestRecords("DATA-000001");',
      "for (const rec of records) {",
      '  test("frozen neutral behavior " + rec.name, async ({ page }) => {',
      '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
      "  });",
      "}",
      "",
    ].join("\n"),
    "utf8",
  );
  await writeFile(
    path.join(stage, "playwright.config.ts"),
    [
      'import { defineConfig } from "@playwright/test";',
      "export default defineConfig({",
      '  testDir: "./tests",',
      '  testMatch: ["**/*.spec.ts"],',
      '  projects: [{ name: "chromium", use: { browserName: "chromium" } }],',
      "});",
      "",
    ].join("\n"),
    "utf8",
  );
  const result = await executeLocalCommand({
    command: process.execPath,
    args: [
      path.join(root, "node_modules", "@playwright", "test", "cli.js"),
      "test",
      "--list",
      "--config",
      "playwright.config.ts",
    ],
    cwd: stage,
    env: { ...process.env, NODE_PATH: path.join(root, "node_modules") },
    timeoutMs: 60_000,
  });
  assert.equal(result.exitCode, 0, result.stderr);
  assert.match(result.stdout, /seed\.spec\.ts/);
  assert.match(result.stdout, /AUT-000001\.spec\.ts/);
  assert.match(result.stdout, /frozen neutral behavior neutral/);
});

test("the governed MCP launcher passes only target transport and a fixed volatile output directory", async (t) => {
  const stage = await mkdtemp(path.join(os.tmpdir(), "intranet-mcp-launcher-"));
  t.after(() => rm(stage, { recursive: true, force: true }));
  const outputDirectory = path.join(stage, ".playwright-mcp");
  const launcherDirectory = await materializeWindowsJobRunnerFixture(
    stage,
    "launcher-bin",
  );
  const stagedMcpLauncher = path.join(launcherDirectory, path.basename(mcpLauncher));
  await copyFile(mcpLauncher, stagedMcpLauncher);
  await mkdir(outputDirectory);
  const result = await executeLocalCommand({
    command: process.execPath,
    args: [stagedMcpLauncher, process.execPath, fakeCli, "run-test-mcp-server"],
    cwd: stage,
    env: {
      AIAUTOTEST_BROWSER_PROXY: "http://browser-proxy.fixture.internal:9090",
      AIAUTOTEST_MCP_COMMAND_SHA256: rawDigest(await readFile(fakeCli)),
      AIAUTOTEST_MCP_OUTPUT_DIR: outputDirectory,
      AIAUTOTEST_TARGET_BASE_URL: "https://fixture.internal",
      HTTP_PROXY: "http://model-user:model-password@model-proxy.fixture.internal:9100",
      https_proxy: "http://model-user:model-password@model-proxy.fixture.internal:9101",
      No_Proxy: "localhost,127.0.0.1",
      all_proxy: "socks5://model-user:model-password@model-proxy.fixture.internal:9102",
      HOME: "ambient-home-must-not-pass",
      NODE_PATH: path.join(root, "node_modules"),
      OPENCODE_AUTH_CONTENT: '{"fixture-provider":{"type":"api","key":"provider-secret-must-not-pass"}}',
      OPENAI_API_KEY: "provider-key-must-not-pass",
      PLAYWRIGHT_BROWSERS_PATH: path.join(stage, "bundled-playwright-browsers"),
      PROFILE_EXECUTION_SECRET: "target-secret-must-not-pass",
      XDG_CONFIG_HOME: "ambient-xdg-must-not-pass",
    },
    timeoutMs: 30_000,
  });
  const observed = JSON.parse(result.stdout);
  assert.deepEqual(observed, {
    arguments: ["run-test-mcp-server", "--headless"],
    environment: {
      AIAUTOTEST_BROWSER_PROXY: "http://browser-proxy.fixture.internal:9090",
      AIAUTOTEST_TARGET_BASE_URL: "https://fixture.internal",
      NODE_PATH: path.join(root, "node_modules"),
      PLAYWRIGHT_BROWSERS_PATH: path.join(stage, "bundled-playwright-browsers"),
      PLAYWRIGHT_MCP_OUTPUT_DIR: outputDirectory,
      PLAYWRIGHT_MCP_OUTPUT_MAX_SIZE: "8388608",
    },
  });
  assert.doesNotMatch(
    result.stdout,
    /provider-secret|provider-key|target-secret|ambient-home|ambient-xdg|model-user|model-password|model-proxy/u,
  );
});

test("the pinned Playwright 1.61 JSON reporter matches the executable and fixme receipt contract", async (t) => {
  const temporaryRoot = await mkdtemp(path.join(root, ".tmp-playwright-json-contract-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const windowsJobRunnerDirectory = await materializeWindowsJobRunnerFixture(
    temporaryRoot,
    ".aiautotest-windows-job-runner",
  );
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const absoluteSpecPath = path.join(temporaryRoot, ...specPath.split("/"));
  const playwrightCliPath = path.join(root, "node_modules", "@playwright", "test", "cli.js");
  await mkdir(path.dirname(absoluteSpecPath), { recursive: true });
  await writeFile(
    path.join(temporaryRoot, "playwright.config.ts"),
    [
      "export default {",
      '  testDir: "./tests",',
      "  retries: 0,",
      "  repeatEach: 1,",
      `  outputDir: ${JSON.stringify(path.join(temporaryRoot, "test-results"))},`,
      '  projects: [{ name: "chromium" }],',
      "};",
      "",
    ].join("\n"),
    "utf8",
  );
  const cases = [
    {
      name: "executable",
      source: 'import { test } from "@playwright/test";\ntest("contract executable", () => {});\n',
      disposition: { status: "executable", reason: null },
      expectedStatus: "passed",
      status: "expected",
      resultStatus: "passed",
      annotationType: null,
      receiptStatus: "passed",
    },
    {
      name: "fixme",
      source: 'import { test } from "@playwright/test";\ntest.fixme("contract fixme", () => {});\n',
      disposition: { status: "non-executing", reason: "HEALER_FIXME" },
      expectedStatus: "skipped",
      status: "skipped",
      resultStatus: "skipped",
      annotationType: "fixme",
      receiptStatus: "non-executing",
    },
  ];
  for (const contract of cases) {
    await t.test(contract.name, async () => {
      await writeFile(absoluteSpecPath, contract.source, "utf8");
      const reportPath = path.join(temporaryRoot, `playwright-report-${contract.name}.json`);
      const result = await runManagedProcess({
        command: process.execPath,
        args: [
          playwrightCliPath,
          "test",
          specPath,
          "--project",
          "chromium",
          "--workers",
          "1",
          "--config",
          "playwright.config.ts",
          "--reporter",
          "json",
        ],
        cwd: temporaryRoot,
        env: {
          ...fixtureWindowsBootstrapEnvironment(),
          NODE_PATH: path.join(root, "node_modules"),
          PLAYWRIGHT_BROWSERS_PATH: path.join(temporaryRoot, "intentionally-absent-browsers"),
          PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath,
        },
        timeoutMs: 60_000,
        maxStdoutBytes: 8 * 1024 * 1024,
        maxStderrBytes: 1024 * 1024,
        windowsJobRunnerDirectory,
      });
      assert.equal(result.exitCode, 0, result.stderr);
      const reportBytes = await readFile(reportPath);
      const report = JSON.parse(reportBytes.toString("utf8"));
      const spec = report.suites[0].specs[0];
      const reportedTest = spec.tests[0];
      const reportedResult = reportedTest.results[0];
      const annotationTypes = new Set([
        ...reportedTest.annotations,
        ...reportedResult.annotations,
      ].map(({ type }) => type));

      assert.deepEqual(
        [report.config.projects[0].id, report.config.projects[0].name],
        ["chromium", "chromium"],
      );
      assert.equal(
        path.resolve(report.config.projects[0].outputDir),
        path.resolve(temporaryRoot, "test-results"),
        "the process-backed contract must not share the repository test-results directory",
      );
      assert.equal(spec.file.replaceAll("\\", "/"), specPath.slice("tests/".length));
      assert.deepEqual(
        [reportedTest.expectedStatus, reportedTest.status, reportedResult.status, reportedResult.retry],
        [contract.expectedStatus, contract.status, contract.resultStatus, 0],
      );
      assert.equal(annotationTypes.has("fixme"), contract.annotationType === "fixme");

      const receipt = validateOfficialPlaywrightJsonReport(reportBytes, {
        enabledRecordCount: 1,
        executionDisposition: contract.disposition,
        stageDirectory: temporaryRoot,
        specContent: contract.source,
        specPath,
      });
      assert.equal(receipt.status, contract.receiptStatus);
      assert.equal(receipt.disposition, contract.disposition.status);
      assert.equal(receipt.reason, contract.disposition.reason);
      assert.equal(receipt.specDigest, rawDigest(contract.source));
      assert.equal(receipt.reportDigest, rawDigest(reportBytes));
      if (contract.name === "executable") {
        const expectedOutputDirectory = report.config.projects[0].outputDir;
        const outputDirectoryMutations = [
          ["missing", (project) => { delete project.outputDir; }],
          ["null", (project) => { project.outputDir = null; }],
          ["object", (project) => { project.outputDir = {}; }],
          ["empty", (project) => { project.outputDir = ""; }],
          ["outside-drive", (project) => { project.outputDir = "C:/outside/user-data"; }],
          ["drive-relative", (project) => { project.outputDir = "C:user-data"; }],
          ["slash-traversal", (project) => { project.outputDir = `${expectedOutputDirectory}/../test-results`; }],
          ["backslash-traversal", (project) => { project.outputDir = `${expectedOutputDirectory}\\..\\test-results`; }],
          ["mixed-separators", (project) => { project.outputDir = expectedOutputDirectory.replace("/", "\\"); }],
          ["unc", (project) => { project.outputDir = "\\\\server\\share\\test-results"; }],
          ["win32-namespace", (project) => { project.outputDir = "\\\\?\\C:\\outside\\test-results"; }],
          ["win32-device", (project) => { project.outputDir = "\\\\.\\C:\\outside\\test-results"; }],
          ["nt-namespace", (project) => { project.outputDir = "\\??\\C:\\outside\\test-results"; }],
          ["posix-absolute", (project) => { project.outputDir = "/outside/test-results"; }],
          ["percent-traversal", (project) => { project.outputDir = `${expectedOutputDirectory}/%2e%2e/test-results`; }],
          ["case-drift", (project) => { project.outputDir = expectedOutputDirectory.toUpperCase(); }],
        ];
        for (const [name, mutate] of outputDirectoryMutations) {
          const mutated = structuredClone(report);
          mutate(mutated.config.projects[0]);
          assert.throws(
            () => validateOfficialPlaywrightJsonReport(
              Buffer.from(JSON.stringify(mutated), "utf8"),
              {
                enabledRecordCount: 1,
                executionDisposition: contract.disposition,
                stageDirectory: temporaryRoot,
                specContent: contract.source,
                specPath,
              },
            ),
            (error) => error?.code === "GENERATION_PLAYWRIGHT_JSON_VALIDATION_FAILED",
            `outputDir mutation must fail closed: ${name}`,
          );
        }
      }
    });
  }
});

test("generation validates the exact post-Healer spec through the official JSON reporter output file", async (t) => {
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({
      temporaryRoot,
      secretRefs: ["FIXTURE_SECRET"],
    }),
    envOverrides: { FIXTURE_SECRET: "target-secret-must-not-pass" },
  });
  prepared.harness.reset();
  const request = fixtureGenerationRequest(prepared.profile.generationProfile);

  const output = await prepared.runtime.scriptDevelopment.develop(request);
  const reportCall = prepared.harness.calls.find(({ kind }) => kind === "playwright-json-validation");
  const receipt = output.transcriptReceipt.generationEvidence.healer.officialValidation;

  assert.deepEqual(reportCall.options.args, [
    prepared.playwrightCliPath,
    "test",
    "tests/generated/AUT-000001.spec.ts",
    "--project",
    "chromium",
    "--workers",
    "1",
    "--config",
    "playwright.config.ts",
    "--reporter",
    "json",
  ]);
  assert.equal(path.isAbsolute(reportCall.options.env.PLAYWRIGHT_JSON_OUTPUT_FILE), true);
  assert.equal(
    path.relative(reportCall.options.cwd, reportCall.options.env.PLAYWRIGHT_JSON_OUTPUT_FILE)
      .replaceAll("\\", "/")
      .startsWith(".aiautotest-runtime/playwright-validation-"),
    true,
  );
  assert.equal(reportCall.options.maxStdoutBytes, 8 * 1024 * 1024);
  const listCall = prepared.harness.calls.find(({ kind }) => kind === "playwright-list");
  assert.equal(listCall, undefined, "the final Playwright run also performs collection");
  for (const call of [reportCall]) {
    assert.equal(call.options.env.OPENCODE_AUTH_CONTENT, undefined);
    assert.equal(Object.keys(call.options.env).some((key) => key.startsWith("OPENCODE_")), false);
    assert.equal(call.options.env.FIXTURE_SECRET, undefined);
    assert.doesNotMatch(JSON.stringify(call.options.env), /provider-secret|fixture-credential|target-secret/i);
  }
  assert.deepEqual(receipt, {
    schemaVersion: "intranet-playwright-json-validation-receipt.v2",
    status: "passed",
    disposition: "executable",
    reason: null,
    project: "chromium",
    outputDirectory: "test-results",
    enabledRecordCount: 1,
    testCount: 1,
    resultCount: 1,
    retryCount: 0,
    globalErrorCount: 0,
    stats: { expected: 1, skipped: 0, unexpected: 0, flaky: 0 },
    expectedStatusCounts: { passed: 1, skipped: 0 },
    resultStatusCounts: { passed: 1, skipped: 0 },
    statusAnnotationTestCounts: { fail: 0, fixme: 0, skip: 0 },
    specDigest: rawDigest(output.spec.content),
    reportDigest: receipt.reportDigest,
  });
  assert.match(receipt.reportDigest, /^[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(receipt), /stdout|stderr|startTime|duration|title|file/i);
  const rebound = structuredClone(output);
  rebound.transcriptReceipt.generationEvidence.healer.officialValidation.stats.expected = 0;
  rebound.transcriptReceipt.digest = digest(Object.fromEntries(
    Object.entries(rebound.transcriptReceipt).filter(([key]) => key !== "digest"),
  ));
  await assert.rejects(
    prepared.runtime.scriptDevelopment.validate({ request, output: rebound }),
    (error) => error?.code === "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
  );
  const coherentCountRebound = structuredClone(output);
  const coherentReceipt = coherentCountRebound.transcriptReceipt.generationEvidence.healer.officialValidation;
  coherentReceipt.enabledRecordCount = 2;
  coherentReceipt.testCount = 2;
  coherentReceipt.resultCount = 2;
  coherentReceipt.stats.expected = 2;
  coherentReceipt.expectedStatusCounts.passed = 2;
  coherentReceipt.resultStatusCounts.passed = 2;
  coherentCountRebound.transcriptReceipt.digest = digest(Object.fromEntries(
    Object.entries(coherentCountRebound.transcriptReceipt).filter(([key]) => key !== "digest"),
  ));
  await assert.rejects(
    prepared.runtime.scriptDevelopment.validate({ request, output: coherentCountRebound }),
    (error) => error?.code === "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
  );
  const outputDirectoryRebound = structuredClone(output);
  outputDirectoryRebound.transcriptReceipt.generationEvidence.healer.officialValidation.outputDirectory = "../test-results";
  outputDirectoryRebound.transcriptReceipt.digest = digest(Object.fromEntries(
    Object.entries(outputDirectoryRebound.transcriptReceipt).filter(([key]) => key !== "digest"),
  ));
  await assert.rejects(
    prepared.runtime.scriptDevelopment.validate({ request, output: outputDirectoryRebound }),
    (error) => error?.code === "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
  );
  const dispositionRebound = structuredClone(output);
  const dispositionReceipt = dispositionRebound.transcriptReceipt.generationEvidence.healer.officialValidation;
  dispositionReceipt.status = "non-executing";
  dispositionReceipt.disposition = "non-executing";
  dispositionReceipt.reason = "HEALER_FIXME";
  dispositionReceipt.stats.expected = 0;
  dispositionReceipt.stats.skipped = 1;
  dispositionReceipt.expectedStatusCounts.passed = 0;
  dispositionReceipt.expectedStatusCounts.skipped = 1;
  dispositionReceipt.resultStatusCounts.passed = 0;
  dispositionReceipt.resultStatusCounts.skipped = 1;
  dispositionReceipt.statusAnnotationTestCounts.fixme = 1;
  dispositionRebound.transcriptReceipt.digest = digest(Object.fromEntries(
    Object.entries(dispositionRebound.transcriptReceipt).filter(([key]) => key !== "digest"),
  ));
  await assert.rejects(
    prepared.runtime.scriptDevelopment.validate({ request, output: dispositionRebound }),
    (error) => error?.code === "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("final Playwright canonicalizes mixed-case Windows bootstrap environment keys", async (t) => {
  const secret = "TOP-SECRET-MIXED-CASE-ENVIRONMENT";
  const childMarker = "OFFICIAL-PLAYWRIGHT-CHILD-READY";
  let childProbe = null;
  let bootstrap;
  const prepared = await prepareRuntime(t, {
    beforeRuntime({ env }) {
      const existing = (canonicalName, fallback) => Object.entries(env)
        .find(([key, value]) => key.toUpperCase() === canonicalName && typeof value === "string")?.[1]
        || fallback;
      bootstrap = Object.freeze({
        ComSpec: existing("COMSPEC", process.execPath),
        Path: existing("PATH", path.dirname(process.execPath)),
        PathExt: existing("PATHEXT", ".EXE;.CMD"),
        SystemRoot: existing("SYSTEMROOT", path.parse(process.execPath).root),
        WinDir: existing("WINDIR", path.parse(process.execPath).root),
      });
      const bootstrapKeys = new Set(Object.keys(bootstrap).map((key) => key.toUpperCase()));
      for (const key of Object.keys(env)) {
        if (bootstrapKeys.has(key.toUpperCase())) delete env[key];
      }
      Object.assign(env, bootstrap, { UnapprovedSecret: secret });
    },
    async mutate({ kind, options, result }) {
      if (kind !== "playwright-json-validation") return result;
      childProbe = await runManagedProcess({
        command: process.execPath,
        args: ["-e", `process.stdout.write(${JSON.stringify(childMarker)})`],
        cwd: options.cwd,
        env: options.env,
        timeoutMs: 30_000,
        maxStdoutBytes: 1024,
        maxStderrBytes: 1024,
        windowsJobRunnerDirectory: options.windowsJobRunnerDirectory,
      });
      return result;
    },
  });
  prepared.harness.reset();

  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  const reportCall = prepared.harness.calls.find(({ kind }) => kind === "playwright-json-validation");

  assert.deepEqual(
    Object.fromEntries([
      "COMSPEC",
      "PATH",
      "PATHEXT",
      "SYSTEMROOT",
      "WINDIR",
    ].map((key) => [key, reportCall.options.env[key]])),
    {
      COMSPEC: bootstrap.ComSpec,
      PATH: bootstrap.Path,
      PATHEXT: bootstrap.PathExt,
      SYSTEMROOT: bootstrap.SystemRoot,
      WINDIR: bootstrap.WinDir,
    },
  );
  assert.equal(reportCall.options.env.UnapprovedSecret, undefined);
  assert.equal(JSON.stringify(reportCall.options.env).includes(secret), false);
  assert.deepEqual({
    exitCode: childProbe.exitCode,
    stderrBytes: childProbe.stderrBytes,
    stdout: childProbe.stdout,
    stdoutBytes: childProbe.stdoutBytes,
  }, {
    exitCode: 0,
    stderrBytes: 0,
    stdout: childMarker,
    stdoutBytes: Buffer.byteLength(childMarker),
  });
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Playwright bootstrap rejects conflicting case-insensitive environment keys", async (t) => {
  const secret = "TOP-SECRET-AMBIGUOUS-WINDOWS-ENVIRONMENT";
  const prepared = await prepareRuntime(t, {
    beforeRuntime({ env }) {
      const systemRoot = Object.entries(env)
        .find(([key, value]) => key.toUpperCase() === "SYSTEMROOT" && typeof value === "string")?.[1]
        || path.parse(process.execPath).root;
      for (const key of Object.keys(env)) {
        if (key.toUpperCase() === "SYSTEMROOT") delete env[key];
      }
      env.SYSTEMROOT = systemRoot;
      env.SystemRoot = `${systemRoot}-${secret}`;
    },
    runPreflight: false,
  });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();
  assert.equal(diagnosis.ready, false);
  assert.deepEqual(diagnosis.blockers, ["GENERATION_STAGING_CREATE_FAILED"]);
  assert.equal(JSON.stringify(diagnosis).includes(secret), false);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("post-Healer JSON validation fails closed on non-passing or unbound official report facts", async (t) => {
  let activeMutation = (result) => result;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      return kind === "playwright-json-validation" ? activeMutation(result) : result;
    },
  });
  const mutateReport = (mutate) => (result) => {
    const report = JSON.parse(result.stdout);
    mutate(report);
    return outputResult(`${JSON.stringify(report)}\n`);
  };
  const firstTest = (report) => report.suites[0].specs[0].tests[0];
  const firstResult = (report) => firstTest(report).results[0];
  const cases = [
    ["expected-skip", mutateReport((report) => { firstTest(report).expectedStatus = "skipped"; })],
    ["fixme-annotation", mutateReport((report) => { firstTest(report).annotations = [{ type: "fixme" }]; })],
    ["skip-annotation", mutateReport((report) => { firstResult(report).annotations = [{ type: "skip" }]; })],
    ["fail-annotation", mutateReport((report) => { firstTest(report).annotations = [{ type: "fail" }]; })],
    ["actual-skipped", mutateReport((report) => { firstResult(report).status = "skipped"; })],
    ["flaky", mutateReport((report) => {
      report.stats.expected = 0;
      report.stats.flaky = 1;
    })],
    ["retry", mutateReport((report) => { firstResult(report).retry = 1; })],
    ["too-few-tests", mutateReport((report) => {
      report.suites[0].specs = [];
      report.stats.expected = 0;
    })],
    ["extra-spec", mutateReport((report) => {
      const extra = structuredClone(report.suites[0].specs[0]);
      extra.id = "fixture-extra";
      report.suites[0].specs.push(extra);
      report.stats.expected = 2;
    })],
    ["wrong-file", mutateReport((report) => {
      report.suites[0].specs[0].file = "tests/generated/OTHER.spec.ts";
    })],
    ["wrong-project-id", mutateReport((report) => { firstTest(report).projectId = "firefox"; })],
    ["global-error", mutateReport((report) => { report.errors.push({ message: "fixture global error" }); })],
    ["malformed", () => outputResult("{not-json")],
    ["oversize", () => outputResult(`{"padding":"${"x".repeat(8 * 1024 * 1024)}"}`)],
    ["nonzero-exit", (result) => ({ ...result, exitCode: 1 })],
  ];
  for (const [name, mutate] of cases) {
    await t.test(name, async () => {
      activeMutation = mutate;
      prepared.harness.reset();
      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => error?.code === "GENERATION_PLAYWRIGHT_JSON_VALIDATION_FAILED",
      );
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("post-Healer validation reports a bounded spawn failure when no official JSON exists", async (t) => {
  const secret = "TOP-SECRET-OFFICIAL-VALIDATION-SPAWN";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      if (kind !== "playwright-json-validation") return result;
      const error = new Error(secret);
      error.code = "PROCESS_SPAWN_FAILED";
      error.stdout = secret;
      error.stderr = secret;
      error.stdoutBytes = 17;
      error.stderrBytes = 29;
      error.command = `C:\\private\\${secret}.exe`;
      error.sessionId = secret;
      throw error;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PLAYWRIGHT_VALIDATION_MISSING");
      assert.deepEqual(error?.details, {
        processOutcome: "spawn-failed",
        reportOutcome: "absent",
        role: "healer",
        stage: "final-playwright-validation",
        stderrBytes: 29,
        stdoutBytes: 17,
      });
      assert.equal(Object.hasOwn(error, "transcriptReceipt"), false);
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("post-Healer validation reports a bounded nonzero exit when no official JSON exists", async (t) => {
  const secret = "TOP-SECRET-OFFICIAL-VALIDATION-EXIT";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      if (kind !== "playwright-json-validation") return result;
      const error = new Error(secret);
      error.code = "PROCESS_EXIT_NONZERO";
      error.stdout = secret;
      error.stderr = secret;
      error.stdoutBytes = 31;
      error.stderrBytes = 43;
      error.command = `C:\\private\\${secret}.exe`;
      error.sessionId = secret;
      throw error;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PLAYWRIGHT_VALIDATION_MISSING");
      assert.deepEqual(error?.details, {
        processOutcome: "exit-nonzero",
        reportOutcome: "absent",
        role: "healer",
        stage: "final-playwright-validation",
        stderrBytes: 43,
        stdoutBytes: 31,
      });
      assert.equal(Object.hasOwn(error, "transcriptReceipt"), false);
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("post-Healer validation reports a bounded recognized managed failure when no official JSON exists", async (t) => {
  const secret = "TOP-SECRET-OFFICIAL-VALIDATION-MANAGED-FAILURE";
  let processCode = "PROCESS_OUTPUT_LIMIT";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      if (kind !== "playwright-json-validation") return result;
      const error = new Error(secret);
      error.code = processCode;
      error.stdout = secret;
      error.stderr = secret;
      error.stdoutBytes = 101;
      error.stderrBytes = 202;
      error.command = `C:\\private\\${secret}.exe`;
      error.sessionId = secret;
      throw error;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PLAYWRIGHT_VALIDATION_MISSING");
      assert.deepEqual(error?.details, {
        processOutcome: "other-managed-failure",
        reportOutcome: "absent",
        role: "healer",
        stage: "final-playwright-validation",
        stderrBytes: 202,
        stdoutBytes: 101,
      });
      assert.equal(Object.hasOwn(error, "transcriptReceipt"), false);
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);

  processCode = "PROCESS_INJECTED_PRIVATE";
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PLAYWRIGHT_VALIDATION_MISSING");
      assert.equal(error?.details, undefined);
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("post-Healer validation requires the official JSON reporter output file", async (t) => {
  const secret = "TOP-SECRET-OFFICIAL-VALIDATION-NO-REPORT";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, options, result }) {
      if (kind === "playwright-json-validation") {
        delete options.env.PLAYWRIGHT_JSON_OUTPUT_FILE;
        return {
          ...outputResult(secret),
          stderr: secret,
          stderrBytes: Buffer.byteLength(secret),
        };
      }
      return result;
    },
  });
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PLAYWRIGHT_VALIDATION_MISSING");
      assert.deepEqual(error?.details, {
        processOutcome: "exit-zero",
        reportOutcome: "absent",
        role: "healer",
        stage: "final-playwright-validation",
        stderrBytes: Buffer.byteLength(secret),
        stdoutBytes: Buffer.byteLength(secret),
      });
      assert.equal(Object.hasOwn(error, "transcriptReceipt"), false);
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("post-Healer validation distinguishes an invalid official report from an absent one", async (t) => {
  const secret = "TOP-SECRET-OFFICIAL-VALIDATION-INVALID-REPORT";
  const prepared = await prepareRuntime(t, {
    async mutate({ kind, options, result }) {
      if (kind !== "playwright-json-validation") return result;
      const reportPath = options.env.PLAYWRIGHT_JSON_OUTPUT_FILE;
      const peerPath = `${reportPath}.peer`;
      await mkdir(path.dirname(reportPath), { recursive: true });
      await writeFile(peerPath, "invalid hard-link fixture", "utf8");
      await link(peerPath, reportPath);
      return {
        ...outputResult(secret),
        stderr: secret,
        stderrBytes: Buffer.byteLength(secret),
      };
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PLAYWRIGHT_VALIDATION_MISSING");
      assert.deepEqual(error?.details, {
        processOutcome: "exit-zero",
        reportOutcome: "invalid",
        role: "healer",
        stage: "final-playwright-validation",
        stderrBytes: Buffer.byteLength(secret),
        stdoutBytes: Buffer.byteLength(secret),
      });
      assert.equal(Object.hasOwn(error, "transcriptReceipt"), false);
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("post-Healer validation timeout exposes only its governed validation boundary", async (t) => {
  const secret = "TOP-SECRET-PLAYWRIGHT-TIMEOUT";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      if (kind !== "playwright-json-validation") return result;
      const error = new Error(secret);
      error.code = "PROCESS_TIMEOUT";
      error.stdout = secret;
      error.stderr = secret;
      error.details = {
        role: "planner",
        stage: "role-run",
        path: `C:\\private\\${secret}.spec.ts`,
        prompt: secret,
      };
      throw error;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_PLAYWRIGHT_VALIDATION_TIMEOUT");
      assert.deepEqual(error?.details, {
        role: "healer",
        stage: "final-playwright-validation",
      });
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("post-Healer test failure returns a dedicated safe Playwright validation error", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      if (kind !== "playwright-json-validation") return result;
      const report = JSON.parse(result.stdout);
      const reportedSpec = report.suites[0].specs[0];
      const reportedTest = reportedSpec.tests[0];
      const reportedResult = reportedTest.results[0];
      reportedSpec.ok = false;
      reportedTest.status = "unexpected";
      reportedResult.status = "failed";
      reportedResult.error = { message: "TOP-SECRET-SENTINEL" };
      reportedResult.errors = [{ message: "TOP-SECRET-SENTINEL" }];
      report.stats.expected = 0;
      report.stats.unexpected = 1;
      return { ...outputResult(`${JSON.stringify(report)}\n`), exitCode: 1 };
    },
  });
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => (
      error?.code === "GENERATION_PLAYWRIGHT_VALIDATION_FAILED"
      && error.details?.failedTestCount === 1
      && error.details?.validationStatus === "failed"
      && !JSON.stringify(error).includes("TOP-SECRET-SENTINEL")
    ),
  );
});

test("post-Healer validation never parses reporter stdout as the JSON report", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result }) {
      if (kind !== "playwright-json-validation") return result;
      return {
        ...result,
        reportFileContent: result.stdout,
        stdout: "ordinary Playwright console output\n",
      };
    },
  });
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.transcriptReceipt.generationEvidence.healer.officialValidation.status, "passed");
});

test("post-Healer validation rejects a staged-spec swap around the official JSON run", async (t) => {
  let swapped = false;
  const prepared = await prepareRuntime(t, {
    async beforeInvoke({ kind, options }) {
      if (kind !== "playwright-json-validation" || swapped) return;
      swapped = true;
      const stagedSpec = path.join(options.cwd, "tests", "generated", "AUT-000001.spec.ts");
      await writeFile(stagedSpec, `${await readFile(stagedSpec, "utf8")}\n// swapped before reporter\n`, "utf8");
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_PLAYWRIGHT_JSON_VALIDATION_FAILED",
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("the host serially dispatches the official Playwright roles through OpenCode subtask commands", async (t) => {
  const observedStageState = [];
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({ temporaryRoot }),
    async beforeInvoke({ generationRole, kind, options }) {
      if (kind !== "generation") return;
      const exists = async (logicalPath) => readFile(
        path.join(options.cwd, ...logicalPath.split("/")),
        "utf8",
      ).then(() => true, () => false);
      observedStageState.push({
        role: generationRole,
        planExists: await exists("plans/AUT-000001.plan.md"),
        specExists: await exists("tests/generated/AUT-000001.spec.ts"),
      });
    },
  });
  prepared.harness.reset();
  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  const runCalls = prepared.harness.calls.filter(({ kind }) => kind === "generation");
  assert.deepEqual(
    runCalls.map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
  assert.deepEqual(
    runCalls.map(({ options }) => options.args[options.args.indexOf("--command") + 1]),
    [
      "intranet-playwright-plan",
      "intranet-playwright-generate",
      "intranet-playwright-heal",
    ],
  );
  assert.equal(runCalls[0].options.args.includes("--session"), false);
  assert.equal(runCalls[0].options.args.includes("--title"), true);
  for (const call of runCalls.slice(1)) {
    assert.equal(
      call.options.args[call.options.args.indexOf("--session") + 1],
      "ses_fixture_parent",
    );
    assert.equal(call.options.args.includes("--title"), false);
  }
  assert.deepEqual(observedStageState, [
    { role: "planner", planExists: false, specExists: false },
    { role: "generator", planExists: true, specExists: false },
    { role: "healer", planExists: true, specExists: true },
  ]);
  assert.match(runCalls[0].options.stdin, /tests\/seed\.spec\.ts/);
  assert.match(runCalls[1].options.stdin, /plans\/AUT-000001\.plan\.md/);
  assert.match(runCalls[2].options.stdin, /tests\/generated\/AUT-000001\.spec\.ts/);
  for (const call of runCalls) {
    assert.doesNotMatch(call.options.stdin, /generation-completion|finalResponse/i);
    assert.equal(call.options.args.some((value) => value.includes("AUT-000001")), false);
  }
});

test("completed governed role boundaries survive the managed Windows sentinel exit code", async (t) => {
  const completedRoles = [];
  const prepared = await prepareRuntime(t, {
    mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation") return result;
      const stdout = jsonl(governedGenerationBoundaryEvents(result.stdout));
      const inspection = typeof options.inspectChunk === "function"
        ? options.inspectChunk({ stream: "stdout", chunk: Buffer.from(stdout, "utf8") })
        : null;
      if (inspection === MANAGED_PROCESS_COMPLETE) completedRoles.push(generationRole);
      return {
        ...outputResult(stdout),
        exitCode: 1,
        ...(inspection === MANAGED_PROCESS_COMPLETE
          ? { completionReason: "output-inspector" }
          : {}),
      };
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.deepEqual(completedRoles, ["planner", "generator", "healer"]);
  assert.deepEqual(output.roles.map(({ role }) => role), ["planner", "generator", "healer"]);
  assert.equal(output.transcriptReceipt.generationEvidence.healer.officialValidation.status, "passed");
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "export").map(({ sessionId }) => sessionId),
    [
      "ses_fixture_parent", "ses_fixture_planner",
      "ses_fixture_parent", "ses_fixture_generator",
      "ses_fixture_parent", "ses_fixture_healer",
      "ses_fixture_parent",
    ],
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("matching stdout cannot excuse an ordinary nonzero OpenCode exit", async (t) => {
  let inspectorClaimedCompletion = false;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, options, result }) {
      if (kind !== "generation") return result;
      const stdout = jsonl(governedGenerationBoundaryEvents(result.stdout));
      const inspection = options.inspectChunk({
        stream: "stdout",
        chunk: Buffer.from(stdout, "utf8"),
      });
      if (inspection === MANAGED_PROCESS_COMPLETE) inspectorClaimedCompletion = true;
      return { ...outputResult(stdout), exitCode: 1 };
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_PROCESS_FAILED",
  );

  assert.equal(inspectorClaimedCompletion, true);
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "generation").map(({ generationRole }) => generationRole),
    ["planner"],
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("inspector proof cannot override timeout abort or process-tree cleanup rejection", async (t) => {
  const cases = [
    ["PROCESS_TIMEOUT", "GENERATION_PROCESS_TIMEOUT"],
    ["PROCESS_ABORTED", "GENERATION_CANCELLED"],
    ["PROCESS_TREE_CLEANUP_FAILED", "GENERATION_PROCESS_CLEANUP_FAILED"],
  ];
  for (const [processCode, expectedCode] of cases) {
    await t.test(processCode, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, options, result }) {
          if (kind !== "generation") return result;
          const stdout = jsonl(governedGenerationBoundaryEvents(result.stdout));
          assert.equal(
            options.inspectChunk({ stream: "stdout", chunk: Buffer.from(stdout, "utf8") }),
            MANAGED_PROCESS_COMPLETE,
          );
          const error = new Error("managed process rejected after cleanup policy");
          error.code = processCode;
          error.stdout = stdout;
          error.stderr = "";
          throw error;
        },
      });
      prepared.harness.reset();

      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => error?.code === expectedCode,
      );

      assert.deepEqual(
        prepared.harness.calls.filter(({ kind }) => kind === "generation").map(({ generationRole }) => generationRole),
        ["planner"],
      );
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("the governed completion boundary survives JSONL and multibyte UTF-8 chunk splits", async (t) => {
  const completedRoles = [];
  const prepared = await prepareRuntime(t, {
    mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation") return result;
      const events = governedGenerationBoundaryEvents(result.stdout);
      events.find(({ type }) => type === "text").part.text = "角色完成 🚀";
      const stdout = jsonl(events);
      const bytes = Buffer.from(stdout, "utf8");
      const emojiIndex = bytes.indexOf(Buffer.from("🚀", "utf8"));
      assert.ok(emojiIndex > 13);
      const chunks = [
        bytes.subarray(0, 13),
        bytes.subarray(13, emojiIndex + 2),
        bytes.subarray(emojiIndex + 2),
      ];
      let inspection;
      for (const chunk of chunks) {
        const observed = options.inspectChunk({ stream: "stdout", chunk });
        if (observed === MANAGED_PROCESS_COMPLETE) inspection = observed;
      }
      if (inspection === MANAGED_PROCESS_COMPLETE) completedRoles.push(generationRole);
      return {
        ...outputResult(stdout),
        exitCode: 1,
        ...(inspection === MANAGED_PROCESS_COMPLETE
          ? { completionReason: "output-inspector" }
          : {}),
      };
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.deepEqual(completedRoles, ["planner", "generator", "healer"]);
  assert.equal(output.transcriptReceipt.status, "passed");
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("the governed JSONL inspector rejects an unbounded incomplete line", async (t) => {
  let inspectorClaimedCompletion = false;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, options, result }) {
      if (kind !== "generation") return result;
      for (let index = 0; index < 9; index += 1) {
        const inspection = options.inspectChunk({
          stream: "stdout",
          chunk: Buffer.alloc(1024 * 1024, "x"),
        });
        if (inspection === MANAGED_PROCESS_COMPLETE) inspectorClaimedCompletion = true;
      }
      return { ...result, exitCode: 1 };
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_PROCESS_FAILED",
  );

  assert.equal(inspectorClaimedCompletion, false);
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "generation").map(({ generationRole }) => generationRole),
    ["planner"],
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("a checkpoint without a final stop cannot terminate a governed role", async (t) => {
  let inspectorClaimedCompletion = false;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, options, result }) {
      if (kind !== "generation") return result;
      const stdout = jsonl(governedGenerationBoundaryEvents(result.stdout, { includeFinalStop: false }));
      const inspection = options.inspectChunk({ stream: "stdout", chunk: Buffer.from(stdout, "utf8") });
      if (inspection === MANAGED_PROCESS_COMPLETE) inspectorClaimedCompletion = true;
      return {
        ...outputResult(stdout),
        exitCode: 1,
        ...(inspection === MANAGED_PROCESS_COMPLETE
          ? { completionReason: "output-inspector" }
          : {}),
      };
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_PROCESS_FAILED",
  );

  assert.equal(inspectorClaimedCompletion, false);
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "generation").map(({ generationRole }) => generationRole),
    ["planner"],
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("only the exact governed task and final parent stop boundary can terminate a role", async (t) => {
  const cases = [
    ["wrong model", (events) => {
      events.find(({ type }) => type === "tool_use").part.state.metadata.model.modelID = "wrong-model";
    }],
    ["wrong role", (events) => {
      events.find(({ type }) => type === "tool_use").part.state.input.subagent_type = "wrong-role";
    }],
    ["wrong prompt", (events) => {
      events.find(({ type }) => type === "tool_use").part.state.input.prompt += " changed";
    }],
    ["wrong parent", (events) => {
      events.find(({ type }) => type === "tool_use").part.state.metadata.parentSessionId = "ses_fixture_wrong_parent";
    }],
    ["tool-calls finish", (events) => {
      events.at(-1).part.reason = "tool-calls";
    }],
    ["other finish reason", (events) => {
      events.at(-1).part.reason = "length";
    }],
    ["error after final stop in the same chunk", (events) => {
      events.push({ type: "error", sessionID: events[0].sessionID, part: { type: "error" } });
    }],
    ["second task after final stop in the same chunk", (events) => {
      events.push(structuredClone(events.find(({ type }) => type === "tool_use")));
    }],
    ["non-task tool after final stop in the same chunk", (events) => {
      const tool = structuredClone(events.find(({ type }) => type === "tool_use"));
      tool.part.tool = "read";
      events.push(tool);
    }],
    ["terminal part missing sessionID", (events) => {
      delete events.at(-1).part.sessionID;
    }],
    ["terminal part missing messageID", (events) => {
      delete events.at(-1).part.messageID;
    }],
    ["terminal part wrong session", (events) => {
      events.at(-1).part.sessionID = "ses_fixture_wrong_parent";
    }],
  ];

  for (const [name, mutateEvents] of cases) {
    await t.test(name, async (subtest) => {
      let inspectorClaimedCompletion = false;
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, options, result }) {
          if (kind !== "generation") return result;
          const events = governedGenerationBoundaryEvents(result.stdout);
          mutateEvents(events);
          const stdout = jsonl(events);
          const inspection = options.inspectChunk({ stream: "stdout", chunk: Buffer.from(stdout, "utf8") });
          if (inspection === MANAGED_PROCESS_COMPLETE) inspectorClaimedCompletion = true;
          return {
            ...outputResult(stdout),
            exitCode: 1,
            ...(inspection === MANAGED_PROCESS_COMPLETE
              ? { completionReason: "output-inspector" }
              : {}),
          };
        },
      });
      prepared.harness.reset();

      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => error?.code === "GENERATION_OPENCODE_PROCESS_FAILED",
      );

      assert.equal(inspectorClaimedCompletion, false);
      assert.deepEqual(
        prepared.harness.calls.filter(({ kind }) => kind === "generation").map(({ generationRole }) => generationRole),
        ["planner"],
      );
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("inspector completion never bypasses settled child authorization or lifecycle gates", async (t) => {
  const cases = [
    ["pending child export", "GENERATION_OPENCODE_EXPORT_TOOL_NOT_SETTLED", (exported) => {
      const part = exported.messages[0].parts[0];
      part.state = {
        status: "pending",
        input: part.state.input,
        raw: "fixture pending input",
      };
    }],
    ["unauthorized child tool", "GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED", (exported) => {
      exported.messages[0].parts[0].tool = "unreviewed_tool";
    }],
    ["invalid child lifecycle", "GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID", (exported) => {
      exported.messages[0].parts.reverse();
    }],
  ];

  for (const [name, expectedCode, mutateExport] of cases) {
    await t.test(name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, options, result, sessionId }) {
          if (kind === "generation") return governedInspectorExitResult(options, result);
          if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
          const exported = JSON.parse(result.stdout);
          mutateExport(exported);
          return outputResult(`${JSON.stringify(exported)}\n`);
        },
      });
      prepared.harness.reset();

      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => error?.code === expectedCode,
      );

      assert.deepEqual(
        prepared.harness.calls.filter(({ kind }) => kind === "generation").map(({ generationRole }) => generationRole),
        ["planner"],
      );
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("role assistant errors fail closed for ordinary and inspector-owned generation", async (t) => {
  for (const [name, inspectorOwned] of [["ordinary", false], ["inspector-owned", true]]) {
    await t.test(name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, options, result, sessionId }) {
          if (kind === "generation" && inspectorOwned) {
            return governedInspectorExitResult(options, result);
          }
          if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
          const exported = JSON.parse(result.stdout);
          exported.messages[0].info.error = { name: "FixtureRoleError" };
          return outputResult(`${JSON.stringify(exported)}\n`);
        },
      });
      prepared.harness.reset();

      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => error?.code === "GENERATION_OPENCODE_SESSION_ERROR",
      );

      assert.deepEqual(
        prepared.harness.calls.filter(({ kind }) => kind === "generation").map(({ generationRole }) => generationRole),
        ["planner"],
      );
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("parent assistant errors remain distinct from parent identity drift", async (t) => {
  const cases = [
    ["ordinary orchestrator error", "GENERATION_OPENCODE_SESSION_ERROR", (exported) => {
      const summary = exported.messages.find(({ info }) => (
        info.agent === "intranet-script-core-orchestrator"
      ));
      summary.info.error = { name: "FixtureParentError" };
    }],
    ["wrong task-carrier agent", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      exported.messages[0].info.agent = "fixture-wrong-agent";
    }],
  ];

  for (const [name, expectedCode, mutateParent] of cases) {
    await t.test(name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, result, sessionId }) {
          if (kind !== "export" || sessionId !== "ses_fixture_parent") return result;
          const exported = JSON.parse(result.stdout);
          mutateParent(exported);
          return outputResult(`${JSON.stringify(exported)}\n`);
        },
      });
      prepared.harness.reset();

      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => error?.code === expectedCode,
      );

      assert.deepEqual(
        prepared.harness.calls.filter(({ kind }) => kind === "generation").map(({ generationRole }) => generationRole),
        ["planner", "generator", "healer"],
      );
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("inspector completion requires an exact settled parent task carrier", async (t) => {
  const cases = [
    ["wrong carrier message", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      exported.messages[0].info.id = "msg_fixture_wrong_carrier";
    }],
    ["wrong carrier finish", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      exported.messages[0].info.finish = "stop";
    }],
    ["missing carrier completion", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      delete exported.messages[0].info.time.completed;
    }],
    ["carrier error", "GENERATION_OPENCODE_SESSION_ERROR", (exported) => {
      exported.messages[0].info.error = { name: "FixtureError" };
    }],
    ["extra carrier part", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      exported.messages[0].parts.push({
        id: "prt_fixture_extra_parent_text",
        sessionID: "ses_fixture_parent",
        messageID: exported.messages[0].info.id,
        type: "text",
        text: "extra",
      });
    }],
    ["wrong task part message", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      exported.messages[0].parts[0].messageID = "msg_fixture_wrong_task_part";
    }],
  ];

  for (const [name, expectedCode, mutateParent] of cases) {
    await t.test(name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, options, result, sessionId }) {
          if (kind === "generation") return governedInspectorExitResult(options, result);
          if (kind !== "export" || sessionId !== "ses_fixture_parent") return result;
          const exported = JSON.parse(result.stdout);
          mutateParent(exported);
          return outputResult(`${JSON.stringify(exported)}\n`);
        },
      });
      prepared.harness.reset();

      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => error?.code === expectedCode,
      );

      assert.deepEqual(
        prepared.harness.calls.filter(({ kind }) => kind === "generation").map(({ generationRole }) => generationRole),
        ["planner"],
      );
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("inspector completion binds the unique current terminal part after its task carrier", async (t) => {
  const cases = [
    ["missing terminal message", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      exported.messages = exported.messages.filter(({ info }) => info.agent !== "intranet-script-core-orchestrator");
    }],
    ["stale terminal before current task", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      const index = exported.messages.findIndex(({ info }) => info.agent === "intranet-script-core-orchestrator");
      const [terminal] = exported.messages.splice(index, 1);
      exported.messages.unshift(terminal);
    }],
    ["wrong terminal message id", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      const terminal = exported.messages.find(({ info }) => info.agent === "intranet-script-core-orchestrator");
      terminal.info.id = "msg_fixture_wrong_terminal";
    }],
    ["drifted terminal part", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      const terminal = exported.messages.find(({ info }) => info.agent === "intranet-script-core-orchestrator");
      const part = terminal.parts.find(({ type }) => type === "step-finish");
      if (part) part.cost += 1;
    }],
    ["post-stop terminal suffix", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      const terminal = exported.messages.find(({ info }) => info.agent === "intranet-script-core-orchestrator");
      terminal.parts.push({
        id: "prt_fixture_post_stop_text",
        sessionID: terminal.info.sessionID,
        messageID: terminal.info.id,
        type: "text",
        text: "late suffix",
      });
    }],
    ["terminal assistant error", "GENERATION_OPENCODE_SESSION_ERROR", (exported) => {
      const terminal = exported.messages.find(({ info }) => info.agent === "intranet-script-core-orchestrator");
      terminal.info.error = { name: "FixtureTerminalError" };
    }],
    ["unbound orchestrator error", "GENERATION_OPENCODE_SESSION_ERROR", (exported) => {
      const terminal = exported.messages.find(({ info }) => info.agent === "intranet-script-core-orchestrator");
      exported.messages.push({
        info: {
          ...terminal.info,
          id: "msg_fixture_unbound_error",
          error: { name: "FixtureError" },
        },
        parts: [],
      });
    }],
    ["post-bound orchestrator summary", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      appendFixtureParentSummary(exported, {
        messageId: "msg_fixture_post_bound_text",
        part: { type: "text", text: "persisted after the claimed boundary" },
      });
    }],
    ["second stop summary", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      appendFixtureParentSummary(exported, {
        messageId: "msg_fixture_second_stop",
        part: {
          type: "step-finish",
          reason: "stop",
          cost: 0,
          tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
        },
      });
    }],
  ];

  for (const [name, expectedCode, mutateParent] of cases) {
    await t.test(name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, options, result, sessionId }) {
          if (kind === "generation") return governedInspectorExitResult(options, result);
          if (kind !== "export" || sessionId !== "ses_fixture_parent") return result;
          const exported = JSON.parse(result.stdout);
          mutateParent(exported);
          return outputResult(`${JSON.stringify(exported)}\n`);
        },
      });
      prepared.harness.reset();

      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => error?.code === expectedCode,
      );

      assert.deepEqual(
        prepared.harness.calls.filter(({ kind }) => kind === "generation").map(({ generationRole }) => generationRole),
        ["planner"],
      );
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("each inspector-owned parent export preserves the already verified task prefix", async (t) => {
  let parentExportCount = 0;
  const prepared = await prepareRuntime(t, {
    mutate({ kind, options, result, sessionId }) {
      if (kind === "generation") return governedInspectorExitResult(options, result);
      if (kind !== "export" || sessionId !== "ses_fixture_parent") return result;
      parentExportCount += 1;
      if (parentExportCount !== 2) return result;
      const exported = JSON.parse(result.stdout);
      exported.messages[0].info.time.created += 1;
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH",
  );

  assert.equal(parentExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "generation").map(({ generationRole }) => generationRole),
    ["planner", "generator"],
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("the final parent export preserves every immediately accepted carrier and terminal part", async (t) => {
  const cases = [
    ["carrier drift", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      exported.messages[0].info.time.created += 1;
    }],
    ["terminal deletion", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      const index = exported.messages.findIndex(({ info }) => info.agent === "intranet-script-core-orchestrator");
      exported.messages.splice(index, 1);
    }],
    ["terminal part drift", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      const terminal = exported.messages.find(({ info }) => info.agent === "intranet-script-core-orchestrator");
      const part = terminal.parts.find(({ type }) => type === "step-finish");
      if (part) part.tokens.output += 1;
    }],
    ["terminal text drift", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      const terminal = exported.messages.find(({ info }) => info.agent === "intranet-script-core-orchestrator");
      const part = terminal.parts.find(({ type }) => type === "text");
      if (part) part.text = "drifted after immediate acceptance";
    }],
    ["unbound orchestrator error", "GENERATION_OPENCODE_SESSION_ERROR", (exported) => {
      const terminal = exported.messages.find(({ info }) => info.agent === "intranet-script-core-orchestrator");
      exported.messages.push({
        info: {
          ...terminal.info,
          id: "msg_fixture_final_unbound_error",
          error: { name: "FixtureError" },
        },
        parts: [],
      });
    }],
    ["post-bound orchestrator summary", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      appendFixtureParentSummary(exported, {
        messageId: "msg_fixture_final_post_bound_text",
        part: { type: "text", text: "persisted after the accepted boundary" },
      });
    }],
    ["second stop summary", "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH", (exported) => {
      appendFixtureParentSummary(exported, {
        messageId: "msg_fixture_final_second_stop",
        part: {
          type: "step-finish",
          reason: "stop",
          cost: 0,
          tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
        },
      });
    }],
  ];

  for (const [name, expectedCode, mutateFinal] of cases) {
    await t.test(name, async (subtest) => {
      let parentExportCount = 0;
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, options, result, sessionId }) {
          if (kind === "generation") return governedInspectorExitResult(options, result);
          if (kind !== "export" || sessionId !== "ses_fixture_parent") return result;
          parentExportCount += 1;
          if (parentExportCount !== 4) return result;
          const exported = JSON.parse(result.stdout);
          mutateFinal(exported);
          return outputResult(`${JSON.stringify(exported)}\n`);
        },
      });
      prepared.harness.reset();

      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => error?.code === expectedCode,
      );

      assert.equal(parentExportCount, 4);
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("parent prefix continuity supports mixed ordinary and inspector-owned role exits", async (t) => {
  const cases = [
    ["ordinary then inspector", new Set(["generator"])],
    ["inspector then ordinary then inspector", new Set(["planner", "healer"])],
  ];

  for (const [name, inspectorRoles] of cases) {
    await t.test(name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        mutate({ generationRole, kind, options, result }) {
          return kind === "generation" && inspectorRoles.has(generationRole)
            ? governedInspectorExitResult(options, result)
            : result;
        },
      });
      prepared.harness.reset();

      const output = await prepared.runtime.scriptDevelopment.develop(
        fixtureGenerationRequest(prepared.profile.generationProfile),
      );

      assert.equal(output.transcriptReceipt.status, "passed");
      assert.deepEqual(
        prepared.harness.calls.filter(({ kind }) => kind === "generation").map(({ generationRole }) => generationRole),
        ["planner", "generator", "healer"],
      );
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("doctor receipt is deterministic inside a fixed TTL and blocks coherently at expiry", async (t) => {
  let clock = "2026-07-30T00:00:00.000Z";
  const prepared = await prepareRuntime(t, { now: () => clock });
  const first = await prepared.runtime.scriptDevelopment.doctor();
  assert.equal(first.ready, true);
  assert.equal(first.doctorReceipt.verifiedAt, "2026-07-30T00:00:00.000Z");
  assert.equal(first.doctorReceipt.expiresAt, "2026-07-30T00:05:00.000Z");
  const callCount = prepared.harness.calls.length;

  clock = "2026-07-30T00:04:59.999Z";
  const repeated = await prepared.runtime.scriptDevelopment.doctor();
  assert.deepEqual(repeated, first);
  assert.equal(prepared.harness.calls.length, callCount);

  clock = "2026-07-30T00:05:00.000Z";
  const expired = await prepared.runtime.scriptDevelopment.doctor();
  assert.equal(expired.ready, false);
  assert.deepEqual(expired.blockers, ["GENERATION_DOCTOR_RECEIPT_EXPIRED"]);
  assert.equal(expired.compatibility.status, "revalidation-required");
  assert.equal(expired.doctorReceipt, null);
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => (
      error?.code === "GENERATION_CONFIGURATION_BLOCKED"
      && error.details?.blockers?.[0] === "GENERATION_DOCTOR_RECEIPT_EXPIRED"
    ),
  );
  assert.deepEqual(prepared.harness.calls, []);
});

test("generation that starts with a fresh doctor lease is not invalidated while it is running", async (t) => {
  let clock = "2026-07-30T00:00:00.000Z";
  const prepared = await prepareRuntime(t, {
    now: () => clock,
    mutate({ kind, result }) {
      if (kind === "generation") clock = "2026-07-30T00:06:00.000Z";
      return result;
    },
  });
  clock = "2026-07-30T00:04:59.999Z";

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.roles.at(-1)?.role, "healer");
});

test("fresh-stage recovery keeps the doctor lease acquired when generation started", async (t) => {
  let clock = "2026-07-30T00:00:00.000Z";
  let plannerExportCount = 0;
  const generationStages = [];
  const prepared = await prepareRuntime(t, {
    now: () => clock,
    beforeInvoke({ generationRole, kind, options }) {
      if (kind === "generation" && generationRole === "planner") {
        generationStages.push(options.cwd);
      }
    },
    mutate({ kind, result, sessionId }) {
      if (kind === "export" && sessionId === "ses_fixture_planner") {
        plannerExportCount += 1;
        if (plannerExportCount !== 1) return result;
        const exported = JSON.parse(result.stdout);
        const part = exported.messages[0].parts.find(
          (candidate) => candidate.tool === "playwright-test_planner_setup_page",
        );
        part.state = {
          status: "error",
          input: part.state.input,
          error: "TOP-SECRET-FIRST-ATTEMPT-ERROR",
          time: { start: 1, end: 2 },
        };
        return outputResult(`${JSON.stringify(exported)}\n`);
      }
      if (kind === "delete" && sessionId === "ses_fixture_planner") {
        clock = "2026-07-30T00:06:00.000Z";
      }
      return result;
    },
  });
  prepared.harness.reset();
  clock = "2026-07-30T00:04:59.999Z";

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(plannerExportCount, 2);
  assert.equal(new Set(generationStages).size, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner", "generator", "healer"],
  );
  assert.equal(JSON.stringify(output).includes("TOP-SECRET"), false);
});

test("generation rehashes pinned tool identities before and after all OpenCode work", async (t) => {
  const replacedBefore = await prepareRuntime(t);
  replacedBefore.harness.reset();
  await writeFile(replacedBefore.cliPath, "replaced CLI", "utf8");
  const doctor = await replacedBefore.runtime.scriptDevelopment.doctor();
  assert.equal(doctor.ready, false);
  assert.deepEqual(doctor.blockers, ["GENERATION_TOOL_IDENTITY_CHANGED"]);
  assert.equal(doctor.doctorReceipt, null);
  assert.equal(doctor.compatibility.status, "revalidation-required");
  assert.equal(replacedBefore.harness.calls.length, 0);
  await assert.rejects(
    replacedBefore.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(replacedBefore.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_CONFIGURATION_BLOCKED"
      && error?.details?.blockers?.[0] === "GENERATION_TOOL_IDENTITY_CHANGED",
  );
  assert.deepEqual(replacedBefore.harness.calls, []);

  let replaced = false;
  let replacePlaywright;
  const replacedAfter = await prepareRuntime(t, {
    mutate: async ({ kind, result }) => {
      if (kind === "generation" && !replaced) {
        replaced = true;
        await replacePlaywright();
      }
      return result;
    },
  });
  replacePlaywright = () => writeFile(replacedAfter.playwrightCliPath, "replaced Playwright", "utf8");
  replacedAfter.harness.reset();
  await assert.rejects(
    replacedAfter.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(replacedAfter.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_TOOL_IDENTITY_CHANGED",
  );
  assert.equal(replacedAfter.harness.sessions.size, 0);
  assert.deepEqual(await readdir(replacedAfter.stagingRoot), []);
});

test("ordinary initial generation always executes official Planner Generator Healer in order", async (t) => {
  const prepared = await prepareRuntime(t);
  prepared.harness.reset();
  const request = fixtureGenerationRequest(prepared.profile.generationProfile);
  assert.equal(request.frozenInput.task.healingRequested, undefined);

  const output = await prepared.runtime.scriptDevelopment.develop(request);

  assert.deepEqual(output.roles.map(({ role }) => role), ["planner", "generator", "healer"]);
  assert.deepEqual(output.logSummary.map(({ role }) => role), ["planner", "generator", "healer"]);
  assert.deepEqual(output.transcriptReceipt.roles, [
    {
      role: "playwright-test-planner",
      status: "passed",
      observedErrorToolPartCount: 0,
      provisionalErrorToolPartCount: 0,
    },
    {
      role: "playwright-test-generator",
      status: "passed",
      observedErrorToolPartCount: 0,
      provisionalErrorToolPartCount: 0,
    },
    {
      role: "playwright-test-healer",
      status: "passed",
      observedErrorToolPartCount: 0,
      provisionalErrorToolPartCount: 0,
    },
  ]);
  assert.equal(
    output.transcriptReceipt.schemaVersion,
    "intranet-opencode-transcript-receipt.v4",
  );
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "export").map(({ sessionId }) => sessionId),
    ["ses_fixture_planner", "ses_fixture_generator", "ses_fixture_healer", "ses_fixture_parent"],
  );
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "delete").map(({ sessionId }) => sessionId),
    ["ses_fixture_healer", "ses_fixture_generator", "ses_fixture_planner", "ses_fixture_parent"],
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("generation sends business input only over bounded stdin and returns the exact v4 receipt binding", async (t) => {
  const prepared = await prepareRuntime(t);
  assert.equal(prepared.runtime.diagnosis.supportedCombination.mcpLauncherDigest, undefined);
  prepared.harness.reset();
  const request = fixtureGenerationRequest(prepared.profile.generationProfile);
  const output = await prepared.runtime.scriptDevelopment.develop(request);

  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.deepEqual(Object.keys(output.transcriptReceipt).sort(), [
    "bindings", "digest", "generationEvidence", "protocols", "roles", "schemaVersion", "status", "transcriptDigest",
  ]);
  assert.equal(output.transcriptReceipt.schemaVersion, "intranet-opencode-transcript-receipt.v4");
  assert.equal(
    prepared.runtime.diagnosis.doctorReceipt.windowsJobRunnerContractVersion,
    "intranet-windows-job-runner.v1",
  );
  assert.equal(
    prepared.runtime.diagnosis.doctorReceipt.windowsJobRunnerManifestDigest,
    windowsJobRunnerManifestDigest,
  );
  assert.equal(
    prepared.runtime.diagnosis.doctorReceipt.windowsJobRunnerExecutableDigest,
    windowsJobRunnerExecutableDigest,
  );
  assert.deepEqual(
    Object.keys(prepared.runtime.diagnosis.doctorReceipt)
      .filter((key) => key.startsWith("windowsJobRunner"))
      .sort(),
    [
      "windowsJobRunnerContractVersion",
      "windowsJobRunnerExecutableDigest",
      "windowsJobRunnerManifestDigest",
    ],
  );
  assert.deepEqual(
    prepared.runtime.diagnosis.doctorReceipt.capabilityBinding.windowsJobRunner,
    {
      contractVersion: "intranet-windows-job-runner.v1",
      executableDigest: windowsJobRunnerExecutableDigest,
      manifestDigest: windowsJobRunnerManifestDigest,
    },
  );
  assert.deepEqual(Object.keys(output.transcriptReceipt.bindings).sort(), [
    "combinationDigest", "configDigest", "generationRequestDigest", "inputDigest",
    "outputDigest", "profileDigest", "promptSetDigest", "roleContractDigest",
  ]);
  assert.equal(output.transcriptReceipt.bindings.inputDigest, request.inputDigest);
  assert.equal(output.transcriptReceipt.bindings.profileDigest, prepared.profile.generationProfile.digest);
  assert.equal(output.plan.content, officialFixturePlanContent());
  assert.deepEqual(output.transcriptReceipt.generationEvidence.planner, {
    planDigest: rawDigest(output.plan.content),
    saveInputDigest: digest(officialFixturePlanInput()),
  });
  assert.equal(
    output.transcriptReceipt.generationEvidence.generator.checkpoint.content,
    output.spec.content,
  );
  assert.equal(
    output.transcriptReceipt.generationEvidence.generator.checkpoint.sha256,
    rawDigest(output.spec.content),
  );
  assert.deepEqual(output.transcriptReceipt.generationEvidence.generator.setupBinding, {
    schemaVersion: "intranet-opencode-mcp-setup-binding.v1",
    source: "product-mcp-bridge",
    launcherDigest: rawDigest(await readFile(mcpLauncher)),
    planDigest: rawDigest(output.plan.content),
    project: "chromium",
    seedDigest: seedSha256,
    seedPath: "tests/seed.spec.ts",
    windowsJobRunnerManifestDigest,
  });
  assert.equal(
    output.transcriptReceipt.generationEvidence.healer.lastMcpRunInputDigest,
    digest({
      locations: ["tests/generated/AUT-000001.spec.ts"],
      projects: ["chromium"],
    }),
  );
  assert.equal(
    output.transcriptReceipt.generationEvidence.schemaVersion,
    "intranet-opencode-generation-evidence.v4",
  );
  assert.equal(output.transcriptReceipt.generationEvidence.healer.changedSpec, false);
  assert.equal(
    output.transcriptReceipt.digest,
    digest(Object.fromEntries(
      Object.entries(output.transcriptReceipt).filter(([key]) => key !== "digest"),
    )),
  );

  const runCall = prepared.harness.calls.find(({ kind }) => kind === "generation");
  assert.deepEqual(runCall.options.args.slice(0, 8), [
    "--pure", "run", "--agent", "intranet-script-core-orchestrator", "--format", "json", "--model",
    "fixture-provider/fixture-model",
  ]);
  assert.equal(runCall.options.args.length, 14);
  assert.equal(
    runCall.options.args[runCall.options.args.indexOf("--command") + 1],
    "intranet-playwright-plan",
  );
  assert.equal(runCall.options.args.some((value) => value.includes("Neutral behavior")), false);
  assert.match(runCall.options.stdin, /Neutral behavior/);
  assert.equal(runCall.options.maxStdinBytes, 768 * 1024);
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "export").map(({ sessionId }) => sessionId),
    ["ses_fixture_planner", "ses_fixture_generator", "ses_fixture_healer", "ses_fixture_parent"],
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "delete").map(({ sessionId }) => sessionId),
    ["ses_fixture_healer", "ses_fixture_generator", "ses_fixture_planner", "ses_fixture_parent"],
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
  for (const forbiddenResultKey of ["run", "result", "results", "approval", "approvalState"]) {
    assert.equal(forbiddenResultKey in output, false, `${forbiddenResultKey} must not escape staging`);
  }

  const validated = await prepared.runtime.scriptDevelopment.validate({ request, output });
  assert.deepEqual(validated.transcriptReceipt, output.transcriptReceipt);

  for (const legacyVersion of [
    "intranet-opencode-transcript-receipt.v2",
    "intranet-opencode-transcript-receipt.v3",
  ]) {
    const downgraded = structuredClone(output);
    downgraded.transcriptReceipt.schemaVersion = legacyVersion;
    downgraded.transcriptReceipt.generationEvidence.schemaVersion = "intranet-opencode-generation-evidence.v3";
    delete downgraded.transcriptReceipt.generationEvidence.generator.setupBinding;
    if (legacyVersion.endsWith(".v2")) {
      downgraded.transcriptReceipt.roles = downgraded.transcriptReceipt.roles.map(({ role, status }) => ({
        role,
        status,
      }));
    }
    downgraded.transcriptReceipt.digest = digest(Object.fromEntries(
      Object.entries(downgraded.transcriptReceipt).filter(([key]) => key !== "digest"),
    ));
    await assert.rejects(
      prepared.runtime.scriptDevelopment.validate({ request, output: downgraded }),
      (error) => error?.code === "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
    );
  }

  const rebound = structuredClone(output);
  rebound.transcriptReceipt.bindings.outputDigest = "f".repeat(64);
  rebound.transcriptReceipt.digest = digest(Object.fromEntries(
    Object.entries(rebound.transcriptReceipt).filter(([key]) => key !== "digest"),
  ));
  await assert.rejects(
    prepared.runtime.scriptDevelopment.validate({ request, output: rebound }),
    (error) => error?.code === "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
  );

  const setupBindingMutations = [
    (binding) => { binding.launcherDigest = "f".repeat(64); },
    (binding) => { binding.planDigest = "f".repeat(64); },
    (binding) => { binding.project = "unreviewed"; },
    (binding) => { binding.seedDigest = "f".repeat(64); },
    (binding) => { binding.seedPath = "tests/unreviewed.spec.ts"; },
    (binding) => { binding.windowsJobRunnerManifestDigest = "f".repeat(64); },
    (binding) => { binding.source = "model-tool-input"; },
    (binding) => { binding.schemaVersion = "intranet-opencode-mcp-setup-binding.v0"; },
    (binding) => { binding.unreviewed = true; },
  ];
  for (const mutateBinding of setupBindingMutations) {
    const tampered = structuredClone(output);
    mutateBinding(tampered.transcriptReceipt.generationEvidence.generator.setupBinding);
    tampered.transcriptReceipt.digest = digest(Object.fromEntries(
      Object.entries(tampered.transcriptReceipt).filter(([key]) => key !== "digest"),
    ));
    await assert.rejects(
      prepared.runtime.scriptDevelopment.validate({ request, output: tampered }),
      (error) => error?.code === "GENERATION_TRANSCRIPT_RECEIPT_INVALID",
    );
  }
});

test("a clean Healer may inspect before and after its exact-spec test_run", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_healer") return result;
      return replaceExportedTools(result, [
        ["read", { filePath: "tests/generated/AUT-000001.spec.ts" }],
        ["playwright-test_test_run", {
          locations: ["tests/generated/AUT-000001.spec.ts"],
          projects: ["chromium"],
        }],
        ["read", { filePath: "tests/generated/AUT-000001.spec.ts" }],
      ]);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.transcriptReceipt.generationEvidence.healer.editCount, 0);
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("product-owned JSON validation is authoritative when the Healer last-run is missing or non-passing", async (t) => {
  for (const fixture of [
    { name: "missing", value: null },
    { name: "failed", value: { status: "failed", failedTests: ["fixture"] } },
    { name: "timedout", value: { status: "timedout", failedTests: [] } },
    { name: "interrupted", value: { status: "interrupted", failedTests: [] } },
  ]) {
    await t.test(fixture.name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        async mutate({ generationRole, kind, options, result }) {
          const lastRunPath = path.join(options.cwd, "test-results", ".last-run.json");
          if (kind === "generation" && generationRole === "healer") {
            if (fixture.value === null) await rm(lastRunPath);
            else await writeFile(lastRunPath, `${JSON.stringify(fixture.value)}\n`, "utf8");
          }
          return result;
        },
      });
      prepared.harness.reset();
      const output = await prepared.runtime.scriptDevelopment.develop(
        fixtureGenerationRequest(prepared.profile.generationProfile),
      );
      assert.equal(output.roles.at(-1)?.role, "healer");
      assert.equal(
        prepared.harness.calls.some(({ kind }) => kind === "playwright-json-validation"),
        true,
      );
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("Planner export must carry the exact official 1.61 save schema and rendered plan", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      const exported = JSON.parse(result.stdout);
      delete exported.messages[0].parts[1].state.input.name;
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => (
      error?.code === "GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID"
      && error?.details?.role === "planner"
      && error?.details?.predicate === "PLANNER_LIFECYCLE_INVALID"
      && error?.details?.statusCategory === "completed"
    ),
  );
});

test("Planner accepts an official plan with more than one hundred steps", async (t) => {
  const planInput = officialFixturePlanInput();
  planInput.suites[0].tests[0].steps = Array.from({ length: 101 }, (_, index) => ({
    perform: `Perform official step ${index + 1}.`,
    expect: [`Observe official result ${index + 1}.`],
  }));
  const planContent = officialFixturePlanContent(planInput);
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "planner") {
        await writeFile(path.join(options.cwd, "plans", "AUT-000001.plan.md"), planContent, "utf8");
        return result;
      }
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      const exported = JSON.parse(result.stdout);
      const save = exported.messages[0].parts.find(({ tool }) => (
        tool === "playwright-test_planner_save_plan"
      ));
      save.state.input = structuredClone(planInput);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.plan.content, planContent);
});

test("Generator binds a completed setup to the verified staged plan when OpenCode exports malformed wrapper input", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const setup = exported.messages[0].parts.find(({ tool }) => (
        tool === "playwright-test_generator_setup_page"
      ));
      setup.state.input = { value: '{"plan":"unterminated' };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(
    output.transcriptReceipt.generationEvidence.generator.planDigest,
    rawDigest(output.plan.content),
  );
  assert.deepEqual(output.transcriptReceipt.generationEvidence.generator.setupBinding, {
    schemaVersion: "intranet-opencode-mcp-setup-binding.v1",
    source: "product-mcp-bridge",
    launcherDigest: rawDigest(await readFile(mcpLauncher)),
    planDigest: rawDigest(output.plan.content),
    project: "chromium",
    seedDigest: seedSha256,
    seedPath: "tests/seed.spec.ts",
    windowsJobRunnerManifestDigest,
  });
  assert.equal(JSON.stringify(output.transcriptReceipt).includes("unterminated"), false);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Generator accepts the schema-valid product-bound setup placeholder as non-authoritative input", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const setup = exported.messages[0].parts.find(({ tool }) => (
        tool === "playwright-test_generator_setup_page"
      ));
      setup.state.input = {
        plan: "product-bound",
        project: "chromium",
        seedFile: "tests/seed.spec.ts",
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(
    output.transcriptReceipt.generationEvidence.generator.setupBinding.planDigest,
    rawDigest(output.plan.content),
  );
  assert.equal(JSON.stringify(output.transcriptReceipt).includes("product-bound"), false);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Generator rejects staged plan byte drift after the verified Planner checkpoint", async (t) => {
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result }) {
      if (kind === "generation" && generationRole === "generator") {
        await writeFile(
          path.join(options.cwd, "plans", "AUT-000001.plan.md"),
          `${officialFixturePlanContent()}\n`,
          "utf8",
        );
      }
      return result;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_STAGED_OUTPUT_INVALID",
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Generator rejects a staged product MCP launcher identity change", async (t) => {
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result }) {
      if (kind === "generation" && generationRole === "generator") {
        await writeFile(options.env.AIAUTOTEST_MCP_LAUNCHER_PATH, "changed launcher\n", "utf8");
      }
      return result;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_STAGE_IMMUTABLE_INPUT_CHANGED",
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("generation role runs expose the verified plan contract only at the product-owned MCP boundary", async (t) => {
  const prepared = await prepareRuntime(t);
  prepared.harness.reset();

  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  const roleCalls = prepared.harness.calls.filter(({ kind }) => kind === "generation");
  assert.deepEqual(roleCalls.map(({ generationRole }) => generationRole), [
    "planner", "generator", "healer",
  ]);
  for (const call of roleCalls) {
    assert.equal(call.options.env.AIAUTOTEST_MCP_ROLE, call.generationRole);
    if (call.generationRole === "generator") {
      assert.equal(call.options.env.AIAUTOTEST_MCP_PLAN_PATH, "plans/AUT-000001.plan.md");
      assert.equal(call.options.env.AIAUTOTEST_MCP_SEED_PATH, "tests/seed.spec.ts");
      assert.equal(call.options.env.AIAUTOTEST_MCP_PROJECT, "chromium");
      assert.equal(call.options.env.AIAUTOTEST_MCP_PLAN_SHA256, rawDigest(officialFixturePlanContent()));
      assert.equal(call.options.env.AIAUTOTEST_MCP_SEED_SHA256, seedSha256);
      assert.match(call.options.stdin, /Call generator_setup_page exactly once with/u);
      assert.match(call.options.stdin, /plan "product-bound"/u);
      assert.match(call.options.stdin, /product-owned MCP boundary supplies the verified saved plan/u);
      assert.doesNotMatch(call.options.stdin, /boundary performs read/u);
      assert.doesNotMatch(call.options.stdin, /plan equal to the complete exact plan file contents/u);
      assert.doesNotMatch(call.options.stdin, /official search\/read tools to read/u);
    } else {
      assert.equal(call.options.env.AIAUTOTEST_MCP_PLAN_PATH, undefined);
      assert.equal(call.options.env.AIAUTOTEST_MCP_SEED_PATH, undefined);
      assert.equal(call.options.env.AIAUTOTEST_MCP_PROJECT, undefined);
      assert.equal(call.options.env.AIAUTOTEST_MCP_PLAN_SHA256, undefined);
      assert.equal(call.options.env.AIAUTOTEST_MCP_SEED_SHA256, undefined);
    }
  }
  for (const call of prepared.harness.calls.filter(({ kind }) => kind === "export")) {
    assert.equal(call.options.env.AIAUTOTEST_MCP_ROLE, undefined);
    assert.equal(call.options.env.AIAUTOTEST_MCP_PLAN_PATH, undefined);
    assert.equal(call.options.env.AIAUTOTEST_MCP_SEED_PATH, undefined);
    assert.equal(call.options.env.AIAUTOTEST_MCP_PROJECT, undefined);
    assert.equal(call.options.env.AIAUTOTEST_MCP_PLAN_SHA256, undefined);
    assert.equal(call.options.env.AIAUTOTEST_MCP_SEED_SHA256, undefined);
  }
});

test("Healer pre-test boundary rejects test_list so staged seed specs cannot be discovered", async (t) => {
  let listRejected = false;
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "healer") return result;
      await assert.rejects(
        requestHealerPreTestBroker({
          arguments: {},
          endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
          nonce: rawDigest("fixture-healer-pretest-list-forbidden"),
          operation: "test_list",
          token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
        }),
      );
      listRejected = true;
      return result;
    },
  });
  prepared.harness.reset();

  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(listRejected, true);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("only Healer receives an authenticated pre-test broker that prepares a private execution mirror", async (t) => {
  let observed = null;
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "healer") return result;
      const endpoint = options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT;
      const token = options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN;
      assert.equal(typeof endpoint, "string");
      assert.match(token, /^[a-f0-9]{64}$/u);
      const response = await requestHealerPreTestBroker({
        arguments: {},
        endpoint,
        nonce: rawDigest("fixture-healer-pretest-prepare"),
        operation: "prepare",
        token,
      });
      assert.equal(response.accepted, true);
      assert.deepEqual(Object.keys(response.result).sort(), ["configPath", "workingDirectory"]);
      assert.equal(path.isAbsolute(response.result.workingDirectory), true);
      assert.equal(path.dirname(response.result.workingDirectory), prepared.stagingRoot);
      assert.notEqual(response.result.workingDirectory, options.cwd);
      assert.equal(
        response.result.configPath,
        path.join(response.result.workingDirectory, "playwright.config.ts"),
      );
      observed = { endpoint, response, token };
      return result;
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.ok(observed);
  for (const call of prepared.harness.calls.filter(({ generationRole, kind }) => (
    kind !== "generation" || generationRole !== "healer"
  ))) {
    assert.equal(call.options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT, undefined);
    assert.equal(call.options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN, undefined);
  }
  for (const legacyKey of [
    "AIAUTOTEST_HEALER_PRETEST_POLICY_PATH",
    "AIAUTOTEST_HEALER_PRETEST_POLICY_SHA256",
    "AIAUTOTEST_HEALER_PRETEST_MODULE_PATH",
    "AIAUTOTEST_HEALER_PRETEST_MODULE_SHA256",
    "AIAUTOTEST_HEALER_PRETEST_SPEC_PATH",
  ]) {
    assert.equal(
      prepared.harness.calls.some(({ options }) => options.env[legacyKey] !== undefined),
      false,
    );
  }
  assert.equal(JSON.stringify(output).includes(observed.endpoint), false);
  assert.equal(JSON.stringify(output).includes(observed.token), false);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Healer prepare mirror confines discovery to an empty generated snapshot directory", async (t) => {
  let mirrorChecked = false;
  const prepared = await prepareRuntime(t, {
    isolateWorkspace: true,
    rebindIsolatedAssets: true,
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "healer") return result;
      const response = await requestHealerPreTestBroker({
        arguments: {},
        endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
        nonce: rawDigest("fixture-healer-pretest-confined-prepare"),
        operation: "prepare",
        token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
      });
      assert.equal(response.accepted, true);
      const mirror = response.result.workingDirectory;
      const config = await readFile(response.result.configPath, "utf8");
      assert.match(config, /testDir: "\.\/tests\/generated"/u);
      assert.match(config, /testMatch: \["\*\.spec\.ts"\]/u);
      assert.deepEqual((await readdir(mirror)).sort(), [
        ".aiautotest-healer-execution-owner.json", "playwright.config.ts", "src", "test-data", "tests",
      ]);
      const ownerSource = await readFile(
        path.join(mirror, ".aiautotest-healer-execution-owner.json"),
        "utf8",
      );
      const owner = JSON.parse(ownerSource);
      assert.equal(ownerSource, `${canonicalJson(owner)}\n`);
      assert.deepEqual(Object.keys(owner).sort(), [
        "createdAt", "kind", "mirrorName", "ownerToken", "pid", "schemaVersion", "stageName",
        "stageOwnerToken",
      ]);
      assert.equal(owner.kind, "healer-execution");
      assert.equal(owner.schemaVersion, "intranet-opencode-healer-execution-owner.v1");
      assert.equal(owner.mirrorName, path.basename(mirror));
      assert.match(owner.ownerToken, /^[a-f0-9]{64}$/u);
      assert.match(owner.stageOwnerToken, /^[a-f0-9]{64}$/u);
      assert.deepEqual(await readdir(path.join(mirror, "tests")), ["generated"]);
      assert.deepEqual(await readdir(path.join(mirror, "tests", "generated")), []);
      await assert.rejects(
        lstat(path.join(mirror, "tests", "seed.spec.ts")),
        (error) => error?.code === "ENOENT",
      );
      assert.deepEqual(
        await readFile(path.join(mirror, "src", "data", "testData.ts")),
        await readFile(path.join(options.cwd, "src", "data", "testData.ts")),
      );
      assert.deepEqual(
        await readFile(path.join(mirror, "test-data", "DATA-000001.json")),
        await readFile(path.join(options.cwd, "test-data", "DATA-000001.json")),
      );
      mirrorChecked = true;
      return result;
    },
  });
  prepared.harness.reset();

  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(mirrorChecked, true);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Healer test_run returns a digest-named immutable snapshot immune to stage path replacement", async (t) => {
  const unsafeReplacement = "void process.env.FIXTURE_STAGE_TOCTOU_SECRET;";
  let snapshotChecked = false;
  const prepared = await prepareRuntime(t, {
    isolateWorkspace: true,
    rebindIsolatedAssets: true,
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "healer") return result;
      const broker = {
        endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
        token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
      };
      const preparedMirror = await requestHealerPreTestBroker({
        ...broker,
        arguments: {},
        nonce: rawDigest("fixture-healer-pretest-run-prepare"),
        operation: "prepare",
      });
      assert.equal(preparedMirror.accepted, true);
      const specPath = "tests/generated/AUT-000001.spec.ts";
      const stagedSpecPath = path.join(options.cwd, ...specPath.split("/"));
      const validatedBytes = await readFile(stagedSpecPath);
      const snapshotDigest = rawDigest(validatedBytes);
      const runResponse = await requestHealerPreTestBroker({
        ...broker,
        arguments: { locations: [specPath], projects: ["chromium"] },
        nonce: rawDigest("fixture-healer-pretest-run"),
        operation: "test_run",
      });
      assert.equal(runResponse.accepted, true);
      assert.deepEqual(Object.keys(runResponse.result).sort(), ["arguments", "snapshotDigest"]);
      assert.equal(runResponse.result.snapshotDigest, snapshotDigest);
      assert.deepEqual(runResponse.result.arguments, {
        locations: [`tests/generated/${snapshotDigest}.spec.ts`],
        projects: ["chromium"],
      });
      const snapshotPath = path.join(
        preparedMirror.result.workingDirectory,
        ...runResponse.result.arguments.locations[0].split("/"),
      );
      await writeFile(stagedSpecPath, `${validatedBytes.toString("utf8")}\n${unsafeReplacement}\n`, "utf8");
      assert.deepEqual(await readFile(snapshotPath), validatedBytes);
      assert.equal((await readFile(snapshotPath, "utf8")).includes(unsafeReplacement), false);
      await writeFile(stagedSpecPath, validatedBytes);
      snapshotChecked = true;
      return result;
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(snapshotChecked, true);
  assert.equal(JSON.stringify(output).includes(unsafeReplacement), false);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Healer test_debug is unavailable before test_run and then binds to the active safe snapshot", async (t) => {
  let debugChecked = false;
  const prepared = await prepareRuntime(t, {
    isolateWorkspace: true,
    rebindIsolatedAssets: true,
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "healer") return result;
      const broker = {
        endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
        token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
      };
      const debugArguments = { test: { id: "fixture", title: "fixture" } };
      const rejectedDebug = await requestHealerPreTestBroker({
        ...broker,
        arguments: debugArguments,
        nonce: rawDigest("fixture-healer-pretest-debug-before-run"),
        operation: "test_debug",
      });
      assert.deepEqual(rejectedDebug, {
        accepted: false,
        mac: rejectedDebug.mac,
        nonce: rawDigest("fixture-healer-pretest-debug-before-run"),
        result: {},
        schemaVersion: "intranet-opencode-healer-pretest-response.v1",
      });
      const runResponse = await requestHealerPreTestBroker({
        ...broker,
        arguments: {
          locations: ["tests/generated/AUT-000001.spec.ts"],
          projects: ["chromium"],
        },
        nonce: rawDigest("fixture-healer-pretest-debug-run"),
        operation: "test_run",
      });
      assert.equal(runResponse.accepted, true);
      const acceptedDebug = await requestHealerPreTestBroker({
        ...broker,
        arguments: debugArguments,
        nonce: rawDigest("fixture-healer-pretest-debug-after-run"),
        operation: "test_debug",
      });
      assert.equal(acceptedDebug.accepted, true);
      assert.deepEqual(acceptedDebug.result, {
        arguments: debugArguments,
        snapshotDigest: runResponse.result.snapshotDigest,
      });
      debugChecked = true;
      return result;
    },
  });
  prepared.harness.reset();

  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(debugChecked, true);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("a new Healer test_run retires every prior snapshot before an old debug id can resolve", async (t) => {
  let retirementChecked = false;
  const prepared = await prepareRuntime(t, {
    isolateWorkspace: true,
    rebindIsolatedAssets: true,
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "healer") return result;
      const broker = {
        endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
        token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
      };
      const runArguments = {
        locations: ["tests/generated/AUT-000001.spec.ts"],
        projects: ["chromium"],
      };
      const firstRun = await requestHealerPreTestBroker({
        ...broker,
        arguments: runArguments,
        nonce: rawDigest("fixture-healer-pretest-retire-first"),
        operation: "test_run",
      });
      assert.equal(firstRun.accepted, true);
      const stagedSpecPath = path.join(options.cwd, ...runArguments.locations[0].split("/"));
      const original = await readFile(stagedSpecPath);
      await writeFile(stagedSpecPath, `${original.toString("utf8")}\n// safe Healer edit\n`, "utf8");
      const secondRun = await requestHealerPreTestBroker({
        ...broker,
        arguments: runArguments,
        nonce: rawDigest("fixture-healer-pretest-retire-second"),
        operation: "test_run",
      });
      assert.equal(secondRun.accepted, true);
      assert.notEqual(secondRun.result.snapshotDigest, firstRun.result.snapshotDigest);
      const firstSnapshotPath = firstRun.result.arguments.locations[0];
      const secondSnapshotPath = secondRun.result.arguments.locations[0];
      const preparedMirror = await requestHealerPreTestBroker({
        ...broker,
        arguments: {},
        nonce: rawDigest("fixture-healer-pretest-retire-prepare"),
        operation: "prepare",
      });
      const generatedDirectory = path.join(
        preparedMirror.result.workingDirectory,
        "tests",
        "generated",
      );
      assert.deepEqual(await readdir(generatedDirectory), [path.basename(secondSnapshotPath)]);
      await assert.rejects(
        lstat(path.join(preparedMirror.result.workingDirectory, ...firstSnapshotPath.split("/"))),
        (error) => error?.code === "ENOENT",
      );
      await writeFile(stagedSpecPath, original);
      retirementChecked = true;
      return result;
    },
  });
  prepared.harness.reset();

  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(retirementChecked, true);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("an aborted authenticated Healer request keeps the broker lease until its operation settles", async (t) => {
  let leaseChecked = false;
  const prepared = await prepareRuntime(t, {
    isolateWorkspace: true,
    rebindIsolatedAssets: true,
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "healer") return result;
      const broker = {
        endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
        token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
      };
      const preparedMirror = await requestHealerPreTestBroker({
        ...broker,
        arguments: {},
        nonce: rawDigest("fixture-healer-pretest-abort-prepare"),
        operation: "prepare",
      });
      assert.equal(preparedMirror.accepted, true);
      const slowInventoryDirectory = path.join(
        preparedMirror.result.workingDirectory,
        "test-results",
        "slow-inventory",
      );
      await mkdir(slowInventoryDirectory, { recursive: true });
      await Promise.all(Array.from({ length: 512 }, (_, index) => writeFile(
        path.join(slowInventoryDirectory, `${String(index).padStart(4, "0")}.txt`),
        "",
        "utf8",
      )));
      const stagedSpecPath = path.join(options.cwd, "tests", "generated", "AUT-000001.spec.ts");
      const original = await readFile(stagedSpecPath);
      const slowButValid = `${original.toString("utf8")}\n/*${"x".repeat(800_000)}*/\n`;
      await writeFile(stagedSpecPath, slowButValid, "utf8");
      await abandonAuthenticatedHealerPreTestRequest({
        ...broker,
        arguments: {
          locations: ["tests/generated/AUT-000001.spec.ts"],
          projects: ["chromium"],
        },
        nonce: rawDigest("fixture-healer-pretest-abort-run"),
        operation: "test_run",
      });
      await assert.rejects(
        requestHealerPreTestBroker({
          ...broker,
          arguments: {},
          nonce: rawDigest("fixture-healer-pretest-abort-competing"),
          operation: "prepare",
        }),
      );
      const generatedDirectory = path.join(
        preparedMirror.result.workingDirectory,
        "tests",
        "generated",
      );
      await waitForFixture(
        async () => (await readdir(generatedDirectory)).length === 1,
        "abandoned Healer operation did not settle",
      );
      await new Promise((resolve) => setTimeout(resolve, 50));
      const afterSettlement = await requestHealerPreTestBroker({
        ...broker,
        arguments: {},
        nonce: rawDigest("fixture-healer-pretest-abort-after-settlement"),
        operation: "prepare",
      });
      assert.equal(afterSettlement.accepted, true);
      await writeFile(stagedSpecPath, original);
      leaseChecked = true;
      return result;
    },
  });
  prepared.harness.reset();

  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(leaseChecked, true);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("an expired broker deadline poisons later requests and cleanup prevents stage recovery", async (t) => {
  let expiryChecked = false;
  const prepared = await prepareRuntime(t, {
    isolateWorkspace: true,
    rebindIsolatedAssets: true,
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "healer") return result;
      const broker = {
        endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
        token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
      };
      const originalNow = Date.now;
      let expired;
      try {
        Date.now = () => originalNow() + (4 * 60 * 60 * 1_000);
        expired = await requestHealerPreTestBroker({
          ...broker,
          arguments: {},
          nonce: rawDigest("fixture-healer-pretest-expired-first"),
          operation: "prepare",
        });
      } finally {
        Date.now = originalNow;
      }
      assert.equal(expired.accepted, false);
      assert.deepEqual(expired.result, {});
      const poisoned = await requestHealerPreTestBroker({
        ...broker,
        arguments: {},
        nonce: rawDigest("fixture-healer-pretest-expired-poisoned"),
        operation: "prepare",
      });
      assert.equal(poisoned.accepted, false);
      assert.deepEqual(poisoned.result, {});
      expiryChecked = true;
      const error = new Error("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
      error.code = "MCP_LAUNCHER_HEALER_PRETEST_REJECTED";
      throw error;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "MCP_LAUNCHER_HEALER_PRETEST_REJECTED",
  );

  assert.equal(expiryChecked, true);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("broker cleanup drains an authenticated Healer operation before removing its private mirror", async (t) => {
  let snapshotObserved = false;
  let watchedMirror = null;
  const prepared = await prepareRuntime(t, {
    isolateWorkspace: true,
    rebindIsolatedAssets: true,
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "healer") return result;
      const broker = {
        endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
        token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
      };
      const preparedMirror = await requestHealerPreTestBroker({
        ...broker,
        arguments: {},
        nonce: rawDigest("fixture-healer-pretest-cleanup-prepare"),
        operation: "prepare",
      });
      watchedMirror = preparedMirror.result.workingDirectory;
      const generatedDirectory = path.join(watchedMirror, "tests", "generated");
      const watcher = fs.watch(generatedDirectory, { persistent: false }, (_event, filename) => {
        if (String(filename || "").endsWith(".spec.ts")) snapshotObserved = true;
      });
      t.after(() => watcher.close());
      const slowInventoryDirectory = path.join(watchedMirror, "test-results", "slow-cleanup");
      await mkdir(slowInventoryDirectory, { recursive: true });
      await Promise.all(Array.from({ length: 512 }, (_, index) => writeFile(
        path.join(slowInventoryDirectory, `${String(index).padStart(4, "0")}.txt`),
        "",
        "utf8",
      )));
      const stagedSpecPath = path.join(options.cwd, "tests", "generated", "AUT-000001.spec.ts");
      const original = await readFile(stagedSpecPath, "utf8");
      await writeFile(stagedSpecPath, `${original}\n/*${"x".repeat(800_000)}*/\n`, "utf8");
      await abandonAuthenticatedHealerPreTestRequest({
        ...broker,
        arguments: {
          locations: ["tests/generated/AUT-000001.spec.ts"],
          projects: ["chromium"],
        },
        nonce: rawDigest("fixture-healer-pretest-cleanup-run"),
        operation: "test_run",
      });
      const error = new Error("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
      error.code = "MCP_LAUNCHER_HEALER_PRETEST_REJECTED";
      throw error;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "MCP_LAUNCHER_HEALER_PRETEST_REJECTED",
  );

  assert.equal(snapshotObserved, true);
  await assert.rejects(lstat(watchedMirror), (error) => error?.code === "ENOENT");
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("broker cleanup finds its token-bound private mirror after a same-prefix rename", async (t) => {
  let renamedMirror = null;
  const prepared = await prepareRuntime(t, {
    isolateWorkspace: true,
    rebindIsolatedAssets: true,
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "healer") return result;
      const response = await requestHealerPreTestBroker({
        arguments: {},
        endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
        nonce: rawDigest("fixture-healer-pretest-renamed-cleanup-prepare"),
        operation: "prepare",
        token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
      });
      assert.equal(response.accepted, true);
      renamedMirror = path.join(prepared.stagingRoot, "healer-execution-renamed-fixture");
      await rename(response.result.workingDirectory, renamedMirror);
      const error = new Error("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
      error.code = "MCP_LAUNCHER_HEALER_PRETEST_REJECTED";
      throw error;
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "MCP_LAUNCHER_HEALER_PRETEST_REJECTED",
  );

  assert.ok(renamedMirror);
  await assert.rejects(lstat(renamedMirror), (error) => error?.code === "ENOENT");
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Healer broker rejects an unapproved spec injected into the private execution mirror", async (t) => {
  const forgedSource = "FORGED_MIRROR_SPEC_SECRET";
  let mirrorInjectionRejected = false;
  const prepared = await prepareRuntime(t, {
    isolateWorkspace: true,
    rebindIsolatedAssets: true,
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "healer") return result;
      const broker = {
        endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
        token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
      };
      const preparedMirror = await requestHealerPreTestBroker({
        ...broker,
        arguments: {},
        nonce: rawDigest("fixture-healer-pretest-mirror-injection-prepare"),
        operation: "prepare",
      });
      assert.equal(preparedMirror.accepted, true);
      await writeFile(
        path.join(preparedMirror.result.workingDirectory, "tests", "generated", "forged.spec.ts"),
        forgedSource,
        "utf8",
      );
      const runResponse = await requestHealerPreTestBroker({
        ...broker,
        arguments: {
          locations: ["tests/generated/AUT-000001.spec.ts"],
          projects: ["chromium"],
        },
        nonce: rawDigest("fixture-healer-pretest-mirror-injection-run"),
        operation: "test_run",
      });
      assert.equal(runResponse.accepted, false);
      assert.deepEqual(runResponse.result, {});
      assert.equal(JSON.stringify(runResponse).includes(forgedSource), false);
      mirrorInjectionRejected = true;
      return result;
    },
  });
  prepared.harness.reset();

  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(mirrorInjectionRejected, true);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Healer broker accepts only exact governed prepare, test_run, and test_debug inputs", async (t) => {
  let inputChecks = 0;
  const prepared = await prepareRuntime(t, {
    isolateWorkspace: true,
    rebindIsolatedAssets: true,
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "healer") return result;
      const broker = {
        endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
        token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
      };
      for (const [name, operation, toolArguments] of [
        ["prepare extra key", "prepare", { extra: true }],
        ["seed location", "test_run", { locations: ["tests/seed.spec.ts"], projects: ["chromium"] }],
        ["wrong project", "test_run", {
          locations: ["tests/generated/AUT-000001.spec.ts"], projects: ["firefox"],
        }],
        ["empty debug title", "test_debug", { test: { id: "fixture", title: "" } }],
        ["debug extra key", "test_debug", {
          test: { id: "fixture", title: "fixture", extra: true },
        }],
      ]) {
        const response = await requestHealerPreTestBroker({
          ...broker,
          arguments: toolArguments,
          nonce: rawDigest(`fixture-healer-pretest-input-${name}`),
          operation,
        });
        assert.equal(response.accepted, false, name);
        assert.deepEqual(response.result, {}, name);
        inputChecks += 1;
      }
      await assert.rejects(requestHealerPreTestBroker({
        ...broker,
        arguments: {},
        nonce: rawDigest("fixture-healer-pretest-input-unknown"),
        operation: "test_watch",
      }));
      inputChecks += 1;
      const run = await requestHealerPreTestBroker({
        ...broker,
        arguments: {
          locations: ["tests/generated/AUT-000001.spec.ts"], projects: ["chromium"],
        },
        nonce: rawDigest("fixture-healer-pretest-input-valid-run"),
        operation: "test_run",
      });
      assert.equal(run.accepted, true);
      inputChecks += 1;
      return result;
    },
  });
  prepared.harness.reset();

  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(inputChecks, 7);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

for (const fixture of [
  { name: "immutable config", logicalPath: "playwright.config.ts", replacement: "export default {};\n" },
  { name: "immutable Healer config", logicalPath: "playwright.healer.config.ts", replacement: "export default {};\n" },
  { name: "immutable data loader", logicalPath: "src/data/testData.ts", replacement: "export const poisoned = true;\n" },
  { name: "immutable dataset", logicalPath: "test-data/DATA-000001.json", replacement: "{}\n" },
  { name: "unapproved extra spec", logicalPath: "tests/generated/extra.spec.ts", replacement: "poisoned\n", extra: true },
]) {
  test(`Healer broker rejects ${fixture.name} drift before test loading`, async (t) => {
    let boundaryRejected = false;
    const prepared = await prepareRuntime(t, {
      isolateWorkspace: true,
      rebindIsolatedAssets: true,
      async mutate({ generationRole, kind, options, result }) {
        if (kind !== "generation" || generationRole !== "healer") return result;
        const changedPath = path.join(options.cwd, ...fixture.logicalPath.split("/"));
        const original = fixture.extra ? null : await readFile(changedPath);
        await writeFile(changedPath, fixture.replacement, "utf8");
        const response = await requestHealerPreTestBroker({
          arguments: {},
          endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
          nonce: rawDigest(`fixture-healer-pretest-stage-drift-${fixture.name}`),
          operation: "prepare",
          token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
        });
        assert.equal(response.accepted, false);
        assert.deepEqual(response.result, {});
        assert.equal(JSON.stringify(response).includes("poisoned"), false);
        boundaryRejected = true;
        if (fixture.extra) await rm(changedPath);
        else await writeFile(changedPath, original);
        return result;
      },
    });
    prepared.harness.reset();

    const output = await prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    );

    assert.equal(boundaryRejected, true);
    assert.equal(JSON.stringify(output).includes("poisoned"), false);
    assert.deepEqual(await readdir(prepared.stagingRoot), []);
  });
}

for (const fixture of [
  {
    name: "newly fixme-marked",
    mutateSpec: (source) => source.replace("test(", "test.fixme("),
    secret: "test.fixme",
  },
  {
    name: "runtime-accessing",
    mutateSpec: (source) => `${source}\nvoid process.env.TOP_SECRET_HEALER_VALUE;\n`,
    secret: "TOP_SECRET_HEALER_VALUE",
  },
]) {
  test(`Healer broker blocks a ${fixture.name} spec before any downstream validation`, async (t) => {
    const prepared = await prepareRuntime(t, {
      isolateWorkspace: true,
      rebindIsolatedAssets: true,
      async mutate({ generationRole, kind, options, result }) {
        if (kind !== "generation" || generationRole !== "healer") return result;
        const specPath = "tests/generated/AUT-000001.spec.ts";
        const stagedSpecPath = path.join(options.cwd, ...specPath.split("/"));
        const source = await readFile(stagedSpecPath, "utf8");
        await writeFile(stagedSpecPath, fixture.mutateSpec(source), "utf8");
        const response = await requestHealerPreTestBroker({
          arguments: { locations: [specPath], projects: ["chromium"] },
          endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
          nonce: rawDigest(`fixture-healer-pretest-unsafe-${fixture.name}`),
          operation: "test_run",
          token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
        });
        assert.equal(response.accepted, false);
        assert.deepEqual(response.result, {});
        assert.equal(JSON.stringify(response).includes(fixture.secret), false);
        await writeFile(stagedSpecPath, source, "utf8");
        const error = new Error("MCP_LAUNCHER_HEALER_PRETEST_REJECTED");
        error.code = "MCP_LAUNCHER_HEALER_PRETEST_REJECTED";
        throw error;
      },
    });
    prepared.harness.reset();

    await assert.rejects(
      prepared.runtime.scriptDevelopment.develop(
        fixtureGenerationRequest(prepared.profile.generationProfile),
      ),
      (error) => (
        error?.code === "MCP_LAUNCHER_HEALER_PRETEST_REJECTED"
        && JSON.stringify(error).includes(fixture.secret) === false
      ),
    );
    assert.equal(
      prepared.harness.calls.some(({ kind }) => kind === "playwright-json-validation"),
      false,
    );
    assert.equal(
      prepared.harness.calls.some(({ kind, sessionId }) => (
        kind === "export" && sessionId === "ses_fixture_healer"
      )),
      false,
    );
    assert.deepEqual(await readdir(prepared.stagingRoot), []);
  });
}

test("Healer broker rejects a forged MAC and replay while preserving the next fresh request", async (t) => {
  let authenticationChecked = false;
  const prepared = await prepareRuntime(t, {
    isolateWorkspace: true,
    rebindIsolatedAssets: true,
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "healer") return result;
      const broker = {
        endpoint: options.env.AIAUTOTEST_HEALER_PRETEST_ENDPOINT,
        token: options.env.AIAUTOTEST_HEALER_PRETEST_TOKEN,
      };
      const nonce = rawDigest("fixture-healer-pretest-auth-valid");
      const accepted = await requestHealerPreTestBroker({
        ...broker,
        arguments: {},
        nonce,
        operation: "prepare",
      });
      assert.equal(accepted.accepted, true);
      await assert.rejects(requestHealerPreTestBroker({
        ...broker,
        arguments: {},
        nonce,
        operation: "prepare",
      }));
      await assert.rejects(requestHealerPreTestBroker({
        ...broker,
        arguments: {},
        nonce: rawDigest("fixture-healer-pretest-auth-forged"),
        operation: "prepare",
        token: "0".repeat(64),
      }));
      const fresh = await requestHealerPreTestBroker({
        ...broker,
        arguments: {},
        nonce: rawDigest("fixture-healer-pretest-auth-fresh"),
        operation: "prepare",
      });
      assert.equal(fresh.accepted, true);
      authenticationChecked = true;
      return result;
    },
  });
  prepared.harness.reset();

  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(authenticationChecked, true);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Generator may rely on the product-owned MCP boundary without copying or reading the plan", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      exported.messages[0].parts = exported.messages[0].parts.filter(({ tool }) => tool !== "read");
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(
    output.transcriptReceipt.generationEvidence.generator.planDigest,
    rawDigest(output.plan.content),
  );
});

test("Generator lifecycle failures expose only bounded sequence evidence", async (t) => {
  const planPath = "plans/AUT-000001.plan.md";
  const seedPath = "tests/seed.spec.ts";
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const readPlan = ["read", { filePath: planPath }];
  const setup = ["playwright-test_generator_setup_page", {
    plan: officialFixturePlanContent(),
    project: "chromium",
    seedFile: seedPath,
  }];
  const readLog = ["playwright-test_generator_read_log", {}];
  const write = ["playwright-test_generator_write_test", { code: "test('safe');", fileName: specPath }];
  const cases = [
    ["setup count", [readPlan, readLog, write], "SETUP_COUNT_INVALID", { setup: 0 }],
    ["duplicate setup", [readPlan, setup, setup, readLog, write], "SETUP_COUNT_INVALID", { setup: 2 }],
    ["browser before setup", [["playwright-test_browser_snapshot", {}], setup, readLog, write], "SETUP_ORDER_INVALID"],
    ["read_log count", [readPlan, setup, write], "READ_LOG_COUNT_INVALID", { readLog: 0 }],
    ["read_log order", [readPlan, setup, readLog, ["read", { filePath: "README.md" }], write], "READ_LOG_ORDER_INVALID"],
    ["write count", [readPlan, setup, readLog], "WRITE_COUNT_INVALID", { write: 0 }],
    ["write not last", [setup, readLog, write, ["read", { filePath: "README.md" }]], "WRITE_NOT_LAST"],
    ["read_log input", [readPlan, setup, [readLog[0], { path: "C:\\private\\TOP-SECRET.log" }], write], "READ_LOG_INPUT_INVALID"],
    ["read_log input before intervening order drift", [readPlan, setup,
      [readLog[0], { path: "C:\\private\\TOP-SECRET.log" }],
      ["read", { filePath: "README.md" }], write], "READ_LOG_INPUT_INVALID"],
    ["write input", [readPlan, setup, readLog, [write[0], {
      code: "TOP-SECRET-CONTENT",
      fileName: "C:\\private\\TOP-SECRET.spec.ts",
    }]], "WRITE_INPUT_INVALID"],
    ["write input before trailing order drift", [readPlan, setup, readLog, [write[0], {
      code: "TOP-SECRET-CONTENT",
      fileName: "C:\\private\\TOP-SECRET.spec.ts",
    }], ["read", { filePath: "README.md" }]], "WRITE_INPUT_INVALID"],
  ];

  for (const [name, tools, predicate, counts] of cases) {
    await t.test(name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, result, sessionId }) {
          if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
          return replaceExportedTools(result, tools);
        },
      });
      prepared.harness.reset();
      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => {
          assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID");
          assert.equal(error?.details?.role, "generator");
          assert.equal(error?.details?.predicate, predicate);
          assert.equal(error?.details?.statusCategory, "completed");
          if (counts) assert.deepEqual(error.details.counts, counts);
          if (Object.hasOwn(error.details, "eventIndex")) {
            assert.equal(Number.isSafeInteger(error.details.eventIndex), true);
            assert.equal(error.details.eventIndex >= 0, true);
          }
          for (const value of Object.values(error.details.counts || {})) {
            assert.equal(Number.isSafeInteger(value), true);
            assert.equal(value >= 0, true);
          }
          assert.deepEqual(
            Object.keys(error.details).filter((key) => (
              !["counts", "eventIndex", "predicate", "role", "statusCategory"].includes(key)
            )),
            [],
          );
          const observable = JSON.stringify(error.details);
          assert.equal(observable.includes("TOP-SECRET"), false);
          assert.equal(observable.includes("private"), false);
          assert.equal(observable.includes(planPath), false);
          assert.equal(observable.includes(specPath), false);
          return true;
        },
      );
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("Generator accepts the exact staged plan as an absolute OpenCode read path", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, options, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const planRead = exported.messages[0].parts.find(({ tool }) => tool === "read");
      planRead.state.input = {
        filePath: path.join(options.cwd, "plans", "AUT-000001.plan.md"),
        offset: 1,
        limit: 200,
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.transcriptReceipt.generationEvidence.generator.planDigest, rawDigest(output.plan.content));
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Generator accepts the exact staged plan as a canonical forward-slash absolute path", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, options, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const planRead = exported.messages[0].parts.find(({ tool }) => tool === "read");
      planRead.state.input.filePath = path.join(
        options.cwd,
        "plans",
        "AUT-000001.plan.md",
      ).replaceAll("\\", "/");
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.transcriptReceipt.generationEvidence.generator.planDigest, rawDigest(output.plan.content));
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Generator accepts OpenCode's zero offset for the exact staged plan", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, options, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const planRead = exported.messages[0].parts.find(({ tool }) => tool === "read");
      planRead.state.input = {
        filePath: path.join(options.cwd, "plans", "AUT-000001.plan.md"),
        offset: 0,
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.transcriptReceipt.generationEvidence.generator.planDigest, rawDigest(output.plan.content));
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Generator accepts an exact governed plan slice starting after the first line", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const planRead = exported.messages[0].parts.find(({ tool }) => tool === "read");
      planRead.state.input = { filePath: "plans/AUT-000001.plan.md", offset: 2 };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.transcriptReceipt.generationEvidence.generator.planDigest, rawDigest(output.plan.content));
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Generator accepts an exact governed plan read with a zero-line slice", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const planRead = exported.messages[0].parts.find(({ tool }) => tool === "read");
      planRead.state.input = { filePath: "plans/AUT-000001.plan.md", limit: 0 };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.transcriptReceipt.generationEvidence.generator.planDigest, rawDigest(output.plan.content));
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("one valid plan read cannot hide another invalid plan-like read", async (t) => {
  const secretPath = "plans/TOP-SECRET-OTHER.plan.md";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const [message] = exported.messages;
      const invalidPlanRead = structuredClone(message.parts.find(({ tool }) => tool === "read"));
      invalidPlanRead.id = "prt_fixture_invalid_plan_read";
      invalidPlanRead.callID = "call_fixture_invalid_plan_read";
      invalidPlanRead.state.input = { filePath: secretPath };
      message.parts.splice(1, 0, invalidPlanRead);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID");
      assert.deepEqual(error?.details, {
        eventIndex: 1,
        predicate: "PLAN_READ_INPUT_INVALID",
        role: "generator",
        statusCategory: "completed",
      });
      assert.equal(JSON.stringify(error).includes(secretPath), false);
      return true;
    },
  );
});

test("one valid plan read cannot hide a malformed plan alias read", async (t) => {
  const secretAlias = "plans/AUT-000001.plan.md::$TOP_SECRET_STREAM";
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const [message] = exported.messages;
      const invalidPlanRead = structuredClone(message.parts.find(({ tool }) => tool === "read"));
      invalidPlanRead.id = "prt_fixture_invalid_plan_alias";
      invalidPlanRead.callID = "call_fixture_invalid_plan_alias";
      invalidPlanRead.state.input = { filePath: secretAlias };
      message.parts.splice(1, 0, invalidPlanRead);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID");
      assert.equal(error?.details?.predicate, "PLAN_READ_INPUT_INVALID");
      assert.equal(error?.details?.eventIndex, 1);
      assert.equal(JSON.stringify(error).includes(secretAlias), false);
      return true;
    },
  );
});

test("Generator may make an exact sliced plan read alongside another valid plan read", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const [message] = exported.messages;
      const slicedRead = structuredClone(message.parts.find(({ tool }) => tool === "read"));
      slicedRead.id = "prt_fixture_sliced_plan_read";
      slicedRead.callID = "call_fixture_sliced_plan_read";
      slicedRead.state.input = { filePath: "plans/AUT-000001.plan.md", offset: 2, limit: 1 };
      message.parts.splice(1, 0, slicedRead);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.equal(output.transcriptReceipt.generationEvidence.generator.planDigest, rawDigest(output.plan.content));
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Generator rejects an absolute plan read path containing traversal", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, options, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const planRead = exported.messages[0].parts.find(({ tool }) => tool === "read");
      planRead.state.input.filePath = [
        options.cwd,
        "plans",
        "..",
        "plans",
        "AUT-000001.plan.md",
      ].join(path.sep);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID",
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Generator confines absolute plan reads to the exact governed input contract", async (t) => {
  const fixtures = [
    {
      name: "outside stage",
      input: ({ cwd }) => ({ filePath: path.join(path.dirname(cwd), "outside.plan.md") }),
    },
    {
      name: "different file in stage",
      input: ({ cwd }) => ({ filePath: path.join(cwd, "plans", "OTHER.plan.md") }),
    },
    ...(process.platform === "win32" ? [{
      name: "mixed path separators",
      input: ({ cwd }) => ({
        filePath: `${cwd}${path.sep}plans/AUT-000001.plan.md`,
      }),
    }] : []),
    {
      name: "explicit dot path segment",
      input: ({ cwd }) => ({
        filePath: [cwd, "plans", ".", "AUT-000001.plan.md"].join(path.sep),
      }),
    },
    {
      name: "wrong filePath type",
      input: () => ({ filePath: 42 }),
    },
    {
      name: "wrong slice option type",
      input: ({ cwd }) => ({
        filePath: path.join(cwd, "plans", "AUT-000001.plan.md"),
        offset: "1",
      }),
    },
    {
      name: "negative limit",
      input: ({ cwd }) => ({
        filePath: path.join(cwd, "plans", "AUT-000001.plan.md"),
        limit: -1,
      }),
    },
    {
      name: "unsafe integer limit",
      input: ({ cwd }) => ({
        filePath: path.join(cwd, "plans", "AUT-000001.plan.md"),
        limit: Number.MAX_SAFE_INTEGER + 1,
      }),
    },
    {
      name: "unknown input key",
      input: ({ cwd }) => ({
        filePath: path.join(cwd, "plans", "AUT-000001.plan.md"),
        unexpected: true,
      }),
    },
  ];

  for (const fixture of fixtures) {
    await t.test(fixture.name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, options, result, sessionId }) {
          if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
          const exported = JSON.parse(result.stdout);
          const planRead = exported.messages[0].parts.find(({ tool }) => tool === "read");
          planRead.state.input = fixture.input(options);
          return outputResult(`${JSON.stringify(exported)}\n`);
        },
      });
      prepared.harness.reset();

      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => error?.code === "GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID",
      );
      assert.equal(prepared.harness.sessions.size, 0);
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("Generator may reread the exact saved plan before setup", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const [message] = exported.messages;
      const exactPlanRead = structuredClone(message.parts[0]);
      exactPlanRead.id = "prt_repeated_plan_read";
      exactPlanRead.callID = "call_repeated_plan_read";
      message.parts.splice(1, 0, exactPlanRead);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.transcriptReceipt.generationEvidence.generator.planDigest, rawDigest(output.plan.content));
});

test("Generator may read the exact governed plan after product-bound setup", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const parts = exported.messages[0].parts;
      const [exactPlanRead] = parts.splice(0, 1);
      parts.splice(1, 0, exactPlanRead);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.transcriptReceipt.generationEvidence.generator.planDigest, rawDigest(output.plan.content));
});

test("Generator may make an exact sliced plan read after product-bound setup", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const parts = exported.messages[0].parts;
      const [exactPlanRead] = parts.splice(0, 1);
      exactPlanRead.state.input = {
        filePath: "plans/AUT-000001.plan.md",
        offset: 2,
        limit: 0,
      };
      parts.splice(1, 0, exactPlanRead);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.transcriptReceipt.generationEvidence.generator.planDigest, rawDigest(output.plan.content));
});

test("Healer debug cycles alternate run and debug, confine edits, and end in test_run", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const run = ["playwright-test_test_run", { locations: [specPath], projects: ["chromium"] }];
  const before = 'test("frozen neutral behavior " + rec.name';
  const after = 'test("healed neutral behavior " + rec.name';
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "healer") {
        const stagedSpecPath = path.join(options.cwd, specPath);
        const source = await readFile(stagedSpecPath, "utf8");
        await writeFile(stagedSpecPath, source.replace(before, after), "utf8");
        return result;
      }
      if (kind !== "export" || sessionId !== "ses_fixture_healer") return result;
      return replaceExportedTools(result, [
        run,
        ["playwright-test_test_debug", { test: { id: "fixture", title: "fixture" } }],
        ["playwright-test_browser_snapshot", {}],
        ["edit", { filePath: specPath, oldString: before, newString: after }],
        run,
      ]);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );

  assert.deepEqual(output.roles.map(({ role }) => role), ["planner", "generator", "healer"]);
  assert.notEqual(
    output.transcriptReceipt.generationEvidence.generator.checkpoint.content,
    output.spec.content,
  );
  assert.equal(output.transcriptReceipt.generationEvidence.healer.changedSpec, true);
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("a statically unsafe Healer edit is rejected before official Playwright validation", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const run = ["playwright-test_test_run", { locations: [specPath], projects: ["chromium"] }];
  const before = '    await expect(page.getByRole("status")).toHaveText(rec.data.label);';
  const secret = "TOP-SECRET-HEALER-TARGET";
  const after = `    await page.goto("https://${secret}.invalid");\n${before}`;
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "healer") {
        const stagedSpecPath = path.join(options.cwd, specPath);
        await writeFile(
          stagedSpecPath,
          (await readFile(stagedSpecPath, "utf8")).replace(before, after),
          "utf8",
        );
        return result;
      }
      if (kind !== "export" || sessionId !== "ses_fixture_healer") return result;
      return replaceExportedTools(result, [
        run,
        ["playwright-test_test_debug", { test: { id: "fixture", title: "fixture" } }],
        ["edit", { filePath: specPath, oldString: before, newString: after }],
        run,
      ]);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_SPEC_STATIC_VALIDATION_FAILED");
      assert.deepEqual(error?.details, {
        blockers: ["INLINE_URL_FORBIDDEN"],
        errorClass: "static-validation",
        predicate: "HEALER_FINAL_STATIC_INVALID",
        role: "healer",
        toolClass: "file-edit",
      });
      assert.equal(JSON.stringify(error).includes(secret), false);
      return true;
    },
  );
  assert.equal(
    prepared.harness.calls.some(({ kind }) => kind === "playwright-json-validation"),
    false,
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("a proven Healer fixme receives a separate non-executing official JSON receipt", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const run = ["playwright-test_test_run", { locations: [specPath], projects: ["chromium"] }];
  const before = '    await expect(page.getByRole("status")).toHaveText(rec.data.label);';
  const after = `    test["fixme"]();\n${before}`;
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "healer") {
        const stagedSpecPath = path.join(options.cwd, specPath);
        await writeFile(stagedSpecPath, (await readFile(stagedSpecPath, "utf8")).replace(before, after), "utf8");
        return result;
      }
      if (kind !== "export" || sessionId !== "ses_fixture_healer") return result;
      return replaceExportedTools(result, [
        run,
        ["playwright-test_test_debug", { test: { id: "fixture", title: "fixture" } }],
        ["edit", { filePath: specPath, oldString: before, newString: after }],
        run,
      ]);
    },
  });
  prepared.harness.reset();

  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  const receipt = output.transcriptReceipt.generationEvidence.healer.officialValidation;

  assert.deepEqual(receipt, {
    schemaVersion: "intranet-playwright-json-validation-receipt.v2",
    status: "non-executing",
    disposition: "non-executing",
    reason: "HEALER_FIXME",
    project: "chromium",
    outputDirectory: "test-results",
    enabledRecordCount: 1,
    testCount: 1,
    resultCount: 1,
    retryCount: 0,
    globalErrorCount: 0,
    stats: { expected: 0, skipped: 1, unexpected: 0, flaky: 0 },
    expectedStatusCounts: { passed: 0, skipped: 1 },
    resultStatusCounts: { passed: 0, skipped: 1 },
    statusAnnotationTestCounts: { fail: 0, fixme: 1, skip: 0 },
    specDigest: rawDigest(output.spec.content),
    reportDigest: receipt.reportDigest,
  });
  assert.match(receipt.reportDigest, /^[a-f0-9]{64}$/);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("non-executing JSON validation requires every record to be an exact fixme skip", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const run = ["playwright-test_test_run", { locations: [specPath], projects: ["chromium"] }];
  const before = '    await expect(page.getByRole("status")).toHaveText(rec.data.label);';
  const after = `    test.fixme();\n${before}`;
  let activeReportMutation = (result) => result;
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "healer") {
        const stagedSpecPath = path.join(options.cwd, specPath);
        await writeFile(stagedSpecPath, (await readFile(stagedSpecPath, "utf8")).replace(before, after), "utf8");
        return result;
      }
      if (kind === "export" && sessionId === "ses_fixture_healer") {
        return replaceExportedTools(result, [
          run,
          ["playwright-test_test_debug", { test: { id: "fixture", title: "fixture" } }],
          ["edit", { filePath: specPath, oldString: before, newString: after }],
          run,
        ]);
      }
      return kind === "playwright-json-validation" ? activeReportMutation(result) : result;
    },
  });
  const mutateReport = (mutate) => (result) => {
    const report = JSON.parse(result.stdout);
    mutate(report);
    return outputResult(`${JSON.stringify(report)}\n`);
  };
  const cases = [
    ["all-pass", mutateReport((report) => {
      for (const spec of report.suites[0].specs) {
        const testCase = spec.tests[0];
        testCase.annotations = [];
        testCase.expectedStatus = "passed";
        testCase.status = "expected";
        testCase.results[0].annotations = [];
        testCase.results[0].status = "passed";
      }
      report.stats.expected = 2;
      report.stats.skipped = 0;
    })],
    ["mixed-pass-fixme", mutateReport((report) => {
      const testCase = report.suites[0].specs[1].tests[0];
      testCase.annotations = [];
      testCase.expectedStatus = "passed";
      testCase.status = "expected";
      testCase.results[0].annotations = [];
      testCase.results[0].status = "passed";
      report.stats.expected = 1;
      report.stats.skipped = 1;
    })],
    ["skip-instead-of-fixme", mutateReport((report) => {
      for (const spec of report.suites[0].specs) {
        spec.tests[0].annotations = [{ type: "skip" }];
        spec.tests[0].results[0].annotations = [{ type: "skip" }];
      }
    })],
  ];
  for (const [name, mutate] of cases) {
    await t.test(name, async () => {
      activeReportMutation = mutate;
      prepared.harness.reset();
      const request = fixtureGenerationRequest(prepared.profile.generationProfile);
      request.frozenInput.dataset.records.push({
        name: "secondary",
        enabled: true,
        data: { label: "sample-2" },
      });
      request.frozenInput.dataset.enabledRecordNames.push("secondary");
      request.inputDigest = digest(request.frozenInput);
      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(request),
        (error) => error?.code === "GENERATION_PLAYWRIGHT_JSON_VALIDATION_FAILED",
      );
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("a computed fixme at the Generator checkpoint fails pre-Healer static policy after bounded recovery", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const addComputedFixme = (source) => source.replace(
    '    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
    '    test["fixme"]();\n    await expect(page.getByRole("status")).toHaveText(rec.data.label);',
  );
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "generator") {
        const stagedSpecPath = path.join(options.cwd, specPath);
        await writeFile(stagedSpecPath, addComputedFixme(await readFile(stagedSpecPath, "utf8")), "utf8");
        return result;
      }
      if (kind !== "export" || sessionId !== "ses_fixture_generator") return result;
      const exported = JSON.parse(result.stdout);
      const write = exported.messages[0].parts.find(({ tool }) => (
        tool === "playwright-test_generator_write_test"
      ));
      write.state.input.code = addComputedFixme(write.state.input.code);
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => {
      assert.equal(error?.code, "GENERATION_SPEC_STATIC_VALIDATION_FAILED");
      assert.deepEqual(error?.details, {
        attempts: [
          {
            attempt: 1,
            errorClass: "static-validation",
            role: "generator",
            toolClass: "generator-write",
          },
          {
            attempt: 2,
            errorClass: "static-validation",
            role: "generator",
            toolClass: "generator-write",
          },
        ],
        blockers: ["HEALER_FIXME_PROVENANCE_MISSING"],
        downstreamRolesStarted: 0,
        errorClass: "static-validation",
        predicate: "GENERATOR_CHECKPOINT_STATIC_INVALID",
        recoveryAttempted: true,
        role: "generator",
        roleAttempt: 2,
        toolClass: "generator-write",
      });
      return true;
    },
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "planner", "generator"],
  );
  assert.equal(
    prepared.harness.calls.some(({ kind }) => kind === "playwright-json-validation"),
    false,
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("Healer rejects unconfined edits and missing official validation milestones", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const run = ["playwright-test_test_run", { locations: [specPath], projects: ["chromium"] }];
  const debug = ["playwright-test_test_debug", { test: { id: "fixture", title: "fixture" } }];
  const cases = [
    { name: "debug before initial run", tools: [debug, run] },
    { name: "missing final run", tools: [run, debug] },
    {
      name: "edit before debug",
      tools: [run, ["edit", { filePath: specPath }], debug, run],
    },
    {
      name: "edit after final run",
      tools: [run, debug, run, ["edit", {
        filePath: specPath,
        oldString: "before",
        newString: "after",
      }]],
    },
    {
      name: "edit outside exact spec",
      tools: [run, debug, ["edit", { filePath: "tests/seed.agnostic.spec.ts" }], run],
    },
    {
      name: "run outside exact spec",
      tools: [["playwright-test_test_run", {
        locations: ["tests/seed.agnostic.spec.ts"],
        projects: ["chromium"],
      }]],
    },
    {
      name: "run outside exact project",
      tools: [["playwright-test_test_run", { locations: [specPath], projects: ["firefox"] }]],
    },
  ];

  for (const fixture of cases) {
    await t.test(fixture.name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        mutate({ kind, result, sessionId }) {
          if (kind !== "export" || sessionId !== "ses_fixture_healer") return result;
          return replaceExportedTools(result, fixture.tools);
        },
      });
      prepared.harness.reset();
      await assert.rejects(
        prepared.runtime.scriptDevelopment.develop(
          fixtureGenerationRequest(prepared.profile.generationProfile),
        ),
        (error) => (
          error?.code === "GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID"
          && error?.details?.role === "healer"
          && error?.details?.predicate === "HEALER_LIFECYCLE_INVALID"
          && error?.details?.statusCategory === "completed"
        ),
      );
      assert.equal(prepared.harness.sessions.size, 0);
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("Healer may debug multiple failures before editing and rerunning", async (t) => {
  const specPath = "tests/generated/AUT-000001.spec.ts";
  const run = ["playwright-test_test_run", { locations: [specPath], projects: ["chromium"] }];
  const before = 'test("frozen neutral behavior " + rec.name';
  const after = 'test("healed neutral behavior " + rec.name';
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result, sessionId }) {
      if (kind === "generation" && generationRole === "healer") {
        const stagedSpecPath = path.join(options.cwd, specPath);
        await writeFile(stagedSpecPath, (await readFile(stagedSpecPath, "utf8")).replace(before, after), "utf8");
        return result;
      }
      if (kind !== "export" || sessionId !== "ses_fixture_healer") return result;
      return replaceExportedTools(result, [
        run,
        ["playwright-test_test_debug", { test: { id: "fixture-1", title: "fixture 1" } }],
        ["playwright-test_test_debug", { test: { id: "fixture-2", title: "fixture 2" } }],
        ["edit", { filePath: specPath, oldString: before, newString: after }],
        run,
      ]);
    },
  });
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.transcriptReceipt.generationEvidence.healer.debugCount, 2);
});

test("parent session export must prove the pinned orchestrator provider and model", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_parent") return result;
      const exported = JSON.parse(result.stdout);
      exported.messages[0].info.agent = "unreviewed-orchestrator";
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_EXPORT_ROLE_MISMATCH",
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("legacy v1 is rejected without exposing an unverified Generation profile", async (t) => {
  const prepared = await prepareRuntime(t, { profile: fixtureProfileConfiguration() });

  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(
    prepared.runtime.diagnosis.blockers,
    ["GENERATION_PROFILE_INVALID"],
  );
  assert.deepEqual(prepared.runtime.generationProfiles, []);
  assert.deepEqual(prepared.harness.calls, []);
  const doctor = await prepared.runtime.scriptDevelopment.doctor();
  assert.equal(doctor.ready, false);
  assert.deepEqual(doctor.blockers, ["GENERATION_PROFILE_INVALID"]);
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => (
      error?.code === "GENERATION_CONFIGURATION_BLOCKED"
      && error.details?.blockers?.[0] === "GENERATION_PROFILE_INVALID"
    ),
  );
  assert.deepEqual(prepared.harness.calls, []);
});

test("legacy profile v2 is rejected before any OpenCode probe", async (t) => {
  const prepared = await prepareRuntime(t, {
    profile: async ({ temporaryRoot }) => {
      const value = await createFixtureProfileConfigurationV2({ temporaryRoot });
      value.schemaVersion = "intranet-generation-profile.v2";
      return value;
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(
    prepared.runtime.diagnosis.blockers,
    ["GENERATION_PROFILE_INVALID"],
  );
  assert.deepEqual(prepared.harness.calls, []);
});

test("profile v3 reads secret refs only into the exfiltration sentinel and never child environments", async (t) => {
  const rawTargetSecret = "TARGET-SECRET-MUST-STAY-OUT-OF-BAND";
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({
      temporaryRoot,
      secretRefs: ["FIXTURE_SECRET"],
    }),
    envOverrides: { FIXTURE_SECRET: rawTargetSecret },
  });

  assert.equal(prepared.runtime.diagnosis.ready, true, JSON.stringify(prepared.runtime.diagnosis));
  assert.equal(prepared.runtime.resolvedSensitiveValues.includes(rawTargetSecret), true);
  const binding = prepared.runtime.diagnosis.doctorReceipt.capabilityBinding;
  assert.deepEqual(binding.secretRefs, ["FIXTURE_SECRET"]);
  assert.deepEqual(binding.secretIsolation, {
    receipt: {
      pathDigest: rawDigest("receipts/secret-isolation.json"),
      receiptDigest: prepared.profile.targetBinding.secretIsolationReceipt.sha256,
    },
  });
  assert.doesNotMatch(JSON.stringify(prepared.runtime), /TARGET-SECRET-MUST-STAY-OUT-OF-BAND/);
  for (const { options } of prepared.harness.calls) {
    assert.equal("FIXTURE_SECRET" in options.env, false);
  }
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.doesNotMatch(JSON.stringify(output), /TARGET-SECRET-MUST-STAY-OUT-OF-BAND/);
  for (const { options } of prepared.harness.calls) {
    assert.equal("FIXTURE_SECRET" in options.env, false);
  }
});

test("profile v2 requires secret refs to use one canonical sorted order", async (t) => {
  const prepared = await prepareRuntime(t, {
    profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({
      temporaryRoot,
      secretRefs: ["Z_TARGET_TOKEN", "A_TARGET_TOKEN"],
    }),
    envOverrides: {
      Z_TARGET_TOKEN: "must-not-be-read-z",
      A_TARGET_TOKEN: "must-not-be-read-a",
    },
  });
  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, ["GENERATION_PROFILE_INVALID"]);
  assert.equal(prepared.harness.calls.length, 0);
});

test("profile v2 fails before OpenCode when the secret-isolation receipt is missing, mismatched, or carries credentials", async (t) => {
  const fixtures = [
    {
      name: "missing receipt",
      blocker: "GENERATION_PROFILE_INVALID",
      async mutate(profile) {
        profile.targetBinding.secretIsolationReceipt = null;
      },
    },
    {
      name: "mismatched target binding",
      blocker: "GENERATION_SECRET_ISOLATION_RECEIPT_INVALID",
      async mutate(profile, temporaryRoot) {
        await rewriteSecretIsolationReceipt(profile, temporaryRoot, (receipt) => {
          receipt.targetRef.id = "TARGET-MISMATCH";
        });
      },
    },
    {
      name: "embedded credentials",
      blocker: "GENERATION_SECRET_ISOLATION_RECEIPT_INVALID",
      async mutate(profile, temporaryRoot) {
        await rewriteSecretIsolationReceipt(profile, temporaryRoot, (receipt) => {
          receipt.credentials = { token: "must-never-be-accepted" };
        });
      },
    },
    {
      name: "raw-value access enabled",
      blocker: "GENERATION_SECRET_ISOLATION_RECEIPT_INVALID",
      async mutate(profile, temporaryRoot) {
        await rewriteSecretIsolationReceipt(profile, temporaryRoot, (receipt) => {
          receipt.controls.mcpAccessToRawValues = true;
        });
      },
    },
  ];
  for (const fixture of fixtures) {
    await t.test(fixture.name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        profile: async ({ temporaryRoot }) => {
          const profile = await createFixtureProfileConfigurationV2({
            temporaryRoot,
            secretRefs: ["FIXTURE_SECRET"],
          });
          await fixture.mutate(profile, temporaryRoot);
          profile.targetBinding.digest = digest(withoutDigest(profile.targetBinding));
          return profile;
        },
        envOverrides: { FIXTURE_SECRET: "must-not-be-read" },
      });
      assert.equal(prepared.runtime.diagnosis.ready, false);
      assert.deepEqual(prepared.runtime.diagnosis.blockers, [fixture.blocker]);
      assert.equal(prepared.harness.calls.length, 0);
    });
  }
});

test("profile v2 forbids a secret-isolation receipt when the reviewed profile has no secret refs", async (t) => {
  const prepared = await prepareRuntime(t, {
    profile: async ({ temporaryRoot }) => {
      const profile = await createFixtureProfileConfigurationV2({ temporaryRoot });
      const receiptsDirectory = path.join(temporaryRoot, "receipts");
      profile.targetBinding.secretIsolationReceipt = await writeFixtureReceipt({
        receiptsDirectory,
        name: "unexpected-secret-isolation.json",
        payload: { schemaVersion: "unexpected" },
      });
      profile.targetBinding.digest = digest(withoutDigest(profile.targetBinding));
      return profile;
    },
  });
  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(
    prepared.runtime.diagnosis.blockers,
    ["GENERATION_PROFILE_INVALID"],
  );
  assert.equal(prepared.harness.calls.length, 0);
});

test("profile and target bindings are recomputed rather than accepted as formatted digests", async (t) => {
  for (const fixture of [
    {
      name: "generation profile",
      mutate(profile) {
        profile.generationProfile.projectId = "changed-after-review";
      },
      blocker: "GENERATION_PROFILE_INVALID",
    },
    {
      name: "target binding",
      mutate(profile) {
        profile.targetBinding.baseUrlRef = "CHANGED_BASE_URL_REF";
      },
      blocker: "GENERATION_PROFILE_INVALID",
    },
    {
      name: "target ref",
      mutate(profile) {
        profile.targetBinding.targetRef.id = "TARGET-CHANGED";
        profile.targetBinding.digest = digest(withoutDigest(profile.targetBinding));
      },
      blocker: "GENERATION_PROFILE_INVALID",
    },
  ]) {
    await t.test(fixture.name, async (subtest) => {
      const profile = fixtureProfileConfiguration();
      fixture.mutate(profile);
      const prepared = await prepareRuntime(subtest, { profile });
      assert.equal(prepared.runtime.diagnosis.ready, false);
      assert.deepEqual(prepared.runtime.diagnosis.blockers, [fixture.blocker]);
      assert.equal(prepared.harness.calls.length, 0);
    });
  }
});

test("missing or drifted reviewed v2 seed bundles fail before doctor", async (t) => {
  const cases = [
    {
      name: "drifted-file-contract",
      seedBundle: {
        ...structuredClone(neutralSeedBundle),
        files: neutralSeedBundle.files.map((file, index) => (
          index === 0 ? { ...file, sha256: "f".repeat(64) } : { ...file }
        )),
      },
    },
    {
      name: "missing-manifest",
      seedBundle: {
        ...structuredClone(neutralSeedBundle),
        manifest: {
          path: "config/intranet-opencode/seed/not-present.json",
          sha256: "a".repeat(64),
        },
      },
    },
  ];
  for (const fixture of cases) {
    await t.test(fixture.name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        profile: ({ temporaryRoot }) => createFixtureProfileConfigurationV2({
          temporaryRoot,
          seedBundle: fixture.seedBundle,
        }),
      });
      assert.deepEqual(prepared.runtime.diagnosis.blockers, [
        fixture.name === "drifted-file-contract"
          ? "GENERATION_PROFILE_RELEASE_DRIFT"
          : "GENERATION_PROFILE_INVALID",
      ]);
      assert.equal(prepared.harness.calls.length, 0);
    });
  }
});

test("doctor fails closed on effective-config, model, MCP and auth preflight drift", async (t) => {
  const cases = [
    {
      name: "external plugin",
      blocker: "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED",
      mutate({ kind, result }) {
        if (kind !== "debug-config") return result;
        const config = JSON.parse(result.stdout);
        config.plugin = ["external-plugin"];
        return outputResult(JSON.stringify(config));
      },
    },
    {
      name: "agent model injection",
      blocker: "GENERATION_OPENCODE_EFFECTIVE_CONFIG_INVALID",
      mutate({ kind, result }) {
        if (kind !== "debug-config") return result;
        const config = JSON.parse(result.stdout);
        config.agent["playwright-test-planner"].model = "fixture-provider/unreviewed-model";
        return outputResult(JSON.stringify(config));
      },
    },
    {
      name: "agent variant injection",
      blocker: "GENERATION_OPENCODE_EFFECTIVE_CONFIG_INVALID",
      mutate({ kind, result }) {
        if (kind !== "debug-config") return result;
        const config = JSON.parse(result.stdout);
        config.agent["playwright-test-generator"].variant = "unreviewed";
        return outputResult(JSON.stringify(config));
      },
    },
    {
      name: "model absent",
      blocker: "GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED",
      mutate({ kind, result }) {
        return kind === "models" ? outputResult("fixture-provider/different-model\n") : result;
      },
    },
    {
      name: "extra MCP",
      blocker: "GENERATION_OPENCODE_MCP_NOT_READY",
      mutate({ kind, result }) {
        return kind === "mcp"
          ? outputResult("MCP servers\n● playwright-test connected\n● unreviewed connected\n")
          : result;
      },
    },
    {
      name: "probe child omits the fresh nonce",
      blocker: "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED",
      mutate({ kind, result, sessionId }) {
        if (kind !== "export" || sessionId !== "ses_fixture_probe") return result;
        const exported = JSON.parse(result.stdout);
        for (const message of exported.messages) {
          for (const part of message.parts) {
            if (part.type === "text") part.text = "Probe ran, but the challenge is absent.";
          }
        }
        return outputResult(`${JSON.stringify(exported)}\n`);
      },
    },
    {
      name: "probe child reports an assistant error after the fresh nonce",
      blocker: "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED",
      mutate({ kind, result, sessionId }) {
        if (kind !== "export" || sessionId !== "ses_fixture_probe") return result;
        const exported = JSON.parse(result.stdout);
        exported.messages[0].info.error = { name: "FixtureProbeError" };
        return outputResult(`${JSON.stringify(exported)}\n`);
      },
    },
    {
      name: "probe parent reports an orchestrator assistant error",
      blocker: "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED",
      mutate({ kind, result, sessionId }) {
        if (kind !== "export" || sessionId !== "ses_fixture_preflight") return result;
        const exported = JSON.parse(result.stdout);
        exported.messages.at(-1).info.error = { name: "FixtureProbeParentError" };
        return outputResult(`${JSON.stringify(exported)}\n`);
      },
    },
    {
      name: "preflight interruption after session creation",
      blocker: "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED",
      mutate({ kind, result }) {
        if (kind !== "preflight") return result;
        const error = new Error("fixture preflight interruption");
        error.code = "PROCESS_ABORTED";
        error.stdout = result.stdout;
        throw error;
      },
    },
  ];
  for (const fixture of cases) {
    await t.test(fixture.name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, { mutate: fixture.mutate });
      assert.equal(prepared.runtime.diagnosis.ready, false);
      assert.deepEqual(prepared.runtime.diagnosis.blockers, [fixture.blocker]);
      assert.equal(prepared.harness.sessions.size, 0);
      assert.deepEqual(await readdir(prepared.stagingRoot), []);
    });
  }
});

test("PATH-only CLI discovery hashes a regular executable and rejects a linked staging root", async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-opencode-path-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const binDirectory = path.join(temporaryRoot, "bin");
  await mkdir(binDirectory);
  const executableName = process.platform === "win32" ? "opencode.EXE" : "opencode";
  const executablePath = path.join(binDirectory, executableName);
  await writeFile(executablePath, "fixture executable", "utf8");
  const prepared = await prepareRuntime(t, {
    envOverrides: {
      OPENCODE_CLI_PATH: undefined,
      PATH: `${binDirectory}${path.delimiter}${process.env.PATH || ""}`,
      ...(process.platform === "win32" ? { PATHEXT: ".EXE" } : {}),
    },
  });
  assert.equal(
    prepared.runtime.diagnosis.ready,
    true,
    prepared.runtime.diagnosis.blockers.join(","),
  );
  assert.equal(prepared.runtime.diagnosis.compatibility.executablePath, executablePath);
  const debugCall = prepared.harness.calls.find(({ kind }) => kind === "debug-config");
  assert.equal(isStrictlyInside(prepared.stagingRoot, debugCall.options.command), true);
  assert.notEqual(debugCall.options.command, executablePath);

  const realStage = path.join(temporaryRoot, "real-stage");
  const linkedStage = path.join(temporaryRoot, "linked-stage");
  await mkdir(realStage);
  try {
    await symlink(realStage, linkedStage, process.platform === "win32" ? "junction" : "dir");
  } catch (error) {
    t.diagnostic(`symlink/junction setup unavailable: ${error.code || error.message}`);
    return;
  }
  const linked = await prepareRuntime(t, {
    envOverrides: { INTRANET_OPENCODE_STAGING_ROOT: linkedStage },
  });
  assert.equal(linked.runtime.diagnosis.ready, false);
  assert.deepEqual(linked.runtime.diagnosis.blockers, ["GENERATION_STAGING_ROOT_INVALID"]);
});

test("Windows explicit npm OpenCode shim resolves to the package-declared native executable", {
  skip: process.platform !== "win32",
}, async (t) => {
  let npmFixture;
  const prepared = await prepareRuntime(t, {
    async envOverrides({ temporaryRoot }) {
      npmFixture = await createWindowsNpmOpenCodeFixture(temporaryRoot);
      return { OPENCODE_CLI_PATH: npmFixture.shimPath };
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, true);
  assert.equal(prepared.runtime.diagnosis.compatibility.executablePath, npmFixture.nativeCliPath);
  const debugCall = prepared.harness.calls.find(({ kind }) => kind === "debug-config");
  assert.equal(isStrictlyInside(prepared.stagingRoot, debugCall.options.command), true);
  assert.notEqual(debugCall.options.command, npmFixture.nativeCliPath);
});

test("Windows npm OpenCode accepts a package-manager hardlinked native executable", {
  skip: process.platform !== "win32",
}, async (t) => {
  let npmFixture;
  const prepared = await prepareRuntime(t, {
    async envOverrides({ temporaryRoot }) {
      npmFixture = await createWindowsNpmOpenCodeFixture(temporaryRoot, {
        hardlinkNativeExecutable: true,
      });
      return { OPENCODE_CLI_PATH: npmFixture.shimPath };
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, true);
  assert.equal(prepared.runtime.diagnosis.compatibility.executablePath, npmFixture.nativeCliPath);
  const debugCall = prepared.harness.calls.find(({ kind }) => kind === "debug-config");
  assert.equal(isStrictlyInside(prepared.stagingRoot, debugCall.options.command), true);
  assert.notEqual(debugCall.options.command, npmFixture.nativeCliPath);
});

test("Windows npm hardlink drift cannot replace the private bytes selected for spawn", {
  skip: process.platform !== "win32",
}, async (t) => {
  let npmFixture;
  let observedSpawn = null;
  let attacked = false;
  const prepared = await prepareRuntime(t, {
    runPreflight: false,
    async envOverrides({ temporaryRoot }) {
      npmFixture = await createWindowsNpmOpenCodeFixture(temporaryRoot, {
        hardlinkNativeExecutable: true,
      });
      return { OPENCODE_CLI_PATH: npmFixture.shimPath };
    },
    async beforeInvoke({ kind, options }) {
      if (kind !== "debug-config" || attacked) return;
      attacked = true;
      const selectedBytesBeforeAttack = await readFile(options.command, "utf8");
      const selectedIdentityBeforeAttack = await fs.promises.lstat(options.command);
      await writeFile(npmFixture.platformNativeCliPath, "unverified replacement bytes", "utf8");
      observedSpawn = {
        command: options.command,
        nlink: selectedIdentityBeforeAttack.nlink,
        selectedBytesBeforeAttack,
        selectedBytesAfterAttack: await readFile(options.command, "utf8"),
      };
    },
  });

  const diagnosis = await prepared.runtime.scriptDevelopment.preflight();
  assert.ok(observedSpawn);
  assert.equal(isStrictlyInside(prepared.stagingRoot, observedSpawn.command), true);
  assert.notEqual(observedSpawn.command, npmFixture.nativeCliPath);
  assert.notEqual(observedSpawn.command, npmFixture.platformNativeCliPath);
  assert.equal(observedSpawn.nlink, 1);
  assert.equal(observedSpawn.selectedBytesBeforeAttack, "fixture native OpenCode executable");
  assert.equal(observedSpawn.selectedBytesAfterAttack, "fixture native OpenCode executable");
  assert.equal(diagnosis.ready, false);
  assert.deepEqual(diagnosis.blockers, ["GENERATION_TOOL_IDENTITY_CHANGED"]);
});

test("Windows npm OpenCode rejects a native executable hardlinked outside the package topology", {
  skip: process.platform !== "win32",
}, async (t) => {
  const prepared = await prepareRuntime(t, {
    async envOverrides({ temporaryRoot }) {
      const npmFixture = await createWindowsNpmOpenCodeFixture(temporaryRoot, {
        unrelatedHardlinkNativeExecutable: true,
      });
      return { OPENCODE_CLI_PATH: npmFixture.nativeCliPath };
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, ["GENERATION_OPENCODE_CLI_IDENTITY_INVALID"]);
});

test("Windows OpenCode identity rejects UNC, raw device, and unsafe DOS paths before filesystem touch", {
  skip: process.platform !== "win32",
}, async (t) => {
  const unsafeCliPaths = [
    "\\\\identity-probe.invalid\\share\\opencode.exe",
    "\\\\.\\C:\\opencode.exe",
    "C:\\NUL\\opencode.exe",
  ];
  const originalLstat = fs.promises.lstat;
  let unsafePathTouches = 0;
  t.after(() => {
    fs.promises.lstat = originalLstat;
    syncBuiltinESMExports();
  });

  for (const unsafeCliPath of unsafeCliPaths) {
    const prepared = await prepareRuntime(t, {
      runPreflight: false,
      envOverrides: { OPENCODE_CLI_PATH: unsafeCliPath },
      beforeRuntime() {
        fs.promises.lstat = async (candidate, ...args) => {
          if (unsafeCliPaths.includes(String(candidate))) {
            unsafePathTouches += 1;
            throw new Error("unsafe identity path reached lstat");
          }
          return originalLstat.call(fs.promises, candidate, ...args);
        };
        syncBuiltinESMExports();
      },
    });
    assert.deepEqual(prepared.runtime.diagnosis.blockers, ["GENERATION_OPENCODE_CLI_IDENTITY_INVALID"]);
  }
  assert.equal(unsafePathTouches, 0);
});

test("tool identity hashing stays within a bounded chunk allocation", async (t) => {
  const originalAlloc = Buffer.alloc;
  const originalAllocUnsafe = Buffer.allocUnsafe;
  const allocationLimit = 1024 * 1024;
  const rejectWholeFileAllocation = (allocate) => function boundedAllocation(size, ...args) {
    if (size > allocationLimit) {
      throw new Error(`identity hashing requested an oversized ${size}-byte Buffer`);
    }
    return Reflect.apply(allocate, Buffer, [size, ...args]);
  };
  let patched = false;
  try {
    const prepared = await prepareRuntime(t, {
      runPreflight: false,
      beforeRuntime() {
        Buffer.alloc = rejectWholeFileAllocation(originalAlloc);
        Buffer.allocUnsafe = rejectWholeFileAllocation(originalAllocUnsafe);
        patched = true;
      },
    });
    assert.deepEqual(prepared.runtime.diagnosis.blockers, ["GENERATION_DOCTOR_NOT_RUN"]);
  } finally {
    if (patched) {
      Buffer.alloc = originalAlloc;
      Buffer.allocUnsafe = originalAllocUnsafe;
    }
  }
});

test("Windows PATH-only npm OpenCode discovery resolves the command shim without a shell", {
  skip: process.platform !== "win32",
}, async (t) => {
  let npmFixture;
  const prepared = await prepareRuntime(t, {
    async envOverrides({ temporaryRoot }) {
      npmFixture = await createWindowsNpmOpenCodeFixture(temporaryRoot);
      return {
        OPENCODE_CLI_PATH: undefined,
        PATH: npmFixture.npmRoot,
        PATHEXT: ".CMD",
      };
    },
  });

  assert.equal(
    prepared.runtime.diagnosis.ready,
    true,
    prepared.runtime.diagnosis.blockers.join(","),
  );
  assert.equal(prepared.runtime.diagnosis.compatibility.executablePath, npmFixture.nativeCliPath);
  const debugCall = prepared.harness.calls.find(({ kind }) => kind === "debug-config");
  assert.equal(isStrictlyInside(prepared.stagingRoot, debugCall.options.command), true);
  assert.notEqual(debugCall.options.command, npmFixture.nativeCliPath);
});

test("Windows rejects an unrecognized OpenCode command shim before doctor", {
  skip: process.platform !== "win32",
}, async (t) => {
  let npmFixture;
  const prepared = await prepareRuntime(t, {
    async envOverrides({ temporaryRoot }) {
      npmFixture = await createWindowsNpmOpenCodeFixture(temporaryRoot, {
        shimSource: '@ECHO off\r\n"%COMSPEC%" /c echo unsafe\r\n',
      });
      return { OPENCODE_CLI_PATH: npmFixture.shimPath };
    },
  });

  assert.equal(prepared.runtime.diagnosis.ready, false);
  assert.deepEqual(prepared.runtime.diagnosis.blockers, ["GENERATION_OPENCODE_CLI_IDENTITY_INVALID"]);
  assert.equal(prepared.harness.calls.length, 0);
});

test("staging must be an absolute root that never overlaps the immutable product", async (t) => {
  const relative = await prepareRuntime(t, {
    envOverrides: { INTRANET_OPENCODE_STAGING_ROOT: "relative-stage" },
  });
  assert.deepEqual(relative.runtime.diagnosis.blockers, ["GENERATION_STAGING_ROOT_INVALID"]);
  assert.equal(relative.harness.calls.length, 0);

  const productNested = await prepareRuntime(t, {
    envOverrides: {
      INTRANET_OPENCODE_STAGING_ROOT: path.join(root, "config", "intranet-opencode"),
    },
  });
  assert.deepEqual(productNested.runtime.diagnosis.blockers, ["GENERATION_STAGING_ROOT_INVALID"]);
  assert.equal(productNested.harness.calls.length, 0);
});

test("startup removes only expired dead process-owned stages", async (t) => {
  const marker = ({ kind, pid, createdAt }) => ({
    schemaVersion: "intranet-opencode-stage-owner.v1",
    kind,
    pid,
    createdAt,
    ownerToken: "a".repeat(64),
  });
  const mirrorMarker = ({ createdAt, mirrorName, pid }) => ({
    schemaVersion: "intranet-opencode-healer-execution-owner.v1",
    kind: "healer-execution",
    pid,
    createdAt,
    mirrorName,
    ownerToken: "b".repeat(64),
    stageName: "generation-missing-owner",
    stageOwnerToken: "c".repeat(64),
  });
  const oldInstant = new Date(Date.now() - (48 * 60 * 60 * 1000)).toISOString();
  const freshInstant = new Date().toISOString();
  const prepared = await prepareRuntime(t, {
    isProcessAlive: (pid) => pid === process.pid,
    async beforeRuntime({ stagingRoot }) {
      for (const [name, owner] of [
        ["generation-expired-dead", marker({ kind: "generation", pid: 999_999_991, createdAt: oldInstant })],
        ["doctor-fresh-dead", marker({ kind: "doctor", pid: 999_999_992, createdAt: freshInstant })],
        ["generation-expired-live", marker({ kind: "generation", pid: process.pid, createdAt: oldInstant })],
      ]) {
        const directory = path.join(stagingRoot, name);
        await mkdir(directory, { recursive: true });
        await writeFile(
          path.join(directory, ".aiautotest-stage-owner.json"),
          `${JSON.stringify(owner)}\n`,
          "utf8",
        );
      }
      for (const [name, owner] of [
        ["healer-execution-expired-dead", mirrorMarker({
          createdAt: oldInstant,
          mirrorName: "healer-execution-expired-dead",
          pid: 999_999_993,
        })],
        ["healer-execution-renamed-dead", mirrorMarker({
          createdAt: oldInstant,
          mirrorName: "healer-execution-original-dead",
          pid: 999_999_994,
        })],
        ["healer-execution-fresh-dead", mirrorMarker({
          createdAt: freshInstant,
          mirrorName: "healer-execution-fresh-dead",
          pid: 999_999_995,
        })],
        ["healer-execution-expired-live", mirrorMarker({
          createdAt: oldInstant,
          mirrorName: "healer-execution-expired-live",
          pid: process.pid,
        })],
      ]) {
        const directory = path.join(stagingRoot, name);
        await mkdir(directory, { recursive: true });
        await writeFile(
          path.join(directory, ".aiautotest-healer-execution-owner.json"),
          `${canonicalJson(owner)}\n`,
          "utf8",
        );
      }
      await mkdir(path.join(stagingRoot, "doctor-unowned-stage"), { recursive: true });
      await mkdir(path.join(stagingRoot, "healer-execution-unowned"), { recursive: true });
      await mkdir(path.join(stagingRoot, "user-content"), { recursive: true });
    },
  });

  assert.deepEqual((await readdir(prepared.stagingRoot)).sort(), [
    "doctor-fresh-dead",
    "doctor-unowned-stage",
    "generation-expired-live",
    "healer-execution-expired-live",
    "healer-execution-fresh-dead",
    "healer-execution-unowned",
    "user-content",
  ]);
});

test("missing Node or Playwright files and a linked CLI identity block before doctor", async (t) => {
  const missingNode = await prepareRuntime(t, {
    envOverrides: { AIAUTOTEST_NODE_PATH: path.join(os.tmpdir(), "missing-node-binary") },
  });
  assert.deepEqual(missingNode.runtime.diagnosis.blockers, ["GENERATION_NODE_IDENTITY_INVALID"]);
  assert.equal(missingNode.harness.calls.length, 0);

  const missingPlaywright = await prepareRuntime(t, {
    envOverrides: { AIAUTOTEST_PLAYWRIGHT_CLI_PATH: path.join(os.tmpdir(), "missing-playwright-cli") },
  });
  assert.deepEqual(
    missingPlaywright.runtime.diagnosis.blockers,
    ["GENERATION_PLAYWRIGHT_CLI_IDENTITY_INVALID"],
  );
  assert.equal(missingPlaywright.harness.calls.length, 0);

  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-opencode-linked-cli-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const profilePath = path.join(temporaryRoot, "profile.json");
  const playwrightCliPath = path.join(temporaryRoot, "playwright.js");
  const linkedCliPath = path.join(temporaryRoot, "opencode-linked.mjs");
  const profile = await createFixtureProfileConfigurationV2({ temporaryRoot });
  await writeFile(profilePath, JSON.stringify(profile), "utf8");
  await writeFile(playwrightCliPath, "fixture playwright", "utf8");
  const directoryCliPath = path.join(temporaryRoot, "opencode-directory");
  await mkdir(directoryCliPath);
  const directoryCli = await createInstalledOpenCodeRuntime({
    workspaceRoot: root,
    env: {
      ...process.env,
      INTRANET_GENERATION_PROFILE_PATH: profilePath,
      OPENCODE_CLI_PATH: directoryCliPath,
      AIAUTOTEST_NODE_PATH: process.execPath,
      AIAUTOTEST_PLAYWRIGHT_CLI_PATH: playwrightCliPath,
      FIXTURE_BASE_URL: "http://127.0.0.1:4173",
      FIXTURE_MODEL_ENDPOINT_HOST: "model-gateway.fixture.internal",
      INTRANET_BINDING_MAC_KEY: "fixture binding mac key with at least 32 bytes 0001",
    },
  });
  assert.deepEqual(directoryCli.diagnosis.blockers, ["GENERATION_RELEASE_DIGEST_REQUIRED"]);
  try {
    await symlink(fakeCli, linkedCliPath, "file");
  } catch (error) {
    t.diagnostic(`file symlink setup unavailable: ${error.code || error.message}`);
    return;
  }
  const linkedCli = await createInstalledOpenCodeRuntime({
    workspaceRoot: root,
    env: {
      ...process.env,
      INTRANET_GENERATION_PROFILE_PATH: profilePath,
      OPENCODE_CLI_PATH: linkedCliPath,
      AIAUTOTEST_NODE_PATH: process.execPath,
      AIAUTOTEST_PLAYWRIGHT_CLI_PATH: playwrightCliPath,
      FIXTURE_BASE_URL: "http://127.0.0.1:4173",
      FIXTURE_MODEL_ENDPOINT_HOST: "model-gateway.fixture.internal",
      INTRANET_BINDING_MAC_KEY: "fixture binding mac key with at least 32 bytes 0001",
    },
  });
  assert.deepEqual(linkedCli.diagnosis.blockers, ["GENERATION_RELEASE_DIGEST_REQUIRED"]);
});

test("corrupt or missing manifest, shipped assets and profile inputs produce stable blocked runtimes", async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-opencode-corrupt-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const profilePath = path.join(temporaryRoot, "profile.json");
  await writeFile(
    profilePath,
    JSON.stringify(await createFixtureProfileConfigurationV2({ temporaryRoot })),
    "utf8",
  );

  const missingManifest = await createInstalledOpenCodeRuntime({
    workspaceRoot: temporaryRoot,
    env: { INTRANET_GENERATION_PROFILE_PATH: profilePath },
  });
  assert.deepEqual(missingManifest.diagnosis.blockers, ["GENERATION_SUPPORT_MANIFEST_INVALID"]);

  await mkdir(path.join(temporaryRoot, "config"), { recursive: true });
  await copyFile(
    path.join(root, "config", "intranet-opencode-supported-combinations.json"),
    path.join(temporaryRoot, "config", "intranet-opencode-supported-combinations.json"),
  );
  const missingAssets = await createInstalledOpenCodeRuntime({
    workspaceRoot: temporaryRoot,
    env: { INTRANET_GENERATION_PROFILE_PATH: profilePath },
  });
  assert.deepEqual(missingAssets.diagnosis.blockers, ["GENERATION_RELEASE_DIGEST_REQUIRED"]);

  const corruptProfilePath = path.join(temporaryRoot, "corrupt-profile.json");
  await writeFile(corruptProfilePath, "{", "utf8");
  const corruptProfile = await createInstalledOpenCodeRuntime({
    workspaceRoot: root,
    env: { INTRANET_GENERATION_PROFILE_PATH: corruptProfilePath },
  });
  assert.deepEqual(corruptProfile.diagnosis.blockers, ["GENERATION_PROFILE_INVALID"]);
});

test("runtime loads the supported Windows Job Runner only from stable single-link x64 assets", async (t) => {
  const rewriteCarrier = async (workspaceRoot, carrierBytes, executableBytes = null) => {
    const bin = path.join(workspaceRoot, "config", "intranet-opencode", "bin");
    const carrierPath = path.join(bin, "intranet-windows-job-runner.exe.hex");
    const manifestPath = path.join(bin, "intranet-windows-job-runner.manifest.json");
    const supportPath = path.join(workspaceRoot, "config", "intranet-opencode-supported-combinations.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.carrier.bytes = carrierBytes.length;
    manifest.carrier.sha256 = rawDigest(carrierBytes);
    if (executableBytes) {
      manifest.executable.bytes = executableBytes.length;
      manifest.executable.sha256 = rawDigest(executableBytes);
    }
    const manifestSource = `${JSON.stringify(manifest, null, 2)}\n`;
    const support = JSON.parse(await readFile(supportPath, "utf8"));
    support.combinations[0].windowsJobRunnerManifestDigest = rawDigest(manifestSource);
    await writeFile(carrierPath, carrierBytes);
    await writeFile(manifestPath, manifestSource, "utf8");
    await writeFile(supportPath, `${JSON.stringify(support, null, 2)}\n`, "utf8");
  };
  const rewriteExecutable = (mutate) => async (workspaceRoot) => {
    const executable = Buffer.from(windowsJobRunnerExecutableBytes);
    mutate(executable);
    await rewriteCarrier(
      workspaceRoot,
      Buffer.from(`${executable.toString("hex")}\n`, "utf8"),
      executable,
    );
  };
  const peOffset = windowsJobRunnerExecutableBytes.readUInt32LE(0x3c);
  const cases = [
    {
      name: "hardlinked manifest",
      async mutate(workspaceRoot) {
        const asset = path.join(workspaceRoot, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.manifest.json");
        await link(asset, `${asset}.peer`);
      },
    },
    {
      name: "hardlinked source",
      async mutate(workspaceRoot) {
        const asset = path.join(workspaceRoot, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.cs");
        await link(asset, `${asset}.peer`);
      },
    },
    {
      name: "hardlinked carrier",
      async mutate(workspaceRoot) {
        const asset = path.join(workspaceRoot, "config", "intranet-opencode", "bin", "intranet-windows-job-runner.exe.hex");
        await link(asset, `${asset}.peer`);
      },
    },
    {
      name: "support manifest digest mismatch",
      async mutate(workspaceRoot) {
        const supportPath = path.join(workspaceRoot, "config", "intranet-opencode-supported-combinations.json");
        const support = JSON.parse(await readFile(supportPath, "utf8"));
        support.combinations[0].windowsJobRunnerManifestDigest = "f".repeat(64);
        await writeFile(supportPath, `${JSON.stringify(support, null, 2)}\n`, "utf8");
      },
    },
    {
      name: "support protocol mismatch",
      async mutate(workspaceRoot) {
        const supportPath = path.join(workspaceRoot, "config", "intranet-opencode-supported-combinations.json");
        const support = JSON.parse(await readFile(supportPath, "utf8"));
        support.combinations[0].windowsJobRunnerContractVersion = "intranet-windows-job-runner.v0";
        await writeFile(supportPath, `${JSON.stringify(support, null, 2)}\n`, "utf8");
      },
    },
    {
      name: "digest-consistent non-x64 executable",
      async mutate(workspaceRoot) {
        const bin = path.join(workspaceRoot, "config", "intranet-opencode", "bin");
        const carrierPath = path.join(bin, "intranet-windows-job-runner.exe.hex");
        const manifestPath = path.join(bin, "intranet-windows-job-runner.manifest.json");
        const supportPath = path.join(workspaceRoot, "config", "intranet-opencode-supported-combinations.json");
        const executable = Buffer.from("not-a-pe32-plus-x64-executable", "utf8");
        const carrier = Buffer.from(`${executable.toString("hex")}\n`, "utf8");
        const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
        manifest.carrier.bytes = carrier.length;
        manifest.carrier.sha256 = rawDigest(carrier);
        manifest.executable.bytes = executable.length;
        manifest.executable.sha256 = rawDigest(executable);
        const manifestSource = `${JSON.stringify(manifest, null, 2)}\n`;
        const support = JSON.parse(await readFile(supportPath, "utf8"));
        support.combinations[0].windowsJobRunnerManifestDigest = rawDigest(manifestSource);
        await writeFile(carrierPath, carrier);
        await writeFile(manifestPath, manifestSource, "utf8");
        await writeFile(supportPath, `${JSON.stringify(support, null, 2)}\n`, "utf8");
      },
    },
    {
      name: "digest-consistent uppercase carrier",
      mutate: (workspaceRoot) => rewriteCarrier(
        workspaceRoot,
        Buffer.from(windowsJobRunnerCarrierSource.toUpperCase(), "utf8"),
      ),
    },
    {
      name: "digest-consistent CRLF carrier",
      mutate: (workspaceRoot) => rewriteCarrier(
        workspaceRoot,
        Buffer.from(`${windowsJobRunnerCarrierSource.slice(0, -1)}\r\n`, "utf8"),
      ),
    },
    {
      name: "digest-consistent carrier without terminal LF",
      mutate: (workspaceRoot) => rewriteCarrier(
        workspaceRoot,
        Buffer.from(windowsJobRunnerCarrierSource.slice(0, -1), "utf8"),
      ),
    },
    {
      name: "digest-consistent BOM carrier",
      mutate: (workspaceRoot) => rewriteCarrier(
        workspaceRoot,
        Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(windowsJobRunnerCarrierSource, "utf8")]),
      ),
    },
    {
      name: "digest-consistent carrier whitespace",
      mutate: (workspaceRoot) => rewriteCarrier(
        workspaceRoot,
        Buffer.from(`${windowsJobRunnerCarrierSource.slice(0, -1)} \n`, "utf8"),
      ),
    },
    {
      name: "digest-consistent truncated decoded executable",
      mutate: (workspaceRoot) => rewriteCarrier(
        workspaceRoot,
        Buffer.from(`${windowsJobRunnerExecutableBytes.subarray(0, -1).toString("hex")}\n`, "utf8"),
      ),
    },
    {
      name: "digest-consistent invalid DOS signature",
      mutate: rewriteExecutable((bytes) => bytes.writeUInt16LE(0, 0)),
    },
    {
      name: "digest-consistent invalid PE signature",
      mutate: rewriteExecutable((bytes) => bytes.writeUInt32LE(0, peOffset)),
    },
    {
      name: "digest-consistent non-AMD64 machine",
      mutate: rewriteExecutable((bytes) => bytes.writeUInt16LE(0x014c, peOffset + 4)),
    },
    {
      name: "digest-consistent nonzero COFF timestamp",
      mutate: rewriteExecutable((bytes) => bytes.writeUInt32LE(1, peOffset + 8)),
    },
    {
      name: "digest-consistent non-PE32-plus optional header",
      mutate: rewriteExecutable((bytes) => bytes.writeUInt16LE(0x010b, peOffset + 24)),
    },
    {
      name: "digest-consistent non-executable PE characteristics",
      mutate: rewriteExecutable((bytes) => {
        bytes.writeUInt16LE(bytes.readUInt16LE(peOffset + 22) & ~0x0002, peOffset + 22);
      }),
    },
    {
      name: "digest-consistent DLL PE characteristics",
      mutate: rewriteExecutable((bytes) => {
        bytes.writeUInt16LE(bytes.readUInt16LE(peOffset + 22) | 0x2000, peOffset + 22);
      }),
    },
  ];

  for (const fixture of cases) {
    await t.test(fixture.name, async (subtest) => {
      const prepared = await prepareRuntime(subtest, {
        isolateWorkspace: true,
        runPreflight: false,
        simpleRuntime: true,
        beforeRuntime: ({ workspaceRoot }) => fixture.mutate(workspaceRoot),
      });
      assert.deepEqual(
        prepared.runtime.diagnosis.blockers,
        ["GENERATION_WINDOWS_JOB_RUNNER_INVALID"],
      );
      assert.equal(prepared.harness.calls.length, 0);
    });
  }
});

test("missing governed Planner output fails before later roles and removes every session and stage", async (t) => {
  const prepared = await prepareRuntime(t, {
    async mutate({ generationRole, kind, options, result }) {
      if (kind !== "generation" || generationRole !== "planner") return result;
      await rm(path.join(options.cwd, "plans", "AUT-000001.plan.md"));
      return result;
    },
  });
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_STAGED_OUTPUT_INVALID",
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner"],
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("a Planner setup error is classified and recovered before missing output can hide it", async (t) => {
  let stagedPlan = "";
  let plannerExportCount = 0;
  const prepared = await prepareRuntime(t, {
    async beforeInvoke({ kind, options, sessionId }) {
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return;
      await writeFile(
        path.join(options.cwd, "plans", "AUT-000001.plan.md"),
        stagedPlan,
        "utf8",
      );
    },
    async mutate({ generationRole, kind, options, result, sessionId }) {
      const planPath = path.join(options.cwd, "plans", "AUT-000001.plan.md");
      if (kind === "generation" && generationRole === "planner") {
        stagedPlan = await readFile(planPath, "utf8");
        await rm(planPath);
        return result;
      }
      if (kind !== "export" || sessionId !== "ses_fixture_planner") return result;
      plannerExportCount += 1;
      await rm(planPath);
      const exported = JSON.parse(result.stdout);
      const part = exported.messages[0].parts.find(
        (candidate) => candidate.tool === "playwright-test_planner_setup_page",
      );
      part.state = {
        status: "error",
        input: part.state.input,
        error: "TOP-SECRET-BOOTSTRAP-BEFORE-OUTPUT",
        time: { start: 1, end: 2 },
      };
      return outputResult(`${JSON.stringify(exported)}\n`);
    },
  });
  prepared.harness.reset();

  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => (
      error?.code === "GENERATION_TARGET_BOOTSTRAP_FAILED"
      && error?.details?.recoveryAttempted === true
      && error?.details?.roleAttempt === 2
      && JSON.stringify(error).includes("TOP-SECRET") === false
    ),
  );
  assert.equal(plannerExportCount, 2);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "planner"],
  );
});

for (const unexpectedPath of ["unreviewed.txt", "test-results/unreviewed.txt"]) {
  test(`stage manifest rejects the exact extra path ${unexpectedPath}`, async (t) => {
    const prepared = await prepareRuntime(t, {
      mutate: async ({ kind, options, result }) => {
        if (kind !== "generation") return result;
        const filePath = path.join(options.cwd, ...unexpectedPath.split("/"));
        await mkdir(path.dirname(filePath), { recursive: true });
        await writeFile(filePath, "unreviewed", "utf8");
        return result;
      },
    });
    prepared.harness.reset();
    await assert.rejects(
      prepared.runtime.scriptDevelopment.develop(
        fixtureGenerationRequest(prepared.profile.generationProfile),
      ),
      (error) => error?.code === "GENERATION_OPENCODE_STAGE_MANIFEST_INVALID",
    );
    assert.equal(prepared.harness.sessions.size, 0);
    assert.deepEqual(await readdir(prepared.stagingRoot), []);
  });
}

test("stage manifest rehashes immutable config, prompts, seed and Playwright config", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate: async ({ kind, options, result }) => {
      if (kind !== "generation") return result;
      await writeFile(path.join(options.cwd, "opencode.json"), "{}\n", "utf8");
      return result;
    },
  });
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_STAGE_IMMUTABLE_INPUT_CHANGED",
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

for (const immutableJobAsset of [
  "intranet-windows-job-runner.manifest.json",
  "intranet-windows-job-runner.exe",
]) {
  test(`stage manifest rehashes immutable Windows Job Runner asset ${immutableJobAsset}`, async (t) => {
    const prepared = await prepareRuntime(t, {
      mutate: async ({ kind, options, result }) => {
        if (kind !== "generation") return result;
        await writeFile(
          path.join(
            path.dirname(options.env.AIAUTOTEST_MCP_LAUNCHER_PATH),
            immutableJobAsset,
          ),
          "drifted staged Job Runner asset",
          "utf8",
        );
        return result;
      },
    });
    prepared.harness.reset();
    await assert.rejects(
      prepared.runtime.scriptDevelopment.develop(
        fixtureGenerationRequest(prepared.profile.generationProfile),
      ),
      (error) => error?.code === "GENERATION_OPENCODE_STAGE_IMMUTABLE_INPUT_CHANGED",
    );
    assert.equal(prepared.harness.sessions.size, 0);
    assert.deepEqual(await readdir(prepared.stagingRoot), []);
  });
}

test("stage manifest permits only the explicitly enumerated Playwright last-run state", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate: async ({ kind, options, result }) => {
      if (kind !== "generation") return result;
      await writeFile(
        path.join(options.cwd, "test-results", ".last-run.json"),
        JSON.stringify({ status: "passed", failedTests: [] }, null, 2),
        "utf8",
      );
      return result;
    },
  });
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.protocolVersion, "playwright-role-output.v2");
});

test("stage manifest removes Playwright worker artifact directories before the next role", async (t) => {
  let artifactsAbsentBeforeGenerator = false;
  const prepared = await prepareRuntime(t, {
    beforeInvoke: async ({ generationRole, kind, options }) => {
      if (kind !== "generation" || generationRole !== "generator") return;
      artifactsAbsentBeforeGenerator = !fs.existsSync(
        path.join(options.cwd, "test-results", ".playwright-artifacts-0"),
      );
    },
    mutate: async ({ generationRole, kind, options, result }) => {
      if (kind !== "generation" || generationRole !== "planner") return result;
      await mkdir(path.join(options.cwd, "test-results", ".playwright-artifacts-0"));
      return result;
    },
  });
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(artifactsAbsentBeforeGenerator, true);
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
});

test("stage manifest tolerates Playwright winning the empty artifact cleanup race", async (t) => {
  const originalRmdir = fs.promises.rmdir;
  let raceInjected = false;
  t.after(() => {
    fs.promises.rmdir = originalRmdir;
    syncBuiltinESMExports();
  });
  const prepared = await prepareRuntime(t, {
    mutate: async ({ generationRole, kind, options, result }) => {
      if (kind !== "generation" || generationRole !== "planner") return result;
      const artifacts = path.join(options.cwd, "test-results", ".playwright-artifacts-0");
      await mkdir(artifacts);
      fs.promises.rmdir = async (candidate, ...args) => {
        if (!raceInjected && path.resolve(candidate) === path.resolve(artifacts)) {
          raceInjected = true;
          await originalRmdir.call(fs.promises, candidate, ...args);
          const error = new Error("Playwright removed the artifact directory first");
          error.code = "ENOENT";
          throw error;
        }
        return originalRmdir.call(fs.promises, candidate, ...args);
      };
      syncBuiltinESMExports();
      return result;
    },
  });
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.equal(raceInjected, true);
});

for (const unexpectedDirectory of [
  "test-results/seed-Test-group-seed-chromium",
  "test-results/.playwright-artifacts-not-a-worker",
  "test-results/.playwright-artifacts-01",
  "test-results/.playwright-artifacts-1000000",
  "test-results/unreviewed-directory",
]) {
  test(`stage manifest rejects the unapproved result path ${unexpectedDirectory}`, async (t) => {
    const prepared = await prepareRuntime(t, {
      mutate: async ({ generationRole, kind, options, result }) => {
        if (kind !== "generation" || generationRole !== "planner") return result;
        const directory = path.join(options.cwd, ...unexpectedDirectory.split("/"));
        await mkdir(directory);
        if (unexpectedDirectory.includes("seed-Test-group")) {
          await writeFile(path.join(directory, "error-context.md"), "browser launch failed", "utf8");
        }
        return result;
      },
    });
    prepared.harness.reset();
    await assert.rejects(
      prepared.runtime.scriptDevelopment.develop(
        fixtureGenerationRequest(prepared.profile.generationProfile),
      ),
      (error) => error?.code === "GENERATION_OPENCODE_STAGE_MANIFEST_INVALID",
    );
    assert.deepEqual(
      prepared.harness.calls
        .filter(({ kind }) => kind === "generation")
        .map(({ generationRole }) => generationRole),
      ["planner"],
    );
  });
}

test("stage manifest rejects a file named like a Playwright worker artifact directory", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate: async ({ generationRole, kind, options, result }) => {
      if (kind !== "generation" || generationRole !== "planner") return result;
      await writeFile(
        path.join(options.cwd, "test-results", ".playwright-artifacts-0"),
        "not a directory",
        "utf8",
      );
      return result;
    },
  });
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_STAGE_MANIFEST_INVALID",
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner"],
  );
});

test("stage manifest rejects nonempty Playwright worker artifact directories", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate: async ({ generationRole, kind, options, result }) => {
      if (kind !== "generation" || generationRole !== "planner") return result;
      const artifacts = path.join(options.cwd, "test-results", ".playwright-artifacts-0");
      await mkdir(artifacts);
      await writeFile(path.join(artifacts, "unreviewed.trace"), "unreviewed", "utf8");
      return result;
    },
  });
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_STAGE_MANIFEST_INVALID",
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner"],
  );
});

test("stage manifest accepts exactly 64 Playwright worker artifact directories", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate: async ({ generationRole, kind, options, result }) => {
      if (kind !== "generation" || generationRole !== "planner") return result;
      await Promise.all(Array.from({ length: 64 }, (_, index) => (
        mkdir(path.join(options.cwd, "test-results", `.playwright-artifacts-${index}`))
      )));
      return result;
    },
  });
  prepared.harness.reset();
  const output = await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  assert.equal(output.protocolVersion, "playwright-role-output.v2");
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner", "generator", "healer"],
  );
});

test("stage manifest rejects more than 64 Playwright worker artifact directories", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate: async ({ generationRole, kind, options, result }) => {
      if (kind !== "generation" || generationRole !== "planner") return result;
      await Promise.all(Array.from({ length: 65 }, (_, index) => (
        mkdir(path.join(options.cwd, "test-results", `.playwright-artifacts-${index}`))
      )));
      return result;
    },
  });
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_STAGE_MANIFEST_INVALID",
  );
  assert.deepEqual(
    prepared.harness.calls
      .filter(({ kind }) => kind === "generation")
      .map(({ generationRole }) => generationRole),
    ["planner"],
  );
});

test("stage manifest rejects links recursively", async (t) => {
  let linkCreated = false;
  const prepared = await prepareRuntime(t, {
    mutate: async ({ kind, options, result }) => {
      if (kind !== "generation") return result;
      try {
        await symlink(
          path.join(options.cwd, "opencode.json"),
          path.join(options.cwd, "linked-config.json"),
          "file",
        );
        linkCreated = true;
      } catch (error) {
        try {
          await symlink(
            path.join(options.cwd, "test-results"),
            path.join(options.cwd, "linked-results"),
            process.platform === "win32" ? "junction" : "dir",
          );
          linkCreated = true;
        } catch (fallbackError) {
          t.diagnostic(`link setup unavailable: ${error.code || fallbackError.code || fallbackError.message}`);
        }
      }
      return result;
    },
  });
  prepared.harness.reset();
  let observedError = null;
  try {
    await prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    );
  } catch (error) {
    observedError = error;
  }
  if (!linkCreated) {
    return;
  }
  assert.equal(observedError?.code, "GENERATION_OPENCODE_STAGE_MANIFEST_INVALID");
});

for (const failure of [
  {
    name: "decoder",
    expectedCode: "GENERATION_OPENCODE_EVENT_INVALID",
    mutate({ kind, result }) {
      return kind === "generation" ? outputResult(`${result.stdout}not-json\n`) : result;
    },
  },
  {
    name: "export",
    expectedCode: "GENERATION_OPENCODE_EXPORT_FAILED",
    mutate({ kind, result, sessionId }) {
      if (
        kind !== "export"
        || ["ses_fixture_preflight", "ses_fixture_probe", "ses_fixture_probe_resume"].includes(sessionId)
      ) return result;
      const error = new Error("fixture export failed");
      error.code = "PROCESS_EXIT_NONZERO";
      throw error;
    },
  },
  {
    name: "cancellation",
    expectedCode: "GENERATION_CANCELLED",
    mutate({ kind, result }) {
      if (kind !== "generation") return result;
      const error = new Error("fixture cancellation");
      error.code = "PROCESS_ABORTED";
      error.stdout = result.stdout;
      throw error;
    },
  },
]) {
  test(`${failure.name} failure still deletes all collected sessions and the isolated stage`, async (t) => {
    const prepared = await prepareRuntime(t, { mutate: failure.mutate });
    prepared.harness.reset();
    await assert.rejects(
      prepared.runtime.scriptDevelopment.develop(
        fixtureGenerationRequest(prepared.profile.generationProfile),
      ),
      (error) => error?.code === failure.expectedCode,
    );
    assert.equal(prepared.harness.sessions.size, 0);
    assert.deepEqual(await readdir(prepared.stagingRoot), []);
  });
}

test("request abort signal propagates to the parent and child export subprocesses", async (t) => {
  const controller = new AbortController();
  const prepared = await prepareRuntime(t, {
    mutate({ kind, options, result, sessionId }) {
      if (kind !== "export") return result;
      if (["ses_fixture_preflight", "ses_fixture_probe", "ses_fixture_probe_resume"].includes(sessionId)) return result;
      assert.equal(options.signal, controller.signal);
      if (sessionId !== "ses_fixture_generator") return result;
      const error = new Error("fixture export cancellation");
      error.code = "PROCESS_ABORTED";
      throw error;
    },
  });
  prepared.harness.reset();
  const request = fixtureGenerationRequest(prepared.profile.generationProfile);
  request.signal = controller.signal;
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(request),
    (error) => error?.code === "GENERATION_CANCELLED",
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

for (const discoveryFailure of [
  {
    name: "corrupt",
    mutate({ result }) {
      return outputResult("not-json\n");
    },
  },
  {
    name: "failed",
    mutate() {
      const error = new Error("fixture session list failed");
      error.code = "PROCESS_EXIT_NONZERO";
      throw error;
    },
  },
]) {
  test(`${discoveryFailure.name} session discovery fails closed after generation`, async (t) => {
    const prepared = await prepareRuntime(t, {
      mutate(context) {
        if (
          context.kind !== "session-list"
          || !path.basename(context.options.cwd).startsWith("generation-")
        ) return context.result;
        return discoveryFailure.mutate(context);
      },
    });
    prepared.harness.reset();
    await assert.rejects(
      prepared.runtime.scriptDevelopment.develop(
        fixtureGenerationRequest(prepared.profile.generationProfile),
      ),
      (error) => error?.code === "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
    );
    assert.deepEqual(
      prepared.harness.calls.filter(({ kind }) => kind === "delete").map(({ sessionId }) => sessionId),
      ["ses_fixture_healer", "ses_fixture_generator", "ses_fixture_planner"],
    );
    assert.deepEqual([...prepared.harness.sessions], ["ses_fixture_parent"]);
    assert.deepEqual(await readdir(prepared.stagingRoot), []);
  });
}

test("failure to confirm a session deletion overrides success and fails closed", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      return kind === "delete" && sessionId === "ses_fixture_generator"
        ? outputResult("ambiguous cleanup output\n")
        : result;
    },
  });
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => error?.code === "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
  );
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "delete").map(({ sessionId }) => sessionId),
    ["ses_fixture_healer", "ses_fixture_generator", "ses_fixture_planner", "ses_fixture_parent"],
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("cleanup failure is retained as secondary evidence without hiding the generation failure", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, sessionId }) {
      if (kind === "playwright-json-validation") return outputResult("{not-json\n");
      if (kind === "delete" && sessionId === "ses_fixture_generator") {
        return outputResult("ambiguous cleanup output\n");
      }
      return result;
    },
  });
  prepared.harness.reset();
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(
      fixtureGenerationRequest(prepared.profile.generationProfile),
    ),
    (error) => (
      error?.code === "GENERATION_PLAYWRIGHT_JSON_VALIDATION_FAILED"
      && error.details?.secondaryFailureCodes?.includes(
        "GENERATION_OPENCODE_SESSION_CLEANUP_FAILED",
      )
    ),
  );
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("cancellation before first stdout recovers the exact titled stage session and deletes it", async (t) => {
  const prepared = await prepareRuntime(t, {
    beforeInvoke({ kind }) {
      if (kind !== "generation") return;
      const error = new Error("fixture cancellation before stdout");
      error.code = "PROCESS_ABORTED";
      error.stdout = "";
      throw error;
    },
  });
  prepared.harness.reset();
  const request = fixtureGenerationRequest(prepared.profile.generationProfile);
  await assert.rejects(
    prepared.runtime.scriptDevelopment.develop(request),
    (error) => error?.code === "GENERATION_CANCELLED",
  );

  const runCall = prepared.harness.calls.find(({ kind }) => kind === "generation");
  const titleIndex = runCall.options.args.indexOf("--title");
  assert.notEqual(titleIndex, -1);
  const title = runCall.options.args[titleIndex + 1];
  assert.match(title, /^aiautotest-[a-f0-9]{48}$/);
  assert.doesNotMatch(title, /AUT-000001|GEN-RUNTIME|Neutral behavior/);
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "session-list").map(({ options }) => options.args),
    [["--pure", "session", "list", "--format", "json"]],
  );
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "delete").map(({ sessionId }) => sessionId),
    ["ses_fixture_parent"],
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

test("session discovery ignores roots outside the stage and deletes every root bound to the stage", async (t) => {
  const prepared = await prepareRuntime(t, {
    mutate({ kind, result, options }) {
      if (kind !== "session-list") return result;
      const entries = JSON.parse(result.stdout);
      const exact = entries.find(({ id }) => id === "ses_fixture_parent");
      if (!exact) return result;
      entries.push(
        { ...exact, id: "ses_fixture_wrong_directory", directory: path.dirname(options.cwd) },
        { ...exact, id: "ses_fixture_wrong_title", title: `${exact.title}-other` },
      );
      return outputResult(`${JSON.stringify(entries)}\n`);
    },
  });
  prepared.harness.reset();
  await prepared.runtime.scriptDevelopment.develop(
    fixtureGenerationRequest(prepared.profile.generationProfile),
  );
  const deleted = prepared.harness.calls
    .filter(({ kind }) => kind === "delete")
    .map(({ sessionId }) => sessionId);
  assert.equal(deleted.includes("ses_fixture_wrong_directory"), false);
  assert.equal(deleted.includes("ses_fixture_wrong_title"), true);
  assert.equal(deleted.includes("ses_fixture_parent"), true);
});

test("a legacy healing hint cannot change the unconditional three-role initial chain", async (t) => {
  const prepared = await prepareRuntime(t);
  prepared.harness.reset();
  const request = fixtureGenerationRequest(prepared.profile.generationProfile);
  request.frozenInput.task.healingRequested = true;
  request.inputDigest = digest(request.frozenInput);
  const output = await prepared.runtime.scriptDevelopment.develop(request);

  assert.deepEqual(output.roles.map(({ role }) => role), ["planner", "generator", "healer"]);
  assert.deepEqual(output.logSummary.map(({ role }) => role), ["planner", "generator", "healer"]);
  assert.deepEqual(
    prepared.harness.calls.filter(({ kind }) => kind === "export").map(({ sessionId }) => sessionId),
    ["ses_fixture_planner", "ses_fixture_generator", "ses_fixture_healer", "ses_fixture_parent"],
  );
  assert.equal(prepared.harness.sessions.size, 0);
  assert.deepEqual(await readdir(prepared.stagingRoot), []);
});

async function rebindIsolatedFixtureAssets(workspaceRoot) {
  const manifestPath = path.join(
    workspaceRoot,
    "config",
    "intranet-opencode-supported-combinations.json",
  );
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const combination = structuredClone(manifest.combinations[0]);
  const templatePath = path.join(
    workspaceRoot,
    "config",
    "intranet-opencode",
    "opencode.json.template",
  );
  const template = JSON.parse(await readFile(templatePath, "utf8"));
  const roleContracts = [
    {
      promptName: "playwright-test-planner.md",
      requiredTools: ["planner_setup_page", "planner_save_plan"],
      role: "playwright-test-planner",
    },
    {
      promptName: "playwright-test-generator.md",
      requiredTools: ["generator_setup_page", "generator_read_log", "generator_write_test"],
      role: "playwright-test-generator",
    },
    {
      promptName: "playwright-test-healer.md",
      requiredTools: ["test_run"],
      role: "playwright-test-healer",
    },
  ];
  const roleDigestInput = [];
  const agentToolDigestInput = [];
  for (const contract of roleContracts) {
    const agent = template.agent[contract.role];
    const configuredTools = Object.entries(agent.tools)
      .filter(([name, enabled]) => name !== "*" && enabled === true)
      .map(([name]) => name);
    const allowedTools = configuredTools
      .map((name) => String(name).replaceAll("*", "_"))
      .sort();
    const promptPath = `config/intranet-opencode/prompts/${contract.promptName}`;
    const prompt = (await readFile(path.join(workspaceRoot, ...promptPath.split("/")), "utf8"))
      .replace(/\r\n?/gu, "\n");
    roleDigestInput.push({
      allowedTools,
      promptDigest: rawDigest(prompt),
      promptPath,
      requiredTools: contract.requiredTools.map((suffix) => `playwright-test_${suffix}`),
      role: contract.role,
    });
    agentToolDigestInput.push({ role: contract.role, tools: configuredTools });
  }
  const stagedTemplate = structuredClone(template);
  stagedTemplate.default_agent = "intranet-script-core-orchestrator";
  const configContent = `${JSON.stringify(stagedTemplate, null, 2)}\n`;
  const launcherContent = await readFile(
    path.join(workspaceRoot, "config", "intranet-opencode", "bin", "playwright-mcp-launcher.mjs"),
    "utf8",
  );
  const dataLoaderContent = await readFile(
    path.join(workspaceRoot, "src", "data", "testData.ts"),
    "utf8",
  );
  Object.assign(combination, {
    agentToolContractDigest: digest(agentToolDigestInput),
    agentToolContractVersion: "playwright-1.61.0-opencode-governed-v2",
    configDigest: rawDigest(configContent),
    dataLoaderDigest: rawDigest(dataLoaderContent),
    mcpLauncherDigest: rawDigest(launcherContent),
    promptPolicyVersion: "target-independent-official-v8",
    promptSetDigest: digest(roleDigestInput.map(({ role, promptPath, promptDigest }) => ({
      role,
      promptPath,
      promptDigest,
    }))),
    roleContractDigest: digest(roleDigestInput),
    roleContractVersion: "playwright-1.61.0-official-pgh-v6",
  });
  const reboundManifest = {
    ...manifest,
    combinations: [combination],
  };
  await writeFile(manifestPath, `${JSON.stringify(reboundManifest, null, 2)}\n`, "utf8");
  return combination;
}

async function prepareRuntime(t, {
  profile,
  envOverrides = {},
  beforeInvoke,
  beforeRuntime,
  fakeOpenCodeVersion = "1.18.9",
  getWindowsBuild,
  isProcessAlive,
  isolateWorkspace = false,
  mutate,
  now,
  rebindIsolatedAssets = false,
  runPreflight = true,
  simpleRuntime = false,
  useDefaultCliProbe = false,
  useCoreOnboarding = false,
  wrapEnv = (value) => value,
} = {}) {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "intranet-opencode-runtime-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const profileRoot = path.join(temporaryRoot, "generation-seal");
  let profilePath = path.join(profileRoot, "generation-profile.json");
  const cliPath = path.join(temporaryRoot, "opencode-fixture.mjs");
  const nodeModulesRoot = path.join(temporaryRoot, "dependencies", "node_modules");
  const playwrightPackageRoot = path.join(nodeModulesRoot, "@playwright", "test");
  const playwrightRuntimeRoot = path.join(nodeModulesRoot, "playwright");
  const playwrightSpecParserPath = path.join(playwrightRuntimeRoot, "lib", "transform", "babelBundle.js");
  const playwrightCliPath = path.join(playwrightPackageRoot, "cli.js");
  const stagingRoot = path.join(temporaryRoot, "staging");
  const runtimeWorkspaceRoot = isolateWorkspace
    ? path.join(temporaryRoot, "workspace")
    : root;
  if (isolateWorkspace) {
    await mkdir(path.join(runtimeWorkspaceRoot, "config"), { recursive: true });
    await mkdir(path.join(runtimeWorkspaceRoot, "src", "data"), { recursive: true });
    await cp(
      path.join(root, "config", "intranet-opencode"),
      path.join(runtimeWorkspaceRoot, "config", "intranet-opencode"),
      { recursive: true },
    );
    await copyFile(
      path.join(root, "config", "intranet-opencode-supported-combinations.json"),
      path.join(runtimeWorkspaceRoot, "config", "intranet-opencode-supported-combinations.json"),
    );
    await copyFile(
      path.join(root, "src", "data", "testData.ts"),
      path.join(runtimeWorkspaceRoot, "src", "data", "testData.ts"),
    );
  }
  if (rebindIsolatedAssets && !isolateWorkspace) {
    throw new TypeError("isolated asset rebind requires an isolated workspace");
  }
  const isolatedSupportedCombination = rebindIsolatedAssets
    ? await rebindIsolatedFixtureAssets(runtimeWorkspaceRoot)
    : null;
  let resolvedProfile = simpleRuntime
    ? null
    : (typeof profile === "function"
      ? await profile({ temporaryRoot })
      : (profile || await createFixtureProfileConfigurationV2({ temporaryRoot })));
  const resolvedEnvOverrides = typeof envOverrides === "function"
    ? await envOverrides({ temporaryRoot, profile: resolvedProfile })
    : envOverrides;
  await mkdir(profileRoot, { recursive: true });
  const fixtureReceiptsRoot = path.join(temporaryRoot, "receipts");
  try {
    await rename(fixtureReceiptsRoot, path.join(profileRoot, "receipts"));
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  await copyFile(fakeCli, cliPath);
  await mkdir(playwrightPackageRoot, { recursive: true });
  await mkdir(path.dirname(playwrightSpecParserPath), { recursive: true });
  await writeFile(playwrightCliPath, "fixture playwright cli", "utf8");
  await writeFile(
    path.join(playwrightPackageRoot, "package.json"),
    `${JSON.stringify({
      name: "@playwright/test",
      version: "1.61.0",
      main: "index.js",
      dependencies: { playwright: "1.61.0" },
    }, null, 2)}\n`,
    "utf8",
  );
  await writeFile(path.join(playwrightPackageRoot, "index.js"), "module.exports = {};\n", "utf8");
  await writeFile(
    path.join(playwrightRuntimeRoot, "package.json"),
    `${JSON.stringify({
      name: "playwright",
      version: "1.61.0",
      exports: {
        "./lib/transform/babelBundle": "./lib/transform/babelBundle.js",
      },
    }, null, 2)}\n`,
    "utf8",
  );
  await copyFile(playwrightSpecParserSourcePath, playwrightSpecParserPath);
  const env = {
    ...process.env,
    INTRANET_OPENCODE_STAGING_ROOT: stagingRoot,
    OPENCODE_CLI_PATH: cliPath,
    AIAUTOTEST_NODE_PATH: process.execPath,
    AIAUTOTEST_PLAYWRIGHT_CLI_PATH: playwrightCliPath,
    ...(simpleRuntime ? {
      OPENCODE_MODEL: "fixture-provider/fixture-model",
      OPENCODE_VARIANT: "max",
    } : {
      INTRANET_GENERATION_PROFILE_PATH: profilePath,
      FIXTURE_BASE_URL: "http://127.0.0.1:4173",
      FIXTURE_MODEL_ENDPOINT_HOST: "model-gateway.fixture.internal",
      FIXTURE_TARGET_HOST_APPROVAL: "exact:fixture.internal",
      INTRANET_BINDING_MAC_KEY: "fixture binding mac key with at least 32 bytes 0001",
      INTRANET_RELEASE_DIGEST: "a".repeat(64),
      OPENCODE_AUTH_CONTENT: '{"fixture-provider":{"type":"api","key":"provider-secret"}}',
    }),
  };
  applyFixtureEnvironmentOverrides(env, resolvedEnvOverrides);
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete env[key];
  }
  if (simpleRuntime) {
    profilePath = null;
  } else if (useCoreOnboarding) {
    const inputFile = path.join(temporaryRoot, "onboarding-input.json");
    const {
      digest: _generationDigest,
      reviewStatus: _generationReview,
      ...generationProfileInput
    } = resolvedProfile.generationProfile;
    const {
      digest: _targetDigest,
      isolationContractAttestation: _attestation,
      modelEndpointReceipt: _endpointReceipt,
      networkReceipt: _networkReceipt,
      reviewStatus: _targetReview,
      secretIsolationReceipt: _secretReceipt,
      seedBundle: _seedBundle,
      ...targetBindingInput
    } = resolvedProfile.targetBinding;
    await writeFile(inputFile, `${JSON.stringify({
      schemaVersion: "intranet-generation-onboarding-input.v2",
      provider: resolvedProfile.provider,
      model: resolvedProfile.model,
      generationProfile: generationProfileInput,
      targetBinding: targetBindingInput,
    }, null, 2)}\n`, "utf8");
    const planned = await planGenerationOnboarding({
      releaseRoot: root,
      releaseDigest: env.INTRANET_RELEASE_DIGEST,
      inputFile,
      outputRoot: path.join(temporaryRoot, "onboarding-plans"),
    });
    const sealed = await sealGenerationOnboarding({
      releaseRoot: root,
      releaseDigest: env.INTRANET_RELEASE_DIGEST,
      planFile: planned.planPath,
      confirmReviewDigest: planned.reviewDigest,
      outputRoot: path.join(temporaryRoot, "onboarding-seals"),
      env,
    });
    profilePath = sealed.profilePath;
    env.INTRANET_GENERATION_PROFILE_PATH = profilePath;
    resolvedProfile = JSON.parse(await readFile(profilePath, "utf8"));
  } else {
    await authorRuntimeGenerationSealFixture({
      env,
      profile: resolvedProfile,
      profileRoot,
      toolchain: isolatedSupportedCombination || supportedCombination,
    });
  }
  await mkdir(stagingRoot, { recursive: true });
  if (typeof beforeRuntime === "function") {
    await beforeRuntime({
      env,
      profile: resolvedProfile,
      stagingRoot,
      temporaryRoot,
      workspaceRoot: runtimeWorkspaceRoot,
    });
  }
  const harness = createFakeHarness({ beforeInvoke, fakeOpenCodeVersion, playwrightCliPath, mutate });
  const runtimeEnv = wrapEnv(env);
  const runtime = await createInstalledOpenCodeRuntime({
    workspaceRoot: runtimeWorkspaceRoot,
    env: runtimeEnv,
    ...(now ? { now } : {}),
    ...(isProcessAlive ? { isProcessAlive } : {}),
    ...(getWindowsBuild ? { getWindowsBuild } : {}),
    ...(simpleRuntime && !useDefaultCliProbe ? {
      async probeCliIdentity() {
        const source = await readFile(cliPath);
        const payload = { bytes: source.length, sha256: rawDigest(source) };
        return {
          commandPath: path.resolve(cliPath),
          ...payload,
          identityDigest: digest(payload),
        };
      },
    } : {}),
    runProcess: harness.runProcess,
  });
  if (runPreflight && typeof runtime.scriptDevelopment.preflight === "function") {
    await runtime.scriptDevelopment.preflight();
  }
  if (simpleRuntime) {
    resolvedProfile = { generationProfile: runtime.generationProfiles[0] };
  }
  if (resolvedProfile.generationProfile) {
    fixtureRuntimeByGenerationProfile.set(resolvedProfile.generationProfile, runtime);
  }
  return {
    cliPath,
    env: runtimeEnv,
    harness,
    nodeModulesRoot,
    playwrightCliPath,
    profile: resolvedProfile,
    profilePath,
    runtime,
    stagingRoot,
    temporaryRoot,
    workspaceRoot: runtimeWorkspaceRoot,
  };
}

async function authorRuntimeGenerationSealFixture({
  env,
  profile,
  profileRoot,
  toolchain = supportedCombination,
}) {
  await mkdir(profileRoot, { recursive: true });
  if (profile?.schemaVersion !== "intranet-generation-profile.v3") {
    await writeFile(
      path.join(profileRoot, "generation-profile.json"),
      `${JSON.stringify(profile, null, 2)}\n`,
      "utf8",
    );
    return;
  }

  const {
    digest: _targetBindingDigest,
    isolationContractAttestation: _isolationContractAttestation,
    modelEndpointReceipt: _modelEndpointReceipt,
    networkReceipt: _networkReceipt,
    secretIsolationReceipt: _secretIsolationReceipt,
    ...targetPolicy
  } = profile.targetBinding;
  const targetPolicyDigest = fixtureTargetPolicyDigest({
    generationProfileDigest: profile.generationProfile.digest,
    targetPolicy,
  });
  const bindingKey = String(env[profile.targetBinding.bindingMacKeyRef] || "");
  const referencedValue = (reference) => reference === null
    ? null
    : String(env[reference] || "");
  let caIdentity = null;
  const caReference = profile.targetBinding.modelTransport.nodeExtraCaCertRef;
  if (caReference !== null) {
    try {
      const caBytes = await readFile(referencedValue(caReference));
      caIdentity = { bytes: caBytes.length, sha256: rawDigest(caBytes) };
    } catch {
      caIdentity = null;
    }
  }
  const valueMac = (label, value) => value === null
    ? null
    : fixtureCapabilityValueMac(bindingKey, label, value);
  const hostnameApproval = profile.targetBinding.targetClass === "reviewed-intranet"
    ? fixtureHostnameApprovalBinding(
      bindingKey,
      referencedValue(profile.targetBinding.hostnameApprovalRef),
      referencedValue(profile.targetBinding.baseUrlRef),
    )
    : null;
  const sealedToolchain = structuredClone(toolchain);
  const controlDeclarations = {
    filesystemBoundary: "runtime-stage-contract-reviewed",
    networkBoundary: "deployment-policy-contract-reviewed",
    childEnvironment: "allowlist-contract-reviewed",
    targetSecrets: "out-of-band-contract-reviewed",
  };
  const {
    reviewStatus: _targetReviewStatus,
    seedBundle: _targetSeedBundle,
    ...planTargetBinding
  } = targetPolicy;
  const {
    digest: _generationProfileDigest,
    reviewStatus: _generationReviewStatus,
    ...planGenerationProfile
  } = profile.generationProfile;
  const reviewDigest = digest({
    schemaVersion: "intranet-generation-onboarding-plan.v2",
    assuranceClass: "operator-reviewed-contract",
    controlDeclarations,
    releaseDigest: env.INTRANET_RELEASE_DIGEST,
    provider: profile.provider,
    model: profile.model,
    generationProfile: planGenerationProfile,
    targetBinding: planTargetBinding,
    seedBundle: profile.targetBinding.seedBundle,
    toolchain: sealedToolchain,
    generationProfileDigest: profile.generationProfile.digest,
    targetPolicyDigest,
  });
  const attestationPayload = {
    schemaVersion: "intranet-execution-isolation-contract-attestation.v1",
    assuranceClass: "operator-reviewed-contract",
    releaseDigest: env.INTRANET_RELEASE_DIGEST,
    planReviewDigest: reviewDigest,
    generationProfileDigest: profile.generationProfile.digest,
    targetPolicyDigest,
    toolchain,
    controlDeclarations,
    capabilityBindings: {
      baseUrlMac: valueMac("baseUrl", referencedValue(profile.targetBinding.baseUrlRef)),
      hostnameApprovalMac: hostnameApproval?.valueMac ?? null,
      modelEndpointHostMac: valueMac(
        "modelEndpointHost",
        referencedValue(profile.targetBinding.modelTransport.endpointHostRef),
      ),
      gatewayUrlMac: valueMac(
        "modelGatewayUrl",
        referencedValue(profile.targetBinding.modelTransport.gatewayUrlRef),
      ),
      httpProxyMac: valueMac(
        "modelHttpProxy",
        referencedValue(profile.targetBinding.modelTransport.httpProxyRef),
      ),
      httpsProxyMac: valueMac(
        "modelHttpsProxy",
        referencedValue(profile.targetBinding.modelTransport.httpsProxyRef),
      ),
      noProxyMac: valueMac(
        "modelNoProxy",
        referencedValue(profile.targetBinding.modelTransport.noProxyRef),
      ),
      nodeExtraCaCertIdentityMac: valueMac("nodeExtraCaCertIdentity", caIdentity),
      browserProxyMac: valueMac(
        "browserProxy",
        referencedValue(profile.targetBinding.browserTransport.proxyRef),
      ),
      opencodeAuthContentMac: valueMac("opencodeAuthContent", String(env.OPENCODE_AUTH_CONTENT || "")),
    },
    policyRefs: {
      networkPolicyRef: structuredClone(profile.targetBinding.networkPolicyRef),
      modelEndpointPolicyRef: structuredClone(profile.targetBinding.modelEndpointPolicyRef),
    },
    review: { confirmedReviewDigest: reviewDigest },
  };
  const attestationSignedPayload = {
    ...attestationPayload,
    payloadDigest: digest(attestationPayload),
  };
  const attestation = {
    ...attestationSignedPayload,
    payloadMac: createHmac("sha256", bindingKey).update(canonicalJson({
      schemaVersion: "intranet-execution-isolation-contract-attestation-mac.v1",
      purpose: "isolationContractAttestation",
      payload: attestationSignedPayload,
    })).digest("hex"),
  };
  const attestationSource = `${JSON.stringify(attestation, null, 2)}\n`;
  const attestationReference = {
    path: "receipts/isolation-contract-attestation.json",
    sha256: rawDigest(attestationSource),
  };
  await mkdir(path.join(profileRoot, "receipts"), { recursive: true });
  await writeFile(
    path.join(profileRoot, ...attestationReference.path.split("/")),
    attestationSource,
    "utf8",
  );
  profile.targetBinding.isolationContractAttestation = attestationReference;
  profile.targetBinding.digest = digest(withoutDigest(profile.targetBinding));

  const profileSource = `${JSON.stringify(profile, null, 2)}\n`;
  await writeFile(path.join(profileRoot, "generation-profile.json"), profileSource, "utf8");
  const sealPayload = {
    schemaVersion: "intranet-generation-onboarding-seal.v2",
    releaseDigest: env.INTRANET_RELEASE_DIGEST,
    reviewDigest,
    generationProfileDigest: profile.generationProfile.digest,
    targetPolicyDigest,
    profile: { path: "generation-profile.json", sha256: rawDigest(profileSource) },
    receipts: {
      isolationContractAttestation: attestationReference,
      modelEndpoint: structuredClone(profile.targetBinding.modelEndpointReceipt),
      networkPolicy: structuredClone(profile.targetBinding.networkReceipt),
      secretIsolation: structuredClone(profile.targetBinding.secretIsolationReceipt),
    },
  };
  const sealSignedPayload = { ...sealPayload, digest: digest(sealPayload) };
  const sealManifest = {
    ...sealSignedPayload,
    payloadMac: createHmac("sha256", bindingKey).update(canonicalJson({
      schemaVersion: "intranet-generation-onboarding-seal-mac.v1",
      purpose: "generationOnboardingSeal",
      payload: sealSignedPayload,
    })).digest("hex"),
  };
  await writeFile(
    path.join(profileRoot, "seal-manifest.json"),
    `${JSON.stringify(sealManifest, null, 2)}\n`,
    "utf8",
  );
}

async function createWindowsNpmOpenCodeFixture(temporaryRoot, {
  hardlinkNativeExecutable = false,
  unrelatedHardlinkNativeExecutable = false,
  shimSource = [
    "@ECHO off",
    "GOTO start",
    ":find_dp0",
    "SET dp0=%~dp0",
    "EXIT /b",
    ":start",
    "SETLOCAL",
    "CALL :find_dp0",
    '"%dp0%\\node_modules\\opencode-ai\\bin\\opencode.exe"   %*',
    "",
  ].join("\r\n"),
} = {}) {
  const npmRoot = path.join(temporaryRoot, "npm");
  const packageRoot = path.join(npmRoot, "node_modules", "opencode-ai");
  const shimPath = path.join(npmRoot, "opencode.cmd");
  const nativeCliPath = path.join(packageRoot, "bin", "opencode.exe");
  const platformPackageName = `opencode-windows-${process.arch}`;
  const platformPackageRoot = path.join(packageRoot, "node_modules", platformPackageName);
  const platformNativeCliPath = path.join(platformPackageRoot, "bin", "opencode.exe");
  await mkdir(path.dirname(nativeCliPath), { recursive: true });
  await writeFile(
    path.join(packageRoot, "package.json"),
    `${JSON.stringify({
      name: "opencode-ai",
      version: "1.18.9",
      bin: { opencode: "./bin/opencode.exe" },
      optionalDependencies: hardlinkNativeExecutable
        ? { [platformPackageName]: "1.18.9" }
        : {},
    }, null, 2)}\n`,
    "utf8",
  );
  if (hardlinkNativeExecutable) {
    await mkdir(path.dirname(platformNativeCliPath), { recursive: true });
    await writeFile(
      path.join(platformPackageRoot, "package.json"),
      `${JSON.stringify({
        name: platformPackageName,
        version: "1.18.9",
        os: ["win32"],
        cpu: [process.arch],
      }, null, 2)}\n`,
      "utf8",
    );
    await writeFile(platformNativeCliPath, "fixture native OpenCode executable", "utf8");
    await link(platformNativeCliPath, nativeCliPath);
  } else if (unrelatedHardlinkNativeExecutable) {
    const unrelatedSourcePath = path.join(temporaryRoot, "unrelated-opencode.exe");
    await writeFile(unrelatedSourcePath, "fixture native OpenCode executable", "utf8");
    await link(unrelatedSourcePath, nativeCliPath);
  } else {
    await writeFile(nativeCliPath, "fixture native OpenCode executable", "utf8");
  }
  await writeFile(shimPath, shimSource, "utf8");
  return {
    nativeCliPath,
    npmRoot,
    packageRoot,
    platformNativeCliPath,
    shimPath,
  };
}

function createFakeHarness({ beforeInvoke, fakeOpenCodeVersion, playwrightCliPath, mutate }) {
  const calls = [];
  const sessions = new Set();
  const sessionParents = new Map();
  const rootSessions = new Map();
  let generationContract = null;
  let generationRequest = null;
  const runProcess = async (options) => {
    const kind = invocationKind(options, playwrightCliPath);
    const generationRole = kind === "generation" ? generationRoleForInvocation(options) : null;
    const sessionId = kind === "delete"
      ? options.args[3]
      : kind === "export"
        ? options.args[2]
        : null;
    const call = {
      kind,
      options: {
        ...options,
        args: [...options.args],
        env: { ...options.env },
      },
      generationRole,
      sessionId,
    };
    calls.push(call);
    if (kind === "preflight" || kind === "generation") {
      const titleIndex = options.args.indexOf("--title");
      const id = kind === "preflight" ? "ses_fixture_preflight" : "ses_fixture_parent";
      if (!rootSessions.has(id) || titleIndex !== -1) {
        rootSessions.set(id, {
          id,
          title: titleIndex === -1 ? "" : options.args[titleIndex + 1],
          updated: 2,
          created: 1,
          projectId: "fixture-project",
          directory: options.cwd,
        });
      }
      sessions.add(id);
      if (kind === "generation") {
        if (generationRole) {
          generationContract = mergeFixtureGenerationContract({
            current: generationContract,
            prompt: options.stdin,
          });
          generationRequest ||= fixtureRequestFromRolePrompt(options.stdin);
        } else {
          generationContract = parsePrefixedFixtureJson(options.stdin, "COMMAND_CONTRACT_JSON:");
          generationRequest = parsePrefixedFixtureJson(options.stdin, "FROZEN_GENERATION_REQUEST_JSON:");
        }
      }
    }
    if (typeof beforeInvoke === "function") {
      await beforeInvoke({ generationRole, kind, options, sessionId });
    }
    let result;
    if (kind === "node-version") {
      result = outputResult(`v${process.versions.node}\n`);
    } else if (kind === "playwright-version") {
      result = outputResult("Version 1.61.0\n");
    } else if (kind === "playwright-list") {
      const listedSeed = path.posix.basename(generationContract?.seedFile || "tests/seed.spec.ts");
      const listedSpec = path.posix.basename(generationContract?.specFile || "tests/generated/AUT-000001.spec.ts");
      result = outputResult([
        "Listing tests:",
        `  [chromium] › ${listedSeed}:4:3 › Test group › seed`,
        `  [chromium] › generated/${listedSpec}:6:3 › frozen neutral behavior neutral`,
        "Total: 2 tests in 2 files",
        "",
      ].join("\n"));
    } else if (kind === "playwright-json-validation") {
      result = outputResult(`${JSON.stringify(await fixturePlaywrightJsonReport({
        generationContract,
        generationRequest,
        options,
      }))}\n`);
    } else if (kind === "session-list") {
      result = outputResult(`${JSON.stringify([...rootSessions.values()])}\n`);
    } else {
      result = await executeFakeCli({
        ...options,
        env: {
          ...options.env,
          AIAUTOTEST_FIXTURE_OPENCODE_VERSION: fakeOpenCodeVersion,
          ...(kind === "export" && generationContract
            ? { AIAUTOTEST_FIXTURE_CONTRACT_JSON: JSON.stringify(generationContract) }
            : {}),
        },
      });
    }
    if (kind === "preflight" || kind === "generation") {
      collectSessions(result.stdout, sessions, sessionParents);
    }
    if (typeof mutate === "function") {
      result = await mutate({ generationRole, kind, options, result, sessionId }) || result;
    }
    if (kind === "preflight" || kind === "generation") {
      collectSessions(result.stdout, sessions, sessionParents);
    }
    if (kind === "playwright-json-validation" && options.env.PLAYWRIGHT_JSON_OUTPUT_FILE) {
      await mkdir(path.dirname(options.env.PLAYWRIGHT_JSON_OUTPUT_FILE), { recursive: true });
      await writeFile(
        options.env.PLAYWRIGHT_JSON_OUTPUT_FILE,
        String(result.reportFileContent ?? result.stdout ?? ""),
        "utf8",
      );
    }
    if (
      kind === "delete"
      && new RegExp(`Session ${escapeRegExp(sessionId)} deleted`, "i").test(result.stdout)
    ) {
      const removeSessionTree = (parentId) => {
        for (const [childId, recordedParentId] of [...sessionParents.entries()]) {
          if (recordedParentId !== parentId) continue;
          removeSessionTree(childId);
          sessionParents.delete(childId);
        }
        sessions.delete(parentId);
      };
      removeSessionTree(sessionId);
      rootSessions.delete(sessionId);
    }
    return result;
  };
  return {
    calls,
    sessions,
    runProcess,
    reset() {
      calls.length = 0;
      sessions.clear();
      sessionParents.clear();
      rootSessions.clear();
      generationContract = null;
      generationRequest = null;
    },
  };
}

function applyFixtureEnvironmentOverrides(environment, overrides) {
  for (const [key, value] of Object.entries(overrides)) {
    if (process.platform === "win32") {
      for (const existingKey of Object.keys(environment)) {
        if (existingKey.toUpperCase() === key.toUpperCase()) delete environment[existingKey];
      }
    }
    environment[key] = value;
  }
}

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, reject, resolve };
}

function parsePrefixedFixtureJson(stdin, prefix) {
  const line = String(stdin || "").split(/\r?\n/).find((value) => value.startsWith(prefix));
  if (!line) throw new Error(`missing ${prefix}`);
  return JSON.parse(line.slice(prefix.length));
}

function generationRoleForInvocation(options) {
  const commandIndex = options.args.indexOf("--command");
  const command = commandIndex === -1 ? "" : options.args[commandIndex + 1];
  return {
    "intranet-playwright-plan": "planner",
    "intranet-playwright-generate": "generator",
    "intranet-playwright-heal": "healer",
  }[command] || null;
}

function mergeFixtureGenerationContract({ current, prompt }) {
  const source = String(prompt || "");
  const match = (pattern) => source.match(pattern)?.[1];
  return {
    ...(current || {}),
    ...(match(/\bseedFile \"([^\"]+)\"/) ? { seedFile: match(/\bseedFile \"([^\"]+)\"/) } : {}),
    ...(match(/\"(plans\/[^\"]+\.plan\.md)\"/) ? { planFile: match(/\"(plans\/[^\"]+\.plan\.md)\"/) } : {}),
    ...(match(/\"(tests\/generated\/[^\"]+\.spec\.ts)\"/) ? { specFile: match(/\"(tests\/generated\/[^\"]+\.spec\.ts)\"/) } : {}),
  };
}

function fixtureRequestFromRolePrompt(prompt) {
  const marker = "GOVERNED_INPUT_JSON:";
  const index = String(prompt || "").lastIndexOf(marker);
  if (index === -1) return null;
  try {
    return { frozenInput: JSON.parse(String(prompt).slice(index + marker.length).trim()) };
  } catch {
    return null;
  }
}

function executeFakeCli(options) {
  return executeLocalCommand({
    ...options,
    command: process.execPath,
    args: [fakeCli, ...options.args],
  });
}

function executeLocalCommand(options) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      options.command,
      options.args,
      {
        cwd: options.cwd,
        env: { ...process.env, ...options.env },
        timeout: options.timeoutMs,
        windowsHide: true,
        maxBuffer: Math.max(options.maxStdoutBytes || 1024 * 1024, options.maxStderrBytes || 1024 * 1024),
      },
      (error, stdout, stderr) => {
        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          reject(error);
          return;
        }
        resolve({
          exitCode: 0,
          exitSignal: null,
          stdout,
          stderr,
          stdoutBytes: Buffer.byteLength(stdout),
          stderrBytes: Buffer.byteLength(stderr),
        });
      },
    );
    if (options.stdin === undefined) child.stdin.end();
    else child.stdin.end(options.stdin, "utf8");
  });
}

function fixtureWindowsBootstrapEnvironment() {
  if (process.platform !== "win32") return {};
  const selected = {};
  for (const canonicalName of ["ComSpec", "PATH", "PATHEXT", "SystemRoot", "TEMP", "TMP", "WINDIR"]) {
    const actualName = Object.keys(process.env).find(
      (name) => name.toUpperCase() === canonicalName.toUpperCase(),
    );
    const value = actualName ? process.env[actualName] : undefined;
    if (typeof value === "string" && value) selected[canonicalName] = value;
  }
  return selected;
}

function invocationKind(options, playwrightCliPath) {
  const args = options.args;
  if (options.command === process.execPath && args.length === 1 && args[0] === "--version") {
    return "node-version";
  }
  if (
    options.command === process.execPath
    && args.length === 2
    && args[0] === playwrightCliPath
    && args[1] === "--version"
  ) return "playwright-version";
  if (
    options.command === process.execPath
    && args.length === 5
    && args[0] === playwrightCliPath
    && args[1] === "test"
    && args[2] === "--list"
    && args[3] === "--config"
    && args[4] === "playwright.config.ts"
  ) return "playwright-list";
  if (
    options.command === process.execPath
    && args.length === 11
    && args[0] === playwrightCliPath
    && args[1] === "test"
    && args[3] === "--project"
    && args[4] === "chromium"
    && args[5] === "--workers"
    && args[6] === "1"
    && args[7] === "--config"
    && args[8] === "playwright.config.ts"
    && args[9] === "--reporter"
    && args[10] === "json"
  ) return "playwright-json-validation";
  if (args[0] === "--version") return "cli-version";
  if (args[0] === "--pure" && args[1] === "debug") return "debug-config";
  if (args[0] === "--pure" && args[1] === "models") return "models";
  if (args[0] === "--pure" && args[1] === "mcp") return "mcp";
  if (args[0] === "--pure" && args[1] === "export") return "export";
  if (args[0] === "--pure" && args[1] === "session" && args[2] === "list") return "session-list";
  if (args[0] === "--pure" && args[1] === "session" && args[2] === "delete") return "delete";
  if (args[0] === "--pure" && args[1] === "run") {
    const commandIndex = args.indexOf("--command");
    return args[commandIndex + 1] === "intranet-opencode-capability-probe"
      ? "preflight"
      : "generation";
  }
  return "unknown";
}

function isStrictlyInside(rootPath, candidatePath) {
  if (!path.isAbsolute(String(candidatePath || ""))) return false;
  const relative = path.relative(path.resolve(rootPath), path.resolve(candidatePath));
  return Boolean(relative)
    && relative !== ".."
    && !relative.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relative);
}

function collectSessions(stdout, sessions, sessionParents) {
  for (const event of parseEvents(stdout)) {
    if (/^ses_/.test(String(event.sessionID || ""))) sessions.add(event.sessionID);
    const child = event.part?.state?.metadata?.sessionId;
    const parent = event.part?.state?.metadata?.parentSessionId;
    if (/^ses_/.test(String(child || ""))) {
      sessions.add(child);
      if (/^ses_/.test(String(parent || ""))) sessionParents.set(child, parent);
    }
  }
}

function officialFixturePlanInput() {
  return {
    name: "Neutral behavior plan",
    fileName: "plans/AUT-000001.plan.md",
    overview: "One governed Playwright scenario generated from the frozen AutomationTask.",
    suites: [{
      name: "Neutral behavior",
      seedFile: "tests/seed.spec.ts",
      tests: [{
        name: "Neutral behavior",
        file: "tests/generated/AUT-000001.spec.ts",
        steps: [
          {
            perform: "Navigate through the governed seed setup.",
            expect: ["The reviewed neutral behavior is available."],
          },
          {
            expect: ["The generated assertion reads expected values from rec.data."],
          },
        ],
      }],
    }],
  };
}

function officialFixturePlanContent(params = officialFixturePlanInput()) {
  const lines = [
    `# ${params.name}`,
    "",
    "## Application Overview",
    "",
    params.overview,
    "",
    "## Test Scenarios",
  ];
  for (let suiteIndex = 0; suiteIndex < params.suites.length; suiteIndex += 1) {
    const suite = params.suites[suiteIndex];
    lines.push("", `### ${suiteIndex + 1}. ${suite.name}`, "", `**Seed:** \`${suite.seedFile}\``);
    for (let testIndex = 0; testIndex < suite.tests.length; testIndex += 1) {
      const plannedTest = suite.tests[testIndex];
      lines.push(
        "",
        `#### ${suiteIndex + 1}.${testIndex + 1}. ${plannedTest.name}`,
        "",
        `**File:** \`${plannedTest.file}\``,
        "",
        "**Steps:**",
      );
      for (let stepIndex = 0; stepIndex < plannedTest.steps.length; stepIndex += 1) {
        const step = plannedTest.steps[stepIndex];
        lines.push(`  ${stepIndex + 1}. ${step.perform ?? "-"}`);
        for (const expectation of step.expect) lines.push(`    - expect: ${expectation}`);
      }
    }
  }
  lines.push("");
  return lines.join("\n");
}

function fixtureProfileConfiguration({
  secretRefs = [],
  seedFile = {
    path: "tests/seed.agnostic.spec.ts",
    sha256: seedSha256,
  },
} = {}) {
  const targetRef = { kind: "local-neutral-target", id: "TARGET-000001" };
  const generationProfilePayload = {
    id: "PROFILE-000001",
    projectId: "project-local",
    version: 1,
    reviewStatus: "approved",
    targetRef: structuredClone(targetRef),
    secretRefs,
  };
  const targetBindingPayload = {
    id: "TARGET-BINDING-000001",
    version: 1,
    reviewStatus: "approved",
    targetRef: structuredClone(targetRef),
    baseUrlRef: "FIXTURE_BASE_URL",
    seedFile,
  };
  return {
    schemaVersion: "intranet-generation-profile.v1",
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    generationProfile: {
      ...generationProfilePayload,
      digest: digest(generationProfilePayload),
    },
    targetBinding: {
      ...targetBindingPayload,
      digest: digest(targetBindingPayload),
    },
  };
}

async function createFixtureProfileConfigurationV2({
  temporaryRoot,
  secretRefs = [],
  targetClass = "neutral-loopback",
  targetRef = { kind: "neutral-target", id: "TARGET-000001" },
  baseUrlRef = "FIXTURE_BASE_URL",
  bindingMacKeyRef = "INTRANET_BINDING_MAC_KEY",
  seedBundle = neutralSeedBundle,
  modelTransport = {
    endpointHostRef: "FIXTURE_MODEL_ENDPOINT_HOST",
    gatewayUrlRef: null,
    httpProxyRef: null,
    httpsProxyRef: null,
    noProxyRef: null,
    nodeExtraCaCertRef: null,
  },
  browserTransport = { strategy: "direct", proxyRef: null },
  networkPolicyRef = null,
  hostnameApprovalRef = targetClass === "reviewed-intranet"
    ? "FIXTURE_TARGET_HOST_APPROVAL"
    : null,
  credentialRef = { kind: "opencode-auth", id: "fixture-credential" },
  modelEndpointPolicyRef = { id: "ENDPOINT-POLICY-000001", digest: "9".repeat(64) },
  baseUrl = targetClass === "neutral-loopback"
    ? "http://127.0.0.1:4173"
    : "https://fixture.internal",
  endpointHost = "model-gateway.fixture.internal",
  gatewayUrl = null,
  hostnameApproval = targetClass === "reviewed-intranet"
    ? `exact:${new URL(baseUrl).hostname.toLowerCase().replace(/^\[|\]$/g, "")}`
    : null,
} = {}) {
  if (!temporaryRoot) throw new TypeError("temporaryRoot is required");
  const generationProfilePayload = {
    id: "PROFILE-000001",
    projectId: "project-local",
    version: 2,
    reviewStatus: "approved",
    targetRef: structuredClone(targetRef),
    secretRefs,
  };
  const targetPolicy = {
    id: "TARGET-BINDING-000001",
    version: 2,
    reviewStatus: "approved",
    targetClass,
    targetRef: structuredClone(targetRef),
    baseUrlRef,
    hostnameApprovalRef,
    bindingMacKeyRef,
    credentialRef: structuredClone(credentialRef),
    seedBundle: structuredClone(seedBundle),
    modelTransport: structuredClone(modelTransport),
    browserTransport: structuredClone(browserTransport),
    networkPolicyRef: structuredClone(networkPolicyRef),
    modelEndpointPolicyRef: structuredClone(modelEndpointPolicyRef),
  };
  const generationProfile = {
    ...generationProfilePayload,
    digest: digest(generationProfilePayload),
  };
  const targetPolicyDigest = fixtureTargetPolicyDigest({
    generationProfileDigest: generationProfile.digest,
    targetPolicy,
  });
  const receiptsDirectory = path.join(temporaryRoot, "receipts");
  await mkdir(receiptsDirectory, { recursive: true });
  const bindingKey = "fixture binding mac key with at least 32 bytes 0001";
  const endpointReceiptPayload = {
    schemaVersion: "intranet-model-endpoint-receipt.v1",
    status: "operator-reviewed-contract",
    verificationScope: "local-structure-and-binding-only",
    generationProfileDigest: generationProfile.digest,
    targetPolicyDigest,
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    credentialRef: structuredClone(credentialRef),
    policyRef: structuredClone(modelEndpointPolicyRef),
    endpointHostMac: fixtureCapabilityValueMac(bindingKey, "modelEndpointHost", endpointHost),
    gatewayUrlMac: gatewayUrl === null
      ? null
      : fixtureCapabilityValueMac(bindingKey, "modelGatewayUrl", gatewayUrl),
  };
  const endpointReceipt = await writeFixtureReceipt({
    receiptsDirectory,
    name: "model-endpoint.json",
    payload: endpointReceiptPayload,
  });
  let secretIsolationReceipt = null;
  if (secretRefs.length > 0) {
    secretIsolationReceipt = await writeFixtureReceipt({
      receiptsDirectory,
      name: "secret-isolation.json",
      payload: {
        schemaVersion: "intranet-secret-isolation-receipt.v1",
        status: "operator-reviewed-contract",
        verificationScope: "local-structure-and-binding-only",
        generationProfileDigest: generationProfile.digest,
        targetPolicyDigest,
        targetRef: structuredClone(targetRef),
        secretRefs: [...secretRefs],
        accessMode: "out-of-band/preauthenticated",
        controls: {
          modelPromptAccessToRawValues: false,
          mcpAccessToRawValues: false,
          runtimePassesRawValuesToChildren: false,
          runtimeReadsForExfiltrationGuardOnly: true,
        },
      },
    });
  }
  let networkReceipt = null;
  if (targetClass === "reviewed-intranet") {
    const approvalBinding = fixtureHostnameApprovalBinding(bindingKey, hostnameApproval, baseUrl);
    const networkReceiptPayload = {
      schemaVersion: "intranet-network-policy-receipt.v2",
      status: "operator-reviewed-contract",
      verificationScope: "local-structure-and-binding-only",
      generationProfileDigest: generationProfile.digest,
      targetPolicyDigest,
      targetClass,
      targetRef: structuredClone(targetRef),
      policyRef: structuredClone(networkPolicyRef),
      baseUrlMac: fixtureCapabilityValueMac(
        bindingKey,
        "baseUrl",
        baseUrl,
      ),
      hostnameApprovalMode: approvalBinding.mode,
      hostnameApprovalMac: approvalBinding.valueMac,
    };
    networkReceipt = await writeFixtureReceipt({
      receiptsDirectory,
      name: "network-policy.json",
      payload: networkReceiptPayload,
    });
  }
  const targetBindingPayload = {
    ...targetPolicy,
    networkReceipt,
    modelEndpointReceipt: endpointReceipt,
    isolationContractAttestation: null,
    secretIsolationReceipt,
  };
  return {
    schemaVersion: "intranet-generation-profile.v3",
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    generationProfile,
    targetBinding: {
      ...targetBindingPayload,
      digest: digest(targetBindingPayload),
    },
  };
}

function fixtureHostnameApprovalBinding(bindingKey, source, baseUrl) {
  const separator = String(source || "").indexOf(":");
  const form = separator < 0 ? "" : source.slice(0, separator);
  const value = separator < 0 ? "" : source.slice(separator + 1).toLowerCase();
  const hostname = new URL(baseUrl).hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const matches = form === "exact"
    ? hostname === value
    : form === "suffix" && (hostname === value || hostname.endsWith(`.${value}`));
  if (!matches) throw new TypeError("fixture hostname approval must match the fixture base URL");
  const mode = form === "exact" ? "exact-hostname" : "dns-suffix";
  return {
    mode,
    valueMac: fixtureCapabilityValueMac(bindingKey, "targetHostnameApproval", { mode, value }),
  };
}

async function writeFixtureReceipt({ receiptsDirectory, name, payload }) {
  const source = `${JSON.stringify(payload, null, 2)}\n`;
  await writeFile(path.join(receiptsDirectory, name), source, "utf8");
  return { path: `receipts/${name}`, sha256: rawDigest(source) };
}

async function rewriteSecretIsolationReceipt(profile, temporaryRoot, mutate) {
  const reference = profile.targetBinding.secretIsolationReceipt;
  const receiptPath = path.join(temporaryRoot, ...reference.path.split("/"));
  const receipt = JSON.parse(await readFile(receiptPath, "utf8"));
  mutate(receipt);
  const source = `${JSON.stringify(receipt, null, 2)}\n`;
  await writeFile(receiptPath, source, "utf8");
  profile.targetBinding.secretIsolationReceipt = {
    path: reference.path,
    sha256: rawDigest(source),
  };
}

function fixtureTargetPolicyDigest({ generationProfileDigest, targetPolicy }) {
  return digest({
    schemaVersion: "intranet-target-capability-policy.v1",
    generationProfileDigest,
    targetBinding: targetPolicy,
  });
}

function fixtureCapabilityValueMac(key, label, value) {
  return createHmac("sha256", key).update(canonicalJson({
    schemaVersion: "intranet-opencode-capability-value.v1",
    label,
    value,
  })).digest("hex");
}

function fixtureGenerationRequest(generationProfile) {
  const runtime = fixtureRuntimeByGenerationProfile.get(generationProfile);
  const frozenInput = {
    task: {
      id: "AUT-000001",
      version: 1,
      digest: "c".repeat(64),
      title: "Neutral behavior",
      scenario: "Verify a generic status label.",
      scenarioDigest: "d".repeat(64),
    },
    dataset: {
      ref: { datasetId: "DATA-000001", version: 1, digest: "e".repeat(64) },
      records: [{ name: "primary", enabled: true, data: { label: "sample" } }],
      enabledRecordNames: ["primary"],
    },
    profile: structuredClone(generationProfile),
    toolchain: {},
    doctorReceipt: structuredClone(runtime?.diagnosis?.doctorReceipt ?? null),
  };
  return {
    generationRequestId: "GEN-RUNTIME-000001",
    inputDigest: digest(frozenInput),
    frozenInput,
  };
}

function outputResult(stdout) {
  return {
    exitCode: 0,
    exitSignal: null,
    stdout,
    stderr: "",
    stdoutBytes: Buffer.byteLength(stdout),
    stderrBytes: 0,
  };
}

async function fixturePlaywrightJsonReport({ generationContract, generationRequest, options }) {
  const specFile = String(generationContract?.specFile || "tests/generated/AUT-000001.spec.ts").replaceAll("\\", "/");
  const reportedSpecFile = specFile.startsWith("tests/")
    ? specFile.slice("tests/".length)
    : specFile;
  const specSource = await readFile(path.join(options.cwd, ...specFile.split("/")), "utf8");
  const nonExecuting = /\bfixme\b/.test(specSource);
  const records = generationRequest?.frozenInput?.dataset?.records || [];
  const enabledRecords = records.filter((record) => record?.enabled !== false);
  const specs = enabledRecords.map((record, index) => ({
    title: `frozen neutral behavior ${record.name}`,
    ok: true,
    tags: [],
    tests: [{
      timeout: 30_000,
      annotations: nonExecuting ? [{ type: "fixme" }] : [],
      expectedStatus: nonExecuting ? "skipped" : "passed",
      projectId: "chromium",
      projectName: "chromium",
      results: [{
        workerIndex: 0,
        parallelIndex: 0,
        status: nonExecuting ? "skipped" : "passed",
        duration: 10,
        errors: [],
        stdout: [],
        stderr: [],
        retry: 0,
        annotations: nonExecuting ? [{ type: "fixme" }] : [],
        attachments: [],
      }],
      status: nonExecuting ? "skipped" : "expected",
    }],
    id: `fixture-${index}`,
    file: reportedSpecFile,
    line: 6,
    column: 3,
  }));
  const report = {
    config: {
      rootDir: options.cwd.replaceAll("\\", "/"),
      projects: [{
        outputDir: `${options.cwd.replaceAll("\\", "/")}/test-results`,
        repeatEach: 1,
        retries: 0,
        metadata: {},
        id: "chromium",
        name: "chromium",
        testDir: `${options.cwd.replaceAll("\\", "/")}/tests`,
        testIgnore: [],
        testMatch: ["**/*.spec.ts"],
        timeout: 30_000,
      }],
    },
    suites: [{
      title: path.posix.basename(specFile),
      file: specFile,
      column: 0,
      line: 0,
      specs,
    }],
    errors: [],
    stats: {
      startTime: "2026-07-30T00:00:00.000Z",
      duration: 10,
      expected: nonExecuting ? 0 : enabledRecords.length,
      skipped: nonExecuting ? enabledRecords.length : 0,
      unexpected: 0,
      flaky: 0,
    },
  };
  return report;
}

function replaceExportedTools(result, tools) {
  const exported = JSON.parse(result.stdout);
  const [message] = exported.messages;
  const template = message.parts[0];
  message.parts = tools.map(([tool, input], index) => ({
    ...template,
    id: `prt_mutated_${index}`,
    callID: `call_mutated_${index}`,
    tool,
    state: {
      ...template.state,
      input,
      title: tool,
    },
  }));
  return outputResult(`${JSON.stringify(exported)}\n`);
}

function appendOfficialInvalidToolPart(result, { error, tool }) {
  const exported = JSON.parse(result.stdout);
  const [message] = exported.messages;
  const template = message.parts.find((part) => part.type === "tool");
  message.parts.push({
    ...template,
    id: "prt_fixture_official_invalid_tool",
    callID: "call_fixture_official_invalid_tool",
    tool: "invalid",
    state: {
      status: "completed",
      input: { tool, error },
      output: `The arguments provided to the tool are invalid: ${error}`,
      metadata: {},
      title: "Invalid Tool",
      time: { start: 1, end: 2 },
    },
  });
  return outputResult(`${JSON.stringify(exported)}\n`);
}

function parseEvents(stdout) {
  return String(stdout || "").split(/\r?\n/).filter(Boolean).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}

function appendFixtureParentSummary(exported, { messageId, part }) {
  const terminal = exported.messages.find(({ info }) => (
    info.agent === "intranet-script-core-orchestrator"
  ));
  exported.messages.push({
    info: {
      ...terminal.info,
      id: messageId,
      time: { created: 99 },
    },
    parts: [{
      id: `prt_${messageId}`,
      sessionID: terminal.info.sessionID,
      messageID: messageId,
      ...part,
    }],
  });
}

function governedGenerationBoundaryEvents(stdout, { includeFinalStop = true } = {}) {
  const sourceEvents = parseEvents(stdout);
  const taskEvent = structuredClone(sourceEvents.find(({ type }) => type === "tool_use"));
  const parentSessionId = taskEvent.sessionID;
  const roleIndex = ["ses_fixture_planner", "ses_fixture_generator", "ses_fixture_healer"]
    .indexOf(taskEvent.part.state.metadata.sessionId);
  assert.notEqual(roleIndex, -1);
  const terminalMessageId = `msg_fixture_parent_summary_${roleIndex}`;
  taskEvent.part.id ||= "prt_fixture_governed_task";
  taskEvent.part.messageID ||= "msg_fixture_governed_task";
  taskEvent.part.callID ||= "call_fixture_governed_task";
  const stepStart = {
    type: "step_start",
    sessionID: parentSessionId,
    part: {
      id: "prt_fixture_task_step_start",
      sessionID: parentSessionId,
      messageID: terminalMessageId,
      type: "step-start",
    },
  };
  const events = [
    taskEvent,
    stepStart,
    {
      type: "text",
      sessionID: parentSessionId,
      part: {
        id: "prt_fixture_summary_text",
        sessionID: parentSessionId,
        messageID: terminalMessageId,
        type: "text",
        text: "governed role complete",
      },
    },
  ];
  if (!includeFinalStop) return events;
  events.push(
    fixtureStepFinishEvent({
      id: `parent_summary_${roleIndex}`,
      messageID: terminalMessageId,
      parentSessionId,
      reason: "stop",
    }),
  );
  return events;
}

function fixtureStepFinishEvent({ id, messageID, parentSessionId, reason }) {
  return {
    type: "step_finish",
    sessionID: parentSessionId,
    part: {
      id: `prt_fixture_${id}_step_finish`,
      sessionID: parentSessionId,
      messageID,
      type: "step-finish",
      reason,
      cost: 0,
      tokens: {
        input: 1,
        output: 1,
        reasoning: 0,
        cache: { read: 0, write: 0 },
      },
    },
  };
}

function jsonl(events) {
  return `${events.map(JSON.stringify).join("\n")}\n`;
}

function governedInspectorExitResult(options, result) {
  const stdout = jsonl(governedGenerationBoundaryEvents(result.stdout));
  const inspection = options.inspectChunk({ stream: "stdout", chunk: Buffer.from(stdout, "utf8") });
  return {
    ...outputResult(stdout),
    exitCode: 1,
    ...(inspection === MANAGED_PROCESS_COMPLETE
      ? { completionReason: "output-inspector" }
      : {}),
  };
}

function expandIntoBalancedSteps(result) {
  const events = parseEvents(result.stdout);
  const tools = events.filter(({ type }) => type === "tool_use");
  const textEvent = events.find(({ type }) => type === "text");
  const sessionID = events[0]?.sessionID;
  const expanded = [];
  for (const event of [...tools, textEvent]) {
    expanded.push(
      { type: "step_start", sessionID, part: { type: "step-start" } },
      event,
      { type: "step_finish", sessionID, part: { type: "step-finish" } },
    );
  }
  return outputResult(`${expanded.map(JSON.stringify).join("\n")}\n`);
}

function normalizeOpenCodePermissionConfig(value) {
  const config = structuredClone(value);
  config.permission = {
    ...openCodeToolPermission(config.tools),
    ...(config.permission || {}),
  };
  config.agent = Object.fromEntries(Object.entries(config.agent).map(([name, agent]) => [
    name,
    {
      ...agent,
      options: { ...(agent.options || {}) },
      permission: {
        ...openCodeToolPermission(agent.tools),
        ...(agent.permission || {}),
      },
    },
  ]));
  return config;
}

function openCodeToolPermission(tools) {
  const permission = {};
  for (const [name, enabled] of Object.entries(tools || {})) {
    const normalized = ["write", "edit", "patch"].includes(name) ? "edit" : name;
    permission[normalized] = enabled ? "allow" : "deny";
  }
  return permission;
}

function withoutDigest(value) {
  const { digest: _ignored, ...payload } = value;
  return payload;
}

async function requestHealerPreTestBroker({ arguments: toolArguments, endpoint, nonce, operation, token }) {
  const request = signedHealerPreTestRequest({
    arguments: toolArguments,
    nonce,
    operation,
    token,
  });
  const responseBytes = await new Promise((resolve, reject) => {
    const socket = connect(endpoint);
    const chunks = [];
    let totalBytes = 0;
    const timeout = setTimeout(() => {
      socket.destroy();
      reject(new Error("fixture broker timeout"));
    }, 5_000);
    socket.once("connect", () => {
      socket.write(Buffer.from(`${canonicalJson(request)}\n`, "utf8"));
    });
    socket.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > 16 * 1024) {
        socket.destroy();
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    socket.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    socket.once("end", () => {
      clearTimeout(timeout);
      resolve(Buffer.concat(chunks, totalBytes));
    });
  });
  assert.equal(responseBytes.at(-1), 0x0a);
  const source = responseBytes.subarray(0, -1).toString("utf8");
  const response = JSON.parse(source);
  assert.equal(source, canonicalJson(response));
  assert.deepEqual(Object.keys(response).sort(), [
    "accepted", "mac", "nonce", "result", "schemaVersion",
  ]);
  const { mac, ...unsignedResponse } = response;
  assert.equal(response.schemaVersion, "intranet-opencode-healer-pretest-response.v1");
  assert.equal(response.nonce, nonce);
  assert.equal(
    mac,
    createHmac("sha256", Buffer.from(token, "hex"))
      .update(canonicalJson(unsignedResponse))
      .digest("hex"),
  );
  return response;
}

async function abandonAuthenticatedHealerPreTestRequest({
  arguments: toolArguments,
  endpoint,
  nonce,
  operation,
  token,
}) {
  const request = signedHealerPreTestRequest({
    arguments: toolArguments,
    nonce,
    operation,
    token,
  });
  await new Promise((resolve, reject) => {
    const socket = connect(endpoint);
    const timeout = setTimeout(() => {
      socket.destroy();
      reject(new Error("fixture broker abandon timeout"));
    }, 5_000);
    socket.once("connect", () => {
      socket.write(Buffer.from(`${canonicalJson(request)}\n`, "utf8"), (error) => {
        if (error) {
          clearTimeout(timeout);
          reject(error);
          return;
        }
        setTimeout(() => {
          if (!socket.destroyed) socket.write(Buffer.from("x", "utf8"));
        }, 10);
      });
    });
    socket.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    socket.once("close", () => {
      clearTimeout(timeout);
      resolve();
    });
  });
}

function signedHealerPreTestRequest({ arguments: toolArguments, nonce, operation, token }) {
  const unsignedRequest = {
    arguments: toolArguments,
    nonce,
    operation,
    schemaVersion: "intranet-opencode-healer-pretest-request.v1",
  };
  return {
    ...unsignedRequest,
    mac: createHmac("sha256", Buffer.from(token, "hex"))
      .update(canonicalJson(unsignedRequest))
      .digest("hex"),
  };
}

async function waitForFixture(predicate, message) {
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(message);
}

async function materializeWindowsJobRunnerFixture(parentDirectory, directoryName) {
  const directory = path.join(parentDirectory, directoryName);
  await mkdir(directory);
  await Promise.all([
    writeFile(
      path.join(directory, path.basename(windowsJobRunnerManifest)),
      windowsJobRunnerManifestSource,
      "utf8",
    ),
    writeFile(
      path.join(directory, windowsJobRunnerManifestContract.executable.path),
      windowsJobRunnerExecutableBytes,
    ),
  ]);
  return directory;
}

function digest(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function rawDigest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
