import { describe, expect, it } from "vitest";
import { depositAmountText } from "../src/client/reportDeposit.ts";
describe("unreadable deposit amount", () => {
  it("an unreadable deposit amount does not read as zero slop", () => {
    expect(depositAmountText("not-a-number")).toBe("");
    expect(depositAmountText("")).toBe("");
    expect(depositAmountText("0")).toBe("0 SLOP");
  });
});
