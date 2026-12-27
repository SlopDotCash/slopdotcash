// spec/points/census.md, "Collection starts only for a collected project and never moves its window back"
import { describe, expect, it } from "vitest";
import { revivedFromParts, writtenInParts } from "../src/collect/base/canonical.ts";

describe("canonical collection records", () => {
  it("keeps an own __proto__ key when writing and reviving", () => {
    const input = JSON.parse('{"__proto__":{"polluted":1},"a":2,"nested":{"__proto__":3,"b":4}}') as unknown;
    const parts: string[] = [];
    const root = writtenInParts(input, (part) => parts.push(part));
    expect(root).toBe('{"__proto__":{"polluted":1},"a":2,"nested":{"__proto__":3,"b":4}}');
    const back = revivedFromParts(JSON.parse(root) as unknown, parts.map((part) => JSON.parse(part) as unknown)) as Record<string, unknown>;
    expect(Object.keys(back)).toEqual(["__proto__", "a", "nested"]);
    expect(Object.prototype.hasOwnProperty.call(back, "__proto__")).toBe(true);
    expect(back["__proto__"]).toEqual({ polluted: 1 });
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });

  it("revives a stored __proto__ key as an own key", () => {
    const back = revivedFromParts(JSON.parse('{"__proto__":{"x":9},"a":1}') as unknown, []) as Record<string, unknown>;
    expect(Object.keys(back)).toEqual(["__proto__", "a"]);
    expect(back["__proto__"]).toEqual({ x: 9 });
  });
});
