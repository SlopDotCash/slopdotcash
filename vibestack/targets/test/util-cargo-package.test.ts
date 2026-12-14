import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readRawCargoPackageName } from "../../util.ts";

function cargo(text: string): string | undefined {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cargo-name-"));
  const file = path.join(dir, "Cargo.toml");
  fs.writeFileSync(file, text);
  try {
    return readRawCargoPackageName(file);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe("readRawCargoPackageName", () => {
  it("reads the package table as TOML writes it", () => {
    expect(cargo('[ package ]\nname = "my-crate"\n')).toBe("my-crate");
    expect(cargo('[package]\n"name" = "quoted-key"\n')).toBe("quoted-key");
    expect(cargo('[package]\nname = "plain" # comment\n')).toBe("plain");
  });

  it("does not read a differently cased table as the package table", () => {
    expect(cargo('[Package]\nname = "not-a-crate"\n')).toBeUndefined();
    expect(cargo('[dependencies]\nname = "dep"\n')).toBeUndefined();
  });
});
