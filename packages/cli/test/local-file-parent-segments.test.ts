import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { readLocalFile } from "../src/commands/seasonTable.ts";

test('rejects a regular file used as a directory segment (spec/points/seasons.md, "Story: Rank a season by accepted-work Points"; spec/settlement/treasuryPools.md, "Story: Fund sponsored pools from the treasury under seven rules")', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-file-segments-"));
  try {
    fs.writeFileSync(path.join(scratch, "data.json"), "{}");
    const separators = process.platform === "win32" ? ["/", "\\"] : ["/"];
    for (const separator of separators) {
      for (const file of [
        `data.json${separator}`,
        `data.json${separator}.`,
        `data.json${separator}..${separator}data.json`,
      ]) {
        expect(readLocalFile(scratch, "--seasons", file, 1024)).toEqual({
          ok: false,
          message: `--seasons path "${file}" was not found.`,
          exitCode: 2,
        });
      }
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('keeps directory segments, repeated separators and valid parent traversal usable (spec/points/seasons.md, "Story: Rank a season by accepted-work Points")', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-directory-segments-"));
  try {
    fs.mkdirSync(path.join(scratch, "nested"));
    fs.writeFileSync(path.join(scratch, "data.json"), "{}");
    for (const file of ["nested/../data.json", "nested//../data.json", "./data.json"]) {
      expect(readLocalFile(scratch, "--seasons", file, 1024)).toEqual({ ok: true, text: "{}" });
    }
    expect(readLocalFile(scratch, "--registry", "nested/", 1024)).toEqual({
      ok: false,
      message: '--registry path "nested/" is not a file.',
      exitCode: 2,
    });
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});
