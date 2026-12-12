// spec/security/program.md, "A program revision needs current owner authority and exact split rules"
import { assert, describe, it } from "@effect/vitest";
import { securityBountyProblem } from "../src/program/manifest.ts";

const person = { githubId: "1", githubLogin: "administrator" };

function terms() {
  return {
    version: "1",
    status: "open",
    rewardMode: "bounty-only",
    eligibility: "in-scope-security",
    fundingPolicy: "after-approval",
    amount: { currency: "USDC", decimals: 6, grossMinor: "500001", network: "base" },
    split: { researcherBasisPoints: 10000, slopBasisPoints: 0 },
    sponsor: { name: "Slop", githubId: null },
    funding: { state: "pledged" },
    capacity: { awards: null, closesAt: null, exhaustionRule: "Each qualifying finding is decided on its own." },
    scope: {
      sourceRevisions: [{ repository: "slop-test/intake", commit: "0".repeat(40) }],
      deployments: [],
      includedAssets: ["slop-test/intake"],
      excludedDependencies: [],
      testingPermission: "Use local tests with synthetic funds only.",
      severityRubric: "Critical findings lose funds.",
      lossDefinition: "Any loss of user funds.",
    },
    intake: { kind: "github-private-vulnerability-reporting", repository: "slop-test/intake" },
    responseTargets: { acknowledgeHours: 24, triageBusinessDays: 3, updateIntervalDays: 7 },
    approvers: { technical: [person], financial: [person], dispute: [person] },
    dispute: { authority: "advisory", process: "Request a review through the private case appeal." },
    disclosure: "Keep reports private until the owner approves disclosure.",
    safeHarbor: "Report in good faith and follow the published testing rules.",
  };
}

const context = {
  repositories: [{ id: "slop-test/intake" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "0", committedMinor: "0", paymentMode: "disabled" },
  trustedSettlement: undefined,
};

describe("securityBountyProblem", () => {
  it('refuses an array in place of a program terms string field instead of reading it as that string (spec/security/program.md, "A program revision needs current owner authority and exact split rules")', () => {
    const arrayRewardMode = { ...terms(), rewardMode: ["bounty-only"] };
    const nestedRewardMode = { ...terms(), rewardMode: [["bounty-only"]] };
    const arrayEligibility = { ...terms(), eligibility: ["in-scope-security"] };
    const base = terms();
    const arraySource = {
      ...base,
      scope: { ...base.scope, sourceRevisions: [{ repository: ["slop-test/intake"], commit: "0".repeat(40) }] },
    };
    const arrayIntake = { ...terms(), intake: { kind: "github-private-vulnerability-reporting", repository: ["slop-test/intake"] } };
    assert.deepStrictEqual(
      [terms(), arrayRewardMode, nestedRewardMode, arrayEligibility, arraySource, arrayIntake].map((value) => securityBountyProblem(value, context)),
      [
        undefined,
        "project.securityBounty.rewardMode is invalid",
        "project.securityBounty.rewardMode is invalid",
        "project.securityBounty.eligibility is invalid",
        "project.securityBounty.scope.sourceRevisions[0].repository must be one of the project repositories",
        "project.securityBounty.intake.repository must be one of the project repositories",
      ],
    );
  });
});
