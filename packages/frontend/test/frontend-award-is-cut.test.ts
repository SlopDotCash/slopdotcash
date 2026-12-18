// spec/settlement/monthly.md, "Only a current owner, steward or repository administrator changes another recipient's amount"
import { describe, expect, it } from "vitest";
import { isCut } from "../src/screens/funding/awards/month.ts";

describe("isCut", () => {
  it("names no cut when the proposed amount is not a whole number", () => {
    expect(isCut({ kind: "Parsed", base: "5" }, "abc")).toBe(false);
    expect(isCut({ kind: "Parsed", base: "5" }, "")).toBe(false);
    expect(isCut({ kind: "Parsed", base: "5" }, "1.5")).toBe(false);
  });

  it("still names a cut below the proposed amount", () => {
    expect(isCut({ kind: "Parsed", base: "5" }, "10")).toBe(true);
    expect(isCut({ kind: "Parsed", base: "10" }, "10")).toBe(false);
    expect(isCut({ kind: "Refused", message: "no" }, "10")).toBe(false);
  });
});
