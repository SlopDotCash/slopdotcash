// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { planArtifacts, trustedArtifacts } from "../src/artifacts/policy.ts";

const uuid = "abcdef01-2345-6789-abcd-ef0123456789";

describe("trusted artifact identity", () => {
  it("treats a case variant of a user-attachment UUID as the same artifact, so reuse across rows conflicts", () => {
    const lower = `https://github.com/user-attachments/assets/${uuid}`;
    const upper = `https://github.com/user-attachments/assets/${uuid.toUpperCase()}`;
    expect(trustedArtifacts(`![Before](${lower}) ![After](${upper})`, [])).toHaveLength(1);

    const planned = planArtifacts({
      body: `<!-- evidence-row:before-screenshots -->\n![Before](${lower})\n<!-- evidence-row:after-screenshots -->\n![After](${upper})`,
      rows: [
        { id: "before-screenshots", label: "Before screenshots" },
        { id: "after-screenshots", label: "After screenshots" },
      ],
      uploadsOnly: false,
      repositories: [],
    });
    expect(planned.artifacts).toHaveLength(1);
    expect(planned.limits.map((limit) => [limit.id, limit.status])).toEqual([
      ["before-screenshots", "artifact-conflict"],
      ["after-screenshots", "artifact-conflict"],
    ]);
  });

  it("treats owner, repository and UUID case and a leading-zero asset id as the same repository artifact", () => {
    const lower = `https://github.com/acme/widget/assets/12/${uuid}`;
    const variant = `https://github.com/ACME/WIDGET/assets/012/${uuid.toUpperCase()}`;
    expect(trustedArtifacts(`![a](${lower}) ![b](${variant})`, ["acme/widget"])).toHaveLength(1);
  });

  it("treats owner and repository case as the same release artifact but keeps the file name case-sensitive", () => {
    const lower = "https://github.com/acme/widget/releases/download/pr-evidence/shot.png";
    const ownerCase = "https://github.com/ACME/WIDGET/releases/download/pr-evidence/shot.png";
    const fileCase = "https://github.com/acme/widget/releases/download/pr-evidence/SHOT.png";
    expect(trustedArtifacts(`![a](${lower}) ![b](${ownerCase})`, ["acme/widget"])).toHaveLength(1);
    expect(trustedArtifacts(`![a](${lower}) ![b](${fileCase})`, ["acme/widget"])).toHaveLength(2);
  });
});
