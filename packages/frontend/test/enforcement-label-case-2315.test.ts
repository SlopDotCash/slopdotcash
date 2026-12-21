// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"
import { describe, expect, it } from "vitest";
import { actionLabel, appealLabel, restrictionPresentation, resultLabel, stateLabel } from "../src/screens/admin/enforcement.ts";

describe("enforcement labels", () => {
  it("labels a key named with capitals or padding", () => {
    expect(actionLabel(" BAN ", true)).toBe("Ban project and maintainer");
    expect(actionLabel("Quarantine", false)).toBe("Quarantine");
    expect(resultLabel(" REVISION_PENDING ")).toBe("Revision pending");
    expect(appealLabel("Denied")).toBe("Last appeal denied");
    expect(stateLabel(" Banned ")).toBe("Banned");
    expect(restrictionPresentation("BANNED")).toEqual({ tone: "Negative", icon: "Ban", label: "Banned" });
    expect(restrictionPresentation(" Clear ")).toEqual({ tone: "Positive", icon: "Check", label: "No restriction" });
  });

  it("still labels an ordinary key and leaves an unknown one as recorded", () => {
    expect(actionLabel("ban", false)).toBe("Ban project");
    expect(resultLabel("revision_appended")).toBe("Revision appended");
    expect(appealLabel("requested")).toBe("Reinstatement requested");
    expect(stateLabel("quarantined")).toBe("Quarantined");
    expect(stateLabel("unknown-state")).toBe("unknown-state");
    expect(actionLabel("unknown-action", false)).toBe("unknown-action");
  });
});
