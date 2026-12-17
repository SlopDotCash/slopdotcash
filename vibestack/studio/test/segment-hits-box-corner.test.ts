import { describe, expect, it } from "vitest";
import { segmentHitsBox } from "../src/page/StateGraph.tsx";

const box = { x: 0, y: 0, w: 178, h: 56 };

describe("segmentHitsBox", () => {
  it("detects a segment that only clips the expanded box corner", () => {
    expect(segmentHitsBox(0, 250, 400, -150, box, 14)).toBe(true);
  });

  it("keeps clear misses and ordinary hits distinct", () => {
    expect(segmentHitsBox(0, 270, 400, -130, box, 14)).toBe(false);
    expect(segmentHitsBox(-100, 28, 300, 28, box, 14)).toBe(true);
    expect(segmentHitsBox(10, 10, 500, 500, box, 14)).toBe(true);
    expect(segmentHitsBox(-100, -20, 300, -20, box, 14)).toBe(false);
    expect(segmentHitsBox(-100, -14, 300, -14, box, 14)).toBe(true);
  });
});
