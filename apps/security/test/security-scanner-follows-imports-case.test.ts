// spec/security/scanController.md, "A deployed release serves the scanner input list of its own commit"
import { describe, expect, it } from "vitest";
import { followsImports } from "../src/scanner/inputs/paths.ts";

const citation = `spec/security/scanController.md, "A deployed release serves the scanner input list of its own commit"`;

describe("followsImports", () => {
  it(`follows imports of a source file in any extension case (${citation})`, () => {
    expect(["src/a.ts", "src/a.TS", "src/a.Vibe", "src/a.MD", "src/a.md", "src/a.txt", "src/a.ts.bak"].map((path) => followsImports(path))).toEqual([true, true, true, true, true, false, false]);
  });
});
