# intranet-script-core 0.1.0-rc.5

`0.1.0-rc.5` repairs the customer self-service path for the OpenCode 1.18.9
automation-script generation MVP1. The public guide now gives one complete,
ordered journey from the Release link through asset verification, installation,
configuration, and the first Generation-ready handoff.
The core is limited to automation script generation and its deterministic
lifecycle.

Highlights:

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

Install only the three custom assets whose names contain `0.1.0-rc.5`; automatic
source archives are not installation packages. Download, checksum/receipt
verification, install, `generation-init`, plan, seal, configure, doctor, verify,
start, stop, backup, restore, and rollback are model-off. A provider/model is
reached only after the operator deliberately continues beyond that boundary.

The rc.4 commit, annotated tag, and published assets remain immutable historical
evidence. rc.5 is a distinct remediation identity and does not rewrite rc.4.
