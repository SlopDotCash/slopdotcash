// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { chainOf, networkName, projectCounts, projectPresentation, shownProjects } from "../src/screens/admin/projects.ts";

const project = (pad: (value: string) => string, status = "active", state = "clear") => ({
  id: pad("demo"),
  status: pad(status),
  enforcement: { state: pad(state), decisionRequired: false },
  manifest: { name: pad("Demo"), repositories: [{ id: pad("Owner/Repo") }] },
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("project recording spelling", () => {
  it("reads a padded or capitalised project the same as an ordinary one", () => {
    expect(projectPresentation(project(padded))).toEqual(projectPresentation(project(plain)));
    expect(projectPresentation(project(plain))).toEqual({ tone: "Positive", icon: "Check", label: "active" });
    expect(projectPresentation(project((value) => ` ${value.toUpperCase()} `, "active", "banned")))
      .toEqual({ tone: "Negative", icon: "Alert", label: "banned" });
    expect(projectPresentation(project(padded, "held"))).toEqual({ tone: "Caution", icon: "Pause", label: "held" });
    expect(projectPresentation(project(padded, "active", "weird"))).toEqual({ tone: "Caution", icon: "Alert", label: "weird" });
  });

  it("lists and counts a padded project the same as an ordinary one", () => {
    const projects = [project(padded), project(plain, "held")] as never[];
    expect(shownProjects(projects, " demo ", "").map((entry) => entry.id.trim())).toEqual(["demo", "demo"]);
    expect(shownProjects([project(padded)] as never[], null, " owner/repo ")).toHaveLength(1);
    expect(shownProjects([project(padded)] as never[], "   ", "demo")).toHaveLength(1);
    expect(projectCounts([project(padded), project((value) => ` ${value.toUpperCase()} `), project(plain, "held")] as never[]))
      .toEqual({ total: 3, active: 2, review: 0 });
  });

  it("names a padded or capitalised network the same as an ordinary one", () => {
    expect(chainOf(" Base ")).toBe(chainOf("base"));
    expect(networkName(" BASE ")).toBe(networkName("base"));
    expect(chainOf(" nope ")).toBeUndefined();
    expect(networkName(" Foo ")).toBe("Foo");
  });
});
