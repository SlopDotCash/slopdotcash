// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";

describe("sourceOf letter case", () => {
  it("records an arrival source spelled with capitals, lowered", () => {
    expect(sourceOf("Twitter")).toBe("twitter");
    expect(sourceOf("ProductHunt")).toBe("producthunt");
  });
  it("keeps lowercase and invalid sources unchanged", () => {
    expect(sourceOf("twitter")).toBe("twitter");
    expect(sourceOf("bad source!")).toBeNull();
    expect(sourceOf(null)).toBeNull();
  });
});
