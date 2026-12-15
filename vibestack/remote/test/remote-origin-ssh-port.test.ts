import { describe, expect, it } from "vitest";
import { normalizeOrigin } from "../machine.ts";

describe("normalizeOrigin", () => {
  it("does not read an ssh port as the first path segment", () => {
    expect(normalizeOrigin("ssh://git@GitHub.com:22/owner/repo.git")).toEqual({
      key: "github.com/owner/repo",
      https: "https://github.com/owner/repo",
    });
    expect(normalizeOrigin("git@github.com:owner/repo.git")?.key).toBe("github.com/owner/repo");
    expect(normalizeOrigin("https://github.com/owner/repo")?.key).toBe("github.com/owner/repo");
  });
});
