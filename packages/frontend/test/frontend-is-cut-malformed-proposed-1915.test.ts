import { describe, expect, it } from "vitest";
import { isCut } from "../src/screens/funding/awards/month.ts";

describe("isCut", () => {
  it("treats a malformed recorded proposed gross as not a cut instead of throwing", () => {
    expect(isCut({ kind: "Parsed", base: "5" }, "1,000")).toBe(false);
  });
  it("still compares ordinary amounts", () => {
    expect(isCut({ kind: "Parsed", base: "5" }, "10")).toBe(true);
    expect(isCut({ kind: "Parsed", base: "5" }, "5")).toBe(false);
  });
});
