// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

describe("profile actor resolution", () => {
  it("resolves a padded login and falls back from a blank avatar", () => {
    const actor = resolveProfileActor({
      login: "  OctoCat ",
      actors: [{ id: "1", login: " octocat ", avatarUrl: "   " }],
      people: [],
      member: null,
      journal: null,
    });
    expect(actor?.login).toBe("octocat");
    expect(actor?.url).toBe("https://github.com/octocat");
    expect(actor?.avatarUrl).toBe("https://avatars.githubusercontent.com/octocat?size=160");
  });

  it("keeps a recorded avatar and resolves nobody for a blank login", () => {
    const actor = resolveProfileActor({
      login: "octocat",
      actors: [{ id: "1", login: "octocat", avatarUrl: " https://example.com/a.png " }],
      people: [],
      member: null,
      journal: null,
    });
    expect(actor?.avatarUrl).toBe("https://example.com/a.png");
    expect(resolveProfileActor({ login: "   ", actors: [{ id: "1", login: " " }], people: [], member: null, journal: null })).toBeUndefined();
  });
});
