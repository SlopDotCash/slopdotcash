// spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"
import { describe, expect, it } from "vitest";
import { recordProjectHref } from "../src/screens/public/recordProjectLink.ts";

describe("recordProjectHref", () => {
  it("names the project when the id carries padding", () => {
    expect(recordProjectHref(undefined, " charter ")).toBe("/projects/charter");
  });

  it("still names an ordinary id as written", () => {
    expect(recordProjectHref(undefined, "charter")).toBe("/projects/charter");
  });
});
