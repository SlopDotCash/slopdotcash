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

const contributionOf = (fields: Record<string, unknown> = {}) => ({ approvedScope: "abcdef", contributionGuide: "", supportedTasks: "", requiredTests: "", reviewExpectations: "", securityContact: "", closurePolicy: "", maintainerNotes: "", ...fields });

it('reads a project where the project contribution fields run within their bounds still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ contribution: contributionOf() }))).toBeDefined();
  expect(projectOf(projectOfFields({ contribution: contributionOf({ approvedScope: "a".repeat(2000), maintainerNotes: "b".repeat(2000) }) }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project contribution fields run within their bounds still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ contribution: contributionOf({ approvedScope: "abcde" }) }))).toBeUndefined();
  expect(projectOf(projectOfFields({ contribution: contributionOf({ approvedScope: "a".repeat(2001) }) }))).toBeUndefined();
  expect(projectOf(projectOfFields({ contribution: contributionOf({ securityContact: "b".repeat(2001) }) }))).toBeUndefined();
});
