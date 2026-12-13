import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ownerConfigFor } from "../../config.ts";
import { readSpecs } from "../../parse.ts";
import { createTempTracker } from "../../targets/test/_helpers.ts";
import { checkPolyglotTestFiles } from "../check.ts";

const temps = createTempTracker();
afterEach(() => temps.cleanup());

function makeProject(files: Record<string, string>): string {
  const dir = temps.makeTempDir("vibestack-testing-polyglot-brace-");
  for (const [rel, content] of Object.entries(files)) {
    const filePath = path.join(dir, rel);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, "utf8");
  }
  return dir;
}

describe("checkPolyglotTestFiles brace counting", () => {
  it("a brace in a string neither extends nor truncates a test function", () => {
    const cite = 'spec/index.md, "Story: Move player"';
    const root = makeProject({
      "vibestack.json": JSON.stringify({ defaults: { lang: "rust" } }),
      "Cargo.toml": '[workspace]\nmembers = ["crates/*"]\n',
      "spec/index.md": "# Vaultbound\n\n## Story: Move player\n\nThe player moves.\n",
      "crates/vaultbound/Cargo.toml": '[package]\nname = "vaultbound"\nversion = "0.1.0"\n',
      "crates/vaultbound/src/lib.rs": "pub fn move_player() {}\n",
      "crates/vaultbound/tests/gameplay.rs": [
        "use vaultbound::move_player;",
        "#[test]",
        'fn first() { let s = "{"; move_player(); }',
        "#[test]",
        "fn second() {",
        `    // ${cite}`,
        "    move_player();",
        "}",
        "",
      ].join("\n"),
      "crates/vaultbound/tests/close_brace.rs": [
        "use vaultbound::move_player;",
        "#[test]",
        'fn third() { let s = "}";',
        `    // ${cite}`,
        "    move_player();",
        "}",
        "",
      ].join("\n"),
    });
    const result = checkPolyglotTestFiles(root, "", readSpecs(root), ownerConfigFor(root, ""));
    const details = result.problems.map((problem) => problem[3]).join("\n");
    expect(details).toContain("crates/vaultbound/tests/gameplay.rs:3");
    expect(details).not.toContain("crates/vaultbound/tests/gameplay.rs:5");
    expect(details).not.toContain("close_brace.rs");
  });
});
