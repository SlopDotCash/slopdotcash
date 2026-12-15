// spec/slopbot/humanChecks.md, "A request binds the requester's wallet and opens only when that wallet's exact deposit is finalized"
import { describe, expect, it } from "vitest";
import { storedFields } from "../src/humanChecks/abi.ts";

describe("stored fields shape", () => {
  it("impossible stored values are not check fields", () => {
    expect(storedFields(JSON.stringify({ amount: 123 }))).toBeUndefined();
    expect(storedFields(JSON.stringify({ shareBps: 10_001 }))).toBeUndefined();
    expect(storedFields(JSON.stringify({ shareBps: 1.5 }))).toBeUndefined();
    expect(storedFields(JSON.stringify({ amount: "-5" }))).toBeUndefined();
    expect(storedFields(JSON.stringify({ unknown: "x" }))).toBeUndefined();
  });
  it("fields as written still read back", () => {
    expect(storedFields(JSON.stringify({ amount: "5", shareBps: 250, refund: true }))).toEqual({ amount: "5", shareBps: 250, refund: true });
    expect(storedFields("{}")).toEqual({});
    expect(storedFields("not json")).toBeUndefined();
  });
});
