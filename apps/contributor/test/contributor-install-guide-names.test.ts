// spec/contributor/publication.md, "The bootstrap's renderer contract names files that exist byte-identical at the build commit"
import { describe, expect, it } from "vitest";
import { renderInstallGuide } from "../src/render/installGuide.ts";

const request = { artifactOrigin: "https://slop.cash/projects/example-project", client: "manual", skillName: "example-skill", skillRepositoryPath: "skills/example-skill" };

describe("install guide names", () => {
  it("refuses a skill or project name with an empty hyphen segment", () => {
    expect(renderInstallGuide({ ...request, skillName: "example-", skillRepositoryPath: "skills/example-" }).kind).toBe("refused");
    expect(renderInstallGuide({ ...request, skillName: "example--skill", skillRepositoryPath: "skills/example--skill" }).kind).toBe("refused");
    expect(renderInstallGuide({ ...request, artifactOrigin: "https://slop.cash/projects/-example" }).kind).toBe("refused");
    expect(renderInstallGuide({ ...request, artifactOrigin: "https://slop.cash/projects/example-" }).kind).toBe("refused");
    const longName = Array.from({ length: 33 }, () => "a").join("-");
    expect(renderInstallGuide({ ...request, skillName: longName, skillRepositoryPath: `skills/${longName}` }).kind).toBe("refused");
    expect(renderInstallGuide(request).kind).toBe("guide");
  });
});
