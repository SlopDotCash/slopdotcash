// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";

describe("arrival source recorded padded or in another case", () => {
  it("remembers one source under one spelling", () => {
    expect(sourceOf(" Product-Hunt ")).toBe("product-hunt");
    expect(sourceOf("NEWSLETTER")).toBe("newsletter");
  });

  it("still refuses a blank or unusable source", () => {
    expect(sourceOf("  ")).toBeNull();
    expect(sourceOf("not a source!")).toBeNull();
    expect(sourceOf(null)).toBeNull();
    expect(sourceOf(undefined)).toBeNull();
  });
});
