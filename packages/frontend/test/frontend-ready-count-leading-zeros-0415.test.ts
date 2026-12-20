// spec/frontend/readyLabelForm.md, "The control starts off with the defaults when nothing is saved, saves only bounded settings while on, and keeps the owner's numbers when turned off"
import { describe, expect, it } from "vitest";
import { countOf } from "../src/screens/setup/update/readyLabel.ts";

describe("ready-label count written with leading zeros", () => {
  it("reads at its value", () => {
    expect(countOf("0000001")).toBe(1);
    expect(countOf(" 0000042 ")).toBe(42);
    expect(countOf("0000000")).toBe(0);
  });

  it("still refuses a count past the digit bound", () => {
    expect(countOf("1000000")).toBe(0);
    expect(countOf("1.5")).toBe(0);
  });
});
