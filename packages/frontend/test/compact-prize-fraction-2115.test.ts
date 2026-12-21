// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { compactPrizeLabel } from "../src/screens/home/listing.ts";

describe("compact prize label", () => {
  it("compacts a prize amount that carries cents", () => {
    expect(compactPrizeLabel("$1,500.50 prize")).toBe("$1.5k prize");
    expect(compactPrizeLabel("$1,000.00 prize")).toBe("$1k prize");
  });

  it("still compacts a whole amount and leaves a malformed grouping as written", () => {
    expect(compactPrizeLabel("$1,500 prize")).toBe("$1.5k prize");
    expect(compactPrizeLabel("$1,00 prize")).toBe("$1,00 prize");
  });
});
