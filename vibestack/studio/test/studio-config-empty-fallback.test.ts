import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readStudioConfig } from "../src/preview.ts";

describe("readStudioConfig", () => {
  it("an empty studio object in vibestack.json does not hide package.json overrides", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "studio-config-"));
    try {
      fs.writeFileSync(path.join(root, "vibestack.json"), JSON.stringify({ studio: {} }));
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ vibestack: { studio: { dev: "pnpm dev", components: false } } }));
      expect(readStudioConfig(root)).toEqual({ dev: "pnpm dev", components: false });
      fs.writeFileSync(path.join(root, "vibestack.json"), JSON.stringify({ studio: { check: "pnpm check" } }));
      expect(readStudioConfig(root)).toEqual({ check: "pnpm check" });
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
