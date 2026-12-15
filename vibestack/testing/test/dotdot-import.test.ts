import { describe, expect, it } from "@effect/vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { copyLocalImports } from "../../compare.ts";

describe("copying a spec's local imports", () => {
  it("copies an import from a ..foo directory inside the bound, and still refuses one outside it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-compare-"));
    const src = path.join(root, "src", "spec");
    const dest = path.join(root, "dest", "spec");
    fs.mkdirSync(path.join(src, "..foo"), { recursive: true });
    fs.mkdirSync(dest, { recursive: true });
    fs.writeFileSync(path.join(src, "..foo", "dep.md"), "# dep\n");
    fs.writeFileSync(path.join(root, "outside.md"), "# outside\n");
    copyLocalImports('import dep from "./..foo/dep.md"\nimport out from "../../outside.md"\n', src, dest);
    expect(fs.readFileSync(path.join(dest, "..foo", "dep.md"), "utf8")).toBe("# dep\n");
    expect(fs.existsSync(path.join(root, "dest", "outside.md"))).toBe(false);
  });
});
