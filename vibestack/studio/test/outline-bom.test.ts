import { describe, expect, it } from "vitest";
import { outlineOf, textOf } from "../src/markdown.ts";

describe("outlineOf", () => {
  it('reads a BOM-prefixed first story as a story and writes it back unchanged (spec/index.md, "Story: Edit, then publish")', () => {
    const text = "﻿## Story\n\nprose\n";
    const outline = outlineOf("spec/index.md", text);
    expect(outline.stories.map((story) => story.title)).toEqual(["Story"]);
    expect(outline.body.trim()).toBe("");
    expect(textOf(outline)).toBe(text);
  });

  it('reads a BOM-prefixed title as the title and writes it back unchanged (spec/index.md, "Story: Edit, then publish")', () => {
    const text = "﻿# Title\n\nintro\n\n## Story\n\nprose\n";
    const outline = outlineOf("spec/index.md", text);
    expect(outline.title).toBe("Title");
    expect(outline.stories.map((story) => story.title)).toEqual(["Story"]);
    expect(textOf(outline)).toBe(text);
    expect(textOf(outline, true)).toBe(text);
  });
});
