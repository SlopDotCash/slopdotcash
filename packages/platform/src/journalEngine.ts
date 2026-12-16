// spec/settlement/signer.md, "Both possible winners stay retained"
import { Exit } from "effect";
import type { DurableObjectStorage, SqlValue } from "./bindings.ts";

export type Row = Record<string, unknown>;

export type TransactionalStorage = Pick<DurableObjectStorage, "sql" | "transactionSync">;

export type Settled<A, E> = { readonly kind: "settled"; readonly exit: Exit.Exit<A, E> } | { readonly kind: "unavailable"; readonly message: string };

export interface SqlEngine {
  /** @throws {Error} */
  all(text: string, params: ReadonlyArray<SqlValue>): Row[];
  /** @throws {Error} */
  run(text: string, params: ReadonlyArray<SqlValue>): number;
  /** @throws {never} */
  atomically<A, E>(work: () => Exit.Exit<A, E>): Settled<A, E>;
  /** @throws {never} */
  close(): void;
}

/** @throws {never} */
export function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

const rollback = new Error("rollback");

/** @throws {never} */
export function durableEngine(storage: TransactionalStorage): SqlEngine {
  let depth = 0;
  let rollbackOnly = false;
  return {
    all: (text, params) => storage.sql.exec(text, ...params).toArray(),
    run: (text, params) => {
      const cursor = storage.sql.exec(text, ...params);
      cursor.toArray();
      return cursor.rowsWritten;
    },
    atomically: <A, E>(work: () => Exit.Exit<A, E>): Settled<A, E> => {
      if (depth > 0) {
        depth += 1;
        try {
          const exit = work();
          if (Exit.isFailure(exit)) rollbackOnly = true;
          return { kind: "settled", exit };
        } catch (error) {
          rollbackOnly = true;
          return { kind: "unavailable", message: messageOf(error) };
        } finally {
          depth -= 1;
        }
      }
      depth = 1;
      rollbackOnly = false;
      let exit: Exit.Exit<A, E> | undefined;
      try {
        storage.transactionSync(() => {
          exit = work();
          if (Exit.isFailure(exit) || rollbackOnly) throw rollback;
        });
      } catch (error) {
        if (error !== rollback) return { kind: "unavailable", message: messageOf(error) };
      } finally {
        depth = 0;
      }
      if (exit === undefined) return { kind: "unavailable", message: "transaction did not run" };
      if (rollbackOnly && Exit.isSuccess(exit)) return { kind: "unavailable", message: "a nested transaction failed" };
      return { kind: "settled", exit };
    },
    close: () => undefined,
  };
}

function quietClose(handle: { close(): void }): void {
  try {
    handle.close();
  } catch {
    return;
  }
}

/** @throws {Error} */
export function fileEngine(path: string): SqlEngine {
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  const { chmodSync } = process.getBuiltinModule("node:fs");
  const lock = new DatabaseSync(`${path}.lock`);
  try {
    lock.exec("CREATE TABLE IF NOT EXISTS lock(id INTEGER)");
    lock.exec("BEGIN EXCLUSIVE");
  } catch (error) {
    quietClose(lock);
    throw error;
  }
  let database: InstanceType<typeof DatabaseSync>;
  try {
    database = new DatabaseSync(path);
  } catch (error) {
    quietClose(lock);
    throw error;
  }
  let closed = false;
  let depth = 0;
  let rollbackOnly = false;
  const close = () => {
    if (closed) return;
    closed = true;
    quietClose(database);
    quietClose(lock);
  };
  const attempt = (statement: string): string | undefined => {
    try {
      database.exec(statement);
      return undefined;
    } catch (error) {
      return messageOf(error);
    }
  };
  const inTransaction = (): boolean => {
    try {
      return !closed && database.isTransaction;
    } catch {
      return false;
    }
  };
  try {
    chmodSync(path, 0o600);
    chmodSync(`${path}.lock`, 0o600);
    database.exec("PRAGMA synchronous=FULL");
  } catch (error) {
    close();
    throw error;
  }
  return {
    all: (text, params) => database.prepare(text).all(...params),
    run: (text, params) => Number(database.prepare(text).run(...params).changes),
    atomically: <A, E>(work: () => Exit.Exit<A, E>): Settled<A, E> => {
      if (depth > 0) {
        depth += 1;
        try {
          const exit = work();
          if (Exit.isFailure(exit)) rollbackOnly = true;
          return { kind: "settled", exit };
        } catch (error) {
          rollbackOnly = true;
          return { kind: "unavailable", message: messageOf(error) };
        } finally {
          depth -= 1;
        }
      }
      const begun = attempt("BEGIN IMMEDIATE");
      if (begun !== undefined) return { kind: "unavailable", message: begun };
      depth = 1;
      rollbackOnly = false;
      let exit: Exit.Exit<A, E>;
      try {
        exit = work();
      } catch (error) {
        depth = 0;
        if (inTransaction()) attempt("ROLLBACK");
        return { kind: "unavailable", message: messageOf(error) };
      }
      depth = 0;
      const ended = attempt(Exit.isSuccess(exit) && !rollbackOnly ? "COMMIT" : "ROLLBACK");
      if (ended !== undefined) {
        if (inTransaction()) attempt("ROLLBACK");
        return { kind: "unavailable", message: ended };
      }
      if (rollbackOnly && Exit.isSuccess(exit)) return { kind: "unavailable", message: "a nested transaction failed" };
      return { kind: "settled", exit };
    },
    close,
  };
}
