// spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision"
import { describe, expect, it } from "vitest";
import { coverageText, journalText, keyText, revisionText } from "../src/kernels/records/canonical.ts";

const award = {
  key: "k1", actor: { id: "1", login: "alpha" }, projectId: "alpha", category: "micro", amount: 10,
  occurredAt: "2026-12-01T00:00:00.000Z", sourceId: "s1",
  sourceUrl: "https://github.com/alpha/beta/pull/1", workUnitId: "wu_1", provisional: false,
};
const revision = {
  id: "r1", previous: null, recordedAt: "2026-12-01T01:00:00.000Z", sourceDigest: "digest1",
  sourceRule: "slop-score-v2", award,
  decision: { sourceId: "s1", effectiveAt: "2026-12-01T01:00:00.000Z", reason: " keep ", delta: 10 },
};

describe("canonical record recording spelling", () => {
  it("names a padded canonical record the same as an ordinary one", () => {
    expect(keyText({ projectId: " alpha ", actorId: " 1 ", category: " Micro ", sourceId: " s1 ", workUnitId: " wu_1 " }))
      .toBe(keyText({ projectId: "alpha", actorId: "1", category: "micro", sourceId: "s1", workUnitId: "wu_1" }));
    expect(coverageText({ repository: " Alpha/Beta ", from: " 2026-12-01 ", to: " 2026-12-02 ", digest: " digest1 " }))
      .toBe(coverageText({ repository: "alpha/beta", from: "2026-12-01", to: "2026-12-02", digest: "digest1" }));
    const padded = {
      ...revision, id: " r1 ", recordedAt: " 2026-12-01T01:00:00.000Z ", sourceDigest: " digest1 ", sourceRule: " Slop-Score-V2 ",
      award: { ...award, key: " k1 ", actor: { id: " 1 ", login: " Alpha " }, projectId: " alpha ", category: " Micro ", sourceId: " s1 ", workUnitId: " wu_1 " },
      decision: { ...revision.decision, sourceId: " s1 " },
    };
    expect(revisionText(padded)).toBe(revisionText(revision));
    expect(revisionText(padded)).toContain('"reason":" keep "');
    expect(journalText({ schemaVersion: " V1 ", ruleVersion: " Slop-Score-V2 ", generatedAt: " 2026-12-02T00:00:00.000Z ", coverage: [], revisions: [padded] }))
      .toBe(journalText({ schemaVersion: "v1", ruleVersion: "slop-score-v2", generatedAt: "2026-12-02T00:00:00.000Z", coverage: [], revisions: [revision] }));
  });

  it("still names an ordinary canonical record as before", () => {
    expect(keyText({ projectId: "alpha", actorId: "1", category: "micro", sourceId: "s1" })).toBe('["alpha","1","micro","s1"]');
    expect(coverageText({ repository: "alpha/beta", from: "2026-12-01", to: "2026-12-02", digest: "digest1" }))
      .toBe('{"repository":"alpha/beta","from":"2026-12-01","to":"2026-12-02","digest":"digest1"}');
  });
});
