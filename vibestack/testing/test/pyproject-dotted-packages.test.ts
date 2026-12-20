import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { auditExternalServices } from "../../emulate/registry.ts";

describe("pyproject dotted packages", () => {
  it("reads dotted hatch and setuptools package declarations in the emulator audit", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-pyproject-dotted-"));
    try {
      fs.mkdirSync(path.join(root, "libs", "pkgone"), { recursive: true });
      fs.writeFileSync(path.join(root, "libs", "pkgone", "__init__.py"), "");
      fs.writeFileSync(path.join(root, "libs", "pkgone", "mod.py"), "x = 1\n");
      fs.writeFileSync(path.join(root, "pyproject.toml"), 'tool.hatch.build.targets.wheel.packages = [\n  "libs/pkgone",\n]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), 'tool.setuptools.packages.find.where = ["libs"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
      fs.writeFileSync(path.join(root, "pyproject.toml"), '[tool.hatch.build.targets.wheel]\npackages = ["libs/pkgone"]\n');
      expect(auditExternalServices(root).scannedFiles).toBe(2);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
