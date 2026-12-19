// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import { describe, expect, it } from "vitest";
import { loginPath } from "../src/platform/environment.ts";

describe("login path", () => {
  it("names a real return destination as before", () => {
    expect(loginPath("/projects/slop?tab=work")).toBe("/login?next=%2Fprojects%2Fslop%3Ftab%3Dwork");
    expect(loginPath("/")).toBe("/login");
  });

  it("sends a blank or padded destination to plain login or its trimmed self", () => {
    expect(loginPath("")).toBe("/login");
    expect(loginPath("   ")).toBe("/login");
    expect(loginPath(" /projects/slop ")).toBe("/login?next=%2Fprojects%2Fslop");
  });
});
