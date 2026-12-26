// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

const resolve = (avatarUrl: string | undefined) =>
  resolveProfileActor({
    login: "alice",
    actors: [],
    people: [],
    member: { id: "1", login: "alice", avatarUrl },
    journal: null,
  });

describe("profile actor avatar", () => {
  it("falls back to the GitHub avatar when the recorded avatar is blank", () => {
    for (const avatarUrl of ["", "   ", undefined]) {
      expect(resolve(avatarUrl)?.avatarUrl).toBe("https://avatars.githubusercontent.com/alice?size=160");
    }
  });

  it("trims a padded recorded avatar", () => {
    expect(resolve("  https://example.com/a.png  ")?.avatarUrl).toBe("https://example.com/a.png");
  });
});
