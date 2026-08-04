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

nodeTest("MVP1 UI 保留生成审阅、只通过项目级 Run 合同执行且不暴露内部里程碑", async () => {
  const [html, script] = await Promise.all([
    fs.readFile(path.join(root, "web", "intranet-workbench.html"), "utf8"),
    fs.readFile(path.join(root, "web", "assets", "intranet-workbench.js"), "utf8"),
  ]);
  for (const marker of [
    'id="generationDesk"',
    'id="generateScript"',
    'id="scriptReview"',
    'id="approveConfirmation"',
    'id="rejectReason"',
    'id="futureExecution"',
    'id="futureResults"',
    'id="previewRun"',
    'id="runHistoryList"',
  ]) {
    assert.match(html, new RegExp(marker), `missing MVP1 review marker ${marker}`);
  }
  for (const endpoint of [
    "/api/intranet/generation/doctor",
    "/script-versions",
    "/generate",
    "/approve",
    "/reject",
    "/api/intranet/runs/preview",
    "/api/intranet/runs",
  ]) {
    assert.match(script, new RegExp(endpoint.replaceAll("/", "\\/")), `missing UI API contract ${endpoint}`);
  }
  assert.match(script, /AbortController/, "generation/review/Run operations must be cancellable");
  assert.doesNotMatch(script, /api\/intranet\/tasks\/[^\n]*(?:execute|results)/, "legacy task-scoped execution/results APIs must remain unused");
  assert.doesNotMatch(`${html}\n${script}`, /INTRA(?:2|3|[-— ]?[23])/iu);
  assert.match(`${html}\n${script}`, /MVP1/iu);
  assert.match(`${html}\n${script}`, /OpenCode (?:能力合同|capability contract)/iu);
});

test("中文为默认界面，切换到 English 后会持久化且不会翻译用户数据", async () => {
  const app = await startWorkbenchApp();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);

    await page.getByRole("heading", { name: "自动化脚本生成核心" }).waitFor();
    assert.equal(await page.locator("html").getAttribute("lang"), "zh-CN");
    await page.getByText("Guest checkout 原文", { exact: true }).waitFor();

    await page.getByRole("button", { name: "English" }).click();
    await page.getByRole("heading", { name: "Automation script generation core" }).waitFor();
    assert.equal(await page.locator("html").getAttribute("lang"), "en");
    await page.getByText("Guest checkout 原文", { exact: true }).waitFor();

    await page.reload();
    await page.getByRole("heading", { name: "Automation script generation core" }).waitFor();
    assert.equal(await page.locator("html").getAttribute("lang"), "en");

    await page.getByRole("button", { name: "中文" }).click();
    await page.reload();
    await page.getByRole("heading", { name: "自动化脚本生成核心" }).waitFor();
    assert.equal(await page.locator("html").getAttribute("lang"), "zh-CN");
  } finally {
    await browser.close();
    await app.close();
  }
});

test("Generation 项目不匹配时仍加载当前 legacy 数据项目，且只允许显式切换", async () => {
  let releaseInitialDoctor = () => {};
  const initialDoctorGate = new Promise((resolve) => {
    releaseInitialDoctor = resolve;
  });
  let doctorCount = 0;
  const app = await startWorkbenchApp({
    tasks: defaultTasks(),
    datasets: defaultDatasets(),
    route: (request) => {
      const projectId = request.headers["x-aiautotest-project"];
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        doctorCount += 1;
        const matched = projectId === "ai_ui_automation";
        const response = {
          payload: {
            ok: true,
            ready: false,
            blockers: [matched ? "GENERATION_DOCTOR_NOT_RUN" : "GENERATION_PROJECT_SCOPE_MISMATCH"],
            profiles: matched ? [defaultGenerationProfile()] : [],
            projectBinding: {
              requestedProjectId: projectId,
              availableProjectIds: ["ai_ui_automation"],
              matched,
              recommendedProjectId: "ai_ui_automation",
            },
            targetConfiguration: {
              targetClass: "neutral-loopback",
              editable: true,
              persistence: "service-session",
              baseUrl: "http://127.0.0.1:4173",
            },
          },
        };
        return doctorCount === 1 ? initialDoctorGate.then(() => response) : response;
      }
      if (request.method === "GET" && projectId === "ai_ui_automation" && request.pathname === "/api/intranet/tasks") {
        return { payload: { ok: true, tasks: [], recovery: { source: "current", stale: false } } };
      }
      if (request.method === "GET" && projectId === "ai_ui_automation" && request.pathname === "/api/intranet/datasets") {
        return { payload: { ok: true, datasets: [], recovery: { source: "current", stale: false } } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        get() { throw new DOMException("storage denied", "SecurityError"); },
      });
    });
    let loadCount = 0;
    page.on("load", () => { loadCount += 1; });
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto(app.url);
    await waitUntil(() => doctorCount === 1);
    assert.equal(app.requests.some((request) => request.pathname === "/api/intranet/tasks"), false);
    assert.equal(await page.getByRole("button", { name: "记录任务" }).isDisabled(), true);
    await page.getByRole("textbox", { name: "任务标题" }).fill("legacy 项目切换前草稿");
    releaseInitialDoctor();

    await page.getByText("Guest checkout 原文", { exact: true }).waitFor();
    await page.getByRole("button", { name: /选择数据版本：checkout-inputs/ }).waitFor();
    assert.equal(await page.locator("#projectSelector").inputValue(), "project-local");
    assert.equal(await page.getByRole("button", { name: "记录任务" }).isEnabled(), true);
    assert.equal(await page.getByRole("button", { name: "保存数据集" }).isEnabled(), true);
    assert.equal(await page.getByRole("button", { name: "运行 Generation 预检" }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "应用被测系统 URL" }).isDisabled(), true);
    assert.equal(app.requests.some((request) => (
      request.pathname === "/api/intranet/generation/doctor"
      && request.headers["x-aiautotest-project"] === "ai_ui_automation"
    )), false);

    await page.locator("#projectSelector").selectOption("ai_ui_automation");
    await page.getByText("还没有任务。记录第一个独立场景即可开始。", { exact: true }).waitFor();
    await page.getByText("还没有数据集。从表单创建第一条记录即可开始。", { exact: true }).waitFor();
    assert.equal(await page.locator("#projectSelector").inputValue(), "ai_ui_automation");
    assert.equal(await page.getByRole("textbox", { name: "任务标题" }).inputValue(), "legacy 项目切换前草稿");
    assert.equal(loadCount, 1);
  } finally {
    releaseInitialDoctor();
    await browser.close();
    await app.close();
  }
});

test("切换到 Generation 项目后仍可返回并在刷新后找回原数据项目", async () => {
  const app = await startWorkbenchApp({
    tasks: [],
    datasets: [],
    route: (request) => {
      if (request.method !== "GET" || request.pathname !== "/api/intranet/generation/doctor") return null;
      const requestedProjectId = request.headers["x-aiautotest-project"];
      const matched = requestedProjectId === "generation-project";
      return {
        payload: {
          ok: true,
          ready: false,
          blockers: matched ? ["GENERATION_DOCTOR_NOT_RUN"] : ["GENERATION_PROJECT_SCOPE_MISMATCH"],
          profiles: [],
          projectBinding: {
            requestedProjectId,
            availableProjectIds: ["generation-project"],
            matched,
            recommendedProjectId: "generation-project",
          },
        },
      };
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      if (!localStorage.getItem("aiautotest.intranet.project")) {
        localStorage.setItem("aiautotest.intranet.project", "legacy-data-project");
      }
    });
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto(app.url);

    const selector = page.getByRole("combobox", { name: "当前项目" });
    await page.locator('#projectSelector option[value="generation-project"]').waitFor({ state: "attached" });
    assert.equal(await selector.inputValue(), "legacy-data-project");
    await selector.selectOption("generation-project");
    await waitUntil(() => app.requests.some((request) => (
      request.pathname === "/api/intranet/generation/doctor"
      && request.headers["x-aiautotest-project"] === "generation-project"
    )));

    await page.locator('#projectSelector option[value="legacy-data-project"]').waitFor({ state: "attached" });
    await selector.selectOption("legacy-data-project");
    await page.locator('#projectSelector option[value="generation-project"]').waitFor({ state: "attached" });
    assert.equal(await selector.inputValue(), "legacy-data-project");

    await selector.selectOption("generation-project");
    await page.reload();
    await page.locator('#projectSelector option[value="legacy-data-project"]').waitFor({ state: "attached" });
    assert.equal(await selector.inputValue(), "generation-project");
    await selector.selectOption("legacy-data-project");
    assert.equal(await selector.inputValue(), "legacy-data-project");
  } finally {
    await browser.close();
    await app.close();
  }
});

test("项目历史只持久化有限个严格合法标识并忽略 doctor 的非法 scope", async () => {
  const app = await startWorkbenchApp({
    tasks: [],
    datasets: [],
    route: (request) => {
      if (request.method !== "GET" || request.pathname !== "/api/intranet/generation/doctor") return null;
      const requestedProjectId = request.headers["x-aiautotest-project"];
      return {
        payload: {
          ok: true,
          ready: false,
          blockers: [],
          profiles: [],
          projectBinding: {
            requestedProjectId,
            availableProjectIds: ["generation-project", "bad project", "../escape"],
            matched: requestedProjectId === "generation-project",
            recommendedProjectId: "generation-project",
          },
        },
      };
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      if (!localStorage.getItem("aiautotest.intranet.project")) {
        localStorage.setItem("aiautotest.intranet.project", "legacy-data-09");
      }
      if (!localStorage.getItem("aiautotest.intranet.project-history")) {
        localStorage.setItem("aiautotest.intranet.project-history", JSON.stringify([
          "project-01", "project-02", "project-03", "project-04", "project-05", "project-06",
          "project-07", "project-08", "project-09", "project-10", "bad project", "../escape", "project-01",
        ]));
      }
    });
    page.on("dialog", (dialog) => dialog.accept());
    await page.goto(app.url);
    const selector = page.getByRole("combobox", { name: "当前项目" });
    await page.locator('#projectSelector option[value="generation-project"]').waitFor({ state: "attached" });
    assert.deepEqual(await selector.locator("option").evaluateAll((options) => options.map((option) => option.value)), [
      "generation-project",
      "legacy-data-09",
      "project-01",
      "project-02",
      "project-03",
      "project-04",
      "project-05",
      "project-06",
      "project-07",
      "project-08",
    ]);

    await selector.selectOption("generation-project");
    const persistedHistory = await page.evaluate(() => JSON.parse(
      localStorage.getItem("aiautotest.intranet.project-history") || "[]",
    ));
    assert.equal(persistedHistory.length, 8);
    assert.equal(persistedHistory.includes("legacy-data-09"), true);
    assert.equal(persistedHistory.includes("generation-project"), true);
    assert.equal(persistedHistory.every((projectId) => /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(projectId)), true);

    await page.reload();
    await page.locator('#projectSelector option[value="legacy-data-09"]').waitFor({ state: "attached" });
    assert.equal(await selector.inputValue(), "generation-project");
  } finally {
    await browser.close();
    await app.close();
  }
});

test("项目 doctor 解析数据 scope 前关闭读写，解析后保留当前项目与任务草稿", async () => {
  const profile = defaultGenerationProfile();
  let releaseInitialDoctor = () => {};
  const initialDoctorGate = new Promise((resolve) => {
    releaseInitialDoctor = resolve;
  });
  let doctorRequestCount = 0;
  const app = await startWorkbenchApp({
    tasks: [],
    datasets: [],
    route: (request) => {
      if (request.method !== "GET" || request.pathname !== "/api/intranet/generation/doctor") return null;
      doctorRequestCount += 1;
      const requestedProjectId = request.headers["x-aiautotest-project"];
      const matched = requestedProjectId === "ai_ui_automation";
      const response = {
        payload: {
          ok: true,
          ready: false,
          blockers: [matched ? "GENERATION_OPENCODE_CLI_IDENTITY_INVALID" : "GENERATION_PROJECT_SCOPE_MISMATCH"],
          profiles: matched ? [profile] : [],
          profileBinding: { passedToService: true, loaded: true },
          projectBinding: {
            requestedProjectId,
            availableProjectIds: ["ai_ui_automation"],
            matched,
            recommendedProjectId: "ai_ui_automation",
          },
        },
      };
      return doctorRequestCount === 1
        ? initialDoctorGate.then(() => response)
        : response;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        get() {
          throw new DOMException("storage denied", "SecurityError");
        },
      });
    });
    let loadCount = 0;
    page.on("load", () => { loadCount += 1; });
    await page.goto(app.url);
    await waitUntil(() => doctorRequestCount === 1);

    assert.equal(app.requests.some((request) => request.pathname === "/api/intranet/tasks"), false);
    assert.equal(app.requests.some((request) => request.pathname === "/api/intranet/datasets"), false);
    assert.equal(app.requests.some((request) => request.pathname === "/api/intranet/runs"), false);
    assert.equal(await page.getByRole("button", { name: "记录任务" }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "保存数据集" }).isDisabled(), true);
    assert.equal(await page.locator("[data-mutation-control]:not(:disabled)").count(), 0);
    assert.equal(await page.locator("[data-dataset-mutation]:not(:disabled)").count(), 0);
    assert.equal(await page.getByRole("button", { name: "运行 Generation 预检" }).isDisabled(), true);
    assert.equal(await page.getByRole("textbox", { name: "数据集名称" }).isEditable(), false);
    assert.equal(await page.locator("#datasetJson").isEditable(), false);

    await page.getByRole("textbox", { name: "任务标题" }).fill("doctor 前输入的任务");
    await page.getByRole("textbox", { name: "独立场景" }).fill("项目切换后仍需保留这段场景。 ");
    releaseInitialDoctor();

    await page.getByText("仅限本机 project-local · 操作人 local-operator", { exact: true }).waitFor();
    await page.getByText("当前项目与已封存 Generation profile 不一致；请选择 profile 对应项目", { exact: true }).waitFor();
    assert.equal(app.requests.some((request) => (
      request.pathname === "/api/intranet/generation/doctor"
      && request.headers["x-aiautotest-project"] === "ai_ui_automation"
    )), false);
    assert.equal(await page.locator("#projectSelector").inputValue(), "project-local");
    await waitUntil(() => app.requests.some((request) => (
      request.pathname === "/api/intranet/tasks"
      && request.headers["x-aiautotest-project"] === "project-local"
    )));
    await waitUntil(() => app.requests.some((request) => (
      request.pathname === "/api/intranet/datasets"
      && request.headers["x-aiautotest-project"] === "project-local"
    )));
    assert.equal(loadCount, 1);
    assert.equal(await page.getByRole("textbox", { name: "任务标题" }).inputValue(), "doctor 前输入的任务");
    assert.equal(await page.getByRole("textbox", { name: "独立场景" }).inputValue(), "项目切换后仍需保留这段场景。 ");
    assert.equal(await page.getByRole("textbox", { name: "数据集名称" }).inputValue(), "");
    assert.equal(await page.getByRole("button", { name: "记录任务" }).isEnabled(), true);
    assert.equal(await page.getByRole("button", { name: "保存数据集" }).isEnabled(), true);
    assert.equal(await page.getByRole("button", { name: "运行 Generation 预检" }).isDisabled(), true);
  } finally {
    releaseInitialDoctor();
    await browser.close();
    await app.close();
  }
});

test("多个封存 Generation 项目不替换当前数据项目，测试员可显式同页切换", async () => {
  const app = await startWorkbenchApp({
    tasks: [],
    datasets: [],
    route: (request) => {
      if (request.method !== "GET" || request.pathname !== "/api/intranet/generation/doctor") return null;
      const requestedProjectId = request.headers["x-aiautotest-project"];
      const matched = ["project-alpha", "project-beta"].includes(requestedProjectId);
      return {
        payload: {
          ok: true,
          ready: false,
          blockers: matched ? ["GENERATION_DOCTOR_NOT_RUN"] : ["GENERATION_PROJECT_SCOPE_MISMATCH"],
          profiles: [],
          projectBinding: {
            requestedProjectId,
            availableProjectIds: ["project-alpha", "project-beta"],
            matched,
            recommendedProjectId: null,
          },
        },
      };
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    let loadCount = 0;
    const dialogMessages = [];
    page.on("load", () => { loadCount += 1; });
    page.on("dialog", (dialog) => {
      dialogMessages.push(dialog.message());
      dialog.accept();
    });
    await page.goto(app.url);
    const selector = page.getByRole("combobox", { name: "当前项目" });
    await page.locator("#projectSelector option").filter({ hasText: "project-beta" }).waitFor({ state: "attached" });
    await waitUntil(() => app.requests.some((request) => (
      request.pathname === "/api/intranet/tasks"
      && request.headers["x-aiautotest-project"] === "project-local"
    )));
    assert.equal(await page.getByRole("button", { name: "记录任务" }).isEnabled(), true);
    assert.equal(await page.getByRole("button", { name: "运行 Generation 预检" }).isDisabled(), true);
    await selector.selectOption("project-beta");

    await waitUntil(() => app.requests.some((request) => (
      request.pathname === "/api/intranet/generation/doctor"
      && request.headers["x-aiautotest-project"] === "project-beta"
    )));
    await waitUntil(() => app.requests.some((request) => (
      request.pathname === "/api/intranet/tasks"
      && request.headers["x-aiautotest-project"] === "project-beta"
    )));
    assert.equal(
      app.requests.some((request) => (
        ["/api/intranet/tasks", "/api/intranet/datasets", "/api/intranet/runs"].includes(request.pathname)
        && !["project-local", "project-beta"].includes(request.headers["x-aiautotest-project"])
      )),
      false,
    );
    assert.equal(loadCount, 1);
    assert.equal(await selector.inputValue(), "project-beta");
    assert.equal(await page.getByRole("button", { name: "记录任务" }).isEnabled(), true);

    await page.getByRole("textbox", { name: "任务标题" }).fill("切换项目后保留的任务文本");
    await page.getByRole("textbox", { name: "数据集名称" }).fill("project-beta-unsaved-data");
    await selector.selectOption("project-alpha");
    await waitUntil(() => app.requests.some((request) => (
      request.pathname === "/api/intranet/tasks"
      && request.headers["x-aiautotest-project"] === "project-alpha"
    )));
    assert.equal(loadCount, 1);
    assert.equal(await page.getByRole("textbox", { name: "任务标题" }).inputValue(), "切换项目后保留的任务文本");
    assert.equal(await page.getByRole("textbox", { name: "数据集名称" }).inputValue(), "");
    assert.match(dialogMessages.at(-1) || "", /放弃未保存的数据集草稿/);
    assert.doesNotMatch(dialogMessages.at(-1) || "", /重新载入|reload/iu);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("任务、数据集、target 与 Generation preflight 未完成时项目选择器保持锁定", async () => {
  let releaseTask = () => {};
  let releaseDataset = () => {};
  let releaseTarget = () => {};
  let releasePreflight = () => {};
  const taskGate = new Promise((resolve) => { releaseTask = resolve; });
  const datasetGate = new Promise((resolve) => { releaseDataset = resolve; });
  const targetGate = new Promise((resolve) => { releaseTarget = resolve; });
  const preflightGate = new Promise((resolve) => { releasePreflight = resolve; });
  const projectBinding = (projectId) => ({
    requestedProjectId: projectId,
    availableProjectIds: ["project-a", "project-b"],
    matched: true,
    recommendedProjectId: projectId,
  });
  const doctorPayload = (projectId) => ({
    ok: true,
    ready: false,
    blockers: ["GENERATION_DOCTOR_NOT_RUN"],
    profiles: [],
    projectBinding: projectBinding(projectId),
    targetConfiguration: {
      targetClass: "neutral-loopback",
      editable: true,
      persistence: "service-session",
      baseUrl: "http://127.0.0.1:4173",
    },
  });
  const app = await startWorkbenchApp({
    tasks: [],
    datasets: [],
    route: async (request) => {
      const projectId = request.headers["x-aiautotest-project"];
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return { payload: doctorPayload(projectId) };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/tasks") {
        await taskGate;
        return {
          payload: {
            ok: true,
            task: {
              ...defaultTasks()[0],
              projectId,
              title: request.body.title,
              scenario: request.body.scenario,
            },
          },
        };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/datasets") {
        await datasetGate;
        return {
          payload: {
            ok: true,
            dataset: {
              ...defaultDatasets()[0],
              projectId,
              name: request.body.name,
              records: JSON.parse(request.body.jsonText).records,
            },
          },
        };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/target") {
        await targetGate;
        return { payload: doctorPayload(projectId) };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/preflight") {
        await preflightGate;
        return { payload: doctorPayload(projectId) };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => localStorage.setItem("aiautotest.intranet.project", "project-a"));
    await page.goto(app.url);
    const selector = page.getByRole("combobox", { name: "当前项目" });
    await page.getByRole("button", { name: "记录任务" }).waitFor();

    await page.getByRole("textbox", { name: "任务标题" }).fill("delayed task");
    await page.getByRole("textbox", { name: "独立场景" }).fill("A delayed task response stays in project A.");
    await page.getByRole("button", { name: "记录任务" }).click();
    await waitUntil(() => app.requests.some((request) => request.method === "POST" && request.pathname === "/api/intranet/tasks"));
    assert.equal(await selector.isDisabled(), true);
    assert.equal(await page.getByRole("textbox", { name: "任务标题" }).isEditable(), false);
    assert.equal(await page.getByRole("textbox", { name: "独立场景" }).isEditable(), false);
    assert.deepEqual(await unlockedFormControls(page, "#taskForm"), []);
    releaseTask();
    await page.getByText("任务已记录", { exact: true }).waitFor();
    assert.equal(await selector.isEnabled(), true);
    assert.equal(await page.getByRole("textbox", { name: "任务标题" }).isEditable(), true);

    await page.getByRole("textbox", { name: "数据集名称" }).fill("delayed-data");
    await page.getByRole("button", { name: "保存数据集" }).click();
    await waitUntil(() => app.requests.some((request) => request.method === "POST" && request.pathname === "/api/intranet/datasets"));
    assert.equal(await selector.isDisabled(), true);
    assert.equal(await page.getByRole("textbox", { name: "数据集名称" }).isEditable(), false);
    assert.equal(await page.getByRole("button", { name: "表单模式" }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "高级 JSON" }).isDisabled(), true);
    assert.equal(await page.locator("#datasetForm [data-dataset-mutation]:not(:disabled)").count(), 0);
    assert.deepEqual(await unlockedFormControls(page, "#datasetForm"), []);
    releaseDataset();
    await page.getByText("数据集已保存", { exact: true }).waitFor();
    assert.equal(await selector.isEnabled(), true);
    assert.equal(await page.getByRole("textbox", { name: "数据集名称" }).isEditable(), true);

    await page.getByRole("textbox", { name: "被测系统 URL" }).fill("http://localhost:4319/app");
    await page.getByRole("button", { name: "应用被测系统 URL" }).click();
    await waitUntil(() => app.requests.some((request) => request.method === "POST" && request.pathname === "/api/intranet/generation/target"));
    assert.equal(await selector.isDisabled(), true);
    releaseTarget();
    await page.getByText("被测系统 URL 已更新；请重新运行 Generation 预检。", { exact: true }).waitFor();
    assert.equal(await selector.isEnabled(), true);

    await page.getByRole("button", { name: "运行 Generation 预检" }).click();
    await waitUntil(() => app.requests.some((request) => request.method === "POST" && request.pathname === "/api/intranet/generation/preflight"));
    assert.equal(await selector.isDisabled(), true);
    releasePreflight();
    await page.waitForFunction(() => !document.querySelector("#projectSelector")?.disabled);
    assert.equal(await selector.inputValue(), "project-a");
    assert.equal(app.requests.some((request) => (
      request.pathname === "/api/intranet/generation/doctor"
      && request.headers["x-aiautotest-project"] === "project-b"
    )), false);
  } finally {
    releaseTask();
    releaseDataset();
    releaseTarget();
    releasePreflight();
    await browser.close();
    await app.close();
  }
});

test("测试员可在设置中更新会话级 loopback 被测系统 URL，且刷新本身不调用模型", async () => {
  let targetRequest;
  let baseUrl = "http://127.0.0.1:4173";
  const doctorPayload = () => ({
    ok: true,
    ready: false,
    blockers: ["GENERATION_DOCTOR_NOT_RUN"],
    profiles: [],
    projectBinding: {
      requestedProjectId: "project-local",
      availableProjectIds: ["project-local"],
      matched: true,
      recommendedProjectId: "project-local",
    },
    targetConfiguration: {
      targetClass: "neutral-loopback",
      editable: true,
      persistence: "service-session",
      baseUrl,
    },
  });
  const app = await startWorkbenchApp({
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return { payload: doctorPayload() };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/target") {
        targetRequest = request;
        baseUrl = request.body.baseUrl;
        return { payload: doctorPayload() };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    const input = page.getByRole("textbox", { name: "被测系统 URL" });
    await input.waitFor();
    assert.equal(await input.inputValue(), "http://127.0.0.1:4173");
    await input.fill("http://localhost:4319/app");
    await page.getByRole("button", { name: "应用被测系统 URL" }).click();
    await page.getByText("被测系统 URL 已更新；请重新运行 Generation 预检。", { exact: true }).waitFor();

    assert.deepEqual(targetRequest?.body, { baseUrl: "http://localhost:4319/app" });
    assert.equal(targetRequest?.headers["x-aiautotest-project"], "project-local");
    assert.match(targetRequest?.headers["idempotency-key"] || "", /^ui-generation-target-/);
    assert.equal(
      app.requests.filter((request) => request.pathname === "/api/intranet/generation/preflight").length,
      0,
    );
  } finally {
    await browser.close();
    await app.close();
  }
});

test("跨标签更新的 session target 会由 Generation preflight 统一同步回当前页面", async () => {
  let baseUrl = "http://127.0.0.1:4173/app-a";
  const doctorPayload = (projectId, { ready = false } = {}) => ({
    ok: true,
    ready,
    blockers: ready ? [] : ["GENERATION_DOCTOR_NOT_RUN"],
    profiles: ready ? [defaultGenerationProfile()] : [],
    projectBinding: {
      requestedProjectId: projectId,
      availableProjectIds: [projectId],
      matched: true,
      recommendedProjectId: projectId,
    },
    targetConfiguration: {
      targetClass: "neutral-loopback",
      editable: true,
      persistence: "service-session",
      baseUrl,
    },
  });
  const app = await startWorkbenchApp({
    route: (request) => {
      const projectId = request.headers["x-aiautotest-project"];
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return { payload: doctorPayload(projectId) };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/target") {
        baseUrl = request.body.baseUrl;
        return { payload: doctorPayload(projectId) };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/preflight") {
        return { payload: doctorPayload(projectId, { ready: true }) };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const tabA = await context.newPage();
    const tabB = await context.newPage();
    await Promise.all([tabA.goto(app.url), tabB.goto(app.url)]);
    const targetA = tabA.getByRole("textbox", { name: "被测系统 URL" });
    const targetB = tabB.getByRole("textbox", { name: "被测系统 URL" });
    await Promise.all([targetA.waitFor(), targetB.waitFor()]);
    assert.equal(await targetA.inputValue(), "http://127.0.0.1:4173/app-a");

    await targetB.fill("http://localhost:4319/app-b");
    await tabB.getByRole("button", { name: "应用被测系统 URL" }).click();
    await tabB.getByText("被测系统 URL 已更新；请重新运行 Generation 预检。", { exact: true }).waitFor();
    assert.equal(await targetA.inputValue(), "http://127.0.0.1:4173/app-a", "tab A is stale until its governed preflight response arrives");

    await tabA.getByRole("button", { name: "运行 Generation 预检" }).click();
    await waitUntil(() => app.requests.some((request) => (
      request.method === "POST" && request.pathname === "/api/intranet/generation/preflight"
    )));
    await tabA.getByText("OpenCode 工具链已就绪", { exact: true }).waitFor();
    assert.equal(await targetA.inputValue(), "http://localhost:4319/app-b");
    assert.equal(await tabA.locator("#targetPersistence").textContent(), "当前服务会话");
    assert.equal(await tabA.locator("#projectSelector").inputValue(), "project-local");
    await context.close();
  } finally {
    await browser.close();
    await app.close();
  }
});

test("非技术测试员可以粘贴一个独立场景并按固定本机身份创建任务", async () => {
  let createRequest;
  const createdTask = {
    ...defaultTasks()[0],
    id: "AUT-000002",
    title: "会员升级不改写",
    scenario: "Given a guest, when 升级 succeeds, then show the original member number.",
  };
  const app = await startWorkbenchApp({
    tasks: [],
    route: (request) => {
      if (request.method === "POST" && request.pathname === "/api/intranet/tasks") {
        createRequest = request;
        return { payload: { ok: true, task: createdTask } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("textbox", { name: "任务标题" }).fill(createdTask.title);
    await page.getByRole("textbox", { name: "独立场景" }).fill(createdTask.scenario);
    await page.getByRole("button", { name: "记录任务" }).click();

    await page.getByText(createdTask.title, { exact: true }).waitFor();
    await page.getByText(createdTask.scenario, { exact: true }).waitFor();
    assert.deepEqual(createRequest?.body, {
      title: createdTask.title,
      scenario: createdTask.scenario,
    });
    assert.equal(createRequest?.headers["x-aiautotest-project"], "project-local");
    assert.equal(createRequest?.headers["x-aiautotest-actor"], "local-operator");
    assert.match(createRequest?.headers["idempotency-key"] || "", /^ui-create-task-/);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("迟到的初始任务读取不会覆盖已经创建的任务", async () => {
  let releaseInitialTaskRead = () => {};
  const initialTaskReadGate = new Promise((resolve) => {
    releaseInitialTaskRead = resolve;
  });
  const createdTask = {
    ...defaultTasks()[0],
    id: "AUT-000002",
    title: "Mutation wins over initial task load",
    scenario: "The task created after navigation remains visible when the initial list response arrives late.",
  };
  const app = await startWorkbenchApp({
    tasks: [],
    route: async (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/tasks") {
        await initialTaskReadGate;
        return { payload: { ok: true, tasks: [], recovery: { source: "current", stale: false } } };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/tasks") {
        return { payload: { ok: true, task: createdTask } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await waitUntil(() => app.requests.some(
      (request) => request.method === "GET" && request.pathname === "/api/intranet/tasks",
    ));

    await page.getByRole("textbox", { name: "任务标题" }).fill(createdTask.title);
    await page.getByRole("textbox", { name: "独立场景" }).fill(createdTask.scenario);
    await page.getByRole("button", { name: "记录任务" }).click();
    await page.getByText(createdTask.title, { exact: true }).waitFor();
    releaseInitialTaskRead();
    await page.waitForTimeout(80);

    await page.getByText(createdTask.title, { exact: true }).waitFor();
    assert.equal(await page.locator("#taskCount").textContent(), "1");
    assert.match(await page.locator("#selectedTaskSummary").textContent(), /AUT-000002/);
  } finally {
    releaseInitialTaskRead();
    await browser.close();
    await app.close();
  }
});

test("嵌套 schema-less JSON、多记录启停与原始类型会原样提交并呈现", async () => {
  let saveRequest;
  const jsonText = JSON.stringify(
    {
      records: [
        {
          name: "primary",
          data: {
            customer: { profile: { tier: "guest" } },
            quantity: 2,
            notify: true,
            token: "${env:WORKBENCH_TOKEN}",
          },
        },
        {
          name: "parked",
          enabled: false,
          data: { customer: { profile: { tier: "member" } }, quantity: 1, notify: false },
        },
      ],
    },
    null,
    2,
  );
  const dataset = {
    id: "DATA-000001",
    projectId: "project-local",
    name: "checkout-inputs",
    version: 1,
    digest: "a".repeat(64),
    records: JSON.parse(jsonText).records.map((record) => ({ enabled: record.enabled !== false, ...record })),
    preflight: {
      ready: false,
      recordCounts: { enabled: 1, disabled: 1 },
      fieldTypes: {
        "customer.profile.tier": "string",
        notify: "boolean",
        quantity: "number",
        token: "secret-ref",
      },
      secretRefs: [
        { key: "WORKBENCH_TOKEN", status: "provided" },
        { key: "MISSING_TOKEN", status: "missing" },
      ],
    },
  };
  const app = await startWorkbenchApp({
    tasks: [],
    route: (request) => {
      if (request.method === "POST" && request.pathname === "/api/intranet/datasets") {
        saveRequest = request;
        return { payload: { ok: true, dataset } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("textbox", { name: "数据集名称" }).fill(dataset.name);
    await page.getByRole("button", { name: "高级 JSON" }).click();
    await page.getByRole("textbox", { name: "JSON 数据" }).fill(jsonText);
    await page.getByRole("button", { name: "保存数据集" }).click();

    await page.getByText("1 启用 · 1 停用", { exact: true }).waitFor();
    await page.getByText("customer.profile.tier · string", { exact: true }).waitFor();
    await page.getByText("token · secret-ref", { exact: true }).waitFor();
    await page.getByText("WORKBENCH_TOKEN · 已提供", { exact: true }).waitFor();
    await page.getByText("MISSING_TOKEN · 缺失", { exact: true }).waitFor();
    await page.getByText(dataset.digest, { exact: true }).waitFor();
    assert.deepEqual(saveRequest?.body, { name: dataset.name, jsonText });
    assert.equal(saveRequest?.headers["x-aiautotest-project"], "project-local");
    assert.equal(saveRequest?.headers["x-aiautotest-actor"], "local-operator");
    assert.match(saveRequest?.headers["idempotency-key"] || "", /^ui-save-dataset-/);

    await page.getByRole("button", { name: "English" }).click();
    await page.getByText("WORKBENCH_TOKEN · provided", { exact: true }).waitFor();
    await page.getByText("MISSING_TOKEN · missing", { exact: true }).waitFor();
  } finally {
    await browser.close();
    await app.close();
  }
});

test("测试员可在表单中编辑已有数据集并保留强类型与版本合同", async () => {
  let saveRequest;
  const existing = {
    ...defaultDatasets()[0],
    name: "typed-checkout-inputs",
    version: 4,
    records: [
      {
        name: "primary",
        enabled: true,
        data: {
          customer: "Ada",
          quantity: 2,
          notify: true,
          note: null,
          tags: ["guest", 2],
          profile: { tier: "guest" },
        },
      },
      { name: "parked", enabled: false, data: { quantity: 1 } },
    ],
  };
  const updated = { ...existing, version: 5, digest: "c".repeat(64) };
  const app = await startWorkbenchApp({
    tasks: [],
    datasets: [existing],
    route: (request) => {
      if (request.method === "POST" && request.pathname === "/api/intranet/datasets") {
        saveRequest = request;
        const records = JSON.parse(request.body.jsonText).records;
        return { payload: { ok: true, dataset: { ...updated, name: request.body.name, records } } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);

    await page.getByRole("button", { name: "表单模式" }).waitFor();
    await page.getByRole("textbox", { name: "数据集名称" }).waitFor();
    assert.equal(await page.getByRole("textbox", { name: "数据集名称" }).inputValue(), existing.name);
    assert.equal(await page.getByRole("textbox", { name: "记录名称" }).inputValue(), "primary");
    assert.equal(await page.getByRole("checkbox", { name: "启用这条记录" }).isChecked(), true);

    const quantityRow = page.locator(".dataset-field-row").filter({
      has: page.getByRole("textbox", { name: "字段名 2" }),
    });
    assert.equal(await quantityRow.getByRole("textbox", { name: "字段名 2" }).inputValue(), "quantity");
    assert.equal(await quantityRow.getByRole("combobox", { name: "字段类型 2" }).inputValue(), "number");
    await quantityRow.getByRole("spinbutton", { name: "字段值 2" }).fill("3");

    await page.getByRole("button", { name: "高级 JSON" }).click();
    const jsonEditor = page.getByRole("textbox", { name: "JSON 数据" });
    const roundTripped = JSON.parse(await jsonEditor.inputValue());
    assert.deepEqual(roundTripped.records[0].data, {
      customer: "Ada",
      quantity: 3,
      notify: true,
      note: null,
      tags: ["guest", 2],
      profile: { tier: "guest" },
    });

    await page.getByRole("button", { name: "保存数据集" }).click();
    await page.getByText("数据集已保存", { exact: true }).waitFor();
    assert.deepEqual(
      {
        ...saveRequest?.body,
        jsonText: JSON.parse(saveRequest?.body?.jsonText || "{}"),
      },
      {
        datasetId: existing.id,
        expectedVersion: 4,
        name: existing.name,
        jsonText: roundTripped,
      },
    );
    assert.equal(app.requests.some((request) => request.pathname.includes("bind-dataset")), false);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("数值字段接受有限小数，空值错误跨记录保留并阻止保存", async () => {
  let saveCount = 0;
  let savedRecords = null;
  const existing = {
    ...defaultDatasets()[0],
    records: [
      { name: "first", enabled: true, data: { quantity: 2 } },
      { name: "second", enabled: true, data: { quantity: 5 } },
    ],
  };
  const app = await startWorkbenchApp({
    tasks: [],
    datasets: [existing],
    route: (request) => {
      if (request.method === "POST" && request.pathname === "/api/intranet/datasets") {
        saveCount += 1;
        savedRecords = JSON.parse(request.body.jsonText).records;
        return {
          payload: {
            ok: true,
            dataset: { ...existing, version: 2, digest: "9".repeat(64), records: savedRecords },
          },
        };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    const number = page.getByRole("spinbutton", { name: "字段值 1" });
    assert.equal(await number.getAttribute("step"), "any");
    await number.fill("2.75");
    await page.getByRole("button", { name: "保存数据集" }).click();
    await page.getByText("数据集已保存", { exact: true }).waitFor();
    assert.equal(saveCount, 1);
    assert.equal(savedRecords?.[0]?.data?.quantity, 2.75);
    assert.equal(Number.isFinite(savedRecords?.[0]?.data?.quantity), true);

    const currentNumber = page.getByRole("spinbutton", { name: "字段值 1" });
    await currentNumber.fill("");
    assert.equal(await currentNumber.getAttribute("aria-invalid"), "true");
    await page.getByRole("button", { name: "编辑记录：second" }).click();
    await page.getByRole("button", { name: "编辑记录：first" }).click();
    assert.equal(await page.getByRole("spinbutton", { name: "字段值 1" }).inputValue(), "");
    assert.equal(await page.getByRole("spinbutton", { name: "字段值 1" }).getAttribute("aria-invalid"), "true");
    await page.getByRole("button", { name: "保存数据集" }).click();
    await page.getByText("数字字段必须是有限数字，且不能为空。", { exact: true }).waitFor();
    assert.equal(saveCount, 1);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("对象与数组字段的非法草稿按记录保留，切换记录后仍阻止保存", async () => {
  let saveCount = 0;
  const existing = {
    ...defaultDatasets()[0],
    records: [
      { name: "first", enabled: true, data: { payload: { valid: true } } },
      { name: "second", enabled: true, data: { payload: [1, 2] } },
    ],
  };
  const app = await startWorkbenchApp({
    tasks: [],
    datasets: [existing],
    route: (request) => {
      if (request.method === "POST" && request.pathname === "/api/intranet/datasets") {
        saveCount += 1;
        return { payload: { ok: true, dataset: existing } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    const valueEditor = page.getByRole("textbox", { name: "字段值 1" });
    await valueEditor.fill('{"broken":');
    assert.equal(await valueEditor.getAttribute("aria-invalid"), "true");

    await page.locator('.record-tab[aria-label="编辑记录：second"]').click();
    assert.equal(await page.getByRole("textbox", { name: "字段值 1" }).inputValue(), "[1,2]");
    await page.getByRole("textbox", { name: "字段值 1" }).fill("[1,");
    await page.locator('.record-tab[aria-label="编辑记录：first"]').click();
    assert.equal(await page.getByRole("textbox", { name: "字段值 1" }).inputValue(), '{"broken":');
    assert.equal(await page.getByRole("textbox", { name: "字段值 1" }).getAttribute("aria-invalid"), "true");
    await page.locator('.record-tab[aria-label="编辑记录：second"]').click();
    assert.equal(await page.getByRole("textbox", { name: "字段值 1" }).inputValue(), "[1,");
    assert.equal(await page.getByRole("textbox", { name: "字段值 1" }).getAttribute("aria-invalid"), "true");

    await page.getByRole("button", { name: "高级 JSON" }).click();
    await page.getByRole("button", { name: "保存数据集" }).click();
    await page.getByText("对象或数组字段的值必须是有效 JSON。", { exact: true }).waitFor();
    assert.equal(saveCount, 0);
    await page.getByRole("button", { name: "表单模式" }).click();
    assert.equal(await page.getByRole("textbox", { name: "字段值 1" }).inputValue(), "[1,");
  } finally {
    await browser.close();
    await app.close();
  }
});

test("字段重命名在碰撞与危险键上先拒绝再保持原数据", async () => {
  const existing = {
    ...defaultDatasets()[0],
    records: [{ name: "default", enabled: true, data: { first: "A", second: "B" } }],
  };
  const app = await startWorkbenchApp({ tasks: [], datasets: [existing] });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);

    for (const rejectedName of ["second", "__proto__", "prototype", "constructor"]) {
      const firstName = page.getByRole("textbox", { name: "字段名 1" });
      await firstName.fill(rejectedName);
      await firstName.press("Tab");
      assert.equal(await page.getByRole("textbox", { name: "字段名 1" }).inputValue(), "first");
      assert.equal(await page.getByRole("textbox", { name: "字段值 1" }).inputValue(), "A");
      assert.equal(await page.getByRole("textbox", { name: "字段名 2" }).inputValue(), "second");
      assert.equal(await page.getByRole("textbox", { name: "字段值 2" }).inputValue(), "B");
    }

    await page.getByRole("button", { name: "高级 JSON" }).click();
    const roundTripped = JSON.parse(await page.getByRole("textbox", { name: "JSON 数据" }).inputValue());
    assert.deepEqual(roundTripped.records[0].data, { first: "A", second: "B" });
    assert.equal(Object.hasOwn(roundTripped.records[0].data, "__proto__"), false);
    assert.equal(Object.hasOwn(roundTripped.records[0].data, "prototype"), false);
    assert.equal(Object.hasOwn(roundTripped.records[0].data, "constructor"), false);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("记录台账可新增复制删除记录并保护未保存草稿", async () => {
  const first = defaultDatasets()[0];
  const second = {
    ...defaultDatasets()[0],
    id: "DATA-000002",
    name: "other-inputs",
    digest: "d".repeat(64),
  };
  const app = await startWorkbenchApp({ tasks: [], datasets: [first, second] });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    let discardDraft = false;
    page.on("dialog", (dialog) => (discardDraft ? dialog.accept() : dialog.dismiss()));
    await page.goto(app.url);
    assert.equal(await page.getByRole("tablist").count(), 0);
    assert.equal(await page.getByRole("tab").count(), 0);
    await page.getByRole("button", { name: "编辑记录：default", exact: true }).waitFor();

    await page.getByRole("button", { name: "复制" }).click();
    await page.getByRole("button", { name: "编辑记录：default-copy" }).waitFor();
    await page.getByRole("spinbutton", { name: "字段值 1" }).fill("9");
    await page.getByRole("button", { name: "编辑记录：default", exact: true }).click();
    assert.equal(await page.getByRole("spinbutton", { name: "字段值 1" }).inputValue(), "2");

    await page.getByRole("button", { name: "+新增记录" }).click();
    await page.getByRole("button", { name: "编辑记录：record-3" }).waitFor();
    await page.getByRole("button", { name: "删除" }).click();
    assert.equal(await page.getByRole("button", { name: "编辑记录：record-3" }).count(), 0);

    await page.getByRole("button", { name: /选择数据版本：other-inputs/ }).click();
    assert.match(await page.locator("#selectedDatasetSummary").textContent(), /DATA-000001/);
    assert.equal(await page.getByRole("textbox", { name: "数据集名称" }).inputValue(), first.name);

    discardDraft = true;
    await page.getByRole("button", { name: "新建" }).click();
    assert.equal(await page.getByRole("textbox", { name: "数据集名称" }).inputValue(), "");
    assert.equal(await page.getByRole("textbox", { name: "记录名称" }).inputValue(), "default");
    assert.equal(await page.locator("#selectedDatasetSummary").textContent(), "尚未选择");
  } finally {
    await browser.close();
    await app.close();
  }
});

test("迟到的列表不会把未保存的新建草稿误标为已有版本", async () => {
  let releaseDatasetRead = () => {};
  const datasetReadGate = new Promise((resolve) => {
    releaseDatasetRead = resolve;
  });
  const app = await startWorkbenchApp({
    tasks: [],
    datasets: defaultDatasets(),
    route: async (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/datasets") {
        await datasetReadGate;
        return {
          payload: {
            ok: true,
            datasets: defaultDatasets(),
            recovery: { source: "current", stale: false },
          },
        };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await waitUntil(() => app.requests.some(
      (request) => request.method === "GET" && request.pathname === "/api/intranet/datasets",
    ));
    await page.getByRole("textbox", { name: "数据集名称" }).fill("unsaved-new-draft");

    releaseDatasetRead();
    await page.waitForTimeout(80);

    assert.equal(await page.getByRole("textbox", { name: "数据集名称" }).inputValue(), "unsaved-new-draft");
    assert.equal(await page.locator("#selectedDatasetSummary").textContent(), "尚未选择");
    assert.equal(await page.getByText("有未保存的数据更改。", { exact: true }).isVisible(), true);
  } finally {
    releaseDatasetRead();
    await browser.close();
    await app.close();
  }
});

test("迟到的初始数据集读取不会覆盖已经保存的数据集", async () => {
  let releaseInitialDatasetRead = () => {};
  const initialDatasetReadGate = new Promise((resolve) => {
    releaseInitialDatasetRead = resolve;
  });
  const dataset = {
    ...defaultDatasets()[0],
    id: "DATA-000002",
    name: "mutation-wins-over-initial-dataset-load",
  };
  const jsonText = JSON.stringify({ records: dataset.records });
  const app = await startWorkbenchApp({
    tasks: [],
    datasets: [],
    route: async (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/datasets") {
        await initialDatasetReadGate;
        return { payload: { ok: true, datasets: [], recovery: { source: "current", stale: false } } };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/datasets") {
        return { payload: { ok: true, dataset } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await waitUntil(() => app.requests.some(
      (request) => request.method === "GET" && request.pathname === "/api/intranet/datasets",
    ));

    await page.getByRole("textbox", { name: "数据集名称" }).fill(dataset.name);
    await page.getByRole("button", { name: "高级 JSON" }).click();
    await page.getByRole("textbox", { name: "JSON 数据" }).fill(jsonText);
    await page.getByRole("button", { name: "保存数据集" }).click();
    await page.getByText("数据集已保存", { exact: true }).waitFor();
    releaseInitialDatasetRead();
    await page.waitForTimeout(80);

    assert.equal(await page.getByText(dataset.name, { exact: true }).count(), 1);
    assert.equal(await page.locator("#datasetCount").textContent(), "1");
    assert.match(await page.locator("#selectedDatasetSummary").textContent(), /DATA-000002/);
  } finally {
    releaseInitialDatasetRead();
    await browser.close();
    await app.close();
  }
});

test("生成预检公开受审工具链与 profile，未选择批准脚本时 Run 保持 fail closed", async () => {
  const task = { ...defaultTasks()[0], digest: "c".repeat(64) };
  const combination = defaultGenerationCombination();
  const profile = defaultGenerationProfile();
  const app = await startWorkbenchApp({
    tasks: [task],
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return {
          payload: {
            ok: true,
            ready: true,
            blockers: [],
            combination,
            supportedCombination: combination,
            profiles: [profile],
          },
        };
      }
      if (request.method === "GET" && request.pathname === `/api/intranet/tasks/${task.id}/preflight`) {
        return {
          payload: {
            ok: true,
            taskId: task.id,
            dataReady: true,
            generationReady: true,
            blockers: [],
            generation: { blockers: [], profiles: [profile], combination },
          },
        };
      }
      if (request.method === "GET" && request.pathname === `/api/intranet/tasks/${task.id}/script-versions`) {
        return { payload: { ok: true, scriptVersions: [], currentApproved: null } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);

    await page.getByText("OpenCode 工具链已就绪", { exact: true }).waitFor();
    await page.getByText("fixture-provider/fixture-model", { exact: true }).waitFor();
    await page.getByText("PROFILE-000001", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "生成候选脚本", exact: true }).isDisabled(), false);
    assert.equal(await page.getByRole("button", { name: "预览冻结清单", exact: true }).isDisabled(), true);
    assert.equal(await page.locator("#createRun").isDisabled(), true);
    assert.equal(app.requests.some(({ pathname }) => /\/(execute|results)(?:\/|$)/.test(pathname)), false);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("页面启动只读取本地 doctor，用户点击警示按钮后才 POST Generation preflight", async () => {
  const task = { ...defaultTasks()[0], digest: "c".repeat(64) };
  const combination = defaultGenerationCombination();
  const profile = defaultGenerationProfile();
  const app = await startWorkbenchApp({
    tasks: [task],
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return {
          payload: {
            ok: true,
            ready: false,
            blockers: ["GENERATION_DOCTOR_NOT_RUN"],
            combination,
            supportedCombination: combination,
            profiles: [profile],
          },
        };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/preflight") {
        return {
          payload: {
            ok: true,
            ready: true,
            blockers: [],
            combination,
            supportedCombination: combination,
            profiles: [profile],
          },
        };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByText("此操作将调用已配置的 OpenCode 与 model endpoint；页面启动和状态刷新不会调用。", { exact: true }).waitFor();
    await page.getByText("需要重新验证", { exact: true }).waitFor();
    await page.getByRole("button", { name: "运行 Generation 预检", exact: true }).waitFor();
    assert.equal(app.requests.some(({ method, pathname }) => (
      method === "POST" && pathname === "/api/intranet/generation/preflight"
    )), false);

    await page.getByRole("button", { name: "运行 Generation 预检", exact: true }).click();
    await page.getByText("OpenCode 工具链已就绪", { exact: true }).waitFor();
    await page.getByText("兼容", { exact: true }).waitFor();
    const request = app.requests.find(({ method, pathname }) => (
      method === "POST" && pathname === "/api/intranet/generation/preflight"
    ));
    assert.match(request?.headers["idempotency-key"] || "", /^ui-generation-preflight-/);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("Generation 未就绪时显示兼容性、profile 传递和安全恢复入口", async () => {
  const executablePath = "C:\\Program Files\\OpenCode\\opencode.exe";
  const rawProfilePath = "C:\\operator-private\\sealed-generation-profile.json";
  let doctorReads = 0;
  const app = await startWorkbenchApp({
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        doctorReads += 1;
        return {
          payload: {
            ok: true,
            ready: false,
            blockers: [
              "EXECUTION_PROFILE_NOT_READY",
              "GENERATION_FUTURE_PROTOCOL_CHANGED",
              "GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED",
              "GENERATION_PROFILE_PATH_MISSING",
            ],
            compatibility: {
              status: "unsupported",
              observedVersion: "1.19.4",
              verifiedReferenceVersion: "1.18.9",
              executablePath,
              contractId: "intranet-opencode-capability-contract.v1",
              missingCapabilities: [{
                id: "cli.export-session-json",
                label: "Exported sessions are valid JSON transcripts",
                recoveryAction: "Install or select an OpenCode CLI that supports JSON session export, then re-run compatibility verification.",
              }],
            },
            profileBinding: { passedToService: false, loaded: false },
            recoveryActions: [
              {
                id: "provide-generation-profile",
                label: "Pass the sealed Generation profile to the service and restart it.",
              },
              {
                id: "select-compatible-opencode",
                label: "Select an OpenCode CLI that satisfies every required capability.",
              },
              {
                id: "refresh-readiness",
                label: "Refresh local readiness without contacting a model.",
              },
            ],
            profiles: [],
            unsafeProfilePath: rawProfilePath,
          },
        };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);

    for (const text of [
      "不兼容",
      "1.19.4",
      "1.18.9",
      executablePath,
      "导出的 session 必须是有效 JSON transcript",
      "未传入服务",
      "未加载",
      "在启动服务的同一 PowerShell 会话传入已封存 Generation profile，然后重启服务。",
      "Generation 尚未就绪；请按下方“下一步”恢复。诊断码：GENERATION_FUTURE_PROTOCOL_CHANGED",
    ]) {
      await page.getByText(text, { exact: true }).waitFor();
    }
    assert.equal((await page.locator("#generationDoctor").textContent()).includes("EXECUTION_PROFILE_NOT_READY"), false);
    assert.equal((await page.locator("#generationDoctor").textContent()).includes(rawProfilePath), false);

    await page.getByRole("button", { name: "刷新兼容状态（不调用模型）", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("#generationDoctor")?.getAttribute("aria-busy") === "false");
    assert.equal(doctorReads, 2);
    assert.equal(app.requests.some(({ method, pathname }) => (
      method === "POST" && pathname === "/api/intranet/generation/preflight"
    )), false);
    await page.getByText("此操作将调用已配置的 OpenCode 与 model endpoint；页面启动和状态刷新不会调用。", { exact: true }).waitFor();
  } finally {
    await browser.close();
    await app.close();
  }
});

test("doctor 与 task preflight blockers 可见并在进程启动前保持生成按钮禁用", async () => {
  const task = { ...defaultTasks()[0], digest: "c".repeat(64) };
  const app = await startWorkbenchApp({
    tasks: [task],
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return {
          payload: {
            ok: true,
            ready: false,
            blockers: ["GENERATION_MODEL_PLACEHOLDER", "GENERATION_PROVIDER_PLACEHOLDER"],
            combination: {
              ...defaultGenerationCombination(),
              provider: "placeholder",
              model: "TODO",
            },
            profiles: [],
          },
        };
      }
      if (request.method === "GET" && request.pathname === `/api/intranet/tasks/${task.id}/preflight`) {
        return {
          payload: {
            ok: true,
            taskId: task.id,
            dataReady: true,
            generationReady: false,
            blockers: [],
            generation: {
              blockers: ["GENERATION_CONFIGURATION_BLOCKED", "EXECUTION_PROFILE_NOT_READY"],
              profiles: [],
              combination: null,
            },
          },
        };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    for (const text of [
      "模型必须是明确的 provider/model，不能使用占位值",
      "provider 不能使用占位值",
      "OpenCode 固定组合尚未就绪",
      "执行配置尚未开放",
    ]) {
      await page.getByText(text, { exact: true }).waitFor();
    }
    assert.equal(await page.getByRole("button", { name: "生成候选脚本", exact: true }).isDisabled(), true);
    assert.equal(app.requests.filter(({ method, pathname }) => method === "POST" && pathname.endsWith("/generate")).length, 0);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("生成候选会冻结任务与 profile 引用，并显示计划、spec、文件、差异、来源和校验", async () => {
  const task = { ...defaultTasks()[0], digest: "c".repeat(64) };
  const combination = defaultGenerationCombination();
  const profile = defaultGenerationProfile();
  const scriptVersion = defaultScriptVersion(task, profile, combination);
  let generationRequest;
  const app = await startWorkbenchApp({
    tasks: [task],
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return { payload: { ok: true, ready: true, blockers: [], combination, profiles: [profile] } };
      }
      if (request.method === "GET" && request.pathname === `/api/intranet/tasks/${task.id}/preflight`) {
        return {
          payload: {
            ok: true,
            taskId: task.id,
            dataReady: true,
            generationReady: true,
            blockers: [],
            generation: { blockers: [], profiles: [profile], combination },
          },
        };
      }
      if (request.method === "GET" && request.pathname === `/api/intranet/tasks/${task.id}/script-versions`) {
        return { payload: { ok: true, scriptVersions: [], currentApproved: null } };
      }
      if (request.method === "POST" && request.pathname === `/api/intranet/tasks/${task.id}/generate`) {
        generationRequest = request;
        return { status: 201, payload: { ok: true, scriptVersion, currentApproved: null, reviewDecision: null } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("button", { name: "生成候选脚本", exact: true }).click();

    await page.getByText("SCRIPT-000001", { exact: true }).first().waitFor();
    assert.deepEqual(generationRequest?.body, {
      expectedTaskVersion: task.version,
      expectedTaskDigest: task.digest,
      profileRef: { id: profile.id, version: profile.version, digest: profile.digest },
    });
    assert.match(generationRequest?.headers["idempotency-key"] || "", /^ui-generate-script-/);
    for (const exactText of [
      "plans/AUT-000001.plan.md",
      "tests/generated/AUT-000001.spec.ts",
      "fixture-provider/fixture-model",
      task.digest,
      scriptVersion.digest,
      profile.digest,
    ]) {
      await page.getByText(exactText, { exact: true }).first().waitFor();
    }
    assert.equal(await page.locator("#scriptPlan").textContent(), scriptVersion.plan.content);
    assert.equal(await page.locator("#scriptSpec").textContent(), scriptVersion.spec.content);
    assert.match(await page.locator("#scriptFiles").textContent(), /场景 原文/);
    assert.match(await page.locator("#scriptProvenance").textContent(), /fixture-provider\/fixture-model/);
    assert.match(await page.locator("#scriptLogSummary").textContent(), /planner · ROLE_COMPLETED/);
    await page.getByText(/尚无批准基线/).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.id), "scriptReview");

    await page.getByRole("button", { name: "English" }).click();
    assert.equal(await page.locator("#scriptPlan").textContent(), scriptVersion.plan.content);
    assert.equal(await page.locator("#scriptSpec").textContent(), scriptVersion.spec.content);
    assert.equal(app.requests.some(({ pathname }) => /\/(execute|results)(?:\/|$)/.test(pathname)), false);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("生成错误使用稳定本地文案并把焦点移到错误，不回显后端详情或伪造候选", async () => {
  const task = { ...defaultTasks()[0], digest: "c".repeat(64) };
  const combination = defaultGenerationCombination();
  const profile = defaultGenerationProfile();
  const app = await startWorkbenchApp({
    tasks: [task],
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return { payload: { ok: true, ready: true, blockers: [], combination, profiles: [profile] } };
      }
      if (request.method === "GET" && request.pathname.endsWith("/preflight")) {
        return {
          payload: {
            ok: true,
            taskId: task.id,
            dataReady: true,
            generationReady: true,
            blockers: [],
            generation: { blockers: [], profiles: [profile], combination },
          },
        };
      }
      if (request.method === "GET" && request.pathname.endsWith("/script-versions")) {
        return { payload: { ok: true, scriptVersions: [], currentApproved: null } };
      }
      if (request.method === "POST" && request.pathname.endsWith("/generate")) {
        return {
          status: 409,
          payload: {
            ok: false,
            code: "GENERATION_FRESHNESS_CHANGED",
            message: "backend-only sensitive detail",
          },
        };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("button", { name: "生成候选脚本", exact: true }).click();
    await page.getByText("任务或绑定在生成期间变化；迟到候选未发布。", { exact: true }).waitFor();
    assert.equal(await page.getByText(/backend-only sensitive detail/).count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "generationError");
    assert.equal(await page.getByText(/SCRIPT-/).count(), 0);
    assert.equal(await page.getByRole("button", { name: "生成候选脚本", exact: true }).isDisabled(), false);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("只有勾选明确确认后才能批准候选，并提交 script digest 与 current pointer OCC", async () => {
  const task = { ...defaultTasks()[0], digest: "c".repeat(64) };
  const combination = defaultGenerationCombination();
  const profile = defaultGenerationProfile();
  const scriptVersion = defaultScriptVersion(task, profile, combination);
  let approvalRequest;
  const app = await startWorkbenchApp({
    tasks: [task],
    route: (request) => {
      const scriptBase = `/api/intranet/tasks/${task.id}/script-versions`;
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return { payload: { ok: true, ready: true, blockers: [], combination, profiles: [profile] } };
      }
      if (request.method === "GET" && request.pathname === `/api/intranet/tasks/${task.id}/preflight`) {
        return {
          payload: {
            ok: true,
            taskId: task.id,
            dataReady: true,
            generationReady: true,
            blockers: [],
            generation: { blockers: [], profiles: [profile], combination },
          },
        };
      }
      if (request.method === "GET" && request.pathname === scriptBase) {
        return { payload: { ok: true, scriptVersions: [scriptVersion], currentApproved: null } };
      }
      if (request.method === "GET" && request.pathname === `${scriptBase}/${scriptVersion.id}`) {
        return { payload: { ok: true, scriptVersion, currentApproved: null, reviewDecision: null } };
      }
      if (request.method === "POST" && request.pathname === `${scriptBase}/${scriptVersion.id}/approve`) {
        approvalRequest = request;
        return {
          payload: {
            ok: true,
            scriptVersion,
            currentApproved: {
              scriptVersionId: scriptVersion.id,
              scriptVersionDigest: scriptVersion.digest,
              pointerVersion: 1,
              approvedAt: "2026-07-28T23:10:00.000Z",
              approvedBy: "local-operator",
            },
            reviewDecision: {
              decision: "approved",
              actorId: "local-operator",
              decidedAt: "2026-07-28T23:10:00.000Z",
            },
          },
        };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("heading", { name: "候选脚本审阅" }).waitFor();
    const approve = page.getByRole("button", { name: "批准为当前脚本", exact: true });
    assert.equal(await approve.isDisabled(), true);
    await page.getByRole("checkbox", { name: /明确批准此版本/ }).check();
    assert.equal(await approve.isDisabled(), false);
    await approve.click();

    await page.getByText("已由人工批准 · local-operator · 2026-07-28T23:10:00.000Z", { exact: true }).waitFor();
    assert.deepEqual(approvalRequest?.body, {
      expectedScriptVersion: scriptVersion.version,
      expectedScriptDigest: scriptVersion.digest,
      expectedCurrentPointerVersion: 0,
      confirm: true,
    });
    assert.match(approvalRequest?.headers["idempotency-key"] || "", /^ui-script-approve-/);
    assert.equal(await page.getByRole("button", { name: "预览冻结清单", exact: true }).isDisabled(), true);
    assert.equal(app.requests.some(({ pathname }) => /\/(execute|results)(?:\/|$)/.test(pathname)), false);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("拒绝原因必填且切换候选不会丢失审阅草稿，提交后原文与不可变引用保留", async () => {
  const task = { ...defaultTasks()[0], digest: "c".repeat(64) };
  const combination = defaultGenerationCombination();
  const profile = defaultGenerationProfile();
  const first = defaultScriptVersion(task, profile, combination);
  const second = {
    ...defaultScriptVersion(task, profile, combination),
    id: "SCRIPT-000002",
    version: 2,
    digest: "e".repeat(64),
    spec: { path: "tests/generated/AUT-000001-v2.spec.ts", content: "// 第二候选原文" },
  };
  second.files = [{ path: second.spec.path, content: second.spec.content }];
  const reason = "Missing boundary assertion · 保留原文 SCRIPT-000001";
  let rejectionRequest;
  const app = await startWorkbenchApp({
    tasks: [task],
    route: (request) => {
      const scriptBase = `/api/intranet/tasks/${task.id}/script-versions`;
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return { payload: { ok: true, ready: true, blockers: [], combination, profiles: [profile] } };
      }
      if (request.method === "GET" && request.pathname === `/api/intranet/tasks/${task.id}/preflight`) {
        return {
          payload: {
            ok: true,
            taskId: task.id,
            dataReady: true,
            generationReady: true,
            blockers: [],
            generation: { blockers: [], profiles: [profile], combination },
          },
        };
      }
      if (request.method === "GET" && request.pathname === scriptBase) {
        return { payload: { ok: true, scriptVersions: [first, second], currentApproved: null } };
      }
      if (request.method === "GET" && request.pathname === `${scriptBase}/${first.id}`) {
        return { payload: { ok: true, scriptVersion: first, currentApproved: null, reviewDecision: null } };
      }
      if (request.method === "GET" && request.pathname === `${scriptBase}/${second.id}`) {
        return { payload: { ok: true, scriptVersion: second, currentApproved: null, reviewDecision: null } };
      }
      if (request.method === "POST" && request.pathname === `${scriptBase}/${first.id}/reject`) {
        rejectionRequest = request;
        return {
          payload: {
            ok: true,
            scriptVersion: first,
            currentApproved: null,
            reviewDecision: {
              decision: "rejected",
              actorId: "local-operator",
              decidedAt: "2026-07-28T23:20:00.000Z",
              reason,
            },
          },
        };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("heading", { name: "候选脚本审阅" }).waitFor();
    const reject = page.getByRole("button", { name: "拒绝候选", exact: true });
    assert.equal(await reject.isDisabled(), true);
    await page.getByRole("textbox", { name: "拒绝原因" }).fill(reason);
    await page.getByText("审阅草稿已在本页保留。", { exact: true }).waitFor();
    assert.equal(await reject.isDisabled(), false);

    await page.getByRole("button", { name: /审阅脚本版本：SCRIPT-000002/ }).click();
    await page.locator("#scriptReviewIdentity").getByText(/SCRIPT-000002/).waitFor();
    await page.getByRole("button", { name: /审阅脚本版本：SCRIPT-000001/ }).click();
    await page.locator("#scriptReviewIdentity").getByText(/SCRIPT-000001/).waitFor();
    assert.equal(await page.getByRole("textbox", { name: "拒绝原因" }).inputValue(), reason);

    await page.getByRole("button", { name: "English" }).click();
    assert.equal(await page.getByRole("textbox", { name: "Rejection reason" }).inputValue(), reason);
    await page.getByRole("button", { name: "Reject candidate", exact: true }).click();
    await page.getByText(new RegExp(reason)).waitFor();

    assert.deepEqual(rejectionRequest?.body, {
      expectedScriptVersion: first.version,
      expectedScriptDigest: first.digest,
      reason,
    });
    assert.match(rejectionRequest?.headers["idempotency-key"] || "", /^ui-script-reject-/);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("生成中的任务切换会 abort 并丢弃迟到候选，不覆盖当前任务审阅状态", async () => {
  const first = { ...defaultTasks()[0], id: "AUT-000001", title: "Slow generation", digest: "c".repeat(64) };
  const second = { ...defaultTasks()[0], id: "AUT-000002", title: "Current generation", digest: "f".repeat(64) };
  const combination = defaultGenerationCombination();
  const profile = defaultGenerationProfile();
  const lateCandidate = defaultScriptVersion(first, profile, combination);
  const app = await startWorkbenchApp({
    tasks: [first, second],
    route: async (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return { payload: { ok: true, ready: true, blockers: [], combination, profiles: [profile] } };
      }
      const taskId = request.pathname.split("/")[4];
      if (request.method === "GET" && request.pathname.endsWith("/preflight")) {
        return {
          payload: {
            ok: true,
            taskId,
            dataReady: true,
            generationReady: true,
            blockers: [],
            generation: { blockers: [], profiles: [profile], combination },
          },
        };
      }
      if (request.method === "GET" && request.pathname.endsWith("/script-versions")) {
        return { payload: { ok: true, scriptVersions: [], currentApproved: null } };
      }
      if (request.method === "POST" && request.pathname === `/api/intranet/tasks/${first.id}/generate`) {
        await delay(180);
        return { status: 201, payload: { ok: true, scriptVersion: lateCandidate, currentApproved: null } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("button", { name: "生成候选脚本", exact: true }).click();
    await waitUntil(() => app.requests.some(({ method, pathname }) => method === "POST" && pathname.endsWith("/generate")));
    await page.getByRole("button", { name: /选择任务：Current generation/ }).click();
    await page.getByText("尚无候选脚本。预检通过后可生成第一个版本。", { exact: true }).waitFor();
    await page.waitForTimeout(260);

    assert.match(await page.locator("#selectedTaskSummary").textContent(), /AUT-000002 · Current generation/);
    assert.equal(await page.getByText("SCRIPT-000001", { exact: true }).count(), 0);
    assert.equal(await page.locator("#scriptReviewContent").isHidden(), true);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("用户取消生成后恢复可操作状态，迟到响应不能发布候选", async () => {
  const task = { ...defaultTasks()[0], digest: "c".repeat(64) };
  const combination = defaultGenerationCombination();
  const profile = defaultGenerationProfile();
  const lateCandidate = defaultScriptVersion(task, profile, combination);
  const app = await startWorkbenchApp({
    tasks: [task],
    route: async (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return { payload: { ok: true, ready: true, blockers: [], combination, profiles: [profile] } };
      }
      if (request.method === "GET" && request.pathname.endsWith("/preflight")) {
        return {
          payload: {
            ok: true,
            taskId: task.id,
            dataReady: true,
            generationReady: true,
            blockers: [],
            generation: { blockers: [], profiles: [profile], combination },
          },
        };
      }
      if (request.method === "GET" && request.pathname.endsWith("/script-versions")) {
        return { payload: { ok: true, scriptVersions: [], currentApproved: null } };
      }
      if (request.method === "POST" && request.pathname.endsWith("/generate")) {
        await delay(180);
        return { status: 201, payload: { ok: true, scriptVersion: lateCandidate, currentApproved: null } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("button", { name: "生成候选脚本", exact: true }).click();
    const cancel = page.getByRole("button", { name: "取消生成", exact: true });
    await cancel.waitFor();
    await cancel.click();
    await page.getByText("生成已取消；迟到响应不会写入当前页面。", { exact: true }).waitFor();
    await page.waitForTimeout(260);

    assert.equal(await page.getByText("SCRIPT-000001", { exact: true }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "生成候选脚本", exact: true }).isDisabled(), false);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("选择任务与 JSON 版本后可绑定并预检，生成按 blocker 关闭且 Run 等待批准脚本", async () => {
  const task = defaultTasks()[0];
  const dataset = defaultDatasets()[0];
  let bindRequest;
  let bound = false;
  const app = await startWorkbenchApp({
    tasks: [task],
    datasets: [dataset],
    route: (request) => {
      if (request.method === "POST" && request.pathname === `/api/intranet/tasks/${task.id}/bind-dataset`) {
        bindRequest = request;
        bound = true;
        return {
          payload: {
            ok: true,
            task: {
              ...task,
              version: 2,
              datasetRef: { datasetId: dataset.id, version: dataset.version, digest: dataset.digest },
              stages: { ...task.stages, data: "ready" },
            },
          },
        };
      }
      if (request.method === "GET" && request.pathname === `/api/intranet/tasks/${task.id}/preflight`) {
        return {
          payload: bound
            ? {
                ok: true,
                taskId: task.id,
                dataReady: true,
                generationReady: false,
                blockers: [
                  { code: "EXECUTION_PROFILE_NOT_READY", message: "Execution profile is unavailable." },
                  { code: "GENERATION_UNAVAILABLE", message: "Generation requires a ready OpenCode preflight." },
                ],
              }
            : {
                ok: true,
                taskId: task.id,
                dataReady: false,
                generationReady: false,
                blockers: [{ code: "DATASET_NOT_BOUND", message: "No JSON data set is bound." }],
              },
        };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("button", { name: /选择任务.*Guest checkout 原文/ }).click();
    await page.getByRole("button", { name: /选择数据版本.*checkout-inputs/ }).click();
    await page.getByRole("button", { name: "绑定所选版本" }).click();

    await page.getByText("数据预检通过", { exact: true }).waitFor();
    await page.getByText("执行配置尚未开放", { exact: true }).waitFor();
    assert.deepEqual(bindRequest?.body, {
      expectedTaskVersion: 1,
      datasetId: dataset.id,
      datasetVersion: 1,
      datasetDigest: dataset.digest,
    });
    assert.match(bindRequest?.headers["idempotency-key"] || "", /^ui-bind-dataset-/);

    assert.equal(await page.getByRole("button", { name: "生成候选脚本", exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "预览冻结清单", exact: true }).isDisabled(), true);
    assert.equal(await page.locator("#createRun").isDisabled(), true);
    await page.getByText("生成配置尚未就绪。", { exact: true }).waitFor();
    await page.getByText("还没有当前批准脚本。先批准至少一个候选版本。", { exact: true }).waitFor();
  } finally {
    await browser.close();
    await app.close();
  }
});

test("切换任务后迟到的绑定失败不会写入新任务的预检错误", async () => {
  let releaseBindFailure = () => {};
  const bindFailureGate = new Promise((resolve) => {
    releaseBindFailure = resolve;
  });
  const first = { ...defaultTasks()[0], id: "AUT-000001", title: "Binding source task" };
  const second = { ...defaultTasks()[0], id: "AUT-000002", title: "Current task after binding" };
  const dataset = defaultDatasets()[0];
  const app = await startWorkbenchApp({
    tasks: [first, second],
    datasets: [dataset],
    route: async (request) => {
      if (request.method === "POST" && request.pathname === `/api/intranet/tasks/${first.id}/bind-dataset`) {
        await bindFailureGate;
        return {
          status: 409,
          payload: { ok: false, code: "TASK_VERSION_CONFLICT", message: "old task detail" },
        };
      }
      if (request.method === "GET" && request.pathname.endsWith("/preflight")) {
        const taskId = request.pathname.includes(second.id) ? second.id : first.id;
        return {
          payload: taskId === second.id
            ? {
                ok: true,
                taskId,
                dataReady: true,
                generationReady: false,
                blockers: [{ code: "EXECUTION_PROFILE_NOT_READY" }],
              }
            : {
                ok: true,
                taskId,
                dataReady: false,
                generationReady: false,
                blockers: [{ code: "DATASET_NOT_BOUND" }],
              },
        };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("button", { name: "绑定所选版本" }).click();
    await waitUntil(() => app.requests.some(
      (request) => request.method === "POST" && request.pathname.endsWith(`${first.id}/bind-dataset`),
    ));

    await page.getByRole("button", { name: /选择任务.*Current task after binding/ }).click();
    await page.getByText("数据预检通过", { exact: true }).waitFor();
    releaseBindFailure();
    await page.waitForTimeout(80);

    assert.match(await page.locator("#selectedTaskSummary").textContent(), /AUT-000002/);
    assert.match(await page.locator("#preflightStatus").textContent(), /数据预检通过/);
    assert.doesNotMatch(await page.locator("#preflightStatus").textContent(), /任务版本已变化/);
  } finally {
    releaseBindFailure();
    await browser.close();
    await app.close();
  }
});

test("切换任务会丢弃迟到预检，并保留尚未保存的场景与 JSON 输入", async () => {
  const first = { ...defaultTasks()[0], id: "AUT-000001", title: "Slow task" };
  const second = { ...defaultTasks()[0], id: "AUT-000002", title: "Current task" };
  const app = await startWorkbenchApp({
    tasks: [first, second],
    route: async (request) => {
      if (request.method !== "GET" || !request.pathname.endsWith("/preflight")) return null;
      const isSlow = request.pathname.includes(first.id);
      await delay(isSlow ? 180 : 15);
      return {
        payload: isSlow
          ? {
              ok: true,
              taskId: first.id,
              dataReady: false,
              generationReady: false,
              blockers: [{ code: "DATASET_NOT_BOUND", message: "No JSON data set is bound." }],
            }
          : {
              ok: true,
              taskId: second.id,
              dataReady: true,
              generationReady: false,
              blockers: [{ code: "EXECUTION_PROFILE_NOT_READY", message: "Execution profile is unavailable." }],
            },
      };
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("textbox", { name: "任务标题" }).fill("尚未保存的标题");
    await page.getByRole("textbox", { name: "独立场景" }).fill("尚未保存的 scenario 原文");
    await page.getByRole("button", { name: "高级 JSON" }).click();
    await page.getByRole("textbox", { name: "JSON 数据" }).fill('{"records":[{"name":"dirty","data":{"value":7}}]}');

    await waitUntil(() => app.requests.some((request) => request.pathname.endsWith(`${first.id}/preflight`)));
    await page.getByRole("button", { name: /选择任务.*Current task/ }).click();
    await page.getByText("数据预检通过", { exact: true }).waitFor();
    await page.getByText("执行配置尚未开放", { exact: true }).waitFor();
    await page.waitForTimeout(230);

    assert.equal(await page.getByRole("textbox", { name: "任务标题" }).inputValue(), "尚未保存的标题");
    assert.equal(await page.getByRole("textbox", { name: "独立场景" }).inputValue(), "尚未保存的 scenario 原文");
    assert.equal(
      await page.getByRole("textbox", { name: "JSON 数据" }).inputValue(),
      '{"records":[{"name":"dirty","data":{"value":7}}]}',
    );
    assert.equal(await page.getByText("尚未绑定 JSON 数据版本", { exact: true }).count(), 0);
    assert.match(await page.locator("#selectedTaskSummary").textContent(), /AUT-000002 · Current task/);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("稳定错误码使用当前语言解释，不回显后端英文详情", async () => {
  const app = await startWorkbenchApp({
    tasks: [],
    route: (request) => {
      if (request.method === "POST" && request.pathname === "/api/intranet/datasets") {
        return {
          status: 400,
          payload: {
            ok: false,
            code: "DATASET_DANGEROUS_KEY",
            message: "Backend-only detail must not become fixed UI copy.",
          },
        };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("textbox", { name: "数据集名称" }).fill("unsafe-input");
    await page.getByRole("button", { name: "高级 JSON" }).click();
    await page.getByRole("textbox", { name: "JSON 数据" }).fill('{"records":[{"name":"one","data":{"__proto__":"x"}}]}');
    await page.getByRole("button", { name: "保存数据集" }).click();
    await page.getByText("JSON 含有禁止的对象键。", { exact: true }).waitFor();
    assert.equal(await page.getByText(/Backend-only detail/).count(), 0);

    await page.getByRole("button", { name: "English" }).click();
    await page.getByText("The JSON contains a forbidden object key.", { exact: true }).waitFor();
    assert.equal(await page.getByText(/Backend-only detail/).count(), 0);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("空工作台明确引导创建任务和数据集", async () => {
  const app = await startWorkbenchApp({ tasks: [], datasets: [] });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByText("还没有任务。记录第一个独立场景即可开始。", { exact: true }).waitFor();
    await page.getByText("还没有数据集。从表单创建第一条记录即可开始。", { exact: true }).waitFor();
    assert.equal(await page.locator("#taskCount").textContent(), "0");
    assert.equal(await page.locator("#datasetCount").textContent(), "0");
  } finally {
    await browser.close();
    await app.close();
  }
});

test("读取错误可见且能通过键盘可达的重试操作恢复", async () => {
  let taskReads = 0;
  const app = await startWorkbenchApp({
    tasks: defaultTasks(),
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/tasks" && taskReads++ === 0) {
        return { status: 503, payload: { ok: false, code: "INTRANET_INTERNAL_ERROR", message: "raw backend" } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByText("任务读取失败。请检查本机服务后重试。", { exact: true }).waitFor();
    const retry = page.getByRole("button", { name: "重试读取任务" });
    await retry.focus();
    await page.keyboard.press("Enter");
    await page.getByText("Guest checkout 原文", { exact: true }).waitFor();
    assert.equal(taskReads, 2);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("last-good 恢复快照以醒目只读状态呈现并禁止所有写操作", async () => {
  const app = await startWorkbenchApp({
    recovery: { source: "last-good", stale: true, reason: "CURRENT_STATE_INVALID" },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByText("正在显示最近一次有效快照。当前存储损坏，页面保持只读。", { exact: true }).waitFor();
    assert.equal(await page.locator("body").getAttribute("data-readonly"), "");
    assert.equal(await page.getByRole("button", { name: "记录任务" }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "保存数据集" }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "绑定所选版本" }).isDisabled(), true);

    await page.getByRole("button", { name: "English" }).click();
    await page.getByText(
      "Showing the last valid snapshot. Current storage is damaged, so this page is read-only.",
      { exact: true },
    ).waitFor();
  } finally {
    await browser.close();
    await app.close();
  }
});

test("1440×900、414×896 与 720×450 验收视口不会产生页面级横向溢出", async () => {
  const app = await startWorkbenchApp({ datasets: defaultDatasets() });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const viewport of [
      { width: 1440, height: 900, columns: 2 },
      { width: 414, height: 896, columns: 1 },
      { width: 720, height: 450, columns: 1 },
    ]) {
      const page = await browser.newPage({ viewport });
      await page.goto(app.url);
      await page.getByRole("heading", { name: "自动化脚本生成核心" }).waitFor();
      const layout = await page.evaluate(() => {
        const grid = getComputedStyle(document.querySelector(".data-grid")).gridTemplateColumns;
        const board = document.querySelector(".workflow-board").getBoundingClientRect();
        return {
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
          gridColumns: grid.split(" ").filter(Boolean).length,
          boardLeft: board.left,
          boardRight: board.right,
        };
      });
      assert.ok(layout.scrollWidth <= layout.clientWidth + 1, `${viewport.width} has global horizontal overflow`);
      assert.equal(layout.gridColumns, viewport.columns, `${viewport.width} uses the expected data layout`);
      assert.ok(layout.boardLeft >= 0 && layout.boardRight <= viewport.width + 1, `${viewport.width} keeps the track in view`);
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
    await zoomPage.getByRole("heading", { name: "自动化脚本生成核心" }).waitFor();
    const zoomLayout = await zoomPage.evaluate(() => ({
      innerWidth: window.innerWidth,
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    assert.equal(zoomLayout.innerWidth, 720, "200% equivalent reflow uses half the CSS width");
    assert.ok(zoomLayout.scrollWidth <= zoomLayout.clientWidth + 1, "200% equivalent reflow has no global overflow");
    await zoomPage.close();
  } finally {
    await browser.close();
    await app.close();
  }
});

test("键盘焦点清晰可见，语言与表单可操作，并尊重 reduced-motion", async () => {
  const app = await startWorkbenchApp({ tasks: [], datasets: [] });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(app.url);
    const english = page.getByRole("button", { name: "English" });
    await english.focus();
    const focusStyle = await english.evaluate((element) => {
      const style = getComputedStyle(element);
      return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, transitionDuration: style.transitionDuration };
    });
    assert.equal(focusStyle.outlineStyle, "solid");
    assert.equal(focusStyle.outlineWidth, "3px");
    assert.notEqual(focusStyle.transitionDuration, "0s");
    assert.equal(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches), true);

    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Automation script generation core" }).waitFor();
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement?.id), "taskTitle");
  } finally {
    await browser.close();
    await app.close();
  }
});

async function startWorkbenchApp({
  tasks = defaultTasks(),
  datasets = [],
  recovery = { source: "current", stale: false },
  route,
} = {}) {
  const requests = [];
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

    let body = null;
    if (request.method !== "GET") {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString("utf8");
      body = raw ? JSON.parse(raw) : null;
    }
    const observed = {
      method: request.method,
      pathname: url.pathname,
      headers: request.headers,
      body,
    };
    requests.push(observed);
    const custom = await route?.(observed);
    if (custom) {
      const payload = request.method === "GET"
        && url.pathname === "/api/intranet/generation/doctor"
        && custom.payload
        && !("projectBinding" in custom.payload)
        ? {
            ...custom.payload,
            projectBinding: {
              requestedProjectId: request.headers["x-aiautotest-project"],
              availableProjectIds: [request.headers["x-aiautotest-project"]],
              matched: true,
              recommendedProjectId: request.headers["x-aiautotest-project"],
            },
          }
        : custom.payload;
      return json(response, payload, custom.status);
    }

    if (request.method === "GET" && url.pathname === "/api/intranet/tasks") {
      return json(response, { ok: true, tasks, recovery });
    }
    if (request.method === "GET" && url.pathname === "/api/intranet/datasets") {
      return json(response, { ok: true, datasets, recovery });
    }
    if (request.method === "GET" && url.pathname === "/api/intranet/generation/doctor") {
      const requestedProjectId = request.headers["x-aiautotest-project"];
      return json(response, {
        ok: true,
        ready: false,
        blockers: ["GENERATION_CONFIGURATION_BLOCKED"],
        profiles: [],
        projectBinding: {
          requestedProjectId,
          availableProjectIds: [requestedProjectId],
          matched: true,
          recommendedProjectId: requestedProjectId,
        },
      });
    }
    if (request.method === "GET" && /\/api\/intranet\/tasks\/[^/]+\/script-versions$/.test(url.pathname)) {
      return json(response, { ok: true, scriptVersions: [], currentApproved: null });
    }
    if (request.method === "GET" && /\/api\/intranet\/tasks\/[^/]+\/preflight$/.test(url.pathname)) {
      return json(response, {
        ok: true,
        taskId: decodeURIComponent(url.pathname.split("/")[4]),
        dataReady: false,
        generationReady: false,
        blockers: [
          { code: "DATASET_NOT_BOUND", message: "No JSON data set is bound." },
          { code: "GENERATION_UNAVAILABLE", message: "Generation requires a ready OpenCode preflight." },
        ],
      });
    }
    return json(response, { ok: false, code: "TEST_ROUTE_NOT_FOUND" }, 404);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return {
    requests,
    url: `http://127.0.0.1:${address.port}/intranet`,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

function defaultTasks() {
  return [
    {
      id: "AUT-000001",
      version: 1,
      digest: "c".repeat(64),
      projectId: "project-local",
      title: "Guest checkout 原文",
      scenario: "A guest submits a valid order and sees its confirmation number.",
      status: "draft",
      datasetRef: null,
      stages: {
        task: "ready",
        data: "blocked",
        generation: "unavailable",
        approval: "unavailable",
        execution: "unavailable",
        results: "unavailable",
      },
    },
  ];
}

function defaultDatasets() {
  return [
    {
      id: "DATA-000001",
      projectId: "project-local",
      name: "checkout-inputs",
      version: 1,
      digest: "b".repeat(64),
      records: [{ name: "default", enabled: true, data: { quantity: 2 } }],
      preflight: {
        ready: true,
        recordCounts: { enabled: 1, disabled: 0 },
        fieldTypes: { quantity: "number" },
        secretRefs: [],
      },
    },
  ];
}

function defaultGenerationCombination() {
  return {
    openCodeVersion: "0.0.0-fixture",
    nodeVersion: process.versions.node,
    playwrightVersion: "1.61.0",
    provider: "fixture-provider",
    model: "fixture-provider/fixture-model",
    cliContractVersion: "opencode-json-v1",
    roleContractVersion: "playwright-planner-generator-healer-v1",
    promptPolicyVersion: "mvp1-prompt-v1",
  };
}

function defaultGenerationProfile() {
  return {
    id: "PROFILE-000001",
    version: 1,
    digest: "a".repeat(64),
    reviewStatus: "approved",
    targetRef: { kind: "local-neutral-target", id: "TARGET-000001" },
    secretRefs: [],
  };
}

function defaultScriptVersion(task, profile, combination = defaultGenerationCombination()) {
  const specContent = [
    'import { test, expect } from "@playwright/test";',
    'test("场景 原文", async ({ page }) => {',
    "  await expect(page).toHaveURL(/.*/);",
    "});",
  ].join("\n");
  return {
    id: "SCRIPT-000001",
    version: 1,
    status: "candidate",
    digest: "d".repeat(64),
    plan: { path: "plans/AUT-000001.plan.md", content: "# PLAN 原文" },
    spec: { path: "tests/generated/AUT-000001.spec.ts", content: specContent },
    files: [{ path: "tests/generated/AUT-000001.spec.ts", content: specContent }],
    provenance: {
      taskRef: { id: task.id, version: task.version, digest: task.digest },
      datasetRef: { datasetId: "DATA-000001", version: 1, digest: "b".repeat(64) },
      profileRef: { id: profile.id, version: profile.version, digest: profile.digest },
      toolchain: combination,
    },
    validation: { status: "passed", blockers: [] },
    logSummary: [
      { role: "planner", code: "ROLE_COMPLETED" },
      { role: "generator", code: "ROLE_COMPLETED" },
      { role: "healer", code: "ROLE_COMPLETED" },
    ],
  };
}

async function serve(response, file, contentType) {
  try {
    const content = await fs.readFile(file);
    response.writeHead(200, { "Content-Type": contentType });
    response.end(content);
  } catch (error) {
    response.writeHead(error?.code === "ENOENT" ? 404 : 500, { "Content-Type": "text/plain; charset=utf-8" });
    response.end(error?.message || "serve failed");
  }
}

function json(response, payload, status = 200) {
  response.writeHead(status || 200, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitUntil(predicate, timeoutMs = 2_000) {
  const startedAt = Date.now();
  while (!predicate()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("Timed out waiting for observed request");
    await delay(10);
  }
}

async function unlockedFormControls(page, selector) {
  return page.locator(selector).evaluate((form) => [...form.elements]
    .filter((control) => ["BUTTON", "INPUT", "SELECT", "TEXTAREA"].includes(control.tagName))
    .filter((control) => !control.disabled && !("readOnly" in control && control.readOnly))
    .map((control) => control.id || control.getAttribute("name") || control.tagName));
}
