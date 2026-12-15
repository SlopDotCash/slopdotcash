import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dirsUnder } from "../depot.ts";

describe("dirsUnder", () => {
  it("lists nothing below the root at a negative depth", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "dirs-under-"));
    try {
      fs.mkdirSync(path.join(root, "a", "b"), { recursive: true });
      expect(dirsUnder(root, -1)).toEqual([""]);
      expect(dirsUnder(root, 1)).toEqual(["", "a"]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
