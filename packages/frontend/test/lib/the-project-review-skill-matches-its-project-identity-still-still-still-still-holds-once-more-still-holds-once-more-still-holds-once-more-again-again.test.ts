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

it('reads a project where the project review skill matches its project identity still still still still holds once more still holds once more still holds once more again (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reviewSkill: { id: "review-demo-contributions", sourcePath: "skills/review-demo-contributions" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ reviewSkill: { id: "review-demo-contributions", sourcePath: "skills/project-reviewer-template" } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project review skill matches its project identity still still still still holds once more still holds once more still holds once more again does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ reviewSkill: { id: "review-other-contributions", sourcePath: "skills/review-other-contributions" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reviewSkill: { id: "review-demo-contributions", sourcePath: "skills/review-other-contributions" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reviewSkill: { id: "review-demo-contributions", sourcePath: "skills/project-contributor-template" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reviewSkill: { id: "review-demo-contributions" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ reviewSkill: { id: 42, sourcePath: "skills/review-demo-contributions" } }))).toBeUndefined();
});
