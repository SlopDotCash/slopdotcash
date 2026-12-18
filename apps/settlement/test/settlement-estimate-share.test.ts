// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { estimateShare } from "../src/prizes/splitList.ts";

describe("split list estimate share", () => {
  it("never estimates more than the stated amount", () => {
    expect(estimateShare("1000", 150, 100)).toBe("1000");
    expect(estimateShare("1000", 25, 100)).toBe("250");
    expect(estimateShare("1000", 0, 100)).toBe("0");
  });
});
