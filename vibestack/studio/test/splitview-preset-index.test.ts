import { describe, expect, it } from "vitest";
import { presetIndexFor } from "../src/page/SplitView.tsx";

describe("presetIndexFor", () => {
  it("clamps a remembered index after stories shrink", () => {
    expect(presetIndexFor(4, 2)).toBe(1);
    expect(presetIndexFor(4, 0)).toBe(0);
  });
  it("keeps valid indexes", () => {
    expect(presetIndexFor(0, 3)).toBe(0);
    expect(presetIndexFor(2, 3)).toBe(2);
  });
});
