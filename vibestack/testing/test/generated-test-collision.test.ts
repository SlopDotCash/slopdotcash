import { describe, expect, it } from "vitest";
import { generatedTestFiles } from "../generate.ts";

describe("generatedTestFiles", () => {
  it("gives colliding sources distinct generated test files", () => {
    const files = generatedTestFiles([
      ["src/foo.schema.ts", "src/foo.schema.test.ts"],
      ["src/foo.schema.vibe", "src/foo.schema.test.ts"],
    ]);
    expect(files.get("src/foo.schema.ts")).toBe("src/foo.schema.ts.test.ts");
    expect(files.get("src/foo.schema.vibe")).toBe("src/foo.schema.vibe.test.ts");
  });
  it("keeps a lone source's usual generated name", () => {
    const files = generatedTestFiles([["src/bar.contract.ts", "src/bar.contract.test.ts"]]);
    expect(files.get("src/bar.contract.ts")).toBe("src/bar.contract.test.ts");
  });
});
