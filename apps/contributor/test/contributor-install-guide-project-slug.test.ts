import { expect, it } from "vitest";
import { renderInstallGuide } from "../src/render/installGuide.ts";

const guideFor = (slug: string) =>
  renderInstallGuide({
    artifactOrigin: `https://slop.cash/projects/${slug}`,
    client: "codex",
    skillName: "contribute-to-foo",
    skillRepositoryPath: "skills/project-contributor-template",
  });

it(`renders an install guide for a canonical project slug (spec/contributor/publication.md, "The bootstrap's renderer contract names files that exist byte-identical at the build commit")`, () => {
  expect(guideFor("foo-bar").kind).toBe("guide");
  expect(guideFor("a".repeat(43)).kind).toBe("guide");
});

it(`refuses an install guide origin that names no project slug (spec/contributor/publication.md, "The bootstrap's renderer contract names files that exist byte-identical at the build commit")`, () => {
  for (const slug of ["-foo", "foo-", "a".repeat(44)]) {
    expect(guideFor(slug)).toEqual({ kind: "refused", message: "artifact origin must be a canonical slop.cash project URL" });
  }
});
