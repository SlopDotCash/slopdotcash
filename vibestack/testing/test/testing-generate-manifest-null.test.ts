import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readCachedResult } from "../generate.ts";

describe("readCachedResult", () => {
  it("treats a null manifest as no cache instead of throwing", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-gen-"));
    const manifest = path.join(dir, "manifest.json");
    fs.writeFileSync(manifest, "null");
    expect(readCachedResult(dir, manifest, "hash")).toBeUndefined();
    fs.writeFileSync(manifest, JSON.stringify({ generator: 1, inputHash: "hash", files: {}, skipped: [null] }));
    expect(readCachedResult(dir, manifest, "hash")).toBeUndefined();
  });
});
