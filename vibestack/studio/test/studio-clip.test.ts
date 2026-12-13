import { describe, expect, it } from "vitest";
import { clip } from "../src/page/studio.ts";

describe("clip", () => {
  it('never returns more characters than the maximum asked for (spec/index.md, "Story: Preview the app")', () => {
    expect(clip("abcdef", 0)).toBe("");
    expect(clip("abcdef", -1)).toBe("");
    expect(clip("abcdef", 1)).toBe("…");
    expect(clip("abcdef", 3)).toBe("ab…");
    expect(clip("abcdef", 10)).toBe("abcdef");
  });
});
