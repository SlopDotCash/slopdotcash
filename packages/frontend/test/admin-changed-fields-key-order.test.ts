// spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
import { describe, expect, it } from "vitest";
import { changedFields } from "../src/screens/admin/editor.ts";

describe("admin changed fields", () => {
  it("does not report a field whose nested keys were only reordered", () => {
    const current = { name: "x", reward: { kind: "monthly-pool", chain: "base", cap: 5 } };
    const next = { name: "x", reward: { cap: 5, chain: "base", kind: "monthly-pool" } };
    expect(changedFields(current, next)).toEqual([]);
  });
  it("still reports a field whose value really changed", () => {
    const current = { name: "x", reward: { kind: "monthly-pool", cap: 5 } };
    const next = { name: "x", reward: { cap: 6, kind: "monthly-pool" } };
    expect(changedFields(current, next)).toEqual(["reward"]);
  });
});
