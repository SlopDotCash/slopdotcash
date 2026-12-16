import { describe, expect, it } from "vitest";
import { revivedFromParts, writtenInParts } from "../src/collect/base/canonical.ts";

describe("canonical parts", () => {
  it("a record keeps its __proto__ field through a write and revive", () => {
    const input: unknown = JSON.parse('{"__proto__":{"polluted":1},"a":2}');
    const parts: string[] = [];
    const root: unknown = JSON.parse(writtenInParts(input, (part) => parts.push(part)));
    expect(root).toEqual(JSON.parse('{"__proto__":{"polluted":1},"a":2}'));
    const revived = revivedFromParts(root, parts.map((part) => JSON.parse(part) as unknown)) as Record<string, unknown>;
    expect(Object.hasOwn(revived, "__proto__")).toBe(true);
    expect(revived["__proto__"]).toEqual({ polluted: 1 });
    expect(revived["a"]).toBe(2);
  });
});
