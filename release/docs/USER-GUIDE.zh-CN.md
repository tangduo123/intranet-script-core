# 用户操作指南

本指南覆盖从正式 GitHub Release 取得制品，到本机首次生成、人工批准、确定性执行和查看结果的完整路径。当前产品边界是 **Windows x64、Windows PowerShell 5.1、本机单用户、仅 loopback**；它不是共享服务器或多人系统。

## 1. 先确认你拿到的是正式制品

正式发布必须在同一个 GitHub Release 中提供三个自定义资产：

- `<PRODUCT>.zip`；
- `<PRODUCT>.zip.sha256`；
- `<PRODUCT>.build-receipt.json`。

不要下载或安装 GitHub 自动生成的 “Source code (zip/tar.gz)”，也不要用 branch、tag 快照或源码 clone 代替产品 ZIP。下载后三个文件应放在同一受控目录。用 Windows PowerShell 5.1 计算 ZIP 摘要：

```powershell
(Get-FileHash -Algorithm SHA256 -LiteralPath "<DOWNLOAD_ROOT>\<PRODUCT>.zip").Hash.ToLowerInvariant()
```

结果必须同时等于 `.sha256` 第一列和 build receipt 的 `archiveSha256`；receipt 的 `archiveName` 必须等于 ZIP 文件名。任何一项缺失或不一致都停止，不要解包或手工修补。

## 2. 支持矩阵与职责边界

当前唯一声明支持的组合是：

- Windows x64；
- Windows PowerShell 5.1；
- OpenCode `1.18.9`；
- 包内 Node.js `24.14.1`；
- 包内 Playwright `1.61.0`。

Node.js、Playwright、Chromium Headless Shell、FFmpeg 和 winldd 随产品 ZIP 提供。OpenCode 不随包提供；只有操作者显式运行 Generation 预检和“生成候选脚本”需要预装且可认证的 OpenCode、受支持 provider/model 和部署方批准的 Generation profile。安装、配置、Platform doctor、verify、启动、停止、备份、恢复、回滚、首次打开工作台，以及批准后脚本执行都不调用 OpenCode 或模型。

发布方无需预先知道每台机器的真实路径、URL、证书、代理或凭据；使用方在安装时用环境引用绑定，doctor 在不满足支持条件时失败关闭。

## 3. 解包、安装和启动

把正式 ZIP 解压到全新、非链接的 `<PAYLOAD_ROOT>`，另选一个全新、非链接且不与其互相包含的 `<INSTALL_ROOT>`。随后按顺序执行：

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" install -PayloadRoot "<PAYLOAD_ROOT>" -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" configure -InstallRoot "<INSTALL_ROOT>" -ConfigFile "<RUNTIME_CONFIG_FILE>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" doctor -InstallRoot "<INSTALL_ROOT>" -Scope Platform
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" verify -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" start -InstallRoot "<INSTALL_ROOT>"
```

只有退出码 `0` 且输出首行是 `INTRANET_LIFECYCLE=PASS` 或经校验的 `NOOP` 才继续。启动成功后，在本机浏览器打开：

```text
http://127.0.0.1:<CONFIGURED_PORT>/intranet
```

默认模板端口为 `4318`，即 `http://127.0.0.1:4318/intranet`；实际端口以配置和 start 输出为准。

OpenCode 也可以在获得 shell/git 权限后充当操作者：下载上述三个 Release 资产、核验摘要、阅读包内 `AGENTS.md`，再逐条调用同一组确定性 PowerShell 命令。它不应 clone 源码来安装，也不应自行下载依赖、改全局配置、跳过 doctor 或把非零退出包装为成功。

## 4. 配置 OpenCode 与 Generation

先复制 `config/intranet-runtime.example.json` 到 payload 和安装根之外的受控 `<RUNTIME_CONFIG_FILE>`。该文件只保存环境变量名，不保存真实值。

在 Windows 上，`OPENCODE_CLI_PATH` 应指向真实原生 `opencode.exe`。标准 npm 安装形成的 `opencode.cmd` 会在身份校验后解析到同一包内的原生 executable；非标准或被重定向的 shim 会失败关闭。排障时优先显式填写 `opencode.exe` 的绝对路径。

`config/intranet-generation-profile.example.json` 只展示最终 `intranet-generation-profile.v3` 结构，不可直接用于生产，也不要手工填写 digest/receipt。实际流程从 `intranet-generation-onboarding-input.v2` 模板 `config/intranet-generation-onboarding.example.json` 开始：把它复制到安装根和 payload 之外，替换所有尖括号占位，只填写 provider/model、受审 ID、target/policy/credential 引用与环境变量名，不填写真实 URL、secret、CA 内容或代理值。普通 onboarding input 和 `intranet-generation-onboarding-plan.v2` plan 不含 canary authority、canary runner 或公钥字段。

1. 生成审核计划：

   ```powershell
   powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" generation-plan -InstallRoot "<INSTALL_ROOT>" -InputFile "<ONBOARDING_INPUT_FILE>" -OutputRoot "<ONBOARDING_PLAN_ROOT>"
   ```

   记录返回的 `REVIEW_DIGEST` 和 `GENERATION_PLAN_PATH`，逐字段审核计划冻结的 release、toolchain、seed、profile 和 target policy。

2. 在受控进程环境中提供计划引用的 target base URL、binding MAC key、model endpoint host、OpenCode auth content，以及需要的 gateway/proxy/CA 路径；不要放入命令行。`INTRANET_TARGET_BASE_URL` 是外部配置引用，服务启动时只由生命周期桥接为内部 `AIAUTOTEST_TARGET_BASE_URL`，不要把内部名写回配置。显式确认审核摘要并 seal：

   ```powershell
   powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" generation-seal -InstallRoot "<INSTALL_ROOT>" -PlanFile "<GENERATION_PLAN_PATH>" -ConfirmReviewDigest "<REVIEW_DIGEST>" -OutputRoot "<GENERATION_PROFILE_ROOT>"
   ```

   保存返回的 `GENERATION_SEAL_DIGEST`、`GENERATION_PROFILE_PATH` 和 `GENERATION_SEAL_MANIFEST_PATH`。输出中的 `receipts/isolation-contract-attestation.json` 使用 `intranet-execution-isolation-contract-attestation.v1`，assurance class 是 `operator-reviewed-contract`，并以完整 payload digest/HMAC 绑定审核摘要、capability 和 policy。`intranet-generation-profile.v3` 的 `targetBinding.isolationContractAttestation` 与 `intranet-generation-onboarding-seal.v2` 的 `receipts.isolationContractAttestation` 都精确引用它。四个非强制 reviewed declaration 分别是 `runtime-stage-contract-reviewed`、`deployment-policy-contract-reviewed`、`allowlist-contract-reviewed` 和 `out-of-band-contract-reviewed`。输出不保存解析后的原值。

3. 在同一受控环境执行纯本地复验：

   ```powershell
   powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" generation-verify -InstallRoot "<INSTALL_ROOT>" -ProfileFile "<GENERATION_PROFILE_PATH>"
   ```

   成功结果必须同时显示 `GENERATION_VERIFICATION_MODE=local-schema-digest-hmac-binding-anti-drift` 和 `OS_VERIFICATION_EXECUTED=false`；这表示复验精确 inventory、schema、payload digest/HMAC、binding、policy ref 与 anti-drift，不表示任何 OS 强制证明。

4. 保证成品 profile/seal 引用的每个必要环境变量名和 `OPENCODE_AUTH_CONTENT` 都出现在 runtime config 的固定字段或排序后的 `credentialRefs` 中；把 `INTRANET_GENERATION_PROFILE_PATH` 指向 `GENERATION_PROFILE_PATH`。runtime 不接受脱离邻接 seal/attestation 的手写 profile。

5. 重跑 `configure → doctor -Scope Platform → verify → start`。启动和首次打开页面不会调用 OpenCode/模型，页面初始应显示 `GENERATION_DOCTOR_NOT_RUN`。逐项确认受审 provider/model/endpoint、网络与成本授权后，点击“运行 Generation 预检（将调用 OpenCode/模型）”；这是一个带幂等键、会产生外部副作用的显式 POST 动作。只有它返回 ready 后，才进入候选生成。

“只安装 OpenCode、完全零配置即可生成”不是受支持承诺。缺少受审 profile 或对应环境引用值时 Generation 必须保持阻断；这不影响 model-off 生命周期和已批准脚本的确定性执行。OS-enforced canary 是独立外部门，当前为 `NOT_REQUESTED`；它不在普通 bundle 中，也不是普通 Generation 的前置条件，普通 seal/verify 不会调用它。

## 5. 首次使用工作台

1. 在“任务”中填写标题；“独立场景”一次只粘贴一个可独立验证的完整场景，然后选择“记录任务”。
2. 如场景需要数据，在“JSON 数据”保存数据集并选择版本，再在“绑定与预检”把所选版本绑定到任务。
3. 在“候选脚本工作台”先确认警告并点击显式 Generation 预检；它会按受审 profile 调用 OpenCode/模型。预检 ready 后选择受审执行配置，再点击“生成候选脚本”。生成形成不可变候选，不产生正式 Run，也不替代后续人工批准。
4. 在“脚本版本”选择候选，逐项核对 Planner 计划、Playwright spec、与当前批准版本的差异、文件清单、provenance、校验和角色日志。
5. 确认无误后勾选明确批准，点击“批准为当前脚本”。如拒绝，填写原因；原候选保持不可变。
6. 在“确定性执行”刷新批准脚本，选择任务并调整顺序，点击“预览冻结清单”。核对冻结版本、摘要和阻断项后，勾选确认并运行。
7. 在“运行结果”刷新历史并打开详情。`blocked`、`quarantined`、`skipped` 或含 `HEALER_FIXME` 的 non-executing 记录都不算通过；可从详情打开受控 artifacts。

正式执行只消费当前已批准、冻结且通过运行门的脚本；它不会临时调用 OpenCode、模型或 MCP 来改变结果。

## 6. 停止、备份与恢复

日常停止：

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" stop -InstallRoot "<INSTALL_ROOT>"
```

备份、恢复和程序回滚前必须先受控停止。命令、receipt 保留要求和失败处置见 [备份、恢复与程序回滚](RECOVERY.zh-CN.md)。不要手工编辑 current pointer、release tree、配置 receipt 或 backup。

## 7. 哪些结果不能对外宣称

本机启动成功只证明这台机器上绑定的 release 和配置通过校验。它不等于 GitHub 发布完成、所有 Windows/OpenCode 版本兼容、共享部署安全、真实内网 target 验收或任何外部系统验收。只有满足声明支持矩阵、取得产品许可证授权并通过本机 doctor/verify 的使用方，才在当前支持范围内。
