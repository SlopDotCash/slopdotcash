// spec/contributor/publication.md, "The template index binds templateSha256 to the template, renderer and accepted-revision digests"
import { describe, expect, it } from "vitest";
import {
  acceptedRevisions,
  decodeTemplateIndex,
  rendererSourcePaths,
  sha256Hex,
  sourceRepository,
  templateGroup,
  templateSha256,
} from "../src/render/templateIndex.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

function buildRawIndex(contributorPaths: ReadonlyArray<string>) {
  const contributor = {
    sourcePath: "skills/project-contributor-template",
    files: contributorPaths.map((path) => ({ path, sha256: sha256Hex(bytes(path)) })),
  };
  const reviewer = {
    sourcePath: "skills/project-reviewer-template",
    files: [{ path: "SKILL.md", sha256: sha256Hex(bytes("review")) }],
  };
  const rendererSources = rendererSourcePaths.map((path) => ({ path, sha256: sha256Hex(bytes(path)) }));
  return JSON.stringify({
    schemaVersion: "1",
    repository: sourceRepository,
    commit: "a".repeat(40),
    templateSha256: templateSha256({ contributor, reviewer, rendererSources, acceptedRevisions }),
    revisionStatus: "committed",
    contributor,
    reviewer,
    renderer: { paths: [...rendererSourcePaths], sources: rendererSources, revisionStatus: "committed" },
    acceptedRevisions: [...acceptedRevisions],
  });
}

describe("templateIndex path validation", () => {
  it.each([
    "",
    "/SKILL.md",
    "references/",
    "references//guide.md",
    "../outside.md",
    "references/../../outside.md",
    "..\\outside.md",
    "./SKILL.md",
    "./project.json",
    "./PROVENANCE.json",
    "Project.json",
    "provenance.json",
    "references/.",
  ])("rejects unsafe template path %j in templateGroup and decodeTemplateIndex", (badPath) => {
    const files = [
      { path: "SKILL.md", bytes: bytes("skill") },
      { path: badPath, bytes: bytes("bad") },
    ];
    expect(templateGroup("contributor", files)).toEqual({ kind: "unboundedTree" });

    const sortedPaths = ["SKILL.md", badPath].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(decodeTemplateIndex(buildRawIndex(sortedPaths))).toEqual({ kind: "unboundedTree", role: "contributor" });
  });

  it("rejects duplicate paths that collide after backslash normalization", () => {
    const files = [
      { path: "SKILL.md", bytes: bytes("skill") },
      { path: "references/a.md", bytes: bytes("one") },
      { path: "references\\a.md", bytes: bytes("two") },
    ];
    expect(templateGroup("contributor", files)).toEqual({ kind: "unboundedTree" });
    const sortedPaths = ["SKILL.md", "references/a.md", "references\\a.md"].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(decodeTemplateIndex(buildRawIndex(sortedPaths))).toEqual({ kind: "unboundedTree", role: "contributor" });
  });

  it("rejects duplicate paths that collide on a case-insensitive filesystem", () => {
    const files = [
      { path: "SKILL.md", bytes: bytes("skill") },
      { path: "references/Guide.md", bytes: bytes("one") },
      { path: "references/guide.md", bytes: bytes("two") },
    ];
    expect(templateGroup("contributor", files)).toEqual({ kind: "unboundedTree" });
    const sortedPaths = files.map((file) => file.path).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(decodeTemplateIndex(buildRawIndex(sortedPaths))).toEqual({ kind: "unboundedTree", role: "contributor" });
  });

  it.each([
    ["references/Σ.md", "references/ς.md"],
    ["references/straße.md", "references/STRASSE.md"],
    ["references/caf\u00e9.md", "references/cafe\u0301.md"],
    ["Guide", "guide/intro.md"],
    ["guide/intro.md", "GUIDE"],
    ["Project.json/guide.md"],
    ["provenance.json/guide.md"],
    ["references/cafe\u0301.md"],
  ])("refuses an archive path collision: %j", (...extra) => {
    const paths = ["SKILL.md", ...extra].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const files = paths.map((path) => ({ path, bytes: bytes(path) }));
    expect(templateGroup("contributor", files)).toEqual({ kind: "unboundedTree" });
    expect(decodeTemplateIndex(buildRawIndex(paths))).toEqual({ kind: "unboundedTree", role: "contributor" });
  });

  it("continues to accept siblings that share a directory", () => {
    const valid = ["SKILL.md", "references/a.md", "references/b.md"];
    expect(decodeTemplateIndex(buildRawIndex(valid)).kind).toBe("decoded");
  });

  it("continues to accept valid sorted relative template paths", () => {
    const valid = ["SKILL.md", "references/security-report.md"];
    const decoded = decodeTemplateIndex(buildRawIndex(valid));
    expect(decoded.kind).toBe("decoded");
  });
});
