# Product repository operating rules

This repository is the production-maintenance source for `intranet-script-core`.

## Product boundary

- Keep the primary journey simple: a user enters a test case, OpenCode drives
  Playwright, and the product returns a reviewable automation script.
- Installation and setup must be target-independent. The SUT URL is editable
  later in the local UI and must never be required to install or start.
- Keep operational and diagnostic internals out of the normal UI. Users should
  see actions and actionable recovery text, not schemas, internal identifiers,
  dependency versions, or protocol details.
- OpenCode is an external prerequisite discovered from `PATH`. Do not bundle,
  install, upgrade, pin, or reject it by version alone.
- Never read, copy, persist, log, or print OpenCode authentication files.
  Direct a human to `opencode auth login` and `opencode auth list` when needed.
- Keep the reviewed Playwright Planner → Generator → Healer assets unless a
  separately reviewed dependency change updates them.
- Do not add unrelated integrations, issue management, reports, shared hosting,
  or target-specific product data.

## Development and release

- Use behavior-focused Node integration tests and red-green-refactor.
- Preserve user changes and keep the repository product-only.
- Run targeted tests while iterating and the full gate for a material change.
- Build release assets only from a clean tagged commit using the repository's
  release builder and exact source allowlist.
- Publish only the explicitly requested branch and tag; never push all tags.
- Do not commit secrets or runtime state. Tests must not invoke a real model or
  an external SUT.

Use explicit UTF-8 when PowerShell reads or writes Markdown and JSON.
