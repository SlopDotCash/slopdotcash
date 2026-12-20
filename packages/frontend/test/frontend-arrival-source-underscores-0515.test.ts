// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";

describe("arrival source written with underscores", () => {
  it("remembers it under its hyphen spelling", () => {
    expect(sourceOf("product_hunt")).toBe("product-hunt");
    expect(sourceOf("hacker_news")).toBe("hacker-news");
    expect(sourceOf("newsletter")).toBe("newsletter");
  });
  it("still refuses an unusable source", () => {
    expect(sourceOf("not a source!")).toBeNull();
    expect(sourceOf(null)).toBeNull();
    expect(sourceOf(undefined)).toBeNull();
  });
});
