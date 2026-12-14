// spec/points/census.md, "A collection reads a base only for a delta, reads everything when the base cannot serve it, and saves a base only after it succeeded"
import { describe, expect, it } from "vitest";
import { revived, written } from "../src/collect/base/canonical.ts";

describe("canonical collection base values", () => {
  it("keeps a __proto__ field when writing and reviving a saved base value", () => {
    const value = JSON.parse('{"__proto__":{"x":1},"a":2}') as unknown;
    expect(JSON.stringify(written(value))).toBe('{"__proto__":{"x":1},"a":2}');
    expect(JSON.stringify(revived(value))).toBe('{"__proto__":{"x":1},"a":2}');
    expect(JSON.stringify(written({ outer: JSON.parse('{"__proto__":1}') as unknown }))).toBe('{"outer":{"__proto__":1}}');
    expect(JSON.stringify(written({ b: 1, a: 2 }))).toBe('{"a":2,"b":1}');
  });
});
