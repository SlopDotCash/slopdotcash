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

it('reads a project where the project steward GitHub actor and node ids are shaped ids still still still still still (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", actorId: "12345", nodeId: "U_kgDOabc-123=" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({}))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "U_kgDOC9QPNw" } } }))).toBeDefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "MDQ6VXNlcjE=" } } }))).toBeDefined();
});

it('refuses a project where the project steward GitHub actor and node ids are shaped ids still still still still still does not hold (spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates")', () => {
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", actorId: "0" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", actorId: "0123" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", actorId: 12345 } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "U kg" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "R" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "====" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "-" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "AB=C" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "R".repeat(101) } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "U_ABCD=" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "U_AB=" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "U_ABC==" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "--" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "U_--" } } }))).toBeUndefined();
  expect(projectOf(projectOfFields({ steward: { displayName: "Demo Labs", github: { profileUrl: "https://github.com/demo", nodeId: "u_kgDOabc123" } } }))).toBeUndefined();
});
