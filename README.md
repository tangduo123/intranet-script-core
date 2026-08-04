# intranet-script-core

`intranet-script-core` is an MVP1, standalone Windows product for an external
OpenCode host validated by the shipped capability contract. 核心仅限自动化脚本生成及其确定性生命周期：从冻结的自动化任务生成、人工批准、验证、运行和维护 Playwright 脚本。

OpenCode is an external prerequisite and is not bundled in the release. The
product keeps provider credentials and model selection outside the repository
and outside the install payload. The generated scripts remain reviewable,
versioned product artifacts; running an already generated script is model-off.

## Customer start here

[客户自助：从 Release 链接到首次 Generation](release/docs/USER-GUIDE.zh-CN.md)
is the single ordered customer journey. It covers asset verification, install,
OpenCode provenance and provider/model discovery without a model call, guided
Generation onboarding, local sealing, start, and the exact point where the
customer may choose to hand off to the first real Generation preflight.

Already running rc.8? Follow the packaged [rc.8 to rc.14 upgrade
path](release/docs/INSTALLATION.zh-CN.md#rc8-到-rc14-升级); it preserves the old
content digest for rollback and recreates, rather than silently reusing, the
release-bound Generation profile.

rc.9, rc.10, rc.11, rc.12, and rc.13 are immutable local failed candidates. None
was published; none may be downloaded or installed. rc.14 is the distinct release
candidate and does not rewrite, move, delete, rebuild, or reuse any failed identity.
rc.13 failed closed because its clean-checkout LF data-loader digest
`51778e893ee12b6dcfd4aeb202ca665ab6251aa31529352f237c25bcec115831`
did not match the stale CRLF working-tree digest
`826f5d817343f525080a46e295c898b21dfd49c681a3e951ad46f828e651f79a`.

## Install the prerelease

Download exactly these three custom assets from the matching GitHub prerelease:

- `intranet-script-core-0.1.0-rc.14.zip`
- `intranet-script-core-0.1.0-rc.14.zip.sha256`
- `intranet-script-core-0.1.0-rc.14.build-receipt.json`

Do not install from GitHub's automatic source archives. Verify the checksum and
receipt, extract the ZIP to a fresh directory, then follow the ordered customer
guide above. [Installation reference](release/docs/INSTALLATION.zh-CN.md)
documents the narrower install contract. The dispatcher supports deterministic
install, configure, doctor, verify, start, stop, backup, restore, and rollback
operations without invoking a model.

## Supported generation contract

- Host: an operator-supplied OpenCode native executable that passes the shipped
  CLI, JSON/event, transcript, permission/agent, Generation and configuration-
  isolation capability contract. OpenCode 1.18.9 remains the verified reference
  version; the observed version is provenance, not the sole admission rule.
- Generator assets: the exact Playwright 1.61.0 Planner → Generator → Healer
  prompts and tool contract.
- Browser/runtime: the reviewed Node.js 24.14.1 and Playwright 1.61.0 offline
  closure bundled in the install ZIP.
- Network boundary: the control service binds to loopback. A SUT target may be
  `neutral-loopback` or an operator-reviewed `reviewed-intranet`; the latter
  receives a generated, digest-bound network policy. Resolved target and model
  endpoint values remain environment-only, never repository literals.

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
legal notices, SBOM, and offline lifecycle tooling. Its intentionally constrained
history is the frozen product-only rc.4 root, the retained failed rc.5 and rc.6
audit commits, the immutable rc.7 customer-self-service release, the immutable
rc.8 capability/profile release, the immutable failed rc.9 through rc.13 audit
commits, and the single product-only rc.14 release candidate child of rc.13.

```powershell
npm test
npm run typecheck
npm run guard:positioning
npm run guard:repository
```

The root `LICENSE` is Apache-2.0. Third-party notices and the narrowly reviewed
Playwright vendor exception are documented in `NOTICE` and the release legal
materials.
