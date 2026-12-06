// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { artifactCanBeEvidenceFile, extractEvidenceRows, trustedArtifacts } from "../src/collect/evidence/policy.vibe";

const assetUrl = "https://github.com/user-attachments/assets/11111111-1111-1111-1111-111111111111";

describe("points evidence trustedArtifacts presentation upgrade", () => {
  it("upgrades a markdown link to image when the same URL is also embedded as a markdown image", () => {
    const body = `[Screenshot](${assetUrl})\n\n![Screenshot](${assetUrl})`;
    const [artifact] = trustedArtifacts(body, ["SlopDotCash/slopdotcash"]);
    expect(artifact?.presentation).toBe("image");
    expect(artifact !== undefined ? artifactCanBeEvidenceFile(artifact) : undefined).toBe(false);
  });

  it("upgrades a markdown link to video when the same URL is embedded in an HTML video tag", () => {
    const body = `<video src="${assetUrl}"></video>\n\n[Demo link](${assetUrl})`;
    const [artifact] = trustedArtifacts(body, ["SlopDotCash/slopdotcash"]);
    expect(artifact?.presentation).toBe("video");
    expect(artifact !== undefined ? artifactCanBeEvidenceFile(artifact) : undefined).toBe(false);
  });

  it("upgrades a markdown link to image when the same URL is embedded in an HTML img tag", () => {
    const body = `[Screenshot](${assetUrl})\n\n<img src="${assetUrl}" alt="Screenshot">`;
    const [artifact] = trustedArtifacts(body, ["SlopDotCash/slopdotcash"]);
    expect(artifact?.presentation).toBe("image");
    expect(artifact !== undefined ? artifactCanBeEvidenceFile(artifact) : undefined).toBe(false);
  });

  it("does not downgrade an embedded image when followed by a bare URL or markdown link", () => {
    const body = `![Screenshot](${assetUrl})\n\n[Direct link](${assetUrl})\n${assetUrl}`;
    const artifacts = trustedArtifacts(body, ["SlopDotCash/slopdotcash"]);
    expect(artifacts).toHaveLength(1);
    expect(artifacts[0]?.presentation).toBe("image");
  });

  it("keeps link presentation when the URL is only referenced as a link", () => {
    const body = `[Notes](${assetUrl})`;
    const [artifact] = trustedArtifacts(body, ["SlopDotCash/slopdotcash"]);
    expect(artifact?.presentation).toBe("link");
    expect(artifact !== undefined ? artifactCanBeEvidenceFile(artifact) : undefined).toBe(true);
  });

  it("recognizes a reference-style image whose definition sits outside the evidence row (spec/points/scoringPolicy.md, \"A scored source records its provenance and keeps the 10-Point minimum\")", () => {
    const body = [
      "<!-- evidence-row:domain-artifacts -->",
      "OCR review screenshot:",
      "![OCR screenshot][shot]",
      "",
      `[shot]: ${assetUrl}`,
    ].join("\n");
    const rowText = extractEvidenceRows(body).get("domain-artifacts") ?? "";
    const [artifact] = trustedArtifacts(rowText, ["SlopDotCash/slopdotcash"]);
    expect(artifact?.presentation).toBe("image");
    expect(artifact !== undefined ? artifactCanBeEvidenceFile(artifact) : undefined).toBe(false);
  });

  it("keeps reference-style links as links and ignores undefined references (spec/points/scoringPolicy.md, \"A scored source records its provenance and keeps the 10-Point minimum\")", () => {
    const linked = trustedArtifacts(`[Notes][notes]\n\n[notes]: ${assetUrl}`, ["SlopDotCash/slopdotcash"]);
    expect(linked.map((artifact) => artifact.presentation)).toEqual(["link"]);
    expect(trustedArtifacts("![OCR screenshot][missing]", ["SlopDotCash/slopdotcash"])).toEqual([]);
  });
});
