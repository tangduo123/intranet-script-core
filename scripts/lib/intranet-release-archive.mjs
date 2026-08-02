import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

const LOCAL_SIGNATURE = 0x04034b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const EOCD_SIGNATURE = 0x06054b50;
const VERSION_MADE_BY = 0x0314;
const VERSION_NEEDED = 20;
const UTF8_FLAG = 0x0800;
const DOS_TIME = 0;
const DOS_DATE = 0x0021;
const REGULAR_FILE_ATTRIBUTES = (0o100644 << 16) >>> 0;
const WINDOWS_FORBIDDEN_PATH_CHARACTER_PATTERN = /[\p{Cc}<>:"|?*]/u;
const WINDOWS_DEVICE_SEGMENT_PATTERN = /^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|com(?:[1-9]|[¹²³])|lpt(?:[1-9]|[¹²³]))(?:\..*)?$/iu;
const MAX_PATH_BYTES = 4096;
const MAX_PATH_SEGMENT_LENGTH = 255;
const ZIP32_MAX_VALUE = 0xfffffffe;
const ZIP32_MAX_ENTRY_COUNT = 0xfffe;
const CRC32_TABLE = createCrc32Table();

export const DEFAULT_ARCHIVE_LIMITS = Object.freeze({
  maxArchiveBytes: 512 * 1024 * 1024,
  maxEntries: 2_048,
  maxEntryBytes: 256 * 1024 * 1024,
  maxTotalUncompressedBytes: 500 * 1024 * 1024,
});

export function createStoredZip(entries, options = {}) {
  const limits = normalizeLimits(options);
  if (!Array.isArray(entries) || entries.length < 1 || !hasDenseIndexes(entries)) {
    throw archiveError("ARCHIVE_INPUT_INVALID", "Archive entries are invalid.");
  }
  if (entries.length > limits.maxEntries) {
    throw archiveError("ARCHIVE_LIMIT_EXCEEDED", "Archive limits were exceeded.");
  }
  const seenPathKeys = new Set();
  const prepared = entries.map((entry) => {
    if (!entry || typeof entry !== "object" || typeof entry.path !== "string") {
      throw archiveError("ARCHIVE_INPUT_INVALID", "Archive entries are invalid.");
    }
    validateEntryPath(entry.path);
    const pathKey = windowsPathKey(entry.path);
    if (seenPathKeys.has(pathKey)) {
      throw archiveError("ARCHIVE_PATH_COLLISION", "Archive entry paths collide.");
    }
    seenPathKeys.add(pathKey);
    const bytes = toBuffer(entry.bytes);
    return { path: entry.path, name: Buffer.from(entry.path, "utf8"), bytes };
  }).sort((left, right) => Buffer.compare(left.name, right.name));
  enforceLimits(prepared, limits);

  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  for (const entry of prepared) {
    const crc = crc32(entry.bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIGNATURE, 0);
    local.writeUInt16LE(VERSION_NEEDED, 4);
    local.writeUInt16LE(UTF8_FLAG, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(entry.bytes.length, 18);
    local.writeUInt32LE(entry.bytes.length, 22);
    local.writeUInt16LE(entry.name.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, entry.name, entry.bytes);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL_SIGNATURE, 0);
    central.writeUInt16LE(VERSION_MADE_BY, 4);
    central.writeUInt16LE(VERSION_NEEDED, 6);
    central.writeUInt16LE(UTF8_FLAG, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(entry.bytes.length, 20);
    central.writeUInt32LE(entry.bytes.length, 24);
    central.writeUInt16LE(entry.name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(REGULAR_FILE_ATTRIBUTES, 38);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, entry.name);
    localOffset += local.length + entry.name.length + entry.bytes.length;
  }

  const centralBytes = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIGNATURE, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(prepared.length, 8);
  eocd.writeUInt16LE(prepared.length, 10);
  eocd.writeUInt32LE(centralBytes.length, 12);
  eocd.writeUInt32LE(localOffset, 16);
  eocd.writeUInt16LE(0, 20);
  const archive = Buffer.concat([...localParts, centralBytes, eocd]);
  if (archive.length > limits.maxArchiveBytes) {
    throw archiveError("ARCHIVE_LIMIT_EXCEEDED", "Archive limits were exceeded.");
  }
  return archive;
}

function hasDenseIndexes(values) {
  for (let index = 0; index < values.length; index += 1) {
    if (!Object.hasOwn(values, index)) return false;
  }
  return true;
}

function validateEntryPath(value) {
  if (!value || !value.isWellFormed()
    || value.includes("\\") || value.startsWith("/") || value.endsWith("/")
    || Buffer.byteLength(value, "utf8") > MAX_PATH_BYTES
    || WINDOWS_FORBIDDEN_PATH_CHARACTER_PATTERN.test(value)) {
    throw archiveError("ARCHIVE_PATH_INVALID", "Archive entry path is unsafe.");
  }
  const segments = value.split("/");
  if (segments.some((segment) => !segment
    || segment === "."
    || segment === ".."
    || segment.length > MAX_PATH_SEGMENT_LENGTH
    || /[ .]$/u.test(segment)
    || WINDOWS_DEVICE_SEGMENT_PATTERN.test(segment)
    || segment.toLowerCase() === "globalroot"
    || segment.toLowerCase().startsWith("globalroot."))) {
    throw archiveError("ARCHIVE_PATH_INVALID", "Archive entry path is unsafe.");
  }
}

function windowsPathKey(value) {
  return value.normalize("NFC").toLowerCase();
}

export function verifyStoredZipBuffer(input, options = {}) {
  const limits = normalizeLimits(options);
  const archive = toBuffer(input);
  if (archive.length > limits.maxArchiveBytes) {
    throw archiveError("ARCHIVE_LIMIT_EXCEEDED", "Archive limits were exceeded.");
  }
  if (archive.length < 22 || archive.readUInt32LE(archive.length - 22) !== EOCD_SIGNATURE) {
    throw archiveError("ARCHIVE_FORMAT_INVALID", "Archive structure is invalid.");
  }
  const eocdOffset = archive.length - 22;
  const disk = archive.readUInt16LE(eocdOffset + 4);
  const centralDisk = archive.readUInt16LE(eocdOffset + 6);
  const diskCount = archive.readUInt16LE(eocdOffset + 8);
  const entryCount = archive.readUInt16LE(eocdOffset + 10);
  const centralSize = archive.readUInt32LE(eocdOffset + 12);
  const centralOffset = archive.readUInt32LE(eocdOffset + 16);
  const commentLength = archive.readUInt16LE(eocdOffset + 20);
  if (disk !== 0 || centralDisk !== 0 || commentLength !== 0
    || diskCount === 0xffff || entryCount === 0xffff
    || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw archiveError("ARCHIVE_UNSUPPORTED", "Archive uses an unsupported ZIP feature.");
  }
  if (diskCount !== entryCount || centralOffset + centralSize !== eocdOffset || entryCount < 1) {
    throw archiveError("ARCHIVE_FORMAT_INVALID", "Archive structure is invalid.");
  }
  if (entryCount > limits.maxEntries) {
    throw archiveError("ARCHIVE_LIMIT_EXCEEDED", "Archive limits were exceeded.");
  }

  const entries = [];
  const seenPathKeys = new Set();
  let previousName;
  let centralCursor = centralOffset;
  let expectedLocalOffset = 0;
  let totalUncompressedSize = 0;
  for (let index = 0; index < entryCount; index += 1) {
    assertReadable(archive, centralCursor, 46);
    if (archive.readUInt32LE(centralCursor) !== CENTRAL_SIGNATURE) {
      throw archiveError("ARCHIVE_FORMAT_INVALID", "Archive structure is invalid.");
    }
    const compressedSize = archive.readUInt32LE(centralCursor + 20);
    const uncompressedSize = archive.readUInt32LE(centralCursor + 24);
    const nameLength = archive.readUInt16LE(centralCursor + 28);
    const extraLength = archive.readUInt16LE(centralCursor + 30);
    const entryCommentLength = archive.readUInt16LE(centralCursor + 32);
    const entryDisk = archive.readUInt16LE(centralCursor + 34);
    const internalAttributes = archive.readUInt16LE(centralCursor + 36);
    const externalAttributes = archive.readUInt32LE(centralCursor + 38);
    const localOffset = archive.readUInt32LE(centralCursor + 42);
    if (archive.readUInt16LE(centralCursor + 4) !== VERSION_MADE_BY
      || archive.readUInt16LE(centralCursor + 6) !== VERSION_NEEDED
      || archive.readUInt16LE(centralCursor + 8) !== UTF8_FLAG
      || archive.readUInt16LE(centralCursor + 10) !== 0
      || archive.readUInt16LE(centralCursor + 12) !== DOS_TIME
      || archive.readUInt16LE(centralCursor + 14) !== DOS_DATE
      || extraLength !== 0
      || entryCommentLength !== 0
      || entryDisk !== 0
      || internalAttributes !== 0
      || externalAttributes !== REGULAR_FILE_ATTRIBUTES
      || compressedSize === 0xffffffff
      || uncompressedSize === 0xffffffff
      || localOffset === 0xffffffff) {
      throw archiveError("ARCHIVE_UNSUPPORTED", "Archive uses an unsupported ZIP feature.");
    }
    const variableLength = nameLength + extraLength + entryCommentLength;
    assertReadable(archive, centralCursor + 46, variableLength);
    const name = archive.subarray(centralCursor + 46, centralCursor + 46 + nameLength);
    if (previousName && Buffer.compare(previousName, name) >= 0) {
      throw archiveError("ARCHIVE_ORDER_INVALID", "Archive entries are not strictly ordered.");
    }
    previousName = Buffer.from(name);
    const entryPath = decodeUtf8(name);
    validateEntryPath(entryPath);
    const pathKey = windowsPathKey(entryPath);
    if (seenPathKeys.has(pathKey)) {
      throw archiveError("ARCHIVE_PATH_COLLISION", "Archive entry paths collide.");
    }
    seenPathKeys.add(pathKey);
    if (compressedSize !== uncompressedSize || localOffset !== expectedLocalOffset) {
      throw archiveError("ARCHIVE_FORMAT_INVALID", "Archive structure is invalid.");
    }
    if (uncompressedSize > limits.maxEntryBytes
      || totalUncompressedSize + uncompressedSize > limits.maxTotalUncompressedBytes) {
      throw archiveError("ARCHIVE_LIMIT_EXCEEDED", "Archive limits were exceeded.");
    }
    totalUncompressedSize += uncompressedSize;

    assertReadable(archive, localOffset, 30);
    if (archive.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
      throw archiveError("ARCHIVE_FORMAT_INVALID", "Archive structure is invalid.");
    }
    const localNameLength = archive.readUInt16LE(localOffset + 26);
    const localExtraLength = archive.readUInt16LE(localOffset + 28);
    if (archive.readUInt16LE(localOffset + 4) !== VERSION_NEEDED
      || archive.readUInt16LE(localOffset + 6) !== UTF8_FLAG
      || archive.readUInt16LE(localOffset + 8) !== 0
      || archive.readUInt16LE(localOffset + 10) !== DOS_TIME
      || archive.readUInt16LE(localOffset + 12) !== DOS_DATE
      || localExtraLength !== 0) {
      throw archiveError("ARCHIVE_UNSUPPORTED", "Archive uses an unsupported ZIP feature.");
    }
    if (archive.readUInt32LE(localOffset + 14) !== archive.readUInt32LE(centralCursor + 16)
      || archive.readUInt32LE(localOffset + 18) !== compressedSize
      || archive.readUInt32LE(localOffset + 22) !== uncompressedSize
      || localNameLength !== nameLength) {
      throw archiveError("ARCHIVE_FORMAT_INVALID", "Archive structure is invalid.");
    }
    assertReadable(archive, localOffset + 30, localNameLength + localExtraLength + compressedSize);
    const localName = archive.subarray(localOffset + 30, localOffset + 30 + localNameLength);
    if (!name.equals(localName)) {
      throw archiveError("ARCHIVE_FORMAT_INVALID", "Archive structure is invalid.");
    }
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    const bytes = archive.subarray(dataOffset, dataOffset + compressedSize);
    const expectedCrc = archive.readUInt32LE(centralCursor + 16);
    if (crc32(bytes) !== expectedCrc) {
      throw archiveError("ARCHIVE_INTEGRITY_FAILED", "Archive integrity verification failed.");
    }
    entries.push(Object.freeze({
      path: entryPath,
      bytes: Buffer.from(bytes),
      size: uncompressedSize,
      crc32: expectedCrc,
      localHeaderOffset: localOffset,
    }));
    expectedLocalOffset = dataOffset + compressedSize;
    centralCursor += 46 + variableLength;
  }
  if (centralCursor !== eocdOffset || expectedLocalOffset !== centralOffset) {
    throw archiveError("ARCHIVE_FORMAT_INVALID", "Archive structure is invalid.");
  }
  return Object.freeze({
    archiveSize: archive.length,
    archiveSha256: createHash("sha256").update(archive).digest("hex"),
    totalUncompressedSize,
    entries: Object.freeze(entries),
  });
}

export async function verifyStoredZipFile(filePath, options = {}) {
  if (typeof filePath !== "string" || !filePath) {
    throw archiveError("ARCHIVE_INPUT_INVALID", "Archive input is invalid.");
  }
  const limits = normalizeLimits(options);
  const resolvedPath = path.resolve(filePath);
  let handle;
  try {
    const before = await fs.lstat(resolvedPath);
    if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1) {
      throw archiveError(
        "ARCHIVE_INPUT_INVALID",
        "Archive input must be a single-link regular file.",
      );
    }
    const canonicalPath = await fs.realpath(resolvedPath);
    if (!pathsEqual(canonicalPath, resolvedPath)) {
      throw archiveError(
        "ARCHIVE_INPUT_INVALID",
        "Archive input must be a single-link regular file.",
      );
    }
    if (before.size > limits.maxArchiveBytes) {
      throw archiveError("ARCHIVE_LIMIT_EXCEEDED", "Archive limits were exceeded.");
    }
    handle = await fs.open(resolvedPath, "r");
    const opened = await handle.stat();
    if (!opened.isFile() || opened.nlink !== 1
      || opened.dev !== before.dev || opened.ino !== before.ino || opened.size !== before.size
      || opened.mtimeMs !== before.mtimeMs || opened.ctimeMs !== before.ctimeMs) {
      throw archiveError(
        "ARCHIVE_INPUT_INVALID",
        "Archive input must be a single-link regular file.",
      );
    }
    const bytes = Buffer.alloc(opened.size);
    let readOffset = 0;
    while (readOffset < bytes.length) {
      const { bytesRead } = await handle.read(
        bytes,
        readOffset,
        bytes.length - readOffset,
        readOffset,
      );
      if (bytesRead === 0) {
        throw archiveError("ARCHIVE_INPUT_INVALID", "Archive input changed during verification.");
      }
      readOffset += bytesRead;
    }
    const probe = Buffer.alloc(1);
    const { bytesRead: appendedBytes } = await handle.read(probe, 0, 1, opened.size);
    const after = await handle.stat();
    if (after.dev !== opened.dev || after.ino !== opened.ino || after.size !== opened.size
      || after.nlink !== 1 || after.mtimeMs !== opened.mtimeMs || after.ctimeMs !== opened.ctimeMs
      || appendedBytes !== 0) {
      throw archiveError("ARCHIVE_INPUT_INVALID", "Archive input changed during verification.");
    }
    const pathAfter = await fs.lstat(resolvedPath);
    if (!pathAfter.isFile() || pathAfter.isSymbolicLink() || pathAfter.nlink !== 1
      || pathAfter.dev !== opened.dev || pathAfter.ino !== opened.ino
      || pathAfter.size !== opened.size || pathAfter.mtimeMs !== opened.mtimeMs
      || pathAfter.ctimeMs !== opened.ctimeMs) {
      throw archiveError("ARCHIVE_INPUT_INVALID", "Archive input changed during verification.");
    }
    return verifyStoredZipBuffer(bytes, limits);
  } catch (error) {
    if (error?.code?.startsWith?.("ARCHIVE_")) throw error;
    throw archiveError("ARCHIVE_INPUT_INVALID", "Archive input is unavailable.");
  } finally {
    await handle?.close().catch(() => {});
  }
}

function enforceLimits(entries, limits) {
  if (entries.length > limits.maxEntries) {
    throw archiveError("ARCHIVE_LIMIT_EXCEEDED", "Archive limits were exceeded.");
  }
  let total = 0;
  let projectedArchiveSize = 22;
  for (const entry of entries) {
    if (entry.bytes.length > limits.maxEntryBytes || entry.name.length > 0xffff) {
      throw archiveError("ARCHIVE_LIMIT_EXCEEDED", "Archive limits were exceeded.");
    }
    total += entry.bytes.length;
    projectedArchiveSize += 30 + entry.name.length + entry.bytes.length;
    projectedArchiveSize += 46 + entry.name.length;
    if (total > limits.maxTotalUncompressedBytes) {
      throw archiveError("ARCHIVE_LIMIT_EXCEEDED", "Archive limits were exceeded.");
    }
    if (projectedArchiveSize > limits.maxArchiveBytes
      || projectedArchiveSize > ZIP32_MAX_VALUE) {
      throw archiveError("ARCHIVE_LIMIT_EXCEEDED", "Archive limits were exceeded.");
    }
  }
}

function normalizeLimits(options) {
  if (!options || typeof options !== "object" || Array.isArray(options)
    || Object.getPrototypeOf(options) !== Object.prototype
    || Object.keys(options).some((name) => !Object.hasOwn(DEFAULT_ARCHIVE_LIMITS, name))) {
    throw archiveError("ARCHIVE_INPUT_INVALID", "Archive options are invalid.");
  }
  const limits = {};
  for (const [name, fallback] of Object.entries(DEFAULT_ARCHIVE_LIMITS)) {
    const value = options[name] ?? fallback;
    const maximum = name === "maxEntries" ? ZIP32_MAX_ENTRY_COUNT : ZIP32_MAX_VALUE;
    if (!Number.isSafeInteger(value) || value < 1 || value > maximum) {
      throw archiveError("ARCHIVE_INPUT_INVALID", "Archive options are invalid.");
    }
    limits[name] = value;
  }
  return limits;
}

function toBuffer(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  throw archiveError("ARCHIVE_INPUT_INVALID", "Archive input is invalid.");
}

function assertReadable(buffer, offset, length) {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length)
    || offset < 0 || length < 0 || offset + length > buffer.length) {
    throw archiveError("ARCHIVE_FORMAT_INVALID", "Archive structure is invalid.");
  }
}

function decodeUtf8(bytes) {
  try {
    const value = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!Buffer.from(value, "utf8").equals(bytes)) throw new Error("non-canonical utf8");
    return value;
  } catch {
    throw archiveError("ARCHIVE_FORMAT_INVALID", "Archive entry names are invalid.");
  }
}

function createCrc32Table() {
  return Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
    }
    return value >>> 0;
  });
}

function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) value = CRC32_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

function archiveError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function pathsEqual(left, right) {
  const normalizedLeft = path.resolve(left);
  const normalizedRight = path.resolve(right);
  return process.platform === "win32"
    ? normalizedLeft.toLowerCase() === normalizedRight.toLowerCase()
    : normalizedLeft === normalizedRight;
}
