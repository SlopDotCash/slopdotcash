// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";
describe("arrival source recording spelling", () => {
  it("remembers a padded source the same as an ordinary one", () => {
    expect(sourceOf(" Twitter ")).toBe("twitter");
    expect(sourceOf("Product_Hunt")).toBe("product-hunt");
    expect(sourceOf("  ")).toBeNull();
    expect(sourceOf("bad!")).toBeNull();
  });
  it("still remembers an ordinary source as before", () => {
    expect(sourceOf("twitter")).toBe("twitter");
    expect(sourceOf("product-hunt")).toBe("product-hunt");
    expect(sourceOf(null)).toBeNull();
    expect(sourceOf(undefined)).toBeNull();
  });
});
