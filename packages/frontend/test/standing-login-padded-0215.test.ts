// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { loginKey } from "../src/projections/standings.ts";

describe("standing login padding", () => {
  it("keys a padded login to the same actor as an ordinary one", () => {
    expect(loginKey(" Alice ")).toBe(loginKey("alice"));
    expect(loginKey("ALICE")).toBe("alice");
  });

  it("still keys different logins apart", () => {
    expect(loginKey("alice")).not.toBe(loginKey("bob"));
  });
});
