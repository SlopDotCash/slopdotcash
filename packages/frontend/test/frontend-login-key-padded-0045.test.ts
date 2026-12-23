// spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"
import { describe, expect, it } from "vitest";
import { loginKey } from "../src/projections/standings.ts";
describe("login recorded padded", () => {
  it("still keys to the same account", () => {
    expect(loginKey("alice")).toBe("alice");
    expect(loginKey(" Alice ")).toBe("alice");
    expect(loginKey("ALICE")).toBe("alice");
    expect(loginKey("\talice\n")).toBe("alice");
    expect(loginKey(" Alice ")).toBe(loginKey("alice"));
  });
  it("still keys a blank login blank and leaves inner space alone", () => {
    expect(loginKey("")).toBe("");
    expect(loginKey("   ")).toBe("");
    expect(loginKey("al ice")).toBe("al ice");
  });
});
