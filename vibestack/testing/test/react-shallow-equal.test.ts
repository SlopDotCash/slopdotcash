import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { reactHook } from "../../gen/react.ts";

const machine = "export function step(current: State, event: Event): State { return current; }\n";
const hook = reactHook("ledger", "spec/ledger.md", machine, "plain", "ts") ?? "";
const start = hook.indexOf("export function shallowEqual");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-shallow-"));
fs.writeFileSync(path.join(dir, "shallow.ts"), hook.slice(start, hook.indexOf("\n}\n", start) + 3));
const { shallowEqual } = (await import(pathToFileURL(path.join(dir, "shallow.ts")).href)) as {
  shallowEqual: (a: unknown, b: unknown) => boolean;
};

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("the generated shallowEqual", () => {
  it("does not call two different Maps, Sets, Dates or RegExps equal", () => {
    expect(shallowEqual(new Map([["a", 1]]), new Map([["b", 2]]))).toBe(false);
    expect(shallowEqual(new Map([["a", 1]]), new Map([["a", 2]]))).toBe(false);
    expect(shallowEqual(new Set([1]), new Set([2]))).toBe(false);
    expect(shallowEqual(new Date(0), new Date(86_400_000))).toBe(false);
    expect(shallowEqual(/a/g, /a/i)).toBe(false);
    expect(shallowEqual(new Error("a"), new Error("b"))).toBe(false);
    expect(shallowEqual(new Map(), {})).toBe(false);
  });

  it("still calls equal Maps, Sets, Dates and RegExps equal", () => {
    expect(shallowEqual(new Map([["a", 1]]), new Map([["a", 1]]))).toBe(true);
    expect(shallowEqual(new Set([1, 2]), new Set([2, 1]))).toBe(true);
    expect(shallowEqual(new Date(5), new Date(5))).toBe(true);
    expect(shallowEqual(/a/gi, /a/ig)).toBe(true);
  });

  it("compares plain objects and arrays by their own enumerable keys", () => {
    const sym = Symbol("s");
    expect(shallowEqual({ a: 1, b: "x" }, { a: 1, b: "x" })).toBe(true);
    expect(shallowEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(shallowEqual(Object.assign(Object.create(null), { a: 1 }), { a: 1 })).toBe(true);
    expect(shallowEqual([1, 2], [1, 2])).toBe(true);
    expect(shallowEqual([1, 2], [1, 3])).toBe(false);
    expect(shallowEqual({ [sym]: 1 }, { [sym]: 2 })).toBe(false);
    expect(shallowEqual(Object.assign([1], { foo: 1 }), Object.assign([1], { foo: 2 }))).toBe(false);
    const hidden = { y: 1 };
    Object.defineProperty(hidden, "x", { value: 1, enumerable: false });
    expect(shallowEqual({ x: 1 }, hidden)).toBe(false);
    expect(shallowEqual(hidden, { x: 1 })).toBe(false);
    const hiddenSym = { y: 1 };
    Object.defineProperty(hiddenSym, sym, { value: 1, enumerable: false });
    expect(shallowEqual({ [sym]: 1 }, hiddenSym)).toBe(false);
    expect(shallowEqual(hiddenSym, { [sym]: 1 })).toBe(false);
  });
});
