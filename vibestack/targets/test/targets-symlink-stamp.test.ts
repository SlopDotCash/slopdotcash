import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { collectTargetFastStamps } from "../stamps.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "targets-symlink-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
fs.writeFileSync(path.join(root, "real.rs"), "fn main() {}");
fs.writeFileSync(path.join(root, "plain.rs"), "fn plain() {}");
fs.symlinkSync(path.join(root, "real.rs"), path.join(root, "linked.rs"));
fs.symlinkSync(path.join(root, "missing.rs"), path.join(root, "broken.rs"));

describe("fast stamps of a Rust owner", () => {
  it("stamp a symlinked source file beside the plain ones", () => {
    const names = collectTargetFastStamps("rust", root, root).map(([name]) => name);
    expect(names).toContain("linked.rs");
    expect(names).toContain("plain.rs");
    expect(names).not.toContain("broken.rs");
  });
});
