import { describe, expect, it } from "@effect/vitest";
import { canonical } from "../../conformance.ts";

describe("canonical model values", () => {
  it("tells a non-finite number from null and from the other non-finite numbers", () => {
    const keys = [canonical(null, "scalar"), canonical(Number.NaN, "scalar"),
      canonical(Number.POSITIVE_INFINITY, "scalar"), canonical(Number.NEGATIVE_INFINITY, "scalar")];
    expect(new Set(keys).size).toBe(4);
    expect(canonical({ amount: Number.NaN }, "scalar")).not.toBe(canonical({ amount: null }, "scalar"));
  });

  it("still keys ordinary values as before", () => {
    expect(canonical({ b: 1, a: "x" }, "scalar")).toBe(canonical({ a: "x", b: 1 }, "scalar"));
    expect(canonical(1.5, "scalar")).toBe("1.5");
    expect(canonical("NaN", "scalar")).not.toBe(canonical(Number.NaN, "scalar"));
  });
});
