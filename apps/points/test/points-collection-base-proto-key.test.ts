// spec/points/census.md, "A delta reuses an unchanged item's saved answers and reads its journals, registry and feeds fresh"
import { describe, expect, it } from "vitest";
import { revived, written } from "../src/collect/base/canonical.ts";

describe("collection base canonical form", () => {
  it("keeps a __proto__ field through writing and reviving instead of dropping it", () => {
    const saved = JSON.parse('{"__proto__":{"polluted":true},"name":"kept"}') as unknown;
    const encoded = written(saved);
    expect(JSON.stringify(encoded)).toBe('{"__proto__":{"polluted":true},"name":"kept"}');
    const restored = revived(JSON.parse(JSON.stringify(encoded)) as unknown) as Record<string, unknown>;
    expect(Object.hasOwn(restored, "__proto__")).toBe(true);
    expect(restored["__proto__"]).toEqual({ polluted: true });
    expect(Object.getPrototypeOf(restored)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });

  it("keeps a primitive __proto__ field", () => {
    expect(JSON.stringify(written(JSON.parse('{"__proto__":5}') as unknown))).toBe('{"__proto__":5}');
    const restored = revived(JSON.parse('{"__proto__":5}') as unknown) as Record<string, unknown>;
    expect(Object.hasOwn(restored, "__proto__")).toBe(true);
    expect(restored["__proto__"]).toBe(5);
  });
});
