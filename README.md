# intranet-script-core

`intranet-script-core` is an MVP1, standalone Windows product for an external
OpenCode 1.18.9 host. 核心仅限自动化脚本生成及其确定性生命周期：从冻结的自动化任务生成、人工批准、验证、运行和维护 Playwright 脚本。

OpenCode is an external prerequisite and is not bundled in the release. The
product keeps provider credentials and model selection outside the repository
and outside the install payload. The generated scripts remain reviewable,
versioned product artifacts; running an already generated script is model-off.

## Install the prerelease

Download exactly these three custom assets from the matching GitHub prerelease:

- `intranet-script-core-0.1.0-rc.4.zip`
- `intranet-script-core-0.1.0-rc.4.zip.sha256`
- `intranet-script-core-0.1.0-rc.4.build-receipt.json`

Do not install from GitHub's automatic source archives. Verify the checksum and
receipt, extract the ZIP to a fresh directory, then follow
`release/docs/INSTALLATION.zh-CN.md`. The dispatcher supports deterministic
install, configure, doctor, verify, start, stop, backup, restore, and rollback
operations without invoking a model.

## Supported generation contract

- Host: OpenCode 1.18.9, supplied and authenticated by the operator.
- Generator assets: the exact Playwright 1.61.0 Planner → Generator → Healer
  prompts and tool contract.
- Browser/runtime: the reviewed Node.js 24.14.1 and Playwright 1.61.0 offline
  closure bundled in the install ZIP.
- Network boundary: the control service binds to loopback; target and model
  endpoints are operator-supplied references, never repository literals.

The local deployment proof uses
`intranet-execution-isolation-contract-attestation.v1` with the
`operator-reviewed-contract` trust mode and the
`local-schema-digest-hmac-binding-anti-drift` mechanism. The reviewed
declarations are `runtime-stage-contract-reviewed`,
`deployment-policy-contract-reviewed`, `allowlist-contract-reviewed`, and
`out-of-band-contract-reviewed`. An ordinary offline validation records
`OS_VERIFICATION_EXECUTED=false`; it does not require an OS canary. Target
configuration uses `INTRANET_TARGET_BASE_URL`, with
`AIAUTOTEST_TARGET_BASE_URL` retained as the packaged compatibility alias.

## Repository verification

This repository contains the complete product source, tests, release builder,
legal notices, SBOM, and offline lifecycle tooling. It intentionally has a
single product-only root commit for rc.4.

```powershell
npm test
npm run typecheck
npm run guard:positioning
npm run guard:repository
```

The root `LICENSE` is Apache-2.0. Third-party notices and the narrowly reviewed
Playwright vendor exception are documented in `NOTICE` and the release legal
materials.
