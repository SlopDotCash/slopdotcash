// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

const sources = (pad: (value: string) => string) => ({
  login: pad("Alice"),
  actors: [{ id: pad("1"), login: pad("Alice"), avatarUrl: pad("https://example.com/a.png") }],
  people: [],
  member: null,
  journal: null,
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("profile actor recording spelling", () => {
  it("resolves a padded login and actor the same as ordinary ones", () => {
    expect(resolveProfileActor(sources(padded))).toEqual(resolveProfileActor(sources(plain)));
    expect(resolveProfileActor(sources(plain))).toEqual({
      id: "1", login: "Alice", avatarUrl: "https://example.com/a.png", url: "https://github.com/Alice", kind: "User",
    });
    expect(resolveProfileActor({ ...sources(plain), login: " ALICE " } as never)?.login).toBe("Alice");
  });

  it("falls back from a blank avatar and does not resolve a stranger", () => {
    const blank = { login: "alice", actors: [{ id: "1", login: "Alice", avatarUrl: "   " }], people: [], member: null, journal: null } as never;
    expect(resolveProfileActor(blank)?.avatarUrl).toBe("https://avatars.githubusercontent.com/Alice?size=160");
    expect(resolveProfileActor({ ...sources(plain), login: " bob " } as never)).toBeUndefined();
  });
});
