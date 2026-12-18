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

const contribution = { approvedScope: "Frontend projection fixes", contributionGuide: "Follow the repository guide", supportedTasks: "Schema tightening", requiredTests: "Vitest schema tests", reviewExpectations: "Maintainer review", securityContact: "security@example.com", closurePolicy: "Close stale work", maintainerNotes: "Keep changes small" };

it('reads a project where the generated project skills pair both templates with a contribution record still still still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ skill: { sourcePath: "skills/contribute-to-demo" }, reviewSkill: { sourcePath: "skills/review-demo-contributions" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ skill: { sourcePath: "skills/project-contributor-template" }, reviewSkill: { sourcePath: "skills/project-reviewer-template" }, contribution }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ skill: { sourcePath: "skills/contribute-to-demo" } }))).toBeDefined();
});

it('refuses a project where the generated project skills pair both templates with a contribution record still still still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ skill: { sourcePath: "skills/project-contributor-template" }, reviewSkill: { sourcePath: "skills/review-demo-contributions" }, contribution }))).toBeUndefined();
  expect(projectOf(projectOfFields({ skill: { sourcePath: "skills/contribute-to-demo" }, reviewSkill: { sourcePath: "skills/project-reviewer-template" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ skill: { sourcePath: "skills/project-contributor-template" }, reviewSkill: { sourcePath: "skills/project-reviewer-template" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ skill: { sourcePath: "skills/project-contributor-template" }, reviewSkill: { sourcePath: "skills/project-reviewer-template" }, contribution: "guide" }))).toBeUndefined();
  expect(projectOf(projectOfFields({ skill: { sourcePath: "skills/project-contributor-template" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reviewSkill: { sourcePath: "skills/project-reviewer-template" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ skill: { sourcePath: "skills/project-contributor-template" }, reviewSkill: { sourcePath: "skills/project-reviewer-template" }, contribution: {} }))).toBeUndefined();
  expect(projectOf(projectOfFields({ skill: { sourcePath: "skills/project-contributor-template" }, reviewSkill: { sourcePath: "skills/project-reviewer-template" }, contribution: { ...contribution, approvedScope: "scope" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ skill: { sourcePath: "skills/project-contributor-template" }, reviewSkill: { sourcePath: "skills/project-reviewer-template" }, contribution: { ...contribution, maintainerNotes: "x".repeat(2001) } }))).toBeUndefined();
});
