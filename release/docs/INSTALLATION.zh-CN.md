# 安装与升级

本产品的目标很简单：输入用例，由 OpenCode 驱动 Playwright 生成自动化脚本。安装只准备
本机服务，不绑定被测系统、不选择模型，也不调用模型。

普通用户请先看[首次使用](USER-GUIDE.zh-CN.md)，其中包含 Release 资产校验和可复制命令。

## 前置条件

- Windows 10 build 14393 或 Windows Server 2016 及以上版本（x64）；
- Windows PowerShell 5.1；
- 三个来自同一 GitHub Release 的自定义资产：ZIP、`.zip.sha256`、
  `.build-receipt.json`；
- 两个互不包含的全新绝对目录：解包目录和安装目录；
- 需要生成脚本时，OpenCode 已在产品之外安装并可从 `PATH` 找到。

不要使用 GitHub 自动生成的 Source code 压缩包，不要运行 `npm install`，不要修改 ZIP
解包内容来补缺文件。先验证 ZIP 的 SHA-256 同时匹配 `.zip.sha256` 和 build receipt，
再解包。

## 全新安装

从已校验并解包的目录运行：

```powershell
$PayloadRoot = "<解包目录绝对路径>"
$InstallRoot = "<全新安装目录绝对路径>"

powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" install -PayloadRoot $PayloadRoot -InstallRoot $InstallRoot
powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" setup -InstallRoot $InstallRoot
$env:OPENCODE_MODEL = "<provider/model>" # 先用 opencode models 选择并替换占位符
powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" start -InstallRoot $InstallRoot
```

`install` 将校验过的 Release 放入内容寻址安装目录；`setup` 写入最小本机配置；设置
`OPENCODE_MODEL` 后，`start` 只启动 loopback 服务。三条 lifecycle 命令都必须返回退出码
`0`，且 stdout 首行必须是
`INTRANET_LIFECYCLE=PASS` 或 `INTRANET_LIFECYCLE=NOOP`。

默认页面是 `http://127.0.0.1:4318/intranet`。需要其它本机端口时，在启动前运行：

```powershell
powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" setup -InstallRoot $InstallRoot -Port <PORT>
```

setup 只接收安装目录和可选本机端口。被测系统 URL 在页面“设置”中添加并可随时修改。
setup 生成的 v4 配置默认不继承宿主代理；模型出口确需代理时，按[设置](CONFIGURATION.zh-CN.md)
由安装方显式授权，不能把代理 URL 或凭据写进配置文件。

## OpenCode

产品自动从 `PATH` 发现 OpenCode，不安装也不升级它。产品不使用 `opencode --version`
作为准入条件，也不声称字面上支持每个旧版本；它验证实际命令、参数与 JSON 输出能力。
能力不足时可以建议升级 OpenCode，但不会仅因版本字符串不同而拒绝。找不到命令时，由
用户在产品之外安装 OpenCode，或将原生可执行文件目录加入 `PATH`。由用户运行：

```powershell
opencode auth login
opencode auth list
opencode models
```

`auth list` 只让用户确认自己的登录状态；`models` 用于选择该用户可用的
`provider/model`。安装与 setup 不替用户选择。simple Generation 要求在启动服务前设置
`OPENCODE_MODEL=<provider/model>`；`OPENCODE_VARIANT` 是可选项，仅当用户的 CLI、provider
和模型支持该 variant 时设置。这两个变量只承载选择标识，不得放入 token 或其他 secret。

`start` 成功输出包含 `OPENCODE_MODEL_CONFIGURED=true|false|unknown`。新启动应为 `true`；
`false` 表示这次启动会话没有提供模型，`unknown` 只用于兼容读取缺少该布尔字段的旧状态。
该输出不调用模型，也不暴露具体 provider/model。

产品和自动化操作者不得查找、读取、复制或打印 `auth.json`，也不得要求用户粘贴该文件
内容。产品只允许 OpenCode 自己通过宿主目录读取其认证存储。

## 升级

升级不是首次使用的一部分。先下载并核验新 Release 的三个匹配资产，然后执行：

1. `stop` 停止当前服务；
2. `backup` 备份当前实例；
3. 用新解包目录对同一 `$InstallRoot` 运行 `install`；
4. 运行 `setup` 绑定当前最小配置；
5. 运行 `verify`，在当前会话设置用户选择的 `OPENCODE_MODEL`，再运行 `start`；
6. 打开页面，确认原有用例和脚本，再按需设置被测系统 URL。

```powershell
powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" stop -InstallRoot $InstallRoot
powershell.exe -NoProfile -NonInteractive -File "$PayloadRoot\release\AIAutoTest.ps1" backup -InstallRoot $InstallRoot -BackupRoot "<备份根绝对路径>"
powershell.exe -NoProfile -NonInteractive -File "$NewPayloadRoot\release\AIAutoTest.ps1" install -PayloadRoot $NewPayloadRoot -InstallRoot $InstallRoot
powershell.exe -NoProfile -NonInteractive -File "$NewPayloadRoot\release\AIAutoTest.ps1" setup -InstallRoot $InstallRoot
powershell.exe -NoProfile -NonInteractive -File "$NewPayloadRoot\release\AIAutoTest.ps1" verify -InstallRoot $InstallRoot
$env:OPENCODE_MODEL = "<provider/model>" # 先用 opencode models 选择并替换占位符
powershell.exe -NoProfile -NonInteractive -File "$NewPayloadRoot\release\AIAutoTest.ps1" start -InstallRoot $InstallRoot
```

保留 `backup` 返回的完整路径和标识。升级失败时不要手工编辑 release pointer 或实例文件，
按[备份、恢复与回滚](RECOVERY.zh-CN.md)处理。

### 升级失败后的回滚恢复

升级前把 `backup` 返回的 `BACKUP_ID`、`BACKUP_PATH`、`BACKUP_RECEIPT_PATH`，以及
当时 `verify` 返回的 `RELEASE_DIGEST` 作为一组恢复证据保存；其中 `BACKUP_ID` 是备份
内容摘要。恢复完成前不要移动、重命名或删除该备份。

先使用新 payload 解包目录中的 dispatcher 运行 `stop`；服务本来已停止时，受验证的
no-op 也可继续。之后，`rollback` 只切换已验证的 release pointer，不构成可启动恢复。
新版本的 `setup` 已写入新配置 schema 和绑定新 release digest 的 receipt；裸回旧
pointer 后不得运行 `setup` 或 `start`。继续使用同一个 dispatcher，唯一顺序是
`stop → rollback → restore → verify → doctor → start`：

```powershell
$RecoveryDispatcher = "$NewPayloadRoot\release\AIAutoTest.ps1"
$PreviousReleaseDigest = "<升级前保存的 RELEASE_DIGEST>"
$PreUpgradeBackupPath = "<升级前保存的 BACKUP_PATH>"

powershell.exe -NoProfile -NonInteractive -File $RecoveryDispatcher stop -InstallRoot $InstallRoot
powershell.exe -NoProfile -NonInteractive -File $RecoveryDispatcher rollback -InstallRoot $InstallRoot -ReleaseId $PreviousReleaseDigest
powershell.exe -NoProfile -NonInteractive -File $RecoveryDispatcher restore -InstallRoot $InstallRoot -BackupPath $PreUpgradeBackupPath
powershell.exe -NoProfile -NonInteractive -File $RecoveryDispatcher verify -InstallRoot $InstallRoot
powershell.exe -NoProfile -NonInteractive -File $RecoveryDispatcher doctor -InstallRoot $InstallRoot -Scope Platform
$env:OPENCODE_MODEL = "<provider/model>" # 恢复部署方自己的选择，不从 Release 猜测
powershell.exe -NoProfile -NonInteractive -File $RecoveryDispatcher start -InstallRoot $InstallRoot
```

确认 `restore` 返回的 `BACKUP_ID` 与 `BACKUP_PATH` 等于升级前保存值，并保存
`ROLLBACK_RECEIPT_PATH` 与 `RESTORE_RECEIPT_PATH`。任一步失败都停止操作并保留现场；
该流程不会执行自动回滚，也不得把单独一次成功的 `rollback` 当成服务已恢复。

## 安装边界

- lifecycle 命令不下载依赖；
- 安装、setup、verify、start 和打开页面都不会调用 OpenCode 或模型；
- 只有用户在页面点击“生成 Playwright 脚本”才可能调用 OpenCode；
- 控制服务固定监听 loopback，不得暴露为共享服务；
- 被测系统 URL 属于当前项目/服务会话设置，不属于安装身份。
- 经显式授权的模型代理只进入 OpenCode；Playwright/SUT 不继承宿主模型代理。
