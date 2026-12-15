import { describe, expect, it } from "vitest";
import { diffShapes, extractShape } from "../verify.ts";

describe("extractShape", () => {
  it("keeps a __proto__ field as a field of the shape", () => {
    const shape = extractShape(JSON.parse('{"__proto__":{"x":1},"a":2}'));
    expect(shape.kind).toBe("object");
    if (shape.kind !== "object") throw new Error("expected an object shape");
    expect(Object.keys(shape.fields).sort()).toEqual(["__proto__", "a"]);
    expect(shape.fields["__proto__"]).toEqual({ kind: "object", fields: { x: { kind: "number" } } });

    const diff = diffShapes(shape, extractShape({ a: 2 }));
    expect(diff.ok).toBe(false);
    expect(diff.issues.map((issue) => issue.path)).toContain("$.__proto__");
    expect(diffShapes(shape, extractShape(JSON.parse('{"__proto__":{"x":9},"a":3}'))).ok).toBe(true);
  });

  it("merges a __proto__ field present on only one side as nullable, not as the prototype", () => {
    const shape = extractShape([JSON.parse('{"__proto__":{"x":1}}'), {}]);
    expect(shape.kind).toBe("array");
    if (shape.kind !== "array" || shape.item.kind !== "object") throw new Error("expected an array of objects");
    const field = shape.item.fields["__proto__"];
    expect(field?.kind).toBe("union");
    if (field?.kind !== "union") throw new Error("expected a union field");
    expect(field.variants.map((v) => v.kind).sort()).toEqual(["null", "object"]);
    const reversed = extractShape([{}, JSON.parse('{"__proto__":{"x":1}}')]);
    if (reversed.kind !== "array" || reversed.item.kind !== "object") throw new Error("expected an array of objects");
    const reversedField = reversed.item.fields["__proto__"];
    if (reversedField?.kind !== "union") throw new Error("expected a union field");
    expect(reversedField.variants.map((v) => v.kind).sort()).toEqual(["null", "object"]);
  });
});
