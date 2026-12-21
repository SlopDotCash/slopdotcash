// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { assessmentPresentation, clearanceLabel, clearanceStateLabel, clearanceTone, decidedByExemption, evidenceStateLabel } from "../src/screens/admin/vetting.ts";

const clearance = (pad: boolean) =>
  ({ state: pad ? " Cleared " : "cleared", repositories: [{ repositoryId: "1", state: pad ? " Cleared " : "cleared", basis: pad ? " Admission scan " : "Admission scan" }] }) as never;

describe("vetting state recording spelling", () => {
  it("reads a padded clearance the same as an ordinary one", () => {
    expect(clearanceLabel(clearance(true))).toBe(clearanceLabel(clearance(false)));
    expect(clearanceLabel(clearance(false))).toBe("Admitted");
    expect(clearanceTone(clearance(true))).toBe("Positive");
    expect(clearanceTone({ state: " BANNED ", repositories: [] } as never)).toBe("Negative");
    expect(decidedByExemption(clearance(true))).toBe(false);
  });

  it("labels a padded assessment and keeps an unknown state as itself", () => {
    expect(assessmentPresentation(" Clean " as never)).toEqual({ tone: "Positive", icon: "Check", label: "Clean" });
    expect(assessmentPresentation("pending")).toEqual({ tone: "Caution", icon: "Clock", label: "Queued" });
    expect(clearanceStateLabel(" Mystery-State ")).toBe("Mystery-State");
    expect(evidenceStateLabel(" Stored-Unverified ")).toBe("Unverified");
  });
});
