import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const checkerPath = fileURLToPath(
  new URL("../scripts/intranet-source-closure-check.mjs", import.meta.url)
);
const purityVerifierPath = fileURLToPath(
  new URL("../scripts/intranet-release-purity.mjs", import.meta.url)
);

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    windowsHide: true
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed (${result.status})\n${result.stdout}\n${result.stderr}`
    );
  }
  return result.stdout.trim();
}

async function createFixture(t) {
  const fixtureRoot = await mkdtemp(path.join(os.tmpdir(), "intra-source-closure-"));
  const repoRoot = path.join(fixtureRoot, "repo");
  await mkdir(repoRoot, { recursive: true });
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));

  run("git", ["init", "-b", "main"], repoRoot);
  run("git", ["config", "user.email", "intra-check@example.invalid"], repoRoot);
  run("git", ["config", "user.name", "INTRA Source Check"], repoRoot);
  await writeFile(path.join(repoRoot, "README.md"), "fixture\n", "utf8");
  run("git", ["add", "README.md"], repoRoot);
  run("git", ["commit", "-m", "fixture base"], repoRoot);

  return {
    fixtureRoot,
    repoRoot,
    baseCommit: run("git", ["rev-parse", "HEAD"], repoRoot)
  };
}

async function writeAllowlist(fixture, overrides = {}) {
  const allowlistPath = path.join(fixture.fixtureRoot, "allowlist.json");
  const allowlist = {
    schemaVersion: 1,
    milestone: "INTRA-1",
    expectedBranch: "main",
    baseCommit: fixture.baseCommit,
    allowedChangedPaths: ["scripts/lib/intranet-workbench.mjs"],
    productionScanPaths: ["scripts/lib/intranet-workbench.mjs"],
    productionEntrypoints: ["scripts/lib/intranet-workbench.mjs"],
    productionModulePaths: ["scripts/lib/intranet-workbench.mjs"],
    productionAssetPaths: [],
    ...overrides
  };
  if (allowlist.productionDependencyDigest === undefined) {
    const dependencies = [
      ...new Set([
        ...(allowlist.productionModulePaths || []),
        ...(allowlist.productionAssetPaths || [])
      ])
    ].sort((left, right) => left.localeCompare(right, "en"));
    const entries = [];
    for (const dependencyPath of dependencies) {
      try {
        const bytes = await readFile(
          path.join(fixture.repoRoot, ...dependencyPath.split("/"))
        );
        entries.push({
          path: dependencyPath,
          sha256: createHash("sha256").update(bytes).digest("hex")
        });
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
    }
    allowlist.productionDependencyDigest = createHash("sha256")
      .update(JSON.stringify(entries))
      .digest("hex");
  }
  await writeFile(allowlistPath, `${JSON.stringify(allowlist, null, 2)}\n`, "utf8");
  return allowlistPath;
}

async function writeRepoFile(repoRoot, relativePath, content = "fixture\n") {
  const absolutePath = path.join(repoRoot, ...relativePath.split("/"));
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, content, "utf8");
}

function check(repoRoot, allowlistPath) {
  return spawnSync(
    process.execPath,
    [checkerPath, "--repo-root", repoRoot, "--allowlist", allowlistPath],
    { encoding: "utf8", windowsHide: true }
  );
}

test("源码闭包检查允许固定基线上的明确中立变更", async (t) => {
  const fixture = await createFixture(t);
  const productionPath = path.join(fixture.repoRoot, "scripts", "lib");
  await mkdir(productionPath, { recursive: true });
  await writeFile(
    path.join(productionPath, "intranet-workbench.mjs"),
    'export const createTask = ({ title, scenario }) => ({ title, scenario });\n',
    "utf8"
  );
  const allowlistPath = await writeAllowlist(fixture);

  const result = check(fixture.repoRoot, allowlistPath);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /^INTRA_SOURCE_CLOSURE=PASS$/m);
  assert.match(result.stdout, /^MILESTONE=INTRA-1$/m);
  assert.match(result.stdout, /^CHANGED_COUNT=1$/m);
  assert.equal(result.stderr, "");
});

test("源码闭包只遮蔽精确 purity detector 的正则 span", async (t) => {
  const fixture = await createFixture(t);
  const relativePath = "scripts/intranet-release-purity.mjs";
  await writeRepoFile(
    fixture.repoRoot,
    relativePath,
    await readFile(purityVerifierPath, "utf8")
  );
  const allowlistPath = await writeAllowlist(fixture, {
    allowedChangedPaths: [relativePath],
    productionScanPaths: [relativePath],
    productionEntrypoints: [relativePath],
    productionModulePaths: [relativePath]
  });

  const result = check(fixture.repoRoot, allowlistPath);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /^INTRA_SOURCE_CLOSURE=PASS$/m);
  assert.doesNotMatch(result.stdout, /DOMAIN_BINDING/);
});

test("purity detector 精确例外不遮蔽同文件额外领域字面量", async (t) => {
  const fixture = await createFixture(t);
  const relativePath = "scripts/intranet-release-purity.mjs";
  const source = await readFile(purityVerifierPath, "utf8");
  await writeRepoFile(
    fixture.repoRoot,
    relativePath,
    `${source}\nexport const injectedDomain = "DemoBank";\n`
  );
  const allowlistPath = await writeAllowlist(fixture, {
    allowedChangedPaths: [relativePath],
    productionScanPaths: [relativePath],
    productionEntrypoints: [relativePath],
    productionModulePaths: [relativePath]
  });

  const result = check(fixture.repoRoot, allowlistPath);

  assert.notEqual(result.status, 0, result.stdout);
  assert.match(
    result.stdout,
    /DOMAIN_BINDING\|rule=DOMAIN_NAME;path=scripts\/intranet-release-purity\.mjs;line=\d+/
  );
});

test("purity detector 正则在复制路径或改名函数中不获例外", async (t) => {
  const fixture = await createFixture(t);
  const canonicalSource = await readFile(purityVerifierPath, "utf8");
  const cases = [
    {
      path: "scripts/intranet-release-purity-copy.mjs",
      source: canonicalSource
    },
    {
      path: "scripts/intranet-release-purity.mjs",
      source: canonicalSource.replace(
        "function hasDomainContent(content)",
        "function renamedDomainContent(content)"
      )
    }
  ];

  for (const fixtureCase of cases) {
    await writeRepoFile(fixture.repoRoot, fixtureCase.path, fixtureCase.source);
    const allowlistPath = await writeAllowlist(fixture, {
      allowedChangedPaths: [fixtureCase.path],
      productionScanPaths: [fixtureCase.path],
      productionEntrypoints: [fixtureCase.path],
      productionModulePaths: [fixtureCase.path]
    });
    const result = check(fixture.repoRoot, allowlistPath);
    assert.notEqual(result.status, 0, `${fixtureCase.path}\n${result.stdout}`);
    assert.match(result.stdout, /DOMAIN_BINDING\|rule=DOMAIN_(?:INTEGRATION|NAME)/);
  }
});

test("允许清单不能放行敏感路径或受保护构建区", async (t) => {
  const fixture = await createFixture(t);
  const forbiddenPaths = [
    ".env.local",
    ".envrc",
    "data/user-state.json",
    "evidence/private.json",
    "trace/run.zip",
    "reports/index.html",
    "auth/storage-state.json",
    "screenshots/page.png",
    "logs/runtime.log",
    "debug.log"
  ];
  const protectedPaths = [
    ".mcp.json",
    "playwright.config.ts",
    "tests/generated/domain.spec.ts",
    "specs/domain.md",
    "test-data/domain.json",
    "src/data/testData.ts",
    "scripts/playwright-agent-guard.mjs",
    "scripts/spec-guard-check.mjs",
    "scripts/manifest-check.mjs",
    "package.json",
    "package-lock.json"
  ];
  const changedPaths = [...forbiddenPaths, ...protectedPaths];
  for (const relativePath of changedPaths) {
    await writeRepoFile(fixture.repoRoot, relativePath);
  }
  const allowlistPath = await writeAllowlist(fixture, {
    allowedChangedPaths: changedPaths,
    productionScanPaths: []
  });

  const first = check(fixture.repoRoot, allowlistPath);
  const second = check(fixture.repoRoot, allowlistPath);

  assert.notEqual(first.status, 0);
  assert.match(first.stdout, /^INTRA_SOURCE_CLOSURE=FAIL$/m);
  for (const relativePath of forbiddenPaths) {
    assert.match(
      first.stdout,
      new RegExp(`FORBIDDEN_PATH\\|[^\\n]*path=${relativePath.replaceAll(".", "\\.")}`)
    );
  }
  for (const relativePath of protectedPaths) {
    assert.match(
      first.stdout,
      new RegExp(`PROTECTED_PATH\\|[^\\n]*path=${relativePath.replaceAll(".", "\\.")}`)
    );
  }
  assert.equal(first.stdout, second.stdout);
  assert.equal(first.stderr, "");
});

test("新增生产代码拒绝领域名称、外部 URL、账号与业务字段", async (t) => {
  const fixture = await createFixture(t);
  const relativePath = "scripts/lib/intranet-workbench.mjs";
  await writeRepoFile(
    fixture.repoRoot,
    relativePath,
    [
      'export const productName = "DemoBank";',
      'export const serviceUrl = "https://finance.example.invalid/api";',
      'export const operatorEmail = "tester@example.invalid";',
      'export const retiredIntegration = "Jira";',
      "export const accountNumber = '000-001';",
      "export const lessonPlan = 'IELTS vocabulary';",
      'export const leakedSecret = "sk-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";',
      ""
    ].join("\n")
  );
  const allowlistPath = await writeAllowlist(fixture);

  const result = check(fixture.repoRoot, allowlistPath);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /^INTRA_SOURCE_CLOSURE=FAIL$/m);
  for (const rule of [
    "DOMAIN_NAME",
    "EXTERNAL_URL",
    "ACCOUNT_LITERAL",
    "DOMAIN_FIELD",
    "DOMAIN_INTEGRATION",
    "SECRET_LITERAL"
  ]) {
    assert.match(
      result.stdout,
      new RegExp(`DOMAIN_BINDING\\|rule=${rule};path=${relativePath};line=\\d+`)
    );
  }
  assert.doesNotMatch(result.stdout, /finance\.example\.invalid|tester@example\.invalid|000-001/);
  assert.equal(result.stderr, "");
});

test("策略校验后的动态 URL 构造不会被误报为固定外部端点", async (t) => {
  const fixture = await createFixture(t);
  const relativePath = "scripts/lib/intranet-workbench.mjs";
  await writeRepoFile(
    fixture.repoRoot,
    relativePath,
    [
      'export const runtimeUrl = (host) => `https://${host}`;',
      'export const loopbackUrl = (urlHost, port) => `http://${urlHost}:${port}`;',
      'export const controlUrl = (urlHost, boundPort) => `http://${urlHost}:${boundPort}/intranet`;',
      'export const inlineUrlPattern = /https?:\\/\\//i;',
      'export const drivePathPattern = /^[a-zA-Z]:\\//;',
      'export const fileMetadata = "file:config/intranet.json";',
      'export const dynamicFileMetadata = `file:${relativePath}`;',
      'export const fileLabel = "**File:**";',
      String.raw`export const windowsRoot = "C:\\Windows";`,
      String.raw`export const regexToken = /\\p/;`,
      String.raw`export const slashEscapePattern = /\x2f/;`,
      String.raw`export const batchPath = "\\node_modules";`,
      "",
    ].join("\n"),
  );
  const allowlistPath = await writeAllowlist(fixture);

  const result = check(fixture.repoRoot, allowlistPath);

  assert.equal(result.status, 0, result.stdout);
  assert.doesNotMatch(result.stdout, /EXTERNAL_URL/);
});

test("URL consumer 拒绝 JS 与 CSS 转义后的外部网络分隔符", async (t) => {
  const fixture = await createFixture(t);
  const relativePath = "web/assets/intranet-workbench.js";
  const rejectedConsumers = [
    String.raw`fetch("\x2f\x2fattacker.invalid/api");` + "\n",
    String.raw`fetch("\u002f\u002fattacker.invalid/api");` + "\n",
    String.raw`fetch("\u{2f}\u{2f}attacker.invalid/api");` + "\n",
    String.raw`.hero { background: url(\2f \2f attacker.invalid/p.png); }` + "\n",
    String.raw`.hero { background: url(\00002f \00002f attacker.invalid/p.png); }` + "\n",
    String.raw`.hero { background: url(\00002F\00002Fattacker.invalid/p.png); }` + "\n",
  ];
  for (const source of rejectedConsumers) {
    await writeRepoFile(fixture.repoRoot, relativePath, source);
    const allowlistPath = await writeAllowlist(fixture, {
      allowedChangedPaths: [relativePath],
      productionScanPaths: [relativePath],
      productionEntrypoints: [relativePath],
      productionModulePaths: [relativePath],
    });
    const result = check(fixture.repoRoot, allowlistPath);
    assert.notEqual(result.status, 0, `unexpectedly accepted escaped URL consumer: ${source}`);
    assert.match(
      result.stdout,
      /DOMAIN_BINDING\|rule=EXTERNAL_URL;path=web\/assets\/intranet-workbench\.js;line=1/u,
    );
  }
});

test("多 URL HTML 属性拒绝非首项中的转义外部网络地址", async (t) => {
  const fixture = await createFixture(t);
  const relativePath = "web/intranet-workbench.html";
  const rejectedLists = [
    String.raw`<img srcset="/local.png 1x, \\attacker.invalid/a.png 2x" alt="">` + "\n",
    String.raw`<a href="/local" ping="/audit \\attacker.invalid/ping">local</a>` + "\n",
  ];
  for (const source of rejectedLists) {
    await writeRepoFile(fixture.repoRoot, relativePath, source);
    const allowlistPath = await writeAllowlist(fixture, {
      allowedChangedPaths: [relativePath],
      productionScanPaths: [relativePath],
      productionEntrypoints: [relativePath],
      productionModulePaths: [relativePath],
    });
    const result = check(fixture.repoRoot, allowlistPath);
    assert.notEqual(result.status, 0, `unexpectedly accepted multi-URL attribute: ${source}`);
    assert.match(
      result.stdout,
      /DOMAIN_BINDING\|rule=EXTERNAL_URL;path=web\/intranet-workbench\.html;line=1/u,
    );
  }
});

test("JSON 生产配置拒绝转义后形成的外部网络地址", async (t) => {
  const fixture = await createFixture(t);
  const relativePath = "config/intranet-opencode-supported-combinations.json";
  const rejectedJson = [
    String.raw`{"endpoint":"\u002f\u002fattacker.invalid/api"}` + "\n",
    String.raw`{"endpoint":"https:\/\/attacker.invalid/api"}` + "\n",
    String.raw`{"endpoint":"\u0068\u0074\u0074\u0070\u0073\u003a\u002f\u002fattacker.invalid/api"}` + "\n",
  ];
  for (const source of rejectedJson) {
    await writeRepoFile(fixture.repoRoot, relativePath, source);
    const allowlistPath = await writeAllowlist(fixture, {
      allowedChangedPaths: [relativePath],
      productionScanPaths: [relativePath],
      productionEntrypoints: [relativePath],
      productionModulePaths: [relativePath],
    });
    const result = check(fixture.repoRoot, allowlistPath);
    assert.notEqual(result.status, 0, `unexpectedly accepted JSON-escaped URL: ${source}`);
    assert.match(
      result.stdout,
      /DOMAIN_BINDING\|rule=EXTERNAL_URL;path=config\/intranet-opencode-supported-combinations\.json;line=1/u,
    );
  }
});

test("MVP1 的入口、模块与资产集合不能由允许清单自行缩减", async (t) => {
  const fixture = await createFixture(t);
  await writeRepoFile(
    fixture.repoRoot,
    "scripts/lib/intranet-workbench.mjs",
    "export const neutral = true;\n",
  );
  const allowlistPath = await writeAllowlist(fixture, { milestone: "MVP1" });

  const result = check(fixture.repoRoot, allowlistPath);

  assert.notEqual(result.status, 0, result.stdout);
  for (const field of [
    "productionEntrypoints",
    "productionModulePaths",
    "productionAssetPaths",
  ]) {
    assert.match(
      result.stdout,
      new RegExp(`MVP1_PRODUCTION_CLOSURE_DRIFT\\|field=${field}`),
    );
  }
});

test("MVP1 生产闭包包含精确的 Windows Job Runner 源码、载体与清单", async (t) => {
  const fixture = await createFixture(t);
  const modulePaths = [
    "scripts/intranet-control-center.mjs",
    "scripts/lib/intranet-managed-process.mjs",
    "scripts/lib/intranet-opencode-generation.mjs",
    "scripts/lib/intranet-opencode-runtime.mjs",
    "scripts/lib/intranet-production-workbench.mjs",
    "scripts/lib/intranet-workbench-http.mjs",
    "scripts/lib/intranet-workbench.mjs",
  ];
  const assetPaths = [
    "config/intranet-generation-profile.example.json",
    "config/intranet-opencode-supported-combinations.json",
    "config/intranet-opencode/bin/playwright-mcp-launcher.mjs",
    "config/intranet-opencode/bin/intranet-windows-job-runner.cs",
    "config/intranet-opencode/bin/intranet-windows-job-runner.exe.hex",
    "config/intranet-opencode/bin/intranet-windows-job-runner.manifest.json",
    "config/intranet-opencode/opencode.json.template",
    "config/intranet-opencode/prompts/playwright-test-generator.md",
    "config/intranet-opencode/prompts/playwright-test-healer.md",
    "config/intranet-opencode/prompts/playwright-test-planner.md",
    "config/intranet-opencode/seed/manifest.json",
    "config/intranet-opencode/seed/tests/seed.spec.ts",
    "src/data/testData.ts",
    "web/assets/intranet-workbench.css",
    "web/assets/intranet-workbench.js",
    "web/intranet-workbench.html",
  ];
  await writeRepoFile(
    fixture.repoRoot,
    modulePaths[0],
    [
      ...modulePaths.slice(1).map((modulePath) => (
        `import "./${path.posix.relative("scripts", modulePath)}";`
      )),
      "export const start = true;",
      "",
    ].join("\n"),
  );
  for (const modulePath of modulePaths.slice(1)) {
    await writeRepoFile(fixture.repoRoot, modulePath, "export const neutral = true;\n");
  }
  for (const assetPath of assetPaths) {
    const absolutePath = path.join(fixture.repoRoot, ...assetPath.split("/"));
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(
      absolutePath,
      assetPath.endsWith(".exe") ? Buffer.from([0x4d, 0x5a, 0xff, 0x00]) : "neutral\n",
    );
  }
  run("git", ["add", "."], fixture.repoRoot);
  run("git", ["commit", "--amend", "--no-edit"], fixture.repoRoot);
  fixture.baseCommit = run("git", ["rev-parse", "HEAD"], fixture.repoRoot);
  const allPaths = [...modulePaths, ...assetPaths];
  const allowlistPath = await writeAllowlist(fixture, {
    milestone: "MVP1",
    allowedChangedPaths: [],
    productionScanPaths: allPaths,
    productionEntrypoints: [modulePaths[0]],
    productionModulePaths: modulePaths,
    productionAssetPaths: assetPaths,
  });

  const result = check(fixture.repoRoot, allowlistPath);

  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /^INTRA_SOURCE_CLOSURE=PASS$/m);
});

test("未变更的受保护路径也不能伪装成生产依赖", async (t) => {
  const fixture = await createFixture(t);
  const entryPath = "scripts/lib/intranet-workbench.mjs";
  const protectedAsset = "test-data/domain.json";
  await writeRepoFile(fixture.repoRoot, protectedAsset, '{"kind":"neutral"}\n');
  run("git", ["add", protectedAsset], fixture.repoRoot);
  run("git", ["commit", "--amend", "--no-edit"], fixture.repoRoot);
  fixture.baseCommit = run("git", ["rev-parse", "HEAD"], fixture.repoRoot);
  await writeRepoFile(fixture.repoRoot, entryPath, "export const neutral = true;\n");
  const allowlistPath = await writeAllowlist(fixture, {
    allowedChangedPaths: [entryPath],
    productionScanPaths: [entryPath, protectedAsset],
    productionEntrypoints: [entryPath],
    productionModulePaths: [entryPath],
    productionAssetPaths: [protectedAsset],
  });

  const result = check(fixture.repoRoot, allowlistPath);

  assert.notEqual(result.status, 0, result.stdout);
  assert.match(
    result.stdout,
    /PRODUCTION_DEPENDENCY_PROTECTED\|rule=PROTECTED_PREFIX:test-data\/;path=test-data\/domain\.json/,
  );
});

test("OpenCode 产品配置必须进入生产扫描且只放行精确 schema 元数据 URL", async (t) => {
  const fixture = await createFixture(t);
  const entryPath = "scripts/intranet-entry.mjs";
  const productPaths = [
    "config/intranet-generation-profile.example.json",
    "config/intranet-opencode-supported-combinations.json",
    "config/intranet-opencode/opencode.json.template",
    "config/intranet-opencode/prompts/playwright-test-planner.md",
  ];

  for (const relativePath of productPaths) {
    await writeRepoFile(fixture.repoRoot, relativePath, "{}\n");
  }
  await writeRepoFile(fixture.repoRoot, entryPath, "export const start = () => true;\n");
  const missingScanAllowlist = await writeAllowlist(fixture, {
    allowedChangedPaths: productPaths,
    productionScanPaths: [],
  });

  const missingScan = check(fixture.repoRoot, missingScanAllowlist);

  assert.notEqual(missingScan.status, 0);
  for (const relativePath of productPaths) {
    assert.match(
      missingScan.stdout,
      new RegExp(`PRODUCTION_SCAN_PATH_MISSING\\|path=${relativePath.replaceAll(".", "\\.")}`),
    );
  }

  await writeRepoFile(
    fixture.repoRoot,
    "config/intranet-opencode/opencode.json.template",
    [
      "{",
      '  "$schema": "https://opencode.ai/config.json",',
      '  "autoupdate": false',
      "}",
      "",
    ].join("\n"),
  );
  const scannedAllowlist = await writeAllowlist(fixture, {
    allowedChangedPaths: [...productPaths, entryPath],
    productionScanPaths: [...productPaths, entryPath],
    productionEntrypoints: [entryPath],
    productionModulePaths: [entryPath],
    productionAssetPaths: productPaths,
  });

  const scanned = check(fixture.repoRoot, scannedAllowlist);

  assert.equal(scanned.status, 0, scanned.stdout);
  assert.match(scanned.stdout, /^INTRA_SOURCE_CLOSURE=PASS$/m);
});

test("OpenCode schema 元数据例外不放行同一模板中的其它外部端点", async (t) => {
  const fixture = await createFixture(t);
  const relativePath = "config/intranet-opencode/opencode.json.template";
  await writeRepoFile(
    fixture.repoRoot,
    relativePath,
    [
      "{",
      '  "$schema": "https://opencode.ai/config.json",',
      '  "endpoint": "https://service.example.invalid/v1"',
      "}",
      "",
    ].join("\n"),
  );
  const allowlistPath = await writeAllowlist(fixture, {
    allowedChangedPaths: [relativePath],
    productionScanPaths: [relativePath],
  });

  const result = check(fixture.repoRoot, allowlistPath);

  assert.notEqual(result.status, 0);
  assert.match(
    result.stdout,
    new RegExp(`DOMAIN_BINDING\\|rule=EXTERNAL_URL;path=${relativePath.replaceAll(".", "\\.")};line=3`),
  );
  assert.doesNotMatch(
    result.stdout,
    new RegExp(`DOMAIN_BINDING\\|rule=EXTERNAL_URL;path=${relativePath.replaceAll(".", "\\.")};line=2`),
  );
  assert.doesNotMatch(result.stdout, /service\.example\.invalid/);
});

test("用户指南只允许精确 OpenCode Go 官方文档链接并拒绝任一 URL 变体", async (t) => {
  const fixture = await createFixture(t);
  const relativePath = "release/docs/USER-GUIDE.zh-CN.md";
  const exactUrl = "https://opencode.ai/docs/go/";
  const writeGuide = async (url) => {
    await writeRepoFile(
      fixture.repoRoot,
      relativePath,
      `权威产品文档：[Docs → Go](${url})\n`,
    );
    return writeAllowlist(fixture, {
      allowedChangedPaths: [relativePath],
      productionScanPaths: [relativePath],
      productionEntrypoints: [relativePath],
      productionModulePaths: [relativePath],
    });
  };

  const exact = check(fixture.repoRoot, await writeGuide(exactUrl));
  assert.equal(exact.status, 0, exact.stdout || exact.stderr);
  assert.match(exact.stdout, /^INTRA_SOURCE_CLOSURE=PASS$/m);

  const rejectedVariants = [
    "http://opencode.ai/docs/go/",
    "//opencode.ai/docs/go/",
    "https&#58;//opencode.ai/docs/go/",
    "https&#58//opencode.ai/docs/go/",
    "https&#x3a//opencode.ai/docs/go/",
    "https&colon;//opencode.ai/docs/go/",
    "https&colon;&sol;&sol;opencode.ai/docs/go/",
    "http:\\\\attacker.invalid\\path",
    "http:attacker.invalid/path",
    "ftp://opencode.ai/docs/go/",
    "ws://example.invalid/socket",
    "file:///C:/sensitive.txt",
    "file:/C:/sensitive.txt",
    "file:C:/sensitive.txt",
    "https://reader@opencode.ai/docs/go/",
    "http://127.0.0.1:80@attacker.invalid/path",
    "http://localhost:secret@attacker.invalid/path",
    "http://localhost/redirect?url=https://attacker.invalid/path",
    "http://127.0.0.1/#https://attacker.invalid/path",
    "http://localhost/%ZZ?next=https%3A%2F%2Fattacker.invalid/path",
    "http://localhost/redirect?next=https%252525253A%252525252F%252525252Fattacker.invalid/path",
    "https://attacker.invalid/${path}",
    "https://opencode.ai/docs/go/?source=${source}",
    "https://opencode.ai:8443/docs/go/",
    "https://opencode.ai/docs/go/?source=guide",
    "https://opencode.ai/docs/go/#endpoint",
    "https://opencode.ai/docs/",
    "https://opencode-ai.example/docs/go/",
    "https://docs.opencode.ai/docs/go/",
    "https://opencode.ai/redirect?url=https%3A%2F%2Fopencode.ai%2Fdocs%2Fgo%2F",
    "https://example.invalid/opencode/docs/go/",
  ];
  for (const variant of rejectedVariants) {
    const result = check(fixture.repoRoot, await writeGuide(variant));
    assert.notEqual(result.status, 0, `unexpectedly accepted ${variant}`);
    assert.match(
      result.stdout,
      /DOMAIN_BINDING\|rule=EXTERNAL_URL;path=release\/docs\/USER-GUIDE\.zh-CN\.md;line=1/u,
    );
    assert.doesNotMatch(result.stdout, new RegExp(variant.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u"));
  }

  const rejectedContexts = [
    `curl ${exactUrl}\n`,
    `runtimeEndpoint: ${exactUrl}\n`,
    `$env:OPENCODE_ENDPOINT = "${exactUrl}"\n`,
    '<a href="//attacker.invalid/path">external</a>\n',
    '<img src="//attacker.invalid/pixel.png" alt="">\n',
    '<form action=//attacker.invalid/submit></form>\n',
    '<a href="https&#58//attacker.invalid/path">external</a>\n',
    '<a href="https&#x3a//attacker.invalid/path">external</a>\n',
    '.hero { background: url(//attacker.invalid/p.png); }\n',
    '@import "//attacker.invalid/theme.css";\n',
    '<meta http-equiv="refresh" content="0;url=//attacker.invalid/path">\n',
    '<img srcset="//attacker.invalid/a.png 1x" alt="">\n',
    '[target]: //attacker.invalid/reference\n',
    '[x](<//attacker.invalid/inline>)\n',
    'fetch("//attacker.invalid/api")\n',
    '<a href="https&#58;&#47;&#47;attacker.invalid/path">external</a>\n',
    '<a href="&#47;&#47;attacker.invalid/path">external</a>\n',
    '<a href="htt&#112;://attacker.invalid/path">external</a>\n',
    '<a href="http&#115;://attacker.invalid/path">external</a>\n',
    '<a href="&#104;&#116;&#116;&#112;&#115;&#58;&#47;&#47;attacker.invalid/path">external</a>\n',
    String.raw`<a href="\\attacker.invalid\path">external</a>` + "\n",
    String.raw`<a href="/\\attacker.invalid/path">external</a>` + "\n",
    String.raw`<a href="\\/attacker.invalid/path">external</a>` + "\n",
  ];
  for (const context of rejectedContexts) {
    await writeRepoFile(fixture.repoRoot, relativePath, context);
    const contextAllowlist = await writeAllowlist(fixture, {
      allowedChangedPaths: [relativePath],
      productionScanPaths: [relativePath],
      productionEntrypoints: [relativePath],
      productionModulePaths: [relativePath],
    });
    const result = check(fixture.repoRoot, contextAllowlist);
    assert.notEqual(result.status, 0, `unexpectedly accepted non-citation context: ${context}`);
    assert.match(
      result.stdout,
      /DOMAIN_BINDING\|rule=EXTERNAL_URL;path=release\/docs\/USER-GUIDE\.zh-CN\.md;line=1/u,
    );
  }

  const otherPath = "release/docs/SECURITY-AND-OFFLINE.zh-CN.md";
  await writeRepoFile(
    fixture.repoRoot,
    otherPath,
    `权威产品文档：[Docs → Go](${exactUrl})\n`,
  );
  const otherPathAllowlist = await writeAllowlist(fixture, {
    allowedChangedPaths: [relativePath, otherPath],
    productionScanPaths: [relativePath, otherPath],
    productionEntrypoints: [relativePath, otherPath],
    productionModulePaths: [relativePath, otherPath],
  });
  const otherPathResult = check(fixture.repoRoot, otherPathAllowlist);
  assert.notEqual(otherPathResult.status, 0, "the exact URL escaped its one allowed path");
  assert.match(
    otherPathResult.stdout,
    /DOMAIN_BINDING\|rule=EXTERNAL_URL;path=release\/docs\/SECURITY-AND-OFFLINE\.zh-CN\.md;line=1/u,
  );
});

test("生产闭包只对精确 legal material 路径豁免正文扫描且仍绑定其字节", async (t) => {
  const fixture = await createFixture(t);
  const entryPath = "scripts/intranet-entry.mjs";
  const legalPath = "release/legal/product-LICENSE";
  const copiedPath = "release/NOTICE";
  const legalText = [
    "Third-party legal history may mention Jira, DemoBank, accountNumber, or academic-English courseware.",
    "See https://licenses.example.invalid/archive and legal@example.invalid.",
    "",
  ].join("\n");
  await writeRepoFile(fixture.repoRoot, entryPath, "export const start = () => true;\n");
  await writeRepoFile(fixture.repoRoot, legalPath, legalText);
  let allowlistPath = await writeAllowlist(fixture, {
    allowedChangedPaths: [entryPath, legalPath],
    productionScanPaths: [entryPath, legalPath],
    productionEntrypoints: [entryPath],
    productionModulePaths: [entryPath],
    productionAssetPaths: [legalPath],
  });

  const legal = check(fixture.repoRoot, allowlistPath);
  assert.equal(legal.status, 0, legal.stdout);
  assert.match(legal.stdout, /^INTRA_SOURCE_CLOSURE=PASS$/m);

  await writeRepoFile(fixture.repoRoot, copiedPath, legalText);
  allowlistPath = await writeAllowlist(fixture, {
    allowedChangedPaths: [entryPath, legalPath, copiedPath],
    productionScanPaths: [entryPath, legalPath, copiedPath],
    productionEntrypoints: [entryPath],
    productionModulePaths: [entryPath],
    productionAssetPaths: [legalPath, copiedPath],
  });
  const copied = check(fixture.repoRoot, allowlistPath);
  assert.notEqual(copied.status, 0);
  assert.match(copied.stdout, /DOMAIN_BINDING\|rule=EXTERNAL_URL;path=release\/NOTICE;line=2/u);
  assert.match(copied.stdout, /DOMAIN_BINDING\|rule=DOMAIN_INTEGRATION;path=release\/NOTICE;line=1/u);
});

test("生产入口拒绝导入未声明且含领域实现的既有模块", async (t) => {
  const fixture = await createFixture(t);
  await writeRepoFile(
    fixture.repoRoot,
    "scripts/control-center.mjs",
    'export const legacyProduct = "DemoBank";\n',
  );
  run("git", ["add", "scripts/control-center.mjs"], fixture.repoRoot);
  run("git", ["commit", "--amend", "--no-edit"], fixture.repoRoot);
  fixture.baseCommit = run("git", ["rev-parse", "HEAD"], fixture.repoRoot);

  const entryPath = "scripts/intranet-control-center.mjs";
  await writeRepoFile(
    fixture.repoRoot,
    entryPath,
    [
      'import "./control-center.mjs";',
      "export const start = () => true;",
      "",
    ].join("\n"),
  );
  const allowlistPath = await writeAllowlist(fixture, {
    allowedChangedPaths: [entryPath],
    productionScanPaths: [entryPath],
    productionEntrypoints: [entryPath],
    productionModulePaths: [entryPath],
    productionAssetPaths: [],
  });

  const result = check(fixture.repoRoot, allowlistPath);

  assert.notEqual(result.status, 0, result.stdout);
  assert.match(
    result.stdout,
    /PRODUCTION_MODULE_UNDECLARED\|importer=scripts\/intranet-control-center\.mjs;path=scripts\/control-center\.mjs/,
  );
  assert.doesNotMatch(result.stdout, /DemoBank/);
});

test("生产扫描覆盖完整文件并拒绝固定基线中遗留的领域绑定", async (t) => {
  const fixture = await createFixture(t);
  const relativePath = "scripts/control-center.mjs";
  await writeRepoFile(
    fixture.repoRoot,
    relativePath,
    'export const legacyProduct = "DemoBank";\n'
  );
  run("git", ["add", relativePath], fixture.repoRoot);
  run("git", ["commit", "--amend", "--no-edit"], fixture.repoRoot);
  fixture.baseCommit = run("git", ["rev-parse", "HEAD"], fixture.repoRoot);
  await writeRepoFile(
    fixture.repoRoot,
    relativePath,
    [
      'export const legacyProduct = "DemoBank";',
      'export const loopbackHost = "127.0.0.1";',
      ""
    ].join("\n")
  );
  const allowlistPath = await writeAllowlist(fixture, {
    allowedChangedPaths: [relativePath],
    productionScanPaths: [relativePath],
    productionEntrypoints: [relativePath],
    productionModulePaths: [relativePath],
    productionAssetPaths: []
  });

  const result = check(fixture.repoRoot, allowlistPath);

  assert.notEqual(result.status, 0, result.stdout);
  assert.match(result.stdout, /^INTRA_SOURCE_CLOSURE=FAIL$/m);
  assert.match(
    result.stdout,
    /DOMAIN_BINDING\|rule=DOMAIN_NAME;path=scripts\/control-center\.mjs;line=1/
  );
  assert.match(result.stdout, /^SCANNED_PRODUCTION_LINE_COUNT=3$/m);
});

test("生产依赖闭包绑定入口、传递模块、静态资产与聚合摘要", async (t) => {
  const fixture = await createFixture(t);
  const entryPath = "scripts/intranet-entry.mjs";
  const helperPath = "scripts/lib/neutral-helper.mjs";
  const lazyPath = "scripts/lib/neutral-lazy.mjs";
  const assetPath = "config/neutral-seed.json";
  await writeRepoFile(
    fixture.repoRoot,
    entryPath,
    [
      'import { neutral } from "./lib/neutral-helper.mjs";',
      'export const start = async () => neutral && (await import("./lib/neutral-lazy.mjs")).lazy;',
      ""
    ].join("\n")
  );
  await writeRepoFile(fixture.repoRoot, helperPath, "export const neutral = true;\n");
  await writeRepoFile(fixture.repoRoot, lazyPath, "export const lazy = true;\n");
  await writeRepoFile(fixture.repoRoot, assetPath, '{"kind":"neutral"}\n');
  const closure = {
    allowedChangedPaths: [entryPath, helperPath, lazyPath, assetPath],
    productionScanPaths: [entryPath, helperPath, lazyPath, assetPath],
    productionEntrypoints: [entryPath],
    productionModulePaths: [entryPath, helperPath, lazyPath],
    productionAssetPaths: [assetPath]
  };
  const allowlistPath = await writeAllowlist(fixture, closure);

  const pass = check(fixture.repoRoot, allowlistPath);

  assert.equal(pass.status, 0, pass.stdout);
  assert.match(pass.stdout, /^INTRA_SOURCE_CLOSURE=PASS$/m);
  assert.match(pass.stdout, /^PRODUCTION_DEPENDENCY_DIGEST=[a-f0-9]{64}$/m);

  const wrongDigestAllowlist = await writeAllowlist(fixture, {
    ...closure,
    productionDependencyDigest: "0".repeat(64)
  });
  const fail = check(fixture.repoRoot, wrongDigestAllowlist);
  assert.notEqual(fail.status, 0, fail.stdout);
  assert.match(fail.stdout, /PRODUCTION_DEPENDENCY_DIGEST_MISMATCH/);
});

test("生产闭包只允许生成策略使用清单锁定的 Playwright 1.61 解析器", async (t) => {
  const fixture = await createFixture(t);
  const entryPath = "scripts/lib/intranet-opencode-generation.mjs";
  await writeRepoFile(
    fixture.repoRoot,
    entryPath,
    [
      'import parser from "playwright/lib/transform/babelBundle";',
      "export const parse = parser.babelParse;",
      "",
    ].join("\n"),
  );
  const closure = {
    allowedChangedPaths: [entryPath],
    productionScanPaths: [entryPath],
    productionEntrypoints: [entryPath],
    productionModulePaths: [entryPath],
    productionAssetPaths: [],
  };
  const allowlistPath = await writeAllowlist(fixture, closure);

  const allowed = check(fixture.repoRoot, allowlistPath);
  assert.equal(allowed.status, 0, allowed.stdout);

  await writeRepoFile(
    fixture.repoRoot,
    entryPath,
    [
      'import parser from "playwright/lib/transform/babelBundle";',
      'import unreviewed from "unreviewed-parser";',
      "export const parse = parser.babelParse || unreviewed.parse;",
      "",
    ].join("\n"),
  );
  const driftedAllowlistPath = await writeAllowlist(fixture, closure);
  const rejected = check(fixture.repoRoot, driftedAllowlistPath);

  assert.notEqual(rejected.status, 0, rejected.stdout);
  assert.match(
    rejected.stdout,
    /PRODUCTION_EXTERNAL_MODULE_FORBIDDEN\|importer=scripts\/lib\/intranet-opencode-generation\.mjs;specifier=unreviewed-parser/,
  );
  assert.doesNotMatch(rejected.stdout, /specifier=playwright\/lib\/transform\/babelBundle/);
});

test("错误分支、非固定 HEAD 与通配允许项均被拒绝", async (t) => {
  const fixture = await createFixture(t);
  const relativePath = "scripts/lib/intranet-workbench.mjs";
  await writeRepoFile(fixture.repoRoot, relativePath, "export const neutral = true;\n");
  run("git", ["add", relativePath], fixture.repoRoot);
  run("git", ["commit", "-m", "unexpected commit"], fixture.repoRoot);
  run("git", ["switch", "-c", "unexpected/branch"], fixture.repoRoot);
  const allowlistPath = await writeAllowlist(fixture, {
    allowedChangedPaths: ["scripts/lib/*.mjs"],
    productionScanPaths: ["scripts/lib/*.mjs"]
  });

  const result = check(fixture.repoRoot, allowlistPath);

  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /ALLOWLIST_PATH_NOT_EXACT/);
  assert.match(result.stdout, /BASE_COMMIT_MISMATCH/);
  assert.match(result.stdout, /BRANCH_MISMATCH/);
  assert.match(result.stdout, /CHANGED_PATH_NOT_ALLOWED\|path=scripts\/lib\/intranet-workbench\.mjs/);
});

test("允许清单拒绝绝对路径、UNC、父级穿越与非规范路径", async (t) => {
  const fixture = await createFixture(t);
  const unsafePaths = [
    "../outside.mjs",
    "C:/outside.mjs",
    "//server/share/outside.mjs",
    "scripts//lib/duplicate-separator.mjs",
    "scripts/./lib/dot-segment.mjs"
  ];
  const allowlistPath = await writeAllowlist(fixture, {
    allowedChangedPaths: unsafePaths,
    productionScanPaths: []
  });

  const first = check(fixture.repoRoot, allowlistPath);
  const second = check(fixture.repoRoot, allowlistPath);

  assert.notEqual(first.status, 0);
  assert.equal((first.stdout.match(/ALLOWLIST_PATH_OUTSIDE_REPO/g) || []).length, unsafePaths.length);
  assert.equal(first.stdout, second.stdout);
});

test("被 Git 忽略的 env、用户 data 与报告文件仍被拒绝", async (t) => {
  const fixture = await createFixture(t);
  await writeRepoFile(
    fixture.repoRoot,
    ".gitignore",
    [".env*", "data/", "reports/", "auth/", ""].join("\n")
  );
  run("git", ["add", ".gitignore"], fixture.repoRoot);
  run("git", ["commit", "--amend", "--no-edit"], fixture.repoRoot);
  fixture.baseCommit = run("git", ["rev-parse", "HEAD"], fixture.repoRoot);

  const ignoredPaths = [
    ".env.private",
    "data/local-user.json",
    "reports/latest.html",
    "auth/storage-state.json"
  ];
  for (const relativePath of ignoredPaths) {
    await writeRepoFile(fixture.repoRoot, relativePath);
  }
  const allowlistPath = await writeAllowlist(fixture, {
    allowedChangedPaths: ignoredPaths,
    productionScanPaths: []
  });

  const result = check(fixture.repoRoot, allowlistPath);

  assert.notEqual(result.status, 0);
  for (const relativePath of ignoredPaths) {
    assert.match(
      result.stdout,
      new RegExp(`FORBIDDEN_PATH\\|[^\\n]*path=${relativePath.replaceAll(".", "\\.")}`)
    );
  }
});

test("被 Git 忽略的候选 runtime 与工具状态目录仍被源码闭包拒绝", async (t) => {
  const fixture = await createFixture(t);
  await writeRepoFile(
    fixture.repoRoot,
    ".gitignore",
    [".intranet-runtime/", ".opencode/", ".playwright-mcp/", ".codex-cli/", ".browser-profiles/", ""].join("\n")
  );
  run("git", ["add", ".gitignore"], fixture.repoRoot);
  run("git", ["commit", "--amend", "--no-edit"], fixture.repoRoot);
  fixture.baseCommit = run("git", ["rev-parse", "HEAD"], fixture.repoRoot);
  const ignoredPaths = [
    ".intranet-runtime/script-candidates/project-local/manifest.json",
    ".opencode/session/state.json",
    ".playwright-mcp/session.json",
    ".codex-cli/session.json",
    ".browser-profiles/profile/state.json"
  ];
  for (const relativePath of ignoredPaths) {
    await writeRepoFile(fixture.repoRoot, relativePath);
  }
  const allowlistPath = await writeAllowlist(fixture, {
    allowedChangedPaths: ignoredPaths,
    productionScanPaths: []
  });

  const result = check(fixture.repoRoot, allowlistPath);

  assert.notEqual(result.status, 0);
  for (const relativePath of ignoredPaths) {
    assert.match(
      result.stdout,
      new RegExp(`FORBIDDEN_PATH\\|rule=RUNTIME_OR_TOOL_STATE;path=${relativePath.replaceAll(".", "\\.")}`)
    );
  }
});
