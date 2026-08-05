# 日常运维

首次使用只需 `install → setup → start`。以下命令用于已经安装后的日常维护，均通过解包
目录中的 `release/AIAutoTest.ps1` 调用。

## 启动与停止

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" start -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" stop -InstallRoot "<INSTALL_ROOT>"
```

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
- URL 无效：在页面修改被测系统 URL；
- 用例或生成错误：草稿会保留，修复后再次点击生成。

不得读取或打印 `auth.json` 来诊断登录。不要把内部配置、用户用例或生成脚本粘贴到公开
日志。

## 命令结果

自动化必须同时检查退出码和 stdout 首行：

- `0` 且 `INTRANET_LIFECYCLE=PASS|NOOP`：成功；
- 非零或 `INTRANET_LIFECYCLE=FAIL`：失败；
- `doctor` 的 `READY=false`：尚未就绪，不得包装为成功。

## 备份和升级

备份、恢复、回滚或升级前先运行 `stop`。完整命令和不可变边界见
[备份、恢复与回滚](RECOVERY.zh-CN.md)以及[安装与升级](INSTALLATION.zh-CN.md)。
