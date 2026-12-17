import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { solanaIdlPaths } from "../stamps.ts";
describe("solanaIdlPaths", () => {
  it("collects IDL files and not directories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "idl-"));
    try {
      fs.mkdirSync(path.join(root, "target", "idl", "nested.json"), { recursive: true });
      fs.writeFileSync(path.join(root, "target", "idl", "real.json"), "{}");
      fs.mkdirSync(path.join(root, "idl.json"));
      fs.mkdirSync(path.join(root, "from-codama"));
      fs.writeFileSync(path.join(root, "codama.json"), JSON.stringify({ idl: "from-codama" }));
      expect(solanaIdlPaths(root)).toEqual([path.join(root, "target", "idl", "real.json")]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
