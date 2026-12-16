import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { projectName } from "../src/project.ts";

const tempDirs: string[] = [];
function project(file: string, content: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-toml-name-"));
  tempDirs.push(root);
  fs.writeFileSync(path.join(root, file), content);
  return root;
}
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("project name from a spaced TOML section header", () => {
  it("reads the name under [ package ] and [ project ]", () => {
    expect(projectName(project("Cargo.toml", '[ package ]\nname = "spaced-app"\n'))).toBe("spaced-app");
    expect(projectName(project("pyproject.toml", '[ project ]\nname = "spaced-py"\n'))).toBe("spaced-py");
  });

  it("keeps a # inside a quoted name", () => {
    expect(projectName(project("Cargo.toml", '[package]\nname = "a#b" # the app\n'))).toBe("a#b");
  });

  it("does not take a name from another section or an array of tables", () => {
    const root = project("Cargo.toml", '[dependencies]\nname = "nope"\n\n[[bin]]\nname = "also-nope"\n');
    expect(projectName(root)).toBe(path.basename(root));
  });
});
