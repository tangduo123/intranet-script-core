const PRODUCT_POSITIONING = "OpenCode 驱动 Playwright，将用例直接生成脚本";
const DEFAULT_URL_STORAGE_KEY = "aiautotest.intranet.default-url";
const PROJECT_STORAGE_KEY = "aiautotest.intranet.project";
const DEFAULT_PROJECT_ID = "project-local";
const ACTOR_ID = "local-operator";
const CLIENT_TOOL_CHECK_FAILED = "client-tool-check-failed";
const TOOL_MISSING_BLOCKERS = new Set([
  "GENERATION_OPENCODE_CLI_IDENTITY_INVALID",
  "GENERATION_OPENCODE_CLI_UNAVAILABLE",
  "GENERATION_TOOL_IDENTITY_CHANGED",
]);
const AUTH_MODEL_BLOCKERS = new Set([
  "GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED",
  "GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED",
]);
const RECHECK_BLOCKERS = new Set([
  "GENERATION_DOCTOR_NOT_RUN",
  "GENERATION_DOCTOR_RECEIPT_EXPIRED",
  "GENERATION_TARGET_BINDING_CHANGED",
]);
const INCOMPATIBLE_RECOVERY_ACTIONS = new Set([
  "provide-generation-profile",
  "select-compatible-opencode",
  "select-generation-project",
  "verify-generation-profile",
]);

const state = {
  projectId: readProjectId(),
  generating: false,
  toolReport: null,
  currentScript: null,
  resultObjectUrl: null,
  libraryLoaded: false,
  libraryLoading: false,
  libraryEntries: [],
  libraryObjectUrl: null,
};

const elements = {
  viewButtons: [...document.querySelectorAll("[data-view-target]")],
  views: [...document.querySelectorAll("[data-main-view]")],
  openSettings: document.querySelector("#openSettings"),
  settingsDialog: document.querySelector("#settingsDialog"),
  targetUrl: document.querySelector("#targetUrl"),
  settingsDefaultUrl: document.querySelector("#settingsDefaultUrl"),
  saveDefaultUrl: document.querySelector("#saveDefaultUrl"),
  generateForm: document.querySelector("#mvpGenerateForm"),
  generateButton: document.querySelector("#mvpGenerateButton"),
  formError: document.querySelector("#formError"),
  generationError: document.querySelector("#generationError"),
  generationErrorMessage: document.querySelector("#generationErrorMessage"),
  dismissGenerationError: document.querySelector("#dismissGenerationError"),
  generationRecoverySettings: document.querySelector("#generationRecoverySettings"),
  toolStatus: document.querySelector("#toolStatus"),
  toolStatusDetail: document.querySelector("#toolStatusDetail"),
  checkTool: document.querySelector("#checkTool"),
  caseName: document.querySelector("#caseName"),
  caseDescription: document.querySelector("#caseDescription"),
  testData: document.querySelector("#testData"),
  result: document.querySelector("#mvpResult"),
  resultCode: document.querySelector("#resultCode"),
  resultPath: document.querySelector("#resultPath"),
  copyScript: document.querySelector("#copyScript"),
  downloadScript: document.querySelector("#downloadScript"),
  editCase: document.querySelector("#editCase"),
  regenerateScript: document.querySelector("#regenerateScript"),
  inputStage: document.querySelector('[data-stage="input"]'),
  previewStage: document.querySelector('[data-stage="preview"]'),
  copyDiagnostics: document.querySelector("#copyDiagnostics"),
  refreshLibrary: document.querySelector("#refreshLibrary"),
  libraryList: document.querySelector("#libraryList"),
  libraryEmpty: document.querySelector("#libraryEmpty"),
  libraryPreview: document.querySelector("#libraryPreview"),
  libraryCaseName: document.querySelector("#libraryCaseName"),
  libraryPath: document.querySelector("#libraryPath"),
  libraryCode: document.querySelector("#libraryCode"),
  copyLibraryScript: document.querySelector("#copyLibraryScript"),
  downloadLibraryScript: document.querySelector("#downloadLibraryScript"),
  toast: document.querySelector("#toast"),
};

for (const button of elements.viewButtons) {
  button.addEventListener("click", () => showView(button.dataset.viewTarget));
}

elements.openSettings?.addEventListener("click", openSettings);
elements.saveDefaultUrl?.addEventListener("click", saveDefaultUrl);
elements.settingsDialog?.addEventListener("click", closeDialogFromBackdrop);
elements.generateForm?.addEventListener("submit", generateScript);
elements.dismissGenerationError?.addEventListener("click", hideGenerationError);
elements.generationRecoverySettings?.addEventListener("click", () => {
  hideGenerationError();
  openSettings();
});
elements.checkTool?.addEventListener("click", checkTool);
elements.copyScript?.addEventListener("click", () => copyText(state.currentScript?.content || "", "代码已复制"));
elements.editCase?.addEventListener("click", showInputSheet);
elements.regenerateScript?.addEventListener("click", () => {
  showInputSheet();
  elements.generateForm.requestSubmit();
});
elements.copyDiagnostics?.addEventListener("click", copyDiagnostics);
elements.refreshLibrary?.addEventListener("click", () => loadLibrary({ force: true }));
elements.copyLibraryScript?.addEventListener("click", () => copyText(elements.libraryCode.textContent || "", "代码已复制"));
globalThis.addEventListener("pagehide", releaseObjectUrls);

const savedDefaultUrl = readDefaultUrl();
if (savedDefaultUrl) {
  elements.targetUrl.value = savedDefaultUrl;
  elements.settingsDefaultUrl.value = savedDefaultUrl;
}

function showView(viewId) {
  for (const view of elements.views) view.hidden = view.id !== viewId;
  for (const button of elements.viewButtons) {
    const selected = button.dataset.viewTarget === viewId;
    button.classList.toggle("is-active", selected);
    if (selected) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  globalThis.scrollTo({ top: 0, behavior: "smooth" });
  if (viewId === "libraryView") void loadLibrary();
}

function openSettings() {
  elements.settingsDefaultUrl.value = elements.targetUrl.value.trim() || readDefaultUrl();
  if (typeof elements.settingsDialog?.showModal === "function") elements.settingsDialog.showModal();
  else elements.settingsDialog?.setAttribute("open", "");
}

function closeDialogFromBackdrop(event) {
  if (event.target === elements.settingsDialog) elements.settingsDialog.close();
}

function saveDefaultUrl() {
  const value = elements.settingsDefaultUrl.value.trim();
  if (value && !isHttpUrl(value)) {
    elements.settingsDefaultUrl.setCustomValidity("请输入使用 HTTP 或 HTTPS 协议的完整地址");
    elements.settingsDefaultUrl.reportValidity();
    return;
  }
  elements.settingsDefaultUrl.setCustomValidity("");
  try {
    if (value) localStorage.setItem(DEFAULT_URL_STORAGE_KEY, value);
    else localStorage.removeItem(DEFAULT_URL_STORAGE_KEY);
  } catch {
    // Browser storage is an optional convenience; the current form remains usable.
  }
  elements.targetUrl.value = value;
  showToast(value ? "默认地址已保存" : "默认地址已清除");
}

function readDefaultUrl() {
  try {
    const value = String(localStorage.getItem(DEFAULT_URL_STORAGE_KEY) || "").trim();
    return isHttpUrl(value) ? value : "";
  } catch {
    return "";
  }
}

function readProjectId() {
  try {
    const value = String(localStorage.getItem(PROJECT_STORAGE_KEY) || "").trim();
    return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(value) ? value : DEFAULT_PROJECT_ID;
  } catch {
    return DEFAULT_PROJECT_ID;
  }
}

function isHttpUrl(value) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    elements.toast.hidden = true;
  }, 2_400);
}

async function generateScript(event) {
  event.preventDefault();
  if (state.generating) return;
  hideGenerationError();
  elements.formError.hidden = true;
  elements.targetUrl.setCustomValidity(isHttpUrl(elements.targetUrl.value.trim())
    ? ""
    : "请输入使用 HTTP 或 HTTPS 协议的完整地址");
  if (!elements.generateForm.checkValidity()) {
    elements.generateForm.reportValidity();
    return;
  }
  let testData;
  try {
    testData = parseTestData(elements.testData.value);
  } catch {
    return;
  }

  state.generating = true;
  elements.generateButton.disabled = true;
  elements.generateButton.querySelector("span").textContent = "正在检查生成工具…";
  setToolStatus("checking", "正在检查");
  let userDataCreated = false;
  try {
    const baseUrl = elements.targetUrl.value.trim();
    const report = await prepareTool(baseUrl);
    state.toolReport = report;
    renderToolReport(report);
    if (!report?.ready) throw Object.assign(new Error("tool not ready"), { code: "UI_TOOL_NOT_READY" });
    elements.generateButton.querySelector("span").textContent = "正在生成脚本…";
    userDataCreated = true;
    const script = await createScriptFromForm(testData);
    presentScript(script);
    rememberSuccessfulUrl(baseUrl);
  } catch (error) {
    if (error?.code === "UI_TOOL_NOT_READY") {
      const presentation = renderToolReport(state.toolReport);
      showGenerationError(`${presentation.label}。${presentation.detail}`);
    } else if (!userDataCreated) {
      state.toolReport = toolCheckFailedReport(state.toolReport);
      renderToolReport(state.toolReport);
      showGenerationError("生成工具检查未完成。请稍后重试；若持续失败，请打开设置复制诊断摘要。");
    } else {
      showGenerationError("脚本生成失败。请检查用例内容后重试；如果问题持续，请打开设置查看状态。");
    }
  } finally {
    state.generating = false;
    elements.generateButton.disabled = false;
    elements.generateButton.querySelector("span").textContent = "生成 Playwright 脚本";
  }
}

async function prepareTool(baseUrl) {
  let report = await loadToolReport();
  const target = report?.targetConfiguration || null;
  const targetNeedsUpdate = isHttpUrl(baseUrl) && Boolean(
    typeof target?.baseUrl !== "string"
    || normalizeUrl(target.baseUrl) !== normalizeUrl(baseUrl),
  );
  if (targetNeedsUpdate) {
    if (target?.editable === false) {
      throw Object.assign(new Error("target is not editable"), { code: "GENERATION_TARGET_CONFIGURATION_UNAVAILABLE" });
    }
    report = await api("/api/intranet/generation/target", {
      method: "POST",
      headers: jsonHeaders("ui-generation-target"),
      body: JSON.stringify({ baseUrl }),
    });
  }
  if (targetNeedsUpdate || !report?.ready) {
    report = await api("/api/intranet/generation/preflight", {
      method: "POST",
      headers: jsonHeaders("ui-generation-preflight"),
      body: "{}",
    });
  }
  return report;
}

async function createScriptFromForm(data) {
  const title = elements.caseName.value.trim();
  const scenario = elements.caseDescription.value.trim();

  const created = await api("/api/intranet/tasks", {
    method: "POST",
    headers: jsonHeaders("ui-create-task"),
    body: JSON.stringify({ title, scenario }),
  });
  const task = created?.task;
  if (!task?.id || !task?.digest) throw Object.assign(new Error("task response invalid"), { code: "UI_TASK_RESPONSE_INVALID" });

  const saved = await api("/api/intranet/datasets", {
    method: "POST",
    headers: jsonHeaders("ui-save-dataset"),
    body: JSON.stringify({
      name: datasetName(title),
      jsonText: JSON.stringify({ records: [{ name: "default", enabled: true, data }] }),
    }),
  });
  const dataset = saved?.dataset;
  if (!dataset?.id || !dataset?.digest) throw Object.assign(new Error("dataset response invalid"), { code: "UI_DATASET_RESPONSE_INVALID" });

  const bound = await api(`/api/intranet/tasks/${encodeURIComponent(task.id)}/bind-dataset`, {
    method: "POST",
    headers: jsonHeaders("ui-bind-dataset"),
    body: JSON.stringify({
      expectedTaskVersion: task.version,
      datasetId: dataset.id,
      datasetVersion: dataset.version,
      datasetDigest: dataset.digest,
    }),
  });
  const boundTask = bound?.task || task;
  const taskReport = await api(`/api/intranet/tasks/${encodeURIComponent(task.id)}/preflight`);
  if (!taskReport?.generationReady) {
    throw Object.assign(new Error("task is not ready"), { code: "UI_TOOL_NOT_READY" });
  }
  const profiles = Array.isArray(taskReport?.generation?.profiles) && taskReport.generation.profiles.length > 0
    ? taskReport.generation.profiles
    : state.toolReport?.profiles;
  const profile = Array.isArray(profiles) ? profiles[0] : null;
  if (!profile?.id || !profile?.digest) {
    throw Object.assign(new Error("generation settings unavailable"), { code: "UI_TOOL_NOT_READY" });
  }

  const generated = await api(`/api/intranet/tasks/${encodeURIComponent(task.id)}/generate`, {
    method: "POST",
    headers: jsonHeaders("ui-generate-script"),
    body: JSON.stringify({
      expectedTaskVersion: boundTask.version,
      expectedTaskDigest: boundTask.digest,
      profileRef: { id: profile.id, version: profile.version, digest: profile.digest },
    }),
  });
  const spec = scriptFromVersion(generated?.scriptVersion);
  if (!spec.content) throw Object.assign(new Error("generated script missing"), { code: "UI_SCRIPT_RESPONSE_INVALID" });
  return { ...spec, taskId: task.id, scriptVersionId: generated.scriptVersion?.id || "" };
}

function parseTestData(source) {
  if (!String(source || "").trim()) return {};
  let value;
  try {
    value = JSON.parse(source);
  } catch {
    elements.formError.textContent = "可选测试数据不是有效的 JSON，请修改后重试。";
    elements.formError.hidden = false;
    elements.formError.focus({ preventScroll: true });
    throw Object.assign(new Error("invalid test data"), { code: "UI_TEST_DATA_INVALID", userInput: true });
  }
  if (!value || Array.isArray(value) || typeof value !== "object") {
    elements.formError.textContent = "可选测试数据需要是一个 JSON 对象。";
    elements.formError.hidden = false;
    throw Object.assign(new Error("test data object required"), { code: "UI_TEST_DATA_INVALID", userInput: true });
  }
  return value;
}

function scriptFromVersion(scriptVersion) {
  const direct = scriptVersion?.spec;
  if (typeof direct?.content === "string") return { path: direct.path || "generated.spec.ts", content: direct.content };
  const file = Array.isArray(scriptVersion?.files)
    ? scriptVersion.files.find((candidate) => typeof candidate?.content === "string" && /\.spec\.[cm]?[jt]sx?$/iu.test(candidate?.path || ""))
      || scriptVersion.files.find((candidate) => typeof candidate?.content === "string")
    : null;
  return { path: file?.path || "generated.spec.ts", content: file?.content || "" };
}

function presentScript(script) {
  state.currentScript = script;
  elements.resultCode.textContent = script.content;
  elements.resultPath.textContent = script.path;
  configureDownload(elements.downloadScript, script);
  elements.generateForm.hidden = true;
  elements.result.hidden = false;
  elements.inputStage.classList.remove("is-current");
  elements.inputStage.classList.add("is-complete");
  elements.previewStage.classList.add("is-current");
  elements.result.querySelector(".code-preview")?.focus({ preventScroll: true });
  elements.result.scrollIntoView({ behavior: "smooth", block: "start" });
}

function showInputSheet() {
  elements.result.hidden = true;
  elements.generateForm.hidden = false;
  elements.inputStage.classList.add("is-current");
  elements.previewStage.classList.remove("is-current");
  elements.caseName.focus({ preventScroll: true });
}

function configureDownload(link, script) {
  releaseResultUrl();
  const fileName = safeFileName(script.path);
  state.resultObjectUrl = URL.createObjectURL(new Blob([script.content], { type: "text/typescript;charset=utf-8" }));
  link.href = state.resultObjectUrl;
  link.download = fileName;
}

function releaseResultUrl() {
  if (!state.resultObjectUrl) return;
  URL.revokeObjectURL(state.resultObjectUrl);
  state.resultObjectUrl = null;
}

function releaseObjectUrls() {
  releaseResultUrl();
  if (state.libraryObjectUrl) URL.revokeObjectURL(state.libraryObjectUrl);
  state.libraryObjectUrl = null;
}

function safeFileName(filePath) {
  const lastPart = String(filePath || "generated.spec.ts").split(/[\\/]/u).pop() || "generated.spec.ts";
  return lastPart.replace(/[^a-zA-Z0-9._-]/gu, "-");
}

function datasetName(title) {
  const asciiStem = title
    .normalize("NFKD")
    .replace(/[^\x00-\x7f]/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 36);
  const suffix = makeNonce().replace(/[^a-zA-Z0-9]/gu, "").slice(0, 16);
  return `${asciiStem || "case"}-data-${suffix}`.slice(0, 80);
}

function jsonHeaders(operation) {
  return {
    "Content-Type": "application/json",
    "Idempotency-Key": `${operation}-${makeNonce()}`,
  };
}

function makeNonce() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function normalizeUrl(value) {
  try {
    const parsed = new URL(value);
    return `${parsed.origin}${parsed.pathname.replace(/\/$/u, "")}${parsed.search}`;
  } catch {
    return String(value || "").replace(/\/$/u, "");
  }
}

function rememberSuccessfulUrl(value) {
  try { localStorage.setItem(DEFAULT_URL_STORAGE_KEY, value); } catch { /* optional convenience */ }
  elements.settingsDefaultUrl.value = value;
}

async function loadLibrary({ force = false } = {}) {
  if (state.libraryLoading || (state.libraryLoaded && !force)) return;
  state.libraryLoading = true;
  elements.refreshLibrary.disabled = true;
  elements.libraryList.replaceChildren(message("正在读取脚本…", "empty-state"));
  try {
    const payload = await api("/api/intranet/tasks");
    const tasks = Array.isArray(payload?.tasks) ? payload.tasks : [];
    const collections = await Promise.all(tasks.map(async (task) => {
      try {
        const scripts = await api(`/api/intranet/tasks/${encodeURIComponent(task.id)}/script-versions`);
        return (Array.isArray(scripts?.scriptVersions) ? scripts.scriptVersions : [])
          .map((scriptVersion) => ({ task, scriptVersion }));
      } catch {
        return [];
      }
    }));
    state.libraryEntries = collections.flat();
    state.libraryLoaded = true;
    renderLibrary();
  } catch {
    elements.libraryList.replaceChildren(message("脚本库暂时无法读取，请稍后重试。", "empty-state"));
  } finally {
    state.libraryLoading = false;
    elements.refreshLibrary.disabled = false;
  }
}

function renderLibrary() {
  elements.libraryList.replaceChildren();
  if (state.libraryEntries.length === 0) {
    elements.libraryList.append(message("还没有生成过脚本。先去填写一个用例吧。", "empty-state"));
    return;
  }
  for (const entry of state.libraryEntries) {
    const button = document.createElement("button");
    button.className = "library-item";
    button.type = "button";
    const title = document.createElement("strong");
    title.textContent = entry.task?.title || "未命名用例";
    const path = document.createElement("code");
    path.textContent = entry.scriptVersion?.spec?.path || entry.scriptVersion?.id || "Playwright script";
    const status = document.createElement("small");
    status.textContent = "Playwright 脚本";
    button.append(title, path, status);
    button.addEventListener("click", () => selectLibraryEntry(entry, button));
    elements.libraryList.append(button);
  }
}

async function selectLibraryEntry(entry, button) {
  document.querySelectorAll(".library-item").forEach((item) => item.classList.toggle("is-selected", item === button));
  button.disabled = true;
  try {
    let scriptVersion = entry.scriptVersion;
    let script = scriptFromVersion(scriptVersion);
    if (!script.content) {
      const detail = await api(
        `/api/intranet/tasks/${encodeURIComponent(entry.task.id)}/script-versions/${encodeURIComponent(scriptVersion.id)}`,
      );
      scriptVersion = detail?.scriptVersion;
      script = scriptFromVersion(scriptVersion);
    }
    if (!script.content) throw new Error("script content missing");
    elements.libraryCaseName.textContent = entry.task?.title || "未命名用例";
    elements.libraryPath.textContent = script.path;
    elements.libraryCode.textContent = script.content;
    elements.libraryEmpty.hidden = true;
    elements.libraryPreview.hidden = false;
    if (state.libraryObjectUrl) URL.revokeObjectURL(state.libraryObjectUrl);
    state.libraryObjectUrl = URL.createObjectURL(new Blob([script.content], { type: "text/typescript;charset=utf-8" }));
    elements.downloadLibraryScript.href = state.libraryObjectUrl;
    elements.downloadLibraryScript.download = safeFileName(script.path);
  } catch {
    showToast("这个脚本暂时无法打开，请刷新后重试");
  } finally {
    button.disabled = false;
  }
}

function message(text, className) {
  const paragraph = document.createElement("p");
  paragraph.className = className;
  paragraph.textContent = text;
  return paragraph;
}

async function loadToolReport() {
  let report = await api("/api/intranet/generation/doctor");
  const recommendedProjectId = report?.projectBinding?.recommendedProjectId;
  if (report?.projectBinding?.matched === false && isProjectId(recommendedProjectId)) {
    state.projectId = recommendedProjectId;
    try { localStorage.setItem(PROJECT_STORAGE_KEY, recommendedProjectId); } catch { /* current tab can proceed */ }
    report = await api("/api/intranet/generation/doctor");
  }
  return report;
}

async function checkTool() {
  if (state.generating) return;
  elements.checkTool.disabled = true;
  setToolStatus("checking", "正在检查");
  try {
    state.toolReport = await loadToolReport();
    renderToolReport(state.toolReport);
  } catch {
    state.toolReport = toolCheckFailedReport(state.toolReport);
    renderToolReport(state.toolReport);
  } finally {
    elements.checkTool.disabled = false;
  }
}

async function copyDiagnostics() {
  const target = state.toolReport?.targetConfiguration;
  const presentation = readinessPresentation(state.toolReport);
  const diagnostics = {
    checkedAt: new Date().toISOString(),
    status: presentation.label,
    ready: state.toolReport?.ready === true,
    localToolFound: toolAvailability(state.toolReport),
    targetConfigured: target?.configured !== false && Boolean(target?.baseUrl || elements.targetUrl.value.trim()),
    nextStep: presentation.detail,
  };
  await copyText(JSON.stringify(diagnostics, null, 2), "诊断摘要已复制");
}

async function copyText(value, successMessage) {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.append(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
  showToast(successMessage);
}

function setToolStatus(status, label, detail = "") {
  if (!elements.toolStatus) return;
  elements.toolStatus.dataset.status = status;
  const text = elements.toolStatus.querySelector("strong");
  if (text) text.textContent = label;
  if (elements.toolStatusDetail) elements.toolStatusDetail.textContent = detail;
}

function renderToolReport(report) {
  const presentation = readinessPresentation(report);
  setToolStatus(presentation.status, presentation.label, presentation.detail);
  return presentation;
}

function readinessPresentation(report) {
  if (!report) {
    return {
      status: "unchecked",
      label: "尚未读取本地状态",
      detail: "点击“刷新本地状态”只读取本机信息；点击生成脚本时会完成生成检查。",
    };
  }
  if (report?.clientStatus === CLIENT_TOOL_CHECK_FAILED) {
    return {
      status: "blocked",
      label: "生成工具检查未完成",
      detail: "请稍后重试；若持续失败，请复制诊断摘要交给产品维护者或安装方 agent。",
    };
  }
  if (report?.ready === true) {
    return {
      status: "ready",
      label: "可以生成脚本",
      detail: "OpenCode 已通过本次会话的生成检查。",
    };
  }

  const blockers = new Set(Array.isArray(report?.blockers) ? report.blockers.filter((value) => typeof value === "string") : []);
  const recoveryActions = new Set(
    Array.isArray(report?.recoveryActions)
      ? report.recoveryActions.map((action) => action?.id).filter((value) => typeof value === "string")
      : [],
  );
  if ([...blockers].some((code) => TOOL_MISSING_BLOCKERS.has(code)) || !toolAvailable(report)) {
    return {
      status: "blocked",
      label: "未找到可用的 OpenCode",
      detail: "请由用户或其 agent 在产品外安装 OpenCode 或将其加入 PATH，然后重启本地服务。",
    };
  }
  if ([...blockers].some((code) => AUTH_MODEL_BLOCKERS.has(code))) {
    return {
      status: "blocked",
      label: "OpenCode 尚不能调用模型",
      detail: "请由用户或其 agent 在产品外运行 opencode auth login，再运行 opencode auth list 确认登录状态；若仍失败，运行 opencode models 确认可用模型，然后重新点击生成。产品不会读取认证文件。",
    };
  }
  if (
    report?.compatibility?.status === "unsupported"
    || (Array.isArray(report?.compatibility?.missingCapabilities) && report.compatibility.missingCapabilities.length > 0)
    || [...recoveryActions].some((id) => INCOMPATIBLE_RECOVERY_ACTIONS.has(id))
    || blockers.has("GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED")
    || blockers.has("GENERATION_OPENCODE_EFFECTIVE_CONFIG_INVALID")
  ) {
    return {
      status: "blocked",
      label: "当前 OpenCode 无法完成生成检查",
      detail: "请由安装方 agent 检查产品实例配置，并确认官方 OpenCode 可从 PATH 运行；不要修改用户的 OpenCode 配置。重启服务后仍失败，请将安全诊断摘要交给产品维护者。",
    };
  }
  if (
    [...blockers].some((code) => RECHECK_BLOCKERS.has(code))
    || recoveryActions.has("revalidate-opencode-capabilities")
  ) {
    return {
      status: "attention",
      label: "已找到 OpenCode，等待生成检查",
      detail: "点击“生成 Playwright 脚本”时会继续检查登录、模型和脚本生成所需条件。",
    };
  }
  return {
    status: "blocked",
    label: "OpenCode 已找到，尚不可生成",
    detail: "本地生成条件尚未满足。请复制诊断摘要交给维护者或安装方 agent，处理后重新点击生成。",
  };
}

function toolAvailable(report) {
  return toolAvailability(report) === true;
}

function toolAvailability(report) {
  if (report?.ready === true) return true;
  if (typeof report?.toolAvailable === "boolean") return report.toolAvailable;
  if (report?.toolStatus === "available") return true;
  if (report?.toolStatus === "unavailable") return false;
  return null;
}

function toolCheckFailedReport(previousReport) {
  const availability = toolAvailability(previousReport);
  return {
    clientStatus: CLIENT_TOOL_CHECK_FAILED,
    ready: false,
    ...(availability === null ? {} : {
      toolAvailable: availability,
      toolStatus: availability ? "available" : "unavailable",
    }),
  };
}

function showGenerationError(message) {
  elements.generationErrorMessage.textContent = message;
  elements.generationError.hidden = false;
  elements.generationError.focus?.({ preventScroll: true });
}

function hideGenerationError() {
  elements.generationError.hidden = true;
}

function isProjectId(value) {
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(String(value || ""));
}

async function api(pathname, options = {}) {
  const response = await fetch(pathname, {
    ...options,
    headers: {
      Accept: "application/json",
      "X-AIAUTOTEST-PROJECT": state.projectId,
      "X-AIAUTOTEST-ACTOR": ACTOR_ID,
      ...options.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.ok === false) {
    const error = new Error(payload?.message || payload?.error?.message || `HTTP ${response.status}`);
    error.code = payload?.code || payload?.error?.code || `HTTP_${response.status}`;
    throw error;
  }
  return payload;
}

void PRODUCT_POSITIONING;
