// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { Markdown, splitMarkdownBlocks } from "../src/page/text.tsx";

const blocks = (text: string) => splitMarkdownBlocks(text).map(({ block }) => block);

function preview(text: string): string {
  const host = document.createElement("div");
  const root = createRoot(host);
  flushSync(() => root.render(createElement(Markdown, { text, file: "spec/index.md" })));
  return host.innerHTML;
}

describe('Markdown preview (spec/outline.md, "Story: Shape the outline")', () => {
  it("does not swallow what follows a fence indented at the start of the input", () => {
    expect(blocks("    ~~~js\n\nAfter.")).toEqual(["    ~~~js", "After."]);
    const html = preview("    ~~~js\n\nAfter.");
    expect(html).toContain("After.");
    expect(html).not.toContain("<pre");
  });

  it("shows an indented marker between paragraphs instead of an empty code block", () => {
    const html = preview("Before.\n\n    ```\n\nAfter.");
    expect(html).toContain("```");
    expect(html).not.toContain("<pre");
  });

  it("keeps an indented delimiter at the end of an unclosed fence", () => {
    const html = preview("~~~js\ncode\n    ~~~");
    expect(html).toContain("code");
    expect(html).toContain("~~~");
  });

  it("only strips a closing fence of the same character and at least the opening length", () => {
    expect(preview("```quint\nval x = 1\n```")).not.toContain("```");
    expect(preview("````\ncode\n```")).toContain("```");
    expect(preview("~~~js\ncode\n```")).toContain("```");
  });

  it.each([0, 1, 2, 3])("opens and closes a fence indented %i spaces", (indent) => {
    const pad = " ".repeat(indent);
    expect(blocks(`Intro.\n\n${pad}\`\`\`js\nconst x = 1;\n${pad}\`\`\`\n\nAfter.`)).toEqual([
      "Intro.",
      `${pad}\`\`\`js\nconst x = 1;\n${pad}\`\`\``, 
      "After.",
    ]);
  });

  it("does not open a fence indented 4 spaces", () => {
    expect(blocks("Intro.\n\n    ```js\n\nParagraph stays prose.\n\n    ```\n\nAfter.")).toEqual([
      "Intro.",
      "    ```js",
      "Paragraph stays prose.",
      "    ```",
      "After.",
    ]);
  });

  it("does not close a fence indented 4 spaces", () => {
    expect(blocks("```js\nconst x = 1;\n    ```\n\nAfter.\n\n```\n\nTail.")).toEqual([
      "```js\nconst x = 1;\n    ```\n\nAfter.\n\n```",
      "Tail.",
    ]);
  });
});
