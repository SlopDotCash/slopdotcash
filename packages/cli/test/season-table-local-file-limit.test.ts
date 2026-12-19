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

  test("strips one leading UTF-8 BOM while preserving inner BOMs and counting BOM bytes in the limit", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-bom-"));
    try {
      const singleBom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"theme":"a\uFEFFb"}', "utf8")]);
      fs.writeFileSync(path.join(scratch, "single-bom.json"), singleBom);
      expect(readLocalFile(scratch, "--seasons", "single-bom.json", 1024)).toEqual({
        ok: true,
        text: '{"theme":"a\uFEFFb"}',
      });

      const doubleBom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf, 0xef, 0xbb, 0xbf]), Buffer.from("{}", "utf8")]);
      fs.writeFileSync(path.join(scratch, "double-bom.json"), doubleBom);
      expect(readLocalFile(scratch, "--seasons", "double-bom.json", 1024)).toEqual({
        ok: true,
        text: "\uFEFF{}",
      });

      fs.writeFileSync(path.join(scratch, "bom-limit.json"), `\uFEFF${"x".repeat(97)}`);
      expect(readLocalFile(scratch, "--seasons", "bom-limit.json", 100)).toEqual({
        ok: true,
        text: "x".repeat(97),
      });

      fs.writeFileSync(path.join(scratch, "bom-over-limit.json"), `\uFEFF${"x".repeat(98)}`);
      expect(readLocalFile(scratch, "--seasons", "bom-over-limit.json", 100)).toEqual({
        ok: false,
        message: '--seasons path "bom-over-limit.json" is larger than 100 bytes.',
        exitCode: 2,
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
