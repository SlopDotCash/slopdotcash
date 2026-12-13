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
  test("reads a local file named past padding, as the other cli flags are read", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-limit-"));
    try {
      fs.writeFileSync(path.join(scratch, "seasons.json"), "{}");
      expect(readLocalFile(scratch, "--seasons", "  seasons.json  ", 100)).toEqual({ ok: true, text: "{}" });
      expect(readLocalFile(scratch, "--seasons", "  missing.json  ", 100)).toEqual({
        ok: false,
        message: '--seasons path "missing.json" was not found.',
        exitCode: 2,
      });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
