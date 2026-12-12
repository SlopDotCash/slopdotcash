import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { maxPublicJsonBytes } from "../src/commands/publicRead.ts";
import { readLocalFile } from "../src/commands/seasonTable.ts";

describe("readLocalFile byte limit", () => {
  test("refuses a local file larger than the limit its remote counterpart carries", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-limit-"));
    try {
      fs.writeFileSync(path.join(scratch, "seasons.json"), "x".repeat(101));
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 100)).toEqual({
        ok: false,
        message: '--seasons path "seasons.json" is larger than 100 bytes.',
        exitCode: 2,
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("accepts a local file at the exact byte limit", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-limit-"));
    try {
      const text = "é".repeat(50);
      fs.writeFileSync(path.join(scratch, "seasons.json"), text);
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 100)).toEqual({ ok: true, text });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("strips one leading BOM so a local JSON file parses like its remote counterpart", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-bom-"));
    try {
      fs.writeFileSync(path.join(scratch, "seasons.json"), "\uFEFF{\"schemaVersion\":\"1\",\"seasons\":[]}");
      const read = readLocalFile(scratch, "--seasons", "seasons.json", maxPublicJsonBytes);
      expect(read).toEqual({ ok: true, text: "{\"schemaVersion\":\"1\",\"seasons\":[]}" });
      if (read.ok) expect(JSON.parse(read.text)).toEqual({ schemaVersion: "1", seasons: [] });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("leaves a BOM elsewhere in the document untouched and strips only one leading BOM", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-bom-"));
    try {
      fs.writeFileSync(path.join(scratch, "seasons.json"), "\uFEFF\uFEFF{\"note\":\"a\uFEFFb\"}");
      expect(readLocalFile(scratch, "--seasons", "seasons.json", maxPublicJsonBytes)).toEqual({
        ok: true,
        text: "\uFEFF{\"note\":\"a\uFEFFb\"}",
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
