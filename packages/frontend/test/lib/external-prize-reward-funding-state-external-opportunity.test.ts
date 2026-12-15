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

it('reads a project where an external prize reward funding state is the external opportunity (spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event")', () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, externalOpportunity: { name: "Demo prize" } }, fundingState: "external-opportunity" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, fundingState: "committed" } }))).toBeDefined();
});

it('refuses a project where an external prize reward funding state is the external opportunity does not hold (spec/settlement/prizePots.md, "A pot is an external prize's contributor pool when it splits that project's work over its event")', () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0 platform pool", chain: null, externalOpportunity: { name: "Demo prize" } }, fundingState: "committed" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, fundingState: "external-opportunity" } }))).toBeUndefined();
});
