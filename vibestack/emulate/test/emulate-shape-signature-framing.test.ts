import { describe, expect, it } from "vitest";
import { extractShape } from "../verify.ts";

describe("extractShape", () => {
  it("keeps an object variant whose field name spells two other fields", () => {
    const shape = extractShape([{ a: 1, b: "x" }, "s", { "a:number,b": "y" }]);
    expect(shape.kind).toBe("array");
    if (shape.kind !== "array" || shape.item.kind !== "union") throw new Error("expected a union item shape");
    expect(shape.item.variants).toHaveLength(3);
    expect(shape.item.variants).toContainEqual({
      kind: "object",
      fields: { "a:number,b": { kind: "string" } },
    });
    // Control: the same object shape twice is still one variant.
    const repeated = extractShape([{ a: 1, b: "x" }, "s", { b: "y", a: 2 }]);
    if (repeated.kind !== "array" || repeated.item.kind !== "union") throw new Error("expected a union item shape");
    expect(repeated.item.variants).toHaveLength(2);
  });
});
