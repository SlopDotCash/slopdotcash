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
