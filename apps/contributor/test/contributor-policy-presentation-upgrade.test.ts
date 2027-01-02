// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { planArtifacts, trustedArtifacts } from "../src/artifacts/policy.ts";

const imageUrl = "https://github.com/user-attachments/assets/11111111-1111-1111-1111-111111111111";
const videoUrl = "https://github.com/user-attachments/assets/22222222-2222-2222-2222-222222222222";
const htmlImageUrl = "https://github.com/user-attachments/assets/33333333-3333-3333-3333-333333333333";

describe("trustedArtifacts presentation upgrade", () => {
  it("upgrades a prior markdown link to image or video when the same URL is embedded", () => {
    const markdownImage = trustedArtifacts(`[Direct link](${imageUrl})\n![Screenshot](${imageUrl})`, []);
    expect(markdownImage).toHaveLength(1);
    expect(markdownImage[0]?.presentation).toBe("image");

    const htmlVideo = trustedArtifacts(`[Download clip](${videoUrl})\n<video src="${videoUrl}"></video>`, []);
    expect(htmlVideo).toHaveLength(1);
    expect(htmlVideo[0]?.presentation).toBe("video");

    const htmlImage = trustedArtifacts(`[Open full size](${htmlImageUrl})\n<img src="${htmlImageUrl}" alt="Preview" />`, []);
    expect(htmlImage).toHaveLength(1);
    expect(htmlImage[0]?.presentation).toBe("image");
  });

  it("keeps image or video presentation when a link follows and preserves link-only URLs", () => {
    const imageFirst = trustedArtifacts(`![Screenshot](${imageUrl})\n[Direct link](${imageUrl})`, []);
    expect(imageFirst).toHaveLength(1);
    expect(imageFirst[0]?.presentation).toBe("image");

    const linkOnly = trustedArtifacts(`[Raw log](${videoUrl})`, []);
    expect(linkOnly).toHaveLength(1);
    expect(linkOnly[0]?.presentation).toBe("link");
  });

  it("classifies embedded opaque uploads in domain-artifacts by media presentation even after a link", () => {
    const body = [
      "<!-- evidence-row:domain-artifacts -->",
      `OCR review screenshot: [full size](${imageUrl})`,
      `![OCR screenshot](${imageUrl})`,
      `[demo clip](${videoUrl})`,
      `<video src="${videoUrl}"></video>`,
    ].join("\n");

    const planned = planArtifacts({
      body,
      rows: [{ id: "domain-artifacts", label: "Domain artifacts" }],
      uploadsOnly: false,
      repositories: ["SlopDotCash/slopdotcash"],
    });

    expect(planned.references.map((reference) => ({ url: reference.url, presentation: reference.presentation, expectedKind: reference.expectedKind }))).toEqual([
      { url: imageUrl, presentation: "image", expectedKind: "image" },
      { url: videoUrl, presentation: "video", expectedKind: "video" },
    ]);
  });

  it("classifies reference-style embedded images in domain-artifacts by media presentation (spec/contributor/artifactTransport.md, \"Story: Fetch evidence without leaking the credential or accepting partial documents\")", () => {
    const body = [
      "<!-- evidence-row:domain-artifacts -->",
      "OCR review screenshot:",
      "![OCR screenshot][shot]",
      "[raw log][log]",
      "",
      `[shot]: ${imageUrl}`,
      `[log]: ${videoUrl}`,
    ].join("\n");

    const planned = planArtifacts({
      body,
      rows: [{ id: "domain-artifacts", label: "Domain artifacts" }],
      uploadsOnly: false,
      repositories: ["SlopDotCash/slopdotcash"],
    });

    expect(planned.references.map((reference) => ({ url: reference.url, presentation: reference.presentation, expectedKind: reference.expectedKind }))).toEqual([
      { url: imageUrl, presentation: "image", expectedKind: "image" },
      { url: videoUrl, presentation: "link", expectedKind: "document" },
    ]);
  });

  it.each([`![shot](${imageUrl})`, "![OCR screenshot][shot]", "![shot][]", "![shot]"])(
    'verifies a linked OCR screenshot %s as one image (spec/contributor/artifactTransport.md, "Story: Fetch evidence without leaking the credential or accepting partial documents")',
    (image) => {
      const planned = planArtifacts({
        body: `<!-- evidence-row:domain-artifacts -->OCR review: [${image}](${imageUrl})\n\n[shot]: ${imageUrl}`,
        rows: [{ id: "domain-artifacts", label: "Domain artifacts" }],
        uploadsOnly: true,
        repositories: [],
      });

      expect(planned.artifacts).toMatchObject([{ url: imageUrl, presentation: "image", expectedKind: "image" }]);
    },
  );

  it("resolves a reference to the body definition when the row redefines the label (spec/contributor/artifactTransport.md, \"Story: Fetch evidence without leaking the credential or accepting partial documents\")", () => {
    const body = [
      `[shot]: ${imageUrl}`,
      "<!-- evidence-row:domain-artifacts -->",
      "![OCR screenshot][shot]",
      `[shot]: ${videoUrl}`,
    ].join("\n");

    const planned = planArtifacts({
      body,
      rows: [{ id: "domain-artifacts", label: "Domain artifacts" }],
      uploadsOnly: false,
      repositories: ["SlopDotCash/slopdotcash"],
    });

    expect(planned.references.filter((reference) => reference.presentation === "image").map((reference) => reference.url)).toEqual([imageUrl]);
  });

  it("ignores reference-style images without a definition (spec/contributor/artifactTransport.md, \"Story: Fetch evidence without leaking the credential or accepting partial documents\")", () => {
    expect(trustedArtifacts("![OCR screenshot][missing]", [])).toEqual([]);
  });
});
