// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { type AdminProject, projectCounts } from "../src/screens/admin/projects.ts";

const project = (id: string, status: string, state: string, decisionRequired = false): AdminProject => ({
  id, status, enforcement: { state, decisionRequired }, manifest: { name: id, repositories: [] },
} as unknown as AdminProject);

describe("project counts recording spelling", () => {
  it("counts a padded or capitalised active status the same as an ordinary one", () => {
    const projects = [project("alpha", " Active ", "clear"), project("beta", "active", "clear", true), project("gamma", " paused ", "clear")];
    expect(projectCounts(projects)).toEqual({ total: 3, active: 2, review: 1 });
  });

  it("still does not count a paused project as active", () => {
    expect(projectCounts([project("alpha", " Paused ", "clear")]).active).toBe(0);
  });
});
