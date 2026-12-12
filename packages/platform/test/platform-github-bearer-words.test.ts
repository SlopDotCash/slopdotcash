// spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"
import { describe, expect, it } from "vitest";
import { Credentials, appFromJwt, signAppJwt } from "../src/testing/github/oauth.ts";
import { GitHubWorld } from "../src/testing/github/world.ts";

describe("fake GitHub credential parsing", () => {
  it("refuses a bearer credential carrying extra words", () => {
    const world = new GitHubWorld(() => Date.parse("2026-01-01T00:00:00Z"));
    const credentials = new Credentials(world);
    const token = credentials.user(world.addUser({ id: 1, login: "octo" }));
    expect(credentials.authenticate(`Bearer ${token}`)).toMatchObject({ credential: { kind: "user" } });
    expect(credentials.authenticate(`Bearer ${token} extra`)).toEqual({ refused: "Bad credentials" });
  });

  it("refuses an app JWT with a fourth segment", () => {
    const world = new GitHubWorld(() => Date.parse("2026-01-01T00:00:00Z"));
    const app = world.addApp({ id: "42", slug: "demo", botId: 2 });
    const jwt = signAppJwt(app, { issuedAt: 1_767_225_540, expiresAt: 1_767_225_900 });
    expect(appFromJwt(world, jwt)).toBe(app);
    expect(appFromJwt(world, `${jwt}.extra`)).toBe("A JSON web token could not be decoded");
  });
});
