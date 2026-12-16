import { describe, expect, it } from "vitest";
import { cssEscape } from "../src/page/studio.ts";

describe("cssEscape", () => {
  it("escapes control characters in the fallback path", () => {
    expect(cssEscape("a\nb")).toBe("a\\a b");
    expect(cssEscape('a"b')).toBe('a\\"b');
    expect(cssEscape("plain-id")).toBe("plain-id");
  });
});
