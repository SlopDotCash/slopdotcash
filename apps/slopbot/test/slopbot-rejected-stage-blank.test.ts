// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { describe, expect, it } from "vitest";
import { rejectedStage } from "../src/value/workUnits/verifierBinding.ts";

describe("merge reconstruction rejected stage", () => {
  it("names the stage, and a blank stage falls back to rpc", () => {
    expect(rejectedStage(new Error("Merge reconstruction unavailable"))).toBe("request");
    expect(rejectedStage(new Error("Merge reconstruction unavailable: bundle"))).toBe("bundle");
    expect(rejectedStage(new Error("Merge reconstruction unavailable: "))).toBe("rpc");
    expect(rejectedStage(new Error("Merge reconstruction unavailable:   "))).toBe("rpc");
    expect(rejectedStage(new Error("boom"))).toBe("rpc");
  });
});
