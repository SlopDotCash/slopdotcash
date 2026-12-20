// spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"
import { describe, expect, it } from "vitest";
import { recordProjectHref } from "../src/screens/public/recordProjectLink.ts";

describe("record project link", () => {
  it("keeps a dot project id in its own path segment", () => {
    expect(recordProjectHref(undefined, "..")).toBe("/projects/%2E%2E");
    expect(recordProjectHref(undefined, ".")).toBe("/projects/%2E");
  });

  it("still encodes ordinary project ids as one segment", () => {
    expect(recordProjectHref(undefined, "a.b")).toBe("/projects/a.b");
    expect(recordProjectHref(undefined, "a/b")).toBe("/projects/a%2Fb");
  });
});
