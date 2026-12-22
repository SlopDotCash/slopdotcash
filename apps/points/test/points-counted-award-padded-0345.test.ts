// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import { describe, expect, it } from "vitest";
import { countedAwards, latestRevisions } from "../src/kernels/acceptedWork.ts";

const row = (category: string, actorId = "1", projectId = "alpha") => ({
  id: `r-${category}-${actorId}`,
  previous: null,
  recordedAt: "2026-12-01T00:00:00.000Z",
  sourceDigest: "d",
  sourceRule: "rule",
  award: {
    key: "k1",
    actor: { id: actorId, login: "alpha" },
    projectId,
    category,
    amount: 10,
    occurredAt: "2026-12-01T00:00:00.000Z",
    sourceId: "s1",
    sourceUrl: "https://github.com/alpha/beta/pull/1#pullrequestreview-1",
    workUnitId: "wu_1",
    provisional: false,
  },
});

describe("counted award recording spelling", () => {
  it("names a padded counted award the same as an ordinary one", () => {
    expect(latestRevisions([row("micro"), { ...row("micro"), award: { ...row("micro").award, key: " k1 " } }])).toHaveLength(1);
    expect(countedAwards([row(" Slopbot-Penalty ")], () => undefined)).toHaveLength(0);
    const evaluated = row(" Evaluated-Contribution ", " 1 ", " Alpha ");
    const review = row(" Substantive-Review ");
    expect(countedAwards([evaluated, review], () => "alpha/beta/pull/1")).toHaveLength(1);
  });

  it("still names an ordinary counted award as before", () => {
    expect(countedAwards([row("micro")], () => undefined)).toHaveLength(1);
    expect(countedAwards([row("slopbot-penalty")], () => undefined)).toHaveLength(0);
    expect(countedAwards([row("evaluated-contribution"), row("substantive-review")], () => "alpha/beta/pull/1")).toHaveLength(1);
  });
});
