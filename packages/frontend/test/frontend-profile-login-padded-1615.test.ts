import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";

const sources = (login: string, actorLogin: string) => ({
  login,
  actors: [{ id: "1", login: actorLogin }],
  people: [],
  member: null,
  journal: [{ id: "1", login: actorLogin }],
});

describe("a profile login recorded with padding", () => {
  it("still resolves to its actor exactly as the trimmed spelling", () => {
    const plain = resolveProfileActor(sources("gondal", "Gondal"));
    expect(plain).toBeDefined();
    expect(resolveProfileActor(sources(" gondal ", "Gondal"))).toEqual(plain);
    expect(resolveProfileActor(sources("gondal", " Gondal "))).toEqual(plain);
    expect(plain?.url).toBe("https://github.com/Gondal");
  });
  it("still resolves nobody for an unknown login", () => {
    expect(resolveProfileActor(sources("nobody", "Gondal"))).toBeUndefined();
  });
});
