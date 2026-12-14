// spec/contributor/publication.md, "The template index binds templateSha256 to the template, renderer and accepted-revision digests"
import { describe, expect, it } from "vitest";
import { acceptedRevisions, decodeTemplateIndex, rendererSourcePaths, sha256Hex, sourceRepository, templateSha256 } from "../src/render/templateIndex.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const contributor = { sourcePath: "skills/project-contributor-template", files: [{ path: "SKILL.md", sha256: sha256Hex(bytes("skill")) }] };
const reviewer = { sourcePath: "skills/project-reviewer-template", files: [{ path: "SKILL.md", sha256: sha256Hex(bytes("review")) }] };
const rendererSources = rendererSourcePaths.map((path) => ({ path, sha256: sha256Hex(bytes(path)) }));

function buildIndex(revisions: ReadonlyArray<string>) {
  return JSON.stringify({
    schemaVersion: "1",
    repository: sourceRepository,
    commit: "a".repeat(40),
    templateSha256: templateSha256({ contributor, reviewer, rendererSources, acceptedRevisions: revisions }),
    revisionStatus: "committed",
    contributor,
    reviewer,
    renderer: { paths: [...rendererSourcePaths], sources: rendererSources, revisionStatus: "committed" },
    acceptedRevisions: revisions,
  });
}

describe("template index accepted revisions", () => {
  it("refuses an index naming accepted revisions other than the pinned ones", () => {
    expect(decodeTemplateIndex(buildIndex([...acceptedRevisions])).kind).toBe("decoded");
    expect(decodeTemplateIndex(buildIndex(["any revision at all"])).kind).toBe("wrongAcceptedRevisions");
    expect(decodeTemplateIndex(buildIndex([...acceptedRevisions, ...acceptedRevisions])).kind).toBe("wrongAcceptedRevisions");
    expect(decodeTemplateIndex(buildIndex([])).kind).toBe("wrongAcceptedRevisions");
  });
});
