import { describe, expect, it } from "vitest";
import { outlineOf, trimmedHeadings } from "../src/markdown.ts";

describe('publish heading soundness (spec/outline.md, "Every story and rule needs a heading, unique where it is")', () => {
  it("trims story and rule headings read from disk so duplicates and blanks are seen as they key", () => {
    const outline = outlineOf("spec/x.md", "# T\n\n##  Pay\n\n###  Refund\n\n### Refund \n\n## Pay \n\n##   \n");
    const trimmed = trimmedHeadings(outline);
    expect(trimmed.stories.map((story) => story.title)).toEqual(["Pay", "Pay", ""]);
    expect(trimmed.stories[0].rules.map((rule) => rule.title)).toEqual(["Refund", "Refund"]);
    expect(outline.stories[0].title).toBe(" Pay");
  });

  it("leaves already trimmed headings as they are", () => {
    const outline = outlineOf("spec/x.md", "# T\n\n## Pay\n\n### Refund\n");
    const trimmed = trimmedHeadings(outline);
    expect(trimmed.stories.map((story) => story.title)).toEqual(["Pay"]);
    expect(trimmed.stories[0].rules.map((rule) => rule.title)).toEqual(["Refund"]);
  });
});
