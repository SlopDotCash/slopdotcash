// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { expect, it } from "vitest";
import { programProjectOf } from "../../src/screens/security/program/terms.schema.ts";

const terms = (login: unknown) => ({
  status: "open",
  rewardMode: "separate",
  eligibility: "critical-loss-of-funds",
  split: { researcherBasisPoints: 7500, slopBasisPoints: 2500 },
  amount: { currency: "USDC", decimals: 6, grossMinor: "10000000000", network: "base" },
  funding: { state: "pledged" },
  capacity: { awards: 2, closesAt: null, exhaustionRule: "The program pauses once the published awards are made." },
  scope: {
    sourceRevisions: [{ repository: "acme/vault", commit: "4f2c9a1e7b3d5c8f0a6e2b4d9c1f3a5e7b8d0c2e" }],
    deployments: [{ network: "base", address: "0x8ba1f109551bd432803012645ac136ddd64dba72", codeIdentity: null }],
    includedAssets: ["Vault contracts"],
    excludedDependencies: [],
    testingPermission: "Local forks only.",
    severityRubric: "Critical means a direct loss of deposited funds.",
    lossDefinition: "A loss of funds is any unauthorized transfer of a depositor's assets.",
  },
  sponsor: { name: "Acme" },
  intake: { repository: "acme/vault" },
  approvers: { technical: [{ githubLogin: login }], financial: [{ githubLogin: "hubot" }], dispute: [{ githubLogin: "monalisa" }] },
  dispute: { process: "Open a dispute within 14 days of the decision." },
  responseTargets: { acknowledgeHours: 48, triageBusinessDays: 5, updateIntervalDays: 7 },
  disclosure: "Coordinated disclosure after a fix ships.",
  safeHarbor: "Good-faith research under these terms is authorized.",
});
const project = (login: unknown) => ({ id: "acme-vault", slug: "acme-vault", name: "Acme Vault", securityBounty: terms(login) });

it("reads program terms whose approvers name GitHub logins", () => {
  expect(programProjectOf(project("octocat"))).toBeDefined();
});

it("refuses program terms with an unnamed or padded approver login", () => {
  for (const bad of ["", " ", " octocat", "octocat "]) {
    expect(programProjectOf(project(bad))).toBeUndefined();
  }
});
