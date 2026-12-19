// spec/settlement/allocation.md, "A positive pool requires unique actors and positive accepted-work weight"
import { describe, expect, it } from "vitest";
import { allocate } from "../src/kernels/allocate.ts";

describe("allocation recipient actors", () => {
  it("refuses a zero or negative actor instead of allocating to it", () => {
    expect(allocate(10n, [{ actor: 0, weight: 1n }])).toEqual({ kind: "Refused" });
    expect(allocate(10n, [{ actor: -3, weight: 1n }])).toEqual({ kind: "Refused" });
    expect(allocate(10n, [{ actor: 7, weight: 1n }])).toEqual({ kind: "Allocated", shares: [{ actor: 7, amount: 10n }] });
  });
});
