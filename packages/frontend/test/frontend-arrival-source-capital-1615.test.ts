import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";

describe("an arrival source recorded in another case", () => {
  it("still notes the source exactly as the lowercase spelling", () => {
    expect(sourceOf("Twitter")).toBe("twitter");
    expect(sourceOf("Product_Hunt")).toBe("product-hunt");
    expect(sourceOf(" hacker news ")).toBe("hacker-news");
    expect(sourceOf("twitter")).toBe("twitter");
  });
  it("still notes nothing for a source outside the shape", () => {
    expect(sourceOf("bad src!")).toBeNull();
    expect(sourceOf("")).toBeNull();
    expect(sourceOf(null)).toBeNull();
    expect(sourceOf(undefined)).toBeNull();
  });
});
