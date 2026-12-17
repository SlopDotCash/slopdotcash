import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readVersionCache, writeVersionCache } from "../../version-check.ts";

describe("writeVersionCache", () => {
  it("removes its temp file when the rename cannot land", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "version-cache-"));
    const cacheFile = path.join(dir, "latest.json");
    fs.mkdirSync(cacheFile);
    writeVersionCache(cacheFile, { latest: "1.2.3", checkedAt: 1 });
    expect(fs.readdirSync(dir).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });
  it("still writes a readable cache entry", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "version-cache-"));
    const cacheFile = path.join(dir, "latest.json");
    writeVersionCache(cacheFile, { latest: "1.2.3", checkedAt: Date.now() });
    expect(readVersionCache(cacheFile)?.latest).toBe("1.2.3");
  });
});
