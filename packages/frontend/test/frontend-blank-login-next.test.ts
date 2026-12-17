import { describe, expect, it } from "vitest";
import { loginPath } from "../src/platform/environment.ts";
describe("blank login next", () => {
  it("a blank login destination carries no next parameter", () => {
    expect(loginPath("")).toBe("/login");
    expect(loginPath("  ")).toBe("/login");
    expect(loginPath("/")).toBe("/login");
    expect(loginPath("/projects")).toBe("/login?next=%2Fprojects");
  });
});
