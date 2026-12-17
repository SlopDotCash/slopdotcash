import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveRelativeImport } from "../vite.ts";
describe("resolveRelativeImport specifier suffixes", () => {
  it("resolves query, fragment, and trailing-slash imports", () => {
    const root = mkdtempSync(join(tmpdir(), "vibestack-vite-import-"));
    const from = join(root, "main.ts");
    writeFileSync(from, ""); writeFileSync(join(root, "foo.ts"), "");
    mkdirSync(join(root, "bar")); writeFileSync(join(root, "bar", "index.ts"), "");
    expect(resolveRelativeImport(from, "./foo?raw")).toBe(join(root, "foo.ts"));
    expect(resolveRelativeImport(from, "./foo#fragment")).toBe(join(root, "foo.ts"));
    expect(resolveRelativeImport(from, "./bar/")).toBe(join(root, "bar", "index.ts"));
    expect(resolveRelativeImport(from, "./missing?raw")).toBeUndefined();
    expect(resolveRelativeImport(from, "react")).toBeUndefined();
  });
});
