// spec/contributor/publication.md, "The template index binds templateSha256 to the template, renderer and accepted-revision digests"
import { describe, expect, it } from "vitest";
import {
  acceptedRevisions,
  decodeTemplateIndex,
  rendererSourcePaths,
  sha256Hex,
  sourceRepository,
  templateSha256,
} from "../src/render/templateIndex.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

function buildRawIndex(rendererPaths: ReadonlyArray<string>) {
  const contributor = {
    sourcePath: "skills/project-contributor-template",
    files: [{ path: "SKILL.md", sha256: sha256Hex(bytes("skill")) }],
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
    renderer: { paths: [...rendererPaths], sources: rendererSources, revisionStatus: "committed" },
    acceptedRevisions: [...acceptedRevisions],
  });
}

describe("templateIndex renderer paths", () => {
  it("refuses renderer paths that differ from the pinned renderer sources", () => {
    expect(decodeTemplateIndex(buildRawIndex(["scripts/evil.mjs"]))).toEqual({ kind: "wrongRendererSources" });
    expect(decodeTemplateIndex(buildRawIndex([...rendererSourcePaths].reverse()))).toEqual({
      kind: "wrongRendererSources",
    });
  });

  it("still decodes an index whose renderer paths match its sources", () => {
    expect(decodeTemplateIndex(buildRawIndex(rendererSourcePaths)).kind).toBe("decoded");
  });
});
