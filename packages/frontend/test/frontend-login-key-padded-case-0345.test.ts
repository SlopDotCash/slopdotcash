// spec/points/seasons.md, "The model and client table counts the season's pull requests of counted projects with the merge-rate rules and credits merged Points to the declared models and clients"
import { describe, expect, it } from "vitest";
import { loginKey } from "../src/projections/standings.ts";

describe("login recorded padded or in another case", () => {
  it("keys the same as its canonical login", () => {
    expect(loginKey(" Owner ")).toBe(loginKey("owner"));
    expect(loginKey("SOME-USER")).toBe("some-user");
  });
});
