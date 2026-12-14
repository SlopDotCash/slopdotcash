// spec/slopbot/categories.md, "Debits are whole Points fixed by the table version in force when the debit is recorded"
import { describe, expect, it } from "vitest";
import { penaltyTableVersion, tableVersionOf } from "../src/closeAttempt/penalty.vibe";

describe("a recorded penalty table version", () => {
  it("names each known table version", () => {
    expect(tableVersionOf("slopbot-penalties-v1")).toBe(1);
    expect(tableVersionOf(penaltyTableVersion)).toBeGreaterThan(1);
  });

  it("reads an unknown version as 0, including Object.prototype names", () => {
    for (const text of ["slopbot-penalties-v99", "toString", "constructor", "hasOwnProperty", "__proto__"]) {
      expect(tableVersionOf(text)).toBe(0);
    }
  });
});
