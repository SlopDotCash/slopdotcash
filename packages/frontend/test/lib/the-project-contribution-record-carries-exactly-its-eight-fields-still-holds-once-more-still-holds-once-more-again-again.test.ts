import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const projectOfFields = (fields: Record<string, unknown> = {}) => ({
  id: "demo",
  slug: "demo",
  name: "Demo",
  description: "Demo project for testing purposes",
  status: "active",
  listingTier: "community",
  steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" } },
  links: { repository: "https://github.com/demo/demo" },
  repositories: [{ id: "demo/demo" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500", chain: "base" },
  ...fields,
});

it(`reads a project where the project contribution record carries exactly its eight fields still holds once more still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ contribution: { approvedScope: "docs and tests", contributionGuide: "guide", supportedTasks: "bugs", requiredTests: "unit", reviewExpectations: "kind", securityContact: "security@example.com", closurePolicy: "stale", maintainerNotes: "notes" } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project contribution record carries exactly its eight fields still holds once more still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ contribution: { approvedScope: "docs and tests" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ contribution: { approvedScope: "docs and tests", contributionGuide: "guide", supportedTasks: "bugs", requiredTests: "unit", reviewExpectations: "kind", securityContact: "security@example.com", closurePolicy: "stale", maintainerNotes: "notes", extra: "x" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ contribution: [] }))).toBeUndefined();
});
