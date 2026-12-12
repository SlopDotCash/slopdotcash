import { describe, expect, it } from "vitest";
import { parseSpec } from "../../parse.ts";
import { headingOf, scanSpec } from "../../scan.ts";
import { outlineOf } from "../../studio/src/markdown.ts";

describe("spec headings", () => {
  it("reads every ATX heading form a Markdown viewer reads, and no other line as a heading", () => {
    const lines = [
      "## Story",
      " ## Indented story",
      "   ### Indented rule ##",
      "##\tTabbed story",
      "###\tTabbed rule #",
      "## Closed story ##",
      "## C# notes",
      "## Story #tag",
      "##",
      "###",
      "    ## Code block",
      "##Story",
      "#### Subsection",
      "> ## Quoted",
      "```",
      "## Fenced",
      "```",
    ];
    expect(scanSpec(lines.join("\n")).map((line) => line.kind)).toEqual([
      "story", "story", "rule", "story", "rule", "story", "story", "story", "story", "rule",
      "prose", "prose", "prose", "prose", "open", "fenced", "close",
    ]);
    expect(lines.map((line) => headingOf(line)?.title)).toEqual([
      "Story", "Indented story", "Indented rule", "Tabbed story", "Tabbed rule", "Closed story",
      "C# notes", "Story #tag", "", "", undefined, undefined, "Subsection", undefined, undefined,
      "Fenced", undefined,
    ]);
    expect(headingOf(" # Title ##")).toEqual({ level: 1, title: "Title" });
  });

  it("keys a story and rule written in those forms by the titles a viewer shows", () => {
    const text = [
      " # Orders ##",
      "",
      "  ## Story: Place an order ##",
      "",
      "###\tAn order is placed once #",
      "",
      "```quint",
      "pure val placed = true",
      "```",
      "",
    ].join("\n");
    const spec = parseSpec(".", "spec/orders.md", text);
    expect(spec.stories.map((story) => story.title)).toEqual(["Story: Place an order"]);
    expect(spec.rules.map((rule) => rule.key)).toEqual(["Story: Place an order / An order is placed once"]);
    const outline = outlineOf("spec/orders.md", text);
    expect(outline.title).toBe("Orders");
    expect(outline.stories.map((story) => [story.title, story.rules.map((rule) => rule.title)])).toEqual([
      ["Story: Place an order", ["An order is placed once"]],
    ]);
  });
});
