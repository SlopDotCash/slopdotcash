import { assert, describe, it } from "@effect/vitest";
import { resolveImport, type Workspace } from "../src/scanner/inputs/paths.ts";


function workspace(exports: Readonly<Record<string, unknown>>): Workspace {
  return {
    tracked: new Set(["packages/demo/src/esm.ts", "packages/demo/src/cjs.ts", "packages/demo/src/types.d.ts"]),
    packages: [{ name: "@repo/demo", directory: "packages/demo", exports }],
  };
}

describe("scanner export target resolution", () => {
  it(`follows the manifest condition order instead of a fixed priority (spec/security/scanController.md, "A deployed release serves the scanner input list of its own commit")`, () => {
    assert.deepStrictEqual(
      resolveImport("apps/security/src/main.ts", "@repo/demo", workspace({ ".": { import: "./src/esm.ts", default: "./src/cjs.ts" } })),
      { kind: "file", path: "packages/demo/src/esm.ts", manifest: "packages/demo/package.json" },
    );
    assert.deepStrictEqual(
      resolveImport("apps/security/src/main.ts", "@repo/demo", workspace({ ".": { default: "./src/cjs.ts", import: "./src/esm.ts" } })),
      { kind: "file", path: "packages/demo/src/cjs.ts", manifest: "packages/demo/package.json" },
    );
  });

  it(`resolves an array target to its first entry and never follows types (spec/security/scanController.md, "A deployed release serves the scanner input list of its own commit")`, () => {
    assert.deepStrictEqual(
      resolveImport("apps/security/src/main.ts", "@repo/demo", workspace({ ".": ["./src/esm.ts", "./src/cjs.ts"] })),
      { kind: "file", path: "packages/demo/src/esm.ts", manifest: "packages/demo/package.json" },
    );
    assert.deepStrictEqual(
      resolveImport("apps/security/src/main.ts", "@repo/demo", workspace({ ".": ["./src/missing.ts", "./src/cjs.ts"] })),
      { kind: "file", path: "packages/demo/src/cjs.ts", manifest: "packages/demo/package.json" },
    );
    assert.deepStrictEqual(
      resolveImport("apps/security/src/main.ts", "@repo/demo", workspace({ ".": { browser: "./src/esm.ts", default: "./src/cjs.ts" } })),
      { kind: "file", path: "packages/demo/src/cjs.ts", manifest: "packages/demo/package.json" },
    );
    assert.deepStrictEqual(
      resolveImport("apps/security/src/main.ts", "@repo/demo", workspace({ ".": { types: "./src/types.d.ts" } })),
      { kind: "unresolved" },
    );
  });
});
