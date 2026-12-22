// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { clearanceLabel, clearanceStateLabel, clearanceTone } from "../src/screens/admin/vetting.ts";

const clearance = (state: string, bases: ReadonlyArray<string>) =>
  ({ state, repositories: bases.map((basis) => ({ basis })) }) as never;

describe("clearance recording spelling", () => {
  it("labels a padded or capitalised clearance the same as an ordinary one", () => {
    expect(clearanceStateLabel(" Cleared ")).toBe("Cleared");
    expect(clearanceStateLabel(" Weird ")).toBe("Weird");
    expect(clearanceStateLabel(" constructor ")).toBe("constructor");
    expect(clearanceLabel(clearance(" Cleared ", [" Admission scan ", "Admission scan", "  ", " Exemption "])))
      .toBe(clearanceLabel(clearance("cleared", ["Admission scan", "Exemption"])));
    expect(clearanceLabel(clearance("cleared", ["Admission scan", "Exemption"]))).toBe("Admitted · Exemption");
    expect(clearanceLabel(clearance(" Cleared ", ["   "]))).toBe("Cleared");
    expect(clearanceLabel(clearance(" Quarantined ", []))).toBe("Quarantined");
    expect(clearanceLabel(null)).toBe("No vetting record");
  });

  it("tones a padded or capitalised clearance the same as an ordinary one", () => {
    expect(clearanceTone(clearance(" Cleared ", []))).toBe("Positive");
    expect(clearanceTone(clearance(" Banned ", []))).toBe("Negative");
    expect(clearanceTone(clearance("QUARANTINED", []))).toBe("Negative");
    expect(clearanceTone(clearance(" Stale ", []))).toBe("Caution");
    expect(clearanceTone(null)).toBe("Caution");
  });
});
