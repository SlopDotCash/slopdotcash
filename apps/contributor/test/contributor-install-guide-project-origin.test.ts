// spec/contributor/publication.md, "The bootstrap's renderer contract names files that exist byte-identical at the build commit"
import { describe, expect, it } from "vitest";
import { renderInstallGuide } from "../src/render/installGuide.ts";

const request = (slug: string) => ({ artifactOrigin: `https://slop.cash/projects/${slug}`, client: "codex", skillName: "contribute-to-foo", skillRepositoryPath: "skills/contribute-to-foo" });

describe("renderInstallGuide project origin", () => {
  it("refuses an origin whose project slug is not a project id", () => {
    for (const slug of ["-", "foo-", "-foo", "a".repeat(49)]) expect(renderInstallGuide(request(slug)).kind).toBe("refused");
  });
  it("keeps a real project slug unchanged", () => {
    expect(renderInstallGuide(request("foo-bar2")).kind).toBe("guide");
  });
});
