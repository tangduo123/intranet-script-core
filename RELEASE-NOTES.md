# intranet-script-core 0.1.0-rc.43

`0.1.0-rc.43` is the sole fix-forward successor to rc.42. Rc.42 is an
immutable failed version frozen at commit
`e95fd44c8706a4a774986ddffe007ee600d85a44`, tree
`b35baf0917bbcae065e48ef89e1b62aaee5e9228`, sole parent
`51e31037a997df6ff50cfca015234c384e4ba23f`, in the exact 38-commit history.

Rc.42 tombstone status: `LOCAL_FAILED_D_MAIN_PATH_GENERATION_STATIC_VALIDATION`.
Exactly two rc.42 D-main-path Generation invocations were consumed and will
not be rerun. At its 300-second request limit, the external caller cancelled
the first. The second completed after 423459 ms and failed
closed with three static blockers; its bounded diagnostics recorded attempt 2
and recovery true. No generated script was accepted or run.

The rc.42 annotated tag object
`1fa1a69e0f1ff48e2cba5e50c7c39b24ca237bbc` existed only in an isolated
candidate. There is no authoritative local rc.42 tag, no push, no remote rc.42
tag, no GitHub Release, and no published asset. The complete rc.42 body and all
prior release notes are preserved byte-for-byte below.

OpenCode drives Playwright to generate an automation script from a test case.
输入用例，生成 Playwright 自动化脚本。

What changes in rc.43:

- Static validation distinguishes safe data iteration such as `forEach` from
  Playwright multi-match action misuse, while still making genuine ambiguous
  or multi-match action patterns fail closed.
- The Generation prompt states the same executable-script constraints before
  OpenCode produces the reviewable Playwright spec; no second reasoning system
  or target-specific workflow is added.
- Repository and publication governance bind rc.43 directly to frozen rc.42
  while permanently rejecting every rc.42 tag and GitHub Release.

The expected publication set remains exactly three assets:

- `intranet-script-core-0.1.0-rc.43.zip`
- `intranet-script-core-0.1.0-rc.43.zip.sha256`
- `intranet-script-core-0.1.0-rc.43.build-receipt.json`

No successful rc.43 D-main-path validation, artifact build, push, tag, GitHub
Release, or asset publication is claimed here. No rc.43 publication claim is
made.

# intranet-script-core 0.1.0-rc.42

`0.1.0-rc.42` is the sole fix-forward successor to rc.41. Rc.41 is an
immutable failed version frozen at commit
`51e31037a997df6ff50cfca015234c384e4ba23f`, tree
`ca19c37ae99dfd53d6a648bc161202d8a5a2708d`, sole parent
`1a3a670ba0a2663116f933b1731e7a391d60c139`, in the exact 37-commit history.

Rc.41 tombstone status: `LOCAL_FAILED_SOURCE_CANARY_DEVELOP_ROLE_TOOL`.
Exactly one rc.41 source-canary invocation was consumed and will not be rerun.
It returned `FAIL` with safe code `GENERATION_OPENCODE_ROLE_TOOL_FAILED` at
stage `develop`. No model or SUT result was persisted, and the bounded evidence
cannot reconstruct whether the SUT was accessed. The complete rc.41 tombstone
and candidate body are preserved byte-for-byte below. There is no rc.41 tag,
no push, no GitHub Release, and no published asset.

OpenCode drives Playwright to generate an automation script from a test case.
输入用例，生成 Playwright 自动化脚本。

What changes in rc.42:

- Runtime handling adds strict same-session official invalid-marker
  reconciliation. It recognizes the exact official synthetic completed marker
  only when its embedded tool is already authorized for the current role;
  unknown, malformed, cross-session, and non-allowlisted markers remain
  rejected.
- Safe diagnostic propagation now carries the bounded role, predicate,
  recovery, and attempt fields end to end while keeping raw output and private
  configuration outside the public failure envelope.
- Repository and publication governance bind rc.42 directly to frozen rc.41
  while permanently rejecting every rc.41 tag and GitHub Release.

The expected publication set remains exactly three assets:

- `intranet-script-core-0.1.0-rc.42.zip`
- `intranet-script-core-0.1.0-rc.42.zip.sha256`
- `intranet-script-core-0.1.0-rc.42.build-receipt.json`

No successful rc.42 source canary, artifact build, downloaded offline
transition, real 5/5 validation, push, tag, GitHub Release, or asset publication
is claimed here. No rc.42 publication claim is made.

# intranet-script-core 0.1.0-rc.41

Rc.41 tombstone status: `LOCAL_FAILED_SOURCE_CANARY_DEVELOP_ROLE_TOOL`.
Exactly one rc.41 source-canary invocation returned `FAIL` with safe code
`GENERATION_OPENCODE_ROLE_TOOL_FAILED` at stage `develop` after 397,822 ms.
Develop attempts were `1`; ScriptVersion counts remained `0` before and `0`
after, runtime staging entries were `0`, and the source, state, and last-good
bytes remained unchanged. The bounded safe stdout capture was 1,332 bytes with
SHA-256 `d4d5a84077652f59dc8e48b0c595c69f011db1f4142a3f3966978e84a858db27`;
stderr bytes were `0`. There was no retry and no top-up. No model or SUT result
was persisted, but a model-backed develop was invoked; the bounded evidence
cannot reconstruct whether the SUT was accessed. The outer wrapper irreversibly
dropped the optional safe role, predicate, recovery, and attempt fields. Those
fields are unknown, so this tombstone makes no role or tool attribution. The
root cause remains under diagnosis and is not asserted here. Rc.41 is consumed
and will not be published, tagged, or released; it requires an rc.42
fix-forward.

`0.1.0-rc.41` is the sole fix-forward successor to rc.40. Rc.40 is an
immutable failed version frozen at commit
`1a3a670ba0a2663116f933b1731e7a391d60c139`, tree
`036367028847ab8a1819f0534898deaf276c1c4a`, sole parent
`04082eb7ad7b0488fd814e13daaacfc66babe713`, in the exact 36-commit history.
There is no rc.40 tag, no push, no GitHub Release, and no published assets.
The rc.40 artifact canary will not be rerun.

Rc.40 tombstone status:
`LOCAL_FAILED_ARTIFACT_CANARY_DEEP_VERIFY`.

Exactly one rc.40 artifact-canary attempt returned `FAIL` with safe code
`RC40_ARTIFACT_CANARY_ARTIFACT_DRIFT` at stage `deep-verify`. The model-backed
generation attempt count was `0`, and the consecutive pass count was `0`. No
model and no SUT calls occurred. The exact three candidate assets remained
valid under the release artifact verifier and were not modified or published.

The root cause was outside the product: the external validation harness
incorrectly required the build-time release CLI and supporting modules inside
the runtime payload. Those build-only files belong to the validated source
checkout and are intentionally absent from the manifest-bound runtime payload.
No private values, local paths, or raw output are part of this tombstone.

OpenCode drives Playwright to generate an automation script from a test case.
输入用例，生成 Playwright 自动化脚本。

What changes in rc.41:

- Product runtime behavior remains the reviewed rc.40 behavior. Rc.41 supplies
  a fresh release identity after the external validation-harness false
  rejection.
- Candidate validation checks build-time release tooling in the source
  checkout and checks the runtime payload against its own manifest boundary.
- Repository and publication governance bind rc.41 directly to frozen rc.40
  while permanently rejecting every rc.40 tag and GitHub Release.

The expected publication set remains exactly three assets:

- `intranet-script-core-0.1.0-rc.41.zip`
- `intranet-script-core-0.1.0-rc.41.zip.sha256`
- `intranet-script-core-0.1.0-rc.41.build-receipt.json`

No successful rc.41 source canary, artifact build, downloaded offline
transition, real 5/5 validation, push, tag, GitHub Release, or asset publication
is claimed here. No rc.41 publication claim is made.

# intranet-script-core 0.1.0-rc.40

`0.1.0-rc.40` is the sole fix-forward successor to rc.39. Rc.39 is an
immutable failed version frozen at commit
`04082eb7ad7b0488fd814e13daaacfc66babe713`, tree
`388a7e6e3e9fe467355e0fbef64290a6185fc20a`, sole parent
`f9a79c6dfe4d914ad9bb849bb923f91d2caa800d`, in the exact 35-commit history.
There is no rc.39 tag, no push, no GitHub Release, and no assets. The rc.39
canary will not be rerun.

Rc.39 tombstone status:
`LOCAL_FAILED_SOURCE_CANARY_DEVELOP_EXPORT_VALIDATION`.

Exactly one rc.39 source-canary attempt returned `FAIL` with safe code
`GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED` at stage `develop` after
209,572 ms. Develop attempts were `1`; ScriptVersion counts before and after
remained `0`. The state and last-good bytes, the source snapshot, and all
bound input identities remained unchanged, and runtime staging entries were
`0` after cleanup.

A model-backed develop attempt ran. Whether the SUT was reached remains
unknown; the exact role and underlying tool remain unknown. An OpenCode
synthetic `invalid` tool part is the leading hypothesis, but it is not recorded
as fact. Rc.40 does not reinterpret that bounded rc.39 evidence or claim that
the wrapper caused the rc.39 failure.

OpenCode drives Playwright to generate an automation script from a test case.
输入用例，生成 Playwright 自动化脚本。

What changes in rc.40:

- The runtime applies a strictly narrow interpretation of an official OpenCode
  `invalid` wrapper only when its completed part has the exact schema, exact
  title and output binding, bounded fields, and an underlying tool admitted by
  the current role allowlist. A qualifying wrapper enters the existing bounded
  role-tool recovery on one clean fresh stage.
- Malformed, unbound, unauthorized, structurally conflicting, or later real
  tool events remain fail closed. Repeated qualifying failures remain bounded
  and cannot become provisional browser-assertion evidence.
- Dedicated, allowlisted safe-detail serializers cover both unauthorized
  export tools and bounded role-tool failures. The raw error, raw output, and
  exact tool name are not retained in the public failure receipt.
- Repository and publication governance bind rc.40 directly to frozen rc.39
  while permanently rejecting every rc.39 tag, GitHub Release, and asset set.

The expected publication set remains exactly three assets:

- `intranet-script-core-0.1.0-rc.40.zip`
- `intranet-script-core-0.1.0-rc.40.zip.sha256`
- `intranet-script-core-0.1.0-rc.40.build-receipt.json`

No rc.40 source canary, artifact build, downloaded offline transition, real
5/5 validation, push, tag, GitHub Release, or asset publication is claimed
here. No rc.40 publication claim is made.

# intranet-script-core 0.1.0-rc.39

`0.1.0-rc.39` is the sole fix-forward successor to rc.38. Rc.38 is an
immutable failed version frozen at commit
`f9a79c6dfe4d914ad9bb849bb923f91d2caa800d`, tree
`347164fd98766ba32fb229fb155e7881b2e9546c`, sole parent
`6e092da2ab2c27ffc0153e47c9f4d14bf7bf66ec`, in the exact 34-commit history.
There is no rc.38 tag, no push, and no GitHub Release.

Rc.38's exactly one source canary used proxy inheritance mode `0` and returned
underlying blocker `GENERATION_OPENCODE_REGION_UNAVAILABLE` at `preflight`.
Develop attempts remained `0`; no
model or SUT calls occurred. State, last-good bytes, ScriptVersion count, and
runtime staging remained unchanged, and that canary will not be rerun.

Rc.39 tombstone status:
`LOCAL_FAILED_SOURCE_CANARY_DEVELOP_EXPORT_VALIDATION`.

Exactly one rc.39 source-canary attempt returned `FAIL` with safe code
`GENERATION_OPENCODE_EXPORT_TOOL_UNAUTHORIZED` at stage `develop` after
209,572 ms. Develop attempts were `1`; ScriptVersion counts before and after
remained `0`. The state and last-good bytes, the source snapshot, and all
bound input identities remained unchanged, and runtime staging entries were
`0` after cleanup.

A model-backed develop attempt ran. The bounded safe receipt cannot prove
whether the SUT was reached; the exact role and underlying tool were not
retained. An OpenCode synthetic `invalid` tool part is the leading hypothesis,
but it is not recorded as fact and the underlying tool remains unknown. The
rc.39 canary will not be rerun. There is no rc.39 tag, no push, and no GitHub
Release.

What changes in rc.39:

- Release qualification now freezes proxy inheritance mode `1`, proven by a
  model-off preflight before its single source canary. This changes the
  qualification invocation only; product runtime behavior and the reviewed
  carrier implementation remain byte-identical to rc.38.
- The rc.39 one-shot launcher retains and strictly parses the harness's bounded
  safe result even when the child exits unsuccessfully, without retaining raw
  process output or private configuration.
- Repository and publication governance bind rc.39 directly to the frozen rc.38
  commit while permanently rejecting any rc.38 tag or Release.

The expected publication set remains exactly three assets:

- `intranet-script-core-0.1.0-rc.39.zip`
- `intranet-script-core-0.1.0-rc.39.zip.sha256`
- `intranet-script-core-0.1.0-rc.39.build-receipt.json`

The full repository gate returned `PASS` before the source canary. Artifact
build, downloaded offline transition, and real 5/5 validation did not start.
No rc.39 publication claim is made here.

# intranet-script-core 0.1.0-rc.38

Rc.38 tombstone status: `LOCAL_FAILED_SOURCE_CANARY_PREFLIGHT`.

Exactly one source-canary attempt returned `FAIL` with safe code
`CANARY_PREFLIGHT_NOT_READY` and underlying blocker
`GENERATION_OPENCODE_REGION_UNAVAILABLE` at stage `preflight`, with proxy
inheritance mode `0`. Develop attempts remained `0`. No model or SUT calls
occurred. The state and last-good bytes remained unchanged. No runtime staging
entries remained after cleanup. The canary will not be rerun.

`0.1.0-rc.38` is the fix-forward successor to the immutable failed rc.37
candidate. Rc.37 is frozen because its post-build offline transition stopped;
it is not amended or published.

Rc.37 tombstone status:
`LOCAL_FAILED_POST_BUILD_OFFLINE_TRANSITION_COMPATIBILITY`. Its source identity
is commit `6e092da2ab2c27ffc0153e47c9f4d14bf7bf66ec`, tree
`1fab8a7b5b6e355ee0bb72b6490e864b4fdc1267`, sole parent
`d22ac9fdce1144f8b67bfee3b365559ee92f5b9b`, in the exact 33-commit history.

The single source canary returned `PASS`. The full repository gate, two
byte-identical builds, and release smoke also returned `PASS`. The offline
transition then stopped at `rollback-baseline-to-candidate-pass` with outer
code `OFFLINE_TRANSITION_DISPATCHER_FAILED` and child code
`LIFECYCLE_ROLLBACK_RELEASE_INVALID`. Installed current remained rc.32. The
real 5/5 validation did not start. This tombstone makes no more specific claim
about the stopped transition.

The mirror-only annotated tag object
`feb2c1e547f7b7788088b3c2fde3d2314f2614b6` is local audit evidence only. It is
not an authoritative tag and does not authorize a push or Release. There is no
authoritative rc.37 tag, no push, and no GitHub Release.

What changes in rc.38:

- The Windows Job Runner is now a product-asset lowercase hexadecimal carrier
  with exactly one terminal LF. The raw PE is absent from Git and from the
  release payload.
- Job Runner manifest v2 retains protocol v1 and binds both representations:
  the carrier path, bytes, and SHA-256, and the decoded executable path, bytes,
  and SHA-256. Loading also independently verifies the MZ header, PE signature,
  AMD64 machine, PE32+ format, executable and non-DLL characteristics, and a
  COFF timestamp of zero.
- Carrier bytes are decoded and verified in memory. The owner marker is
  written before any raw executable write. Each owner-bound private stage is
  raw-only: it contains the reviewed manifest and decoded executable, never
  the carrier.
- Every Windows managed child receives an explicit supervisor binding. Its
  exact two-file closure and stable file identity are checked before and after
  use, with no sidecars. The binding has no working directory, product root, or
  environment fallback.
- Owned Playwright Job Runner cleanup covers success, failure, timeout, and
  cancellation. A bounded dead-owner reaper removes only expired exact
  closures; live, unowned, linked, or extra-content directories are preserved.
- There is no target compiler. Decoded executable bytes come only from the
  reviewed carrier; the private-stage raw copy is reverified before use.
- The offline transition compatibility gate is not weakened.

If all remaining validation succeeds, the expected publication set contains
exactly three assets:

- `intranet-script-core-0.1.0-rc.38.zip`
- `intranet-script-core-0.1.0-rc.38.zip.sha256`
- `intranet-script-core-0.1.0-rc.38.build-receipt.json`

The real 5/5 validation has not yet run. No rc.38 publication claim is made
here.

# intranet-script-core 0.1.0-rc.37

`0.1.0-rc.37` is the fix-forward successor to the immutable failed rc.36
candidate. Rc.36 is frozen because its first source canary failed; it is not
amended, tagged, pushed, or published.

The rc.36 source identity is commit
`d22ac9fdce1144f8b67bfee3b365559ee92f5b9b`, tree
`748bd9a1df0c92e70a59c3bf2d898ac98121e578`, sole parent
`08d4ca928d4eec5e96506cdaf726c64f14837924`, in the exact 32-commit history.

Exactly one source-canary attempt returned `FAIL` with code
`GENERATION_PLAYWRIGHT_VALIDATION_MISSING` after 196,268 ms.
No ScriptVersion was created. The source, state, and stage identities showed no
drift. This tombstone makes no more specific claim about the failure.

There is no authoritative rc.36 tag, no push, and no GitHub Release. Repository
governance forbids an rc.36 tag and requires rc.37 to be its unique 33rd-commit
sole child. Publication verification likewise rejects any rc.36 tag or Release
and binds rc.37 to the frozen rc.36 parent. The request budgets remain 58, 59,
and at most 60 GitHub Core API requests: 58 for the anonymous happy path, 59
for one bounded verified resume, and 60 as the strict ceiling.

What changes in rc.37:

- The final direct Playwright child resolves approved Windows bootstrap
  environment keys through a case-insensitive canonical allowlist. If
  differently cased entries for the same logical key carry different values,
  setup fails closed; unapproved environment entries are not forwarded.
- The primary `GENERATION_PLAYWRIGHT_VALIDATION_MISSING` code is retained.
  Diagnostics expose only the strictly allowlisted `processOutcome` values
  `spawn-failed`, `exit-nonzero`, `exit-zero`, or `other-managed-failure`; and
  the `reportOutcome` values `absent` or `invalid`. `other-managed-failure`
  applies only to `PROCESS_OUTPUT_LIMIT`, `PROCESS_STDIN_FAILED`, or
  `PROCESS_TREE_CLEANUP_FAILED`; an arbitrary `PROCESS_*` code is rejected.
  The record contains fixed role and stage; stdout byte counts are hard-bounded
  to 8 MiB and stderr byte counts to 1 MiB. It includes no raw output, executable
  arguments, or identifiers.

No rc.37 publication claim is made here.

# intranet-script-core 0.1.0-rc.36

`0.1.0-rc.36` is the fix-forward successor to the immutable failed rc.35
candidate. Rc.35 is frozen because its first post-gate source canary failed; it
is not amended, tagged, pushed, or published.

Rc.35 tombstone status: `LOCAL_FAILED_POST_GATE_REAL_GENERATION_CANARY`.
Its source identity is commit
`08d4ca928d4eec5e96506cdaf726c64f14837924`, tree
`b2d7f3c2a5fe53bc69c56ed7d3eee1f17b85ef55`, sole parent
`c429bf69ea24a3a5325789701fca52faae9b0568`, in the exact 31-commit history.

The single source-canary attempt used a caller-selected external model; the
product has no product model default. Request
`GEN-09BF7CD132E508B05A3F2A88` reached preflightReady=`true`, harness stage
`develop`, developAttempts=`1`, and stopped after 176,729 ms with code
`GENERATION_OPENCODE_EXPORT_TOOL_SEQUENCE_INVALID`, safe role `generator`, and
the proven bounded predicate `ROLE_EVIDENCE_INVALID`. The Generator checkpoint
failed the static/execution-policy gate. The Healer ran `test_run` once without
`debug` or `edit`, and final official validation did not start. This evidence
does not identify a more specific execution blocker.

No ScriptVersion was created. State and last-good raw digest remained
unchanged. The source aggregate remained
`1161bc2d4ea15e26ad86089f2d23cff1af047b94680bcd7a0ece14323ad18b0a`.
Staging was empty after cleanup. The canary stopped at that first failure with
no retry or top-up.

What changes in rc.36:

- Before the Healer runs, the Generator checkpoint now passes a full static
  and execution-policy gate. A rejected checkpoint gets exactly one isolated
  clean-stage regeneration under the original deadline and the same cleanup
  obligations; the failed stage is not reused.
- The final Healer spec passes the full static and execution-policy gate before
  official Playwright validation can start. The downstream final and receipt
  acceptance boundaries remain fail-closed.
- The Healer pre-test boundary is now a runtime-internal authenticated broker.
  Each connection carries one bounded canonical JSONL request and response
  authenticated with HMAC. The launcher must complete an accepted `prepare`
  before it can spawn the Playwright MCP child; broker endpoint and token
  controls are not forwarded. The accepted preparation binds the child to a
  stage-external private execution mirror and its exact Healer-only config.
- Before an accepted test-loading request reaches Playwright, the broker
  stable-reads the current governed spec, revalidates the frozen stage manifest
  and full static policy, and materializes the same accepted bytes as a
  digest-named validated snapshot in the private mirror. The Healer-only config
  discovers only that generated snapshot directory. `test_run` enforces the
  exact governed spec and project binding on the authenticated request before
  the launcher substitutes the accepted snapshot path; `test_debug` remains
  bound to the active validated snapshot.
- `test_list` is disabled in the Healer tool and permission configuration,
  removed from the role harness contract, and rejected by the launcher before
  Playwright. `test_run` and `test_debug` remain available behind the broker.
- Only one `test_*` request may be in flight. Only the matching response id can
  release it; reuse of the same pending id and a second test-loading request are
  rejected. Batch, malformed, and duplicate terminal frames remain fail-closed,
  with the complete Playwright child tree cleaned up on rejection.
- A canonical owner marker binds each private mirror to its mirror name, stage,
  PID, and random owner tokens. Exact cleanup uses that identity. The bounded
  orphan sweep removes only an expired mirror whose owner PID is dead and whose
  bound stage owner is inactive; live or ambiguous directories are retained.
- The shipped contracts advance together to
  `target-independent-official-v8`,
  `playwright-1.61.0-opencode-governed-v2`, and
  `playwright-1.61.0-official-pgh-v6`.
- These controls confine product-owned requests, child processes, and paths.
  This release does not claim to defend against a separate malicious process
  running as the same OS user; that stronger threat requires OS-level
  isolation such as a separate account, ACL boundary, or container.
- Verified `setupBinding` remains the plan authority. Zero explicit plan reads
  are valid; every late or sliced read through any plan-like alias is validated
  against the bound plan, while the stale read-order and first-line anchor are
  no longer acceptance requirements.
- Rejections expose a bounded safe diagnostic with the failed predicate and
  counts, with no raw role content.
- OpenCode remains an external prerequisite discovered from `PATH`, and the
  runtime uses the caller-selected configuration. No executable location,
  OpenCode version, model selection, or target configuration is embedded in
  the product.

There is no authoritative rc.35 tag, no push, and no GitHub Release. Repository
governance freezes that identity, forbids an rc.35 tag, and requires rc.36 to be
its unique 32nd-commit sole child. Publication verification likewise binds
rc.36 to the frozen rc.35 parent and rejects any rc.35 tag or Release. The
request budgets remain 58, 59, and at most 60 GitHub Core API requests: 58 for
the anonymous happy path, 59 for one bounded verified resume, and 60 as the
strict ceiling.

Expected rc.36 release asset names are:

- `intranet-script-core-0.1.0-rc.36.build-receipt.json`
- `intranet-script-core-0.1.0-rc.36.zip`
- `intranet-script-core-0.1.0-rc.36.zip.sha256`

Five consecutive artifact-installed real runs have not yet passed. No rc.36
publication claim is made here.

# intranet-script-core 0.1.0-rc.35

`0.1.0-rc.35` is the fix-forward successor to the immutable failed rc.34
candidate. Rc.34 passed its deterministic source, repository, build, artifact,
and model-off gates, but its first formal real-generation canary failed before
any ScriptVersion could be created. It was not published.

Rc.34 tombstone status: `LOCAL_FAILED_POST_BUILD_REAL_GENERATION_CANARY`.

What changed in rc.35:

- The Generator transcript contract now follows the official OpenCode `read`
  input shape for the governed staged plan. An exact canonical absolute
  `filePath`, with optional non-negative `offset` and `limit` slice inputs, is
  accepted alongside the governed legacy relative spelling. A legal slice does
  not by itself satisfy the required plan-read anchor: the anchor must start at
  the first line (`offset` absent, `0`, or `1`) and be non-empty (`limit` absent
  or at least `1`). Therefore an `offset` greater than `1` or a `limit` of `0`
  remains a valid slice input but cannot alone prove the anchor. Rc.34
  incorrectly rejected that valid official form; paths outside the
  request-private stage, other files, traversal, mixed separators, unknown
  keys, and invalid slice values remain fail-closed.
- The role runner no longer equates an outer CLI process waiting for global
  idle with an incomplete governed role after the completed governed task has
  already been observed. Rc.35 recognizes completion from bounded protocol
  events, then still requires a complete transcript export, lifecycle
  verification, and final Playwright validation before any generation can be
  reported as successful. A missing, unsettled, unauthorized, or structurally
  invalid export remains a failure.
- A product-owned MCP boundary now makes Generator setup deterministic. The
  model submits the short schema-valid placeholder `plan:"product-bound"`;
  immediately before the official `generator_setup_page` call, the boundary
  replaces the model arguments with the verified Planner plan, seed, and
  project from the isolated stage. The official `tools/list` response, tool
  names, Playwright prompts, and MCP configuration remain unchanged. Plan and
  seed files must be canonical, single-link regular files with stable
  byte-for-byte snapshots and exact SHA-256 bindings; the Generator-only
  boundary environment is removed before the Playwright child is started.
- Windows Job Object isolation is now enforced by a reviewed first-party Job
  Runner whose source, normalized x64 executable, manifest, launcher binding,
  and release bytes are SHA-256 bound. The supported minimum is Windows 10
  build 14393 or Windows Server 2016. Normal completion, failure, timeout,
  cancellation, and parent death all close the complete process tree without
  PID ancestry guessing. Doctor verifies the operating-system capability and
  exact runner identity before any OpenCode or model process can start.
- New successful output uses a v4 transcript receipt and v4 generation
  evidence. Its exact `setupBinding` binds the reviewed launcher, Windows Job
  Runner manifest, plan, seed, and project to the final output. A current v7
  doctor requires v4 during both
  first persistence and stored-output revalidation, so a schema downgrade that
  renames v4 as v3 and recomputes an unkeyed digest is rejected. Genuine v2/v3
  historical receipts remain accepted only through their legacy policy path.
- Role-process and export failures now retain bounded role/stage diagnostics,
  lifecycle predicates, and cross-recovery attempt summaries without retaining
  tool input, tool output, prompts, paths, URLs, model output, or stderr. Each
  role receives an independent 30-minute run cap inside one non-resetting
  180-minute request deadline; final Playwright validation remains separately
  bounded and authoritative.
- OpenCode remains an external prerequisite discovered from `PATH`. The caller
  continues to select and pass its own provider/model, and the supported proxy
  inheritance switch remains caller-controlled; rc.35 does not pin or
  hard-code a local executable path, OpenCode version, provider, model, target,
  or proxy value.
- Repository governance freezes rc.34 as a failed tombstone, forbids an
  authoritative rc.34 tag ref, and requires rc.35 to be the sole direct child
  of the frozen rc.34 commit and the unique 31st commit. Candidate-draft and
  candidate-sealed rc.35 states retain exact annotated-tag checks.
- The publication verifier binds rc.35 to the frozen rc.34 parent and rejects
  any rc.34 tag or GitHub Release by reusing the already fetched inventories.
  Its anonymous happy path remains 58 GitHub Core API requests and one bounded
  verified resume remains 59, both within the maximum of 60.
- Versioned source and distributable metadata advance together to rc.35. The
  complete rc.34 release-notes suffix remains byte-for-byte frozen.

## rc.34 immutable failed tombstone

Rc.34 is frozen at commit
`c429bf69ea24a3a5325789701fca52faae9b0568`, tree
`49f81200864566686f01abf9a209671483aeff51`, and sole parent
`773b6c730a6a98f2eef5e9b41ad2947c6c9f17b6` in the 30-commit history. Its
isolated candidate annotated tag object
`9475247804a232d4f7e5867f8cd01a2d77ef8a25` is not an authoritative
repository tag ref.

Three full candidate gates each passed `1358/1358`: the pre-commit gate took
5,272,954.8761 ms, the clean candidate-draft gate took 5,320,330.899 ms, and
the clean candidate-sealed gate took 5,395,557.9575 ms. The clean install and
two deterministic builds also passed. Both builds produced the same
397,095,403-byte ZIP with SHA-256
`78fc25d796b79e88347e932a8e2bd3d76e5e7b79bd72d9098c888ee3c70ba021`,
the same 1,151-byte receipt with SHA-256
`31b4c65f0430d5b5d9a415564e37e47330c3b665dba45a3c21cb5c63830b542a`,
and release digest
`a6c7cc25a4ea9711daf3b31d24c28fac55616f792b0e7714c580d61b26e78c03`.
Model-off smoke and the rc.32-to-rc.34 lifecycle transition matrix passed.

For the authorized real canary, the user-selected external model was passed
through unchanged. With the product-supported caller-controlled proxy
inheritance enabled, preflight returned PASS; no provider, model, executable
path, proxy value, credential, or target was persisted as a product default.

Formal run 1 failed after 42,075 ms with audit `AUD-000037`, task
`AUT-000009`, request `GEN-2FE421F3F8E6BAAF1CFEF5AE`, code
`GENERATION_OPENCODE_STAGE_MANIFEST_INVALID`, phase `agent-flow`, and
`failureDetails` equal to `null`. There was no ScriptVersion. Runs 2 through 5
were not executed, and no standalone canary log or receipt was retained.

Subsequent isolated reproduction did not stably reproduce the manifest error.
It did expose the official OpenCode `read` compatibility defect and the outer
CLI completion defect described above. Later bounded source diagnostics found
five unique Generator setup errors classified only as
`malformed-tool-input-json`: the product had required the model to copy the
full Planner plan into tool JSON, and the model produced an unparseable wrapper.
One later completed setup still carried a plan mismatch. Generator read-log and
write checkpoints were observed, but Healer and final validation did not start;
the run was stopped because zero-error acceptance was already impossible.

A model-off direct MCP A/B check then used the exact shipped launcher, seed, and
configuration in three lifecycle shapes: a cold Generator, a normal Planner
close followed by Generator, and a product-style forced Planner process-tree
close followed by Generator. All three setup/read-log checks returned PASS.
Together these results locate the deterministic cause at the product-owned
model-to-tool serialization boundary, not at a local OpenCode executable,
provider, model, target, proxy, Playwright seed, or stable MCP lifecycle.

The repair therefore does not teach one selected model another prompt trick.
It removes the full-plan reserialization responsibility from every model and
binds exact stage-owned values at the MCP boundary. The external prerequisite
is still discovered from `PATH`; the caller still owns its provider/model
selection. Rc.35 does not hard-code an executable path, OpenCode version,
provider, model, target, or proxy value.

There is no authoritative rc.34 tag, no push, and no GitHub Release; origin remained
rc.32. Its commit, tree, parent, isolated tag-object evidence, passed build
evidence, failed real-canary facts, and complete 88,375-byte release-notes body
with SHA-256
`01f5200e8eeba8ca419fdaf88224fea585686490478684e326c48d439b843500`
are immutable audit facts, not permission to recreate or publish rc.34.

Rc.35 must remain unpublished until its clean exact-tag build, artifact and
lifecycle gates, and unchanged original-case acceptance all pass. The required
five consecutive real runs have not yet passed, and no rc.35 publication claim
can be made from this source block. The new MCP boundary has not yet completed
its post-fix real source canary in this uncommitted snapshot.

Expected rc.35 release asset names are:

- `intranet-script-core-0.1.0-rc.35.build-receipt.json`
- `intranet-script-core-0.1.0-rc.35.zip`
- `intranet-script-core-0.1.0-rc.35.zip.sha256`

No rc.35 publication claim is made here.

# intranet-script-core 0.1.0-rc.34

`0.1.0-rc.34` is the fix-forward successor to the immutable failed rc.33
candidate. Rc.33 reached an isolated clean tagged gate, but that gate exposed a
lifecycle-sensitive repository-policy test-oracle mismatch before any authoritative
publication operation was authorized.

Rc.33 tombstone status: `LOCAL_FAILED_CLEAN_TAGGED_NPM_GATE`.

What changed in rc.34:

- The actual-repository regression test now derives its expected lifecycle
  stage from the frozen predecessor, current commit, and exact current tag. It
  accepts only `pre-candidate`, `candidate-draft`, or `candidate-sealed` as
  dictated by those public repository facts, instead of hard-coding the stage
  that existed before the candidate commit was created.
- Repository governance freezes rc.33 as a failed tombstone, requires rc.34 to
  be its single direct child and the unique 30th commit, and forbids every
  authoritative rc.33 tag ref. Candidate-draft and candidate-sealed rc.34
  states remain separately checked, including exact annotated-tag identity.
- The publication verifier binds rc.34 to the frozen rc.33 parent and rejects
  any authoritative rc.33 tag or GitHub Release by reusing the already fetched
  tag and Release inventories. The anonymous happy path remains 58 GitHub Core
  API requests; one bounded verified resume remains 59, both within the strict
  maximum of 60 GitHub Core API requests.
- Versioned source and distributable metadata advance together to rc.34. The
  complete rc.33 release-notes suffix remains byte-for-byte frozen.

## rc.33 immutable failed tombstone

Rc.33 is frozen at commit
`773b6c730a6a98f2eef5e9b41ad2947c6c9f17b6`, tree
`e5763992f85a7399f82505fa3afaabdf88ce4ae2`, and sole parent
`205a085568c511e3d127b84a3e9ed110d4bc925e` in the 29-commit history. Its
isolated candidate annotated tag object
`728362710b3b580e3ec80b6a67b1825cd3ce78bc` is not an
authoritative repository tag ref.

The clean tagged `npm run gate` failed because the actual-repository test
hard-coded `pre-candidate` while the actual lifecycle stage was
`candidate-sealed`. The guard itself correctly reported the sealed candidate;
the failing assertion described the earlier checkout state rather than the
repository state in which the gate ran.

The completed clean tagged full gate reported `tests=1349`, `pass=1348`,
`fail=1`, `cancelled=0`, `skipped=0`, `todo=0`, and
`duration_ms=5139941.1713`; process exit `1`. Its sole failure was
`tests-node/intranet-publication-repository-guard.test.mjs:2005`,
`the current production repository is the frozen rc.32 pre-candidate for
rc.33`: actual `candidate-sealed`, expected `pre-candidate`.

The retained gate log is 237,624 bytes; its SHA-256 is
`989e18e38600e4f3e5c78449ede5358851204042bfdd8b68d4a5b700beec2c9f`.

Rc.33 therefore remains failed and non-publishable. There is no authoritative
rc.33 tag, no push of an rc.33 identity, and no GitHub Release for rc.33. Its
commit, tree, parent, isolated tag-object evidence, and complete 84,661-byte
release-notes body with SHA-256
`7edc4f5b4464a058e7fbb13d0d88129e529f13e0e150abdbc5fe141a18fbaf0f`
are audit facts, not permission to recreate or publish rc.33.

Rc.34 is the single direct child of the failed rc.33 commit and must remain the
unique 30th commit. If a clean exact-tag build, required canaries, lifecycle
gates, publication verification, exact branch-and-tag push, or explicit GitHub
Release step has not completed, rc.34 must not be published.

Expected rc.34 release asset names are:

- `intranet-script-core-0.1.0-rc.34.build-receipt.json`
- `intranet-script-core-0.1.0-rc.34.zip`
- `intranet-script-core-0.1.0-rc.34.zip.sha256`

No rc.34 publication claim is made here.

# intranet-script-core 0.1.0-rc.33

`0.1.0-rc.33` is the fix-forward successor to the immutable published rc.32
release. It addresses `AUD-000036`, whose A/B evidence established that
OpenCode can drive Playwright directly while the product's integration policy
could select a semantically wrong assertion tool and terminate before Healer
and final script validation.

What changed in rc.33:

- Generator policy now treats a negative assertion as a standard Playwright
  negative expectation backed by a non-throwing observation. It explicitly
  rejects using a positive `browser_verify_*` operation to prove that text or
  an element is absent, hidden, unequal, or zero-count; users do not have to
  rewrite the original business case to accommodate an assertion-tool limit.
- A recoverable role failure carries its safe failure classification, including
  the allowlisted `toolClass` and `errorClass`, into the fresh isolated stage.
  The recovery policy can therefore prohibit repetition of the failed semantic
  class without exposing a URL, selector, tool name, tool input/output, prompt,
  model transcript, authentication material, or test data.
- Browser assertion failure receives governed adjudication: structural,
  authorization, identity, and transcript failures remain immediately
  fail-closed, while eligible assertion evidence with a complete checkpoint can
  proceed through Healer and final Playwright spec verification. A missing or
  failing final spec remains fail-closed and cannot produce a false-green
  script.
- The v3 transcript receipt persists, for every role, the same generate
  request's error-tool-part count across all fresh stages as
  `observedErrorToolPartCount`, together with the final governed subset as
  `provisionalErrorToolPartCount`. The receipt exposes counts only; legacy v2
  receipts remain accepted unchanged and without reinterpretation.
- Deterministic regression coverage retains the isolated-recovery and
  redaction contracts. Release acceptance additionally requires the original
  test case unchanged, with no user-supplied tool workaround, to pass five
  consecutive real runs through Planner, Generator, Healer, and the final
  Playwright spec verification, with both error-tool-part counts equal to zero
  in every run. Those real runs are external release evidence, not something
  the model-off test suite can simulate.

## rc.32 immutable published baseline

Rc.32 remains immutable at commit
`205a085568c511e3d127b84a3e9ed110d4bc925e`, tree
`0fd0a0fe8c7650d6a761472d429e8cd0b46a4b51`, and sole parent
`dffc954474db4ec050760b83a2a990a93d5149a9`. Its annotated tag object is
`f2775946490380c5252cbd362d5350f56b2c70cb`.

GitHub Release `370808275` targets `main`, is a non-draft prerelease, was
created at `2026-08-14T19:57:46Z`, and was published at
`2026-08-14T20:30:21Z`. Its LF-normalized published body is 79,518 characters
and 80,206 UTF-8 bytes with SHA-256
`277555e49b769dde78d785ec77652a50a7eb298f1e022f858a0ddd4fd44ccd05`;
the historical ASCII-canonical fingerprint is 79,518 bytes with SHA-256
`9fa6995ddd6c20ebcbb9900ffb6f4f9e808313cedffe18405949d27c4d645677`.
The installable release digest is
`95ec81d413c14c5acb6b16c1d92df53ec35c24560af71d160e5f498f7586bd66`,
the archive SHA-256 is
`a0ca256a05006d6221bf71d6db095ef575683204716177b094d440c2008a96ba`,
and the purity digest is
`b5c27c12772b3161ce90e97b9dd3669757fddc9f392d7d263c63d4ee5064b7fa`.
The three immutable custom assets are:

- Build receipt asset `514885245`: 1,151 bytes, SHA-256
  `8f8bdccf882d7b0c9381788dda654c3eaf578d45cff02b26f21ba0c9b201f988`;
  created and updated at `2026-08-14T20:29:10Z`.
- ZIP asset `514885244`: 397,083,091 bytes, SHA-256
  `a0ca256a05006d6221bf71d6db095ef575683204716177b094d440c2008a96ba`;
  created at `2026-08-14T20:29:10Z` and updated at
  `2026-08-14T20:30:19Z`.
- Checksum sidecar asset `514885250`: 103 bytes, SHA-256
  `75c47b78febcf99d9740d6cba1f9ad332a0b4ee1ebb8fae713dccd9bb5537660`;
  created and updated at `2026-08-14T20:29:10Z`.

This source block itself does not authorize publication. Actual publication
state is established only by the exact annotated tag, GitHub Release, three
custom assets, and publication verifier evidence. If the unchanged original
case's five-run acceptance or any repository candidate, clean-tag build,
artifact canary, lifecycle, verification, exact-push, or explicit GitHub
release gate is not satisfied, the candidate must not be published.

# intranet-script-core 0.1.0-rc.32

`0.1.0-rc.32` is the fix-forward successor to the immutable published rc.31
release. It corrects the generation path exposed by model-off reproduction and
the supplied sanitized root-cause report while preserving the existing
Playwright Planner → Generator → Healer architecture.

What changed in rc.32:

- The packaged Playwright seed now reads `AIAUTOTEST_TARGET_BASE_URL` and
  automatically navigates to that absolute target before the generated test
  body begins. A loopback, model-off integration test proves that the complete
  configured subpath is requested, so the first page no longer remains on
  `about:blank` merely because Playwright `baseURL` is configured.
- Each Planner, Generator, and Healer transcript is audited immediately after
  that role finishes, before any downstream role is started. A Planner failure
  therefore cannot consume Generator or Healer work, and a Generator failure
  cannot consume Healer work in the same attempt.
- When an immediate audit finds a legal `error` ToolPart, the contaminated
  attempt is discarded and the full generation request is retried in a fresh
  isolated stage at most once for that failing role. A different role retains
  its own one-attempt recovery budget, all attempts share the original request
  deadline and the doctor lease admitted when the request started, and cleanup
  must be confirmed before recovery. A repeated role failure remains fail
  closed; recovery never reuses a prior stage, OpenCode session, or generated
  output.
- Generator guidance now states the negative assertion contract explicitly:
  absence or hidden-state checks use a non-throwing observation (or snapshot)
  followed by a standard negative Playwright expectation, rather than a
  positive visibility verifier whose expected failure creates an error event.
- Returned diagnostics expose only allowlisted role, event index, tool class,
  error class, role attempt, recovery state, and downstream-role count. They
  include no raw tool name, tool input/output, prompt, URL, or error text.
- The settings doctor now labels a successful model-off check as the yellow
  "基础连接已验证" state instead of the green "可以生成脚本" state. Target
  bootstrap, all three roles, and the final spec remain generation-time checks.
- The model-off release smoke fixture is extended around the real packaged seed
  and scripted fake OpenCode: it removes the fixture's compensating explicit
  navigation, proves one transient error recovery in a new isolated stage, and
  retains a persistent-error fail-closed case. This is deterministic release
  evidence, not a substitute for a real provider/model canary.

## rc.31 immutable published baseline

Rc.31 remains immutable at commit
`dffc954474db4ec050760b83a2a990a93d5149a9`, tree
`feee2f57754fa2a6664c91b041d881fd0acd3f13`, and sole parent
`69b16d9bb80c3291c48199d9d5c4359f6f4ee37d`. Its annotated tag object is
`668018a6f80ee676f8580d6217a5dd45430474a4`.

GitHub Release `370350100` targets `main`, is a non-draft prerelease, was
created at `2026-08-14T03:57:23Z`, and was published at
`2026-08-14T06:08:58Z`. Its LF-normalized published body is 75,056 characters
and 75,714 UTF-8 bytes with SHA-256
`29c564c4fc3aad141a3865293c44e18ed1abae7be0b867d323397e0d5dffe47a`;
the historical ASCII-canonical fingerprint is 75,056 bytes with SHA-256
`c630777d45352738dacc12b2c93de2ae1aae8c07c62221e9d6421dbb4f8f8509`.
The installable release digest is
`2a9f7feaa66969e60d20a064541e5e9b7da7d0c7eb74b2b69ca8735bb934bde8`,
the archive SHA-256 is
`c7fd0403156d2f40da2e7c30c34f084b65b1775a9a3f1af394d9772180f14aca`,
and the purity digest is
`28c7a2f1e4a3a52d05d59965ce02549f1324f5a9dd11a6c48c122f70369b2e38`.
The three immutable custom assets are:

- Build receipt asset `513916469`: 1,151 bytes, SHA-256
  `f11649468ad9b879bccca0e65caa92858d117496df5d85fe4d4e854c6e80e03f`.
- ZIP asset `513916471`: 397,072,262 bytes, SHA-256
  `c7fd0403156d2f40da2e7c30c34f084b65b1775a9a3f1af394d9772180f14aca`.
- Checksum sidecar asset `513916472`: 103 bytes, SHA-256
  `ac4442433276d952f831802bcc16a4aa5b4b52605df83566dfc0b10b1c4a22b9`.

Real OpenCode/provider/model interoperability and external SUT execution were
not run for this candidate. No rc.32 publication claim is made here.
Publication requires the repository's full candidate, clean-tag build,
artifact canary, lifecycle, verification, exact push, and explicit GitHub
release process to complete successfully.

# intranet-script-core 0.1.0-rc.31

`0.1.0-rc.31` is the fix-forward successor to the immutable unpublished failed
rc.30 candidate. Rc.30 passed its formal repository gate and produced two
byte-identical clean builds, but its first actual artifact smoke was a
release-blocking failure. Later diagnostic runs against that unchanged rc.30
artifact established that the product was correct and that two canary oracles
were wrong; those later diagnostics do not change rc.30's failed disposition
and do not authorize its promotion or publication.

What changed in rc.31:

- The artifact canary now observes Playwright MCP output in the product's real
  request-private `stage/.playwright-mcp` directory instead of expecting the
  nonexistent `stage/.playwright-mcp-output` directory. The same observation
  remains fail closed: discovery of the exact `mcp-failed` trace event makes
  the canary fail closed rather than accepting other happy-path evidence.
- The canary's generated-script fixture no longer asks the product to emit the
  statically invalid `fill(String(rec.data.value))` expression. It supplies a
  compliant data-driven value so the artifact smoke tests product execution,
  rather than deliberately triggering the product's hardcoded-data blocker.
- The production repository guard advances separately by fix-forward identity
  to rc.31. The GitHub publication verifier likewise admits only rc.31, binds
  its sole parent to the exact failed rc.30 commit, and rejects any rc.30 tag or
  GitHub Release by reusing the existing tag and Release inventories. The rc.28
  and rc.29 publication tombstones remain enforced and the anonymous API budget
  remains at most 60 requests.
- These changes correct release-smoke and publication-governance evidence.
  They do not change the rc.30 artifact or the product's fail-closed generation
  behavior.

## rc.30 immutable unpublished failed candidate

Rc.30 has final audit status `LOCAL_FAILED_POST_BUILD_RELEASE_SMOKE`. Its
immutable source identity is commit
`69b16d9bb80c3291c48199d9d5c4359f6f4ee37d`, tree
`f9b2b51b510738f3493d1754e78273316d1707e9`, and sole parent
`705bd35e44fdb9a0a7d00c62249472fc91fe2535` (the frozen failed rc.29 commit).
The candidate-mirror annotated tag object
`6ff387d546b8131ae93be6ca79a5946b650b6068` and the 26 commits in that
candidate history are immutable audit evidence.
The candidate-mirror object is not an authoritative tag ref and must not be
recreated, moved, or promoted.

The committed rc.30 formal `npm run gate` returned PASS after 4,529.6 seconds.
Its complete formal-gate log has SHA-256
`3219da45fb89a5fde843d3281c70646f61239cffa0b21fbda5a91570dfc84daa`.
Candidate preparation then bound source closure
`bd6f044036c046dfe8116d3e2a141d797aa840e4c064dc08f24ef8b6f7bbe108`,
runtime closure
`7d519af9bb08fe0af97214046f08b005526919d538e141e64d8009f33f5ce7fb`,
and the 51-input release plan
`c08cf11020498a41bd19b4e2219a4e83d3f6e6cb92832e48be9eabed15a25314`.
Both clean builds produced release digest
`4bb4771ebc7c077d360eb13e5a175e84c000419c34e8499be9122dbdf58da066`.
Their three byte-identical custom assets were:

- ZIP: 397,072,262 bytes, SHA-256
  `ae378a5bb0acd5edf6257233e36f7817a2b8ff25f2518689836b76ed57476200`.
- Build receipt: SHA-256
  `f391f9026f88d79c5379ecfa9668be3bcaccc178d758df0d35b3f7624ad15369`.
- Checksum sidecar: SHA-256
  `fb6476b54f1b60e4118afbcc5e5578cae786c7e0115b5ba46fd4a3ed3ab4539c`.

The first actual artifact smoke was the release-blocking result. Generation
returned HTTP `502` with `GENERATION_PROCESS_EXIT_NONZERO` at the Planner and
failure digest
`fc2e93558cb773f9de1f1020e0956b43b90c5dbecbc5a3893571405c37b3cf03`.
The product used its correct request-private `stage/.playwright-mcp` directory,
while the canary expected `stage/.playwright-mcp-output`; that false oracle
caused the candidate to stop.

After the directory oracle was corrected, a diagnostic run reached all three
MCP connections and happy-path generation, then returned HTTP `409` with
`GENERATION_SPEC_STATIC_VALIDATION_FAILED` and blocker
`HARDCODED_DATA_VALUE`. This was the product correctly rejecting the canary
fixture's `fill(String(rec.data.value))`, not an artifact failure. The second
canary oracle fix replaced that invalid fixture while preserving the rule that
the exact `mcp-failed` trace event must fail closed.

Only after both oracle fixes did the final unchanged rc.30 artifact diagnostic
PASS result arrive, with receipt digest
`a536956abbd2ff97678e98397990d66784a713c977d0d55d945ed15d158981d0`.
That later diagnostic is explanatory evidence only: it does not erase the first
release-blocking smoke result, reopen rc.30, or authorize publication. Rc.30
remains unpublished, untagged, and unpromoted. There is no authoritative local
or remote rc.30 tag, no push of rc.30, and no GitHub Release. Rc.31 is the
single direct child of the failed rc.30 commit and preserves the complete rc.30
record byte-for-byte below.

If rc.31 is later published, its three custom asset names will be:

- `intranet-script-core-0.1.0-rc.31.zip`
- `intranet-script-core-0.1.0-rc.31.zip.sha256`
- `intranet-script-core-0.1.0-rc.31.build-receipt.json`

No rc.31 publication claim is made here. Publication requires the repository's
full candidate, clean-tag build, artifact canary, lifecycle, verification, and
explicit GitHub release process to complete successfully.

# intranet-script-core 0.1.0-rc.30

`0.1.0-rc.30` is the fix-forward successor to the immutable unpublished failed
rc.29 pre-candidate. Rc.29 carried the corrected artifact-canary oracle, but
its committed formal `npm run gate` failed in the repository-guard regression
suite before any candidate preparation or publication was allowed.

What changed in rc.30:

- The repository-guard fixtures now build the complete 24-commit historical
  prefix required by the rc.29 policy before they mutate a frozen parent.
  Historical parent-drift tests therefore reach and assert their intended
  fail-closed violations instead of being intercepted by the fixture's own
  `HISTORY_COMMIT_COUNT_MISMATCH` (`expected: 24`, `actual: 23`).
- The production repository guard advances by fix-forward identity to rc.30:
  rc.29 is frozen as the sole child of rc.28, an rc.29 tag remains forbidden,
  and rc.30 must be the sole direct child of the exact rc.29 commit.
- The GitHub publication verifier likewise admits only rc.30, binds its parent
  to the exact failed rc.29 commit, and rejects any rc.29 tag or GitHub Release
  by reusing the existing tag and Release inventories. The anonymous happy,
  resumed-download, and worst-case request budgets remain 59, 60, and 60.
- The rc.29 private-stage canary correction and the rc.25 through rc.28 product
  regression fixes remain included. This fix-forward changes the release guard,
  tests, verifier, notes, and versioned release metadata, not product runtime
  behavior.

## rc.29 immutable unpublished failed pre-candidate

Rc.29 has final audit status `LOCAL_FAILED_FORMAL_GATE`. Its immutable source
identity is commit `705bd35e44fdb9a0a7d00c62249472fc91fe2535`, tree
`41f8516e02e1bad643d8b8fc2df74884369a1a13`, and sole parent
`90efccc28a5ade03fcda9691e625c81df29ca0c2` (the frozen failed rc.28 commit).

The committed rc.29 formal `npm run gate` ran for 4,536.1 seconds and exited 1.
The repository-guard tests that were intended to prove historical parent drift
constructed only 23 commits. Rc.29's guard correctly required the 24-commit
pre-candidate history, so it returned `HISTORY_COMMIT_COUNT_MISMATCH` with
`expected: 24` and `actual: 23` before those tests could observe their intended
parent-mismatch codes. The failure was in the regression-test fixture history,
not in the private staged-launcher product behavior corrected by rc.29.

Rc.29 never reached candidate preparation. It has no candidate-mirror tag
object, no build, no release digest, no release assets, no authoritative rc.29
tag, no push, and no GitHub Release. Those absent identities must not be
invented or backfilled. Rc.30 is the single direct child of the failed rc.29
commit and preserves rc.29 plus every earlier audit record in its ancestry.

If rc.30 is later published, its three custom asset names will be:

- `intranet-script-core-0.1.0-rc.30.zip`
- `intranet-script-core-0.1.0-rc.30.zip.sha256`
- `intranet-script-core-0.1.0-rc.30.build-receipt.json`

No rc.30 publication claim is made here. Publication requires the repository's
full candidate, clean-tag build, artifact canary, lifecycle, verification, and
explicit GitHub release process to complete successfully.

# intranet-script-core 0.1.0-rc.29

`0.1.0-rc.29` is the fix-forward successor to the immutable unpublished failed
rc.28 candidate. Rc.28's product behavior was correct, but its artifact canary
used a false-negative oracle for the private staged Playwright MCP launcher.

What changed in rc.29:

- The release smoke canary now proves the installed source launcher against
  both the payload manifest and supported-combination digest, then proves that
  the executable launcher inside the request-private stage is an exact copy.
- The staged command must stay inside the generation directory under the
  canary's private `TEMP` root, match the installed release Node, Playwright
  CLI, modules, and browser paths, and bind to a valid stage-owner record whose
  owner PID is still healthy. The copied stage launcher remains headless-bound.
- This changes only the canary oracle. The product correctly copies the
  installed source launcher into each request-private stage and executes that
  private copy; it must not execute the installed source file directly.
- The rc.25 preflight/task, rc.26 bundled-browser/MCP, rc.27 artifact, and rc.28
  public four-state OpenCode export regressions remain in the release gate.

## rc.28 immutable unpublished failed candidate

Rc.28 has final audit status `LOCAL_FAILED_POST_BUILD_RELEASE_SMOKE_FALSE_NEGATIVE`.
Its two clean builds were byte-identical, but the real artifact canary returned
`INTRANET_RELEASE_SMOKE=FAIL` with code `RELEASE_SMOKE_GENERATION_FAILED`.
Dispatcher install, setup, verify, start, and stop passed, as did target,
preflight, task, and dataset setup. The Planner stopped before its first real
MCP tool event when safe HTTP Generation returned 502
`GENERATION_PROCESS_EXIT_NONZERO`. The trace ended with one `mcp-failed`
Planner record and failure digest
`0a5948bb485c08d0ffa9e86d53e882ae9a55dae4b4833c6996f7a13611f4d1bf`,
which binds the fixed diagnostic “MCP tooling escaped the installed release
root”. No smoke receipt was produced.

The canary was wrong: it required direct execution of the installed source
launcher, although the governed product correctly copies that launcher into
the request-private stage and executes the staged copy. Rc.29 binds the
installed source launcher to the payload and supported-combination digest,
then binds the stage exact copy, private `TEMP` root, and owner PID health.

Rc.28's immutable source identity is commit
`90efccc28a5ade03fcda9691e625c81df29ca0c2`, tree
`078de194b8d9864da91a1b271a947cf3e0532b85`, sole parent
`ed0594b6a8b08abb75a2d9b851f87842d720365d`, and candidate-mirror annotated
tag object `4b78795122c32e5620bdce30ce2f7bbc3edec611`. The tag object remains
remote-free audit evidence and must not be recreated, moved, promoted, or
published.

The byte-identical rc.28 builds are evidence only: release digest
`3f95dc63da72ba5bb4ae1ada66c41c034913a74a315c7e3f5fc4f3c8a965e886`;
ZIP 397,072,262 bytes with SHA-256
`a7c33c08fdb87966fa47163633e97bdefdc6fb2c3fee808939c48fab8392fafc`;
build receipt SHA-256
`c193e34cff32633b21caf0fc8fc6f8e9cd4f56a03d863028a960911518ed84cb`;
and checksum sidecar SHA-256
`1824aa12459815e63bb958c64990b498f487740810e7aac83945755f03204c53`.
They must not be downloaded, installed, promoted, or published.

Rc.28 has no authoritative rc.28 tag, no push, no GitHub Release, and no
published assets. Origin `main` remains at the published rc.27 commit
`ed0594b6a8b08abb75a2d9b851f87842d720365d`. Rc.29 is the single direct child
of the failed rc.28 commit `90efccc28a5ade03fcda9691e625c81df29ca0c2`.

If rc.29 is later published, its three custom asset names will be:

- `intranet-script-core-0.1.0-rc.29.zip`
- `intranet-script-core-0.1.0-rc.29.zip.sha256`
- `intranet-script-core-0.1.0-rc.29.build-receipt.json`

No rc.29 publication claim is made here. Publication requires the repository's
full candidate, clean-tag build, corrected artifact canary, lifecycle,
verification, and explicit GitHub release process to complete successfully.

# intranet-script-core 0.1.0-rc.28

`0.1.0-rc.28` is the fix-forward successor to the immutable published rc.27
prerelease. Rc.27 incorrectly classified every non-`completed` state in
`OpenCode` v1.18.18's public four-state ToolPart union as structural corruption.

What changed in rc.28:

- Exported role tools are validated against the status-specific required fields
  for the public `pending`, `running`, `completed`, and `error` variants. Only
  genuine session, tool-name, state, status, input, or status-specific field
  structure failures are classified as invalid exports. Transcript receipts
  bind this behavior as `opencode-export-role-transcript-v2`.
- A structurally valid `pending` or `running` role tool causes a bounded
  re-export of the existing role session, for at most five total export
  attempts inside the original generation deadline. This does not dispatch or
  rerun the Planner, Generator, or Healer. Across attempts, every previously
  observed ToolPart sequence must remain an unchanged prefix with stable
  official Part primary-key identity, containing-message ownership, call
  identity, and immutable fields, and may only advance toward a terminal state
  or append newly observed parts. Duplicate Part ids are rejected.
- A tool that remains non-quiescent after the bound receives a distinct
  not-settled error. A structurally valid `error` variant receives a distinct
  role-tool execution failure instead of being reported as protocol damage.
  Each complete snapshot is schema- and allowlist-checked before either state
  decision, so an earlier unsettled event cannot conceal a later failed or
  unauthorized tool.
- Governance and HTTP diagnostics retain only the role, event index, status
  category, and an allowlisted structural predicate. Tool names, tool input,
  tool output, and model transcripts are not retained or exposed.
- The reviewed official Playwright Planner → Generator → Healer flow is
  unchanged. Model-off operations remain model-off; repository regression
  fixtures call neither a real model nor an external SUT, and only an explicit
  user Generation request may cross the existing model boundary.
- The rc.25 preflight/task protocol regressions and the rc.26 governed MCP,
  bundled-browser, and volatile-artifact regressions remain in the release gate
  alongside the new four-state and cross-snapshot cases.

Rc.27 remains immutable at commit
`ed0594b6a8b08abb75a2d9b851f87842d720365d`, tree
`48bb135cc57b4874ce70109ed3a886ca4528ee3f`, sole parent
`d00c5af0ae833975abe5c7f79951a95b4c2abcdd`, and annotated tag object
`6c7ee3ff4b6bf597dacc2e7586ef0dfbc0e11c3d`. GitHub Release `369443665`
was created at `2026-08-12T16:51:15Z`, published at
`2026-08-12T18:24:28Z`, targets `main`, and has a normalized LF body of
59,234 bytes with SHA-256
`0e0fb90f1b758386f62e6b48729c50c47275073e5908b92edc903e3d699720a9`.
It is bound to release digest
`83c507f60894d5f856148a4ee0706b95f951c8b02b82228643f2d9c1e8026933`.
Its frozen assets are build receipt `511917058` (1,151 bytes, SHA-256
`97b0b66d943d10436d8b498c3b4845f8cc7aa422e6dfe5741323bcada79bc3dd`,
created `2026-08-12T18:21:00Z`, updated `2026-08-12T18:21:01Z`), ZIP
`511917059` (397,060,722 bytes, SHA-256
`813d2b705ef9c773ddbb0b0f3d27718441b24aa7145d58fa2d83f09b1b1a5370`,
created `2026-08-12T18:21:00Z`, updated `2026-08-12T18:22:09Z`), and
checksum `511917062` (103 bytes, SHA-256
`d20892f21c690a41ba4e6957d3381fb6aa18b2b7fc6141a3366ae9e8a1bcf2ec`,
created and updated `2026-08-12T18:21:01Z`).

If rc.28 is later published, its three custom asset names will be:

- `intranet-script-core-0.1.0-rc.28.zip`
- `intranet-script-core-0.1.0-rc.28.zip.sha256`
- `intranet-script-core-0.1.0-rc.28.build-receipt.json`

No rc.28 publication claim is made here. Publication requires the repository's
full candidate, clean-tag build, verification, and explicit GitHub release
process to complete successfully.

# intranet-script-core 0.1.0-rc.27

`0.1.0-rc.27` is the fix-forward successor to the immutable published rc.26
prerelease. It repairs two bounded Playwright runtime boundaries without
changing the reviewed Planner, Generator, and Healer architecture.

What changed in rc.27:

- The governed MCP launcher now safely passes the lifecycle-fixed
  `PLAYWRIGHT_BROWSERS_PATH` through its explicit environment allowlist and
  invokes the pinned Playwright 1.61 MCP server command
  `run-test-mcp-server` with the fixed `--headless` option. Provider
  credentials, authentication state, home-directory variables, and unrelated
  ambient environment remain excluded.
- Stage verification now recognizes only direct
  `test-results/.playwright-artifacts-<index>` directories whose `<index>` is a
  strict decimal worker index; at most 64 are admitted per inventory. Every
  candidate must be empty, must not be a link, and must have a real path equal
  to its resolved expected path.
- Cleanup is non-recursive, removes only the verified empty directory, and is
  followed by a fresh re-inventory before the stage manifest is accepted. The
  existing fail-closed boundary remains: result directories containing
  `error-context.md`, nonempty worker artifact directories, and pseudo-named
  artifact directories are still rejected rather than deleted.

Rc.26 remains immutable at commit
`d00c5af0ae833975abe5c7f79951a95b4c2abcdd`, tree
`e52660f5b7b92fc7a4667fbb2b63a47c04964ae3`, sole parent
`04912110a77752bdcaf5a72e0f8da641e1a7481a`, and annotated tag object
`adb03a05a0c41532245ba04c16e26ae8ffa0c2c1`. GitHub Release `368882000`
was created at `2026-08-11T20:46:53Z`, published at
`2026-08-11T22:11:22Z`, targets `main`, and has a normalized LF body of
56,563 bytes with SHA-256
`97b225372e5343dd17c3ee89675a60b4642a062b36d742dacfe64c761969b659`.
It is bound to release digest
`9ff1ac5b78a37a16954f9e1bccfa2e39368bedfd90791a9b64140981657b13ee`.
Its frozen assets are build receipt `510700492` (1,151 bytes, SHA-256
`8051473799af8417ecbb4c043c7ea60fc9902931664ab3ee269289a9f165b0c4`),
ZIP `510700493` (397,059,118 bytes, SHA-256
`4783c5fed495b1b39142ac5b5076c3f35e102b882f74dec47a83508598792f18`),
and checksum `510700494` (103 bytes, SHA-256
`a4c707654721235725b63528149527c872048359a5ef4cc4e91707ffb6b65f60`).

If rc.27 is later published, its three custom asset names will be:

- `intranet-script-core-0.1.0-rc.27.zip`
- `intranet-script-core-0.1.0-rc.27.zip.sha256`
- `intranet-script-core-0.1.0-rc.27.build-receipt.json`

Repository regression validation uses controlled fixtures and does not call a
real model or an external SUT. No rc.27 publication claim is made here.

# intranet-script-core 0.1.0-rc.26

`0.1.0-rc.26` is the fix-forward successor to the immutable published rc.25
prerelease. It repairs the OpenCode orchestration boundary without replacing
or modifying Playwright's agent architecture.

What changed in rc.26:

- The rc.25 failure was traced to product-private protocol constraints: the
  parent model had to reproduce host-generated task `prompt` and `description`
  bytes exactly and return an exact four-field completion object. The failure
  was not caused by Playwright, OpenCode, Luna, DeepSeek, or any other specific
  model.
- The host now uses OpenCode's command/subtask contract to dispatch the official
  Playwright Planner, Generator, and Healer serially. All three roles reuse the
  same root session, while their command and agent definitions leave the
  provider and model unset so the user's explicit selection is inherited.
- Parent summary prose is non-authoritative. The governed isolated stage, the
  verified child-session exports and tool lifecycle, and the fresh Playwright
  official JSON reporter result are the authoritative product evidence.
- Doctor now exercises the real command/subtask routing capability instead of
  accepting a model-generated exact-JSON echo as proof of generation support.
- Admission remains capability-based rather than version-based. There is no
  Luna-only, DeepSeek-only, local-path, local-environment, or OpenCode-version
  branch; unsupported combinations fail closed at the observed capability
  boundary rather than through a model name allowlist.
- The reviewed Playwright Planner, Generator, and Healer prompts, tools, and MCP
  configuration remain unchanged. Rc.26 uses those official assets and does not
  recreate Playwright behavior inside the product.

Rc.25 remains immutable at commit
`04912110a77752bdcaf5a72e0f8da641e1a7481a`, tree
`6fda1e4c018ea9c0e06fce558043e31561569a05`, sole parent
`3ced4b16e6bd4c160b15491679ae0c934612b8b8`, and annotated tag object
`edced85a7ad467bb7d514e5a39f021da2fd6f489`. GitHub Release `368040650`
was created at `2026-08-10T13:44:39Z`, published at
`2026-08-10T18:23:50Z`, targets `main`, has a 52,963-byte body with SHA-256
`ddd8f349555e69b47e6517ead2198d1a6b5cb6172a23e856287f0ceb127c32ff`,
and is bound to release digest
`ea1eaea395d9ed52f077acb0516c3687751df3bc975d0de89caed36321f47ea1`.
Its frozen assets are build receipt `508954195` (1,151 bytes, SHA-256
`e2e2e40cbbba579cca6a48eddc5ac26379bd1d199a39d335511712bf0b7480ba`),
ZIP `509065521` (397,048,785 bytes, SHA-256
`cb9786e47394206d0ae2ee4e15c3b384e836a4eaae9f9dab6fd48cf6e99f6dcf`),
and checksum `508954207` (103 bytes, SHA-256
`90b6e7a9834f8c4965b2858835acbff3fd80aa55fbb5157563cc28c0c106a3ef`).
Rc.26 is the single direct child of that frozen rc.25 commit.

The anonymous post-publication path remains bounded at 55 GitHub Core API
requests normally, 56 for one verified range resume, and 60 in the strict
retry worst case. Rc.15 and rc.16 small assets are now metadata-only; rc.25's
receipt and checksum are downloaded and byte-checked, while its 397 MB ZIP is
verified from immutable GitHub metadata.

Download exactly these three custom assets from this prerelease after it is
published:

- `intranet-script-core-0.1.0-rc.26.zip`
- `intranet-script-core-0.1.0-rc.26.zip.sha256`
- `intranet-script-core-0.1.0-rc.26.build-receipt.json`

Repository validation uses controlled fixtures and does not call a real model
or an external SUT. It is not a cross-machine validation claim and does not
promise that every provider, model, or OpenCode build satisfies the required
capabilities.

# intranet-script-core 0.1.0-rc.25

`0.1.0-rc.25` is the fix-forward successor to the immutable unpublished failed
rc.24 version. Rc.24 stopped at the authoritative full repository gate before
candidate preparation, tagging, building, pushing, or publication. Rc.25
stabilizes only the affected release-governance and test-fixture boundaries;
it does not change product behavior.

What changed in rc.25:

- The repository-guard assertion now follows the computed committed lifecycle
  phase instead of a hard-coded phase, so the same fixture correctly observes
  `pre-candidate` before a release commit and `candidate-draft` after it.
- The test-only fixture adds a bounded linger after publishing its complete
  rejection protocol so the managed policy boundary owns process shutdown
  before environment cleanup. This does not change product logic or production
  process timing.
- The repository-contained formal `.mjs` launcher, its separate stdout and
  stderr handling, child Node `--use-env-proxy` invocation, and in-memory token
  boundary are unchanged.
- The controlled model proxy, Playwright/SUT isolation, preflight errors,
  lifecycle recovery, model status, and target restoration inherited from
  rc.24 are unchanged. The publication verifier rolls its current identity to
  rc.25 and freezes rc.24; its streaming, resume, token, and bounded API-budget
  contracts remain unchanged.

Download exactly these three custom assets from this prerelease after it is
published:

- `intranet-script-core-0.1.0-rc.25.zip`
- `intranet-script-core-0.1.0-rc.25.zip.sha256`
- `intranet-script-core-0.1.0-rc.25.build-receipt.json`

Validation does not call a real model or an external SUT. No download or
publication claim applies until the full release process completes.

## rc.24 immutable unpublished failed version

Rc.24 has final audit status `PRE_PUBLICATION_FULL_GATE_FAILED`. Its
authoritative full gate exited with code `1` after 3,869,703.6883 ms: 1,163
tests were reported, 1,160 passed, and 3 failed. That gate result remains
failed and was not reclassified by later diagnostic reruns.

One failure came from a repository-guard test that hard-coded
`pre-candidate`, although the committed rc.24 repository correctly computed
`candidate-draft`. The `path-ads` nested subtest and its parent aggregation
accounted for the other two reported failures: the observed actual error was
`ROLE_PROCESS_FAILED`, while the policy assertion expected
`ROLE_PATH_FORBIDDEN`.

Subsequent diagnosis ran 50 targeted repetitions, with 50 of 50 passing, and
then ran all nine forbidden-event/path subcases with 0 failures. The relevant
product code in `scripts/lib/intranet-opencode-role-harness.mjs` and
`scripts/lib/intranet-managed-process.mjs` is byte-identical to rc.23. The
evidence therefore classifies the intermittent result as an
environment-specific process-cleanup race in the test fixture lifetime, not a
product-policy regression. Rc.25 nevertheless stabilizes the fixture rather
than relying on a successful rerun.

The immutable rc.24 source identity is commit
`3ced4b16e6bd4c160b15491679ae0c934612b8b8`, tree
`fa265f7a36ad88bc0626d46bae73b09b7160bf72`, and sole parent
`4d8a5c52cf86347ced4bb402a6b81056f7939abb`.

Rc.24 has no sealed candidate, annotated tag, build assets, push, or GitHub
Release. Origin `main` remains at the published rc.23 commit
`4d8a5c52cf86347ced4bb402a6b81056f7939abb`. Rc.24 must not be downloaded,
installed, or presented as published. Rc.25 is the single direct child of the
failed rc.24 commit `3ced4b16e6bd4c160b15491679ae0c934612b8b8`.

# intranet-script-core 0.1.0-rc.24

`0.1.0-rc.24` is the immutable fix-forward successor to the published failed
rc.23 release. The rc.23 source identity, tag, GitHub Release, release body,
and all three custom assets remain correct and immutable. The release workflow
did not obtain an acceptable post-publication report from its sole formal
invocation, so rc.24 fixes the launcher boundary without changing product
behavior.

What changed in the rc.24 release workflow:

- A repository-contained, test-covered `.mjs` launcher avoids PowerShell inline
  JavaScript and gives the formal publication command one reviewable entry
  point.
- The launcher keeps child stdout and stderr separate so only the designated
  stdout report is parsed as JSON and diagnostics cannot change its shape.
- The child Node process is launched explicitly with `--use-env-proxy`; the
  launcher does not read or serialize proxy values.
- The GitHub API token remains in child-process memory and is not printed,
  persisted, or forwarded to the release-asset CDN.
- The anonymous normal path uses 55 GitHub Core API requests, one controlled
  current-asset `Range` resume uses 56, and the strict maximum remains 60. To
  preserve that budget as frozen history grows, rc.8 and rc.14 build receipt
  and checksum sidecar evidence now uses the rolling metadata-only path: those
  bodies are not downloaded or content-parsed. The verifier still exactly
  validates each asset's `id`, `name`, `size`, `digest`, `state`, and creation
  and update timestamps, and fails closed on any mismatch.
- Rc.15 through rc.18 and rc.21 through rc.23 retain the full-download path for
  their small historical evidence: both files are downloaded and byte-checked,
  and each build receipt is parsed and rebound to its release and source
  identity. The metadata-only change is limited to the older rolling evidence
  named above.
- This release-process change does not alter the product runtime, controlled
  model-proxy inheritance, Playwright/SUT isolation, model preflight, lifecycle,
  or target restoration behavior inherited from rc.23.

Download exactly these three custom assets from this prerelease:

- `intranet-script-core-0.1.0-rc.24.zip`
- `intranet-script-core-0.1.0-rc.24.zip.sha256`
- `intranet-script-core-0.1.0-rc.24.build-receipt.json`

This candidate is validated without calling a real model or an external SUT.
It does not claim canonical publication success before one acceptable,
parseable formal report is obtained. Those connections and the final formal
publication check remain deliberate release actions.

## rc.23 published failed release

rc.23 is an immutable published failed version with final audit status
`POST_PUBLICATION_VERIFIER_OUTPUT_INVALID`. Its sole formal invocation's outer
process exited with code `1`, recorded `outputParsed=false`, and retained 12
captured output items. The release workflow did not obtain an acceptable,
parseable `canonical-production` report, so no internal result or finding is
inferred. The formal invocation was not rerun.

A high-confidence diagnosis, independently reproduced after publication, is
that Windows PowerShell 5.1 passed a string containing JavaScript double quotes
through `node -e`; this inline JavaScript quoting path produced the same outer
exit code, 12-item output shape, `[eval]` syntax error, and JSON parse failure.
This diagnosis explains the observed launcher output but does not retroactively
create a formal report.

The immutable rc.23 source identity is commit
`4d8a5c52cf86347ced4bb402a6b81056f7939abb`, tree
`920a1a1122f5bb3997b4571f79b34933bad00fa4`, sole parent
`7609627ee01c675e66c479915a8aae4ff7a66dad`, and annotated tag object
`2a79d5c79ba065ac605e36ee32bed688e8947f25`.

GitHub Release `367443848` has name `intranet-script-core 0.1.0-rc.23`, tag
`intranet-script-core-0.1.0-rc.23`, target `main`, `draft=false`, and
`prerelease=true`. It was created at `2026-08-09T07:48:27Z` and published at
`2026-08-09T10:15:24Z`. Its release body is 44,006 bytes with SHA-256
`f7f46867496d9bb716afba2890e20346eb2a72ae87caa648d2acb4bd846d561b`,
and its release digest is
`6c8b09380c971ce372532b64fc0fa19c40504b1c68270e15bf5de8eebcf34f17`.
The three assets all remain in GitHub state `uploaded`:

- build receipt asset `507382131`: 1,151 bytes, SHA-256
  `da41d594721d3469f0ed6bd9b23ceb60e36bb6b76b62f5a6b111532ca71cbdcd`,
  created at `2026-08-09T10:11:19Z` and updated at
  `2026-08-09T10:11:20Z`;
- ZIP asset `507382130`: 397,048,785 bytes, SHA-256
  `22cc350827338e99caa0239e71a52c4c3e7381cd1e5f4312a973f5eff483cd07`,
  created at `2026-08-09T10:11:19Z` and updated at
  `2026-08-09T10:15:23Z`;
- checksum asset `507382132`: 103 bytes, SHA-256
  `372df445b597342e68f98248ebd27c21c7a11394d2177b887d324f791f21a4c2`,
  created and updated at `2026-08-09T10:11:20Z`.

Authenticated GitHub API metadata matched the sealed local build exactly. A
read-only check downloaded the receipt and checksum assets byte for byte; the
large ZIP was not redownloaded, while its API digest, HEAD content length, and
1 KiB range response all matched the sealed identity. This is not an asset,
Release-metadata, tag, or branch-reference failure. rc.23 must not be deleted,
retagged, re-uploaded, rerun, or presented as passing. rc.24 is the single
direct child of the published rc.23 commit
`4d8a5c52cf86347ced4bb402a6b81056f7939abb`.

# intranet-script-core 0.1.0-rc.23

`0.1.0-rc.23` is the immutable fix-forward successor to the published failed
rc.22 release. The rc.22 product payload, tag, GitHub Release, and all three
custom assets remain correct and immutable. Its canonical post-publication
verification failed while the verifier was consuming the large ZIP response,
so rc.23 changes the publication verifier without changing product behavior.

What changed in rc.23:

- Release assets are streamed to disk into a temporary file while an incremental
  SHA-256 is computed, instead of buffering an entire ZIP in process memory.
- A controlled HTTP `Range` resume path restarts an interrupted asset transfer
  only after validating the immutable asset identity and already-downloaded
  byte boundary.
- For formal publication, the publisher explicitly launches the canonical
  verifier with Node `--use-env-proxy`. The verifier code does not read,
  persist, or output proxy environment variables or proxy credentials.
- Proxy transport does not change the token boundary: `Authorization` is sent
  only to canonical `api.github.com` and never to the release-asset CDN. This
  publication transport does not affect the product model proxy or SUT proxy
  boundaries.
- This verifier-only remediation does not change the product runtime. The
  controlled proxy inheritance, proxy/SUT isolation, preflight classification,
  stale-PID recovery, model status, target restoration, and offline lifecycle
  compatibility delivered by rc.21 and rc.22 are unchanged.

Download exactly these three custom assets from this prerelease:

- `intranet-script-core-0.1.0-rc.23.zip`
- `intranet-script-core-0.1.0-rc.23.zip.sha256`
- `intranet-script-core-0.1.0-rc.23.build-receipt.json`

This candidate is validated without calling a real model or an external SUT.
Those connections remain deliberate user actions after local installation.

## rc.22 published failed release

rc.22 is an immutable published failed version with final audit status
`POST_PUBLICATION_VERIFIER_ASSET_STREAM_READ_FAILURE`. The canonical-production
verifier returned `FAIL` after approximately 2,095.5 seconds. Its sole violation
was `VERIFICATION_ERROR`, with message
`GitHub release asset response failed`.

Its source identity is commit
`7609627ee01c675e66c479915a8aae4ff7a66dad`, tree
`8d0687c0683c11ba288410d1a12d4b6b3d4ff474`, sole parent
`25228c1375cb818a5c27a76306c5a0826bf4928d`, and annotated tag object
`5f28ce8efe09a4958e7c4d54f33d1e82084004e5`.

GitHub Release `367377458` was created at `2026-08-09T02:55:46Z` and published
at `2026-08-09T04:30:58Z`. Its release body is 40,096 bytes with SHA-256
`a73d8f1d0bacebd0da27b3c009aa32eed4e99c8e2861ce40111a7c3b7aac1e17`,
and its release digest is
`4949d3b7bb715f70068421854c1e268d0700b1d13f1ae69f245bc3bc784f2070`.
The immutable assets are:

- build receipt asset `507108703`: 1,151 bytes, SHA-256
  `adf41a1f754d5e66e6145f0b85951414c7f9831ec0a215fb26dca12891816b51`;
- ZIP asset `507108704`: 397,048,785 bytes, SHA-256
  `0055cc883f5ce391db16cb325bd107a7cd849671493eb9193fb2170468e8be10`;
- checksum asset `507108701`: 103 bytes, SHA-256
  `becb46d3b826b436f4075fd8475469faf47922142ffa2fe6e42b2c6804c70ba7`.

An independent direct ZIP download completed in 57 seconds and produced
SHA-256
`0055cc883f5ce391db16cb325bd107a7cd849671493eb9193fb2170468e8be10`,
exactly matching the sealed local build. The remote asset was not corrupted.

The rc.22 verifier read each asset through `Response.arrayBuffer()`, which held
the 397 MB ZIP in memory and created high peak memory while hashing. The
canonical failure is therefore a publication-verifier stream-consumption
failure, not a GitHub asset, CDN, product-runtime, model, or SUT failure. rc.22
must not be deleted, retagged, re-uploaded, or presented as passing. rc.23 is
the single direct child of the published rc.22 commit
`7609627ee01c675e66c479915a8aae4ff7a66dad`.

# intranet-script-core 0.1.0-rc.22

`0.1.0-rc.22` is the immutable fix-forward successor to the published failed
rc.21 release. The rc.21 product payload, tag, Release, and all three custom
assets were correct and byte-identical to the local reproducible build. Its
canonical post-publication verifier nevertheless returned FAIL because the
verifier deterministically issued 68 unauthenticated GitHub Core API requests
while GitHub permits only 60 requests per hour for one anonymous egress IP.
Requests 61 through 68 therefore received HTTP 403 while rechecking frozen
historical receipt and checksum assets.

What changed in rc.22:

- The publication verifier reuses the canonical release collection instead of
  repeating release-by-tag and known-absent Release requests. Its anonymous
  happy-path request budget is regression-tested below GitHub's 60-request
  public limit.
- An optional deployment-provided GitHub API token may authenticate only the
  first hop to canonical `api.github.com`. It is held in memory, never written
  to reports or errors, and is never forwarded to the release-asset CDN.
- Rate-limit failures remain safe public verification failures and expose only
  stable diagnostic metadata, never credentials, proxy configuration, or
  signed asset URLs.
- The controlled proxy inheritance, proxy/SUT isolation, preflight error
  classification, stale-PID recovery, model status, target restoration, and
  rc.18 lifecycle compatibility delivered by rc.21 are unchanged.

Download exactly these three custom assets from this prerelease:

- `intranet-script-core-0.1.0-rc.22.zip`
- `intranet-script-core-0.1.0-rc.22.zip.sha256`
- `intranet-script-core-0.1.0-rc.22.build-receipt.json`

This candidate is validated without calling a real model or an external SUT.
Those connections remain deliberate user actions after local installation.

## rc.21 published failed release

rc.21 is an immutable published failed version with final audit status
`POST_PUBLICATION_VERIFIER_API_RATE_LIMIT`. Its source identity is commit
`25228c1375cb818a5c27a76306c5a0826bf4928d`, tree
`21dc4c58a568e2220a823e9a0f3597216e07d72e`, sole parent
`2cdf0206d29122b1eccf6b54d1f30d7b378b92b8`, and annotated tag object
`3644ac34e934d6e7d34053e59d9bba5bb876aeb0`.

GitHub Release `367259721` was published as a prerelease at
`2026-08-08T18:18:01Z`. Its release body SHA-256 is
`dd943159b4719c0166aff7508cf2109034dbb7d0de5a5c927c86f16487ef7cfc`,
and its release digest is
`570baada1f4a222ab08cddb2fdd1046868e9a451d6876794be87301ad86f2b87`.
The immutable assets are:

- build receipt asset `506596006`: 1,151 bytes, SHA-256
  `671906f2ec65eedb032704d26da9cb07fc15b8b7f2893b1cce0d949cb9a174a7`;
- ZIP asset `506596007`: 397,048,785 bytes, SHA-256
  `999401cda5217b7d894b0717a0fbb7b5a4b3cb2f497a31583423d7405512cc13`;
- checksum asset `506596008`: 103 bytes, SHA-256
  `ff2f24f4cdbd9bb36ade47e6fc48c0227669091dc55385f4578a17bca52153af`.

The failed canonical report independently rebound rc.21's commit, tree,
annotated tag, Release body, receipt contract, source identity, release digest,
and all three remote assets byte for byte. Separate read-only probes also
verified every historical small asset that received 403 through both the public
download path and authenticated API path. The failure was solely the verifier's
68-request anonymous API design, not an rc.21 asset, CDN, or product-runtime
failure. rc.21 must not be deleted, retagged, re-uploaded, or presented as a
passing release. rc.22 is the single direct child of the published rc.21 commit
`25228c1375cb818a5c27a76306c5a0826bf4928d`.

# intranet-script-core 0.1.0-rc.21

`0.1.0-rc.21` is the immutable fix-forward successor to the unpublished rc.20
candidate attempts. It preserves rc.20's controlled model-proxy inheritance,
proxy/SUT isolation, safe preflight classification, stale-PID recovery, model
selection status, and browser-owned target restoration. It also keeps the
packaged public runtime example at v3/no-proxy so the frozen rc.18 lifecycle can
integrity-check rc.21 during an offline rollback transition. Fresh `setup`
still writes v4 with `network.inheritProxyEnvironment=false`; an installer must
provide the documented private v4 form to authorize proxy inheritance.

What changed for users:

- Only an explicitly authorized simple v4 runtime passes `HTTP_PROXY`,
  `HTTPS_PROXY`, `NO_PROXY`, and `ALL_PROXY` to OpenCode. Proxy values and URL
  user information remain sensitive and never enter state, receipts, governance,
  diagnostics, the UI, or release assets.
- Playwright and SUT processes continue to receive independently rebuilt
  environments and do not inherit the model proxy.
- Model preflight distinguishes authentication, proxy, region, unavailable
  model, and network-timeout failures without misdirecting users to log in again.
- Lifecycle start reports only whether a model is configured, and safely
  reconciles a dead orphan PID only after process, port, file, and instance
  identity checks pass.
- The packaged v3 example is intentionally conservative for rc.18 compatibility;
  `setup` and the private opt-in contract remain v4, so the explicit authorization
  boundary is unchanged.

Download exactly these three custom assets from this prerelease:

- `intranet-script-core-0.1.0-rc.21.zip`
- `intranet-script-core-0.1.0-rc.21.zip.sha256`
- `intranet-script-core-0.1.0-rc.21.build-receipt.json`

This candidate is validated without calling a real model or an external SUT.
Those connections remain deliberate user actions after local installation.

## rc.20 local failed candidates

rc.20 is an immutable unpublished failed version with final audit status
`LOCAL_FAILED_POST_BUILD_OFFLINE_TRANSITION_COMPATIBILITY`. Four remote-free
candidate mirrors sealed the same rc.20 tag name before the version identity was
closed; none of their tag objects was promoted into the authoritative repository:

- attempt 1: commit `cb6948a1a525af853e9bf34057046e967668f72e`, tree
  `3ec523bcb1924f75f5f7f5a7685ce48f37c79d3c`, annotated tag object
  `8be46a17c51c58a59b37c6ee11ac1d04f4bfa8c4`; build stopped at
  `CONFIG_LITERAL_FORBIDDEN`.
- attempt 2: commit `dfd750e1927bdf2a7ed3da88bf4bb8c8a88a6028`, tree
  `44f52e9b915a1b02059ecd39bae0914c8743c107`, annotated tag object
  `3ce58112bb1192ab4fd5029b3e7fad1f0cbc5a3d`; review rejected a purity-policy
  fallback that admitted non-Boolean or aliased proxy-authorization fields.
- attempt 3: commit `c90a902e3071db4058f5c2c0794ca895af96a564`, tree
  `6c7b87571b4695a65165c6e5b5e1d139edb25d34`, annotated tag object
  `252ee54a5c3d74851aea455f26bc975d73b9fbeb`; both full gates and two fresh
  byte-identical builds passed, but the rc.18-to-rc.20 transition failed closed
  at `rollback-baseline-to-candidate-pass` with
  `LIFECYCLE_ROLLBACK_RELEASE_INVALID`.
- attempt 4, the canonical failed rc.20 commit: commit
  `2cdf0206d29122b1eccf6b54d1f30d7b378b92b8`, tree
  `7ff80fd69df90d129e86b8042ba431d74ccb3a00`, annotated tag object
  `cc2ff0db51e2337644dc19ddbfa0c3769dd0fdce`. Its diagnostic build proved the
  v3 public-template remediation across all seven rc.18-to-rc.20 transition
  steps, but the already-consumed rc.20 version was not eligible for publication.

Attempt 3 evidence remains local and immutable: release digest
`0a09a745471c598477da83e048098c381931f9803db27b3e9cb35fd6506a2c92`, archive
SHA-256 `f601d43dd291c02c8b0dae942af41dfed230447a330720b4c61236fe243ee30c`, build
receipt SHA-256 `e02e4670fa8cd9a2d50b07a45a9cac0ae214adc3cbc781e9ee71de4efd265d68`,
and failed transition receipt SHA-256
`76b83310446dfa28415fa260f0677a895083afa9d4249f7bc8ec84ec0ca07797`.
Attempt 4 diagnostic evidence remains local and immutable: release digest
`fed7407b2ad8ad4c190c8ce714e5eb6de2527535a3fb005deb1fcafa1e966406`, archive
SHA-256 `c89ecafec8086ac9ac397b5261bf3fa772d3a85c5327b76281f53d1d7748a5de`, build
receipt SHA-256 `c5c385cfc465a6470e8ed3ce5cb70affe7d045a87e1545ea45b2f3ba6fc27967`,
and passing diagnostic transition receipt SHA-256
`183c5cfecc80ff1429f310ef3e5e07e17e5854573f7a9da3a68cfaadbfd62202`.

rc.20 has no GitHub tag, Release, or published assets and must not be downloaded
or installed. Its four candidate tag objects must not be recreated, moved,
promoted, or published. rc.21 is the single direct child of the canonical failed
rc.20 commit `2cdf0206d29122b1eccf6b54d1f30d7b378b92b8`.

# intranet-script-core 0.1.0-rc.20

`0.1.0-rc.20` restores model connectivity behind an explicitly authorized host
proxy while keeping model traffic, browser traffic, credentials, and release
identity isolated from one another.

What changed for users:

- Simple runtime configuration v4 adds
  `network.inheritProxyEnvironment`. It defaults to `false`; existing v3
  configurations remain valid and also do not inherit a proxy. When an
  installer explicitly sets it to `true`, only `HTTP_PROXY`, `HTTPS_PROXY`,
  `NO_PROXY`, and `ALL_PROXY` are admitted from the service-start environment.
  Windows environment-name casing is handled without binding the product to one
  workstation.
- The packaged `config/intranet-runtime.example.json` intentionally remains a
  v3, no-proxy template so the frozen rc.18 lifecycle can still integrity-check
  rc.20 during offline rollback transitions. Fresh `setup` writes v4 with proxy
  inheritance disabled; installers opt in only with the documented private v4
  form.
- Authorized proxy values are passed through both governed environment
  boundaries to OpenCode. They are never written to runtime configuration,
  lifecycle state, receipts, governance records, diagnostics, the UI, or the
  Release payload. Proxy URLs and any embedded user information are treated as
  sensitive generation values.
- Playwright validation and SUT access continue to receive a separately rebuilt
  environment. Model proxy variables do not become a browser proxy; a reviewed
  Playwright proxy remains the only supported way to proxy SUT traffic.
- Model preflight now distinguishes authentication, proxy, region, unavailable
  model, and network-timeout failures. The UI no longer tells a user to log in
  again when the actual failure is a regional or network restriction.
- `start` reports only the safe boolean state of `OPENCODE_MODEL` selection. It
  never prints the selected provider, model, variant, proxy, or credential.
- A dead, safely verified control-center PID file is recovered automatically
  only after the lifecycle proves that its PID is gone and no matching healthy
  instance owns the configured loopback port. Live, unsafe, or ambiguous PID
  files still fail closed.
- Once the service accepts an editable SUT URL, the current browser remembers it
  even if the following model preflight fails. After a service restart, the next
  explicit generation request rebinds that browser-owned value; installation
  and service start remain target-independent.

Download exactly these three custom assets from this prerelease:

- `intranet-script-core-0.1.0-rc.20.zip`
- `intranet-script-core-0.1.0-rc.20.zip.sha256`
- `intranet-script-core-0.1.0-rc.20.build-receipt.json`

Release assets must be generated from the clean tagged rc.20 source with the
reviewed release builder. Editing an earlier candidate or an installed rc.18
payload in place invalidates its identity and is not a supported remediation.

Release verification does not call a real model or an external system under
test. Those connections remain deliberate user actions after local setup.

The published rc.18 source and release remain immutable: commit
`5cfcc53d218fcbf7d61a4af8c63cefed11012394`, tree
`12e7b96052c563a32d45a004b51cb3350a84248d`, annotated tag object
`c35f274cb64c2619c5ecb801e133d47f4330b25b`, and release digest
`b6669bfa497e01f60d352d41342bdfeb97645291fdbd5dc0e86f1c2da7145fec`.
No rc.19 tag or GitHub Release was created; rc.20 is a distinct fix-forward
identity. The complete rc.18 section and all older history below it are
preserved byte for byte.

# intranet-script-core 0.1.0-rc.18

`0.1.0-rc.18` fixes simple Generation preflight without binding the product to
the model configuration or software version of the machine that built it.

What changed for users:

- OpenCode remains an external prerequisite discovered from `PATH`. Users
  confirm their own authentication with `opencode auth list` and inspect their
  available `provider/model` choices with `opencode models`.
- simple Generation requires the deployment to set
  `OPENCODE_MODEL=<provider/model>` before service start. `OPENCODE_VARIANT` is
  optional and is passed only when the user's CLI, provider, and model support
  the selected variant. The product contains no built-in provider, model, or
  variant choice.
- Doctor and generation pass the same deployment-owned selection explicitly,
  so the request-private stage does not depend on a global OpenCode model
  configuration or allow an unrelated automatic fallback to define behavior.
- The request-private OpenCode configuration remains isolated. The stage keeps
  only the host directories OpenCode itself needs to read its authentication
  store and uses authentication through the public CLI; the product never
  reads, copies, persists, logs, or prints `auth.json` or another authentication
  file.
- Admission does not use `opencode --version` and does not claim literal support
  for every old release. It checks the commands, arguments, and JSON output
  capabilities Generation actually needs; when those capabilities are absent,
  recovery guidance may recommend upgrading OpenCode.
- The strict reviewed completion contract remains in force. Capability or
  argument failures remain actionable instead of being widened into acceptance
  of provider-specific wrapper fields.
- Release purity prohibits a build username, drive letter, host absolute path,
  concrete provider/model/variant selection, or OpenCode version from becoming
  part of the rc.18 payload.

Download exactly these three custom assets from this prerelease:

- `intranet-script-core-0.1.0-rc.18.zip`
- `intranet-script-core-0.1.0-rc.18.zip.sha256`
- `intranet-script-core-0.1.0-rc.18.build-receipt.json`

Release assets must be generated from the clean tagged rc.18 source with the
reviewed release builder. Editing an official ZIP in place invalidates payload
integrity and is not a supported remediation.

Release verification does not call a real model or an external system under
test. Those connections remain deliberate user actions after local setup.

The published rc.17 source and release notes remain immutable: commit
`823bb55b28c8dae455eb3738e91ecc139fd499d9`, tree
`7936256ab41d38d7cb20e023ab4be118f9924873`, and annotated tag object
`cd42fb4b3af79a0434ba37c7874be9daaf9f31cd`. The complete rc.17 section and all
older release history below it are preserved byte for byte.

# intranet-script-core 0.1.0-rc.17

`0.1.0-rc.17` restores the practical data-driven workflow and makes the
official Playwright result—not an incidental OpenCode or MCP file—the authority
for generated-script validation.

What changed for users:

- The generation chain remains Playwright's official Planner → Generator →
  Healer flow. The shipped Playwright 1.61 prompts, enabled role tools, and seed
  stay aligned with the official agent assets; the product does not replace the
  roles with another framework.
- After Healer, the product runs the exact generated spec once with Playwright's
  documented JSON reporter file output. That fresh report and Playwright exit
  result are authoritative. A missing or failed MCP `.last-run.json` can no
  longer masquerade as a stage-manifest or configuration failure, and the
  redundant human-readable `--list` gate is gone.
- Official agent behavior is no longer rejected for harmless repeated plan
  reads, Healer inspection tools, multiple failed-test debug steps, or plans
  with more than 100 steps. Path confinement, approved tools, final rerun, and
  exact generated-spec checks remain enforced.
- Optional test data again has a friendly form mode and an Advanced JSON mode.
  The canonical `{ "records": [...] }` envelope supports multiple named,
  enabled or disabled records with typed values. A bare JSON object remains
  compatible as one enabled `default` record. Playwright creates one test per
  enabled record through its documented parameterization pattern.
- OpenCode 1.18.9 compatibility now tolerates only the observed terminal-newline
  normalization of official prompt files, confirms successful empty session
  listings and deletion messages written to stderr, and retries one transient
  completion-contract miss in a fresh session. A doctor receipt must be fresh
  when generation starts but does not expire underneath a generation already in
  progress.
- Generation failures retain their real phase, elapsed time, correlation IDs,
  and a small allowlisted detail set. The workbench explains whether the failure
  occurred in configuration, the agent flow, Playwright final validation, or
  finalization, and points users to the local governance log at
  `GET /api/intranet/governance`.
- The product does not write model transcripts, credentials, URLs, test data,
  or raw stdout/stderr into a new plaintext log. Settings can copy a safe
  diagnostic summary for support without exposing those values.

Download exactly these three custom assets from this prerelease:

- `intranet-script-core-0.1.0-rc.17.zip`
- `intranet-script-core-0.1.0-rc.17.zip.sha256`
- `intranet-script-core-0.1.0-rc.17.build-receipt.json`

Release verification does not call a real model or an external system under
test. Those connections remain deliberate user actions after local setup.

The published rc.16 history remains immutable: commit
`93517497e2964be85d3493c66235d2e64850b9a2`, tree
`b8153a4694ad8bc01380df9b96720ee78305857b`, annotated tag object
`664fed989b66b782ceef741b44459848a320724b`, and release digest
`eb68b790a81bbe3df94e8ab49a19d96da194e0bb7e29e964b113c6fcff7c3edb`.
rc.17 is its single direct child and does not rewrite the rc.16 release.

# intranet-script-core 0.1.0-rc.16

`0.1.0-rc.16` fixes the false-ready loop in Settings: a discovered OpenCode
executable is no longer presented as generation-ready until the product's
actual capability check succeeds.

What changed for users:

- Simple generation now runs with a request-private OpenCode configuration
  boundary, so unrelated global plugins or MCP entries cannot be merged into
  the product's strict generated configuration.
- Simple mode keeps OpenCode's built-in authentication providers available
  under `--pure`; the reviewed mode retains its stricter plugin policy.
- Settings turns green only when the complete readiness result is ready. A
  discovered but not-yet-ready executable is shown in amber, and transport or
  check failures cannot leave a stale green result behind.
- Missing executable, authentication, compatibility, and check failures now
  have distinct recovery guidance. A person or their local agent can use the
  public `opencode auth login`, `opencode auth list`, and product recheck actions
  without editing the user's OpenCode configuration or authentication files.
- Safe diagnostics explain what failed without exposing credentials, test-case
  contents, generated scripts, or private configuration values.

Download exactly these three custom assets from this prerelease:

- `intranet-script-core-0.1.0-rc.16.zip`
- `intranet-script-core-0.1.0-rc.16.zip.sha256`
- `intranet-script-core-0.1.0-rc.16.build-receipt.json`

This candidate was verified without calling a real model or an external system
under test. Those connections remain deliberate user actions after local setup.

The published rc.15 history remains immutable: commit
`fb53468ece6419d9fca6aaac06a909b536800105`, tree
`af7c57743e8323764f198899bed41666c47f33a5`, annotated tag object
`5ebb95f9faf5bc42841795d6aa9451de09a47896`, and release digest
`2f5034af666231be3752c8eef9bab2f43cbd4c1efb679745032b6d4c4b751310`.
rc.16 is its single direct child and does not rewrite the rc.15 release.

# intranet-script-core 0.1.0-rc.15

`0.1.0-rc.15` returns the product to one clear job: give it a test case and a
target URL, let OpenCode drive Playwright, and receive an automation script that
can be reviewed, copied, downloaded, or regenerated.

输入测试用例，生成 Playwright 自动化脚本。

What changed for users:

- Windows-native Node and Playwright paths are normalized before OpenCode reads
  its generated configuration, so backslashes can no longer turn valid tool
  paths into invalid JSON.
- Installation and first start no longer bind the product to one system under
  test. The target URL is entered later in Settings and can be changed before
  generation.
- The workbench now focuses on Generate Script, Script Library, and Settings.
  Use-case entry remains available even when OpenCode still needs setup, and
  technical diagnostics no longer occupy the main workflow.
- OpenCode readiness is decided by whether the required generation commands
  work, not by an OpenCode release number. Routine product screens do not show
  release-reference or internal verification details.
- The GitHub documentation presents one short setup path and a direct
  test-case-to-script workflow that an OpenCode agent or a person can follow.

Download exactly these three custom assets from this prerelease:

- `intranet-script-core-0.1.0-rc.15.zip`
- `intranet-script-core-0.1.0-rc.15.zip.sha256`
- `intranet-script-core-0.1.0-rc.15.build-receipt.json`

This candidate was verified without calling a real model or an external system
under test. Those connections remain deliberate user actions after local setup.

The published rc.14 history remains immutable: commit
`969a6cf3d62d9d70d759511964099a607b788fc0`, tree
`669621e38ba255fe13c29ec699c1f674432d05cc`, annotated tag object
`57914213f0891869bc89b00d89638dc02bb84317`, and release digest
`d1bf9ff82d311e0845c5a81aaa974ffd2399f019816ed79fc346923013bb121e`.
rc.15 is its single direct child and does not rewrite the rc.14 release.

# intranet-script-core 0.1.0-rc.14

`0.1.0-rc.14` preserves the validated post-rc.8 product, source-closure,
canonical transition, and Windows long-path runtime-launch remediations while
fixing the product-asset contract failure exposed by the sealed rc.13 candidate.
The support matrix now binds the canonical LF bytes shipped by clean release
checkouts, and release planning independently rejects CRLF bytes or a stale
data-loader/MCP-launcher digest before build. The installed bundled Node
executable and working directory still cross the Win32 process-launch boundary
as namespaced paths, while the `.mjs` entry argument remains an ordinary absolute
path as required by Node 24. Cross-version install and rollback continue to use
the repository-controlled transition plan. The candidate is built and
lifecycle-tested in a remote-free local mirror; only after every gate is green
is the exact same annotated tag object promoted to the authoritative repository.
A failed sealed candidate remains immutable and the remediation proceeds under a
new version identity. The core remains limited to automation script generation
and its deterministic lifecycle for an external OpenCode host validated by the
shipped capability contract.

Highlights:

- Source closure permits only the exact authoritative Docs → Go reference in
  `release/docs/USER-GUIDE.zh-CN.md`. HTTP, userinfo, ports, query, fragment,
  other paths, similar domains, subdomains, redirects, and every other external
  URL remain fail closed.
- The documentation exception is citation-only. It is not a fixed customer/SUT
  URL, provider endpoint, environment binding, or authorization for runtime
  network access.
- Native OpenCode discovery retains the reviewed two-package hard-link topology,
  bounded two-pass executable hashing, and file/topology stability checks.
- The workbench retains profile-derived Generation projects, explicit project
  switching, session-scoped neutral-loopback target updates, and type-preserving
  dataset editing without silent AutomationTask rebinding.
- Canonical LF policy covers the data loader and MCP launcher, the support matrix
  records their exact shipped-byte SHA-256 values, and release planning verifies
  the complete product-asset binding in the clean candidate checkout.
- Customer documentation preserves the cross-process HMAC and every declared
  environment-reference boundary, and provides a real rc.8-to-rc.14 upgrade with
  exact-digest rc.14-to-rc.8 rollback.
- Windows long-path transition validation keeps a path longer than 260 characters,
  proves both installed dispatchers through a long-path-aware API, and enforces
  `rc.8 install PASS → rc.8 install NOOP → rc.14 install PASS → rc.14↔rc.8
  rollback PASS/NOOP` against the real PowerShell dispatcher.
- Windows process launch uses the same long-path contract for the installed
  bundled Node executable and release working directory. A public CLI regression
  requires configure, start, exact loopback health identity, and stop to pass with
  the installed runtime path beyond `MAX_PATH`.
- The canonical transition runner writes an atomic PASS/FAIL receipt even if its
  caller disconnects, and records a stable step identifier instead of hiding the
  failing transition behind a generic lifecycle result.
- Release-candidate preparation clones locally with no remote and preserves the
  frozen historical tags. Promotion uses one ref transaction that verifies the
  authoritative `main` commit while creating the absent tag, cannot overwrite a
  tag, and promotes the already tested annotated tag object byte-for-byte.
- Publication verification re-runs the local release verifier against the exact
  downloaded ZIP, checksum sidecar, and build receipt, so matching remote bytes
  cannot substitute a malformed or source-unbound rc.14 asset set.

Download exactly these three custom assets from the matching prerelease:

- `intranet-script-core-0.1.0-rc.14.zip`
- `intranet-script-core-0.1.0-rc.14.zip.sha256`
- `intranet-script-core-0.1.0-rc.14.build-receipt.json`

Customers upgrading from rc.8 must preserve the exact rc.8 release digest,
backup, Generation profile, HMAC key, and every declared environment reference.
Install rc.14 into the same managed install root, create fresh rc.14 init/seal
output roots, and use only an exact verified digest for rollback. The full
sequence is in
[rc.8 to rc.14 upgrade](release/docs/INSTALLATION.zh-CN.md#rc8-到-rc14-升级).

Real OpenCode/provider/model interoperability, external SUTs, external ticketing
systems, OS canary, and target deployment were not run for this candidate.
rc.8 remains immutable: commit
`d9f0fecc5244d8738b773212f953f1a0992a6938`, tree
`08cf2a38b6b8480a4caeec8a74c423fdb4eeedbf`, annotated tag object
`d77cc75cf51f6e479430df7ea0b9caebefa85736`, and release digest
`b2f0945f883b96ffeb658cb9b13006997523b9e7974cd5a0384d5c003e7b880d`.

## rc.13 local failed candidate

rc.13 is an immutable unpublished failed candidate with audit status
`LOCAL_FAILED_POST_BUILD_PRODUCT_ASSET_CONTRACT`. Its full repository gate passed
973/973 tests; source closure, two fresh byte-identical builds, public artifact
verification, and the canonical rc.8↔rc.13 transition proof also passed locally.
The separate full model-off lifecycle then failed closed at
`rc13-initial-running-doctor` with diagnosed blocker
`GENERATION_OPENCODE_ASSETS_UNSUPPORTED`. Cleanup completed with no residual
listener.

The root cause was an exact shipped-byte contract mismatch: the fresh candidate
checkout shipped LF bytes for `src/data/testData.ts` with SHA-256
`51778e893ee12b6dcfd4aeb202ca665ab6251aa31529352f237c25bcec115831`,
while the supported-combination manifest retained the stale CRLF working-tree
digest `826f5d817343f525080a46e295c898b21dfd49c681a3e951ad46f828e651f79a`.
The sealed artifacts remain evidence only: release digest
`e8b476a92cab9d0d41823c1265fa960e4cd7885cc053a107218ea9e1c8246a7c`
and archive SHA-256
`faa567ce83eee90914028433d20fd372ef02200bd1dc2afcb8dfb96326d47485`.

rc.13 has no GitHub tag, Release, or published assets and must not be downloaded
or installed. Its frozen source identity is commit
`f90958016e2e8c9da7b88843ba9ec2ea911aaa62`, tree
`6c54ae04f53377dd36dadbfa16e998ed463114aa`, and sole parent
`cf3202aadc3226d9f6d09e807c541b9c6fbf1119`. The sealed remote-free candidate
mirror retains annotated tag object
`885d9c1e81f9517e68ed47efd48de8b8902af71a`; it was never promoted into the
authoritative repository and must not be moved, recreated, promoted, or
published. rc.14 is a new direct child of the frozen rc.13 commit.

## rc.12 local failed candidate

rc.12 is an immutable unpublished failed candidate with audit status
`LOCAL_FAILED_POST_BUILD_LONG_PATH_RUNTIME_START`. Repository gates, clean
tag-bound source closure, runtime staging, release planning, two fresh
byte-identical builds, public artifact verification, and the canonical rc.8↔rc.12
transition proof all passed locally. Its separate full model-off lifecycle then
reached install, Generation init/seal/verify, configure, verify, and Platform
doctor successfully. The first service start failed closed with
`LIFECYCLE_START_NOT_READY`: the installed bundled `node.exe` was physically
present at a 280-character path, but the product passed that ordinary path to the
Win32 process-launch seam. Cleanup completed with no residual listener.

rc.12 has no GitHub tag, Release, or published assets and must not be downloaded
or installed. Its frozen source identity is commit
`cf3202aadc3226d9f6d09e807c541b9c6fbf1119`, tree
`19eafc1bafe2130c2465f9731865109cf1d5d857`, and sole parent
`4e21ae65318d9e9695a68b9aa6efec3616cad8af`. The sealed remote-free candidate
mirror retains annotated tag object
`9d8711fb859e06e41f28f309516adfe60f674d50`; it was never promoted into the
authoritative repository and must not be moved, recreated, promoted, or
published. rc.13 is the immutable direct child of the frozen rc.12 commit, and
rc.14 is the distinct fix-forward child of rc.13.

## rc.11 local failed candidate

rc.11 is an immutable failed candidate closed by decision
`RC11-BUILD-LIFECYCLE-FAILED-CLOSED-20260804T2102+0800`. Repository gates,
source closure, runtime staging, release planning, two fresh builds, and public
asset verification passed locally. Its model-off lifecycle then stopped after
the rc.11 install correctly returned `PASS` and atomically made rc.11 current:
the copied external harness incorrectly asserted that current must still be
rc.8. Its next transition would also have asked rollback to the already-current
rc.11 digest to return `PASS`, although that operation is correctly a `NOOP`.

Both installed dispatchers were physically present at 275-character paths and
matched their payload SHA-256. The remaining Generation, configure, start/stop,
backup/restore, and bidirectional rollback journey was not completed. rc.11 has
no GitHub Release or published assets and must not be downloaded or installed.
The rc.11 frozen local identity is commit
`4e21ae65318d9e9695a68b9aa6efec3616cad8af`, tree
`09efe6ea3b5d7cc72592460a7e6eb41670ddc861`, and annotated tag object
`46dc6cd6f69e8e7f89be265526022e9adaea979e`. Its only parent is the frozen rc.10
commit. The annotated tag remains unchanged as local audit evidence; rc.12,
rc.13, and rc.14 are distinct descendants and do not move, delete, rebuild,
reuse, or publish rc.11.

## rc.10 local failed candidate

rc.10 is an immutable failed candidate closed by decision
`RC10-BUILD-LIFECYCLE-FAILED-CLOSED-20260804T1658+0800`, with authorization
disposition `CONSUMED_FAILED_CLOSED` and publication status
`NOT_PUBLISHED_FAILED_CLOSED`. Repository gates, source closure, runtime staging,
release planning, two fresh builds, and public asset verification passed locally.
The model-off lifecycle then failed after the rc.8 install command itself had
returned `PASS`: ordinary Windows PowerShell 5.1 `Test-Path` misreported the
existing installed dispatcher at a 268-character path as missing. The evidence
root was not shortened and the remaining lifecycle and rollback stages were not
executed.

rc.10 has no GitHub Release or published assets and must not be downloaded or
installed. The rc.10 frozen local identity is commit
`2c1965768958b2f8b4a78656f8096e49e1259c01`, tree
`882b7e4e5a4f06d1a0cce9cc0bab6807d88cba03`, and annotated tag object
`b7db19306174ecd41f4907f680acbacfb2ed89c0`. Its only parent is the frozen rc.9
commit. The annotated tag remains unchanged as local audit evidence; rc.11,
rc.12, rc.13, and rc.14 are distinct descendants and do not move, delete,
rebuild, reuse, or publish rc.10.

## rc.9 local failed candidate

rc.9 is an immutable failed candidate with audit status
`LOCAL_FAILED_POST_TAG_SOURCE_CLOSURE`. Its fresh tag-bound source closure
stopped on the OpenCode official product-documentation reference before runtime
staging, release planning, build, public verification, lifecycle, or rollback.
rc.9 has no GitHub Release, published assets, or installable release digest.
It was never public and must not be downloaded or installed.
The rc.9 frozen local identity is commit
`526ed145314c3261e7876567c06b3c90de5afead`, tree
`134d83408fd263d8e0adf2d129ce173cfb42cb12`, and annotated tag object
`311d214bd65ed194880630bfff39a458ae7f095f`. Its only parent is the frozen rc.8
commit. The annotated tag remains unchanged as local audit evidence; rc.10,
rc.11, rc.12, rc.13, and rc.14 are distinct descendants in the preserved audit
chain and do not move, delete, rebuild, or reuse rc.9.

## Artifact identity and upgrade impact

- `releaseDigest` 是对最终 payload 中每个条目的规范路径、SHA-256 与字节 size 列表计算的内容身份（其中也包含 payload manifest 条目）。
- `releaseDigest` 用于内容寻址安装目录、current pointer 与精确 digest rollback；它不同于压缩 ZIP 字节的 `archiveSha256`。
- `purityDigest` 是产品 purity 策略通过后，对规范化 purity receipt（纯度回执）计算的摘要；它证明受审角色、来源身份、内容闭包与 vendor exception 元数据共同通过策略，不是产品版本号。
- source 源码、config 配置或 docs 文档 closure 闭包发生改变时，purity receipt 的 payload closure 会变化，因此 `purityDigest` 也必须变化。
- rc.8 与 rc.14 的 source/config/docs closure 不同，所以两者的 `purityDigest` 不同；这是预期的升级影响，不能把旧值继续标为当前版本。

匹配资产名的 `.build-receipt.json` 是下载侧同时读取 `releaseDigest`、`purityDigest` 与
`archiveSha256` 的权威位置；核验后运行 `install` 或 `verify` 会输出 `RELEASE_DIGEST`，可与
receipt 交叉检查。解包后的 `release/payload-manifest.json` 绑定 `purityDigest`，安装根的
current pointer 也携带这项绑定。生产源码不跟踪已发布 receipt，因此这里不复制或猜测当前
rc.14 的 64 位摘要；必须从已核验的匹配 receipt/manifest 读取，不能从版本名推断。

# intranet-script-core 0.1.0-rc.8

`0.1.0-rc.8` replaces exact version admission with an explicit
OpenCode capability contract while retaining OpenCode 1.18.9 as verified-reference
provenance. The contract verifies the native executable, required CLI argument
shapes, JSON/JSONL events, isolated session export and cleanup, permission/agent
configuration, Generation completion, and transcript envelope before the host
is admitted.

The lifecycle `start` path now captures and validates every declared runtime
environment reference before it spawns the detached service. A missing sealed
Generation profile fails closed with only symbolic reference names and an exact
recovery action; no secret, environment value, or profile path is exposed. The
workbench reports the observed OpenCode version and executable, capability
status, missing capabilities, profile handoff/load state, and model-off refresh
actions without turning a fixture version into a real compatibility claim.

Download exactly these three custom assets from the matching prerelease:

- `intranet-script-core-0.1.0-rc.8.zip`
- `intranet-script-core-0.1.0-rc.8.zip.sha256`
- `intranet-script-core-0.1.0-rc.8.build-receipt.json`

Real OpenCode/provider/model interoperability, external SUTs, external ticketing
systems, OS canary, and target deployment were not run for this candidate. rc.7 remains immutable:
commit `6492d7386e31e956b2ba031d80e911464d847e52`, annotated tag object
`622f6a663d1e5d1ce08077810ce94cb2edc5f80b`, and release digest
`b4c226481705f1fd7a4342ca4fa856b3db1ee212846f0d6513b72bb3b5761507`.
The core remains limited to automation script generation and its deterministic
lifecycle.

# intranet-script-core 0.1.0-rc.7

`0.1.0-rc.7` repairs the customer-guide version drift found after the rc.6
builds of the OpenCode 1.18.9 automation-script generation MVP1. It retains the
complete customer journey from the Release link through asset verification,
installation, configuration, and the first Generation-ready handoff.
The core is limited to automation script generation and its deterministic
lifecycle.

Highlights:

- The customer configuration example keeps the actual target URL environment-only
  and no longer fixes an environment-specific URL in the product source closure.
- A guided `generation-init` command derives safe identifiers and creates the
  onboarding starter without requiring customers to invent internal values.
- generation-init computes a SHA-256 digest from the actual bytes of the
  canonical policy it generates and commits that digest and reference into the
  reviewed plan.
- Seal and runtime enforce the operator-approved hostname rule and fail closed
  on environment value/HMAC, plan, profile, or reference drift.
- The public journey explains provider/model discovery, explicit environment
  references, local review and sealing, configure, doctor, verify, and start.
- The customer guide now identifies the three matching prerelease assets without
  carrying a stale failed-candidate version label into a later release.
- Fixed Node.js 24.14.1 / Playwright 1.61.0 offline runtime closure, Apache-2.0
  license, dependency manifest, and SPDX 2.3 SBOM remain part of the product.

Install only the three custom assets whose names contain `0.1.0-rc.7`; automatic
source archives are not installation packages. Download, checksum/receipt
verification, install, `generation-init`, plan, seal, configure, doctor, verify,
start, stop, backup, restore, and rollback are model-off. A provider/model is
reached only after the operator deliberately continues beyond that boundary.

## rc.6 local failed candidate

The immutable rc.6 candidate has audit status
`LOCAL_FAILED_POST_BUILD_CUSTOMER_GUIDE_VERSION_DRIFT`. All repository gates,
source closure, runtime staging, two fresh builds, and public verification passed
locally. The candidate stopped before offline lifecycle, push, or GitHub Release
because post-build review found that USER-GUIDE.zh-CN.md still named rc.5 assets.
The local build outputs remain failed-candidate evidence and were not published.
The rc.6 frozen local identity is commit
`00eb67d62263348ac825caa285067fac7922ace5`, tree
`3b1285464205f56bfc1f98176c150aea131591a2`, and annotated tag object
`5a9dc2dab879a0f161bd60f45b63db4872c0a425`.

## rc.5 local failed candidate

The immutable rc.5 candidate has audit status
`LOCAL_FAILED_PRE_BUILD_SOURCE_CLOSURE`. It failed before build when the
pre-build source-closure gate found a fixed environment-specific target URL in
the public configuration documentation. No rc.5 build assets were produced; no
push or GitHub Release occurred.
The rc.5 frozen local identity is commit
`ee16f4d379e439f75633f1f5f7b8c0205e60d025`, tree
`50d8f43e3a60cfe7d8fd7a4f24fa341c3ee12940`, and annotated tag object
`87938284b08a122a989bf282a92e1c9412e4de6b`.

The rc.4 commit, annotated tag, and published assets remain immutable historical
evidence. The rc.5 and rc.6 annotated tags remain unchanged as local audit
evidence. rc.7 is a distinct remediation identity and does not rewrite rc.4,
rc.5, or rc.6.
