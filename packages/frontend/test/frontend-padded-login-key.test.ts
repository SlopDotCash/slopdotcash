import { describe, expect, it } from "vitest";
import { loginKey } from "../src/projections/standings.ts";
describe("padded login key", () => {
  it("a login key reads through surrounding space", () => {
    expect(loginKey(" Alice ")).toBe("alice");
    expect(loginKey("Alice")).toBe("alice");
  });
});
