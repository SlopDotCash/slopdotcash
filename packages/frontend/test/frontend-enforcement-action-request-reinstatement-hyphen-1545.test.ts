import { describe, expect, it } from "vitest";
import { actionLabel, appealLabel, isEnforcementAction, restrictionPresentation, resultLabel, stateLabel } from "../src/screens/admin/enforcement.ts";

describe("an enforcement action recorded with hyphens", () => {
  it("still labels the action, result and appeal", () => {
    expect(isEnforcementAction("request-reinstatement")).toBe(true);
    expect(isEnforcementAction("delete_everything")).toBe(false);
    expect(actionLabel("request-reinstatement", false)).toBe("Request reinstatement");
    expect(actionLabel("Ban", true)).toBe("Ban project and maintainer");
    expect(actionLabel("something_else", false)).toBe("something_else");
    expect(resultLabel("revision-appended")).toBe("Revision appended");
    expect(appealLabel("Requested")).toBe("Reinstatement requested");
  });
  it("still presents a capitalised restriction state", () => {
    expect(stateLabel("Banned")).toBe("Banned");
    expect(stateLabel("clear")).toBe("No restriction");
    expect(restrictionPresentation("Banned")).toEqual({ tone: "Negative", icon: "Ban", label: "Banned" });
    expect(restrictionPresentation("Clear")).toEqual({ tone: "Positive", icon: "Check", label: "No restriction" });
    expect(stateLabel("Odd")).toBe("Odd");
  });
});
