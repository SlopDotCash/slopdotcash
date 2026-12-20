// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { githubIdOf } from "../src/screens/profiles/profile.ts";

describe("githubIdOf leading zeros", () => {
  it("canonicalises a numeric id and an avatar id", () => {
    expect(githubIdOf({ id: "00123", avatarUrl: "" })).toBe("123");
    expect(githubIdOf({ id: "u-x", avatarUrl: "https://avatars.githubusercontent.com/u/00456?size=96" })).toBe("456");
    expect(githubIdOf({ id: "789", avatarUrl: "" })).toBe("789");
  });

  it("treats an all-zero id as no id", () => {
    expect(githubIdOf({ id: "0", avatarUrl: "https://avatars.githubusercontent.com/u/0?size=96" })).toBeUndefined();
  });
});
