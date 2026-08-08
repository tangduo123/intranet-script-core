# 首次使用：从用例到 Playwright 脚本

适用环境：Windows x64、Windows PowerShell 5.1、本机单用户。整个首次流程不要求被测
系统 URL；服务启动后再在页面设置，因此同一套产品可以用于不同平台。

## 1. 下载并核验

在同一个 GitHub Release 下载三个文件。它们的 `<VERSION>` 必须完全相同：

- `intranet-script-core-<VERSION>.zip`
- `intranet-script-core-<VERSION>.zip.sha256`
- `intranet-script-core-<VERSION>.build-receipt.json`

不要下载 GitHub 自动生成的 Source code 压缩包。将三个文件放入同一目录，替换下面两个
占位值，然后在 Windows PowerShell 5.1 执行：

```powershell
$DownloadRoot = "<下载目录绝对路径>"
$AssetPrefix = "intranet-script-core-<VERSION>"
$ZipPath = Join-Path $DownloadRoot ($AssetPrefix + ".zip")
$ShaPath = Join-Path $DownloadRoot ($AssetPrefix + ".zip.sha256")
$ReceiptPath = Join-Path $DownloadRoot ($AssetPrefix + ".build-receipt.json")

foreach ($Path in @($ZipPath, $ShaPath, $ReceiptPath)) {
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw "缺少 Release 文件：$Path" }
}
$ActualSha = (Get-FileHash -Algorithm SHA256 -LiteralPath $ZipPath).Hash.ToLowerInvariant()
$ExpectedSha = ((Get-Content -LiteralPath $ShaPath -Encoding ascii -Raw).Trim() -split '\s+')[0].ToLowerInvariant()
$BuildReceipt = Get-Content -LiteralPath $ReceiptPath -Encoding utf8 -Raw | ConvertFrom-Json
if ($ActualSha -ne $ExpectedSha) { throw "ZIP SHA-256 与 .sha256 不一致" }
if ($ActualSha -ne ([string]$BuildReceipt.archiveSha256).ToLowerInvariant()) { throw "ZIP SHA-256 与 build receipt 不一致" }
if ([IO.Path]::GetFileName($ZipPath) -cne [string]$BuildReceipt.archiveName) { throw "ZIP 文件名与 build receipt 不一致" }
```

任一检查失败都停止，不要解包或修补文件。

## 2. 解包并安装

继续在同一个 PowerShell 窗口执行。`$PayloadRoot` 必须尚不存在；`$InstallRoot` 必须是
另一个新的绝对目录，两者不能互相包含。

```powershell
$PayloadRoot = "<全新解包目录绝对路径>"
$InstallRoot = "<安装目录绝对路径>"
if (Test-Path -LiteralPath $PayloadRoot) { throw "PayloadRoot 必须是尚不存在的目录" }
New-Item -ItemType Directory -Path $PayloadRoot | Out-Null

tar.exe -xf $ZipPath -C $PayloadRoot
if ($LASTEXITCODE -ne 0) { throw "解包失败；删除这个未完成目录后重新开始" }
if (-not (Test-Path -LiteralPath "$PayloadRoot\release\AIAutoTest.ps1" -PathType Leaf)) {
  throw "解包结果缺少 release\AIAutoTest.ps1"
}

powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" install -PayloadRoot $PayloadRoot -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "install 失败" }
powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" setup -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "setup 失败" }
```

`install`、`setup` 都不会调用 OpenCode 或模型。成功命令的退出码为 `0`，stdout 首行是
`INTRANET_LIFECYCLE=PASS` 或
`INTRANET_LIFECYCLE=NOOP`。其它结果都按失败处理。

## 3. 确认 OpenCode、选择模型并启动

OpenCode 不在产品 ZIP 中，产品会从 `PATH` 自动发现它：

```powershell
Get-Command opencode -ErrorAction Stop
opencode auth list
opencode models
```

- 找不到命令：在产品之外安装 OpenCode，或把原生可执行文件目录加入 `PATH`，然后重新
  启动服务。
- 尚未登录：运行 `opencode auth login`，完成后再运行 `opencode auth list` 确认状态。
- 选定模型不可用：从 `opencode models` 的结果选择用户可用的模型，再按下文更新必需变量。
- 不要把认证文件交给产品。产品和自动化操作者不得定位、读取或打印 `auth.json`。

要让 OpenCode 作为 Playwright 脚本生成宿主，从 `opencode models` 的结果选择该用户自己的
`provider/model`。`OPENCODE_MODEL=<provider/model>` 是必需配置；在即将启动服务的同一个
PowerShell 会话中设置：

```powershell
$env:OPENCODE_MODEL = "<provider/model>"
```

`OPENCODE_VARIANT` 是可选项，仅当用户当前的 CLI、provider 和模型支持相应 variant 时再
设置 `$env:OPENCODE_VARIANT = "<variant>"`。变量中不得放 token、cookie 或其他 secret。
产品会显式透传选择，并让 OpenCode 自己从所需宿主目录读取认证存储；产品不会读取、复制、
记录或打印其中的认证文件。

产品不以 `opencode --version` 判断是否可用，也不声称兼容每个旧版本；doctor 会验证正式
生成需要的命令、参数和 JSON 输出能力。缺少能力时按页面提示排查，必要时升级 OpenCode。

完成选择后，在保留上述环境变量的同一个 PowerShell 会话启动产品：

```powershell
powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" start -InstallRoot $InstallRoot
if ($LASTEXITCODE -ne 0) { throw "start 失败" }
```

`start` 不调用模型；成功时退出码为 `0`，stdout 首行是 `INTRANET_LIFECYCLE=PASS` 或
`INTRANET_LIFECYCLE=NOOP`。新启动还应输出 `OPENCODE_MODEL_CONFIGURED=true`；该布尔值不会
暴露所选模型。

若模型因当前出口地区不可用，先阅读[设置中的模型代理](CONFIGURATION.zh-CN.md)。宿主代理
默认关闭，必须由安装方显式授权；不要因地区或代理错误重复登录，也不要把代理 URL 或凭据
写入配置或诊断。该授权只影响 OpenCode，不改变 Playwright 访问被测系统的网络路径。

这些检查不发送生成请求。

## 4. 生成脚本

1. 打开 `http://127.0.0.1:4318/intranet`。
2. 进入“设置”，填写被测系统 URL 并保存。被测系统 URL 可以在页面随时修改且无需重新安装；初始化不绑定任何被测平台。服务接受后，当前浏览器会记住该地址，即使随后的模型预检失败也不丢失；保存 URL 不调用模型。
3. 回到“生成脚本”，填写用例名称、操作步骤和预期结果；测试数据是可选项。少量字段可直接
   使用友好表单；需要多组数据时切换到“高级 JSON”，填写 `{"records":[...]}`。高级模式也
   兼容普通 JSON 对象，并将它作为一条名为 `default` 的已启用记录。每条已启用记录生成一个
   Playwright 测试，未启用记录会跳过。
4. 点击“生成 Playwright 脚本”。只有用户点击“生成 Playwright 脚本”才会调用 OpenCode
   或模型。
5. 在结果区检查生成的 spec，点击“复制”；也可以点击“下载”保存到本机。

修改 URL 后，下一次生成使用新地址。已有脚本不会被静默改写。

生成遵循 Playwright 官方的 Planner → Generator → Healer 流程，不改写三种角色的职责。
Healer 完成后，产品会再运行一次生成的 spec，并使用 Playwright 官方 JSON reporter 收集
最终结果。只有这次新鲜验证通过才会显示可复制、可下载的脚本；MCP 阶段是否产生
`test-results/.last-run.json` 都不是产品最终放行依据。

点击生成时，本机 doctor 状态必须仍然新鲜；生成一旦开始，不会仅因 doctor 回执在长流程中
到期而失败。

## 生成失败时查看哪里

先看生成错误区，它会说明失败发生在哪个阶段并显示可安全复制的诊断引用；“设置”中也能
查看最近一次诊断引用。需要进一步核对时，仅在本机查询：

```text
GET /api/intranet/governance
```

默认端口下即 `http://127.0.0.1:4318/api/intranet/governance`；使用自定义端口时替换端口。
该接口返回经过筛选的治理记录，不是模型输出或 stdout 的明文日志。不要为排错手工编辑安装
根内的实例状态，也不要向他人分享认证信息、密钥、原始测试数据或包含这些内容的截图。

## 常见问题

- 页面打不开：确认当前会话已设置 `OPENCODE_MODEL` 后运行 `start`，并确认没有其它程序占用
  `4318`；自定义端口可运行
  `setup -InstallRoot $InstallRoot -Port <PORT>`，然后打开对应 loopback 地址。
- 页面提示未找到 OpenCode：修复 `PATH` 后重启服务，再点击生成。
- 页面提示未登录：由用户运行 `opencode auth login`，不要粘贴认证文件内容。
- 页面提示地区不可用或代理失败：不要重复登录；由安装方检查出口地区与显式授权的模型代理。
- 生成失败：用例内容仍会保留；先记录页面的安全诊断引用，按阶段提示修复后再次点击生成。

日常停止、校验和诊断见[日常运维](OPERATIONS.zh-CN.md)；备份、恢复和程序回滚见
[恢复指南](RECOVERY.zh-CN.md)。
