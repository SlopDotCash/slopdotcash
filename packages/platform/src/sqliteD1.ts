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
  let lastRowId = raw.prepare("SELECT last_insert_rowid() AS id");

  const reset = () => {
    raw.deserialize(snapshot);
    raw.exec("PRAGMA foreign_keys = ON;");
    totalChanges = raw.prepare("SELECT total_changes() AS count");
    lastRowId = raw.prepare("SELECT last_insert_rowid() AS id");
  };

  const execute = (query: string, params: ReadonlyArray<SqlValue>): D1Result => {
    const statement = raw.prepare(query);
    // last_insert_rowid() is connection state, not this statement's result: report it only when this
    // statement inserted (the rowid moved, or an INSERT/REPLACE changed rows — an explicit rowid can
    // repeat the previous one, and a CTE can precede the INSERT), never as a phantom id after an
    // UPDATE or DELETE. An INSERT … ON CONFLICT DO UPDATE that updates an existing row also leaves
    // the rowid unmoved, so for that shape only a moved rowid counts as an insert; an upsert that
    // inserts an explicit rowid equal to the previous one is indistinguishable from the update case
    // through rowid/changes alone and reports 0.
    const rowIdBefore = integerField(lastRowId.get(), "id");
    const insertLike = /(?:^|[\s(])(?:insert|replace)\s+(?:or\s+\w+\s+)?into\b/i.test(query);
    const upsertUpdate = /\bon\s+conflict\b[\s\S]*\bdo\s+update\b/i.test(query);
    const inserted = (changes: number): number => {
      const rowIdAfter = integerField(lastRowId.get(), "id");
      return rowIdAfter !== rowIdBefore || (changes > 0 && insertLike && !upsertUpdate) ? rowIdAfter : 0;
    };
    if (statement.columns().length > 0) {
      const before = integerField(totalChanges.get(), "count");
      const rows = statement.all(...params).map((row) => ({ ...row }));
      const after = integerField(totalChanges.get(), "count");
      const changes = Math.max(0, after - before);
      return { results: rows, meta: { changes, last_row_id: inserted(changes) } };
    }
    const info = statement.run(...params);
    const changes = Number(info.changes);
    return { results: [], meta: { changes, last_row_id: inserted(changes) } };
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
