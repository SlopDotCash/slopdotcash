import type { D1Database } from "@repo/platform/bindings";

/** @throws {never} */
export function withUnavailableDraftRead(db: D1Database): D1Database {
  return {
    prepare: (query) => {
      if (query.startsWith("SELECT manifest, manifest_sha256, source_snapshot_sha256, cap_base")) throw new Error("draft read unavailable");
      return db.prepare(query);
    },
    batch: (statements) => db.batch(statements),
    exec: (query) => db.exec(query),
  };
}

/** @throws {never} */
export function withInterleavedSettingWrite(db: D1Database, before: () => Promise<void>): D1Database {
  const inner = new WeakMap<object, { readonly statement: ReturnType<D1Database["prepare"]>; readonly query: string }>();
  let interleaved = false;
  const wrap = (statement: ReturnType<D1Database["prepare"]>, query: string): ReturnType<D1Database["prepare"]> => {
    const wrapped = {
      bind: (...values: Parameters<ReturnType<D1Database["prepare"]>["bind"]>) => wrap(statement.bind(...values), query),
      all: () => statement.all(),
      run: () => statement.run(),
    };
    inner.set(wrapped, { statement, query });
    return wrapped;
  };
  return {
    prepare: (query) => wrap(db.prepare(query), query),
    batch: async (statements) => {
      const unwrapped = statements.map((statement) => inner.get(statement) ?? { statement, query: "" });
      if (!interleaved && unwrapped.some((entry) => entry.query.startsWith("INSERT INTO monthly_payment_settings"))) {
        interleaved = true;
        await before();
      }
      return db.batch(unwrapped.map((entry) => entry.statement));
    },
    exec: (query) => db.exec(query),
  };
}
