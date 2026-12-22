// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { projectSectionOf } from "../src/screens/admin/projects.ts";

describe("project section for a view", () => {
  it("opens the overview for a view with no project section of its own", () => {
    expect(projectSectionOf("AdminFees")).toBe("overview");
    expect(projectSectionOf("AdminSomethingElse" as never)).toBe("overview");
  });

  it("still opens the section a view names", () => {
    expect(projectSectionOf("AdminSecurity")).toBe("security");
    expect(projectSectionOf("AdminSkills")).toBe("skills");
  });
});
