import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readLocalFile } from "../src/commands/seasonTable.ts";

describe("readLocalFile size limit", () => {
  it("reads within the limit and refuses past it", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "season-table-"));
    fs.writeFileSync(path.join(dir, "local.txt"), "hello world");
    expect(readLocalFile(dir, "--seasons", "local.txt", 11).ok).toBe(true);
    expect(readLocalFile(dir, "--seasons", "local.txt", 5).ok).toBe(false);
  });

  it("does not read without a measurable limit", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "season-table-"));
    fs.writeFileSync(path.join(dir, "local.txt"), "hello world");
    expect(readLocalFile(dir, "--seasons", "local.txt", Number.NaN).ok).toBe(false);
    expect(readLocalFile(dir, "--seasons", "local.txt", Number.POSITIVE_INFINITY).ok).toBe(false);
    expect(readLocalFile(dir, "--seasons", "local.txt", -1).ok).toBe(false);
  });
});
