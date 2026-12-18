import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const projectOfFields = (fields: Record<string, unknown> = {}) => ({
  id: "demo",
  slug: "demo",
  name: "Demo",
  description: "Demo project",
  status: "active",
  listingTier: "community",
  steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" } },
  links: { repository: "https://github.com/demo/demo" },
  repositories: [{ id: "demo/demo" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" },
  ...fields,
});

it('reads a project where the founder pledge carries whole basis points from one to ten thousand still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, externalOpportunity: { name: "Demo prize", advertisedAmountDisplay: "$1,000", deadlineAt: "2027-01-01T00:00:00.000Z", founderPledge: { githubId: "12345", basisPoints: 250 } } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, externalOpportunity: { name: "Demo prize", advertisedAmountDisplay: "$1,000", deadlineAt: "2027-01-01T00:00:00.000Z", founderPledge: { githubId: "12345", basisPoints: 10000 } } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, externalOpportunity: { name: "Demo prize", advertisedAmountDisplay: "$1,000", deadlineAt: "2027-01-01T00:00:00.000Z", founderPledge: { githubId: "12345" } } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the founder pledge carries whole basis points from one to ten thousand still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, externalOpportunity: { name: "Demo prize", advertisedAmountDisplay: "$1,000", deadlineAt: "2027-01-01T00:00:00.000Z", founderPledge: { githubId: "12345", basisPoints: 0 } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, externalOpportunity: { name: "Demo prize", advertisedAmountDisplay: "$1,000", deadlineAt: "2027-01-01T00:00:00.000Z", founderPledge: { githubId: "12345", basisPoints: 10001 } } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, externalOpportunity: { name: "Demo prize", advertisedAmountDisplay: "$1,000", deadlineAt: "2027-01-01T00:00:00.000Z", founderPledge: { githubId: "12345", basisPoints: 2.5 } } } }))).toBeUndefined();
});
