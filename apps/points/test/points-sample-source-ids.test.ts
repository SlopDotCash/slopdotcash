// spec/points/quotaRecovery.md, "Story: Preserve the same campaign while live quota recovers"
import { describe, expect, it } from "vitest";
import { sampleSourceIdsOf } from "../src/programs/corrections.vibe";

describe("sampleSourceIdsOf", () => {
  it("padded and blank sample ids are not source ids", () => {
    expect(sampleSourceIdsOf("a, b ,c")).toEqual(["a", "b", "c"]);
    expect(sampleSourceIdsOf("a,,b,")).toEqual(["a", "b"]);
    expect(sampleSourceIdsOf(" , ")).toEqual([]);
    expect(sampleSourceIdsOf("")).toEqual([]);
  });
});
