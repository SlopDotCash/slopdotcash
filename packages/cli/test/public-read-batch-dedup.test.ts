import { describe, expect, test } from "vitest";
import { inBatches } from "../src/commands/publicRead.ts";

describe("publicRead inBatches", () => {
  test("reads a repeated item once and repeats its result in place", async () => {
    const seen: string[] = [];
    const results = await inBatches(["a", "a", "b", "a"], async (item) => {
      seen.push(item);
      return item.toUpperCase();
    });
    expect(results).toEqual(["A", "A", "B", "A"]);
    expect(seen).toEqual(["a", "b"]);
  });
});
