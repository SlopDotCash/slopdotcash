// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";
describe("profile login and actor recorded padded", () => {
  it("still resolves to that actor, shown trimmed", () => {
    const actor = resolveProfileActor({
      login: " Alice ",
      actors: [{ id: " 1 ", login: " alice " }],
      people: [],
      member: null,
      journal: [],
    });
    expect(actor?.id).toBe("1");
    expect(actor?.login).toBe("alice");
    expect(actor?.url).toBe("https://github.com/alice");
    expect(actor?.avatarUrl).toBe("https://avatars.githubusercontent.com/alice?size=160");
    const member = resolveProfileActor({
      login: "\tBOB\n",
      actors: [],
      people: [],
      member: { id: " 2 ", login: " Bob " },
      journal: [],
    });
    expect(member?.login).toBe("Bob");
    expect(member?.url).toBe("https://github.com/Bob");
  });
  it("still resolves an ordinary login and nobody for an unknown one", () => {
    const sources = { actors: [{ id: "2", login: "bob" }], people: [], member: null, journal: [] };
    expect(resolveProfileActor({ login: "bob", ...sources })?.login).toBe("bob");
    expect(resolveProfileActor({ login: " carol ", ...sources })).toBeUndefined();
  });
});
