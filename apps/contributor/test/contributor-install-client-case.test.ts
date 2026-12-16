import { describe, expect, it } from "vitest";
import { renderInstallGuide } from "../src/render/installGuide.ts";

const request = {
  artifactOrigin: "https://slop.cash/projects/example",
  skillName: "example",
  skillRepositoryPath: "skills/example",
};

describe("install guide client case", () => {
  it("reads a client name in any case", () => {
    const guide = renderInstallGuide({ ...request, client: " Codex " });
    expect(guide.kind).toBe("guide");
    if (guide.kind === "guide") expect(guide.text).toContain("for Codex");
    expect(renderInstallGuide({ ...request, client: "codex" }).kind).toBe("guide");
    expect(renderInstallGuide({ ...request, client: "unknown" }).kind).toBe("refused");
  });
});
