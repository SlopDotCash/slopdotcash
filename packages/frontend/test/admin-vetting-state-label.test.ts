// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { clearanceStateLabel } from "../src/screens/admin/vetting.ts";

describe("vetting clearance state label", () => {
  it("shows known states by their labels", () => {
    expect(clearanceStateLabel("unscanned")).toBe("Unscanned");
    expect(clearanceStateLabel("cleared")).toBe("Cleared");
    expect(clearanceStateLabel("banned")).toBe("Banned");
  });

  it("treats an unknown state as itself, even one inherited from Object.prototype", () => {
    for (const state of ["toString", "constructor", "hasOwnProperty", "__proto__", "someday"]) {
      expect(clearanceStateLabel(state)).toBe(state);
    }
  });
});
