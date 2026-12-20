// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

describe("resolveProfileActor avatar", () => {
  it("falls back to the GitHub avatar when the recorded avatar is blank", () => {
    const actor = resolveProfileActor({
      login: "alice",
      actors: [],
      people: [],
      member: { id: "1", login: "alice", avatarUrl: "  " },
      journal: [],
    });
    expect(actor?.avatarUrl).toBe("https://avatars.githubusercontent.com/alice?size=160");
  });

  it("keeps a recorded avatar", () => {
    const actor = resolveProfileActor({
      login: "alice",
      actors: [],
      people: [],
      member: { id: "1", login: "alice", avatarUrl: "https://example.com/a.png" },
      journal: [],
    });
    expect(actor?.avatarUrl).toBe("https://example.com/a.png");
  });
});
