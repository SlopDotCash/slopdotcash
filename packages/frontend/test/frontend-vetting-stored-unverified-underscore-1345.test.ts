import { describe, expect, it } from "vitest";
import { evidenceStateLabel, scanLabel } from "../src/screens/admin/vetting.ts";

describe("vetting evidence recorded with underscores", () => {
  it("still reads stored-unverified evidence as unverified", () => {
    expect(evidenceStateLabel("stored_unverified")).toBe("Unverified");
    expect(evidenceStateLabel("Stored Unverified")).toBe("Unverified");
    expect(evidenceStateLabel("stored-unverified")).toBe("Unverified");
    expect(evidenceStateLabel("odd_state")).toBe("odd state");
  });
  it("still reads a scan label as words", () => {
    expect(scanLabel("stored_unverified")).toBe("Stored unverified");
    expect(scanLabel("not-started")).toBe("Not started");
  });
});
