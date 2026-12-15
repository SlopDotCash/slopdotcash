// spec/settlement/monthly.md, "The owner may finalize early; the coordinator freezes at the cutoff unless the default is off"
import { describe, expect, it } from "vitest";
import { isCut } from "../src/screens/funding/awards/month.ts";

describe("isCut", () => {
  it("reads a proposed amount that is not a canonical base-unit amount as no cut instead of throwing", () => {
    for (const proposed of ["", "1.5", "-10", "0x10", " 10", "1e3", "abc"]) {
      expect(isCut({ kind: "Parsed", base: "5" }, proposed)).toBe(false);
    }
    expect(isCut({ kind: "Parsed", base: "0x5" }, "10")).toBe(false);
  });

  it("keeps the ordinary comparison", () => {
    expect(isCut({ kind: "Parsed", base: "5" }, "10")).toBe(true);
    expect(isCut({ kind: "Parsed", base: "10" }, "10")).toBe(false);
    expect(isCut({ kind: "Parsed", base: "11" }, "10")).toBe(false);
    expect(isCut({ kind: "Refused", message: "no" }, "10")).toBe(false);
  });
});
