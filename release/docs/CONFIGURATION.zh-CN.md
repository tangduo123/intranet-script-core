# 设置

首次启动只需要 `setup -InstallRoot <绝对路径>`。安装和 setup 不绑定被测平台；面向用户的
设置都在本机页面完成，不要求编辑 JSON。

## 被测系统 URL

打开 `http://127.0.0.1:4318/intranet`，进入“设置”，填写一个使用 HTTP 或 HTTPS
协议的完整 URL 并保存。

- URL 是当前项目/服务会话设置，可随时修改；
- 修改 URL 不会重新安装，也不会调用 OpenCode 或模型；
- 下一次生成使用新 URL，已有 Playwright 脚本不会被静默改写；
- 不要在 URL 中放用户名、密码、token、query secret 或 fragment secret。

产品初始化时不要求 URL，因而同一安装可以先后为不同被测平台生成脚本。

## OpenCode 状态

产品从启动进程的 `PATH` 自动发现 OpenCode。页面设置仅显示“可用”或“需要处理”以及
可执行的恢复建议，不要求用户选择版本。产品不调用 `opencode --version` 做准入，而是验证
实际生成所需的命令、参数与 JSON 输出能力；能力缺失时可以建议升级。

- 未找到：在产品之外安装 OpenCode，或把原生可执行文件目录加入 `PATH`，然后重启服务；
- 未登录：由用户运行 `opencode auth login`，再运行 `opencode auth list` 确认状态；
- 模型未配置或不可用：运行 `opencode models`，选择该用户自己的 `provider/model`，再按
  下节设置必需变量；
- 生成失败：先按页面提示修复，再重新点击“生成 Playwright 脚本”。

上述检查可交给安装方 agent 执行，但 agent 只应运行公开 CLI 命令并把结果归纳为“已找到、
已登录、存在候选模型”三项状态；不得编辑用户的 OpenCode 配置。设置中的“刷新本地状态”
不会调用模型；通过时只显示黄色“基础连接已验证”。目标启动、Planner、Generator、Healer
工具链和最终脚本仍会在用户提交本次生成请求后验证，设置页不会把本地预检显示成端到端绿色成功。

产品和自动化操作者不得定位、读取、复制、打印或持久化 `auth.json`，也不得把认证文件
内容粘贴进页面。认证仍由 OpenCode 自己管理。

## Generation 模型

产品不内置 provider、模型或 variant。`OPENCODE_MODEL=<provider/model>` 是 simple
Generation 必需的启动环境配置；先从 `opencode models` 的结果选择，再在启动服务前设置：

```powershell
$env:OPENCODE_MODEL = "<provider/model>"
```

`OPENCODE_VARIANT` 是可选项。仅当当前 OpenCode CLI、provider 和模型明确支持相应 variant
时才设置，例如 `$env:OPENCODE_VARIANT = "<variant>"`；不支持或不需要时保持未设置。
doctor 与正式生成会把同一选择作为明确参数透传。两个变量不得包含 token、cookie 或其他
secret，修改后应停止并重新启动服务。产品不把选择固化到 Release 或实例配置；每次从新
PowerShell 会话启动服务，都应在该会话重新提供必需的 `OPENCODE_MODEL`。

产品不会读取全局 `opencode.jsonc` 来猜测选择。临时 Generation 配置与用户全局配置隔离；
isolated stage 只保留 OpenCode 自己读取认证存储所需的宿主目录，产品仍不读取任何认证
文件。

## 模型代理（安装方显式授权）

simple runtime 默认不继承宿主代理；旧的 `intranet-runtime-config.v3` 也继续按“不继承”
解释。发布包内的公共示例故意保持 v3，使冻结的 rc18 生命周期在离线回滚矩阵中仍能完整
验证 rc21；fresh `setup` 会生成 `inheritProxyEnvironment=false` 的 v4 配置。只有模型出口
确实需要代理时，安装方才应在服务停止状态下创建一个私有配置文件：

```json
{
  "schemaVersion": "intranet-runtime-config.v4",
  "mode": "simple",
  "control": {
    "port": 4318
  },
  "network": {
    "inheritProxyEnvironment": true
  }
}
```

用绝对路径应用配置；JSON 中只保存授权布尔值，不得填写代理 URL、用户名、密码或 token：

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" stop -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" configure -InstallRoot "<INSTALL_ROOT>" -ConfigFile "<PRIVATE_CONFIG_ABSOLUTE_PATH>"
$env:HTTP_PROXY = "<MODEL_PROXY_URL>"
$env:HTTPS_PROXY = "<MODEL_PROXY_URL>"
$env:NO_PROXY = "127.0.0.1,localhost,::1"
$env:OPENCODE_MODEL = "<provider/model>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" start -InstallRoot "<INSTALL_ROOT>"
```

授权后只允许 `HTTP_PROXY`、`HTTPS_PROXY`、`NO_PROXY`、`ALL_PROXY` 从这次 `start` 的环境进入
OpenCode。Windows 上兼容这些名称的大小写形式；其它宿主变量仍被过滤。代理值及其中的
userinfo 都按敏感值处理，不写入 runtime config、receipt、lifecycle state、治理记录、
诊断或前端。`start` 只输出 `OPENCODE_MODEL_CONFIGURED=true|false|unknown`，不会输出模型名
或代理值。

模型代理与被测系统网络相互隔离。Playwright 不继承上述四个变量；需要代理访问 SUT 时，
必须使用经过独立评审的 Playwright browser proxy 配置，不能靠本节开关隐式改变。

## 本机端口

默认端口是 `4318`。服务停止时可幂等地修改端口：

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" setup -InstallRoot "<INSTALL_ROOT>" -Port <PORT>
```

随后在同一会话确认已设置 `OPENCODE_MODEL`，重新运行 `start` 并打开对应的
`http://127.0.0.1:<PORT>/intranet`。端口必须可用，服务 host 固定为 loopback，不能配置为
局域网或公网地址。

## 用例输入

生成页面只要求用例名称和步骤/预期结果。测试数据可选，适合与用例一起填写；不需要先
创建单独的数据版本或绑定内部标识。点击生成前可以一直编辑和保存草稿，即使 OpenCode
尚未就绪也不应禁用用例输入。

测试数据提供两种等价的输入方式：

- 友好表单：适合直接添加和修改少量字段；
- 高级 JSON：接受完整的 `{"records":[...]}`，每条记录包含 `name`、`enabled` 和 `data`；
  也兼容一个普通 JSON 对象，产品会把它作为名为 `default` 的已启用记录。

每条已启用记录生成一个 Playwright 测试，未启用记录不参与生成。两种模式写入同一种数据
结构，可以按需要来回切换，不应出现嵌套的 `records`。

## 生成与最终验证

产品保留 Playwright 官方 Planner → Generator → Healer 流程。Healer 完成后，产品会重新
运行一次生成的 spec，并通过 Playwright 官方 JSON reporter 收集最终验证结果。该次新鲜
验证是脚本放行依据；MCP 阶段可能存在的 `test-results/.last-run.json` 不是产品最终权威
结果，也不要求它必须存在。

每个角色完成后，产品立即导出并审计它的 child transcript；审计结论决定是否启动下游角色。
唯一可继续的 ToolPart `error` 是 Generator 的
`browser-assertion` / `assertion-not-satisfied` 已发生在完整 checkpoint 之前，且完整生命周期、
零 debug/edit/change 的 Healer 与最终独立 Playwright JSON 验证共同证明原 checkpoint 通过。
其他合法 ToolPart `error` 会使当前隔离 stage 在确认清理后被丢弃，并使用全新隔离 stage 为每个
失败角色最多恢复一次。恢复不会复用 session、plan 或 spec，并与首次尝试共享原始请求截止时间。
Generator 启动时，产品只给该角色传入六项受控绑定：角色、计划路径、计划摘要、seed 路径、
seed 摘要和 project。受信任 launcher 稳定读取并校验这些 stage 文件，只在
`generator_setup_page` 的 wire 参数处替换模型提交的短占位；六项绑定不会进入 Playwright child，
官方 tool schema、`tools/list`、prompts 和 MCP 配置不变。

新生成结果的 v4 transcript receipt 只按角色保存跨全部隔离 stage 的 observed/provisional error
计数，并通过 `setupBinding` 绑定 launcher、Windows Job Runner manifest、plan、seed 和 project。当前 v7 策略拒绝把它改名
为 v3 后重算摘要的降级；旧 v2/v3 receipt 只作为历史记录兼容，缺少新计数或绑定表示“当时未
记录”，不能当作零。

doctor 状态只需在点击生成、流程开始时保持新鲜。流程开始后，即使生成时间较长，也不会仅
因为 doctor 回执自然到期而中断。

## 安全诊断

生成错误区和“设置”会显示经过筛选、可安全复制的诊断引用。需要查看更多上下文时，可在
本机查询 `GET /api/intranet/governance`；默认地址是
`http://127.0.0.1:4318/api/intranet/governance`，自定义端口时替换端口。

产品不提供模型输出或 stdout 的明文日志，诊断记录也不应包含认证信息、密钥或原始测试
数据。不要手工编辑实例状态来“修复”生成，也不要把原始用例、测试数据或认证材料发给
他人。

角色工具失败诊断只允许 `role`、`eventIndex`、`toolClass`、`errorClass`、`statusCategory`、
`roleAttempt`、`recoveryAttempted` 和 `downstreamRolesStarted` 等经过评审的枚举或计数。
记录不包含原始工具名、工具输入、工具输出、URL、selector、prompt、session id 或错误原文。

## 不要手工修改

不要手工编辑安装根内的配置、receipt、release pointer、PID 或状态文件。配置损坏时停止
服务，重新运行 `setup`；实例恢复使用[恢复指南](RECOVERY.zh-CN.md)中的受控命令。
