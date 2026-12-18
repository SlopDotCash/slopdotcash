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

it('reads a project where the payout exclusions of one actor cover disjoint months still holds once more again still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: "2026-07" }, { actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-07", untilCycle: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: null }, { actorId: "99999", nodeId: "MDQ6VXNlcjk5OTk5", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the payout exclusions of one actor cover disjoint months still holds once more again still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: "2026-07" }, { actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-06", untilCycle: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: null }, { actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2027-01", untilCycle: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-03", untilCycle: "2026-09" }, { actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: "2027-01" }] } }))).toBeUndefined();
});

it('refuses a project payout exclusion covering no UTC month (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-07", untilCycle: "2026-01" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-07", untilCycle: "2026-07" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-13", untilCycle: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base", payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: "soon" }] } }))).toBeUndefined();
});
