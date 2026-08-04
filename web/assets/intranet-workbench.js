const STORAGE_KEY = "aiautotest.intranet.locale";
const PROJECT_STORAGE_KEY = "aiautotest.intranet.project";
const PROJECT_HISTORY_STORAGE_KEY = "aiautotest.intranet.project-history";
const PROJECT_HISTORY_LIMIT = 8;
const DEFAULT_PROJECT_ID = "project-local";
const ACTOR_ID = "local-operator";
const DANGEROUS_DATASET_KEYS = new Set(["__proto__", "prototype", "constructor"]);

const copy = {
  zh: {
    documentTitle: "intranet-script-core MVP1",
    skipToContent: "跳到主要内容",
    localWorkbench: "MVP1 · OpenCode 能力合同",
    appTitle: "自动化脚本生成核心",
    productPositioning: "核心仅限自动化脚本生成及其确定性生命周期",
    introTitle: "审阅、冻结，再确定性运行",
    introBody: "批准脚本后，按明确顺序冻结任务、配置与数据；只有核对预览并确认后才会运行。",
    scopeNote: "仅限本机 project-local · 操作人 local-operator",
    codeCapture: "MVP1 / 审批后运行",
    codeWorkflow: "流程 / 事实线",
    codeTask: "01 / 任务",
    codeData: "02 / 数据",
    codePreflight: "03 / 预检",
    codeBoundary: "本机边界",
    seal03: "封存 · 03",
    seal04: "封存 · 04",
    seal05: "封存 · 05",
    seal06: "封存 · 06",
    navTask: "任务",
    navData: "数据",
    navGeneration: "生成与批准",
    navExecution: "执行",
    navResults: "结果",
    navSettings: "设置",
    workflowTitle: "任务通行轨道",
    stageTask: "任务",
    stageData: "数据",
    stageGeneration: "生成",
    stageApproval: "批准",
    stageExecution: "执行",
    stageResults: "结果",
    statusWaiting: "待选择",
    statusChecking: "检查中",
    statusReady: "就绪",
    statusBlocked: "受阻",
    statusSealed: "封存",
    taskLedgerTitle: "任务",
    taskTitleLabel: "任务标题",
    scenarioLabel: "独立场景",
    scenarioHint: "一次只粘贴一个完整、可独立验证的场景。",
    createTask: "记录任务",
    creatingTask: "正在记录…",
    taskCreated: "任务已记录",
    createTaskFailed: "任务未记录。请检查内容后重试。",
    loadingTasks: "正在读取任务…",
    noTasks: "还没有任务。记录第一个独立场景即可开始。",
    taskLoadFailed: "任务读取失败。请检查本机服务后重试。",
    retryTasks: "重试读取任务",
    recoveryStale: "正在显示最近一次有效快照。当前存储异常，页面保持只读。",
    recovery_CURRENT_STATE_INVALID: "正在显示最近一次有效快照。当前存储损坏，页面保持只读。",
    recovery_CURRENT_STATE_MISSING: "正在显示最近一次有效快照。当前存储缺失，页面保持只读。",
    statusDraft: "草稿",
    statusArchived: "已归档",
    statusDataReady: "数据就绪",
    statusDataBlocked: "数据受阻",
    statusUnknown: "未知状态",
    selectTask: (title) => `选择任务：${title}`,
    choose: "选择",
    selected: "已选择",
    dataLedgerTitle: "数据集",
    datasetNameLabel: "数据集名称",
    datasetFormMode: "表单模式",
    datasetJsonMode: "高级 JSON",
    newDataset: "新建",
    datasetRecordNameLabel: "记录名称",
    datasetRecordEnabled: "启用这条记录",
    addDatasetRecord: "+新增记录",
    duplicateDatasetRecord: "复制",
    deleteDatasetRecord: "删除",
    datasetFieldName: "字段名",
    datasetFieldType: "类型",
    datasetFieldValue: "值",
    addDatasetField: "+添加字段",
    removeDatasetField: "删除字段",
    editDatasetRecord: (name) => `编辑记录：${name}`,
    datasetFieldNameAt: (index) => `字段名 ${index}`,
    datasetFieldTypeAt: (index) => `字段类型 ${index}`,
    datasetFieldValueAt: (index) => `字段值 ${index}`,
    datasetDraftUnsaved: "有未保存的数据更改。",
    discardDatasetDraft: "当前数据集有未保存的更改。放弃这些更改吗？",
    datasetJsonLabel: "JSON 数据",
    datasetJsonHint: "records 中每条记录可用 enabled: false 暂停；嵌套字段和原始类型会被保留。",
    saveJson: "保存 JSON",
    saveDataset: "保存数据集",
    savingJson: "正在保存…",
    jsonSaved: "数据集已保存",
    saveJsonFailed: "数据集未保存。请按提示修正后重试。",
    loadingDatasets: "正在读取数据集…",
    noDatasets: "还没有数据集。从表单创建第一条记录即可开始。",
    datasetLoadFailed: "数据集读取失败。请检查本机服务后重试。",
    retryDatasets: "重试读取数据集",
    recordCounts: ({ enabled, disabled }) => `${enabled} 启用 · ${disabled} 停用`,
    version: (value) => `版本 ${value}`,
    ready: "预检通过",
    blocked: "需要修正",
    digestLabel: "摘要",
    secretsLabel: "环境变量",
    secretProvided: "已提供",
    secretMissing: "缺失",
    secretInvalid: "无效",
    selectDataset: (name, version) => `选择数据版本：${name}，版本 ${version}`,
    readinessTitle: "绑定与预检",
    localRulesOnly: "仅本地规则",
    selectedTask: "所选任务",
    selectedDataset: "所选数据版本",
    nothingSelected: "尚未选择",
    bindSelected: "绑定所选版本",
    bindingSelected: "正在绑定…",
    datasetBound: "数据版本已绑定",
    bindFailed: "数据版本未绑定。请刷新状态后重试。",
    selectTaskForPreflight: "选择任务后显示预检。",
    loadingPreflight: "正在运行本地预检…",
    preflightLoadFailed: "预检失败。请检查本机服务后重试。",
    dataPreflightReady: "数据预检通过",
    dataPreflightBlocked: "数据预检受阻",
    generationUnavailable: "生成配置尚未就绪。",
    generationReady: "生成预检通过，可创建不可变候选。",
    codeGeneration: "03–04 / 生成与人工审阅",
    generationDeskTitle: "候选脚本工作台",
    candidateOnly: "生成只创建候选；不会执行脚本。",
    loadingDoctor: "正在检查 OpenCode 工具链…",
    doctorReady: "OpenCode 工具链已就绪",
    doctorBlocked: "OpenCode 工具链受阻",
    doctorLoadFailed: "工具链诊断读取失败。请检查本机服务后重试。",
    retryDoctor: "重试诊断",
    refreshGenerationReadiness: "刷新兼容状态（不调用模型）",
    refreshingGenerationReadiness: "正在刷新本机状态…",
    generationRefreshNote: "只读取本机服务中的 readiness；不会启动 OpenCode 或调用 model endpoint。",
    runGenerationPreflight: "运行 Generation 预检",
    runningGenerationPreflight: "正在调用 OpenCode/model…",
    generationPreflightWarning: "此操作将调用已配置的 OpenCode 与 model endpoint；页面启动和状态刷新不会调用。",
    toolchainLabel: "能力合同",
    compatibilityStatusLabel: "兼容状态",
    compatibilityCompatible: "兼容",
    compatibilityRevalidationRequired: "需要重新验证",
    compatibilityUnsupported: "不兼容",
    detectedOpenCodeVersionLabel: "检测到的 OpenCode 版本",
    verifiedReferenceVersionLabel: "已验证参考版本（仅作 provenance）",
    openCodeExecutableLabel: "OpenCode 原生可执行文件",
    capabilityContractLabel: "能力合同",
    diagnosticUnavailable: "尚未检测",
    profilePassedToServiceLabel: "Generation profile 已传入服务",
    profileLoadedLabel: "Generation profile 已加载",
    profilePassed: "已传入服务",
    profileNotPassed: "未传入服务",
    profileLoaded: "已加载",
    profileNotLoaded: "未加载",
    profileBindingUnknown: "无法确认",
    missingCapabilitiesTitle: "缺少的 OpenCode 能力",
    missingCapabilitiesNone: "没有检测到缺失能力。",
    missingCapabilityFallback: "缺少能力",
    recoveryActionsTitle: "下一步",
    recoveryActionFallback: "修复本机配置后刷新兼容状态。",
    generationBlockerFallback: (code) => `Generation 尚未就绪；请按下方“下一步”恢复。诊断码：${code}`,
    capability_cli_direct_spawn: "可以直接启动原生 OpenCode executable",
    capability_cli_required_command_arguments: "支持产品所需命令和参数形状",
    capability_cli_debug_config_json: "debug config 输出必须是有效 JSON",
    capability_cli_session_list_json: "session list 输出必须是有效 JSON",
    capability_cli_session_delete: "可以删除隔离 session",
    capability_cli_export_session_json: "导出的 session 必须是有效 JSON transcript",
    capability_config_pure_isolation: "pure 模式配置必须保持隔离",
    capability_config_permission_agent_options: "permission 与 agent options 必须符合受审合同",
    capability_events_generation_jsonl: "Generation 事件必须符合受审 JSONL 协议",
    capability_generation_completion_v1: "Generation completion 必须符合受审协议",
    capability_transcript_export_envelope: "导出 transcript 必须使用受审 envelope",
    capability_generation_role_output_v2: "Generation 角色输出必须符合受审协议",
    capability_transcript_role_tool_contract: "transcript 角色与工具证据必须符合受审合同",
    recovery_provide_generation_profile: "在启动服务的同一 PowerShell 会话传入已封存 Generation profile，然后重启服务。",
    recovery_verify_generation_profile: "重新验证并封存 Generation profile，重启服务后刷新状态。",
    recovery_select_compatible_opencode: "选择满足全部缺失能力的 OpenCode CLI，然后点击“运行 Generation 预检”重新验证。",
    recovery_revalidate_opencode_capabilities: "点击“运行 Generation 预检”重新验证 OpenCode 能力；升级或替换 executable 后必须重做。该操作会调用已配置的 OpenCode/model。",
    recovery_refresh_readiness: "点击“刷新兼容状态（不调用模型）”读取最新本机状态。",
    profileLegend: "选择受审执行配置",
    selectTaskForProfiles: "选择任务后显示可用配置。",
    noGenerationProfiles: "没有可用的受审执行配置。",
    profileApproved: "已审核",
    profileDigest: "配置摘要",
    generateCandidate: "生成候选脚本",
    generatingCandidate: "正在生成候选…",
    generationCreated: "候选脚本已生成，等待人工审阅",
    generationFailed: "候选脚本未生成；没有批准或执行任何内容。",
    generationCancelled: "生成已取消；迟到响应不会写入当前页面。",
    cancelGeneration: "取消生成",
    candidateLedgerTitle: "脚本版本",
    selectTaskForScripts: "选择任务后显示候选版本。",
    loadingScripts: "正在读取脚本版本…",
    noScripts: "尚无候选脚本。预检通过后可生成第一个版本。",
    scriptLoadFailed: "脚本版本读取失败。请重试。",
    retryScripts: "重试版本",
    selectScript: (id, version) => `审阅脚本版本：${id}，版本 ${version}`,
    scriptCandidate: "候选",
    scriptApproved: "当前批准",
    scriptRejected: "已拒绝",
    selectCandidateForReview: "选择候选版本后核对计划、脚本、差异与来源。",
    loadingScriptDetail: "正在读取候选详情…",
    scriptDetailFailed: "候选详情读取失败。请重试。",
    retryScriptDetail: "重试详情",
    scriptReviewTitle: "候选脚本审阅",
    versionLabel: "版本",
    lifecycleLabel: "状态",
    taskDigestLabel: "任务摘要",
    scriptDigestLabel: "脚本摘要",
    datasetDigestLabel: "数据摘要",
    profileDigestLabel: "配置摘要",
    currentPointerLabel: "当前批准指针",
    noApprovedBaseline: "尚无批准基线；以下内容全部为新增。",
    noContentChanges: "候选与当前批准版本内容一致。",
    diffTitle: "与当前批准版本的差异",
    planTitle: "Planner 计划",
    specTitle: "候选 Playwright spec",
    filesTitle: "文件清单与内容",
    provenanceTitle: "来源与冻结版本",
    validationTitle: "校验与角色日志",
    validationPassed: "校验通过",
    validationBlocked: "校验受阻",
    noRoleLogs: "没有角色日志摘要。",
    reviewPending: "尚未人工决定",
    reviewApproved: "已由人工批准",
    reviewRejected: "已由人工拒绝",
    approveConfirmation: "我已核对差异与冻结摘要，明确批准此版本。",
    approveCandidate: "批准为当前脚本",
    approvingCandidate: "正在批准…",
    approvalConfirmed: "此脚本版本已明确批准",
    approveExplicitRequired: "请先勾选明确批准确认。",
    approvalFailed: "批准未完成；当前批准指针保持不变。",
    rejectReasonLabel: "拒绝原因",
    rejectReasonHint: "必须写明需要修订的原因；原候选保持不可变。",
    rejectCandidate: "拒绝候选",
    rejectingCandidate: "正在拒绝…",
    rejectionRecorded: "拒绝决定已记录，候选内容保持不变",
    rejectReasonRequired: "请填写拒绝原因。",
    rejectionFailed: "拒绝决定未记录。请刷新后重试。",
    reviewDraftSaved: "审阅草稿已在本页保留。",
    generationActionTitle: "脚本生成",
    generationLocked: "完成 OpenCode 预检后开放",
    generateScript: "生成脚本",
    approvalActionTitle: "人工批准",
    approvalLocked: "生成候选脚本后开放",
    approveScript: "批准脚本",
    executionActionTitle: "确定性执行",
    runCode: "05 / 运行清单",
    refreshRunCatalog: "刷新批准脚本",
    runGuidance: "选择各任务的当前批准版本，调整顺序，再预览冻结输入。",
    loadingRunCatalog: "正在读取当前批准脚本…",
    noApprovedScripts: "还没有当前批准脚本。先批准至少一个候选版本。",
    runCatalogFailed: "批准脚本读取失败。请检查本机服务后重试。",
    retryRunCatalog: "重试批准脚本",
    runSelectionListLabel: "批准脚本运行顺序",
    selectApprovedScript: (taskTitle, scriptId, version) => `选择 ${taskTitle} 的 ${scriptId}，版本 ${version}`,
    runSelectionCount: (selected, available) => `已选 ${selected} / ${available}`,
    moveRunUp: (taskTitle) => `上移 ${taskTitle}`,
    moveRunDown: (taskTitle) => `下移 ${taskTitle}`,
    moveUp: "上移",
    moveDown: "下移",
    currentApprovedScript: "当前批准",
    nonExecutingScript: "不可执行",
    healerFixme: "HEALER_FIXME · 将记录 blocked / quarantined，不会计为通过",
    previewRun: "预览冻结清单",
    previewingRun: "正在冻结预览…",
    frozenPreviewCode: "冻结预览摘要",
    runPreviewTitle: "运行前核对",
    runEligible: "可运行：所有冻结输入均符合资格。",
    runBlocked: "存在阻断项；确认后只会记录真实 blocked / quarantined 事实。",
    noRunBlockers: "没有阻断项",
    frozenTask: "任务",
    frozenScript: "脚本",
    frozenProfile: "配置",
    frozenDataset: "数据",
    frozenRecords: "记录",
    runConfirmation: "我已核对顺序、冻结版本、摘要与阻断项。",
    confirmAndRun: "确认并运行",
    runningRun: "正在运行…",
    stopWaiting: "停止等待",
    cancelRun: "取消运行",
    cancellingRun: "正在取消…",
    runPreviewDirty: "选择或顺序已改变；请重新预览冻结清单。",
    runPreviewFailed: "无法创建冻结预览。请刷新批准脚本后重试。",
    runCreateFailed: "运行未确认完成。请刷新历史核对事实记录。",
    runWaitStopped: "已停止等待；服务器运行可能仍在继续，请刷新历史核对。",
    runCancelFailed: "取消请求未确认。请刷新详情核对最终状态。",
    runCreated: "运行事实已记录",
    runCancelled: "取消已记录；最终状态保持原始事实词。",
    runAlreadyFinished: "运行已结束；取消没有改写最终事实。",
    resultsActionTitle: "运行结果",
    resultsCode: "06 / 事实记录",
    refreshRunHistory: "刷新历史",
    resultsGuidance: "原始状态词保持不变；本页不会把 blocked 或 quarantined 计为通过。",
    runHistoryTitle: "运行历史",
    loadingRunHistory: "正在读取运行历史…",
    noRunHistory: "还没有运行记录。",
    runHistoryFailed: "运行历史读取失败。请检查本机服务后重试。",
    retryRunHistory: "重试运行历史",
    runDetailTitle: "结果详情",
    selectRunDetail: "选择一条运行记录查看详情。",
    reloadRunDetail: "刷新详情",
    loadingRunDetail: "正在读取运行详情…",
    runDetailFailed: "运行详情读取失败。请重试。",
    retryRunDetail: "重试详情",
    runClassificationTitle: "确定性分类",
    runClassificationGuidance: "分类由版本化规则从原生 Playwright 事实派生；原始状态、预期状态、结果与重试词不会被翻译或改写。",
    runClassificationPolicy: "规则版本",
    runClassificationDigest: "分类摘要",
    runClassificationSourceDigest: "来源事实摘要",
    runClassificationEntries: "逐执行分类",
    maintenanceHandoffTitle: "后续维护交接",
    maintenanceHandoffNoDispatch: "此操作只创建不可变的后续维护交接引用；现在不会调用 AI、Healer、OpenCode、模型或 MCP。",
    maintenanceHandoffConfirmation: "我确认只创建此 Run 的不可变维护交接引用，不启动 AI 或 Healer。",
    createMaintenanceHandoff: "创建后续维护交接",
    creatingMaintenanceHandoff: "正在创建不可变维护交接…",
    retryMaintenanceHandoff: "重试创建后续维护交接",
    maintenanceHandoffFailed: "维护交接未创建。请基于当前结果重试。",
    maintenanceHandoffCreated: "维护交接已创建；dispatch 保持 not-invoked。",
    runArtifactsTitle: "Artifacts",
    noRunArtifacts: "响应没有返回 artifact 元数据。",
    openArtifact: (artifactId) => `打开 artifact ${artifactId}`,
    openingArtifact: (artifactId) => `正在读取 artifact ${artifactId}…`,
    retryArtifact: (artifactId) => `重试 artifact ${artifactId}`,
    openPlaywrightReport: (artifactId) => `打开 Playwright 报告 ${artifactId}`,
    openingReportSession: (artifactId) => `正在创建报告会话 ${artifactId}…`,
    retryReportSession: (artifactId) => `重试报告会话 ${artifactId}`,
    artifactFetchFailed: "无法读取此 artifact。请重试。",
    reportSessionFetchFailed: "无法创建安全报告会话。请重试。",
    reportSessionMetadataInvalid: "HTML 报告缺少有效的选择顺序，无法安全打开。",
    artifactIdMissing: "缺少 artifact id，无法读取内容。",
    artifactReady: (artifactId) => `artifact ${artifactId} 已准备。`,
    reportSessionReady: "Playwright 报告已在同源安全会话中打开。",
    runOrder: (order) => `顺序 ${String(order + 1).padStart(2, "0")}`,
    runStarted: "开始",
    runCompleted: "完成",
    runDuration: "耗时",
    runRecords: "记录",
    runNoExecutions: "没有执行明细。",
    runUnknown: "—",
    settingsTitle: "本机边界",
    projectLabel: "项目",
    projectSelectorLabel: "当前项目",
    projectSelectorHint: "保留当前数据项目；已封存 Generation profile 项目会列出，需由你明确选择。",
    switchProjectConfirm: "切换项目会在当前页面清除现有项目状态，并放弃未保存的数据集草稿；任务文本输入会保留。继续吗？",
    operatorLabel: "操作人",
    networkLabel: "控制服务网络",
    loopbackOnly: "仅 Windows loopback",
    sutBaseUrlLabel: "被测系统 URL",
    saveGenerationTarget: "应用被测系统 URL",
    savingGenerationTarget: "正在应用…",
    generationTargetSaved: "被测系统 URL 已更新；请重新运行 Generation 预检。",
    sutBaseUrlSessionHint: "只在当前服务会话内生效；修改不调用模型，但会使旧 Generation 预检失效。",
    sutBaseUrlSealedHint: "当前是受审内网 target；请通过重审和重新封存修改，页面不会绕过 host approval。",
    sutBaseUrlUnavailable: "服务尚未开放可编辑的 target。",
    targetPersistenceLabel: "Target 生效范围",
    targetPersistenceSession: "当前服务会话",
    targetPersistenceSealed: "已封存 profile",
    generationTargetSaveFailed: "被测系统 URL 未更新。请检查 URL 和 target 类别。",
    blocker_DATASET_NOT_BOUND: "尚未绑定 JSON 数据版本",
    blocker_DATASET_NOT_FOUND: "已绑定的数据版本不存在",
    blocker_DATASET_DIGEST_DRIFT: "已绑定数据已变化，请重新选择版本",
    blocker_DATASET_PREFLIGHT_BLOCKED: "JSON 数据含缺失或无效字段",
    blocker_EXECUTION_PROFILE_NOT_READY: "执行配置尚未开放",
    blocker_GENERATION_UNAVAILABLE: "完成 OpenCode 预检后可生成脚本",
    blocker_ENV_SECRET_MISSING: "环境变量缺失",
    blocker_FIELD_MISSING: "字段缺失",
    blocker_FIELD_TYPE_MISMATCH: "字段类型不一致",
    blocker_GENERATION_MODEL_PLACEHOLDER: "模型必须是明确的 provider/model，不能使用占位值",
    blocker_GENERATION_PROVIDER_PLACEHOLDER: "provider 不能使用占位值",
    blocker_GENERATION_CONFIGURATION_BLOCKED: "OpenCode 固定组合尚未就绪",
    blocker_GENERATION_PROFILE_NOT_READY: "执行配置未审核或不可用",
    blocker_GENERATION_PROFILE_INLINE_TARGET_FORBIDDEN: "执行配置只能引用受控目标，不能内联 URL",
    blocker_GENERATION_ADAPTER_NOT_CONFIGURED: "OpenCode 生成适配器尚未配置",
    blocker_GENERATION_AUTHENTICATION_FAILED: "OpenCode 授权检查失败",
    blocker_GENERATION_DIAGNOSTIC_EXPIRED: "工具链诊断已过期，请重新检查",
    blocker_GENERATION_DIAGNOSTIC_FAILED: "工具链诊断失败",
    blocker_GENERATION_MODEL_UNSUPPORTED: "当前模型不在固定支持组合中",
    blocker_GENERATION_PROVIDER_UNSUPPORTED: "当前 provider 不在固定支持组合中",
    blocker_GENERATION_TOOLING_NOT_READY: "官方角色或浏览器工具尚未就绪",
    blocker_GENERATION_PROFILE_PATH_MISSING: "服务未收到 Generation profile；请在启动服务的同一 PowerShell 会话设置环境后重启",
    blocker_GENERATION_PROJECT_SCOPE_MISMATCH: "当前项目与已封存 Generation profile 不一致；请选择 profile 对应项目",
    blocker_GENERATION_OPENCODE_CLI_IDENTITY_INVALID: "OpenCode executable 身份校验失败；请重新安装或选择受支持的原生 CLI",
    blocker_GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED: "当前 OpenCode 不满足 Generation 能力合同；请查看缺失能力",
    blocker_GENERATION_DOCTOR_NOT_RUN: "OpenCode 能力需要重新验证",
    blocker_GENERATION_DOCTOR_RECEIPT_EXPIRED: "兼容性验证已过期；升级、替换或长时间停留后请重新验证",
    blocker_GENERATION_OPENCODE_CLI_UNAVAILABLE: "无法直接启动配置的原生 OpenCode executable；请检查路径后重新验证",
    blocker_GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED: "OpenCode 授权或 model 预检未通过；请检查本机 provider 配置后重试",
    blocker_GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED: "无法从 OpenCode 读取可用 model；请检查本机 provider 配置",
    blocker_GENERATION_OPENCODE_MCP_NOT_READY: "OpenCode MCP 配置不符合受审合同；请恢复配置隔离后重新验证",
    blocker_GENERATION_OPENCODE_EFFECTIVE_CONFIG_INVALID: "OpenCode 生效配置不符合 JSON 与隔离合同；请修复后重新验证",
    blocker_GENERATION_OPENCODE_SESSION_CLEANUP_FAILED: "OpenCode 隔离 session 未能安全清理；Generation 已关闭，请先修复清理能力",
    blocker_GENERATION_TOOL_IDENTITY_CHANGED: "doctor 后 OpenCode 或随附工具的二进制身份已变化；必须重新验证",
    blocker_GENERATION_SEAL_IDENTITY_CHANGED: "已封存 Generation profile 在验证后发生变化；请重新封存并重启服务",
    blocker_GENERATION_TARGET_BINDING_CHANGED: "受审目标绑定在验证后发生变化；请重新审核并验证",
    recovery_select_generation_project: "切换到已封存 Generation profile 对应的项目；页面会重新加载该项目数据。",
    blocker_RUN_SCRIPT_NON_EXECUTING: "批准脚本含 HEALER_FIXME；只能记录 blocked / quarantined",
    blocker_RUN_NOT_EXECUTABLE: "冻结清单当前不可执行",
    error_DATASET_JSON_INVALID: "JSON 格式无效。请修正语法后重试。",
    error_GENERATION_BASE_URL_INVALID: "被测系统 URL 无效；只接受不含账号、查询或 fragment 的 http/https URL。",
    error_GENERATION_BASE_URL_NOT_LOOPBACK: "当前 profile 只允许 localhost、127.0.0.1 或 ::1。",
    error_GENERATION_TARGET_UI_REVIEW_REQUIRED: "受审内网 target 必须重新审核并封存，不能在运行中直接修改。",
    error_GENERATION_TARGET_INPUT_INVALID: "请只提交一个被测系统 URL。",
    error_GENERATION_TARGET_CONFIGURATION_UNAVAILABLE: "当前 Generation runtime 不支持从页面修改 target。",
    error_UI_DATASET_RECORDS_REQUIRED: "至少需要一条数据记录。",
    error_UI_DATASET_RECORD_NAME_INVALID: "每条记录都需要不重复的名称。",
    error_UI_DATASET_FIELD_NAME_INVALID: "每个字段都需要不重复的名称。",
    error_UI_DATASET_VALUE_INVALID: "对象或数组字段的值必须是有效 JSON。",
    error_UI_DATASET_NUMBER_INVALID: "数字字段必须是有限数字，且不能为空。",
    error_UI_DATASET_NO_ENABLED_RECORDS: "至少需要启用一条记录。",
    error_DATASET_NO_ENABLED_RECORDS: "至少需要启用一条记录。",
    error_DATASET_RECORD_INVALID: "records 中每一项都必须是有效记录。",
    error_DATASET_VERSION_CONFLICT: "数据版本已变化。请刷新后基于最新版本编辑。",
    error_TASK_VERSION_CONFLICT: "任务版本已变化。请刷新后重试。",
    error_DATASET_NOT_FOUND: "未找到所选数据版本。",
    error_TASK_NOT_FOUND: "未找到所选任务。",
    error_WORKBENCH_RECOVERY_REQUIRED: "当前存储需要恢复；页面保持只读。",
    error_ACTOR_FORBIDDEN: "当前操作人无权修改此工作台。",
    error_PROJECT_REQUIRED: "缺少本机项目范围。",
    error_IDEMPOTENCY_KEY_REQUIRED: "缺少幂等键，操作未执行。",
    error_ACTOR_REQUIRED: "缺少本机操作人身份。",
    error_PROJECT_ID_INVALID: "本机项目标识无效。",
    error_IDEMPOTENCY_KEY_INVALID: "幂等键无效，操作未执行。",
    error_IDEMPOTENCY_KEY_REUSED: "该幂等键已用于不同内容；操作未重复执行。",
    error_AUTOMATION_TASK_NOT_FOUND: "未找到所选任务。",
    error_AUTOMATION_TASK_VERSION_CONFLICT: "任务版本已变化。请刷新后重试。",
    error_AUTOMATION_TASK_ALREADY_ARCHIVED: "任务已归档。",
    error_AUTOMATION_TASK_NOT_ARCHIVED: "任务尚未归档。",
    error_COMPATIBILITY_PROJECTION_MISSING: "任务的兼容投影不完整；操作已停止。",
    error_COMPATIBILITY_PROJECTION_DRIFT: "任务的兼容投影发生漂移；操作已停止。",
    error_TITLE_REQUIRED: "请输入任务标题。",
    error_TITLE_TOO_LONG: "任务标题不能超过 160 个字符。",
    error_SCENARIO_REQUIRED: "请粘贴一个独立场景。",
    error_SCENARIO_TOO_LONG: "场景内容不能超过 20,000 个字符。",
    error_DATASET_NAME_INVALID: "数据集名称只能使用字母、数字、点、下划线和连字符，最长 80 个字符。",
    error_DATASET_NAME_EXISTS: "当前项目已有同名数据集。",
    error_DATASET_JSON_TOO_LARGE: "JSON 数据超过本机大小限制。",
    error_DATASET_RECORDS_REQUIRED: "JSON 必须只包含一个非空 records 数组。",
    error_DATASET_ENVELOPE_KEYS_INVALID: "JSON 顶层只能包含 records。",
    error_DATASET_RECORD_LIMIT_EXCEEDED: "JSON 记录数超过本机限制。",
    error_DATASET_RECORD_KEYS_INVALID: "记录只能包含 name、enabled 和 data。",
    error_DATASET_RECORD_NAME_INVALID: "每条记录需要不重复且不超过 120 个字符的名称。",
    error_DATASET_RECORD_ENABLED_INVALID: "enabled 必须是 true 或 false。",
    error_DATASET_NESTING_TOO_DEEP: "JSON 嵌套层级超过本机限制。",
    error_DATASET_DANGEROUS_KEY: "JSON 含有禁止的对象键。",
    error_DATASET_LEAF_LIMIT_EXCEEDED: "JSON 值的数量超过本机限制。",
    error_DATASET_SECRET_REF_INVALID: "环境变量必须严格写成 ${env:KEY}。",
    error_WORKBENCH_RECOVERY_NOT_REQUIRED: "当前存储有效，无需恢复。",
    error_WORKBENCH_STATE_INVALID: "工作台状态无效；页面保持只读。",
    error_REQUEST_BODY_TOO_LARGE: "请求内容超过本机大小限制。",
    error_REQUEST_JSON_INVALID: "请求 JSON 格式无效。",
    error_REQUEST_JSON_OBJECT_REQUIRED: "请求内容必须是 JSON 对象。",
    error_TASK_ID_INVALID: "任务标识格式无效。",
    error_INTRANET_ROUTE_NOT_FOUND: "未找到该内网工作台路径。",
    error_INTRANET_INTERNAL_ERROR: "本机工作台发生内部错误；未确认任何写入。",
    error_GENERATION_UNAVAILABLE: "完成 OpenCode 预检后可生成脚本。",
    error_SCRIPT_APPROVAL_UNAVAILABLE: "生成候选脚本后可进行人工批准。",
    error_EXECUTION_REQUIRES_PROJECT_RUN: "请通过项目级 Run 合同冻结输入并确定性执行。",
    error_RESULTS_REQUIRE_PROJECT_RUN: "项目级 Run 合同记录运行后可读取结果。",
    error_WORKBENCH_TRANSACTION_RECOVERY_REQUIRED: "本机事务回滚不完整；请保留备份并恢复后再写入。",
    error_GENERATION_CONFIGURATION_BLOCKED: "OpenCode 固定组合尚未就绪；未启动生成进程。",
    error_GENERATION_FRESHNESS_CHANGED: "任务或绑定在生成期间变化；迟到候选未发布。",
    error_GENERATION_ROLE_TOOL_VIOLATION: "角色使用了未授权工具；生成已隔离。",
    error_GENERATION_FILE_MANIFEST_UNEXPECTED: "生成包含未声明文件；候选未发布。",
    error_GENERATION_ADAPTER_NOT_CONFIGURED: "OpenCode 生成适配器尚未配置；未启动生成。",
    error_GENERATION_AUTHENTICATION_FAILED: "OpenCode 授权检查失败；未发布候选。",
    error_GENERATION_CANCELLED: "生成已取消；未发布候选。",
    error_GENERATION_DIAGNOSTIC_EXPIRED: "工具链诊断已过期；请重新检查后生成。",
    error_GENERATION_DIAGNOSTIC_FAILED: "工具链诊断失败；未启动生成。",
    error_GENERATION_DOCTOR_CHANGED: "工具链诊断在生成期间变化；候选未发布。",
    error_GENERATION_DOCTOR_RECEIPT_MISSING: "缺少工具链诊断凭据；未启动生成。",
    error_GENERATION_FILE_MANIFEST_INVALID: "生成文件清单无效；候选未发布。",
    error_GENERATION_MODEL_UNSUPPORTED: "模型不在固定支持组合中；未启动生成。",
    error_GENERATION_OUTPUT_INVALID: "角色输出不完整或无效；候选未发布。",
    error_GENERATION_PROFILE_CHANGED: "执行配置在生成期间变化；候选未发布。",
    error_GENERATION_PROFILE_NOT_FOUND: "未找到所选受审执行配置。",
    error_GENERATION_PROVIDER_UNSUPPORTED: "provider 不在固定支持组合中；未启动生成。",
    error_GENERATION_ROLE_CONTRACT_VIOLATION: "官方角色顺序或交接违反合同；候选未发布。",
    error_GENERATION_ROLE_PATH_VIOLATION: "角色写入了未授权路径；候选未发布。",
    error_GENERATION_SPEC_MANIFEST_MISMATCH: "spec 与文件清单不一致；候选未发布。",
    error_GENERATION_TOOLCHAIN_CHANGED: "固定工具链在生成期间变化；候选未发布。",
    error_GENERATION_TOOLING_NOT_READY: "官方角色或浏览器工具尚未就绪；未启动生成。",
    error_SCRIPT_VERSION_NOT_FOUND: "未找到所选脚本版本。",
    error_SCRIPT_VERSION_CONFLICT: "脚本版本已变化。请刷新后重试。",
    error_SCRIPT_VERSION_DIGEST_MISMATCH: "脚本摘要已变化。请刷新后重试。",
    error_SCRIPT_APPROVAL_CONFIRMATION_REQUIRED: "必须明确确认后才能批准。",
    error_SCRIPT_APPROVED_POINTER_CONFLICT: "当前批准版本已变化。请重新核对差异。",
    error_SCRIPT_REJECTION_REASON_REQUIRED: "请填写拒绝原因。",
    error_SCRIPT_VERSION_ALREADY_REVIEWED: "此候选已有人工决定，不能原地覆盖。",
    error_SCRIPT_VERSION_ARCHIVED: "此候选已归档，不能批准或拒绝。",
    error_SCRIPT_VERSION_FRESHNESS_CONFLICT: "候选版本或摘要已变化。请刷新后重试。",
    error_SCRIPT_APPROVAL_FRESHNESS_BLOCKED: "批准前冻结输入已变化。请重新生成并审阅。",
    error_SCRIPT_APPROVAL_POINTER_CONFLICT: "当前批准版本已变化。请重新核对差异。",
    error_RUN_TASK_DRIFT: "任务已变化。请刷新批准脚本并重新预览。",
    error_RUN_SCRIPT_DRIFT: "脚本版本已变化。请刷新并重新预览。",
    error_RUN_PROFILE_DRIFT: "执行配置已变化。请刷新并重新预览。",
    error_RUN_DATASET_DRIFT: "数据版本已变化。请刷新并重新预览。",
    error_RUN_PREVIEW_DRIFT: "冻结预览已过期。请重新预览后确认。",
    error_RUN_PREVIEW_CONFIRMATION_REQUIRED: "必须明确确认冻结预览后才能运行。",
    error_RUN_NOT_EXECUTABLE: "冻结清单不可执行；没有伪造通过结果。",
    error_RUN_NOT_FOUND: "未找到该运行记录。",
    error_RUN_ALREADY_TERMINAL: "运行已结束；请刷新详情查看最终状态。",
    error_RUN_CANCEL_NOT_AVAILABLE: "当前运行不能取消；请刷新详情核对状态。",
    error_UI_RUN_SUBMISSION_BINDING_MISMATCH: "服务器返回的运行不属于本次提交；页面未认领或取消该运行。请刷新历史核对。",
    error_UI_GENERATION_CANCELLED: "生成已取消；迟到响应不会写入当前页面。",
    error_UI_APPROVAL_CONFIRMATION_REQUIRED: "请先勾选明确批准确认。",
    error_UI_REJECTION_REASON_REQUIRED: "请填写拒绝原因。",
  },
  en: {
    documentTitle: "intranet-script-core MVP1",
    skipToContent: "Skip to main content",
    localWorkbench: "MVP1 · OpenCode capability contract",
    appTitle: "Automation script generation core",
    productPositioning: "Core is limited to automation script generation and its deterministic lifecycle",
    introTitle: "Review, freeze, then run deterministically",
    introBody: "After approval, freeze tasks, profiles and data in an explicit order. Execution starts only after the preview is inspected and confirmed.",
    scopeNote: "Local project-local only · Operator local-operator",
    codeCapture: "MVP1 / RUN AFTER APPROVAL",
    codeWorkflow: "WORKFLOW / FACT LINE",
    codeTask: "01 / TASK",
    codeData: "02 / DATA",
    codePreflight: "03 / PREFLIGHT",
    codeBoundary: "LOCAL BOUNDARY",
    seal03: "SEALED · 03",
    seal04: "SEALED · 04",
    seal05: "SEALED · 05",
    seal06: "SEALED · 06",
    navTask: "Tasks",
    navData: "Data",
    navGeneration: "Generation & approval",
    navExecution: "Execution",
    navResults: "Results",
    navSettings: "Settings",
    workflowTitle: "Task passage track",
    stageTask: "Task",
    stageData: "Data",
    stageGeneration: "Generation",
    stageApproval: "Approval",
    stageExecution: "Execution",
    stageResults: "Results",
    statusWaiting: "Waiting",
    statusChecking: "Checking",
    statusReady: "Ready",
    statusBlocked: "Blocked",
    statusSealed: "Sealed",
    taskLedgerTitle: "Tasks",
    taskTitleLabel: "Task title",
    scenarioLabel: "Independent scenario",
    scenarioHint: "Paste one complete, independently verifiable scenario at a time.",
    createTask: "Record task",
    creatingTask: "Recording…",
    taskCreated: "Task recorded",
    createTaskFailed: "Task was not recorded. Check the content and try again.",
    loadingTasks: "Loading tasks…",
    noTasks: "No tasks yet. Record the first independent scenario to begin.",
    taskLoadFailed: "Tasks could not be loaded. Check the local service and try again.",
    retryTasks: "Retry tasks",
    recoveryStale: "Showing the last valid snapshot. Current storage is damaged, so this page is read-only.",
    recovery_CURRENT_STATE_INVALID: "Showing the last valid snapshot. Current storage is damaged, so this page is read-only.",
    recovery_CURRENT_STATE_MISSING: "Showing the last valid snapshot. Current storage is missing, so this page is read-only.",
    statusDraft: "Draft",
    statusArchived: "Archived",
    statusDataReady: "Data ready",
    statusDataBlocked: "Data blocked",
    statusUnknown: "Unknown status",
    selectTask: (title) => `Select task: ${title}`,
    choose: "Select",
    selected: "Selected",
    dataLedgerTitle: "Datasets",
    datasetNameLabel: "Dataset name",
    datasetFormMode: "Form mode",
    datasetJsonMode: "Advanced JSON",
    newDataset: "New",
    datasetRecordNameLabel: "Record name",
    datasetRecordEnabled: "Enable this record",
    addDatasetRecord: "+ Add record",
    duplicateDatasetRecord: "Duplicate",
    deleteDatasetRecord: "Delete",
    datasetFieldName: "Field name",
    datasetFieldType: "Type",
    datasetFieldValue: "Value",
    addDatasetField: "+ Add field",
    removeDatasetField: "Remove field",
    editDatasetRecord: (name) => `Edit record: ${name}`,
    datasetFieldNameAt: (index) => `Field name ${index}`,
    datasetFieldTypeAt: (index) => `Field type ${index}`,
    datasetFieldValueAt: (index) => `Field value ${index}`,
    datasetDraftUnsaved: "This dataset has unsaved changes.",
    discardDatasetDraft: "This dataset has unsaved changes. Discard them?",
    datasetJsonLabel: "JSON data",
    datasetJsonHint: "Set enabled: false on any record to park it. Nested fields and original types are preserved.",
    saveJson: "Save JSON",
    saveDataset: "Save dataset",
    savingJson: "Saving…",
    jsonSaved: "Dataset saved",
    saveJsonFailed: "The dataset was not saved. Fix the indicated issue and try again.",
    loadingDatasets: "Loading datasets…",
    noDatasets: "No datasets yet. Create the first record in the form to begin.",
    datasetLoadFailed: "Datasets could not be loaded. Check the local service and try again.",
    retryDatasets: "Retry datasets",
    recordCounts: ({ enabled, disabled }) => `${enabled} enabled · ${disabled} disabled`,
    version: (value) => `Version ${value}`,
    ready: "Preflight passed",
    blocked: "Needs attention",
    digestLabel: "Digest",
    secretsLabel: "Environment values",
    secretProvided: "provided",
    secretMissing: "missing",
    secretInvalid: "invalid",
    selectDataset: (name, version) => `Select dataset version: ${name}, version ${version}`,
    readinessTitle: "Binding & preflight",
    localRulesOnly: "Local rules only",
    selectedTask: "Selected task",
    selectedDataset: "Selected dataset version",
    nothingSelected: "Nothing selected",
    bindSelected: "Bind selected version",
    bindingSelected: "Binding…",
    datasetBound: "Dataset version bound",
    bindFailed: "Dataset version was not bound. Refresh the state and try again.",
    selectTaskForPreflight: "Select a task to see its preflight.",
    loadingPreflight: "Running local preflight…",
    preflightLoadFailed: "Preflight failed. Check the local service and try again.",
    dataPreflightReady: "Data preflight passed",
    dataPreflightBlocked: "Data preflight blocked",
    generationUnavailable: "Generation configuration is not ready.",
    generationReady: "Generation preflight passed; an immutable candidate can be created.",
    codeGeneration: "03–04 / GENERATE & HUMAN REVIEW",
    generationDeskTitle: "Script candidate workbench",
    candidateOnly: "Generation creates a candidate only; it never executes a script.",
    loadingDoctor: "Checking the OpenCode toolchain…",
    doctorReady: "OpenCode toolchain is ready",
    doctorBlocked: "OpenCode toolchain is blocked",
    doctorLoadFailed: "Toolchain diagnostics could not be loaded. Check the local service and retry.",
    retryDoctor: "Retry diagnostics",
    refreshGenerationReadiness: "Refresh compatibility (no model call)",
    refreshingGenerationReadiness: "Refreshing local status…",
    generationRefreshNote: "This only reads readiness from the local service; it does not start OpenCode or call the model endpoint.",
    runGenerationPreflight: "Run Generation preflight",
    runningGenerationPreflight: "Calling OpenCode/model…",
    generationPreflightWarning: "This action calls the configured OpenCode and model endpoint; page startup and status refresh do not.",
    toolchainLabel: "Capability contract",
    compatibilityStatusLabel: "Compatibility",
    compatibilityCompatible: "Compatible",
    compatibilityRevalidationRequired: "Revalidation required",
    compatibilityUnsupported: "Unsupported",
    detectedOpenCodeVersionLabel: "Detected OpenCode version",
    verifiedReferenceVersionLabel: "Verified reference version (provenance only)",
    openCodeExecutableLabel: "Native OpenCode executable",
    capabilityContractLabel: "Capability contract",
    diagnosticUnavailable: "Not detected",
    profilePassedToServiceLabel: "Generation profile passed to service",
    profileLoadedLabel: "Generation profile loaded",
    profilePassed: "Passed to service",
    profileNotPassed: "Not passed to service",
    profileLoaded: "Loaded",
    profileNotLoaded: "Not loaded",
    profileBindingUnknown: "Unknown",
    missingCapabilitiesTitle: "Missing OpenCode capabilities",
    missingCapabilitiesNone: "No missing capability was detected.",
    missingCapabilityFallback: "Missing capability",
    recoveryActionsTitle: "Next steps",
    recoveryActionFallback: "Correct the local configuration, then refresh compatibility.",
    generationBlockerFallback: (code) => `Generation is not ready. Follow the next steps below to recover. Diagnostic code: ${code}`,
    capability_cli_direct_spawn: "The native OpenCode executable can be spawned directly",
    capability_cli_required_command_arguments: "Required commands and argument shapes are supported",
    capability_cli_debug_config_json: "Debug configuration output is valid JSON",
    capability_cli_session_list_json: "Session listing output is valid JSON",
    capability_cli_session_delete: "Isolated sessions can be deleted",
    capability_cli_export_session_json: "Exported sessions are valid JSON transcripts",
    capability_config_pure_isolation: "Pure-mode configuration remains isolated",
    capability_config_permission_agent_options: "Permission and agent options match the reviewed contract",
    capability_events_generation_jsonl: "Generation events follow the reviewed JSONL protocol",
    capability_generation_completion_v1: "Generation completion follows the reviewed protocol",
    capability_transcript_export_envelope: "Exported transcripts use the reviewed envelope",
    capability_generation_role_output_v2: "Generation role output follows the reviewed protocol",
    capability_transcript_role_tool_contract: "Transcript role and tool evidence follows the reviewed contract",
    recovery_provide_generation_profile: "Pass the sealed Generation profile in the same PowerShell session that starts the service, then restart it.",
    recovery_verify_generation_profile: "Verify and seal the Generation profile again, restart the service, then refresh status.",
    recovery_select_compatible_opencode: "Select an OpenCode CLI that satisfies every missing capability, then choose “Run Generation preflight” to revalidate it.",
    recovery_revalidate_opencode_capabilities: "Select “Run Generation preflight” to revalidate OpenCode after upgrading or replacing the executable. This calls the configured OpenCode/model.",
    recovery_refresh_readiness: "Select “Refresh compatibility (no model call)” to read the latest local status.",
    profileLegend: "Select a reviewed execution profile",
    selectTaskForProfiles: "Select a task to see available profiles.",
    noGenerationProfiles: "No reviewed execution profiles are available.",
    profileApproved: "Reviewed",
    profileDigest: "Profile digest",
    generateCandidate: "Generate script candidate",
    generatingCandidate: "Generating candidate…",
    generationCreated: "Script candidate generated and awaiting human review",
    generationFailed: "No candidate was generated; nothing was approved or executed.",
    generationCancelled: "Generation was cancelled; late responses cannot update this page.",
    cancelGeneration: "Cancel generation",
    candidateLedgerTitle: "Script versions",
    selectTaskForScripts: "Select a task to see its candidate versions.",
    loadingScripts: "Loading script versions…",
    noScripts: "No script candidates yet. Generate the first version after preflight passes.",
    scriptLoadFailed: "Script versions could not be loaded. Try again.",
    retryScripts: "Retry versions",
    selectScript: (id, version) => `Review script version: ${id}, version ${version}`,
    scriptCandidate: "Candidate",
    scriptApproved: "Current approved",
    scriptRejected: "Rejected",
    selectCandidateForReview: "Select a candidate to inspect its plan, script, diff and provenance.",
    loadingScriptDetail: "Loading candidate details…",
    scriptDetailFailed: "Candidate details could not be loaded. Try again.",
    retryScriptDetail: "Retry details",
    scriptReviewTitle: "Script candidate review",
    versionLabel: "Version",
    lifecycleLabel: "Status",
    taskDigestLabel: "Task digest",
    scriptDigestLabel: "Script digest",
    datasetDigestLabel: "Dataset digest",
    profileDigestLabel: "Profile digest",
    currentPointerLabel: "Current approved pointer",
    noApprovedBaseline: "There is no approved baseline; all content below is new.",
    noContentChanges: "The candidate content matches the current approved version.",
    diffTitle: "Diff from current approved version",
    planTitle: "Planner plan",
    specTitle: "Candidate Playwright spec",
    filesTitle: "File manifest and contents",
    provenanceTitle: "Provenance and frozen versions",
    validationTitle: "Validation and role log",
    validationPassed: "Validation passed",
    validationBlocked: "Validation blocked",
    noRoleLogs: "No role log summary is available.",
    reviewPending: "No human decision yet",
    reviewApproved: "Approved by a human",
    reviewRejected: "Rejected by a human",
    approveConfirmation: "I inspected the diff and frozen digests and explicitly approve this version.",
    approveCandidate: "Approve as current script",
    approvingCandidate: "Approving…",
    approvalConfirmed: "This script version was explicitly approved",
    approveExplicitRequired: "Select the explicit approval confirmation first.",
    approvalFailed: "Approval did not complete; the current approved pointer is unchanged.",
    rejectReasonLabel: "Rejection reason",
    rejectReasonHint: "State what needs revision; the original candidate remains immutable.",
    rejectCandidate: "Reject candidate",
    rejectingCandidate: "Rejecting…",
    rejectionRecorded: "The rejection decision was recorded; candidate content is unchanged",
    rejectReasonRequired: "Enter a rejection reason.",
    rejectionFailed: "The rejection decision was not recorded. Refresh and try again.",
    reviewDraftSaved: "The review draft is preserved on this page.",
    generationActionTitle: "Script generation",
    generationLocked: "Opens after OpenCode preflight",
    generateScript: "Generate script",
    approvalActionTitle: "Human approval",
    approvalLocked: "Opens after candidate generation",
    approveScript: "Approve script",
    executionActionTitle: "Deterministic execution",
    runCode: "05 / RUN MANIFEST",
    refreshRunCatalog: "Refresh approved scripts",
    runGuidance: "Select each task's current approved version, set the order, then preview the frozen inputs.",
    loadingRunCatalog: "Loading current approved scripts…",
    noApprovedScripts: "There are no current approved scripts. Approve at least one candidate first.",
    runCatalogFailed: "Approved scripts could not be loaded. Check the local service and try again.",
    retryRunCatalog: "Retry approved scripts",
    runSelectionListLabel: "Approved script run order",
    selectApprovedScript: (taskTitle, scriptId, version) => `Select ${scriptId}, version ${version}, for ${taskTitle}`,
    runSelectionCount: (selected, available) => `${selected} of ${available} selected`,
    moveRunUp: (taskTitle) => `Move ${taskTitle} up`,
    moveRunDown: (taskTitle) => `Move ${taskTitle} down`,
    moveUp: "Move up",
    moveDown: "Move down",
    currentApprovedScript: "Current approved",
    nonExecutingScript: "Non-executing",
    healerFixme: "HEALER_FIXME · recorded as blocked / quarantined, never passed",
    previewRun: "Preview frozen manifest",
    previewingRun: "Freezing preview…",
    frozenPreviewCode: "FROZEN PREVIEW DIGEST",
    runPreviewTitle: "Pre-run review",
    runEligible: "Eligible: every frozen input satisfies the run policy.",
    runBlocked: "Blockers remain; confirmation records truthful blocked / quarantined facts only.",
    noRunBlockers: "No blockers",
    frozenTask: "Task",
    frozenScript: "Script",
    frozenProfile: "Profile",
    frozenDataset: "Dataset",
    frozenRecords: "Records",
    runConfirmation: "I inspected the order, frozen versions, digests and blockers.",
    confirmAndRun: "Confirm and run",
    runningRun: "Running…",
    stopWaiting: "Stop waiting",
    cancelRun: "Cancel run",
    cancellingRun: "Cancelling…",
    runPreviewDirty: "The selection or order changed; preview the frozen manifest again.",
    runPreviewFailed: "The frozen preview could not be created. Refresh approved scripts and try again.",
    runCreateFailed: "Run completion was not confirmed. Refresh history to inspect recorded facts.",
    runWaitStopped: "Stopped waiting. The server run may continue; refresh history to inspect it.",
    runCancelFailed: "Cancellation was not confirmed. Refresh the detail to inspect final status.",
    runCreated: "Run facts recorded",
    runCancelled: "Cancellation recorded; the final status remains a raw fact word.",
    runAlreadyFinished: "The run already ended; cancellation did not rewrite its final facts.",
    resultsActionTitle: "Run results",
    resultsCode: "06 / FACT RECORD",
    refreshRunHistory: "Refresh history",
    resultsGuidance: "Raw status words stay unchanged; blocked and quarantined are never counted as passed.",
    runHistoryTitle: "Run history",
    loadingRunHistory: "Loading run history…",
    noRunHistory: "There are no run records yet.",
    runHistoryFailed: "Run history could not be loaded. Check the local service and try again.",
    retryRunHistory: "Retry run history",
    runDetailTitle: "Result detail",
    selectRunDetail: "Select a run record to inspect its detail.",
    reloadRunDetail: "Refresh detail",
    loadingRunDetail: "Loading run detail…",
    runDetailFailed: "Run detail could not be loaded. Try again.",
    retryRunDetail: "Retry detail",
    runClassificationTitle: "Deterministic classification",
    runClassificationGuidance: "Versioned rules derive classification from native Playwright facts; raw status, expected status, outcome and retry words are never translated or rewritten.",
    runClassificationPolicy: "Policy version",
    runClassificationDigest: "Classification digest",
    runClassificationSourceDigest: "Source facts digest",
    runClassificationEntries: "Per-execution classification",
    maintenanceHandoffTitle: "Later-maintenance handoff",
    maintenanceHandoffNoDispatch: "This action only creates an immutable later-maintenance handoff reference; it does not invoke AI, Healer, OpenCode, a model, or MCP now.",
    maintenanceHandoffConfirmation: "I confirm that this only creates an immutable handoff reference for this Run and does not start AI or Healer.",
    createMaintenanceHandoff: "Create later-maintenance handoff",
    creatingMaintenanceHandoff: "Creating immutable maintenance handoff…",
    retryMaintenanceHandoff: "Retry later-maintenance handoff",
    maintenanceHandoffFailed: "The maintenance handoff was not created. Retry from the current result facts.",
    maintenanceHandoffCreated: "The maintenance handoff exists; dispatch remains not-invoked.",
    runArtifactsTitle: "Artifacts",
    noRunArtifacts: "The response returned no artifact metadata.",
    openArtifact: (artifactId) => `Open artifact ${artifactId}`,
    openingArtifact: (artifactId) => `Loading artifact ${artifactId}…`,
    retryArtifact: (artifactId) => `Retry artifact ${artifactId}`,
    openPlaywrightReport: (artifactId) => `Open Playwright report ${artifactId}`,
    openingReportSession: (artifactId) => `Creating report session ${artifactId}…`,
    retryReportSession: (artifactId) => `Retry report session ${artifactId}`,
    artifactFetchFailed: "This artifact could not be loaded. Try again.",
    reportSessionFetchFailed: "A secure report session could not be created. Try again.",
    reportSessionMetadataInvalid: "The HTML report has no valid selection order and cannot be opened safely.",
    artifactIdMissing: "The artifact id is missing, so its content cannot be loaded.",
    artifactReady: (artifactId) => `Artifact ${artifactId} is ready.`,
    reportSessionReady: "The Playwright report opened in a secure same-origin session.",
    runOrder: (order) => `Order ${String(order + 1).padStart(2, "0")}`,
    runStarted: "Started",
    runCompleted: "Completed",
    runDuration: "Duration",
    runRecords: "Records",
    runNoExecutions: "No execution detail is available.",
    runUnknown: "—",
    settingsTitle: "Local boundary",
    projectLabel: "Project",
    projectSelectorLabel: "Current project",
    projectSelectorHint: "The current data project is retained; sealed Generation-profile projects are listed for explicit selection.",
    switchProjectConfirm: "Switching projects clears the current project state in this page and discards unsaved dataset drafts; task text input is preserved. Continue?",
    operatorLabel: "Operator",
    networkLabel: "Control-service network",
    loopbackOnly: "Windows loopback only",
    sutBaseUrlLabel: "System under test URL",
    saveGenerationTarget: "Apply SUT URL",
    savingGenerationTarget: "Applying…",
    generationTargetSaved: "The SUT URL was updated; run Generation preflight again.",
    sutBaseUrlSessionHint: "Effective for this service session only. Updating it does not call a model, but invalidates the prior Generation preflight.",
    sutBaseUrlSealedHint: "This is a reviewed intranet target. Change it through review and resealing; the page will not bypass host approval.",
    sutBaseUrlUnavailable: "The service has not exposed an editable target.",
    targetPersistenceLabel: "Target scope",
    targetPersistenceSession: "Current service session",
    targetPersistenceSealed: "Sealed profile",
    generationTargetSaveFailed: "The SUT URL was not updated. Check the URL and target class.",
    blocker_DATASET_NOT_BOUND: "No JSON dataset version is bound",
    blocker_DATASET_NOT_FOUND: "The bound dataset version does not exist",
    blocker_DATASET_DIGEST_DRIFT: "The bound data changed; select its version again",
    blocker_DATASET_PREFLIGHT_BLOCKED: "JSON data contains missing or invalid fields",
    blocker_EXECUTION_PROFILE_NOT_READY: "Execution profile is not available yet",
    blocker_GENERATION_UNAVAILABLE: "Script generation opens after OpenCode preflight",
    blocker_ENV_SECRET_MISSING: "Environment value is missing",
    blocker_FIELD_MISSING: "Field is missing",
    blocker_FIELD_TYPE_MISMATCH: "Field types do not match",
    blocker_GENERATION_MODEL_PLACEHOLDER: "The model must be an explicit provider/model, not a placeholder",
    blocker_GENERATION_PROVIDER_PLACEHOLDER: "The provider cannot be a placeholder",
    blocker_GENERATION_CONFIGURATION_BLOCKED: "The fixed OpenCode combination is not ready",
    blocker_GENERATION_PROFILE_NOT_READY: "The execution profile is not reviewed or available",
    blocker_GENERATION_PROFILE_INLINE_TARGET_FORBIDDEN: "Profiles must reference a governed target and cannot inline a URL",
    blocker_GENERATION_ADAPTER_NOT_CONFIGURED: "The OpenCode generation adapter is not configured",
    blocker_GENERATION_AUTHENTICATION_FAILED: "OpenCode authorization failed",
    blocker_GENERATION_DIAGNOSTIC_EXPIRED: "The toolchain diagnostic expired; run it again",
    blocker_GENERATION_DIAGNOSTIC_FAILED: "The toolchain diagnostic failed",
    blocker_GENERATION_MODEL_UNSUPPORTED: "The model is outside the fixed supported combination",
    blocker_GENERATION_PROVIDER_UNSUPPORTED: "The provider is outside the fixed supported combination",
    blocker_GENERATION_TOOLING_NOT_READY: "The official roles or browser tooling are not ready",
    blocker_GENERATION_PROFILE_PATH_MISSING: "The service did not receive the Generation profile; set it in the same PowerShell session and restart the service",
    blocker_GENERATION_PROJECT_SCOPE_MISMATCH: "The current project does not match the sealed Generation profile; select the profile's project",
    blocker_GENERATION_OPENCODE_CLI_IDENTITY_INVALID: "OpenCode executable identity verification failed; reinstall or select a supported native CLI",
    blocker_GENERATION_OPENCODE_CAPABILITY_UNSUPPORTED: "This OpenCode CLI does not satisfy the Generation capability contract; inspect the missing capabilities",
    blocker_GENERATION_DOCTOR_NOT_RUN: "OpenCode capabilities require revalidation",
    blocker_GENERATION_DOCTOR_RECEIPT_EXPIRED: "Compatibility verification expired; revalidate after an upgrade, replacement, or extended delay",
    blocker_GENERATION_OPENCODE_CLI_UNAVAILABLE: "The configured native OpenCode executable cannot be spawned directly; check its path and revalidate",
    blocker_GENERATION_OPENCODE_AUTH_MODEL_PREFLIGHT_FAILED: "OpenCode authorization or model preflight failed; check the local provider configuration and retry",
    blocker_GENERATION_OPENCODE_MODEL_DISCOVERY_FAILED: "OpenCode model discovery failed; check the local provider configuration",
    blocker_GENERATION_OPENCODE_MCP_NOT_READY: "OpenCode MCP configuration does not satisfy the reviewed contract; restore isolation and revalidate",
    blocker_GENERATION_OPENCODE_EFFECTIVE_CONFIG_INVALID: "The effective OpenCode configuration does not satisfy the JSON and isolation contract; correct it and revalidate",
    blocker_GENERATION_OPENCODE_SESSION_CLEANUP_FAILED: "The isolated OpenCode session could not be cleaned up safely; Generation remains closed until cleanup is fixed",
    blocker_GENERATION_TOOL_IDENTITY_CHANGED: "The OpenCode or bundled-tool identity changed after doctor verification; revalidation is required",
    blocker_GENERATION_SEAL_IDENTITY_CHANGED: "The sealed Generation profile changed after verification; seal it again and restart the service",
    blocker_GENERATION_TARGET_BINDING_CHANGED: "The reviewed target binding changed after verification; review and verify it again",
    recovery_select_generation_project: "Switch to the project bound by the sealed Generation profile; the page will reload that project's data.",
    blocker_RUN_SCRIPT_NON_EXECUTING: "The approved script contains HEALER_FIXME; only blocked / quarantined may be recorded",
    blocker_RUN_NOT_EXECUTABLE: "The frozen manifest is not currently executable",
    error_DATASET_JSON_INVALID: "The JSON is invalid. Fix its syntax and try again.",
    error_GENERATION_BASE_URL_INVALID: "The SUT URL is invalid. Use an http/https URL without credentials, query text, or a fragment.",
    error_GENERATION_BASE_URL_NOT_LOOPBACK: "This profile allows only localhost, 127.0.0.1, or ::1.",
    error_GENERATION_TARGET_UI_REVIEW_REQUIRED: "A reviewed intranet target must be reviewed and sealed again; it cannot be changed in a running service.",
    error_GENERATION_TARGET_INPUT_INVALID: "Submit exactly one SUT URL.",
    error_GENERATION_TARGET_CONFIGURATION_UNAVAILABLE: "This Generation runtime does not support target changes from the page.",
    error_UI_DATASET_RECORDS_REQUIRED: "At least one data record is required.",
    error_UI_DATASET_RECORD_NAME_INVALID: "Every record needs a unique name.",
    error_UI_DATASET_FIELD_NAME_INVALID: "Every field needs a unique name.",
    error_UI_DATASET_VALUE_INVALID: "Object and array values must contain valid JSON.",
    error_UI_DATASET_NUMBER_INVALID: "Number fields must contain a finite number and cannot be empty.",
    error_UI_DATASET_NO_ENABLED_RECORDS: "At least one record must be enabled.",
    error_DATASET_NO_ENABLED_RECORDS: "At least one record must be enabled.",
    error_DATASET_RECORD_INVALID: "Every item in records must be a valid record.",
    error_DATASET_VERSION_CONFLICT: "The dataset version changed. Refresh before editing the latest version.",
    error_TASK_VERSION_CONFLICT: "The task version changed. Refresh and try again.",
    error_DATASET_NOT_FOUND: "The selected dataset version was not found.",
    error_TASK_NOT_FOUND: "The selected task was not found.",
    error_WORKBENCH_RECOVERY_REQUIRED: "Current storage requires recovery; the page remains read-only.",
    error_ACTOR_FORBIDDEN: "The current operator cannot modify this workbench.",
    error_PROJECT_REQUIRED: "The local project scope is missing.",
    error_IDEMPOTENCY_KEY_REQUIRED: "The idempotency key is missing, so nothing was changed.",
    error_ACTOR_REQUIRED: "The local operator identity is missing.",
    error_PROJECT_ID_INVALID: "The local project identifier is invalid.",
    error_IDEMPOTENCY_KEY_INVALID: "The idempotency key is invalid, so nothing was changed.",
    error_IDEMPOTENCY_KEY_REUSED: "This idempotency key was used for different content; the operation was not repeated.",
    error_AUTOMATION_TASK_NOT_FOUND: "The selected task was not found.",
    error_AUTOMATION_TASK_VERSION_CONFLICT: "The task version changed. Refresh and try again.",
    error_AUTOMATION_TASK_ALREADY_ARCHIVED: "The task is already archived.",
    error_AUTOMATION_TASK_NOT_ARCHIVED: "The task is not archived.",
    error_COMPATIBILITY_PROJECTION_MISSING: "The task compatibility projection is incomplete; the operation stopped.",
    error_COMPATIBILITY_PROJECTION_DRIFT: "The task compatibility projection drifted; the operation stopped.",
    error_TITLE_REQUIRED: "Enter a task title.",
    error_TITLE_TOO_LONG: "The task title must be 160 characters or fewer.",
    error_SCENARIO_REQUIRED: "Paste one independent scenario.",
    error_SCENARIO_TOO_LONG: "The scenario must be 20,000 characters or fewer.",
    error_DATASET_NAME_INVALID: "Dataset names may use letters, numbers, dots, underscores and hyphens, up to 80 characters.",
    error_DATASET_NAME_EXISTS: "A dataset with this name already exists in the current project.",
    error_DATASET_JSON_TOO_LARGE: "The JSON data exceeds the local size limit.",
    error_DATASET_RECORDS_REQUIRED: "JSON must contain one non-empty records array.",
    error_DATASET_ENVELOPE_KEYS_INVALID: "The JSON top level may contain only records.",
    error_DATASET_RECORD_LIMIT_EXCEEDED: "The JSON contains too many records for the local limit.",
    error_DATASET_RECORD_KEYS_INVALID: "Records may contain only name, enabled and data.",
    error_DATASET_RECORD_NAME_INVALID: "Every record needs a unique name of 120 characters or fewer.",
    error_DATASET_RECORD_ENABLED_INVALID: "enabled must be true or false.",
    error_DATASET_NESTING_TOO_DEEP: "The JSON exceeds the local nesting limit.",
    error_DATASET_DANGEROUS_KEY: "The JSON contains a forbidden object key.",
    error_DATASET_LEAF_LIMIT_EXCEEDED: "The JSON contains too many values for the local limit.",
    error_DATASET_SECRET_REF_INVALID: "Environment references must use the exact ${env:KEY} form.",
    error_WORKBENCH_RECOVERY_NOT_REQUIRED: "Current storage is valid and does not need recovery.",
    error_WORKBENCH_STATE_INVALID: "The workbench state is invalid; the page remains read-only.",
    error_REQUEST_BODY_TOO_LARGE: "The request exceeds the local size limit.",
    error_REQUEST_JSON_INVALID: "The request JSON is invalid.",
    error_REQUEST_JSON_OBJECT_REQUIRED: "The request body must be a JSON object.",
    error_TASK_ID_INVALID: "The task identifier is invalid.",
    error_INTRANET_ROUTE_NOT_FOUND: "The intranet workbench route was not found.",
    error_INTRANET_INTERNAL_ERROR: "The local workbench hit an internal error; no write is confirmed.",
    error_GENERATION_UNAVAILABLE: "Script generation opens after OpenCode preflight.",
    error_SCRIPT_APPROVAL_UNAVAILABLE: "Human approval opens after a candidate script is generated.",
    error_EXECUTION_REQUIRES_PROJECT_RUN: "Use the project Run contract to freeze inputs and execute deterministically.",
    error_RESULTS_REQUIRE_PROJECT_RUN: "Results open after the project Run contract records a run.",
    error_WORKBENCH_TRANSACTION_RECOVERY_REQUIRED: "The local transaction rollback is incomplete; preserve backups and recover before writing.",
    error_GENERATION_CONFIGURATION_BLOCKED: "The fixed OpenCode combination is not ready; no generation process started.",
    error_GENERATION_FRESHNESS_CHANGED: "The task or binding changed during generation; the late candidate was not published.",
    error_GENERATION_ROLE_TOOL_VIOLATION: "A role used an unauthorized tool; generation was isolated.",
    error_GENERATION_FILE_MANIFEST_UNEXPECTED: "Generation produced an undeclared file; no candidate was published.",
    error_GENERATION_ADAPTER_NOT_CONFIGURED: "The OpenCode generation adapter is not configured; generation did not start.",
    error_GENERATION_AUTHENTICATION_FAILED: "OpenCode authorization failed; no candidate was published.",
    error_GENERATION_CANCELLED: "Generation was cancelled; no candidate was published.",
    error_GENERATION_DIAGNOSTIC_EXPIRED: "The toolchain diagnostic expired. Run it again before generating.",
    error_GENERATION_DIAGNOSTIC_FAILED: "The toolchain diagnostic failed; generation did not start.",
    error_GENERATION_DOCTOR_CHANGED: "The toolchain diagnostic changed during generation; no candidate was published.",
    error_GENERATION_DOCTOR_RECEIPT_MISSING: "The toolchain diagnostic receipt is missing; generation did not start.",
    error_GENERATION_FILE_MANIFEST_INVALID: "The generated file manifest is invalid; no candidate was published.",
    error_GENERATION_MODEL_UNSUPPORTED: "The model is outside the fixed supported combination; generation did not start.",
    error_GENERATION_OUTPUT_INVALID: "The role output is incomplete or invalid; no candidate was published.",
    error_GENERATION_PROFILE_CHANGED: "The execution profile changed during generation; no candidate was published.",
    error_GENERATION_PROFILE_NOT_FOUND: "The selected reviewed execution profile was not found.",
    error_GENERATION_PROVIDER_UNSUPPORTED: "The provider is outside the fixed supported combination; generation did not start.",
    error_GENERATION_ROLE_CONTRACT_VIOLATION: "The official role sequence or handoff violated its contract; no candidate was published.",
    error_GENERATION_ROLE_PATH_VIOLATION: "A role wrote to an unauthorized path; no candidate was published.",
    error_GENERATION_SPEC_MANIFEST_MISMATCH: "The spec and file manifest do not match; no candidate was published.",
    error_GENERATION_TOOLCHAIN_CHANGED: "The fixed toolchain changed during generation; no candidate was published.",
    error_GENERATION_TOOLING_NOT_READY: "The official roles or browser tooling are not ready; generation did not start.",
    error_SCRIPT_VERSION_NOT_FOUND: "The selected script version was not found.",
    error_SCRIPT_VERSION_CONFLICT: "The script version changed. Refresh and try again.",
    error_SCRIPT_VERSION_DIGEST_MISMATCH: "The script digest changed. Refresh and try again.",
    error_SCRIPT_APPROVAL_CONFIRMATION_REQUIRED: "Explicit confirmation is required before approval.",
    error_SCRIPT_APPROVED_POINTER_CONFLICT: "The current approved version changed. Inspect the diff again.",
    error_SCRIPT_REJECTION_REASON_REQUIRED: "Enter a rejection reason.",
    error_SCRIPT_VERSION_ALREADY_REVIEWED: "This candidate already has a human decision and cannot be overwritten in place.",
    error_SCRIPT_VERSION_ARCHIVED: "This candidate is archived and cannot be approved or rejected.",
    error_SCRIPT_VERSION_FRESHNESS_CONFLICT: "The candidate version or digest changed. Refresh and try again.",
    error_SCRIPT_APPROVAL_FRESHNESS_BLOCKED: "Frozen inputs changed before approval. Generate and review a new candidate.",
    error_SCRIPT_APPROVAL_POINTER_CONFLICT: "The current approved version changed. Inspect the diff again.",
    error_RUN_TASK_DRIFT: "The task changed. Refresh approved scripts and preview again.",
    error_RUN_SCRIPT_DRIFT: "The script version changed. Refresh and preview again.",
    error_RUN_PROFILE_DRIFT: "The execution profile changed. Refresh and preview again.",
    error_RUN_DATASET_DRIFT: "The dataset version changed. Refresh and preview again.",
    error_RUN_PREVIEW_DRIFT: "The frozen preview expired. Preview again before confirming.",
    error_RUN_PREVIEW_CONFIRMATION_REQUIRED: "Explicit confirmation of the frozen preview is required.",
    error_RUN_NOT_EXECUTABLE: "The frozen manifest is not executable; no passing result was fabricated.",
    error_RUN_NOT_FOUND: "The run record was not found.",
    error_RUN_ALREADY_TERMINAL: "The run already ended. Refresh detail for its final status.",
    error_RUN_CANCEL_NOT_AVAILABLE: "This run cannot be cancelled. Refresh detail to inspect its status.",
    error_UI_RUN_SUBMISSION_BINDING_MISMATCH: "The returned Run does not belong to this submission; this page did not adopt or cancel it. Refresh history to inspect facts.",
    error_UI_GENERATION_CANCELLED: "Generation was cancelled; late responses cannot update this page.",
    error_UI_APPROVAL_CONFIRMATION_REQUIRED: "Select the explicit approval confirmation first.",
    error_UI_REJECTION_REASON_REQUIRED: "Enter a rejection reason.",
  },
};

const state = {
  locale: readLocale(),
  projectId: readProjectId(),
  projectHistory: readProjectHistory(),
  availableProjectIds: [],
  projectResolved: false,
  generationProjectMatched: false,
  loadedProjectId: null,
  tasks: [],
  datasets: [],
  tasksPending: true,
  datasetsPending: true,
  taskLoadError: null,
  datasetLoadError: null,
  tasksEpoch: 0,
  tasksController: null,
  datasetsEpoch: 0,
  datasetsController: null,
  selectedTaskId: null,
  selectedDatasetId: null,
  datasetEditorMode: "form",
  datasetDraft: emptyDatasetDraft(),
  datasetDraftDirty: false,
  datasetJsonDraftText: "",
  datasetJsonDraftEdited: false,
  activeDatasetRecordIndex: 0,
  datasetValueDrafts: new Map(),
  preflight: null,
  preflightError: null,
  preflightPending: false,
  preflightEpoch: 0,
  preflightController: null,
  bindingEpoch: 0,
  bindingController: null,
  doctor: null,
  doctorError: null,
  doctorPending: true,
  doctorOperation: "refresh",
  doctorEpoch: 0,
  doctorController: null,
  targetConfiguration: null,
  generationTargetPending: false,
  generationTargetError: null,
  selectedProfileKey: null,
  scriptVersions: [],
  currentApproved: null,
  scriptsPending: false,
  scriptLoadError: null,
  scriptsEpoch: 0,
  scriptsController: null,
  selectedScriptId: null,
  scriptDetail: null,
  scriptDetailPending: false,
  scriptDetailError: null,
  detailEpoch: 0,
  detailController: null,
  generationPending: false,
  generationError: null,
  generationEpoch: 0,
  generationController: null,
  reviewPending: false,
  reviewError: null,
  reviewEpoch: 0,
  reviewController: null,
  reviewDrafts: new Map(),
  runCatalog: [],
  runCatalogPending: true,
  runCatalogError: null,
  runCatalogEpoch: 0,
  runCatalogController: null,
  runSelectionIds: [],
  runPreview: null,
  runPreviewPending: false,
  runPreviewError: null,
  runPreviewEpoch: 0,
  runPreviewController: null,
  runPreviewDirty: false,
  runPending: false,
  runError: null,
  runEpoch: 0,
  runController: null,
  runDiscoveryTimer: null,
  runDiscoveryController: null,
  activeRunId: null,
  activeRunSubmission: null,
  projectRunActive: false,
  runCancelPending: false,
  runCancelEpoch: 0,
  runCancelController: null,
  runHistory: [],
  runHistoryPending: true,
  runHistoryError: null,
  runHistoryEpoch: 0,
  runHistoryController: null,
  selectedRunId: null,
  runDetail: null,
  runDetailPending: false,
  runDetailError: null,
  runDetailEpoch: 0,
  runDetailController: null,
  artifactTransfers: new Map(),
  artifactObjectUrls: new Set(),
  maintenanceHandoffOperations: new Map(),
  maintenanceHandoffConfirmations: new Set(),
  taskFormError: null,
  datasetFormError: null,
  taskMutationPending: false,
  datasetMutationPending: false,
  recovery: { source: "current", stale: false },
};

const elements = {
  scopeNote: document.querySelector("#scopeNote"),
  projectSelector: document.querySelector("#projectSelector"),
  generationTargetForm: document.querySelector("#generationTargetForm"),
  sutBaseUrl: document.querySelector("#sutBaseUrl"),
  sutBaseUrlHint: document.querySelector("#sutBaseUrlHint"),
  saveGenerationTarget: document.querySelector("#saveGenerationTarget"),
  generationTargetError: document.querySelector("#generationTargetError"),
  targetPersistence: document.querySelector("#targetPersistence"),
  taskList: document.querySelector("#taskList"),
  taskCount: document.querySelector("#taskCount"),
  recoveryBanner: document.querySelector("#recoveryBanner"),
  taskForm: document.querySelector("#taskForm"),
  taskFormError: document.querySelector("#taskFormError"),
  toast: document.querySelector("#toast"),
  datasetForm: document.querySelector("#datasetForm"),
  datasetFormError: document.querySelector("#datasetFormError"),
  datasetName: document.querySelector("#datasetName"),
  datasetFormMode: document.querySelector("#datasetFormMode"),
  datasetJsonMode: document.querySelector("#datasetJsonMode"),
  newDataset: document.querySelector("#newDataset"),
  datasetFormEditor: document.querySelector("#datasetFormEditor"),
  datasetJsonEditor: document.querySelector("#datasetJsonEditor"),
  datasetJson: document.querySelector("#datasetJson"),
  datasetRecordTabs: document.querySelector("#datasetRecordTabs"),
  datasetRecordName: document.querySelector("#datasetRecordName"),
  datasetRecordEnabled: document.querySelector("#datasetRecordEnabled"),
  datasetFieldRows: document.querySelector("#datasetFieldRows"),
  addDatasetRecord: document.querySelector("#addDatasetRecord"),
  duplicateDatasetRecord: document.querySelector("#duplicateDatasetRecord"),
  deleteDatasetRecord: document.querySelector("#deleteDatasetRecord"),
  addDatasetField: document.querySelector("#addDatasetField"),
  datasetDraftStatus: document.querySelector("#datasetDraftStatus"),
  datasetList: document.querySelector("#datasetList"),
  datasetCount: document.querySelector("#datasetCount"),
  selectedTaskSummary: document.querySelector("#selectedTaskSummary"),
  selectedDatasetSummary: document.querySelector("#selectedDatasetSummary"),
  bindDataset: document.querySelector("#bindDataset"),
  preflightStatus: document.querySelector("#preflightStatus"),
  generationDoctor: document.querySelector("#generationDoctor"),
  generationRefresh: document.querySelector("#generationRefresh"),
  generationPreflight: document.querySelector("#generationPreflight"),
  profilePicker: document.querySelector("#profilePicker"),
  generateScript: document.querySelector("#generateScript"),
  cancelGeneration: document.querySelector("#cancelGeneration"),
  generationError: document.querySelector("#generationError"),
  scriptVersionList: document.querySelector("#scriptVersionList"),
  scriptVersionCount: document.querySelector("#scriptVersionCount"),
  scriptReview: document.querySelector("#scriptReview"),
  scriptReviewEmpty: document.querySelector("#scriptReviewEmpty"),
  scriptReviewContent: document.querySelector("#scriptReviewContent"),
  scriptReviewIdentity: document.querySelector("#scriptReviewIdentity"),
  scriptReviewStatus: document.querySelector("#scriptReviewStatus"),
  scriptDigestFacts: document.querySelector("#scriptDigestFacts"),
  reviewDecisionSummary: document.querySelector("#reviewDecisionSummary"),
  scriptDiff: document.querySelector("#scriptDiff"),
  scriptPlanPath: document.querySelector("#scriptPlanPath"),
  scriptPlan: document.querySelector("#scriptPlan"),
  scriptSpecPath: document.querySelector("#scriptSpecPath"),
  scriptSpec: document.querySelector("#scriptSpec"),
  scriptFiles: document.querySelector("#scriptFiles"),
  scriptProvenance: document.querySelector("#scriptProvenance"),
  scriptValidation: document.querySelector("#scriptValidation"),
  scriptLogSummary: document.querySelector("#scriptLogSummary"),
  approveForm: document.querySelector("#approveForm"),
  approveConfirmation: document.querySelector("#approveConfirmation"),
  approveScript: document.querySelector("#approveScript"),
  rejectForm: document.querySelector("#rejectForm"),
  rejectReason: document.querySelector("#rejectReason"),
  rejectScript: document.querySelector("#rejectScript"),
  reviewDirty: document.querySelector("#reviewDirty"),
  reviewError: document.querySelector("#reviewError"),
  refreshRunCatalog: document.querySelector("#refreshRunCatalog"),
  runCatalogStatus: document.querySelector("#runCatalogStatus"),
  runSelectionList: document.querySelector("#runSelectionList"),
  runSelectionCount: document.querySelector("#runSelectionCount"),
  previewRun: document.querySelector("#previewRun"),
  runPreviewPanel: document.querySelector("#runPreviewPanel"),
  runPreviewDigest: document.querySelector("#runPreviewDigest"),
  runEligibility: document.querySelector("#runEligibility"),
  runPreviewBlockers: document.querySelector("#runPreviewBlockers"),
  runPreviewSelections: document.querySelector("#runPreviewSelections"),
  runConfirmForm: document.querySelector("#runConfirmForm"),
  runConfirmation: document.querySelector("#runConfirmation"),
  createRun: document.querySelector("#createRun"),
  cancelRun: document.querySelector("#cancelRun"),
  runDirty: document.querySelector("#runDirty"),
  runError: document.querySelector("#runError"),
  refreshRunHistory: document.querySelector("#refreshRunHistory"),
  runHistoryStatus: document.querySelector("#runHistoryStatus"),
  runHistoryList: document.querySelector("#runHistoryList"),
  runDetailEmpty: document.querySelector("#runDetailEmpty"),
  runDetailContent: document.querySelector("#runDetailContent"),
  runResultId: document.querySelector("#runResultId"),
  runResultStatus: document.querySelector("#runResultStatus"),
  reloadRunDetail: document.querySelector("#reloadRunDetail"),
  runResultSummary: document.querySelector("#runResultSummary"),
  runExecutions: document.querySelector("#runExecutions"),
  runArtifacts: document.querySelector("#runArtifacts"),
  runHistoryError: document.querySelector("#runHistoryError"),
};

document.querySelectorAll("[data-locale]").forEach((button) => {
  button.addEventListener("click", () => setLocale(button.dataset.locale));
});
elements.taskForm?.addEventListener("submit", createTask);
elements.datasetForm?.addEventListener("submit", saveDataset);
elements.projectSelector?.addEventListener("change", changeProject);
elements.generationTargetForm?.addEventListener("submit", saveGenerationTarget);
elements.datasetName?.addEventListener("input", updateDatasetName);
elements.datasetFormMode?.addEventListener("click", () => switchDatasetEditorMode("form"));
elements.datasetJsonMode?.addEventListener("click", () => switchDatasetEditorMode("json"));
elements.newDataset?.addEventListener("click", startNewDataset);
elements.datasetJson?.addEventListener("input", markDatasetDraftDirty);
elements.datasetRecordName?.addEventListener("input", updateDatasetRecordName);
elements.datasetRecordEnabled?.addEventListener("change", updateDatasetRecordEnabled);
elements.addDatasetRecord?.addEventListener("click", addDatasetRecord);
elements.duplicateDatasetRecord?.addEventListener("click", duplicateDatasetRecord);
elements.deleteDatasetRecord?.addEventListener("click", deleteDatasetRecord);
elements.addDatasetField?.addEventListener("click", addDatasetField);
elements.bindDataset?.addEventListener("click", bindDataset);
elements.generationRefresh?.addEventListener("click", loadGenerationDoctor);
elements.generationPreflight?.addEventListener("click", runGenerationPreflight);
elements.generateScript?.addEventListener("click", generateCandidate);
elements.cancelGeneration?.addEventListener("click", () => cancelGeneration(false));
elements.approveForm?.addEventListener("submit", approveCandidate);
elements.rejectForm?.addEventListener("submit", rejectCandidate);
elements.approveConfirmation?.addEventListener("change", saveReviewDraft);
elements.rejectReason?.addEventListener("input", saveReviewDraft);
elements.refreshRunCatalog?.addEventListener("click", loadRunCatalog);
elements.previewRun?.addEventListener("click", previewRun);
elements.runConfirmation?.addEventListener("change", renderRunControls);
elements.runConfirmForm?.addEventListener("submit", createRun);
elements.cancelRun?.addEventListener("click", cancelActiveRun);
elements.refreshRunHistory?.addEventListener("click", loadRunHistory);
elements.reloadRunDetail?.addEventListener("click", () => {
  if (state.selectedRunId) loadRunDetail(state.selectedRunId);
});
globalThis.addEventListener("pagehide", disposeArtifactResources);

applyLocale();
renderLocalSettings();
renderDatasetEditor();
loadGenerationDoctor();

function readLocale() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "zh";
  } catch {
    return "zh";
  }
}

function readProjectId() {
  try {
    const stored = localStorage.getItem(PROJECT_STORAGE_KEY);
    return isValidProjectId(stored) ? stored : DEFAULT_PROJECT_ID;
  } catch {
    return DEFAULT_PROJECT_ID;
  }
}

function writeProjectId(projectId) {
  try {
    localStorage.setItem(PROJECT_STORAGE_KEY, projectId);
  } catch {
    // A storage-denied browser can still use the current page scope.
  }
}

function readProjectHistory() {
  try {
    const raw = localStorage.getItem(PROJECT_HISTORY_STORAGE_KEY);
    if (typeof raw !== "string" || raw.length > 4_096) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const history = [];
    for (const projectId of parsed) {
      if (!isValidProjectId(projectId) || history.includes(projectId)) continue;
      history.push(projectId);
      if (history.length === PROJECT_HISTORY_LIMIT) break;
    }
    return history;
  } catch {
    return [];
  }
}

function rememberProjectIds(...projectIds) {
  state.projectHistory = [...new Set([
    ...projectIds.filter(isValidProjectId),
    ...state.projectHistory.filter(isValidProjectId),
  ])].slice(0, PROJECT_HISTORY_LIMIT);
  try {
    localStorage.setItem(PROJECT_HISTORY_STORAGE_KEY, JSON.stringify(state.projectHistory));
  } catch {
    // A storage-denied browser still keeps this page's bounded project history.
  }
}

function isValidProjectId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(value);
}

function setLocale(locale) {
  state.locale = locale === "en" ? "en" : "zh";
  try {
    localStorage.setItem(STORAGE_KEY, state.locale);
  } catch {
    // A blocked localStorage must not prevent language switching for this session.
  }
  applyLocale();
  renderTasks();
  renderDatasets();
  renderDatasetEditor();
  renderBinding();
  renderPreflight();
  renderWorkflow();
  renderDoctor();
  renderProfiles();
  renderScriptVersions();
  renderScriptReview();
  renderGenerationControls();
  renderRunCatalog();
  renderRunPreview();
  renderRunControls();
  renderRunHistory();
  renderRunDetail();
  renderFormErrors();
}

function applyLocale() {
  const dictionary = copy[state.locale];
  document.documentElement.lang = state.locale === "en" ? "en" : "zh-CN";
  document.title = dictionary.documentTitle;
  document.querySelectorAll("[data-i18n]").forEach((element) => {
    const value = dictionary[element.dataset.i18n];
    if (value) element.textContent = value;
  });
  document.querySelectorAll("[data-locale]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.locale === state.locale));
  });
  if (elements.runSelectionList) {
    elements.runSelectionList.setAttribute("aria-label", dictionary.runSelectionListLabel);
  }
  renderLocalSettings();
  renderRecovery();
}

function syncDoctorSettings(payload) {
  const projectBinding = payload?.projectBinding || {};
  state.availableProjectIds = Array.isArray(projectBinding.availableProjectIds)
    ? [...new Set(projectBinding.availableProjectIds.filter(isValidProjectId))].sort()
    : [];
  state.targetConfiguration = normalizeTargetConfiguration(payload?.targetConfiguration);
  renderLocalSettings();
  const resolved = isValidProjectId(projectBinding.requestedProjectId)
    && projectBinding.requestedProjectId === state.projectId;
  state.generationProjectMatched = resolved && projectBinding.matched === true;
  if (resolved) resolveProjectScope();
  else suspendProjectScope();
  return false;
}

function resolveProjectScope() {
  const needsLoad = state.loadedProjectId !== state.projectId;
  state.projectResolved = true;
  state.loadedProjectId = state.projectId;
  renderRecovery();
  renderLocalSettings();
  if (!needsLoad) return;
  loadTasks();
  loadDatasets();
  loadRunHistory();
}

function suspendProjectScope() {
  if (state.projectResolved) {
    state.tasksController?.abort();
    state.datasetsController?.abort();
    state.tasksEpoch += 1;
    state.datasetsEpoch += 1;
    cancelTaskScopedRequests();
    cancelRunScopedRequests();
  }
  state.projectResolved = false;
  state.generationProjectMatched = false;
  renderRecovery();
  renderLocalSettings();
}

function switchProjectInPage(nextProjectId) {
  if (
    !isValidProjectId(nextProjectId)
    || nextProjectId === state.projectId
    || isProjectSwitchBlocked()
  ) return;
  const previousProjectId = state.projectId;
  suspendProjectScope();
  state.tasks = [];
  state.datasets = [];
  state.selectedTaskId = null;
  state.selectedDatasetId = null;
  state.tasksPending = true;
  state.datasetsPending = true;
  state.taskLoadError = null;
  state.datasetLoadError = null;
  resetRunScopedState();
  state.recovery = { source: "current", stale: false };
  resetTaskScopedState();
  hydrateDatasetDraft(null);
  state.projectId = nextProjectId;
  rememberProjectIds(previousProjectId, nextProjectId);
  state.generationProjectMatched = false;
  state.loadedProjectId = null;
  writeProjectId(nextProjectId);
  renderLocalSettings();
  renderTasks();
  renderDatasets();
  renderDatasetEditor();
  renderBinding();
  renderWorkflow();
  renderRunCatalog();
  renderRunPreview();
  renderRunControls();
  renderRunHistory();
  renderRunDetail();
  loadGenerationDoctor();
}

function normalizeTargetConfiguration(value) {
  if (!value || typeof value !== "object") return null;
  if (
    value.targetClass === "neutral-loopback"
    && value.editable === true
    && value.persistence === "service-session"
    && typeof value.baseUrl === "string"
  ) {
    try {
      const parsed = new URL(value.baseUrl);
      const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
      if (
        !["http:", "https:"].includes(parsed.protocol)
        || !["127.0.0.1", "::1", "localhost"].includes(hostname)
        || parsed.username
        || parsed.password
        || parsed.search
        || parsed.hash
      ) return null;
      return { ...value };
    } catch {
      return null;
    }
  }
  if (
    value.targetClass === "reviewed-intranet"
    && value.editable === false
    && value.persistence === "sealed-profile"
    && value.baseUrl === null
  ) return { ...value };
  return null;
}

function renderLocalSettings() {
  const dictionary = copy[state.locale];
  if (elements.scopeNote) {
    elements.scopeNote.textContent = state.locale === "en"
      ? `Local ${state.projectId} only · Operator ${ACTOR_ID}`
      : `仅限本机 ${state.projectId} · 操作人 ${ACTOR_ID}`;
  }
  if (elements.projectSelector) {
    const projectIds = [...new Set([
      state.projectId,
      ...state.projectHistory,
      ...state.availableProjectIds,
    ])].sort();
    elements.projectSelector.innerHTML = "";
    for (const projectId of projectIds) {
      const option = document.createElement("option");
      option.value = projectId;
      option.textContent = projectId;
      option.selected = projectId === state.projectId;
      elements.projectSelector.append(option);
    }
    elements.projectSelector.disabled = projectIds.length < 2 || isProjectSwitchBlocked();
  }
  const configuration = state.targetConfiguration;
  const editable = Boolean(
    configuration?.editable
    && state.projectResolved
    && state.generationProjectMatched
  );
  const stale = Boolean(state.recovery?.stale || state.recovery?.source === "last-good");
  if (elements.sutBaseUrl) {
    if (document.activeElement !== elements.sutBaseUrl || !state.generationTargetPending) {
      elements.sutBaseUrl.value = editable ? configuration.baseUrl : "";
    }
    elements.sutBaseUrl.disabled = !editable || stale || state.generationTargetPending;
    elements.sutBaseUrl.required = editable;
  }
  if (elements.saveGenerationTarget) {
    elements.saveGenerationTarget.disabled = !editable || stale || state.generationTargetPending;
    elements.saveGenerationTarget.textContent = state.generationTargetPending
      ? dictionary.savingGenerationTarget
      : dictionary.saveGenerationTarget;
  }
  if (elements.sutBaseUrlHint) {
    elements.sutBaseUrlHint.textContent = editable
      ? dictionary.sutBaseUrlSessionHint
      : configuration?.targetClass === "reviewed-intranet"
        ? dictionary.sutBaseUrlSealedHint
        : dictionary.sutBaseUrlUnavailable;
  }
  if (elements.targetPersistence) {
    elements.targetPersistence.textContent = configuration?.persistence === "service-session"
      ? dictionary.targetPersistenceSession
      : configuration?.persistence === "sealed-profile"
        ? dictionary.targetPersistenceSealed
        : "—";
  }
  if (elements.generationTargetError) {
    elements.generationTargetError.hidden = !state.generationTargetError;
    elements.generationTargetError.textContent = state.generationTargetError
      ? localizedError(state.generationTargetError, "generationTargetSaveFailed")
      : "";
  }
}

function isProjectSwitchBlocked() {
  return Boolean(
    state.taskMutationPending
    || state.datasetMutationPending
    || state.generationTargetPending
    || (state.doctorPending && state.doctorOperation === "preflight")
    || state.runPreviewPending
    || state.runPending
    || state.runCancelPending
    || state.activeRunId
    || state.projectRunActive
    || state.runHistoryPending
  );
}

function changeProject(event) {
  const nextProjectId = event.currentTarget.value;
  if (!isValidProjectId(nextProjectId) || nextProjectId === state.projectId) return;
  if (isProjectSwitchBlocked()) {
    renderLocalSettings();
    return;
  }
  if (!globalThis.confirm(copy[state.locale].switchProjectConfirm)) {
    renderLocalSettings();
    return;
  }
  switchProjectInPage(nextProjectId);
}

async function saveGenerationTarget(event) {
  event.preventDefault();
  if (
    state.generationTargetPending
    || !state.generationProjectMatched
    || !state.targetConfiguration?.editable
  ) return;
  const baseUrl = String(elements.sutBaseUrl?.value || "").trim();
  state.generationTargetPending = true;
  state.generationTargetError = null;
  renderLocalSettings();
  try {
    const payload = await api("/api/intranet/generation/target", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": makeIdempotencyKey("ui-generation-target"),
      },
      body: JSON.stringify({ baseUrl }),
    });
    state.doctor = payload;
    syncDoctorSettings(payload);
    syncSelectedProfile();
    showToast(copy[state.locale].generationTargetSaved);
  } catch (error) {
    state.generationTargetError = error;
  } finally {
    state.generationTargetPending = false;
    renderLocalSettings();
    renderDoctor();
    renderProfiles();
    renderGenerationControls();
  }
}

async function loadGenerationDoctor() {
  const epoch = ++state.doctorEpoch;
  state.doctorController?.abort();
  const controller = new AbortController();
  state.doctorController = controller;
  state.doctorPending = true;
  state.doctorOperation = "refresh";
  state.doctorError = null;
  renderDoctor();
  renderGenerationControls();
  try {
    const payload = await api("/api/intranet/generation/doctor", { signal: controller.signal });
    if (epoch !== state.doctorEpoch) return;
    state.doctor = payload;
    if (syncDoctorSettings(payload)) return;
    syncSelectedProfile();
  } catch (error) {
    if (error?.name === "AbortError" || epoch !== state.doctorEpoch) return;
    state.doctor = null;
    state.doctorError = error;
  } finally {
    if (epoch === state.doctorEpoch) {
      state.doctorPending = false;
      state.doctorOperation = null;
      state.doctorController = null;
      elements.generationDoctor?.setAttribute("aria-busy", "false");
      renderDoctor();
      renderProfiles();
      renderGenerationControls();
    }
  }
}

async function runGenerationPreflight() {
  if (state.doctorPending || !state.projectResolved || !state.generationProjectMatched) return;
  state.doctorPending = true;
  state.doctorOperation = "preflight";
  state.doctorError = null;
  renderLocalSettings();
  renderDoctor();
  try {
    const payload = await api("/api/intranet/generation/preflight", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": makeIdempotencyKey("ui-generation-preflight"),
      },
      body: "{}",
    });
    state.doctor = payload;
    syncDoctorSettings(payload);
    syncSelectedProfile();
  } catch (error) {
    state.doctorError = error;
  } finally {
    state.doctorPending = false;
    state.doctorOperation = null;
    renderLocalSettings();
    renderDoctor();
    renderProfiles();
    renderGenerationControls();
  }
}

function renderDoctor() {
  if (!elements.generationDoctor) return;
  const dictionary = copy[state.locale];
  elements.generationDoctor.innerHTML = "";
  elements.generationDoctor.setAttribute("aria-busy", String(state.doctorPending));
  if (elements.generationRefresh) {
    elements.generationRefresh.disabled = state.doctorPending;
    elements.generationRefresh.textContent = state.doctorPending && state.doctorOperation === "refresh"
      ? dictionary.refreshingGenerationReadiness
      : dictionary.refreshGenerationReadiness;
  }
  if (elements.generationPreflight) {
    elements.generationPreflight.disabled = state.doctorPending
      || !state.projectResolved
      || !state.generationProjectMatched;
    elements.generationPreflight.textContent = state.doctorPending && state.doctorOperation === "preflight"
      ? dictionary.runningGenerationPreflight
      : dictionary.runGenerationPreflight;
  }
  if (state.doctorPending) {
    elements.generationDoctor.append(makeMessage(dictionary.loadingDoctor, "loading-copy"));
    return;
  }
  if (state.doctorError) {
    elements.generationDoctor.append(makeRetryState(dictionary.doctorLoadFailed, dictionary.retryDoctor, loadGenerationDoctor));
    return;
  }
  const ready = Boolean(state.doctor?.ready);
  const heading = document.createElement("h3");
  heading.className = ready ? "is-ready" : "is-blocked";
  heading.textContent = ready ? dictionary.doctorReady : dictionary.doctorBlocked;
  elements.generationDoctor.append(heading);

  const compatibility = state.doctor?.compatibility || {};
  const compatibilityStatus = ["compatible", "revalidation-required", "unsupported"].includes(compatibility.status)
    ? compatibility.status
    : (ready ? "compatible" : "revalidation-required");
  const profileBinding = state.doctor?.profileBinding || {};
  const combination = state.doctor?.combination || state.doctor?.supportedCombination;
  const facts = document.createElement("dl");
  facts.className = "toolchain-facts";
  for (const [label, value] of [
    [dictionary.compatibilityStatusLabel, localizedCompatibilityStatus(compatibilityStatus)],
    [dictionary.detectedOpenCodeVersionLabel, compatibility.observedVersion || dictionary.diagnosticUnavailable],
    [dictionary.verifiedReferenceVersionLabel, compatibility.verifiedReferenceVersion || combination?.openCodeVersion || dictionary.diagnosticUnavailable],
    [dictionary.openCodeExecutableLabel, compatibility.executablePath || dictionary.diagnosticUnavailable],
    [dictionary.capabilityContractLabel, compatibility.contractId || dictionary.diagnosticUnavailable],
    [dictionary.profilePassedToServiceLabel, localizedProfileBinding(profileBinding.passedToService, "passed")],
    [dictionary.profileLoadedLabel, localizedProfileBinding(profileBinding.loaded, "loaded")],
  ]) appendDefinition(facts, label, value);
  elements.generationDoctor.append(facts);

  if (combination) {
    const combinationFacts = document.createElement("dl");
    combinationFacts.className = "toolchain-facts";
    for (const [label, value] of [
      ["Node", combination.nodeVersion],
      ["Playwright", combination.playwrightVersion],
      ["Provider", combination.provider],
      ["Model", combination.model],
      ["CLI", combination.cliContractVersion],
      ["Role", combination.roleContractVersion],
      ["Prompt", combination.promptPolicyVersion],
    ]) {
      if (value === undefined || value === null || value === "") continue;
      const wrapper = document.createElement("div");
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = String(value);
      wrapper.append(term, description);
      combinationFacts.append(wrapper);
    }
    elements.generationDoctor.append(combinationFacts);
  }

  const missingCapabilities = Array.isArray(compatibility.missingCapabilities)
    ? compatibility.missingCapabilities
    : [];
  const capabilityHeading = document.createElement("h4");
  capabilityHeading.textContent = dictionary.missingCapabilitiesTitle;
  elements.generationDoctor.append(capabilityHeading);
  if (missingCapabilities.length === 0) {
    elements.generationDoctor.append(makeMessage(dictionary.missingCapabilitiesNone, "candidate-note"));
  } else {
    const capabilityList = document.createElement("ul");
    capabilityList.className = "blocker-list";
    for (const capabilityValue of missingCapabilities) {
      const capability = typeof capabilityValue === "string" ? { id: capabilityValue } : capabilityValue || {};
      const item = document.createElement("li");
      const code = document.createElement("code");
      code.textContent = capability.id || "opencode.capability";
      const label = document.createElement("span");
      label.textContent = localizedCapability(capability);
      item.append(code, label);
      capabilityList.append(item);
    }
    elements.generationDoctor.append(capabilityList);
  }

  const blockers = makeBlockerList(state.doctor?.blockers || [], {
    showCode: false,
    localize: localizedGenerationBlocker,
  });
  if (blockers.childElementCount) elements.generationDoctor.append(blockers);

  const recoveryHeading = document.createElement("h4");
  recoveryHeading.textContent = dictionary.recoveryActionsTitle;
  const recoveryList = document.createElement("ol");
  recoveryList.className = "blocker-list";
  const recoveryActions = Array.isArray(state.doctor?.recoveryActions) && state.doctor.recoveryActions.length > 0
    ? state.doctor.recoveryActions
    : [{ id: "refresh-readiness" }];
  for (const actionValue of recoveryActions) {
    const action = typeof actionValue === "string" ? { id: actionValue } : actionValue || {};
    const item = document.createElement("li");
    item.textContent = localizedRecoveryAction(action);
    recoveryList.append(item);
  }
  elements.generationDoctor.append(recoveryHeading, recoveryList);
}

async function loadTasks() {
  const epoch = ++state.tasksEpoch;
  state.tasksController?.abort();
  const controller = new AbortController();
  state.tasksController = controller;
  state.tasksPending = true;
  state.taskLoadError = null;
  elements.taskList.setAttribute("aria-busy", "true");
  renderTasks();
  try {
    const payload = await api("/api/intranet/tasks", { signal: controller.signal });
    if (epoch !== state.tasksEpoch) return;
    state.tasks = Array.isArray(payload.tasks) ? payload.tasks : [];
    if (payload.recovery?.stale || !state.recovery?.stale) {
      state.recovery = payload.recovery || { source: "current", stale: false };
    }
    if (!state.tasks.some((task) => task.id === state.selectedTaskId)) {
      const nextTaskId = state.tasks[0]?.id || null;
      if (nextTaskId !== state.selectedTaskId) resetTaskScopedState();
      state.selectedTaskId = nextTaskId;
    }
  } catch (error) {
    if (error?.name === "AbortError" || epoch !== state.tasksEpoch) return;
    state.taskLoadError = error;
  } finally {
    if (epoch === state.tasksEpoch) {
      state.tasksPending = false;
      state.tasksController = null;
      elements.taskList.setAttribute("aria-busy", "false");
      renderTasks();
      renderBinding();
      renderWorkflow();
      renderRecovery();
      if (!state.taskLoadError && state.selectedTaskId) {
        loadPreflight(state.selectedTaskId);
        loadScriptVersions(state.selectedTaskId);
      } else {
        renderProfiles();
        renderScriptVersions();
        renderScriptReview();
      }
      if (!state.taskLoadError) loadRunCatalog();
      else {
        state.runCatalogPending = false;
        state.runCatalogError = state.taskLoadError;
        renderRunCatalog();
      }
    }
  }
}

function invalidateTaskListRequest() {
  state.tasksController?.abort();
  state.tasksController = null;
  state.tasksEpoch += 1;
  state.tasksPending = false;
  state.taskLoadError = null;
  elements.taskList.setAttribute("aria-busy", "false");
}

async function loadDatasets() {
  const epoch = ++state.datasetsEpoch;
  state.datasetsController?.abort();
  const controller = new AbortController();
  state.datasetsController = controller;
  state.datasetsPending = true;
  state.datasetLoadError = null;
  elements.datasetList.setAttribute("aria-busy", "true");
  renderDatasets();
  try {
    const payload = await api("/api/intranet/datasets", { signal: controller.signal });
    if (epoch !== state.datasetsEpoch) return;
    state.datasets = Array.isArray(payload.datasets) ? payload.datasets : [];
    if (payload.recovery?.stale) state.recovery = payload.recovery;
    if (!state.datasets.some((dataset) => dataset.id === state.selectedDatasetId)) {
      const draftDatasetId = state.datasetDraft.datasetId;
      state.selectedDatasetId = state.datasets.some((dataset) => dataset.id === draftDatasetId)
        ? draftDatasetId
        : state.datasetDraftDirty
          ? null
          : state.datasets[0]?.id || null;
    }
    if (!state.datasetDraftDirty) {
      hydrateDatasetDraft(selectedDataset());
    }
  } catch (error) {
    if (error?.name === "AbortError" || epoch !== state.datasetsEpoch) return;
    state.datasetLoadError = error;
  } finally {
    if (epoch === state.datasetsEpoch) {
      state.datasetsPending = false;
      state.datasetsController = null;
      elements.datasetList.setAttribute("aria-busy", "false");
      renderDatasets();
      renderDatasetEditor();
      renderBinding();
      renderWorkflow();
      renderRecovery();
    }
  }
}

function invalidateDatasetListRequest() {
  state.datasetsController?.abort();
  state.datasetsController = null;
  state.datasetsEpoch += 1;
  state.datasetsPending = false;
  state.datasetLoadError = null;
  elements.datasetList.setAttribute("aria-busy", "false");
}

function renderTasks() {
  if (!elements.taskList) return;
  elements.taskList.innerHTML = "";
  if (state.tasksPending) {
    elements.taskCount.textContent = "—";
    elements.taskList.append(makeMessage(copy[state.locale].loadingTasks, "empty-copy"));
    return;
  }
  if (state.taskLoadError) {
    elements.taskCount.textContent = "—";
    elements.taskList.append(makeRetryState(copy[state.locale].taskLoadFailed, copy[state.locale].retryTasks, loadTasks));
    return;
  }
  elements.taskCount.textContent = String(state.tasks.length);
  if (state.tasks.length === 0) {
    elements.taskList.append(makeMessage(copy[state.locale].noTasks, "empty-copy"));
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const task of state.tasks) {
    const item = document.createElement("article");
    item.className = `task-row${task.id === state.selectedTaskId ? " is-selected" : ""}`;
    const identity = document.createElement("div");
    identity.className = "task-identity";
    const id = document.createElement("span");
    id.className = "task-id";
    id.textContent = task.id || "—";
    const title = document.createElement("h3");
    title.textContent = task.title || "—";
    const scenario = document.createElement("p");
    scenario.textContent = task.scenario || "";
    identity.append(id, title, scenario);
    const controls = document.createElement("div");
    controls.className = "row-controls";
    const status = document.createElement("span");
    status.className = "status-tag";
    status.textContent = localizedTaskStatus(task.status);
    const select = document.createElement("button");
    select.className = "select-button";
    select.type = "button";
    select.setAttribute("aria-label", copy[state.locale].selectTask(task.title || task.id || "—"));
    select.setAttribute("aria-pressed", String(task.id === state.selectedTaskId));
    select.textContent = task.id === state.selectedTaskId ? copy[state.locale].selected : copy[state.locale].choose;
    select.addEventListener("click", () => selectTask(task.id));
    controls.append(status, select);
    item.append(identity, controls);
    fragment.append(item);
  }
  elements.taskList.append(fragment);
}

function renderDatasets() {
  if (!elements.datasetList) return;
  elements.datasetList.innerHTML = "";
  if (state.datasetsPending) {
    elements.datasetCount.textContent = "—";
    elements.datasetList.append(makeMessage(copy[state.locale].loadingDatasets, "empty-copy"));
    return;
  }
  if (state.datasetLoadError) {
    elements.datasetCount.textContent = "—";
    elements.datasetList.append(makeRetryState(copy[state.locale].datasetLoadFailed, copy[state.locale].retryDatasets, loadDatasets));
    return;
  }
  elements.datasetCount.textContent = String(state.datasets.length);
  if (state.datasets.length === 0) {
    elements.datasetList.append(makeMessage(copy[state.locale].noDatasets, "empty-copy"));
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const dataset of state.datasets) {
    const card = document.createElement("article");
    card.className = `dataset-card${dataset.id === state.selectedDatasetId ? " is-selected" : ""}`;
    card.dataset.datasetId = dataset.id || "";
    const head = document.createElement("div");
    head.className = "dataset-head";
    const identity = document.createElement("div");
    const id = document.createElement("span");
    id.className = "task-id";
    id.textContent = dataset.id || "—";
    const title = document.createElement("h3");
    title.textContent = dataset.name || "—";
    identity.append(id, title);
    const version = document.createElement("span");
    version.className = "status-tag";
    version.textContent = copy[state.locale].version(dataset.version || 1);
    const controls = document.createElement("div");
    controls.className = "row-controls";
    const select = document.createElement("button");
    select.className = "select-button";
    select.type = "button";
    select.setAttribute("aria-label", copy[state.locale].selectDataset(dataset.name || dataset.id || "—", dataset.version || 1));
    select.setAttribute("aria-pressed", String(dataset.id === state.selectedDatasetId));
    select.textContent = dataset.id === state.selectedDatasetId ? copy[state.locale].selected : copy[state.locale].choose;
    select.addEventListener("click", () => selectDataset(dataset.id));
    controls.append(version, select);
    head.append(identity, controls);

    const counts = dataset.preflight?.recordCounts || countRecords(dataset.records);
    const countText = document.createElement("p");
    countText.className = "record-counts";
    countText.textContent = copy[state.locale].recordCounts(counts);
    const readiness = document.createElement("p");
    readiness.className = `readiness ${dataset.preflight?.ready ? "is-ready" : "is-blocked"}`;
    readiness.textContent = dataset.preflight?.ready ? copy[state.locale].ready : copy[state.locale].blocked;
    const types = document.createElement("ul");
    types.className = "type-list";
    for (const [field, type] of Object.entries(dataset.preflight?.fieldTypes || {})) {
      const item = document.createElement("li");
      item.textContent = `${field} · ${type}`;
      types.append(item);
    }
    const digest = document.createElement("p");
    digest.className = "dataset-digest";
    const digestLabel = document.createElement("span");
    digestLabel.textContent = `${copy[state.locale].digestLabel} · `;
    const digestValue = document.createElement("code");
    digestValue.textContent = dataset.digest || "—";
    digestValue.title = dataset.digest || "";
    digest.append(digestLabel, digestValue);
    const secrets = document.createElement("ul");
    secrets.className = "secret-list";
    secrets.setAttribute("aria-label", copy[state.locale].secretsLabel);
    for (const secret of dataset.preflight?.secretRefs || []) {
      const item = document.createElement("li");
      const translatedStatus = copy[state.locale][`secret${capitalize(secret.status || "invalid")}`]
        || secret.status
        || copy[state.locale].secretInvalid;
      item.textContent = `${secret.key || "—"} · ${translatedStatus}`;
      item.className = secret.status === "provided" ? "is-provided" : "is-missing";
      secrets.append(item);
    }
    const issues = document.createElement("ul");
    issues.className = "issue-list";
    for (const issue of dataset.preflight?.issues || []) {
      const item = document.createElement("li");
      const code = document.createElement("code");
      code.textContent = issue.code || "DATASET_PREFLIGHT_BLOCKED";
      const context = [issue.record, issue.field || issue.key].filter(Boolean).join(" · ");
      const message = document.createElement("span");
      message.textContent = `${copy[state.locale][`blocker_${issue.code}`] || issue.code || copy[state.locale].blocked}${context ? ` · ${context}` : ""}`;
      item.append(code, message);
      issues.append(item);
    }
    card.append(head, countText, readiness, types, digest, secrets, issues);
    fragment.append(card);
  }
  elements.datasetList.append(fragment);
}

function emptyDatasetDraft() {
  return {
    datasetId: null,
    expectedVersion: null,
    name: "",
    records: [{ name: "default", enabled: true, data: {} }],
  };
}

function cloneDatasetRecords(records) {
  if (!Array.isArray(records) || records.length === 0) return emptyDatasetDraft().records;
  return records.map((record) => ({
    name: typeof record?.name === "string" ? record.name : "",
    enabled: record?.enabled !== false,
    data: record?.data && typeof record.data === "object" && !Array.isArray(record.data)
      ? JSON.parse(JSON.stringify(record.data))
      : {},
  }));
}

function hydrateDatasetDraft(dataset) {
  state.datasetDraft = dataset
    ? {
        datasetId: dataset.id || null,
        expectedVersion: Number.isSafeInteger(dataset.version) ? dataset.version : null,
        name: dataset.name || "",
        records: cloneDatasetRecords(dataset.records),
      }
    : emptyDatasetDraft();
  state.datasetEditorMode = "form";
  state.activeDatasetRecordIndex = 0;
  state.datasetValueDrafts = new Map();
  state.datasetDraftDirty = false;
  state.datasetJsonDraftText = serializeDatasetDraft();
  state.datasetJsonDraftEdited = false;
  state.datasetFormError = null;
}

function confirmDiscardDatasetDraft() {
  return !state.datasetDraftDirty || globalThis.confirm(copy[state.locale].discardDatasetDraft);
}

function startNewDataset() {
  if (state.recovery?.stale || !confirmDiscardDatasetDraft()) return;
  state.selectedDatasetId = null;
  hydrateDatasetDraft(null);
  renderDatasets();
  renderDatasetEditor();
  renderBinding();
}

function updateDatasetName(event) {
  state.datasetDraft.name = event.currentTarget.value;
  markDatasetDraftDirty();
}

function currentDatasetDraftRecord() {
  return state.datasetDraft.records[state.activeDatasetRecordIndex] || null;
}

function updateDatasetRecordName(event) {
  const record = currentDatasetDraftRecord();
  if (!record) return;
  record.name = event.currentTarget.value;
  markDatasetDraftDirty();
  renderDatasetRecordTabs();
}

function updateDatasetRecordEnabled(event) {
  const record = currentDatasetDraftRecord();
  if (!record) return;
  record.enabled = event.currentTarget.checked;
  markDatasetDraftDirty();
}

function markDatasetDraftDirty(event) {
  if (event?.currentTarget === elements.datasetJson) {
    state.datasetJsonDraftText = elements.datasetJson.value;
    state.datasetJsonDraftEdited = true;
  }
  state.datasetDraftDirty = true;
  if (elements.datasetDraftStatus) elements.datasetDraftStatus.hidden = false;
}

function addDatasetRecord() {
  if (state.recovery?.stale) return;
  const usedNames = new Set(state.datasetDraft.records.map((record) => record.name));
  let suffix = state.datasetDraft.records.length + 1;
  let name = `record-${suffix}`;
  while (usedNames.has(name)) name = `record-${++suffix}`;
  state.datasetDraft.records.push({ name, enabled: true, data: {} });
  state.activeDatasetRecordIndex = state.datasetDraft.records.length - 1;
  markDatasetDraftDirty();
  renderDatasetEditor();
}

function duplicateDatasetRecord() {
  if (state.recovery?.stale) return;
  const source = currentDatasetDraftRecord();
  if (!source) return;
  const usedNames = new Set(state.datasetDraft.records.map((record) => record.name));
  let suffix = 1;
  let name = `${source.name || "record"}-copy`;
  while (usedNames.has(name)) name = `${source.name || "record"}-copy-${++suffix}`;
  state.datasetDraft.records.push({
    name,
    enabled: source.enabled !== false,
    data: JSON.parse(JSON.stringify(source.data || {})),
  });
  state.activeDatasetRecordIndex = state.datasetDraft.records.length - 1;
  markDatasetDraftDirty();
  renderDatasetEditor();
}

function deleteDatasetRecord() {
  if (state.recovery?.stale || state.datasetDraft.records.length <= 1) return;
  const [removed] = state.datasetDraft.records.splice(state.activeDatasetRecordIndex, 1);
  state.datasetValueDrafts.delete(removed);
  state.activeDatasetRecordIndex = Math.min(state.activeDatasetRecordIndex, state.datasetDraft.records.length - 1);
  markDatasetDraftDirty();
  renderDatasetEditor();
}

function addDatasetField() {
  if (state.recovery?.stale) return;
  const record = currentDatasetDraftRecord();
  if (!record) return;
  const usedNames = new Set(Object.keys(record.data));
  let suffix = usedNames.size + 1;
  let key = "field";
  while (usedNames.has(key)) key = `field${suffix++}`;
  record.data[key] = "";
  markDatasetDraftDirty();
  renderDatasetFieldRows();
}

function switchDatasetEditorMode(mode) {
  if (mode !== "form" && mode !== "json") return;
  if (mode === state.datasetEditorMode) return;
  if (
    mode === "form"
    && (state.datasetJsonDraftEdited || !hasInvalidDatasetValueDraft())
    && !applyJsonDraftToForm()
  ) return;
  if (mode === "json") {
    state.datasetJsonDraftText = serializeDatasetDraft();
    state.datasetJsonDraftEdited = false;
  }
  state.datasetEditorMode = mode;
  renderDatasetEditor();
}

function applyJsonDraftToForm() {
  try {
    const parsed = JSON.parse(state.datasetJsonDraftText);
    if (!parsed || !Array.isArray(parsed.records) || parsed.records.length === 0) {
      throw Object.assign(new Error("records required"), { code: "UI_DATASET_RECORDS_REQUIRED" });
    }
    state.datasetDraft.records = cloneDatasetRecords(parsed.records);
    state.datasetValueDrafts = new Map();
    state.datasetJsonDraftEdited = false;
    state.activeDatasetRecordIndex = Math.min(state.activeDatasetRecordIndex, state.datasetDraft.records.length - 1);
    state.datasetFormError = null;
    renderFormErrors();
    return true;
  } catch (error) {
    state.datasetFormError = error?.code ? error : Object.assign(error, { code: "DATASET_JSON_INVALID" });
    renderFormErrors();
    return false;
  }
}

function serializeDatasetDraft() {
  return JSON.stringify({ records: state.datasetDraft.records }, null, 2);
}

function renderDatasetEditor() {
  if (!elements.datasetForm) return;
  const dictionary = copy[state.locale];
  const stale = Boolean(state.recovery?.stale || state.recovery?.source === "last-good");
  const controlsBlocked = stale || !state.projectResolved || state.datasetMutationPending;
  elements.datasetName.value = state.datasetDraft.name;
  elements.datasetFormMode.setAttribute("aria-pressed", String(state.datasetEditorMode === "form"));
  elements.datasetJsonMode.setAttribute("aria-pressed", String(state.datasetEditorMode === "json"));
  elements.datasetFormMode.disabled = controlsBlocked;
  elements.datasetJsonMode.disabled = controlsBlocked;
  elements.datasetFormEditor.hidden = state.datasetEditorMode !== "form";
  elements.datasetJsonEditor.hidden = state.datasetEditorMode !== "json";
  elements.datasetJson.value = state.datasetJsonDraftText || serializeDatasetDraft();
  elements.datasetDraftStatus.hidden = !state.datasetDraftDirty;
  elements.datasetDraftStatus.textContent = dictionary.datasetDraftUnsaved;
  elements.newDataset.disabled = controlsBlocked;
  elements.addDatasetRecord.disabled = controlsBlocked;
  elements.addDatasetField.disabled = controlsBlocked;
  elements.deleteDatasetRecord.disabled = controlsBlocked || state.datasetDraft.records.length <= 1;
  elements.duplicateDatasetRecord.disabled = controlsBlocked || !currentDatasetDraftRecord();
  renderDatasetRecordTabs();
  const record = currentDatasetDraftRecord();
  elements.datasetRecordName.value = record?.name || "";
  elements.datasetRecordEnabled.checked = record?.enabled !== false;
  elements.datasetRecordName.disabled = controlsBlocked || !record;
  elements.datasetRecordEnabled.disabled = controlsBlocked || !record;
  renderDatasetFieldRows();
}

function renderDatasetRecordTabs() {
  if (!elements.datasetRecordTabs) return;
  const dictionary = copy[state.locale];
  elements.datasetRecordTabs.innerHTML = "";
  state.datasetDraft.records.forEach((record, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "record-tab";
    button.setAttribute("aria-pressed", String(index === state.activeDatasetRecordIndex));
    button.setAttribute("aria-label", dictionary.editDatasetRecord(record.name || index + 1));
    button.textContent = record.name || `#${index + 1}`;
    button.disabled = Boolean(
      state.recovery?.stale
      || state.recovery?.source === "last-good"
      || !state.projectResolved
      || state.datasetMutationPending
    );
    button.addEventListener("click", () => {
      state.activeDatasetRecordIndex = index;
      renderDatasetEditor();
    });
    elements.datasetRecordTabs.append(button);
  });
}

function datasetValueType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "object") return "object";
  if (typeof value === "number" || typeof value === "boolean") return typeof value;
  return "string";
}

function defaultDatasetValue(type) {
  if (type === "number") return 0;
  if (type === "boolean") return true;
  if (type === "null") return null;
  if (type === "object") return {};
  if (type === "array") return [];
  return "";
}

function datasetValueDraft(record, key) {
  return state.datasetValueDrafts.get(record)?.get(key) || null;
}

function setDatasetValueDraft(record, key, text, code) {
  let drafts = state.datasetValueDrafts.get(record);
  if (!drafts) {
    drafts = new Map();
    state.datasetValueDrafts.set(record, drafts);
  }
  drafts.set(key, { text, invalid: true, code });
}

function clearDatasetValueDraft(record, key) {
  const drafts = state.datasetValueDrafts.get(record);
  if (!drafts) return;
  drafts.delete(key);
  if (drafts.size === 0) state.datasetValueDrafts.delete(record);
}

function moveDatasetValueDraft(record, fromKey, toKey) {
  const draft = datasetValueDraft(record, fromKey);
  if (!draft) return;
  clearDatasetValueDraft(record, fromKey);
  setDatasetValueDraft(record, toKey, draft.text, draft.code);
}

function firstInvalidDatasetValueDraft() {
  for (const drafts of state.datasetValueDrafts.values()) {
    for (const draft of drafts.values()) {
      if (draft.invalid) return draft;
    }
  }
  return null;
}

function hasInvalidDatasetValueDraft() {
  return Boolean(firstInvalidDatasetValueDraft());
}

function renderDatasetFieldRows() {
  if (!elements.datasetFieldRows) return;
  const dictionary = copy[state.locale];
  const stale = Boolean(state.recovery?.stale || state.recovery?.source === "last-good");
  const controlsBlocked = stale || !state.projectResolved || state.datasetMutationPending;
  const record = currentDatasetDraftRecord();
  elements.datasetFieldRows.innerHTML = "";
  if (!record) return;
  Object.entries(record.data).forEach(([key, value], fieldIndex) => {
    const index = fieldIndex + 1;
    const row = document.createElement("div");
    row.className = "dataset-field-row";

    const name = document.createElement("input");
    name.type = "text";
    name.value = key;
    name.disabled = controlsBlocked;
    name.setAttribute("aria-label", dictionary.datasetFieldNameAt(index));
    name.addEventListener("change", () => {
      const nextKey = name.value.trim();
      if (nextKey === key) {
        name.value = key;
        name.removeAttribute("aria-invalid");
        return;
      }
      const errorCode = DANGEROUS_DATASET_KEYS.has(nextKey)
        ? "DATASET_DANGEROUS_KEY"
        : !nextKey || Object.hasOwn(record.data, nextKey)
          ? "UI_DATASET_FIELD_NAME_INVALID"
          : null;
      if (errorCode) {
        name.value = key;
        name.setAttribute("aria-invalid", "true");
        state.datasetFormError = { code: errorCode };
        renderFormErrors();
        return;
      }
      const fieldValue = record.data[key];
      delete record.data[key];
      record.data[nextKey] = fieldValue;
      moveDatasetValueDraft(record, key, nextKey);
      if (["DATASET_DANGEROUS_KEY", "UI_DATASET_FIELD_NAME_INVALID"].includes(state.datasetFormError?.code)) {
        state.datasetFormError = null;
        renderFormErrors();
      }
      markDatasetDraftDirty();
      renderDatasetFieldRows();
    });

    const type = document.createElement("select");
    type.disabled = controlsBlocked;
    type.setAttribute("aria-label", dictionary.datasetFieldTypeAt(index));
    for (const optionValue of ["string", "number", "boolean", "null", "object", "array"]) {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = optionValue;
      type.append(option);
    }
    type.value = datasetValueType(value);
    type.addEventListener("change", () => {
      clearDatasetValueDraft(record, key);
      record.data[key] = defaultDatasetValue(type.value);
      markDatasetDraftDirty();
      renderDatasetFieldRows();
    });

    const valueEditor = makeDatasetValueEditor(record, key, value, index, controlsBlocked);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "field-remove-button";
    remove.disabled = controlsBlocked;
    remove.setAttribute("aria-label", `${dictionary.removeDatasetField}: ${key}`);
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      clearDatasetValueDraft(record, key);
      delete record.data[key];
      markDatasetDraftDirty();
      renderDatasetFieldRows();
    });
    row.append(name, type, valueEditor, remove);
    elements.datasetFieldRows.append(row);
  });
}

function makeDatasetValueEditor(record, key, value, index, stale) {
  const type = datasetValueType(value);
  const label = copy[state.locale].datasetFieldValueAt(index);
  if (type === "boolean") {
    const select = document.createElement("select");
    select.setAttribute("aria-label", label);
    select.disabled = stale;
    for (const optionValue of ["true", "false"]) {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = optionValue;
      select.append(option);
    }
    select.value = String(value);
    select.addEventListener("change", () => {
      record.data[key] = select.value === "true";
      markDatasetDraftDirty();
    });
    return select;
  }
  if (type === "null") {
    const output = document.createElement("output");
    output.className = "null-value";
    output.setAttribute("aria-label", label);
    output.textContent = "null";
    return output;
  }
  if (type === "object" || type === "array") {
    const textarea = document.createElement("textarea");
    textarea.rows = 2;
    const persistedDraft = datasetValueDraft(record, key);
    textarea.value = persistedDraft?.text ?? JSON.stringify(value);
    textarea.disabled = stale;
    textarea.spellcheck = false;
    textarea.setAttribute("aria-label", label);
    if (persistedDraft?.invalid) textarea.setAttribute("aria-invalid", "true");
    textarea.addEventListener("input", () => {
      try {
        const parsed = JSON.parse(textarea.value);
        if ((type === "array" && !Array.isArray(parsed)) || (type === "object" && (!parsed || Array.isArray(parsed) || typeof parsed !== "object"))) {
          throw new Error("wrong JSON value type");
        }
        record.data[key] = parsed;
        clearDatasetValueDraft(record, key);
        textarea.removeAttribute("aria-invalid");
        if (state.datasetFormError?.code === "UI_DATASET_VALUE_INVALID" && !hasInvalidDatasetValueDraft()) {
          state.datasetFormError = null;
          renderFormErrors();
        }
      } catch {
        setDatasetValueDraft(record, key, textarea.value, "UI_DATASET_VALUE_INVALID");
        textarea.setAttribute("aria-invalid", "true");
        state.datasetFormError = { code: "UI_DATASET_VALUE_INVALID" };
        renderFormErrors();
      }
      markDatasetDraftDirty();
    });
    return textarea;
  }
  const input = document.createElement("input");
  input.type = type === "number" ? "number" : "text";
  const persistedDraft = type === "number" ? datasetValueDraft(record, key) : null;
  if (type === "number") input.step = "any";
  input.value = persistedDraft?.text ?? String(value);
  input.disabled = stale;
  input.setAttribute("aria-label", label);
  if (persistedDraft?.invalid) input.setAttribute("aria-invalid", "true");
  input.addEventListener("input", () => {
    if (type === "number") {
      const raw = input.value.trim();
      const numberValue = Number(raw);
      if (!raw || !Number.isFinite(numberValue)) {
        setDatasetValueDraft(record, key, input.value, "UI_DATASET_NUMBER_INVALID");
        input.setAttribute("aria-invalid", "true");
        state.datasetFormError = { code: "UI_DATASET_NUMBER_INVALID" };
        renderFormErrors();
      } else {
        record.data[key] = numberValue;
        clearDatasetValueDraft(record, key);
        input.removeAttribute("aria-invalid");
        if (state.datasetFormError?.code === "UI_DATASET_NUMBER_INVALID" && !hasInvalidDatasetValueDraft()) {
          state.datasetFormError = null;
          renderFormErrors();
        }
      }
    } else {
      record.data[key] = input.value;
    }
    markDatasetDraftDirty();
  });
  return input;
}

function validateDatasetFormDraft() {
  if (!state.datasetDraft.records.length) return { code: "UI_DATASET_RECORDS_REQUIRED" };
  const recordNames = state.datasetDraft.records.map((record) => record.name.trim());
  if (recordNames.some((name) => !name) || new Set(recordNames).size !== recordNames.length) {
    return { code: "UI_DATASET_RECORD_NAME_INVALID" };
  }
  if (!state.datasetDraft.records.some((record) => record.enabled !== false)) {
    return { code: "UI_DATASET_NO_ENABLED_RECORDS" };
  }
  for (const record of state.datasetDraft.records) {
    const fieldNames = Object.keys(record.data);
    if (
      fieldNames.some((name) => !name.trim() || DANGEROUS_DATASET_KEYS.has(name))
      || new Set(fieldNames).size !== fieldNames.length
    ) {
      return { code: "UI_DATASET_FIELD_NAME_INVALID" };
    }
  }
  const invalidValueDraft = firstInvalidDatasetValueDraft();
  if (invalidValueDraft) {
    return { code: invalidValueDraft.code || "UI_DATASET_VALUE_INVALID" };
  }
  return null;
}

function selectTask(taskId) {
  if (!state.tasks.some((task) => task.id === taskId)) return;
  if (taskId === state.selectedTaskId) return;
  cancelTaskScopedRequests();
  resetTaskScopedState();
  state.selectedTaskId = taskId;
  renderTasks();
  renderBinding();
  renderWorkflow();
  renderProfiles();
  renderScriptVersions();
  renderScriptReview();
  renderGenerationControls();
  loadPreflight(taskId);
  loadScriptVersions(taskId);
}

function selectDataset(datasetId) {
  if (!state.datasets.some((dataset) => dataset.id === datasetId)) return;
  if (datasetId === state.selectedDatasetId && state.datasetDraft.datasetId === datasetId) return;
  if (!confirmDiscardDatasetDraft()) return;
  state.selectedDatasetId = datasetId;
  hydrateDatasetDraft(selectedDataset());
  renderDatasets();
  renderDatasetEditor();
  renderBinding();
}

function renderBinding() {
  const task = selectedTask();
  const dataset = selectedDataset();
  elements.selectedTaskSummary.textContent = task ? `${task.id} · ${task.title}` : copy[state.locale].nothingSelected;
  elements.selectedDatasetSummary.textContent = dataset
    ? `${dataset.id} · ${dataset.name} · ${copy[state.locale].version(dataset.version || 1)}`
    : copy[state.locale].nothingSelected;
  elements.bindDataset.disabled = Boolean(!state.projectResolved || state.recovery?.stale || !task || !dataset);
  elements.bindDataset.textContent = copy[state.locale].bindSelected;
}

function renderPreflight() {
  elements.preflightStatus.innerHTML = "";
  if (!state.selectedTaskId) {
    elements.preflightStatus.append(makeMessage(copy[state.locale].selectTaskForPreflight, "empty-copy"));
    return;
  }
  if (state.preflightPending) {
    elements.preflightStatus.append(makeMessage(copy[state.locale].loadingPreflight, "loading-copy"));
    return;
  }
  if (state.preflightError) {
    elements.preflightStatus.append(makeMessage(localizedError(state.preflightError, "preflightLoadFailed"), "error-copy"));
    return;
  }
  if (!state.preflight) {
    elements.preflightStatus.append(makeMessage(copy[state.locale].selectTaskForPreflight, "empty-copy"));
    return;
  }
  const heading = document.createElement("h3");
  heading.className = state.preflight.dataReady ? "is-ready" : "is-blocked";
  heading.textContent = state.preflight.dataReady
    ? copy[state.locale].dataPreflightReady
    : copy[state.locale].dataPreflightBlocked;
  const generation = document.createElement("p");
  generation.className = "generation-note";
  generation.textContent = state.preflight.generationReady
    ? copy[state.locale].generationReady
    : copy[state.locale].generationUnavailable;
  const blockers = makeBlockerList(mergeBlockers(
    state.preflight.blockers || [],
    state.preflight.generation?.blockers || [],
  ));
  elements.preflightStatus.append(heading, generation, blockers);
}

function renderWorkflow() {
  const taskStatus = state.selectedTaskId ? "ready" : "waiting";
  let dataStatus = "waiting";
  if (state.selectedTaskId) {
    dataStatus = state.preflightPending ? "checking" : state.preflight?.dataReady ? "ready" : "blocked";
  }
  setWorkflowStatus("task", taskStatus);
  setWorkflowStatus("data", dataStatus);
  let generationStatus = "waiting";
  if (state.selectedTaskId) {
    generationStatus = state.preflightPending || state.generationPending
      ? "checking"
      : state.preflight?.generationReady && state.doctor?.ready
        ? "ready"
        : "blocked";
  }
  let approvalStatus = "waiting";
  if (state.scriptsPending || state.scriptDetailPending || state.reviewPending) approvalStatus = "checking";
  else if (state.currentApproved || state.scriptVersions.length > 0) approvalStatus = "ready";
  setWorkflowStatus("generation", generationStatus);
  setWorkflowStatus("approval", approvalStatus);
  const executionStatus = state.runCatalogPending || state.runPreviewPending || state.runPending || state.runCancelPending
    ? "checking"
    : state.runCatalogError || state.runPreviewError || state.runError
      ? "blocked"
      : state.runCatalog.length > 0
        ? "ready"
        : "waiting";
  const resultsStatus = state.runHistoryPending || state.runDetailPending
    ? "checking"
    : state.runHistoryError || state.runDetailError
      ? "blocked"
      : state.runHistory.length > 0 || state.runDetail
        ? "ready"
        : "waiting";
  setWorkflowStatus("execution", executionStatus);
  setWorkflowStatus("results", resultsStatus);
}

function setWorkflowStatus(stage, status) {
  const item = document.querySelector(`[data-workflow-stage="${stage}"]`);
  const label = document.querySelector(`[data-stage-status="${stage}"]`);
  if (!item || !label) return;
  item.classList.toggle("is-ready", status === "ready");
  item.classList.toggle("is-blocked", status === "blocked");
  item.classList.toggle("is-checking", status === "checking");
  item.classList.toggle("is-sealed", status === "sealed");
  label.textContent = copy[state.locale][`status${capitalize(status)}`];
}

async function loadPreflight(taskId) {
  const epoch = ++state.preflightEpoch;
  state.preflightController?.abort();
  const controller = new AbortController();
  state.preflightController = controller;
  state.preflightPending = true;
  state.preflightError = null;
  renderPreflight();
  renderWorkflow();
  try {
    const payload = await api(`/api/intranet/tasks/${encodeURIComponent(taskId)}/preflight`, {
      signal: controller.signal,
    });
    if (epoch !== state.preflightEpoch || state.selectedTaskId !== taskId) return;
    state.preflight = payload;
    syncSelectedProfile();
  } catch (error) {
    if (error?.name === "AbortError") return;
    if (epoch !== state.preflightEpoch || state.selectedTaskId !== taskId) return;
    state.preflight = null;
    state.preflightError = error;
  } finally {
    if (epoch === state.preflightEpoch && state.selectedTaskId === taskId) {
      state.preflightPending = false;
      renderPreflight();
      renderWorkflow();
      renderProfiles();
      renderGenerationControls();
    }
  }
}

function availableProfiles() {
  const taskProfiles = state.preflight?.generation?.profiles;
  if (Array.isArray(taskProfiles)) return taskProfiles;
  return Array.isArray(state.doctor?.profiles) ? state.doctor.profiles : [];
}

function profileKey(profile) {
  return profile ? `${profile.id || ""}:${profile.version || ""}:${profile.digest || ""}` : "";
}

function syncSelectedProfile() {
  const profiles = availableProfiles();
  if (!profiles.some((profile) => profileKey(profile) === state.selectedProfileKey)) {
    state.selectedProfileKey = profiles.length === 1 ? profileKey(profiles[0]) : null;
  }
}

function selectedProfile() {
  return availableProfiles().find((profile) => profileKey(profile) === state.selectedProfileKey) || null;
}

function renderProfiles() {
  if (!elements.profilePicker) return;
  const dictionary = copy[state.locale];
  elements.profilePicker.innerHTML = "";
  if (!state.selectedTaskId) {
    elements.profilePicker.append(makeMessage(dictionary.selectTaskForProfiles, "empty-copy"));
    return;
  }
  if (state.preflightPending) {
    elements.profilePicker.append(makeMessage(dictionary.loadingPreflight, "loading-copy"));
    return;
  }
  if (state.preflightError) {
    elements.profilePicker.append(makeMessage(dictionary.preflightLoadFailed, "error-copy"));
    return;
  }
  const profiles = availableProfiles();
  if (profiles.length === 0) {
    elements.profilePicker.append(makeMessage(dictionary.noGenerationProfiles, "empty-copy"));
    return;
  }
  for (const profile of profiles) {
    const key = profileKey(profile);
    const label = document.createElement("label");
    label.className = `profile-option${key === state.selectedProfileKey ? " is-selected" : ""}`;
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "generationProfile";
    radio.value = key;
    radio.checked = key === state.selectedProfileKey;
    radio.disabled = Boolean(state.recovery?.stale || state.generationPending);
    radio.addEventListener("change", () => {
      state.selectedProfileKey = key;
      renderProfiles();
      renderGenerationControls();
    });
    const body = document.createElement("span");
    body.className = "profile-copy";
    const identity = document.createElement("strong");
    identity.textContent = profile.id || "—";
    const meta = document.createElement("span");
    meta.textContent = `${dictionary.version(profile.version || 1)} · ${dictionary.profileApproved}`;
    const target = document.createElement("span");
    target.textContent = [profile.targetRef?.kind, profile.targetRef?.id].filter(Boolean).join(" · ") || "—";
    const digest = document.createElement("code");
    digest.textContent = profile.digest || "—";
    digest.title = profile.digest || "";
    body.append(identity, meta, target, digest);
    label.append(radio, body);
    elements.profilePicker.append(label);
  }
}

function renderGenerationControls() {
  if (!elements.generateScript) return;
  const dictionary = copy[state.locale];
  const task = selectedTask();
  const profile = selectedProfile();
  const ready = Boolean(
    task?.digest
    && profile?.id
    && profile?.digest
    && state.preflight?.generationReady
    && state.doctor?.ready
    && state.projectResolved
    && state.generationProjectMatched
    && !state.recovery?.stale
    && !state.generationPending
    && !state.reviewPending
  );
  elements.generateScript.disabled = !ready;
  elements.generateScript.textContent = state.generationPending
    ? dictionary.generatingCandidate
    : dictionary.generateCandidate;
  elements.cancelGeneration.hidden = !state.generationPending;
  elements.cancelGeneration.disabled = !state.generationPending;
  elements.generationError.hidden = !state.generationError;
  elements.generationError.textContent = state.generationError
    ? localizedError(state.generationError, "generationFailed")
    : "";
}

async function loadScriptVersions(taskId) {
  const epoch = ++state.scriptsEpoch;
  state.scriptsController?.abort();
  const controller = new AbortController();
  state.scriptsController = controller;
  state.scriptsPending = true;
  state.scriptLoadError = null;
  renderScriptVersions();
  renderWorkflow();
  try {
    const payload = await api(`/api/intranet/tasks/${encodeURIComponent(taskId)}/script-versions`, {
      signal: controller.signal,
    });
    if (epoch !== state.scriptsEpoch || state.selectedTaskId !== taskId) return;
    state.scriptVersions = Array.isArray(payload.scriptVersions) ? payload.scriptVersions : [];
    state.currentApproved = payload.currentApproved || null;
    if (!state.scriptVersions.some((scriptVersion) => scriptVersion.id === state.selectedScriptId)) {
      state.selectedScriptId = state.currentApproved?.scriptVersionId
        || state.scriptVersions[0]?.id
        || null;
      state.scriptDetail = null;
      state.scriptDetailError = null;
    }
  } catch (error) {
    if (error?.name === "AbortError" || epoch !== state.scriptsEpoch || state.selectedTaskId !== taskId) return;
    state.scriptVersions = [];
    state.currentApproved = null;
    state.scriptLoadError = error;
  } finally {
    if (epoch === state.scriptsEpoch && state.selectedTaskId === taskId) {
      state.scriptsPending = false;
      renderScriptVersions();
      renderWorkflow();
      if (state.selectedScriptId) loadScriptDetail(taskId, state.selectedScriptId);
      else renderScriptReview();
    }
  }
}

function renderScriptVersions() {
  if (!elements.scriptVersionList) return;
  const dictionary = copy[state.locale];
  elements.scriptVersionList.innerHTML = "";
  elements.scriptVersionList.setAttribute("aria-busy", String(state.scriptsPending));
  if (!state.selectedTaskId) {
    elements.scriptVersionCount.textContent = "—";
    elements.scriptVersionList.append(makeMessage(dictionary.selectTaskForScripts, "empty-copy"));
    return;
  }
  if (state.scriptsPending) {
    elements.scriptVersionCount.textContent = "—";
    elements.scriptVersionList.append(makeMessage(dictionary.loadingScripts, "loading-copy"));
    return;
  }
  if (state.scriptLoadError) {
    elements.scriptVersionCount.textContent = "—";
    elements.scriptVersionList.append(makeRetryState(
      dictionary.scriptLoadFailed,
      dictionary.retryScripts,
      () => loadScriptVersions(state.selectedTaskId),
    ));
    return;
  }
  elements.scriptVersionCount.textContent = String(state.scriptVersions.length);
  if (state.scriptVersions.length === 0) {
    elements.scriptVersionList.append(makeMessage(dictionary.noScripts, "empty-copy"));
    return;
  }
  for (const scriptVersion of state.scriptVersions) {
    const selected = scriptVersion.id === state.selectedScriptId;
    const approved = state.currentApproved?.scriptVersionId === scriptVersion.id;
    const decision = selected ? state.scriptDetail?.reviewDecision?.decision : null;
    const card = document.createElement("article");
    card.className = `script-version-card${selected ? " is-selected" : ""}`;
    const head = document.createElement("div");
    head.className = "script-version-head";
    const identity = document.createElement("div");
    const id = document.createElement("strong");
    id.textContent = scriptVersion.id || "—";
    const version = document.createElement("span");
    version.textContent = dictionary.version(scriptVersion.version || 1);
    identity.append(id, version);
    const status = document.createElement("span");
    status.className = `status-tag${approved ? " is-approved" : decision === "rejected" ? " is-rejected" : ""}`;
    status.textContent = approved
      ? dictionary.scriptApproved
      : decision === "rejected"
        ? dictionary.scriptRejected
        : dictionary.scriptCandidate;
    head.append(identity, status);
    const digest = document.createElement("code");
    digest.className = "script-version-digest";
    digest.textContent = scriptVersion.digest || "—";
    digest.title = scriptVersion.digest || "";
    const select = document.createElement("button");
    select.className = "select-button";
    select.type = "button";
    select.setAttribute("aria-label", dictionary.selectScript(scriptVersion.id || "—", scriptVersion.version || 1));
    select.setAttribute("aria-pressed", String(selected));
    select.textContent = selected ? dictionary.selected : dictionary.choose;
    select.addEventListener("click", () => selectScriptVersion(scriptVersion.id));
    card.append(head, digest, select);
    elements.scriptVersionList.append(card);
  }
}

function selectScriptVersion(scriptVersionId) {
  if (!state.scriptVersions.some((item) => item.id === scriptVersionId) || scriptVersionId === state.selectedScriptId) return;
  state.detailController?.abort();
  state.reviewController?.abort();
  state.detailEpoch += 1;
  state.reviewEpoch += 1;
  state.reviewPending = false;
  state.selectedScriptId = scriptVersionId;
  state.scriptDetail = null;
  state.scriptDetailError = null;
  state.reviewError = null;
  renderScriptVersions();
  renderScriptReview();
  loadScriptDetail(state.selectedTaskId, scriptVersionId);
}

async function loadScriptDetail(taskId, scriptVersionId) {
  const epoch = ++state.detailEpoch;
  state.detailController?.abort();
  const controller = new AbortController();
  state.detailController = controller;
  state.scriptDetailPending = true;
  state.scriptDetailError = null;
  renderScriptReview();
  renderWorkflow();
  try {
    const payload = await api(
      `/api/intranet/tasks/${encodeURIComponent(taskId)}/script-versions/${encodeURIComponent(scriptVersionId)}`,
      { signal: controller.signal },
    );
    if (
      epoch !== state.detailEpoch
      || state.selectedTaskId !== taskId
      || state.selectedScriptId !== scriptVersionId
    ) return;
    state.scriptDetail = payload;
    if (Object.hasOwn(payload, "currentApproved")) state.currentApproved = payload.currentApproved;
  } catch (error) {
    if (
      error?.name === "AbortError"
      || epoch !== state.detailEpoch
      || state.selectedTaskId !== taskId
      || state.selectedScriptId !== scriptVersionId
    ) return;
    state.scriptDetail = null;
    state.scriptDetailError = error;
  } finally {
    if (
      epoch === state.detailEpoch
      && state.selectedTaskId === taskId
      && state.selectedScriptId === scriptVersionId
    ) {
      state.scriptDetailPending = false;
      renderScriptVersions();
      renderScriptReview();
      renderWorkflow();
    }
  }
}

function renderScriptReview() {
  if (!elements.scriptReview) return;
  const dictionary = copy[state.locale];
  elements.scriptReview.setAttribute("aria-busy", String(state.scriptDetailPending || state.reviewPending));
  document.querySelector("#scriptReviewRetry")?.remove();
  if (!state.selectedScriptId) {
    showReviewEmpty(dictionary.selectCandidateForReview);
    return;
  }
  if (state.scriptDetailPending) {
    showReviewEmpty(dictionary.loadingScriptDetail);
    return;
  }
  if (state.scriptDetailError) {
    showReviewEmpty(dictionary.scriptDetailFailed, () => loadScriptDetail(state.selectedTaskId, state.selectedScriptId));
    return;
  }
  const payload = state.scriptDetail;
  const scriptVersion = payload?.scriptVersion;
  if (!scriptVersion) {
    showReviewEmpty(dictionary.selectCandidateForReview);
    return;
  }

  elements.scriptReviewEmpty.hidden = true;
  elements.scriptReviewContent.hidden = false;
  elements.scriptReviewIdentity.textContent = `${scriptVersion.id || "—"} · v${scriptVersion.version || 1}`;
  const approved = state.currentApproved?.scriptVersionId === scriptVersion.id;
  const decision = payload.reviewDecision?.decision || null;
  elements.scriptReviewStatus.textContent = approved
    ? dictionary.scriptApproved
    : decision === "rejected"
      ? dictionary.scriptRejected
      : dictionary.scriptCandidate;
  elements.scriptReviewStatus.className = `status-tag${approved ? " is-approved" : decision === "rejected" ? " is-rejected" : ""}`;

  elements.scriptDigestFacts.innerHTML = "";
  const facts = [
    [dictionary.scriptDigestLabel, scriptVersion.digest],
    [dictionary.taskDigestLabel, scriptVersion.provenance?.taskRef?.digest],
    [dictionary.datasetDigestLabel, scriptVersion.provenance?.datasetRef?.digest],
    [dictionary.profileDigestLabel, scriptVersion.provenance?.profileRef?.digest],
    [
      dictionary.currentPointerLabel,
      state.currentApproved
        ? `${state.currentApproved.scriptVersionId || "—"} · v${state.currentApproved.pointerVersion ?? "—"}`
        : "0",
    ],
  ];
  for (const [label, value] of facts) appendDefinition(elements.scriptDigestFacts, label, value ?? "—");

  elements.reviewDecisionSummary.textContent = formatReviewDecision(payload.reviewDecision);
  const approvedVersion = state.scriptVersions.find(
    (item) => item.id === state.currentApproved?.scriptVersionId,
  );
  elements.scriptDiff.textContent = renderCandidateDiff(
    approvedVersion?.spec?.content,
    scriptVersion.spec?.content || "",
  );
  elements.scriptPlanPath.textContent = scriptVersion.plan?.path || "—";
  elements.scriptPlan.textContent = scriptVersion.plan?.content || "";
  elements.scriptSpecPath.textContent = scriptVersion.spec?.path || "—";
  elements.scriptSpec.textContent = scriptVersion.spec?.content || "";
  renderArtifactFiles(scriptVersion.files || []);
  elements.scriptProvenance.textContent = JSON.stringify(scriptVersion.provenance || {}, null, 2);
  renderValidation(scriptVersion.validation, scriptVersion.logSummary || []);

  const draft = readReviewDraft();
  elements.approveConfirmation.checked = Boolean(draft.confirm);
  elements.rejectReason.value = draft.reason || "";
  const decided = Boolean(payload.reviewDecision);
  elements.approveConfirmation.disabled = Boolean(!state.projectResolved || decided || state.reviewPending || state.recovery?.stale);
  elements.rejectReason.readOnly = Boolean(!state.projectResolved || decided || state.reviewPending || state.recovery?.stale);
  elements.approveScript.disabled = Boolean(
    !state.projectResolved || decided || state.reviewPending || state.recovery?.stale || !draft.confirm,
  );
  elements.rejectScript.disabled = Boolean(
    !state.projectResolved || decided || state.reviewPending || state.recovery?.stale || !String(draft.reason || "").trim(),
  );
  elements.approveScript.textContent = state.reviewPending
    ? dictionary.approvingCandidate
    : dictionary.approveCandidate;
  elements.rejectScript.textContent = state.reviewPending
    ? dictionary.rejectingCandidate
    : dictionary.rejectCandidate;
  elements.reviewDirty.hidden = decided || (!draft.confirm && !String(draft.reason || "").trim());
  elements.reviewError.hidden = !state.reviewError;
  elements.reviewError.textContent = state.reviewError
    ? localizedError(state.reviewError, state.reviewError.fallbackKey || "approvalFailed")
    : "";
}

function showReviewEmpty(message, retry) {
  elements.scriptReviewEmpty.hidden = false;
  elements.scriptReviewEmpty.textContent = message;
  elements.scriptReviewContent.hidden = true;
  if (retry) {
    const button = document.createElement("button");
    button.id = "scriptReviewRetry";
    button.className = "select-button review-retry";
    button.type = "button";
    button.textContent = copy[state.locale].retryScriptDetail;
    button.addEventListener("click", retry);
    elements.scriptReview.insertBefore(button, elements.scriptReviewContent);
  }
}

function renderArtifactFiles(files) {
  elements.scriptFiles.innerHTML = "";
  for (const file of files) {
    const item = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = file.path || "—";
    const content = document.createElement("pre");
    content.className = "code-surface";
    content.textContent = file.content || "";
    item.append(summary, content);
    elements.scriptFiles.append(item);
  }
}

function renderValidation(validation, logs) {
  const dictionary = copy[state.locale];
  elements.scriptValidation.innerHTML = "";
  const status = document.createElement("strong");
  const passed = validation?.status === "passed";
  status.className = passed ? "is-ready" : "is-blocked";
  status.textContent = passed ? dictionary.validationPassed : dictionary.validationBlocked;
  elements.scriptValidation.append(status);
  const blockers = makeBlockerList(validation?.blockers || validation?.issues || []);
  if (blockers.childElementCount) elements.scriptValidation.append(blockers);
  elements.scriptLogSummary.innerHTML = "";
  if (!logs.length) {
    const item = document.createElement("li");
    item.textContent = dictionary.noRoleLogs;
    elements.scriptLogSummary.append(item);
    return;
  }
  for (const entry of logs) {
    const item = document.createElement("li");
    item.textContent = [entry.role, entry.code, entry.status].filter(Boolean).join(" · ");
    elements.scriptLogSummary.append(item);
  }
}

function formatReviewDecision(decision) {
  const dictionary = copy[state.locale];
  if (!decision) return dictionary.reviewPending;
  const lead = decision.decision === "approved" ? dictionary.reviewApproved : dictionary.reviewRejected;
  return [lead, decision.actorId, decision.decidedAt, decision.reason].filter(Boolean).join(" · ");
}

function reviewDraftKey() {
  return state.selectedTaskId && state.selectedScriptId
    ? `${state.selectedTaskId}:${state.selectedScriptId}`
    : null;
}

function readReviewDraft() {
  const key = reviewDraftKey();
  return key ? state.reviewDrafts.get(key) || { confirm: false, reason: "" } : { confirm: false, reason: "" };
}

function saveReviewDraft() {
  const key = reviewDraftKey();
  if (!key) return;
  const draft = {
    confirm: Boolean(elements.approveConfirmation.checked),
    reason: elements.rejectReason.value,
  };
  state.reviewDrafts.set(key, draft);
  const decided = Boolean(state.scriptDetail?.reviewDecision);
  elements.approveScript.disabled = Boolean(
    decided || state.reviewPending || state.recovery?.stale || !draft.confirm,
  );
  elements.rejectScript.disabled = Boolean(
    decided || state.reviewPending || state.recovery?.stale || !draft.reason.trim(),
  );
  elements.reviewDirty.hidden = decided || (!draft.confirm && !draft.reason.trim());
}

async function generateCandidate() {
  const task = selectedTask();
  const profile = selectedProfile();
  if (
    !state.generationProjectMatched
    || !task?.digest
    || !profile?.id
    || !profile?.digest
    || !state.preflight?.generationReady
    || !state.doctor?.ready
  ) return;
  const taskId = task.id;
  const epoch = ++state.generationEpoch;
  state.generationController?.abort();
  const controller = new AbortController();
  state.generationController = controller;
  state.generationPending = true;
  state.generationError = null;
  renderGenerationControls();
  renderProfiles();
  renderWorkflow();
  try {
    const payload = await api(`/api/intranet/tasks/${encodeURIComponent(taskId)}/generate`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": makeIdempotencyKey("ui-generate-script"),
      },
      body: JSON.stringify({
        expectedTaskVersion: task.version,
        expectedTaskDigest: task.digest,
        profileRef: { id: profile.id, version: profile.version, digest: profile.digest },
      }),
    });
    if (epoch !== state.generationEpoch || state.selectedTaskId !== taskId) return;
    if (payload.scriptVersion) {
      state.scriptVersions = [
        payload.scriptVersion,
        ...state.scriptVersions.filter((item) => item.id !== payload.scriptVersion.id),
      ];
      state.currentApproved = payload.currentApproved || state.currentApproved;
      state.selectedScriptId = payload.scriptVersion.id;
      state.scriptDetail = payload;
      state.scriptDetailError = null;
      state.scriptDetailPending = false;
    }
    showToast(copy[state.locale].generationCreated);
    renderScriptVersions();
    renderScriptReview();
    elements.scriptReview?.focus({ preventScroll: true });
  } catch (error) {
    if (error?.name === "AbortError" || epoch !== state.generationEpoch || state.selectedTaskId !== taskId) return;
    state.generationError = error;
  } finally {
    if (epoch === state.generationEpoch && state.selectedTaskId === taskId) {
      state.generationPending = false;
      renderGenerationControls();
      renderProfiles();
      renderWorkflow();
      if (state.generationError) elements.generationError?.focus({ preventScroll: true });
    }
  }
}

function cancelGeneration(silent = false) {
  if (!state.generationPending) return;
  state.generationController?.abort();
  state.generationEpoch += 1;
  state.generationPending = false;
  if (!silent) state.generationError = { code: "UI_GENERATION_CANCELLED" };
  renderGenerationControls();
  renderProfiles();
  renderWorkflow();
}

async function approveCandidate(event) {
  event.preventDefault();
  const taskId = state.selectedTaskId;
  const scriptVersion = state.scriptDetail?.scriptVersion;
  if (!taskId || !scriptVersion) return;
  if (!elements.approveConfirmation.checked) {
    state.reviewError = { code: "UI_APPROVAL_CONFIRMATION_REQUIRED", fallbackKey: "approveExplicitRequired" };
    renderScriptReview();
    elements.approveConfirmation.focus();
    return;
  }
  await submitReviewDecision({
    action: "approve",
    body: {
      expectedScriptVersion: scriptVersion.version,
      expectedScriptDigest: scriptVersion.digest,
      expectedCurrentPointerVersion: state.currentApproved?.pointerVersion ?? 0,
      confirm: true,
    },
    successKey: "approvalConfirmed",
    fallbackKey: "approvalFailed",
  });
}

async function rejectCandidate(event) {
  event.preventDefault();
  const taskId = state.selectedTaskId;
  const scriptVersion = state.scriptDetail?.scriptVersion;
  const reason = elements.rejectReason.value.trim();
  if (!taskId || !scriptVersion) return;
  if (!reason) {
    state.reviewError = { code: "UI_REJECTION_REASON_REQUIRED", fallbackKey: "rejectReasonRequired" };
    renderScriptReview();
    elements.rejectReason.focus();
    return;
  }
  await submitReviewDecision({
    action: "reject",
    body: {
      expectedScriptVersion: scriptVersion.version,
      expectedScriptDigest: scriptVersion.digest,
      reason,
    },
    successKey: "rejectionRecorded",
    fallbackKey: "rejectionFailed",
  });
}

async function submitReviewDecision({ action, body, successKey, fallbackKey }) {
  const taskId = state.selectedTaskId;
  const scriptVersionId = state.selectedScriptId;
  if (!taskId || !scriptVersionId || state.reviewPending) return;
  const epoch = ++state.reviewEpoch;
  state.reviewController?.abort();
  const controller = new AbortController();
  state.reviewController = controller;
  state.reviewPending = true;
  state.reviewError = null;
  renderScriptReview();
  renderGenerationControls();
  try {
    const endpoint = action === "approve"
      ? `/api/intranet/tasks/${encodeURIComponent(taskId)}/script-versions/${encodeURIComponent(scriptVersionId)}/approve`
      : `/api/intranet/tasks/${encodeURIComponent(taskId)}/script-versions/${encodeURIComponent(scriptVersionId)}/reject`;
    const payload = await api(
      endpoint,
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": makeIdempotencyKey(`ui-script-${action}`),
        },
        body: JSON.stringify(body),
      },
    );
    if (
      epoch !== state.reviewEpoch
      || state.selectedTaskId !== taskId
      || state.selectedScriptId !== scriptVersionId
    ) return;
    state.scriptDetail = payload;
    state.currentApproved = payload.currentApproved || null;
    const key = reviewDraftKey();
    if (key) state.reviewDrafts.delete(key);
    showToast(copy[state.locale][successKey]);
    if (action === "approve") loadRunCatalog();
  } catch (error) {
    if (
      error?.name === "AbortError"
      || epoch !== state.reviewEpoch
      || state.selectedTaskId !== taskId
      || state.selectedScriptId !== scriptVersionId
    ) return;
    error.fallbackKey = fallbackKey;
    state.reviewError = error;
  } finally {
    if (
      epoch === state.reviewEpoch
      && state.selectedTaskId === taskId
      && state.selectedScriptId === scriptVersionId
    ) {
      state.reviewPending = false;
      renderScriptVersions();
      renderScriptReview();
      renderGenerationControls();
      renderWorkflow();
      if (state.reviewError) elements.reviewError?.focus({ preventScroll: true });
      else elements.scriptReview?.focus({ preventScroll: true });
    }
  }
}

function cancelTaskScopedRequests() {
  state.preflightController?.abort();
  state.bindingController?.abort();
  state.scriptsController?.abort();
  state.detailController?.abort();
  state.reviewController?.abort();
  if (state.generationPending) cancelGeneration(true);
  state.preflightEpoch += 1;
  state.bindingEpoch += 1;
  state.scriptsEpoch += 1;
  state.detailEpoch += 1;
  state.reviewEpoch += 1;
}

function resetTaskScopedState() {
  state.preflight = null;
  state.preflightError = null;
  state.preflightPending = false;
  state.selectedProfileKey = null;
  state.scriptVersions = [];
  state.currentApproved = null;
  state.scriptsPending = false;
  state.scriptLoadError = null;
  state.selectedScriptId = null;
  state.scriptDetail = null;
  state.scriptDetailPending = false;
  state.scriptDetailError = null;
  state.generationPending = false;
  state.generationError = null;
  state.reviewPending = false;
  state.reviewError = null;
}

function cancelRunScopedRequests() {
  state.runCatalogController?.abort();
  state.runPreviewController?.abort();
  state.runController?.abort();
  state.runHistoryController?.abort();
  state.runDetailController?.abort();
  state.runCancelController?.abort();
  state.runCatalogEpoch += 1;
  state.runPreviewEpoch += 1;
  state.runEpoch += 1;
  state.runHistoryEpoch += 1;
  state.runDetailEpoch += 1;
  state.runCancelEpoch += 1;
  stopRunDiscovery();
  cancelArtifactTransfers();
  for (const objectUrl of [...state.artifactObjectUrls]) revokeArtifactObjectUrl(objectUrl);
  for (const operation of state.maintenanceHandoffOperations.values()) operation.controller?.abort();
  state.maintenanceHandoffOperations.clear();
  state.maintenanceHandoffConfirmations.clear();
}

function resetRunScopedState() {
  state.runCatalog = [];
  state.runCatalogPending = true;
  state.runCatalogError = null;
  state.runCatalogController = null;
  state.runSelectionIds = [];
  state.runPreview = null;
  state.runPreviewPending = false;
  state.runPreviewError = null;
  state.runPreviewController = null;
  state.runPreviewDirty = false;
  state.runPending = false;
  state.runError = null;
  state.runController = null;
  state.activeRunId = null;
  state.activeRunSubmission = null;
  state.projectRunActive = false;
  state.runCancelPending = false;
  state.runCancelController = null;
  state.runHistory = [];
  state.runHistoryPending = true;
  state.runHistoryError = null;
  state.runHistoryController = null;
  state.selectedRunId = null;
  state.runDetail = null;
  state.runDetailPending = false;
  state.runDetailError = null;
  state.runDetailController = null;
  if (elements.runConfirmation) elements.runConfirmation.checked = false;
}

function makeBlockerList(blockers, { showCode = true, localize = localizedBlocker } = {}) {
  const list = document.createElement("ul");
  list.className = "blocker-list";
  for (const blockerValue of blockers || []) {
    const blocker = typeof blockerValue === "string" ? { code: blockerValue } : blockerValue || {};
    const item = document.createElement("li");
    const code = document.createElement("code");
    code.textContent = blocker.code || "PREFLIGHT_BLOCKED";
    const message = document.createElement("span");
    const context = [blocker.profileId, blocker.id, blocker.key, blocker.field, blocker.path]
      .filter((value) => typeof value === "string" && value)
      .join(" · ");
    message.textContent = `${localize(blocker)}${context ? ` · ${context}` : ""}`;
    if (showCode) item.append(code);
    item.append(message);
    list.append(item);
  }
  return list;
}

function mergeBlockers(...groups) {
  const seen = new Set();
  const merged = [];
  for (const blocker of groups.flat()) {
    const code = typeof blocker === "string" ? blocker : blocker?.code;
    const key = code || JSON.stringify(blocker);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(blocker);
  }
  return merged;
}

function appendDefinition(list, label, value) {
  const wrapper = document.createElement("div");
  const term = document.createElement("dt");
  term.textContent = label;
  const description = document.createElement("dd");
  const code = document.createElement("code");
  code.textContent = String(value);
  code.title = String(value);
  description.append(code);
  wrapper.append(term, description);
  list.append(wrapper);
}

function renderCandidateDiff(previous, candidate) {
  const dictionary = copy[state.locale];
  if (previous === undefined || previous === null) {
    const additions = String(candidate || "").split("\n").map((line) => `+ ${line}`).join("\n");
    return `${dictionary.noApprovedBaseline}\n${additions}`;
  }
  if (String(previous) === String(candidate)) return dictionary.noContentChanges;
  const before = String(previous).split("\n");
  const after = String(candidate).split("\n");
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < before.length - prefix
    && suffix < after.length - prefix
    && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) suffix += 1;
  return [
    ...before.slice(0, prefix).map((line) => `  ${line}`),
    ...before.slice(prefix, before.length - suffix).map((line) => `- ${line}`),
    ...after.slice(prefix, after.length - suffix).map((line) => `+ ${line}`),
    ...before.slice(before.length - suffix).map((line) => `  ${line}`),
  ].join("\n");
}

function renderRecovery() {
  if (!elements.recoveryBanner) return;
  const stale = Boolean(state.recovery?.stale || state.recovery?.source === "last-good");
  const projectBlocked = !state.projectResolved;
  const taskFormLocked = stale || state.taskMutationPending;
  const datasetFormLocked = stale || projectBlocked || state.datasetMutationPending;
  elements.recoveryBanner.hidden = !stale;
  elements.recoveryBanner.textContent = stale
    ? copy[state.locale][`recovery_${state.recovery?.reason}`] || copy[state.locale].recoveryStale
    : "";
  document.body.toggleAttribute("data-readonly", stale);
  elements.taskForm.setAttribute("aria-busy", String(state.taskMutationPending));
  elements.datasetForm.setAttribute("aria-busy", String(state.datasetMutationPending));
  elements.taskForm.querySelector('button[type="submit"]').disabled = taskFormLocked || projectBlocked;
  elements.datasetForm.querySelector('button[type="submit"]').disabled = datasetFormLocked;
  document.querySelectorAll("#taskForm input, #taskForm textarea").forEach((field) => {
    field.readOnly = taskFormLocked;
  });
  document.querySelectorAll("#datasetForm input, #datasetForm textarea").forEach((field) => {
    field.readOnly = datasetFormLocked;
  });
  document.querySelectorAll("#datasetForm select, #datasetForm [data-dataset-mutation]").forEach((control) => {
    if (!(control instanceof HTMLInputElement) && !(control instanceof HTMLTextAreaElement)) {
      control.disabled = stale || projectBlocked;
    }
  });
  renderDatasetEditor();
  renderBinding();
  renderProfiles();
  renderGenerationControls();
  renderScriptReview();
  renderRunCatalog();
  renderRunControls();
  if (projectBlocked) {
    document.querySelectorAll("[data-mutation-control], [data-dataset-mutation]").forEach((control) => {
      control.disabled = true;
    });
  }
}

async function createTask(event) {
  event.preventDefault();
  if (state.taskMutationPending || state.recovery?.stale || !state.projectResolved) return;
  const submit = elements.taskForm.querySelector('button[type="submit"]');
  const formData = new FormData(elements.taskForm);
  const title = String(formData.get("title") || "").trim();
  const scenario = String(formData.get("scenario") || "").trim();
  if (!title || !scenario) return;
  state.taskMutationPending = true;
  renderLocalSettings();
  renderRecovery();
  elements.taskFormError.hidden = true;
  state.taskFormError = null;
  submit.disabled = true;
  submit.textContent = copy[state.locale].creatingTask;
  try {
    const payload = await api("/api/intranet/tasks", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": makeIdempotencyKey("ui-create-task"),
      },
      body: JSON.stringify({ title, scenario }),
    });
    if (payload.task) {
      invalidateTaskListRequest();
      if (payload.task.id !== state.selectedTaskId) {
        cancelTaskScopedRequests();
        resetTaskScopedState();
      }
      state.tasks = [payload.task, ...state.tasks.filter((task) => task.id !== payload.task.id)];
      state.selectedTaskId = payload.task.id;
    }
    elements.taskForm.reset();
    renderTasks();
    renderBinding();
    renderWorkflow();
    if (payload.task) {
      loadPreflight(payload.task.id);
      loadScriptVersions(payload.task.id);
    }
    loadRunCatalog();
    showToast(copy[state.locale].taskCreated);
  } catch (error) {
    state.taskFormError = error;
    renderFormErrors();
  } finally {
    state.taskMutationPending = false;
    renderLocalSettings();
    submit.textContent = copy[state.locale].createTask;
    renderRecovery();
  }
}

async function saveDataset(event) {
  event.preventDefault();
  if (state.datasetMutationPending || state.recovery?.stale || !state.projectResolved) return;
  const submit = elements.datasetForm.querySelector('button[type="submit"]');
  const name = state.datasetDraft.name.trim();
  if (!name) return;
  const invalidValueDraft = firstInvalidDatasetValueDraft();
  if (invalidValueDraft) {
    state.datasetFormError = { code: invalidValueDraft.code || "UI_DATASET_VALUE_INVALID" };
    renderFormErrors();
    return;
  }
  let jsonText;
  if (state.datasetEditorMode === "json") {
    try {
      const parsed = JSON.parse(state.datasetJsonDraftText);
      if (!parsed || !Array.isArray(parsed.records) || parsed.records.length === 0) {
        throw Object.assign(new Error("records required"), { code: "UI_DATASET_RECORDS_REQUIRED" });
      }
      jsonText = state.datasetJsonDraftText;
    } catch (error) {
      state.datasetFormError = error?.code ? error : Object.assign(error, { code: "DATASET_JSON_INVALID" });
      renderFormErrors();
      return;
    }
  } else {
    const validationError = validateDatasetFormDraft();
    if (validationError) {
      state.datasetFormError = validationError;
      renderFormErrors();
      return;
    }
    jsonText = serializeDatasetDraft();
  }
  elements.datasetFormError.hidden = true;
  state.datasetFormError = null;
  state.datasetMutationPending = true;
  renderLocalSettings();
  renderRecovery();
  submit.disabled = true;
  submit.textContent = copy[state.locale].savingJson;
  try {
    const requestBody = { name, jsonText };
    if (state.datasetDraft.datasetId) {
      requestBody.datasetId = state.datasetDraft.datasetId;
      requestBody.expectedVersion = state.datasetDraft.expectedVersion;
    }
    const payload = await api("/api/intranet/datasets", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": makeIdempotencyKey("ui-save-dataset"),
      },
      body: JSON.stringify(requestBody),
    });
    if (payload.dataset) {
      invalidateDatasetListRequest();
      state.datasets = [payload.dataset, ...state.datasets.filter((dataset) => dataset.id !== payload.dataset.id)];
      state.selectedDatasetId = payload.dataset.id;
      hydrateDatasetDraft(payload.dataset);
    }
    renderDatasets();
    renderDatasetEditor();
    renderBinding();
    showToast(copy[state.locale].jsonSaved);
  } catch (error) {
    state.datasetFormError = error;
    renderFormErrors();
  } finally {
    state.datasetMutationPending = false;
    renderLocalSettings();
    submit.textContent = copy[state.locale].saveDataset;
    renderRecovery();
  }
}

async function bindDataset() {
  if (state.recovery?.stale || !state.projectResolved) return;
  const task = selectedTask();
  const dataset = selectedDataset();
  if (!task || !dataset) return;
  const taskId = task.id;
  const epoch = ++state.bindingEpoch;
  state.bindingController?.abort();
  const controller = new AbortController();
  state.bindingController = controller;
  elements.bindDataset.disabled = true;
  elements.bindDataset.textContent = copy[state.locale].bindingSelected;
  state.preflightError = null;
  try {
    const payload = await api(`/api/intranet/tasks/${encodeURIComponent(taskId)}/bind-dataset`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": makeIdempotencyKey("ui-bind-dataset"),
      },
      body: JSON.stringify({
        expectedTaskVersion: task.version,
        datasetId: dataset.id,
        datasetVersion: dataset.version,
        datasetDigest: dataset.digest,
      }),
      signal: controller.signal,
    });
    if (epoch !== state.bindingEpoch || state.selectedTaskId !== taskId) return;
    if (payload.task) {
      state.tasks = state.tasks.map((current) => (current.id === payload.task.id ? payload.task : current));
      renderTasks();
    }
    showToast(copy[state.locale].datasetBound);
    if (state.selectedTaskId === taskId) await loadPreflight(taskId);
  } catch (error) {
    if (error?.name === "AbortError" || epoch !== state.bindingEpoch || state.selectedTaskId !== taskId) return;
    state.preflightError = error;
    renderPreflight();
  } finally {
    if (epoch === state.bindingEpoch && state.selectedTaskId === taskId) {
      state.bindingController = null;
      renderBinding();
      renderWorkflow();
    }
  }
}

async function loadRunCatalog() {
  if (!elements.runSelectionList) return;
  const epoch = ++state.runCatalogEpoch;
  state.runCatalogController?.abort();
  const controller = new AbortController();
  state.runCatalogController = controller;
  state.runCatalogPending = true;
  state.runCatalogError = null;
  invalidateRunPreview(Boolean(state.runPreview));
  renderRunCatalog();
  renderRunControls();
  renderWorkflow();
  const taskSnapshot = [...state.tasks];
  try {
    const payloads = await Promise.all(taskSnapshot.map(async (task) => ({
      task,
      payload: await api(`/api/intranet/tasks/${encodeURIComponent(task.id)}/script-versions`, {
        signal: controller.signal,
      }),
    })));
    if (epoch !== state.runCatalogEpoch) return;
    state.runCatalog = payloads.flatMap(({ task, payload }) => {
      const pointer = payload.currentApproved;
      if (!pointer?.scriptVersionId) return [];
      const scriptVersion = (payload.scriptVersions || []).find((candidate) => (
        candidate.id === pointer.scriptVersionId
        && (!pointer.scriptVersionDigest || candidate.digest === pointer.scriptVersionDigest)
      ));
      return scriptVersion ? [{ task, scriptVersion, currentApproved: pointer }] : [];
    });
    const available = new Set(state.runCatalog.map(runCatalogKey));
    state.runSelectionIds = state.runSelectionIds.filter((key) => available.has(key));
  } catch (error) {
    if (error?.name === "AbortError" || epoch !== state.runCatalogEpoch) return;
    state.runCatalog = [];
    state.runSelectionIds = [];
    state.runCatalogError = error;
  } finally {
    if (epoch === state.runCatalogEpoch) {
      state.runCatalogPending = false;
      state.runCatalogController = null;
      renderRunCatalog();
      renderRunControls();
      renderWorkflow();
    }
  }
}

function renderRunCatalog() {
  if (!elements.runSelectionList || !elements.runCatalogStatus) return;
  const dictionary = copy[state.locale];
  elements.runCatalogStatus.innerHTML = "";
  elements.runCatalogStatus.setAttribute("aria-busy", String(state.runCatalogPending));
  elements.runSelectionList.innerHTML = "";
  if (state.runCatalogPending) {
    elements.runCatalogStatus.append(makeMessage(dictionary.loadingRunCatalog, "loading-copy"));
  } else if (state.runCatalogError) {
    elements.runCatalogStatus.append(makeRetryState(
      dictionary.runCatalogFailed,
      dictionary.retryRunCatalog,
      loadRunCatalog,
    ));
  } else if (state.runCatalog.length === 0) {
    elements.runCatalogStatus.append(makeMessage(dictionary.noApprovedScripts, "empty-copy"));
  }

  const selectedItems = selectedRunCatalogItems();
  const selectedKeys = new Set(state.runSelectionIds);
  const remainingItems = state.runCatalog.filter((item) => !selectedKeys.has(runCatalogKey(item)));
  const displayItems = [...selectedItems, ...remainingItems];
  for (const item of displayItems) {
    const key = runCatalogKey(item);
    const selectedIndex = state.runSelectionIds.indexOf(key);
    const selected = selectedIndex >= 0;
    const row = document.createElement("li");
    row.className = `run-selection-row${selected ? " is-selected" : ""}`;
    row.dataset.runTaskId = item.task.id;
    row.dataset.runScriptId = item.scriptVersion.id;

    const selection = document.createElement("label");
    selection.className = "run-selection-main";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selected;
    checkbox.disabled = state.runCatalogPending || state.runPreviewPending || state.runPending || state.runCancelPending;
    checkbox.setAttribute("aria-label", dictionary.selectApprovedScript(
      item.task.title || item.task.id,
      item.scriptVersion.id,
      item.scriptVersion.version,
    ));
    checkbox.addEventListener("change", () => toggleRunSelection(key, checkbox.checked));
    const order = document.createElement("span");
    order.className = "run-order-marker";
    order.textContent = selected ? String(selectedIndex + 1).padStart(2, "0") : "—";
    order.setAttribute("aria-hidden", "true");
    const copyBlock = document.createElement("span");
    copyBlock.className = "run-selection-copy";
    const title = document.createElement("strong");
    title.textContent = item.task.title || item.task.id;
    const identity = document.createElement("span");
    identity.textContent = `${item.task.id} · ${item.scriptVersion.id} · v${item.scriptVersion.version}`;
    const digest = document.createElement("code");
    digest.textContent = item.scriptVersion.digest || "—";
    const disposition = document.createElement("span");
    const dispositionStatus = item.scriptVersion.executionDisposition?.status
      || item.currentApproved.executionDisposition?.status
      || "executable";
    const dispositionReason = item.scriptVersion.executionDisposition?.reason
      || item.currentApproved.executionDisposition?.reason;
    disposition.className = `run-disposition${dispositionStatus === "non-executing" ? " is-blocked" : ""}`;
    disposition.textContent = dispositionReason === "HEALER_FIXME"
      ? dictionary.healerFixme
      : `${dictionary.currentApprovedScript} · ${dispositionStatus}`;
    copyBlock.append(title, identity, digest, disposition);
    selection.append(checkbox, order, copyBlock);

    const controls = document.createElement("div");
    controls.className = "run-order-controls";
    controls.append(
      makeRunOrderButton(item, selectedIndex, -1, dictionary.moveUp, dictionary.moveRunUp(item.task.title || item.task.id)),
      makeRunOrderButton(item, selectedIndex, 1, dictionary.moveDown, dictionary.moveRunDown(item.task.title || item.task.id)),
    );
    row.append(selection, controls);
    elements.runSelectionList.append(row);
  }
  elements.runSelectionCount.textContent = dictionary.runSelectionCount(
    state.runSelectionIds.length,
    state.runCatalog.length,
  );
}

function makeRunOrderButton(item, selectedIndex, delta, textValue, ariaLabel) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "run-order-button";
  button.dataset.runMove = delta < 0 ? "up" : "down";
  button.textContent = textValue;
  button.setAttribute("aria-label", ariaLabel);
  button.disabled = selectedIndex < 0
    || (delta < 0 && selectedIndex === 0)
    || (delta > 0 && selectedIndex === state.runSelectionIds.length - 1)
    || state.runPreviewPending
    || state.runPending
    || state.runCancelPending;
  button.addEventListener("click", () => moveRunSelection(runCatalogKey(item), delta));
  return button;
}

function toggleRunSelection(key, selected) {
  if (selected && !state.runSelectionIds.includes(key)) state.runSelectionIds.push(key);
  if (!selected) state.runSelectionIds = state.runSelectionIds.filter((candidate) => candidate !== key);
  invalidateRunPreview(Boolean(state.runPreview));
  state.runError = null;
  renderRunCatalog();
  renderRunPreview();
  renderRunControls();
}

function moveRunSelection(key, delta) {
  const index = state.runSelectionIds.indexOf(key);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= state.runSelectionIds.length) return;
  const next = [...state.runSelectionIds];
  [next[index], next[target]] = [next[target], next[index]];
  state.runSelectionIds = next;
  invalidateRunPreview(Boolean(state.runPreview));
  state.runError = null;
  renderRunCatalog();
  renderRunPreview();
  renderRunControls();
}

function invalidateRunPreview(markDirty) {
  if (state.runPreviewPending) {
    state.runPreviewController?.abort();
    state.runPreviewEpoch += 1;
    state.runPreviewPending = false;
    state.runPreviewController = null;
    renderLocalSettings();
  }
  if (markDirty) state.runPreviewDirty = true;
  if (elements.runConfirmation) elements.runConfirmation.checked = false;
}

async function previewRun() {
  const selections = runRequestSelections();
  if (selections.length === 0 || state.runPreviewPending || state.runPending) return;
  const epoch = ++state.runPreviewEpoch;
  state.runPreviewController?.abort();
  const controller = new AbortController();
  state.runPreviewController = controller;
  state.runPreviewPending = true;
  state.runPreviewError = null;
  state.runError = null;
  state.runPreview = null;
  state.runPreviewDirty = false;
  elements.runConfirmation.checked = false;
  renderLocalSettings();
  renderRunCatalog();
  renderRunPreview();
  renderRunControls();
  renderWorkflow();
  try {
    const payload = await api("/api/intranet/runs/preview", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ selections }),
    });
    if (epoch !== state.runPreviewEpoch) return;
    state.runPreview = payload;
    state.runPreviewDirty = false;
    if (payload.recovery?.stale) {
      state.recovery = payload.recovery;
      renderRecovery();
    }
  } catch (error) {
    if (error?.name === "AbortError" || epoch !== state.runPreviewEpoch) return;
    state.runPreviewError = error;
  } finally {
    if (epoch === state.runPreviewEpoch) {
      state.runPreviewPending = false;
      state.runPreviewController = null;
      renderLocalSettings();
      renderRunCatalog();
      renderRunPreview();
      renderRunControls();
      renderWorkflow();
      if (state.runPreviewError) elements.runError?.focus({ preventScroll: true });
    }
  }
}

function renderRunPreview() {
  if (!elements.runPreviewPanel) return;
  const dictionary = copy[state.locale];
  const preview = state.runPreview;
  elements.runPreviewPanel.hidden = !preview;
  elements.runDirty.hidden = !state.runPreviewDirty;
  if (!preview) return;
  elements.runPreviewDigest.textContent = preview.previewDigest || "—";
  elements.runPreviewDigest.title = preview.previewDigest || "";
  elements.runEligibility.className = `run-eligibility${preview.eligible ? " is-ready" : " is-blocked"}`;
  elements.runEligibility.textContent = preview.eligible ? dictionary.runEligible : dictionary.runBlocked;
  elements.runPreviewBlockers.innerHTML = "";
  for (const blocker of preview.blockers || []) {
    const item = document.createElement("li");
    const code = document.createElement("code");
    code.textContent = blocker.code || "RUN_BLOCKED";
    const message = document.createElement("span");
    message.textContent = localizedBlocker(blocker);
    item.append(code, message);
    elements.runPreviewBlockers.append(item);
  }
  elements.runPreviewSelections.innerHTML = "";
  for (const selection of preview.selections || []) {
    elements.runPreviewSelections.append(makeFrozenSelectionRow(selection));
  }
}

function makeFrozenSelectionRow(selection) {
  const dictionary = copy[state.locale];
  const item = document.createElement("li");
  const heading = document.createElement("div");
  heading.className = "frozen-selection-heading";
  const order = document.createElement("span");
  order.className = "run-order-marker";
  order.textContent = String(Number(selection.order || 0) + 1).padStart(2, "0");
  const identity = document.createElement("strong");
  identity.textContent = `${selection.taskRef?.id || "—"} → ${selection.scriptVersionRef?.id || "—"}`;
  heading.append(order, identity);
  const facts = document.createElement("dl");
  facts.className = "frozen-facts";
  appendFrozenFact(facts, dictionary.frozenTask, selection.taskRef);
  appendFrozenFact(facts, dictionary.frozenScript, selection.scriptVersionRef);
  appendFrozenFact(facts, dictionary.frozenProfile, selection.profileRef);
  appendFrozenFact(facts, dictionary.frozenDataset, selection.datasetRef);
  const recordValue = (selection.recordRefs || []).map((record) => {
    const ordinal = Number.isInteger(record.ordinal) ? `#${record.ordinal}` : "";
    return [record.name || record.id || "—", ordinal, record.digest || "—"].filter(Boolean).join(" · ");
  }).join("\n") || "—";
  appendFrozenFact(facts, dictionary.frozenRecords, recordValue);
  item.append(heading, facts);
  return item;
}

function appendFrozenFact(list, label, refOrValue) {
  const wrapper = document.createElement("div");
  const term = document.createElement("dt");
  term.textContent = label;
  const description = document.createElement("dd");
  description.textContent = typeof refOrValue === "string" ? refOrValue : formatFrozenRef(refOrValue);
  wrapper.append(term, description);
  list.append(wrapper);
}

function formatFrozenRef(ref) {
  if (!ref) return "—";
  const identity = ref.id || ref.datasetId || ref.name || "—";
  const version = ref.version === undefined || ref.version === null ? "—" : `v${ref.version}`;
  return `${identity} · ${version} · ${ref.digest || "—"}`;
}

function runRequestSelections() {
  return selectedRunCatalogItems().map((item) => ({
    taskId: item.task.id,
    scriptVersionId: item.scriptVersion.id,
  }));
}

function selectedRunCatalogItems() {
  const byKey = new Map(state.runCatalog.map((item) => [runCatalogKey(item), item]));
  return state.runSelectionIds.map((key) => byKey.get(key)).filter(Boolean);
}

function runCatalogKey(item) {
  return `${item.task.id}:${item.scriptVersion.id}`;
}

function previewCanBeConfirmed() {
  if (!state.runPreview || state.runPreviewDirty) return false;
  if (state.runPreview.eligible) return true;
  const blockers = state.runPreview.blockers || [];
  return blockers.length > 0 && blockers.every((blocker) => blocker?.code === "RUN_SCRIPT_NON_EXECUTING");
}

function renderRunControls() {
  if (!elements.previewRun) return;
  const dictionary = copy[state.locale];
  const waitingForCreate = state.runPending && !state.activeRunId;
  const projectBlocked = !state.projectResolved;
  const canConfirm = previewCanBeConfirmed() && !state.recovery?.stale && !projectBlocked;
  elements.refreshRunCatalog.disabled = projectBlocked || state.runCatalogPending || state.runPreviewPending || state.runPending || state.runCancelPending;
  elements.previewRun.disabled = state.runSelectionIds.length === 0
    || projectBlocked
    || state.runCatalogPending
    || state.runPreviewPending
    || state.runPending
    || state.runCancelPending;
  elements.previewRun.textContent = state.runPreviewPending ? dictionary.previewingRun : dictionary.previewRun;
  elements.runConfirmation.disabled = !canConfirm || state.runPending || state.runCancelPending;
  elements.createRun.disabled = !canConfirm
    || !elements.runConfirmation.checked
    || state.runPending
    || state.runCancelPending;
  elements.createRun.textContent = state.runPending ? dictionary.runningRun : dictionary.confirmAndRun;
  elements.cancelRun.hidden = !waitingForCreate && !state.activeRunId && !state.runCancelPending;
  elements.cancelRun.disabled = projectBlocked || state.runCancelPending || Boolean(state.recovery?.stale);
  elements.cancelRun.textContent = state.runCancelPending
    ? dictionary.cancellingRun
    : state.activeRunId
      ? dictionary.cancelRun
      : dictionary.stopWaiting;
  elements.runError.hidden = !state.runPreviewError && !state.runError;
  const error = state.runError || state.runPreviewError;
  elements.runError.textContent = error
    ? localizedError(error, error.fallbackKey || (state.runPreviewError ? "runPreviewFailed" : "runCreateFailed"))
    : "";
}

async function createRun(event) {
  event.preventDefault();
  if (!state.projectResolved || !previewCanBeConfirmed() || !elements.runConfirmation.checked || state.recovery?.stale) return;
  const selections = runRequestSelections();
  if (selections.length === 0 || state.runPending) return;
  const epoch = ++state.runEpoch;
  state.runController?.abort();
  const controller = new AbortController();
  const idempotencyKey = makeIdempotencyKey("ui-create-run");
  const submission = {
    idempotencyKey,
    previewDigest: state.runPreview.previewDigest,
  };
  state.runController = controller;
  state.runPending = true;
  state.runError = null;
  state.activeRunId = null;
  state.activeRunSubmission = submission;
  renderLocalSettings();
  renderRunCatalog();
  renderRunControls();
  renderWorkflow();
  try {
    const createRequest = api("/api/intranet/runs", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        confirm: true,
        previewDigest: state.runPreview.previewDigest,
        selections,
      }),
    });
    startRunDiscovery(epoch);
    const payload = await createRequest;
    if (epoch !== state.runEpoch) return;
    const detail = normalizeRunDetail(payload);
    if (detail && !matchesActiveRunSubmission(detail, submission)) {
      throw Object.assign(new Error("Run submission binding mismatch."), {
        code: "UI_RUN_SUBMISSION_BINDING_MISMATCH",
      });
    }
    const runId = detail?.runRecord?.id || payload.runId || payload.id || null;
    if (detail) upsertRunDetail(detail);
    else if (runId) {
      throw Object.assign(new Error("Run submission binding is missing."), {
        code: "UI_RUN_SUBMISSION_BINDING_MISMATCH",
      });
    }
    if (isActiveRunStatus(detail?.runRecord?.status)) state.activeRunId = runId;
    else if (detail?.runRecord) state.activeRunId = null;
    showToast(copy[state.locale].runCreated);
  } catch (error) {
    if (error?.name === "AbortError" || epoch !== state.runEpoch) return;
    state.runError = error;
  } finally {
    if (epoch === state.runEpoch) {
      stopRunDiscovery();
      state.runPending = false;
      state.runController = null;
      state.activeRunSubmission = null;
      renderLocalSettings();
      renderRunCatalog();
      renderRunControls();
      renderRunHistory();
      renderRunDetail();
      renderWorkflow();
      if (state.runError) elements.runError?.focus({ preventScroll: true });
    }
  }
}

function startRunDiscovery(epoch) {
  stopRunDiscovery();
  const discover = async () => {
    if (!state.runPending || epoch !== state.runEpoch || state.activeRunId) return;
    const controller = new AbortController();
    state.runDiscoveryController = controller;
    try {
      const payload = await api("/api/intranet/runs", { signal: controller.signal });
      if (!state.runPending || epoch !== state.runEpoch) return;
      const entries = (payload.runs || []).map(normalizeRunDetail).filter(Boolean);
      const active = matchingActiveRun(entries);
      if (active) {
        upsertRunDetail(active);
        state.activeRunId = active.runRecord.id;
        renderLocalSettings();
        renderRunHistory();
        renderRunDetail();
        renderRunControls();
        renderWorkflow();
        return;
      }
    } catch (error) {
      if (error?.name === "AbortError") return;
      // Discovery is advisory; the create request remains the authoritative result.
    } finally {
      if (state.runDiscoveryController === controller) state.runDiscoveryController = null;
    }
    if (state.runPending && epoch === state.runEpoch && !state.activeRunId) {
      state.runDiscoveryTimer = setTimeout(discover, 250);
    }
  };
  state.runDiscoveryTimer = setTimeout(discover, 80);
}

function stopRunDiscovery() {
  if (state.runDiscoveryTimer) clearTimeout(state.runDiscoveryTimer);
  state.runDiscoveryTimer = null;
  state.runDiscoveryController?.abort();
  state.runDiscoveryController = null;
}

function matchingActiveRun(entries) {
  const submission = state.activeRunSubmission;
  if (!submission) return null;
  return (entries || []).find((entry) => (
    new Set(["queued", "running", "cancelling"]).has(entry.runRecord?.status)
    && matchesActiveRunSubmission(entry, submission)
  )) || null;
}

function matchesActiveRunSubmission(entry, submission = state.activeRunSubmission) {
  return Boolean(
    submission?.idempotencyKey
    && submission?.previewDigest
    && entry?.runIntent?.idempotencyKey === submission.idempotencyKey
    && entry.runIntent.previewDigest === submission.previewDigest
  );
}

function isActiveRunStatus(status) {
  return new Set(["queued", "running", "cancelling"]).has(status);
}

function updateProjectRunActivity() {
  state.projectRunActive = state.runHistory.some((entry) => isActiveRunStatus(entry.runRecord?.status));
}

async function cancelActiveRun() {
  if (state.runCancelPending) return;
  if (!state.activeRunId) {
    if (!state.runPending) return;
    state.runController?.abort();
    state.runEpoch += 1;
    state.runPending = false;
    state.runController = null;
    state.activeRunSubmission = null;
    stopRunDiscovery();
    state.runError = { code: "UI_RUN_WAIT_STOPPED", fallbackKey: "runWaitStopped" };
    renderLocalSettings();
    renderRunCatalog();
    renderRunControls();
    renderWorkflow();
    showToast(copy[state.locale].runWaitStopped);
    loadRunHistory();
    return;
  }
  if (state.recovery?.stale) return;
  const runId = state.activeRunId;
  const epoch = ++state.runCancelEpoch;
  state.runCancelController?.abort();
  const controller = new AbortController();
  state.runCancelController = controller;
  state.runCancelPending = true;
  state.runError = null;
  renderLocalSettings();
  renderRunControls();
  renderWorkflow();
  try {
    const payload = await api(`/api/intranet/runs/${encodeURIComponent(runId)}/cancel`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": makeIdempotencyKey("ui-cancel-run"),
      },
      body: JSON.stringify({}),
    });
    if (epoch !== state.runCancelEpoch) return;
    const detail = normalizeRunDetail(payload);
    if (detail) upsertRunDetail(detail);
    state.activeRunId = isActiveRunStatus(detail?.runRecord?.status) ? runId : null;
    showToast(copy[state.locale][payload.cancelRequested === false ? "runAlreadyFinished" : "runCancelled"]);
    if (!detail) loadRunDetail(runId);
  } catch (error) {
    if (error?.name === "AbortError" || epoch !== state.runCancelEpoch) return;
    state.runError = error;
    state.runError.fallbackKey = "runCancelFailed";
  } finally {
    if (epoch === state.runCancelEpoch) {
      state.runCancelPending = false;
      state.runCancelController = null;
      renderLocalSettings();
      renderRunControls();
      renderRunHistory();
      renderRunDetail();
      renderWorkflow();
      if (state.runError) elements.runError?.focus({ preventScroll: true });
    }
  }
}

async function loadRunHistory() {
  if (!elements.runHistoryList) return;
  const epoch = ++state.runHistoryEpoch;
  state.runHistoryController?.abort();
  const controller = new AbortController();
  state.runHistoryController = controller;
  state.runHistoryPending = true;
  state.runHistoryError = null;
  renderLocalSettings();
  renderRunHistory();
  renderWorkflow();
  try {
    const payload = await api("/api/intranet/runs", { signal: controller.signal });
    if (epoch !== state.runHistoryEpoch) return;
    state.runHistory = (payload.runs || []).map(normalizeRunDetail).filter(Boolean);
    updateProjectRunActivity();
    const active = state.runPending ? matchingActiveRun(state.runHistory) : null;
    if (active) {
      state.activeRunId = active.runRecord.id;
      state.selectedRunId = active.runRecord.id;
      state.runDetail = active;
      renderLocalSettings();
    }
    if (payload.recovery?.stale) {
      state.recovery = payload.recovery;
      renderRecovery();
    }
    if (!state.runHistory.some((entry) => entry.runRecord.id === state.selectedRunId)) {
      state.selectedRunId = state.runHistory[0]?.runRecord?.id || null;
      state.runDetail = null;
      state.runDetailError = null;
    }
  } catch (error) {
    if (error?.name === "AbortError" || epoch !== state.runHistoryEpoch) return;
    state.runHistoryError = error;
  } finally {
    if (epoch === state.runHistoryEpoch) {
      state.runHistoryPending = false;
      state.runHistoryController = null;
      renderLocalSettings();
      renderRunHistory();
      renderRunDetail();
      renderRunControls();
      renderWorkflow();
      if (!state.runHistoryError && state.selectedRunId && !state.runDetail) loadRunDetail(state.selectedRunId);
      if (state.runHistoryError) elements.runHistoryError?.focus({ preventScroll: true });
    }
  }
}

function renderRunHistory() {
  if (!elements.runHistoryList || !elements.runHistoryStatus) return;
  const dictionary = copy[state.locale];
  elements.runHistoryStatus.innerHTML = "";
  elements.runHistoryStatus.setAttribute("aria-busy", String(state.runHistoryPending));
  elements.runHistoryList.innerHTML = "";
  elements.refreshRunHistory.disabled = !state.projectResolved || state.runHistoryPending;
  if (state.runHistoryPending) {
    elements.runHistoryStatus.append(makeMessage(dictionary.loadingRunHistory, "loading-copy"));
  } else if (state.runHistoryError) {
    elements.runHistoryStatus.append(makeRetryState(
      dictionary.runHistoryFailed,
      dictionary.retryRunHistory,
      loadRunHistory,
    ));
  } else if (state.runHistory.length === 0) {
    elements.runHistoryStatus.append(makeMessage(dictionary.noRunHistory, "empty-copy"));
  }
  for (const entry of state.runHistory) {
    const runRecord = entry.runRecord;
    const item = document.createElement("li");
    item.className = runRecord.id === state.selectedRunId ? "is-selected" : "";
    const link = document.createElement("a");
    link.className = "run-history-link";
    link.href = "#runDetail";
    link.setAttribute("aria-current", runRecord.id === state.selectedRunId ? "true" : "false");
    link.addEventListener("click", (event) => {
      event.preventDefault();
      if (state.selectedRunId !== runRecord.id) cancelArtifactTransfers();
      state.selectedRunId = runRecord.id;
      state.runDetail = entry;
      state.runDetailError = null;
      renderRunHistory();
      renderRunDetail();
      loadRunDetail(runRecord.id);
    });
    const identity = document.createElement("span");
    identity.className = "run-history-identity";
    const id = document.createElement("strong");
    id.textContent = runRecord.id;
    const timestamp = document.createElement("span");
    timestamp.textContent = formatTimestamp(runRecord.startedAt || entry.runIntent?.createdAt);
    identity.append(id, timestamp);
    const status = makeRawStatus(runRecord.status || "unknown");
    const facts = document.createElement("span");
    facts.className = "run-history-facts";
    facts.append(status);
    const classificationSummary = makeRunClassificationSummary(entry.classification);
    if (classificationSummary) facts.append(classificationSummary);
    link.append(identity, facts);
    item.append(link);
    elements.runHistoryList.append(item);
  }
  renderRunHistoryError();
}

async function loadRunDetail(runId) {
  if (!runId) return;
  cancelArtifactTransfers();
  const epoch = ++state.runDetailEpoch;
  state.runDetailController?.abort();
  const controller = new AbortController();
  state.runDetailController = controller;
  state.runDetailPending = true;
  state.runDetailError = null;
  renderRunDetail();
  renderWorkflow();
  try {
    const payload = await api(`/api/intranet/runs/${encodeURIComponent(runId)}`, { signal: controller.signal });
    if (epoch !== state.runDetailEpoch || state.selectedRunId !== runId) return;
    const detail = normalizeRunDetail(payload);
    if (detail) upsertRunDetail(detail);
  } catch (error) {
    if (error?.name === "AbortError" || epoch !== state.runDetailEpoch || state.selectedRunId !== runId) return;
    state.runDetailError = error;
  } finally {
    if (epoch === state.runDetailEpoch && state.selectedRunId === runId) {
      state.runDetailPending = false;
      state.runDetailController = null;
      renderRunHistory();
      renderRunDetail();
      renderWorkflow();
      if (state.runDetailError) elements.runHistoryError?.focus({ preventScroll: true });
    }
  }
}

function renderRunDetail() {
  if (!elements.runDetailContent) return;
  const dictionary = copy[state.locale];
  const detail = state.runDetail?.runRecord?.id === state.selectedRunId ? state.runDetail : null;
  elements.reloadRunDetail.disabled = !state.projectResolved || !state.selectedRunId || state.runDetailPending;
  if (!detail) {
    const classificationSection = document.querySelector("#runClassificationSection");
    if (classificationSection) classificationSection.hidden = true;
    elements.runDetailContent.hidden = true;
    elements.runDetailEmpty.hidden = false;
    elements.runDetailEmpty.textContent = state.runDetailPending
      ? dictionary.loadingRunDetail
      : state.runDetailError
        ? localizedError(state.runDetailError, "runDetailFailed")
        : dictionary.selectRunDetail;
    renderRunHistoryError();
    return;
  }

  const runRecord = detail.runRecord;
  elements.runDetailEmpty.hidden = true;
  elements.runDetailContent.hidden = false;
  elements.runResultId.textContent = runRecord.id;
  elements.runResultStatus.textContent = String(runRecord.status || "unknown");
  elements.runResultStatus.dataset.status = String(runRecord.status || "unknown");
  elements.runResultSummary.innerHTML = "";
  const summary = runRecord.summary || {};
  for (const key of ["total", "passed", "failed", "timedOut", "interrupted", "skipped", "blocked", "quarantined"]) {
    if (!Object.hasOwn(summary, key)) continue;
    const wrapper = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = key;
    const description = document.createElement("dd");
    description.textContent = String(summary[key]);
    wrapper.append(term, description);
    elements.runResultSummary.append(wrapper);
  }

  elements.runExecutions.innerHTML = "";
  const executions = Array.isArray(runRecord.executions) ? runRecord.executions : [];
  if (executions.length === 0) {
    elements.runExecutions.append(makeMessage(dictionary.runNoExecutions, "empty-copy"));
  }
  for (const execution of executions) elements.runExecutions.append(makeExecutionRow(execution));

  renderRunClassification(detail);

  elements.runArtifacts.innerHTML = "";
  const artifacts = collectReturnedArtifacts(runRecord);
  if (artifacts.length === 0) {
    elements.runArtifacts.append(makeMessage(dictionary.noRunArtifacts, "empty-copy"));
  }
  for (const artifact of artifacts) {
    elements.runArtifacts.append(makeArtifactRow(runRecord, artifact));
  }
  renderRunHistoryError();
}

function makeArtifactRow(runRecord, artifact) {
  const dictionary = copy[state.locale];
  const runId = runRecord.id;
  const artifactId = typeof artifact.id === "string" ? artifact.id : "";
  const isHtmlReport = artifact.kind === "html-report";
  const hasReportSelection = Number.isSafeInteger(artifact.selectionOrder) && artifact.selectionOrder >= 0;
  const key = artifactTransferKey(runRecord, artifact);
  const transfer = state.artifactTransfers.get(key);
  const item = document.createElement("li");
  item.className = "run-artifact";
  item.dataset.artifactId = artifactId;
  item.setAttribute("aria-busy", String(Boolean(transfer?.pending)));

  const heading = document.createElement("div");
  heading.className = "run-artifact-heading";
  const identity = document.createElement("strong");
  identity.textContent = artifact.kind || artifactId || dictionary.runUnknown;
  const action = document.createElement("button");
  action.className = "select-button run-artifact-action";
  action.type = "button";
  const actionId = artifactId || dictionary.runUnknown;
  const actionLabel = isHtmlReport
    ? transfer?.pending
      ? dictionary.openingReportSession(actionId)
      : transfer?.error
        ? dictionary.retryReportSession(actionId)
        : dictionary.openPlaywrightReport(actionId)
    : transfer?.pending
      ? dictionary.openingArtifact(actionId)
      : transfer?.error
        ? dictionary.retryArtifact(actionId)
        : dictionary.openArtifact(actionId);
  action.textContent = actionLabel;
  action.setAttribute("aria-label", actionLabel);
  action.disabled = !state.projectResolved || !artifactId || (isHtmlReport && !hasReportSelection) || Boolean(transfer?.pending);
  action.addEventListener("click", () => openArtifact(runRecord, artifact, key));
  heading.append(identity, action);

  const metadata = document.createElement("dl");
  metadata.className = "run-artifact-metadata";
  for (const metadataKey of ["id", "kind", "contentType", "digest", "relativePath", "selectionOrder"]) {
    if (!Object.hasOwn(artifact, metadataKey)) continue;
    const wrapper = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = metadataKey;
    const description = document.createElement("dd");
    const value = artifact[metadataKey];
    description.textContent = value === null ? "null" : String(value);
    wrapper.append(term, description);
    metadata.append(wrapper);
  }
  item.append(heading, metadata);

  if (!artifactId || (isHtmlReport && !hasReportSelection) || transfer?.error) {
    const error = document.createElement("p");
    error.className = "inline-error run-artifact-error";
    error.setAttribute("role", "alert");
    error.textContent = !artifactId
      ? dictionary.artifactIdMissing
      : isHtmlReport && !hasReportSelection
        ? dictionary.reportSessionMetadataInvalid
        : isHtmlReport
          ? dictionary.reportSessionFetchFailed
          : dictionary.artifactFetchFailed;
    item.append(error);
  }
  return item;
}

function makeExecutionRow(execution) {
  const dictionary = copy[state.locale];
  const item = document.createElement("li");
  const heading = document.createElement("div");
  heading.className = "run-execution-heading";
  const identity = document.createElement("strong");
  identity.textContent = `${dictionary.runOrder(Number(execution.order || 0))} · ${execution.taskRef?.id || "—"}`;
  const status = makeRawStatus(execution.actualStatus || execution.status || "unknown");
  heading.append(identity, status);
  const meta = document.createElement("p");
  const recordIdentity = execution.recordRef?.name || execution.recordRef?.id || "—";
  meta.textContent = `${execution.scriptVersionRef?.id || "—"} · ${dictionary.runRecords}: ${recordIdentity} · ${dictionary.runDuration}: ${formatDuration(execution.durationMs)}`;
  item.append(heading, meta);
  const nativeFacts = document.createElement("dl");
  nativeFacts.className = "run-native-facts";
  for (const key of ["expectedStatus", "actualStatus", "nativeOutcome", "outcome"]) {
    if (!Object.hasOwn(execution, key)) continue;
    const wrapper = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = key;
    const description = document.createElement("dd");
    description.textContent = execution[key] === null ? "null" : String(execution[key]);
    wrapper.append(term, description);
    nativeFacts.append(wrapper);
  }
  if (nativeFacts.children.length > 0) item.append(nativeFacts);
  const disposition = execution.executionDisposition;
  if (disposition?.status || disposition?.reason) {
    const dispositionCopy = document.createElement("p");
    dispositionCopy.className = disposition.status === "non-executing" ? "run-execution-blocker" : "run-execution-disposition";
    dispositionCopy.textContent = [disposition.status, disposition.reason].filter(Boolean).join(" · ");
    item.append(dispositionCopy);
  }
  if (Array.isArray(execution.attempts) && execution.attempts.length > 0) {
    const attempts = document.createElement("ul");
    attempts.className = "run-attempts";
    for (const attempt of execution.attempts) {
      const attemptItem = document.createElement("li");
      const retry = document.createElement("span");
      retry.textContent = `retry ${attempt.retry ?? 0}`;
      attemptItem.append(retry, makeRawStatus(attempt.status || "unknown"));
      attempts.append(attemptItem);
    }
    item.append(attempts);
  }
  return item;
}

function normalizeRunDetail(value) {
  if (!value || typeof value !== "object") return null;
  const source = value.detail || value.run || value;
  const runRecord = source.runRecord
    || source.record
    || (source.id && source.status ? source : null);
  if (!runRecord?.id) return null;
  return {
    runIntent: source.runIntent || value.runIntent || null,
    runRecord,
    classification: source.classification || value.classification || null,
    maintenanceHandoff: source.maintenanceHandoff || value.maintenanceHandoff || null,
    recovery: source.recovery || value.recovery || null,
  };
}

function makeRunClassificationSummary(classification) {
  if (!classification?.summary || typeof classification.summary !== "object") return null;
  const populated = ["passed", "failed", "timedOut", "interrupted", "skipped", "infrastructure", "nonExecuting"]
    .filter((key) => Number(classification.summary[key]) > 0)
    .map((key) => `${key} ${classification.summary[key]}`);
  for (const [key, count] of Object.entries(classification.summary.failureClasses || {})) {
    if (Number(count) > 0) populated.push(`failure.${key} ${count}`);
  }
  if (populated.length === 0) return null;
  const summary = document.createElement("span");
  summary.className = "run-history-classification";
  summary.textContent = populated.join(" · ");
  return summary;
}

function renderRunClassification(detail) {
  const section = ensureRunClassificationSection();
  if (!section) return;
  section.innerHTML = "";
  const classification = detail?.classification;
  if (!classification || typeof classification !== "object") {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  const dictionary = copy[state.locale];
  const title = document.createElement("h5");
  title.textContent = dictionary.runClassificationTitle;
  const guidance = document.createElement("p");
  guidance.className = "run-classification-guidance";
  guidance.textContent = dictionary.runClassificationGuidance;
  const metadata = document.createElement("dl");
  metadata.className = "run-classification-metadata";
  for (const [label, value] of [
    [dictionary.runClassificationPolicy, classification.policyVersion],
    [dictionary.runClassificationDigest, classification.digest],
    [dictionary.runClassificationSourceDigest, classification.sourceFactsDigest],
  ]) {
    const wrapper = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value === null || value === undefined ? dictionary.runUnknown : String(value);
    wrapper.append(term, description);
    metadata.append(wrapper);
  }
  const summary = document.createElement("dl");
  summary.className = "run-classification-summary";
  for (const key of ["total", "passed", "failed", "timedOut", "interrupted", "skipped", "infrastructure", "nonExecuting"]) {
    if (!Object.hasOwn(classification.summary || {}, key)) continue;
    const wrapper = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = key;
    const description = document.createElement("dd");
    description.textContent = String(classification.summary[key]);
    wrapper.append(term, description);
    summary.append(wrapper);
  }
  for (const [key, value] of Object.entries(classification.summary?.failureClasses || {})) {
    const wrapper = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = `failure.${key}`;
    const description = document.createElement("dd");
    description.textContent = String(value);
    wrapper.append(term, description);
    summary.append(wrapper);
  }
  const entriesTitle = document.createElement("h6");
  entriesTitle.textContent = dictionary.runClassificationEntries;
  const entries = document.createElement("ol");
  entries.className = "run-classification-entries";
  for (const entry of classification.entries || []) {
    const item = document.createElement("li");
    const identity = document.createElement("strong");
    identity.textContent = String(entry.executionId || dictionary.runUnknown);
    const facts = document.createElement("p");
    facts.textContent = [entry.category, entry.failureClass, entry.ruleId, entry.reasonCode, entry.executionFactDigest]
      .map((value) => value === null || value === undefined ? dictionary.runUnknown : String(value))
      .join(" · ");
    item.append(identity, facts);
    entries.append(item);
  }
  section.append(title, guidance, metadata, summary, entriesTitle, entries);
  renderRunMaintenanceHandoff(detail, section);
}

function ensureRunClassificationSection() {
  let section = document.querySelector("#runClassificationSection");
  if (section) return section;
  const artifactsSection = elements.runArtifacts?.closest(".run-artifacts-section");
  if (!artifactsSection) return null;
  section = document.createElement("section");
  section.id = "runClassificationSection";
  section.className = "run-classification";
  artifactsSection.before(section);
  return section;
}

function renderRunMaintenanceHandoff(detail, classificationSection) {
  const classification = detail?.classification;
  const requiresMaintenance = Boolean(
    detail?.maintenanceHandoff
    || classification?.entries?.some((entry) => entry?.category !== "passed"),
  );
  if (!requiresMaintenance) return;
  const dictionary = copy[state.locale];
  const key = maintenanceHandoffOperationKey(detail);
  const operation = key ? state.maintenanceHandoffOperations.get(key) : null;
  const handoff = detail.maintenanceHandoff || operation?.handoff || null;
  const panel = document.createElement("section");
  panel.className = "run-maintenance-handoff";
  panel.setAttribute("aria-busy", String(Boolean(operation?.pending)));
  const title = document.createElement("h6");
  title.textContent = dictionary.maintenanceHandoffTitle;
  const boundary = document.createElement("p");
  boundary.className = "run-maintenance-boundary";
  boundary.textContent = dictionary.maintenanceHandoffNoDispatch;
  panel.append(title, boundary);

  if (handoff) {
    const success = document.createElement("p");
    success.className = "run-maintenance-success";
    success.setAttribute("role", "status");
    success.textContent = dictionary.maintenanceHandoffCreated;
    const facts = document.createElement("dl");
    facts.className = "run-maintenance-facts";
    for (const [label, value] of [
      ["id", handoff.id],
      ["status", handoff.status],
      ["contractVersion", handoff.contractVersion],
      ["runRecordDigest", handoff.runRecordDigest],
      ["classificationDigest", handoff.classificationDigest],
      ["lineageDigest", handoff.lineageDigest],
      ["digest", handoff.digest],
      ["dispatch.status", handoff.dispatch?.status],
      ["dispatch.target", handoff.dispatch?.target],
    ]) {
      const wrapper = document.createElement("div");
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = value === null || value === undefined ? dictionary.runUnknown : String(value);
      wrapper.append(term, description);
      facts.append(wrapper);
    }
    panel.append(success, facts);
    classificationSection.append(panel);
    return;
  }

  const confirmationLabel = document.createElement("label");
  confirmationLabel.className = "run-maintenance-confirmation";
  const confirmation = document.createElement("input");
  confirmation.type = "checkbox";
  confirmation.checked = Boolean(key && state.maintenanceHandoffConfirmations.has(key));
  confirmation.disabled = !state.projectResolved || !key || Boolean(operation?.pending) || Boolean(state.recovery?.stale);
  confirmation.addEventListener("change", () => {
    if (!key) return;
    if (confirmation.checked) state.maintenanceHandoffConfirmations.add(key);
    else state.maintenanceHandoffConfirmations.delete(key);
    renderRunDetail();
  });
  const confirmationCopy = document.createElement("span");
  confirmationCopy.textContent = dictionary.maintenanceHandoffConfirmation;
  confirmationLabel.append(confirmation, confirmationCopy);
  const action = document.createElement("button");
  action.className = "primary-action run-maintenance-action";
  action.type = "button";
  action.textContent = operation?.pending
    ? dictionary.creatingMaintenanceHandoff
    : operation?.error
      ? dictionary.retryMaintenanceHandoff
      : dictionary.createMaintenanceHandoff;
  action.disabled = !key
    || !state.projectResolved
    || !state.maintenanceHandoffConfirmations.has(key)
    || Boolean(operation?.pending)
    || Boolean(state.recovery?.stale);
  action.addEventListener("click", () => createRunMaintenanceHandoff(detail, key));
  panel.append(confirmationLabel, action);
  if (operation?.error) {
    const error = document.createElement("p");
    error.className = "inline-error run-maintenance-error";
    error.setAttribute("role", "alert");
    error.textContent = dictionary.maintenanceHandoffFailed;
    panel.append(error);
  }
  classificationSection.append(panel);
}

function maintenanceHandoffOperationKey(detail) {
  const runId = detail?.runRecord?.id;
  const runRecordDigest = detail?.runRecord?.digest;
  const classificationDigest = detail?.classification?.digest;
  if (!runId || !runRecordDigest || !classificationDigest) return null;
  return JSON.stringify([runId, runRecordDigest, classificationDigest]);
}

async function createRunMaintenanceHandoff(detail, key = maintenanceHandoffOperationKey(detail)) {
  if (!state.projectResolved || !key || !state.maintenanceHandoffConfirmations.has(key)) return;
  const prior = state.maintenanceHandoffOperations.get(key);
  if (prior?.pending) return;
  const epoch = Number(prior?.epoch || 0) + 1;
  const idempotencyKey = prior?.idempotencyKey || makeIdempotencyKey("ui-run-maintenance-handoff");
  const controller = new AbortController();
  state.maintenanceHandoffOperations.set(key, {
    epoch,
    idempotencyKey,
    pending: true,
    error: null,
    handoff: prior?.handoff || null,
    controller,
  });
  if (maintenanceHandoffOperationKey(state.runDetail) === key) renderRunDetail();
  try {
    const payload = await api(`/api/intranet/runs/${encodeURIComponent(detail.runRecord.id)}/maintenance-handoff`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        confirm: true,
        expectedRunRecordDigest: detail.runRecord.digest,
        expectedClassificationDigest: detail.classification.digest,
      }),
    });
    const current = state.maintenanceHandoffOperations.get(key);
    if (current?.epoch !== epoch) return;
    const handoff = payload.maintenanceHandoff;
    if (
      !handoff
      || handoff.runId !== detail.runRecord.id
      || handoff.runRecordDigest !== detail.runRecord.digest
      || handoff.classificationDigest !== detail.classification.digest
      || handoff.dispatch?.status !== "not-invoked"
    ) throw Object.assign(new Error("Maintenance handoff binding mismatch."), { code: "UI_MAINTENANCE_HANDOFF_BINDING_MISMATCH" });
    state.maintenanceHandoffOperations.set(key, {
      epoch,
      idempotencyKey,
      pending: false,
      error: null,
      handoff,
      controller: null,
    });
    state.runHistory = state.runHistory.map((entry) => (
      maintenanceHandoffOperationKey(entry) === key ? { ...entry, maintenanceHandoff: handoff } : entry
    ));
    if (maintenanceHandoffOperationKey(state.runDetail) === key) {
      state.runDetail = { ...state.runDetail, maintenanceHandoff: handoff };
    }
  } catch (error) {
    if (error?.name === "AbortError") return;
    const current = state.maintenanceHandoffOperations.get(key);
    if (current?.epoch !== epoch) return;
    state.maintenanceHandoffOperations.set(key, {
      epoch,
      idempotencyKey,
      pending: false,
      error,
      handoff: null,
      controller: null,
    });
  } finally {
    if (maintenanceHandoffOperationKey(state.runDetail) === key) renderRunDetail();
    renderRunHistory();
  }
}

function upsertRunDetail(detail) {
  if (!detail?.runRecord?.id) return;
  const runId = detail.runRecord.id;
  if (state.selectedRunId && state.selectedRunId !== runId) cancelArtifactTransfers();
  state.runHistory = [detail, ...state.runHistory.filter((entry) => entry.runRecord.id !== runId)];
  updateProjectRunActivity();
  state.selectedRunId = runId;
  state.runDetail = detail;
  state.runDetailError = null;
  if (state.activeRunId === runId) {
    state.activeRunId = isActiveRunStatus(detail.runRecord.status) ? runId : null;
  }
  renderLocalSettings();
  if (detail.recovery?.stale) {
    state.recovery = detail.recovery;
    renderRecovery();
  }
}

function makeRawStatus(statusValue) {
  const status = String(statusValue || "unknown");
  const element = document.createElement("span");
  element.className = "raw-status";
  element.dataset.status = status;
  element.textContent = status;
  return element;
}

function collectReturnedArtifacts(runRecord) {
  const artifacts = [...(Array.isArray(runRecord.artifacts) ? runRecord.artifacts : [])];
  for (const execution of runRecord.executions || []) {
    if (Array.isArray(execution.artifacts)) artifacts.push(...execution.artifacts);
    for (const attempt of execution.attempts || []) {
      if (Array.isArray(attempt.artifacts)) artifacts.push(...attempt.artifacts);
    }
  }
  const seen = new Set();
  return artifacts.filter((artifact) => {
    if (!artifact || typeof artifact !== "object" || Array.isArray(artifact)) return false;
    const identity = artifact.id
      ? `id:${String(artifact.id)}`
      : JSON.stringify([artifact.kind, artifact.contentType, artifact.digest, artifact.relativePath]);
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

function artifactTransferKey(runRecord, artifact) {
  return JSON.stringify([
    runRecord.id,
    runRecord.digest,
    artifact.id,
    artifact.kind,
    artifact.digest,
    artifact.relativePath,
    artifact.selectionOrder,
  ]);
}

async function openArtifact(runRecord, artifact, key = artifactTransferKey(runRecord, artifact)) {
  if (artifact.kind === "html-report") return openHtmlReportSession(runRecord, artifact, key);
  return openRegularArtifact(runRecord.id, artifact, key);
}

async function openRegularArtifact(runId, artifact, key) {
  if (!state.projectResolved || !artifact.id || state.artifactTransfers.get(key)?.pending) return;
  const controller = new AbortController();
  state.artifactTransfers.set(key, { pending: true, error: null, controller });
  if (state.selectedRunId === runId) renderRunDetail();
  try {
    const blob = await fetchArtifactBlob(runId, artifact, controller.signal);
    if (controller.signal.aborted) return;
    activateArtifactBlob(blob, artifact);
    state.artifactTransfers.delete(key);
    showToast(copy[state.locale].artifactReady(artifact.id));
  } catch (error) {
    if (error?.name === "AbortError" || controller.signal.aborted) return;
    state.artifactTransfers.set(key, { pending: false, error, controller: null });
  } finally {
    const current = state.artifactTransfers.get(key);
    if (current?.controller === controller) {
      state.artifactTransfers.set(key, { ...current, pending: false, controller: null });
    }
    if (state.selectedRunId === runId) renderRunDetail();
  }
}

async function openHtmlReportSession(runRecord, artifact, key) {
  if (
    !state.projectResolved
    || !artifact.id
    || !Number.isSafeInteger(artifact.selectionOrder)
    || artifact.selectionOrder < 0
    || state.artifactTransfers.get(key)?.pending
  ) return;
  const prior = state.artifactTransfers.get(key);
  const controller = new AbortController();
  const idempotencyKey = prior?.idempotencyKey || makeIdempotencyKey("ui-report-session");
  state.artifactTransfers.set(key, {
    pending: true,
    error: null,
    controller,
    idempotencyKey,
    mode: "report-session",
  });
  if (state.selectedRunId === runRecord.id) renderRunDetail();
  try {
    const payload = await api(`/api/intranet/runs/${encodeURIComponent(runRecord.id)}/report-sessions`, {
      method: "POST",
      signal: controller.signal,
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        selectionOrder: artifact.selectionOrder,
        expectedRunRecordDigest: runRecord.digest,
      }),
    });
    if (controller.signal.aborted) return;
    if (payload.runId !== runRecord.id || payload.selectionOrder !== artifact.selectionOrder) {
      throw Object.assign(new Error("Report session lineage mismatch."), { code: "UI_REPORT_SESSION_BINDING_MISMATCH" });
    }
    const reportUrl = resolveSameOriginReportUrl(payload.reportUrl);
    activateReportSessionUrl(reportUrl);
    state.artifactTransfers.delete(key);
    showToast(copy[state.locale].reportSessionReady);
  } catch (error) {
    if (error?.name === "AbortError" || controller.signal.aborted) return;
    state.artifactTransfers.set(key, {
      pending: false,
      error: { code: error?.code || "UI_REPORT_SESSION_FAILED" },
      controller: null,
      idempotencyKey,
      mode: "report-session",
    });
  } finally {
    const current = state.artifactTransfers.get(key);
    if (current?.controller === controller) {
      state.artifactTransfers.set(key, { ...current, pending: false, controller: null });
    }
    if (state.selectedRunId === runRecord.id) renderRunDetail();
  }
}

function resolveSameOriginReportUrl(value) {
  if (
    typeof value !== "string"
    || !value.startsWith("/api/intranet/report-sessions/")
    || value.startsWith("//")
  ) throw Object.assign(new Error("Report session URL is invalid."), { code: "UI_REPORT_SESSION_URL_INVALID" });
  const resolved = new URL(value, globalThis.location.origin);
  if (
    resolved.origin !== globalThis.location.origin
    || !resolved.pathname.startsWith("/api/intranet/report-sessions/")
    || resolved.username
    || resolved.password
  ) throw Object.assign(new Error("Report session URL is invalid."), { code: "UI_REPORT_SESSION_URL_INVALID" });
  return resolved.href;
}

function activateReportSessionUrl(reportUrl) {
  const anchor = document.createElement("a");
  anchor.href = reportUrl;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.hidden = true;
  document.body.append(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
  }
}

async function fetchArtifactBlob(runId, artifact, signal) {
  const response = await fetch(
    `/api/intranet/runs/${encodeURIComponent(runId)}/artifacts/${encodeURIComponent(artifact.id)}`,
    {
      signal,
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        Accept: artifact.contentType || "application/octet-stream",
        "X-AIAUTOTEST-PROJECT": state.projectId,
        "X-AIAUTOTEST-ACTOR": ACTOR_ID,
      },
    },
  );
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const error = new Error(payload.message || payload.error?.message || payload.code || `HTTP ${response.status}`);
    error.code = payload.code || payload.error?.code;
    error.status = response.status;
    throw error;
  }
  return response.blob();
}

function activateArtifactBlob(blob, artifact) {
  const objectUrl = URL.createObjectURL(blob);
  state.artifactObjectUrls.add(objectUrl);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.hidden = true;
  const contentType = artifact.contentType || blob.type;
  if (canOpenArtifactInline(contentType)) {
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
  } else {
    anchor.download = safeArtifactFilename(artifact);
  }
  document.body.append(anchor);
  try {
    anchor.click();
  } catch (error) {
    revokeArtifactObjectUrl(objectUrl);
    throw error;
  } finally {
    anchor.remove();
  }
  setTimeout(() => revokeArtifactObjectUrl(objectUrl), 1_000);
}

function canOpenArtifactInline(contentType) {
  const normalized = String(contentType || "").split(";", 1)[0].trim().toLowerCase();
  return normalized === "text/html"
    || normalized === "text/plain"
    || normalized === "application/pdf"
    || normalized.startsWith("image/");
}

function safeArtifactFilename(artifact) {
  const leaf = String(artifact.relativePath || artifact.id || "artifact.bin")
    .split(/[\\/]/)
    .filter(Boolean)
    .at(-1) || "artifact.bin";
  let safeName = leaf.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 180) || "artifact.bin";
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(safeName)) safeName = `_${safeName}`;
  return safeName;
}

function cancelArtifactTransfers() {
  for (const transfer of state.artifactTransfers.values()) transfer.controller?.abort();
  state.artifactTransfers.clear();
}

function revokeArtifactObjectUrl(objectUrl) {
  if (!state.artifactObjectUrls.delete(objectUrl)) return;
  URL.revokeObjectURL(objectUrl);
}

function disposeArtifactResources() {
  cancelArtifactTransfers();
  for (const objectUrl of [...state.artifactObjectUrls]) revokeArtifactObjectUrl(objectUrl);
  for (const operation of state.maintenanceHandoffOperations.values()) operation.controller?.abort();
}

function renderRunHistoryError() {
  if (!elements.runHistoryError) return;
  const error = state.runDetailError;
  elements.runHistoryError.hidden = !error;
  elements.runHistoryError.textContent = error ? localizedError(error, "runDetailFailed") : "";
}

function formatTimestamp(value) {
  if (!value) return copy[state.locale].runUnknown;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(state.locale === "en" ? "en" : "zh-CN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatDuration(milliseconds) {
  if (!Number.isFinite(Number(milliseconds))) return copy[state.locale].runUnknown;
  return `${Number(milliseconds)} ms`;
}

async function api(pathname, options = {}) {
  if (!state.projectResolved && pathname !== "/api/intranet/generation/doctor") {
    const error = new Error("Project scope has not been resolved by Generation doctor.");
    error.code = "UI_PROJECT_SCOPE_UNRESOLVED";
    throw error;
  }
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
  if (!response.ok || payload.ok === false) {
    const error = new Error(payload.message || payload.error?.message || payload.code || payload.error?.code || `HTTP ${response.status}`);
    error.code = payload.code || payload.error?.code;
    error.status = response.status;
    error.details = payload.details || payload.error?.details;
    throw error;
  }
  return payload;
}

function makeMessage(text, className) {
  const paragraph = document.createElement("p");
  paragraph.className = className;
  paragraph.textContent = text;
  return paragraph;
}

function makeRetryState(message, label, retry) {
  const wrapper = document.createElement("div");
  wrapper.className = "retry-state";
  wrapper.append(makeMessage(message, "error-copy"));
  const button = document.createElement("button");
  button.className = "select-button";
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", retry);
  wrapper.append(button);
  return wrapper;
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    elements.toast.hidden = true;
  }, 3_000);
}

function localizedError(error, fallbackKey) {
  return copy[state.locale][`error_${error?.code}`] || copy[state.locale][fallbackKey];
}

function renderFormErrors() {
  elements.taskFormError.hidden = !state.taskFormError;
  elements.taskFormError.textContent = state.taskFormError
    ? localizedError(state.taskFormError, "createTaskFailed")
    : "";
  elements.datasetFormError.hidden = !state.datasetFormError;
  elements.datasetFormError.textContent = state.datasetFormError
    ? localizedError(state.datasetFormError, "saveJsonFailed")
    : "";
}

function localizedBlocker(blocker) {
  return copy[state.locale][`blocker_${blocker?.code}`] || blocker?.code || "—";
}

function localizedGenerationBlocker(blocker) {
  const dictionary = copy[state.locale];
  return dictionary[`blocker_${blocker?.code}`]
    || dictionary.generationBlockerFallback(blocker?.code || "GENERATION_NOT_READY");
}

function localizedCompatibilityStatus(status) {
  return copy[state.locale][{
    compatible: "compatibilityCompatible",
    "revalidation-required": "compatibilityRevalidationRequired",
    unsupported: "compatibilityUnsupported",
  }[status]] || copy[state.locale].compatibilityRevalidationRequired;
}

function localizedProfileBinding(value, kind) {
  if (typeof value !== "boolean") return copy[state.locale].profileBindingUnknown;
  if (kind === "passed") return copy[state.locale][value ? "profilePassed" : "profileNotPassed"];
  return copy[state.locale][value ? "profileLoaded" : "profileNotLoaded"];
}

function localizedCapability(capability) {
  const id = typeof capability?.id === "string" ? capability.id : "opencode.capability";
  const key = `capability_${id.replace(/[^a-z0-9]+/giu, "_")}`;
  return copy[state.locale][key] || `${copy[state.locale].missingCapabilityFallback}: ${id}`;
}

function localizedRecoveryAction(action) {
  const id = typeof action?.id === "string" ? action.id : "";
  const key = `recovery_${id.replace(/[^a-z0-9]+/giu, "_")}`;
  return copy[state.locale][key] || copy[state.locale].recoveryActionFallback;
}

function localizedTaskStatus(status) {
  const key = {
    draft: "statusDraft",
    archived: "statusArchived",
    "data-ready": "statusDataReady",
    "data-blocked": "statusDataBlocked",
  }[status];
  return copy[state.locale][key] || copy[state.locale].statusUnknown;
}

function makeIdempotencyKey(prefix) {
  const suffix = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${suffix}`;
}

function capitalize(value) {
  return value ? `${value[0].toUpperCase()}${value.slice(1)}` : "";
}

function countRecords(records = []) {
  return records.reduce(
    (counts, record) => {
      counts[record.enabled === false ? "disabled" : "enabled"] += 1;
      return counts;
    },
    { enabled: 0, disabled: 0 },
  );
}

function selectedTask() {
  return state.tasks.find((task) => task.id === state.selectedTaskId) || null;
}

function selectedDataset() {
  return state.datasets.find((dataset) => dataset.id === state.selectedDatasetId) || null;
}
