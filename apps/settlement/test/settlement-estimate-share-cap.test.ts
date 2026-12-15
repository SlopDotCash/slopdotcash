// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { estimateShare } from "../src/prizes/splitList.ts";

describe("estimate share cap", () => {
  it("never estimates more than the stated amount", () => {
    expect(estimateShare("100", 150, 100)).toBe("100");
    expect(estimateShare("0100", 100, 100)).toBe("100");
  });
  it("still estimates a part share", () => {
    expect(estimateShare("100", 25, 100)).toBe("25");
    expect(estimateShare("100", 0, 100)).toBe("0");
  });
});
