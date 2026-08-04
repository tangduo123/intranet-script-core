# 配置

普通客户请先完整执行[用户操作指南](USER-GUIDE.zh-CN.md)。该指南先用
`generation-init` 形成 runtime config、endpoint policy 和审核计划，再注入环境引用、
审核、seal，最后才运行 `configure`。本页是 schema 与失败关闭边界的参考，不是另一条
需要客户自行补齐知识的安装路径。

## 配置模型

运行配置 schema 固定为 `intranet-runtime-config.v1`。Release 中的
`config/intranet-runtime.example.json` 是结构模板，不包含任何环境实际值：

```json
{
  "schemaVersion": "intranet-runtime-config.v1",
  "control": {
    "port": 4318
  },
  "environmentReferences": {
    "openCodeCliPath": "OPENCODE_CLI_PATH",
    "generationProfilePath": "INTRANET_GENERATION_PROFILE_PATH",
    "targetBaseUrl": "INTRANET_TARGET_BASE_URL",
    "credentialRefs": [
      "INTRANET_BINDING_MAC_KEY",
      "INTRANET_MODEL_ENDPOINT_HOST",
      "OPENCODE_AUTH_CONTENT"
    ],
    "caFileRef": null,
    "httpsProxyRef": null,
    "noProxyRef": null
  }
}
```

`environmentReferences` 中保存的是环境变量名，不是变量的值：

- `openCodeCliPath`、`generationProfilePath`、`targetBaseUrl` 的符号引用名固定；
- `credentialRefs` 只能包含去重、排序后的环境变量名；
- `caFileRef`、`httpsProxyRef`、`noProxyRef` 只能为 `null` 或环境变量名；
- `control.port` 是本机控制端口；服务 host 固定为 loopback，不能写入配置；
- 不允许增加未知键，也不允许把实际路径、URL、认证、证书、代理或 secret 写入 JSON。

`credentialRefs` 是当前 schema 中承载其它受审环境引用名的排序集合；除真正的 credential
引用外，也必须列出 Generation seal/runtime 使用且没有独立固定字段的 binding key、
endpoint host、OpenCode auth content 等引用名。示例已列出随示例 sealed profile 必需的
三个名称；`generation-init -TargetClass reviewed-intranet` 返回的实际 runtime config 还会列出
`INTRANET_TARGET_HOST_APPROVAL`。更换 profile 时必须重新核对，
否则 start 虽可运行，Generation doctor 仍会失败关闭。

`INTRANET_TARGET_BASE_URL` 是操作者面对的外部引用名；启动服务时生命周期桥接只把它的
解析值传给内部 `AIAUTOTEST_TARGET_BASE_URL`。配置和 profile 必须继续保存外部引用名，
不能把内部变量名或真实 URL 写回 JSON。

实际值只由受控进程环境在使用时解析。receipt 只记录配置 schema、内容 digest 与
release digest，不记录或回显解析后的值。

## 进程与 secret 注入边界

OpenCode CLI、自动化工具和生命周期命令可能是不同进程。PowerShell `$env:` 赋值只影响
当前进程及其随后创建的子进程，不会跨独立调用自然持久化。手工首次配置必须从 HMAC key
生成一直到 seal、verify、configure、start 都使用同一个 PowerShell 进程。自动化只能选择
同一个 wrapper 进程，或让组织 secret manager 在每个新进程前重新注入同一组 HMAC、
OpenCode auth 与 target/endpoint 引用。

不得把实际 key/token/URL 以明文写入临时文件来桥接进程。本产品当前不提供 DPAPI、
Credential Manager 或其它 Windows secret-store 适配器；组织可以在产品边界外使用自己的
secret manager，但必须保持相同引用值并遵守不回显合同。

## 非交互配置

普通首次流程使用 `generation-init` 返回的 `RUNTIME_CONFIG_PATH`，不复制示例后猜测 profile
或引用。服务必须处于 stopped 状态，并已完成审核、`generation-seal` 与
`generation-verify`，然后运行：

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" configure -InstallRoot "<INSTALL_ROOT>" -ConfigFile "<RUNTIME_CONFIG_FILE>"
```

配置通过后返回 `CONFIG_DIGEST` 与 `CONFIG_RECEIPT_DIGEST`，并把规范化配置写入
`instance/config/intranet-runtime.json`，把内容寻址 receipt 写入
`instance/config/receipts/<receiptDigest>.json`。receipt 内容同时绑定 config digest 与
release digest；相同输入在同一 release 上重复配置为已验证 no-op，不同配置或 release
绑定产生新的 receipt digest，不覆盖历史 receipt。

## Platform doctor

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" doctor -InstallRoot "<INSTALL_ROOT>" -Scope Platform
```

`Scope Platform` 只检查固定 runtime/browser 闭包、配置/receipt 绑定和符号引用声明
结构，输出 `SCOPE=Platform` 和 `READY=true|false`。它不解析 Generation 引用指向的
实际值；它是 model-off 检查，不调用 OpenCode，不解析或回显 secret，也不访问公网。
`READY=false` 使用退出码 `10`，不是成功。

## Generation 配置边界

OpenCode 兼容版本只以
`config/intranet-opencode-supported-combinations.json` 为准；Generation profile
只以 `INTRANET_GENERATION_PROFILE_PATH` 指向的受审文件为准。Release 不替操作者选择
provider/model，不创建认证，不安装或升级 OpenCode。

Windows 上必须让 `OPENCODE_CLI_PATH` 指向 Node 可直接 spawn 的原生 `opencode.exe`。
客户先运行 `opencode auth list` 和 `opencode models <provider>` 选择候选；两者不调用模型。
受支持 npm 安装产生的标准 `opencode.cmd` 只用于定位同目录下
`node_modules\opencode-ai\bin\opencode.exe`，并必须用 `Test-Path` 验证。不要把 `.ps1` 或
`.cmd` shim 写入该引用，也不能改用 `shell=true` 绕过。

`config/intranet-generation-profile.example.json` 与
`config/intranet-generation-onboarding.example.json` 都是故意不可直接使用的 schema
说明材料；它们含占位 ID 或全零 digest。普通客户不得复制后自行补写。使用小而完整的
公开接口，由产品派生这些内部字段：

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" generation-init -InstallRoot "<INSTALL_ROOT>" -OutputRoot "<OUTPUT_ROOT>" -Provider "<PROVIDER>" -Model "<PROVIDER/MODEL>" -ProjectId "<PROJECT_NAME>" -TargetClass "<neutral-loopback|reviewed-intranet>"
```

SUT URL 是 `localhost`、`127.0.0.1` 或 `::1` 时选 `neutral-loopback`；由组织批准的非
loopback 内网 DNS 名或私有地址选 `reviewed-intranet`。控制服务在两种情况下都只绑定
loopback；被测 target 则支持上述两种受控类别。公网 SUT 不在当前自助边界。

成功必须返回 `ONBOARDING_INPUT_PATH`、`RUNTIME_CONFIG_PATH`、
`MODEL_ENDPOINT_POLICY_PATH`、`MODEL_ENDPOINT_POLICY_SHA256`、`GENERATION_PLAN_PATH`、
`REVIEW_DIGEST`、`REQUIRED_ENVIRONMENT_REFERENCES` 和
`OS_VERIFICATION_EXECUTED=false`。该命令只冻结当前已验证 release 的 support manifest、
seed bundle、安全引用与本地 policy；不读取认证文件或实际 endpoint/secret，不调用
OpenCode、模型、网络或 OS canary。
选择 `reviewed-intranet` 时还必须返回 `NETWORK_POLICY_PATH` 与
`NETWORK_POLICY_SHA256`；产品生成 canonical policy、内部 ID 和绑定实际 bytes 的 digest。
选择 `neutral-loopback` 时这两项不存在，也不构成前置条件。
`generation-init` 先在同卷私有 staging 中形成并验证完整 inventory，最后一次原子发布；
发布前失败不会在最终 `OUTPUT_ROOT` 留半套文档，移除故障原因后可用同一命令安全重试。

客户必须先明确选择 provider 和由 `opencode auth list` 显示的 auth.json 路径，再只提取该
provider 的 entry 到当前进程 `OPENCODE_AUTH_CONTENT`；产品不会自动查找或读取全局认证，
也不得盲目传入整个多-provider 文件。另用 PowerShell 5.1 CSPRNG 生成不少于 32 字节的
`INTRANET_BINDING_MAC_KEY`，不打印；新会话必须由组织 secret manager 重新注入同一个值，
不能重新生成。真实 target URL 只通过 `INTRANET_TARGET_BASE_URL` 放入受控进程环境，
不得写入 onboarding artifact、network policy、plan 或 argv。model endpoint hostname 及按
计划需要的 gateway、proxy、CA 路径同样只放入受控进程环境。

`reviewed-intranet` 还必须由部署审核人显式设置
`INTRANET_TARGET_HOST_APPROVAL`，不能再用“DNS 名语法合法”冒充内网归属。只能二选一：

```powershell
# 只批准这一个精确 hostname
$env:INTRANET_TARGET_HOST_APPROVAL = "exact:app.qa.corp.internal"

# 或批准该 DNS suffix 本身及其点边界下的子域
$env:INTRANET_TARGET_HOST_APPROVAL = "suffix:qa.corp.internal"
```

若 `INTRANET_TARGET_BASE_URL` 中的 hostname 是 `app.qa.corp.internal`，上面两种规则都可匹配；
`suffix:qa.corp.internal` 不会匹配 `evilqa.corp.internal`。suffix 必须是至少两段的 DNS 名，
IP 地址只能用 `exact:<ip>`。比较时按小写 ASCII hostname 进行，不接受尾随点；产品不执行
DNS 查询、反向解析或网络探测。该变量缺失、格式非法或与 URL hostname 不匹配都会在
seal 前失败关闭。实际 hostname/suffix 与 URL 一样只存在于受控环境，不进入 policy、plan、
profile、receipt 或 stdout。

部署审核人核对 `MODEL_ENDPOINT_POLICY_SHA256`，逐字段检查 policy 与 plan，随后才把精确
`REVIEW_DIGEST` 作为确认摘要运行 seal。`reviewed-intranet` 还必须核对
`NETWORK_POLICY_PATH` 的实际文件摘要等于 `NETWORK_POLICY_SHA256`，并审阅其中的
`baseUrlRef=INTRANET_TARGET_BASE_URL`、
`hostnameApproval.reference=INTRANET_TARGET_HOST_APPROVAL`、两种 `acceptedForms`、
`dnsResolution=not-performed`、
`hostValidation=operator-approved-host-rule-at-seal-and-runtime` 与
`hmac-sha256-at-seal`；`neutral-loopback` 无需 network policy 或 hostname approval：

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" generation-seal -InstallRoot "<INSTALL_ROOT>" -PlanFile "<GENERATION_PLAN_PATH>" -ConfirmReviewDigest "<REVIEW_DIGEST>" -OutputRoot "<GENERATION_PROFILE_ROOT>"
```

成功时保留 `GENERATION_SEAL_DIGEST`、`GENERATION_PROFILE_PATH` 与
`GENERATION_SEAL_MANIFEST_PATH`。seal 会写入
`receipts/isolation-contract-attestation.json`：schema 为
`intranet-execution-isolation-contract-attestation.v1`，assurance class 为
`operator-reviewed-contract`，`review.confirmedReviewDigest` 精确等于审核摘要；它还包含
完整 payload digest/HMAC、capability bindings、policy refs 和四个非强制 reviewed control
declaration：

- `filesystemBoundary=runtime-stage-contract-reviewed`；
- `networkBoundary=deployment-policy-contract-reviewed`；
- `childEnvironment=allowlist-contract-reviewed`；
- `targetSecrets=out-of-band-contract-reviewed`。

这些 declaration 是受审配置合同，不是 OS 强制事实。`reviewed-intranet` seal 会把 URL
hostname 与显式 exact/suffix 规则比较，并在 `intranet-network-policy-receipt.v2` 中只记录
`hostnameApprovalMode` 与 `hostnameApprovalMac`；URL、hostname 和 suffix 原值均不输出。
完整 seal HMAC 同时绑定该 receipt 和 capability binding。最后在同一受控环境中执行纯本地
复验：

成品 `intranet-generation-profile.v3` 的
`targetBinding.isolationContractAttestation` 与 `intranet-generation-onboarding-seal.v2`
的 `receipts.isolationContractAttestation` 必须都精确引用该文件；旧字段或邻接文件漂移均
失败关闭。

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" generation-verify -InstallRoot "<INSTALL_ROOT>" -ProfileFile "<GENERATION_PROFILE_PATH>"
```

只有 `GENERATION_VERIFICATION_MODE=local-schema-digest-hmac-binding-anti-drift` 且
`OS_VERIFICATION_EXECUTED=false` 的成功结果才是该命令的合同：它复验精确 seal inventory、
schema、payload digest/HMAC、环境 capability binding、policy ref 与 anti-drift，并没有执行
或替代 OS canary。把 `INTRANET_GENERATION_PROFILE_PATH` 指向上述成品 profile；
`generation-init` 返回的 runtime config 已声明普通流程所需的固定环境引用。runtime 在
doctor 和每次生成前都重新验证邻接 seal、profile、全部 receipt 以及当前 exact/suffix 规则；
批准变量缺失或改变、URL hostname 漂移、receipt HMAC 漂移都会失败关闭。松散手写 profile
不受支持。

OS-enforced canary 保持独立外部门 `NOT_REQUESTED`：它不在普通 bundle 中，也不是普通
Generation 的 prerequisite。普通 seal/verify 不调用它，普通 attestation 也不能支持任何
OS enforcement 声明。

发现这些引用存在只说明“可供独立检查”，不代表 Generation gate 已授权或兼容性已
验证。真实 OpenCode/模型互操作必须在单独、精确授权的 gate 中执行，不得由
`configure`、`doctor -Scope Platform`、`verify`、`start` 或首次打开/刷新工作台隐式触发。
启动后 Generation doctor 的预期初始状态是 `NOT_RUN`；只有操作者确认 provider/model、
endpoint、网络和成本边界后触发的显式 Generation 预检，以及随后触发的候选生成，才可
调用受审 OpenCode/模型路径。

## 配置轮换

按 `stop → backup → configure → doctor -Scope Platform → verify → start` 顺序轮换。
不要删除旧 receipt；如需恢复，使用受控 `restore`，不要手工替换配置文件。
