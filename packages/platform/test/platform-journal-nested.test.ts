// spec/settlement/signer.md, "Both possible winners stay retained"
import { Exit } from "effect";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { durableEngine, fileEngine, type TransactionalStorage } from "../src/journalEngine.ts";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  }
});

describe("nested journal transactions", () => {
  it("joins the outer transaction and rolls it back when the nested work fails (spec/settlement/signer.md, \"Both possible winners stay retained\")", () => {
    const dir = mkdtempSync(join(tmpdir(), "journal-nested-"));
    tempDirs.push(dir);
    const engine = fileEngine(join(dir, "journal.sqlite"));
    try {
      const setup = engine.atomically(() => {
        engine.run("CREATE TABLE entries (text TEXT NOT NULL)", []);
        return Exit.succeed(undefined);
      });
      expect(setup.kind).toBe("settled");

      const committed = engine.atomically(() => {
        engine.run("INSERT INTO entries (text) VALUES (?)", ["outer"]);
        const nested = engine.atomically(() => {
          engine.run("INSERT INTO entries (text) VALUES (?)", ["inner"]);
          return Exit.succeed("inner");
        });
        expect(nested).toEqual({ kind: "settled", exit: Exit.succeed("inner") });
        return Exit.succeed("outer");
      });
      expect(committed).toEqual({ kind: "settled", exit: Exit.succeed("outer") });
      expect(engine.all("SELECT text FROM entries ORDER BY rowid", [])).toEqual([{ text: "outer" }, { text: "inner" }]);

      const refused = engine.atomically(() => {
        engine.run("INSERT INTO entries (text) VALUES (?)", ["outer-rolled-back"]);
        const nested = engine.atomically(() => {
          engine.run("INSERT INTO entries (text) VALUES (?)", ["inner-rolled-back"]);
          return Exit.fail("refused");
        });
        expect(nested).toEqual({ kind: "settled", exit: Exit.fail("refused") });
        return Exit.succeed("outer");
      });
      expect(refused).toEqual({ kind: "unavailable", message: "a nested transaction failed" });
      expect(engine.all("SELECT text FROM entries ORDER BY rowid", [])).toEqual([{ text: "outer" }, { text: "inner" }]);
    } finally {
      engine.close();
    }
  });

  it("does not start a second durable transaction for nested work (spec/settlement/signer.md, \"Both possible winners stay retained\")", () => {
    let transactions = 0;
    let committed = false;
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
      transactionSync: (closure) => {
        transactions += 1;
        const result = closure();
        committed = true;
        return result;
      },
    };
    const engine = durableEngine(storage);
    const refused = engine.atomically(() => {
      const nested = engine.atomically(() => Exit.fail("refused"));
      expect(nested).toEqual({ kind: "settled", exit: Exit.fail("refused") });
      return Exit.succeed("outer");
    });
    expect(refused).toEqual({ kind: "unavailable", message: "a nested transaction failed" });
    expect(transactions).toBe(1);
    expect(committed).toBe(false);
  });
});
