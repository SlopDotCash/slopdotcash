import { assert, describe, it } from "@effect/vitest";
import { codeImports, resolveImport, type Workspace } from "../src/scanner/inputs/paths.ts";

const workspace = { tracked: new Set(["apps/security/src/target.ts"]), packages: [] };

function exporting(exports: Readonly<Record<string, unknown>>): Workspace {
  return {
    tracked: new Set(["packages/demo/src/esm.ts", "packages/demo/src/cjs.ts", "packages/demo/src/worker.ts", "packages/demo/src/node.ts", "packages/demo/src/types.d.ts"]),
    packages: [{ name: "@repo/demo", directory: "packages/demo", exports }],
  };
}

function demo(exports: Readonly<Record<string, unknown>>) {
  return resolveImport("apps/security/src/main.ts", "@repo/demo", exporting(exports));
}

function file(path: string) {
  return { kind: "file", path: `packages/demo/src/${path}`, manifest: "packages/demo/package.json" };
}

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
      ["   ", ".", "..", "/packages/platform/src/index.ts", "file:///etc/passwd"].map((specifier) => resolveImport("apps/security/src/a.ts", specifier, workspace)),
      [[{ kind: "unresolved" }], [{ kind: "unresolved" }], [{ kind: "unresolved" }], [{ kind: "unresolved" }], [{ kind: "unresolved" }]],
    );
    assert.deepStrictEqual(resolveImport("apps/security/src/a.ts", "effect", workspace), [{ kind: "external" }]);
    assert.deepStrictEqual(resolveImport("apps/security/src/a.ts", "node:fs", workspace), [{ kind: "external" }]);
    assert.deepStrictEqual(resolveImport("apps/security/src/a.ts", "cloudflare:workers", workspace), [{ kind: "external" }]);
  });

  it("lists the file each worker and program build loads, in manifest condition order, never types or a condition no build resolves", () => {
    assert.deepStrictEqual(
      [
        demo({ ".": { import: "./src/esm.ts", default: "./src/cjs.ts" } }),
        demo({ ".": { default: "./src/cjs.ts", import: "./src/esm.ts" } }),
        demo({ ".": { worker: "./src/worker.ts", default: "./src/cjs.ts" } }),
        demo({ ".": { node: "./src/node.ts", workerd: "./src/worker.ts" } }),
        demo({ ".": { browser: "./src/esm.ts", default: "./src/cjs.ts" } }),
        demo({ ".": { types: "./src/types.d.ts" } }),
      ],
      [[file("esm.ts")], [file("cjs.ts")], [file("worker.ts"), file("cjs.ts")], [file("worker.ts"), file("node.ts")], [file("cjs.ts")], [{ kind: "unresolved" }]],
    );
  });

  it("resolves an array target to its first valid entry and does not fall back past a missing file", () => {
    assert.deepStrictEqual(
      [
        demo({ ".": ["./src/esm.ts", "./src/cjs.ts"] }),
        demo({ ".": ["src/esm.ts", { browser: "./src/esm.ts" }, "./src/cjs.ts"] }),
        demo({ ".": ["./src/missing.ts", "./src/cjs.ts"] }),
      ],
      [[file("esm.ts")], [file("cjs.ts")], [{ kind: "unresolved" }]],
    );
  });

  it("refuses the import when one build's condition target is untracked and the other's is tracked", () => {
    assert.deepStrictEqual(demo({ ".": { node: "./src/missing.ts", default: "./src/cjs.ts" } }), [file("cjs.ts"), { kind: "unresolved" }]);
  });
});
