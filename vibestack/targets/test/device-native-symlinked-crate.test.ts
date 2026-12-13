import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { findUniffiCrateDir } from "../../device-native.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "vsr-symlink-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe("findUniffiCrateDir", () => {
  it("finds a crate reached through a symlinked directory under crates", () => {
    const real = path.join(root, "real-core");
    fs.mkdirSync(path.join(real, "src"), { recursive: true });
    fs.writeFileSync(path.join(real, "src", "core.udl"), "", "utf8");
    const app = path.join(root, "app");
    fs.mkdirSync(path.join(app, "crates"), { recursive: true });
    fs.symlinkSync(real, path.join(app, "crates", "core"), "dir");
    expect(findUniffiCrateDir(app)).toBe(path.join(app, "crates", "core"));
  });
});
