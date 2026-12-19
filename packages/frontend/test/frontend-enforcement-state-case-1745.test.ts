// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"
import { describe, expect, it } from "vitest";
import { availableActions, restrictionPresentation, stateLabel } from "../src/screens/admin/enforcement.ts";

describe("enforcement states", () => {
  it("reads an enforcement state recorded in another case as its restriction", () => {
    expect(restrictionPresentation(" Banned ")).toEqual({ tone: "Negative", icon: "Ban", label: "Banned" });
    expect(stateLabel(" Clear ")).toBe("No restriction");
    const actions = availableActions({
      state: " Clear ",
      projectAppeal: null,
      appeal: null,
      bannedMaintainers: [],
      decisionRequired: false,
    } as never);
    expect(actions).toContain("quarantine");
    expect(actions).toContain("ban");
  });
});
