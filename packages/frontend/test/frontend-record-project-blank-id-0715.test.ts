import { describe, expect, it } from "vitest";
import { recordProjectHref } from "../src/screens/public/recordProjectLink.ts";

describe("record project link", () => {
  it("links a known or unchecked project by its trimmed id", () => {
    expect(recordProjectHref(undefined, "alpha")).toBe("/projects/alpha");
    expect(recordProjectHref(undefined, " alpha ")).toBe("/projects/alpha");
  });

  it("links a blank project id to the cycle list", () => {
    expect(recordProjectHref(undefined, "")).toBe("/cycles");
    expect(recordProjectHref(undefined, "   ")).toBe("/cycles");
  });
});
