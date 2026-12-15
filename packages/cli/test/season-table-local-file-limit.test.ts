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

  test('refuses a local seasons, leaderboard, or registry file that is not valid UTF-8 instead of replacing bytes (spec/points/seasons.md, "Story: Rank a season by accepted-work Points"; spec/settlement/treasuryPools.md, "Story: Fund sponsored pools from the treasury under seven rules")', () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-local-utf8-"));
    try {
      const invalid = Buffer.concat([Buffer.from('{"theme":"caf', "utf8"), Buffer.from([0xe9]), Buffer.from('"}', "utf8")]);
      fs.writeFileSync(path.join(scratch, "seasons.json"), invalid);
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 1024)).toEqual({
        ok: false,
        message: '--seasons path "seasons.json" is not valid UTF-8.',
        exitCode: 2,
      });
      const valid = '{"theme":"café"}';
      fs.writeFileSync(path.join(scratch, "seasons.json"), valid);
      expect(readLocalFile(scratch, "--seasons", "seasons.json", 1024)).toEqual({ ok: true, text: valid });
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
});
