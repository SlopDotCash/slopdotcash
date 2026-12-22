// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { type AdminProject, shownProjects } from "../src/screens/admin/projects.ts";

const project = (id: string, status: string, state: string, decisionRequired = false): AdminProject => ({
  id, status, enforcement: { state, decisionRequired }, manifest: { name: id, repositories: [] },
} as unknown as AdminProject);

describe("shown projects selection spelling", () => {
  const projects = [project("alpha", "active", "clear"), project("beta", "active", "clear")];

  it("shows the project a padded selection names, the same as an ordinary one", () => {
    expect(shownProjects(projects, " alpha ", "")).toEqual(shownProjects(projects, "alpha", ""));
    expect(shownProjects(projects, "alpha", "")).toEqual([projects[0]]);
  });

  it("reads a blank selection as no selection, so the query still searches", () => {
    expect(shownProjects(projects, "   ", "beta")).toEqual([projects[1]]);
  });

  it("still shows nothing for a selection naming another project", () => {
    expect(shownProjects(projects, " gamma ", "")).toEqual([]);
  });
});
