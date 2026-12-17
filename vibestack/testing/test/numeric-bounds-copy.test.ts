import { describe, expect, it } from "vitest";
import { numericBounds } from "../../gen/types.ts";

describe("numericBounds", () => {
  it("returns a copy a caller cannot use to corrupt the table", () => {
    const bounds = numericBounds("U64") as { max?: bigint };
    bounds.max = 1n;
    expect(numericBounds("U64").max).toBe((1n << 64n) - 1n);
  });
});
