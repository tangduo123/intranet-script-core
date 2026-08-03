# Product repository operating rules

This repository is the sole production-maintenance source for
`intranet-script-core` after rc.4.

## Product boundary

- Preserve the MVP1 positioning: an external OpenCode host admitted by the
  shipped capability contract, with 1.18.9 retained only as verified reference
  provenance; core is limited to automation script generation and its
  deterministic lifecycle.
- Keep the exact Playwright 1.61.0 Planner → Generator → Healer asset and tool
  contract unless a separately reviewed dependency update changes it.
- Do not add unrelated platform capabilities, external service integrations,
  host binaries, authentication state, user data, generated reports, or target
  environment values.
- Treat the two fixed upstream Playwright files and eight text occurrences
  documented by the vendor-exception manifest and NOTICE as the complete
  exception boundary.

## Development and release

- Use behavior-focused Node integration tests and strict red-green-refactor.
- Keep the repository product-only, with the root/tree allowlist enforced by
  `scripts/intranet-publication-repository-guard.mjs`.
- Keep the positioning contract enforced by
  `scripts/intranet-product-positioning-guard.mjs`.
- Build release assets only from a clean, tagged commit with an external
  source allowlist bound to that exact commit and `allowedChangedPaths=[]`.
- Publish only an explicitly named branch and tag; never push every local tag.
- Do not commit secrets or runtime state. Do not invoke a real model, external
  target, OS canary, or deployment while running the local regression suite.

Use UTF-8 when reading or writing Markdown and JSON from PowerShell.
