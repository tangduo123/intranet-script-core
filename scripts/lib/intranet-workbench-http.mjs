import { randomBytes } from "node:crypto";

const API_PREFIX = "/api/intranet";
const MAX_JSON_BODY_BYTES = 1_048_576;
const DEFAULT_REPORT_SESSION_TTL_MS = 2 * 60 * 1000;
const MAX_REPORT_SESSION_TTL_MS = 5 * 60 * 1000;
const DEFAULT_REPORT_SESSION_LIMIT = 64;
const REDACTED_OPENCODE_PREFLIGHT_CODES = new Set([
  "GENERATION_OPENCODE_AUTH_FAILED",
  "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED",
  "GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED",
  "GENERATION_OPENCODE_MODEL_UNAVAILABLE",
  "GENERATION_OPENCODE_NETWORK_TIMEOUT",
  "GENERATION_OPENCODE_PROXY_FAILED",
  "GENERATION_OPENCODE_REGION_UNAVAILABLE",
]);
const REPORT_SESSION_CSP = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "frame-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "navigate-to 'self'",
  "frame-ancestors 'self'",
  "sandbox allow-scripts allow-same-origin allow-downloads",
].join("; ");

export function createIntranetWorkbenchHttp({
  workbench,
  allowedActorId = "local-operator",
  reportSessionNow = () => Date.now(),
  reportSessionTtlMs = DEFAULT_REPORT_SESSION_TTL_MS,
  reportSessionLimit = DEFAULT_REPORT_SESSION_LIMIT,
} = {}) {
  if (!workbench) throw new Error("workbench is required");
  if (typeof reportSessionNow !== "function") throw new Error("reportSessionNow must be a function");
  if (
    !Number.isSafeInteger(reportSessionTtlMs)
    || reportSessionTtlMs < 1_000
    || reportSessionTtlMs > MAX_REPORT_SESSION_TTL_MS
  ) throw new Error("reportSessionTtlMs must be between 1000 and 300000 milliseconds");
  if (!Number.isSafeInteger(reportSessionLimit) || reportSessionLimit < 1 || reportSessionLimit > 256) {
    throw new Error("reportSessionLimit must be between 1 and 256");
  }

  const reportSessions = new Map();
  const reportSessionIdempotency = new Map();

  const currentReportSessionTime = () => {
    const value = Number(reportSessionNow());
    if (!Number.isFinite(value) || value < 0) throw new Error("reportSessionNow returned an invalid timestamp");
    return Math.trunc(value);
  };

  const deleteReportSession = (token) => {
    const session = reportSessions.get(token);
    if (!session) return;
    reportSessions.delete(token);
    if (reportSessionIdempotency.get(session.idempotencyIndex)?.token === token) {
      reportSessionIdempotency.delete(session.idempotencyIndex);
    }
  };

  const purgeReportSessions = (nowMs) => {
    for (const [token, session] of reportSessions) {
      if (session.expiresAtMs <= nowMs) deleteReportSession(token);
    }
  };

  const reserveReportSessionCapacity = () => {
    while (reportSessions.size >= reportSessionLimit) {
      const oldest = [...reportSessions.values()].sort((left, right) => (
        left.expiresAtMs - right.expiresAtMs || left.createdAtMs - right.createdAtMs
      ))[0];
      if (!oldest) break;
      deleteReportSession(oldest.token);
    }
  };

  const createReportSession = async ({ context, runId, body }) => {
    validateLockedStageContext(context, allowedActorId, { requireIdempotency: true });
    if (!hasExactKeys(body, ["expectedRunRecordDigest", "selectionOrder"])) {
      throw httpError(400, "RUN_REPORT_SESSION_INPUT_INVALID", "The report session input is invalid.");
    }
    const selectionOrder = body.selectionOrder;
    const expectedRunRecordDigest = String(body.expectedRunRecordDigest || "");
    if (!Number.isSafeInteger(selectionOrder) || selectionOrder < 0 || selectionOrder > 99) {
      throw httpError(400, "RUN_REPORT_SESSION_SELECTION_INVALID", "A valid frozen selection order is required.");
    }
    if (!/^[a-f0-9]{64}$/.test(expectedRunRecordDigest)) {
      throw httpError(400, "RUN_REPORT_SESSION_DIGEST_INVALID", "An exact RunRecord digest is required.");
    }
    const nowMs = currentReportSessionTime();
    purgeReportSessions(nowMs);
    const idempotencyIndex = `${context.projectId}\n${context.actorId}\n${context.idempotencyKey}`;
    const commandIdentity = `${String(runId || "")}\n${selectionOrder}\n${expectedRunRecordDigest}`;
    const prior = reportSessionIdempotency.get(idempotencyIndex);
    if (prior) {
      if (prior.commandIdentity !== commandIdentity) {
        throw httpError(409, "IDEMPOTENCY_KEY_REUSED", "The idempotency key was already used for different input.");
      }
      const active = reportSessions.get(prior.token);
      if (active && active.expiresAtMs > nowMs) return structuredClone(active.response);
      reportSessionIdempotency.delete(idempotencyIndex);
    }

    const detail = await workbench.getRun({ context, runId });
    const runIntent = detail?.runIntent;
    const runRecord = detail?.runRecord;
    if (
      !runIntent
      || !runRecord
      || !new Set(["blocked", "passed", "failed", "timed-out", "interrupted"]).has(runRecord.status)
      || runRecord.digest !== expectedRunRecordDigest
    ) {
      throw httpError(409, "RUN_REPORT_SESSION_DRIFT", "The terminal Run no longer matches the requested report lineage.");
    }
    if (!runIntent.selections.some((selection) => selection?.order === selectionOrder)) {
      throw httpError(409, "RUN_REPORT_SESSION_SELECTION_INVALID", "The frozen selection does not exist in this Run.");
    }
    const indexArtifacts = runRecord.artifacts.filter((artifact) => (
      artifact?.selectionOrder === selectionOrder
      && artifact?.kind === "html-report"
      && typeof artifact.relativePath === "string"
      && artifact.relativePath.endsWith("/html/index.html")
    ));
    if (indexArtifacts.length !== 1) {
      throw httpError(409, "RUN_REPORT_SESSION_UNAVAILABLE", "A complete sealed HTML report is unavailable for this selection.");
    }
    const indexArtifact = indexArtifacts[0];
    const reportPrefix = indexArtifact.relativePath.slice(0, -"index.html".length);
    const resources = new Map();
    for (const artifact of runRecord.artifacts) {
      if (
        artifact?.selectionOrder !== selectionOrder
        || !new Set(["html-report", "html-report-data", "html-resource"]).has(artifact?.kind)
        || typeof artifact.relativePath !== "string"
        || !artifact.relativePath.startsWith(reportPrefix)
      ) continue;
      const relativePath = artifact.relativePath.slice(reportPrefix.length);
      if (!isSafeReportRelativePath(relativePath) || resources.has(relativePath)) {
        throw httpError(409, "RUN_REPORT_SESSION_UNAVAILABLE", "The sealed HTML report resource map is invalid.");
      }
      resources.set(relativePath, {
        artifactId: artifact.id,
        digest: artifact.digest,
        contentType: artifact.contentType,
      });
    }
    if (resources.get("index.html")?.artifactId !== indexArtifact.id) {
      throw httpError(409, "RUN_REPORT_SESSION_UNAVAILABLE", "The sealed HTML report index is unavailable.");
    }

    reserveReportSessionCapacity();
    let token;
    do token = randomBytes(32).toString("base64url");
    while (reportSessions.has(token));
    const expiresAtMs = nowMs + reportSessionTtlMs;
    const responsePayload = {
      ok: true,
      reportUrl: `${API_PREFIX}/report-sessions/${token}/index.html`,
      expiresAt: new Date(expiresAtMs).toISOString(),
      runId: runIntent.id,
      selectionOrder,
    };
    const session = {
      token,
      idempotencyIndex,
      commandIdentity,
      createdAtMs: nowMs,
      expiresAtMs,
      context: { projectId: context.projectId, actorId: context.actorId, idempotencyKey: "" },
      runId: runIntent.id,
      runRecordDigest: runRecord.digest,
      resources,
      response: responsePayload,
    };
    reportSessions.set(token, session);
    reportSessionIdempotency.set(idempotencyIndex, { token, commandIdentity });
    return structuredClone(responsePayload);
  };

  const openReportSessionResource = async ({ token, relativePath }) => {
    const nowMs = currentReportSessionTime();
    purgeReportSessions(nowMs);
    const session = reportSessions.get(token);
    if (!session || !isSafeReportRelativePath(relativePath)) throw reportSessionResourceNotFound();
    let detail;
    try {
      detail = await workbench.getRun({ context: session.context, runId: session.runId });
    } catch {
      deleteReportSession(token);
      throw reportSessionResourceNotFound();
    }
    if (
      detail?.runRecord?.digest !== session.runRecordDigest
      || !new Set(["blocked", "passed", "failed", "timed-out", "interrupted"]).has(detail?.runRecord?.status)
    ) {
      deleteReportSession(token);
      throw reportSessionResourceNotFound();
    }
    const resource = session.resources.get(relativePath);
    if (!resource) throw reportSessionResourceNotFound();
    try {
      const opened = await workbench.getRunArtifact({
        context: session.context,
        runId: session.runId,
        artifactId: resource.artifactId,
      });
      if (
        opened?.artifact?.digest !== resource.digest
        || opened?.contentType !== resource.contentType
      ) throw new Error("report resource lineage changed");
      return opened;
    } catch {
      throw reportSessionResourceNotFound();
    }
  };

  return {
    async handle(request, response, url = new URL(request.url || "/", "http://127.0.0.1")) {
      const pathname = url.pathname;
      if (pathname !== API_PREFIX && !pathname.startsWith(`${API_PREFIX}/`)) return false;

      try {
        const context = requestContext(request);
        const reportSessionResource = matchReportSessionResourceRoute(pathname);
        if (request.method === "GET" && reportSessionResource) {
          if (reportSessionResource.invalid) throw reportSessionResourceNotFound();
          const opened = await openReportSessionResource(reportSessionResource);
          return sendReportSessionBytes(response, 200, opened.bytes, {
            contentType: opened.contentType,
            digest: opened.artifact.digest,
          });
        }
        if (request.method === "GET" && pathname === `${API_PREFIX}/tasks`) {
          return sendJson(response, 200, await workbench.listTasks({ context }));
        }
        if (request.method === "GET" && pathname === `${API_PREFIX}/generation/doctor`) {
          return sendJson(response, 200, await workbench.doctorGeneration({ context }));
        }
        if (request.method === "POST" && pathname === `${API_PREFIX}/generation/target`) {
          const body = await readJson(request);
          if (!hasExactKeys(body, ["baseUrl"])) {
            throw httpError(400, "GENERATION_TARGET_INPUT_INVALID", "Exactly one SUT base URL is required.");
          }
          if (typeof body.baseUrl !== "string") {
            throw httpError(400, "GENERATION_TARGET_INPUT_INVALID", "The SUT base URL must be a primitive string.");
          }
          if (typeof workbench.configureGenerationTarget !== "function") {
            throw httpError(
              409,
              "GENERATION_TARGET_CONFIGURATION_UNAVAILABLE",
              "The configured Generation runtime does not allow target changes from the workbench.",
            );
          }
          return sendJson(response, 200, await workbench.configureGenerationTarget({
            context,
            baseUrl: body.baseUrl,
          }));
        }
        if (request.method === "POST" && pathname === `${API_PREFIX}/generation/preflight`) {
          await readJson(request);
          if (typeof workbench.preflightGeneration !== "function") {
            throw httpError(
              409,
              "GENERATION_PREFLIGHT_UNAVAILABLE",
              "The configured Generation runtime does not expose explicit preflight.",
            );
          }
          return sendJson(response, 200, await workbench.preflightGeneration({ context }));
        }
        if (request.method === "POST" && pathname === `${API_PREFIX}/tasks`) {
          const body = await readJson(request);
          return sendJson(response, 201, await workbench.createTask({
            context,
            title: body.title,
            scenario: body.scenario,
          }));
        }
        if (request.method === "GET" && pathname === `${API_PREFIX}/governance`) {
          return sendJson(response, 200, await workbench.getGovernanceLog({ context }));
        }
        if (request.method === "POST" && pathname === `${API_PREFIX}/recover-last-good`) {
          await readJson(request);
          return sendJson(response, 200, await workbench.recoverLastGood({ context }));
        }
        if (request.method === "GET" && pathname === `${API_PREFIX}/datasets`) {
          return sendJson(response, 200, await workbench.listDatasets({ context }));
        }
        if (request.method === "POST" && pathname === `${API_PREFIX}/runs/preview`) {
          const body = await readJson(request);
          return sendJson(response, 200, await workbench.previewRun({
            context,
            selections: body.selections,
          }));
        }
        if (request.method === "GET" && pathname === `${API_PREFIX}/runs`) {
          return sendJson(response, 200, await workbench.listRuns({ context }));
        }
        if (request.method === "POST" && pathname === `${API_PREFIX}/runs`) {
          const body = await readJson(request);
          const operation = await withClientAbortSignal(request, response, (signal) => (
            workbench.createRun({
              context,
              selections: body.selections,
              previewDigest: body.previewDigest,
              confirm: body.confirm,
              signal,
            })
          ));
          if (operation.disconnected) return true;
          return sendJson(response, 201, operation.value);
        }
        const runArtifactRoute = matchRunArtifactRoute(pathname);
        if (runArtifactRoute && request.method === "GET") {
          const opened = await workbench.getRunArtifact({
            context,
            runId: runArtifactRoute.runId,
            artifactId: runArtifactRoute.artifactId,
          });
          return sendBytes(response, 200, opened.bytes, {
            contentType: opened.contentType,
            digest: opened.artifact.digest,
            artifactId: opened.artifact.id,
          });
        }
        const runRoute = matchRunRoute(pathname);
        if (runRoute && !runRoute.action && request.method === "GET") {
          return sendJson(response, 200, await workbench.getRun({
            context,
            runId: runRoute.runId,
          }));
        }
        if (runRoute?.action === "maintenance-handoff" && request.method === "GET") {
          return sendJson(response, 200, await workbench.getRunMaintenanceHandoff({
            context,
            runId: runRoute.runId,
          }));
        }
        if (runRoute?.action === "maintenance-handoff" && request.method === "POST") {
          const body = await readJson(request);
          return sendJson(response, 201, await workbench.createRunMaintenanceHandoff({
            context,
            runId: runRoute.runId,
            expectedRunRecordDigest: body.expectedRunRecordDigest,
            expectedClassificationDigest: body.expectedClassificationDigest,
            confirm: body.confirm,
          }));
        }
        if (runRoute?.action === "report-sessions" && request.method === "POST") {
          const body = await readJson(request);
          return sendJson(response, 201, await createReportSession({
            context,
            runId: runRoute.runId,
            body,
          }));
        }
        if (runRoute?.action === "cancel" && request.method === "POST") {
          await readJson(request);
          return sendJson(response, 200, await workbench.cancelRun({
            context,
            runId: runRoute.runId,
          }));
        }
        if (request.method === "POST" && pathname === `${API_PREFIX}/datasets`) {
          const body = await readJson(request);
          return sendJson(response, 201, await workbench.saveDataset({
            context,
            datasetId: body.datasetId,
            expectedVersion: body.expectedVersion,
            name: body.name,
            jsonText: body.jsonText,
          }));
        }
        const scriptVersionRoute = matchScriptVersionRoute(pathname);
        if (scriptVersionRoute?.action === "approve" && request.method === "POST") {
          const body = await readJson(request);
          return sendJson(response, 200, await workbench.approveScriptVersion({
            context,
            taskId: scriptVersionRoute.taskId,
            scriptVersionId: scriptVersionRoute.scriptVersionId,
            expectedScriptVersion: body.expectedScriptVersion,
            expectedScriptDigest: body.expectedScriptDigest,
            expectedCurrentPointerVersion: body.expectedCurrentPointerVersion,
            confirm: body.confirm,
          }));
        }
        if (scriptVersionRoute?.action === "reject" && request.method === "POST") {
          const body = await readJson(request);
          return sendJson(response, 200, await workbench.rejectScriptVersion({
            context,
            taskId: scriptVersionRoute.taskId,
            scriptVersionId: scriptVersionRoute.scriptVersionId,
            expectedScriptVersion: body.expectedScriptVersion,
            expectedScriptDigest: body.expectedScriptDigest,
            reason: body.reason,
          }));
        }
        if (scriptVersionRoute && !scriptVersionRoute.action && request.method === "GET") {
          return sendJson(response, 200, await workbench.getScriptVersion({
            context,
            taskId: scriptVersionRoute.taskId,
            scriptVersionId: scriptVersionRoute.scriptVersionId,
          }));
        }
        if (scriptVersionRoute?.action === "archive" && request.method === "POST") {
          const body = await readJson(request);
          return sendJson(response, 200, await workbench.archiveScriptVersion({
            context,
            taskId: scriptVersionRoute.taskId,
            scriptVersionId: scriptVersionRoute.scriptVersionId,
            expectedLifecycleVersion: body.expectedLifecycleVersion,
            reason: body.reason,
          }));
        }
        if (scriptVersionRoute?.action === "restore" && request.method === "POST") {
          const body = await readJson(request);
          return sendJson(response, 200, await workbench.restoreScriptVersion({
            context,
            taskId: scriptVersionRoute.taskId,
            scriptVersionId: scriptVersionRoute.scriptVersionId,
            expectedLifecycleVersion: body.expectedLifecycleVersion,
          }));
        }
        if (scriptVersionRoute?.action === "compare" && request.method === "GET") {
          return sendJson(response, 200, await workbench.compareScriptVersions({
            context,
            taskId: scriptVersionRoute.taskId,
            scriptVersionId: scriptVersionRoute.scriptVersionId,
            againstScriptVersionId: url.searchParams.get("against"),
          }));
        }
        const taskRoute = matchTaskRoute(pathname);
        const lockedStage = taskRoute ? lockedStageError(taskRoute.action) : null;
        if (lockedStage && new Set(["GET", "POST"]).has(request.method)) {
          validateLockedStageContext(context, allowedActorId, {
            requireIdempotency: request.method === "POST",
          });
          return sendError(response, 409, lockedStage.code, lockedStage.message, {
            taskId: taskRoute.taskId,
            stage: taskRoute.action,
            availableIn: lockedStage.availableIn,
          });
        }
        if (taskRoute && request.method === "GET" && !taskRoute.action) {
          return sendJson(response, 200, await workbench.getTask({ context, taskId: taskRoute.taskId }));
        }
        if (taskRoute?.action === "preflight" && request.method === "GET") {
          return sendJson(response, 200, await workbench.preflightTask({ context, taskId: taskRoute.taskId }));
        }
        if (taskRoute?.action === "script-versions" && request.method === "GET") {
          return sendJson(response, 200, await workbench.listScriptVersions({ context, taskId: taskRoute.taskId }));
        }
        if (taskRoute?.action === "generate" && request.method === "POST") {
          const body = await readJson(request);
          const operation = await withClientAbortSignal(request, response, (signal) => (
            workbench.generateScriptCandidate({
              context,
              taskId: taskRoute.taskId,
              expectedTaskVersion: body.expectedTaskVersion,
              expectedTaskDigest: body.expectedTaskDigest,
              profileRef: body.profileRef,
              signal,
            })
          ));
          if (operation.disconnected) return true;
          return sendJson(response, 201, operation.value);
        }
        if (taskRoute?.action === "bind-dataset" && request.method === "POST") {
          const body = await readJson(request);
          return sendJson(response, 200, await workbench.bindDataset({
            context,
            taskId: taskRoute.taskId,
            expectedTaskVersion: body.expectedTaskVersion,
            datasetId: body.datasetId,
            datasetVersion: body.datasetVersion,
            datasetDigest: body.datasetDigest,
          }));
        }
        if (taskRoute?.action === "archive" && request.method === "POST") {
          const body = await readJson(request);
          return sendJson(response, 200, await workbench.archiveTask({
            context,
            taskId: taskRoute.taskId,
            expectedVersion: body.expectedVersion,
            reason: body.reason,
          }));
        }
        if (taskRoute?.action === "restore" && request.method === "POST") {
          const body = await readJson(request);
          return sendJson(response, 200, await workbench.restoreTask({
            context,
            taskId: taskRoute.taskId,
            expectedVersion: body.expectedVersion,
          }));
        }
        return sendError(response, 404, "INTRANET_ROUTE_NOT_FOUND", "The requested intranet route was not found.");
      } catch (error) {
        return sendCaughtError(response, error);
      }
    },
  };
}

function lockedStageError(action) {
  return {
    approve: {
      code: "SCRIPT_APPROVAL_UNAVAILABLE",
      message: "Script approval is unavailable until a reviewed ScriptVersion exists.",
      availableIn: "MVP1_SCRIPT_LIFECYCLE",
    },
    execute: {
      code: "EXECUTION_REQUIRES_PROJECT_RUN",
      message: "Execution is available only through the governed project Run contract.",
      availableIn: "MVP1_PROJECT_RUN",
    },
    results: {
      code: "RESULTS_REQUIRE_PROJECT_RUN",
      message: "Results are available only after the governed project Run contract records a Run.",
      availableIn: "MVP1_PROJECT_RUN",
    },
  }[action] || null;
}

function validateLockedStageContext(context, allowedActorId, { requireIdempotency = true } = {}) {
  if (!context.actorId) {
    throw httpError(401, "ACTOR_REQUIRED", "A local operator identity is required.");
  }
  if (context.actorId !== allowedActorId) {
    throw httpError(403, "ACTOR_FORBIDDEN", "The current operator is not allowed to use this local workbench.");
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(context.projectId)) {
    throw httpError(400, "PROJECT_ID_INVALID", "A valid explicit project ID is required.");
  }
  if (requireIdempotency && !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{7,159}$/.test(context.idempotencyKey)) {
    throw httpError(400, "IDEMPOTENCY_KEY_INVALID", "A stable idempotency key is required.");
  }
}

function matchTaskRoute(pathname) {
  const match = /^\/api\/intranet\/tasks\/([^/]+)(?:\/(preflight|bind-dataset|archive|restore|generate|script-versions|approve|execute|results))?$/.exec(pathname);
  if (!match) return null;
  try {
    return { taskId: decodeURIComponent(match[1]), action: match[2] || "" };
  } catch {
    throw httpError(400, "TASK_ID_INVALID", "The task identifier is not valid URL text.");
  }
}

function matchRunRoute(pathname) {
  const match = /^\/api\/intranet\/runs\/([^/]+)(?:\/(cancel|maintenance-handoff|report-sessions))?$/.exec(pathname);
  if (!match) return null;
  try {
    return { runId: decodeURIComponent(match[1]), action: match[2] || "" };
  } catch {
    throw httpError(400, "RUN_ID_INVALID", "The Run identifier is not valid URL text.");
  }
}

function matchReportSessionResourceRoute(pathname) {
  const prefix = `${API_PREFIX}/report-sessions/`;
  if (!pathname.startsWith(prefix)) return null;
  const remainder = pathname.slice(prefix.length);
  const separator = remainder.indexOf("/");
  if (separator <= 0) return { invalid: true };
  const token = remainder.slice(0, separator);
  const encodedRelativePath = remainder.slice(separator + 1);
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !encodedRelativePath) return { invalid: true };
  const segments = encodedRelativePath.split("/");
  const decoded = [];
  for (const segment of segments) {
    if (!segment) return { invalid: true };
    let value;
    try {
      value = decodeURIComponent(segment);
    } catch {
      return { invalid: true };
    }
    if (
      !value
      || value === "."
      || value === ".."
      || value.includes("/")
      || value.includes("\\")
      || /[\u0000-\u001f\u007f]/.test(value)
    ) return { invalid: true };
    decoded.push(value);
  }
  return { token, relativePath: decoded.join("/") };
}

function isSafeReportRelativePath(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 2_048 || value.startsWith("/")) return false;
  const segments = value.split("/");
  return segments.every((segment) => (
    segment.length > 0
    && segment !== "."
    && segment !== ".."
    && !segment.includes("\\")
    && !/[\u0000-\u001f\u007f]/.test(segment)
  ));
}

function hasExactKeys(value, expectedKeys) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const actual = Object.keys(value).sort();
  const expected = [...expectedKeys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function reportSessionResourceNotFound() {
  return httpError(404, "RUN_REPORT_SESSION_RESOURCE_NOT_FOUND", "The report session resource was not found.");
}

function matchRunArtifactRoute(pathname) {
  const match = /^\/api\/intranet\/runs\/([^/]+)\/artifacts\/([^/]+)$/.exec(pathname);
  if (!match) return null;
  try {
    return {
      runId: decodeURIComponent(match[1]),
      artifactId: decodeURIComponent(match[2]),
    };
  } catch {
    throw httpError(400, "RUN_ARTIFACT_ID_INVALID", "The Run artifact identifier is not valid URL text.");
  }
}

function matchScriptVersionRoute(pathname) {
  const match = /^\/api\/intranet\/tasks\/([^/]+)\/script-versions\/([^/]+)(?:\/(approve|reject|archive|restore|compare))?$/.exec(pathname);
  if (!match) return null;
  try {
    return {
      taskId: decodeURIComponent(match[1]),
      scriptVersionId: decodeURIComponent(match[2]),
      action: match[3] || "",
    };
  } catch {
    throw httpError(400, "SCRIPT_VERSION_ID_INVALID", "The ScriptVersion identifier is not valid URL text.");
  }
}

function requestContext(request) {
  return {
    projectId: requestHeader(request, "X-AIAUTOTEST-PROJECT"),
    actorId: requestHeader(request, "X-AIAUTOTEST-ACTOR"),
    idempotencyKey: requestHeader(request, "Idempotency-Key"),
  };
}

function requestHeader(request, name) {
  if (typeof request?.headers?.get === "function") return request.headers.get(name) || "";
  const value = request?.headers?.[name.toLowerCase()];
  return Array.isArray(value) ? value[0] || "" : String(value || "");
}

async function readJson(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_JSON_BODY_BYTES) {
      throw httpError(413, "REQUEST_BODY_TOO_LARGE", "The JSON request body is too large.");
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw httpError(400, "REQUEST_JSON_INVALID", "The request body is not valid JSON.");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw httpError(400, "REQUEST_JSON_OBJECT_REQUIRED", "The request body must be a JSON object.");
  }
  return parsed;
}

async function withClientAbortSignal(request, response, operation) {
  const controller = new AbortController();
  const disconnectReason = httpError(
    499,
    "RUN_CLIENT_DISCONNECTED",
    "The Run request client disconnected before the operation completed.",
  );
  const abort = () => {
    if (!controller.signal.aborted) controller.abort(disconnectReason);
  };
  const abortOnResponseClose = () => {
    if (!response.writableEnded) abort();
  };
  request.once("aborted", abort);
  response.once("close", abortOnResponseClose);
  try {
    const value = await operation(controller.signal);
    if (controller.signal.aborted || response.destroyed) return { disconnected: true };
    return { disconnected: false, value };
  } catch (error) {
    if (controller.signal.aborted || response.destroyed) return { disconnected: true };
    throw error;
  } finally {
    request.off("aborted", abort);
    response.off("close", abortOnResponseClose);
  }
}

function sendCaughtError(response, error) {
  const hasExplicitStatus = isHttpErrorStatus(error?.status);
  const status = hasExplicitStatus ? Number(error.status) : 500;
  const code = hasExplicitStatus && typeof error?.code === "string" && error.code
    ? error.code
    : "INTRANET_INTERNAL_ERROR";
  const redactOpenCodePreflight = REDACTED_OPENCODE_PREFLIGHT_CODES.has(code);
  const message = redactOpenCodePreflight
    ? "The installed OpenCode runtime is not ready."
    : !hasExplicitStatus || status === 500
      ? "An internal intranet workbench error occurred."
      : String(error?.message || "The intranet request failed.");
  const safeDiagnostics = sanitizeGenerationDiagnostics(error?.details?.diagnostics);
  const details = !hasExplicitStatus || status === 500 || redactOpenCodePreflight
    ? (safeDiagnostics ? { diagnostics: safeDiagnostics } : undefined)
    : error?.details;
  return sendError(response, status, code, message, details);
}

function sanitizeGenerationDiagnostics(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const auditId = value.auditId === null ? null : String(value.auditId || "");
  const generationRequestId = String(value.generationRequestId || "");
  const taskId = String(value.taskId || "");
  const phase = String(value.phase || "");
  if (
    (auditId !== null && !/^AUD-\d{6}$/u.test(auditId))
    || !/^GEN-[A-Z0-9]{24}$/u.test(generationRequestId)
    || !/^AUT-\d{6}$/u.test(taskId)
    || !new Set([
      "agent-flow",
      "configuration",
      "finalization",
      "generation",
      "generation-process",
      "playwright-validation",
    ]).has(phase)
    || !Number.isSafeInteger(value.durationMs)
    || value.durationMs < 0
    || value.governancePath !== "/api/intranet/governance"
  ) return null;
  return {
    auditId,
    generationRequestId,
    taskId,
    phase,
    durationMs: value.durationMs,
    governancePath: "/api/intranet/governance",
  };
}

function sendError(response, status, code, message, details) {
  return sendJson(response, status, {
    ok: false,
    code,
    message,
    ...(details === undefined ? {} : { details }),
  });
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  response.end(JSON.stringify(payload));
  return true;
}

function sendBytes(response, status, bytes, { contentType, digest, artifactId }) {
  response.writeHead(status, {
    "Content-Type": contentType,
    "Content-Length": bytes.length,
    "Cache-Control": "no-store",
    "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'",
    "X-Content-Type-Options": "nosniff",
    "X-Content-SHA256": digest,
    "X-Artifact-Id": artifactId,
  });
  response.end(bytes);
  return true;
}

function sendReportSessionBytes(response, status, bytes, { contentType, digest }) {
  response.writeHead(status, {
    "Content-Type": contentType,
    "Content-Length": bytes.length,
    "Cache-Control": "no-store",
    "Content-Security-Policy": REPORT_SESSION_CSP,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Content-SHA256": digest,
  });
  response.end(bytes);
  return true;
}

function isHttpErrorStatus(value) {
  const status = Number(value);
  return Number.isInteger(status) && status >= 400 && status <= 599;
}

function httpError(status, code, message, details) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  if (details !== undefined) error.details = details;
  return error;
}
