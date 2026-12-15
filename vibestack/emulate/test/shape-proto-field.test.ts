import { describe, expect, it } from "vitest";
import { diffShapes, extractShape } from "../verify.ts";

describe("extractShape", () => {
  it("a __proto__ field keeps its place in a response shape", () => {
    const shape = extractShape(JSON.parse('{"__proto__":{"x":1},"a":2}'));
    expect(shape.kind).toBe("object");
    if (shape.kind !== "object") throw new Error("expected an object shape");
    expect(Object.keys(shape.fields).sort()).toEqual(["__proto__", "a"]);
    const diff = diffShapes(JSON.parse('{"__proto__":{"x":1}}'), {});
    expect(diff.ok).toBe(false);
    expect(diff.issues.map((issue) => issue.path)).toContain("$.__proto__");
  });
});
