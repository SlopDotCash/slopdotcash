import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { readLocalFile } from "../src/commands/seasonTable.ts";

describe("readLocalFile UTF-8 decoding", () => {
  test("refuses a local file whose bytes are not valid UTF-8 instead of mangling them", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-utf8-"));
    try {
      const bytes = Buffer.concat([Buffer.from('{"id":"caf'), Buffer.from([0xe9]), Buffer.from('"}')]);
      fs.writeFileSync(path.join(scratch, "seasons.json"), bytes);
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 1024)).toEqual({
        ok: false,
        message: '--seasons path "seasons.json" is not valid UTF-8.',
        exitCode: 2,
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("still reads a local file with valid non-ASCII UTF-8", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-utf8-"));
    try {
      fs.writeFileSync(path.join(scratch, "seasons.json"), '{"id":"café"}');
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 1024)).toEqual({
        ok: true,
        text: '{"id":"café"}',
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
