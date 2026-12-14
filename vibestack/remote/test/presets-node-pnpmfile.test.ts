import { describe, expect, it } from "vitest";
import { TARGET_PRESETS } from "../presets.ts";

describe("node remote preset pnpmfile setup input", () => {
  it("names the setup inputs", () => {
    expect(TARGET_PRESETS["node"].setupInputs).toEqual(expect.arrayContaining([".pnpmfile.cjs", ".pnpmfile.mjs"]));
  });
});
