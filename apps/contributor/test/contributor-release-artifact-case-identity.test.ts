import { describe, expect, it } from "vitest";
import { trustedArtifacts } from "../src/artifacts/policy";

const count = (text: string): number =>
  trustedArtifacts(text, ["SlopDotCash/slopdotcash"]).length;

describe("release artifact repository case identity", () => {
  const lower = "https://github.com/slopdotcash/slopdotcash/releases/download/pr-evidence/evidence.png";
  const upper = "https://github.com/SlopDotCash/SLOPDOTCASH/releases/download/pr-evidence/evidence.png";

  it("counts one release artifact cited with different owner/repository case", () => {
    expect(count(lower + "\n" + upper)).toBe(1);
  });

  it("keeps release tag and filename case distinct", () => {
    const otherTag = "https://github.com/slopdotcash/slopdotcash/releases/download/PR-EVIDENCE/evidence.png";
    const otherFile = "https://github.com/slopdotcash/slopdotcash/releases/download/pr-evidence/Evidence.png";
    expect(count(lower + "\n" + otherTag)).toBe(2);
    expect(count(lower + "\n" + otherFile)).toBe(2);
  });
});
