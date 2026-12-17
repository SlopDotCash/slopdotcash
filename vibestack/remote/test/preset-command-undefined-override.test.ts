import { describe, expect, it } from "vitest";
import { mergePresetLayers } from "../presets.ts";

describe("mergePresetLayers commands", () => {
  it("an undefined override field does not erase an earlier layer", () => {
    const merged = mergePresetLayers([
      { commands: { check: { memoryGb: 8, watch: true } } },
      { commands: { check: { memoryGb: undefined, cpus: 2 } } },
    ]);
    expect(merged.commands?.check).toEqual({ memoryGb: 8, watch: true, cpus: 2 });
  });
});
