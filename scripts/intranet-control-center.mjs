import { readFile } from "node:fs/promises";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createIntranetProductionWorkbench } from "./lib/intranet-production-workbench.mjs";
import { createIntranetWorkbenchHttp } from "./lib/intranet-workbench-http.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const instanceRoot = parseInstanceRoot(process.env.INTRANET_INSTANCE_ROOT);
const host = parseHost(process.env.INTRANET_CONTROL_HOST || "127.0.0.1");
const urlHost = host === "::1" ? "[::1]" : host;
const port = parsePort(process.env.INTRANET_CONTROL_PORT ?? "4318");
const pidPath = parsePidPath(process.env.INTRANET_CONTROL_PID_PATH, instanceRoot);
const releaseId = parseReleaseId(process.env.INTRANET_RELEASE_ID);
const releaseDigest = parseSha256Identity(
  process.env.INTRANET_RELEASE_DIGEST,
  "INTRANET_RELEASE_DIGEST",
);
const instanceId = parseSha256Identity(
  process.env.INTRANET_INSTANCE_ID,
  "INTRANET_INSTANCE_ID",
);

const staticResponses = new Map(await Promise.all([
  loadStaticResponse("/intranet", "web/intranet-workbench.html", "text/html; charset=utf-8"),
  loadStaticResponse("/assets/intranet-workbench.css", "web/assets/intranet-workbench.css", "text/css; charset=utf-8"),
  loadStaticResponse("/assets/intranet-workbench.js", "web/assets/intranet-workbench.js", "text/javascript; charset=utf-8"),
]));
const workbench = await createIntranetProductionWorkbench({ productRoot: root, instanceRoot });
const intranetHttp = createIntranetWorkbenchHttp({ workbench });
let stopping = false;

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url || "/", `http://${urlHost}:${port}`);
    const staticResponse = request.method === "GET" ? staticResponses.get(url.pathname) : undefined;
    if (staticResponse) {
      return send(response, 200, staticResponse.body, staticResponse.contentType);
    }
    if (url.pathname === "/api/server/health" && request.method === "GET") {
      return sendJson(response, 200, serverHealth());
    }
    if (url.pathname === "/api/server/stop" && request.method === "POST") {
      let requestedIdentity;
      try {
        requestedIdentity = await readStopIdentity(request);
      } catch (error) {
        return sendJson(response, error?.status || 400, {
          ok: false,
          code: error?.code || "INTRANET_SERVER_STOP_INPUT_INVALID",
          error: error?.message || "The stop request is invalid.",
        });
      }
      if (!matchesServerIdentity(requestedIdentity)) {
        return sendJson(response, 409, {
          ok: false,
          code: "INTRANET_SERVER_IDENTITY_MISMATCH",
          error: "The stop request does not match this server instance.",
        });
      }
      if (stopping) return sendJson(response, 200, { ok: true, stopping: true });
      stopping = true;
      cleanupPidSync();
      sendJson(response, 200, { ok: true, stopping: true });
      response.once("finish", () => {
        server.close(() => process.exit(0));
      });
      return;
    }
    if (url.pathname === "/api/intranet" || url.pathname.startsWith("/api/intranet/")) {
      return intranetHttp.handle(request, response, url);
    }
    return sendJson(response, 404, {
      ok: false,
      code: "INTRANET_ROUTE_NOT_FOUND",
      error: "The requested intranet route was not found.",
    });
  } catch {
    return sendJson(response, 500, {
      ok: false,
      code: "INTRANET_SERVER_ERROR",
      error: "The intranet server failed.",
    });
  }
});

server.on("error", (error) => {
  cleanupPidSync();
  console.error(`Intranet control center failed: ${error?.message || String(error)}`);
  process.exitCode = 1;
});

process.on("exit", cleanupPidSync);
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    stopping = true;
    cleanupPidSync();
    server.close(() => process.exit(0));
  });
}

writeFileSync(pidPath, String(process.pid), { encoding: "utf8", flag: "wx" });
server.listen(port, host, () => {
  const address = server.address();
  const boundPort = typeof address === "object" && address ? address.port : port;
  console.log(`Intranet control center: http://${urlHost}:${boundPort}/intranet`);
});

async function loadStaticResponse(route, relativePath, contentType) {
  return [route, {
    body: await readFile(path.join(root, ...relativePath.split("/"))),
    contentType,
  }];
}

function parsePort(value) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65_535) {
    throw new TypeError("INTRANET_CONTROL_PORT must be an integer between 0 and 65535");
  }
  return parsed;
}

function parseHost(value) {
  const normalized = String(value).trim().toLowerCase();
  if (!new Set(["127.0.0.1", "localhost", "::1"]).has(normalized)) {
    throw new TypeError("INTRANET_CONTROL_HOST must be a loopback host (127.0.0.1, localhost, or ::1)");
  }
  return normalized;
}

function parseInstanceRoot(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError("INTRANET_INSTANCE_ROOT is required");
  }
  if (!path.isAbsolute(value)) {
    throw new TypeError("INTRANET_INSTANCE_ROOT must be an absolute path");
  }
  return path.resolve(value);
}

function parsePidPath(value, instanceRoot) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return path.join(instanceRoot, ".intranet-control-center.pid");
  }
  if (!path.isAbsolute(value)) {
    throw new TypeError("INTRANET_CONTROL_PID_PATH must be an absolute path inside INTRANET_INSTANCE_ROOT");
  }
  const resolved = path.resolve(value);
  if (!pathsEqual(path.dirname(resolved), instanceRoot)) {
    throw new TypeError("INTRANET_CONTROL_PID_PATH must be a direct child of INTRANET_INSTANCE_ROOT");
  }
  return resolved;
}

function parseReleaseId(value) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!/^[a-z0-9](?:[a-z0-9._-]{0,126}[a-z0-9])?@[a-z0-9](?:[a-z0-9._-]{0,126}[a-z0-9])?$/u.test(normalized)) {
    throw new TypeError("INTRANET_RELEASE_ID must be a product@version identity");
  }
  return normalized;
}

function parseSha256Identity(value, name) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!/^[a-f0-9]{64}$/u.test(normalized)) {
    throw new TypeError(`${name} must be a lowercase SHA-256 identity`);
  }
  return normalized;
}

function serverHealth() {
  return {
    schemaVersion: "intranet-server-health.v1",
    ok: true,
    releaseId,
    releaseDigest,
    instanceId,
    pid: process.pid,
    stopping,
  };
}

async function readStopIdentity(request) {
  const contentType = String(request.headers["content-type"] || "").split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    throw serverInputError("INTRANET_SERVER_STOP_CONTENT_TYPE_INVALID", "The stop request must be JSON.");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 4_096) {
      throw serverInputError("INTRANET_SERVER_STOP_INPUT_TOO_LARGE", "The stop request is too large.");
    }
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw serverInputError("INTRANET_SERVER_STOP_JSON_INVALID", "The stop request JSON is invalid.");
  }
  const expectedKeys = ["instanceId", "pid", "releaseDigest", "releaseId", "schemaVersion"];
  if (!body
    || typeof body !== "object"
    || Array.isArray(body)
    || Object.getPrototypeOf(body) !== Object.prototype
    || JSON.stringify(Object.keys(body).sort()) !== JSON.stringify(expectedKeys)) {
    throw serverInputError("INTRANET_SERVER_STOP_INPUT_INVALID", "The stop request shape is invalid.");
  }
  return body;
}

function matchesServerIdentity(value) {
  return value.schemaVersion === "intranet-server-stop.v1"
    && value.releaseId === releaseId
    && value.releaseDigest === releaseDigest
    && value.instanceId === instanceId
    && value.pid === process.pid;
}

function serverInputError(code, message) {
  const error = new Error(message);
  error.status = 400;
  error.code = code;
  return error;
}

function pathsEqual(left, right) {
  const normalizedLeft = path.resolve(left);
  const normalizedRight = path.resolve(right);
  return process.platform === "win32"
    ? normalizedLeft.toLowerCase() === normalizedRight.toLowerCase()
    : normalizedLeft === normalizedRight;
}

function cleanupPidSync() {
  try {
    if (readFileSync(pidPath, "utf8").trim() === String(process.pid)) {
      rmSync(pidPath, { force: true });
    }
  } catch (error) {
    if (error?.code !== "ENOENT") {
      console.error(`Unable to remove intranet pid file: ${error?.message || String(error)}`);
    }
  }
}

function sendJson(response, status, payload) {
  return send(response, status, Buffer.from(JSON.stringify(payload)), "application/json; charset=utf-8");
}

function send(response, status, body, contentType) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
  });
  response.end(body);
}
