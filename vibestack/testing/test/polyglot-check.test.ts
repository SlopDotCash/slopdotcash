import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ownerConfigFor } from "../../config.ts";
import { readSpecs } from "../../parse.ts";
import { createTempTracker } from "../../targets/test/_helpers.ts";
import { checkPolyglotTestFiles } from "../check.ts";

const cite = (spec: string, heading: string): string => `${spec}, "${heading}"`;
const temps = createTempTracker();

function makeProject(files: Record<string, string>): string {
  const dir = temps.makeTempDir("vibestack-testing-polyglot-");
  for (const [rel, content] of Object.entries(files)) {
    const filePath = path.join(dir, rel);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, "utf8");
  }
  return dir;
}

afterEach(() => temps.cleanup());

const SPEC_INDEX = [
  "# Vaultbound",
  "",
  "## Story: Move player",
  "",
  "The player moves across the grid.",
].join("\n");

describe("checkPolyglotTestFiles on Cargo workspaces", () => {
  it("scans Cargo workspace member crates for citations, uncited tests, gen-only tests, and driver oracle isolation", () => {
    const root = makeProject({
      "vibestack.json": JSON.stringify({ defaults: { lang: "rust" } }),
      "Cargo.toml": '[workspace]\nmembers = ["gen", "crates/*"]\n',
      "spec/index.md": SPEC_INDEX,
      "gen/Cargo.toml": '[package]\nname = "demo_gen"\nversion = "0.1.0"\n',
      "crates/vaultbound/Cargo.toml": '[package]\nname = "vaultbound"\nversion = "0.1.0"\n',
      "crates/vaultbound/src/lib.rs": `// ${cite("spec/index.md", "Story: Nonexistent")}\npub fn move_player() {}\n`,
      "crates/vaultbound/src/bin/driver.rs": [
        "use demo_gen::game::step;",
        "fn main() { let _ = step; }",
      ].join("\n"),
      "crates/vaultbound/tests/uncited.rs": [
        "use vaultbound::move_player;",
        "#[test]",
        "fn test_without_citation() {",
        "    move_player();",
        "}",
      ].join("\n"),
      "crates/vaultbound/tests/gen_only.rs": [
        `// ${cite("spec/index.md", "Story: Move player")}`,
        "use demo_gen::game::Event;",
        "#[test]",
        "fn test_only_gen() {",
        "    let _ = std::any::type_name::<Event>();",
        "}",
      ].join("\n"),
    });

    const specs = readSpecs(root);
    const ownerCfg = ownerConfigFor(root, "");
    const result = checkPolyglotTestFiles(root, "", specs, ownerCfg);

    const summaries = result.problems.map((p) => p[2]);
    const details = result.problems.map((p) => p[3]).join("\n");

    expect(summaries.some((s) => s.includes("citations name no story or rule"))).toBe(true);
    expect(details).toContain("crates/vaultbound/src/lib.rs");

    expect(summaries.some((s) => s.includes("driver imports gen/ oracle logic directly"))).toBe(true);
    expect(details).toContain("crates/vaultbound/src/bin/driver.rs");

    expect(summaries.some((s) => s.includes("tests touch only generated code"))).toBe(true);
    expect(details).toContain("crates/vaultbound/tests/gen_only.rs");

    expect(summaries.some((s) => s.includes("tests cite no story or rule"))).toBe(true);
    expect(details).toContain("crates/vaultbound/tests/uncited.rs");
  });

  it("passes cleanly when Cargo workspace member tests cite stories, call the member crate, and drivers only import _conformance", () => {
    const root = makeProject({
      "vibestack.json": JSON.stringify({ defaults: { lang: "rust" } }),
      "Cargo.toml": '[workspace]\nmembers = ["gen", "crates/vaultbound"]\n',
      "spec/index.md": SPEC_INDEX,
      "gen/Cargo.toml": '[package]\nname = "demo_gen"\nversion = "0.1.0"\n',
      "crates/vaultbound/Cargo.toml": '[package]\nname = "vaultbound"\nversion = "0.1.0"\n',
      "crates/vaultbound/src/lib.rs": "pub fn move_player() {}\n",
      "crates/vaultbound/src/bin/driver.rs": [
        "use demo_gen::_conformance::StepResult;",
        "fn main() { let _ = std::any::type_name::<StepResult>(); }",
      ].join("\n"),
      "crates/vaultbound/tests/gameplay.rs": [
        `// ${cite("spec/index.md", "Story: Move player")}`,
        "use demo_gen::game::Event;",
        "#[test]",
        "fn test_moves_via_crate() {",
        "    let _ = std::any::type_name::<Event>();",
        "    vaultbound::move_player();",
        "}",
      ].join("\n"),
    });

    const specs = readSpecs(root);
    const ownerCfg = ownerConfigFor(root, "");
    const result = checkPolyglotTestFiles(root, "", specs, ownerCfg);

    expect(result.problems).toEqual([]);
    expect(result.notes).toEqual([]);
    expect(result.citations.some((c) => c.at.startsWith("crates/vaultbound/tests/gameplay.rs:"))).toBe(true);
  });
});

describe("checkPolyglotTestFiles same-line test attributes (run270)", () => {
  it("counts a test whose attribute and function share a line", () => {
    const root = makeProject({
      "vibestack.json": JSON.stringify({ defaults: { lang: "rust" } }),
      "spec/index.md": SPEC_INDEX,
      "tests/same_line.rs": ["use std::any::type_name;", "", "#[test] fn test_same_line() { type_name::<u8>(); }"].join("\n"),
      "Tests/SameLineTests.swift": ["import XCTest", "", "@Test func sameLine() {}"].join("\n"),
      "src/test/SameLineTest.kt": ["import org.junit.Test", "", "@Test fun sameLine() {}"].join("\n"),
    });
    const result = checkPolyglotTestFiles(root, "", readSpecs(root), ownerConfigFor(root, ""));
    const details = result.problems.map((p) => p[3]).join("\n");
    expect(details).toContain("tests/same_line.rs:3");
    expect(details).toContain("Tests/SameLineTests.swift:3");
    expect(details).toContain("src/test/SameLineTest.kt:3");
  });
});
