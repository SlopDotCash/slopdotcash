import { describe, expect, it } from "vitest";
import { restoredWizard } from "../src/screens/setup/proposal/form.ts";
import { draftManifest } from "../src/screens/setup/proposal/manifest.ts";

const licenseOf = (facts: { licenseSpdx: string; licenseCommit: string; licenseDigest: string }) => {
  const proposal = { ...restoredWizard(null, "").proposal, repository: "octo/engine", ...facts };
  const { manifest } = draftManifest({ proposal, actor: undefined, valid: false, now: "2026-12-20T00:00:00.000Z" });
  return (manifest.terms as { repositoryLicense: unknown }).repositoryLicense;
};

describe("draft manifest repository license", () => {
  it("records partial license facts as unknown instead of verified", () => {
    expect(licenseOf({ licenseSpdx: "MIT", licenseCommit: "", licenseDigest: "" })).toEqual({
      state: "unknown",
      spdx: null,
      url: null,
      commitSha: null,
      fileSha256: null,
    });
    expect(licenseOf({ licenseSpdx: "", licenseCommit: "a".repeat(40), licenseDigest: "b".repeat(64) })).toEqual({
      state: "unknown",
      spdx: null,
      url: null,
      commitSha: null,
      fileSha256: null,
    });
  });

  it("still records a complete license as verified", () => {
    expect(licenseOf({ licenseSpdx: "MIT", licenseCommit: "a".repeat(40), licenseDigest: "b".repeat(64) })).toEqual({
      state: "verified",
      spdx: "MIT",
      url: `https://github.com/octo/engine/blob/${"a".repeat(40)}/LICENSE`,
      commitSha: "a".repeat(40),
      fileSha256: "b".repeat(64),
    });
  });
});
