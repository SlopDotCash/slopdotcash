import { describe, expect, it } from "vitest";
import { specOrder } from "../src/markdown.ts";

describe("specOrder", () => {
  it("lists a directory index before the specs in it", () => {
    expect(specOrder("spec/index.md", "spec/a.md")).toBeLessThan(0);
    expect(["spec/b.md", "spec/index.md", "spec/a.md"].sort(specOrder)).toEqual(["spec/index.md", "spec/a.md", "spec/b.md"]);
  });

  it("orders by code units, not the runtime collation", () => {
    expect(specOrder("spec/a_b.md", "spec/a-b.md")).toBeGreaterThan(0);
    expect(specOrder("spec/Z.md", "spec/a.md")).toBeLessThan(0);
    expect(specOrder("spec/a.md", "spec/a.md")).toBe(0);
  });
});
