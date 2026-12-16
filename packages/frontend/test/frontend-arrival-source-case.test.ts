import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";

describe("arrival source case", () => {
  it("records a source spelled with capitals", () => {
    expect(sourceOf("Twitter")).toBe("twitter");
    expect(sourceOf("twitter")).toBe("twitter");
    expect(sourceOf("bad_src")).toBeNull();
    expect(sourceOf(null)).toBeNull();
  });
});
