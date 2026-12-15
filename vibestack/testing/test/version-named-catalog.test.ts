import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { detectProjectVibestack } from "../../version-check.ts";

const roots: string[] = [];
function project(specifier: string, workspace: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "version-catalog-"));
  roots.push(root);
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ devDependencies: { vibestack: specifier } }));
  fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), workspace);
  return root;
}
afterAll(() => roots.forEach((root) => fs.rmSync(root, { recursive: true, force: true })));

describe("a named pnpm catalog", () => {
  it("resolves catalog:default from catalogs.default", () => {
    const root = project("catalog:default", "catalogs:\n  default:\n    vibestack: 1.2.3\n  other:\n    vibestack: 9.9.9\n");
    expect(detectProjectVibestack(root).specifier).toBe("1.2.3");
  });
  it("still resolves the unnamed catalog", () => {
    const root = project("catalog:", "catalog:\n  vibestack: 2.0.0\n");
    expect(detectProjectVibestack(root).specifier).toBe("2.0.0");
  });
});
