// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { githubIdOf } from "../src/screens/profiles/profile.ts";
const avatar = (id: string) => `https://avatars.githubusercontent.com/u/${id}?v=4`;
describe("profile avatar GitHub id", () => {
  it("resolves no account from a padded or zero avatar id", () => {
    expect(githubIdOf({ id: "", avatarUrl: avatar("00123") })).toBeUndefined();
    expect(githubIdOf({ id: "", avatarUrl: avatar("0") })).toBeUndefined();
  });
  it("still resolves an ordinary avatar id as before", () => {
    expect(githubIdOf({ id: "", avatarUrl: avatar("123") })).toBe("123");
    expect(githubIdOf({ id: "456", avatarUrl: avatar("123") })).toBe("456");
  });
});
