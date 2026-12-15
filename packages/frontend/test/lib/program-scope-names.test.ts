import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ProgramTerms } from "../../src/screens/security/program/terms.schema.ts";

const decode = Schema.decodeUnknownResult(ProgramTerms);
const scope = (overrides: Record<string, unknown>) => ({
  sourceRevisions: [],
  deployments: [],
  includedAssets: [],
  excludedDependencies: [],
  testingPermission: "test on forks",
  severityRubric: "critical only",
  lossDefinition: "loss of funds",
  ...overrides,
});
const terms = (overrides: Record<string, unknown>) => ({
  status: "open",
  rewardMode: "separate",
  eligibility: "critical-loss-of-funds",
  split: { researcherBasisPoints: 9000, slopBasisPoints: 1000 },
  amount: { currency: "USDC", decimals: 6, grossMinor: "1000000", network: "base-mainnet" },
  funding: { state: "pledged" },
  capacity: { awards: null, closesAt: null, exhaustionRule: "first-come" },
  scope: scope({}),
  sponsor: { name: "Acme" },
  intake: { repository: "acme/vault" },
  approvers: { technical: [], financial: [], dispute: [] },
  dispute: { process: "maintainer review" },
  responseTargets: { acknowledgeHours: 24, triageBusinessDays: 3, updateIntervalDays: 7 },
  disclosure: "coordinated disclosure",
  safeHarbor: "good faith research",
  ...overrides,
});

it("reads program terms whose scope names its testing permission, severity rubric and loss definition", () => {
  expect(Result.isSuccess(decode(terms({})))).toBe(true);
});

it("refuses program terms with an unnamed or padded testing permission, severity rubric or loss definition", () => {
  for (const field of ["testingPermission", "severityRubric", "lossDefinition"]) {
    for (const bad of ["", " ", " named", "named "]) {
      expect(Result.isSuccess(decode(terms({ scope: scope({ [field]: bad }) })))).toBe(false);
    }
  }
});
