import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { extractDirectImports } from "../../qa/cache.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-qa-rust-"));
fs.mkdirSync(path.join(root, "src/foo"), { recursive: true });
fs.writeFileSync(path.join(root, "Cargo.toml"), "[package]\nname = \"x\"\n");
fs.writeFileSync(path.join(root, "src/lib.rs"), "");
fs.writeFileSync(path.join(root, "src/foo/mod.rs"), "");
fs.writeFileSync(path.join(root, "src/foo/bar.rs"), "");
fs.writeFileSync(path.join(root, "src/baz.rs"), "");

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("extractDirectImports for Rust", () => {
  it("finds modules named in a nested use group", () => {
    const lib = path.join(root, "src/lib.rs");
    expect(extractDirectImports(root, lib, "use crate::{foo::bar, baz};\n").files)
      .toEqual(["src/baz.rs", "src/foo/bar.rs", "src/lib.rs"]);
    expect(extractDirectImports(root, lib, "use crate::foo::{bar, self};\n").files)
      .toEqual(["src/foo/bar.rs", "src/foo/mod.rs"]);
  });
});
