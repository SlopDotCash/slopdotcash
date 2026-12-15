import { describe, expect, it } from "vitest";
import { canonical } from "../../conformance.ts";

describe("canonical", () => {
  it("tells a bigint from the string that spells it", () => {
    expect(canonical(1n, "scalar")).not.toBe(canonical("1", "scalar"));
    expect(canonical({ n: 1n }, "scalar")).not.toBe(canonical({ n: "1" }, "scalar"));
    expect(canonical(1n, "scalar")).toBe(canonical(1n, "scalar"));
    expect(canonical("1", "scalar")).toBe(canonical("1", "scalar"));
  });
});
