// spec/settlement/monthly.md, "Only a current owner, steward or repository administrator changes another recipient's amount"
import { describe, expect, it } from "vitest";
import { allocationFeeBase } from "../src/screens/funding/awards/MonthPanel.tsx";
describe("allocation gross unreadable", () => {
  it("an unreadable allocation gross reads as no fee, not a throw or zero", () => {
    expect(allocationFeeBase("")).toBeNull();
    expect(allocationFeeBase("-5")).toBeNull();
    expect(allocationFeeBase("0x10")).toBeNull();
    expect(allocationFeeBase("1.5")).toBeNull();
  });
  it("a whole allocation gross still reads its fee", () => {
    expect(allocationFeeBase("0")).toBe(0n);
    expect(allocationFeeBase("10000")).toBe(200n);
  });
});
