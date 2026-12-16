import { describe, expect, it } from "vitest";
import { codeImports } from "../src/scanner/inputs/paths.ts";
describe("scanner code imports", () => {
  it("a require.resolve specifier is a code import", () => {
    expect(codeImports('const target = require.resolve("./target.ts");')).toEqual(["./target.ts"]);
    expect(codeImports("const target = require.resolve(`./target.ts`);")).toEqual(["./target.ts"]);
    expect(codeImports('const target = require("./target.ts");')).toEqual(["./target.ts"]);
    expect(codeImports('const note = "require.resolve(\"./other.ts\")";')).toEqual([]);
  });
});
