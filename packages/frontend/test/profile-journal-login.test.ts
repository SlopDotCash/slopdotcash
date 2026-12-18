// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

describe("profile actor source", () => {
  it("shows the journal login when the same actor was listed earlier under an old login", () => {
    const actor = resolveProfileActor({
      login: "new-login",
      actors: [],
      people: [{ id: "U_1", login: "old-login" }],
      member: null,
      journal: [{ id: "U_1", login: "new-login" }],
    });
    expect(actor?.login).toBe("new-login");
    expect(actor?.url).toBe("https://github.com/new-login");
  });
});
