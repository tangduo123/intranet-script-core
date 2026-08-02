import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  createStoredZip,
  verifyStoredZipBuffer,
  verifyStoredZipFile,
} from "../scripts/lib/intranet-release-archive.mjs";

test("creates a byte-identical deterministic STORE archive and verifies its ordered contents", () => {
  const entries = [
    { path: "runtime/z.txt", bytes: Buffer.from("last\n", "utf8") },
    { path: "app/a.txt", bytes: Buffer.from("first\n", "utf8") },
  ];

  const first = createStoredZip(entries);
  const second = createStoredZip([...entries].reverse());

  assert.deepEqual(first, second);

  const verified = verifyStoredZipBuffer(first);
  assert.equal(verified.archiveSize, first.length);
  assert.match(verified.archiveSha256, /^[a-f0-9]{64}$/u);
  assert.equal(verified.totalUncompressedSize, 11);
  assert.deepEqual(
    verified.entries.map(({ path, bytes }) => [path, bytes.toString("utf8")]),
    [
      ["app/a.txt", "first\n"],
      ["runtime/z.txt", "last\n"],
    ],
  );
});

test("rejects Windows-unsafe entry paths and case or NFC collisions", () => {
  const unsafePaths = [
    "../escape.txt",
    "/absolute.txt",
    "dir\\backslash.txt",
    "NUL.txt",
    "folder/COM1.log",
    "folder/COM\u00b9.log",
    "folder/LPT\u00b2.log",
    "folder/name:stream",
    "folder/trailing.",
    "folder/trailing ",
    "folder//empty.txt",
    "folder/control\u0001.txt",
    "folder/unpaired-\ud800.txt",
  ];
  for (const entryPath of unsafePaths) {
    assert.throws(
      () => createStoredZip([{ path: entryPath, bytes: Buffer.alloc(0) }]),
      (error) => error?.code === "ARCHIVE_PATH_INVALID",
      entryPath,
    );
  }

  for (const paths of [
    ["App/file.txt", "app/FILE.txt"],
    ["docs/caf\u00e9.txt", "docs/cafe\u0301.txt"],
  ]) {
    assert.throws(
      () => createStoredZip(paths.map((entryPath) => ({ path: entryPath, bytes: Buffer.alloc(0) }))),
      (error) => error?.code === "ARCHIVE_PATH_COLLISION",
      paths.join(" vs "),
    );
  }
});

test("verification rejects unsafe or colliding names even when archive headers otherwise agree", () => {
  const unsafeArchives = [
    replaceEntryName(
      createStoredZip([{ path: "safe/name.txt", bytes: Buffer.from("x") }]),
      "safe/name.txt",
      "../escape.txt",
    ),
    replaceEntryName(
      createStoredZip([{ path: "folder/ok1.txt", bytes: Buffer.from("x") }]),
      "folder/ok1.txt",
      "folder/NUL.txt",
    ),
    replaceEntryName(
      createStoredZip([{ path: "safe/name.txt", bytes: Buffer.from("x") }]),
      "safe/name.txt",
      "safe:name.txt",
    ),
  ];
  for (const archive of unsafeArchives) {
    assert.throws(
      () => verifyStoredZipBuffer(archive),
      (error) => error?.code === "ARCHIVE_PATH_INVALID",
    );
  }

  const collision = replaceEntryName(
    createStoredZip([
      { path: "App/a.txt", bytes: Buffer.from("a") },
      { path: "app/b.txt", bytes: Buffer.from("b") },
    ]),
    "app/b.txt",
    "app/a.txt",
  );
  assert.throws(
    () => verifyStoredZipBuffer(collision),
    (error) => error?.code === "ARCHIVE_PATH_COLLISION",
  );
});

test("rejects encrypted, descriptor, compressed, extended, multi-disk, Zip64, and unsafe-attribute archives", () => {
  const cases = [
    ["encryption", ({ archive, local, central }) => {
      archive.writeUInt16LE(0x0801, local + 6);
      archive.writeUInt16LE(0x0801, central + 8);
    }],
    ["data descriptor", ({ archive, local, central }) => {
      archive.writeUInt16LE(0x0808, local + 6);
      archive.writeUInt16LE(0x0808, central + 8);
    }],
    ["compression", ({ archive, local, central }) => {
      archive.writeUInt16LE(8, local + 8);
      archive.writeUInt16LE(8, central + 10);
    }],
    ["local extra", ({ archive, local }) => archive.writeUInt16LE(1, local + 28)],
    ["central extra", ({ archive, central }) => archive.writeUInt16LE(1, central + 30)],
    ["entry comment", ({ archive, central }) => archive.writeUInt16LE(1, central + 32)],
    ["multi-disk", ({ archive, eocd }) => archive.writeUInt16LE(1, eocd + 4)],
    ["Zip64 sentinel", ({ archive, central }) => archive.writeUInt32LE(0xffffffff, central + 24)],
    ["unsafe attributes", ({ archive, central }) => archive.writeUInt32LE(0, central + 38)],
    ["missing UTF-8 flag", ({ archive, local, central }) => {
      archive.writeUInt16LE(0, local + 6);
      archive.writeUInt16LE(0, central + 8);
    }],
  ];

  for (const [name, mutate] of cases) {
    const malicious = mutateSingleEntryArchive(mutate);
    assert.throws(
      () => verifyStoredZipBuffer(malicious),
      (error) => error?.code === "ARCHIVE_UNSUPPORTED"
        && error.message === "Archive uses an unsupported ZIP feature.",
      name,
    );
  }
});

test("rejects local/central disagreement, payload tampering, trailing bytes, invalid UTF-8, and unsorted entries", () => {
  const inconsistentCrc = mutateSingleEntryArchive(({ archive, local }) => {
    archive.writeUInt32LE((archive.readUInt32LE(local + 14) + 1) >>> 0, local + 14);
  });
  assertArchiveFailure(inconsistentCrc, "ARCHIVE_FORMAT_INVALID");

  const inconsistentSize = mutateSingleEntryArchive(({ archive, local }) => {
    archive.writeUInt32LE(6, local + 18);
  });
  assertArchiveFailure(inconsistentSize, "ARCHIVE_FORMAT_INVALID");

  const inconsistentCount = mutateSingleEntryArchive(({ archive, eocd }) => {
    archive.writeUInt16LE(0, eocd + 8);
  });
  assertArchiveFailure(inconsistentCount, "ARCHIVE_FORMAT_INVALID");

  const inconsistentCentralSize = mutateSingleEntryArchive(({ archive, eocd }) => {
    archive.writeUInt32LE(archive.readUInt32LE(eocd + 12) + 1, eocd + 12);
  });
  assertArchiveFailure(inconsistentCentralSize, "ARCHIVE_FORMAT_INVALID");

  const inconsistentCentralOffset = mutateSingleEntryArchive(({ archive, eocd }) => {
    archive.writeUInt32LE(archive.readUInt32LE(eocd + 16) + 1, eocd + 16);
  });
  assertArchiveFailure(inconsistentCentralOffset, "ARCHIVE_FORMAT_INVALID");

  const inconsistentLocalOffset = mutateSingleEntryArchive(({ archive, central }) => {
    archive.writeUInt32LE(1, central + 42);
  });
  assertArchiveFailure(inconsistentLocalOffset, "ARCHIVE_FORMAT_INVALID");

  const tamperedPayload = mutateSingleEntryArchive(({ archive, local }) => {
    const nameLength = archive.readUInt16LE(local + 26);
    archive[local + 30 + nameLength] ^= 0xff;
  });
  assertArchiveFailure(tamperedPayload, "ARCHIVE_INTEGRITY_FAILED");

  const trailing = Buffer.concat([
    createStoredZip([{ path: "app/file.txt", bytes: Buffer.from("payload") }]),
    Buffer.from([0]),
  ]);
  assertArchiveFailure(trailing, "ARCHIVE_FORMAT_INVALID");

  const invalidUtf8 = mutateSingleEntryArchive(({ archive, local, central }) => {
    archive[local + 30] = 0xff;
    archive[central + 46] = 0xff;
  });
  assertArchiveFailure(invalidUtf8, "ARCHIVE_FORMAT_INVALID");

  const unsorted = Buffer.from(createStoredZip([
    { path: "a.txt", bytes: Buffer.from("a") },
    { path: "b.txt", bytes: Buffer.from("b") },
  ]));
  const eocd = unsorted.length - 22;
  const central = unsorted.readUInt32LE(eocd + 16);
  const secondLocal = 30 + Buffer.byteLength("a.txt") + 1;
  const secondCentral = central + 46 + Buffer.byteLength("a.txt");
  unsorted[30] = "b".charCodeAt(0);
  unsorted[secondLocal + 30] = "a".charCodeAt(0);
  unsorted[central + 46] = "b".charCodeAt(0);
  unsorted[secondCentral + 46] = "a".charCodeAt(0);
  assertArchiveFailure(unsorted, "ARCHIVE_ORDER_INVALID");
});

test("enforces count and byte limits for buffers and verifies only a single-link regular archive file", async (t) => {
  const twoEntries = createStoredZip([
    { path: "a.txt", bytes: Buffer.from("aa") },
    { path: "b.txt", bytes: Buffer.from("bb") },
  ]);
  assert.throws(
    () => createStoredZip([
      { path: "a.txt", bytes: Buffer.alloc(0) },
      { path: "b.txt", bytes: Buffer.alloc(0) },
    ], { maxEntries: 1 }),
    (error) => error?.code === "ARCHIVE_LIMIT_EXCEEDED",
  );
  assert.throws(
    () => verifyStoredZipBuffer(twoEntries, { maxEntries: 1 }),
    (error) => error?.code === "ARCHIVE_LIMIT_EXCEEDED",
  );
  assert.throws(
    () => verifyStoredZipBuffer(twoEntries, { maxEntryBytes: 1 }),
    (error) => error?.code === "ARCHIVE_LIMIT_EXCEEDED",
  );
  assert.throws(
    () => verifyStoredZipBuffer(twoEntries, { maxTotalUncompressedBytes: 3 }),
    (error) => error?.code === "ARCHIVE_LIMIT_EXCEEDED",
  );
  assert.throws(
    () => verifyStoredZipBuffer(twoEntries, { maxArchiveBytes: twoEntries.length - 1 }),
    (error) => error?.code === "ARCHIVE_LIMIT_EXCEEDED",
  );

  const temporaryRoot = await fs.mkdtemp(path.join(os.tmpdir(), "intranet-release-archive-"));
  t.after(() => fs.rm(temporaryRoot, { recursive: true, force: true }));
  const archivePath = path.join(temporaryRoot, "release.zip");
  const linkedPath = path.join(temporaryRoot, "linked.zip");
  await fs.writeFile(archivePath, twoEntries);
  const verified = await verifyStoredZipFile(archivePath);
  assert.deepEqual(verified.entries.map((entry) => entry.path), ["a.txt", "b.txt"]);
  await fs.link(archivePath, linkedPath);
  await assert.rejects(
    verifyStoredZipFile(linkedPath),
    (error) => error?.code === "ARCHIVE_INPUT_INVALID"
      && error.message === "Archive input must be a single-link regular file.",
  );
});

test("rejects limit configurations that would permit Zip64 sentinels or hide option mistakes", () => {
  const entry = [{ path: "a.txt", bytes: Buffer.alloc(0) }];
  for (const options of [
    { maxEntries: 0xffff },
    { maxArchiveBytes: 0xffffffff },
    { maxEntryBytes: 0xffffffff },
    { maxTotalUncompressedBytes: 0xffffffff },
    { maxEntriez: 1 },
  ]) {
    assert.throws(
      () => createStoredZip(entry, options),
      (error) => error?.code === "ARCHIVE_INPUT_INVALID"
        && error.message === "Archive options are invalid.",
    );
  }
});

test("returns stable safe errors for malformed public inputs", () => {
  const sparseEntries = new Array(1);
  const cases = [
    [() => createStoredZip(sparseEntries), "ARCHIVE_INPUT_INVALID"],
    [() => createStoredZip([{ path: "a.txt" }]), "ARCHIVE_INPUT_INVALID"],
    [() => verifyStoredZipBuffer("not-a-buffer"), "ARCHIVE_INPUT_INVALID"],
    [() => verifyStoredZipBuffer(Buffer.alloc(21)), "ARCHIVE_FORMAT_INVALID"],
  ];
  for (const [operation, code] of cases) {
    assert.throws(
      operation,
      (error) => error?.code === code
        && typeof error.message === "string"
        && !error.message.includes("not-a-buffer"),
    );
  }
});

test("file verification failures expose only a stable code and safe message", async () => {
  const missingPath = path.join(
    os.tmpdir(),
    `missing-intranet-release-${process.pid}-${Date.now()}.zip`,
  );
  await assert.rejects(
    verifyStoredZipFile(missingPath),
    (error) => error?.code === "ARCHIVE_INPUT_INVALID"
      && error.message === "Archive input is unavailable."
      && !("cause" in error)
      && !error.message.includes(missingPath),
  );
});

function replaceEntryName(archive, from, to) {
  const fromBytes = Buffer.from(from, "utf8");
  const toBytes = Buffer.from(to, "utf8");
  assert.equal(toBytes.length, fromBytes.length, "test fixture names must have equal byte lengths");
  const result = Buffer.from(archive);
  let offset = 0;
  let replacements = 0;
  while ((offset = result.indexOf(fromBytes, offset)) >= 0) {
    toBytes.copy(result, offset);
    offset += toBytes.length;
    replacements += 1;
  }
  assert.equal(replacements, 2, "entry name must occur in local and central headers");
  return result;
}

function mutateSingleEntryArchive(mutate) {
  const archive = Buffer.from(createStoredZip([
    { path: "app/file.txt", bytes: Buffer.from("payload", "utf8") },
  ]));
  const eocd = archive.length - 22;
  const central = archive.readUInt32LE(eocd + 16);
  mutate({ archive, local: 0, central, eocd });
  return archive;
}

function assertArchiveFailure(archive, code) {
  assert.throws(
    () => verifyStoredZipBuffer(archive),
    (error) => error?.code === code
      && typeof error.message === "string"
      && !error.message.includes("app/file.txt"),
  );
}
