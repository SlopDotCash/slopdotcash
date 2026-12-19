// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"
import { describe, expect, it } from "vitest";
import { shown } from "../src/kernels/vectors.ts";

describe("shown", () => {
  it("marks a value that contains itself instead of recursing forever", () => {
    const record: Record<string, unknown> = { name: "loop" };
    record.self = record;
    expect(shown(record)).toContain("$circular");
    const list: unknown[] = [1];
    list.push(list);
    expect(shown(list)).toContain("$circular");
    const map = new Map<string, unknown>();
    map.set("self", map);
    expect(shown(map)).toContain("$circular");
    const set = new Set<unknown>();
    set.add(set);
    expect(shown(set)).toContain("$circular");
    expect(shown(record)).not.toBe(shown({ $circular: true }));
  });

  it("still expands a shared value that is not its own ancestor", () => {
    const shared = { x: 1 };
    expect(shown({ a: shared, b: shared })).toBe(shown({ a: { x: 1 }, b: { x: 1 } }));
    expect(shown({ a: 1 })).toBe(shown({ a: 1 }));
  });
});
