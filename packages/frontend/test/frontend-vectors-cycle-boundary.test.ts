// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { shown } from "../src/kernels/vectors.ts";

describe("shown vector values", () => {
  it("shows a cyclic value instead of recursing until the stack ends", () => {
    const value: { a: number; self?: unknown } = { a: 1 };
    value.self = value;
    expect(shown(value)).toContain("$cycle");
    const shared = { x: 1 };
    expect(shown([shared, shared])).toBe(shown([{ x: 1 }, { x: 1 }]));
  });
});
