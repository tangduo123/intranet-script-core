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

## 失败处理

- `2`：命令、参数或配置无效；修正输入，不要编辑安装状态；
- `10`：环境尚未 ready；按稳定 `CODE` 补齐已声明前置条件；
- `11`：当前状态冲突；先用受控 `stop` 关闭已验证实例；
- `12`：内容或 receipt 漂移；隔离该 payload/安装，不要手工补文件；
- `13`：备份或恢复完整性失败；保留原安装与 receipt；
- `14`：需要恢复或进程身份无法证明；停止自动操作并按恢复文档处置；
- `15`：生命周期内部失败；保留脱敏输出并停止重试循环。

安装本身不调用网络、OpenCode、模型或外部服务。
