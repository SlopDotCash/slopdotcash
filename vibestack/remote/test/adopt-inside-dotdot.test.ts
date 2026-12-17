import { describe, expect, it } from "vitest";
import { inside } from "../adopt.ts";
describe("inside", () => {
  it("counts a dotdot-named child folder as inside", () => {
    expect(inside("/home/u", "/home/u/..foo/keep")).toBe(true);
    expect(inside("/home/u", "/home/u/keep")).toBe(true);
    expect(inside("/home/u", "/home/u")).toBe(true);
  });
  it("still counts a real escape as outside", () => {
    expect(inside("/home/u", "/home/other")).toBe(false);
    expect(inside("/home/u", "/etc")).toBe(false);
  });
});
