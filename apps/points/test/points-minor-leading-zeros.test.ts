import { describe, expect, it } from "vitest";
import { minorOrder } from "../src/census/ranking.ts";

describe("minor amount leading zeros", () => {
  it("ranks a padded minor amount by its value", () => {
    expect(minorOrder("010", "99")).toBe(1);
    expect(minorOrder("010", "10")).toBe(0);
    expect(minorOrder("100", "99")).toBe(-1);
    expect(minorOrder("0", "00")).toBe(0);
  });
});
