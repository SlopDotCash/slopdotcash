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

  it("resolves a bundled kind import to its nested std spec, not its basename", () => {
    const std = { tracked: new Set(["vibestack/std/kinds/endpoint.md", "vibestack/std/everything/plugin.md", "vibestack/std/net.md", "spec/net.md"]), packages: [] };
    assert.strictEqual(resolveSpecImport("spec/admission.md", "./kinds/endpoint", std), "vibestack/std/kinds/endpoint.md");
    assert.strictEqual(resolveSpecImport("spec/admission.md", "./everything/plugin", std), "vibestack/std/everything/plugin.md");
    assert.strictEqual(resolveSpecImport("spec/security/admission.md", "./net", std), "vibestack/std/net.md");
    assert.strictEqual(resolveSpecImport("spec/admission.md", "./net", std), "spec/net.md");
    assert.strictEqual(resolveSpecImport("spec/security/admission.md", "./missing/net", std), undefined);
  });
});
