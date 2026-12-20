// spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"
import { describe, expect, it } from "vitest";
import { loginKey } from "../src/projections/standings.ts";

describe("standings login key", () => {
  it("keys a padded login as the same account", () => {
    expect(loginKey("  OctoCat ")).toBe("octocat");
    expect(loginKey("\tOctoCat\n")).toBe("octocat");
  });

  it("still keys an ordinary login by its lowercase form", () => {
    expect(loginKey("OctoCat")).toBe("octocat");
  });
});
