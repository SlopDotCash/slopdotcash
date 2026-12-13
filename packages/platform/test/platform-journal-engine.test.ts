// spec/settlement/signer.md, "Both possible winners stay retained"
import { Exit } from "effect";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { durableEngine, fileEngine, type TransactionalStorage } from "../src/journalEngine.ts";
import { workerOptions } from "../src/testing.ts";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "journal-engine-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  }
});

function createTable(dbPath: string) {
  const engine = fileEngine(dbPath);
  const setup = engine.atomically(() => {
    engine.run("CREATE TABLE IF NOT EXISTS entries (seq INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL UNIQUE)", []);
    return Exit.succeed(undefined);
  });
  expect(setup).toEqual({ kind: "settled", exit: Exit.succeed(undefined) });
  return engine;
}

describe("fileEngine lifecycle and atomic rollback", () => {
  it("rolls back and returns unavailable when work throws synchronously without bricking subsequent transactions", () => {
    const dbPath = join(makeTempDir(), "journal.sqlite");
    const engine = createTable(dbPath);
    try {
      const thrownError = engine.atomically(() => {
        engine.run("INSERT INTO entries (text) VALUES (?)", ["partial-error"]);
        throw new Error("sync boom");
      });
      expect(thrownError).toEqual({ kind: "unavailable", message: "sync boom" });
      expect(engine.all("SELECT text FROM entries ORDER BY seq", [])).toEqual([]);

      const thrownConstraint = engine.atomically(() => {
        engine.run("INSERT INTO entries (text) VALUES (?)", ["dup"]);
        engine.run("INSERT INTO entries (text) VALUES (?)", ["dup"]);
        return Exit.succeed("unreachable");
      });
      expect(thrownConstraint.kind).toBe("unavailable");
      expect(engine.all("SELECT text FROM entries ORDER BY seq", [])).toEqual([]);

      const thrownString = engine.atomically(() => {
        engine.run("INSERT INTO entries (text) VALUES (?)", ["partial-string"]);
        const nonError: Error = "raw failure" as unknown as Error;
        throw nonError;
      });
      expect(thrownString).toEqual({ kind: "unavailable", message: "raw failure" });
      expect(engine.all("SELECT text FROM entries ORDER BY seq", [])).toEqual([]);

      const committed = engine.atomically(() => {
        engine.run("INSERT INTO entries (text) VALUES (?)", ["kept"]);
        return Exit.succeed(1);
      });
      expect(committed).toEqual({ kind: "settled", exit: Exit.succeed(1) });
      expect(engine.all("SELECT text FROM entries ORDER BY seq", [])).toEqual([{ text: "kept" }]);
    } finally {
      engine.close();
    }

    const reopened = fileEngine(dbPath);
    try {
      expect(reopened.all("SELECT text FROM entries ORDER BY seq", [])).toEqual([{ text: "kept" }]);
    } finally {
      reopened.close();
    }
  });

  it("returns unavailable instead of throwing when work closes the engine before returning or throwing", () => {
    const dir = makeTempDir();
    const dbPathReturn = join(dir, "close-return.sqlite");
    const engineReturn = createTable(dbPathReturn);
    const closedOnReturn = engineReturn.atomically(() => {
      engineReturn.run("INSERT INTO entries (text) VALUES (?)", ["uncommitted-return"]);
      engineReturn.close();
      return Exit.succeed("done");
    });
    expect(closedOnReturn.kind).toBe("unavailable");

    const checkReturn = fileEngine(dbPathReturn);
    try {
      expect(checkReturn.all("SELECT text FROM entries ORDER BY seq", [])).toEqual([]);
    } finally {
      checkReturn.close();
    }

    const dbPathThrow = join(dir, "close-throw.sqlite");
    const engineThrow = createTable(dbPathThrow);
    const closedOnThrow = engineThrow.atomically(() => {
      engineThrow.run("INSERT INTO entries (text) VALUES (?)", ["uncommitted-throw"]);
      engineThrow.close();
      throw new Error("after close");
    });
    expect(closedOnThrow).toEqual({ kind: "unavailable", message: "after close" });

    const checkThrow = fileEngine(dbPathThrow);
    try {
      expect(checkThrow.all("SELECT text FROM entries ORDER BY seq", [])).toEqual([]);
    } finally {
      checkThrow.close();
    }
  });

  it("releases the exclusive lock file when opening the main database fails", () => {
    const dir = makeTempDir();
    const occupiedPath = join(dir, "not-a-file");
    mkdirSync(occupiedPath);

    expect(() => fileEngine(occupiedPath)).toThrow();

    const probe = new DatabaseSync(`${occupiedPath}.lock`);
    try {
      expect(() => {
        probe.exec("BEGIN EXCLUSIVE");
        probe.exec("ROLLBACK");
      }).not.toThrow();
    } finally {
      probe.close();
    }
  });

  it("makes close idempotent and non-throwing while releasing the exclusive lock", () => {
    const dbPath = join(makeTempDir(), "idempotent.sqlite");
    const engine = createTable(dbPath);

    expect(() => fileEngine(dbPath)).toThrow();

    expect(() => engine.close()).not.toThrow();
    expect(() => engine.close()).not.toThrow();
    expect(() => engine.close()).not.toThrow();

    const afterClose = engine.atomically(() => Exit.succeed("nope"));
    expect(afterClose.kind).toBe("unavailable");

    const reopened = fileEngine(dbPath);
    try {
      expect(reopened.all("SELECT text FROM entries ORDER BY seq", [])).toEqual([]);
    } finally {
      reopened.close();
    }
  });

  it("preserves valid commits, Exit.fail and Exit.die rollbacks, and durableEngine parity", () => {
    const dbPath = join(makeTempDir(), "parity.sqlite");
    const engine = createTable(dbPath);
    try {
      const failed = engine.atomically(() => {
        engine.run("INSERT INTO entries (text) VALUES (?)", ["rolled-back-fail"]);
        return Exit.fail("refused");
      });
      expect(failed).toEqual({ kind: "settled", exit: Exit.fail("refused") });
      expect(engine.all("SELECT text FROM entries ORDER BY seq", [])).toEqual([]);

      const died = engine.atomically(() => {
        engine.run("INSERT INTO entries (text) VALUES (?)", ["rolled-back-die"]);
        return Exit.die("defect");
      });
      expect(died.kind).toBe("settled");
      expect(died.kind === "settled" && Exit.isFailure(died.exit)).toBe(true);
      expect(engine.all("SELECT text FROM entries ORDER BY seq", [])).toEqual([]);

      const ok = engine.atomically(() => {
        engine.run("INSERT INTO entries (text) VALUES (?)", ["committed"]);
        return Exit.succeed("ok");
      });
      expect(ok).toEqual({ kind: "settled", exit: Exit.succeed("ok") });
      expect(engine.all("SELECT text FROM entries ORDER BY seq", [])).toEqual([{ text: "committed" }]);
    } finally {
      engine.close();
    }

    const storage: TransactionalStorage = {
      sql: {
        exec: () => ({
          toArray: () => [],
          one: () => {
            throw new Error("unused");
          },
          rowsRead: 0,
          rowsWritten: 0,
        }),
      },
      transactionSync: (closure) => closure(),
    };
    const durable = durableEngine(storage);
    expect(
      durable.atomically(() => {
        throw new Error("sync boom");
      }),
    ).toEqual({ kind: "unavailable", message: "sync boom" });
  });
});

describe("workerOptions binding names", () => {
  it("refuses a binding name bound by two kinds, or by an extra worker, instead of keeping only the last", () => {
    expect(() => workerOptions({ module: "export default {};", d1: { DB: "db" }, vars: { DB: "x" } }, [])).toThrow("binds DB twice");
    expect(() => workerOptions({ module: "export default {};", r2: ["FILES", "FILES"] }, [])).toThrow("binds FILES twice");
    expect(() => workerOptions({ module: "export default {};", vars: { SVC: "x" }, workers: { SVC: { name: "extra", module: "export default {};" } } }, [])).toThrow("binds SVC twice");
    expect(workerOptions({ module: "export default {};", d1: { DB: "db" }, vars: { MODE: "x" } }, []).workers).toHaveLength(2);
  });
});
