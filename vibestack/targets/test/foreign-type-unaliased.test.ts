import { describe, expect, it } from "vitest";
import { parseGeneratedTs } from "../../gen/effect-ts.ts";

describe("parseGeneratedTs foreign type imports", () => {
  it("registers an unaliased foreign type under its own name", () => {
    const parsed = parseGeneratedTs('import { type Foo } from "./bar.ts";\n');
    expect(parsed.foreignTypes.get("Foo")).toEqual({ module: "./bar.ts", name: "Foo" });
  });
  it("still registers an aliased foreign type under the alias", () => {
    const parsed = parseGeneratedTs('import { type Foo as bar_Foo } from "./bar.ts";\n');
    expect(parsed.foreignTypes.get("bar_Foo")).toEqual({ module: "./bar.ts", name: "Foo" });
    expect(parsed.foreignTypes.has("Foo")).toBe(false);
  });
});
