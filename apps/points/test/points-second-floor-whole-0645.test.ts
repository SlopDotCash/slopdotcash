//@ backend dafny
import { describe, expect, it } from "vitest";
import { secondFloor } from "../src/corrections/collect/months.ts";

describe("second floor", () => {
  it("floors a fractional instant to a whole second", () => {
    expect(secondFloor(1500.5)).toBe(1000);
    expect(secondFloor(1999)).toBe(1000);
    expect(secondFloor(2000)).toBe(2000);
    expect(secondFloor(0)).toBe(0);
  });
});
