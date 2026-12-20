// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"
import { describe, expect, it } from "vitest";
import { isWebLink } from "../src/screens/admin/enforcement.ts";

describe("bare web scheme with no host", () => {
  it("is not a web link", () => {
    expect(isWebLink("https://")).toBe(false);
    expect(isWebLink("https://?case=1")).toBe(false);
    expect(isWebLink("https:///path")).toBe(false);
    expect(isWebLink("https:// example.com")).toBe(false);
  });

  it("still accepts a link with a host", () => {
    expect(isWebLink("https://example.com/path")).toBe(true);
    expect(isWebLink("http://example.com")).toBe(true);
  });
});
