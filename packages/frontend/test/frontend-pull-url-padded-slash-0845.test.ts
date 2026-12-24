import { describe, expect, it } from "vitest";
import { pullUrl } from "../src/screens/cards/text.ts";

describe("a repository recorded padded or with edge slashes", () => {
  it("still links its pull request", () => {
    expect(pullUrl(" owner/repo/ ", 12)).toBe("https://github.com/owner/repo/pull/12");
    expect(pullUrl("/owner/repo", 12)).toBe("https://github.com/owner/repo/pull/12");
    expect(pullUrl("owner/repo", 12)).toBe("https://github.com/owner/repo/pull/12");
  });
});
