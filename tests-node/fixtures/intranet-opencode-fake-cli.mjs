import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

const [mode, ...args] = process.argv.slice(2);

if (mode === "normal") {
  process.stdout.write(
    `${JSON.stringify({ args, marker: process.env.INTRA_FAKE_MARKER ?? null })}\n`,
  );
  process.stderr.write("fake-cli diagnostic\n");
  process.exitCode = 0;
} else if (mode === "tree" || mode === "policy-tree") {
  const [pidFile, lateFile, triggerFile, failsafeRaw = "5000"] = args;
  const descendant = spawn(
    process.execPath,
    [
      "-e",
      [
        'const { appendFileSync, existsSync } = require("node:fs");',
        "const [lateFile, triggerFile, failsafeRaw] = process.argv.slice(1);",
        "const watcher = setInterval(() => {",
        "  if (!existsSync(triggerFile)) return;",
        "  clearInterval(watcher);",
        "  appendFileSync(lateFile, 'late-output\\n');",
        "  process.exit(0);",
        "}, 25);",
        "setTimeout(() => process.exit(0), Number(failsafeRaw));",
      ].join("\n"),
      lateFile,
      triggerFile,
      failsafeRaw,
    ],
    { stdio: ["ignore", "inherit", "inherit"] },
  );
  process.stdout.write(`tree-ready:${descendant.pid}\n`, () => {
    writeFileSync(pidFile, String(descendant.pid), "utf8");
  });
  if (mode === "policy-tree") process.stdout.write("forbidden-tool:filesystem\n");
  setTimeout(() => process.exit(0), Number(failsafeRaw));
  setInterval(() => {}, 100);
} else if (mode === "success-orphan") {
  const [pidFile, lateFile, triggerFile, failsafeRaw = "5000"] = args;
  const descendant = spawn(
    process.execPath,
    [
      "-e",
      [
        'const { appendFileSync, existsSync } = require("node:fs");',
        "const [lateFile, triggerFile, failsafeRaw] = process.argv.slice(1);",
        "const watcher = setInterval(() => {",
        "  if (!existsSync(triggerFile)) return;",
        "  clearInterval(watcher);",
        "  appendFileSync(lateFile, 'late-output\\n');",
        "  process.exit(0);",
        "}, 25);",
        "setTimeout(() => process.exit(0), Number(failsafeRaw));",
      ].join("\n"),
      lateFile,
      triggerFile,
      failsafeRaw,
    ],
    { detached: true, stdio: "ignore" },
  );
  descendant.unref();
  writeFileSync(pidFile, String(descendant.pid), "utf8");
  process.stdout.write(`success-orphan-ready:${descendant.pid}\n`);
} else if (mode === "flood") {
  const [stream = "stdout", sizeRaw = "256"] = args;
  const target = stream === "stderr" ? process.stderr : process.stdout;
  target.write(Buffer.alloc(Number(sizeRaw), stream === "stderr" ? "e" : "o"));
} else if (mode === "stdin-digest") {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  const stdin = Buffer.concat(chunks);
  process.stdout.write(`${JSON.stringify({
    args,
    byteCount: stdin.length,
    digest: sha256(stdin),
  })}\n`);
} else if (mode === "spawn-marker") {
  writeFileSync(args[0], "spawned", "utf8");
} else if (mode === "close-stdin-early") {
  process.stdin.destroy();
} else if (mode === "official-role") {
  await runOfficialRole(args);
} else {
  process.stderr.write(`unknown fake CLI mode: ${mode || "<missing>"}\n`);
  process.exitCode = 64;
}

async function runOfficialRole([behavior = "happy", role, requestId, inputDigest]) {
  if (process.env.INTRA_UNTRUSTED_SENTINEL !== undefined) {
    process.stderr.write("untrusted parent environment reached the role process\n");
    process.exitCode = 67;
    return;
  }
  const supportedBehaviors = new Set([
    "happy", "official-complete-tools", "artifact-before-tool", "decoder-split", "duplicate-key", "extra-file", "extra-link", "forbidden-tool-tree",
    "handoff-drift", "malformed-utf8", "out-of-order", "oversized-line", "path-absolute",
    "path-ads", "path-device", "path-protected", "path-unc", "root-role", "unknown-event",
    "unterminated",
  ]);
  if (!supportedBehaviors.has(behavior)) {
    process.stderr.write(`unsupported official-role behavior: ${behavior}\n`);
    process.exitCode = 65;
    return;
  }

  const protocolVersion = "aiautotest-official-role-jsonl.v1";
  const event = (type, fields = {}) => ({ protocolVersion, type, role, ...fields });
  if (role === "planner" && behavior === "forbidden-tool-tree") {
    const lateFile = path.resolve("late-output.txt");
    const descendant = spawn(process.execPath, [
      "-e",
      [
        'const { appendFileSync } = require("node:fs");',
        "const [lateFile] = process.argv.slice(1);",
        "setTimeout(() => appendFileSync(lateFile, 'late-output\\n'), 3000);",
        "setTimeout(() => process.exit(0), 5000);",
        "setInterval(() => {}, 100);",
      ].join("\n"),
      lateFile,
    ], { detached: true, stdio: "ignore" });
    descendant.unref();
    writeFileSync("descendant.pid", String(descendant.pid), "utf8");
    process.stderr.write(`descendant-pid:${descendant.pid}\n`);
    process.stdout.write(`${JSON.stringify(event("role.started"))}\n`);
    process.stdout.write(`${JSON.stringify(event("tool.called", { tool: "root-shell" }))}\n`);
    setTimeout(() => process.exit(0), 5000);
    setInterval(() => {}, 100);
    return;
  }
  if (role === "planner" && behavior === "oversized-line") {
    process.stdout.write(`${JSON.stringify(event("role.started", { padding: "x".repeat(70 * 1024) }))}\n`);
    return;
  }
  if (role === "planner" && behavior === "malformed-utf8") {
    process.stdout.write(Buffer.from([0xc3, 0x28, 0x0a]));
    return;
  }
  if (role === "planner" && behavior === "duplicate-key") {
    process.stdout.write(`{"protocolVersion":"${protocolVersion}","type":"role.started","type":"role.completed","role":"planner"}\n`);
    return;
  }
  const badPlannerEvents = {
    "artifact-before-tool": [event("role.started"), event("artifact.written", { path: "plan.md", digest: "0".repeat(64) })],
    "out-of-order": [event("role.started"), event("tool.called", { tool: "planner_save_plan", path: "plan.md" })],
    "path-absolute": [event("role.started"), event("tool.called", { tool: "planner_setup_page", path: "C:\\protected\\spec.ts" })],
    "path-ads": [event("role.started"), event("tool.called", { tool: "planner_setup_page", path: "plan.md:secret" })],
    "path-device": [event("role.started"), event("tool.called", { tool: "planner_setup_page", path: "NUL.txt" })],
    "path-protected": [event("role.started"), event("tool.called", { tool: "planner_setup_page", path: "tests/generated/protected.spec.ts" })],
    "path-unc": [event("role.started"), event("tool.called", { tool: "planner_setup_page", path: "\\\\server\\share\\spec.ts" })],
    "root-role": [event("role.started", { role: "root" })],
    "unknown-event": [event("role.started"), event("root.operation")],
  };
  if (role === "planner" && badPlannerEvents[behavior]) {
    await writeJsonlInSplitChunks(badPlannerEvents[behavior]);
    setTimeout(() => process.exit(0), 5000);
    setInterval(() => {}, 100);
    return;
  }

  const events = [event("role.started")];
  const input = JSON.parse(readFileSync("input.json", "utf8"));

  if (role === "planner") {
    const plan = [
      "# Official role fixture plan",
      "",
      `Task: ${input.task.id}`,
      `Scenario digest: ${input.task.scenarioDigest}`,
      `Input digest: ${inputDigest}`,
      "",
    ].join("\n");
    const handoff = [
      "GENERATOR HANDOFF",
      `request=${requestId}`,
      `input=${inputDigest}`,
      `plan=${sha256(plan)}`,
      "",
    ].join("\n");
    writeFileSync("plan.md", plan, "utf8");
    writeFileSync("handoff.txt", handoff, "utf8");
    events.push(event("tool.called", { tool: "planner_setup_page" }));
    if (behavior === "official-complete-tools") {
      events.push(event("tool.called", { tool: "search" }));
      events.push(event("tool.called", { tool: "browser_file_upload" }));
      events.push(event("tool.called", { tool: "browser_network_request" }));
      events.push(event("tool.called", { tool: "browser_network_requests" }));
      events.push(event("tool.called", { tool: "browser_run_code_unsafe" }));
    }
    events.push(event("tool.called", { tool: "browser_snapshot" }));
    events.push(event("tool.called", { tool: "planner_save_plan", path: "plan.md" }));
    events.push(event("artifact.written", { path: "plan.md", digest: sha256(plan) }));
    events.push(event("artifact.written", { path: "handoff.txt", digest: sha256(handoff) }));
  } else if (role === "generator") {
    const handoff = readFileSync("handoff.txt", "utf8");
    const plan = readFileSync("plan.md", "utf8");
    const spec = [
      'import { test, expect } from "@playwright/test";',
      'import { loadTestRecords } from "../../src/data/testData";',
      "",
      `// input-digest: ${inputDigest}`,
      `// plan-digest: ${sha256(plan)}`,
      `const records = loadTestRecords(${JSON.stringify(input.dataset.ref.datasetId)});`,
      "for (const rec of records) {",
      `  test(\`${input.task.title} \${rec.name}\`, async () => {`,
      "    expect(rec.data.value).toBeDefined();",
      "  });",
      "}",
      "",
    ].join("\n");
    if (behavior === "handoff-drift") writeFileSync("handoff.txt", `${handoff}x`, "utf8");
    writeFileSync("spec.ts", spec, "utf8");
    if (behavior === "extra-file") writeFileSync("extra.txt", "unexpected", "utf8");
    if (behavior === "extra-link") symlinkSync(path.resolve("."), "aa-link", "junction");
    events.push(event("handoff.accepted", { digest: sha256(handoff) }));
    events.push(event("tool.called", { tool: "generator_setup_page" }));
    if (behavior === "official-complete-tools") {
      events.push(event("tool.called", { tool: "search" }));
      events.push(event("tool.called", { tool: "browser_file_upload" }));
    }
    events.push(event("tool.called", { tool: "browser_navigate" }));
    events.push(event("tool.called", { tool: "generator_read_log" }));
    events.push(event("tool.called", { tool: "generator_write_test", path: "spec.ts" }));
    events.push(event("artifact.written", { path: "spec.ts", digest: sha256(spec) }));
  } else if (role === "healer") {
    const spec = readFileSync("spec.ts", "utf8");
    writeFileSync("spec.ts", spec, "utf8");
    events.push(event("tool.called", { tool: "test_run" }));
    events.push(event("tool.called", { tool: "test_debug" }));
    if (behavior === "official-complete-tools") {
      events.push(event("tool.called", { tool: "search" }));
      events.push(event("tool.called", { tool: "edit", path: "spec.ts" }));
    }
    events.push(event("tool.called", { tool: "browser_snapshot" }));
    events.push(event("tool.called", { tool: "test_run" }));
    events.push(event("artifact.written", { path: "spec.ts", digest: sha256(spec) }));
  } else {
    process.stderr.write(`unknown official role: ${role}\n`);
    process.exitCode = 66;
    return;
  }
  events.push(event("role.completed"));
  await writeJsonlInSplitChunks(events, {
    prefix: behavior === "decoder-split" ? "中" : "",
    finalNewline: behavior !== "unterminated",
  });
  if (behavior !== "unterminated") {
    setTimeout(() => process.exit(0), 5000);
    setInterval(() => {}, 100);
  }
}

async function writeJsonlInSplitChunks(events, { prefix = "", finalNewline = true } = {}) {
  for (let index = 0; index < events.length; index += 1) {
    const line = `${prefix}${JSON.stringify(events[index])}${index < events.length - 1 || finalNewline ? "\n" : ""}`;
    if (index === 0) {
      const bytes = Buffer.from(line, "utf8");
      const splitAt = prefix ? 1 : 11;
      process.stdout.write(bytes.subarray(0, splitAt));
      await new Promise((resolve) => setTimeout(resolve, 5));
      process.stdout.write(bytes.subarray(splitAt));
    } else {
      process.stdout.write(line);
    }
  }
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}
