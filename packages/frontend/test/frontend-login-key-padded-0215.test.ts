// spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"
import { describe, expect, it } from "vitest";
import { loginKey } from "../src/projections/standings.ts";
describe("login recorded padded", () => {
  it("still keys as its login", () => {
    expect(loginKey(" Alice ")).toBe("alice");
    expect(loginKey(" Alice ")).toBe(loginKey("ALICE"));
    expect(loginKey("\tbob\n")).toBe("bob");
  });
  it("still keys a different or blank login differently", () => {
    expect(loginKey(" alice2 ")).not.toBe("alice");
    expect(loginKey("   ")).toBe("");
  });
});
