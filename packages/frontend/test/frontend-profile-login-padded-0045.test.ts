// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";
const sources = (login: string, recorded: string) => {
  const actor = { id: "actor-1", login: recorded };
  return { login, actors: [actor], people: [actor], member: actor, journal: [actor] };
};
describe("profile login recorded padded", () => {
  it("still resolves to its actor", () => {
    const ordinary = resolveProfileActor(sources("alice", "alice"));
    expect(ordinary?.login).toBe("alice");
    expect(ordinary?.url).toBe("https://github.com/alice");
    expect(resolveProfileActor(sources(" Alice ", "alice"))).toEqual(ordinary);
    expect(resolveProfileActor(sources("alice", " Alice "))).toEqual(ordinary);
    expect(resolveProfileActor(sources("\talice\n", "ALICE"))).toEqual(ordinary);
  });
  it("still resolves an unknown or blank login to nobody", () => {
    expect(resolveProfileActor(sources(" mallory ", "alice"))).toBeUndefined();
    expect(resolveProfileActor(sources("   ", "alice"))).toBeUndefined();
  });
});
