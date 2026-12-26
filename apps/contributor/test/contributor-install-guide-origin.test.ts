// spec/contributor/publication.md, "The bootstrap's renderer contract names files that exist byte-identical at the build commit"
import { describe, expect, it } from "vitest";
import { renderInstallGuide } from "../src/render/installGuide.ts";

const guideFor = (slug: string) =>
  renderInstallGuide({
    artifactOrigin: `https://slop.cash/projects/${slug}`,
    client: "manual",
    skillName: "contribute-to-slop",
    skillRepositoryPath: "skills/project-contributor-template",
  });

describe("renderInstallGuide artifact origin", () => {
  it("accepts a canonical project slug", () => {
    expect(guideFor("slop").kind).toBe("guide");
    expect(guideFor("a").kind).toBe("guide");
    expect(guideFor("x".repeat(48)).kind).toBe("guide");
  });

  it("refuses a slug that is not a project id", () => {
    for (const slug of ["-", "a-", "-a", "x".repeat(49)]) {
      expect(guideFor(slug)).toEqual({
        kind: "refused",
        message: "artifact origin must be a canonical slop.cash project URL",
      });
    }
  });
});
