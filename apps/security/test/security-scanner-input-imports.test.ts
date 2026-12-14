import { assert, describe, it } from "@effect/vitest";
import { resolveImport, type Workspace } from "../src/scanner/inputs/paths.ts";

function exporting(exports: Readonly<Record<string, unknown>>): Workspace {
  return {
    tracked: new Set(["packages/demo/src/esm.ts", "packages/demo/src/cjs.ts", "packages/demo/src/worker.ts", "packages/demo/src/types.d.ts"]),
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
  it("follows the first runtime export condition in manifest order, never types or a condition no runtime resolves", () => {
    assert.deepStrictEqual(
      [
        demo({ ".": { import: "./src/esm.ts", default: "./src/cjs.ts" } }),
        demo({ ".": { default: "./src/cjs.ts", import: "./src/esm.ts" } }),
        demo({ ".": { worker: "./src/worker.ts", default: "./src/cjs.ts" } }),
        demo({ ".": { browser: "./src/esm.ts", default: "./src/cjs.ts" } }),
        demo({ ".": { types: "./src/types.d.ts" } }),
      ],
      [file("esm.ts"), file("cjs.ts"), file("worker.ts"), file("cjs.ts"), { kind: "unresolved" }],
    );
  });

  it("resolves an array target to its first valid entry and does not fall back past a missing file", () => {
    assert.deepStrictEqual(
      [
        demo({ ".": ["./src/esm.ts", "./src/cjs.ts"] }),
        demo({ ".": ["src/esm.ts", { browser: "./src/esm.ts" }, "./src/cjs.ts"] }),
        demo({ ".": ["./src/missing.ts", "./src/cjs.ts"] }),
      ],
      [file("esm.ts"), file("cjs.ts"), { kind: "unresolved" }],
    );
  });
});
