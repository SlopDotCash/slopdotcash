import { describe, expect, it } from "vitest";
import { shown } from "../src/kernels/vectors.ts";

describe("shown", () => {
  it("shows a self-referencing value instead of recursing forever", () => {
    const value: Record<string, unknown> = { name: "loop" };
    value.self = value;
    expect(shown(value)).toContain("$circular");
    expect(shown(value)).toContain("loop");
  });
  it("still expands a shared value used twice and shows plain values", () => {
    const shared = { n: 1 };
    expect(shown([shared, shared])).toBe(shown([{ n: 1 }, { n: 1 }]));
    expect(shown({ n: 1 })).toContain('"n":1');
  });
});
