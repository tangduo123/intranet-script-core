# 用户操作指南：从 Release 链接到首次 Generation

本指南是普通客户的第一入口。只要拥有正式 GitHub Release 链接，就按本文从上到下执行；不需要任何额外提示词，内部 ID、policy digest、receipt 和 Generation schema 均由产品生成。当前产品边界是 **Windows x64、Windows PowerShell 5.1、本机单用户**。控制服务仍只绑定 loopback；被测 SUT target 可以根据实际 URL 选择 `neutral-loopback` 或受审的 `reviewed-intranet`，两者不是同一个网络边界。

如果同一安装根当前运行 rc.8，不要直接套用下面的全新安装顺序；先按
[rc.8 到 rc.14 升级](INSTALLATION.zh-CN.md#rc8-到-rc14-升级)保留旧摘要、备份、profile
与环境引用恢复边界，再回到本文为 rc.14 创建全新的 init/seal 输出根和 Generation profile。
rc.9、rc.10、rc.11、rc.12 与 rc.13 从未公开，也没有已发布资产或可供安装核验的公开 release digest；不得下载或安装任一版本。
仍从 rc.7 迁移的客户先使用保留的
[rc.7 到 rc.8 历史升级路径](INSTALLATION.zh-CN.md#rc7-到-rc8-升级)，完成并验证 rc.8 后再升级 rc.14。

## 1. 下载并核验三个正式资产

在同一个 GitHub Release 中只下载发布方提供的三个自定义资产：

- `<PRODUCT>.zip`；
- `<PRODUCT>.zip.sha256`；
- `<PRODUCT>.build-receipt.json`。

不要下载 GitHub 自动生成的 “Source code (zip/tar.gz)”，也不要用 branch、tag 快照或源码 clone 代替产品 ZIP。把三个文件放在同一受控下载目录，在 Windows PowerShell 5.1 中执行：

```powershell
$DownloadRoot = "<下载目录的绝对路径>"
$Product = "<三个资产共同的产品文件名前缀>"
$ZipPath = Join-Path $DownloadRoot ($Product + ".zip")
$ShaPath = Join-Path $DownloadRoot ($Product + ".zip.sha256")
$ReceiptPath = Join-Path $DownloadRoot ($Product + ".build-receipt.json")

$ActualSha = (Get-FileHash -Algorithm SHA256 -LiteralPath $ZipPath).Hash.ToLowerInvariant()
$ExpectedSha = ((Get-Content -LiteralPath $ShaPath -Encoding ascii -Raw).Trim() -split '\s+')[0].ToLowerInvariant()
$BuildReceipt = Get-Content -LiteralPath $ReceiptPath -Encoding utf8 -Raw | ConvertFrom-Json
if ($ActualSha -ne $ExpectedSha) { throw "ZIP checksum 与 .sha256 不一致" }
if ($ActualSha -ne ([string]$BuildReceipt.archiveSha256).ToLowerInvariant()) { throw "ZIP checksum 与 receipt 不一致" }
if ([IO.Path]::GetFileName($ZipPath) -ne [string]$BuildReceipt.archiveName) { throw "ZIP 文件名与 receipt 不一致" }
```

任何一项缺失或不一致都停止；不要解包或手工修补。

## 2. 解包并 install

在同一个 Windows PowerShell 5.1 会话中，用下面固定的 `tar.exe` 命令把核验后的 `$ZipPath` 解包到一个全新、尚不存在且非链接的 `$PayloadRoot`。另选一个全新、非链接且不与 payload 互相包含的 `$InstallRoot`，再准备一个位于两者之外的 `$CustomerConfigRoot`：

```powershell
$PayloadRoot = "<全新且尚不存在的解包根绝对路径>"
if (Test-Path -LiteralPath $PayloadRoot) { throw "PayloadRoot 必须是尚不存在的 fresh 目录" }
New-Item -ItemType Directory -Path $PayloadRoot | Out-Null

tar.exe -xf $ZipPath -C $PayloadRoot
if ($LASTEXITCODE -ne 0) { throw "tar.exe 解包失败；丢弃这个 PayloadRoot 后重新开始" }
if (-not (Test-Path -LiteralPath "$PayloadRoot\release\AIAutoTest.ps1" -PathType Leaf)) {
  throw "解包结果缺少 release\AIAutoTest.ps1；不要运行 install"
}

$InstallRoot = "<全新安装根绝对路径>"
$CustomerConfigRoot = "<客户配置与审核制品根绝对路径>"
New-Item -ItemType Directory -Path $CustomerConfigRoot -Force | Out-Null

powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" install -PayloadRoot $PayloadRoot -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "install 失败" }
```

只有退出码 `0`，且首行是 `INTRANET_LIFECYCLE=PASS` 或经校验的 `INTRANET_LIFECYCLE=NOOP` 才继续。

## 3. 记录 OpenCode 身份，并由客户选择 provider/model

OpenCode 不随产品包提供。以下命令只记录版本 provenance 并列出本机已有候选，不会调用模型：

```powershell
$OpenCodeVersion = (opencode --version).Trim()
if ([string]::IsNullOrWhiteSpace($OpenCodeVersion)) { throw "OpenCode 未返回可识别版本；停止" }
opencode auth list

$Provider = Read-Host "输入 auth list 中你明确选择的 provider ID"
opencode models $Provider
$Model = Read-Host "从上一条输出粘贴完整 provider/model ID"
$ProjectId = Read-Host "为本项目输入一个简短名称（字母、数字、点、下划线或连字符）"

$TargetBaseUrl = Read-Host "输入部署方批准的 SUT base URL（只保留 scheme/host/port/path）"
try { $TargetUri = [Uri]$TargetBaseUrl } catch { throw "SUT base URL 无效" }
if (-not $TargetUri.IsAbsoluteUri -or @("http", "https") -notcontains $TargetUri.Scheme) { throw "SUT URL 只支持 http/https" }
if ($TargetUri.UserInfo -or $TargetUri.Query -or $TargetUri.Fragment) { throw "SUT URL 不得含 userinfo、query 或 fragment" }

$AllowedTargetClasses = @("neutral-loopback", "reviewed-intranet")
$TargetClass = Read-Host "SUT 是本机 loopback 就输入 neutral-loopback；是组织批准的内网地址就输入 reviewed-intranet"
if ($AllowedTargetClasses -notcontains $TargetClass) { throw "TargetClass 必须二选一" }
$LoopbackHosts = @("localhost", "127.0.0.1", "[::1]", "::1")
$IsLoopbackSut = $LoopbackHosts -contains $TargetUri.Host.ToLowerInvariant()
if ($TargetClass -eq "neutral-loopback" -and -not $IsLoopbackSut) { throw "非 loopback SUT 必须选 reviewed-intranet" }
if ($TargetClass -eq "reviewed-intranet" -and $IsLoopbackSut) { throw "loopback SUT 应选 neutral-loopback" }
```

版本号只用于诊断和 provenance：`1.18.9` 是已验证参考版本，不是永久的唯一准入条件。
`opencode auth list` 和 `opencode models $Provider` 也只是发现候选；它们不是认证成功、能力
兼容或模型互操作证明。产品随后针对实际 native executable 验证直接 spawn、命令/参数形状、
JSON 与 Generation event 输出、export transcript、permission/agent option 以及配置隔离合同；
任一必要能力缺失都会失败关闭并列出缺失能力。不要使用 `models --refresh`，也不要在本步骤运行 prompt。

这里所说的“复用当前 OpenCode 模型”只能是 onboarding 阶段的发现、由客户确认选择并冻结，
不能解释成运行时自动跟随 OpenCode 的当前值。当前发布版本仍要求显式 provider 和 model；
不支持 runtime 动态继承。产品使用私有 `OPENCODE_CONFIG` 与精确 `--model`，避免客户 TUI
后续改变当前模型时让已审 provider/model、endpoint、成本边界和 Generation provenance 静默漂移。

根据 SUT URL 明确二选一：hostname 是 `localhost`、`127.0.0.1` 或 `::1` 时选择 `neutral-loopback`；非 loopback、但由组织批准的内网 DNS 名或私有地址选择 `reviewed-intranet`。公网 hostname 不能因为格式合法或能写成 exact 规则就自动获批；没有组织登记的明确 host approval 时必须停止。控制服务只监听本机 loopback；被测 target 仍支持上述两种受控类别。

## 4. 用最少自然输入生成安全配置骨架

客户只提供刚才明确选择的 provider/model、项目名称和目标类别。`generation-init` 会确定性派生内部 ID、policy digest、onboarding input、runtime config 和审核计划：

```powershell
$GenerationRoot = Join-Path $CustomerConfigRoot "generation"
$InitOutput = powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" generation-init -InstallRoot $InstallRoot -OutputRoot $GenerationRoot -Provider $Provider -Model $Model -ProjectId $ProjectId -TargetClass $TargetClass
if ($LASTEXITCODE -ne 0) { throw "generation-init 失败" }

$Init = @{}
foreach ($Line in $InitOutput) {
  if ($Line -match '^([A-Z0-9_]+)=(.*)$') { $Init[$Matches[1]] = $Matches[2] }
}
$RequiredInitOutputs = @(
  "ONBOARDING_INPUT_PATH",
  "RUNTIME_CONFIG_PATH",
  "MODEL_ENDPOINT_POLICY_PATH",
  "MODEL_ENDPOINT_POLICY_SHA256",
  "GENERATION_PLAN_PATH",
  "REVIEW_DIGEST",
  "REQUIRED_ENVIRONMENT_REFERENCES",
  "OS_VERIFICATION_EXECUTED"
)
if ($TargetClass -eq "reviewed-intranet") {
  $RequiredInitOutputs += @("NETWORK_POLICY_PATH", "NETWORK_POLICY_SHA256")
} elseif ($Init.ContainsKey("NETWORK_POLICY_PATH") -or $Init.ContainsKey("NETWORK_POLICY_SHA256")) {
  throw "neutral-loopback 不应生成 network policy"
}
foreach ($Required in $RequiredInitOutputs) {
  if (-not $Init.ContainsKey($Required)) { throw "generation-init 缺少输出 $Required" }
}
if ($Init["OS_VERIFICATION_EXECUTED"] -ne "false") { throw "generation-init 不得冒充 OS 验证" }

$RequiredEnvironmentReferences = @($Init["REQUIRED_ENVIRONMENT_REFERENCES"] -split ',' | Where-Object { $_ })
if ($TargetClass -eq "reviewed-intranet") {
  if ($RequiredEnvironmentReferences -notcontains "INTRANET_TARGET_HOST_APPROVAL") { throw "reviewed-intranet 缺少 target host approval 引用" }
} elseif ($RequiredEnvironmentReferences -contains "INTRANET_TARGET_HOST_APPROVAL") {
  throw "neutral-loopback 不应要求 target host approval"
}
```

保留上述完整输出。`OS_VERIFICATION_EXECUTED=false` 是正常结果；`generation-init` 全程 model-off，不读取认证文件、不调用 OpenCode/模型、不访问 target 或网络。`reviewed-intranet` 会额外生成 canonical `NETWORK_POLICY_PATH` 及其 `NETWORK_POLICY_SHA256`；`neutral-loopback` 无需 network policy，也不应出现这两个输出。policy 只含 `INTRANET_TARGET_BASE_URL` 引用和 URL 约束，不含真实 SUT URL。普通客户流程不使用 deliberately-unusable 示例模板；network policy ID 与 digest 均由产品派生。

## 5. 在同一受控 PowerShell 会话注入环境值

OpenCode 命令或工具调用可能由不同的独立进程执行。`$env:` 变量只属于当前 PowerShell
进程，不会自动持久化，也不能假设下一次独立调用会继承。手工路径从生成
`INTRANET_BINDING_MAC_KEY` 开始，依次完成 `generation-seal`、`generation-verify`、
`configure` 和 `start`，必须保持在同一 PowerShell 进程中。

自动化必须在同一个 wrapper 包装进程中完成这条交接，或者由组织 secret manager 在每次
新进程启动前重新注入 `INTRANET_BINDING_MAC_KEY`、重新注入 `OPENCODE_AUTH_CONTENT`、
重新注入 `INTRANET_TARGET_BASE_URL`、重新注入 `INTRANET_MODEL_ENDPOINT_HOST` 以及计划中
其它 target/CA/proxy 引用。不得把 key、token 或这些实际值以明文写入临时文件、命令行、
日志或聊天。当前产品不提供 DPAPI 或 Credential Manager 的 secret 持久化能力；本文也不把
文档步骤冒充成这两种 Windows 产品集成。

### 5.1 生成 binding HMAC key

下面使用 Windows PowerShell 5.1 可用的 CSPRNG 生成 32 字节随机值，并只放入当前进程环境；脚本不打印或回显 key：

```powershell
$MacBytes = New-Object byte[] 32
$Rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try { $Rng.GetBytes($MacBytes) } finally { $Rng.Dispose() }
$env:INTRANET_BINDING_MAC_KEY = [Convert]::ToBase64String($MacBytes)
[Array]::Clear($MacBytes, 0, $MacBytes.Length)
```

上述 `RandomNumberGenerator` 产生 32 字节随机材料；整个代码块不打印或回显 key。

本次首次运行必须在这个 PowerShell 会话内继续。投入长期使用前，由组织 secret manager 保存并在新会话重新注入**同一个值**；重启时不得重新生成，否则已 seal 的 HMAC binding 会按设计失败关闭。不要把 key 写入命令行、JSON、日志或聊天。

### 5.2 从客户明确选择的 auth.json 只提取一个 provider

先看 `opencode auth list` 输出的认证文件位置，再由客户本人明确填写该绝对路径。产品和自动化操作者不得猜测、搜索或自动读取全局认证：

```powershell
$OpenCodeAuthFile = Read-Host "粘贴 auth list 显示的 auth.json 绝对路径"
if (-not (Test-Path -LiteralPath $OpenCodeAuthFile -PathType Leaf)) { throw "找不到明确选择的 auth.json" }

$AuthDocument = Get-Content -LiteralPath $OpenCodeAuthFile -Encoding utf8 -Raw | ConvertFrom-Json
$ProviderAuth = $AuthDocument.PSObject.Properties[$Provider]
if ($null -eq $ProviderAuth) { throw "所选 provider 不在明确选择的 auth.json 中" }
$SelectedAuth = [ordered]@{}
$SelectedAuth[$Provider] = $ProviderAuth.Value
$env:OPENCODE_AUTH_CONTENT = $SelectedAuth | ConvertTo-Json -Depth 32 -Compress
Remove-Variable AuthDocument, ProviderAuth, SelectedAuth
```

不要执行会输出 `$env:OPENCODE_AUTH_CONTENT` 的命令，也不要把整个多-provider 文件盲目传入产品。上面的显式选择只把 `$Provider` 对应 entry 放入当前进程环境；产品仍不会复制或持久化 OpenCode 的全局认证文件。

### 5.3 填入 target、endpoint 与真实 opencode.exe

`INTRANET_MODEL_ENDPOINT_HOST` 不能从 `$Model` 或 model ID 猜测。它只接受以下权威来源：

- provider 官方 API base URL；
- 组织针对该 provider **默认 endpoint** 的 egress 登记。

该 guided contract 固定 `gatewayUrlRef=null`，runtime 使用产品私有 `OPENCODE_CONFIG`，project config 在该 runtime 中禁止读取。客户 OpenCode 配置中的 custom baseURL 不会进入该 runtime，所以不能据此声称 custom endpoint 已生效。custom baseURL 或 custom gateway 若是所选 provider 的依赖，该 guided path 必须停止，不能声称 `READY`。

当前只支持 provider 默认 API endpoint。不要搜索、读取或合并客户 OpenCode 配置，也不要把 resolved config 打到终端；无法从上述权威来源确认默认 API base URL 时必须停止。

`opencode-go/<model-id>` 不等于 endpoint hostname，model ID 不能决定网络目的地。截至本候选
文档编写日 `2026-08-04`，OpenCode 官方 [`Docs → Go`](https://opencode.ai/docs/go/)
列出的 endpoint hostname 是 `opencode.ai`；这是时效性文档参考，每次 onboarding 都要
重新复核官方文档。
`opencode.ai` 不是 runtime 硬编码真值，也不得用这个说明跳过组织 egress 审核；若官方文档
或组织默认 endpoint 记录已变化，以当次权威来源为准。

```powershell
$env:INTRANET_TARGET_BASE_URL = $TargetBaseUrl

if ($TargetClass -eq "reviewed-intranet") {
  $TargetHostApproval = "exact:$($TargetUri.Host.ToLowerInvariant())"
  $UseSuffixApproval = (Read-Host "组织是否明确批准整个 DNS 命名域？通常输入 no；仅有书面批准时输入 yes").Trim().ToLowerInvariant()
  if (@("yes", "no") -notcontains $UseSuffixApproval) { throw "必须明确输入 yes 或 no" }
  if ($UseSuffixApproval -eq "yes") {
    $ApprovedDnsSuffix = Read-Host "输入组织明确批准的完整 dns suffix（不带前导点）"
    $TargetHostApproval = "suffix:$($ApprovedDnsSuffix.Trim().ToLowerInvariant())"
  }

  $ApprovalSeparator = $TargetHostApproval.IndexOf(':')
  if ($ApprovalSeparator -lt 1) { throw "target host approval 格式无效" }
  $ApprovalMode = $TargetHostApproval.Substring(0, $ApprovalSeparator)
  $ApprovalValue = $TargetHostApproval.Substring($ApprovalSeparator + 1).Trim().ToLowerInvariant().Trim('[', ']')
  if (@("exact", "suffix") -notcontains $ApprovalMode -or [string]::IsNullOrWhiteSpace($ApprovalValue)) { throw "只接受 exact:<hostname> 或 suffix:<dns-suffix>" }

  $NormalizedTargetHost = $TargetUri.Host.ToLowerInvariant().Trim('[', ']')
  if ($ApprovalMode -eq "exact" -and $ApprovalValue -ne $NormalizedTargetHost) { throw "exact approval 必须等于当前 SUT hostname" }
  if ($ApprovalMode -eq "suffix") {
    $ParsedApprovalIp = $null
    if ([Net.IPAddress]::TryParse($ApprovalValue, [ref]$ParsedApprovalIp) -or -not $ApprovalValue.Contains('.')) { throw "suffix approval 必须是 DNS suffix" }
    foreach ($Label in $ApprovalValue.Split('.')) {
      if ($Label -notmatch '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$') { throw "suffix approval 含无效 DNS label" }
    }
    if ($NormalizedTargetHost -ne $ApprovalValue -and -not $NormalizedTargetHost.EndsWith(".$ApprovalValue")) { throw "SUT hostname 超出获批 dns suffix" }
  }
  $ExpectedTargetHostApproval = $TargetHostApproval
  $env:INTRANET_TARGET_HOST_APPROVAL = $TargetHostApproval
  Remove-Variable TargetHostApproval, ApprovalSeparator, ApprovalMode, ApprovalValue, NormalizedTargetHost
} elseif ($TargetClass -eq "neutral-loopback") {
  $ExpectedTargetHostApproval = $null
  Remove-Item Env:INTRANET_TARGET_HOST_APPROVAL -ErrorAction SilentlyContinue
}

$AuthoritativeEndpointBaseUrl = Read-Host "粘贴 provider 官方 API base URL，或组织对该默认 endpoint 的 egress 登记 base URL"

if ([string]::IsNullOrWhiteSpace($AuthoritativeEndpointBaseUrl)) { throw "无法从权威来源确认 base URL；停止" }
try { $EndpointUri = [Uri]$AuthoritativeEndpointBaseUrl } catch { throw "权威 base URL 不是有效 URI" }
if (-not $EndpointUri.IsAbsoluteUri -or @("http", "https") -notcontains $EndpointUri.Scheme) { throw "权威 base URL 只支持 http/https" }
if ($EndpointUri.UserInfo -or $EndpointUri.Query -or $EndpointUri.Fragment) { throw "权威 base URL 不得含 userinfo、query 或 fragment" }
$ModelEndpointHost = $EndpointUri.Host.ToLowerInvariant()
if ([string]::IsNullOrWhiteSpace($ModelEndpointHost) -or $ModelEndpointHost -match '[\s/:?#@\[\]]') { throw "endpoint 环境值只能是 hostname，不含 scheme、path 或 port" }
$ExpectedModelEndpointHost = $ModelEndpointHost
$env:INTRANET_MODEL_ENDPOINT_HOST = $ModelEndpointHost
Remove-Variable AuthoritativeEndpointBaseUrl, EndpointUri, ModelEndpointHost

$OpenCodeCmd = (Get-Command opencode.cmd -ErrorAction Stop).Source
$OpenCodeExe = Join-Path (Split-Path -Parent $OpenCodeCmd) "node_modules\opencode-ai\bin\opencode.exe"
if (-not (Test-Path -LiteralPath $OpenCodeExe -PathType Leaf)) { throw "标准 npm OpenCode 安装中未找到 opencode.exe" }
$env:OPENCODE_CLI_PATH = [IO.Path]::GetFullPath($OpenCodeExe)
```

真实 SUT URL 仅通过当前进程的 `INTRANET_TARGET_BASE_URL` 注入，不得写入 artifact、policy 或 plan。
普通客户的 `reviewed-intranet` 默认使用 `exact:<hostname>`。只有组织明确批准整个命名域时，才改用 `suffix:<dns-suffix>`；格式校验不能代替这项授权。`neutral-loopback` 不设置也不需要 `INTRANET_TARGET_HOST_APPROVAL`。

`INTRANET_TARGET_HOST_APPROVAL` 的值仅存在受控进程环境，不得写入 policy、plan、profile 或 receipt。针对该 approval，receipt 只记录 mode 与 HMAC binding，不记录 hostname/suffix 原值；seal 和 runtime 不做 DNS 解析或 network 探测，只比较受审规则并复验 HMAC。
模型 endpoint 的完整 base URL 也不进入 runtime config、plan 或命令行；只把校验后的 hostname 放入当前进程环境。上述流程不读取或输出认证内容，也不打印所选 OpenCode 配置。

`OPENCODE_CLI_PATH` 必须是能被 Node 直接 spawn 的原生 `opencode.exe`，不能填写 `.ps1` 或 `.cmd` shim。`INTRANET_GENERATION_PROFILE_PATH` 也是 runtime config 声明的环境引用，但要在 seal 返回成品 profile 后再设置。若 `$Init["REQUIRED_ENVIRONMENT_REFERENCES"]` 还列出经部署方审核的代理、CA 或 gateway 引用，也必须在当前受控进程环境逐一提供；值不得写入 runtime JSON。

## 6. 审阅 policy、plan 和精确 REVIEW_DIGEST

先检查生成的 `MODEL_ENDPOINT_POLICY_PATH` 及其 SHA-256，再检查 `GENERATION_PLAN_PATH`。两份文件都不得出现真实认证内容：

```powershell
$PolicyPath = $Init["MODEL_ENDPOINT_POLICY_PATH"]
$PlanPath = $Init["GENERATION_PLAN_PATH"]
$ReviewDigest = $Init["REVIEW_DIGEST"]

$ObservedPolicySha = (Get-FileHash -Algorithm SHA256 -LiteralPath $PolicyPath).Hash.ToLowerInvariant()
if ($ObservedPolicySha -ne $Init["MODEL_ENDPOINT_POLICY_SHA256"]) { throw "endpoint policy 摘要漂移" }
Get-Content -LiteralPath $PolicyPath -Encoding utf8

if ($TargetClass -eq "reviewed-intranet") {
  $NetworkPolicyPath = $Init["NETWORK_POLICY_PATH"]
  $ObservedNetworkPolicySha = (Get-FileHash -Algorithm SHA256 -LiteralPath $NetworkPolicyPath).Hash.ToLowerInvariant()
  if ($ObservedNetworkPolicySha -ne $Init["NETWORK_POLICY_SHA256"]) { throw "target network policy 摘要漂移" }
  Get-Content -LiteralPath $NetworkPolicyPath -Encoding utf8
}
Get-Content -LiteralPath $PlanPath -Encoding utf8
```

`reviewed-intranet` 客户必须确认 network policy 的 target class/ref、`baseUrlRef=INTRANET_TARGET_BASE_URL`、`hostnameApproval.reference=INTRANET_TARGET_HOST_APPROVAL`、accepted forms、`dnsResolution=not-performed`、`operator-approved-host-rule-at-seal-and-runtime` 和 `hmac-sha256-at-seal`，且其实际 bytes 的 SHA-256 等于 `NETWORK_POLICY_SHA256`。真实 URL 和 approval rule 原值都不应出现在该文件。`neutral-loopback` 不生成也不要求 network policy。上述 `GENERATION_PLAN_PATH` 必须由客户完成检查，不能只接受命令返回的摘要。

人工逐字段确认 provider、model、project、target class、endpoint policy、固定 release/toolchain/seed 和所有环境引用。参数 `ConfirmReviewDigest` 的值必须是刚刚审阅的精确 `REVIEW_DIGEST`；不要重算、缩写或手改它，随后才运行 `generation-seal`：

```powershell
$GenerationSealRoot = Join-Path $CustomerConfigRoot "sealed-profile"
$SealOutput = powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" generation-seal -InstallRoot $InstallRoot -PlanFile $PlanPath -ConfirmReviewDigest $ReviewDigest -OutputRoot $GenerationSealRoot
if ($LASTEXITCODE -ne 0) { throw "generation-seal 失败" }
$Seal = @{}
foreach ($Line in $SealOutput) {
  if ($Line -match '^([A-Z0-9_]+)=(.*)$') { $Seal[$Matches[1]] = $Matches[2] }
}
$GenerationProfilePath = $Seal["GENERATION_PROFILE_PATH"]
if ([string]::IsNullOrWhiteSpace($GenerationProfilePath)) { throw "generation-seal 未返回 GENERATION_PROFILE_PATH" }
$env:INTRANET_GENERATION_PROFILE_PATH = $GenerationProfilePath
```

`$GenerationSealRoot` 与 generation-init 使用的 `$GenerationRoot` 是两个互不包含的同级目录；不要复用 init/plan 根，也不要把 seal 输出放进 payload 或安装根。

`generation-seal` 仍是纯本地、model-off 操作：它不调用 OpenCode/模型，只生成 `intranet-execution-isolation-contract-attestation.v1` 本地 reviewed contract。对于 `reviewed-intranet`，seal 会读取进程环境中的实际 URL 与 approval rule，执行 `operator-approved-host-rule-at-seal-and-runtime` 比较并以 HMAC 绑定值；URL/rule 原值不进入 profile、receipt 或 attestation。随后在同一环境复验：

```powershell
powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" generation-verify -InstallRoot $InstallRoot -ProfileFile $GenerationProfilePath
if ($LASTEXITCODE -ne 0) { throw "generation-verify 失败" }
```

成功必须显示 `GENERATION_VERIFICATION_MODE=local-schema-digest-hmac-binding-anti-drift` 和 `OS_VERIFICATION_EXECUTED=false`。这不是 OS 强制证明；普通流程不运行 OS canary。

## 7. configure、Platform doctor、verify 与 start

现在才使用 `generation-init` 返回的 runtime config。按顺序执行：

```powershell
$RuntimeConfigPath = $Init["RUNTIME_CONFIG_PATH"]
powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" configure -InstallRoot $InstallRoot -ConfigFile $RuntimeConfigPath
if ($LASTEXITCODE -ne 0) { throw "configure 失败" }

powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" doctor -InstallRoot $InstallRoot -Scope Platform
if ($LASTEXITCODE -ne 0) { throw "Platform doctor 失败" }

powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" verify -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "verify 失败" }

$StartOutput = powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" start -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "start 失败" }
$StartOutput
```

install、generation-init、generation-seal、generation-verify、configure、Platform doctor、verify、start 和首次打开页面都保持 model-off。成功启动后在本机浏览器打开 `http://127.0.0.1:<CONFIGURED_PORT>/intranet`；模板端口为 `4318`，但应以 start 输出为准。

`start` 会按 runtime config 的环境引用白名单检查当前启动进程快照。若它返回缺失引用，必须在
执行这条 `start` 的同一个 PowerShell 会话重新注入所列引用，再重试；不要把变量实际值写入
命令行、日志或配置文件。OpenCode executable bytes 在兼容检查后发生变化时，已有诊断证据
按防漂移规则失效，必须停止服务、重新启动并重新运行兼容性检测，而不是永久降级版本。

## 8. 在 UI 中由用户接力首次 Generation

页面会显示 profile 是否已传入服务、实际 OpenCode 版本和 executable 路径，以及“兼容”、
“需要重新验证”或“不兼容”。未就绪时还会列出缺失能力和下一步；“刷新状态”只重新读取
本机 readiness，不调用 OpenCode/模型。点击任何可能产生外部副作用的动作前，先在当前受控 PowerShell 会话
复验本人设置的环境值，以及第 6 节已经人工审阅的 policy/digest 是否漂移；
下面的代码不打印这些值：

```powershell
if ($env:INTRANET_MODEL_ENDPOINT_HOST -cne $ExpectedModelEndpointHost) { throw "当前会话的 model endpoint host 已漂移" }
if ($TargetClass -eq "reviewed-intranet") {
  if ($env:INTRANET_TARGET_HOST_APPROVAL -cne $ExpectedTargetHostApproval) { throw "当前会话的 target host approval 已漂移" }
} elseif (Test-Path Env:INTRANET_TARGET_HOST_APPROVAL) {
  throw "neutral-loopback 当前会话不应设置 target host approval"
}

$CurrentEndpointPolicySha = (Get-FileHash -Algorithm SHA256 -LiteralPath $PolicyPath).Hash.ToLowerInvariant()
if ($CurrentEndpointPolicySha -ne $Init["MODEL_ENDPOINT_POLICY_SHA256"]) { throw "已审 model endpoint policy 摘要漂移" }
if ($TargetClass -eq "reviewed-intranet") {
  $CurrentNetworkPolicySha = (Get-FileHash -Algorithm SHA256 -LiteralPath $NetworkPolicyPath).Hash.ToLowerInvariant()
  if ($CurrentNetworkPolicySha -ne $Init["NETWORK_POLICY_SHA256"]) { throw "已审 target network policy 摘要漂移" }
}
$CurrentPlan = Get-Content -LiteralPath $PlanPath -Encoding utf8 -Raw | ConvertFrom-Json
if ([string]$CurrentPlan.reviewDigest -ne $ReviewDigest -or $ReviewDigest -ne $Init["REVIEW_DIGEST"]) { throw "已审 Generation plan 摘要漂移" }
Remove-Variable CurrentEndpointPolicySha, CurrentNetworkPolicySha, CurrentPlan -ErrorAction SilentlyContinue
```

敏感 endpoint host、target host approval 和 network policy 继续由当前受控会话与已审文件承担，不属于 UI 可见字段合同。费用和网络授权也由用户按组织流程确认。

页面底部“本机边界”提供独立的“被测系统 URL”入口。`neutral-loopback` 可以在页面修改本机
loopback URL，但只对当前服务会话生效，不写回已封存 profile、instance 配置或客户环境；
这项更新不调用 OpenCode/模型。修改会让旧的 Generation 预检失效，保存后必须重新运行
Generation 预检。服务重启后仍以受控启动进程中的 sealed target 值为初始值。
`reviewed-intranet` 不能在页面直接修改；它需要重新完成部署审核、`generation-seal`、
`generation-verify`、`configure` 与受控重启，UI 会保持禁用并提示重新封存。

“数据集”默认使用表单模式：逐条维护记录，逐字段选择 `string`、`number`、`boolean`、
`null`、`object` 或 `array`，对象和数组字段只在自己的值输入框中使用 JSON。需要整体复制或
审阅时再切换“高级 JSON”；两种模式保留相同的值类型。保存或更新数据集不会自动绑定或
改绑任务，回到任务区明确选择并绑定所需版本，避免编辑数据时悄悄改变已有任务。

随后在“任务”中填写标题和一个可独立验证的完整场景；如需数据，再保存并绑定数据集版本，然后由用户接力：

1. 在页面只核对实际显示的 provider/model/toolchain 身份；
2. 确认警告后点击“运行 Generation 预检（将调用 OpenCode/模型）”；
3. 预检 ready 后再点击“生成候选脚本”；
4. 审阅 Planner 计划、Playwright spec、文件清单、provenance 与差异；
5. 明确批准后，才把候选设为当前脚本并进入确定性执行。

页面中这个显式 Generation 预检是整条客户旅程第一次**可能调用 OpenCode/模型并访问获批模型 endpoint** 的动作；是否执行由用户决定。本文前面的命令不会替用户做真实模型调用。候选生成不产生正式 Run；正式执行只消费人工批准且冻结的脚本，也不调用 OpenCode、模型或 MCP。
从这个动作开始由用户接力完成真实产品体验；自动安装验证到此不会替客户触发外部副作用。

## 9. 停止、备份与恢复

```powershell
powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" stop -InstallRoot $InstallRoot
```

备份、恢复和程序回滚前必须先受控停止。命令、receipt 保留要求和失败处置见 [备份、恢复与程序回滚](RECOVERY.zh-CN.md)。不要手工编辑 current pointer、release tree、配置 receipt 或 backup。

## 10. 证据边界

本机启动成功只证明这台机器绑定的 release 和配置通过本地校验。它不等于所有 OpenCode provider/model、外部 target、共享部署或其它机器已经验收。`opencode auth list`/`opencode models` 只是候选发现；真实互操作只有用户明确触发页面 Generation 预检后才能得到客户侧结果。
