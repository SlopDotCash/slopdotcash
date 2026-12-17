import { describe, expect, it } from "vitest";
import { linesWithTerminators, myersCounts } from "../src/value/proofs/counts.ts";
describe("cr line terminator", () => {
  it("a carriage return alone ends a line", () => {
    expect(linesWithTerminators("a\rb\r")).toEqual(["a\r", "b\r"]);
    expect(linesWithTerminators("a\r\nb\n")).toEqual(["a\r\n", "b\n"]);
    expect(myersCounts("a\rb\r", "a\rc\r")).toEqual({ complete: true, additions: 1, deletions: 1 });
  });
});
