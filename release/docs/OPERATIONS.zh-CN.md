# 日常运维

所有命令均使用 Windows PowerShell 5.1、`-NoProfile -NonInteractive`，并通过
`release/AIAutoTest.ps1` 调用。不要直接启动 bundled Node 或产品入口。

## 每次启动前

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" verify -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" doctor -InstallRoot "<INSTALL_ROOT>" -Scope Platform
```

`verify` 逐文件验证 current release、payload manifest 与 current pointer 绑定。
`doctor -Scope Platform` 继续验证配置 receipt 与 model-off readiness。任一命令非零时
不得启动。

## 启动

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" start -InstallRoot "<INSTALL_ROOT>"
```

服务只绑定固定 loopback host，并使用受审配置的 `control.port`。成功结果至少绑定
`RELEASE_DIGEST`、`PID` 与 `PORT`。重复启动只有在 release、instance、PID、端口和
健康身份全部一致时才可返回 no-op；端口被其它进程占用或身份不一致必须失败关闭。
如自动化显式传入 `-Port`，它只作为一致性断言，必须与已绑定 `control.port` 精确相同，
不能覆盖配置。

启动成功后只在本机浏览器打开 `http://127.0.0.1:<PORT>/intranet`；默认模板端口为
`4318`。不要把服务绑定、代理或转发到共享接口。任务、候选生成、人工批准、确定性执行
与结果查看的首次操作顺序见 [用户操作指南](USER-GUIDE.zh-CN.md)。

健康 route 固定为 `/api/server/health`。健康响应必须精确返回 schema、release id、
release digest、instance id、PID 和 stopping 状态；只看到 HTTP 成功或端口监听不能
代替身份校验。

## 停止

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" stop -InstallRoot "<INSTALL_ROOT>"
```

`stop` 只向 state/health 同时证明属于当前安装的进程发送受控停止请求。没有运行实例时
返回已验证 no-op；无法证明身份时退出 `14`，不得终止未知 PID。停止成功后才允许
backup、restore、rollback 或 configure。

## 可脚本解析的输出

stdout 只使用 UTF-8 `KEY=VALUE` 行：

- `INTRANET_LIFECYCLE=PASS|NOOP|FAIL`；
- `COMMAND=<command>`；
- 成功时的内容身份和 command-specific receipt 字段；
- 失败时的稳定 `CODE=<failure-code>`，doctor 另含 `READY=true|false`。

自动化必须同时检查进程退出码和首行状态。不要仅搜索 `PASS` 子串，不要忽略
`READY=false`，也不要把 timeout、skipped 或非零退出包装成成功。

## 日常边界

- 已批准脚本的确定性执行不需要 OpenCode、模型或 MCP；
- 平台 lifecycle 不读取 OpenCode 全局认证；
- 不要在运行时修改 release tree、current pointer、configuration receipt 或 backup；
- 不要将单用户 loopback 服务暴露到共享接口；
- 不要因本地健康检查通过而声称其它环境或外部系统已验收。
