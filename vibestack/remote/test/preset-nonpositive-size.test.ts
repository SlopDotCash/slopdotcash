import { describe, expect, it } from "vitest";
import { mergePresetLayers } from "../presets.ts";

describe("mergePresetLayers sizes", () => {
  it("ignores a layer with no positive size", () => {
    expect(mergePresetLayers([{ memoryGb: 0, cpus: -2 }, { memoryGb: 6 }])).toEqual({ memoryGb: 6 });
    expect(mergePresetLayers([{ memoryGb: Number.NaN }])).toEqual({});
  });
  it("still takes the largest positive size", () => {
    expect(mergePresetLayers([{ memoryGb: 6, cpus: 4 }, { memoryGb: 8 }])).toEqual({ memoryGb: 8, cpus: 4 });
  });
});
