import { describe, expect, it } from "vitest";
import { imageOf } from "../src/screens/home/listing.ts";
import { contributionRepository, projectPrompt } from "../src/screens/projects/summary.ts";

const project = (aliases?: ReadonlyArray<string>) =>
  ({ repositories: [{ id: "owner/repository", ...(aliases === undefined ? {} : { aliases }) }] }) as never;

describe("a blank repository alias", () => {
  it("does not replace the repository in the contribution prompt", () => {
    expect(contributionRepository(project([""]))).toBe("owner/repository");
    expect(contributionRepository(project(["   "]))).toBe("owner/repository");
    expect(projectPrompt(project([""]), "https://slop.cash")).toContain("github.com/owner/repository");
  });

  it("still names a real alias, trimmed", () => {
    expect(contributionRepository(project([" old/name "]))).toBe("old/name");
    expect(contributionRepository(project())).toBe("owner/repository");
  });

  it("does not replace the repository owner in the card image fallback", () => {
    expect(imageOf(project([""]))).toBe(imageOf(project()));
    expect(imageOf(project(["   "]))).toBe(imageOf(project()));
  });
});
