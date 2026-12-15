import { describe, expect, it } from "vitest";
import { reactHook } from "../../gen/react.ts";

describe("generated shallowEqual", () => {
  it("does not call two different Dates or Maps equal", () => {
    const text = reactHook("m", "spec/m.md", "export function step(current: State, event: Event): State {", "plain")!;
    const fn = text.slice(text.indexOf("export function shallowEqual"), text.indexOf("\n}\n", text.indexOf("export function shallowEqual")) + 3);
    const shallowEqual = new Function(`${fn.replace("export function shallowEqual<T>(a: T, b: T): boolean", "function shallowEqual(a, b)").replaceAll("(a as Record<string, unknown>)", "a").replaceAll("(b as Record<string, unknown>)", "b")}; return shallowEqual;`)() as (a: unknown, b: unknown) => boolean;
    expect(shallowEqual(new Date(0), new Date(1000))).toBe(false);
    expect(shallowEqual(new Map([["a", 1]]), new Map([["a", 2]]))).toBe(false);
    expect(shallowEqual({ a: 1 }, { a: 1 })).toBe(true);
    expect(shallowEqual([1], [1])).toBe(true);
  });
});
