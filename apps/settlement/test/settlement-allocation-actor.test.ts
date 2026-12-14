// spec/settlement/allocation.md, "A positive pool requires unique actors and positive accepted-work weight"
import { describe, expect, it } from "vitest";
import { allocate } from "../src/kernels/allocate.ts";

describe("allocation actors", () => {
  it("refuses an allocation naming no unique positive actor", () => {
    expect(allocate(100n, [{ actor: -1, weight: 1n }, { actor: 2, weight: 1n }]).kind).toBe("Refused");
    expect(allocate(100n, [{ actor: 0, weight: 1n }]).kind).toBe("Refused");
    expect(allocate(100n, [{ actor: 1, weight: 1n }, { actor: 1, weight: 1n }]).kind).toBe("Refused");
    expect(allocate(100n, [{ actor: 1, weight: 1n }, { actor: 2, weight: 1n }]).kind).toBe("Allocated");
  });
});
