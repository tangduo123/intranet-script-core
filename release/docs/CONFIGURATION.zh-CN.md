# 设置

首次启动只需要 `setup -InstallRoot <绝对路径>`。安装和 setup 不绑定被测平台；面向用户的
设置都在本机页面完成，不要求编辑 JSON。

## 被测系统 URL

打开 `http://127.0.0.1:4318/intranet`，进入“设置”，填写一个使用 HTTP 或 HTTPS
协议的完整 URL 并保存。

- URL 是当前项目/服务会话设置，可随时修改；
- 修改 URL 不会重新安装，也不会调用 OpenCode 或模型；
- 下一次生成使用新 URL，已有 Playwright 脚本不会被静默改写；
- 不要在 URL 中放用户名、密码、token、query secret 或 fragment secret。

产品初始化时不要求 URL，因而同一安装可以先后为不同被测平台生成脚本。

## OpenCode 状态

产品从启动进程的 `PATH` 自动发现 OpenCode。页面设置仅显示“可用”或“需要处理”以及
可执行的恢复建议，不要求用户选择版本。

- 未找到：在产品之外安装 OpenCode，或把原生可执行文件目录加入 `PATH`，然后重启服务；
- 未登录：由用户运行 `opencode auth login`，再运行 `opencode auth list` 确认状态；
- 模型不可用：运行 `opencode models` 确认至少有一个候选模型；
- 生成失败：先按页面提示修复，再重新点击“生成 Playwright 脚本”。

上述检查可交给安装方 agent 执行，但 agent 只应运行公开 CLI 命令并把结果归纳为“已找到、
已登录、存在候选模型”三项状态；不得编辑用户的 OpenCode 配置。设置中的“刷新本地状态”
不会调用模型，且只有完整生成检查通过后才显示绿色“可以生成脚本”。

产品和自动化操作者不得定位、读取、复制、打印或持久化 `auth.json`，也不得把认证文件
内容粘贴进页面。认证仍由 OpenCode 自己管理。

## 本机端口

默认端口是 `4318`。服务停止时可幂等地修改端口：

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" setup -InstallRoot "<INSTALL_ROOT>" -Port <PORT>
```

随后重新运行 `start` 并打开对应的 `http://127.0.0.1:<PORT>/intranet`。端口必须可用，
服务 host 固定为 loopback，不能配置为局域网或公网地址。

## 用例输入

生成页面只要求用例名称和步骤/预期结果。测试数据可选，适合与用例一起填写；不需要先
创建单独的数据版本或绑定内部标识。点击生成前可以一直编辑和保存草稿，即使 OpenCode
尚未就绪也不应禁用用例输入。

## 不要手工修改

不要手工编辑安装根内的配置、receipt、release pointer、PID 或状态文件。配置损坏时停止
服务，重新运行 `setup`；实例恢复使用[恢复指南](RECOVERY.zh-CN.md)中的受控命令。
