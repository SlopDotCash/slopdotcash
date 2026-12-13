import { assert, describe, it } from "@effect/vitest";
import { resolveImport, specImports } from "../src/scanner/inputs/paths.ts";

const workspace = { tracked: new Set(["apps/security/src/target.ts"]), packages: [] };

describe('Scanner input imports (spec/security/scanController.md, "A deployed release serves the scanner input list of its own commit")', () => {
  it("refuses a package-internal import instead of treating it as external", () => {
    assert.strictEqual(resolveImport("apps/security/src/a.ts", "#internal/target.ts", workspace).kind, "unresolved");
    assert.strictEqual(resolveImport("apps/security/src/a.ts", "effect", workspace).kind, "external");
    assert.strictEqual(resolveImport("apps/security/src/a.ts", "node:fs", workspace).kind, "external");
    assert.strictEqual(resolveImport("apps/security/src/a.ts", "cloudflare:workers", workspace).kind, "external");
    assert.deepStrictEqual(resolveImport("apps/security/src/a.ts", "./target.ts", workspace), {
      kind: "file",
      path: "apps/security/src/target.ts",
    });
  });

  it("extracts Quint spec imports from a CRLF fence", () => {
    assert.deepStrictEqual(specImports("```quint\r\nimport helper from \"./helper\"\r\n```\r\n"), ["./helper"]);
    assert.deepStrictEqual(specImports("```quint\nimport helper from \"./helper\"\n```\n"), ["./helper"]);
  });
});
