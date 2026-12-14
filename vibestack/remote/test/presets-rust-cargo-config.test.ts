import { describe, expect, it } from "vitest";
import { TARGET_PRESETS } from "../presets.ts";

describe("rust remote preset cargo config setup inputs", () => {
  it("names the setup inputs", () => {
    expect(TARGET_PRESETS["rust"].setupInputs).toEqual(expect.arrayContaining([".cargo/config.toml", ".cargo/config"]));
  });
});
