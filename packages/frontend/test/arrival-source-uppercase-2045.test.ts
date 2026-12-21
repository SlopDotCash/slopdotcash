// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";

describe("arrival source", () => {
  it("records a capitalised or padded source under its lowercase name", () => {
    expect(sourceOf("Twitter")).toBe("twitter");
    expect(sourceOf(" Product-Hunt ")).toBe("product-hunt");
  });

  it("still refuses a malformed source and reads an ordinary one", () => {
    expect(sourceOf("bad source!")).toBeNull();
    expect(sourceOf("")).toBeNull();
    expect(sourceOf(null)).toBeNull();
    expect(sourceOf("github")).toBe("github");
  });
});
