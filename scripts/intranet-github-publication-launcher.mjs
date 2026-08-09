#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LAUNCHER = "intranet-github-publication-launcher";
const MAX_CAPTURE_BYTES = 16 * 1024 * 1024;
const GITHUB_AUTHENTICATION_ENVIRONMENT_NAMES = [
  "GH_TOKEN",
  "GITHUB_TOKEN",
  "GH_HOST",
  "GH_ENTERPRISE_TOKEN",
  "GITHUB_ENTERPRISE_TOKEN",
];

function fail(code) {
  const report = {
    schemaVersion: 1,
    launcher: LAUNCHER,
    ok: false,
    code,
  };
  process.stderr.write(`${JSON.stringify(report)}\n`);
  process.exitCode = 2;
}

function visibleAsciiToken(stdout) {
  if (!Buffer.isBuffer(stdout) || stdout.length === 0 || stdout.length > 4098) return null;
  let value;
  try {
    value = new TextDecoder("utf-8", { fatal: true }).decode(stdout);
  } catch {
    return null;
  }
  value = value.replace(/(?:\r\n|\n)$/u, "");
  return /^[\x21-\x7e]+$/u.test(value) ? value : null;
}

function visibleAsciiEnvironmentToken(value) {
  return typeof value === "string" && /^[\x21-\x7e]+$/u.test(value) ? value : null;
}

function canonicalVerifierReport(stdout, status) {
  if (!Buffer.isBuffer(stdout) || stdout.length === 0) return null;
  let parsed;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(stdout);
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (
    parsed === null
    || typeof parsed !== "object"
    || Array.isArray(parsed)
    || parsed.schemaVersion !== 1
    || parsed.verifier !== "intranet-github-publication"
    || parsed.verificationMode !== "canonical-production"
    || typeof parsed.ok !== "boolean"
    || parsed.publicationVerdict !== (status === 0 ? "PASS" : "FAIL")
    || parsed.ok !== (status === 0)
  ) return null;
  return parsed;
}

function run(argv) {
  let token = null;
  if (Object.hasOwn(process.env, "GH_TOKEN")) {
    token = visibleAsciiEnvironmentToken(process.env.GH_TOKEN);
    if (token === null) {
      fail("GH_TOKEN_REJECTED");
      return;
    }
  }
  if (token === null && Object.hasOwn(process.env, "GITHUB_TOKEN")) {
    token = visibleAsciiEnvironmentToken(process.env.GITHUB_TOKEN);
    if (token === null) {
      fail("GH_TOKEN_REJECTED");
      return;
    }
  }
  if (token === null) {
    const ghEnvironment = { ...process.env };
    for (const name of GITHUB_AUTHENTICATION_ENVIRONMENT_NAMES) delete ghEnvironment[name];
    const gh = spawnSync("gh.exe", ["auth", "token", "--hostname", "github.com"], {
      cwd: process.cwd(),
      encoding: null,
      env: ghEnvironment,
      maxBuffer: MAX_CAPTURE_BYTES,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    if (gh.error || gh.signal !== null || gh.status !== 0 || gh.stderr.length !== 0) {
      fail("GH_AUTH_FAILED");
      return;
    }
    token = visibleAsciiToken(gh.stdout);
    if (token === null) {
      fail("GH_TOKEN_REJECTED");
      return;
    }
  }

  const verifierEnvironment = { ...process.env, GH_TOKEN: token };
  delete verifierEnvironment.GITHUB_TOKEN;
  const verifierPath = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "intranet-github-publication-verify.mjs",
  );
  const verification = spawnSync(process.execPath, ["--use-env-proxy", verifierPath, ...argv], {
    cwd: process.cwd(),
    encoding: null,
    env: verifierEnvironment,
    maxBuffer: MAX_CAPTURE_BYTES,
    shell: false,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  if (verification.error || verification.signal !== null || ![0, 1].includes(verification.status)) {
    fail("VERIFIER_LAUNCH_FAILED");
    return;
  }
  if (verification.stderr.length !== 0) {
    fail("VERIFIER_STDERR_REJECTED");
    return;
  }
  if (canonicalVerifierReport(verification.stdout, verification.status) === null) {
    fail("VERIFIER_STDOUT_REJECTED");
    return;
  }
  process.stdout.write(verification.stdout);
  process.exitCode = verification.status;
}

try {
  run(process.argv.slice(2));
} catch {
  fail("LAUNCHER_FAILED");
}
