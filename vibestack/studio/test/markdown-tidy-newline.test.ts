import { describe, expect, it } from "vitest";
import { textOf } from "../src/markdown.ts";

const outline = (body: string) => ({
  title: "T", body: "", counter: 2,
  stories: [{ id: 1, title: "S", body, origin: "", rules: [] }],
}) as Parameters<typeof textOf>[0];

describe("textOf tidy", () => {
  it("tidied spec text ends with a newline even when its last body does not", () => {
    expect(textOf(outline("words"), true)).toBe("# T\n\n## S\nwords\n");
    expect(textOf(outline("words\n\n\n"), true)).toBe("# T\n\n## S\nwords\n");
    expect(textOf(outline("words"))).toBe("# T\n## S\nwords");
  });
});
