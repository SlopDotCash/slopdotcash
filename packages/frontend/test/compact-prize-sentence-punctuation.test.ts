// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { compactPrizeLabel } from "../src/screens/home/listing.ts";

describe("compact prize label", () => {
  it("compacts a whole prize amount before sentence punctuation", () => {
    expect(compactPrizeLabel("$25,000 prize")).toBe("$25k prize");
    expect(compactPrizeLabel("$25,000.")).toBe("$25k.");
    expect(compactPrizeLabel("$25,000, paid in full")).toBe("$25k, paid in full");
    expect(compactPrizeLabel("$1000.")).toBe("$1k.");
    expect(compactPrizeLabel("$1,000,000.")).toBe("$1m.");
  });

  it("leaves fractional or malformed amounts untouched", () => {
    expect(compactPrizeLabel("$1,000.50 prize")).toBe("$1,000.50 prize");
    expect(compactPrizeLabel("$1,00 prize")).toBe("$1,00 prize");
    expect(compactPrizeLabel("$1,0000 prize")).toBe("$1,0000 prize");
    expect(compactPrizeLabel("$1000.5 prize")).toBe("$1000.5 prize");
  });
});
