import { describe, expect, it } from "vitest";
import { recordProjectHref } from "../src/screens/public/recordProjectLink.ts";
describe("blank record project", () => {
  it("a blank record project names the projects index", () => {
    expect(recordProjectHref(undefined, "")).toBe("/projects");
    expect(recordProjectHref(undefined, "  ")).toBe("/projects");
    expect(recordProjectHref(undefined, " abc ")).toBe("/projects/abc");
  });
});
