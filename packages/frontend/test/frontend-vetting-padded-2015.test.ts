// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { assessmentPresentation, clearanceLabel, clearanceTone, decidedBy, evidenceStateLabel, projectVetting, scanLabel } from "../src/screens/admin/vetting.ts";

describe("vetting recording spelling", () => {
  it("labels a padded clearance and assessment the same as ordinary ones", () => {
    const clearance = { state: " Cleared ", repositories: [{ basis: " Admission scan ", repositoryId: " repo-1 ", state: " Cleared " }] };
    expect(clearanceLabel(clearance as never)).toBe("Admitted");
    expect(clearanceTone({ state: " Banned ", repositories: [] } as never)).toBe("Negative");
    expect(assessmentPresentation(" Clean " as never)).toEqual(assessmentPresentation("clean"));
    expect(scanLabel(" manualQa ")).toBe("Manual Qa");
    expect(evidenceStateLabel(" Stored-Unverified ")).toBe("Unverified");
    expect(decidedBy({ clearance, repositories: [{ githubId: "repo-1", id: "owner/repo" }] } as never)).toEqual([{ repository: "owner/repo", text: "Admission scan" }]);
  });

  it("finds a padded project's queued history and leaves an unknown state as recorded", () => {
    const overview = {
      projects: [{ id: " proj ", revision: 1, clearance: null }],
      assessments: [{ projectId: "proj", state: " Pending ", revision: 1 }],
      exemptions: [],
      flags: [],
    };
    expect(projectVetting(overview as never, " proj ")?.queued).toBe(true);
    expect(projectVetting(overview as never, " proj ")?.history).toHaveLength(1);
    expect(evidenceStateLabel(" Odd-State ")).toBe("odd state");
  });
});
