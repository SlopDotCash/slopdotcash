import { Exit } from "effect";
import { describe, expect, it } from "vitest";
import { durableEngine } from "../src/journalEngine.ts";
describe("durable engine closed", () => {
  it("a closed durable engine no longer reads, writes or transacts", () => {
    const storage = {
      sql: { exec: () => ({ toArray: () => [], rowsWritten: 1 }) },
      transactionSync: (work: () => void) => work(),
    } as never;
    const engine = durableEngine(storage);
    expect(engine.run("insert", [])).toBe(1);
    engine.close();
    expect(() => engine.all("select", [])).toThrow(/closed/);
    expect(() => engine.run("insert", [])).toThrow(/closed/);
    expect(engine.atomically(() => Exit.succeed(1))).toEqual({ kind: "unavailable", message: "engine is closed" });
  });
});
