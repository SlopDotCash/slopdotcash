import { describe, expect, it } from "vitest";
import { diffShapes, extractShape } from "../verify.ts";

describe("extractShape __proto__ field", () => {
  it("keeps a __proto__ field a JSON payload carries", () => {
    const shape = extractShape(JSON.parse('{"__proto__":123,"ok":true}'));
    expect(shape.kind).toBe("object");
    if (shape.kind !== "object") throw new Error("expected an object shape");
    expect(Object.keys(shape.fields).sort()).toEqual(["__proto__", "ok"]);
    expect(shape.fields["__proto__"]).toEqual({ kind: "number" });
  });

  it("reports the field missing or extra, and keeps it through an array merge", () => {
    const withField = JSON.parse('{"__proto__":123}');
    expect(diffShapes(withField, {}).issues.map((issue) => [issue.path, issue.kind])).toEqual([["$.__proto__", "missing-key"]]);
    expect(diffShapes({}, withField).issues.map((issue) => [issue.path, issue.kind])).toEqual([["$.__proto__", "extra-key"]]);
    const merged = extractShape([withField, { other: "x" }]);
    expect(merged.kind).toBe("array");
    if (merged.kind !== "array" || merged.item.kind !== "object") throw new Error("expected an array of object shapes");
    expect(Object.keys(merged.item.fields).sort()).toEqual(["__proto__", "other"]);
  });
});
