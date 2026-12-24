import { describe, expect, it } from "vitest";
import { monthlyPoolValue } from "../src/flows/projects/proposal.ts";

describe("monthlyPoolValue", () => {
  it("accepts a typed amount with leading zeros", () => {
    expect(monthlyPoolValue("0001")).toEqual({ display: "$1", minor: "1000000", valid: true });
    expect(monthlyPoolValue("000")).toEqual({ display: "$0", minor: "0", valid: false, error: "Enter a positive amount." });
  });
  it("still parses the ordinary spelling", () => {
    expect(monthlyPoolValue("1")).toEqual({ display: "$1", minor: "1000000", valid: true });
  });
});
