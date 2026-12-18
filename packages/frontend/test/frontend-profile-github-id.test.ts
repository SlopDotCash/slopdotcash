// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { githubIdOf } from "../src/screens/profiles/profile.ts";

describe("profile github id", () => {
  it("reads a canonical id from the avatar url", () => {
    expect(githubIdOf({ id: "", avatarUrl: "https://avatars.githubusercontent.com/u/123?size=160" })).toBe("123");
    expect(githubIdOf({ id: "456", avatarUrl: "" })).toBe("456");
  });

  it("refuses a zero or leading-zero id from the avatar url, like the other paths", () => {
    expect(githubIdOf({ id: "", avatarUrl: "https://avatars.githubusercontent.com/u/0?size=160" })).toBeUndefined();
    expect(githubIdOf({ id: "", avatarUrl: "https://avatars.githubusercontent.com/u/00123" })).toBeUndefined();
  });
});
