// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";

describe("arrival source", () => {
  it("reads a source tag in either case, padded or not", () => {
    expect(sourceOf("twitter")).toBe("twitter");
    expect(sourceOf("Twitter")).toBe("twitter");
    expect(sourceOf(" Product-Hunt ")).toBe("product-hunt");
  });

  it("still drops a tag no arrival record accepts", () => {
    expect(sourceOf("")).toBeNull();
    expect(sourceOf("not a tag")).toBeNull();
    expect(sourceOf("-twitter")).toBeNull();
    expect(sourceOf(null)).toBeNull();
    expect(sourceOf(undefined)).toBeNull();
  });
});
