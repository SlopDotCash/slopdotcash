// spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"
import { expect, it } from "vitest";
import { projectOf } from "../../src/screens/projects/project.schema.ts";

const project = (repository: unknown, id: unknown) => ({
  id: "demo",
  slug: "demo",
  name: "Demo",
  description: "Demo project",
  status: "active",
  steward: { displayName: "Slop Labs", github: { profileUrl: "https://github.com/slopdotcash" } },
  links: { repository },
  repositories: [{ id }],
  reward: { kind: "monthly-pool", monthlyCapMinor: "500000000", monthlyCapDisplay: "$500" },
});

it("reads a project naming its repository link and repository id", () => {
  expect(projectOf(project("https://github.com/owner/demo", "owner/demo"))).toBeDefined();
});

it("refuses a project with an unnamed or padded repository link or id", () => {
  for (const bad of ["", " ", " https://github.com/owner/demo", "https://github.com/owner/demo "]) {
    expect(projectOf(project(bad, "owner/demo"))).toBeUndefined();
  }
  for (const bad of ["", " ", " owner/demo", "owner/demo "]) {
    expect(projectOf(project("https://github.com/owner/demo", bad))).toBeUndefined();
  }
});
