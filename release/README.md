# intranet-script-core（Windows Release）

输入用例，由 OpenCode 驱动 Playwright 生成自动化脚本。产品运行在本机 loopback，
OpenCode 是外部前提，不包含在安装包中。

## 第一次使用

[首次使用完整指南](docs/USER-GUIDE.zh-CN.md)是唯一需要顺序执行的入口。最短流程只有：

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" install -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" setup -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" start -InstallRoot "<INSTALL_ROOT>"
```

随后打开 `http://127.0.0.1:4318/intranet`，在页面设置被测系统 URL，填写用例并点击
“生成 Playwright 脚本”。可以直接复制或下载生成的 spec。

安装、setup、start、打开页面和修改 URL 均不会调用 OpenCode 或模型；只有用户点击生成
按钮才会调用。安装时不要求 URL，也不绑定某个被测平台。

## OpenCode

产品从 `PATH` 自动发现 OpenCode。未发现时，请在产品之外安装 OpenCode，或将其原生
可执行文件加入 `PATH`。未登录时运行 `opencode auth login`；运行 `opencode auth list`
只用于确认登录状态。产品与自动化操作者不得读取或打印 `auth.json`。

## 安装包边界

- Windows x64、Windows PowerShell 5.1；
- 包含运行产品所需的 Node、Playwright 与浏览器文件；
- 不包含 OpenCode、认证材料、被测 URL、用户用例或生成脚本；
- 生命周期命令不下载依赖，不应运行 `npm install` 或修改解包内容；
- 控制服务只监听本机 loopback，不要代理或转发为共享服务。

## 文档

- [首次使用](docs/USER-GUIDE.zh-CN.md)
- [安装与升级](docs/INSTALLATION.zh-CN.md)
- [设置](docs/CONFIGURATION.zh-CN.md)
- [日常运维](docs/OPERATIONS.zh-CN.md)
- [备份、恢复与回滚](docs/RECOVERY.zh-CN.md)
- [安全与离线边界](docs/SECURITY-AND-OFFLINE.zh-CN.md)
- [自动化操作者规则](AGENTS.md)

命令成功时退出码为 `0`，stdout 首行是 `INTRANET_LIFECYCLE=PASS` 或
`INTRANET_LIFECYCLE=NOOP`。非零退出码或 `INTRANET_LIFECYCLE=FAIL` 必须视为失败。
