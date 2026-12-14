import { describe, expect, it } from "vitest";
import { canonical } from "../../conformance.ts";

describe("canonical comparison", () => {
  it("does not equate a bigint with its decimal string", () => {
    expect(canonical({ count: 1n }, "scalar")).not.toBe(canonical({ count: "1" }, "scalar"));
    expect(canonical([-1n], { list: "scalar" })).not.toBe(canonical(["-1"], { list: "scalar" }));
    expect(canonical({ count: 1n }, "scalar")).toBe(canonical({ count: 1n }, "scalar"));
  });

  it("does not equate a non-finite number with null", () => {
    expect(canonical(Number.NaN, "scalar")).not.toBe(canonical(null, "scalar"));
    expect(canonical(Number.POSITIVE_INFINITY, "scalar")).not.toBe(canonical(null, "scalar"));
    expect(canonical({ a: 1, b: "two" }, "scalar")).toBe(canonical({ b: "two", a: 1 }, "scalar"));
    expect(canonical(1, "scalar")).not.toBe(canonical("1", "scalar"));
  });
});
