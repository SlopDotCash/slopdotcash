import { describe, expect, it } from "vitest";
import { bigIntText } from "../../simulator.ts";

describe("bigIntText", () => {
  it("a non-integer is not a bigint, and does not throw", () => {
    expect(bigIntText(1.5)).toBeUndefined();
    expect(bigIntText(Number.NaN)).toBeUndefined();
    expect(bigIntText("")).toBeUndefined();
    expect(bigIntText("0x10")).toBeUndefined();
    expect(bigIntText("1.5")).toBeUndefined();
    expect(bigIntText(2)).toBe("2");
    expect(bigIntText(" -3 ")).toBe("-3");
    expect(bigIntText(4n)).toBe("4");
  });
});
