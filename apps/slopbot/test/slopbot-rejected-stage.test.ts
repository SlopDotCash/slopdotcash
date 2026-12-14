// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { describe, expect, it } from "vitest";
import { rejectedStage } from "../src/value/workUnits/verifierBinding.ts";

describe("merge verifier rejection stage", () => {
  it("names only a plain stage word from the unavailable message", () => {
    expect(rejectedStage(new Error("Merge reconstruction unavailable"))).toBe("request");
    expect(rejectedStage(new Error("Merge reconstruction unavailable: bundle"))).toBe("bundle");
    expect(rejectedStage(new Error("Merge reconstruction unavailable: request\nforged"))).toBe("rpc");
    expect(rejectedStage(new Error("Merge reconstruction unavailable: ../etc"))).toBe("rpc");
    expect(rejectedStage(new Error("other"))).toBe("rpc");
  });
});
