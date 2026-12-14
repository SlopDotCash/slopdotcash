// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { usdcText } from "../src/screens/cycles/CycleAmountHistory.tsx";

describe("cycle amount", () => {
  it("does not show an unusable minor amount as zero", () => {
    expect(usdcText("1.5")).toBe("unknown");
    expect(usdcText("-1")).toBe("unknown");
    expect(usdcText("")).toBe("unknown");
    expect(usdcText("01")).toBe("unknown");
    expect(usdcText("0")).toBe("$0");
    expect(usdcText("1500000")).toBe("$1.5");
  });
});
