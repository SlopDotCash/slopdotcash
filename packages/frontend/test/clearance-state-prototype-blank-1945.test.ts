// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { clearanceStateLabel } from "../src/screens/admin/vetting.ts";

describe("clearance state label", () => {
  it("does not resolve a state through Object.prototype or show a blank label", () => {
    expect(clearanceStateLabel("toString")).toBe("toString");
    expect(clearanceStateLabel("constructor")).toBe("constructor");
    expect(clearanceStateLabel("")).toBe("Unknown");
    expect(clearanceStateLabel("   ")).toBe("Unknown");
  });

  it("keeps known and unknown states readable", () => {
    expect(clearanceStateLabel("cleared")).toBe("Cleared");
    expect(clearanceStateLabel(" pending-review ")).toBe("pending-review");
  });
});
