// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { githubIdOf } from "../src/screens/profiles/profile.ts";

const actor = (avatarUrl: string) => ({ id: "actor-1", avatarUrl });

describe("github id from an avatar url", () => {
  it("reads a canonical id", () => {
    expect(githubIdOf(actor("https://avatars.githubusercontent.com/u/123"))).toBe("123");
    expect(githubIdOf(actor("https://avatars.githubusercontent.com/u/123?v=4"))).toBe("123");
  });

  it("rejects zero and zero-padded ids, as the id path does", () => {
    expect(githubIdOf(actor("https://avatars.githubusercontent.com/u/0"))).toBeUndefined();
    expect(githubIdOf(actor("https://avatars.githubusercontent.com/u/0?v=4"))).toBeUndefined();
    expect(githubIdOf(actor("https://avatars.githubusercontent.com/u/00123"))).toBeUndefined();
  });
});
