import { describe, expect, it } from "vitest";
import { securityBountyProblem } from "../src/program/manifest.ts";

function terms(overrides: Record<string, unknown> = {}) {
  return {
    amount: { currency: "USDC", decimals: 6, grossMinor: "400", network: "base" },
    approvers: {
      technical: [{ githubId: "123", githubLogin: "octo" }],
      financial: [{ githubId: "124", githubLogin: "octo-fin" }],
      dispute: [{ githubId: "125", githubLogin: "octo-dispute" }],
    },
    capacity: { awards: 10, closesAt: null, exhaustionRule: "awards stop when capacity is reached" },
    disclosure: "coordinated disclosure after a fix ships",
    dispute: { authority: "advisory", process: "the dispute approver reviews the evidence" },
    eligibility: "in-scope-security",
    funding: { state: "pledged" },
    intake: { kind: "github-private-vulnerability-reporting", repository: "123" },
    responseTargets: { acknowledgeHours: 24, triageBusinessDays: 3, updateIntervalDays: 7 },
    rewardMode: "separate",
    safeHarbor: "good-faith research within scope is authorised",
    scope: {
      deployments: [],
      excludedDependencies: [],
      includedAssets: ["the main contract"],
      lossDefinition: "direct loss of user funds from the contract",
      severityRubric: "critical means direct loss of user funds",
      sourceRevisions: [{ commit: "a".repeat(40), repository: "123" }],
      testingPermission: "testing against your own deployment is permitted",
    },
    split: { researcherBasisPoints: 7500, slopBasisPoints: 2500 },
    sponsor: { githubId: null, name: "Sponsor" },
    status: "paused",
    version: "1",
    ...overrides,
  };
}
const context = { repositories: [{ id: "123" }], reward: undefined, trustedSettlement: undefined };

const settlementCtx = (network: string) => ({ repositories: [{ id: "123" }], reward: undefined, trustedSettlement: { chain: "base", deployments: [{ network, asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" }] } });
describe("security settlement deployment network spelling reading", () => {
  it("reads the recorded spelling as the same value", () => {
    expect(securityBountyProblem(terms(), context)).toBeUndefined();
    expect(securityBountyProblem(terms({ settlement: { chain: "base", deployments: [{ network: " base-mainnet ", asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" }] } }), settlementCtx(" base-mainnet "))).toBeUndefined();
    expect(securityBountyProblem(terms({ settlement: { chain: "base", deployments: [{ network: " mars-mainnet ", asset: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" }] } }), settlementCtx(" mars-mainnet "))).toContain("settlement");
  });
});
