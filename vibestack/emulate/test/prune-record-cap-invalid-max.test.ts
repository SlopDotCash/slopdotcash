import { describe, expect, it } from "vitest";
import { pruneRecordCap } from "../server.ts";

describe("pruneRecordCap", () => {
  it("prunes to zero for a NaN, negative, or fractional cap instead of keeping everything", () => {
    const nan: Record<string, unknown> = { a: 1, b: 2 };
    pruneRecordCap(nan, Number.NaN);
    expect(Object.keys(nan)).toEqual([]);
    const negative: Record<string, unknown> = { a: 1, b: 2 };
    pruneRecordCap(negative, -1);
    expect(Object.keys(negative)).toEqual([]);
    const fractional: Record<string, unknown> = { a: 1, b: 2, c: 3 };
    pruneRecordCap(fractional, 1.9);
    expect(Object.keys(fractional)).toEqual(["c"]);
  });
  it("keeps the newest entries under a normal cap", () => {
    const record: Record<string, unknown> = { a: 1, b: 2, c: 3 };
    pruneRecordCap(record, 2);
    expect(Object.keys(record)).toEqual(["b", "c"]);
  });
});
