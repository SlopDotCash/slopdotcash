import { describe, expect, it } from "vitest";
import { revisionFault } from "../src/kernels/records/chain.ts";
const revision = (sourceRule: string) => ({
  id: "r", previous: null, recordedAt: "2026-12-16T00:00:00.000Z", sourceRule,
  award: { actor: { id: "a" }, projectId: "p", category: "slopbot-penalty", amount: -5,
    occurredAt: "2026-12-16T00:00:00.000Z", sourceId: "s", sourceUrl: "u", workUnitId: "s:penalty", provisional: false },
  penalty: { category: "c", debit: 5, reversedAt: null, reversal: null },
  decision: { sourceId: "s", effectiveAt: "2026-12-16T00:00:00.000Z", delta: -5 },
});
describe("penalty rule", () => {
  it("a penalty rule needs a numeric version", () => {
    expect(revisionFault(revision("slopbot-penalties-vx") as never, null, "2026-12-16T00:00:00.000Z")).toBe("award");
    expect(revisionFault(revision("slopbot-penalties-v ") as never, null, "2026-12-16T00:00:00.000Z")).toBe("award");
  });
  it("a numbered penalty rule fits", () => {
    expect(revisionFault(revision("slopbot-penalties-v2") as never, null, "2026-12-16T00:00:00.000Z")).toBe("");
  });
});
