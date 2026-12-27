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

function buildRawIndex(accepted: ReadonlyArray<string>) {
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
    // The digest is recomputed over the claimed accepted revisions, so a
    // matching templateSha256 alone must not make a foreign claim decode.
    templateSha256: templateSha256({ contributor, reviewer, rendererSources, acceptedRevisions: accepted }),
    revisionStatus: "committed",
    contributor,
    reviewer,
    renderer: { paths: [...rendererSourcePaths], sources: rendererSources, revisionStatus: "committed" },
    acceptedRevisions: accepted,
  });
}

describe("templateIndex accepted revisions", () => {
  it("decodes an index carrying the frozen accepted revisions", () => {
    expect(decodeTemplateIndex(buildRawIndex(acceptedRevisions)).kind).toBe("decoded");
  });

  it.each([
    ["any revision at all, committed or not"],
    [],
    [...acceptedRevisions, "any committed template revision in the canonical GitHub repository, without main ancestry or release-status requirements"],
  ])("refuses an index whose accepted revisions are not the frozen ones: %j", (accepted) => {
    expect(decodeTemplateIndex(buildRawIndex(accepted))).toEqual({ kind: "wrongAcceptedRevisions" });
  });
});
