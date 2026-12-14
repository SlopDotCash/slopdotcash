// spec/security/program.md, "A program revision needs current owner authority and exact split rules"
import { describe, expect, it } from "vitest";
import { securityBountyProblem } from "../src/program/manifest.ts";

const person = { githubId: "1", githubLogin: "administrator" };
const context = {
  repositories: [{ id: "slop-test/intake" }, { id: "slop-test/other" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "0", committedMinor: "0", paymentMode: "disabled" },
  trustedSettlement: undefined,
};

function terms(sourceRevisions: ReadonlyArray<{ readonly repository: string; readonly commit: string }>) {
  return {
    version: "1", status: "open", rewardMode: "bounty-only", eligibility: "in-scope-security", fundingPolicy: "after-approval",
    amount: { currency: "USDC", decimals: 6, grossMinor: "500001", network: "base" },
    split: { researcherBasisPoints: 10000, slopBasisPoints: 0 },
    sponsor: { name: "Slop", githubId: null },
    funding: { state: "pledged" },
    capacity: { awards: null, closesAt: null, exhaustionRule: "Each qualifying finding is decided on its own." },
    scope: {
      sourceRevisions, deployments: [], includedAssets: ["slop-test/intake"], excludedDependencies: [],
      testingPermission: "Use local tests with synthetic funds only.", severityRubric: "Critical findings lose funds.", lossDefinition: "Any loss of user funds.",
    },
    intake: { kind: "github-private-vulnerability-reporting", repository: "slop-test/intake" },
    responseTargets: { acknowledgeHours: 24, triageBusinessDays: 3, updateIntervalDays: 7 },
    approvers: { technical: [person], financial: [person], dispute: [person] },
    dispute: { authority: "advisory", process: "Request a review through the private case appeal." },
    disclosure: "Keep reports private until the owner approves disclosure.",
    safeHarbor: "Report in good faith and follow the published testing rules.",
  };
}

describe("security program source revisions", () => {
  it("refuses one source revision listed twice, in any repository case", () => {
    const commit = "0".repeat(40);
    expect(securityBountyProblem(terms([
      { repository: "slop-test/intake", commit },
      { repository: "Slop-Test/Intake", commit },
    ]), context)).toContain("scope.sourceRevisions contains duplicates");
  });

  it("keeps distinct revisions of one repository and one commit in two repositories", () => {
    expect(securityBountyProblem(terms([
      { repository: "slop-test/intake", commit: "0".repeat(40) },
      { repository: "slop-test/intake", commit: "1".repeat(40) },
      { repository: "slop-test/other", commit: "0".repeat(40) },
    ]), context)).toBeUndefined();
  });
});
