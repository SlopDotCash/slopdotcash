import { describe, expect, it } from "vitest";
import { pool } from "../../util.ts";

describe("pool", () => {
  it("still runs every item when the concurrency is not a number", async () => {
    const ran: number[] = [];
    const out = await pool([1, 2, 3], async (item) => { ran.push(item); return item * 2; }, Number("not-a-number"));
    expect(ran).toEqual([1, 2, 3]);
    expect(out).toEqual([2, 4, 6]);
  });
});
