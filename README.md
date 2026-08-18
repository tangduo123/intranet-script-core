# intranet-script-core

输入用例，由 OpenCode 驱动 Playwright 生成可复制、可下载的自动化脚本。
这是产品的完整核心流程，不要求安装时绑定某个被测平台。

## 快速开始

从 GitHub Release 下载同一版本的三个自定义资产（不要下载 GitHub 自动生成的
Source code 压缩包）：

- `intranet-script-core-<VERSION>.zip`
- `intranet-script-core-<VERSION>.zip.sha256`
- `intranet-script-core-<VERSION>.build-receipt.json`

校验 ZIP 的 SHA-256 和 build receipt，解包后执行安装与 setup。再按下文运行
`opencode auth list`、`opencode models` 并把选中的 `provider/model` 替换进占位符，最后
启动产品：

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" install -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" setup -InstallRoot "<INSTALL_ROOT>"
$env:OPENCODE_MODEL = "<provider/model>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" start -InstallRoot "<INSTALL_ROOT>"
```

打开 `http://127.0.0.1:4318/intranet`，在设置中填写被测系统 URL，然后输入用例并点击
“生成 Playwright 脚本”。URL 可在页面中修改，不属于安装参数。

生成过程保留 Playwright 官方的 Planner → Generator → Healer 分工。Healer 完成后，产品会
重新运行一次生成的 spec，并用 Playwright 官方 JSON reporter 收集最终验证结果；只有这次
新鲜验证通过才会交付脚本；MCP 阶段是否产生 `.last-run` 都不替代最终结果。

宿主通过 OpenCode 官方的 command/subtask 契约串行调用 Planner、Generator 和 Healer，
三个角色复用同一个 root session。root summary 只供交互展示，不作为产品输出；隔离 stage、
child session export 和最终的 Playwright 官方 JSON reporter 才是权威证据。Playwright 官方
prompts、tools 和 MCP 配置保持不变；产品侧受信任的 MCP 边界只处理 Generator 的一次 setup：
模型提交短占位 `plan:"product-bound"`，边界在调用 Playwright 前把它替换为 stage 中已验证的
Planner 计划、seed 和 project。完整计划不再由模型重抄，桥接值不会进入 Playwright child 的环境。

Windows 上所有受控子进程都经过产品随包提供且摘要固定的第一方 Job Runner，并由 Windows
Job Object 收口整棵进程树；不再依赖 PID/父子链扫描。最低系统版本为 Windows 10 build 14393
或 Windows Server 2016（x64）。doctor 会在调用 OpenCode 或模型前验证系统能力、runner manifest
与可执行文件身份；缺失、篡改、错架构或不支持的系统会直接失败关闭。

Release payload 和安装目录只保存可接受常规 UTF-8 purity 扫描的小写十六进制载体
`intranet-windows-job-runner.exe.hex`，不保存原始 `.exe`。产品先在内存中严格解码载体，并把
解码后的 PE 同时与 manifest 的 carrier、executable 身份及 launcher 固定摘要交叉校验；只有
隔离 stage 的 owner marker 建立后，原始 PE 才会写入该私有 stage。正常完成时 `finally` 会立即
删除 stage；强杀、掉电等异常中断留下的 stage 由后续 owner-bound reaper 回收，回收完成前绝不
复用。解码完全在本机完成，不调用编译器、包管理器、下载器、OpenCode、模型或被测系统。

宿主在每个角色完成后立即导出并审计该角色的 child transcript；审计结论决定是否启动下游角色。
唯一例外是 Generator 的合法 ToolPart 仅报告 `browser-assertion` / `assertion-not-satisfied`，且
其后仍完成完整、可审计的 Generator checkpoint：该错误可标记为 `provisional` 并允许进入
Healer。此时 Healer 不得执行 `debug`、`edit` 或 `change`，也不得改写该 checkpoint；只有
最终独立的 Playwright JSON reporter 对原 Generator checkpoint 验证通过，产品才会交付脚本。
其他 ToolPart `error` 均不适用该例外：本次隔离 stage 会在确认清理后丢弃，并以全新隔离 stage
为每个失败角色最多恢复一次；恢复仍失败时失败关闭。所有恢复共享原始生成请求的截止时间和流程
开始时已验证的 doctor 租约，不会延长整次请求的时间预算；新的生成请求仍必须重新满足 doctor
新鲜度检查。

新生成结果的 v4 transcript receipt 会按角色记录同一生成请求跨全部隔离 stage 观察到的
`observedErrorToolPartCount`，以及最终受控接受的 `provisionalErrorToolPartCount`。两者都只是
非负计数，不包含工具名、输入输出、URL、selector、用例、数据或模型转录。v4 的
`setupBinding` 还会绑定 launcher、Windows Job Runner manifest、Planner 计划、seed 和 project；当前策略不接受把 v4 降级
改写成 v3。旧 v2/v3 receipt 仍按历史策略验证；缺少新字段只表示“当时未记录”，不能解释为零。

测试数据可使用页面中的友好字段表单，也可切换到“高级 JSON”。高级模式接受完整的
`{"records":[...]}`，也兼容把一个普通 JSON 对象作为默认记录；每条已启用记录生成一个测试。

[首次使用完整指南](release/docs/USER-GUIDE.zh-CN.md)提供可直接复制的校验、解包和启动命令。

## OpenCode 前提

OpenCode 由使用方在产品之外安装并登录，产品会从 `PATH` 自动发现它。若未发现，先安装
OpenCode 或将原生可执行文件加入 `PATH`；若未登录，只运行 `opencode auth login`，再用
`opencode auth list` 确认登录状态，再运行 `opencode models` 查看该用户自己的
`provider/model`。要让 OpenCode 作为 Playwright 脚本生成宿主，必须在启动产品前设置
`OPENCODE_MODEL=<provider/model>`。`OPENCODE_VARIANT` 是可选项，仅当用户当前的 OpenCode
CLI、provider 和模型支持所选 variant 时才设置。

产品把上述选择作为明确参数透传，不内置 provider、模型或 variant，也不从当前机器的
全局配置猜测选择。产品不使用 `opencode --version` 准入，也不笼统声称兼容每个旧版本；
doctor 会真实探测生成所依赖的 command/subtask 路由以及命令、参数和 JSON 输出能力，能力
缺失时可建议用户升级 OpenCode。产品生成的 command 和 agent 都不绑定 provider、模型或
某个 OpenCode 版本；Luna、DeepSeek 等不同组合走同一条能力导向路径，最终是否可用仍取决于
该用户的 OpenCode、provider 和模型是否满足实际能力要求，产品不承诺所有组合。
isolated stage 保留 OpenCode 自己读取认证存储所需的宿主目录，但产品和自动化操作者绝不
读取、复制、持久化、记录或打印 `auth.json` 或其他认证文件，也不会修改用户的 OpenCode
配置。

默认配置不继承宿主代理。若安装环境的模型出口必须使用代理，安装方可按
[设置指南](release/docs/CONFIGURATION.zh-CN.md)显式启用
`network.inheritProxyEnvironment`；产品只允许四个标准代理变量进入 OpenCode，并把其值按
敏感信息处理。Playwright 访问被测系统时不会继承这个模型代理。
发布包中的公共示例为兼容冻结的 rc18 离线回滚验证而继续使用 v3；`setup` 会生成默认关闭
代理继承的 v4 配置，只有安装方提供私有 v4 配置时才会授权代理。

安装、setup、start 和打开页面都不会调用 OpenCode 或模型。只有用户点击“生成
Playwright 脚本”时，产品才会调用 OpenCode。

生成失败时，页面错误区和“设置”会给出可安全复制的诊断引用；本机也可查询
`GET /api/intranet/governance`。产品不提供模型输出或 stdout 的明文日志。不要为排错手工
编辑实例状态，也不要分享密钥、认证文件或原始测试数据。角色工具失败只记录安全枚举和计数，
不包含工具名、工具输入、工具输出、URL 或错误原文。

## 文档

- [首次使用](release/docs/USER-GUIDE.zh-CN.md)
- [安装与升级](release/docs/INSTALLATION.zh-CN.md)
- [设置](release/docs/CONFIGURATION.zh-CN.md)
- [日常运维](release/docs/OPERATIONS.zh-CN.md)
- [备份、恢复与回滚](release/docs/RECOVERY.zh-CN.md)
- [安全与离线边界](release/docs/SECURITY-AND-OFFLINE.zh-CN.md)

## 开发验证

```powershell
npm test
npm run typecheck
npm run guard:positioning
npm run guard:repository
```

许可证为 Apache-2.0；第三方声明见 `NOTICE` 和 Release 法律材料。
