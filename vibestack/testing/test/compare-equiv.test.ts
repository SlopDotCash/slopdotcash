import { describe, expect, it } from "vitest";
import { buildEquiv } from "../../compare.ts";

// The smallest model buildEquiv reads: identity resolve, fields off the type itself, no tagged sums,
// and no named types, so sameExternalType never shortcuts.
const model = {
  name: "v1",
  ir: {
    types: {
      resolve: (t: { fields?: unknown[] }) => t,
      fields: (t: { fields?: unknown[] }) => t.fields ?? [],
      tagged: () => false,
      named: () => undefined,
      typedef: () => undefined,
    },
  },
} as never;

const rec = (fields: { fieldName: string; fieldType: unknown }[]) => ({ kind: "rec", fields });
const int = { kind: "int" };

describe("buildEquiv", () => {
  it("compares an empty record as true, not as the unit value", () => {
    expect(buildEquiv("quint", "v1", "v2", model, rec([]), model, rec([]))).toBe("true");
    expect(buildEquiv("dafny", "v1", "v2", model, rec([]), model, rec([]))).toBe("true");
  });

  it("compares a record holding an empty record field by field", () => {
    const state = rec([
      { fieldName: "unit", fieldType: rec([]) },
      { fieldName: "count", fieldType: int },
    ]);
    expect(buildEquiv("quint", "v1", "v2", model, state, model, state)).toBe("(true and (v1.count == v2.count))");
    expect(buildEquiv("dafny", "v1", "v2", model, state, model, state)).toBe("(true && (v1.count == v2.count))");
  });

  it("compares an empty plain sum as true, not as the unit value", () => {
    const empty = { kind: "sum", fields: [] };
    expect(buildEquiv("quint", "v1", "v2", model, empty, model, empty)).toBe("true");
    expect(buildEquiv("dafny", "v1", "v2", model, empty, model, empty)).toBe("true");
  });
});
