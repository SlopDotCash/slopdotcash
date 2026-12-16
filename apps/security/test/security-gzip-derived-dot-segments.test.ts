import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { expandGzipInputs } from "../src/scanner/inspect/gzip.ts";
describe("gzip derived path segments", () => {
  it("dot segments in the logical name stay inside the derived namespace", () => {
    const bytes = new Uint8Array(gzipSync(new TextEncoder().encode("export const x = 1;\n")));
    const expanded = expandGzipInputs([{ path: "../../evil.js.gz", bytes }], () => false);
    const derived = expanded.derivedFiles[0];
    expect(derived?.path).toMatch(/^\/slop-scan\/gzip\/[0-9a-f]{64}\/evil\.js\.bin$/u);
    expect(derived?.path.split("/")).not.toContain("..");
  });
  it("ordinary names keep their derived path", () => {
    const bytes = new Uint8Array(gzipSync(new TextEncoder().encode("export const x = 1;\n")));
    const expanded = expandGzipInputs([{ path: "src/app.js.gz", bytes }], () => true);
    expect(expanded.derivedFiles[0]?.path).toMatch(/^\/slop-scan\/gzip\/[0-9a-f]{64}\/src\/app\.js$/u);
  });
});
