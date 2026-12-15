import { describe, expect, it } from "@effect/vitest";
import { pool } from "../../util.ts";

describe("pool concurrency", () => {
  it("runs the work when the concurrency is not a number, instead of returning holes", async () => {
    let ran = 0;
    const results = await pool([1, 2], async (n) => { ran++; return n * 2; }, Number.NaN);
    expect(ran).toBe(2);
    expect(results).toEqual([2, 4]);
  });

  it("keeps the other bounds", async () => {
    expect(await pool([1, 2], async (n) => n * 2, 0)).toEqual([2, 4]);
    expect(await pool([1, 2], async (n) => n * 2, Number.POSITIVE_INFINITY)).toEqual([2, 4]);
    expect(await pool([], async (n: number) => n, Number.NaN)).toEqual([]);
  });
});
