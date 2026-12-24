// spec/contributor/publication.md, "The bootstrap's renderer contract names files that exist byte-identical at the build commit"
import { describe, expect, it } from "vitest";
import { installClientOf, isInstallClient, renderInstallGuide } from "../src/render/installGuide.ts";

const request = { artifactOrigin: "https://slop.cash/projects/asi", skillName: "asi", skillRepositoryPath: "skills/asi" };

describe("an install client named padded or in capitals", () => {
  it("still reads as that client and gets its guide", () => {
    expect(installClientOf(" Codex ")).toBe("codex");
    expect(installClientOf("CLAUDE-CODE")).toBe("claude-code");
    expect(isInstallClient(" Codex ")).toBe(false);
    expect(isInstallClient("codex")).toBe(true);
    const guide = renderInstallGuide({ ...request, client: " Codex " });
    expect(guide.kind).toBe("guide");
    if (guide.kind === "guide") expect(guide.text).toContain("# Install asi for Codex");
  });

  it("still refuses an unknown client and accepts the plain name", () => {
    expect(isInstallClient(" emacs ")).toBe(false);
    expect(renderInstallGuide({ ...request, client: "emacs" }).kind).toBe("refused");
    expect(renderInstallGuide({ ...request, client: "codex" }).kind).toBe("guide");
  });
});
