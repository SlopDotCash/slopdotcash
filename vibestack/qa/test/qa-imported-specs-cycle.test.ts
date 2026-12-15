import { describe, expect, it } from "vitest";
import { transitiveImportedSpecs } from "../stories.ts";

describe("transitiveImportedSpecs", () => {
  it("a spec in an import cycle does not import itself", () => {
    const a = { name: "a", file: "spec/a.md", imports: ["b"], kinds: [] };
    const b = { name: "b", file: "spec/b.md", imports: ["a"], kinds: [] };
    const byName = new Map([[a.name, a], [b.name, b]]);
    expect(transitiveImportedSpecs(a as never, byName as never)).toEqual(["spec/b.md"]);
    expect(transitiveImportedSpecs(b as never, byName as never)).toEqual(["spec/a.md"]);
  });
});
