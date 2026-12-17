import { describe, expect, it } from "vitest";
import { compareCodePoints } from "../../alchemy.ts";

describe("compareCodePoints", () => {
  it("orders an astral character after a lower BMP character", () => {
    expect(compareCodePoints("\u{10000}", "\ue000")).toBe(1);
    expect(compareCodePoints("a", "b")).toBe(-1);
    expect(compareCodePoints("same", "same")).toBe(0);
  });
});
