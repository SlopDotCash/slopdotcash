// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { describe, expect, it } from "vitest";
import { rejectedStage } from "../src/value/workUnits/verifierBinding.ts";

describe("rejectedStage", () => {
  it("falls back to rpc when the unavailable message carries a blank or whitespace stage", () => {
    expect(rejectedStage(new Error("Merge reconstruction unavailable: "))).toBe("rpc");
    expect(rejectedStage(new Error("Merge reconstruction unavailable:   "))).toBe("rpc");
    expect(rejectedStage(new Error("Merge reconstruction unavailable: two words"))).toBe("rpc");
    expect(rejectedStage(new Error("Merge reconstruction unavailable: verify"))).toBe("verify");
    expect(rejectedStage(new Error("Merge reconstruction unavailable"))).toBe("request");
  });
});
