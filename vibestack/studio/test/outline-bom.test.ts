import { describe, expect, it } from "vitest";
import { outlineOf } from "../src/markdown.ts";

describe("outlineOf", () => {
  it('reads a BOM-prefixed first story as a story (spec/index.md, "Story: Edit, then publish")', () => {
    const outline = outlineOf("spec/index.md", "\uFEFF## Story\n\nprose\n");
    expect(outline.stories.map((story) => story.title)).toEqual(["Story"]);
    expect(outline.body).toBe("");
  });
});
