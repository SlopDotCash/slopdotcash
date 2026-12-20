// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { usdcText } from "../src/screens/cycles/CycleAmountHistory.tsx";

describe("cycle amount text", () => {
  it("shows a readable amount and a dash for an unreadable one", () => {
    expect(usdcText("1500000")).toBe("$1.5");
    expect(usdcText("0")).toBe("$0");
    expect(usdcText("")).toBe("—");
    expect(usdcText("not-a-number")).toBe("—");
    expect(usdcText("-5")).toBe("—");
  });
});
