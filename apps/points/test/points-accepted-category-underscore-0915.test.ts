import { describe, expect, it } from "vitest";
import { countedAwards } from "../src/kernels/acceptedWork.ts";

const row = (category: string, amount: number, sourceId: string) => ({
  award: {
    key: sourceId, actor: { id: "1" }, projectId: "p1", category, amount,
    occurredAt: "2026-12-01T00:00:00Z", sourceId, sourceUrl: "https://github.com/o/r/pull/1#pullrequestreview-1",
    workUnitId: "w1", provisional: false,
  },
  decision: undefined,
});

describe("an award category recorded with underscores", () => {
  it("still counts, suppresses and excludes by its category", () => {
    expect(countedAwards([row("slopbot_penalty", -5, "s1")] as never, () => undefined)).toHaveLength(0);
    const suppressed = countedAwards(
      [row("evaluated_contribution", 50, "s2"), row("substantive_review", 30, "s3")] as never,
      () => "o/r/pull/1",
    );
    expect(suppressed).toHaveLength(1);
    expect((suppressed[0] as never as { award: { category: string } }).award.category).toBe("evaluated_contribution");
    const deduped = countedAwards(
      [row("substantive_review", 30, "s4"), row("substantive-review", 30, "s5")] as never,
      () => "o/r/pull/1",
    );
    expect(deduped).toHaveLength(1);
  });
});
