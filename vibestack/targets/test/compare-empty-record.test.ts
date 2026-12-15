import { describe, expect, it } from "vitest";
import { buildEquiv } from "../../compare.ts";

const model = (fields: (type: never) => unknown[]) => ({
  ir: { types: { resolve: (type: unknown) => type, fields, tagged: () => false } },
}) as never;
const empty = model(() => []);
const record = { kind: "rec" } as never;
const sum = { kind: "sum" } as never;

describe("buildEquiv", () => {
  it("compares two empty records as true in both languages", () => {
    expect(buildEquiv("quint", "v1", "v2", empty, record, empty, record)).toBe("true");
    expect(buildEquiv("dafny", "v1", "v2", empty, record, empty, record)).toBe("true");
  });

  it("compares a record whose only field is an empty record as true", () => {
    const outer = { kind: "rec" };
    const nested = model((type) => (type === outer ? [{ fieldName: "cfg", fieldType: record }] : []));
    expect(buildEquiv("quint", "v1", "v2", nested, outer as never, nested, outer as never)).toBe("true");
  });

  it("compares two empty sums as false, and records with fields as before", () => {
    expect(buildEquiv("quint", "v1", "v2", empty, sum, empty, sum)).toBe("false");
    const point = model(() => [
      { fieldName: "x", fieldType: { kind: "int" } },
      { fieldName: "y", fieldType: { kind: "int" } },
    ]);
    expect(buildEquiv("quint", "v1", "v2", point, record, point, record)).toBe("((v1.x == v2.x) and (v1.y == v2.y))");
  });
});
