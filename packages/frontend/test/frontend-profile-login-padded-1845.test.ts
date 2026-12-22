// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

const sources = (padded: boolean) => ({
  login: padded ? " Alice " : "alice",
  actors: [{ id: padded ? " 1 " : "1", login: padded ? " Alice " : "Alice", avatarUrl: padded ? " https://example.com/alice.png " : "https://example.com/alice.png" }],
  people: [],
  member: null,
  journal: [],
});

describe("profile login recording spelling", () => {
  it("resolves a padded profile login the same as an ordinary one", () => {
    expect(resolveProfileActor(sources(true))).toEqual(resolveProfileActor(sources(false)));
    const actor = resolveProfileActor(sources(false));
    expect(actor?.login).toBe("Alice");
    expect(actor?.url).toBe("https://github.com/Alice");
    expect(actor?.avatarUrl).toBe("https://example.com/alice.png");
  });

  it("still resolves an unknown login to no actor", () => {
    expect(resolveProfileActor({ ...sources(true), login: " nobody " })).toBeUndefined();
  });
});
