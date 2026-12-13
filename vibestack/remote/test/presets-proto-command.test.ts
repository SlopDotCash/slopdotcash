import { describe, expect, it } from "vitest";
import { mergePresetLayers } from "../presets.ts";

describe("mergePresetLayers commands", () => {
  it("keeps a command named __proto__ as an ordinary entry", () => {
    const layer = JSON.parse('{"commands":{"__proto__":{"memoryGb":9},"build":{"cpus":2}}}') as Parameters<typeof mergePresetLayers>[0][number];
    const merged = mergePresetLayers([layer, { commands: JSON.parse('{"__proto__":{"cpus":3}}') as Record<string, { cpus: number }> }]);
    expect(Object.keys(merged.commands ?? {}).sort()).toEqual(["__proto__", "build"]);
    expect(merged.commands?.["__proto__"]).toEqual({ memoryGb: 9, cpus: 3 });
    expect(merged.commands?.build).toEqual({ cpus: 2 });
    expect(({} as Record<string, unknown>).memoryGb).toBeUndefined();
  });
});
