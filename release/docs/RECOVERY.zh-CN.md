# 备份、恢复与程序回滚

backup、restore 和 rollback 都要求服务已通过受控 `stop` 停止。三者均为 model-off、
非交互操作，不调用 OpenCode、模型、MCP 或网络。开始前先运行 `verify`；完整性失败时
保留现状与 receipt，不要手工改指针或覆盖目录。

## 备份

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" backup -InstallRoot "<INSTALL_ROOT>" -BackupRoot "<BACKUP_ROOT>"
```

`<BACKUP_ROOT>` 必须是与 payload/install 分离的真实绝对目录。脚本备份当前 release 与
configuration receipt 绑定的完整 managed persistent instance state，包括 `instance/config`、
`instance/data` 以及其它由产品管理的持久子树；不扫描安装根以外的任意目录，也不收入
immutable release bytes、PID、lock、health、临时 staging 等瞬态状态。它先写私有 staging，
完成逐文件 hash 和 manifest 校验后才原子发布内容寻址 backup。

成功或已验证 no-op 必须返回 `BACKUP_ID`、`BACKUP_PATH` 和
`BACKUP_RECEIPT_PATH`。把三者与当前 `RELEASE_DIGEST` 一起保存；不要重命名、移动、
补写或压缩已发布 backup。

## 恢复

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" restore -InstallRoot "<INSTALL_ROOT>" -BackupPath "<BACKUP_PATH>"
```

`restore` 在改变 instance 前验证 backup 路径、manifest、逐文件 digest、receipt 与
适用 release identity。验证后的完整 managed persistent instance state 先进入安装根内
私有 staging；只有完整校验通过才原子切换，并保留可追溯的恢复 receipt。失败不得把
半恢复状态发布为 current，也不得只恢复配置而遗漏 `instance/data`。

成功输出必须返回原 `BACKUP_ID`、`BACKUP_PATH` 与新的
`RESTORE_RECEIPT_PATH`。恢复后按 `verify → doctor -Scope Platform → start` 重新进入
服务。退出码 `13` 表示 backup/restore 完整性失败；退出码 `14` 表示需要人工恢复或
状态身份无法证明。

## 程序回滚

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" rollback -InstallRoot "<INSTALL_ROOT>" -ReleaseId "<RELEASE_ID>"
```

虽然参数名是 `-ReleaseId`，`<RELEASE_ID>` 的唯一合法值是已验证 install/verify 输出中
`RELEASE_DIGEST` 的 64 位小写十六进制内容摘要。它不是 health 中形如
`product.id@version` 的 product release id。对应内容寻址 release 必须仍在当前安装根内
并通过完整 payload 校验。rollback 从不猜测“上一个版本”，也不接受产品版本、时间或
排序推断。切换前后都验证 pointer；成功返回 `RELEASE_DIGEST`、`RELEASE_PATH` 和
`ROLLBACK_RECEIPT_PATH`。

程序回滚只切换已验证 release pointer，不隐式回滚 instance 数据。若数据/配置也需回退，
先保存当前 backup，再使用明确的 `BackupPath` 执行 restore；两个动作保留各自 receipt。
不得把裸 `rollback` 当成可启动恢复，因为当前 instance 的配置 schema 或 receipt 可能只
绑定回滚前的 release digest。

## 升级后的回滚恢复

升级前强制备份所返回的 `BACKUP_ID`、`BACKUP_PATH`、`BACKUP_RECEIPT_PATH`，以及当时
`verify` 返回的 `RELEASE_DIGEST`，必须作为一组恢复证据保留。`BACKUP_ID` 是内容摘要；
恢复验证完成前不得移动、重命名或删除 `BACKUP_PATH`。

必须先使用新 payload 解包目录中的 dispatcher 运行 `stop`；服务本来已停止时，受验证的
no-op 也可继续。`rollback` 只切换已验证的 release pointer，不构成可启动恢复。升级后的
`setup` 可能已经写入新配置 schema 与绑定新 release digest 的 receipt，因此 pointer
成功回旧版本后不要运行 `setup` 或 `start`。继续使用同一个 dispatcher，严格执行
`stop → rollback → restore → verify → doctor → start`：

```powershell
$RecoveryDispatcher = "<NEW_PAYLOAD_ROOT>\release\AIAutoTest.ps1"
$InstallRoot = "<INSTALL_ROOT>"
$PreviousReleaseDigest = "<升级前保存的 RELEASE_DIGEST>"
$PreUpgradeBackupPath = "<升级前保存的 BACKUP_PATH>"

powershell.exe -NoProfile -NonInteractive -File $RecoveryDispatcher stop -InstallRoot $InstallRoot
powershell.exe -NoProfile -NonInteractive -File $RecoveryDispatcher rollback -InstallRoot $InstallRoot -ReleaseId $PreviousReleaseDigest
powershell.exe -NoProfile -NonInteractive -File $RecoveryDispatcher restore -InstallRoot $InstallRoot -BackupPath $PreUpgradeBackupPath
powershell.exe -NoProfile -NonInteractive -File $RecoveryDispatcher verify -InstallRoot $InstallRoot
powershell.exe -NoProfile -NonInteractive -File $RecoveryDispatcher doctor -InstallRoot $InstallRoot -Scope Platform
$env:OPENCODE_MODEL = "<provider/model>" # 用 opencode models 恢复部署方自己的选择
powershell.exe -NoProfile -NonInteractive -File $RecoveryDispatcher start -InstallRoot $InstallRoot
```

`OPENCODE_VARIANT` 仍是可选项，仅当当前 CLI、provider 和模型支持时恢复。Release 和备份
都不替用户保存具体 provider、模型或 variant。

恢复后的 runtime config 若来自 v3，模型代理继承仍默认为关闭；需要模型代理时必须重新
应用 v4 显式授权，并在同一启动会话提供代理环境变量。备份和 restore 不保存代理 URL 或
凭据。

`restore` 必须返回与升级前保存值相同的 `BACKUP_ID` 和 `BACKUP_PATH`；同时保留
`ROLLBACK_RECEIPT_PATH` 与 `RESTORE_RECEIPT_PATH`。任一命令失败就停止，不执行后续
命令。产品不会执行自动回滚，也不承诺仅靠 pointer 切换即可启动。

## 禁止的手工恢复

- 不编辑 `current-release.json` 或 `lifecycle-state.json`；
- 不复制文件进 `releases/<releaseDigest>`；
- 不从 backup 中挑文件覆盖 instance；
- 不删除未知 PID 或忽略身份不匹配；
- 不在退出码 `13/14` 后自动循环重试。

需要人工介入时，保留脱敏 `KEY=VALUE` 输出、相关 receipt 与精确内容 ID，再停止操作。
