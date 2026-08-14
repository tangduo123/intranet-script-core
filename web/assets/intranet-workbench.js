const PRODUCT_POSITIONING = "OpenCode 驱动 Playwright，将用例直接生成脚本";
const DEFAULT_URL_STORAGE_KEY = "aiautotest.intranet.default-url";
const PROJECT_STORAGE_KEY = "aiautotest.intranet.project";
const DEFAULT_PROJECT_ID = "project-local";
const ACTOR_ID = "local-operator";
const CLIENT_TOOL_CHECK_FAILED = "client-tool-check-failed";
const DANGEROUS_DATASET_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const DATASET_VALUE_TYPES = ["string", "number", "boolean", "null", "object", "array"];
let datasetFieldSequence = 0;
const TOOL_MISSING_BLOCKERS = new Set([
  "GENERATION_OPENCODE_CLI_IDENTITY_INVALID",
  "GENERATION_OPENCODE_CLI_UNAVAILABLE",
  "GENERATION_TOOL_IDENTITY_CHANGED",
]);
const AUTH_BLOCKERS = new Set([
  "GENERATION_OPENCODE_AUTH_FAILED",
]);
const MODEL_UNAVAILABLE_BLOCKERS = new Set([
  "GENERATION_OPENCODE_MODEL_UNAVAILABLE",
  "GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED",
]);
const MODEL_SELECTION_BLOCKERS = new Set([
  "GENERATION_OPENCODE_MODEL_SELECTION_REQUIRED",
  "GENERATION_OPENCODE_MODEL_SELECTION_INVALID",
  "GENERATION_OPENCODE_VARIANT_SELECTION_INVALID",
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
const GENERATION_DIAGNOSTIC_PHASES = new Set([
  "agent-flow",
  "configuration",
  "finalization",
  "generation",
  "generation-process",
  "playwright-validation",
  "target-bootstrap",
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
  datasetEditorMode: "form",
  datasetRecords: [makeDatasetRecord("default")],
  activeDatasetRecordIndex: 0,
  datasetJsonText: "",
  generationStartedAt: 0,
  generationTimer: null,
  lastGenerationFailure: null,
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
  generationRunStatus: document.querySelector("#generationRunStatus"),
  generationRunTitle: document.querySelector("#generationRunTitle"),
  generationElapsed: document.querySelector("#generationElapsed"),
  toolStatus: document.querySelector("#toolStatus"),
  toolStatusDetail: document.querySelector("#toolStatusDetail"),
  checkTool: document.querySelector("#checkTool"),
  caseName: document.querySelector("#caseName"),
  caseDescription: document.querySelector("#caseDescription"),
  testData: document.querySelector("#testData"),
  datasetEditorSummary: document.querySelector("#datasetEditorSummary"),
  datasetModeHint: document.querySelector("#datasetModeHint"),
  datasetFormMode: document.querySelector("#datasetFormMode"),
  datasetJsonMode: document.querySelector("#datasetJsonMode"),
  datasetFormEditor: document.querySelector("#datasetFormEditor"),
  datasetJsonEditor: document.querySelector("#datasetJsonEditor"),
  datasetRecordTabs: document.querySelector("#datasetRecordTabs"),
  datasetRecordName: document.querySelector("#datasetRecordName"),
  datasetRecordEnabled: document.querySelector("#datasetRecordEnabled"),
  datasetFieldRows: document.querySelector("#datasetFieldRows"),
  addDatasetRecord: document.querySelector("#addDatasetRecord"),
  duplicateDatasetRecord: document.querySelector("#duplicateDatasetRecord"),
  deleteDatasetRecord: document.querySelector("#deleteDatasetRecord"),
  addDatasetField: document.querySelector("#addDatasetField"),
  datasetEditorError: document.querySelector("#datasetEditorError"),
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
  lastGenerationDiagnostic: document.querySelector("#lastGenerationDiagnostic"),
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
elements.datasetFormMode?.addEventListener("click", () => switchDatasetEditorMode("form"));
elements.datasetJsonMode?.addEventListener("click", () => switchDatasetEditorMode("json"));
elements.addDatasetRecord?.addEventListener("click", addDatasetRecord);
elements.duplicateDatasetRecord?.addEventListener("click", duplicateDatasetRecord);
elements.deleteDatasetRecord?.addEventListener("click", deleteDatasetRecord);
elements.addDatasetField?.addEventListener("click", addDatasetField);
elements.datasetRecordName?.addEventListener("input", updateDatasetRecordName);
elements.datasetRecordEnabled?.addEventListener("change", updateDatasetRecordEnabled);
elements.testData?.addEventListener("input", () => {
  state.datasetJsonText = elements.testData.value;
  clearDatasetEditorErrorIfValid();
});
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
state.datasetJsonText = serializeDatasetEnvelope(datasetEnvelopeFromRecords(state.datasetRecords));
renderDatasetEditor();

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
  renderLastGenerationDiagnostic();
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
  let datasetEnvelope;
  try {
    datasetEnvelope = collectDatasetEnvelope();
  } catch {
    return;
  }

  state.generating = true;
  state.lastGenerationFailure = null;
  renderLastGenerationDiagnostic();
  beginGenerationRun();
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
    elements.generationRunTitle.textContent = "官方 Playwright 流程运行中";
    elements.generateButton.querySelector("span").textContent = "正在生成脚本…";
    userDataCreated = true;
    const script = await createScriptFromForm(datasetEnvelope);
    presentScript(script);
    rememberSuccessfulUrl(baseUrl);
  } catch (error) {
    const diagnostics = sanitizeFailureDiagnostics(error?.details?.diagnostics);
    if (diagnostics) {
      state.lastGenerationFailure = diagnostics;
      renderLastGenerationDiagnostic();
    }
    if (error?.code === "UI_TOOL_NOT_READY") {
      const presentation = renderToolReport(state.toolReport);
      showGenerationError(`${presentation.label}。${presentation.detail}`);
    } else if (!userDataCreated) {
      state.toolReport = toolCheckFailedReport(state.toolReport);
      renderToolReport(state.toolReport);
      showGenerationError("生成工具检查未完成。请稍后重试；若持续失败，请打开设置复制诊断摘要。");
    } else {
      showGenerationError(generationFailureMessage(diagnostics));
    }
  } finally {
    finishGenerationRun();
    state.generating = false;
    elements.generateButton.disabled = false;
    elements.generateButton.querySelector("span").textContent = "生成 Playwright 脚本";
  }
}

function beginGenerationRun() {
  state.generationStartedAt = Date.now();
  clearInterval(state.generationTimer);
  elements.generationRunTitle.textContent = "正在准备官方 Playwright 流程";
  elements.generationRunStatus.hidden = false;
  updateGenerationElapsed();
  state.generationTimer = setInterval(updateGenerationElapsed, 1_000);
}

function finishGenerationRun() {
  clearInterval(state.generationTimer);
  state.generationTimer = null;
  state.generationStartedAt = 0;
  elements.generationRunStatus.hidden = true;
}

function updateGenerationElapsed() {
  const elapsedMs = Math.max(0, Date.now() - state.generationStartedAt);
  elements.generationElapsed.textContent = `已用时 ${formatDurationClock(elapsedMs)}`;
  elements.generationElapsed.dateTime = `PT${Math.floor(elapsedMs / 1_000)}S`;
}

function formatDurationClock(durationMs) {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1_000));
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const body = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  return hours > 0 ? `${String(hours).padStart(2, "0")}:${body}` : body;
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
    rememberSuccessfulUrl(baseUrl);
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

async function createScriptFromForm(datasetEnvelope) {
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
      jsonText: JSON.stringify(datasetEnvelope),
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

function collectDatasetEnvelope() {
  try {
    const envelope = state.datasetEditorMode === "json"
      ? parseDatasetJson(elements.testData.value)
      : datasetEnvelopeFromRecords(state.datasetRecords);
    clearDatasetEditorError();
    return envelope;
  } catch (error) {
    showDatasetEditorError(error);
    throw error;
  }
}

function makeDatasetRecord(name, enabled = true, data = {}) {
  return {
    name,
    enabled,
    fields: Object.entries(data).map(([fieldName, value]) => makeDatasetField(fieldName, value)),
  };
}

function makeDatasetField(name, value = "") {
  const type = datasetValueType(value);
  return {
    id: `dataset-field-${++datasetFieldSequence}`,
    name,
    type,
    text: datasetValueText(type, value),
  };
}

function datasetValueType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (isPlainObject(value)) return "object";
  if (typeof value === "number" || typeof value === "boolean") return typeof value;
  return "string";
}

function datasetValueText(type, value) {
  if (type === "null") return "";
  if (type === "object" || type === "array") return JSON.stringify(value);
  return String(value);
}

function defaultDatasetValueText(type) {
  if (type === "number") return "0";
  if (type === "boolean") return "true";
  if (type === "object") return "{}";
  if (type === "array") return "[]";
  return "";
}

function datasetEnvelopeFromRecords(records) {
  if (!Array.isArray(records) || records.length === 0) {
    throw datasetValidationError("至少需要一条数据记录。", "UI_DATASET_RECORDS_REQUIRED");
  }
  const names = records.map((record) => String(record?.name || "").trim());
  if (names.some((name) => !name) || new Set(names).size !== names.length) {
    throw datasetValidationError("每条记录都需要不重复的名称。", "UI_DATASET_RECORD_NAME_INVALID");
  }
  if (!records.some((record) => record.enabled !== false)) {
    throw datasetValidationError("至少需要启用一条记录。", "UI_DATASET_NO_ENABLED_RECORDS");
  }
  return {
    records: records.map((record, index) => ({
      name: names[index],
      enabled: record.enabled !== false,
      data: datasetDataFromFields(record.fields),
    })),
  };
}

function datasetDataFromFields(fields) {
  const names = fields.map((field) => String(field?.name || "").trim());
  if (
    names.some((name) => !name || DANGEROUS_DATASET_KEYS.has(name))
    || new Set(names).size !== names.length
  ) {
    throw datasetValidationError("每个字段都需要不重复的安全名称。", "UI_DATASET_FIELD_NAME_INVALID");
  }
  const data = {};
  fields.forEach((field, index) => {
    data[names[index]] = parseDatasetFieldValue(field);
  });
  return data;
}

function parseDatasetFieldValue(field) {
  if (field.type === "string") return field.text;
  if (field.type === "boolean") return field.text === "true";
  if (field.type === "null") return null;
  if (field.type === "number") {
    const source = String(field.text || "").trim();
    const value = Number(source);
    if (!source || !Number.isFinite(value)) {
      throw datasetValidationError("数字字段需要填写有效数字。", "UI_DATASET_NUMBER_INVALID");
    }
    return value;
  }
  if (field.type === "object" || field.type === "array") {
    let value;
    try {
      value = JSON.parse(field.text);
    } catch {
      throw datasetValidationError("对象或数组字段需要填写有效 JSON。", "UI_DATASET_VALUE_INVALID");
    }
    if (
      (field.type === "object" && !isPlainObject(value))
      || (field.type === "array" && !Array.isArray(value))
    ) {
      throw datasetValidationError(`字段类型是 ${field.type}，值也需要是对应的 JSON。`, "UI_DATASET_VALUE_INVALID");
    }
    assertSafeDatasetValue(value);
    return value;
  }
  throw datasetValidationError("请选择支持的字段类型。", "UI_DATASET_VALUE_INVALID");
}

function parseDatasetJson(source) {
  const text = String(source || "").trim() || "{}";
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw datasetValidationError("可选测试数据不是有效的 JSON，请修改后重试。", "UI_TEST_DATA_INVALID");
  }
  if (!isPlainObject(parsed)) {
    throw datasetValidationError("可选测试数据需要是一个 JSON 对象。", "UI_TEST_DATA_INVALID");
  }
  assertSafeDatasetValue(parsed);
  if (!Array.isArray(parsed.records)) {
    return datasetEnvelopeFromRecords([makeDatasetRecord("default", true, parsed)]);
  }
  if (Object.keys(parsed).some((key) => key !== "records")) {
    throw datasetValidationError("完整数据集只能包含 records。", "UI_DATASET_ENVELOPE_INVALID");
  }
  if (parsed.records.length === 0) {
    throw datasetValidationError("records 至少需要一条记录。", "UI_DATASET_RECORDS_REQUIRED");
  }
  const records = parsed.records.map((record, index) => {
    if (!isPlainObject(record) || !isPlainObject(record.data)) {
      throw datasetValidationError(`第 ${index + 1} 条记录需要包含 JSON 对象 data。`, "UI_DATASET_RECORD_INVALID");
    }
    if (Object.keys(record).some((key) => !["name", "enabled", "data"].includes(key))) {
      throw datasetValidationError(`第 ${index + 1} 条记录包含不支持的属性。`, "UI_DATASET_RECORD_INVALID");
    }
    if (typeof record.name !== "string" || (record.enabled !== undefined && typeof record.enabled !== "boolean")) {
      throw datasetValidationError(`第 ${index + 1} 条记录的名称或启用状态无效。`, "UI_DATASET_RECORD_INVALID");
    }
    return makeDatasetRecord(record.name, record.enabled !== false, record.data);
  });
  return datasetEnvelopeFromRecords(records);
}

function assertSafeDatasetValue(value) {
  if (Array.isArray(value)) {
    value.forEach(assertSafeDatasetValue);
    return;
  }
  if (!isPlainObject(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (DANGEROUS_DATASET_KEYS.has(key)) {
      throw datasetValidationError("测试数据中包含不安全的字段名。", "UI_DATASET_FIELD_NAME_INVALID");
    }
    assertSafeDatasetValue(child);
  }
}

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function datasetValidationError(message, code) {
  return Object.assign(new Error(message), { code, userInput: true });
}

function serializeDatasetEnvelope(envelope) {
  return JSON.stringify(envelope, null, 2);
}

function recordsFromDatasetEnvelope(envelope) {
  return envelope.records.map((record) => makeDatasetRecord(record.name, record.enabled, record.data));
}

function currentDatasetRecord() {
  return state.datasetRecords[state.activeDatasetRecordIndex] || null;
}

function addDatasetRecord() {
  const usedNames = new Set(state.datasetRecords.map((record) => record.name));
  let suffix = state.datasetRecords.length + 1;
  let name = `record-${suffix}`;
  while (usedNames.has(name)) name = `record-${++suffix}`;
  state.datasetRecords.push(makeDatasetRecord(name));
  state.activeDatasetRecordIndex = state.datasetRecords.length - 1;
  clearDatasetEditorError();
  renderDatasetEditor();
  elements.datasetRecordName.focus();
}

function duplicateDatasetRecord() {
  const source = currentDatasetRecord();
  if (!source) return;
  const usedNames = new Set(state.datasetRecords.map((record) => record.name));
  const stem = source.name.trim() || "record";
  let suffix = 1;
  let name = `${stem}-copy`;
  while (usedNames.has(name)) name = `${stem}-copy-${++suffix}`;
  state.datasetRecords.push({
    name,
    enabled: source.enabled,
    fields: source.fields.map((field) => ({ ...field, id: `dataset-field-${++datasetFieldSequence}` })),
  });
  state.activeDatasetRecordIndex = state.datasetRecords.length - 1;
  clearDatasetEditorError();
  renderDatasetEditor();
  elements.datasetRecordName.focus();
}

function deleteDatasetRecord() {
  if (state.datasetRecords.length <= 1) return;
  state.datasetRecords.splice(state.activeDatasetRecordIndex, 1);
  state.activeDatasetRecordIndex = Math.min(state.activeDatasetRecordIndex, state.datasetRecords.length - 1);
  clearDatasetEditorErrorIfValid();
  renderDatasetEditor();
}

function addDatasetField() {
  const record = currentDatasetRecord();
  if (!record) return;
  const usedNames = new Set(record.fields.map((field) => field.name));
  let suffix = record.fields.length + 1;
  let name = "field";
  while (usedNames.has(name)) name = `field${suffix++}`;
  record.fields.push(makeDatasetField(name));
  clearDatasetEditorError();
  renderDatasetFieldRows();
  elements.datasetFieldRows.querySelector(".dataset-field-row:last-child input")?.focus();
}

function updateDatasetRecordName(event) {
  const record = currentDatasetRecord();
  if (!record) return;
  record.name = event.currentTarget.value;
  renderDatasetRecordTabs();
  refreshDatasetRecordValidity();
  clearDatasetEditorErrorIfValid();
}

function updateDatasetRecordEnabled(event) {
  const record = currentDatasetRecord();
  if (!record) return;
  record.enabled = event.currentTarget.checked;
  renderDatasetRecordTabs();
  renderDatasetSummary();
  clearDatasetEditorErrorIfValid();
}

function switchDatasetEditorMode(mode) {
  if (!["form", "json"].includes(mode) || mode === state.datasetEditorMode) return;
  try {
    if (mode === "json") {
      state.datasetJsonText = serializeDatasetEnvelope(datasetEnvelopeFromRecords(state.datasetRecords));
    } else {
      const envelope = parseDatasetJson(elements.testData.value);
      state.datasetRecords = recordsFromDatasetEnvelope(envelope);
      state.activeDatasetRecordIndex = Math.min(state.activeDatasetRecordIndex, state.datasetRecords.length - 1);
    }
    state.datasetEditorMode = mode;
    clearDatasetEditorError();
    renderDatasetEditor();
  } catch (error) {
    showDatasetEditorError(error);
  }
}

function renderDatasetEditor() {
  const formMode = state.datasetEditorMode === "form";
  elements.datasetFormMode.setAttribute("aria-pressed", String(formMode));
  elements.datasetJsonMode.setAttribute("aria-pressed", String(!formMode));
  elements.datasetFormMode.classList.toggle("is-active", formMode);
  elements.datasetJsonMode.classList.toggle("is-active", !formMode);
  elements.datasetFormEditor.hidden = !formMode;
  elements.datasetJsonEditor.hidden = formMode;
  elements.datasetModeHint.textContent = formMode
    ? "日常字段直接填写；生成时会自动保存并绑定。"
    : "支持普通 JSON 对象，也支持完整 records 数据集。";
  if (!formMode) elements.testData.value = state.datasetJsonText;
  renderDatasetSummary();
  renderDatasetRecordTabs();
  renderCurrentDatasetRecord();
}

function renderDatasetSummary() {
  const enabled = state.datasetRecords.filter((record) => record.enabled !== false).length;
  const mode = state.datasetEditorMode === "form" ? "表单" : "高级 JSON";
  elements.datasetEditorSummary.textContent = `${state.datasetRecords.length} 条记录 · ${enabled} 条启用 · ${mode}`;
}

function renderDatasetRecordTabs() {
  elements.datasetRecordTabs.replaceChildren();
  const names = state.datasetRecords.map((record) => record.name.trim());
  state.datasetRecords.forEach((record, index) => {
    const button = document.createElement("button");
    const invalid = !names[index] || names.filter((name) => name === names[index]).length > 1;
    button.type = "button";
    button.role = "tab";
    button.className = "record-tab";
    button.classList.toggle("is-disabled-record", record.enabled === false);
    button.classList.toggle("is-invalid", invalid);
    button.setAttribute("aria-selected", String(index === state.activeDatasetRecordIndex));
    button.setAttribute("aria-controls", "datasetFormEditor");
    button.textContent = record.name.trim() || `记录 ${index + 1}`;
    if (record.enabled === false) button.setAttribute("aria-label", `${button.textContent}，已停用`);
    button.addEventListener("click", () => {
      state.activeDatasetRecordIndex = index;
      clearDatasetEditorError();
      renderDatasetEditor();
    });
    elements.datasetRecordTabs.append(button);
  });
}

function renderCurrentDatasetRecord() {
  const record = currentDatasetRecord();
  elements.datasetRecordName.value = record?.name || "";
  elements.datasetRecordEnabled.checked = record?.enabled !== false;
  elements.duplicateDatasetRecord.disabled = !record;
  elements.deleteDatasetRecord.disabled = state.datasetRecords.length <= 1;
  refreshDatasetRecordValidity();
  renderDatasetFieldRows();
}

function refreshDatasetRecordValidity() {
  const record = currentDatasetRecord();
  if (!record) return;
  const name = record.name.trim();
  const matches = state.datasetRecords.filter((candidate) => candidate.name.trim() === name).length;
  elements.datasetRecordName.toggleAttribute("aria-invalid", !name || matches > 1);
}

function renderDatasetFieldRows() {
  elements.datasetFieldRows.replaceChildren();
  const record = currentDatasetRecord();
  if (!record) return;
  const normalizedNames = record.fields.map((field) => field.name.trim());
  record.fields.forEach((field, fieldIndex) => {
    const index = fieldIndex + 1;
    const row = document.createElement("div");
    row.className = "dataset-field-row";

    const name = document.createElement("input");
    name.type = "text";
    name.value = field.name;
    name.setAttribute("aria-label", `字段名 ${index}`);
    const nameInvalid = !normalizedNames[fieldIndex]
      || DANGEROUS_DATASET_KEYS.has(normalizedNames[fieldIndex])
      || normalizedNames.filter((candidate) => candidate === normalizedNames[fieldIndex]).length > 1;
    name.toggleAttribute("aria-invalid", nameInvalid);
    name.addEventListener("input", () => {
      field.name = name.value;
      const nextNames = record.fields.map((candidate) => candidate.name.trim());
      const normalized = field.name.trim();
      name.toggleAttribute(
        "aria-invalid",
        !normalized || DANGEROUS_DATASET_KEYS.has(normalized)
          || nextNames.filter((candidate) => candidate === normalized).length > 1,
      );
      clearDatasetEditorErrorIfValid();
    });

    const type = document.createElement("select");
    type.setAttribute("aria-label", `字段类型 ${index}`);
    for (const value of DATASET_VALUE_TYPES) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      type.append(option);
    }
    type.value = field.type;
    type.addEventListener("change", () => {
      field.type = type.value;
      field.text = defaultDatasetValueText(type.value);
      clearDatasetEditorErrorIfValid();
      renderDatasetFieldRows();
    });

    const value = makeDatasetValueEditor(field, index);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "dataset-field-remove";
    remove.setAttribute("aria-label", `删除字段 ${field.name || index}`);
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      record.fields.splice(fieldIndex, 1);
      clearDatasetEditorErrorIfValid();
      renderDatasetFieldRows();
    });
    row.append(name, type, value, remove);
    elements.datasetFieldRows.append(row);
  });
}

function makeDatasetValueEditor(field, index) {
  const label = `字段值 ${index}`;
  if (field.type === "null") {
    const output = document.createElement("output");
    output.className = "dataset-null-value";
    output.setAttribute("aria-label", label);
    output.textContent = "null";
    return output;
  }
  if (field.type === "boolean") {
    const select = document.createElement("select");
    select.setAttribute("aria-label", label);
    for (const optionValue of ["true", "false"]) {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = optionValue;
      select.append(option);
    }
    select.value = field.text;
    select.addEventListener("change", () => {
      field.text = select.value;
      clearDatasetEditorErrorIfValid();
    });
    return select;
  }
  const editor = field.type === "object" || field.type === "array"
    ? document.createElement("textarea")
    : document.createElement("input");
  if (editor instanceof HTMLTextAreaElement) {
    editor.rows = 2;
    editor.spellcheck = false;
  } else {
    editor.type = field.type === "number" ? "number" : "text";
    if (field.type === "number") editor.step = "any";
  }
  editor.value = field.text;
  editor.setAttribute("aria-label", label);
  try {
    parseDatasetFieldValue(field);
  } catch {
    editor.setAttribute("aria-invalid", "true");
  }
  editor.addEventListener("input", () => {
    field.text = editor.value;
    try {
      parseDatasetFieldValue(field);
      editor.removeAttribute("aria-invalid");
    } catch {
      editor.setAttribute("aria-invalid", "true");
    }
    clearDatasetEditorErrorIfValid();
  });
  return editor;
}

function clearDatasetEditorErrorIfValid() {
  try {
    if (state.datasetEditorMode === "json") parseDatasetJson(elements.testData.value);
    else datasetEnvelopeFromRecords(state.datasetRecords);
    clearDatasetEditorError();
  } catch {
    // Keep the last actionable message until all local data is valid again.
  }
}

function showDatasetEditorError(error) {
  elements.datasetEditorError.textContent = error?.message || "请检查测试数据后重试。";
  elements.datasetEditorError.hidden = false;
  elements.datasetEditorError.focus({ preventScroll: true });
}

function clearDatasetEditorError() {
  elements.datasetEditorError.hidden = true;
  elements.datasetEditorError.textContent = "";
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
    ...(state.lastGenerationFailure ? { lastGenerationFailure: { ...state.lastGenerationFailure } } : {}),
  };
  await copyText(JSON.stringify(diagnostics, null, 2), "诊断摘要已复制");
}

function sanitizeFailureDiagnostics(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const auditId = value.auditId === null ? null : String(value.auditId || "");
  const generationRequestId = String(value.generationRequestId || "");
  const taskId = String(value.taskId || "");
  const phase = String(value.phase || "");
  if (
    (auditId !== null && !/^AUD-\d{6}$/u.test(auditId))
    || !/^GEN-[A-Z0-9]{24}$/u.test(generationRequestId)
    || !/^AUT-\d{6}$/u.test(taskId)
    || !GENERATION_DIAGNOSTIC_PHASES.has(phase)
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

function generationFailureMessage(diagnostics) {
  const recorded = diagnostics?.auditId
    ? "安全诊断已写入本机治理记录"
    : "安全诊断未能写入治理记录，但仍可复制本次关联摘要";
  if (diagnostics?.phase === "playwright-validation") {
    return `生成流程已经运行，但最终 Playwright 验证没有通过。这不是配置检查失败。请确认目标页面可访问、登录账号与权限有效，并确认流程没有未提供的验证码或二次认证。${recorded}；请打开“设置 → 问题排查”复制摘要，并按其中的治理记录地址查询。`;
  }
  if (diagnostics?.phase === "target-bootstrap") {
    return `目标页面未能在 Planner 阶段启动，因此没有继续运行 Generator 或 Healer。请确认页面地址和网络可访问，并处理登录、权限、验证码或二次认证要求。${recorded}；请打开“设置 → 问题排查”复制摘要后重试。`;
  }
  if (diagnostics?.phase === "agent-flow") {
    return `OpenCode 已开始生成，但 Planner、Generator 或 Healer 没有完整结束。${recorded}；请打开“设置 → 问题排查”复制摘要后重试。`;
  }
  if (diagnostics?.phase === "finalization") {
    return `生成主体已经结束，但最终保存前检测到本地输入或工具状态变化，因此没有发布脚本。${recorded}；请打开“设置 → 问题排查”复制摘要后重试。`;
  }
  if (diagnostics?.phase === "configuration") {
    return `生成开始后发现本地配置不再满足要求。${recorded}；请打开“设置 → 问题排查”复制摘要并刷新本地状态。`;
  }
  if (diagnostics?.phase === "generation-process") {
    return `生成进程超时或被中断，没有产出可验证脚本。${recorded}；请打开“设置 → 问题排查”复制摘要后重试。`;
  }
  return `脚本生成没有完成。${recorded}；请打开“设置 → 问题排查”复制摘要后重试。`;
}

function renderLastGenerationDiagnostic() {
  const diagnostics = state.lastGenerationFailure;
  if (!diagnostics) {
    elements.lastGenerationDiagnostic.hidden = true;
    elements.lastGenerationDiagnostic.textContent = "";
    return;
  }
  const phaseLabels = {
    "agent-flow": "Playwright 角色流程",
    configuration: "生成配置",
    finalization: "结果保存",
    generation: "脚本生成",
    "generation-process": "生成进程",
    "playwright-validation": "最终 Playwright 验证",
    "target-bootstrap": "目标页面启动",
  };
  const record = diagnostics.auditId
    ? `${diagnostics.auditId} 已写入本机 ${diagnostics.governancePath}`
    : `治理记录未写入；可用 ${diagnostics.generationRequestId} 关联本次请求`;
  elements.lastGenerationDiagnostic.textContent = `最近一次失败：${phaseLabels[diagnostics.phase]} · 用时 ${formatDurationWords(diagnostics.durationMs)} · ${record}`;
  elements.lastGenerationDiagnostic.hidden = false;
}

function formatDurationWords(durationMs) {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes} 分 ${seconds} 秒` : `${seconds} 秒`;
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
      status: "attention",
      label: "基础连接已验证",
      detail: "本地 OpenCode 基础连接已验证；目标启动、Planner、Generator、Healer 工具链和最终脚本仍会在本次生成请求中验证。",
    };
  }

  const blockers = new Set(Array.isArray(report?.blockers) ? report.blockers.filter((value) => typeof value === "string") : []);
  const recoveryActions = new Set(
    Array.isArray(report?.recoveryActions)
      ? report.recoveryActions.map((action) => action?.id).filter((value) => typeof value === "string")
      : [],
  );
  if ([...blockers].some((code) => MODEL_SELECTION_BLOCKERS.has(code))) {
    return {
      status: "blocked",
      label: "尚未为产品选择 OpenCode 模型",
      detail: "请先运行 opencode models，选择该用户可用的 provider/model；启动本地服务前设置 OPENCODE_MODEL=<provider/model>。OPENCODE_VARIANT 是可选项，仅在当前 provider 和 OpenCode 实际支持时设置，然后重启服务。",
    };
  }
  if ([...blockers].some((code) => TOOL_MISSING_BLOCKERS.has(code)) || !toolAvailable(report)) {
    return {
      status: "blocked",
      label: "未找到可用的 OpenCode",
      detail: "请由用户或其 agent 在产品外安装 OpenCode 或将其加入 PATH，然后重启本地服务。",
    };
  }
  if (blockers.has("GENERATION_OPENCODE_PROXY_FAILED")) {
    return {
      status: "blocked",
      label: "受控模型代理不可用",
      detail: "当前安装授权的模型代理不可用。请联系安装方检查受控模型代理配置后重新点击生成。",
    };
  }
  if (blockers.has("GENERATION_OPENCODE_REGION_UNAVAILABLE")) {
    return {
      status: "blocked",
      label: "当前网络出口地区不可用",
      detail: "所选模型无法从当前出口地区使用。请联系安装方授权受控模型代理，或改用当前地区可用的模型后重新点击生成。",
    };
  }
  if ([...blockers].some((code) => MODEL_UNAVAILABLE_BLOCKERS.has(code))) {
    return {
      status: "blocked",
      label: "OpenCode 模型不可用",
      detail: "请先运行 opencode models 确认该用户可用的模型，重设 OPENCODE_MODEL=<provider/model>，然后重启本地服务。",
    };
  }
  if (blockers.has("GENERATION_OPENCODE_NETWORK_TIMEOUT")) {
    return {
      status: "blocked",
      label: "模型网络连接超时",
      detail: "请检查网络与已授权的模型代理是否可用，然后重新点击生成；持续超时请联系安装方。",
    };
  }
  if ([...blockers].some((code) => AUTH_BLOCKERS.has(code))) {
    return {
      status: "blocked",
      label: "OpenCode 登录状态不可用",
      detail: "请由用户或其 agent 在产品外运行 opencode auth login，再运行 opencode auth list 确认登录状态，然后重新点击生成。产品不会读取认证文件。",
    };
  }
  if (blockers.has("GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED")) {
    return {
      status: "blocked",
      label: "模型调用未完成",
      detail: "本次模型调用未能完成。请重新点击生成；若持续失败，请复制安全诊断摘要交给安装方排查模型、网络或授权配置。",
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
    error.status = response.status;
    error.details = payload?.details || payload?.error?.details || null;
    throw error;
  }
  return payload;
}

void PRODUCT_POSITIONING;
