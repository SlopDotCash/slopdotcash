import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { dirsUnder } from "../depot.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "vsr-dirs-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
fs.mkdirSync(path.join(root, "a", "b"), { recursive: true });

describe("dirsUnder", () => {
  it("stops at the root for a depth of zero or less", () => {
    expect(dirsUnder(root, -1)).toEqual([""]);
    expect(dirsUnder(root, 0)).toEqual([""]);
    expect(dirsUnder(root, 1)).toEqual(["", "a"]);
    expect(dirsUnder(root, 2)).toEqual(["", "a", "a/b"]);
  });
});
