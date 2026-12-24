import { describe, expect, it } from "vitest";
import { dollars } from "../src/screens/cards/text.ts";

describe("card amounts below zero", () => {
  it("puts the sign before the dollar sign", () => {
    expect(dollars(-150)).toBe("-$1.50");
    expect(dollars(-5)).toBe("-$0.05");
    expect(dollars(150)).toBe("$1.50");
    expect(dollars(0)).toBe("$0.00");
  });
});
