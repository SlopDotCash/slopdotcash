import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ownerConfigFor } from "../../config.ts";
import { readSpecs } from "../../parse.ts";
import { checkPolyglotTestFiles } from "../check.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("checkPolyglotTestFiles on Swift Testing tests", () => {
  it("reports an uncited @Test written on the same line as its func", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-swift-sameline-"));
    dirs.push(root);
    const write = (rel: string, content: string) => {
      const file = path.join(root, rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content, "utf8");
    };
    write("vibestack.json", JSON.stringify({ defaults: { lang: "swift" } }));
    write("spec/index.md", ["# Vaultbound", "", "## Story: Move player", "", "The player moves across the grid.", ""].join("\n"));
    write("Sources/App/Game.swift", "public struct Game {}\n");
    write("Tests/GameTests.swift", [
      "import Testing",
      "@testable import App",
      "struct GameTests {",
      "  @Test func cited() {",
      '    // spec/index.md, "Story: Move player"',
      "  }",
      '  @Test("moves") func uncited() {}',
      "}",
      "",
    ].join("\n"));
    const result = checkPolyglotTestFiles(root, "", readSpecs(root), ownerConfigFor(root, ""));
    const details = result.problems.map((problem) => problem[3]).join("\n");
    expect(details).toContain("Tests/GameTests.swift:7");
    expect(details).not.toContain("Tests/GameTests.swift:4");
  });
});
