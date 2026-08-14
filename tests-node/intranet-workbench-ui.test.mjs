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

nodeTest("公开前端聚焦 OpenCode + Playwright 的用例到脚本路径", async () => {
  const [html, script] = await Promise.all([
    fs.readFile(path.join(root, "web", "intranet-workbench.html"), "utf8"),
    fs.readFile(path.join(root, "web", "assets", "intranet-workbench.js"), "utf8"),
  ]);

  for (const marker of [
    'id="generateView"',
    'id="libraryView"',
    'id="settingsDialog"',
    'id="targetUrl"',
    'id="caseName"',
    'id="caseDescription"',
    'id="testData"',
    'id="datasetFormMode"',
    'id="datasetJsonMode"',
    'id="addDatasetRecord"',
    'id="duplicateDatasetRecord"',
    'id="deleteDatasetRecord"',
    'id="addDatasetField"',
    'id="generationRunStatus"',
    'id="generationElapsed"',
    'id="mvpGenerateButton"',
    'id="resultCode"',
    'id="copyScript"',
    'id="downloadScript"',
    'id="lastGenerationDiagnostic"',
  ]) assert.match(html, new RegExp(marker), `missing focused UI marker ${marker}`);

  for (const endpoint of [
    "/api/intranet/generation/doctor",
    "/api/intranet/generation/target",
    "/api/intranet/generation/preflight",
    "/api/intranet/tasks",
    "/api/intranet/datasets",
    "/bind-dataset",
    "/generate",
    "/script-versions",
  ]) assert.match(script, new RegExp(endpoint.replaceAll("/", "\\/")), `missing UI API contract ${endpoint}`);

  assert.match(script, /diagnostics\?\.phase === "target-bootstrap"/u);
  assert.match(script, /"target-bootstrap": "目标页面启动"/u);

  for (const content of [html, script]) {
    assert.match(content, /OpenCode/iu);
    assert.match(content, /Playwright/iu);
    assert.match(content, /用例[^\r\n]{0,160}脚本/iu);
    assert.doesNotMatch(content, /MVP1|能力合同|capability contract|provenance|确定性生命周期|deterministic lifecycle/iu);
  }
  assert.doesNotMatch(script, /\/api\/intranet\/(?:runs|tasks\/[^\n]+\/(?:approve|reject|execute|results))/iu);
});

test("首页可直接填写用例，工具链只在点击生成时检查，设置不平铺", async () => {
  const app = await startWorkbenchApp();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);

    await page.getByLabel("被测系统 URL").fill("https://shop.example.com");
    await page.getByLabel("用例名称").fill("游客结账");
    await page.getByLabel("用例描述").fill("游客提交订单后看到订单号");
    assert.equal(app.requests.length, 0);
    assert.equal(await page.locator('[data-main-view]:not([hidden])').count(), 1);
    assert.equal(await page.locator("#settingsDialog").isVisible(), false);

    await page.getByRole("button", { name: "设置", exact: true }).click();
    await page.getByRole("dialog", { name: "设置" }).waitFor();
  } finally {
    await browser.close();
    await app.close();
  }
});

test("点击生成才检查工具，未就绪时给出设置入口且不写入用例", async () => {
  const unavailable = {
    ...blockedToolReport(),
    targetConfiguration: runtimeTargetConfiguration("https://shop.example.com"),
  };
  const app = await startWorkbenchApp({
    tasks: [],
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return { payload: unavailable };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/preflight") {
        return { payload: unavailable };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    assert.equal(app.requests.length, 0);

    await fillUseCase(page);
    await page.getByRole("button", { name: "生成 Playwright 脚本" }).click();

    await page.getByRole("heading", { name: "暂时无法生成脚本" }).waitFor();
    const recoveryText = await page.locator("#generationErrorMessage").innerText();
    assert.match(recoveryText, /未找到可用的 OpenCode/u);
    assert.match(recoveryText, /产品外安装 OpenCode|加入 PATH/u);
    assert.equal(
      app.requests.some((request) => ["/api/intranet/tasks", "/api/intranet/datasets"].includes(request.pathname)),
      false,
    );
    await page.getByRole("button", { name: "打开设置" }).click();
    await page.getByRole("dialog", { name: "设置" }).waitFor();
  } finally {
    await browser.close();
    await app.close();
  }
});

test("已找到 OpenCode 但生成未就绪时不会显示绿色检查成功或引导重复检查", async () => {
  const unavailable = {
    ...blockedToolReport(),
    toolAvailable: true,
    toolStatus: "available",
    targetConfiguration: runtimeTargetConfiguration("https://shop.example.com"),
  };
  const app = await startWorkbenchApp({
    tasks: [],
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return { payload: unavailable };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/preflight") {
        return { payload: unavailable };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("button", { name: "设置", exact: true }).click();
    await page.getByRole("button", { name: "刷新本地状态" }).click();
    await page.locator("#checkTool:not(:disabled)").waitFor();
    const checkedStatus = await page.locator("#toolStatus").getAttribute("data-status");
    const checkedText = await page.locator("#toolStatus").innerText();
    await page.getByRole("button", { name: "完成" }).click();

    await fillUseCase(page);
    await page.getByRole("button", { name: "生成 Playwright 脚本" }).click();
    await page.getByRole("heading", { name: "暂时无法生成脚本" }).waitFor();
    const recoveryText = await page.locator("#generationErrorMessage").innerText();

    assert.notEqual(checkedStatus, "ready");
    assert.match(checkedText, /尚不可生成/u);
    assert.doesNotMatch(recoveryText, /打开设置完成检查/u);
    assert.deepEqual(app.requests.map(({ method, pathname }) => `${method} ${pathname}`), [
      "GET /api/intranet/generation/doctor",
      "GET /api/intranet/generation/doctor",
      "POST /api/intranet/generation/preflight",
    ]);
    assert.equal(
      app.requests.some((request) => ["/api/intranet/tasks", "/api/intranet/datasets"].includes(request.pathname)),
      false,
    );
  } finally {
    await browser.close();
    await app.close();
  }
});

test("各类 OpenCode 预检失败显示对应恢复步骤且不暴露内部错误码", async () => {
  const cases = [{
    blocker: "GENERATION_OPENCODE_AUTH_FAILED",
    expected: [/OpenCode 登录状态不可用/u, /opencode auth login/u, /opencode auth list/u],
    forbidden: [/opencode models/u],
  }, {
    blocker: "GENERATION_OPENCODE_PROXY_FAILED",
    report: { proxyUrl: "http://secret-user:secret-pass@proxy.example.test:8080" },
    expected: [/受控模型代理不可用/u, /联系安装方/u],
    forbidden: [/opencode auth (?:login|list)/u, /secret-user|secret-pass|proxy\.example\.test/u],
  }, {
    blocker: "GENERATION_OPENCODE_REGION_UNAVAILABLE",
    expected: [/出口地区不可用/u, /联系安装方授权受控模型代理/u, /可用的模型/u],
    forbidden: [/登录|opencode auth (?:login|list)/u],
  }, {
    blocker: "GENERATION_OPENCODE_MODEL_UNAVAILABLE",
    expected: [/OpenCode 模型不可用/u, /opencode models/u, /重设 OPENCODE_MODEL/u],
    forbidden: [/登录|opencode auth (?:login|list)/u],
  }, {
    blocker: "GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED",
    expected: [/OpenCode 模型不可用/u, /opencode models/u, /重设 OPENCODE_MODEL/u],
    forbidden: [/登录|opencode auth (?:login|list)/u],
  }, {
    blocker: "GENERATION_OPENCODE_NETWORK_TIMEOUT",
    expected: [/模型网络.*超时/u, /检查网络/u, /已授权的模型代理/u],
    forbidden: [/登录|opencode auth (?:login|list)/u],
  }, {
    blocker: "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED",
    expected: [/模型调用未完成/u, /安装方/u],
    forbidden: [/认证失败|登录|opencode auth (?:login|list)/u],
  }];
  const browser = await chromium.launch({ headless: true });
  try {
    for (const currentCase of cases) {
      const unavailable = {
        ...blockedToolReport(),
        ...currentCase.report,
        toolAvailable: true,
        toolStatus: "available",
        blockers: [currentCase.blocker],
        targetConfiguration: runtimeTargetConfiguration("https://shop.example.com"),
      };
      const app = await startWorkbenchApp({
        tasks: [],
        route: (request) => {
          if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
            return { payload: unavailable };
          }
          if (request.method === "POST" && request.pathname === "/api/intranet/generation/preflight") {
            return { payload: unavailable };
          }
          return null;
        },
      });
      const page = await browser.newPage();
      try {
        await page.goto(app.url);
        await fillUseCase(page);
        await page.getByRole("button", { name: "生成 Playwright 脚本" }).click();
        await page.getByRole("heading", { name: "暂时无法生成脚本" }).waitFor();

        const recoveryText = await page.locator("#generationErrorMessage").innerText();
        for (const pattern of currentCase.expected) assert.match(recoveryText, pattern, currentCase.blocker);
        for (const pattern of currentCase.forbidden) assert.doesNotMatch(recoveryText, pattern, currentCase.blocker);
        assert.doesNotMatch(recoveryText, /GENERATION_|auth\.json/u, currentCase.blocker);

        await page.getByRole("button", { name: "打开设置" }).click();
        const settingsText = await page.getByRole("dialog", { name: "设置" }).innerText();
        assert.doesNotMatch(settingsText, /GENERATION_|auth\.json/u, currentCase.blocker);
        assert.equal(
          app.requests.some((request) => ["/api/intranet/tasks", "/api/intranet/datasets"].includes(request.pathname)),
          false,
        );
      } finally {
        await page.close();
        await app.close();
      }
    }
  } finally {
    await browser.close();
  }
});

test("目标 URL 被服务接受后立即记住，预检失败和刷新不会丢失或自动请求", async () => {
  const acceptedBaseUrl = "https://shop.example.com";
  const unavailable = {
    ...blockedToolReport(),
    toolAvailable: true,
    toolStatus: "available",
    blockers: ["GENERATION_OPENCODE_PROXY_FAILED"],
    targetConfiguration: runtimeTargetConfiguration(acceptedBaseUrl),
  };
  const app = await startWorkbenchApp({
    tasks: [],
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return {
          payload: {
            ...blockedToolReport(),
            toolAvailable: true,
            toolStatus: "available",
            targetConfiguration: runtimeTargetConfiguration(null),
          },
        };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/target") {
        return { payload: unavailable };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/preflight") {
        return { payload: unavailable };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await fillUseCase(page);
    await page.getByRole("button", { name: "生成 Playwright 脚本" }).click();
    await page.getByRole("heading", { name: "暂时无法生成脚本" }).waitFor();

    assert.equal(
      await page.evaluate(() => localStorage.getItem("aiautotest.intranet.default-url")),
      acceptedBaseUrl,
    );
    assert.deepEqual(app.requests.map(({ method, pathname }) => `${method} ${pathname}`), [
      "GET /api/intranet/generation/doctor",
      "POST /api/intranet/generation/target",
      "POST /api/intranet/generation/preflight",
    ]);

    const requestCountBeforeReload = app.requests.length;
    await page.reload();
    assert.equal(await page.getByLabel("被测系统 URL").inputValue(), acceptedBaseUrl);
    assert.equal(app.requests.length, requestCountBeforeReload);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("尚未选择模型时指导用户配置产品而不是修改 OpenCode 认证", async () => {
  const unavailable = {
    ...blockedToolReport(),
    blockers: ["GENERATION_OPENCODE_MODEL_SELECTION_REQUIRED"],
    targetConfiguration: runtimeTargetConfiguration("https://shop.example.com"),
  };
  const app = await startWorkbenchApp({
    tasks: [],
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return { payload: unavailable };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/preflight") {
        return { payload: unavailable };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await fillUseCase(page);
    await page.getByRole("button", { name: "生成 Playwright 脚本" }).click();
    await page.getByRole("heading", { name: "暂时无法生成脚本" }).waitFor();

    const recoveryText = await page.locator("#generationErrorMessage").innerText();
    assert.match(recoveryText, /尚未为产品选择 OpenCode 模型/u);
    assert.match(recoveryText, /opencode models/u);
    assert.match(recoveryText, /OPENCODE_MODEL/u);
    assert.match(recoveryText, /OPENCODE_VARIANT.*可选/u);
    assert.doesNotMatch(recoveryText, /固定|默认模型|GENERATION_|auth\.json/u);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("诊断摘要只复制安全状态和处理步骤", async () => {
  const unavailable = {
    ...blockedToolReport(),
    toolAvailable: true,
    toolStatus: "available",
    blockers: ["GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED", "SENTINEL_TOKEN"],
    compatibility: {
      status: "unsupported",
      executablePath: "C:/Users/secret/opencode.exe",
      missingCapabilities: [{ id: "sentinel-capability" }],
      observedVersion: "99.99.99-secret",
    },
    recoveryActions: [{ id: "select-compatible-opencode", label: "SENTINEL_RECOVERY" }],
    targetConfiguration: runtimeTargetConfiguration("https://shop.example.com"),
  };
  const app = await startWorkbenchApp({
    tasks: [],
    route: (request) => (
      request.method === "GET" && request.pathname === "/api/intranet/generation/doctor"
        ? { payload: unavailable }
        : null
    ),
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
    const page = await context.newPage();
    await page.goto(app.url);
    await page.getByRole("button", { name: "设置", exact: true }).click();
    await page.getByRole("button", { name: "刷新本地状态" }).click();
    await page.getByText("当前 OpenCode 无法完成生成检查", { exact: true }).waitFor();
    const settingsText = await page.getByRole("dialog", { name: "设置" }).innerText();
    assert.match(settingsText, /不要修改用户的 OpenCode 配置/u);
    assert.doesNotMatch(settingsText, /处理本地安装或配置/u);
    await page.getByRole("button", { name: "复制诊断摘要" }).click();

    const copied = await page.evaluate(() => navigator.clipboard.readText());
    const diagnostics = JSON.parse(copied);
    assert.deepEqual(Object.keys(diagnostics).sort(), [
      "checkedAt",
      "localToolFound",
      "nextStep",
      "ready",
      "status",
      "targetConfigured",
    ]);
    assert.equal(diagnostics.status, "当前 OpenCode 无法完成生成检查");
    assert.equal(diagnostics.localToolFound, true);
    assert.equal(diagnostics.ready, false);
    assert.doesNotMatch(copied, /GENERATION_|SENTINEL|secret|99\.99\.99|opencode\.exe/u);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("耗时生成展示官方流程且最终验证失败可定位到安全治理记录", async () => {
  const profile = defaultGenerationProfile();
  const task = {
    ...defaultTasks()[0],
    id: "AUT-000042",
    title: "登录启明银行",
    scenario: "使用有效账号登录并看到首页",
    digest: "c".repeat(64),
  };
  const dataset = { ...defaultDatasets()[0], id: "DATA-000042", digest: "b".repeat(64) };
  const boundTask = {
    ...task,
    version: 2,
    digest: "e".repeat(64),
    datasetRef: { datasetId: dataset.id, version: dataset.version, digest: dataset.digest },
  };
  const diagnostics = {
    auditId: "AUD-000004",
    generationRequestId: "GEN-000000000000000000000042",
    taskId: task.id,
    phase: "playwright-validation",
    durationMs: 806_771,
    governancePath: "/api/intranet/governance",
  };
  const app = await startWorkbenchApp({
    tasks: [],
    route: async (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return {
          payload: readyToolReport(profile, runtimeTargetConfiguration("https://shop.example.com")),
        };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/tasks") {
        return { status: 201, payload: { ok: true, task: { ...task, ...request.body } } };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/datasets") {
        return { status: 201, payload: { ok: true, dataset } };
      }
      if (request.method === "POST" && request.pathname === `/api/intranet/tasks/${task.id}/bind-dataset`) {
        return { payload: { ok: true, task: boundTask } };
      }
      if (request.method === "GET" && request.pathname === `/api/intranet/tasks/${task.id}/preflight`) {
        return {
          payload: {
            ok: true,
            generationReady: true,
            blockers: [],
            generation: { blockers: [], profiles: [profile] },
          },
        };
      }
      if (request.method === "POST" && request.pathname === `/api/intranet/tasks/${task.id}/generate`) {
        await new Promise((resolve) => setTimeout(resolve, 1_100));
        return {
          status: 422,
          payload: {
            ok: false,
            code: "GENERATION_PLAYWRIGHT_VALIDATION_FAILED",
            message: "SENTINEL_INTERNAL_MESSAGE",
            details: {
              diagnostics,
              stdout: "SENTINEL_STDOUT",
              executablePath: "C:/Users/secret/opencode.exe",
              credentials: "SENTINEL_TOKEN",
            },
          },
        };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
    const page = await context.newPage();
    await page.goto(app.url);
    await fillUseCase(page);
    await page.getByRole("button", { name: "生成 Playwright 脚本" }).click();

    const runStatus = page.locator("#generationRunStatus");
    await runStatus.waitFor({ state: "visible" });
    const runningText = await runStatus.innerText();
    assert.match(runningText, /Planner.*Generator.*Healer.*最终验证/su);
    assert.match(runningText, /不猜测当前角色/u);
    await page.waitForFunction(() => document.querySelector("#generationElapsed")?.textContent !== "已用时 00:00");

    await page.getByRole("heading", { name: "暂时无法生成脚本" }).waitFor();
    assert.equal(await runStatus.isVisible(), false);
    const errorText = await page.locator("#generationErrorMessage").innerText();
    assert.match(errorText, /最终 Playwright 验证/u);
    assert.match(errorText, /不是配置检查失败/u);
    assert.match(errorText, /目标页面.*登录账号.*权限.*验证码.*二次认证/u);
    assert.match(errorText, /设置.*问题排查.*治理记录/u);
    assert.doesNotMatch(errorText, /AUD-|GEN-|AUT-|SENTINEL|secret|opencode\.exe/u);

    await page.getByRole("button", { name: "打开设置" }).click();
    const settingsDiagnostic = await page.locator("#lastGenerationDiagnostic").innerText();
    assert.match(settingsDiagnostic, /最终 Playwright 验证/u);
    assert.match(settingsDiagnostic, /13 分 26 秒/u);
    assert.match(settingsDiagnostic, /AUD-000004/u);
    assert.match(settingsDiagnostic, /\/api\/intranet\/governance/u);
    await page.getByRole("button", { name: "复制诊断摘要" }).click();

    const copied = await page.evaluate(() => navigator.clipboard.readText());
    const copiedDiagnostics = JSON.parse(copied);
    assert.deepEqual(copiedDiagnostics.lastGenerationFailure, diagnostics);
    assert.doesNotMatch(copied, /SENTINEL|secret|opencode\.exe|credentials|stdout/u);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("一次成功检查后的 HTTP 失败不会把旧的绿色状态复制到诊断摘要", async () => {
  const profile = defaultGenerationProfile();
  let doctorRequests = 0;
  const app = await startWorkbenchApp({
    tasks: [],
    route: (request) => {
      if (request.method !== "GET" || request.pathname !== "/api/intranet/generation/doctor") return null;
      doctorRequests += 1;
      if (doctorRequests === 1) {
        return {
          payload: readyToolReport(profile, runtimeTargetConfiguration("http://127.0.0.1:4500/")),
        };
      }
      return {
        status: 503,
        payload: { ok: false, code: "SENTINEL_HTTP_FAILURE" },
      };
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
    const page = await context.newPage();
    await page.goto(app.url);
    await page.getByRole("button", { name: "设置", exact: true }).click();
    await page.getByRole("button", { name: "刷新本地状态" }).click();
    await page.getByText("基础连接已验证", { exact: true }).waitFor();
    assert.equal(await page.locator("#toolStatus").getAttribute("data-status"), "attention");
    assert.match(
      await page.locator("#toolStatusDetail").innerText(),
      /目标启动.*Planner.*Generator.*Healer.*最终脚本.*本次生成请求/u,
    );
    assert.equal(await page.getByText("可以生成脚本", { exact: true }).count(), 0);
    await page.getByRole("button", { name: "完成" }).click();

    await fillUseCase(page);
    await page.getByRole("button", { name: "生成 Playwright 脚本" }).click();
    await page.getByRole("heading", { name: "暂时无法生成脚本" }).waitFor();
    await page.getByRole("button", { name: "打开设置" }).click();
    await page.getByRole("button", { name: "复制诊断摘要" }).click();

    const copied = await page.evaluate(() => navigator.clipboard.readText());
    const diagnostics = JSON.parse(copied);
    assert.equal(diagnostics.status, "生成工具检查未完成");
    assert.equal(diagnostics.ready, false);
    assert.equal(diagnostics.localToolFound, true);
    assert.equal(await page.locator("#toolStatus").getAttribute("data-status"), "blocked");
    assert.doesNotMatch(copied, /SENTINEL|可以生成脚本/u);
    assert.equal(
      app.requests.some((request) => ["/api/intranet/tasks", "/api/intranet/datasets"].includes(request.pathname)),
      false,
    );
  } finally {
    await browser.close();
    await app.close();
  }
});

test("表单数据可保留类型和多条记录，并随一次生成保存、绑定和使用", async () => {
  const profile = defaultGenerationProfile();
  const createdTask = {
    ...defaultTasks()[0],
    id: "AUT-000042",
    title: "游客结账",
    scenario: "游客提交订单后看到订单号",
    digest: "c".repeat(64),
  };
  const boundTask = {
    ...createdTask,
    version: 2,
    digest: "e".repeat(64),
    datasetRef: { datasetId: "DATA-000042", version: 1, digest: "b".repeat(64) },
  };
  const dataset = { ...defaultDatasets()[0], id: "DATA-000042", digest: "b".repeat(64) };
  const scriptVersion = {
    ...defaultScriptVersion(boundTask, profile),
    id: "SCRIPT-000042",
    spec: {
      path: "tests/generated/guest-checkout.spec.ts",
      content: [
        'import { test, expect } from "@playwright/test";',
        "",
        'test("游客结账", async ({ page }) => {',
        '  await page.goto("/");',
        "  await expect(page).toHaveTitle(/.+/);",
        "});",
      ].join("\n"),
    },
  };
  scriptVersion.files = [scriptVersion.spec];
  let runtimeBaseUrl = null;

  const app = await startWorkbenchApp({
    tasks: [],
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return {
          payload: {
            ...blockedToolReport(),
            profiles: [profile],
            targetConfiguration: runtimeTargetConfiguration(runtimeBaseUrl),
          },
        };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/target") {
        runtimeBaseUrl = request.body.baseUrl;
        return {
          payload: {
            ...blockedToolReport(),
            profiles: [profile],
            targetConfiguration: runtimeTargetConfiguration(runtimeBaseUrl),
          },
        };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/preflight") {
        if (typeof runtimeBaseUrl !== "string") {
          return {
            payload: {
              ...blockedToolReport(),
              blockers: ["TARGET_REQUIRED"],
              profiles: [profile],
              targetConfiguration: runtimeTargetConfiguration(runtimeBaseUrl),
            },
          };
        }
        return {
          payload: readyToolReport(profile, runtimeTargetConfiguration(runtimeBaseUrl)),
        };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/tasks") {
        return { status: 201, payload: { ok: true, task: { ...createdTask, ...request.body } } };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/datasets") {
        return { status: 201, payload: { ok: true, dataset } };
      }
      if (request.method === "POST" && request.pathname === `/api/intranet/tasks/${createdTask.id}/bind-dataset`) {
        return { payload: { ok: true, task: boundTask } };
      }
      if (request.method === "GET" && request.pathname === `/api/intranet/tasks/${createdTask.id}/preflight`) {
        return {
          payload: {
            ok: true,
            generationReady: true,
            blockers: [],
            generation: { blockers: [], profiles: [profile] },
          },
        };
      }
      if (request.method === "POST" && request.pathname === `/api/intranet/tasks/${createdTask.id}/generate`) {
        return { status: 201, payload: { ok: true, scriptVersion } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
    const page = await context.newPage();
    await page.goto(app.url);
    await fillUseCase(page);
    await page.locator(".optional-data summary").click();
    await page.getByRole("button", { name: "添加字段" }).click();
    await page.getByLabel("字段名 1").fill("email");
    await page.getByLabel("字段值 1").fill("guest@example.com");
    await page.getByRole("button", { name: "添加字段" }).click();
    await page.getByLabel("字段名 2").fill("quantity");
    await page.getByLabel("字段类型 2").selectOption("number");
    await page.getByLabel("字段值 2").fill("2");
    await page.getByRole("button", { name: "添加字段" }).click();
    await page.getByLabel("字段名 3").fill("subscribed");
    await page.getByLabel("字段类型 3").selectOption("boolean");
    await page.getByLabel("字段值 3").selectOption("false");
    await page.getByRole("button", { name: "添加字段" }).click();
    await page.getByLabel("字段名 4").fill("note");
    await page.getByLabel("字段类型 4").selectOption("null");
    await page.getByRole("button", { name: "添加字段" }).click();
    await page.getByLabel("字段名 5").fill("shipping");
    await page.getByLabel("字段类型 5").selectOption("object");
    await page.getByLabel("字段值 5").fill('{"city":"Shanghai"}');
    await page.getByRole("button", { name: "添加字段" }).click();
    await page.getByLabel("字段名 6").fill("tags");
    await page.getByLabel("字段类型 6").selectOption("array");
    await page.getByLabel("字段值 6").fill('["new","guest"]');
    await page.getByLabel("记录名称").fill("guest");
    await page.getByRole("button", { name: "复制记录" }).click();
    await page.getByLabel("记录名称").fill("guest-disabled");
    await page.getByLabel("启用这条记录").uncheck();
    await page.getByRole("button", { name: "生成 Playwright 脚本" }).click();

    await page.waitForFunction(() => (
      !document.querySelector("#mvpResult")?.hidden
      || !document.querySelector("#generationError")?.hidden
    ));
    assert.equal(await page.locator("#generationError").isVisible(), false);
    await page.getByRole("heading", { name: "脚本已生成" }).waitFor();
    assert.equal(await page.locator("#resultCode").textContent(), scriptVersion.spec.content);
    assert.equal(await page.locator("#resultPath").textContent(), scriptVersion.spec.path);
    assert.equal(await page.getByRole("link", { name: "下载 .spec.ts" }).getAttribute("download"), "guest-checkout.spec.ts");
    assert.match(await page.getByRole("link", { name: "下载 .spec.ts" }).getAttribute("href"), /^blob:/);
    await page.getByRole("button", { name: "复制代码" }).click();
    assert.equal(
      (await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n", "\n"),
      scriptVersion.spec.content,
    );

    assert.deepEqual(app.requests.map(({ method, pathname }) => `${method} ${pathname}`), [
      "GET /api/intranet/generation/doctor",
      "POST /api/intranet/generation/target",
      "POST /api/intranet/generation/preflight",
      "POST /api/intranet/tasks",
      "POST /api/intranet/datasets",
      `POST /api/intranet/tasks/${createdTask.id}/bind-dataset`,
      `GET /api/intranet/tasks/${createdTask.id}/preflight`,
      `POST /api/intranet/tasks/${createdTask.id}/generate`,
    ]);
    const targetRequest = app.requests.find(({ pathname }) => pathname === "/api/intranet/generation/target");
    assert.deepEqual(targetRequest?.body, { baseUrl: "https://shop.example.com" });
    const datasetRequest = app.requests.find(({ pathname }) => pathname === "/api/intranet/datasets");
    assert.match(datasetRequest.body.name, /^[a-zA-Z0-9._-]+$/u);
    assert.deepEqual(JSON.parse(datasetRequest.body.jsonText), {
      records: [
        {
          name: "guest",
          enabled: true,
          data: {
            email: "guest@example.com",
            quantity: 2,
            subscribed: false,
            note: null,
            shipping: { city: "Shanghai" },
            tags: ["new", "guest"],
          },
        },
        {
          name: "guest-disabled",
          enabled: false,
          data: {
            email: "guest@example.com",
            quantity: 2,
            subscribed: false,
            note: null,
            shipping: { city: "Shanghai" },
            tags: ["new", "guest"],
          },
        },
      ],
    });
    assert.equal(app.requests.some(({ pathname }) => /\/(?:approve|reject|runs)(?:\/|$)/.test(pathname)), false);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("高级 JSON 兼容普通对象，并可无损切换到表单再回到规范数据集", async () => {
  const app = await startWorkbenchApp({ tasks: [] });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.locator(".optional-data summary").click();
    await page.getByRole("button", { name: "高级 JSON", exact: true }).click();
    await page.getByLabel("可选测试数据").fill(JSON.stringify({
      email: "guest@example.com",
      nested: { roles: ["buyer"] },
    }));

    await page.getByRole("button", { name: "表单", exact: true }).click();
    assert.equal(await page.getByLabel("记录名称").inputValue(), "default");
    assert.equal(await page.getByLabel("字段名 1").inputValue(), "email");
    assert.equal(await page.getByLabel("字段值 1").inputValue(), "guest@example.com");
    assert.equal(await page.getByLabel("字段类型 2").inputValue(), "object");
    assert.deepEqual(JSON.parse(await page.getByLabel("字段值 2").inputValue()), { roles: ["buyer"] });

    await page.getByRole("button", { name: "高级 JSON", exact: true }).click();
    assert.deepEqual(JSON.parse(await page.getByLabel("可选测试数据").inputValue()), {
      records: [{
        name: "default",
        enabled: true,
        data: { email: "guest@example.com", nested: { roles: ["buyer"] } },
      }],
    });
    assert.equal(app.requests.length, 0);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("完整 records 数据集可在表单中新增、复制和删除记录", async () => {
  const app = await startWorkbenchApp({ tasks: [] });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.locator(".optional-data summary").click();
    await page.getByRole("button", { name: "高级 JSON", exact: true }).click();
    await page.getByLabel("可选测试数据").fill(JSON.stringify({
      records: [
        { name: "primary", enabled: true, data: { quantity: 2 } },
        { name: "secondary", enabled: false, data: { subscribed: false } },
      ],
    }));
    await page.getByRole("button", { name: "表单", exact: true }).click();

    assert.equal(await page.getByRole("tab").count(), 2);
    await page.getByRole("tab", { name: /secondary/u }).click();
    await page.getByRole("button", { name: "删除记录", exact: true }).click();
    await page.getByRole("button", { name: "新增记录", exact: true }).click();
    await page.getByLabel("记录名称").fill("mobile");
    await page.getByRole("button", { name: "复制记录", exact: true }).click();

    await page.getByRole("button", { name: "高级 JSON", exact: true }).click();
    const envelope = JSON.parse(await page.getByLabel("可选测试数据").inputValue());
    assert.deepEqual(envelope.records.map(({ name }) => name), ["primary", "mobile", "mobile-copy"]);
    assert.deepEqual(envelope.records[0], { name: "primary", enabled: true, data: { quantity: 2 } });
    assert.equal(new Set(envelope.records.map(({ name }) => name)).size, 3);
    assert.equal(app.requests.length, 0);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("数据编辑器在窄屏保持可操作且不会造成页面横向滚动", async () => {
  const app = await startWorkbenchApp({ tasks: [] });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
    await page.goto(app.url);
    await page.locator(".optional-data summary").click();
    await page.getByLabel("记录名称").fill("a-very-long-record-name-for-a-mobile-test-that-must-stay-inside-the-tab-strip");
    await page.getByRole("button", { name: "新增记录", exact: true }).click();
    await page.getByRole("button", { name: "添加字段", exact: true }).click();
    await page.getByLabel("字段类型 1").selectOption("object");
    await page.getByLabel("字段值 1").fill('{"nested":{"label":"a long value that stays in its own editor"}}');

    const jsonMode = page.getByRole("button", { name: "高级 JSON", exact: true });
    await jsonMode.focus();
    assert.equal(await jsonMode.getAttribute("aria-pressed"), "false");
    assert.equal(await jsonMode.evaluate((button) => document.activeElement === button), true);
    const widths = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
    }));
    assert.ok(widths.document <= widths.viewport, JSON.stringify(widths));
    assert.ok(widths.body <= widths.viewport, JSON.stringify(widths));
  } finally {
    await browser.close();
    await app.close();
  }
});

test("脚本库按需读取本机脚本并保持单一主视图", async () => {
  const task = { ...defaultTasks()[0], title: "游客结账" };
  const profile = defaultGenerationProfile();
  const scriptVersion = {
    ...defaultScriptVersion(task, profile),
    id: "SCRIPT-000077",
    spec: {
      path: "tests/generated/library-checkout.spec.ts",
      content: 'import { test } from "@playwright/test";\ntest("library checkout", async () => {});',
    },
  };
  const app = await startWorkbenchApp({
    tasks: [task],
    route: (request) => {
      if (request.method === "GET" && request.pathname === `/api/intranet/tasks/${task.id}/script-versions`) {
        return {
          payload: {
            ok: true,
            scriptVersions: [{ id: scriptVersion.id, status: "candidate", spec: { path: scriptVersion.spec.path } }],
          },
        };
      }
      if (request.method === "GET" && request.pathname === `/api/intranet/tasks/${task.id}/script-versions/${scriptVersion.id}`) {
        return { payload: { ok: true, scriptVersion } };
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("button", { name: "脚本库" }).click();

    assert.equal(await page.locator('[data-main-view]:not([hidden])').count(), 1);
    await page.getByRole("button", { name: /游客结账/ }).click();
    await page.locator("#libraryCode").waitFor({ state: "visible" });
    assert.equal(await page.locator("#libraryCode").textContent(), scriptVersion.spec.content);
    assert.equal(app.requests.some(({ pathname }) => pathname === "/api/intranet/generation/doctor"), false);

    const visibleText = await page.locator("body").innerText();
    assert.doesNotMatch(visibleText, /MVP1|能力合同|capability contract|provenance|确定性生命周期|deterministic lifecycle|CLI|Role|Prompt|digest/iu);
    await page.getByRole("button", { name: "生成脚本" }).click();
    assert.equal(await page.locator('[data-main-view]:not([hidden])').count(), 1);
    await page.getByRole("heading", { name: "把测试用例变成 Playwright 脚本" }).waitFor();
  } finally {
    await browser.close();
    await app.close();
  }
});

test("非法可选数据在本地提示且不会触发任何生成请求", async () => {
  const app = await startWorkbenchApp({ tasks: [] });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await fillUseCase(page);
    await page.locator(".optional-data summary").click();
    await page.getByRole("button", { name: "高级 JSON", exact: true }).click();
    await page.getByLabel("可选测试数据").fill('{"email": }');
    await page.getByRole("button", { name: "生成 Playwright 脚本" }).click();

    await page.getByText("可选测试数据不是有效的 JSON，请修改后重试。", { exact: true }).waitFor();
    assert.equal(app.requests.length, 0);
    assert.equal(await page.locator("#generationError").isVisible(), false);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("记录名、启用状态和类型值无效时均在本地阻止生成", async () => {
  const app = await startWorkbenchApp({ tasks: [] });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await fillUseCase(page);
    await page.locator(".optional-data summary").click();
    await page.getByLabel("记录名称").fill("duplicate");
    await page.getByRole("button", { name: "新增记录", exact: true }).click();
    await page.getByLabel("记录名称").fill("duplicate");
    await page.getByLabel("启用这条记录").uncheck();
    await page.getByRole("tab", { name: "duplicate", exact: true }).first().click();
    await page.getByLabel("启用这条记录").uncheck();

    await page.getByRole("button", { name: "生成 Playwright 脚本" }).click();
    await page.getByText("每条记录都需要不重复的名称。", { exact: true }).waitFor();
    assert.equal(app.requests.length, 0);

    await page.getByLabel("记录名称").fill("primary");
    await page.getByRole("button", { name: "生成 Playwright 脚本" }).click();
    await page.getByText("至少需要启用一条记录。", { exact: true }).waitFor();
    assert.equal(app.requests.length, 0);

    await page.getByLabel("启用这条记录").check();
    await page.getByRole("button", { name: "添加字段", exact: true }).click();
    await page.getByLabel("字段类型 1").selectOption("object");
    await page.getByLabel("字段值 1").fill("{");
    await page.getByRole("button", { name: "生成 Playwright 脚本" }).click();
    await page.getByText("对象或数组字段需要填写有效 JSON。", { exact: true }).waitFor();
    assert.equal(app.requests.length, 0);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("设置可保存默认地址，检查只读取本地工具状态且刷新页面仍不会自动检查", async () => {
  const profile = defaultGenerationProfile();
  const app = await startWorkbenchApp({
    tasks: [],
    route: (request) => {
      if (request.method === "GET" && request.pathname === "/api/intranet/generation/doctor") {
        return {
          payload: {
            ...blockedToolReport(),
            toolAvailable: true,
            toolStatus: "available",
            blockers: ["GENERATION_DOCTOR_NOT_RUN"],
            profiles: [profile],
            compatibility: {
              observedVersion: "should-not-render",
              verifiedReferenceVersion: "should-not-render",
              executablePath: "C:/Users/secret/tool.exe",
            },
            targetConfiguration: runtimeTargetConfiguration(null),
          },
        };
      }
      if (request.method === "POST" && request.pathname === "/api/intranet/generation/preflight") {
        throw new Error("设置里的工具检查不得调用模型预检");
      }
      return null;
    },
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(app.url);
    await page.getByRole("button", { name: "设置", exact: true }).click();
    await page.locator("#settingsDefaultUrl").fill("尚未填写有效地址");
    await page.getByRole("button", { name: "刷新本地状态" }).click();
    await page.getByText("已找到 OpenCode，等待生成检查", { exact: true }).waitFor();
    assert.equal(await page.locator("#toolStatus").getAttribute("data-status"), "attention");

    await page.locator("#settingsDefaultUrl").fill("https://saved.example.com");
    await page.getByRole("button", { name: "保存默认地址" }).click();

    assert.deepEqual(app.requests.map(({ method, pathname }) => `${method} ${pathname}`), [
      "GET /api/intranet/generation/doctor",
    ]);

    const dialogText = await page.getByRole("dialog", { name: "设置" }).innerText();
    assert.doesNotMatch(dialogText, /should-not-render|tool\.exe|版本|参考|能力|CLI|profile|digest/iu);
    await page.getByRole("button", { name: "完成" }).click();
    const requestCount = app.requests.length;
    await page.reload();
    assert.equal(await page.getByLabel("被测系统 URL").inputValue(), "https://saved.example.com");
    assert.equal(app.requests.length, requestCount);
  } finally {
    await browser.close();
    await app.close();
  }
});

test("桌面与窄屏都没有页面级横向溢出", async () => {
  const app = await startWorkbenchApp({ tasks: [] });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 414, height: 896 },
      { width: 720, height: 450 },
    ]) {
      const page = await browser.newPage({ viewport });
      await page.goto(app.url);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
      assert.equal(await page.locator('[data-main-view]:not([hidden])').count(), 1);
      await page.getByRole("button", { name: "设置", exact: true }).click();
      assert.equal(await page.locator("#settingsDialog").evaluate((dialog) => {
        const rect = dialog.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
      }), true);
      await page.close();
    }
  } finally {
    await browser.close();
    await app.close();
  }
});

async function fillUseCase(page) {
  await page.getByLabel("被测系统 URL").fill("https://shop.example.com");
  await page.getByLabel("用例名称").fill("游客结账");
  await page.getByLabel("用例描述").fill("游客提交订单后看到订单号");
}

async function startWorkbenchApp({ tasks = defaultTasks(), datasets = [], route } = {}) {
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
    const observed = { method: request.method, pathname: url.pathname, headers: request.headers, body };
    requests.push(observed);
    const custom = await route?.(observed);
    if (custom) return json(response, custom.payload, custom.status);

    if (request.method === "GET" && url.pathname === "/api/intranet/tasks") {
      return json(response, { ok: true, tasks, recovery: { source: "current", stale: false } });
    }
    if (request.method === "GET" && url.pathname === "/api/intranet/datasets") {
      return json(response, { ok: true, datasets, recovery: { source: "current", stale: false } });
    }
    if (request.method === "GET" && url.pathname === "/api/intranet/generation/doctor") {
      return json(response, blockedToolReport());
    }
    if (request.method === "GET" && /\/api\/intranet\/tasks\/[^/]+\/script-versions$/u.test(url.pathname)) {
      return json(response, { ok: true, scriptVersions: [], currentApproved: null });
    }
    if (request.method === "GET" && /\/api\/intranet\/tasks\/[^/]+\/preflight$/u.test(url.pathname)) {
      return json(response, { ok: true, generationReady: false, blockers: [{ code: "DATASET_NOT_BOUND" }] });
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

function blockedToolReport() {
  return {
    ok: true,
    ready: false,
    blockers: ["GENERATION_CONFIGURATION_BLOCKED"],
    profiles: [],
  };
}

function readyToolReport(profile, targetConfiguration) {
  return {
    ok: true,
    ready: true,
    blockers: [],
    profiles: [profile],
    targetConfiguration,
  };
}

function runtimeTargetConfiguration(baseUrl) {
  return {
    targetClass: "runtime-configurable",
    editable: true,
    persistence: "service-session",
    baseUrl,
  };
}

function defaultTasks() {
  return [{
    id: "AUT-000001",
    version: 1,
    digest: "c".repeat(64),
    projectId: "project-local",
    title: "Guest checkout 原文",
    scenario: "A guest submits a valid order and sees its confirmation number.",
    status: "draft",
    datasetRef: null,
  }];
}

function defaultDatasets() {
  return [{
    id: "DATA-000001",
    projectId: "project-local",
    name: "checkout-inputs",
    version: 1,
    digest: "b".repeat(64),
    records: [{ name: "default", enabled: true, data: { quantity: 2 } }],
  }];
}

function defaultGenerationProfile() {
  return {
    id: "PROFILE-000001",
    version: 1,
    digest: "a".repeat(64),
    reviewStatus: "approved",
  };
}

function defaultScriptVersion(task, profile) {
  const content = 'import { test } from "@playwright/test";\ntest("scenario", async () => {});';
  return {
    id: "SCRIPT-000001",
    version: 1,
    status: "candidate",
    digest: "d".repeat(64),
    spec: { path: "tests/generated/AUT-000001.spec.ts", content },
    files: [{ path: "tests/generated/AUT-000001.spec.ts", content }],
    taskRef: { id: task.id, version: task.version, digest: task.digest },
    profileRef: { id: profile.id, version: profile.version, digest: profile.digest },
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
