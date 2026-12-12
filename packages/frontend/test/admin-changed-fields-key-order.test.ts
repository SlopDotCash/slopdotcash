import { describe, expect, it } from "vitest";
import { changedFields } from "../src/screens/admin/editor.ts";

describe("changedFields", () => {
  it("reordering nested manifest keys is not a change", () => {
    expect(changedFields({ links: { site: "a", docs: "b" } }, { links: { docs: "b", site: "a" } })).toEqual([]);
    expect(changedFields({ tags: [{ name: "x", kind: "y" }] }, { tags: [{ kind: "y", name: "x" }] })).toEqual([]);
  });

  it("still reports real changes, including array order", () => {
    expect(changedFields({ links: { site: "a" } }, { links: { site: "b" } })).toEqual(["links"]);
    expect(changedFields({ tags: ["a", "b"] }, { tags: ["b", "a"] })).toEqual(["tags"]);
    expect(changedFields({ name: "a" }, { name: "a", headline: "h" })).toEqual(["headline"]);
  });
});
