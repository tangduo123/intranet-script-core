# intranet-script-core 0.1.0-rc.4

This prerelease is the first clean-history, standalone publication of the
product source and install payload.

`0.1.0-rc.4` is an MVP1 for the external OpenCode 1.18.9 host. 核心仅限自动化脚本生成及其确定性生命周期；the repository and install ZIP contain no external host binary, authentication state, operator data, or environment-specific target values.

Highlights:

- Exact Playwright 1.61.0 Planner → Generator → Healer assets and OpenCode call contract.
- Product-only root commit and allowlisted source tree.
- Fixed Node.js 24.14.1 / Playwright 1.61.0 offline runtime closure.
- Deterministic install, configure, doctor, verify, start, stop, backup,
  restore, and current-digest rollback lifecycle.
- Apache-2.0 root license, NOTICE, dependency manifest, and SPDX 2.3 SBOM.

Install only the three custom prerelease assets with the matching rc.4 names.
GitHub's automatic source archives are reviewable source snapshots, not install
packages. OpenCode 1.18.9 must be installed and authenticated separately by the
operator before generation is enabled; all release verification and lifecycle
checks remain model-off.
