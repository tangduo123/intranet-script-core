# 安装

本安装文档适用于 MVP1 与经随附 OpenCode 能力合同验证之外部宿主；核心仅限自动化脚本生成及其确定性生命周期。

## 从 GitHub Release 取得

正式分发只使用同一 GitHub Release 中发布方提供的产品 ZIP、对应 `.sha256` 和
`.build-receipt.json` 三个自定义资产。禁止使用 GitHub 自动生成的 Source code ZIP、
branch/tag 快照或源码 clone 作为安装包。下载、三方摘要核对与完整首次使用步骤见
[用户操作指南](USER-GUIDE.zh-CN.md)。不得用开发工作树模拟成已发布产品。

## 安全输入

安装只接受两个绝对目录：

- `<PAYLOAD_ROOT>`：已从受信取得流程校验并解包的只读 RC 根；
- `<INSTALL_ROOT>`：操作者选择的全新本地安装根。

两者必须互不包含，且路径链不能经过 symlink、junction 或其它 reparse point。
安装前必须先校验随 archive 提供的 SHA-256 与 build receipt；解包后生命周期脚本
还会按 `release/payload-manifest.json` 逐文件复核。禁止把 branch 快照、开发工作树、
部分复制目录或手工补丁当作 RC。

## 非交互安装

在 Windows PowerShell 5.1 中运行：

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" install -PayloadRoot "<PAYLOAD_ROOT>" -InstallRoot "<INSTALL_ROOT>"
```

成功输出以 `INTRANET_LIFECYCLE=PASS` 开始；对同一已验证 RC 重复安装可返回
`INTRANET_LIFECYCLE=NOOP`。两者退出码均为 `0`。必须保存输出中的精确
`RELEASE_DIGEST`；后续安装、备份和回滚证据都以内容身份关联，不能凭目录名推断。

## 安装布局

生命周期脚本管理以下布局，操作者不得手改：

```text
<INSTALL_ROOT>/
  releases/<releaseDigest>/
  current-release.json
  lifecycle-state.json              # 仅运行期间存在
  instance/
    config/intranet-runtime.json
    config/receipts/<receiptDigest>.json
```

`current-release.json` 是普通、可校验、原子替换的内容指针，不使用 junction。
新 RC 先在安装根内的私有 staging 中完整复制与复核，成功后才发布 release 目录和
current pointer；中途失败不得留下可被误认成当前版本的半安装。

## 安装后顺序

普通客户不要先复制 runtime 示例并猜测 Generation 引用。按
[用户操作指南](USER-GUIDE.zh-CN.md) 的唯一完整顺序继续：

1. 记录 OpenCode 版本作为 provenance，并用 `opencode auth list`、`opencode models <provider>`
   发现候选；实际准入由后续 CLI、JSON/event、transcript、permission/agent、Generation 与
   配置隔离能力合同决定，`1.18.9` 只是已验证参考版本；
2. 根据 SUT URL 明确选择 `neutral-loopback` 或 `reviewed-intranet`，运行 model-off 的
   `generation-init`，让产品生成 runtime config、endpoint policy 和审核计划；reviewed 模式
   还会生成绑定实际 bytes 摘要的 canonical target network policy；
3. 由客户明确注入真实 URL 等环境引用，人工审核 policy/plan 后执行本地
   `generation-seal`、`generation-verify`；真实 URL 不写入 artifact；
4. 使用返回的 runtime config 执行 `configure`；
5. 运行 model-off 的 `doctor -Scope Platform`、`verify` 与 `start`；
6. 只有客户在 UI 明确触发 Generation 预检时，才可能第一次调用 OpenCode/模型。

控制服务始终只绑定 loopback；SUT target 同时支持 `neutral-loopback` 与组织批准的
`reviewed-intranet`。前者不要求 target network policy，后者使用自动生成并受审的 policy。

完整命令见 [配置](CONFIGURATION.zh-CN.md) 与 [日常运维](OPERATIONS.zh-CN.md)。

## rc.8 到 rc.13 升级

rc.9、rc.10、rc.11 与 rc.12 从未公开，也没有可安装资产或 release digest；不得下载或安装任一版本。只取得同一 rc.13
Release 的三个发布方自定义资产，并按本文开头的方法核验 ZIP SHA-256、
sidecar 和 build receipt。不要使用 Source code archive。在仍指向 rc.8 的同一
`InstallRoot` 中，先保存当前精确内容身份、Generation profile 路径与恢复边界，再停止服务并
备份实例。下列变量只保存路径和内容摘要；secret、HMAC key 与环境实际值继续由组织 secret
manager 管理，不得写入脚本、文件或日志：

```powershell
$InstallRoot = "<当前 rc.8 安装根绝对路径>"
$BackupRoot = "<安装根与 payload 之外的备份根绝对路径>"
$CustomerConfigRoot = "<客户配置与审核制品根绝对路径>"
$Rc8PayloadRoot = "<已核验的 rc.8 payload 根绝对路径>"
$Rc13PayloadRoot = "<已核验并全新解包的 rc.13 payload 根绝对路径>"
$Rc8GenerationProfilePath = $env:INTRANET_GENERATION_PROFILE_PATH
if ([string]::IsNullOrWhiteSpace($Rc8GenerationProfilePath) -or -not (Test-Path -LiteralPath $Rc8GenerationProfilePath -PathType Leaf)) {
  throw "升级前必须保留当前 rc.8 Generation profile 的精确路径"
}

$Rc8VerifyOutput = powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" verify -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.8 verify 失败；停止升级" }
$Rc8ReleaseDigest = (($Rc8VerifyOutput | Where-Object { $_ -match '^RELEASE_DIGEST=' }) -replace '^RELEASE_DIGEST=', '').Trim()
if ($Rc8ReleaseDigest -notmatch '^[a-f0-9]{64}$') { throw "没有取得 rc.8 精确 release digest" }

powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" stop -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.8 stop 失败" }
$Rc8BackupOutput = powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" backup -InstallRoot $InstallRoot -BackupRoot $BackupRoot
if ($LASTEXITCODE -ne 0) { throw "rc.8 backup 失败" }
$Rc8BackupPath = (($Rc8BackupOutput | Where-Object { $_ -match '^BACKUP_PATH=' }) -replace '^BACKUP_PATH=', '').Trim()
if ([string]::IsNullOrWhiteSpace($Rc8BackupPath)) { throw "没有取得 rc.8 backup path" }
```

把核验并解包的 rc.13 payload 安装到**同一个** `$InstallRoot`；不要创建第二个安装根，也不要
删除 `releases/<rc8-releaseDigest>`：

```powershell
$Rc13InstallOutput = powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" install -PayloadRoot $Rc13PayloadRoot -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.13 install 失败" }
$Rc13ReleaseDigest = (($Rc13InstallOutput | Where-Object { $_ -match '^RELEASE_DIGEST=' }) -replace '^RELEASE_DIGEST=', '').Trim()
if ($Rc13ReleaseDigest -notmatch '^[a-f0-9]{64}$' -or $Rc13ReleaseDigest -eq $Rc8ReleaseDigest) { throw "rc.13 内容身份无效或没有发生跨版本切换" }
```

rc.8 profile 绑定旧 release、toolchain、policy、环境引用清单与审核摘要，**不得复用 rc.8
Generation profile**，也不得只改其中的版本字段。按[用户操作指南](USER-GUIDE.zh-CN.md)
重新确认 provider/model/target 和环境引用，为 rc.13 准备全新的 `generation-init` OutputRoot。
另为 rc.13 准备全新的 `generation-seal` OutputRoot：
不得复用 rc.8 Generation profile 或它的任何输出根。

```powershell
$Rc13GenerationRoot = Join-Path $CustomerConfigRoot "rc13-generation-init"
$Rc13GenerationSealRoot = Join-Path $CustomerConfigRoot "rc13-generation-seal"
if ((Test-Path -LiteralPath $Rc13GenerationRoot) -or (Test-Path -LiteralPath $Rc13GenerationSealRoot)) {
  throw "rc.13 generation-init/seal 输出根必须全新"
}

# 使用用户指南第 3 至 5 节在当前受控 PowerShell 进程确认输入并注入 rc.13 环境引用。
$Rc13InitOutput = powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" generation-init -InstallRoot $InstallRoot -OutputRoot $Rc13GenerationRoot -Provider $Provider -Model $Model -ProjectId $ProjectId -TargetClass $TargetClass
if ($LASTEXITCODE -ne 0) { throw "rc.13 generation-init 失败" }
$Rc13Init = @{}
foreach ($Line in $Rc13InitOutput) {
  if ($Line -match '^([A-Z0-9_]+)=(.*)$') { $Rc13Init[$Matches[1]] = $Matches[2] }
}
$Rc13RuntimeConfigPath = $Rc13Init["RUNTIME_CONFIG_PATH"]
$Rc13PlanPath = $Rc13Init["GENERATION_PLAN_PATH"]
$Rc13ReviewDigest = $Rc13Init["REVIEW_DIGEST"]
if ([string]::IsNullOrWhiteSpace($Rc13RuntimeConfigPath) -or [string]::IsNullOrWhiteSpace($Rc13PlanPath) -or [string]::IsNullOrWhiteSpace($Rc13ReviewDigest)) {
  throw "rc.13 generation-init 缺少必需输出"
}

# 严格按用户指南第 6 节核验并审阅新 policy、plan 和 REVIEW_DIGEST 后才可 seal。
$Rc13SealOutput = powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" generation-seal -InstallRoot $InstallRoot -PlanFile $Rc13PlanPath -ConfirmReviewDigest $Rc13ReviewDigest -OutputRoot $Rc13GenerationSealRoot
if ($LASTEXITCODE -ne 0) { throw "rc.13 generation-seal 失败" }
$Rc13Seal = @{}
foreach ($Line in $Rc13SealOutput) {
  if ($Line -match '^([A-Z0-9_]+)=(.*)$') { $Rc13Seal[$Matches[1]] = $Matches[2] }
}
$Rc13GenerationProfilePath = $Rc13Seal["GENERATION_PROFILE_PATH"]
if ([string]::IsNullOrWhiteSpace($Rc13GenerationProfilePath)) { throw "rc.13 seal 未返回 profile" }
$env:INTRANET_GENERATION_PROFILE_PATH = $Rc13GenerationProfilePath
powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" generation-verify -InstallRoot $InstallRoot -ProfileFile $Rc13GenerationProfilePath
if ($LASTEXITCODE -ne 0) { throw "rc.13 generation-verify 失败" }
```

确认 rc.13 的 HMAC key 与所有声明环境引用已经由受控进程或 secret manager 注入，并且新的
`INTRANET_GENERATION_PROFILE_PATH` 已在同一受控进程生效，再依次进入 rc.13。只有最后由用户
明确点击 Generation 预检时才会调用 OpenCode/模型：

```powershell
powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" configure -InstallRoot $InstallRoot -ConfigFile $Rc13RuntimeConfigPath
if ($LASTEXITCODE -ne 0) { throw "rc.13 configure 失败" }
powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" doctor -InstallRoot $InstallRoot -Scope Platform
if ($LASTEXITCODE -ne 0) { throw "rc.13 Platform doctor 失败" }
powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" verify -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.13 verify 失败" }
powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" start -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.13 start 失败" }
```

启动后先刷新 model-off 状态，再由用户决定是否运行页面中的“Generation 预检”。不要把
Platform doctor 或页面可打开误报为真实 provider/model 已验证。

需要回到 rc.8 时，先受控 `stop` 并为当前 rc.13 实例另做一次 backup。`rollback` 只切换程序
内容指针，不会把 instance 配置或数据自动回退；必须使用前面保存的精确 rc.8
`RELEASE_DIGEST` 与对应 `$Rc8BackupPath`，不得按版本名、“previous”或当前摘要做 NOOP 来冒充
跨版本回滚。

回滚前必须确认组织 secret manager 能重新注入原始 rc.8 Generation profile 声明的**全部环境
引用**，包括原 `INTRANET_BINDING_MAC_KEY`（HMAC key）、OpenCode auth、target、endpoint、CLI
路径，以及部署审核增加的 proxy/CA 等引用。不得复用 rc.13 值，也不得把任一实际值写入变量
转储、临时文件、命令行或日志。缺少任一原始 rc.8 引用值时停止并保持 rc.13 停止状态。

```powershell
powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" stop -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.13 stop 失败" }
$Rc13BackupOutput = powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" backup -InstallRoot $InstallRoot -BackupRoot $BackupRoot
if ($LASTEXITCODE -ne 0) { throw "rc.13 回滚前 backup 失败" }
$Rc13BackupPath = (($Rc13BackupOutput | Where-Object { $_ -match '^BACKUP_PATH=' }) -replace '^BACKUP_PATH=', '').Trim()
if ([string]::IsNullOrWhiteSpace($Rc13BackupPath) -or -not (Test-Path -LiteralPath $Rc13BackupPath -PathType Container)) {
  throw "没有取得可验证的 rc.13 backup path；停止回滚"
}
$Rc8RollbackOutput = powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" rollback -InstallRoot $InstallRoot -ReleaseId $Rc8ReleaseDigest
if ($LASTEXITCODE -ne 0) { throw "按 rc.8 精确摘要 rollback 失败" }
$Rc8RollbackStatus = (($Rc8RollbackOutput | Where-Object { $_ -match '^INTRANET_LIFECYCLE=' }) -replace '^INTRANET_LIFECYCLE=', '').Trim()
if ($Rc8RollbackStatus -cne "PASS") { throw "首次切换到 rc.8 必须发生状态变化并返回 PASS" }
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" restore -InstallRoot $InstallRoot -BackupPath $Rc8BackupPath
if ($LASTEXITCODE -ne 0) { throw "rc.8 instance restore 失败" }

# 在此由组织 secret manager 重新注入原始 rc.8 INTRANET_BINDING_MAC_KEY（HMAC）
# 以及 rc.8 profile 声明的全部环境引用；不得继续沿用 rc.13 值，也不得回显实际值。
$env:INTRANET_GENERATION_PROFILE_PATH = $Rc8GenerationProfilePath
if ($env:INTRANET_GENERATION_PROFILE_PATH -cne $Rc8GenerationProfilePath) { throw "rc.8 profile 引用恢复失败" }
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" generation-verify -InstallRoot $InstallRoot -ProfileFile $Rc8GenerationProfilePath
if ($LASTEXITCODE -ne 0) { throw "rc.8 原始 profile/HMAC/环境引用复验失败；保持停止状态" }
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" verify -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.8 rollback 后 verify 失败；保持停止状态" }
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" doctor -InstallRoot $InstallRoot -Scope Platform
if ($LASTEXITCODE -ne 0) { throw "rc.8 rollback 后 Platform doctor 失败；保持停止状态" }
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" start -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.8 rollback 后 start 失败；保持停止状态" }
```

若 rc.8 内容摘要、backup、profile 或其 HMAC/环境引用恢复边界任一缺失，停止回滚；不得手工改
current pointer、receipt、profile 或 installed release tree。

若之后需要从 rc.8 返回 rc.13，必须明确接受：恢复 `$Rc13BackupPath` 会把 instance 数据恢复到
rc.13 回滚前的精确备份，rc.8 临时运行期间的新数据不会被合并。先确认 secret manager 能重新
注入原始 rc.13 HMAC key 与 profile 声明的全部环境引用，再执行以下完整序列；不得按目录时间、
版本名或“最新备份”猜测：

```powershell
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" stop -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "返回 rc.13 前停止 rc.8 失败" }
$Rc13RollbackOutput = powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" rollback -InstallRoot $InstallRoot -ReleaseId $Rc13ReleaseDigest
if ($LASTEXITCODE -ne 0) { throw "按 rc.13 精确摘要 rollback 失败" }
$Rc13RollbackStatus = (($Rc13RollbackOutput | Where-Object { $_ -match '^INTRANET_LIFECYCLE=' }) -replace '^INTRANET_LIFECYCLE=', '').Trim()
if ($Rc13RollbackStatus -cne "PASS") { throw "首次返回 rc.13 必须发生状态变化并返回 PASS" }
powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" restore -InstallRoot $InstallRoot -BackupPath $Rc13BackupPath
if ($LASTEXITCODE -ne 0) { throw "rc.13 instance restore 失败" }

# 在此由组织 secret manager 重新注入原始 rc.13 INTRANET_BINDING_MAC_KEY（HMAC）
# 以及 rc.13 profile 声明的全部环境引用；不得继续沿用 rc.8 值，也不得回显实际值。
$env:INTRANET_GENERATION_PROFILE_PATH = $Rc13GenerationProfilePath
if ($env:INTRANET_GENERATION_PROFILE_PATH -cne $Rc13GenerationProfilePath) { throw "rc.13 profile 引用恢复失败" }
powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" generation-verify -InstallRoot $InstallRoot -ProfileFile $Rc13GenerationProfilePath
if ($LASTEXITCODE -ne 0) { throw "rc.13 原始 profile/HMAC/环境引用复验失败；保持停止状态" }
powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" verify -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "返回 rc.13 后 verify 失败；保持停止状态" }
powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" doctor -InstallRoot $InstallRoot -Scope Platform
if ($LASTEXITCODE -ne 0) { throw "返回 rc.13 后 Platform doctor 失败；保持停止状态" }
powershell.exe -NoProfile -NonInteractive -File "$Rc13PayloadRoot\release\AIAutoTest.ps1" start -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "返回 rc.13 后 start 失败；保持停止状态" }
```

上述首次 rc.13→rc.8 与 rc.8→rc.13 切换都必须返回 `PASS`；只有 current pointer 已经指向同一
精确摘要时，重复相同 rollback 才允许返回 `NOOP`。

## rc.7 到 rc.8 升级

已发布的 rc.8 是不可变制品；本节保留 rc.7 到 rc.8 的历史客户路径，不表示 rc.8 的 ZIP、
receipt、tag 或 Release 已被修改。当前从 rc.8 升级的客户应使用上一节绑定 rc.13 三项资产的
新路径，不得把本历史路径中的 rc.8 payload 当作 rc.13。

先取得同一 rc.8 Release 的三个自定义资产，并按本文开头的方法核验 ZIP SHA-256、sidecar
和 build receipt。不要使用 Source code archive。在仍指向 rc.7 的同一 `InstallRoot` 中，
依次保存当前精确内容身份、停止服务并备份实例：

```powershell
$InstallRoot = "<当前 rc.7 安装根绝对路径>"
$BackupRoot = "<安装根与 payload 之外的备份根绝对路径>"
$CustomerConfigRoot = "<客户配置与审核制品根绝对路径>"
$Rc7PayloadRoot = "<已核验的 rc.7 payload 根绝对路径>"
$Rc8PayloadRoot = "<已核验并全新解包的 rc.8 payload 根绝对路径>"
$Rc7GenerationProfilePath = $env:INTRANET_GENERATION_PROFILE_PATH
if ([string]::IsNullOrWhiteSpace($Rc7GenerationProfilePath) -or -not (Test-Path -LiteralPath $Rc7GenerationProfilePath -PathType Leaf)) {
  throw "升级前必须保留当前 rc.7 Generation profile 的精确路径"
}

$Rc7VerifyOutput = powershell.exe -NoProfile -NonInteractive -File "$Rc7PayloadRoot\release\AIAutoTest.ps1" verify -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.7 verify 失败；停止升级" }
$Rc7ReleaseDigest = (($Rc7VerifyOutput | Where-Object { $_ -match '^RELEASE_DIGEST=' }) -replace '^RELEASE_DIGEST=', '').Trim()
if ($Rc7ReleaseDigest -notmatch '^[a-f0-9]{64}$') { throw "没有取得 rc.7 精确 release digest" }

powershell.exe -NoProfile -NonInteractive -File "$Rc7PayloadRoot\release\AIAutoTest.ps1" stop -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.7 stop 失败" }
$Rc7BackupOutput = powershell.exe -NoProfile -NonInteractive -File "$Rc7PayloadRoot\release\AIAutoTest.ps1" backup -InstallRoot $InstallRoot -BackupRoot $BackupRoot
if ($LASTEXITCODE -ne 0) { throw "rc.7 backup 失败" }
$Rc7BackupPath = (($Rc7BackupOutput | Where-Object { $_ -match '^BACKUP_PATH=' }) -replace '^BACKUP_PATH=', '').Trim()
if ([string]::IsNullOrWhiteSpace($Rc7BackupPath)) { throw "没有取得 rc.7 backup path" }
```

把核验并解包的 rc.8 payload 安装到**同一个** `$InstallRoot`；不要创建第二个安装根，也不要
删除 `releases/<rc7-releaseDigest>`：

```powershell
$Rc8InstallOutput = powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" install -PayloadRoot $Rc8PayloadRoot -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.8 install 失败" }
$Rc8ReleaseDigest = (($Rc8InstallOutput | Where-Object { $_ -match '^RELEASE_DIGEST=' }) -replace '^RELEASE_DIGEST=', '').Trim()
if ($Rc8ReleaseDigest -notmatch '^[a-f0-9]{64}$' -or $Rc8ReleaseDigest -eq $Rc7ReleaseDigest) { throw "rc.8 内容身份无效或未切换" }
```

rc.7 profile 绑定旧 release、toolchain、policy 与审核摘要，**不得复用 rc.7 Generation
profile**，也不得只改其中的版本字段。按[用户操作指南](USER-GUIDE.zh-CN.md)重新确认
provider/model/target 和环境引用。为 rc.8 准备全新的 `generation-init` OutputRoot。
另为 rc.8 准备全新的 `generation-seal` OutputRoot，然后重新审核并封存：
不得复用 rc.7 Generation profile 或它的任何输出根。

```powershell
$Rc8GenerationRoot = Join-Path $CustomerConfigRoot "rc8-generation-init"
$Rc8GenerationSealRoot = Join-Path $CustomerConfigRoot "rc8-generation-seal"
if ((Test-Path -LiteralPath $Rc8GenerationRoot) -or (Test-Path -LiteralPath $Rc8GenerationSealRoot)) {
  throw "rc.8 generation-init/seal 输出根必须全新"
}

# 使用用户指南第 3 至 5 节在当前 PowerShell 进程确认输入并注入环境引用。
$Rc8InitOutput = powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" generation-init -InstallRoot $InstallRoot -OutputRoot $Rc8GenerationRoot -Provider $Provider -Model $Model -ProjectId $ProjectId -TargetClass $TargetClass
if ($LASTEXITCODE -ne 0) { throw "rc.8 generation-init 失败" }
$Rc8Init = @{}
foreach ($Line in $Rc8InitOutput) {
  if ($Line -match '^([A-Z0-9_]+)=(.*)$') { $Rc8Init[$Matches[1]] = $Matches[2] }
}
$Rc8RuntimeConfigPath = $Rc8Init["RUNTIME_CONFIG_PATH"]
$Rc8PlanPath = $Rc8Init["GENERATION_PLAN_PATH"]
$Rc8ReviewDigest = $Rc8Init["REVIEW_DIGEST"]
if ([string]::IsNullOrWhiteSpace($Rc8RuntimeConfigPath) -or [string]::IsNullOrWhiteSpace($Rc8PlanPath) -or [string]::IsNullOrWhiteSpace($Rc8ReviewDigest)) {
  throw "rc.8 generation-init 缺少必需输出"
}

# 严格按用户指南第 6 节核验并审阅新 policy、plan 和 REVIEW_DIGEST 后才可 seal。
$Rc8SealOutput = powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" generation-seal -InstallRoot $InstallRoot -PlanFile $Rc8PlanPath -ConfirmReviewDigest $Rc8ReviewDigest -OutputRoot $Rc8GenerationSealRoot
if ($LASTEXITCODE -ne 0) { throw "rc.8 generation-seal 失败" }
$Rc8Seal = @{}
foreach ($Line in $Rc8SealOutput) {
  if ($Line -match '^([A-Z0-9_]+)=(.*)$') { $Rc8Seal[$Matches[1]] = $Matches[2] }
}
$Rc8GenerationProfilePath = $Rc8Seal["GENERATION_PROFILE_PATH"]
if ([string]::IsNullOrWhiteSpace($Rc8GenerationProfilePath)) { throw "rc.8 seal 未返回 profile" }
$env:INTRANET_GENERATION_PROFILE_PATH = $Rc8GenerationProfilePath
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" generation-verify -InstallRoot $InstallRoot -ProfileFile $Rc8GenerationProfilePath
if ($LASTEXITCODE -ne 0) { throw "rc.8 generation-verify 失败" }
```

确认新的 `INTRANET_GENERATION_PROFILE_PATH` 已在同一受控进程中注入，再按以下顺序进入
rc.8。任一步失败都不能包装成成功；只有最后由用户明确点击 Generation 预检时才会调用
OpenCode/模型：

```powershell
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" configure -InstallRoot $InstallRoot -ConfigFile $Rc8RuntimeConfigPath
if ($LASTEXITCODE -ne 0) { throw "rc.8 configure 失败" }
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" doctor -InstallRoot $InstallRoot -Scope Platform
if ($LASTEXITCODE -ne 0) { throw "rc.8 Platform doctor 失败" }
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" verify -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.8 verify 失败" }
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" start -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.8 start 失败" }
```

启动后先刷新 model-off 状态，再由用户决定是否运行页面中的“Generation 预检”。不要把
Platform doctor 或页面可打开误报为真实 provider/model 已验证。

若需要回到 rc.7，先受控 `stop`，并为当前 rc.8 实例另做一次 backup。
`rollback` 不会把 instance 配置或数据回退，只切换程序内容指针；所以必须使用前面保存的精确 rc.7
`RELEASE_DIGEST` 和对应 backup，不得按版本名或“上一个”猜测：

开始回滚前还必须确认组织 secret manager 能重新注入原始 rc.7 profile 声明的每一个环境
引用值，包括原 `INTRANET_BINDING_MAC_KEY`（HMAC key）、OpenCode auth、target、endpoint、
CLI 路径以及部署审核增加的 proxy/CA 等引用。不要把这些原值留在本文、脚本变量、临时文件
或日志中；若 secret manager 中缺少任一原值，就不要执行下面的 `rollback`。

```powershell
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" stop -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.8 stop 失败" }
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" backup -InstallRoot $InstallRoot -BackupRoot $BackupRoot
if ($LASTEXITCODE -ne 0) { throw "rc.8 回滚前 backup 失败" }
powershell.exe -NoProfile -NonInteractive -File "$Rc8PayloadRoot\release\AIAutoTest.ps1" rollback -InstallRoot $InstallRoot -ReleaseId $Rc7ReleaseDigest
if ($LASTEXITCODE -ne 0) { throw "按 rc.7 精确摘要 rollback 失败" }
powershell.exe -NoProfile -NonInteractive -File "$Rc7PayloadRoot\release\AIAutoTest.ps1" restore -InstallRoot $InstallRoot -BackupPath $Rc7BackupPath
if ($LASTEXITCODE -ne 0) { throw "rc.7 instance restore 失败" }

# 在此由组织 secret manager 重新注入原始 rc.7 值，包括原 INTRANET_BINDING_MAC_KEY（HMAC）
# 以及 rc.7 profile 声明的全部环境引用；不得继续沿用 rc.8 值，也不得回显实际值。
$env:INTRANET_GENERATION_PROFILE_PATH = $Rc7GenerationProfilePath
if ($env:INTRANET_GENERATION_PROFILE_PATH -cne $Rc7GenerationProfilePath) { throw "rc.7 profile 引用恢复失败" }
powershell.exe -NoProfile -NonInteractive -File "$Rc7PayloadRoot\release\AIAutoTest.ps1" generation-verify -InstallRoot $InstallRoot -ProfileFile $Rc7GenerationProfilePath
if ($LASTEXITCODE -ne 0) { throw "rc.7 原始 profile/HMAC/环境引用复验失败；保持停止状态" }
powershell.exe -NoProfile -NonInteractive -File "$Rc7PayloadRoot\release\AIAutoTest.ps1" verify -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.7 rollback 后 verify 失败；保持停止状态" }
powershell.exe -NoProfile -NonInteractive -File "$Rc7PayloadRoot\release\AIAutoTest.ps1" doctor -InstallRoot $InstallRoot -Scope Platform
if ($LASTEXITCODE -ne 0) { throw "rc.7 rollback 后 Platform doctor 失败；保持停止状态" }
powershell.exe -NoProfile -NonInteractive -File "$Rc7PayloadRoot\release\AIAutoTest.ps1" start -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "rc.7 rollback 后 start 失败；保持停止状态" }
```

如果旧内容摘要、旧 backup 或 rc.7 profile 所需的原环境引用缺失，就停止回滚并保留现状；
不得手工改 current pointer、receipt 或 profile。

## 失败处理

- `2`：命令、参数或配置无效；修正输入，不要编辑安装状态；
- `10`：环境尚未 ready；按稳定 `CODE` 补齐已声明前置条件；
- `11`：当前状态冲突；先用受控 `stop` 关闭已验证实例；
- `12`：内容或 receipt 漂移；隔离该 payload/安装，不要手工补文件；
- `13`：备份或恢复完整性失败；保留原安装与 receipt；
- `14`：需要恢复或进程身份无法证明；停止自动操作并按恢复文档处置；
- `15`：生命周期内部失败；保留脱敏输出并停止重试循环。

安装本身不调用网络、OpenCode、模型或外部服务。
