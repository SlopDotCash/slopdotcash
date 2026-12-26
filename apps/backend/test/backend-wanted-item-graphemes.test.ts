import { describe, expect, it } from "vitest";
import { characterCount } from "../src/projects/wantedItems/text.ts";

describe("wanted item text characters", () => {
  it("counts graphemes, not code points", () => {
    expect(characterCount("E\u0301lan")).toBe(4);
    expect(characterCount("\u{1f468}\u200d\u{1f469}\u200d\u{1f467}")).toBe(1);
    expect(characterCount("\u{1f680}".repeat(61))).toBe(61);
    expect(characterCount("Document the CLI flags")).toBe(22);
  });
});
