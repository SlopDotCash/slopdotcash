// spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"
import { describe, expect, it } from "vitest";
import { isCut } from "../src/screens/funding/awards/month.ts";

describe("award cut against the proposed amount", () => {
  it("compares whole base-unit amounts", () => {
    expect(isCut({ kind: "Parsed", base: "90" }, "100")).toBe(true);
    expect(isCut({ kind: "Parsed", base: "100" }, "100")).toBe(false);
    expect(isCut({ kind: "Parsed", base: "110" }, "100")).toBe(false);
  });

  it("does not throw on a proposed amount that is not whole base units", () => {
    for (const proposed of ["", "abc", "1.5", "-100", "0x10", " 100", "1e3"]) {
      expect(isCut({ kind: "Parsed", base: "90" }, proposed)).toBe(false);
    }
    expect(isCut({ kind: "Refused", message: "no" }, "100")).toBe(false);
  });
});
