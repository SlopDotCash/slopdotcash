import { describe, expect, it } from "vitest";
import { rejectedStage } from "../src/value/workUnits/verifierBinding.ts";
describe("empty rejected stage", () => {
  it("an empty rejected stage reads as the rpc stage", () => {
    expect(rejectedStage(new Error("Merge reconstruction unavailable: "))).toBe("rpc");
    expect(rejectedStage(new Error("Merge reconstruction unavailable: bundle"))).toBe("bundle");
    expect(rejectedStage(new Error("Merge reconstruction unavailable"))).toBe("request");
  });
});
