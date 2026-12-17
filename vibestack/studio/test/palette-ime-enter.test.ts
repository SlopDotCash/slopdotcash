import { describe, expect, it } from "vitest";
import { isPalettePickKey } from "../src/page/Build.tsx";

describe("isPalettePickKey", () => {
  it("does not pick on the Enter that confirms an IME composition", () => {
    expect(isPalettePickKey("Enter", true)).toBe(false);
  });
  it("still picks on a plain Enter and nothing else", () => {
    expect(isPalettePickKey("Enter", false)).toBe(true);
    expect(isPalettePickKey("ArrowDown", false)).toBe(false);
  });
});
