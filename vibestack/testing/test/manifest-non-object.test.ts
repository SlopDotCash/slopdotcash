import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { manifest, packageScripts } from "../../util.ts";

describe("manifest of a non-object package.json", () => {
  it("reads as no manifest instead of crashing its readers", () => {
    const root = mkdtempSync(join(tmpdir(), "manifest-null-"));
    try {
      for (const contents of ["null", '"hello"', "[1,2]"]) {
        writeFileSync(join(root, "package.json"), contents);
        expect(manifest(root)).toEqual({});
        expect(packageScripts(root)).toEqual({});
      }
      writeFileSync(join(root, "package.json"), JSON.stringify({ scripts: { dev: "vite" } }));
      expect(packageScripts(root)).toEqual({ dev: "vite" });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
