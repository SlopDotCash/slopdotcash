import { describe, expect, it } from "vitest";
import { TARGET_PRESETS } from "../presets.ts";

describe("python remote preset uv.toml setup input", () => {
  it("names the setup inputs", () => {
    expect(TARGET_PRESETS["python"].setupInputs).toEqual(expect.arrayContaining(["uv.toml"]));
  });
});
