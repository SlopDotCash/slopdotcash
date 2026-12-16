import { describe, expect, it } from "vitest";
import { claimedEarlier } from "../src/kernels/scoring/evidence.ts";
describe("blank evidence sha", () => {
  it("a blank evidence sha claims nothing earlier", () => {
    const artifact = (artifactIdentity: string, contentSha256: string) => ({ sourceId: "s", pullRequestId: "p", sourceUpdatedAt: "t", sourceBody: "b", artifactIdentity, category: "logs" as const, contentSha256 });
    expect(claimedEarlier([artifact("a", "")], artifact("b", ""))).toBe(false);
    expect(claimedEarlier([artifact("a", "abc")], artifact("b", "abc"))).toBe(true);
    expect(claimedEarlier([artifact("a", "")], artifact("a", "def"))).toBe(true);
  });
});
