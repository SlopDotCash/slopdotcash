// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { type AdminProject, adminAddressOf, adminHref, networkName, projectCounts, projectPresentation, shownProjects } from "../src/screens/admin/projects.ts";

const project = (id: string, status: string, state = "clear") =>
  ({ id, status, enforcement: { state, decisionRequired: false }, manifest: { name: id, repositories: [{ id: `octo/${id}` }] } }) as unknown as AdminProject;

describe("admin project, section or status recorded blank or padded", () => {
  it("trims the address and href selection and drops a blank one", () => {
    expect(adminAddressOf("/admin?project=%20engine%20&section=%20settings%20")).toEqual({ project: "engine", view: "AdminSettings" });
    expect(adminAddressOf("/admin?project=%20%20&section=%20")).toEqual({ project: null, view: "AdminOverview" });
    expect(adminHref(" engine ", "settings")).toBe("/admin?project=engine&section=settings");
    expect(adminHref("  ")).toBe("/admin");
  });

  it("reads a padded status, selection and network, and names a blank one", () => {
    const projects = [project("engine", " active "), project("forge", "  ")];
    expect(projectPresentation(projects[0] as AdminProject)).toEqual({ tone: "Positive", icon: "Check", label: "active" });
    expect(projectPresentation(projects[1] as AdminProject).label).toBe("Unknown status");
    expect(shownProjects(projects, " engine ", "").map((entry) => entry.id)).toEqual(["engine"]);
    expect(projectCounts(projects).active).toBe(1);
    expect(networkName(" base ")).toBe("Base");
    expect(networkName("  ")).toBe("Unknown network");
    expect(networkName(" custom ")).toBe("custom");
  });
});
