import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { packageVersion } from "../../toolchain.ts";

function fixture(body: string): string {
  const root = mkdtempSync(path.join(tmpdir(), "vibe-pkgver-"));
  const dir = path.join(root, "node_modules", "dep-x");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "package.json"), body);
  return root;
}

describe("packageVersion", () => {
  it("falls back to the bare name for malformed or versionless package.json", () => {
    expect(packageVersion("dep-x", fixture("{ not json"))).toBe("dep-x");
    expect(packageVersion("dep-x", fixture(JSON.stringify({ name: "dep-x" })))).toBe("dep-x");
    expect(packageVersion("dep-x", fixture(JSON.stringify({ version: 3 })))).toBe("dep-x");
  });
  it("still reports a real version", () => {
    expect(packageVersion("dep-x", fixture(JSON.stringify({ version: "1.2.3" })))).toBe("dep-x@1.2.3");
  });
});
