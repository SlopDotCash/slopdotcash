import { describe, expect, it } from "vitest";
import { v2EventPoints } from "../src/kernels/scoring/legacyV2.ts";
const event = (changes: object) => ({ category: "merged-pull-request", suppliedPoints: 30, eventThirds: 3, occurredAt: 0, scoreDecisionSourceId: "", ...changes }) as never;
describe("v2 points", () => {
  it("impossible supplied points score nothing", () => {
    expect(v2EventPoints(event({ suppliedPoints: 10.5 }))).toEqual({ kind: "invalid" });
    expect(v2EventPoints(event({ suppliedPoints: Number.POSITIVE_INFINITY }))).toEqual({ kind: "invalid" });
    expect(v2EventPoints(event({ category: "unknown" }))).toEqual({ kind: "invalid" });
  });
  it("whole supplied points still score", () => {
    expect(v2EventPoints(event({}))).toEqual({ kind: "scored", points: 30 });
  });
});
