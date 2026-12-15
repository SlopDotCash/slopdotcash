// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"
import { describe, expect, it } from "vitest";
import { isWebLink } from "../src/screens/admin/enforcement.ts";

describe("web link host", () => {
  it("a scheme with no host is not a web link", () => {
    expect(isWebLink("https://")).toBe(false);
    expect(isWebLink("https:///path")).toBe(false);
    expect(isWebLink("https://exam ple.com")).toBe(false);
  });
  it("a real web link still counts", () => {
    expect(isWebLink("https://example.com/appeal")).toBe(true);
    expect(isWebLink("http://example.com")).toBe(true);
    expect(isWebLink("javascript:alert(1)")).toBe(false);
  });
});
