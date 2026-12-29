// spec/settlement/prizePots.md, "Story: List funded prize pots"; spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { draftForPot } from "../src/screens/prizes/text.ts";

describe("prize fund draft", () => {
  it("does not carry a typed amount or connected wallet to another prize", () => {
    expect(draftForPot("pz_2", { potId: "pz_1", value: "250" })).toBeUndefined();
    expect(draftForPot("pz_2", { potId: "pz_1", value: { id: 3, address: "0xabc" } })).toBeUndefined();
    expect(draftForPot("pz_1", { potId: "pz_1", value: "250" })).toBe("250");
    expect(draftForPot("pz_1", undefined)).toBeUndefined();
  });
});
