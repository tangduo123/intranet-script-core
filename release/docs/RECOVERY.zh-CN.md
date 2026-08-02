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

## 禁止的手工恢复

- 不编辑 `current-release.json` 或 `lifecycle-state.json`；
- 不复制文件进 `releases/<releaseDigest>`；
- 不从 backup 中挑文件覆盖 instance；
- 不删除未知 PID 或忽略身份不匹配；
- 不在退出码 `13/14` 后自动循环重试。

需要人工介入时，保留脱敏 `KEY=VALUE` 输出、相关 receipt 与精确内容 ID，再停止操作。
