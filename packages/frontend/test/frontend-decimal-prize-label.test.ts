import { describe, expect, it } from "vitest";
import { compactPrizeLabel } from "../src/screens/home/listing.ts";
describe("decimal prize label", () => {
  it("a decimal prize amount still compacts in its label", () => {
    expect(compactPrizeLabel("$1,000.50 prize")).toBe("$1k prize");
    expect(compactPrizeLabel("$2,500,000 prize")).toBe("$2.5m prize");
    expect(compactPrizeLabel("$500 prize")).toBe("$500 prize");
  });
});
