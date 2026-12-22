// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { assessmentPresentation, decidedBy, decidedByExemption, evidenceHref } from "../src/screens/admin/vetting.ts";

const project = (state: string, basis: string) => ({
  repositories: [{ githubId: "42", id: " Owner/Repo " }],
  clearance: { state: "cleared", repositories: [{ repositoryId: "42", state, basis }] },
}) as never;
const clearance = (state: string, basis: string) => ({ state, repositories: [{ basis }] }) as never;

describe("vetting recording spelling", () => {
  it("reads who decided a padded or capitalised clearance the same as an ordinary one", () => {
    expect(decidedBy(project(" Cleared ", " Admission scan "))).toEqual(decidedBy(project("cleared", "Admission scan")));
    expect(decidedBy(project("cleared", "Admission scan"))).toEqual([{ repository: "Owner/Repo", text: "Admission scan" }]);
    expect(decidedBy(project(" Unscanned ", "Admission scan"))[0]?.text).toBe("Awaiting admission scan");
    expect(decidedByExemption(clearance(" Cleared ", " Admission scan "))).toBe(false);
    expect(decidedByExemption(clearance(" Cleared ", " Exemption "))).toBe(true);
  });

  it("reads a padded or capitalised assessment the same as an ordinary one", () => {
    expect(assessmentPresentation(" Clean " as never)).toEqual(assessmentPresentation("clean"));
    expect(assessmentPresentation("clean")).toEqual({ tone: "Positive", icon: "Check", label: "Clean" });
    expect(assessmentPresentation(" Pending " as never)).toEqual(assessmentPresentation("pending"));
    expect(assessmentPresentation(" Weird " as never)).toEqual({ tone: "Caution", icon: "Alert", label: "Weird" });
  });

  it("opens the evidence run named with padding the same as an ordinary one", () => {
    expect(evidenceHref({ assessmentId: " a1 ", runId: " r1 " })).toBe(evidenceHref({ assessmentId: "a1", runId: "r1" }));
    expect(evidenceHref({ assessmentId: "a1", runId: "r1" })).toBe("/vetting-evidence?assessmentId=a1&runId=r1");
  });
});
