import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pyprojectMentions } from "../python.ts";
describe("pyprojectMentions", () => {
  it("does not count a longer hyphenated name as the tool", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-pyproject-"));
    try {
      fs.writeFileSync(path.join(dir, "pyproject.toml"), "[project]\ndependencies = [\"ruff-extra\", \"my-ruff\"]\n");
      expect(pyprojectMentions(dir, "ruff")).toBe(false);
      fs.writeFileSync(path.join(dir, "pyproject.toml"), "[tool.ruff]\nline-length = 100\n");
      expect(pyprojectMentions(dir, "ruff")).toBe(true);
      fs.writeFileSync(path.join(dir, "pyproject.toml"), "dependencies = [\"pip-audit>=2\"]\n");
      expect(pyprojectMentions(dir, "pip-audit")).toBe(true);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});
