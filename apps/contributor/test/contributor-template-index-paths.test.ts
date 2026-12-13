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

  it.each([
    ["SKILL.md", "skill.md"],
    ["SKILL.md", "references/caf\u00e9.md", "references/cafe\u0301.md"],
    ["STRASSE.md", "stra\u00dfe.md"],
    ["FILE.md", "\ufb01le.md"],
    ["\u03a3.md", "\u03c2.md"],
    ["\u0130.md", "i\u0307.md"],
  ])("rejects template paths that collide by case or Unicode normalization: %j", (...paths: string[]) => {
    const files = paths.map((path) => ({ path, bytes: bytes(path) }));
    expect(templateGroup("contributor", files)).toEqual({ kind: "unboundedTree" });
    const sortedPaths = [...paths].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(decodeTemplateIndex(buildRawIndex(sortedPaths))).toEqual({ kind: "unboundedTree", role: "contributor" });
  });

  it("rejects a lone template path that is not in NFC", () => {
    const files = [
      { path: "SKILL.md", bytes: bytes("skill") },
      { path: "references/cafe\u0301.md", bytes: bytes("bad") },
    ];
    expect(templateGroup("contributor", files)).toEqual({ kind: "unboundedTree" });
    const sortedPaths = ["SKILL.md", "references/cafe\u0301.md"].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(decodeTemplateIndex(buildRawIndex(sortedPaths))).toEqual({ kind: "unboundedTree", role: "contributor" });
  });

  it.each(["provenance.json", "Project.json"])("rejects a case variant of a reserved template path %j", (badPath) => {
    const files = [
      { path: "SKILL.md", bytes: bytes("skill") },
      { path: badPath, bytes: bytes("bad") },
    ];
    expect(templateGroup("contributor", files)).toEqual({ kind: "unboundedTree" });
    const sortedPaths = ["SKILL.md", badPath].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    expect(decodeTemplateIndex(buildRawIndex(sortedPaths))).toEqual({ kind: "unboundedTree", role: "contributor" });
  });

  it("continues to accept valid sorted relative template paths", () => {
    const valid = ["SKILL.md", "references/security-report.md"];
    const decoded = decodeTemplateIndex(buildRawIndex(valid));
    expect(decoded.kind).toBe("decoded");
  });
});

describe("templateIndex accepted revisions", () => {
  it('refuses an index whose accepted revisions are not the published list, even with a matching template digest (spec/contributor/publication.md, "The template index binds templateSha256 to the template, renderer and accepted-revision digests")', () => {
    const contributor = {
      sourcePath: "skills/project-contributor-template",
      files: [{ path: "SKILL.md", sha256: sha256Hex(bytes("skill")) }],
    };
    const reviewer = {
      sourcePath: "skills/project-reviewer-template",
      files: [{ path: "SKILL.md", sha256: sha256Hex(bytes("review")) }],
    };
    const rendererSources = rendererSourcePaths.map((path) => ({ path, sha256: sha256Hex(bytes(path)) }));
    const altered = ["any revision at all"];
    const raw = JSON.stringify({
      schemaVersion: "1",
      repository: sourceRepository,
      commit: "a".repeat(40),
      templateSha256: templateSha256({ contributor, reviewer, rendererSources, acceptedRevisions: altered }),
      revisionStatus: "committed",
      contributor,
      reviewer,
      renderer: { paths: [...rendererSourcePaths], sources: rendererSources, revisionStatus: "committed" },
      acceptedRevisions: altered,
    });
    expect(decodeTemplateIndex(raw)).toEqual({ kind: "invalidShape" });
    expect(decodeTemplateIndex(buildRawIndex(["SKILL.md"])).kind).toBe("decoded");
  });
});
