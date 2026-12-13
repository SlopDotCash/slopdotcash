import { assert, describe, it } from "@effect/vitest";
import { codeImports, resolveImport } from "../src/scanner/inputs/paths.ts";
import { bulkClass, surfacesOf } from "../src/scanner/inspect/surfaces.ts";

const workspace = { tracked: new Set(["apps/security/src/target.ts"]), packages: [] };

describe('Scanner input imports (spec/security/scanController.md, "A deployed release serves the scanner input list of its own commit")', () => {
  it("keeps the specifier when a long comment or whitespace gap follows the import keyword", () => {
    const gap = "x".repeat(200);
    assert.deepStrictEqual(
      [
        codeImports(`import value from /* ${gap} */ "./target.ts";`),
        codeImports(`import /* ${gap} */ "./target.ts";`),
        codeImports(`export { value } from /* ${gap} */ "./target.ts";`),
        codeImports(`const loaded = import(/* ${gap} */ "./target.ts");`),
        codeImports("const loaded = require(/* " + gap + ' */ "./target.ts");'),
        codeImports(`import value from${" ".repeat(200)}"./target.ts";`),
        codeImports(`import value from /* ${gap} */ "./target.ts"; const note = "from "./other.ts"";`),
      ],
      [["./target.ts"], ["./target.ts"], ["./target.ts"], ["./target.ts"], ["./target.ts"], ["./target.ts"], ["./target.ts"]],
    );
  });

  it("refuses blank, rooted, and scheme specifiers instead of treating them as external", () => {
    assert.deepStrictEqual(
      ["   ", ".", "..", "/packages/platform/src/index.ts", "file:///etc/passwd"].map((specifier) => resolveImport("apps/security/src/a.ts", specifier, workspace).kind),
      ["unresolved", "unresolved", "unresolved", "unresolved", "unresolved"],
    );
    assert.strictEqual(resolveImport("apps/security/src/a.ts", "effect", workspace).kind, "external");
    assert.strictEqual(resolveImport("apps/security/src/a.ts", "node:fs", workspace).kind, "external");
    assert.strictEqual(resolveImport("apps/security/src/a.ts", "cloudflare:workers", workspace).kind, "external");
  });
});

describe('bulk json classification (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("does not bulk-classify json under a nested .github directory as data", () => {
    const nested = "packages/x/.github/data.json";
    const root = ".github/data.json";
    const plain = "packages/x/data.json";
    assert.deepStrictEqual(
      [bulkClass(nested, surfacesOf(nested)), bulkClass(root, surfacesOf(root)), bulkClass(plain, surfacesOf(plain))],
      [null, null, "data"],
    );
  });
});
