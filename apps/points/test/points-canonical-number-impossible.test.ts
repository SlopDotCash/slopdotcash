import { describe, expect, it } from "vitest";
import { revisionBodyText } from "../src/kernels/records/canonical.ts";
const body = (amount: number) => ({
  previous: null, recordedAt: "2026-12-16T00:00:00.000Z", sourceDigest: "d", sourceRule: "slop-score-v1",
  award: { key: "k", actor: { id: "a", login: "a" }, projectId: "p", category: "merged-pull-request",
    amount, occurredAt: "2026-12-16T00:00:00.000Z", sourceId: "s", sourceUrl: "u", workUnitId: "w", provisional: false },
});
describe("canonical number", () => {
  it("an impossible number is not written as letters", () => {
    expect(() => revisionBodyText(body(1.5))).toThrow();
    expect(() => revisionBodyText(body(Number.NaN))).toThrow();
  });
  it("a whole amount is written as written", () => {
    expect(revisionBodyText(body(12))).toContain('"amount":12');
  });
});
