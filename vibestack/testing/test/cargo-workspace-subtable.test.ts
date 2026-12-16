import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoIsWorkspace } from "../../package.ts";

describe("cargoIsWorkspace", () => {
  it("a Cargo manifest with only a workspace sub-table is a workspace", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cargo-ws-"));
    fs.writeFileSync(path.join(dir, "Cargo.toml"), "[workspace.dependencies]\nserde = \"1\"\n");
    expect(cargoIsWorkspace(dir)).toBe(true);
    fs.writeFileSync(path.join(dir, "Cargo.toml"), "[ workspace ]\nmembers = []\n");
    expect(cargoIsWorkspace(dir)).toBe(true);
    fs.writeFileSync(path.join(dir, "Cargo.toml"), "[package]\nname = \"x\"\n");
    expect(cargoIsWorkspace(dir)).toBe(false);
  });
});
