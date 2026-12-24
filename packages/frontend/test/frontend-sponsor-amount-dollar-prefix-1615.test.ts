import { describe, expect, it } from "vitest";
import { parseStableDisplayToMinor } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("a sponsor amount entered with its currency sign", () => {
  it("still parses to its minor units exactly as the bare amount", () => {
    expect(parseStableDisplayToMinor("$1,250.50")).toBe("1250500000");
    expect(parseStableDisplayToMinor("$ 12.5")).toBe(parseStableDisplayToMinor("12.5"));
    expect(parseStableDisplayToMinor("1,250.50")).toBe("1250500000");
    expect(parseStableDisplayToMinor("0.000001")).toBe("1");
  });
  it("still refuses a zero, over-precise or non-numeric amount", () => {
    expect(parseStableDisplayToMinor("$0")).toBeUndefined();
    expect(parseStableDisplayToMinor("$12.3456789")).toBeUndefined();
    expect(parseStableDisplayToMinor("$abc")).toBeUndefined();
    expect(parseStableDisplayToMinor("")).toBeUndefined();
  });
});
