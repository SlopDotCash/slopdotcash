import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadReviewedConfigs } from "./catalog.ts";

describe("reviewed config extension case", () => {
  it("loads a reviewed config named with an uppercase extension and tier suffix", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-jsonc-case-test-"));
    try {
      const wranglerDir = path.join(tmpDir, "apps", "x", "wrangler");
      fs.mkdirSync(wranglerDir, { recursive: true });
      fs.writeFileSync(
        path.join(wranglerDir, "x.Staging.JSONC"),
        '{"name":"x-staging","vars":{"SLOP_ENVIRONMENT":"staging"}}',
        "utf8",
      );
      fs.writeFileSync(path.join(wranglerDir, "notes.JSONCX"), '{"name":"ignored"}', "utf8");
      const reviewed = loadReviewedConfigs(tmpDir);
      expect(reviewed).toHaveLength(1);
      expect(reviewed[0]?.file.name).toBe("x-staging");
      expect(reviewed[0]?.environment).toBe("Staging");
      expect(reviewed[0]?.template).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
