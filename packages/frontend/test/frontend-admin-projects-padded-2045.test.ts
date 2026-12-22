// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { adminAddressOf, adminHref, networkName, projectCounts, projectPresentation, shownProjects } from "../src/screens/admin/projects.ts";

const project = (padded: boolean) => ({
  id: padded ? " proj " : "proj",
  status: padded ? " Active " : "active",
  enforcement: { state: padded ? " Banned " : "banned", decisionRequired: false },
  manifest: { name: padded ? " Proj " : "Proj", repositories: [{ id: padded ? " owner/repo " : "owner/repo" }] },
});

describe("admin project recording spelling", () => {
  it("shows a padded project and address the same as ordinary ones", () => {
    expect(adminAddressOf("/admin?project=%20proj%20&section=%20Security%20")).toEqual(adminAddressOf("/admin?project=proj&section=security"));
    expect(adminHref(" proj ", " Security " as never)).toBe("/admin?project=proj&section=security");
    expect(adminHref(" proj ", " Overview " as never)).toBe("/admin?project=proj");
    expect(projectPresentation(project(true) as never)).toEqual(projectPresentation(project(false) as never));
    expect(projectPresentation(project(false) as never)).toEqual({ tone: "Negative", icon: "Alert", label: "banned" });
    expect(shownProjects([project(true)] as never, " proj ", "")).toHaveLength(1);
    expect(projectCounts([project(true)] as never)).toEqual({ total: 1, active: 1, review: 0 });
    expect(networkName(" Base ")).toBe(networkName("base"));
    expect(networkName(" Odd ")).toBe("Odd");
  });

  it("still treats an unknown section as unknown", () => {
    expect(adminAddressOf("/admin?project=proj&section=%20Bogus%20")).toEqual(adminAddressOf("/admin?project=proj&section=bogus"));
  });
});
