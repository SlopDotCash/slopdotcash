import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { readLocalFile } from "../src/commands/seasonTable.ts";

describe("readLocalFile UTF-8", () => {
  test("refuses a local file that is not valid UTF-8 instead of mangling it", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-utf8-"));
    try {
      fs.writeFileSync(
        path.join(scratch, "seasons.json"),
        Buffer.concat([Buffer.from('{"theme":"caf'), Buffer.from([0xff]), Buffer.from('"}')]),
      );
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 100)).toEqual({
        ok: false,
        message: '--seasons path "seasons.json" is not valid UTF-8.',
        exitCode: 2,
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test("accepts a local file with valid multi-byte UTF-8 unchanged", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-utf8-"));
    try {
      const text = '{"theme":"café ☕"}';
      fs.writeFileSync(path.join(scratch, "seasons.json"), text);
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 100)).toEqual({ ok: true, text });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
