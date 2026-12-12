import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { readLocalFile } from "../src/commands/seasonTable.ts";

describe("readLocalFile BOM handling", () => {
  test("strips one leading BOM so a local JSON file parses like its remote counterpart", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-bom-"));
    try {
      fs.writeFileSync(path.join(scratch, "seasons.json"), "\uFEFF{\"schemaVersion\":\"1\",\"seasons\":[]}");
      const read = readLocalFile(scratch, "--seasons", "seasons.json");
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
      expect(readLocalFile(scratch, "--seasons", "seasons.json")).toEqual({
        ok: true,
        text: "\uFEFF{\"note\":\"a\uFEFFb\"}",
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
