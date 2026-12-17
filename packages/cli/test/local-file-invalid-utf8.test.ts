import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { readLocalFile } from "../src/commands/seasonTable.ts";

describe("readLocalFile text decoding", () => {
  test("refuses a local file that is not valid UTF-8 instead of reading replacement characters", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-utf8-"));
    try {
      fs.writeFileSync(path.join(scratch, "seasons.json"), Buffer.from([0x7b, 0x22, 0x73, 0x65, 0x61, 0x73, 0x6f, 0x6e, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d]));
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 1024)).toEqual({
        ok: false,
        message: '--seasons path "seasons.json" is not valid UTF-8.',
        exitCode: 2,
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("reads valid UTF-8 and keeps a byte order mark as it did before", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-utf8-"));
    try {
      fs.writeFileSync(path.join(scratch, "seasons.json"), '{"season":"été"}');
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 1024)).toEqual({ ok: true, text: '{"season":"été"}' });
      fs.writeFileSync(path.join(scratch, "seasons.json"), Buffer.from([0xef, 0xbb, 0xbf, 0x7b, 0x7d]));
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 1024)).toEqual({ ok: true, text: "\uFEFF{}" });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
