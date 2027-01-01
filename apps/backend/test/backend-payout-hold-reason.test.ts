// spec/backend/payoutHolds.md, "A hold is placed by an administrator, by a refused place or by a listed wallet, once for each cause"
import { describe, expect, it } from "vitest";
import { reasonCharacters } from "../src/payoutHolds/reason.ts";

describe("payout hold reason characters", () => {
  it("counts characters, not UTF-16 units (spec/backend/payoutHolds.md, \"A hold is placed by an administrator, by a refused place or by a listed wallet, once for each cause\")", () => {
    expect(reasonCharacters("🚀".repeat(5))).toBe(5);
    expect(reasonCharacters("🚀".repeat(251))).toBe(251);
    expect(reasonCharacters("A written reason")).toBe(16);
  });
});
