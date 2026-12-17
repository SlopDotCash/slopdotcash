import { describe, expect, it } from "vitest";
import { upperDay } from "../src/window/days.ts";
describe("negative window day", () => {
  it("a negative or unreadable time names day zero", () => {
    expect(upperDay(-86400000)).toBe(0);
    expect(upperDay(Number.NaN)).toBe(0);
    expect(upperDay(0)).toBe(0);
    expect(upperDay(1)).toBe(1);
    expect(upperDay(86400000)).toBe(1);
  });
});
