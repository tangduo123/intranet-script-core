import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("the focused workbench does not expose approval, execution, or maintenance consoles", async () => {
  const [html, script] = await Promise.all([
    readFile(path.join(repositoryRoot, "web", "intranet-workbench.html"), "utf8"),
    readFile(path.join(repositoryRoot, "web", "assets", "intranet-workbench.js"), "utf8"),
  ]);
  const publicSurface = `${html}\n${script}`;

  for (const retiredUi of [
    /id=["']run(?:Preview|History|Detail|Artifacts)/iu,
    /href=["']#(?:approval|execution|results|maintenance)/iu,
    /确定性执行/iu,
    /冻结清单/iu,
    /维护交接/iu,
    /HEALER_FIXME/iu,
  ]) {
    assert.doesNotMatch(publicSurface, retiredUi);
  }

  assert.match(html, /生成 Playwright 脚本/iu);
  assert.match(html, /脚本库/iu);
  assert.match(html, /<dialog[^>]+id=["']settingsDialog["']/iu);
});
