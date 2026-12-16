import { describe, expect, it } from "vitest";
import { Credentials } from "../src/testing/github/oauth.ts";
describe("github fake authorization spacing", () => {
  it("reads a token after repeated spaces or a tab", () => {
    const credentials = new Credentials({} as never);
    const token = credentials.user({ login: "octo" } as never);
    expect(credentials.authenticate(`Bearer  ${token}`)).toEqual({ credential: { kind: "user", account: { login: "octo" } } });
    expect(credentials.authenticate(`token\t${token}`)).toMatchObject({ credential: { kind: "user" } });
    expect(credentials.authenticate(`Bearer ${token}`)).toMatchObject({ credential: { kind: "user" } });
    expect(credentials.authenticate("Bearer")).toEqual({ refused: "Bad credentials" });
  });
});
