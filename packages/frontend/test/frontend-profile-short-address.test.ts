// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { githubIdOf, shortAddress } from "../src/screens/profiles/profile.ts";

describe("profile address and avatar id", () => {
  it("shortens only an address longer than the shown ends", () => {
    expect(shortAddress("0x1234567890abcdef")).toBe("0x12…cdef");
    expect(shortAddress("0x123456")).toBe("0x123456");
    expect(shortAddress("abcd")).toBe("abcd");
    expect(shortAddress("")).toBe("");
  });

  it("an avatar user id of zero is no id", () => {
    expect(githubIdOf({ id: "node", avatarUrl: "https://avatars.githubusercontent.com/u/12345?v=4" })).toBe("12345");
    expect(githubIdOf({ id: "node", avatarUrl: "https://avatars.githubusercontent.com/u/0?v=4" })).toBeUndefined();
    expect(githubIdOf({ id: "node", avatarUrl: "https://avatars.githubusercontent.com/u/0123?v=4" })).toBeUndefined();
  });
});
