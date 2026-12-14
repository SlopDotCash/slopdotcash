// spec/contributor/publication.md, "The bootstrap's renderer contract names files that exist byte-identical at the build commit"
import { describe, expect, it } from "vitest";
import { renderInstallGuide } from "../src/render/installGuide.ts";

const guide = (client: string) => renderInstallGuide({
  artifactOrigin: "https://slop.cash/projects/my-project",
  client, skillName: "my-skill", skillRepositoryPath: "skills/my-skill",
});

describe("contributor install guide client", () => {
  it("an install client named in its usual case is a client", () => {
    expect(guide("Codex").kind).toBe("guide");
    expect(guide("Claude-Code").kind).toBe("guide");
    expect(guide("codex").kind).toBe("guide");
    expect(guide("unknown-client").kind).toBe("refused");
  });
});
