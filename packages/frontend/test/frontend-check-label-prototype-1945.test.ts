// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { deadlineLabel, kindLabel, noticeText, phaseLabel, sharePercent, usdc, utcTime, verdictLabel } from "../src/screens/checks/text.ts";

describe("human check text", () => {
  it("does not leak prototype members as labels", () => {
    expect(phaseLabel("toString")).toBe("toString");
    expect(deadlineLabel("toString")).toBeUndefined();
    expect(noticeText("constructor")).toBeUndefined();
    expect(phaseLabel("Open")).toBe("Open");
    expect(deadlineLabel("Open")).toBe("Offer ends");
  });

  it("reads blank and impossible values as words or a dash", () => {
    expect(kindLabel("  ")).toBe("Check");
    expect(verdictLabel("")).toBe("Verdict");
    expect(usdc("  ")).toBe("—");
    expect(usdc("1500000")).toBe("1.5 USDC");
    expect(sharePercent(Number.NaN)).toBe("—");
    expect(sharePercent(Number.POSITIVE_INFINITY)).toBe("—");
    expect(sharePercent(250)).toBe("2.5%");
    expect(utcTime("  ")).toBe("—");
  });
});
