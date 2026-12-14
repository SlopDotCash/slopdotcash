// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { clearanceStateLabel } from "../src/screens/admin/vetting.ts";

describe("vetting labels", () => {
  it("labels an unknown vetting state as itself", () => {
    expect(clearanceStateLabel("cleared")).toBe("Cleared");
    expect(clearanceStateLabel("constructor")).toBe("constructor");
    expect(clearanceStateLabel("__proto__")).toBe("__proto__");
  });
});
