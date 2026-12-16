import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";
describe("blank avatar url", () => {
  it("a blank avatar url falls back to the github avatar", () => {
    const actor = (avatarUrl: string) => resolveProfileActor({ login: "octo", actors: [{ id: "1", login: "octo", avatarUrl }], people: [], member: null, journal: [] });
    expect(actor("")?.avatarUrl).toBe("https://avatars.githubusercontent.com/octo?size=160");
    expect(actor("https://example.com/a.png")?.avatarUrl).toBe("https://example.com/a.png");
  });
});
