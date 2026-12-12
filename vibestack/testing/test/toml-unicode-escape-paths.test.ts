import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargoWorkspaceMemberDirs } from "../../config.ts";
import { parseTomlStringArray } from "../../util.ts";

describe("TOML string array escapes", () => {
  it("reads a member path written with a unicode escape as that path", () => {
    expect(parseTomlStringArray(
      "[workspace]\nmembers = [\"crates/\\u0061\", \"crates/b\"]\n",
      /^\[workspace\]$/,
      "members",
    )).toEqual(["crates/a", "crates/b"]);
  });

  it("finds the cargo workspace member the escaped path names", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-cargo-escape-"));
    fs.mkdirSync(path.join(root, "crates", "a"), { recursive: true });
    fs.writeFileSync(
      path.join(root, "Cargo.toml"),
      "[workspace]\nmembers = [\"crates/\\u0061\"]\n",
    );
    expect([...cargoWorkspaceMemberDirs(root)]).toEqual(["crates/a"]);
  });
});
