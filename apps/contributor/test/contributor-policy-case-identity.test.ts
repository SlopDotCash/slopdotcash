// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { planArtifacts, trustedArtifacts } from "../src/artifacts/policy.ts";

const lower = "https://github.com/user-attachments/assets/aaaaaaaa-1111-2222-3333-444444444444";
const upper = "https://github.com/user-attachments/assets/AAAAAAAA-1111-2222-3333-444444444444";

describe("trustedArtifacts artifact identity", () => {
  it("reads UUID case variants of one upload as one artifact", () => {
    expect(trustedArtifacts(`${lower}\n${upper}`, [])).toHaveLength(1);
  });

  it("reads repository and UUID case variants of one asset as one artifact", () => {
    const text = [
      "https://github.com/slopdotcash/slopdotcash/assets/123/aaaaaaaa-1111-2222-3333-444444444444",
      "https://github.com/SlopDotCash/SlopDotCash/assets/123/AAAAAAAA-1111-2222-3333-444444444444",
    ].join("\n");
    expect(trustedArtifacts(text, ["SlopDotCash/slopdotcash"])).toHaveLength(1);
  });

  it("flags the same upload reused across evidence rows under a case variant", () => {
    const planned = planArtifacts({
      body: `<!-- evidence-row:before-screenshots -->\n![before](${lower})\n<!-- evidence-row:after-screenshots -->\n![after](${upper})`,
      rows: [
        { id: "before-screenshots", label: "Before screenshots" },
        { id: "after-screenshots", label: "After screenshots" },
      ],
      uploadsOnly: false,
      repositories: [],
    });
    expect(planned.artifacts).toHaveLength(1);
    expect(planned.limits).toHaveLength(2);
    expect(planned.limits.every((limit) => limit.status === "artifact-conflict")).toBe(true);
  });

  it("flags the same release upload reused across evidence rows under a repository case variant", () => {
    const planned = planArtifacts({
      body: [
        "<!-- evidence-row:before-screenshots -->",
        "![before](https://github.com/slopdotcash/slopdotcash/releases/download/pr-evidence/shot.png)",
        "<!-- evidence-row:after-screenshots -->",
        "![after](https://github.com/SlopDotCash/SlopDotCash/releases/download/pr-evidence/shot.png)",
      ].join("\n"),
      rows: [
        { id: "before-screenshots", label: "Before screenshots" },
        { id: "after-screenshots", label: "After screenshots" },
      ],
      uploadsOnly: false,
      repositories: ["SlopDotCash/slopdotcash"],
    });
    expect(planned.artifacts).toHaveLength(1);
    expect(planned.limits).toHaveLength(2);
    expect(planned.limits.every((limit) => limit.status === "artifact-conflict")).toBe(true);
  });

  it("keeps release uploads with different file name case distinct", () => {
    const text = [
      "https://github.com/SlopDotCash/slopdotcash/releases/download/pr-evidence/shot.png",
      "https://github.com/SlopDotCash/slopdotcash/releases/download/pr-evidence/Shot.png",
    ].join("\n");
    expect(trustedArtifacts(text, ["SlopDotCash/slopdotcash"])).toHaveLength(2);
  });

  it("keeps distinct uploads distinct", () => {
    const other = "https://github.com/user-attachments/assets/bbbbbbbb-1111-2222-3333-444444444444";
    expect(trustedArtifacts(`${lower}\n${other}`, [])).toHaveLength(2);
  });

  it("keeps release uploads with different tag case distinct", () => {
    const text = [
      "https://github.com/SlopDotCash/slopdotcash/releases/download/pr-evidence-12/shot.png",
      "https://github.com/SlopDotCash/slopdotcash/releases/download/PR-EVIDENCE-12/shot.png",
    ].join("\n");
    expect(trustedArtifacts(text, ["SlopDotCash/slopdotcash"])).toHaveLength(2);
  });

  it("reads percent-encoded file name variants of one release upload as one artifact", () => {
    const text = [
      "https://github.com/SlopDotCash/slopdotcash/releases/download/pr-evidence/shot.png",
      "https://github.com/SlopDotCash/slopdotcash/releases/download/pr-evidence/%73hot%2Epng",
    ].join("\n");
    expect(trustedArtifacts(text, ["SlopDotCash/slopdotcash"])).toHaveLength(1);
  });

  it("does not trust percent-encoded repository or tag segments", () => {
    const text = [
      "https://github.com/%53lopDotCash/slopdotcash/releases/download/pr-evidence/shot.png",
      "https://github.com/SlopDotCash/slopdotcash/releases/download/pr-evidence%2Fshot.png",
    ].join("\n");
    expect(trustedArtifacts(text, ["SlopDotCash/slopdotcash"])).toHaveLength(0);
  });

  it("does not trust release uploads with a malformed percent-encoded file name", () => {
    const text = [
      "https://github.com/SlopDotCash/slopdotcash/releases/download/pr-evidence/%zz.png",
      "https://github.com/SlopDotCash/slopdotcash/releases/download/pr-evidence/%E0%A4%A.png",
    ].join("\n");
    expect(trustedArtifacts(text, ["SlopDotCash/slopdotcash"])).toHaveLength(0);
  });
});
