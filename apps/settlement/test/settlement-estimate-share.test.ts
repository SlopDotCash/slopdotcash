// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { estimateShare } from "../src/prizes/splitList.ts";

describe("estimateShare", () => {
  it("never estimates more than the stated amount", () => {
    expect(estimateShare("100", 50, 10)).toBe("100");
    expect(estimateShare("100", 10, 10)).toBe("100");
    expect(estimateShare("100", 1, 4)).toBe("25");
    expect(estimateShare("100", 0, 10)).toBe("0");
  });
});
