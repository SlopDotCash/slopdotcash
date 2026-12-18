// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

describe("resolveProfileActor", () => {
  it("a blank avatar falls back to the generated avatar and a padded one is trimmed", () => {
    const blank = resolveProfileActor({
      login: " OctoCat ",
      actors: [],
      people: [],
      member: { id: "1", login: "octocat", avatarUrl: "  " },
      journal: null,
    });
    expect(blank?.avatarUrl).toBe("https://avatars.githubusercontent.com/octocat?size=160");
    expect(blank?.url).toBe("https://github.com/octocat");
    const padded = resolveProfileActor({
      login: "octocat",
      actors: [],
      people: [],
      member: { id: "1", login: " octocat ", avatarUrl: " https://example.com/a.png " },
      journal: null,
    });
    expect(padded?.login).toBe("octocat");
    expect(padded?.avatarUrl).toBe("https://example.com/a.png");
  });
});
