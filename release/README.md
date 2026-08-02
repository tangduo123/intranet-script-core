# intranet-script-core 0.1.0-rc.4（Windows prerelease）

这是一个面向外部 OpenCode 1.18.9 宿主的 MVP1。核心仅限自动化脚本生成及其确定性生命周期。
它是领域中立、Windows 原生、loopback 单用户的 Release candidate。
它包含固定 Node.js、Playwright 与无头浏览器运行闭包，以及非交互生命周期脚本；
它不包含 OpenCode 本体、认证材料、用户数据或环境实际值。

OpenCode 仅是“操作者显式运行 Generation 预检”和“生成候选脚本”的外部前置依赖，
`packaged=false`。安装、配置、平台诊断、校验、启动、停止、备份、恢复、程序回滚，
以及首次打开工作台页面全部为 model-off，不会安装、升级或调用 OpenCode。只有操作者
确认页面警告并显式触发 Generation 预检，或随后生成候选脚本时，才可按受审 profile
调用 OpenCode/模型；正式脚本执行同样不调用 OpenCode、模型或 MCP。
`generation-plan`、`generation-seal`、`generation-verify` 也只在本地形成或校验受审
profile/receipt。操作者确认审核摘要并绑定声明的环境引用后，seal 生成 schema 为
`intranet-execution-isolation-contract-attestation.v1`、assurance class 为
`operator-reviewed-contract` 的本地契约证明，并用全 payload digest/HMAC 绑定 capability
和 policy；runtime 对精确 inventory、binding 和 anti-drift 复验。它不执行 OS canary，
不调用 OpenCode/模型，也不访问网络，更不构成 OS 强制证明。

OS-enforced canary 是状态为 `NOT_REQUESTED` 的独立外部门，不在普通 Release bundle 中，
也不是普通 Generation 的前置条件。

## 包内固定运行闭包

- Node.js `24.14.1`；
- `@playwright/test`、`playwright`、`playwright-core` 均为 `1.61.0`；
- Chromium Headless Shell `149.0.7827.55` / revision `1228`；
- Playwright FFmpeg revision `1011`；
- Playwright winldd revision `1007`。

精确 file count、byte size 和 SHA-256 见
`release/dependency-manifest.json`；SPDX 2.3 软件物料清单见
`release/sbom.spdx.json`。实际产品闭包由同一 RC 的
`release/payload-manifest.json` 内容寻址，不能用本文代替校验。

产品采用 Apache-2.0，标准许可证正文位于 `LICENSE`。Node.js 24.14.1 的完整
许可证位于 `LICENSES/nodejs-24.14.1/LICENSE`；所有必需 legal material 的
review status、payload 摘要和来源身份由 `release/dependency-manifest.json` 固定。
任一条目仍为 pending、缺失或漂移时不得生成或接受 RC。

## 前置条件

- Windows x64；
- Windows PowerShell 5.1；
- 如需 Generation，OpenCode `1.18.9`，以及由使用方配置的受支持 provider/model/认证；
- 一个全新、真实、非链接的绝对安装目录；
- 已由取得流程校验的 archive checksum 与 build receipt；
- 如需 Generation，另由管理员预装受支持 OpenCode，并在独立授权门内配置。

任何生命周期命令都不下载依赖。不要运行 `npm install` 或修改解包内容补缺件；
缺失、额外、漂移、链接/reparse、路径逃逸或 legal material 不完整都必须失败关闭。

## 最短 model-off 流程

角括号内容是操作者提供的符号路径，不是包内默认值。

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" install -PayloadRoot "<PAYLOAD_ROOT>" -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" configure -InstallRoot "<INSTALL_ROOT>" -ConfigFile "<RUNTIME_CONFIG_FILE>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" doctor -InstallRoot "<INSTALL_ROOT>" -Scope Platform
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" verify -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" start -InstallRoot "<INSTALL_ROOT>"
```

停止服务：

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" stop -InstallRoot "<INSTALL_ROOT>"
```

标准输出是 UTF-8 `KEY=VALUE` 记录；退出码 `0` 才是已校验成功或已校验 no-op。
不要把 `READY=false`、`INTRANET_LIFECYCLE=FAIL` 或非零退出码包装成成功。

## 文档导航

- [从下载到首次运行](docs/USER-GUIDE.zh-CN.md)
- [安装](docs/INSTALLATION.zh-CN.md)
- [配置](docs/CONFIGURATION.zh-CN.md)
- [日常运维](docs/OPERATIONS.zh-CN.md)
- [备份、恢复与回滚](docs/RECOVERY.zh-CN.md)
- [安全与断公网](docs/SECURITY-AND-OFFLINE.zh-CN.md)
- [自动化操作者约束](AGENTS.md)

本 Release candidate 只证明其绑定的本地制品和生命周期结果；它不自动证明发布、
另一台机器、外部服务或共享部署已经验收。
