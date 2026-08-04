const SHA256_PATTERN = /^[a-f0-9]{64}$/u;

export function createOfflineLifecycleTransitionPlan({
  baselineReleaseDigest,
  candidateReleaseDigest,
}) {
  const baseline = requireReleaseDigest(baselineReleaseDigest);
  const candidate = requireReleaseDigest(candidateReleaseDigest);
  if (baseline === candidate) {
    throw new TypeError("The baseline and candidate release digests must be different.");
  }

  return Object.freeze([
    transition("install-baseline-pass", "install", "baseline", "baseline", "PASS", baseline),
    transition("install-baseline-noop", "install", "baseline", "baseline", "NOOP", baseline),
    transition("install-candidate-pass", "install", "candidate", "candidate", "PASS", candidate),
    transition(
      "rollback-candidate-to-baseline-pass",
      "rollback",
      "baseline",
      "candidate",
      "PASS",
      baseline,
    ),
    transition("rollback-baseline-noop", "rollback", "baseline", "baseline", "NOOP", baseline),
    transition(
      "rollback-baseline-to-candidate-pass",
      "rollback",
      "candidate",
      "baseline",
      "PASS",
      candidate,
    ),
    transition("rollback-candidate-noop", "rollback", "candidate", "candidate", "NOOP", candidate),
  ]);
}

function transition(id, command, target, executor, expectedOutcome, expectedCurrentReleaseDigest) {
  return Object.freeze({
    id,
    command,
    target,
    executor,
    expectedOutcome,
    expectedCurrentReleaseDigest,
  });
}

function requireReleaseDigest(value) {
  const digest = String(value ?? "").toLowerCase();
  if (!SHA256_PATTERN.test(digest)) {
    throw new TypeError("A release digest must be a lowercase SHA-256 value.");
  }
  return digest;
}
