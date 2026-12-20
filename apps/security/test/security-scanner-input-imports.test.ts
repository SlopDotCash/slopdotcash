import { assert, describe, it } from "@effect/vitest";
import { codeImports, resolveImport, resolveSpecImport } from "../src/scanner/inputs/paths.ts";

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

  it("resolves a standard spec only under its own name, not by basename of another path", () => {
    const specs = { tracked: new Set(["spec/security/sandbox.md", "vibestack/std/machine.md"]), packages: [] };
    assert.strictEqual(resolveSpecImport("spec/security/admission.md", "./sandbox", specs), "spec/security/sandbox.md");
    assert.strictEqual(resolveSpecImport("spec/security/admission.md", "./machine", specs), "vibestack/std/machine.md");
    assert.strictEqual(resolveSpecImport("spec/security/admission.md", "machine", specs), "vibestack/std/machine.md");
    for (const specifier of ["./nonexistent/machine", "../machine", "../../../etc/machine", "/etc/machine"])
      assert.strictEqual(resolveSpecImport("spec/security/admission.md", specifier, specs), undefined, specifier);
  });
});
