import nodeTest from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

let chromium = null;
try {
  ({ chromium } = await import("@playwright/test"));
} catch {
  const explicitEntry = process.env.AIAUTOTEST_PLAYWRIGHT_TEST_ENTRY;
  if (explicitEntry) ({ chromium } = await import(pathToFileURL(explicitEntry).href));
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.join(root, ".playwright-browsers");
const test = chromium ? nodeTest : nodeTest.skip;

test("HTML 报告只通过同源鉴权会话打开，普通 artifact 仍保持原有 blob 行为", async () => {
  const fixture = makeRunFixture();
  fixture.reportSessionHandler = async () => {
    await delay(90);
    return {
      status: 201,
      payload: {
        ok: true,
        reportUrl: "/api/intranet/report-sessions/SESSION-000001/index.html?token=secret-report-token",
        expiresAt: "2026-07-30T09:10:00.000Z",
        runId: "RUN-000001",
        selectionOrder: 0,
      },
    };
  };
  fixture.artifactHandler = async () => {
    await delay(90);
    return { body: "ordinary attachment", contentType: "text/plain; charset=utf-8" };
  };
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await installArtifactBlobAudit(page);
    await page.goto(app.url);

    await page.getByRole("heading", { name: "确定性执行" }).waitFor();
    await page.locator('[data-run-task-id="AUT-000001"] input[type="checkbox"]').check();
    await page.locator('[data-run-task-id="AUT-000002"] input[type="checkbox"]').check();
    await page.locator('[data-run-task-id="AUT-000002"] [data-run-move="up"]').click();
    await page.getByRole("button", { name: "预览冻结清单" }).click();

    await page.getByText("冻结预览摘要", { exact: true }).waitFor();
    assert.deepEqual(app.previewRequests.at(-1)?.body, {
      selections: [
        { taskId: "AUT-000002", scriptVersionId: "SCRIPT-000002" },
        { taskId: "AUT-000001", scriptVersionId: "SCRIPT-000001" },
      ],
    });
    const previewRows = page.locator("#runPreviewSelections > li");
    assert.equal(await previewRows.count(), 2);
    assert.match(await previewRows.nth(0).textContent(), /AUT-000002.*SCRIPT-000002/s);
    const frozenText = await page.locator("#runPreviewSelections").textContent();
    for (const frozenFact of [
      "AUT-000002 · v2",
      `SCRIPT-000002 · v3 · ${"d".repeat(64)}`,
      `PROFILE-000002 · v4 · ${"e".repeat(64)}`,
      `DATASET-1 · v5 · ${"1".repeat(64)}`,
      `renewal-record · #0 · ${"3".repeat(64)}`,
      `checkout-record · #0 · ${"4".repeat(64)}`,
    ]) {
      assert.match(frozenText, new RegExp(frozenFact.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    }

    const execute = page.getByRole("button", { name: "确认并运行" });
    assert.equal(await execute.isDisabled(), true, "explicit confirmation gates the mutation");
    await page.getByRole("checkbox", { name: "我已核对顺序、冻结版本、摘要与阻断项。" }).check();
    await execute.click();

    await page.getByText("passed", { exact: true }).first().waitFor();
    assert.deepEqual(app.runRequests.at(-1)?.body, {
      confirm: true,
      previewDigest: fixture.preview.previewDigest,
      selections: [
        { taskId: "AUT-000002", scriptVersionId: "SCRIPT-000002" },
        { taskId: "AUT-000001", scriptVersionId: "SCRIPT-000001" },
      ],
    });
    assert.match(app.runRequests.at(-1)?.headers["idempotency-key"] || "", /^ui-create-run-/);
    assert.equal(await page.locator('#runHistoryList a[href="#runDetail"]').count(), 1);
    const reportAction = page.getByRole("button", { name: "打开 Playwright 报告 ARTIFACT-000001" });
    await reportAction.waitFor();
    const artifactText = await page.locator("#runArtifacts").textContent();
    for (const rawMetadata of [
      "ARTIFACT-000001",
      "html-report",
      "text/html; charset=utf-8",
      "runs/RUN-000001/report/index.html",
      "6".repeat(64),
      "selectionOrder0",
    ]) assert.match(artifactText, new RegExp(rawMetadata.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.equal(await page.locator("#runArtifacts a").count(), 0, "the authenticated endpoint is never exposed as a direct link");

    await reportAction.focus();
    await page.keyboard.press("Enter");
    const loadingReportAction = page.getByRole("button", { name: "正在创建报告会话 ARTIFACT-000001…" });
    await loadingReportAction.waitFor();
    assert.equal(await loadingReportAction.isDisabled(), true);
    await page.waitForFunction(() => globalThis.__artifactBlobAudit.clicks.length === 1);
    assert.equal(app.reportSessionRequests.length, 1);
    assert.equal(app.reportSessionRequests[0].pathname, "/api/intranet/runs/RUN-000001/report-sessions");
    assert.deepEqual(app.reportSessionRequests[0].body, {
      selectionOrder: 0,
      expectedRunRecordDigest: fixture.createdRun.runRecord.digest,
    });
    assert.match(app.reportSessionRequests[0].headers["idempotency-key"] || "", /^ui-report-session-/);
    assert.equal(app.reportSessionRequests[0].headers["x-aiautotest-project"], "project-local");
    assert.equal(app.reportSessionRequests[0].headers["x-aiautotest-actor"], "local-operator");
    assert.equal(app.artifactRequests.length, 0, "html-report index is never fetched as a standalone blob");
    assert.deepEqual((await page.evaluate(() => globalThis.__artifactBlobAudit)).created, []);
    assert.equal(await page.locator("body").evaluate((body) => body.innerHTML.includes("secret-report-token")), false);

    const attachmentAction = page.getByRole("button", { name: "打开 artifact ARTIFACT-000002" });
    await attachmentAction.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => globalThis.__artifactBlobAudit.clicks.length === 2);
    assert.equal(app.artifactRequests.length, 1);
    assert.equal(app.artifactRequests[0].pathname, "/api/intranet/runs/RUN-000001/artifacts/ARTIFACT-000002");
    await page.waitForFunction(() => globalThis.__artifactBlobAudit.revoked.length === 1);
    const blobAudit = await page.evaluate(() => globalThis.__artifactBlobAudit);
    assert.deepEqual(blobAudit.created, ["blob:test-artifact-1"]);
    assert.deepEqual(blobAudit.revoked, ["blob:test-artifact-1"]);
    assert.deepEqual(blobAudit.clicks, [
      {
        href: `${new URL(app.url).origin}/api/intranet/report-sessions/SESSION-000001/index.html?token=secret-report-token`,
        download: "",
        target: "_blank",
        rel: "noopener noreferrer",
      },
      {
        href: "blob:test-artifact-1",
        download: "",
        target: "_blank",
        rel: "noopener noreferrer",
      },
    ]);
    assert.match(await page.locator("#runResultSummary").textContent(), /passed.*2/s);
  } finally {
    await browser.close();
    await app.close();
  }
});

async function installArtifactBlobAudit(page) {
  await page.addInitScript(() => {
    const audit = { created: [], revoked: [], clicks: [] };
    Object.defineProperty(globalThis, "__artifactBlobAudit", { value: audit });
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: () => {
        const objectUrl = `blob:test-artifact-${audit.created.length + 1}`;
        audit.created.push(objectUrl);
        return objectUrl;
      },
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: (objectUrl) => audit.revoked.push(objectUrl),
    });
    HTMLAnchorElement.prototype.click = function clickArtifactAnchor() {
      audit.clicks.push({
        href: this.href,
        download: this.download,
        target: this.target,
        rel: this.rel,
      });
    };
  });
}

test("报告会话失败不泄露后端或 bearer URL，并用同一幂等键支持键盘重试", async () => {
  const fixture = makeRunFixture();
  fixture.runHistory = [fixture.createdRun];
  fixture.reportSessionHandler = async (_runId, _request, count) => count === 1
    ? { status: 503, payload: { ok: false, code: "INTRANET_INTERNAL_ERROR", message: "raw backend detail" } }
    : {
        status: 201,
        payload: {
          ok: true,
          reportUrl: "/api/intranet/report-sessions/SESSION-RETRY/index.html?token=retry-secret-token",
          expiresAt: "2026-07-30T09:10:00.000Z",
          runId: "RUN-000001",
          selectionOrder: 0,
        },
      };
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await installArtifactBlobAudit(page);
    await page.goto(app.url);

    await page.getByRole("button", { name: "打开 Playwright 报告 ARTIFACT-000001" }).click();
    await page.getByText("无法创建安全报告会话。请重试。", { exact: true }).waitFor();
    assert.equal(await page.getByText("raw backend detail", { exact: true }).count(), 0);
    const retry = page.getByRole("button", { name: "重试报告会话 ARTIFACT-000001" });
    assert.equal(await retry.count(), 1, "the failed action is explicitly labelled as retryable");
    assert.equal(app.reportSessionRequests.length, 1);

    await retry.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => globalThis.__artifactBlobAudit.clicks.length === 1);
    assert.equal(app.reportSessionRequests.length, 2);
    assert.equal(
      app.reportSessionRequests[1].headers["idempotency-key"],
      app.reportSessionRequests[0].headers["idempotency-key"],
      "retry uses the same immutable report-session command key",
    );
    assert.deepEqual(app.reportSessionRequests[1].body, app.reportSessionRequests[0].body);
    assert.equal(app.artifactRequests.length, 0);
    assert.deepEqual((await page.evaluate(() => globalThis.__artifactBlobAudit)).created, []);
    assert.equal(await page.locator("body").evaluate((body) => body.innerHTML.includes("retry-secret-token")), false);
    assert.equal(await page.locator("#runArtifacts .run-artifact-error").count(), 0);
    await page.getByRole("button", { name: "打开 Playwright 报告 ARTIFACT-000001" }).waitFor();
  } finally {
    await browser.close();
    await app.close();
  }
});

test("确定性分类与原生 Playwright 事实分栏呈现且不改写 expected failure", async () => {
  const fixture = makeClassifiedRunFixture();
  fixture.runHistory = [fixture.createdRun];
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);

    const classification = page.locator(".run-classification");
    await classification.waitFor();
    const classificationText = await classification.textContent();
    for (const fact of [
      "intranet-run-classification.v2",
      "RUN-000001-EXEC-1",
      "failed",
      "RUN-CLASSIFY-FAILURE-ASSERTION",
      "ASSERTION_MISMATCH",
      "assertion",
      "RUN-000001-EXEC-2",
      "passed",
      "RUN-CLASSIFY-NATIVE-PASS",
      "PLAYWRIGHT_EXPECTED",
      "3".repeat(64),
    ]) assert.match(classificationText, new RegExp(fact));

    const nativeFacts = page.locator("#runExecutions .run-native-facts");
    assert.equal(await nativeFacts.count(), 2);
    assert.match(await nativeFacts.nth(0).textContent(), /expectedStatus.*passed.*actualStatus.*failed.*nativeOutcome.*unexpected/s);
    assert.match(await nativeFacts.nth(1).textContent(), /expectedStatus.*failed.*actualStatus.*failed.*nativeOutcome.*expected/s);
    assert.equal(
      await page.locator('#runExecutions .raw-status[data-status="failed"]').count(),
      4,
      "actual and attempt status words remain the native Playwright values",
    );
    assert.match(await page.locator(".run-history-classification").textContent(), /passed 1.*failed 1/s);
    assert.equal(await page.locator('#runResultStatus[data-status="failed"]').textContent(), "failed");
  } finally {
    await browser.close();
    await app.close();
  }
});

test("只有显式键盘操作才创建不可变后续维护交接，并诚实呈现失败、重试与零 AI dispatch", async () => {
  const fixture = makeClassifiedRunFixture();
  fixture.runHistory = [fixture.createdRun];
  fixture.maintenanceHandoffHandler = async (_runId, _observed, count) => {
    await delay(90);
    return count === 1
      ? { status: 503, payload: { ok: false, code: "INTRANET_INTERNAL_ERROR", message: "raw maintenance backend detail" } }
      : { status: 201, payload: { ok: true, maintenanceHandoff: makeMaintenanceHandoff(fixture.createdRun) } };
  };
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);

    await page.getByText("此操作只创建不可变的后续维护交接引用；现在不会调用 AI、Healer、OpenCode、模型或 MCP。", { exact: true }).waitFor();
    assert.equal(app.maintenanceHandoffRequests.length, 0, "reading a result never dispatches maintenance");
    const confirmation = page.getByRole("checkbox", { name: "我确认只创建此 Run 的不可变维护交接引用，不启动 AI 或 Healer。" });
    const create = page.getByRole("button", { name: "创建后续维护交接" });
    assert.equal(await create.isDisabled(), true);
    await confirmation.focus();
    await page.keyboard.press("Space");
    assert.equal(await create.isDisabled(), false);

    await create.focus();
    await page.keyboard.press("Enter");
    const loading = page.getByRole("button", { name: "正在创建不可变维护交接…" });
    await loading.waitFor();
    assert.equal(await loading.isDisabled(), true);
    await page.getByText("维护交接未创建。请基于当前结果重试。", { exact: true }).waitFor();
    assert.equal(await page.getByText("raw maintenance backend detail", { exact: true }).count(), 0);
    assert.equal(app.maintenanceHandoffRequests.length, 1);

    const retry = page.getByRole("button", { name: "重试创建后续维护交接" });
    await retry.focus();
    await page.keyboard.press("Enter");
    await page.getByText("维护交接已创建；dispatch 保持 not-invoked。", { exact: true }).waitFor();
    assert.equal(app.maintenanceHandoffRequests.length, 2);
    assert.deepEqual(app.maintenanceHandoffRequests[0].body, {
      confirm: true,
      expectedRunRecordDigest: fixture.createdRun.runRecord.digest,
      expectedClassificationDigest: fixture.createdRun.classification.digest,
    });
    assert.deepEqual(app.maintenanceHandoffRequests[1].body, app.maintenanceHandoffRequests[0].body);
    assert.equal(
      app.maintenanceHandoffRequests[1].headers["idempotency-key"],
      app.maintenanceHandoffRequests[0].headers["idempotency-key"],
      "retry reuses the same immutable command key",
    );
    assert.match(app.maintenanceHandoffRequests[0].headers["idempotency-key"] || "", /^ui-run-maintenance-handoff-/);
    assert.equal(app.maintenanceHandoffRequests[0].headers["x-aiautotest-project"], "project-local");
    assert.equal(app.maintenanceHandoffRequests[0].headers["x-aiautotest-actor"], "local-operator");
    const handoffText = await page.locator(".run-maintenance-handoff").textContent();
    for (const immutableFact of [
      "MAINT-RUN-000001",
      "ready-for-later-maintenance",
      "not-invoked",
      "later-ai-or-healer-maintenance-flow",
      "1".repeat(64),
    ]) assert.match(handoffText, new RegExp(immutableFact));

    await page.getByRole("button", { name: "English" }).click();
    await page.getByText("This action only creates an immutable later-maintenance handoff reference; it does not invoke AI, Healer, OpenCode, a model, or MCP now.", { exact: true }).waitFor();
    await page.getByText("The maintenance handoff exists; dispatch remains not-invoked.", { exact: true }).waitFor();
  } finally {
    await browser.close();
    await app.close();
  }
});

test("HEALER_FIXME 只能形成 blocked / quarantined 事实且 passed 保持为零", async () => {
  const fixture = makeBlockedRunFixture();
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.locator('[data-run-task-id="AUT-000001"] input[type="checkbox"]').check();
    await page.getByText(/HEALER_FIXME.*blocked \/ quarantined/).waitFor();
    await page.getByRole("button", { name: "预览冻结清单" }).click();
    await page.getByText("RUN_SCRIPT_NON_EXECUTING", { exact: true }).waitFor();

    await page.getByRole("checkbox", { name: "我已核对顺序、冻结版本、摘要与阻断项。" }).check();
    const execute = page.getByRole("button", { name: "确认并运行" });
    assert.equal(await execute.isDisabled(), false, "the explicit blocked fact may be recorded");
    await execute.click();

    await page.locator('#runResultStatus[data-status="blocked"]').waitFor();
    const summary = await page.locator("#runResultSummary").evaluate((list) => Object.fromEntries(
      [...list.children].map((row) => [row.querySelector("dt")?.textContent, Number(row.querySelector("dd")?.textContent)]),
    ));
    assert.equal(summary.passed, 0);
    assert.equal(summary.blocked, 1);
    assert.equal(summary.quarantined, 1);
    await page.getByText("non-executing · HEALER_FIXME", { exact: true }).waitFor();
    await page.getByText("响应没有返回 artifact 元数据。", { exact: true }).waitFor();
    assert.equal(await page.locator("#runArtifacts button").count(), 0, "no action is invented without artifact metadata");
  } finally {
    await browser.close();
    await app.close();
  }
});

test("返回 running 事实后取消会调用显式端点并呈现 interrupted 原始状态", async () => {
  const fixture = makeRunningRunFixture();
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.locator('[data-run-task-id="AUT-000001"] input[type="checkbox"]').check();
    await page.locator('[data-run-task-id="AUT-000002"] input[type="checkbox"]').check();
    await page.getByRole("button", { name: "预览冻结清单" }).click();
    await page.getByRole("checkbox", { name: "我已核对顺序、冻结版本、摘要与阻断项。" }).check();
    await page.getByRole("button", { name: "确认并运行" }).click();

    await page.locator('#runResultStatus[data-status="running"]').waitFor();
    await page.getByRole("button", { name: "取消运行" }).click();
    await page.locator('#runResultStatus[data-status="interrupted"]').waitFor();
    assert.equal(app.cancelRequests.length, 1);
    assert.equal(app.cancelRequests[0].pathname, "/api/intranet/runs/RUN-000001/cancel");
    assert.deepEqual(app.cancelRequests[0].body, {});
    assert.match(app.cancelRequests[0].headers["idempotency-key"] || "", /^ui-cancel-run-/);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("长运行会从历史发现服务端 run id，再走真实取消端点而非仅停止等待", async () => {
  const fixture = makeRunningRunFixture();
  let createStarted = false;
  let releaseCreate = () => {};
  const createGate = new Promise((resolve) => {
    releaseCreate = resolve;
  });
  fixture.createRunHandler = async (observed) => {
    createStarted = true;
    fixture.createdRun.runIntent.idempotencyKey = observed.headers["idempotency-key"];
    return createGate;
  };
  fixture.runHistoryHandler = async () => ({
    payload: {
      ok: true,
      runs: createStarted ? [fixture.createdRun] : [],
      recovery: { source: "current", stale: false },
    },
  });
  fixture.cancelRunHandler = async () => {
    releaseCreate(fixture.cancelledRun);
    return fixture.cancelledRun;
  };
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.locator('[data-run-task-id="AUT-000001"] input[type="checkbox"]').check();
    await page.locator('[data-run-task-id="AUT-000002"] input[type="checkbox"]').check();
    await page.getByRole("button", { name: "预览冻结清单" }).click();
    await page.getByRole("checkbox", { name: "我已核对顺序、冻结版本、摘要与阻断项。" }).check();
    await page.getByRole("button", { name: "确认并运行" }).click();

    await page.getByRole("button", { name: "取消运行" }).waitFor();
    await page.locator('#runResultStatus[data-status="running"]').waitFor();
    await page.getByRole("button", { name: "取消运行" }).click();
    await page.locator('#runResultStatus[data-status="interrupted"]').waitFor();
    assert.equal(app.cancelRequests.length, 1);
    assert.equal(app.cancelRequests[0].pathname, "/api/intranet/runs/RUN-000001/cancel");
  } finally {
    releaseCreate(fixture.cancelledRun);
    await browser.close();
    await app.close();
  }
});

test("两个同预览并发标签页只认领自身提交键，绝不采用或取消彼此 Run", async () => {
  const fixture = makeRunningRunFixture();
  const pendingCreates = [];
  fixture.createRunHandler = async (observed, count) => new Promise((resolve) => {
    pendingCreates.push({
      resolve,
      run: makeSubmittedRunningRun(fixture.createdRun, count === 1 ? "RUN-TAB-A" : "RUN-TAB-B", observed.headers["idempotency-key"]),
    });
  });
  fixture.runHistoryHandler = async () => ({
    payload: {
      ok: true,
      runs: pendingCreates.length === 2 ? [pendingCreates[1].run, pendingCreates[0].run] : [],
      recovery: { source: "current", stale: false },
    },
  });
  fixture.cancelRunHandler = async (observed) => {
    const runId = decodeURIComponent(observed.pathname.split("/").at(-2));
    const source = pendingCreates.find(({ run }) => run.runRecord.id === runId)?.run;
    assert.ok(source, `cancel target ${runId} belongs to one exact submission`);
    const cancelled = structuredClone(source);
    cancelled.runRecord.status = "interrupted";
    cancelled.runRecord.completedAt = "2026-07-30T09:00:04.000Z";
    cancelled.runRecord.summary.interrupted = cancelled.runRecord.summary.total;
    return cancelled;
  };
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    await Promise.all([pageA.goto(app.url), pageB.goto(app.url)]);

    for (const page of [pageA, pageB]) {
      await page.locator('[data-run-task-id="AUT-000001"] input[type="checkbox"]').check();
      await page.locator('[data-run-task-id="AUT-000002"] input[type="checkbox"]').check();
      await page.getByRole("button", { name: "预览冻结清单" }).click();
      await page.getByRole("checkbox", { name: "我已核对顺序、冻结版本、摘要与阻断项。" }).check();
    }
    await pageA.getByRole("button", { name: "确认并运行" }).click();
    await waitForCondition(() => app.runRequests.length === 1);
    await pageB.getByRole("button", { name: "确认并运行" }).click();
    await waitForCondition(() => app.runRequests.length === 2);
    assert.notEqual(
      app.runRequests[0].headers["idempotency-key"],
      app.runRequests[1].headers["idempotency-key"],
      "each tab owns a distinct client submission",
    );

    await pageA.locator("#runResultId", { hasText: "RUN-TAB-A" }).waitFor();
    await pageB.locator("#runResultId", { hasText: "RUN-TAB-B" }).waitFor();
    await pageA.getByRole("button", { name: "取消运行" }).click();
    await pageA.locator('#runResultStatus[data-status="interrupted"]').waitFor();
    assert.equal(app.cancelRequests[0].pathname, "/api/intranet/runs/RUN-TAB-A/cancel");
    assert.equal(await pageB.locator("#runResultId").textContent(), "RUN-TAB-B");
    assert.equal(await pageB.locator("#runResultStatus").textContent(), "running");

    await pageB.getByRole("button", { name: "取消运行" }).click();
    await pageB.locator('#runResultStatus[data-status="interrupted"]').waitFor();
    assert.equal(app.cancelRequests[1].pathname, "/api/intranet/runs/RUN-TAB-B/cancel");
    await contextA.close();
    await contextB.close();
  } finally {
    for (const pending of pendingCreates) pending.resolve(pending.run);
    await browser.close();
    await app.close();
  }
});

test("运行 id 尚未返回时停止等待会隔离迟到响应并提示刷新历史核对", async () => {
  const fixture = makeRunFixture();
  let resolveCreateRun = null;
  fixture.createRunHandler = async () => new Promise((resolve) => {
    resolveCreateRun = resolve;
  });
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.locator('[data-run-task-id="AUT-000001"] input[type="checkbox"]').check();
    await page.locator('[data-run-task-id="AUT-000002"] input[type="checkbox"]').check();
    await page.getByRole("button", { name: "预览冻结清单" }).click();
    await page.getByRole("checkbox", { name: "我已核对顺序、冻结版本、摘要与阻断项。" }).check();
    await page.getByRole("button", { name: "确认并运行" }).click();
    await waitForCondition(() => typeof resolveCreateRun === "function");
    await page.getByRole("button", { name: "停止等待" }).click();

    await page.getByText("已停止等待；服务器运行可能仍在继续，请刷新历史核对。", { exact: true }).first().waitFor();
    resolveCreateRun(fixture.createdRun);
    await page.waitForTimeout(260);
    assert.equal(await page.locator("#runDetailContent").isHidden(), true, "the aborted late response cannot become current detail");
    assert.equal(await page.getByText("RUN-000001", { exact: true }).count(), 0);
  } finally {
    resolveCreateRun?.(fixture.createdRun);
    await browser.close();
    await app.close();
  }
});

test("运行预览变脏后必须重新冻结，语言切换只翻译界面而保留任务原文", async () => {
  const fixture = makeRunFixture();
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.locator('[data-run-task-id="AUT-000001"] input[type="checkbox"]').check();
    await page.locator('[data-run-task-id="AUT-000002"] input[type="checkbox"]').check();
    await page.getByRole("button", { name: "预览冻结清单" }).click();
    await page.getByText("冻结预览摘要", { exact: true }).waitFor();
    await page.locator('[data-run-task-id="AUT-000002"] [data-run-move="up"]').click();

    await page.getByText("选择或顺序已改变；请重新预览冻结清单。", { exact: true }).waitFor();
    assert.equal(await page.getByRole("checkbox", { name: "我已核对顺序、冻结版本、摘要与阻断项。" }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "确认并运行" }).isDisabled(), true);

    await page.getByRole("button", { name: "English" }).click();
    await page.getByRole("heading", { name: "Deterministic execution" }).waitFor();
    await page.getByText("The selection or order changed; preview the frozen manifest again.", { exact: true }).waitFor();
    await page.getByText("Guest checkout 原文", { exact: true }).first().waitFor();
    await page.getByText("Member renewal 原文", { exact: true }).first().waitFor();
    assert.equal(await page.locator("html").getAttribute("lang"), "en");
  } finally {
    await browser.close();
    await app.close();
  }
});

test("运行目录与历史具有明确 loading、empty、error 和键盘重试状态", async () => {
  const fixture = makeRunFixture();
  fixture.scriptVersions = {};
  fixture.scriptVersionHandler = async () => {
    await delay(90);
    return { payload: { ok: true, scriptVersions: [], currentApproved: null } };
  };
  fixture.runHistoryHandler = async (_request, count) => count === 1
    ? { status: 503, payload: { ok: false, code: "INTRANET_INTERNAL_ERROR", message: "raw backend detail" } }
    : { payload: { ok: true, runs: [], recovery: { source: "current", stale: false } } };
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    assert.equal(await page.locator("#runCatalogStatus").getAttribute("aria-busy"), "true");
    await page.getByText("运行历史读取失败。请检查本机服务后重试。", { exact: true }).waitFor();
    assert.equal(await page.getByText("raw backend detail", { exact: true }).count(), 0);
    const retry = page.getByRole("button", { name: "重试运行历史" });
    await retry.focus();
    await page.keyboard.press("Enter");
    await page.getByText("还没有运行记录。", { exact: true }).waitFor();
    await page.getByText("还没有当前批准脚本。先批准至少一个候选版本。", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "预览冻结清单" }).isDisabled(), true);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("Run UI 在验收视口和 200% 等效重排下无横向溢出，并支持键盘与 reduced-motion", async () => {
  const fixture = makeClassifiedRunFixture();
  fixture.runHistory = [fixture.createdRun];
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const viewport of [
      { width: 1440, height: 900, resultColumns: 2 },
      { width: 414, height: 896, resultColumns: 1 },
      { width: 720, height: 450, resultColumns: 2 },
    ]) {
      const page = await browser.newPage({ viewport });
      await page.goto(app.url);
      await page.locator("#runDetailContent").waitFor({ state: "visible" });
      const layout = await page.evaluate(() => ({
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        resultColumns: getComputedStyle(document.querySelector(".run-results-grid")).gridTemplateColumns.split(" ").filter(Boolean).length,
        execution: document.querySelector("#futureExecution").getBoundingClientRect().toJSON(),
      }));
      assert.ok(layout.scrollWidth <= layout.clientWidth + 1, `${viewport.width}px has no global horizontal overflow`);
      assert.equal(layout.resultColumns, viewport.resultColumns);
      assert.ok(layout.execution.left >= 0 && layout.execution.right <= viewport.width + 1);
      await page.close();
    }

    const zoomPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const cdp = await zoomPage.context().newCDPSession(zoomPage);
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 720,
      height: 450,
      deviceScaleFactor: 2,
      mobile: false,
    });
    await zoomPage.goto(app.url);
    await zoomPage.locator('[data-run-task-id="AUT-000001"]').waitFor();
    const zoomLayout = await zoomPage.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    assert.ok(zoomLayout.scrollWidth <= zoomLayout.clientWidth + 1, "200% equivalent reflow has no global overflow");
    await zoomPage.close();

    const keyboardPage = await browser.newPage();
    await keyboardPage.emulateMedia({ reducedMotion: "reduce" });
    await keyboardPage.goto(app.url);
    const checkbox = keyboardPage.locator('[data-run-task-id="AUT-000001"] input[type="checkbox"]');
    await checkbox.focus();
    const focusStyle = await checkbox.evaluate((element) => {
      const style = getComputedStyle(element);
      return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, transitionDuration: style.transitionDuration };
    });
    assert.equal(focusStyle.outlineStyle, "solid");
    assert.equal(focusStyle.outlineWidth, "3px");
    assert.notEqual(focusStyle.transitionDuration, "0s");
    await keyboardPage.keyboard.press("Space");
    assert.equal(await checkbox.isChecked(), true);
    assert.equal(await keyboardPage.getByRole("button", { name: "预览冻结清单" }).isDisabled(), false);
    assert.equal(await keyboardPage.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches), true);
    await keyboardPage.close();
  } finally {
    await browser.close();
    await app.close();
  }
});

test("运行预览在途时项目切换 fail closed，完成后安全切换清空旧运行状态", async () => {
  let releasePreview = () => {};
  const previewGate = new Promise((resolve) => { releasePreview = resolve; });
  const fixture = makeRunFixture();
  fixture.previewHandler = async () => {
    await previewGate;
    return fixture.preview;
  };
  fixture.runHistoryHandler = (request) => ({
    ok: true,
    runs: request.headers["x-aiautotest-project"] === "project-local" ? [fixture.createdRun] : [],
    recovery: { source: "current", stale: false },
  });
  fixture.doctorHandler = (request) => {
    const requestedProjectId = String(request.headers["x-aiautotest-project"] || "project-local");
    return {
      ok: true,
      ready: false,
      blockers: [],
      profiles: [],
      projectBinding: {
        requestedProjectId,
        availableProjectIds: ["project-local", "project-next"],
        matched: true,
        recommendedProjectId: requestedProjectId,
      },
    };
  };
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto(app.url);
    const selector = page.getByRole("combobox", { name: "当前项目" });
    await page.locator('#projectSelector option[value="project-next"]').waitFor({ state: "attached" });
    await page.locator('[data-run-task-id="AUT-000001"] input[type="checkbox"]').check();
    await page.getByRole("button", { name: "预览冻结清单" }).click();
    await waitUntil(() => app.previewRequests.length === 1);

    assert.equal(await selector.isDisabled(), true);
    await selector.selectOption("project-next", { force: true });
    assert.equal(await selector.inputValue(), "project-local");
    assert.equal(app.doctorRequests.some((request) => request.headers["x-aiautotest-project"] === "project-next"), false);

    releasePreview();
    await page.getByText("冻结预览摘要", { exact: true }).waitFor();
    await page.locator("#runDetailContent").waitFor({ state: "visible" });
    await selector.selectOption("project-next");
    await waitUntil(() => app.doctorRequests.some((request) => request.headers["x-aiautotest-project"] === "project-next"));
    await page.getByText("还没有运行记录。", { exact: true }).waitFor();

    assert.equal(await selector.inputValue(), "project-next");
    assert.equal(await page.locator("#runPreviewPanel").isHidden(), true);
    assert.equal(await page.locator("#runConfirmation").isChecked(), false);
    assert.equal(await page.locator("#runError").isHidden(), true);
    assert.equal(await page.locator("#runDetailContent").isHidden(), true);
    assert.equal(await page.locator("#cancelRun").isHidden(), true);
    assert.equal(await page.locator("#runHistoryList > li").count(), 0);
    await page.getByText("已选 0 / 2", { exact: true }).waitFor();
  } finally {
    releasePreview();
    await browser.close();
    await app.close();
  }
});

test("active Run 与迟到取消响应期间项目切换 fail closed，终态后才允许切换", async () => {
  let releaseCreate = () => {};
  let releaseCancel = () => {};
  const createGate = new Promise((resolve) => { releaseCreate = resolve; });
  const cancelGate = new Promise((resolve) => { releaseCancel = resolve; });
  const fixture = makeRunningRunFixture();
  fixture.createRunHandler = async () => {
    await createGate;
    return fixture.createdRun;
  };
  fixture.cancelRunHandler = async () => {
    await cancelGate;
    return fixture.cancelledRun;
  };
  fixture.doctorHandler = (request) => {
    const requestedProjectId = String(request.headers["x-aiautotest-project"] || "project-local");
    return {
      ok: true,
      ready: false,
      blockers: [],
      profiles: [],
      projectBinding: {
        requestedProjectId,
        availableProjectIds: ["project-local", "project-next"],
        matched: true,
        recommendedProjectId: requestedProjectId,
      },
    };
  };
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto(app.url);
    const selector = page.getByRole("combobox", { name: "当前项目" });
    await page.locator('#projectSelector option[value="project-next"]').waitFor({ state: "attached" });
    await page.locator('[data-run-task-id="AUT-000001"] input[type="checkbox"]').check();
    await page.getByRole("button", { name: "预览冻结清单" }).click();
    await page.getByRole("checkbox", { name: "我已核对顺序、冻结版本、摘要与阻断项。" }).check();
    await page.getByRole("button", { name: "确认并运行" }).click();
    await waitUntil(() => app.runRequests.length === 1);

    assert.equal(await selector.isDisabled(), true);
    await selector.selectOption("project-next", { force: true });
    assert.equal(await selector.inputValue(), "project-local");
    releaseCreate();
    await page.locator('#runResultStatus[data-status="running"]').waitFor();

    assert.equal(await selector.isDisabled(), true);
    await selector.selectOption("project-next", { force: true });
    assert.equal(await selector.inputValue(), "project-local");
    await page.getByRole("button", { name: "取消运行" }).click();
    await waitUntil(() => app.cancelRequests.length === 1);
    assert.equal(await selector.isDisabled(), true);
    await selector.selectOption("project-next", { force: true });
    assert.equal(await selector.inputValue(), "project-local");
    assert.equal(app.doctorRequests.some((request) => request.headers["x-aiautotest-project"] === "project-next"), false);

    releaseCancel();
    await page.locator('#runResultStatus[data-status="interrupted"]').waitFor();
    assert.equal(await selector.isEnabled(), true);
    await selector.selectOption("project-next");
    await waitUntil(() => app.doctorRequests.some((request) => request.headers["x-aiautotest-project"] === "project-next"));
    assert.equal(await page.locator("#runDetailContent").isHidden(), true);
    assert.equal(await page.locator("#cancelRun").isHidden(), true);
  } finally {
    releaseCreate();
    releaseCancel();
    await browser.close();
    await app.close();
  }
});

test("刷新后从 history 发现的 active Run 锁定项目但不授予本标签取消权", async () => {
  const fixture = makeRunningRunFixture();
  let historyRun = fixture.createdRun;
  fixture.detailRun = fixture.createdRun;
  fixture.runHistoryHandler = () => ({
    ok: true,
    runs: [historyRun],
    recovery: { source: "current", stale: false },
  });
  fixture.doctorHandler = (request) => {
    const requestedProjectId = String(request.headers["x-aiautotest-project"] || "project-local");
    return {
      ok: true,
      ready: false,
      blockers: [],
      profiles: [],
      projectBinding: {
        requestedProjectId,
        availableProjectIds: ["project-local", "project-next"],
        matched: true,
        recommendedProjectId: requestedProjectId,
      },
    };
  };
  const app = await startRunWorkbench(fixture);
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto(app.url);
    const selector = page.getByRole("combobox", { name: "当前项目" });
    await page.locator('#runResultStatus[data-status="running"]').waitFor();

    assert.equal(await selector.isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "取消运行" }).count(), 0, "history discovery does not grant cancellation ownership");
    await selector.selectOption("project-next", { force: true });
    assert.equal(await selector.inputValue(), "project-local");

    historyRun = fixture.cancelledRun;
    fixture.detailRun = fixture.cancelledRun;
    await page.getByRole("button", { name: "刷新历史" }).click();
    await page.locator('#runHistoryList [data-status="interrupted"]').waitFor();
    assert.equal(await selector.isEnabled(), true);
    await selector.selectOption("project-next");
    await waitUntil(() => app.doctorRequests.some((request) => request.headers["x-aiautotest-project"] === "project-next"));
    assert.equal(await selector.inputValue(), "project-next");
  } finally {
    await browser.close();
    await app.close();
  }
});

async function startRunWorkbench(fixture) {
  const requests = [];
  const doctorRequests = [];
  const previewRequests = [];
  const runRequests = [];
  const cancelRequests = [];
  const scriptRequests = [];
  const historyRequests = [];
  const artifactRequests = [];
  const reportSessionRequests = [];
  const maintenanceHandoffRequests = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    if (url.pathname === "/" || url.pathname === "/intranet") {
      return serve(response, path.join(root, "web", "intranet-workbench.html"), "text/html; charset=utf-8");
    }
    if (url.pathname === "/assets/intranet-workbench.js") {
      return serve(response, path.join(root, "web", "assets", "intranet-workbench.js"), "text/javascript; charset=utf-8");
    }
    if (url.pathname === "/assets/intranet-workbench.css") {
      return serve(response, path.join(root, "web", "assets", "intranet-workbench.css"), "text/css; charset=utf-8");
    }

    const body = await readBody(request);
    const observed = { method: request.method, pathname: url.pathname, headers: request.headers, body };
    requests.push(observed);
    if (request.method === "GET" && url.pathname === "/api/intranet/tasks") {
      return json(response, { ok: true, tasks: fixture.tasks, recovery: { source: "current", stale: false } });
    }
    if (request.method === "GET" && url.pathname === "/api/intranet/datasets") {
      return json(response, { ok: true, datasets: [], recovery: { source: "current", stale: false } });
    }
    if (request.method === "GET" && url.pathname === "/api/intranet/generation/doctor") {
      const requestedProjectId = String(request.headers["x-aiautotest-project"] || "project-local");
      doctorRequests.push(observed);
      const custom = await fixture.doctorHandler?.(observed, doctorRequests.length);
      if (custom) return json(response, custom.payload ?? custom, custom.status || 200);
      return json(response, {
        ok: true,
        ready: false,
        blockers: [],
        profiles: [],
        projectBinding: {
          requestedProjectId,
          availableProjectIds: [requestedProjectId],
          matched: true,
          recommendedProjectId: requestedProjectId,
        },
      });
    }
    const scriptMatch = url.pathname.match(/^\/api\/intranet\/tasks\/([^/]+)\/script-versions$/);
    if (request.method === "GET" && scriptMatch) {
      const taskId = decodeURIComponent(scriptMatch[1]);
      scriptRequests.push(observed);
      const custom = await fixture.scriptVersionHandler?.(taskId, observed, scriptRequests.length);
      if (custom) return json(response, custom.payload ?? custom, custom.status || 200);
      const scriptVersion = fixture.scriptVersions[taskId];
      return json(response, {
        ok: true,
        scriptVersions: scriptVersion ? [scriptVersion] : [],
        currentApproved: scriptVersion ? {
          scriptVersionId: scriptVersion.id,
          scriptVersionDigest: scriptVersion.digest,
          pointerVersion: 1,
          validationStatus: scriptVersion.validation.status,
          executionDisposition: scriptVersion.executionDisposition,
        } : null,
      });
    }
    if (request.method === "GET" && /^\/api\/intranet\/tasks\/[^/]+\/preflight$/.test(url.pathname)) {
      return json(response, { ok: true, dataReady: true, generationReady: false, blockers: [] });
    }
    if (request.method === "POST" && url.pathname === "/api/intranet/runs/preview") {
      previewRequests.push(observed);
      const payload = fixture.previewHandler
        ? await fixture.previewHandler(observed, previewRequests.length)
        : fixture.preview;
      return json(response, payload);
    }
    if (request.method === "POST" && url.pathname === "/api/intranet/runs") {
      runRequests.push(observed);
      const payload = fixture.createRunHandler
        ? await fixture.createRunHandler(observed, runRequests.length)
        : fixture.createdRun;
      const boundPayload = bindRunPayloadToSubmission(payload, observed.headers["idempotency-key"]);
      return json(response, boundPayload, boundPayload?.statusCode || 201);
    }
    if (request.method === "POST" && /^\/api\/intranet\/runs\/[^/]+\/cancel$/.test(url.pathname)) {
      cancelRequests.push(observed);
      const payload = fixture.cancelRunHandler
        ? await fixture.cancelRunHandler(observed, cancelRequests.length)
        : fixture.cancelledRun;
      return json(response, payload || { ok: false, code: "TEST_CANCEL_NOT_CONFIGURED" }, payload ? 200 : 404);
    }
    const maintenanceHandoffMatch = url.pathname.match(/^\/api\/intranet\/runs\/([^/]+)\/maintenance-handoff$/);
    if (request.method === "POST" && maintenanceHandoffMatch) {
      maintenanceHandoffRequests.push(observed);
      const custom = await fixture.maintenanceHandoffHandler?.(
        decodeURIComponent(maintenanceHandoffMatch[1]),
        observed,
        maintenanceHandoffRequests.length,
      );
      if (custom) return json(response, custom.payload ?? custom, custom.status || 201);
      return json(response, { ok: false, code: "TEST_MAINTENANCE_HANDOFF_NOT_CONFIGURED" }, 404);
    }
    const reportSessionMatch = url.pathname.match(/^\/api\/intranet\/runs\/([^/]+)\/report-sessions$/);
    if (request.method === "POST" && reportSessionMatch) {
      reportSessionRequests.push(observed);
      const custom = await fixture.reportSessionHandler?.(
        decodeURIComponent(reportSessionMatch[1]),
        observed,
        reportSessionRequests.length,
      );
      if (custom) return json(response, custom.payload ?? custom, custom.status || 201);
      return json(response, { ok: false, code: "TEST_REPORT_SESSION_NOT_CONFIGURED" }, 404);
    }
    if (request.method === "GET" && url.pathname === "/api/intranet/runs") {
      historyRequests.push(observed);
      const custom = await fixture.runHistoryHandler?.(observed, historyRequests.length);
      if (custom) return json(response, custom.payload ?? custom, custom.status || 200);
      return json(response, { ok: true, runs: fixture.runHistory || [], recovery: { source: "current", stale: false } });
    }
    if (request.method === "GET" && url.pathname === "/api/intranet/runs/RUN-000001") {
      return json(response, fixture.detailRun || fixture.cancelledRun || fixture.createdRun);
    }
    const artifactMatch = url.pathname.match(/^\/api\/intranet\/runs\/([^/]+)\/artifacts\/([^/]+)$/);
    if (request.method === "GET" && artifactMatch) {
      artifactRequests.push(observed);
      const custom = await fixture.artifactHandler?.(
        decodeURIComponent(artifactMatch[1]),
        decodeURIComponent(artifactMatch[2]),
        observed,
        artifactRequests.length,
      );
      if (custom?.payload) return json(response, custom.payload, custom.status || 200);
      return bytes(
        response,
        custom?.body ?? "<!doctype html><title>Run report</title>",
        custom?.contentType || "text/html; charset=utf-8",
        custom?.status || 200,
      );
    }
    return json(response, { ok: false, code: "TEST_ROUTE_NOT_FOUND" }, 404);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return {
    requests,
    doctorRequests,
    previewRequests,
    runRequests,
    cancelRequests,
    scriptRequests,
    historyRequests,
    artifactRequests,
    reportSessionRequests,
    maintenanceHandoffRequests,
    url: `http://127.0.0.1:${address.port}/intranet`,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

function makeRunFixture() {
  const tasks = [
    makeTask("AUT-000001", "Guest checkout 原文", "a"),
    makeTask("AUT-000002", "Member renewal 原文", "b"),
  ];
  const scriptVersions = {
    "AUT-000001": makeScript("SCRIPT-000001", tasks[0], "c"),
    "AUT-000002": makeScript("SCRIPT-000002", tasks[1], "d"),
  };
  const selections = [
    makeFrozenSelection(0, tasks[1], scriptVersions["AUT-000002"], "PROFILE-000002", "renewal-record", "e"),
    makeFrozenSelection(1, tasks[0], scriptVersions["AUT-000001"], "PROFILE-000001", "checkout-record", "f"),
  ];
  const preview = {
    ok: true,
    eligible: true,
    blockers: [],
    policyVersion: "intranet-run-eligibility.v1",
    previewDigest: "9".repeat(64),
    selections,
    recovery: { source: "current", stale: false },
  };
  const runIntent = {
    id: "INTENT-000001",
    projectId: "project-local",
    actorId: "local-operator",
    previewDigest: preview.previewDigest,
    policyVersion: preview.policyVersion,
    selections,
    digest: "8".repeat(64),
    createdAt: "2026-07-30T09:00:00.000Z",
  };
  const runRecord = {
    id: "RUN-000001",
    runIntentId: runIntent.id,
    status: "passed",
    startedAt: "2026-07-30T09:00:01.000Z",
    completedAt: "2026-07-30T09:00:03.000Z",
    digest: "7".repeat(64),
    summary: { total: 2, passed: 2, failed: 0, timedOut: 0, interrupted: 0, skipped: 0, blocked: 0, quarantined: 0 },
    executions: selections.map((selection) => ({
      id: `EXEC-${selection.order + 1}`,
      order: selection.order,
      taskRef: selection.taskRef,
      scriptVersionRef: selection.scriptVersionRef,
      recordRef: selection.recordRefs[0],
      executionDisposition: { status: "executable", reason: null },
      actualStatus: "passed",
      outcome: "expected",
      durationMs: 1000,
      attempts: [{ retry: 0, status: "passed", durationMs: 1000, errors: [], artifacts: [] }],
    })),
    artifacts: [{
      id: "ARTIFACT-000001",
      kind: "html-report",
      contentType: "text/html; charset=utf-8",
      digest: "6".repeat(64),
      relativePath: "runs/RUN-000001/report/index.html",
      selectionOrder: 0,
    }, {
      id: "ARTIFACT-000002",
      kind: "test-attachment",
      contentType: "text/plain; charset=utf-8",
      digest: "0".repeat(64),
      relativePath: "runs/RUN-000001/attachments/console.txt",
      selectionOrder: 0,
    }],
  };
  return { tasks, scriptVersions, preview, createdRun: { ok: true, runIntent, runRecord } };
}

function bindRunPayloadToSubmission(payload, idempotencyKey) {
  if (!payload?.runIntent || !idempotencyKey) return payload;
  const bound = structuredClone(payload);
  bound.runIntent.idempotencyKey = idempotencyKey;
  return bound;
}

function makeClassifiedRunFixture() {
  const fixture = makeRunFixture();
  fixture.createdRun = structuredClone(fixture.createdRun);
  const [unexpectedFailure, expectedFailure] = fixture.createdRun.runRecord.executions;
  Object.assign(unexpectedFailure, {
    id: "RUN-000001-EXEC-1",
    expectedStatus: "passed",
    actualStatus: "failed",
    nativeOutcome: "unexpected",
    outcome: "failed",
    attempts: [{ retry: 0, status: "failed", durationMs: 1000, errors: ["native failure"], artifacts: [] }],
  });
  Object.assign(expectedFailure, {
    id: "RUN-000001-EXEC-2",
    expectedStatus: "failed",
    actualStatus: "failed",
    nativeOutcome: "expected",
    outcome: "passed",
    attempts: [{ retry: 0, status: "failed", durationMs: 1000, errors: [], artifacts: [] }],
  });
  fixture.createdRun.runRecord.status = "failed";
  fixture.createdRun.runRecord.summary = {
    total: 2,
    passed: 1,
    failed: 1,
    timedOut: 0,
    interrupted: 0,
    skipped: 0,
    blocked: 0,
    quarantined: 0,
  };
  fixture.createdRun.classification = {
    policyVersion: "intranet-run-classification.v2",
    projectId: "project-local",
    runId: "RUN-000001",
    runIntentDigest: fixture.createdRun.runIntent.digest,
    runRecordDigest: fixture.createdRun.runRecord.digest,
    sourceFactsDigest: "2".repeat(64),
    classifiedAt: fixture.createdRun.runRecord.completedAt,
    entries: [
      {
        executionId: unexpectedFailure.id,
        executionFactDigest: "4".repeat(64),
        category: "failed",
        failureClass: "assertion",
        ruleId: "RUN-CLASSIFY-FAILURE-ASSERTION",
        reasonCode: "ASSERTION_MISMATCH",
      },
      {
        executionId: expectedFailure.id,
        executionFactDigest: "5".repeat(64),
        category: "passed",
        failureClass: null,
        ruleId: "RUN-CLASSIFY-NATIVE-PASS",
        reasonCode: "PLAYWRIGHT_EXPECTED",
      },
    ],
    summary: {
      total: 2,
      passed: 1,
      failed: 1,
      timedOut: 0,
      interrupted: 0,
      skipped: 0,
      infrastructure: 0,
      nonExecuting: 0,
      failureClasses: {
        assertion: 1,
        locator: 0,
        navigation: 0,
        http: 0,
        workerCrash: 0,
        unknown: 0,
      },
    },
    digest: "3".repeat(64),
  };
  return fixture;
}

function makeMaintenanceHandoff(run) {
  return {
    id: `MAINT-${run.runRecord.id}`,
    contractVersion: "intranet-run-maintenance-handoff.v1",
    status: "ready-for-later-maintenance",
    projectId: "project-local",
    runId: run.runRecord.id,
    createdBy: "local-operator",
    createdAt: "2026-07-30T09:05:00.000Z",
    runIntentDigest: run.runIntent.digest,
    runRecordDigest: run.runRecord.digest,
    classificationDigest: run.classification.digest,
    classificationPolicyVersion: run.classification.policyVersion,
    sourceFactsDigest: run.classification.sourceFactsDigest,
    artifactRefs: structuredClone(run.runRecord.artifacts),
    artifactLineageDigest: "6".repeat(64),
    executionRefs: structuredClone(run.classification.entries),
    executionLineageDigest: "7".repeat(64),
    lineageDigest: "8".repeat(64),
    dispatch: { status: "not-invoked", target: "later-ai-or-healer-maintenance-flow" },
    digest: "1".repeat(64),
  };
}

function makeBlockedRunFixture() {
  const fixture = makeRunFixture();
  fixture.tasks = [fixture.tasks[0]];
  delete fixture.scriptVersions["AUT-000002"];
  fixture.scriptVersions["AUT-000001"].executionDisposition = {
    status: "non-executing",
    reason: "HEALER_FIXME",
    fixmeCount: 1,
  };
  const selection = makeFrozenSelection(
    0,
    fixture.tasks[0],
    fixture.scriptVersions["AUT-000001"],
    "PROFILE-000001",
    "checkout-record",
    "f",
  );
  fixture.preview = {
    ok: true,
    eligible: false,
    blockers: [{
      code: "RUN_SCRIPT_NON_EXECUTING",
      order: 0,
      taskId: "AUT-000001",
      scriptVersionId: "SCRIPT-000001",
      reason: "HEALER_FIXME",
    }],
    policyVersion: "intranet-run-eligibility.v1",
    previewDigest: "6".repeat(64),
    selections: [selection],
    recovery: { source: "current", stale: false },
  };
  const runIntent = {
    id: "INTENT-BLOCKED-000001",
    previewDigest: fixture.preview.previewDigest,
    policyVersion: fixture.preview.policyVersion,
    selections: [selection],
    digest: "5".repeat(64),
  };
  fixture.createdRun = {
    ok: true,
    runIntent,
    runRecord: {
      id: "RUN-000001",
      runIntentId: runIntent.id,
      status: "blocked",
      summary: { total: 1, passed: 0, failed: 0, timedOut: 0, interrupted: 0, skipped: 0, blocked: 1, quarantined: 1 },
      executions: [{
        id: "EXEC-BLOCKED-1",
        order: 0,
        taskRef: selection.taskRef,
        scriptVersionRef: selection.scriptVersionRef,
        recordRef: selection.recordRefs[0],
        executionDisposition: { status: "non-executing", reason: "HEALER_FIXME" },
        actualStatus: "blocked",
        outcome: "quarantined",
        durationMs: 0,
        attempts: [],
      }],
      artifacts: [],
      digest: "4".repeat(64),
    },
  };
  return fixture;
}

function makeRunningRunFixture() {
  const fixture = makeRunFixture();
  fixture.createdRun = structuredClone(fixture.createdRun);
  fixture.createdRun.runRecord.status = "running";
  fixture.createdRun.runRecord.completedAt = null;
  fixture.createdRun.runRecord.summary = {
    total: 2,
    passed: 0,
    failed: 0,
    timedOut: 0,
    interrupted: 0,
    skipped: 0,
    blocked: 0,
    quarantined: 0,
  };
  fixture.createdRun.runRecord.executions = [];
  fixture.cancelledRun = structuredClone(fixture.createdRun);
  fixture.cancelledRun.runRecord.status = "interrupted";
  fixture.cancelledRun.runRecord.completedAt = "2026-07-30T09:00:02.000Z";
  fixture.cancelledRun.runRecord.summary.interrupted = 2;
  return fixture;
}

function makeSubmittedRunningRun(source, runId, idempotencyKey) {
  const run = structuredClone(source);
  run.runIntent.id = runId;
  run.runIntent.idempotencyKey = idempotencyKey;
  run.runIntent.digest = (runId.endsWith("A") ? "a" : "b").repeat(64);
  run.runRecord.id = runId;
  run.runRecord.runIntentId = runId;
  run.runRecord.digest = (runId.endsWith("A") ? "c" : "d").repeat(64);
  return run;
}

function makeTask(id, title, digestChar) {
  return {
    id,
    version: 2,
    digest: digestChar.repeat(64),
    projectId: "project-local",
    title,
    scenario: `${title} scenario`,
    status: "data-ready",
    stages: { task: "ready", data: "ready", generation: "ready", approval: "ready", execution: "ready", results: "waiting" },
  };
}

function makeScript(id, task, digestChar) {
  return {
    id,
    version: 3,
    status: "approved",
    digest: digestChar.repeat(64),
    provenance: { taskRef: { id: task.id, version: task.version, digest: task.digest } },
    validation: { status: "passed", blockers: [] },
    executionDisposition: { status: "executable", reason: null },
  };
}

function makeFrozenSelection(order, task, script, profileId, recordName, digestChar) {
  return {
    order,
    taskRef: { id: task.id, version: task.version, digest: task.digest },
    scriptVersionRef: { id: script.id, version: script.version, digest: script.digest },
    profileRef: { id: profileId, version: 4, digest: digestChar.repeat(64) },
    datasetRef: { datasetId: `DATASET-${order + 1}`, version: 5, digest: String(order + 1).repeat(64) },
    recordRefs: [{ name: recordName, ordinal: 0, digest: String(order + 3).repeat(64) }],
    recordSnapshots: [{ name: recordName, ordinal: 0, digest: String(order + 3).repeat(64), record: { name: recordName, enabled: true, data: { order } } }],
  };
}

async function readBody(request) {
  if (request.method === "GET") return null;
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : null;
}

async function serve(response, file, contentType) {
  const content = await fs.readFile(file);
  response.writeHead(200, { "Content-Type": contentType });
  response.end(content);
}

function json(response, payload, status = 200) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function bytes(response, payload, contentType, status = 200) {
  response.writeHead(status, { "Content-Type": contentType });
  response.end(payload);
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitUntil(predicate, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await delay(10);
  }
  assert.fail("Timed out waiting for test condition.");
}

async function waitForCondition(predicate, timeoutMs = 3_000) {
  const startedAt = Date.now();
  while (!predicate()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("Timed out waiting for test condition.");
    await delay(20);
  }
}
