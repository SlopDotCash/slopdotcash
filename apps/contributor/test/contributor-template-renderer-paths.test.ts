// spec/contributor/publication.md, "The template index binds templateSha256 to the template, renderer and accepted-revision digests"
import { describe, expect, it } from "vitest";
import { acceptedRevisions, decodeTemplateIndex, rendererSourcePaths, sha256Hex, sourceRepository, templateSha256 } from "../src/render/templateIndex.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const contributor = { sourcePath: "skills/project-contributor-template", files: [{ path: "SKILL.md", sha256: sha256Hex(bytes("skill")) }] };
const reviewer = { sourcePath: "skills/project-reviewer-template", files: [{ path: "SKILL.md", sha256: sha256Hex(bytes("review")) }] };
const rendererSources = rendererSourcePaths.map((path) => ({ path, sha256: sha256Hex(bytes(path)) }));

function buildIndex(paths: ReadonlyArray<string>) {
  return JSON.stringify({
    schemaVersion: "1",
    repository: sourceRepository,
    commit: "a".repeat(40),
    templateSha256: templateSha256({ contributor, reviewer, rendererSources, acceptedRevisions }),
    revisionStatus: "committed",
    contributor,
    reviewer,
    renderer: { paths, sources: rendererSources, revisionStatus: "committed" },
    acceptedRevisions: [...acceptedRevisions],
  });
}

describe("template index renderer paths", () => {
  it("refuses an index whose renderer paths are not the pinned renderer sources", () => {
    expect(decodeTemplateIndex(buildIndex(["scripts/evil.mjs"])).kind).toBe("wrongRendererSources");
    expect(decodeTemplateIndex(buildIndex([])).kind).toBe("wrongRendererSources");
    expect(decodeTemplateIndex(buildIndex([...rendererSourcePaths].reverse())).kind).toBe("wrongRendererSources");
  });
  it("still decodes an index naming the pinned renderer paths", () => {
    expect(decodeTemplateIndex(buildIndex([...rendererSourcePaths])).kind).toBe("decoded");
  });
});
