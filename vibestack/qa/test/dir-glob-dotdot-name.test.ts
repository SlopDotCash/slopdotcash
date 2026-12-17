import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { expandDirGlob } from "../stories.ts";
describe("expandDirGlob", () => {
  it("keeps a directory whose name merely starts with two dots", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-glob-"));
    try {
      fs.mkdirSync(path.join(root, "..foo"));
      fs.mkdirSync(path.join(root, "bar"));
      expect(expandDirGlob(root, "..*")).toEqual(["..foo"]);
      expect(expandDirGlob(root, "../*")).toEqual([]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
