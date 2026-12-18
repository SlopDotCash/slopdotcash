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

it(`reads a project where the project contributor skill matches its project identity still holds once more still holds once more (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ skill: { id: "contribute-to-demo", sourcePath: "skills/contribute-to-demo", publicPath: "/projects/demo/skill.md", publishAtRoot: false } }))).toBeDefined();
  expect(projectOf(projectOfFields({ skill: { id: "contribute-to-demo", sourcePath: "skills/project-contributor-template", publicPath: "/projects/demo/skill.md" } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
});

it(`refuses a project where the project contributor skill matches its project identity still holds once more still holds once more does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")`, () => {
  expect(projectOf(projectOfFields({ skill: { id: "contribute-to-demo", sourcePath: "skills/contribute-to-other", publicPath: "/projects/demo/skill.md" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ skill: { id: "contribute-to-demo", sourcePath: "skills/contribute-to-demo", publicPath: "/projects/other/skill.md" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ skill: { id: "demo", sourcePath: "skills/demo", publicPath: "/projects/demo/skill.md" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ skill: { id: "contribute-to-demo", sourcePath: "skills/contribute-to-demo", publicPath: "/projects/demo/skill.md", publishAtRoot: "yes" } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ skill: { id: "contribute-to-other", sourcePath: "skills/contribute-to-other", publicPath: "/projects/other/skill.md", publishAtRoot: false } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ skill: { id: "contribute-to-other", sourcePath: "skills/project-contributor-template", publicPath: "/projects/other/skill.md" } }))).toBeUndefined();
});
