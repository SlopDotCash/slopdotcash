import { describe, expect, it } from "vitest";
import { leaves } from "../../cache.ts";

describe("leaves", () => {
  it("cache-miss parts with a dot in a key do not read as nested parts", () => {
    expect([...leaves({ a: '{"x.y":1}' })]).not.toEqual([...leaves({ a: '{"x":{"y":1}}' })]);
    expect([...leaves({ a: "{}" })]).toEqual([["a", "{}"]]);
    expect([...leaves({ a: '{"x":1}' })]).toEqual([["a.x", "1"]]);
  });
});
