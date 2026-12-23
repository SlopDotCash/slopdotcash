// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";

describe("arrival source recording spelling", () => {
  it("names a padded arrival source the same as an ordinary one", () => {
    expect(sourceOf(" Product_Hunt ")).toBe("product-hunt");
    expect(sourceOf("HACKER NEWS")).toBe("hacker-news");
    expect(sourceOf(" Twitter ")).toBe("twitter");
  });

  it("still names an ordinary arrival source as before", () => {
    expect(sourceOf("product-hunt")).toBe("product-hunt");
    expect(sourceOf("")).toBeNull();
    expect(sourceOf(null)).toBeNull();
    expect(sourceOf("not a source!")).toBeNull();
  });
});
