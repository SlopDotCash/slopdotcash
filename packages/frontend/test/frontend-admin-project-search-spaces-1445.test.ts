// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { type AdminProject, shownProjects } from "../src/screens/admin/projects.ts";

const project = {
  id: "alpha",
  enforcement: { decisionRequired: false },
  manifest: { name: "Alpha Beta", repositories: [{ id: "octo/alpha" }] },
} as unknown as AdminProject;

describe("admin project search", () => {
  it("matches a query whose words are separated by repeated whitespace", () => {
    expect(shownProjects([project], null, "  alpha   beta ")).toEqual([project]);
    expect(shownProjects([project], null, "alpha\tbeta")).toEqual([project]);
  });

  it("still leaves out a project the query does not name", () => {
    expect(shownProjects([project], null, "alpha gamma")).toEqual([]);
  });
});
