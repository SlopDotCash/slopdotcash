// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

describe("profile login resolution", () => {
  it("a padded login still resolves to its member, with a usable avatar", () => {
    const actor = resolveProfileActor({
      login: " alice ",
      actors: [],
      people: [],
      member: { id: "1", login: "Alice", avatarUrl: "  " },
      journal: null,
    });
    expect(actor?.login).toBe("Alice");
    expect(actor?.url).toBe("https://github.com/Alice");
    expect(actor?.avatarUrl).toBe("https://avatars.githubusercontent.com/Alice?size=160");
  });
});
