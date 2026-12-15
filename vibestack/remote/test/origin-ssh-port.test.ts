import { describe, expect, it } from "vitest";
import { normalizeOrigin } from "../machine.ts";

describe("normalizeOrigin", () => {
  it("reads an ssh:// origin's port as how ssh reaches the host, not as part of the repository path", () => {
    expect(normalizeOrigin("ssh://git@github.com:2222/owner/repo.git")).toEqual({
      key: "github.com/owner/repo",
      https: "https://github.com/owner/repo",
    });
    expect(normalizeOrigin("ssh://git@[2001:db8::1]:2222/owner/repo.git")).toEqual({
      key: "[2001:db8::1]/owner/repo",
      https: "https://[2001:db8::1]/owner/repo",
    });
  });

  it("names the same repository for the portless, scp-like and https spellings", () => {
    const expected = { key: "github.com/owner/repo", https: "https://github.com/owner/repo" };
    expect(normalizeOrigin("ssh://git@github.com/owner/repo.git")).toEqual(expected);
    expect(normalizeOrigin("git@github.com:owner/repo.git")).toEqual(expected);
    expect(normalizeOrigin("https://github.com/owner/repo.git")).toEqual(expected);
    expect(normalizeOrigin("https://github.com:8443/owner/repo")).toEqual({
      key: "github.com:8443/owner/repo",
      https: "https://github.com:8443/owner/repo",
    });
    expect(normalizeOrigin("not a url")).toBeNull();
  });
});
