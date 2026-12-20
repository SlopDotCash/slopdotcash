// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { isCut } from "../src/screens/funding/awards/month.ts";

describe("isCut unreadable amount", () => {
  it("still reports a parsed amount below the proposed amount as a cut", () => {
    expect(isCut({ kind: "Parsed", base: "5" }, "10")).toBe(true);
    expect(isCut({ kind: "Parsed", base: "10" }, "10")).toBe(false);
  });
  it("does not throw on an unreadable proposed amount", () => {
    expect(isCut({ kind: "Parsed", base: "5" }, "abc")).toBe(false);
    expect(isCut({ kind: "Parsed", base: "5" }, "")).toBe(false);
  });
  it("does not throw on an unreadable parsed amount", () => {
    expect(isCut({ kind: "Parsed", base: "1.5" }, "10")).toBe(false);
  });
  it("keeps a refused parse as not a cut", () => {
    expect(isCut({ kind: "Refused", message: "no" }, "10")).toBe(false);
  });
});
