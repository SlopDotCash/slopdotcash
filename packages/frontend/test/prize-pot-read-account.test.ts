// spec/settlement/prizePots.md, "A record moves from draft to sent to registered, and only while prizes are open"; spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { describe, expect, it } from "vitest";
import { potKey } from "../src/screens/prizes/reads.vibe";

describe("prize pot read account", () => {
  it("keys the pot read by the account it was answered to, so a draft answered to its sponsor is never the signed-out read (spec/settlement/prizePots.md, \"A record moves from draft to sent to registered, and only while prizes are open\")", () => {
    expect(potKey("pot-1", "7")).not.toBe(potKey("pot-1", "signed-out"));
    expect(potKey("pot-1", "7")).not.toBe(potKey("pot-1", "8"));
    expect(potKey("pot-1", "7")).toBe(potKey("pot-1", "7"));
    expect(potKey("pot-1", "7")).not.toBe(potKey("pot-2", "7"));
  });
});
