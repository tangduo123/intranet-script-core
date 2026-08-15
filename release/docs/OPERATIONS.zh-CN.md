# 日常运维

首次使用依次执行 `install → setup → 设置 OPENCODE_MODEL → start`。以下命令用于已经安装
后的日常维护，均通过解包目录中的 `release/AIAutoTest.ps1` 调用。

## 启动与停止

```powershell
$env:OPENCODE_MODEL = "<provider/model>" # 先用 opencode models 选择并替换占位符
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" start -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" stop -InstallRoot "<INSTALL_ROOT>"
```

`OPENCODE_VARIANT` 是可选项，仅当用户当前的 CLI、provider 和模型支持时设置。产品不保存
这些选择；从新的 PowerShell 会话启动时应重新提供必需的 `OPENCODE_MODEL`。

服务只监听本机 loopback。默认页面为 `http://127.0.0.1:4318/intranet`。不要将它代理、
转发或绑定为共享服务。

## 校验与诊断

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" verify -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" doctor -InstallRoot "<INSTALL_ROOT>" -Scope Platform
```

`verify` 检查安装内容与当前指针；`doctor` 检查本机服务能否启动。两者都不会调用
OpenCode、模型或被测系统。生成问题优先按页面“设置”中的短提示处理：

- 未找到 OpenCode：修复 `PATH` 并重启服务；
- 未登录：由用户运行 `opencode auth login`，再运行 `opencode auth list`；
- 模型未配置或不适用：运行 `opencode models`，把选中的 `provider/model` 写入必需的
  `OPENCODE_MODEL`，再重启服务；
- 地区不可用：不要重复登录；确认当前模型是否支持本机出口地区，或由安装方按设置指南显式
  授权模型代理；
- 代理失败：检查这次启动会话中已授权代理是否可达。不要把代理 URL 或凭据复制到诊断中；
- 网络超时：检查模型网络与已授权代理后重试，不能据此判断认证已经失效；
- 参数不支持：若 OpenCode 返回 `unknown option`，先确认当前 CLI 的参数能力；错误来自可选
  variant 时，删除 `OPENCODE_VARIANT` 并重启，不能通过删掉必需的模型选择来绕过；
- capability 不足：若缺少所需的命令、参数或 JSON 能力，保留页面的安全诊断引用，直接用
  用户自己的 CLI 核对公开命令；可以建议升级 OpenCode 或使用具备这些能力的发行版本；
- URL 无效：在页面修改被测系统 URL；
- 用例或生成错误：草稿会保留，修复后再次点击生成。

角色工具错误会在相应角色结束后立即审计。除受控的 Generator browser-assertion provisional
路径外，错误会在下游角色启动前停止；该 provisional 路径也只有在完整 checkpoint、Healer
零 debug/edit/change 和最终独立 Playwright JSON 验证共同通过时才能交付。页面与
`GET /api/intranet/governance` 中的 `role`、`eventIndex`、`toolClass`、`errorClass`、
`roleAttempt`、`recoveryAttempted` 可用于判断失败阶段和是否已用完一次隔离恢复；这些字段
都是脱敏枚举或计数，不应尝试从中恢复 URL、selector、工具输入输出或模型错误原文。

强制结束服务后，下一次 `start` 会在 PID 已死且配置端口没有同身份健康实例时安全恢复遗留
PID 文件。若 PID 仍活、文件身份不安全或端口身份有歧义，命令仍返回恢复错误；不要手工
删除 PID 或 lifecycle state。

产品不使用 `opencode --version` 作为准入条件，也不声称字面上支持所有旧版本；准入依据是
实际命令、参数与 JSON 输出能力。不得读取或打印 `auth.json` 来诊断登录。不要把内部配置、
用户用例或生成脚本粘贴到公开日志。

## 命令结果

自动化必须同时检查退出码和 stdout 首行：

- `0` 且 `INTRANET_LIFECYCLE=PASS|NOOP`：成功；
- 非零或 `INTRANET_LIFECYCLE=FAIL`：失败；
- `doctor` 的 `READY=false`：尚未就绪，不得包装为成功。

## 备份和升级

备份、恢复、回滚或升级前先运行 `stop`。完整命令和不可变边界见
[备份、恢复与回滚](RECOVERY.zh-CN.md)以及[安装与升级](INSTALLATION.zh-CN.md)。
