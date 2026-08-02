import assert from "node:assert/strict";
import test from "node:test";

import { startNeutralLoopbackSut } from "./fixtures/intranet-neutral-loopback-sut.mjs";

test("the frozen proof SUT is loopback-only, neutral, deterministic, and self-contained", async (t) => {
  const fixture = await startNeutralLoopbackSut();
  t.after(() => fixture.close());

  const health = await fetch(new URL("/health", fixture.url));
  const page = await fetch(fixture.url);
  const html = await page.text();

  assert.match(fixture.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.deepEqual(await health.json(), { ok: true, fixture: "neutral-interaction-v1" });
  assert.equal(page.status, 200);
  assert.match(html, /<label for="fixture-value">Value<\/label>/);
  assert.match(html, /<button type="submit">Submit<\/button>/);
  assert.match(html, /role="status"/);
  assert.doesNotMatch(html, /https?:\/\//i);
});
