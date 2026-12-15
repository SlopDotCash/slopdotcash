// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { clearanceStateLabel } from "../src/screens/admin/vetting.ts";

describe("vetting clearance state label", () => {
  it("labels known states and falls back for unknown ones", () => {
    expect(clearanceStateLabel("cleared")).toBe("Cleared");
    expect(clearanceStateLabel("some-new-state")).toBe("some-new-state");
  });

  it("does not resolve an unknown state through Object.prototype", () => {
    for (const state of ["constructor", "toString", "hasOwnProperty", "__proto__"]) {
      expect(clearanceStateLabel(state)).toBe(state);
    }
  });
});
