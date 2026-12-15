// spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
import { describe, expect, it } from "vitest";
import { changedFields } from "../src/screens/admin/editor.ts";

describe("changedFields", () => {
  it("does not report a field whose nested keys were only reordered", () => {
    expect(changedFields({ reward: { amount: 1, currency: "USDC" } }, { reward: { currency: "USDC", amount: 1 } })).toEqual([]);
    expect(changedFields({ tags: [{ a: 1, b: 2 }] }, { tags: [{ b: 2, a: 1 }] })).toEqual([]);
  });

  it("still reports real changes, additions and removals", () => {
    expect(changedFields({ reward: { amount: 1 } }, { reward: { amount: 2 } })).toEqual(["reward"]);
    expect(changedFields({ order: [1, 2] }, { order: [2, 1] })).toEqual(["order"]);
    expect(changedFields({ name: "a" }, { name: "a", extra: true })).toEqual(["extra"]);
    expect(changedFields({ name: "a", extra: true }, { name: "a" })).toEqual(["extra"]);
  });
});
