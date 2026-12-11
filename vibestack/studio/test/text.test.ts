import { describe, expect, it } from "vitest";
import { splitMarkdownBlocks } from "../src/page/text.tsx";

const blocks = (text: string) => splitMarkdownBlocks(text).map(({ block }) => block);

describe("splitMarkdownBlocks", () => {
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
