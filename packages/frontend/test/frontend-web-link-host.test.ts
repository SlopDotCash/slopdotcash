// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"
import { describe, expect, it } from "vitest";
import { isWebLink } from "../src/screens/admin/enforcement.ts";

describe("enforcement references", () => {
  it("links only a web address with a host and no credentials", () => {
    expect(isWebLink("https://")).toBe(false);
    expect(isWebLink("https://user@example.com")).toBe(false);
    expect(isWebLink("https://exa mple.com")).toBe(false);
    expect(isWebLink("https://example.com/path")).toBe(true);
  });
});
