// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { v2EventPoints } from "../src/kernels/scoring/legacyV2.ts";

describe("supplied points", () => {
  it("scores no event on supplied points naming no whole amount", () => {
    const base = { category: "merged-pull-request" as const, eventThirds: 3, occurredAt: 0, scoreDecisionSourceId: "" };
    expect(v2EventPoints({ ...base, suppliedPoints: Number.POSITIVE_INFINITY })).toEqual({ kind: "invalid" });
    expect(v2EventPoints({ ...base, suppliedPoints: 10.5 })).toEqual({ kind: "invalid" });
    expect(v2EventPoints({ ...base, suppliedPoints: 1e20 })).toEqual({ kind: "invalid" });
    expect(v2EventPoints({ ...base, suppliedPoints: 30 })).toEqual({ kind: "scored", points: 30 });
    expect(v2EventPoints({ ...base, suppliedPoints: -1 })).toEqual({ kind: "scored", points: 10 });
  });
});
