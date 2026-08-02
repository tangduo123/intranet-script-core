# 配置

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
三个名称。更换 profile 时必须重新核对，
否则 start 虽可运行，Generation doctor 仍会失败关闭。

`INTRANET_TARGET_BASE_URL` 是操作者面对的外部引用名；启动服务时生命周期桥接只把它的
解析值传给内部 `AIAUTOTEST_TARGET_BASE_URL`。配置和 profile 必须继续保存外部引用名，
不能把内部变量名或真实 URL 写回 JSON。

实际值只由受控进程环境在使用时解析。receipt 只记录配置 schema、内容 digest 与
release digest，不记录或回显解析后的值。

## 非交互配置

先复制模板为一个由操作者管理、位于 payload 与安装状态之外的
`<RUNTIME_CONFIG_FILE>`，只调整允许的符号引用名。服务必须处于 stopped 状态，然后运行：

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

Windows 上优先让 `OPENCODE_CLI_PATH` 指向原生 `opencode.exe`。受支持 npm 安装产生的
标准 `opencode.cmd` 可在身份校验后解析到同包原生 executable；自定义、漂移或重定向的
shim 会在启动 Generation 前失败关闭，不能改用 `shell=true` 绕过。

`config/intranet-generation-profile.example.json` 只展示最终
`intranet-generation-profile.v3` 结构，包含示例 ID、
占位字段、全零 digest 和 receipt 引用，不能直接用于生产，也不得手工填写摘要。
终端用户必须通过下面的确定性 onboarding 命令形成成品。

先把 `intranet-generation-onboarding-input.v2` 模板
`config/intranet-generation-onboarding.example.json` 复制到 payload、安装根和输出根
之外的受控 `<ONBOARDING_INPUT_FILE>`，完成 provider/model、ID、target、credential、
policy 和环境引用名的受审替换。普通 onboarding input 和 plan 不含 canary authority、
canary runner 或公钥字段。尖括号或全零摘要占位会被拒绝。然后生成内容寻址审核计划：

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" generation-plan -InstallRoot "<INSTALL_ROOT>" -InputFile "<ONBOARDING_INPUT_FILE>" -OutputRoot "<ONBOARDING_PLAN_ROOT>"
```

成功时保留 `REVIEW_DIGEST` 与 `GENERATION_PLAN_PATH`。该命令只冻结当前已验证 release
的 support manifest、seed bundle 和安全引用，不读取实际 endpoint/secret，不调用
OpenCode、模型、网络或 OS canary。

部署审核人逐字段检查计划后，把 target base URL、binding MAC key、model endpoint host、
OpenCode auth content，以及按计划需要的 gateway、proxy、CA 路径放入受控进程环境；
禁止通过 argv 传值。随后显式确认审核摘要并 seal：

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

这些 declaration 是受审配置合同，不是 OS 强制事实。输出不含解析后的原值。最后在同一
受控环境中执行纯本地复验：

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
或替代 OS canary。把 `INTRANET_GENERATION_PROFILE_PATH` 指向上述成品 profile，并把其中
每个必要环境引用及 auth content 引用纳入 runtime config。runtime 在 doctor 和每次生成前
都重新验证邻接 seal、profile 与全部 receipt；松散手写 profile 不受支持。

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
