// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { projectHref } from "../src/screens/home/listing.ts";

describe("project card link", () => {
  it("keeps a project card link inside its own project path", () => {
    expect(projectHref({ slug: "../admin" })).toBe("/projects/..%2Fadmin");
    expect(projectHref({ slug: ".." })).toBe("/projects/%2E%2E");
    expect(projectHref({ slug: "a/b?x=1" })).toBe("/projects/a%2Fb%3Fx%3D1");
    expect(projectHref({ slug: "slopdotcash" })).toBe("/projects/slopdotcash");
  });
});
