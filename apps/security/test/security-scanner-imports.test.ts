// spec/security/scanController.md, "A deployed release serves the scanner input list of its own commit"
import { describe, expect, it } from "vitest";
import { codeImports } from "../src/scanner/inputs/paths.ts";

describe('scanner import following (spec/security/scanController.md, "A deployed release serves the scanner input list of its own commit")', () => {
  it("does not mistake division after a postfix update or a trailing-dot number for a regex", () => {
    expect(codeImports('let count = 1; count++ / 2; const next = require("./next.ts");')).toEqual(["./next.ts"]);
    expect(codeImports('let count = 1; count-- / 2; const next = require("./next.ts");')).toEqual(["./next.ts"]);
    expect(codeImports('const half = 1. / 2; const next = require("./next.ts");')).toEqual(["./next.ts"]);
  });

  it("still masks a regex after throw or instanceof so example imports inside it stay ignored", () => {
    expect(codeImports('throw /from ".\\/gone.ts"/; const next = require("./next.ts");')).toEqual(["./next.ts"]);
    expect(codeImports('const check = value instanceof /from ".\\/gone.ts"/; const next = require("./next.ts");')).toEqual(["./next.ts"]);
  });
});
