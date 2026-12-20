import { describe, expect, it } from "vitest";
import { countOf } from "../src/screens/setup/update/readyLabel.ts";

describe("ready-label count", () => {
  it("reads a count padded with leading zeros by its value", () => {
    expect(countOf("0000001")).toBe(1);
    expect(countOf("0000000")).toBe(0);
    expect(countOf(" 00042 ")).toBe(42);
  });

  it("still refuses a genuinely seven-digit count", () => {
    expect(countOf("1000000")).toBe(0);
    expect(countOf("999999")).toBe(999999);
    expect(countOf("oops")).toBe(0);
  });
});
