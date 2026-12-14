// spec/points/journal.md, "Revisions bind a key, a recorded rule and a reconciling decision"
import { describe, expect, it } from "vitest";
import { type RevisionBody, revisionBodyText } from "../src/kernels/records/canonical.ts";

const body = (amount: number): RevisionBody => ({
  previous: null,
  recordedAt: "2026-01-01T00:00:00.000Z",
  sourceDigest: "digest",
  sourceRule: "rule",
  award: { key: "k", actor: { id: "1", login: "ada" }, projectId: "p", category: "c", amount, occurredAt: "2026-01-01T00:00:00.000Z", sourceId: "s", sourceUrl: "u", workUnitId: "w", provisional: false },
});

describe("revisionBodyText", () => {
  it("writes a whole amount exactly", () => {
    expect(revisionBodyText(body(-42))).toContain('"amount":-42');
  });

  it("writes a non-finite or fractional amount as null instead of truncating or recursing", () => {
    expect(revisionBodyText(body(Number.NaN))).toContain('"amount":null');
    expect(revisionBodyText(body(Number.POSITIVE_INFINITY))).toContain('"amount":null');
    expect(revisionBodyText(body(1.5))).toContain('"amount":null');
  });
});
