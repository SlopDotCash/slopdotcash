// spec/points/journal.md, "Public totals are views of the latest revisions, with penalties bounded by the month's credit"
import { describe, expect, it } from "vitest";
import { reviewSuppression } from "../src/kernels/acceptedWork.ts";

const award = (category: string, actorId: string, sourceUrl: string) => ({
  key: category + actorId, actor: { id: actorId, login: actorId }, projectId: "p1",
  category, amount: 10, occurredAt: "2026-12-01", sourceId: "s1", sourceUrl,
  workUnitId: "w1", provisional: false,
});

describe("review suppression category spelling", () => {
  it("suppresses a review whose categories were recorded in capitals or underscores", () => {
    const suppressed = reviewSuppression(
      [{ award: award("Evaluated_Contribution", "a1", "pr1") }] as never,
      (url) => url,
    );
    expect(suppressed(award("Substantive_Review", "a1", "pr1") as never)).toBe(true);
    expect(suppressed(award("substantive-review", "a2", "pr1") as never)).toBe(false);
    expect(suppressed(award("other", "a1", "pr1") as never)).toBe(false);
  });
});
