#!/usr/bin/env node

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import path from "node:path";

const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;
const SYSTEM_ENV_KEYS = ["ComSpec", "PATHEXT", "SystemRoot", "TEMP", "TMP", "WINDIR"];

await main();

async function main() {
  const [commandPath, cliPath, serverCommand, ...extraArguments] = process.argv.slice(2);
  if (
    !path.isAbsolute(String(commandPath || ""))
    || !path.isAbsolute(String(cliPath || ""))
    || serverCommand !== "run-test-mcp-server"
    || extraArguments.length !== 0
  ) fail("MCP_LAUNCHER_ARGUMENTS_INVALID");

  const expectedDigest = String(process.env.AIAUTOTEST_MCP_COMMAND_SHA256 || "").toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expectedDigest)) fail("MCP_LAUNCHER_COMMAND_DIGEST_REQUIRED");
  const trustedCommand = await regularIdentityPath(commandPath, "MCP_LAUNCHER_COMMAND_INVALID");
  if (!pathEquals(trustedCommand, process.execPath)) fail("MCP_LAUNCHER_COMMAND_INVALID");
  const trustedCli = await regularIdentityPath(cliPath, "MCP_LAUNCHER_COMMAND_INVALID");
  const commandDigest = createHash("sha256").update(await readFile(trustedCli)).digest("hex");
  if (commandDigest !== expectedDigest) fail("MCP_LAUNCHER_COMMAND_DIGEST_MISMATCH");

  const stageDirectory = await regularDirectoryPath(process.cwd(), "MCP_LAUNCHER_STAGE_INVALID");
  const outputDirectory = await regularDirectoryPath(
    process.env.AIAUTOTEST_MCP_OUTPUT_DIR,
    "MCP_LAUNCHER_OUTPUT_INVALID",
  );
  if (!isStrictlyInside(stageDirectory, outputDirectory)) fail("MCP_LAUNCHER_OUTPUT_INVALID");

  const childEnvironment = {};
  for (const key of SYSTEM_ENV_KEYS) {
    if (typeof process.env[key] === "string" && process.env[key]) childEnvironment[key] = process.env[key];
  }
  copyOptionalEnvironment(childEnvironment, "NODE_PATH");
  copyOptionalEnvironment(childEnvironment, "PLAYWRIGHT_BROWSERS_PATH");
  copyOptionalEnvironment(childEnvironment, "AIAUTOTEST_TARGET_BASE_URL");
  copyOptionalEnvironment(childEnvironment, "AIAUTOTEST_BROWSER_PROXY");
  childEnvironment.PLAYWRIGHT_MCP_OUTPUT_DIR = outputDirectory;
  childEnvironment.PLAYWRIGHT_MCP_OUTPUT_MAX_SIZE = String(MAX_OUTPUT_BYTES);

  const child = spawn(trustedCommand, [trustedCli, serverCommand, "--headless"], {
    cwd: stageDirectory,
    env: childEnvironment,
    stdio: "inherit",
    windowsHide: true,
  });
  const terminate = () => {
    if (!child.killed) child.kill("SIGTERM");
  };
  process.once("SIGINT", terminate);
  process.once("SIGTERM", terminate);
  child.once("error", () => fail("MCP_LAUNCHER_SPAWN_FAILED"));
  child.once("exit", async (code, signal) => {
    process.removeListener("SIGINT", terminate);
    process.removeListener("SIGTERM", terminate);
    await validateOutputDirectory(outputDirectory).catch(() => fail("MCP_LAUNCHER_OUTPUT_LIMIT_EXCEEDED"));
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exitCode = Number.isInteger(code) ? code : 1;
  });
}

async function validateOutputDirectory(directory, relativeDirectory = "") {
  const current = relativeDirectory
    ? path.join(directory, ...relativeDirectory.split("/"))
    : directory;
  let total = 0;
  for (const name of await readdir(current)) {
    if (!name || name === "." || name === ".." || name.includes("/") || name.includes("\\")) {
      throw new Error("invalid output name");
    }
    const logicalPath = relativeDirectory ? `${relativeDirectory}/${name}` : name;
    const info = await lstat(path.join(current, name));
    if (info.isSymbolicLink()) throw new Error("redirected output");
    if (info.isDirectory()) total += await validateOutputDirectory(directory, logicalPath);
    else if (info.isFile()) total += info.size;
    else throw new Error("invalid output type");
    if (total > MAX_OUTPUT_BYTES) throw new Error("output too large");
  }
  return total;
}

function copyOptionalEnvironment(target, key) {
  const value = process.env[key];
  if (typeof value !== "string" || !value) return;
  if (value.includes("\0") || value.includes("\r") || value.includes("\n")) {
    fail("MCP_LAUNCHER_ENVIRONMENT_INVALID");
  }
  target[key] = value;
}

async function regularIdentityPath(value, code) {
  const resolved = path.resolve(String(value || ""));
  const info = await lstat(resolved).catch(() => null);
  const actual = await realpath(resolved).catch(() => null);
  if (!info?.isFile() || info.isSymbolicLink() || !actual || !pathEquals(actual, resolved)) fail(code);
  return actual;
}

async function regularDirectoryPath(value, code) {
  if (!path.isAbsolute(String(value || ""))) fail(code);
  const resolved = path.resolve(value);
  const info = await lstat(resolved).catch(() => null);
  const actual = await realpath(resolved).catch(() => null);
  if (!info?.isDirectory() || info.isSymbolicLink() || !actual || !pathEquals(actual, resolved)) fail(code);
  return actual;
}

function isStrictlyInside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return Boolean(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function pathEquals(left, right) {
  const normalize = process.platform === "win32"
    ? (value) => path.resolve(value).toLowerCase()
    : (value) => path.resolve(value);
  return normalize(left) === normalize(right);
}

function fail(code) {
  process.stderr.write(`${code}\n`);
  process.exit(70);
}
