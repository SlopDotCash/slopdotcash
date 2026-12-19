// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { adminAddressOf, shownProjects } from "../src/screens/admin/projects.ts";

describe("admin address", () => {
  it("trims the project and section parameters and reads a blank project as none", () => {
    expect(adminAddressOf("/admin?project=%20demo%20&section=%20Security%20")).toEqual(adminAddressOf("/admin?project=demo&section=security"));
    expect(adminAddressOf("/admin?project=%20%20").project).toBeNull();
  });

  it("shows a selected project once under a padded selection", () => {
    const project = {
      id: " demo ",
      enforcement: { decisionRequired: false },
      manifest: { name: "Demo", repositories: [{ id: "demo/repo" }] },
    } as never;
    expect(shownProjects([project, project], " demo ", "")).toHaveLength(1);
    expect(shownProjects([project], " ", "demo")).toHaveLength(1);
  });
});
