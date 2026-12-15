// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { clearanceLabel, clearanceStateLabel } from "../src/screens/admin/vetting.ts";

describe("vetting clearance state labels", () => {
  it("labels a known state with its recorded label", () => {
    expect(clearanceStateLabel("cleared")).toBe("Cleared");
    expect(clearanceStateLabel("quarantined")).toBe("Quarantined");
  });

  it("labels an unknown state as itself", () => {
    expect(clearanceStateLabel("mystery")).toBe("mystery");
  });

  it("labels a prototype-member state as itself, not as the prototype", () => {
    for (const state of ["toString", "constructor", "__proto__", "hasOwnProperty", "valueOf"]) {
      expect(clearanceStateLabel(state)).toBe(state);
      expect(clearanceLabel({ state, repositories: [] })).toBe(state);
    }
  });
});
