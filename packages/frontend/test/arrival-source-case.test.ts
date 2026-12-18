// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { sourceOf } from "../src/platform/arrivalSource.ts";

describe("sourceOf", () => {
  it("an arrival source with capitals or surrounding space reads as its canonical spelling", () => {
    expect(sourceOf("Twitter")).toBe("twitter");
    expect(sourceOf(" NEWS-LETTER ")).toBe("news-letter");
    expect(sourceOf("twitter")).toBe("twitter");
    expect(sourceOf("bad source")).toBeNull();
    expect(sourceOf("")).toBeNull();
    expect(sourceOf(null)).toBeNull();
  });
});
