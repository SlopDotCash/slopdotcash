// spec/frontend/readyLabelForm.md, "The control starts off with the defaults when nothing is saved, saves only bounded settings while on, and keeps the owner's numbers when turned off"
import { describe, expect, it } from "vitest";
import { countOf } from "../src/screens/setup/update/readyLabel.ts";
describe("ready-label count leading zeros", () => {
  it("reads a count written with leading zeros", () => {
    expect(countOf("0000001")).toBe(1);
    expect(countOf(" 0000012 ")).toBe(12);
    expect(countOf("0000000")).toBe(0);
  });
  it("still reads an ordinary count as before", () => {
    expect(countOf("12")).toBe(12);
    expect(countOf("123456")).toBe(123456);
    expect(countOf("1234567")).toBe(0);
    expect(countOf("1.5")).toBe(0);
    expect(countOf("")).toBe(0);
  });
});
