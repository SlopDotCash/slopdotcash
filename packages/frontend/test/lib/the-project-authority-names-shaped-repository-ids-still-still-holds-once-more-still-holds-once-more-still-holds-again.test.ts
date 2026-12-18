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

it('reads a project where the project authority names shaped repository ids still still holds once more still holds once more still holds (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123456", repositoryNodeId: "R_kgDOdemo" } }))).toBeDefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "1", repositoryNodeId: "R_kgDO" } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it('refuses a project where the project authority names shaped repository ids still still holds once more still holds once more still holds does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ authority: { repositoryId: "0", repositoryNodeId: "R_kgDOdemo" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "0123", repositoryNodeId: "R_kgDOdemo" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "12a", repositoryNodeId: "R_kgDOdemo" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "9".repeat(41), repositoryNodeId: "R_kgDOdemo" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123456", repositoryNodeId: "R" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123456", repositoryNodeId: "====" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123456", repositoryNodeId: "-" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123456", repositoryNodeId: "AB=C" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: 123456, repositoryNodeId: "R_kgDOdemo" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123456", repositoryNodeId: "__" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ authority: { repositoryId: "123456", repositoryNodeId: "AB" } }))).toBeUndefined();
});
