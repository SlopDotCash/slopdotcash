import { describe, expect, it } from "vitest";
import { shown } from "../src/kernels/vectors.ts";
describe("shown regexp lastindex", () => {
  it("a regexp shown at a later match position does not collide with a fresh one", () => {
    const advanced = /x/gu;
    advanced.lastIndex = 3;
    expect(shown(advanced)).not.toBe(shown(/x/gu));
    expect(shown(/x/gu)).toBe(shown(/x/gu));
    expect(shown(/x/gu)).not.toBe(shown(/y/gu));
  });
});
