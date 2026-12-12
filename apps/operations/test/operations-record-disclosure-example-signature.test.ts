// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateDisclosure } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

describe("Release record disclosure example signature", () => {
  it(`names the first usable paid signature, not a blank first row (${citation})`, () => {
    const result = aggregateDisclosure({
      rows: [
        { state: "paid-direct", observed: { signature: "   ", blockTime: "2026-11-01T00:00:00.000Z" } },
        { state: "paid-direct", observed: { signature: "  sig-real  ", blockTime: "2026-11-02T00:00:00.000Z" } },
        { state: "paid-direct", observed: { signature: "sig-later", blockTime: "2026-11-03T00:00:00.000Z" } },
      ],
    });
    expect(result.exampleSignature).toBe("sig-real");
  });

  it(`publishes no example signature when no paid row names one (${citation})`, () => {
    const result = aggregateDisclosure({
      rows: [
        { state: "paid-direct", observed: { signature: " " } },
        { state: "unclaimed", observed: { signature: "sig-unclaimed" } },
      ],
    });
    expect(result.exampleSignature).toBeNull();
  });
});
