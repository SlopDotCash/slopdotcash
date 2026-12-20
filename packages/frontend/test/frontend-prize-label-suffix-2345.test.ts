// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { compactPrizeLabel } from "../src/screens/home/listing.ts";

describe("compactPrizeLabel scale suffixes", () => {
  it("leaves an amount that already carries a scale suffix as written", () => {
    expect(compactPrizeLabel("$10,000k prize")).toBe("$10,000k prize");
    expect(compactPrizeLabel("$2,500M prize")).toBe("$2,500M prize");
  });

  it("still compacts a plain amount and leaves a decimal amount alone", () => {
    expect(compactPrizeLabel("$25,000 prize")).toBe("$25k prize");
    expect(compactPrizeLabel("$1,000.50 prize")).toBe("$1,000.50 prize");
  });
});
