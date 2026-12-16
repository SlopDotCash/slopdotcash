// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { trustedArtifacts } from "../src/collect/evidence/policy.vibe";

const lower = "https://github.com/user-attachments/assets/aaaaaaaa-1111-2222-3333-444444444444";
const upper = "https://github.com/user-attachments/assets/AAAAAAAA-1111-2222-3333-444444444444";

describe("points trustedArtifacts opaque-upload identity", () => {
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

  it("keeps distinct uploads distinct", () => {
    const other = "https://github.com/user-attachments/assets/bbbbbbbb-1111-2222-3333-444444444444";
    expect(trustedArtifacts(`${lower}\n${other}`, [])).toHaveLength(2);
  });
});
