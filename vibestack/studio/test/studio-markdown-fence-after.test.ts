import { describe, expect, it } from "vitest";
import { splitMarkdownBlocks } from "../src/page/text.tsx";

describe("splitMarkdownBlocks", () => {
  it("prose right after a closing fence is its own block", () => {
    expect(splitMarkdownBlocks("```\ncode\n```\nAfter").map((b) => b.block)).toEqual(["```\ncode\n```", "After"]);
    expect(splitMarkdownBlocks("```\na\n\nb\n```").map((b) => b.block)).toEqual(["```\na\n\nb\n```"]);
    expect(splitMarkdownBlocks("one\n\ntwo").map((b) => b.block)).toEqual(["one", "two"]);
  });
});
