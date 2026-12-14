import { describe, expect, it } from "vitest";
import { TARGET_PRESETS } from "../presets.ts";

describe("solana remote preset cargo config setup inputs", () => {
  it("names the setup inputs", () => {
    expect(TARGET_PRESETS["solana"].setupInputs).toEqual(expect.arrayContaining([".cargo/config.toml", ".cargo/config"]));
  });
});
