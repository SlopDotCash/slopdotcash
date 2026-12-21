// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

const resolve = (avatarUrl: string) =>
  resolveProfileActor({ login: "ada", actors: [], people: [], member: { id: "U_ada", login: "ada", avatarUrl }, journal: [] });

describe("profile avatar", () => {
  it("falls back to the GitHub avatar when the stored avatar is blank", () => {
    expect(resolve("   ")?.avatarUrl).toBe("https://avatars.githubusercontent.com/ada?size=160");
    expect(resolve("")?.avatarUrl).toBe("https://avatars.githubusercontent.com/ada?size=160");
  });

  it("keeps a real avatar URL, trimmed of surrounding space", () => {
    expect(resolve(" https://example.com/ada.png ")?.avatarUrl).toBe("https://example.com/ada.png");
  });
});
