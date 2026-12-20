// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"
import { describe, expect, it } from "vitest";
import { kindLabel, phaseLabel, usdc, utcTime, verdictLabel } from "../src/screens/checks/text.ts";

describe("check text recorded blank or padded", () => {
  it("resolves known words after trimming and names a blank label", () => {
    expect(kindLabel(" ManualQa ")).toBe("Manual QA");
    expect(kindLabel("  ")).toBe("Unknown check");
    expect(verdictLabel("")).toBe("No verdict");
    expect(phaseLabel(" Open ")).toBe("Open");
    expect(phaseLabel("")).toBe("Unknown phase");
    expect(kindLabel(" Custom ")).toBe("Custom");
  });

  it("formats a padded amount and time, and dashes a blank one", () => {
    expect(usdc(" 1000000 ")).toBe("1 USDC");
    expect(usdc("  ")).toBe("—");
    expect(utcTime(" 2026-12-21T00:00:00Z ")).toContain("2026");
    expect(utcTime("")).toBe("—");
  });
});
