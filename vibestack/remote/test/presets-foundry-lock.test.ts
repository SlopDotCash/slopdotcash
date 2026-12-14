import { describe, expect, it } from "vitest";
import { TARGET_PRESETS } from "../presets.ts";

describe("foundry remote preset foundry.lock setup input", () => {
  it("names the setup inputs", () => {
    expect(TARGET_PRESETS["foundry"].setupInputs).toEqual(expect.arrayContaining(["foundry.lock"]));
  });
});
