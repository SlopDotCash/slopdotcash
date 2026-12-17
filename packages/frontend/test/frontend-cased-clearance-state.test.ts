import { describe, expect, it } from "vitest";
import { clearanceStateLabel } from "../src/screens/admin/vetting.ts";
describe("cased clearance state", () => {
  it("a clearance state label reads through case and surrounding space", () => {
    expect(clearanceStateLabel(" Cleared ")).toBe("Cleared");
    expect(clearanceStateLabel("QUARANTINED")).toBe("Quarantined");
    expect(clearanceStateLabel("")).toBe("Unknown");
    expect(clearanceStateLabel("custom")).toBe("custom");
  });
});
