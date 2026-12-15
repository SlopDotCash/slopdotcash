// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { estimateShare } from "../src/prizes/splitList.ts";

describe("estimateShare points over total", () => {
  it("estimates nothing when the points exceed the total they share", () => {
    expect(estimateShare("1000", 200, 100)).toBe("0");
    expect(estimateShare("1000", 101, 100)).toBe("0");
  });

  it("still estimates a share inside the total", () => {
    expect(estimateShare("1000", 100, 100)).toBe("1000");
    expect(estimateShare("1000", 25, 100)).toBe("250");
    expect(estimateShare("1000", 0, 100)).toBe("0");
  });
});
