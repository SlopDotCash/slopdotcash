import { describe, expect, it } from "vitest";
import { withoutToken, withoutTokenFrom } from "../src/render/renderText.ts";
describe("empty token removal", () => {
  it("removing an empty token leaves the text instead of hanging", () => {
    expect(withoutToken("abc", "")).toBe("abc");
    expect(withoutTokenFrom("abc", "", 1)).toBe("bc");
    expect(withoutToken("aXbX", "X")).toBe("ab");
  });
});
