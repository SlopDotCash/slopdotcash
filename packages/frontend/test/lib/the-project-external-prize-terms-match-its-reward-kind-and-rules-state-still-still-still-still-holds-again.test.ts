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

it('reads a project where the project external prize terms match its reward kind and rules state still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { externalPrize: { organizer: "Demo Org", rulesUrl: "https://example.com/rules", allocationAuthority: "organizer", defaultContributorAllocation: "equal", eligibility: "open", ipTerms: "contributor-retained", version: "1", rulesSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", rulesCapturedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { externalPrize: { organizer: "Demo Org", rulesUrl: "https://example.com/rules", allocationAuthority: "organizer", defaultContributorAllocation: "equal", eligibility: "open", ipTerms: "contributor-retained", version: "unknown", rulesSha256: null, rulesCapturedAt: null } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ terms: { externalPrize: null } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project external prize terms match its reward kind and rules state still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ terms: { externalPrize: { organizer: "Demo Org", rulesUrl: "https://example.com/rules", allocationAuthority: "organizer", defaultContributorAllocation: "equal", eligibility: "open", ipTerms: "contributor-retained", version: "1", rulesSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", rulesCapturedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { externalPrize: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { externalPrize: { organizer: "Demo Org", rulesUrl: "https://example.com/rules", allocationAuthority: "organizer", defaultContributorAllocation: "equal", eligibility: "open", ipTerms: "contributor-retained", version: "1", rulesSha256: null, rulesCapturedAt: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { externalPrize: { organizer: "Demo Org", rulesUrl: "https://example.com/rules", allocationAuthority: "organizer", defaultContributorAllocation: "equal", eligibility: "open", ipTerms: "contributor-retained", version: "1", rulesSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", rulesCapturedAt: null } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { externalPrize: { organizer: "", rulesUrl: "https://example.com/rules", allocationAuthority: "organizer", defaultContributorAllocation: "equal", eligibility: "open", ipTerms: "contributor-retained", version: "1", rulesSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", rulesCapturedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { externalPrize: { organizer: "Demo Org", rulesUrl: "http://example.com/rules", allocationAuthority: "organizer", defaultContributorAllocation: "equal", eligibility: "open", ipTerms: "contributor-retained", version: "1", rulesSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", rulesCapturedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { externalPrize: { organizer: "Demo Org", rulesUrl: "https://example.com/rules", allocationAuthority: "organizer", defaultContributorAllocation: "equal", eligibility: "open", ipTerms: "contributor-retained", version: "1", rulesSha256: "abc", rulesCapturedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { externalPrize: { organizer: "Demo Org", rulesUrl: "https://example.com/rules", allocationAuthority: "organizer", defaultContributorAllocation: "equal", eligibility: "open", ipTerms: "contributor-retained", version: "unknown", rulesSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", rulesCapturedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "external-prize-share", monthlyCapMinor: "0", monthlyCapDisplay: "$0" }, terms: { externalPrize: { organizer: "Demo Org", rulesUrl: "https://example.com/rules", allocationAuthority: "organizer", defaultContributorAllocation: "equal", eligibility: "open", ipTerms: "contributor-retained", version: " unknown ", rulesSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", rulesCapturedAt: "2026-12-01T00:00:00.000Z" } } }))).toBeUndefined();
});
