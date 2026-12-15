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
});
