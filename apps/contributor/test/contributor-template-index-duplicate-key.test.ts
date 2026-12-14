// spec/contributor/publication.md, "The template index binds templateSha256 to the template, renderer and accepted-revision digests"
import { describe, expect, it } from "vitest";
import { acceptedRevisions, decodeTemplateIndex, rendererSourcePaths, templateSha256 } from "../src/render/templateIndex.ts";

const citation = 'spec/contributor/publication.md, "The template index binds templateSha256 to the template, renderer and accepted-revision digests"';
const digest = "0".repeat(64);
const group = (sourcePath: string, files = [{ path: "SKILL.md", sha256: digest }]) => ({ sourcePath, files });
const contributor = group("skills/project-contributor-template");
const reviewer = group("skills/project-reviewer-template");
const sources = rendererSourcePaths.map((path) => ({ path, sha256: digest }));

function indexText(overrides: { readonly contributor?: ReturnType<typeof group> } = {}): string {
  const named = overrides.contributor ?? contributor;
  return JSON.stringify({
    schemaVersion: "1",
    repository: "SlopDotCash/slopdotcash",
    commit: "a".repeat(40),
    templateSha256: templateSha256({ contributor: named, reviewer, rendererSources: sources, acceptedRevisions: [...acceptedRevisions] }),
    revisionStatus: "committed",
    contributor: named,
    reviewer,
    renderer: { paths: [...rendererSourcePaths], sources, revisionStatus: "committed" },
    acceptedRevisions: [...acceptedRevisions],
  });
}

describe("decodeTemplateIndex duplicate keys", () => {
  it(`refuses an index naming one key twice (${citation})`, () => {
    const text = indexText();
    expect(decodeTemplateIndex(text).kind).toBe("decoded");
    expect(decodeTemplateIndex(text.replace('"commit":', `"commit":"${"b".repeat(40)}","commit":`)).kind).toBe("notJson");
    expect(decodeTemplateIndex(text.replace('"commit":', `"\\u0063ommit":"${"b".repeat(40)}","commit":`)).kind).toBe("notJson");
    expect(decodeTemplateIndex(text.replace('"path":"SKILL.md"', '"path":"OTHER.md","path":"SKILL.md"')).kind).toBe("notJson");
  });

  it(`keeps key spellings inside string values (${citation})`, () => {
    const quoted = group("skills/project-contributor-template", [
      { path: "SKILL.md", sha256: digest },
      { path: 'a"commit":b.md', sha256: digest },
    ]);
    expect(decodeTemplateIndex(indexText({ contributor: quoted })).kind).toBe("decoded");
  });
});
