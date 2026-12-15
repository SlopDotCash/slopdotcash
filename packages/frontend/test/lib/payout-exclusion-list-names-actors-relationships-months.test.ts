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

it('reads a project where a nonempty project payout exclusion list names its actors relationships and months (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: "2026-07" }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "U_kgDOAAAwOQ", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: null }] } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" } }))).toBeDefined();
});

it('refuses a project where a nonempty project payout exclusion list names its actors relationships and months does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "0", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "-demo", relationship: "owner", fromCycle: "2026-01", untilCycle: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "friend", fromCycle: "2026-01", untilCycle: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-13", untilCycle: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjEyMzQ1", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: "2026-01" }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "not a node id", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "MDQ6VXNlcjk5OTk5", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: null }] } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reward: { ...{ kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" }, payoutExclusions: [{ actorId: "12345", nodeId: "U_kgDOAAGGnw", login: "demo-dev", relationship: "owner", fromCycle: "2026-01", untilCycle: null }] } }))).toBeUndefined();
});
