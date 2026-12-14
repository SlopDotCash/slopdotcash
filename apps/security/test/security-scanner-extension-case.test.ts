// spec/security/scanController.md, "A deployed release serves the scanner input list of its own commit"
import { assert, describe, it } from "@effect/vitest";
import { followsImports, inScannerDirectory } from "../src/scanner/inputs/paths.ts";

const citation = 'spec/security/scanController.md, "A deployed release serves the scanner input list of its own commit"';

describe("scanner path extensions", () => {
  it(`reads a code or Markdown extension in any letter case (${citation})`, () => {
    assert.deepStrictEqual(
      {
        markdown: followsImports("spec/example.MD"),
        code: followsImports("apps/security/src/scanner/example.TS"),
        generator: followsImports("vibestack/example.ts"),
        other: followsImports("apps/security/src/scanner/example.txt"),
        listedCode: inScannerDirectory("apps/security/src/scanner/example.ts"),
        listedMarkdown: inScannerDirectory("apps/security/src/scanner/example.MD"),
        listedTest: inScannerDirectory("apps/security/src/scanner/example.TEST.TS"),
      },
      {
        markdown: true,
        code: true,
        generator: false,
        other: false,
        listedCode: true,
        listedMarkdown: false,
        listedTest: false,
      },
    );
  });
});
