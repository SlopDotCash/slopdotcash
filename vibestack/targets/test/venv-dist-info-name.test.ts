import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readVenvDistVersion } from "../python.ts";

describe("readVenvDistVersion", () => {
  it("a dotted package name finds its dist-info in the venv", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "venv-"));
    const meta = path.join(dir, ".venv", "lib", "python3.12", "site-packages", "zope_interface-1.0.dist-info");
    fs.mkdirSync(meta, { recursive: true });
    fs.writeFileSync(path.join(meta, "METADATA"), "Name: zope.interface\nVersion: 1.0\n");
    expect(readVenvDistVersion(dir, "zope.interface")).toBe("zope.interface 1.0");
    expect(readVenvDistVersion(dir, "zope")).toBeUndefined();
  });
});
