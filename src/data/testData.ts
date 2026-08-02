import fs from "node:fs";
import path from "node:path";

export type TestDataFile<T> = {
  name?: string;
  description?: string;
  data: T;
};

export type TestDataRecord<T> = {
  name: string;
  // 采用开关（在 data 外，与 name 同层）。缺省=采用；只有显式 false 才未采用。
  // loadTestRecords 在返回前过滤掉未采用的记录 → 官方数据驱动循环天然只跑采用的。
  enabled?: boolean;
  data: T;
};

/**
 * Load all records of a test-data set, normalized to a record array, with
 * `${env:KEY}` placeholders resolved from process.env at runtime.
 *
 * Three on-disk shapes are accepted (forward + backward compatible):
 *   - multi-record envelope  { records: [{ name, data }] }
 *   - legacy single record   { name?, description?, data: {} }
 *   - bare data object       { ...fields }
 */
export function loadTestRecords<T = unknown>(name: string): Array<TestDataRecord<T>> {
  const filePath = resolveTestDataPath(name);
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
  const records = normalizeRecords<T>(parsed);
  return records
    // 未采用（enabled:false）的记录真不跑：进入官方 `for...of records` 循环前就过滤掉，
    // 不改 generator 产出的 spec 结构。缺省/true 一律保留。
    .filter((record) => record.enabled !== false)
    .map((record) => ({
      name: record.name,
      // `${env:KEY}` is resolved here, at runtime, injecting process.env.
      data: interpolateEnv(record.data, name) as T,
    }));
}

export function loadTestData<T = unknown>(name: string): T {
  return (loadTestRecords<T>(name)[0]?.data ?? ({} as T));
}

function resolveTestDataPath(name: string): string {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(name)) {
    throw new Error(`Invalid test data name: ${name}`);
  }
  return path.resolve(process.cwd(), "test-data", `${name}.json`);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Normalize the three on-disk shapes into a uniform record array.
 * Semantics must stay in lockstep with scripts/lib/dataset-records.mjs
 * `normalizeRecords` (the reviewed pure-function contract).
 */
function normalizeRecords<T>(parsed: unknown): Array<TestDataRecord<T>> {
  if (!isPlainObject(parsed)) {
    return [{ name: "default", data: {} as T }];
  }

  if (Array.isArray(parsed.records)) {
    return parsed.records.map((record: unknown, index: number) => {
      const base: TestDataRecord<T> = {
        name: recordName(record, index),
        data: (isPlainObject(record) && isPlainObject(record.data)
          ? (record.data as T)
          : ({} as T)),
      };
      // 采用开关与 name 同层：只在显式 false 时保留（缺省=采用）。语义须与
      // scripts/lib/dataset-records.mjs 的 normalizeRecords lockstep。
      if (isPlainObject(record) && record.enabled === false) {
        base.enabled = false;
      }
      return base;
    });
  }

  if (Object.prototype.hasOwnProperty.call(parsed, "data")) {
    return [{
      name: "default",
      data: (isPlainObject(parsed.data) ? (parsed.data as T) : ({} as T)),
    }];
  }

  return [{ name: "default", data: parsed as T }];
}

function recordName(record: unknown, index: number): string {
  if (isPlainObject(record) && typeof record.name === "string" && record.name.trim() !== "") {
    return record.name;
  }
  return index === 0 ? "default" : `record-${index + 1}`;
}

/**
 * Recursively resolve `${env:KEY}` placeholders on string leaves only.
 * KEY matches [A-Z0-9_]+ and is read from process.env at call time.
 * A missing env var fails fast naming ONLY the KEY.
 *
 * SECURITY: never log the interpolated result or any env value — doing so
 * would leak secrets (passwords / tokens) into codegen streams or test logs.
 */
function interpolateEnv(value: unknown, dataSetName: string): unknown {
  if (typeof value === "string") {
    return value.replace(/\$\{env:([A-Z0-9_]+)\}/g, (_match, key: string) => {
      const resolved = process.env[key];
      if (resolved === undefined) {
        throw new Error(
          `Missing required env var "${key}" referenced in test-data "${dataSetName}"`,
        );
      }
      return resolved;
    });
  }

  if (Array.isArray(value)) {
    return value.map((item) => interpolateEnv(item, dataSetName));
  }

  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = interpolateEnv(item, dataSetName);
    }
    return out;
  }

  return value;
}
