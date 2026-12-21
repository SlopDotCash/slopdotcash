// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { estimateShare } from "../src/prizes/splitList.ts";

describe("share estimate reading", () => {
  it("estimates from a padded stated amount", () => {
    expect(estimateShare(" 1000 ", 1, 4)).toBe("250");
    expect(estimateShare(" ", 1, 4)).toBe("0");
    expect(estimateShare(" 10x0 ", 1, 4)).toBe("0");
  });
});
