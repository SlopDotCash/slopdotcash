import { describe, expect, it } from "vitest";
import { scanSpec } from "../../scan.ts";
import { outlineOf } from "../src/markdown.ts";

describe("spec headings separated by a tab", () => {
  it("reads a tab-separated story and rule heading as headings, not prose", () => {
    const text = "# Spec\n\n##\tTabbed story\n\n###\tTabbed rule\n\nBody.\n\n## Spaced story\n";
    expect(scanSpec(text).map((line) => line.kind)).toContain("story");
    const outline = outlineOf("spec/x.md", text);
    expect(outline.stories.map((story) => story.title.trim())).toEqual(["Tabbed story", "Spaced story"]);
    expect(outline.stories[0]?.rules.map((rule) => rule.title.trim())).toEqual(["Tabbed rule"]);
  });

  it("still reads headings inside a fence as fenced text", () => {
    const text = "```quint\n##\tnot a heading\n```\n";
    expect(scanSpec(text).map((line) => line.kind)).toEqual(["open quint", "quint", "close", "prose"]);
  });
});
