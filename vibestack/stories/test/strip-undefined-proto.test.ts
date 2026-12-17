import { describe, expect, it } from "vitest";
import { stripUndefined } from "../emit.ts";

describe("stripUndefined", () => {
  it("keeps an own __proto__ key instead of setting the prototype", () => {
    const input = Object.fromEntries([["__proto__", { label: "kept" }], ["gone", undefined], ["name", "card"]]);
    const out = stripUndefined(input) as Record<string, unknown>;
    expect(Object.hasOwn(out, "__proto__")).toBe(true);
    expect(JSON.stringify(out)).toBe('{"__proto__":{"label":"kept"},"name":"card"}');
  });
  it("still strips undefined values", () => {
    expect(stripUndefined({ a: undefined, b: [undefined, 1] })).toEqual({ b: [null, 1] });
  });
});
