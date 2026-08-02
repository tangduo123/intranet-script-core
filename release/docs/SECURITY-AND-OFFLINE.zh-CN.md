# 安全与断公网运行

## 信任边界

Release 的可信输入只有绑定同一 RC 的 archive SHA-256、build receipt、payload
manifest、dependency manifest、SBOM、LICENSE/NOTICE 和受控配置文件。文件名、目录
时间、来源说明或“可以启动”都不能代替内容校验。

创建 release plan 时，源码必须 clean，并存在名称严格等于
`intranet-script-core-<productVersion>` 的 annotated tag；tag object 必须直接指向 HEAD。
plan、payload manifest 和 build receipt 同时固定 tag 名、tag object ID 与目标 commit，
plan creator 与 builder 会在源码仓库中核对 tag ref、object type、object header 和 peeled
target；builder 在发布输出前再次核对，因此对缺失、lightweight、改名、移标或伪造
object ID 失败关闭。离线 verify 与 lifecycle 不访问源码 Git 仓库，只验证已封存的三字段
身份在 receipt/payload 中保持一致且无额外字段；它们不声明当前 Git ref 仍存在或未移动。

生命周期对以下情况失败关闭：

- 绝对 payload path、父级穿越、根逃逸、ADS/device path；
- symlink、junction/reparse point、hard link 或路径大小写/Unicode 冲突；
- 额外、缺失、漂移或重复的 payload 文件；
- current pointer、configuration receipt、backup/restore receipt 或运行身份不一致；
- secret sentinel、用户状态、报告/trace、runtime 残留或领域专用资产进入 payload；
- legal material 缺失或身份未经核验。

不要通过手工补文件、关闭 TLS 校验、放宽路径权限或跳过 receipt 来绕过失败。

## Offline / model-off

以下命令必须在没有公网、没有模型、且不调用 OpenCode 的情况下工作：

`install`、`configure`、`doctor -Scope Platform`、`verify`、`start`、`stop`、
`backup`、`restore`、`rollback`、`generation-plan`、`generation-seal`、
`generation-verify`。

固定 Node、Playwright 和 browser 闭包已随 payload 提供；生命周期禁止下载和包管理器。
如需断公网验收，应由环境所有者在独立授权下采用 OS 级网络策略，并保存策略与进程树
证据。普通“没有主动发请求”或应用层替代物不能冒充 OS-enforced 证明。本 Release
文档本身不声明该外部门已经通过。

后三个 Generation onboarding 命令只生成/校验计划、profile、本地 reviewed contract
attestation、摘要与 HMAC。确认精确审核摘要并解析全部声明引用后，`generation-seal`
生成 `intranet-execution-isolation-contract-attestation.v1`，assurance class 为
`operator-reviewed-contract`。它以完整 payload digest/HMAC 绑定 capability、policy、
review 和 toolchain，并声明四项非强制 reviewed control：
`runtime-stage-contract-reviewed`、`deployment-policy-contract-reviewed`、
`allowlist-contract-reviewed`、`out-of-band-contract-reviewed`。

`generation-verify` 以
`local-schema-digest-hmac-binding-anti-drift` 模式重查精确 inventory、schema、digest/HMAC、
binding、policy ref 和 anti-drift。`OS_VERIFICATION_EXECUTED=false` 是预期成功输出；本地
attestation 不是 OS proof。OS-enforced canary 保持独立外部门 `NOT_REQUESTED`，不在普通
bundle 中，不是普通 Generation prerequisite，也不会被 onboarding 命令调用。

## OpenCode 与 Generation

OpenCode `packaged=false`，由使用环境在 Release 之外预装和治理。本包不安装、升级、
卸载、复制或读取其全局认证。受支持版本与协议只认
`config/intranet-opencode-supported-combinations.json`。

Generation interoperability 是独立 gate：必须精确绑定受支持组合、受审 profile、
允许的工具/网络/成本/超时/写入范围和可恢复副作用，并获得单独授权。Platform doctor、
本地启动、首次打开或刷新工作台、检测到 OpenCode 路径都不授权调用，也不构成兼容
声明；此时 Generation doctor 必须保持 `NOT_RUN`。只有操作者确认警告后显式触发的
Generation 预检，以及随后触发的候选生成，才可按受审 profile 调用 OpenCode/模型/网络。
正式脚本执行保持零 OpenCode、零模型、零 MCP。

## 环境引用与 secret

配置只保存环境变量名：

- `OPENCODE_CLI_PATH`；
- `INTRANET_GENERATION_PROFILE_PATH`；
- `INTRANET_TARGET_BASE_URL`；
- `OPENCODE_AUTH_CONTENT`；
- `credentialRefs`、`caFileRef`、`httpsProxyRef`、`noProxyRef` 中声明的其它符号名。

本文只列引用名，不给出其值。实际路径、endpoint、provider/model、credential、CA、
proxy 和 secret 不得进入 payload、配置内容、argv、stdout/stderr、receipt、backup 清单
或候选脚本。企业 CA/代理必须通过受控引用解析，禁止以关闭 TLS 校验替代。
`INTRANET_TARGET_BASE_URL` 只在服务启动时由受控生命周期桥接到内部
`AIAUTOTEST_TARGET_BASE_URL`；内部变量名与解析后的 URL 都不得写回配置或 profile。

## 服务暴露与权限

本切片只允许固定 loopback host 的本机单用户运行。host 不可通过配置改为共享地址。
它不是多人/共享部署合同；在没有独立身份、授权、租户隔离、审计、队列、配额和报告
访问控制之前，不得暴露给其它用户或网络接口。

## 供应链与 legal gate

`release/dependency-manifest.json` 固定每个 packaged runtime 的版本、file count、size 和
SHA-256；`release/sbom.spdx.json` 是无机器路径、无个人信息、无动态时间戳的确定性
SPDX 2.3 清单。OpenCode 只记录为 external prerequisite，不进入 packaged totals。

产品许可证已明确选择 Apache-2.0，标准全文作为精确 release input；Node.js 24.14.1
LICENSE 来自与固定 `node.exe` 同版本安装器的内嵌许可协议。两者都由 dependency
manifest 的 reviewed digest/source identity 与最终 payload manifest 双重绑定。

winldd revision 1007 的 legal 证据固定到 Microsoft Playwright `v1.61.0` 源码提交、
revision 首次公开同步提交、`BUILD_NUMBER`/browser manifest/registry/build/archive 映射，
以及官方 CDN ZIP 与其中 `PrintDeps.exe` 的独立计算 SHA-256。源码明确包含 Julien
Waechter 的 MIT 许可和 Microsoft 的 Apache-2.0 声明；上游 NOTICE 作为精确字节保留。
官方 ZIP 本身只含可执行文件，未携带 LICENSE/NOTICE，也没有已发布的源码到制品摘要
绑定；这两个限制被显式记录，不能宣称为 artifact-internal legal provenance。RC 对两份
reviewed payload 的缺失、摘要漂移或 source identity 漂移继续失败关闭。
