// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { describe, expect, it } from "vitest";
import { fileBinding } from "../src/value/retained/copyRules.ts";

describe("file binding prior state", () => {
  it("does not bind on an unknown prior state or fractional match count", () => {
    expect(fileBinding({ matches: 1, octoberOriginalCredit: false, acceptedSubset: false, prior: { kind: "mystery" } as never })).toEqual({ kind: "ambiguous" });
    expect(fileBinding({ matches: 1.5, octoberOriginalCredit: false, acceptedSubset: false, prior: { kind: "free" } })).toEqual({ kind: "ambiguous" });
    expect(fileBinding({ matches: 1, octoberOriginalCredit: false, acceptedSubset: false, prior: { kind: "free" } })).toEqual({ kind: "bind" });
  });
});
