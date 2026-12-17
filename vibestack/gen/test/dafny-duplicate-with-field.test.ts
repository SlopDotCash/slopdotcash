import { describe, expect, it } from "vitest";
import { unrollWith } from "../dafny.ts";

const withField = (base: unknown, field: string, value: number) => ({
  kind: "app", opcode: "with", args: [base, { kind: "str", value: field }, { kind: "int", value }],
});

describe("unrollWith", () => {
  it("keeps the last update of a field named twice", () => {
    const base = { kind: "name", name: "r" };
    const chained = withField(withField(withField(base, "f", 1), "g", 2), "f", 3);
    expect(unrollWith(chained as never).updates).toEqual([
      ["g", { kind: "int", value: 2 }],
      ["f", { kind: "int", value: 3 }],
    ]);
    expect(unrollWith(withField(base, "f", 1) as never).updates).toEqual([
      ["f", { kind: "int", value: 1 }],
    ]);
  });
});
