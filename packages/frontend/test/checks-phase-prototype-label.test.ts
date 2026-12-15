// spec/slopbot/humanChecks.md, "A claim waits 24 hours for the requester to assign the claimer's wallet on chain, and the record follows only the chain"
import { describe, expect, it } from "vitest";
import { deadlineLabel, noticeText, phaseLabel } from "../src/screens/checks/text.ts";

describe("check phase labels", () => {
  it(`a phase named like a prototype member labels as itself (spec/slopbot/humanChecks.md, "A claim waits 24 hours for the requester to assign the claimer's wallet on chain, and the record follows only the chain")`, () => {
    expect(phaseLabel("Open")).toBe("Open");
    expect(phaseLabel("toString")).toBe("toString");
    expect(phaseLabel("constructor")).toBe("constructor");
    expect(deadlineLabel("Open")).toBe("Offer ends");
    expect(deadlineLabel("toString")).toBeUndefined();
    expect(noticeText("PayoutCredited")).toContain("credited");
    expect(noticeText("toString")).toBeUndefined();
    expect(noticeText("__proto__")).toBeUndefined();
  });
});
