// spec/frontend/views.md, "Story: Read a contributor's profile"
import { describe, expect, it } from "vitest";
import { wantedLogin } from "../src/screens/profiles/ProfilePoints.tsx";
describe("profile login", () => {
  it("a padded profile login still finds its member", () => {
    expect(wantedLogin(" Alice ")).toBe("alice");
    expect(wantedLogin("ALICE")).toBe("alice");
  });
  it("a blank profile login names nobody", () => {
    expect(wantedLogin("   ")).toBe("");
    expect(wantedLogin("")).toBe("");
  });
});
