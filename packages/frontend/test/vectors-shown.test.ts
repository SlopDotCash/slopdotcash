import { describe, expect, it } from "vitest";
import { shown } from "../src/kernels/vectors.ts";

describe("shown", () => {
  it("distinguishes values JSON.stringify collides", () => {
    expect(shown(1n)).not.toBe(shown("1n"));
    expect(shown({ x: 1n })).not.toBe(shown({ x: "1n" }));
    expect(shown(Number.NaN)).not.toBe(shown(null));
    expect(shown(Number.POSITIVE_INFINITY)).not.toBe(shown(null));
    expect(shown(-0)).not.toBe(shown(0));
    expect(shown({ a: undefined })).not.toBe(shown({}));
    expect(shown(new Date(0))).not.toBe(shown(new Date(0).toISOString()));
    expect(shown(new Map([["a", 1]]))).not.toBe(shown({}));
    expect(shown("plain")).toBe(shown("plain"));
    expect(shown({ a: 1 })).toBe(shown({ a: 1 }));
  });
});
