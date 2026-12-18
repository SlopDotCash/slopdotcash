import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

describe("profile actor avatar", () => {
  it("falls back to the GitHub avatar when the recorded avatar is blank", () => {
    const actor = resolveProfileActor({
      login: "alice",
      actors: [],
      people: [],
      member: { id: "1", login: "alice", avatarUrl: "   " },
      journal: null,
    });
    expect(actor?.avatarUrl).toBe("https://avatars.githubusercontent.com/alice?size=160");
  });

  it("keeps a recorded avatar, trimmed", () => {
    const actor = resolveProfileActor({
      login: "alice",
      actors: [],
      people: [],
      member: { id: "1", login: "alice", avatarUrl: " https://example.test/alice.png " },
      journal: null,
    });
    expect(actor?.avatarUrl).toBe("https://example.test/alice.png");
  });
});
