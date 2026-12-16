import { describe, expect, it } from "vitest";
import { deepEqual } from "../plain-properties.ts";

describe("deepEqual", () => {
  it("two alike members of a set must each find their own match", () => {
    expect(deepEqual(new Set([{ x: 1 }, { x: 1 }]), new Set([{ x: 1 }, { x: 2 }]))).toBe(false);
    expect(deepEqual(new Set([{ x: 1 }, { x: 1 }]), new Set([{ x: 1 }, { x: 1 }]))).toBe(true);
    expect(deepEqual(new Set([{ x: 1 }, { x: 2 }]), new Set([{ x: 2 }, { x: 1 }]))).toBe(true);
  });
});
