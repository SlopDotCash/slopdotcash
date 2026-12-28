// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateDisclosure } from "../src/release/record/agg.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';
const paid = (blockTime: unknown) => ({ state: "paid-direct", observed: { blockTime } });

describe("disclosure observed times aggregate", () => {
  it(`publishes the earliest and latest canonical observed stamps (${citation})`, () => {
    const r = aggregateDisclosure({
      rows: [paid("2026-11-02T00:00:00.000Z"), paid("2026-11-01T00:00:00Z")],
    });
    expect(r.firstAt).toBe("2026-11-01T00:00:00Z");
    expect(r.lastAt).toBe("2026-11-02T00:00:00.000Z");
  });

  it(`orders same-second stamps with and without millis by instant (${citation})`, () => {
    const r = aggregateDisclosure({
      rows: [paid("2026-11-01T00:00:00.500Z"), paid("2026-11-01T00:00:00Z")],
    });
    expect(r.firstAt).toBe("2026-11-01T00:00:00Z");
    expect(r.lastAt).toBe("2026-11-01T00:00:00.500Z");
  });

  it(`does not publish observed stamps no clock can carry (${citation})`, () => {
    const r = aggregateDisclosure({
      rows: [
        paid("2026-02-30T00:00:00.000Z"),
        paid("2026-11-01T24:00:00.000Z"),
        paid("2026-11-01T05:00:00+05:00"),
        paid("Nov 1 2026"),
        paid(" 2026-11-01T00:00:00.000Z "),
        paid(""),
        paid(7),
      ],
    });
    expect(r.firstAt).toBeNull();
    expect(r.lastAt).toBeNull();
  });
});
