import { describe, expect, it } from "vitest";
import { normalizeJsonNumbers } from "../swift.ts";

describe("swift trace number normalisation", () => {
  it("keeps an own __proto__ key instead of setting the prototype", () => {
    const trace = Object.fromEntries([
      ["__proto__", { count: 2n }],
      ["ok", 3n],
    ]);
    const normalized = normalizeJsonNumbers(trace) as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(normalized, "__proto__")).toBe(true);
    expect(JSON.stringify(normalized)).toBe('{"__proto__":{"count":2},"ok":3}');
  });

  it("still converts nested bigints and leaves other values alone", () => {
    expect(normalizeJsonNumbers({ a: [1n, "x", null] })).toEqual({ a: [1, "x", null] });
  });
});
