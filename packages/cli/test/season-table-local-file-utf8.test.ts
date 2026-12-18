import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { readLocalFile } from "../src/commands/seasonTable.ts";

describe("readLocalFile UTF-8 validation", () => {
  test("refuses a local file whose bytes are not valid UTF-8 instead of replacing them", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-utf8-"));
    try {
      fs.writeFileSync(
        path.join(scratch, "seasons.json"),
        Buffer.concat([Buffer.from('{"id":"caf'), Buffer.from([0xe9]), Buffer.from('"}')]),
      );
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 1024)).toEqual({
        ok: false,
        message: '--seasons path "seasons.json" is not valid UTF-8.',
        exitCode: 2,
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("still reads valid multibyte UTF-8", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-utf8-"));
    try {
      const text = '{"id":"café"}';
      fs.writeFileSync(path.join(scratch, "seasons.json"), text);
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 1024)).toEqual({ ok: true, text });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
