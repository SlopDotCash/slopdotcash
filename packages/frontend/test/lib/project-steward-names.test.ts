// spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"
import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const project = (displayName: unknown, profileUrl: unknown) => ({
  id: "demo",
  slug: "demo",
  name: "Demo",
  description: "Demo project",
  status: "active",
  steward: { displayName, github: { profileUrl } },
  links: { repository: "https://github.com/owner/demo" },
  repositories: [{ id: "owner/demo" }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500" },
});

it("reads a project whose steward names a display name and profile", () => {
  expect(projectOf(project("Slop Labs", "https://github.com/slopdotcash"))).toBeDefined();
});

it("refuses a project whose steward display name or profile is unnamed or padded", () => {
  for (const bad of ["", " ", " Slop Labs", "Slop Labs "]) {
    expect(projectOf(project(bad, "https://github.com/slopdotcash"))).toBeUndefined();
  }
  for (const bad of ["", " ", " https://github.com/slopdotcash", "https://github.com/slopdotcash "]) {
    expect(projectOf(project("Slop Labs", bad))).toBeUndefined();
  }
});
