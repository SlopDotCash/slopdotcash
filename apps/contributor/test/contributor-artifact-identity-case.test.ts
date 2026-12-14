// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { trustedArtifacts } from "../src/artifacts/policy.ts";

describe("trustedArtifacts identity", () => {
  it("counts one attachment once across UUID and repository case", () => {
    const lower = "https://github.com/user-attachments/assets/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    const upper = "https://github.com/user-attachments/assets/AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA";
    expect(trustedArtifacts(`[a](${lower})\n[b](${upper})`, [])).toHaveLength(1);
    const repoLower = "https://github.com/slopdotcash/slopdotcash/assets/123/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    const repoUpper = "https://github.com/SlopDotCash/SlopDotCash/assets/123/BBBBBBBB-BBBB-BBBB-BBBB-BBBBBBBBBBBB";
    expect(trustedArtifacts(`[a](${repoLower})\n[b](${repoUpper})`, ["SlopDotCash/slopdotcash"])).toHaveLength(1);
    const releaseA = "https://github.com/slopdotcash/slopdotcash/releases/download/pr-evidence/Report.log";
    const releaseB = "https://github.com/slopdotcash/slopdotcash/releases/download/pr-evidence/report.log";
    expect(trustedArtifacts(`[a](${releaseA})\n[b](${releaseB})`, ["SlopDotCash/slopdotcash"])).toHaveLength(2);
  });
});
