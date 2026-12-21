// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

describe("profile login padding", () => {
  it("resolves a padded login to the actor carrying it", () => {
    const actor = resolveProfileActor({
      login: " Alice ",
      actors: [{ id: " 1 ", login: " alice " }],
      people: [],
      member: null,
      journal: [],
    });
    expect(actor?.login).toBe("alice");
    expect(actor?.url).toBe("https://github.com/alice");
  });

  it("still resolves an ordinary login and none for an unknown one", () => {
    const sources = { actors: [{ id: "2", login: "bob" }], people: [], member: null, journal: [] };
    expect(resolveProfileActor({ login: "bob", ...sources })?.login).toBe("bob");
    expect(resolveProfileActor({ login: "carol", ...sources })).toBeUndefined();
  });
});
