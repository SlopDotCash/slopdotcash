// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, test } from "vitest";
import { clearanceStateLabel } from "../src/screens/admin/vetting.ts";

describe("clearance state label", () => {
  test("names a known state and shows an unknown state as itself", () => {
    expect(clearanceStateLabel("cleared")).toBe("Cleared");
    expect(clearanceStateLabel("quarantined")).toBe("Quarantined");
    expect(clearanceStateLabel("some-new-state")).toBe("some-new-state");
  });

  test("does not resolve an unknown state through Object.prototype", () => {
    for (const state of ["toString", "constructor", "hasOwnProperty", "__proto__"]) {
      expect(clearanceStateLabel(state)).toBe(state);
    }
  });
});
