# intranet-script-core 0.1.0-rc.6

`0.1.0-rc.6` repairs the pre-build source closure of the OpenCode 1.18.9
automation-script generation MVP1 while retaining the complete customer journey
from the Release link through asset verification, installation, configuration,
and the first Generation-ready handoff.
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
- Fixed Node.js 24.14.1 / Playwright 1.61.0 offline runtime closure, Apache-2.0
  license, dependency manifest, and SPDX 2.3 SBOM remain part of the product.

Install only the three custom assets whose names contain `0.1.0-rc.6`; automatic
source archives are not installation packages. Download, checksum/receipt
verification, install, `generation-init`, plan, seal, configure, doctor, verify,
start, stop, backup, restore, and rollback are model-off. A provider/model is
reached only after the operator deliberately continues beyond that boundary.

## rc.5 local failed candidate

The immutable rc.5 candidate has audit status
`LOCAL_FAILED_PRE_BUILD_SOURCE_CLOSURE`. It failed before build when the
pre-build source-closure gate found a fixed environment-specific target URL in
the public configuration documentation. No rc.5 build assets were produced; no
push or GitHub Release occurred. Its annotated tag remains unchanged as local
audit evidence.

The rc.4 commit, annotated tag, and published assets remain immutable historical
evidence. rc.6 is a distinct remediation identity and does not rewrite rc.4 or
rc.5.
