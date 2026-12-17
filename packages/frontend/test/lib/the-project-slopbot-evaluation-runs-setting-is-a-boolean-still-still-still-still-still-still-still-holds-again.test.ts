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

it('reads a project where the project slopbot evaluation runs setting is a boolean still still still still still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ slopbot: { evaluationRuns: true } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { evaluationRuns: false } }))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: {} }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ slopbot: { evaluationRuns: true, wantedIssues: false } }))).toBeDefined();
});

it('refuses a project where the project slopbot evaluation runs setting is a boolean still still still still still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ slopbot: { evaluationRuns: "yes" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { evaluationRuns: 1 } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { evaluationRuns: null } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ slopbot: { evaluationRuns: true, wantedIssues: "yes" } }))).toBeUndefined();
});
