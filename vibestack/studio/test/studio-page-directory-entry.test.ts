import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { verifyPageFiles } from "../pack-page.ts";

const tempDirs: string[] = [];
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("verifyPageFiles", () => {
  it("refuses a manifest entry that names a directory", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-studio-page-"));
    tempDirs.push(dir);
    const page = path.join(dir, "page");
    fs.mkdirSync(path.join(page, "assets"), { recursive: true });
    fs.writeFileSync(path.join(page, "index.html"), "<!doctype html>");
    fs.writeFileSync(page + ".files.json", JSON.stringify(["assets", "index.html"]));
    expect(() => verifyPageFiles(page)).toThrow(/not a regular file/);
  });

  it("still accepts regular files", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-studio-page-"));
    tempDirs.push(dir);
    const page = path.join(dir, "page");
    fs.mkdirSync(page, { recursive: true });
    fs.writeFileSync(path.join(page, "index.html"), "<!doctype html>");
    fs.writeFileSync(page + ".files.json", JSON.stringify(["index.html"]));
    expect(verifyPageFiles(page)).toEqual(["index.html"]);
  });
});
