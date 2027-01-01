// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { trustedArtifacts } from "../src/collect/evidence/policy.vibe";

describe("trustedArtifacts artifact identity", () => {
  it("reads UUID case variants of one upload as one artifact", () => {
    const text = [
      "https://github.com/user-attachments/assets/aaaaaaaa-1111-2222-3333-444444444444",
      "https://github.com/user-attachments/assets/AAAAAAAA-1111-2222-3333-444444444444",
    ].join("\n");
    expect(trustedArtifacts(text, [])).toHaveLength(1);
  });

  it("reads repository case variants of one release upload as one artifact", () => {
    const text = [
      "https://github.com/slopdotcash/slopdotcash/releases/download/pr-evidence/shot.png",
      "https://github.com/SlopDotCash/SlopDotCash/releases/download/pr-evidence/shot.png",
    ].join("\n");
    expect(trustedArtifacts(text, ["SlopDotCash/slopdotcash"])).toHaveLength(1);
  });

  it("keeps release uploads with different file name case distinct", () => {
    const text = [
      "https://github.com/SlopDotCash/slopdotcash/releases/download/pr-evidence/shot.png",
      "https://github.com/SlopDotCash/slopdotcash/releases/download/pr-evidence/Shot.png",
    ].join("\n");
    expect(trustedArtifacts(text, ["SlopDotCash/slopdotcash"])).toHaveLength(2);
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
