// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { type AdminProject, projectPresentation } from "../src/screens/admin/projects.ts";

const project = (id: string, status: string, state: string, decisionRequired = false): AdminProject => ({
  id, status, enforcement: { state, decisionRequired }, manifest: { name: id, repositories: [] },
} as unknown as AdminProject);

describe("project presentation recording spelling", () => {
  it("presents a padded or capitalised clear active project the same as an ordinary one", () => {
    expect(projectPresentation(project("alpha", " Active ", " Clear "))).toEqual(projectPresentation(project("alpha", "active", "clear")));
    expect(projectPresentation(project("alpha", "active", "clear"))).toEqual({ tone: "Positive", icon: "Check", label: "active" });
  });

  it("still presents a banned project with the negative tone", () => {
    expect(projectPresentation(project("alpha", "active", " Banned "))).toEqual({ tone: "Negative", icon: "Alert", label: "banned" });
  });

  it("still presents a project needing a decision as decision needed", () => {
    expect(projectPresentation(project("alpha", " Active ", " Clear ", true)).label).toBe("Decision needed");
  });
});
