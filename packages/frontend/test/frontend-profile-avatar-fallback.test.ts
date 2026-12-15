// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

const actorWith = (avatarUrl: string | undefined) =>
  resolveProfileActor({
    login: "alice",
    actors: [{ id: "1", login: "alice", avatarUrl }],
    people: [],
    member: null,
    journal: [],
  });

describe("profile actor avatar", () => {
  it("falls back to the GitHub avatar when the source avatar is blank", () => {
    expect(actorWith("")?.avatarUrl).toBe("https://avatars.githubusercontent.com/alice?size=160");
    expect(actorWith("   ")?.avatarUrl).toBe("https://avatars.githubusercontent.com/alice?size=160");
    expect(actorWith(undefined)?.avatarUrl).toBe("https://avatars.githubusercontent.com/alice?size=160");
  });

  it("keeps a recorded avatar, trimmed", () => {
    expect(actorWith(" https://example.com/a.png ")?.avatarUrl).toBe("https://example.com/a.png");
  });
});
