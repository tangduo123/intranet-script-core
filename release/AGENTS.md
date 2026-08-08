# Extracted bundle operator rules

These rules apply to a person or automation operating an extracted
`intranet-script-core` bundle. They do not authorize publishing, model calls,
or access to an external SUT.

## First-use contract

Use Windows PowerShell 5.1 with `-NoProfile -NonInteractive` and invoke only the
shipped `release/AIAutoTest.ps1` dispatcher. Install and setup first, then use
the external OpenCode CLI to confirm authentication and choose one of that
user's available models. Set the selection in the same PowerShell session that
starts the service:

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" install -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" setup -InstallRoot "<INSTALL_ROOT>" -Port 4318
opencode auth list
opencode models
$env:OPENCODE_MODEL = "<provider/model>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" start -InstallRoot "<INSTALL_ROOT>"
```

`OPENCODE_MODEL=<provider/model>` is required for simple Generation. Replace
the placeholder with a value from that user's `opencode models` output.
`OPENCODE_VARIANT` is optional: set it to a user-selected variant only when the
installed CLI, provider, and model support that variant; otherwise leave it
unset. Neither selection is a credential.

`setup` is idempotent and target-independent. Its only inputs are `InstallRoot`
and the optional loopback `Port`; configure the SUT URL later in the loopback UI.
The v4 simple runtime defaults `network.inheritProxyEnvironment` to `false`.
Only an installer may explicitly enable it. Even then, pass only the four
standard proxy variables to OpenCode, treat their values as secrets, and never
pass the model proxy to Playwright/SUT processes.

Treat exit code `0` plus `INTRANET_LIFECYCLE=PASS|NOOP` as success. Treat every
nonzero exit or `INTRANET_LIFECYCLE=FAIL` as failure; do not wrap it as success.

## OpenCode and authentication

- OpenCode is external and is discovered from `PATH`. Operators and operator-side
  automation must not manually bundle, install, upgrade, pin, copy, or replace
  OpenCode, and must not choose it by a version string.
- The product may, after a user's explicit Generation request and for that single
  request only, create one hash-verified temporary private execution copy of the
  discovered executable. The copy must stay inside request-private staging and
  be removed when the request finishes, whether it succeeds or fails.
- This private execution copy does not install, pin, or replace external OpenCode
  and must never be reused by another request.
- If it is missing, stop and ask the human to install OpenCode or add its native
  executable to `PATH`.
- If login is missing, stop and ask the human to run `opencode auth login`, then
  `opencode auth list`.
- Ask the human to run `opencode models` and choose their own `provider/model`.
  Do not choose a provider, model, or variant for them, infer one from global
  configuration, or impose a product default. Pass their required
  `OPENCODE_MODEL` and optional `OPENCODE_VARIANT` through unchanged.
- Never locate, read, copy, parse, persist, log, or print `auth.json`. Never ask
  the human to paste authentication-file contents into the product.

Install, setup, start, stop, verify, doctor, backup, restore, rollback, page
load, and SUT URL edits are model-off. Only a user's explicit click on “生成
Playwright 脚本” authorizes the product to call OpenCode for that request.

## Safety boundaries

- Do not edit extracted payload files, installed releases, pointers, receipts,
  backups, or lifecycle state by hand.
- Do not run `npm install`, `npx`, a package manager, downloader, or bundled Node
  executable directly.
- Use fresh absolute payload/install paths. Do not use links, junctions, path
  traversal, or overlapping payload and install roots.
- Keep the control service on loopback. Do not expose it through a shared
  interface, proxy, or port forward.
- Do not print credentials, internal URLs, user cases, or generated scripts in
  automation logs.

## Advanced operations

These are not part of first use. Run `stop` before backup, restore, or rollback:

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" stop -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" verify -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" doctor -InstallRoot "<INSTALL_ROOT>" -Scope Platform
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" backup -InstallRoot "<INSTALL_ROOT>" -BackupRoot "<BACKUP_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" restore -InstallRoot "<INSTALL_ROOT>" -BackupPath "<BACKUP_PATH>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" rollback -InstallRoot "<INSTALL_ROOT>" -ReleaseId "<RELEASE_DIGEST>"
```

Retain the complete returned identifier/path set. Do not guess a previous
release, ignore integrity failures, or kill a PID whose identity is not proven.
