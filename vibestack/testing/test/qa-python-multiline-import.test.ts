import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { extractDirectImports } from "../../qa/cache.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-qa-python-"));
fs.mkdirSync(path.join(root, "pkg"), { recursive: true });
fs.writeFileSync(path.join(root, "pkg/__init__.py"), "");
fs.writeFileSync(path.join(root, "pkg/sub.py"), "x = 1\n");
fs.writeFileSync(path.join(root, "pyproject.toml"), "[project]\nname = \"x\"\n");

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("extractDirectImports for Python", () => {
  it("finds a submodule named in a parenthesised multi-line from-import", () => {
    const main = path.join(root, "main.py");
    expect(extractDirectImports(root, main, "from pkg import (\n    sub,\n)\n").files)
      .toEqual(["pkg/__init__.py", "pkg/sub.py"]);
    expect(extractDirectImports(root, main, "from pkg import \\\n    sub\n").files)
      .toEqual(["pkg/__init__.py", "pkg/sub.py"]);
  });
});
