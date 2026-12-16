import { describe, expect, it } from "vitest";
import { parseLedger } from "../warm.ts";

const valid = {
  box: "box-1",
  imported: {},
  published: [{ sha256: "a".repeat(64), bytes: 12, entries: 1, at: "2026-12-16T00:00:00.000Z", format: "plain" }],
  fresh: [],
  reads: {},
};

describe("parseLedger", () => {
  it("keeps a well-formed ledger", () => {
    expect(parseLedger(valid)).toEqual(valid);
  });
  it("does not trust a published pack with invalid fields", () => {
    for (const patch of [{ sha256: "xyz" }, { bytes: -1 }, { bytes: 1.5 }, { entries: -1 }, { at: "not-a-date" }]) {
      const ledger = { ...valid, published: [{ ...valid.published[0], ...patch }] };
      expect(parseLedger(ledger).published).toEqual([]);
      expect(parseLedger(ledger).box).toBe("");
    }
  });
});
