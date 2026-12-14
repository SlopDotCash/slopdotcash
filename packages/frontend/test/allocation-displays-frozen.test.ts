// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { allocationDisplays } from "../src/kernels/disposition.ts";

describe("allocationDisplays", () => {
  it("freezes each phase entry and its presentation, not just the outer table", () => {
    for (const display of Object.values(allocationDisplays)) {
      expect(Object.isFrozen(display)).toBe(true);
      expect(Object.isFrozen(display.presentation)).toBe(true);
    }
    expect(allocationDisplays.Sent.presentation.label).toBe("Sent");
    expect(() => {
      (allocationDisplays.Sent.presentation as { label: string }).label = "Paid";
    }).toThrow(TypeError);
    expect(allocationDisplays.Sent.presentation.label).toBe("Sent");
  });
});
