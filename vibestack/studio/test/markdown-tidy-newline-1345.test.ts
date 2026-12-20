import { describe, expect, it } from "vitest";
import { textOf } from "../src/markdown.ts";

describe("textOf tidy ending", () => {
  it("ends a tidied text with one newline when it had none", () => {
    expect(textOf({ title: "T", body: "intro", stories: [], counter: 1 }, true)).toBe("# T\nintro\n");
  });

  it("still collapses trailing blank lines and leaves untidied text alone", () => {
    expect(textOf({ title: "T", body: "intro\n\n\n", stories: [], counter: 1 }, true)).toBe("# T\nintro\n");
    expect(textOf({ title: "T", body: "intro", stories: [], counter: 1 })).toBe("# T\nintro");
  });
});
