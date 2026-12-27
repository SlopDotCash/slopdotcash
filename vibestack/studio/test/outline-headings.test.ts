import { describe, expect, it, vi } from "vitest";
import { outlineOf, trimmedHeadings } from "../src/markdown.ts";
import { S, publish } from "../src/page/studio.ts";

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

  it("refuses the overwrite retry when the current draft heading is blank", async () => {
    const file = "spec/x.md";
    const orig = "# T\n\n## Pay\n";
    const outline = outlineOf(file, "# T\n\n##   \n");
    S.specs = [{ file, base: "stale", orig, was: outlineOf(file, orig), outline, deleted: false }];
    S.publishing = false;
    S.overwrite = [file];
    const fetchStub = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
    vi.stubGlobal("fetch", fetchStub);
    try {
      await publish(true);
      expect(fetchStub).not.toHaveBeenCalled();
      expect(S.toast?.text).toContain(file);
    } finally {
      vi.unstubAllGlobals();
      S.specs = [];
      S.overwrite = [];
    }
  });
});
