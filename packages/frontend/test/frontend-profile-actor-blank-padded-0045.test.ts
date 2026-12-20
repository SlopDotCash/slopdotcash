// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

describe("profile login recorded blank or padded", () => {
  it("resolves a padded login to its trimmed actor with a usable avatar", () => {
    const actor = resolveProfileActor({
      login: " OctoCat ",
      actors: [{ id: " 42 ", login: " octocat ", avatarUrl: "  " }],
      people: [],
      member: null,
      journal: [],
    });
    expect(actor).toEqual({
      id: "42",
      login: "octocat",
      avatarUrl: "https://avatars.githubusercontent.com/octocat?size=160",
      url: "https://github.com/octocat",
      kind: "User",
    });
  });

  it("does not merge blank-id sources or resolve a blank login", () => {
    const actor = resolveProfileActor({
      login: "second",
      actors: [
        { id: "", login: "first" },
        { id: " ", login: "second" },
      ],
      people: [],
      member: null,
      journal: [],
    });
    expect(actor?.login).toBe("second");
    expect(resolveProfileActor({ login: "  ", actors: [{ id: "", login: "" }], people: [], member: null, journal: [] })).toBeUndefined();
  });
});
