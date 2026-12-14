// spec/fees/runtime.md, "The release variable gates production publication, never a running Worker"
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadReviewedConfigs } from "./catalog.ts";

const citation = `spec/fees/runtime.md, "The release variable gates production publication, never a running Worker"`;

describe("loadReviewedConfigs", () => {
  it(`reviews a wrangler config in any extension case (${citation})`, () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-config-case-"));
    try {
      const wranglerDir = path.join(tmpDir, "apps", "x", "wrangler");
      fs.mkdirSync(wranglerDir, { recursive: true });
      fs.writeFileSync(path.join(wranglerDir, "x.staging.JSONC"), '{ "name": "x-staging", "vars": { "SLOP_ENVIRONMENT": "staging" } }', "utf8");
      fs.writeFileSync(path.join(wranglerDir, "notes.txt"), "{}", "utf8");
      const reviewed = loadReviewedConfigs(tmpDir);
      expect(reviewed).toHaveLength(1);
      expect(reviewed[0]?.file.name).toBe("x-staging");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
