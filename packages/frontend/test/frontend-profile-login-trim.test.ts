// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

describe("profile actor login", () => {
  it("resolves a login spelled with surrounding whitespace", () => {
    const actor = resolveProfileActor({
      login: "  alice ",
      actors: [{ id: "1", login: " alice\t" }],
      people: [],
      member: null,
      journal: [],
    });
    expect(actor?.login).toBe("alice");
    expect(actor?.url).toBe("https://github.com/alice");
    expect(actor?.avatarUrl).toBe("https://avatars.githubusercontent.com/alice?size=160");
  });
});
