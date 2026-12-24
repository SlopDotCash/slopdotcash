// spec/slopbot/valueEvidence.md, "Line counts come from the exact patch or from hash-verified file text, and must sum to the commit's totals"
import { describe, expect, it } from "vitest";
import { manifestIdentity } from "../src/value/proofs/manifest.ts";

const commit = { sha: "head", parents: [{ sha: "base" }] };
const file = (status: string) => ({
  filename: "package.json",
  status,
  fullComparison: { baseSha: "base", headSha: "head", before: { text: '{"name":"a"}' }, after: { text: '{"name":"b"}' } },
});

describe("a manifest change recorded padded or in capitals", () => {
  it("still counts as modified", () => {
    expect(manifestIdentity(file(" Modified "), commit)).not.toBeNull();
    expect(manifestIdentity(file("MODIFIED"), commit)).toBe(manifestIdentity(file("modified"), commit));
  });

  it("still returns no identity for a non-modified change", () => {
    expect(manifestIdentity(file("modified"), commit)).not.toBeNull();
    expect(manifestIdentity(file("added"), commit)).toBeNull();
    expect(manifestIdentity(file(" removed "), commit)).toBeNull();
  });
});
