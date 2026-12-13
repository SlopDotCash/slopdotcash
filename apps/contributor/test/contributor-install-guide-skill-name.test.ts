// spec/contributor/publication.md, "The bootstrap's renderer contract names files that exist byte-identical at the build commit"
import { expect, it } from "vitest";
import { renderInstallGuide } from "../src/render/installGuide.ts";

const guideFor = (skillName: string) =>
  renderInstallGuide({
    artifactOrigin: "https://slop.cash/projects/foo",
    client: "codex",
    skillName,
    skillRepositoryPath: `skills/${skillName}`,
  });

it(`renders an install guide for a canonical skill name (spec/contributor/publication.md, "The bootstrap's renderer contract names files that exist byte-identical at the build commit")`, () => {
  expect(guideFor("contribute-to-foo").kind).toBe("guide");
  expect(guideFor("a").kind).toBe("guide");
  expect(guideFor("a".repeat(64)).kind).toBe("guide");
});

it(`refuses an install guide skill name ending in a hyphen (spec/contributor/publication.md, "The bootstrap's renderer contract names files that exist byte-identical at the build commit")`, () => {
  for (const skillName of ["contribute-to-foo-", "a-", "a".repeat(65)]) {
    expect(guideFor(skillName)).toEqual({ kind: "refused", message: "skill name is invalid" });
  }
});
