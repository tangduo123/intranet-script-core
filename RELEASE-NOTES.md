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
