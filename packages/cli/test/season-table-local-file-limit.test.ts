import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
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

  test("refuses bytes that are not UTF-8 and reads a BOM the way the remote reader does", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-utf8-"));
    try {
      fs.writeFileSync(path.join(scratch, "seasons.json"), Buffer.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d]));
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 100)).toEqual({
        ok: false,
        message: '--seasons path "seasons.json" is not valid UTF-8.',
        exitCode: 2,
      });
      fs.writeFileSync(path.join(scratch, "seasons.json"), "\uFEFF{\"a\":1}");
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 100)).toEqual({ ok: true, text: "{\"a\":1}" });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
