# 安全与离线边界

## Release 校验

只接受同一 GitHub Release 的产品 ZIP、`.zip.sha256` 和 `.build-receipt.json`。ZIP 的
SHA-256 必须同时匹配另两个文件，文件名也必须匹配 build receipt。GitHub 自动生成的
Source code 压缩包不属于产品资产。

安装过程会继续检查 payload manifest、逐文件摘要、法律材料、路径和链接类型。缺失、额外、
漂移、父级穿越、symlink、junction/reparse 或 hard link 都会失败。不要通过补文件、编辑
receipt、关闭校验或修改 release pointer 绕过失败。

## Model-off 操作

以下动作不会调用 OpenCode、模型或被测系统：

- `install`、`setup`、`verify`、`doctor -Scope Platform`；
- `start`、`stop`、`backup`、`restore`、`rollback`；
- 打开或刷新页面、编辑用例、修改被测系统 URL。

只有用户在页面明确点击“生成 Playwright 脚本”时，才授权该次 OpenCode 生成请求。页面
加载、自动检查或定时刷新不得触发模型。

## OpenCode 与认证

OpenCode 是外部前提，由使用环境安装和登录。产品只从 `PATH` 发现其原生可执行文件，
不安装、不升级，也不通过 `opencode --version` 准入；是否可用由实际命令、参数与 JSON
输出能力决定。版本信息可以用于排障和升级建议，但不是兼容性承诺或拒绝条件。

需要登录时，由用户直接运行：

```powershell
opencode auth login
opencode auth list
```

simple Generation 的 isolated stage 只保留 OpenCode 自己读取认证存储所需的宿主目录，
产品通过公开 CLI 使用认证状态，绝不读取、复制、持久化、记录或打印 `auth.json` 或任何
其他 OpenCode 认证文件。产品与自动化操作者不得定位、打开或解析这些文件，不得要求用户
粘贴认证文件，也不得把 token、cookie 或 credential 写入命令行、配置、receipt、日志、
备份清单或生成脚本。

必需的 `OPENCODE_MODEL=<provider/model>` 与可选的 `OPENCODE_VARIANT` 都只承载用户自己的
选择标识，不是认证桥接通道，不得在其中放置 secret。产品不把具体 provider、模型、
variant、当前用户名、盘符或宿主绝对路径写入 Release payload。

宿主代理默认不继承。安装方显式授权后，只有 `HTTP_PROXY`、`HTTPS_PROXY`、`NO_PROXY`、
`ALL_PROXY` 可进入 OpenCode stage；代理 URL、userinfo 与派生凭据按敏感值处理，不得进入
配置、状态、receipt、治理记录、诊断、前端或生成脚本。Playwright/SUT 子进程从独立白名单
重建环境，不继承这些模型代理变量。

Windows 子进程由随包发布、manifest 与 SHA-256 双重绑定的第一方 Job Runner 启动。Runner
使用 Windows Job Object 的原子进程归组能力，并在正常退出、失败、超时、取消或父进程退出时
确认整棵受控进程树归零；它不通过 PID/CIM 父链猜测进程归属，也不会把调用方选择的模型、
provider、目标 URL 或代理值固化进产品。该能力要求 Windows 10 build 14393 或 Windows Server
2016 及以上 x64 系统，doctor 在任何 OpenCode/模型进程启动前完成能力和字节身份验证。

产品 ZIP 与安装目录不携带原始 Job Runner PE，只携带 UTF-8 文本载体
`config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex`。载体必须是连续的小写十六进制
字节对并且只以一个 LF 结尾；manifest v2 同时固定载体的路径、编码、长度、SHA-256，以及解码后
`.exe` 的长度、SHA-256、x64 PE32+ 身份。载体与其他第一方文本一样接受完整 purity 扫描，不存在
第一方原始 PE 的扫描例外。

doctor 和生成流程先在内存中严格解码并校验载体；只有本次隔离 stage 的 owner marker 建立后，
原始 PE 才会写入该私有 stage。launcher 旁的私有闭包包含 launcher、manifest 和解码后的 `.exe`；
同一 stage 的 `.aiautotest-windows-job-runner` 目录严格只包含相同 manifest 与相同 `.exe` 两个普通、
单链接文件。两个位置必须逐字节一致，两个位置都不得残留载体；安装目录则必须只有载体而不得出现
原始 `.exe`。任何额外文件、链接、摘要漂移、非规范载体、解码差异或 launcher/manifest 绑定差异
都会在启动受控子进程前失败关闭。隔离 stage 清理会删除这些原始 PE，正常完成时 `finally` 立即
删除；强杀、掉电等异常中断留下的 stage 由后续 owner-bound reaper 回收，回收完成前绝不复用。
不得把原始 PE 复制回安装目录、Release payload、备份或诊断材料。

## 被测系统 URL

安装和 setup 不接收被测系统 URL。URL 由用户在 loopback 页面中为当前项目/服务会话设置，
可随时修改。不要在 URL 中放认证信息或 secret。页面应在发起生成前验证 URL 是允许的
绝对 `http`/`https` 地址，并给出可操作的错误。

服务接受 URL 后，当前浏览器可把它作为本机便利设置保存；即使后续模型预检失败，刷新或
重启服务后输入框仍可恢复它，并在下一次用户明确点击生成时重新绑定。换浏览器、浏览器配置
或控制端口不构成持久化保证；Release 和安装身份仍不包含 SUT URL。

控制服务始终只监听 loopback；这与浏览器访问的被测系统地址是两个不同边界。不要将控制
服务代理、端口转发或绑定到共享接口。在未增加身份、授权、租户隔离和审计前，本产品不是
多人服务。

## 离线运行

安装包包含运行本机服务、Playwright 和浏览器所需的闭包。Lifecycle 不运行包管理器或下载器。
在没有公网时，model-off 操作和已生成脚本的本地管理仍可工作；新的脚本生成是否可用取决于
使用方配置的 OpenCode 服务。

Job Runner 载体的校验与解码也是纯本地、model-off 操作：不调用编译器，不重新构建 PE，也不
下载任何依赖。离线安装获得的载体、manifest 和 launcher 已包含完成内存解码、私有 stage
materialization 与身份校验所需的全部字节。

应用没有发出请求不等于操作系统级网络隔离。需要正式离线证明时，由环境所有者在产品之外
配置 OS 网络策略并保存证据；本产品不自动宣称该外部门已通过。

## 数据与日志

- 不把用户用例、被测 URL、认证材料或生成脚本写入 Release payload；
- 不在 stdout/stderr 中输出 secret 或认证文件内容；
- 不手工编辑安装根内的状态、PID、配置、receipt 或 backup；
- 对外分享诊断信息前先移除本机路径、内部 URL、用例内容和脚本内容。
