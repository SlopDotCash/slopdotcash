import { expect, it } from "vitest";
import { programProjectOf } from "../../src/screens/security/program/terms.schema.ts";

const termsOf = (fields: Record<string, unknown> = {}) => ({
  id: "acme-vault",
  slug: "acme-vault",
  name: "Acme",
  securityBounty: {
    status: "open",
    rewardMode: "separate",
    eligibility: "critical-loss-of-funds",
    fundingPolicy: "after-approval",
    split: { researcherBasisPoints: 7500, slopBasisPoints: 2500 },
    amount: { currency: "USDC", decimals: 6, grossMinor: "10000000000", network: "base", asset: { kind: "stablecoin", symbol: "USDC" } },
    funding: { state: "pledged" },
    capacity: { awards: 2, closesAt: "2027-03-31T23:59:00.000Z", exhaustionRule: "The program pauses once the published awards are made." },
    scope: {
      sourceRevisions: [{ repository: "acme/vault", commit: "4f2c9a1e7b3d5c8f0a6e2b4d9c1f3a5e7b8d0c2e" }],
      deployments: [{ network: "base", address: "0x8ba1f109551bd432803012645ac136ddd64dba72", codeIdentity: "Vault v2" }],
      includedAssets: ["Vault contracts"],
      excludedDependencies: [],
      testingPermission: "Local forks and isolated test networks only.",
      severityRubric: "Critical means a direct loss of deposited funds.",
      lossDefinition: "A loss of funds is any unauthorized transfer of a depositor's assets.",
    },
    sponsor: { name: "Acme" },
    intake: { repository: "acme/vault" },
    approvers: { technical: [{ githubLogin: "octocat" }], financial: [{ githubLogin: "hubot" }], dispute: [{ githubLogin: "monalisa" }] },
    dispute: { process: "Open a dispute within 14 days of the decision." },
    responseTargets: { acknowledgeHours: 48, triageBusinessDays: 5, updateIntervalDays: 7 },
    disclosure: "Coordinated disclosure after a fix ships, or 90 days after receipt.",
    safeHarbor: "Good-faith research under these terms is authorized.",
    ...fields,
  },
});


it('reads a security program where a fee-on-top EVM security program gross and fee fit u128 (spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset")', () => {
  expect(programProjectOf(termsOf())).toBeDefined();
  expect(programProjectOf(termsOf({ split: { researcherBasisPoints: 10000, slopBasisPoints: 1500 }, amount: { currency: "USDC", decimals: 6, grossMinor: "295897710366033446489890962984146270830", network: "base", asset: { kind: "stablecoin", symbol: "USDC" } } }))).toBeDefined();
  expect(programProjectOf(termsOf({ split: { researcherBasisPoints: 10000, slopBasisPoints: 1500 }, amount: { currency: "USDC", decimals: 6, grossMinor: "340282366920938463463374607431768211455", network: "solana", asset: { kind: "stablecoin", symbol: "USDC" } } }))).toBeDefined();
});

it('refuses a security program where a fee-on-top EVM security program gross and fee fit u128 does not hold (spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset")', () => {
  expect(programProjectOf(termsOf({ split: { researcherBasisPoints: 10000, slopBasisPoints: 1500 }, amount: { currency: "USDC", decimals: 6, grossMinor: "295897710366033446489890962984146270831", network: "base", asset: { kind: "stablecoin", symbol: "USDC" } } }))).toBeUndefined();
  expect(programProjectOf(termsOf({ split: { researcherBasisPoints: 10000, slopBasisPoints: 1500 }, amount: { currency: "USDC", decimals: 6, grossMinor: "340282366920938463463374607431768211455", network: "ethereum", asset: { kind: "stablecoin", symbol: "USDC" } } }))).toBeUndefined();
  expect(programProjectOf(termsOf({ split: { researcherBasisPoints: 10000, slopBasisPoints: 1500 }, amount: { currency: "USDC", decimals: 6, grossMinor: "340282366920938463463374607431768211455", network: "robinhood", asset: { kind: "stablecoin", symbol: "USDC" } } }))).toBeUndefined();
});
