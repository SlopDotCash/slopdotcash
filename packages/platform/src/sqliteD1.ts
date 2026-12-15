// spec/slopbot/valueInference.md, "Usage precedes retained output and explicit completion"
import { DatabaseSync } from "node:sqlite";
import type { D1Database, D1PreparedStatement, D1Result, SqlValue } from "./bindings.ts";

export interface SqlMigration {
  readonly file: string;
  readonly sql: string;
}

export interface MemoryD1 {
  readonly database: D1Database;
  /** @throws {Error} */
  reset(): void;
  /** @throws {never} */
  close(): void;
}

function runAsync<T>(work: () => T): Promise<T> {
  try {
    return Promise.resolve(work());
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
}

function integerField(row: Record<string, unknown> | undefined, key: string): number {
  const value = row?.[key];
  return typeof value === "number" || typeof value === "bigint" ? Number(value) : 0;
}

/** @throws {Error} */
export function openMemoryD1(migrations: ReadonlyArray<SqlMigration>): MemoryD1 {
  const raw = new DatabaseSync(":memory:");
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    raw.close();
  };
  let snapshot: Uint8Array;
  try {
    raw.exec("PRAGMA foreign_keys = ON;");
    for (const migration of migrations) {
      raw.exec(migration.sql);
    }
    snapshot = raw.serialize();
  } catch (error) {
    close();
    throw error;
  }

  let totalChanges = raw.prepare("SELECT total_changes() AS count");
  let directChanges = raw.prepare("SELECT changes() AS count");
  let lastRowId = raw.prepare("SELECT last_insert_rowid() AS id");

  const reset = () => {
    raw.deserialize(snapshot);
    raw.exec("PRAGMA foreign_keys = ON;");
    totalChanges = raw.prepare("SELECT total_changes() AS count");
    directChanges = raw.prepare("SELECT changes() AS count");
    lastRowId = raw.prepare("SELECT last_insert_rowid() AS id");
  };

  const execute = (query: string, params: ReadonlyArray<SqlValue>): D1Result => {
    const statement = raw.prepare(query);
    if (statement.columns().length > 0) {
      const before = integerField(totalChanges.get(), "count");
      const rows = statement.all(...params).map((row) => ({ ...row }));
      const after = integerField(totalChanges.get(), "count");
      // `total_changes()` also counts rows a trigger or a foreign-key cascade wrote; the
      // statement's own count is `changes()`, as the run path below reports from the driver.
      // A statement that wrote nothing leaves `changes()` holding an earlier statement's
      // count, so it is read only where the total moved.
      const changes = after > before ? integerField(directChanges.get(), "count") : 0;
      return {
        results: rows,
        meta: { changes, last_row_id: changes > 0 ? integerField(lastRowId.get(), "id") : 0 },
      };
    }
    const info = statement.run(...params);
    return {
      results: [],
      meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
    };
  };

  class Prepared implements D1PreparedStatement {
    readonly query: string;
    readonly params: ReadonlyArray<SqlValue>;

    constructor(query: string, params: ReadonlyArray<SqlValue> = []) {
      this.query = query;
      this.params = params;
    }

    bind(...values: ReadonlyArray<SqlValue>): D1PreparedStatement {
      return new Prepared(this.query, values);
    }

    all(): Promise<D1Result> {
      return runAsync(() => execute(this.query, this.params));
    }

    run(): Promise<D1Result> {
      return runAsync(() => execute(this.query, this.params));
    }
  }

  const database: D1Database = {
    prepare: (query: string) => new Prepared(query),
    batch: (statements: ReadonlyArray<D1PreparedStatement>) => runAsync(() => {
      if (statements.length === 0) return [];
      const prepared: Prepared[] = [];
      for (const statement of statements) {
        if (!(statement instanceof Prepared)) throw new TypeError("unexpected D1 prepared statement");
        prepared.push(statement);
      }
      raw.exec("BEGIN");
      try {
        const results = prepared.map((statement) => execute(statement.query, statement.params));
        raw.exec("COMMIT");
        return results;
      } catch (error) {
        if (raw.isTransaction) raw.exec("ROLLBACK");
        throw error;
      }
    }),
    exec: (query: string) => runAsync(() => {
      raw.exec(query);
    }),
  };

  return { database, reset, close };
}
