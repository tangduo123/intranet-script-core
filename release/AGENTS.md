# AIAutoTest Intranet Script Core operator contract

These instructions apply to the extracted release bundle and every automated
operator acting on it. They do not grant permission to publish the bundle,
reach an external service, or validate a separate environment.

## Immutable boundaries

- Use Windows PowerShell 5.1 in non-interactive mode and invoke only
  `release/AIAutoTest.ps1` for lifecycle work.
- Do not edit payload files, installed release trees, pointers, receipts,
  backups, or lifecycle state by hand.
- Do not run `npm install`, `npx`, a package manager, a downloader, or the
  bundled Node executable directly.
- OpenCode is an external prerequisite for candidate generation. It is
  `packaged=false`: this release must not install, upgrade, uninstall, copy,
  inspect, or copy OpenCode's global authentication material. Generation may
  consume only the explicitly supplied `OPENCODE_AUTH_CONTENT` value from its
  controlled process environment, and must never persist, log, or echo it.
- `install`, `configure`, `doctor -Scope Platform`, `verify`, `start`, `stop`,
  `backup`, `restore`, `rollback`, `generation-plan`, `generation-seal`, and
  `generation-verify` are model-off operations. They must not invoke OpenCode,
  a model, a network service, or an OS canary. The Generation commands author
  and verify a local, operator-reviewed contract attestation; it is not OS proof.
- Configuration stores reviewed provider/model identifiers plus symbolic
  environment-variable names and file references. Never place a resolved
  endpoint, credential, certificate, proxy, secret, or other
  environment-specific value in a command line, payload, receipt, log, or
  generated document; provider/model identifiers belong only in the reviewed
  plan/profile contract and must not be inferred or logged as live proof.
- The service host is fixed to loopback. Do not expose this single-user build
  on a shared interface.

## Deterministic command surface

Replace angle-bracket tokens with operator-supplied absolute paths or with an
exact identifier returned by an earlier lifecycle receipt. Do not infer them.

```powershell
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" install -PayloadRoot "<PAYLOAD_ROOT>" -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" configure -InstallRoot "<INSTALL_ROOT>" -ConfigFile "<RUNTIME_CONFIG_FILE>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" doctor -InstallRoot "<INSTALL_ROOT>" -Scope Platform
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" verify -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" start -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" stop -InstallRoot "<INSTALL_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" backup -InstallRoot "<INSTALL_ROOT>" -BackupRoot "<BACKUP_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" restore -InstallRoot "<INSTALL_ROOT>" -BackupPath "<BACKUP_PATH>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" rollback -InstallRoot "<INSTALL_ROOT>" -ReleaseId "<RELEASE_ID>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" generation-plan -InstallRoot "<INSTALL_ROOT>" -InputFile "<ONBOARDING_INPUT_FILE>" -OutputRoot "<ONBOARDING_PLAN_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" generation-seal -InstallRoot "<INSTALL_ROOT>" -PlanFile "<GENERATION_PLAN_PATH>" -ConfirmReviewDigest "<REVIEW_DIGEST>" -OutputRoot "<GENERATION_PROFILE_ROOT>"
powershell.exe -NoProfile -NonInteractive -File "<PAYLOAD_ROOT>\release\AIAutoTest.ps1" generation-verify -InstallRoot "<INSTALL_ROOT>" -ProfileFile "<GENERATION_PROFILE_PATH>"
```

Run `stop` before `backup`, `restore`, or `rollback`. Although the operator
parameter is named `-ReleaseId`, its only valid value is the exact 64-hex
`RELEASE_DIGEST` from a verified lifecycle result. It is never the health
identity shaped as `product.id@version`, and there is no implicit “previous
release”.

## Result handling

Treat stdout as UTF-8 `KEY=VALUE` records. Success or idempotent no-op begins
with `INTRANET_LIFECYCLE=PASS` or `INTRANET_LIFECYCLE=NOOP`; failure begins
with `INTRANET_LIFECYCLE=FAIL` and a stable `CODE`. Backup and restore results
must retain the returned identifier, path, and receipt path as an atomic
evidence set; rollback must retain `RELEASE_DIGEST`, `RELEASE_PATH`, and its
receipt path. Never convert a nonzero exit into success.

Stable process exit codes are:

| Code | Meaning |
|---:|---|
| 0 | verified success or verified no-op |
| 2 | invalid command, argument, or configuration schema |
| 10 | not ready |
| 11 | lifecycle or running-state conflict |
| 12 | payload, installation, pointer, or receipt integrity failure |
| 13 | backup or restore integrity failure |
| 14 | recovery required or running identity cannot be proven |
| 15 | internal lifecycle failure |

## Generation gate

The normal lifecycle ends after model-off verification and operation. Starting
the service and opening or refreshing the workbench must remain model-off; the
initial Generation doctor state is `NOT_RUN`. Only the warned, explicit
Generation-preflight action and candidate generation may invoke the reviewed
OpenCode/model path. OpenCode interoperability is a separate, explicitly
authorized Generation gate bound to a supported combination. Merely finding
OpenCode or its environment references does not open that gate. Stop and
request the exact authorization instead of invoking it or claiming
compatibility. External interoperability proof remains a separate project gate;
a local operator action must not be promoted into that proof.

`generation-plan` emits a `REVIEW_DIGEST`; a human must review the frozen plan.
After the exact digest is confirmed and every declared environment reference is
bound, `generation-seal` authors
`intranet-execution-isolation-contract-attestation.v1` with assurance class
`operator-reviewed-contract`. Its four non-enforcing reviewed declarations are
`runtime-stage-contract-reviewed`, `deployment-policy-contract-reviewed`,
`allowlist-contract-reviewed`, and `out-of-band-contract-reviewed`; the full
payload is protected by a digest and HMAC. `generation-verify` rechecks the exact
inventory, schema, digest, HMAC, capability bindings, policy references, and
anti-drift state. Success reports
`GENERATION_VERIFICATION_MODE=local-schema-digest-hmac-binding-anti-drift` and
`OS_VERIFICATION_EXECUTED=false`.

This attestation is a local configuration contract, not an OS-enforcement
claim. The OS-enforced canary is a separate external gate with status
`NOT_REQUESTED`; it is absent from the ordinary bundle, is not a Generation
prerequisite, and must never be invoked by these commands.

Read `README.md` and the documents under `docs/` before making any change.
